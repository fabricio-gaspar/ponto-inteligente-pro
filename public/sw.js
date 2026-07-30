const CACHE_NAME = 'pontowebpro-v3';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/favicon.ico',
  '/manifest.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Only handle GET requests
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Skip API / Supabase calls — let the app handle offline logic
  if (url.pathname.startsWith('/rest/') || url.hostname.includes('supabase')) return;

  if (url.origin !== self.location.origin) return;

  const isDocument = request.mode === 'navigate' ||
    request.destination === 'document';
  const isCode = request.destination === 'script' ||
    request.destination === 'style' ||
    /\.(js|mjs|css)$/.test(url.pathname);

  // HTML e código: network-first (evita servir um build antigo => tela branca).
  if (isDocument || isCode) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          if (isDocument) {
            const shell = await caches.match('/index.html');
            if (shell) return shell;
          }
          return new Response('Offline', { status: 503 });
        })
    );
    return;
  }

  // Demais estáticos (imagens, fontes): stale-while-revalidate.
  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(request).then((cached) => {
        const fetchPromise = fetch(request)
          .then((response) => {
            if (response.ok) cache.put(request, response.clone());
            return response;
          })
          .catch(() => cached || new Response('Offline', { status: 503 }));
        return cached || fetchPromise;
      })
    )
  );
});
