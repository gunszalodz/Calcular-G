/* Service worker de la Calcular-G
   - Abre al instante con la copia guardada en el celular (con o sin internet).
   - Si hay internet, en segundo plano baja la versión nueva: se ve la próxima vez que se abra.
   - Tipografías e ícono: se guardan la primera vez y después se usan desde el celular.
   Si cambiás icon.png o manifest.json, subí el número de VERSION para que se vuelvan a descargar. */

const VERSION = 'v2';
// Prefijo propio de esta app: si otra app del mismo sitio usa un service worker parecido,
// así no se pisan ni se borran las copias guardadas entre ellas.
const PREFIX = 'calcular-g-pro-';
const CACHE_APP = PREFIX + 'app-' + VERSION;
const CACHE_FONTS = PREFIX + 'fonts';

const APP_FILES = ['./', './index.html', './manifest.json', './icon.png', './icon-maskable.png'];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_APP)
      .then(cache => cache.addAll(APP_FILES.map(f => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    for (const k of keys) {
      // Versiones viejas de esta misma app
      if (k.startsWith(PREFIX + 'app-') && k !== CACHE_APP) {
        await caches.delete(k);
      }
      // Copias de la versión anterior (nombre sin prefijo propio): solo se borran
      // los archivos de esta app, por si otra app del mismo sitio usa ese nombre
      if (k.startsWith('calcular-g-app-') || k === 'calcular-g-fonts') {
        const old = await caches.open(k);
        const reqs = await old.keys();
        await Promise.all(reqs
          .filter(r => k === 'calcular-g-fonts' || r.url.startsWith(self.registration.scope))
          .map(r => old.delete(r)));
      }
    }
    await self.clients.claim();
  })());
});

// Copia guardada al instante; en paralelo se actualiza para la próxima vez
async function staleWhileRevalidate(request, cacheName, cacheKey) {
  const cache = await caches.open(cacheName);
  const key = cacheKey || request;
  const cached = await cache.match(key, { ignoreSearch: true });
  const network = fetch(request, { cache: 'no-cache' })
    .then(response => {
      if (response && response.ok) cache.put(key, response.clone());
      return response;
    })
    .catch(() => null);

  if (cached) return cached;
  const fresh = await network;
  if (fresh) return fresh;
  const fallback = await cache.match('./index.html');
  if (fallback) return fallback;
  return Response.error();
}

// Copia guardada primero; si no está, se descarga y se guarda (para lo que no cambia)
async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response && (response.ok || response.type === 'opaque')) cache.put(request, response.clone());
  return response;
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Página principal
  if (req.mode === 'navigate') {
    event.respondWith(staleWhileRevalidate(req, CACHE_APP, './index.html'));
    return;
  }

  // Archivos propios de la app (ícono, manifiesto)
  if (url.origin === self.location.origin) {
    event.respondWith(staleWhileRevalidate(req, CACHE_APP));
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
