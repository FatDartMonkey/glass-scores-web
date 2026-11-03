'use strict';

(() => {
  const appRoot = document.documentElement;
  appRoot.classList.add('pwa-web');

  // Load the roster/card layout fixes separately so Android Chrome does not
  // keep an older monolithic stylesheet cached after a web deployment.
  const rosterStyles = document.createElement('link');
  rosterStyles.rel = 'stylesheet';
  rosterStyles.href = '/roster-fix.css?v=20261103-2';
  document.head.appendChild(rosterStyles);

  let deferredInstallPrompt = null;

  const standaloneQuery = window.matchMedia
    ? window.matchMedia('(display-mode: standalone)')
    : null;

  function isStandalone() {
    return !!(standaloneQuery && standaloneQuery.matches)
      || window.navigator.standalone === true;
  }

  function syncInstalledAppMode() {
    appRoot.classList.toggle('pwa-installed', isStandalone());
  }

  syncInstalledAppMode();

  if (standaloneQuery) {
    if (typeof standaloneQuery.addEventListener === 'function') {
      standaloneQuery.addEventListener('change', syncInstalledAppMode);
    } else if (typeof standaloneQuery.addListener === 'function') {
      standaloneQuery.addListener(syncInstalledAppMode);
    }
  }

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    window.scoresStreamsInstallPrompt = event;
    window.dispatchEvent(new CustomEvent('scores-streams-install-ready'));
    console.log('Scores and Streams: Android install prompt is available.');
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    window.scoresStreamsInstallPrompt = null;
    window.dispatchEvent(new CustomEvent('scores-streams-installed'));
    console.log('Scores and Streams: PWA installed.');
  });

  async function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return null;
    if (!window.isSecureContext) return null;

    try {
      const registration = await navigator.serviceWorker.register(
        `/service-worker.js?v=15`,
        { scope: '/' }
      );

      console.log(
        'Scores and Streams service worker registered:',
        registration.scope
      );

      if (registration.waiting) {
        registration.waiting.postMessage({ type: 'SKIP_WAITING' });
      }

      registration.addEventListener('updatefound', () => {
        const worker = registration.installing;
        if (!worker) return;

        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed') {
            console.log('Scores and Streams service worker installed/updated.');
          }
        });
      });

      return registration;
    } catch (error) {
      console.warn(
        'Scores and Streams service worker could not be registered:',
        error
      );
      return null;
    }
  }

  registerServiceWorker();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', registerServiceWorker, { once: true });
  }

  window.scoresStreamsPwaStatus = async function () {
    let registration = null;

    try {
      if ('serviceWorker' in navigator) {
        registration = await navigator.serviceWorker.getRegistration('/');
      }
    } catch (_) {}

    return {
      secureContext: window.isSecureContext,
      protocol: location.protocol,
      standalone: isStandalone(),
      serviceWorkerSupported: 'serviceWorker' in navigator,
      serviceWorkerRegistered: !!registration,
      serviceWorkerControlling: !!navigator.serviceWorker.controller,
      installPromptAvailable: !!deferredInstallPrompt,
      manifest: !!document.querySelector('link[rel="manifest"]'),
      manifestUrl: document.querySelector('link[rel="manifest"]')?.href || null
    };
  };
})();
