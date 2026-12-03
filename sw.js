const APP_VERSION = '2.17.19';
const CACHE_NAME = `soulciety-stage-console-v${APP_VERSION}`;
const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './drive-catalog.json'
];
const ASSETS_TO_CACHE = [
  ...SHELL_ASSETS,
  './icon-180.png',
  './icon-192.png',
  './icon-512.png',
  './audio/sfx-bell-tree-up.wav',
  './audio/sfx-bell-tree-down.wav',
  './audio/sfx-applause.wav',
  './audio/sfx-cymbal-swell.wav',
  './audio/sfx-reverse-crash.wav',
  './audio/sfx-drum-roll.wav',
  './audio/sfx-sub-boom.wav',
  './audio/sfx-air-horn.wav',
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
      // Cache all app shell & bundled audio assets; do NOT force skipWaiting() here
      // so turning Wi-Fi on never unexpectedly reloads the live console.
      await Promise.all(
        ASSETS_TO_CACHE.map((url) => {
          const isShell = SHELL_ASSETS.includes(url);
          return cache.add(isShell ? new Request(url, { cache: 'reload' }) : url);
        })
      );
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

  // Cache-First for HTML navigation: launches INSTANTLY whether Wi-Fi is ON, OFF, or local mixer Wi-Fi without internet.
  // Silently checks network in background (with short timeout) only if not cached yet.
  if (isNavigation) {
    event.respondWith(
      caches.match(event.request, { ignoreSearch: true })
        .then((hit) => hit || caches.match('./index.html'))
        .then((cached) => {
          if (cached) return cached;
          return fetchWithTimeout(new Request(event.request.url, { cache: 'no-cache' }), 4000)
            .then((networkResponse) => {
              if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
                const clone = networkResponse.clone();
                event.waitUntil(
                  caches.open(CACHE_NAME).then((cache) => Promise.all([
                    cache.put(event.request.url, clone.clone()),
                    cache.put('./index.html', clone)
                  ]))
                );
              }
              return networkResponse;
            });
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // Pure Cache-First for all same-origin static assets (.wav, .png, .json):
  // Zero redundant background network requests when Wi-Fi is ON!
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
