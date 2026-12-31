'use strict';

(() => {
  const KEY = 'glass-scores-stream-';
  let closeCallback = null;

  function loadPayload() {
    const id = new URLSearchParams(location.search).get('session') || '';
    if (!/^[a-zA-Z0-9-]{8,80}$/.test(id)) return null;
    const key = KEY + id;
    let payload = null;
    try { payload = JSON.parse(localStorage.getItem(key) || 'null'); } catch (_) {}
    try { localStorage.removeItem(key); } catch (_) {}
    return payload;
  }

  const backButton = document.getElementById('returnToScores');
  if (backButton) {
    backButton.addEventListener('click', () => {
      if (window.parent && window.parent !== window) {
        try {
          window.parent.postMessage({ type: 'glass-scores-nuvio-player-close' }, location.origin);
          return;
        } catch (_) {}
      }
      if (history.length > 1) history.back();
      else location.assign('/');
    });
  }

  window.streamPlayer = {
    onLoad(callback) {
      if (typeof callback !== 'function') return;
      const payload = loadPayload();
      if (payload) callback(payload);
      else {
        const status = document.getElementById('playerStatus');
        if (status) status.textContent = 'The stream session expired. Return to Glass Streams and try again.';
      }
    },
    async toggleFullscreen(value) {
      const video = document.getElementById('playerVideo');
      const getNativeEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;
      const isVideoFullscreen = () => !!(video && video.webkitDisplayingFullscreen);
      const nativeActive = !!getNativeEl() || isVideoFullscreen();
      const fallbackActive = document.body.classList.contains('fullscreen') && !nativeActive;
      const shouldEnter = value === undefined ? !(nativeActive || fallbackActive) : !!value;
      const root = document.documentElement;

      try {
        if (shouldEnter && !nativeActive) {
          if (typeof root.requestFullscreen === 'function') {
            await root.requestFullscreen();
          } else if (typeof root.webkitRequestFullscreen === 'function') {
            await root.webkitRequestFullscreen();
          } else if (video && typeof video.webkitEnterFullscreen === 'function') {
            video.webkitEnterFullscreen();
          }
        } else if (!shouldEnter && nativeActive) {
          if (getNativeEl()) {
            if (typeof document.exitFullscreen === 'function') {
              await document.exitFullscreen();
            } else if (typeof document.webkitExitFullscreen === 'function') {
              await document.webkitExitFullscreen();
            }
          } else if (isVideoFullscreen() && typeof video.webkitExitFullscreen === 'function') {
            video.webkitExitFullscreen();
          }
        }
      } catch (err) {
        // On iPhone Safari / embedded iframes where element fullscreen is denied,
        // try native video fullscreen before falling back to CSS viewport fullscreen.
        if (shouldEnter && video && typeof video.webkitEnterFullscreen === 'function' && !isVideoFullscreen()) {
          try { video.webkitEnterFullscreen(); } catch (_) {}
        }
      }

      const active = shouldEnter ? (!!getNativeEl() || isVideoFullscreen() || true) : false;
      document.body.classList.toggle('fullscreen', active);
      document.documentElement.classList.toggle('stream-fullscreen', active);
      return active;
    },
    onFullscreenChange(callback) {
      if (typeof callback !== 'function') return;
      const video = document.getElementById('playerVideo');
      const emit = () => {
        const active = !!(
          document.fullscreenElement ||
          document.webkitFullscreenElement ||
          (video && video.webkitDisplayingFullscreen)
        );
        callback(active);
      };
      document.addEventListener('fullscreenchange', emit);
      document.addEventListener('webkitfullscreenchange', emit);
      if (video) {
        video.addEventListener('webkitbeginfullscreen', () => callback(true));
        video.addEventListener('webkitendfullscreen', () => callback(false));
      }
    }
  };

  window.addEventListener('pagehide', () => {
    try {
      if (window.opener && !window.opener.closed) {
        window.opener.postMessage({ type: 'glass-scores-player-closed', payload: null }, location.origin);
      }
    } catch (_) {}
  });
})();
