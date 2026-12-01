const CACHE_NAME = 'soulciety-stage-console-v56';
const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './manifest.json',
  './drive-catalog.json',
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
      .then((cache) => cache.addAll(ASSETS_TO_CACHE))
      .then(() => self.skipWaiting())
  );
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

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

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
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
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
        // Only page navigations may fall back to the app shell; assets must fail honestly
        return event.request.mode === 'navigate'
          ? caches.match('./index.html')
          : Response.error();
      });
    })
  );
});
