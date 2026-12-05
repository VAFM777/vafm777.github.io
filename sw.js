/* ECO RADAR AZ — offline service worker
   Saytın faylları (HTML, JS) keşdə saxlanılır ki, internet olmadan da açılsın.
   Canlı hava məlumatı ayrıca localStorage-da saxlanılır (ecoradar-live.js). */
const CACHE = 'ecoradar-v2';
const ASSETS = ['/', '/index.html'];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.all(ASSETS.map(u => c.add(u).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Şəbəkə əvvəl, alınmasa keş (yalnız öz domenimizin GET sorğuları)
self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  event.respondWith(
    fetch(req)
      .then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
        return res;
      })
      .catch(() => caches.match(req).then(r => r || (req.mode === 'navigate' ? caches.match('/') : undefined)))
      .then(r => r || new Response('Offline', { status: 503, statusText: 'Offline' }))
  );
});
