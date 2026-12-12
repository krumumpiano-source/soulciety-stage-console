const APP_VERSION = '1.1.10';
const CACHE_NAME = `stage-console-v${APP_VERSION}`;
const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './style.css',
  './js/app.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      // Cache ONLY the app shell on install so the FIRST launch is fast. Previously we
      // pre-cached every audio/sample file here, which made first-time load very slow.
      // Audio is now cached on-demand by the fetch handler (cache-first) the first time
      // it is played.
      await Promise.all(
        SHELL_ASSETS.map((url) => cache.add(new Request(url, { cache: 'reload' })))
      );
      // Take over as soon as the shell is cached so the app (which guards against
      // reloading mid-performance) picks up the fresh build automatically.
      try { self.skipWaiting(); } catch (_) {}
    })
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
      .then(() => self.clients.claim())
  );
});

function fetchWithTimeout(request, timeoutMs) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (controller) { try { controller.abort(); } catch (_) {} }
      reject(new Error('timeout'));
    }, timeoutMs);
    fetch(request, controller ? { signal: controller.signal } : undefined)
      .then((res) => {
        clearTimeout(timer);
        resolve(res);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const reqUrl = new URL(event.request.url);
  const isSameOrigin = reqUrl.origin === self.location.origin;

  // Never serve stale version.json from cache; fail fast (4s) on local Wi-Fi without internet
  if (isSameOrigin && reqUrl.pathname.endsWith('/version.json')) {
    event.respondWith(
      fetchWithTimeout(new Request(event.request.url, { cache: 'no-store' }), 4000)
        .catch(() => Response.error())
    );
    return;
  }

  // Let cross-origin requests (Google Drive / Cloudflare Worker) go directly to network without SW interference
  if (!isSameOrigin) return;

  const isNavigation =
    event.request.mode === 'navigate' ||
    reqUrl.pathname.endsWith('/') ||
    reqUrl.pathname.endsWith('/index.html');

  // SHELL (HTML + app.js + style.css): network-first with a short timeout so every online
  // launch picks up the latest build — updates apply WITHOUT reinstalling the PWA. The cache
  // is only the offline/near-instant fallback. Audio & other static assets stay cache-first.
  const isShell =
    isNavigation ||
    reqUrl.pathname.endsWith('/js/app.js') ||
    reqUrl.pathname.endsWith('/style.css');

  if (isShell) {
    event.respondWith(
      fetchWithTimeout(new Request(event.request.url, { cache: 'no-cache' }), 1200)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
            const clone = networkResponse.clone();
            event.waitUntil(
              caches.open(CACHE_NAME).then((cache) =>
                isNavigation
                  ? Promise.all([cache.put(event.request.url, clone.clone()), cache.put('./index.html', clone)])
                  : cache.put(event.request, clone)
              )
            );
          }
          return networkResponse;
        })
        .catch(() =>
          caches.match(event.request, { ignoreSearch: true })
            .then((cached) => cached || caches.match('./index.html'))
            .catch(() => Response.error())
        )
    );
    return;
  }

  // Pure Cache-First for all other same-origin static assets (.wav, .png, etc.): instant start.
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((cachedResponse) => {
      if (cachedResponse) return cachedResponse;
      return fetchWithTimeout(event.request, 5000)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
            const clone = networkResponse.clone();
            event.waitUntil(
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone))
            );
          }
          return networkResponse;
        })
        .catch(() => Response.error());
    })
  );
});
