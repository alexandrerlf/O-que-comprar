import { toPlaces, fromNominatim } from './util.js';

// Sem lugar salvo ainda, a busca prioriza Manaus.
const START = { lat: -3.119, lng: -60.0217 };
const TIMEOUT = 6000;

let ctrl;
/** Busca no OpenStreetMap via Photon; `near` prioriza resultados próximos. */
export async function searchPlaces(q, near) {
  ctrl?.abort();
  const mine = ctrl = new AbortController();
  const at = near ?? START;
  const params = new URLSearchParams({ q, limit: 5, lat: at.lat, lon: at.lng, zoom: near ? 12 : 10 });
  let late = false;
  const t = setTimeout(() => { late = true; mine.abort(); }, TIMEOUT);
  try {
    const res = await fetch(`https://photon.komoot.io/api/?${params}`, { signal: mine.signal });
    if (!res.ok) throw new Error(`Photon ${res.status}`);
    return toPlaces(await res.json());
  } catch (e) {
    throw late ? new Error('Photon demorou') : e;
  } finally {
    clearTimeout(t);
  }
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
