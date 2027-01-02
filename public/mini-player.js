'use strict';

// Universal Mini Player: persistent floating video player supporting single and
// dual simultaneous playback (e.g., movie + live game), corner snapping, drag,
// resize, instant swap without reloading, active audio routing, native PiP, and
// cross-page state handoff between / (Sports) and /movies.html.
(function () {
  if (window.GlassMiniPlayer) return;

  const STATE_KEY = 'gs-mini-player-state-v1';
  const SESSION_PREFIX = 'glass-scores-stream-';
  const DEFAULT_WIDTH = 380;
  const DUAL_WIDTH = 560;
  const MIN_WIDTH = 280;
  const MAX_WIDTH = 860;

  let state = loadState();
  let root = null;
  let refs = {};
  let dragCtx = null;
  let resizeCtx = null;
  let slotPlaying = { primary: false, secondary: false };
  let slotMuted = { primary: false, secondary: true };
  let currentVolume = typeof state.volume === 'number' ? state.volume : 1;
  let onMaximizeHandler = null;

  function loadState() {
    const fallback = {
      open: false,
      minimized: false,
      corner: 'br',
      width: DEFAULT_WIDTH,
      x: null,
      y: null,
      volume: 1,
      audioOwner: 'primary',
      primary: null,
      secondary: null
    };
    try {
      const saved = JSON.parse(localStorage.getItem(STATE_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        const merged = { ...fallback, ...saved };
        if (!['tl', 'tr', 'bl', 'br'].includes(merged.corner)) merged.corner = 'br';
        if (merged.audioOwner !== 'secondary') merged.audioOwner = 'primary';
        return merged;
      }
    } catch {}
    return fallback;
  }

  function persist() {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(state));
    } catch {}
  }

  function makeSessionId() {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === 'function') {
        return 'mini-' + window.crypto.randomUUID();
      }
    } catch {}
    return 'mini-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  function storeSessionPayload(payload) {
    if (!payload) return null;
    let sessionId = payload.sessionId;
    if (sessionId) {
      // Ensure the payload exists in localStorage under that ID so iframe can read it.
      try {
        if (!localStorage.getItem(SESSION_PREFIX + sessionId) && payload.streamPayload) {
          localStorage.setItem(SESSION_PREFIX + sessionId, JSON.stringify(payload.streamPayload));
        }
      } catch {}
    } else if (payload.streamPayload) {
      sessionId = makeSessionId();
      try {
        localStorage.setItem(SESSION_PREFIX + sessionId, JSON.stringify(payload.streamPayload));
      } catch {}
    }
    return {
      sessionId: sessionId || '',
      title: String(payload.title || payload.streamPayload?.title || 'Now Playing').slice(0, 120),
      subtitle: String(payload.subtitle || payload.streamPayload?.league || '').slice(0, 80),
      kind: payload.kind === 'movie' || payload.streamPayload?.movie ? 'movie' : 'sports',
      isLive: Boolean(payload.isLive ?? (!payload.streamPayload?.movie && payload.kind !== 'movie')),
      currentTime: Number(payload.currentTime || payload.streamPayload?.startTime || 0) || 0,
      sourceUrl: payload.sourceUrl || '',
      game: payload.game || payload.streamPayload?.multiViewGame || null,
      movieMeta: payload.movieMeta || null
    };
  }

  function iframeSrcFor(slotInfo) {
    if (!slotInfo) return 'about:blank';
    if (slotInfo.sessionId) {
      const qs = new URLSearchParams({ session: slotInfo.sessionId, mini: '1' });
      if (slotInfo.currentTime > 1 && slotInfo.kind === 'movie') {
        qs.set('t', String(Math.floor(slotInfo.currentTime)));
      }
      return '/stream-player.html?' + qs.toString();
    }
    return 'about:blank';
  }

  function svgIcon(pathD) {
    return `<svg viewBox="0 0 24 24" aria-hidden="true">${pathD}</svg>`;
  }

  function ensureDom() {
    if (root) return root;
    root = document.createElement('aside');
    root.id = 'gsMiniPlayer';
    root.className = 'gs-mini corner-' + state.corner;
    root.setAttribute('role', 'region');
    root.setAttribute('aria-label', 'Floating mini player');
    root.hidden = true;

    root.innerHTML = `
      <div class="gs-mini-bar" id="gsMiniDragHandle" title="Drag to reposition">
        <span class="gs-mini-badge" id="gsMiniBadge">MINI</span>
        <span class="gs-mini-title" id="gsMiniTitle">Ready</span>
        <div class="gs-mini-actions">
          <button type="button" class="gs-mini-btn" id="gsMiniSwapBtn" title="Swap main & secondary" aria-label="Swap main and secondary players" hidden>
            ${svgIcon('<path d="M7 10h14l-4-4"/><path d="M17 14H3l4 4"/>')}
          </button>
          <button type="button" class="gs-mini-btn" id="gsMiniPipBtn" title="Picture in Picture" aria-label="Picture in Picture">
            ${svgIcon('<rect x="3" y="5" width="18" height="14" rx="2"/><rect x="12" y="11" width="6" height="5" rx="1" fill="currentColor" stroke="none"/>')}
          </button>
          <button type="button" class="gs-mini-btn" id="gsMiniMinBtn" title="Minimize" aria-label="Minimize mini player">
            ${svgIcon('<line x1="6" y1="12" x2="18" y2="12"/>')}
          </button>
          <button type="button" class="gs-mini-btn" id="gsMiniMaxBtn" title="Expand to full player" aria-label="Expand to full player">
            ${svgIcon('<path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-3"/>')}
          </button>
          <button type="button" class="gs-mini-btn is-danger" id="gsMiniCloseBtn" title="Close mini player" aria-label="Close mini player">
            ${svgIcon('<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>')}
          </button>
        </div>
      </div>
      <div class="gs-mini-stage" id="gsMiniStage">
        <div class="gs-mini-slot" data-slot="primary" id="gsMiniSlotPrimary">
          <div class="gs-mini-slot-hud">
            <button type="button" class="gs-mini-slot-chip is-audio" id="gsMiniAudioPrimary" aria-label="Use audio from primary player"></button>
            <button type="button" class="gs-mini-slot-close" id="gsMiniClosePrimary" title="Close stream" aria-label="Close primary stream">×</button>
          </div>
          <iframe id="gsMiniFramePrimary" title="Mini player primary stream" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen></iframe>
        </div>
        <div class="gs-mini-slot" data-slot="secondary" id="gsMiniSlotSecondary" hidden>
          <div class="gs-mini-slot-hud">
            <button type="button" class="gs-mini-slot-chip" id="gsMiniAudioSecondary" aria-label="Use audio from secondary player"></button>
            <button type="button" class="gs-mini-slot-close" id="gsMiniCloseSecondary" title="Close secondary stream" aria-label="Close secondary stream">×</button>
          </div>
          <iframe id="gsMiniFrameSecondary" title="Mini player secondary stream" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen></iframe>
        </div>
      </div>
      <div class="gs-mini-controls">
        <button type="button" class="gs-mini-btn" id="gsMiniPlayBtn" title="Play / Pause" aria-label="Play or pause active player">
          ${svgIcon('<path d="M7 5v14l11-7z" fill="currentColor" stroke="none"/>')}
        </button>
        <button type="button" class="gs-mini-btn" id="gsMiniMuteBtn" title="Mute / Unmute" aria-label="Mute or unmute active player">
          ${svgIcon('<path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/>')}
        </button>
        <input type="range" class="gs-mini-vol" id="gsMiniVol" min="0" max="1" step="0.05" value="${currentVolume}" aria-label="Mini player volume">
        <span class="gs-mini-spacer"></span>
        <button type="button" class="gs-mini-pill-action" id="gsMiniSwapPill" hidden>⇄ Swap</button>
        <button type="button" class="gs-mini-pill-action" id="gsMiniFsBtn" title="Fullscreen">⛶</button>
        <div class="gs-mini-snap-row" aria-label="Snap to corner">
          <button type="button" class="gs-mini-snap-btn" data-corner="tl" title="Top left" aria-label="Snap to top left">↖</button>
          <button type="button" class="gs-mini-snap-btn" data-corner="tr" title="Top right" aria-label="Snap to top right">↗</button>
          <button type="button" class="gs-mini-snap-btn" data-corner="bl" title="Bottom left" aria-label="Snap to bottom left">↙</button>
          <button type="button" class="gs-mini-snap-btn" data-corner="br" title="Bottom right" aria-label="Snap to bottom right">↘</button>
        </div>
      </div>
      <div class="gs-mini-resize" id="gsMiniResizeHandle" title="Resize mini player" aria-hidden="true"></div>
    `;

    document.body.append(root);
    refs = {
      handle: root.querySelector('#gsMiniDragHandle'),
      badge: root.querySelector('#gsMiniBadge'),
      title: root.querySelector('#gsMiniTitle'),
      stage: root.querySelector('#gsMiniStage'),
      slotPrimary: root.querySelector('#gsMiniSlotPrimary'),
      slotSecondary: root.querySelector('#gsMiniSlotSecondary'),
      framePrimary: root.querySelector('#gsMiniFramePrimary'),
      frameSecondary: root.querySelector('#gsMiniFrameSecondary'),
      audioPrimary: root.querySelector('#gsMiniAudioPrimary'),
      audioSecondary: root.querySelector('#gsMiniAudioSecondary'),
      closePrimary: root.querySelector('#gsMiniClosePrimary'),
      closeSecondary: root.querySelector('#gsMiniCloseSecondary'),
      swapBtn: root.querySelector('#gsMiniSwapBtn'),
      swapPill: root.querySelector('#gsMiniSwapPill'),
      pipBtn: root.querySelector('#gsMiniPipBtn'),
      minBtn: root.querySelector('#gsMiniMinBtn'),
      maxBtn: root.querySelector('#gsMiniMaxBtn'),
      closeBtn: root.querySelector('#gsMiniCloseBtn'),
      playBtn: root.querySelector('#gsMiniPlayBtn'),
      muteBtn: root.querySelector('#gsMiniMuteBtn'),
      vol: root.querySelector('#gsMiniVol'),
      fsBtn: root.querySelector('#gsMiniFsBtn'),
      resize: root.querySelector('#gsMiniResizeHandle'),
      snapBtns: Array.from(root.querySelectorAll('.gs-mini-snap-btn'))
    };

    bindEvents();
    return root;
  }

  function postToSlot(slotName, msg) {
    const frame = slotName === 'secondary' ? refs.frameSecondary : refs.framePrimary;
    if (!frame || !frame.contentWindow) return;
    try {
      frame.contentWindow.postMessage(msg, location.origin);
    } catch {}
  }

  function applyAudioRouting() {
    const isDual = Boolean(state.primary && state.secondary);
    const owner = isDual ? state.audioOwner : (state.primary ? 'primary' : 'secondary');
    slotMuted.primary = owner !== 'primary';
    slotMuted.secondary = owner !== 'secondary';
    postToSlot('primary', { type: 'gs-mini-set-audio', muted: slotMuted.primary, volume: currentVolume });
    postToSlot('secondary', { type: 'gs-mini-set-audio', muted: slotMuted.secondary, volume: currentVolume });
    if (refs.audioPrimary) {
      refs.audioPrimary.classList.toggle('is-audio', !slotMuted.primary);
      const label = state.primary ? (state.primary.kind === 'movie' ? 'Movie' : 'Live') + ' · ' + state.primary.title : 'Primary';
      refs.audioPrimary.textContent = (!slotMuted.primary ? '🔊 ' : '🔇 ') + label;
    }
    if (refs.audioSecondary) {
      refs.audioSecondary.classList.toggle('is-audio', !slotMuted.secondary);
      const label = state.secondary ? (state.secondary.kind === 'movie' ? 'Movie' : 'Live') + ' · ' + state.secondary.title : 'Secondary';
      refs.audioSecondary.textContent = (!slotMuted.secondary ? '🔊 ' : '🔇 ') + label;
    }
  }

  function applyCorner(corner, clearFreePos = true) {
    if (!['tl', 'tr', 'bl', 'br'].includes(corner)) corner = 'br';
    state.corner = corner;
    if (clearFreePos) {
      state.x = null;
      state.y = null;
    }
    if (root) {
      root.classList.remove('corner-tl', 'corner-tr', 'corner-bl', 'corner-br');
      root.classList.add('corner-' + corner);
      if (clearFreePos) {
        root.style.left = '';
        root.style.top = '';
        root.style.right = '';
        root.style.bottom = '';
      }
      refs.snapBtns.forEach(btn => btn.classList.toggle('is-active', btn.dataset.corner === corner));
    }
    persist();
  }

  function applyWidth(w) {
    const maxW = Math.min(MAX_WIDTH, window.innerWidth - 24);
    const clamped = Math.max(MIN_WIDTH, Math.min(maxW, Math.round(w)));
    state.width = clamped;
    if (root && !state.minimized) root.style.width = clamped + 'px';
  }

  function renderUI(reloadPrimary = false, reloadSecondary = false) {
    ensureDom();
    const hasAny = Boolean(state.primary || state.secondary);
    root.hidden = !state.open || !hasAny;
    if (root.hidden) return;

    const isDual = Boolean(state.primary && state.secondary);
    root.classList.toggle('is-dual', isDual);
    root.classList.toggle('is-minimized', Boolean(state.minimized));

    if (!state.minimized) {
      if (typeof state.x === 'number' && typeof state.y === 'number') {
        root.style.left = Math.max(8, Math.min(window.innerWidth - 200, state.x)) + 'px';
        root.style.top = Math.max(8, Math.min(window.innerHeight - 100, state.y)) + 'px';
        root.style.right = 'auto';
        root.style.bottom = 'auto';
      } else {
        applyCorner(state.corner, true);
      }
      if (state.width && state.width > 0) applyWidth(state.width);
    }

    const active = state[state.audioOwner] || state.primary || state.secondary;
    if (refs.title) {
      refs.title.textContent = isDual
        ? `${state.primary.title}  +  ${state.secondary.title}`
        : (active ? active.title : 'Mini Player');
    }
    if (refs.badge) {
      const live = Boolean((state.primary && state.primary.isLive) || (state.secondary && state.secondary.isLive));
      refs.badge.textContent = isDual ? 'DUAL' : (live ? 'LIVE' : 'MINI');
      refs.badge.classList.toggle('is-live', live);
    }

    refs.slotPrimary.hidden = !state.primary;
    refs.slotSecondary.hidden = !state.secondary;
    refs.swapBtn.hidden = !isDual;
    refs.swapPill.hidden = !isDual;

    if (reloadPrimary && refs.framePrimary) {
      refs.framePrimary.src = state.primary ? iframeSrcFor(state.primary) : 'about:blank';
    }
    if (reloadSecondary && refs.frameSecondary) {
      refs.frameSecondary.src = state.secondary ? iframeSrcFor(state.secondary) : 'about:blank';
    }

    refs.minBtn.title = state.minimized ? 'Restore player' : 'Minimize player';
    refs.minBtn.setAttribute('aria-label', refs.minBtn.title);
    refs.minBtn.innerHTML = state.minimized
      ? svgIcon('<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>')
      : svgIcon('<line x1="6" y1="12" x2="18" y2="12"/>');

    if (refs.pipBtn) {
      refs.pipBtn.hidden = typeof document.pictureInPictureEnabled === 'boolean' && !document.pictureInPictureEnabled;
    }

    refs.snapBtns.forEach(btn => btn.classList.toggle('is-active', btn.dataset.corner === state.corner));
    applyAudioRouting();
  }

  function swapSlots() {
    if (!state.primary || !state.secondary) return;
    // Physically swap the live iframe elements inside the stage so playback continues
    // WITHOUT reloading either stream!
    const tmpData = state.primary;
    state.primary = state.secondary;
    state.secondary = tmpData;
    state.audioOwner = state.audioOwner === 'primary' ? 'secondary' : 'primary';

    // Swap DOM order via CSS order / slot references without touching iframe.src!
    const tmpFrame = refs.framePrimary;
    refs.framePrimary = refs.frameSecondary;
    refs.frameSecondary = tmpFrame;
    refs.slotPrimary.append(refs.framePrimary);
    refs.slotSecondary.append(refs.frameSecondary);

    persist();
    renderUI(false, false);
  }

  function snapToNearestCorner() {
    if (!root) return;
    const rect = root.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const top = cy < window.innerHeight / 2;
    const left = cx < window.innerWidth / 2;
    const corner = (top ? 't' : 'b') + (left ? 'l' : 'r');
    applyCorner(corner, true);
  }

  function bindEvents() {
    refs.closeBtn.addEventListener('click', () => close());
    refs.minBtn.addEventListener('click', () => toggleMinimize());
    refs.maxBtn.addEventListener('click', () => maximize());
    refs.swapBtn.addEventListener('click', () => swapSlots());
    refs.swapPill.addEventListener('click', () => swapSlots());

    refs.closePrimary.addEventListener('click', (e) => {
      e.stopPropagation();
      if (state.secondary) {
        state.primary = state.secondary;
        state.secondary = null;
        // Move secondary live iframe into primary slot without reload!
        const oldPrimary = refs.framePrimary;
        oldPrimary.src = 'about:blank';
        refs.framePrimary = refs.frameSecondary;
        refs.frameSecondary = oldPrimary;
        refs.slotPrimary.append(refs.framePrimary);
        refs.slotSecondary.append(refs.frameSecondary);
        state.audioOwner = 'primary';
        applyWidth(DEFAULT_WIDTH);
        persist();
        renderUI(false, false);
      } else {
        close();
      }
    });

    refs.closeSecondary.addEventListener('click', (e) => {
      e.stopPropagation();
      state.secondary = null;
      if (refs.frameSecondary) refs.frameSecondary.src = 'about:blank';
      state.audioOwner = 'primary';
      applyWidth(DEFAULT_WIDTH);
      persist();
      renderUI(false, false);
    });

    refs.audioPrimary.addEventListener('click', () => setAudioOwner('primary'));
    refs.audioSecondary.addEventListener('click', () => setAudioOwner('secondary'));

    refs.playBtn.addEventListener('click', () => {
      const owner = state.primary && state.secondary ? state.audioOwner : 'primary';
      postToSlot(owner, { type: 'gs-mini-toggle-play' });
    });

    refs.muteBtn.addEventListener('click', () => {
      const owner = state.primary && state.secondary ? state.audioOwner : 'primary';
      slotMuted[owner] = !slotMuted[owner];
      postToSlot(owner, { type: 'gs-mini-set-audio', muted: slotMuted[owner], volume: currentVolume });
      refs.muteBtn.classList.toggle('is-active', slotMuted[owner]);
    });

    refs.vol.addEventListener('input', () => {
      currentVolume = Number(refs.vol.value);
      state.volume = currentVolume;
      const owner = state.primary && state.secondary ? state.audioOwner : 'primary';
      slotMuted[owner] = currentVolume === 0;
      postToSlot(owner, { type: 'gs-mini-set-audio', muted: slotMuted[owner], volume: currentVolume });
      persist();
    });

    refs.pipBtn.addEventListener('click', () => {
      const owner = state.primary && state.secondary ? state.audioOwner : 'primary';
      postToSlot(owner, { type: 'gs-mini-pip' });
    });

    refs.fsBtn.addEventListener('click', () => {
      if (document.fullscreenElement === root) {
        document.exitFullscreen?.().catch(() => {});
      } else {
        root.requestFullscreen?.().catch(() => {
          const owner = state.primary && state.secondary ? state.audioOwner : 'primary';
          postToSlot(owner, { type: 'gs-mini-fullscreen' });
        });
      }
    });

    refs.snapBtns.forEach(btn => {
      btn.addEventListener('click', () => applyCorner(btn.dataset.corner, true));
    });

    // Drag to reposition
    refs.handle.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      if (window.innerWidth <= 640) return;
      const rect = root.getBoundingClientRect();
      dragCtx = {
        pointerId: e.pointerId,
        offsetX: e.clientX - rect.left,
        offsetY: e.clientY - rect.top
      };
      root.classList.add('is-dragging');
      root.style.left = rect.left + 'px';
      root.style.top = rect.top + 'px';
      root.style.right = 'auto';
      root.style.bottom = 'auto';
      refs.handle.setPointerCapture?.(e.pointerId);
    });

    window.addEventListener('pointermove', (e) => {
      if (dragCtx && e.pointerId === dragCtx.pointerId) {
        const nextX = Math.max(8, Math.min(window.innerWidth - 120, e.clientX - dragCtx.offsetX));
        const nextY = Math.max(8, Math.min(window.innerHeight - 60, e.clientY - dragCtx.offsetY));
        state.x = nextX;
        state.y = nextY;
        root.style.left = nextX + 'px';
        root.style.top = nextY + 'px';
      } else if (resizeCtx && e.pointerId === resizeCtx.pointerId) {
        const deltaX = e.clientX - resizeCtx.startX;
        applyWidth(resizeCtx.startWidth + deltaX);
      }
    });

    window.addEventListener('pointerup', (e) => {
      if (dragCtx && e.pointerId === dragCtx.pointerId) {
        dragCtx = null;
        root.classList.remove('is-dragging');
        snapToNearestCorner();
      }
      if (resizeCtx && e.pointerId === resizeCtx.pointerId) {
        resizeCtx = null;
        root.classList.remove('is-resizing');
        persist();
      }
    });

    // Resize handle
    refs.resize.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const rect = root.getBoundingClientRect();
      resizeCtx = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startWidth: rect.width
      };
      root.classList.add('is-resizing');
      refs.resize.setPointerCapture?.(e.pointerId);
    });

    // Listen for player state reports & pop-to-mini requests from iframes
    window.addEventListener('message', (e) => {
      if (e.origin !== location.origin || !e.data || typeof e.data !== 'object') return;
      const d = e.data;
      if (d.type === 'gs-mini-progress') {
        const slot = e.source === refs.frameSecondary?.contentWindow ? 'secondary' : (e.source === refs.framePrimary?.contentWindow ? 'primary' : null);
        if (!slot || !state[slot]) return;
        if (Number.isFinite(d.currentTime)) state[slot].currentTime = d.currentTime;
        slotPlaying[slot] = Boolean(d.playing);
        if (slot === state.audioOwner || !state.secondary) {
          refs.playBtn.innerHTML = slotPlaying[slot]
            ? svgIcon('<rect x="6.5" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/><rect x="13.5" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/>')
            : svgIcon('<path d="M7 5v14l11-7z" fill="currentColor" stroke="none"/>');
        }
        persist();
      } else if (d.type === 'gs-open-mini-player' && d.payload) {
        // Close parent cinema modal cleanly if open, then launch mini player.
        const cinema = document.getElementById('cinema');
        if (cinema && cinema.open) {
          const frame = document.getElementById('cinemaFrame');
          if (frame) frame.src = 'about:blank';
          cinema.close();
        }
        const sportCinema = document.getElementById('sportCinemaPlayer');
        if (sportCinema && sportCinema.open) {
          const frame = document.getElementById('sportCinemaFrame');
          if (frame) frame.src = 'about:blank';
          sportCinema.close();
        }
        openPrimary(d.payload);
      }
    });

    window.addEventListener('resize', () => {
      if (state.open && !state.minimized && state.width) applyWidth(state.width);
    });
  }

  function openPrimary(payload) {
    const item = storeSessionPayload(payload);
    if (!item) return false;
    state.primary = item;
    state.open = true;
    state.minimized = false;
    if (!state.secondary) {
      state.audioOwner = 'primary';
      if (!state.width || state.width > 520) state.width = DEFAULT_WIDTH;
    }
    persist();
    renderUI(true, false);
    return true;
  }

  function openSecondary(payload) {
    const item = storeSessionPayload(payload);
    if (!item) return false;
    if (!state.primary) return openPrimary(payload);
    state.secondary = item;
    state.open = true;
    state.minimized = false;
    state.width = Math.max(state.width || DEFAULT_WIDTH, DUAL_WIDTH);
    persist();
    renderUI(false, true);
    return true;
  }

  function setAudioOwner(slotName) {
    if (slotName !== 'primary' && slotName !== 'secondary') return;
    if (!state[slotName]) return;
    state.audioOwner = slotName;
    persist();
    applyAudioRouting();
  }

  function toggleMinimize(force) {
    state.minimized = typeof force === 'boolean' ? force : !state.minimized;
    persist();
    renderUI(false, false);
  }

  function maximize() {
    const target = state.primary || state.secondary;
    if (!target) return close();
    if (typeof onMaximizeHandler === 'function') {
      const handled = onMaximizeHandler(target);
      if (handled) {
        close();
        return;
      }
    }
    if (target.sessionId) {
      // Navigate to full cinema dialog on the same page if available.
      const sportCinema = document.getElementById('sportCinemaPlayer');
      const sportFrame = document.getElementById('sportCinemaFrame');
      const movieCinema = document.getElementById('cinema');
      const movieFrame = document.getElementById('cinemaFrame');
      const qs = new URLSearchParams({ session: target.sessionId });
      if (target.currentTime > 1 && target.kind === 'movie') qs.set('t', String(Math.floor(target.currentTime)));
      const url = '/stream-player.html?' + qs.toString();
      if (target.kind === 'sports' && sportCinema && sportFrame) {
        close();
        sportFrame.src = url;
        sportCinema.showModal();
        return;
      }
      if (target.kind === 'movie' && movieCinema && movieFrame) {
        close();
        movieFrame.src = url;
        movieCinema.showModal();
        return;
      }
      close();
      location.assign(url);
    }
  }

  function close() {
    state.open = false;
    state.primary = null;
    state.secondary = null;
    state.minimized = false;
    state.audioOwner = 'primary';
    persist();
    if (refs.framePrimary) refs.framePrimary.src = 'about:blank';
    if (refs.frameSecondary) refs.frameSecondary.src = 'about:blank';
    if (root) root.hidden = true;
  }

  function restoreOnLoad() {
    if (!state.open || (!state.primary && !state.secondary)) return;
    ensureDom();
    renderUI(Boolean(state.primary), Boolean(state.secondary));
  }

  const api = {
    openPrimary,
    openSecondary,
    swap: swapSlots,
    setAudioOwner,
    minimize: () => toggleMinimize(true),
    restore: () => toggleMinimize(false),
    toggleMinimize,
    maximize,
    close,
    setCorner: (c) => applyCorner(c, true),
    onMaximize: (fn) => { onMaximizeHandler = fn; },
    getState: () => ({ ...state })
  };

  window.GlassMiniPlayer = api;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', restoreOnLoad);
  } else {
    restoreOnLoad();
  }
})();
