'use strict';

const CACHE_NAME = 'scores-and-streams-shell-v25';
const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/styles.css',
  '/renderer.js',
  '/format.js',
  '/web-api.js',
  '/pwa.js',
  '/roster-fix.css',
  '/boxing.js',
  '/boxing-bridge.js',
  '/manifest.webmanifest',
  '/icons/icon-180.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/stream-player.html',
  '/stream-player.js',
  '/web-stream-player.js',
  '/vendor/hls.min.js'
];

const NETWORK_FIRST_ASSETS = new Set([
  '/index.html',
  '/styles.css',
  '/renderer.js',
  '/format.js',
  '/web-api.js',
  '/pwa.js',
  '/roster-fix.css',
  '/boxing.js',
  '/boxing-bridge.js',
  '/manifest.webmanifest',
  '/stream-player.html',
  '/stream-player.js',
  '/web-stream-player.js'
]);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.allSettled(
        SHELL_ASSETS.map((asset) => cache.add(asset))
      ))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME)
              .then((cache) => cache.put('/', copy))
              .catch(() => {});
          }
          return response;
        })
        .catch(async () =>
          (await caches.match(request)) ||
          (await caches.match('/')) ||
          Response.error()
        )
    );
    return;
  }

  if (!SHELL_ASSETS.includes(url.pathname)) return;

  if (NETWORK_FIRST_ASSETS.has(url.pathname)) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME)
              .then((cache) => cache.put(url.pathname, copy))
              .catch(() => {});
          }
          return response;
        })
        .catch(async () =>
          (await caches.match(request)) ||
          (await caches.match(url.pathname)) ||
          Response.error()
        )
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME)
            .then((cache) => cache.put(request, copy))
            .catch(() => {});
        }
        return response;
      });
    })
  );
});
