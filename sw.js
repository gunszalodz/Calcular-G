/* Service worker de la Calcular-G
   - Con internet: siempre busca primero la versión nueva de la página (así las actualizaciones llegan solas).
   - Sin internet: usa la copia guardada en el celular.
   - Tipografías e ícono: se guardan la primera vez y después se usan desde el celular.
   Si algún día cambiás icon.png o manifest.json, subí el número de VERSION para que se vuelvan a descargar. */

const VERSION = 'v1';
const CACHE_APP = 'calcular-g-app-' + VERSION;
const CACHE_FONTS = 'calcular-g-fonts';

const APP_FILES = ['./', './index.html', './manifest.json', './icon.png', './icon-maskable.png'];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_APP)
      .then(cache => cache.addAll(APP_FILES))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k.startsWith('calcular-g-app-') && k !== CACHE_APP).map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

// Red primero (con límite de espera), copia guardada si no hay conexión
async function networkFirst(request, cacheKey) {
  const cache = await caches.open(CACHE_APP);
  try {
    const response = await Promise.race([
      fetch(request, { cache: 'no-cache' }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 4000))
    ]);
    if (response && response.ok) cache.put(cacheKey || request, response.clone());
    return response;
  } catch (e) {
    const cached = await cache.match(cacheKey || request, { ignoreSearch: true });
    if (cached) return cached;
    const fallback = await cache.match('./index.html');
    if (fallback) return fallback;
    throw e;
  }
}

// Copia guardada primero; si no está, se descarga y se guarda
async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response && (response.ok || response.type === 'opaque')) cache.put(request, response.clone());
  return response;
}

// Usa la copia guardada al instante y la actualiza en segundo plano
async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then(response => {
      if (response && response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => cached);
  return cached || network;
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Página principal
  if (req.mode === 'navigate') {
    event.respondWith(networkFirst(req, './index.html'));
    return;
  }

  // Archivos propios de la app (ícono, manifiesto, este mismo sitio)
  if (url.origin === self.location.origin) {
    event.respondWith(networkFirst(req));
    return;
  }

  // Hojas de estilo de Google Fonts
  if (url.hostname === 'fonts.googleapis.com') {
    event.respondWith(staleWhileRevalidate(req, CACHE_FONTS));
    return;
  }

  // Archivos de tipografía (no cambian nunca)
  if (url.hostname === 'fonts.gstatic.com') {
    event.respondWith(cacheFirst(req, CACHE_FONTS));
    return;
  }

  // Todo lo demás (por ejemplo Google Analytics) va directo a internet
});
