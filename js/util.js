const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const out = (v) => v instanceof Safe ? v.s
  : Array.isArray(v) ? v.map(out).join('')
  : v === null || v === undefined || v === false ? ''
  : String(v).replace(/[&<>"']/g, (c) => ESC[c]);
/** Template que escapa todo valor, exceto outros resultados de html``. */
export const html = (s, ...v) => new Safe(s.reduce((a, p, i) => a + out(v[i - 1]) + p));

const pad = (n) => String(n).padStart(2, '0');
export const isoDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const utc = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
export const daysBetween = (from, to) => Math.round((utc(to) - utc(from)) / 864e5);

const WEEK = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MONTH = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export function dateParts(iso, today = isoDay()) {
  const d = new Date(utc(iso));
  const diff = daysBetween(today, iso);
  const when = diff === 0 ? 'hoje' : diff === 1 ? 'amanhã' : diff === -1 ? 'ontem'
    : diff < 0 ? `há ${-diff} dias` : `em ${diff} dias`;
  return { day: d.getUTCDate(), month: MONTH[d.getUTCMonth()], week: WEEK[d.getUTCDay()], when, late: diff < 0 };
}

export const upcoming = (list) => list.filter((p) => !p.done_at)
  .sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at));
export const finished = (list) => list.filter((p) => p.done_at)
  .sort((a, b) => b.done_at.localeCompare(a.done_at));

const UNIT = 'kg|g|mg|l|ml|litros?|quilos?|gramas?|un|unidades?|cx|caixas?|pct|pacotes?|latas?|garrafas?|d[uú]zias?|fardos?|bandejas?|sacos?|potes?|rolos?';
const QTY = new RegExp(`^(\\d+(?:[.,/]\\d+)?)\\s*(?:(${UNIT})(?=\\s))?\\s+(?:de\\s+)?(\\S.*)$`, 'i');
/** "2 kg de arroz" vira { qty: "2 kg", name: "arroz" }. */
export function parseItem(text) {
  const t = text.trim().replace(/\s+/g, ' ');
  const m = t.match(QTY);
  if (!m) return { name: t, qty: null };
  return { name: m[3], qty: m[2] ? `${m[1]} ${m[2]}` : m[1] };
}

/** Aceita link de convite, código de convite (12) ou código de aparelho (8). */
export function parseCode(text) {
  const fromLink = text.match(/#convite=([a-z0-9]+)/i);
  const code = (fromLink ? fromLink[1] : text).replace(/[\s-]/g, '').toUpperCase();
  if (!/^[A-Z0-9]+$/.test(code)) return null;
  return code.length === 12 ? { type: 'invite', code } : code.length === 8 ? { type: 'device', code } : null;
}

export const initials = (name) => {
  const w = name.trim().split(/\s+/);
  return ([...w[0]][0] + (w.length > 1 ? [...w.at(-1)][0] : '')).toUpperCase();
};

export function directionsUrl(p) {
  const dest = p.lat != null ? `${p.lat},${p.lng}` : [p.place_name, p.place_address].filter(Boolean).join(', ');
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}`;
}

/** Resposta do Photon (GeoJSON) para locais do app. */
export function toPlaces(geo) {
  return (geo.features || []).map(({ properties: p, geometry }) => {
    const street = [p.street, p.housenumber].filter(Boolean).join(', ');
    const name = p.name || street;
    const address = [...new Set([p.name ? street : '', p.district, p.city, p.state])].filter((x) => x && x !== name).join(', ');
    return { name: name?.slice(0, 120), address: address.slice(0, 240), lng: geometry.coordinates[0], lat: geometry.coordinates[1] };
  }).filter((x) => x.name);
}

/** Resposta do Nominatim (GeoJSON com endereço) no mesmo formato do Photon. */
export function fromNominatim(geo) {
  return toPlaces({ features: (geo.features || []).map(({ properties: p, geometry }) => {
    const a = p.address || {};
    return { geometry, properties: { name: p.name, street: a.road, housenumber: a.house_number, district: a.suburb || a.neighbourhood,
      city: a.city || a.town || a.village || a.municipality, state: a.state } };
  }) });
}

/** Resposta do Geoapify (GeoJSON) no mesmo formato do Photon. */
export function fromGeoapify(geo) {
  return toPlaces({ features: (geo.features || []).map(({ properties: p, geometry }) => ({ geometry, properties: {
    name: p.name, street: p.street, housenumber: p.housenumber, district: p.suburb || p.district, city: p.city, state: p.state } })) });
}
