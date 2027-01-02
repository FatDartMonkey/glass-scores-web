'use strict';

(() => {
  const TV_KEY = 'gs-tv-mode-v1';
  const PU = window.GlassProfileUtils || null;
  let enabled = false;
  let badge = null;
  let gamepadTimer = null;
  let lastGamepadMoveAt = 0;

  function loadState() {
    try {
      const saved = localStorage.getItem(TV_KEY);
      if (saved === '1') return true;
      if (saved === '0') return false;
      if (PU && PU.isLikelyTvUserAgent(navigator.userAgent)) return true;
      return false;
    } catch (_) {
      return false;
    }
  }

  function saveState(val) {
    try { localStorage.setItem(TV_KEY, val ? '1' : '0'); } catch (_) {}
  }

  function ensureBadge() {
    if (badge) return badge;
    badge = document.createElement('div');
    badge.className = 'gs-tv-badge';
    badge.textContent = 'TV Mode · Arrow keys / D-Pad · Esc to exit';
    document.body.appendChild(badge);
    return badge;
  }

  function getFocusable() {
    const sel = 'button:not([disabled]):not([hidden]), a[href]:not([hidden]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex="0"]';
    return Array.from(document.querySelectorAll(sel)).filter((el) => {
      if (el.closest('[hidden]') || el.closest('dialog:not([open])')) return false;
      const r = el.getBoundingClientRect();
      return r.width > 4 && r.height > 4 && getComputedStyle(el).visibility !== 'hidden';
    });
  }

  function moveSpatialFocus(dir) {
    const items = getFocusable();
    if (!items.length) return;
    const current = document.activeElement;
    if (!current || !items.includes(current)) {
      items[0].focus();
      items[0].scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
      return;
    }
    const cr = current.getBoundingClientRect();
    const cx = cr.left + cr.width / 2;
    const cy = cr.top + cr.height / 2;
    let best = null;
    let bestScore = Infinity;

    for (const el of items) {
      if (el === current) continue;
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const dx = x - cx;
      const dy = y - cy;
      let valid = false;
      let primary = 0;
      let ortho = 0;
      if (dir === 'right' && dx > 8) { valid = true; primary = dx; ortho = Math.abs(dy); }
      else if (dir === 'left' && dx < -8) { valid = true; primary = -dx; ortho = Math.abs(dy); }
      else if (dir === 'down' && dy > 8) { valid = true; primary = dy; ortho = Math.abs(dx); }
      else if (dir === 'up' && dy < -8) { valid = true; primary = -dy; ortho = Math.abs(dx); }
      if (!valid) continue;
      const score = primary + ortho * 2.4;
      if (score < bestScore) {
        bestScore = score;
        best = el;
      }
    }
    if (best) {
      best.focus();
      best.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    }
  }

  function startGamepadPoll() {
    if (gamepadTimer) return;
    gamepadTimer = setInterval(() => {
      if (!enabled || !navigator.getGamepads) return;
      const now = Date.now();
      if (now - lastGamepadMoveAt < 180) return;
      const pads = navigator.getGamepads();
      for (const p of pads) {
        if (!p) continue;
        const up = (p.buttons[12] && p.buttons[12].pressed) || p.axes[1] < -0.65;
        const down = (p.buttons[13] && p.buttons[13].pressed) || p.axes[1] > 0.65;
        const left = (p.buttons[14] && p.buttons[14].pressed) || p.axes[0] < -0.65;
        const right = (p.buttons[15] && p.buttons[15].pressed) || p.axes[0] > 0.65;
        const ok = p.buttons[0] && p.buttons[0].pressed;
        const back = p.buttons[1] && p.buttons[1].pressed;
        if (up) { moveSpatialFocus('up'); lastGamepadMoveAt = now; break; }
        if (down) { moveSpatialFocus('down'); lastGamepadMoveAt = now; break; }
        if (left) { moveSpatialFocus('left'); lastGamepadMoveAt = now; break; }
        if (right) { moveSpatialFocus('right'); lastGamepadMoveAt = now; break; }
        if (ok && document.activeElement) { document.activeElement.click(); lastGamepadMoveAt = now + 120; break; }
        if (back) { history.back(); lastGamepadMoveAt = now + 200; break; }
      }
    }, 60);
  }

  function setEnabled(next) {
    enabled = Boolean(next);
    document.body.classList.toggle('gs-tv-mode', enabled);
    saveState(enabled);
    if (enabled) {
      ensureBadge();
      startGamepadPoll();
      const first = getFocusable()[0];
      if (first) first.focus();
    }
    window.dispatchEvent(new CustomEvent('gs-tv-mode-change', { detail: { enabled } }));
  }

  document.addEventListener('keydown', (e) => {
    if (!enabled) return;
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); moveSpatialFocus('right'); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); moveSpatialFocus('left'); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); moveSpatialFocus('down'); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); moveSpatialFocus('up'); }
    else if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
      setEnabled(false);
    }
  });

  window.addEventListener('DOMContentLoaded', () => {
    setEnabled(loadState());
  });

  window.GlassTvMode = {
    isEnabled: () => enabled,
    setEnabled,
    toggle: () => setEnabled(!enabled),
    move: moveSpatialFocus
  };
})();
