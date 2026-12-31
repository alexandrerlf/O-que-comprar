const CACHE = 'oqc-v2';
const SHELL = ['./', 'manifest.webmanifest', 'css/app.css', 'js/app.js', 'js/store.js', 'js/places.js', 'js/util.js', 'js/config.js',
  'vendor/supabase.js', 'vendor/leaflet.js', 'vendor/leaflet.css', 'vendor/bricolage.woff2', 'icons/icon.svg', 'icons/icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('oqc-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// Rede primeiro, para atualizar sozinho; cache quando não há internet ou a rede demora.
self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  const net = fetch(request).then(async (res) => {
    if (res.ok) await (await caches.open(CACHE)).put(request, res.clone());
    return res;
  });
  e.waitUntil(net.catch(() => {}));
  const slow = new Promise((r) => setTimeout(r, 3000)).then(() => caches.match(request)).then((r) => r || net);
  e.respondWith(Promise.race([net, slow]).catch(async () => (await caches.match(request)) || Response.error()));
});
