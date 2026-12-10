const APP_VERSION = '1.0.5';
const CACHE_NAME = `stage-console-v${APP_VERSION}`;
const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './drive-catalog.json',
  './style.css',
  './js/app.js'
];
const ASSETS_TO_CACHE = [
  ...SHELL_ASSETS,
  './icon-180.png',
  './icon-192.png',
  './icon-512.png',
  './audio/fx-01.wav',
  './audio/fx-02.wav',
  './audio/fx-03.wav',
  './audio/fx-04.wav',
  './audio/fx-05.wav',
  './audio/fx-06.wav',
  './audio/fx-07.wav',
  './audio/fx-08.wav',
  './audio/fx-09.wav',
  './audio/fx-10.wav',
  './audio/fx-11.wav',
  './audio/fx-12.wav',
  './audio/fx-13.wav',
  './audio/fx-14.wav',
  './audio/fx-15.wav',
  './audio/fx-16.wav',
  './audio/fx-17.wav',
  './audio/voice-01.wav',
  './audio/voice-02.wav',
  './audio/voice-03.wav',
  './audio/voice-04.wav',
  './audio/voice-05.wav',
  './audio/voice-06.wav',
  './audio/voice-07.wav',
  './audio/voice-08.wav',
  './audio/voice-09.wav',
  './audio/voice-10.wav',
  './audio/voice-11.wav',
  './audio/voice-12.wav',
  './audio/voice-13.wav',
  './audio/voice-14.wav',
  './audio/voice-15.wav',
  './audio/voice-16.wav',
  './audio/voice-17.wav',
  './audio/bongo-1-hi.wav',
  './audio/bongo-1-low.wav',
  './audio/bongo-1-mid.wav',
  './audio/bongo-1-mute-hi.wav',
  './audio/bongo-1-mute-low.wav',
  './audio/bongo-1-mute-mid.wav',
  './audio/bongo-2-hi.wav',
  './audio/bongo-2-low.wav',
  './audio/bongo-2-mid.wav',
  './audio/bongo-2-mute-hi.wav',
  './audio/bongo-2-mute-low.wav',
  './audio/bongo-2-mute-mid.wav',
  './audio/chab.wav',
  './audio/ching.wav',
  './audio/chub.wav',
  './audio/conca-1-hi.wav',
  './audio/conca-1-low.wav',
  './audio/conca-1-mid.wav',
  './audio/conca-1-mute-hi.wav',
  './audio/conca-1-mute-low.wav',
  './audio/conca-1-mute-mid.wav',
  './audio/conca-2-hi.wav',
  './audio/conca-2-low.wav',
  './audio/conca-2-mid.wav',
  './audio/conca-2-mute-hi.wav',
  './audio/conca-2-mute-low.wav',
  './audio/conca-2-mute-mid.wav',
  './audio/count-1.wav',
  './audio/count-2.wav',
  './audio/count-3.wav',
  './audio/count-4.wav',
  './audio/cowbell-hi.wav',
  './audio/cowbell-l.wav',
  './audio/cowbell-mid.wav',
  './audio/gong.wav',
  './audio/metronome-1-hi.wav',
  './audio/metronome-1-low.wav',
  './audio/metronome-1-mid.wav',
  './audio/metronome-2-hi.wav',
  './audio/metronome-2-low.wav',
  './audio/metronome-2-mid.wav',
  './audio/metronome-3-hi.wav',
  './audio/metronome-3-low.wav',
  './audio/metronome-3-mid.wav',
  './audio/metronome-4-hi.wav',
  './audio/metronome-4-low.wav',
  './audio/metronome-4-mid.wav'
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
