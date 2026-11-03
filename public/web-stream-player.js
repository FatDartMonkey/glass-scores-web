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
        if (status) status.textContent = 'The stream session expired. Return to Glass Scores and try again.';
      }
    },
    toggleFullscreen(value) {
      const shouldEnter = value === undefined ? !document.fullscreenElement : !!value;
      const action = shouldEnter
        ? (document.fullscreenElement ? Promise.resolve() : document.documentElement.requestFullscreen())
        : (document.fullscreenElement ? document.exitFullscreen() : Promise.resolve());
      return Promise.resolve(action).then(() => !!document.fullscreenElement);
    },
    onFullscreenChange(callback) {
      if (typeof callback !== 'function') return;
      document.addEventListener('fullscreenchange', () => callback(!!document.fullscreenElement));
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
