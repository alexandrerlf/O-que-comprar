import { toPlaces, fromNominatim, fromGeoapify } from './util.js';
import { SUPABASE_URL } from './config.js';

// Sem lugar salvo ainda, a busca prioriza Manaus.
const START = { lat: -3.119, lng: -60.0217 };
const TIMEOUT = 6000;

let ctrl;
/** Busca enquanto a pessoa digita: primeiro pelo servidor do app (Geoapify), que não
 *  depende da rede do celular alcançar os serviços de mapa; se falhar, direto no Photon.
 *  `near` prioriza resultados próximos. */
export async function searchPlaces(q, near) {
  ctrl?.abort();
  const mine = ctrl = new AbortController();
  const at = near ?? START;
  try {
    return await viaServer(q, at, near, mine.signal);
  } catch (e) {
    if (mine.signal.aborted) throw e;
    return viaPhoton(q, at, near, mine);
  }
}

async function withTimeout(mine, run, label) {
  const t = new AbortController();
  const stop = () => t.abort();
  mine.signal.addEventListener('abort', stop);
  let late = false;
  const timer = setTimeout(() => { late = true; t.abort(); }, TIMEOUT);
  try {
    return await run(t.signal);
  } catch (e) {
    if (mine.signal.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
    throw late ? new Error(`${label} demorou`) : e;
  } finally {
    clearTimeout(timer);
    mine.signal.removeEventListener('abort', stop);
  }
}

function viaServer(q, at, near, signal) {
  const params = new URLSearchParams({ q, lat: at.lat, lon: at.lng, perto: near ? 1 : 0 });
  return withTimeout({ signal }, async (s) => {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/buscar-lugar?${params}`, { signal: s });
    if (!res.ok) throw new Error(`Servidor ${res.status}`);
    return Object.assign(fromGeoapify(await res.json()), { fonte: 'geoapify' });
  }, 'Servidor');
}

function viaPhoton(q, at, near, mine) {
  const params = new URLSearchParams({ q, limit: 5, lat: at.lat, lon: at.lng, zoom: near ? 12 : 10 });
  return withTimeout(mine, async (s) => {
    const res = await fetch(`https://photon.komoot.io/api/?${params}`, { signal: s });
    if (!res.ok) throw new Error(`Photon ${res.status}`);
    return toPlaces(await res.json());
  }, 'Photon');
}

let last = 0;
/** Busca reserva no Nominatim, quando o Photon falha. Só por toque: a regra de uso do
 *  Nominatim proíbe autocompletar e pede no máximo 1 busca por segundo. */
export async function searchPlacesBackup(q, near) {
  const wait = last + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
  const at = near ?? START;
  const d = near ? 0.3 : 0.6;
  const params = new URLSearchParams({ q, format: 'geojson', addressdetails: 1, limit: 5, 'accept-language': 'pt-BR',
    viewbox: [at.lng - d, at.lat + d, at.lng + d, at.lat - d].map((n) => n.toFixed(4)).join(',') });
  const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, { signal: AbortSignal.timeout?.(TIMEOUT) });
  if (!res.ok) throw new Error(`Nominatim ${res.status}`);
  return fromNominatim(await res.json());
}

let map;
export function showMap(el, lat, lng) {
  map?.remove();
  map = null;
  if (!el) return;
  const L = window.L;
  map = L.map(el, { zoomControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false, touchZoom: false, boxZoom: false, keyboard: false, zoomAnimation: false })
    .setView([lat, lng], 16);
  map.attributionControl.setPrefix(false);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }).addTo(map);
  L.marker([lat, lng], { interactive: false, keyboard: false, icon: L.divIcon({ className: 'pin', iconSize: [28, 36], iconAnchor: [14, 34], html: '<svg viewBox="0 0 28 36" aria-hidden="true"><path d="M14 1C6.8 1 1 6.7 1 13.8 1 23 14 35 14 35s13-12 13-21.200C27 6.700 21.200 1 14 1Z"/><circle cx="14" cy="14" r="5"/></svg>' }) }).addTo(map);
  requestAnimationFrame(() => map?.invalidateSize());
}
