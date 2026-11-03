'use strict';

(() => {
  const appRoot = document.documentElement;
  appRoot.classList.add('pwa-web');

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

  /*
   * Android / Chrome PWA install handling.
   *
   * Chrome decides whether the site is installable. We capture the
   * install event when Chrome says the site is eligible and expose
   * it globally so the UI can use it later if desired.
   */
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

  /*
   * Register immediately instead of waiting for window.load.
   * This gives Chrome the service worker as early as possible.
   */
  if (
    'serviceWorker' in navigator &&
    (
      location.protocol === 'https:' ||
      location.hostname === 'localhost' ||
      location.hostname === '127.0.0.1'
    )
  ) {
    navigator.serviceWorker.register('/service-worker.js', {
      scope: '/'
    })
      .then((registration) => {
        console.log(
          'Scores and Streams service worker registered:',
          registration.scope
        );

        if (registration.waiting) {
          registration.waiting.postMessage({
            type: 'SKIP_WAITING'
          });
        }

        registration.addEventListener('updatefound', () => {
          const worker = registration.installing;

          if (!worker) return;

          worker.addEventListener('statechange', () => {
            if (
              worker.state === 'installed' &&
              navigator.serviceWorker.controller
            ) {
              console.log(
                'Scores and Streams service worker updated.'
              );
            }
          });
        });
      })
      .catch((error) => {
        console.warn(
          'Scores and Streams service worker could not be registered:',
          error
        );
      });
  }

  /*
   * Expose a small diagnostic helper so we can verify the Android
   * installation state directly from the browser console.
   */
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
      manifest: !!document.querySelector('link[rel="manifest"]')
    };
  };
})();
