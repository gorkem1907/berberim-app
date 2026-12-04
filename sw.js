const CACHE_NAME = 'berberim-v1';
const ASSETS = [
  '/',
  '/index.html',
  '/styles.css',
  '/manifest.json',
  '/js/app.js',
  '/js/store.js',
  '/js/nlp.js',
  '/js/notifications.js',
  '/js/components/randevu.js',
  '/js/components/kasa.js',
  '/js/components/veresiye.js',
  '/js/components/cirak.js',
  '/js/components/rehber.js',
  '/js/components/modals.js'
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
