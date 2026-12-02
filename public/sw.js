// Service worker for the hosted (GitHub Pages) build: makes the app work offline.
// Strategy: network first, cache as fallback, for same-origin GET requests. So updates
// show up on the next online visit, and the last version keeps working without a connection.
// The song itself is not fetched over the network (it is stored in IndexedDB).

const CACHE = 'bsu-v1';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.includes('/api/')) return;
  // Range requests (media) and blob: URLs are left to the browser.
  if (req.headers.has('range')) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') await cache.put(req, res.clone());
      return res;
    } catch (err) {
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      // Offline navigation to a URL we have not cached: serve the app shell.
      if (req.mode === 'navigate') {
        const shell = await cache.match(new URL('./', self.registration.scope).href);
        if (shell) return shell;
      }
      throw err;
    }
  })());
});
