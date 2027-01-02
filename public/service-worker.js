/* eslint-disable no-restricted-globals */
// كلمات — Offline-First Service Worker (Cache First for App Shell, Assets & Fonts)

const STATIC_CACHE = 'kalimat-static-v2';
const FONTS_CACHE = 'kalimat-fonts-v2';
const RUNTIME_CACHE = 'kalimat-runtime-v2';

const CORE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/manifest.webmanifest',
  '/icon.png',
  '/icons/favicon-32.png',
  '/icons/favicon-64.png',
  '/icons/apple-touch-icon.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-192-maskable.png',
  '/icons/icon-512-maskable.png',
];

const STATIC_EXT_RE = /\.(?:js|mjs|css|html|png|jpg|jpeg|svg|webp|ico|woff|woff2|ttf|otf|json|webmanifest)(?:\?.*)?$/i;

function isFirebaseOrAuthUrl(url) {
  const host = url.hostname.toLowerCase();
  return (
    host.includes('firestore.googleapis.com') ||
    host.includes('identitytoolkit.googleapis.com') ||
    host.includes('securetoken.googleapis.com') ||
    host.includes('firebaseinstallations.googleapis.com') ||
    host.includes('firebaseio.com') ||
    host.includes('accounts.google.com') ||
    (host.includes('googleapis.com') && !host.includes('fonts.googleapis.com'))
  );
}

function isFontUrl(url) {
  const host = url.hostname.toLowerCase();
  return host === 'fonts.googleapis.com' || host === 'fonts.gstatic.com';
}

function isVersionCheck(url) {
  return url.pathname.endsWith('/version.json') || url.pathname === '/version.json';
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then(async (cache) => {
      // Cache each asset independently so one missing optional file never aborts install
      await Promise.allSettled(
        CORE_ASSETS.map(async (asset) => {
          try {
            const req = new Request(asset, { cache: 'reload' });
            const res = await fetch(req);
            if (res && (res.ok || res.type === 'opaque')) {
              await cache.put(asset, res.clone());
            }
          } catch {
            // Skip unavailable asset during install
          }
        })
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  const allowed = new Set([STATIC_CACHE, FONTS_CACHE, RUNTIME_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => !allowed.has(k)).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

async function cacheFirst(request, cacheName, fallbackUrl) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request, { ignoreSearch: request.mode === 'navigate' });
  if (cached) {
    // Refresh in background silently when online without blocking instant offline-first load
    fetch(request)
      .then((fresh) => {
        if (fresh && (fresh.ok || fresh.type === 'opaque')) {
          cache.put(request, fresh.clone()).catch(() => {});
        }
      })
      .catch(() => {});
    return cached;
  }

  try {
    const response = await fetch(request);
    if (response && (response.ok || response.type === 'opaque')) {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch {
    if (fallbackUrl) {
      const staticCache = await caches.open(STATIC_CACHE);
      const fallback =
        (await staticCache.match(fallbackUrl)) || (await staticCache.match('/'));
      if (fallback) return fallback;
    }
    return new Response(
      '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>كلمات</title></head><body style="font-family:sans-serif;text-align:center;padding:40px;background:#F3F6F1;color:#10201C"><h2>وضع بدون إنترنت</h2><p>افتح التطبيق بعد تحميله مرة واحدة للعمل الكامل دون اتصال.</p></body></html>',
      {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      }
    );
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Never intercept Firebase Auth/Firestore APIs or live update checks
  if (isFirebaseOrAuthUrl(url) || isVersionCheck(url)) return;

  // Cache First for Google Fonts stylesheets & font files
  if (isFontUrl(url)) {
    event.respondWith(cacheFirst(request, FONTS_CACHE));
    return;
  }

  // Only handle same-origin app files & assets
  if (url.origin !== self.location.origin) return;

  // Avoid caching Vite HMR / internal dev endpoints
  if (url.pathname.startsWith('/@vite') || url.pathname.startsWith('/@fs') || url.pathname.includes('__vite')) {
    return;
  }

  // SPA navigation requests: Cache First with guaranteed /index.html fallback
  if (request.mode === 'navigate') {
    event.respondWith(cacheFirst(request, STATIC_CACHE, '/index.html'));
    return;
  }

  // Static assets (HTML, CSS, JS, images, icons, fonts): Cache First
  if (STATIC_EXT_RE.test(url.pathname)) {
    const targetCache = CORE_ASSETS.includes(url.pathname) ? STATIC_CACHE : RUNTIME_CACHE;
    event.respondWith(cacheFirst(request, targetCache));
    return;
  }

  // Default fallback for same-origin GETs: Cache First
  event.respondWith(cacheFirst(request, RUNTIME_CACHE));
});
