const SHELL_CACHE_NAME = 'xiangqix-pwa-v3';
const IMMUTABLE_CACHE_NAME = 'xiangqix-immutable-v3';
const MAX_IMMUTABLE_ENTRIES = 90;
const PRESERVED_CACHES = new Set([SHELL_CACHE_NAME, IMMUTABLE_CACHE_NAME, 'xiangqix-nnue-v1']);

const APP_SHELL_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/apple-touch-icon.png',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
];

const HASHED_ASSET_RE =
  /^\/(?:js|chunk|css)\/[^/]+\.[0-9a-f]{8,}\.(?:js|css)$/i;
const STATIC_IMMUTABLE_PREFIXES = ['/static/fonts/', '/assets/audio/'];

function isImmutableAsset(pathname) {
  if (HASHED_ASSET_RE.test(pathname)) return true;
  return STATIC_IMMUTABLE_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

async function pruneCache(cacheName, maxEntries) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length <= maxEntries) return;
    const excess = keys.length - maxEntries;
    await Promise.all(keys.slice(0, excess).map((req) => cache.delete(req)));
  } catch {
    // ignore cache eviction errors
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL_URLS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => !PRESERVED_CACHES.has(key)).map((oldKey) => caches.delete(oldKey))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.pathname === '/sw.js'
  ) {
    return;
  }

  // 1. HTML 导航：Network-First + 离线回退，确保热修发版第一时间拿到新 index.html
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((resp) => {
          if (resp && resp.status === 200 && resp.type === 'basic') {
            const copy = resp.clone();
            caches.open(SHELL_CACHE_NAME).then((cache) => cache.put('/index.html', copy)).catch(() => {});
          }
          return resp;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  // 2. 带内容哈希的构建产物与不可变静态资产：Cache-First + 上限淘汰
  if (isImmutableAsset(url.pathname)) {
    event.respondWith(
      caches.open(IMMUTABLE_CACHE_NAME).then((cache) =>
        cache.match(request).then((cached) => {
          if (cached) return cached;
          return fetch(request).then((resp) => {
            if (resp && resp.status === 200 && resp.type === 'basic') {
              const copy = resp.clone();
              cache
                .put(request, copy)
                .then(() => pruneCache(IMMUTABLE_CACHE_NAME, MAX_IMMUTABLE_ENTRIES))
                .catch(() => {});
            }
            return resp;
          });
        })
      )
    );
    return;
  }

  // 3. 无内容哈希的可变资源（如 WASM、manifest、图标、图集）：Stale-While-Revalidate
  // 既保证秒开，又避免版本更新后永远卡死旧文件
  event.respondWith(
    caches.open(SHELL_CACHE_NAME).then((cache) =>
      cache.match(request).then((cached) => {
        const networkPromise = fetch(request)
          .then((resp) => {
            if (resp && resp.status === 200 && resp.type === 'basic') {
              cache.put(request, resp.clone()).catch(() => {});
            }
            return resp;
          })
          .catch(() => cached);
        return cached || networkPromise;
      })
    )
  );
});
