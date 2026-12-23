import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const CACHE = 'oqc-cache-v1';
const EMPTY = { me: null, group: null, members: [], purchases: [] };
const listeners = new Set();
let seq = 0;
let channel = null;
let timer;
let queue = Promise.resolve(); // grava uma mudança por vez, na ordem em que foram feitas

/** status: 'loading' | 'out' (sem grupo) | 'in' */
export const state = { status: 'loading', offline: false, ...EMPTY };
export const subscribe = (fn) => listeners.add(fn);
const emit = () => listeners.forEach((fn) => fn(state));

const MESSAGES = {
  invalid_code: 'Código inválido ou vencido. Peça um novo a quem convidou.',
  name_taken: 'Já existe alguém com esse nome no grupo. Se é você, gere um código em Grupo no outro aparelho.',
  already_in_group: 'Este aparelho já está em um grupo.',
  not_owner: 'Só quem administra o grupo pode fazer isso.',
  cannot_remove: 'Essa pessoa não está mais no grupo.',
};
function friendly(error) {
  if (error.code === 'anonymous_provider_disabled') return new Error('A entrada sem senha ainda não foi ativada no Supabase.');
  if (error.code === 'over_request_rate_limit' || error.status === 429) return new Error('Muitas tentativas. Aguarde alguns minutos.');
  if (MESSAGES[error.message]) return new Error(MESSAGES[error.message]);
  if (!navigator.onLine || /fetch|network|load failed/i.test(error.message || '')) return new Error('Sem internet. Tente de novo quando a conexão voltar.');
  console.error(error);
  return new Error('Não foi possível salvar. Tente de novo.');
}
const ok = ({ data, error }) => { if (error) throw error; return data; };

function signedOut() {
  localStorage.removeItem(CACHE);
  if (channel) { sb.removeChannel(channel); channel = null; }
  Object.assign(state, EMPTY, { status: 'out', offline: false });
  emit();
}
function wentOffline() { state.offline = true; emit(); }

export async function refresh() {
  const mine = ++seq;
  try {
    const { data: { session }, error } = await sb.auth.getSession();
    if (mine !== seq) return;
    if (!session) {
      if (error && state.me) return wentOffline();
      return signedOut();
    }
    const me = ok(await sb.rpc('my_member'));
    if (mine !== seq) return;
    if (!me) return signedOut();
    const [group, members, open, done] = (await Promise.all([
      sb.from('groups').select('*').single(),
      sb.from('members').select('*').order('created_at'),
      sb.from('purchases').select('*, items(*)').is('done_at', null),
      sb.from('purchases').select('*, items(*)').not('done_at', 'is', null).order('done_at', { ascending: false }).limit(30),
    ])).map(ok);
    if (mine !== seq) return;
    const purchases = [...open, ...done];
    for (const p of purchases) p.items.sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
    Object.assign(state, { status: 'in', offline: false, me, group, members, purchases });
    localStorage.setItem(CACHE, JSON.stringify({ me, group, members, purchases }));
    listen();
    emit();
  } catch (e) {
    if (mine !== seq) return;
    console.warn(e);
    if (state.status === 'loading') { state.status = 'error'; }
    wentOffline();
  }
}
const refreshSoon = () => { clearTimeout(timer); timer = setTimeout(refresh, 250); };

function listen() {
  if (channel) return;
  channel = sb.channel('grupo');
  for (const table of ['groups', 'members', 'purchases', 'items']) {
    channel.on('postgres_changes', { event: '*', schema: 'public', table }, refreshSoon);
  }
  let first = true;
  channel.subscribe((s) => {
    if (s !== 'SUBSCRIBED') return;
    if (!first) refreshSoon(); // reconectou: busca o que perdeu
    first = false;
  });
}

export async function start() {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE));
    if (cached) { Object.assign(state, cached, { status: 'in' }); emit(); }
  } catch { localStorage.removeItem(CACHE); }
  addEventListener('online', refresh);
  addEventListener('offline', () => { if (state.status === 'in') wentOffline(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshSoon(); });
  await refresh();
}

/** Mostra a mudança na hora, grava e reconcilia com o banco. */
async function change(local, remote) {
  if (!navigator.onLine) throw new Error('Sem internet. Tente de novo quando a conexão voltar.');
  seq++; // descarta leituras iniciadas antes desta mudança
  local?.();
  emit();
  const write = queue.then(remote);
  queue = write.then(() => {}, () => {});
  try { return ok(await write); } catch (e) { throw friendly(e); } finally { refreshSoon(); }
}

async function enter(fn, args) {
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) ok(await sb.auth.signInAnonymously());
    ok(await sb.rpc(fn, args));
  } catch (e) { throw friendly(e); }
  await refresh();
}
export const createGroup = (group_name, member_name) => enter('create_group', { group_name, member_name });
export const joinGroup = (code, member_name) => enter('join_group', { code, member_name });
export const claimDevice = (device_code) => enter('claim_device', { device_code });

export const createDeviceCode = () => change(null, () => sb.rpc('create_device_code'));
export const rotateInvite = () => change(null, () => sb.rpc('rotate_invite'));
export const removeMember = (target) => change(null, () => sb.rpc('remove_member', { target }));
export async function leaveGroup() {
  await change(null, () => sb.rpc('leave_group'));
  signedOut();
}

export const findPurchase = (id) => state.purchases.find((p) => p.id === id);

export async function savePurchase(id, fields) {
  if (id) {
    await change(() => { const p = findPurchase(id); if (p) Object.assign(p, fields); },
      () => sb.from('purchases').update(fields).eq('id', id));
    return id;
  }
  const row = { id: crypto.randomUUID(), group_id: state.group.id, ...fields };
  await change(null, () => sb.from('purchases').insert(row));
  if (!findPurchase(row.id)) state.purchases.push({ ...row, created_at: new Date().toISOString(), done_at: null, items: [] });
  emit();
  return row.id;
}
export const deletePurchase = (id) => change(
  () => { state.purchases = state.purchases.filter((p) => p.id !== id); },
  () => sb.from('purchases').delete().eq('id', id));

export function addItem(purchase_id, { name, qty }) {
  const row = { id: crypto.randomUUID(), group_id: state.group.id, purchase_id, name, qty };
  return change(() => findPurchase(purchase_id)?.items.push({ ...row, checked: false, created_at: new Date().toISOString() }),
    () => sb.from('items').insert(row));
}
export const toggleItem = (item) => {
  const checked = !item.checked;
  return change(() => { item.checked = checked; }, () => sb.from('items').update({ checked }).eq('id', item.id));
};
export const removeItem = (item) => change(
  () => { const p = findPurchase(item.purchase_id); if (p) p.items = p.items.filter((i) => i.id !== item.id); },
  () => sb.from('items').delete().eq('id', item.id));
