'use strict';

(() => {
  const appRoot = document.documentElement;
  appRoot.classList.add('pwa-web');

  const rosterStyles = document.createElement('link');
  rosterStyles.rel = 'stylesheet';
  rosterStyles.href = '/roster-fix.css?v=20261103-3';
  document.head.appendChild(rosterStyles);

  const mojibakeReplacements = [
    ['\u00e2\u2020\u0090', '←'], ['\u00e2\u2020\u2019', '→'], ['\u00e2\u2014\u20ac', '◀'],
    ['\u00e2\u02dc\u2020', '☆'], ['\u00e2\u0161\u2122', '⚙'], ['\u00c3\u2014', '×'],
    ['\u00e2\u2020\u0091', '↑'], ['\u00e2\u2020\u0093', '↓'], ['\u00e2\u2020\u201d', '↔'],
    ['\u00e2\u20ac\u201d', '—'], ['\u00e2\u20ac\u2013', '–'], ['\u00e2\u20ac\u00a6', '…'],
    ['\u00c2\u00b7', '·'], ['\u00c2\u00a0', ' '], ['\u00e2\u0098\u2020', '†'],
    ['\u00e2\u0098\u2021', '‡'], ['\u00e2\u0098\u2026', '…'], ['\u00e2\u0098\u2020', '†'],
    ['\u00e2\u0098\u2020', '†']
  ];

  function repairText(value) {
    let result = String(value || '');
    for (const [bad, good] of mojibakeReplacements) result = result.split(bad).join(good);
    return result;
  }

  function repairNode(node) {
    if (!node) return;
    if (node.nodeType === Node.TEXT_NODE) {
      const repaired = repairText(node.nodeValue);
      if (repaired !== node.nodeValue) node.nodeValue = repaired;
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE && node.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let current;
    while ((current = walker.nextNode())) nodes.push(current);
    for (const textNode of nodes) {
      const repaired = repairText(textNode.nodeValue);
      if (repaired !== textNode.nodeValue) textNode.nodeValue = repaired;
    }
  }

  repairNode(document.documentElement);
  if (typeof MutationObserver === 'function') {
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) repairNode(node);
        if (record.type === 'characterData') repairNode(record.target);
      }
    });
    observer.observe(document.documentElement, { childList: true, characterData: true, subtree: true });
  }

  let deferredInstallPrompt = null;
  const standaloneQuery = window.matchMedia ? window.matchMedia('(display-mode: standalone)') : null;
  function isStandalone() {
    return !!(standaloneQuery && standaloneQuery.matches) || window.navigator.standalone === true;
  }
  function syncInstalledAppMode() { appRoot.classList.toggle('pwa-installed', isStandalone()); }
  syncInstalledAppMode();
  if (standaloneQuery) {
    if (typeof standaloneQuery.addEventListener === 'function') standaloneQuery.addEventListener('change', syncInstalledAppMode);
    else if (typeof standaloneQuery.addListener === 'function') standaloneQuery.addListener(syncInstalledAppMode);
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
    if (!('serviceWorker' in navigator) || !window.isSecureContext) return null;
    try {
      const registration = await navigator.serviceWorker.register(`/service-worker.js?v=25`, { scope: '/' });
      console.log('Scores and Streams service worker registered:', registration.scope);
      if (registration.waiting) registration.waiting.postMessage({ type: 'SKIP_WAITING' });
      registration.addEventListener('updatefound', () => {
        const worker = registration.installing;
        if (!worker) return;
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed') console.log('Scores and Streams service worker installed/updated.');
        });
      });
      return registration;
    } catch (error) {
      console.warn('Scores and Streams service worker could not be registered:', error);
      return null;
    }
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[data-glass-loader="${src}"]`);
      if (existing) { resolve(); return; }
      const script = document.createElement('script');
      script.src = src;
      script.defer = true;
      script.dataset.glassLoader = src;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error(`Could not load ${src}`));
      document.head.appendChild(script);
    });
  }

  function loadStylesheet(href, id) {
    return new Promise((resolve, reject) => {
      if (id && document.getElementById(id)) { resolve(); return; }
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      if (id) link.id = id;
      link.href = href;
      link.onload = () => resolve();
      link.onerror = () => reject(new Error(`Could not load ${href}`));
      document.head.appendChild(link);
    });
  }

  async function loadBoxingSystem() {
    try {
      await loadStylesheet('/boxing.css?v=boxing-db-v1', 'glass-boxing-system-style');
      await loadScript('/boxing-bridge.js?v=boxing-db-v1');
      await loadScript('/boxing.js?v=boxing-db-v1');
    } catch (error) {
      console.warn('Scores and Streams boxing system could not be loaded:', error);
    }
  }

  async function loadF1StreamConsistency() {
    try {
      await loadScript('/f1-stream-card-consistency.js?v=f1-card-v1');
    } catch (error) {
      console.warn('Scores and Streams F1 stream card consistency system could not be loaded:', error);
    }
  }

  registerServiceWorker();
  loadBoxingSystem();
  loadF1StreamConsistency();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', registerServiceWorker, { once: true });
    document.addEventListener('DOMContentLoaded', loadBoxingSystem, { once: true });
    document.addEventListener('DOMContentLoaded', loadF1StreamConsistency, { once: true });
  }

  window.scoresStreamsPwaStatus = async function () {
    let registration = null;
    try {
      if ('serviceWorker' in navigator) registration = await navigator.serviceWorker.getRegistration('/');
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
