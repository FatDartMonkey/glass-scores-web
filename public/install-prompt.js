/*
 * install-prompt.js — custom "Add to Home Screen" modal.
 *
 *  - Phones only (Android phones + iPhone/iPad). Desktop never sees it.
 *  - Android / Chrome: captures `beforeinstallprompt`, suppresses the mini-infobar,
 *    shows the glass modal, and fires the native install prompt on "Install".
 *  - iOS / Safari: no install event exists, so it shows manual instructions.
 *  - Skipped when the app is already installed (standalone) or was snoozed.
 *
 * Self-contained: drop the file in, load it with <script defer>, and include the
 * matching CSS (pwa-install.css). It cooperates with pwa.js, which also listens
 * for `beforeinstallprompt` and shares the event on window.scoresStreamsInstallPrompt.
 */
(() => {
  'use strict';

  const CONFIG = {
    appName: 'Glass Streams',
    iconSrc: '/icons/icon-192.png?v=glass-streams-1',
    snoozeDays: 7,        // hide after "Not now" / dismissing the native prompt
    iosDelayMs: 2500,     // let the app paint before showing iOS instructions
    storageKey: 'installPromptSnoozedUntil'
  };

  // ---------- environment detection ----------
  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); // iPadOS 13+
  const isAndroidPhone = /Android/i.test(ua) && /Mobile/i.test(ua);
  const isMobileTarget = isIOS || isAndroidPhone;
  const isIOSSafari = isIOS && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);

  const standaloneQuery = window.matchMedia ? window.matchMedia('(display-mode: standalone)') : null;
  const isStandalone = () =>
    !!(standaloneQuery && standaloneQuery.matches) || window.navigator.standalone === true;

  // ---------- snooze (localStorage may be blocked, so always try/catch) ----------
  function isSnoozed() {
    try { return Date.now() < Number(localStorage.getItem(CONFIG.storageKey) || 0); }
    catch (e) { return false; }
  }
  function snooze() {
    try {
      localStorage.setItem(CONFIG.storageKey, String(Date.now() + CONFIG.snoozeDays * 864e5));
    } catch (e) { /* ignore */ }
  }
  const eligible = () => isMobileTarget && !isStandalone() && !isSnoozed();

  if (!isMobileTarget) return; // desktop: do nothing at all

  // ---------- modal DOM ----------
  let overlay = null;
  let lastFocus = null;

  const SHARE_ICON =
    '<svg class="ip-share" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">' +
    '<path d="M12 3v12M8 7l4-4 4 4M6 11H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-1" ' +
    'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const PLUS_ICON =
    '<svg class="ip-share" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">' +
    '<rect x="3" y="3" width="18" height="18" rx="4" fill="none" stroke="currentColor" stroke-width="2"/>' +
    '<path d="M12 8v8M8 12h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

  function build() {
    overlay = document.createElement('div');
    overlay.className = 'ip-overlay';
    overlay.hidden = true;
    overlay.innerHTML =
      '<div class="ip-card" role="dialog" aria-modal="true" aria-labelledby="ipTitle" aria-describedby="ipBody">' +
        '<button type="button" class="ip-close" aria-label="Close">×</button>' +
        '<div class="ip-head">' +
          '<img class="ip-icon" alt="" width="52" height="52">' +
          '<div><h2 class="ip-title" id="ipTitle"></h2><p class="ip-sub">Add it to your home screen</p></div>' +
        '</div>' +
        '<div class="ip-body" id="ipBody"></div>' +
        '<div class="ip-actions">' +
          '<button type="button" class="ip-btn ip-btn-ghost" data-ip="later">Not now</button>' +
          '<button type="button" class="ip-btn ip-btn-primary" data-ip="primary">Install</button>' +
        '</div>' +
      '</div>';
    overlay.querySelector('.ip-icon').src = CONFIG.iconSrc;
    overlay.querySelector('.ip-title').textContent = 'Install ' + CONFIG.appName;

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay || e.target.closest('.ip-close') || e.target.closest('[data-ip="later"]')) {
        close(true);
      } else if (e.target.closest('[data-ip="primary"]')) {
        onPrimary();
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && overlay && !overlay.hidden) close(true);
    });
    document.body.appendChild(overlay);
  }

  let mode = null; // 'android' | 'ios'

  function open(nextMode) {
    if (!document.body) return;
    if (!overlay) build();
    mode = nextMode;
    const body = overlay.querySelector('.ip-body');
    const primary = overlay.querySelector('[data-ip="primary"]');

    if (mode === 'ios') {
      const shareStep = isIOSSafari
        ? 'Tap the <strong>Share</strong> icon ' + SHARE_ICON + ' at the bottom of the screen.'
        : 'Tap the <strong>Share</strong> icon ' + SHARE_ICON + ' in the address bar (or the ⋯ menu).';
      body.innerHTML =
        '<ol class="ip-steps">' +
          '<li>' + shareStep + '</li>' +
          '<li>Scroll down and tap <strong>“Add to Home Screen”</strong> ' + PLUS_ICON + '</li>' +
          '<li>Tap <strong>Add</strong> in the top corner.</li>' +
        '</ol>';
      primary.textContent = 'Got it';
    } else {
      body.innerHTML =
        '<p class="ip-text">Get faster access to live scores and streams, full-screen, ' +
        'right from your home screen.</p>';
      primary.textContent = 'Install';
    }

    lastFocus = document.activeElement;
    overlay.hidden = false;
    requestAnimationFrame(() => {
      overlay.classList.add('ip-open');
      primary.focus({ preventScroll: true });
    });
  }

  function close(shouldSnooze) {
    if (!overlay || overlay.hidden) return;
    if (shouldSnooze) snooze();
    overlay.classList.remove('ip-open');
    const done = () => { overlay.hidden = true; };
    setTimeout(done, 220);
    if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus({ preventScroll: true });
  }

  // ---------- Android / Chrome: beforeinstallprompt ----------
  let deferredPrompt = window.scoresStreamsInstallPrompt || null; // pwa.js may have caught it first

  async function onPrimary() {
    if (mode === 'ios') { close(true); return; }
    const promptEvent = deferredPrompt || window.scoresStreamsInstallPrompt;
    if (!promptEvent) { close(false); return; }
    // A prompt event can only be used once.
    deferredPrompt = null;
    window.scoresStreamsInstallPrompt = null;
    close(false);
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (!choice || choice.outcome !== 'accepted') snooze();
    } catch (err) {
      console.warn('Install prompt failed:', err);
    }
  }

  function showAndroidIfReady() {
    if (!isAndroidPhone || !eligible()) return;
    deferredPrompt = deferredPrompt || window.scoresStreamsInstallPrompt || null;
    if (deferredPrompt) open('android');
  }

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();                       // suppress Chrome's mini-infobar
    deferredPrompt = event;
    window.scoresStreamsInstallPrompt = event;    // share with pwa.js
    showAndroidIfReady();
  });
  window.addEventListener('scores-streams-install-ready', showAndroidIfReady);
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    window.scoresStreamsInstallPrompt = null;
    close(false);
  });

  // ---------- iOS fallback: manual instructions ----------
  function startIOS() {
    if (!isIOS || !eligible()) return;
    setTimeout(() => { if (eligible()) open('ios'); }, CONFIG.iosDelayMs);
  }

  function init() {
    showAndroidIfReady(); // event may have fired before this script loaded
    startIOS();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();

  // Small manual hook, e.g. from a "Install app" menu item.
  window.showInstallPrompt = () => {
    if (isStandalone()) return;
    if (isIOS) open('ios');
    else if (deferredPrompt || window.scoresStreamsInstallPrompt) open('android');
  };
})();
