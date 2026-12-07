const CACHE_NAME = 'berberim-v1';
const ASSETS = [
  '/app/',
  '/app/index.html',
  '/app/styles.css',
  '/app/manifest.json',
  '/app/js/app.js',
  '/app/js/store.js',
  '/app/js/nlp.js',
  '/app/js/notifications.js',
  '/app/js/components/randevu.js',
  '/app/js/components/kasa.js',
  '/app/js/components/veresiye.js',
  '/app/js/components/cirak.js',
  '/app/js/components/rehber.js',
  '/app/js/components/modals.js'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request).catch(() => caches.match(e.request))
  );
});
