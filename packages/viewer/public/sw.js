/*
 * ScoreLabs Standalone Viewer Offline Service Worker.
 * Caches the viewer shell, hashed bundles, SMuFL fonts, audio worklets, and drum/SF3 assets
 * so embedded and standalone scores open and play back reliably without a network connection.
 */
const SHELL_CACHE = 'scorelabs-viewer-shell-v1';
const ASSET_CACHE = 'scorelabs-viewer-assets-v1';
const PRECACHE_FILES = [
  '/',
  '/index.html',
  '/fonts/Petaluma.woff2',
  '/fonts/Leland.otf',
  '/worklets/spessasynth_processor.min.js',
];

const STATIC_PREFIXES = ['/assets/', '/fonts/', '/worklets/', '/drums/', '/samples/'];

function isStaticAsset(pathname) {
  return STATIC_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_FILES.map((url) =>
            cache.add(new Request(url, { cache: 'reload' })).catch(() => undefined),
          ),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      const keep = new Set([SHELL_CACHE, ASSET_CACHE]);
      await Promise.all(
        names
          .filter((name) => name.startsWith('scorelabs-viewer-') && !keep.has(name))
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const shellCache = await caches.open(SHELL_CACHE);
        try {
          const networkRes = await fetch(request);
          if (networkRes && networkRes.ok && networkRes.type === 'basic') {
            shellCache.put('/index.html', networkRes.clone()).catch(() => undefined);
          }
          return networkRes;
        } catch {
          return (await shellCache.match('/index.html')) || Response.error();
        }
      })(),
    );
    return;
  }

  if (isStaticAsset(url.pathname)) {
    event.respondWith(
      (async () => {
        const assetCache = await caches.open(ASSET_CACHE);
        const cached = await assetCache.match(request);
        if (cached) return cached;

        const networkRes = await fetch(request);
        if (networkRes && networkRes.ok) {
          assetCache.put(request, networkRes.clone()).catch(() => undefined);
        }
        return networkRes;
      })(),
    );
  }
});
