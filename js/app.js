import * as store from './store.js';
import { searchPlaces, searchPlacesBackup, showMap } from './places.js';
import { html, isoDay, dateParts, upcoming, finished, parseItem, parseCode, initials, directionsUrl } from './util.js';

const { state } = store;
const $ = (s, el = document) => el.querySelector(s);
const app = $('#app');
const sheet = $('#sheet');
let screen = '';
let shownId = null;   // compra ou 'grupo' montado no painel
let mapKey = '';
let justChecked = null;
let showDone = false;
let installPrompt = null;
let deviceCode = null;

const ICON = {
  back: html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>`,
  close: html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>`,
  plus: html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`,
  check: html`<svg viewBox="0 0 24 24" aria-hidden="true"><path pathLength="1" d="M6 12.500l4 4 8-9"/></svg>`,
};

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('on'), 3800);
}
const attempt = async (promise, done) => {
  try { const r = await promise; if (done) toast(done); return r ?? true; } catch (e) { toast(e.message); return false; }
};

/** Troca o conteúdo só quando mudou e devolve o foco ao mesmo controle. */
function paint(el, content) {
  const s = String(content);
  if (!el || el._s === s) return;
  const key = el.contains(document.activeElement) ? document.activeElement.dataset.k : null;
  el.innerHTML = s;
  el._s = s;
  if (key) el.querySelector(`[data-k="${key}"]`)?.focus({ preventScroll: true });
}

const member = (id) => state.members.find((m) => m.id === id);
const buyerText = (p) => !p.buyer_id ? 'Ninguém definido' : p.buyer_id === state.me ? 'Você vai comprar' : `${member(p.buyer_id)?.name ?? 'Alguém'} vai comprar`;
const count = (p) => { const n = p.items.filter((i) => i.checked).length; return { n, total: p.items.length }; };
const countText = (p) => { const { n, total } = count(p); return !total ? 'Lista vazia' : `${n} de ${total} ${total === 1 ? 'item' : 'itens'}`; };
const avatar = (m) => html`<span class="avatar" aria-hidden="true">${initials(m.name)}</span>`;

const priceDate = (iso) => {
  const d = dateParts(iso);
  return html`<time class="price" datetime="${iso}"><b>${d.day}</b><span><i>${d.month}</i><i>${d.week}</i></span></time>`;
};

// ---------- Entrada ----------
function entryScreen() {
  const invite = parseCode(location.hash);
  app.className = 'entry';
  app.innerHTML = String(html`
    <main class="entry-box">
      <div class="tag entry-tag">${priceDate(isoDay())}<h1>O que comprar</h1></div>
      <p class="lead">${invite ? 'Você recebeu um convite. Diga seu nome para ver as listas do grupo.' : 'Uma lista só para o grupo: o que falta, quando, onde e quem vai.'}</p>
      ${!invite && html`<div class="switch" role="group" aria-label="Como você quer entrar">
        <button type="button" data-mode="join" aria-pressed="true">Tenho um convite</button>
        <button type="button" data-mode="create" aria-pressed="false">Criar grupo</button></div>`}
      <form id="entry" novalidate>
        <label class="field" data-for="join" ${invite ? 'hidden' : ''}><span>Link ou código</span>
          <input name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${invite?.code ?? ''}"></label>
        <label class="field" data-for="create" hidden><span>Nome do grupo</span>
          <input name="group" maxlength="60" autocomplete="off" placeholder="Casa da praia"></label>
        <label class="field" data-for="name"><span>Seu nome</span>
          <input name="name" maxlength="40" autocomplete="given-name"></label>
        <p class="error" role="alert"></p>
        <button class="btn primary wide">Entrar no grupo</button>
      </form>
    </main>`);
  const form = $('#entry');
  let mode = 'join';
  const isDevice = () => mode === 'join' && parseCode(form.code.value)?.type === 'device';
  const sync = () => {
    $('[data-for=join]', form).hidden = mode !== 'join' || !!invite;
    $('[data-for=create]', form).hidden = mode !== 'create';
    $('[data-for=name]', form).hidden = isDevice();
    $('button', form).textContent = mode === 'create' ? 'Criar grupo' : 'Entrar no grupo';
  };
  form.code.oninput = sync;
  app.querySelectorAll('[data-mode]').forEach((b) => b.onclick = () => {
    mode = b.dataset.mode;
    app.querySelectorAll('[data-mode]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    $('.error', form).textContent = '';
    sync();
  });
  form.onsubmit = (e) => {
    e.preventDefault();
    const name = form.name.value.trim();
    const code = parseCode(form.code.value);
    if (mode === 'join' && !code) return fail(form, 'Cole o link do convite ou digite o código completo.', 'code');
    if (mode === 'create' && !form.group.value.trim()) return fail(form, 'Dê um nome ao grupo.', 'group');
    if (!isDevice() && !name) return fail(form, 'Digite seu nome.', 'name');
    submit(form, async () => {
      if (mode === 'create') await store.createGroup(form.group.value, name);
      else if (code.type === 'device') await store.claimDevice(code.code);
      else await store.joinGroup(code.code, name);
      location.hash = '#/';
    });
  };
}

function fail(form, msg, field) {
  $('.error', form).textContent = msg;
  if (field) form.elements[field].focus();
}
async function submit(form, fn) {
  const btn = $('button.primary', form);
  btn.disabled = true;
  $('.error', form).textContent = '';
  try { await fn(); } catch (e) { fail(form, e.message); } finally { btn.disabled = false; }
}

// ---------- Início ----------
function homeView(route) {
  const next = upcoming(state.purchases);
  const done = finished(state.purchases);
  const [hero, ...rest] = next;
  const current = (p) => route.id === p.id && html` aria-current="page"`;
  const line = (p) => {
    const d = dateParts(p.date);
    return html`<li><a class="row" href="#/compra/${p.id}" data-k="p-${p.id}"${current(p)}>
      ${priceDate(p.date)}
      <span class="row-text"><strong>${p.title}</strong>
        <span>${p.place_name || 'Local a definir'}</span>
        <span class="${p.buyer_id ? '' : 'pending'}">${buyerText(p)}</span></span>
      <span class="row-side">${!p.done_at && html`<em class="${d.late ? 'late' : ''}">${d.when}</em>`}<span>${countText(p)}</span></span>
    </a></li>`;
  };
  return html`
    <header class="bar">
      <h1>${state.group.name}</h1>
      <a class="people" href="#/grupo" data-k="grupo" aria-label="Grupo: ${state.members.length} ${state.members.length === 1 ? 'pessoa' : 'pessoas'}">
        ${state.members.slice(0, 3).map(avatar)}${state.members.length > 3 && html`<span class="avatar more">+${state.members.length - 3}</span>`}
      </a>
    </header>
    ${hero ? html`<a class="tag hero" href="#/compra/${hero.id}" data-k="p-${hero.id}"${current(hero)}>
        <span class="hero-top">${priceDate(hero.date)}<em class="${dateParts(hero.date).late ? 'late' : ''}">${dateParts(hero.date).when}</em></span>
        <strong class="hero-title">${hero.title}</strong>
        <span>${hero.place_name || 'Local a definir'}</span>
        <span>${buyerText(hero)}</span>
        <span class="progress"><progress value="${count(hero).n}" max="${count(hero).total || 1}" aria-hidden="true"></progress>${countText(hero)}</span>
      </a>`
    : html`<div class="empty"><h2>Nenhuma compra marcada</h2><p>Crie a primeira com data, local e quem vai. O grupo vê na hora.</p></div>`}
    ${rest.length > 0 && html`<h2 class="list-title">Depois</h2><ul class="rows">${rest.map(line)}</ul>`}
    ${done.length > 0 && html`<button class="fold" data-act="fold" data-k="fold" aria-expanded="${showDone}">Concluídas (${done.length})</button>
      ${showDone && html`<ul class="rows done">${done.map(line)}</ul>`}`}
    <div class="dock"><button class="btn primary wide" data-act="new" data-k="new">${ICON.plus}Nova compra</button></div>`;
}

// ---------- Compra ----------
function detailShell(id) {
  $('#pane').innerHTML = String(html`
    <div id="d-head"></div><div id="d-map" class="map" hidden></div><div id="d-info"></div>
    <div id="d-list"></div>
    <form id="add" class="composer">
      <label class="sr" for="add-text">Novo item</label>
      <input id="add-text" maxlength="140" autocomplete="off" enterkeyhint="send" placeholder="2 kg de arroz">
      <button class="btn primary square" aria-label="Adicionar item">${ICON.plus}</button>
    </form>`);
  mapKey = '';
  showMap(null);
  $('#add').onsubmit = async (e) => {
    e.preventDefault();
    const input = $('#add-text');
    const text = input.value;
    const item = parseItem(text);
    if (!item.name) return;
    input.value = '';
    input.focus();
    if (!await attempt(store.addItem(id, item)) && !input.value) input.value = text;
  };
}

function paintDetail(p) {
  const d = dateParts(p.date);
  paint($('#d-head'), html`<header class="bar">
      <a class="btn square ghost back" href="#/" aria-label="Voltar">${ICON.back}</a>
      <span class="bar-actions"><button class="btn ghost" data-act="edit" data-k="edit">Editar</button>
      <button class="btn ghost" data-act="done" data-k="done">${p.done_at ? 'Reabrir' : 'Concluir'}</button></span></header>
    <div class="tag detail-tag">${priceDate(p.date)}<div><h1>${p.title}</h1>
      <p>${p.done_at ? 'Concluída' : html`<em class="${d.late ? 'late' : ''}">${d.when}</em>`}</p></div></div>`);

  const key = p.lat != null ? `${p.lat},${p.lng}` : '';
  if (key !== mapKey) {
    mapKey = key;
    const el = $('#d-map');
    el.hidden = !key;
    showMap(key ? el : null, p.lat, p.lng);
  }
  const mine = p.buyer_id === state.me;
  paint($('#d-info'), html`<div class="facts">
      <div><p><strong>${p.place_name || 'Local a definir'}</strong>${p.place_address && html`<span>${p.place_address}</span>`}</p>
        ${p.place_name ? html`<a class="btn" href="${directionsUrl(p)}" target="_blank" rel="noopener" data-k="go">Como chegar</a>`
          : html`<button class="btn" data-act="edit" data-k="place">Definir local</button>`}</div>
      <div><p><strong>${buyerText(p)}</strong></p>
        ${!p.done_at && html`<button class="btn" data-act="buyer" data-k="buyer">${mine ? 'Não vou mais' : 'Eu vou comprar'}</button>`}</div>
    </div>`);

  paint($('#d-list'), html`<div class="list-head"><h2>Itens</h2><span>${countText(p)}</span></div>
    ${p.items.length === 0 ? html`<p class="hint">Escreva o primeiro item abaixo. Se quiser, comece pela quantidade.</p>`
    : html`<ul class="items">${[...p.items].sort((a, b) => a.checked - b.checked).map((i) => html`
      <li class="${i.checked ? 'checked' : ''} ${i.id === justChecked ? 'just' : ''}">
        <button class="item" role="checkbox" aria-checked="${i.checked}" data-act="toggle" data-id="${i.id}" data-k="i-${i.id}">
          <span class="box">${ICON.check}</span><span class="item-name">${i.name}</span>${i.qty && html`<span class="qty">${i.qty}</span>`}</button>
        <button class="btn square ghost quiet" data-act="remove" data-id="${i.id}" aria-label="Remover ${i.name}">${ICON.close}</button>
      </li>`)}</ul>`}`);
}

// ---------- Grupo ----------
const inviteUrl = () => `${location.origin}${location.pathname}#convite=${state.group.invite_code}`;
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
function paintGroup() {
  const owner = member(state.me)?.is_owner;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  paint($('#pane'), html`<header class="bar"><a class="btn square ghost back" href="#/" aria-label="Voltar">${ICON.back}</a></header>
    <h1 class="page-title">${state.group.name}</h1>
    <section><h2>Convidar</h2><p class="hint">Quem abrir o link entra no grupo.</p>
      <div class="actions"><button class="btn primary" data-act="share" data-k="share">Enviar convite</button>
      ${owner && html`<button class="btn" data-act="rotate" data-k="rotate">Trocar link</button>`}</div></section>
    <section><h2>Pessoas</h2><ul class="members">${state.members.map((m) => html`<li>${avatar(m)}
      <span><strong>${m.name}${m.id === state.me && ' (você)'}</strong>${m.is_owner && html`<span>Administra o grupo</span>`}</span>
      ${owner && m.id !== state.me && html`<button class="btn ghost" data-act="kick" data-id="${m.id}" aria-label="Remover ${m.name}">Remover</button>`}</li>`)}</ul></section>
    ${!installed() && html`<section><h2>Instalar no celular</h2>
      ${installPrompt ? html`<div class="actions"><button class="btn" data-act="install">Instalar app</button></div>`
      : ios ? html`<p class="hint">Gere um código abaixo. Depois toque em Compartilhar, Adicionar à Tela de Início, abra o app e digite o código.</p>`
      : html`<p class="hint">Abra o menu do navegador e escolha Instalar app.</p>`}</section>`}
    <section><h2>Usar em outro aparelho</h2><p class="hint">O código liga outro aparelho a você. Vale por 15 minutos e só uma vez.</p>
      ${deviceCode && html`<output class="code">${deviceCode.slice(0, 4)} ${deviceCode.slice(4)}</output>`}
      <div class="actions"><button class="btn" data-act="device" data-k="device">${deviceCode ? 'Gerar outro código' : 'Gerar código'}</button></div></section>
    <section><button class="btn ghost danger" data-act="leave" data-k="leave">Sair do grupo</button></section>`);
}

// ---------- Janelas ----------
function openSheet(content) {
  sheet.innerHTML = String(content);
  sheet.showModal();
}
sheet.addEventListener('click', (e) => { if (e.target === sheet || e.target.closest('[data-close]')) sheet.close(); });

function confirmSheet(title, text, label, fn) {
  openSheet(html`<form class="sheet-body"><h2>${title}</h2><p>${text}</p><p class="error" role="alert"></p>
    <div class="actions"><button class="btn primary">${label}</button><button type="button" class="btn ghost" data-close>Cancelar</button></div></form>`);
  $('form', sheet).onsubmit = (e) => { e.preventDefault(); submit(e.target, async () => { await fn(); sheet.close(); }); };
}

function purchaseSheet(p) {
  const recent = [...new Map(state.purchases.filter((x) => x.place_name)
    .map((x) => [x.place_name, { name: x.place_name, address: x.place_address, lat: x.lat, lng: x.lng }])).values()].slice(0, 4);
  let place = p?.place_name ? { name: p.place_name, address: p.place_address, lat: p.lat, lng: p.lng } : null;
  let options = [];
  let timer;
  openSheet(html`<form class="sheet-body" novalidate>
    <div class="sheet-head"><h2>${p ? 'Editar compra' : 'Nova compra'}</h2><button type="button" class="btn square ghost" data-close aria-label="Fechar">${ICON.close}</button></div>
    <label class="field"><span>O que é</span><input name="title" maxlength="80" autocomplete="off" placeholder="Mercado da semana" value="${p?.title ?? ''}"></label>
    <label class="field"><span>Data</span><input name="date" type="date" value="${p?.date ?? isoDay()}"></label>
    <div class="field"><label for="place">Local</label>
      <input id="place" name="place" maxlength="120" autocomplete="off" placeholder="Mercado, feira ou endereço" value="${place?.name ?? ''}">
      <p id="place-note" class="hint" role="status"></p><ul id="places" class="places"></ul></div>
    <fieldset class="field"><legend>Quem vai comprar</legend><div class="chips">
      ${[{ id: '', name: 'A definir' }, ...state.members].map((m) => html`<label><input type="radio" name="buyer" value="${m.id}"${(p?.buyer_id ?? '') === m.id && html` checked`}><span>${m.id === state.me ? 'Eu' : m.name}</span></label>`)}</div></fieldset>
    <p class="error" role="alert"></p>
    <div class="actions"><button class="btn primary">${p ? 'Salvar compra' : 'Criar compra'}</button>
      ${p && html`<button type="button" class="btn ghost danger" id="del">Excluir</button>`}</div></form>`);

  const form = $('form', sheet);
  const note = (t) => { $('#place-note').textContent = t; };
  const list = (opts) => {
    options = opts;
    $('#places').innerHTML = String(html`${opts.map((o, i) => html`<li><button type="button" data-place="${i}"><strong>${o.name}</strong>${o.address && html`<span>${o.address}</span>`}</button></li>`)}${
      opts.fonte === 'geoapify' && opts.length > 0 && html`<li class="credit">Busca por <a href="https://www.geoapify.com/" target="_blank" rel="noopener">Geoapify</a></li>`}`);
  };
  const describe = () => note(!place ? '' : place.lat != null ? (place.address || 'Marcado no mapa') : 'Será salvo só com o nome, sem mapa.');
  const near = () => recent.find((r) => r.lat != null);
  describe();
  form.place.onfocus = () => { if (!form.place.value) list(recent); };
  form.place.oninput = () => {
    const q = form.place.value.trim();
    place = q ? { name: q, address: null, lat: null, lng: null } : null;
    clearTimeout(timer);
    if (q.length < 3) { note(''); return list(q ? [] : recent); }
    note('Buscando no mapa…');
    list(recent.filter((x) => x.name.toLowerCase().includes(q.toLowerCase())));
    timer = setTimeout(async () => {
      try {
        const found = await searchPlaces(q, near());
        if (form.place.value.trim() !== q || !form.isConnected) return;
        list(found);
        note(found.length ? 'Escolha um lugar ou deixe só o nome.' : 'Nada encontrado. Será salvo só com o nome, sem mapa.');
      } catch (e) {
        if (e.name === 'AbortError' || !form.isConnected) return;
        list([]);
        note('A busca no mapa falhou. Será salvo só com o nome.');
        $('#places').innerHTML = String(html`<li><button type="button" data-backup><strong>Tentar em outro serviço de mapa</strong><span>Busca no Nominatim, do OpenStreetMap</span></button></li>`);
      }
    }, 400);
  };
  let busy = false;
  const backup = async () => {
    const q = form.place.value.trim();
    if (busy || q.length < 3) return;
    busy = true;
    list([]);
    note('Buscando no outro serviço…');
    try {
      const found = await searchPlacesBackup(q, near());
      if (form.place.value.trim() !== q || !form.isConnected) return;
      list(found);
      note(found.length ? 'Escolha um lugar ou deixe só o nome.' : 'Nada encontrado. Será salvo só com o nome, sem mapa.');
    } catch {
      if (form.isConnected) note('A busca no mapa falhou de novo. Será salvo só com o nome.');
    } finally {
      busy = false;
    }
  };
  $('#places').onclick = (e) => {
    if (e.target.closest('[data-backup]')) return backup();
    const b = e.target.closest('[data-place]');
    if (!b) return;
    clearTimeout(timer);
    place = options[b.dataset.place];
    form.place.value = place.name;
    list([]);
    describe();
  };
  if (p) $('#del').onclick = () => {
    sheet.close();
    confirmSheet('Excluir compra?', `"${p.title}" e todos os itens serão apagados para o grupo.`, 'Excluir compra', async () => {
      await store.deletePurchase(p.id);
      location.hash = '#/';
      toast('Compra excluída');
    });
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    const title = form.title.value.trim();
    if (!title) return fail(form, 'Diga o que é a compra.', 'title');
    if (!form.date.value) return fail(form, 'Escolha a data.', 'date');
    clearTimeout(timer);
    submit(form, async () => {
      const id = await store.savePurchase(p?.id, {
        title, date: form.date.value, buyer_id: form.buyer.value || null,
        place_name: place?.name ?? null, place_address: place?.address || null, lat: place?.lat ?? null, lng: place?.lng ?? null,
      });
      sheet.close();
      if (!p) location.hash = `#/compra/${id}`;
      toast(p ? 'Compra salva' : 'Compra criada');
    });
  };
  if (!p) form.elements.title.focus();
}

// ---------- Ações ----------
async function copy(text, msg) {
  try { await navigator.clipboard.writeText(text); toast(msg); } catch { prompt('Copie o link:', text); }
}
const actions = {
  new: () => purchaseSheet(null),
  fold: () => { showDone = !showDone; render(); },
  edit: (p) => purchaseSheet(p),
  done: async (p) => {
    const done = !p.done_at;
    if (await attempt(store.savePurchase(p.id, { done_at: done ? new Date().toISOString() : null }), done ? 'Compra concluída' : 'Compra reaberta') && done) location.hash = '#/';
  },
  buyer: (p) => attempt(store.savePurchase(p.id, { buyer_id: p.buyer_id === state.me ? null : state.me })),
  toggle: (p, id) => {
    const item = p.items.find((i) => i.id === id);
    if (!item) return;
    justChecked = item.checked ? null : id;
    setTimeout(() => { justChecked = null; }, 600);
    attempt(store.toggleItem(item));
  },
  remove: (p, id) => { const item = p.items.find((i) => i.id === id); if (item) attempt(store.removeItem(item)); },
  share: async () => {
    const url = inviteUrl();
    if (!navigator.share) return copy(url, 'Link copiado');
    try { await navigator.share({ title: 'O que comprar', text: `Entre no grupo ${state.group.name}`, url }); } catch (e) { if (e.name !== 'AbortError') copy(url, 'Link copiado'); }
  },
  rotate: () => confirmSheet('Trocar o link?', 'O link atual para de funcionar. Quem já entrou continua no grupo.', 'Trocar link', async () => { await store.rotateInvite(); toast('Link trocado'); }),
  kick: (_, id) => confirmSheet(`Remover ${member(id)?.name}?`, 'A pessoa perde o acesso agora, e o link de convite será trocado.', 'Remover', async () => { await store.removeMember(id); toast('Pessoa removida'); }),
  device: async () => { const c = await attempt(store.createDeviceCode()); if (c) { deviceCode = c; render(); } },
  install: async () => { const p = installPrompt; installPrompt = null; await p?.prompt(); render(); },
  leave: () => confirmSheet('Sair do grupo?', state.members.length === 1 ? 'Você é a última pessoa. O grupo e todas as listas serão apagados.' : 'Para voltar, você vai precisar de um convite.', 'Sair do grupo', async () => { await store.leaveGroup(); location.hash = '#/'; }),
};
app.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const p = store.findPurchase(route().id);
  if (['edit', 'done', 'buyer', 'toggle', 'remove'].includes(b.dataset.act) && !p) return;
  actions[b.dataset.act](p, b.dataset.id);
});

// ---------- Navegação ----------
function route() {
  const m = location.hash.match(/^#\/compra\/([\w-]+)$/);
  return m ? { name: 'compra', id: m[1] } : location.hash === '#/grupo' ? { name: 'grupo' } : { name: 'inicio' };
}

function render() {
  $('#offline').hidden = !state.offline || state.status !== 'in';
  if (state.status !== 'in') {
    if (sheet.open) sheet.close();
    deviceCode = null;
    if (screen === state.status) return;
    screen = state.status;
    shownId = null;
    showMap(null);
    if (screen === 'out') return entryScreen();
    app.className = 'wait';
    app.innerHTML = screen === 'error'
      ? '<main class="empty"><h1>Sem conexão com o servidor</h1><p>Confira sua internet e tente de novo.</p><button class="btn primary" id="retry">Tentar de novo</button></main>'
      : '<p class="sr" role="status">Carregando</p>';
    $('#retry')?.addEventListener('click', () => location.reload());
    return;
  }
  if (screen !== 'in') {
    screen = 'in';
    app.innerHTML = '<main id="home"></main><section id="pane" aria-label="Detalhes"></section>';
    if (/^#convite=/.test(location.hash)) {
      if (parseCode(location.hash)?.code !== state.group.invite_code) toast('Você já está em um grupo. Saia dele para entrar em outro.');
      history.replaceState(null, '', '#/');
    }
  }
  const r = route();
  const p = r.id && store.findPurchase(r.id);
  app.className = `main ${r.name === 'inicio' ? 'at-home' : 'at-pane'}`;
  paint($('#home'), homeView(r));
  const pane = $('#pane');
  const want = r.name === 'compra' ? r.id : r.name;
  if (want !== shownId || (r.id && !p) || (p && !$('#d-head'))) {
    shownId = want;
    pane._s = null;
    if (r.name !== 'grupo') deviceCode = null;
    if (p) detailShell(p.id); else showMap(null);
    if (r.name !== 'inicio') scrollTo(0, 0);
  }
  if (p) paintDetail(p);
  else if (r.name === 'grupo') paintGroup();
  else if (r.id) paint(pane, html`<div class="empty"><h1>Compra não encontrada</h1><p>Ela pode ter sido excluída por alguém do grupo.</p><a class="btn" href="#/">Ver compras</a></div>`);
  else paint(pane, html`<div class="empty"><p>Escolha uma compra para ver os itens.</p></div>`);
}

addEventListener('hashchange', () => {
  if (state.status === 'out' && /^#convite=/.test(location.hash)) return entryScreen();
  if (sheet.open) sheet.close();
  if (/^#convite=/.test(location.hash)) screen = '';
  render();
});
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; render(); });
store.subscribe(render);
store.start();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.warn);
