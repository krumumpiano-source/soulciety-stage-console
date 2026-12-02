const APP_VERSION = '2.9.4';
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
    caches.open(CACHE_NAME)
      .then(async (cache) => {
        // Bypass HTTP cache for app shell so iOS/iPadOS PWAs never re-cache stale HTML
        await Promise.all(
          ASSETS_TO_CACHE.map((url) => {
            const isShell = SHELL_ASSETS.includes(url);
            return cache.add(isShell ? new Request(url, { cache: 'reload' }) : url);
          })
        );
      })
      .then(() => self.skipWaiting())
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

  // Never serve stale version.json from cache so update checks are always accurate
  if (isSameOrigin && reqUrl.pathname.endsWith('/version.json')) {
    event.respondWith(fetch(event.request, { cache: 'no-store' }));
    return;
  }

  const isNavigation =
    event.request.mode === 'navigate' ||
    (isSameOrigin && (reqUrl.pathname.endsWith('/') || reqUrl.pathname.endsWith('/index.html')));

  // Network-first (with short 2.5s timeout) for HTML navigation so installed PWAs update immediately when online,
  // while still launching instantly offline from CacheStorage.
  if (isNavigation) {
    event.respondWith(
      fetchWithTimeout(new Request(event.request.url, { cache: 'no-cache' }), 2500)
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
        })
        .catch(() =>
          caches.match(event.request, { ignoreSearch: true })
            .then((hit) => hit || caches.match('./index.html'))
        )
    );
    return;
  }

  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((cachedResponse) => {
      const networkFetch = fetch(event.request)
        .then((networkResponse) => {
          if (
            networkResponse &&
            networkResponse.status === 200 &&
            networkResponse.type === 'basic'
          ) {
            const clone = networkResponse.clone();
            event.waitUntil(
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone))
            );
          }
          return networkResponse;
        })
        .catch(() => null);

      if (cachedResponse) {
        event.waitUntil(networkFetch);
        return cachedResponse;
      }
      return networkFetch.then((res) => {
        if (res) return res;
        return Response.error();
      });
    })
  );
});
