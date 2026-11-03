'use strict';

(() => {
  const appRoot = document.documentElement;
  appRoot.classList.add('pwa-web');

  // Detect home-screen installations on Android/Chromium and iOS Safari.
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

  // GLASS_SCORES_INSTALLED_MODE_V1

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/service-worker.js').catch((error) => {
        console.warn('Glass Scores offline shell could not be registered:', error);
      });
    });
  }
})();
