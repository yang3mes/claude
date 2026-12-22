/* App shell cache: network first (so updates arrive), cache when offline. Map tiles and routes are never cached here. */
const CACHE = 'wayline-1';
const SHELL = ['./', 'index.html', 'css/app.css', 'manifest.webmanifest', 'icon.svg',
  ...['util', 'settings', 'icons', 'signs', 'fades', 'lanes', 'mapstyle', 'services', 'theme', 'audio', 'mapview', 'engine', 'traffic', 'bridge', 'ui', 'extras', 'studio', 'main'].map((f) => `js/${f}.js`)];
const LIBS = /^https:\/\/(unpkg\.com|cdn\.jsdelivr\.net|fonts\.googleapis\.com|fonts\.gstatic\.com)\//;

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== CACHE).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const { request: r } = e, own = r.url.startsWith(self.registration.scope), lib = LIBS.test(r.url);
  if (r.method !== 'GET' || (!own && !lib)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (lib) { const hit = await cache.match(r); if (hit) return hit; } // pinned versions never change
    try {
      const res = await fetch(r);
      if (res.ok || res.type === 'opaque') cache.put(r, res.clone());
      return res;
    } catch (err) {
      const hit = await cache.match(r, { ignoreSearch: own });
      if (hit) return hit;
      throw err;
    }
  })());
});
