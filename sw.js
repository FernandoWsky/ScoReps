// Service worker de ScoReps: guarda la app para abrir rápido y sin conexión.
// Al publicar una versión nueva, cambia CACHE y las rutas ?v= de ASSETS.
const CACHE = 'scoreps-v25';
const ASSETS = [
  './',
  './index.html',
  './style.css?v=25',
  './app.js?v=25',
  './config.js?v=25',
  './qrcode.min.js?v=25',
  './manifest.webmanifest?v=25',
  './icon-192.png?v=25',
  './icon-512.png?v=25',
  './icon-maskable-512.png?v=25',
  './apple-touch-icon.png?v=25',
  './favicon-32.png?v=25',
  './favicon-64.png?v=25',
  './brand-wordmark-white.png?v=25',
  './logo-white.png?v=25',
  './logo-ink.png?v=25',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => Promise.allSettled(ASSETS.map(url => cache.add(url))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  // Navegación: red primero y, si no hay conexión, la app guardada.
  if (url.origin === location.origin && request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(response => {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put('./index.html', copy)).catch(() => {});
          return response;
        })
        .catch(() => caches.match('./index.html').then(hit => hit || caches.match('./')))
    );
    return;
  }

  // Archivos propios: responde de caché y actualiza en segundo plano.
  if (url.origin === location.origin) {
    event.respondWith(
      caches.match(request).then(hit => {
        const red = fetch(request)
          .then(response => {
            if (response && response.status === 200) {
              const copy = response.clone();
              caches.open(CACHE).then(cache => cache.put(request, copy)).catch(() => {});
            }
            return response;
          })
          .catch(() => hit);
        return hit || red;
      })
    );
    return;
  }

  // Firebase SDK: caché primero para que la app pueda abrir sin conexión.
  if (url.hostname === 'www.gstatic.com') {
    event.respondWith(
      caches.match(request).then(hit => {
        if (hit) return hit;
        return fetch(request).then(response => {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put(request, copy)).catch(() => {});
          return response;
        });
      })
    );
  }
});
