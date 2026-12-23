import { toPlaces } from './util.js';

let ctrl;
/** Busca no OpenStreetMap via Photon; `near` prioriza resultados próximos. */
export async function searchPlaces(q, near) {
  ctrl?.abort();
  ctrl = new AbortController();
  const params = new URLSearchParams({ q, limit: 5, lat: near?.lat ?? -15.8, lon: near?.lng ?? -47.9, zoom: near ? 12 : 4 });
  const res = await fetch(`https://photon.komoot.io/api/?${params}`, { signal: ctrl.signal });
  if (!res.ok) throw new Error(`Photon ${res.status}`);
  return toPlaces(await res.json());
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
