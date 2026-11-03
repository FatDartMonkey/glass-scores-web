'use strict';

(() => {
  const appRoot = document.documentElement;
  appRoot.classList.add('pwa-web');

  const standaloneQuery = window.matchMedia
    ? window.matchMedia('(display-mode: standalone)')
    : null;

  function syncInstalledAppMode() {
    const installed = !!(standaloneQuery && standaloneQuery.matches)
      || window.navigator.standalone === true;
    appRoot.classList.toggle('pwa-installed', installed);
  }

  syncInstalledAppMode();

  if (standaloneQuery) {
    if (typeof standaloneQuery.addEventListener === 'function') {
      standaloneQuery.addEventListener('change', syncInstalledAppMode);
    } else if (typeof standaloneQuery.addListener === 'function') {
      standaloneQuery.addListener(syncInstalledAppMode);
    }
  }

  // Register the service worker. The manifest remains the source of truth
  // for Android/Chrome installation metadata.
  if ('serviceWorker' in navigator &&
      (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/service-worker.js', { scope: '/' })
        .then((registration) => {
          if (registration.waiting) registration.waiting.postMessage({ type: 'SKIP_WAITING' });
        })
        .catch((error) => {
          console.warn('Scores and Streams service worker could not be registered:', error);
        });
    });
  }
})();
