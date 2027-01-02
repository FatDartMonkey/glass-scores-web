'use strict';

(() => {
  const SNAPSHOT_KEY = 'scores-and-streams-multiview-games-v1';
  const CHANNELS_KEY = 'scores-and-streams-multiview-channels-v1';
  const embeddedBackLink = document.querySelector('.mv-back');
  if (embeddedBackLink && window.parent !== window) {
    embeddedBackLink.addEventListener('click', (event) => {
      event.preventDefault();
      window.parent.postMessage({ type: 'scores-multiview-close' }, location.origin);
    });
  }

  const els = {
    grid: document.getElementById('playerGrid'),
    add: document.getElementById('addGameBtn'),
    stopAll: document.getElementById('stopAllBtn'),
    summary: document.getElementById('mvSummary'),
    globalStatus: document.getElementById('mvGlobalStatus'),
    picker: document.getElementById('gamePicker'),
    closePicker: document.getElementById('closePickerBtn'),
    search: document.getElementById('gameSearch'),
    list: document.getElementById('gameList'),
    gameCount: document.getElementById('gameCount'),
    layoutButtons: Array.from(document.querySelectorAll('[data-layout]')),
    fullscreen: document.getElementById('fullscreenBtn'),
    exitFullscreen: document.getElementById('exitFullscreenBtn'),
    tvMode: document.getElementById('tvModeBtn'),
    tvHelp: document.getElementById('tvCastHelp'),
    closeTvHelp: document.getElementById('closeTvCastHelp'),
    startTvCast: document.getElementById('startTvCastBtn'),
    clutchFill: document.getElementById('mvClutchFillBtn'),
    hoverAudio: document.getElementById('mvHoverAudioBtn'),
    qualityCap: document.getElementById('mvQualityCap'),
    saveLayout: document.getElementById('mvSaveLayoutBtn'),
    loadLayout: document.getElementById('mvLoadLayoutBtn')
  };

  const SA = window.GlassSportsAdvancedUtils || null;
  const SAVED_LAYOUT_KEY = 'gs-multiview-layouts-v1';

  let layoutMode = '2'; // '2' | 'focus' | '4'
  let layout = 2;
  let hoverAudioEnabled = false;
  let maxQualityHeight = 0; // 0 = auto
  let dragSourceIndex = null;
  let targetSlot = null;
  let audioOwner = null;
  let resolveQueue = Promise.resolve();
  let pseudoFullscreen = false;
  let idleTimer = null;
  let games = readGames();
  let channels = readChannels();
  const slots = [null, null, null, null];

  function readChannels() {
    try {
      const raw = JSON.parse(localStorage.getItem(CHANNELS_KEY) || '[]');
      if (!Array.isArray(raw)) return [];
      return raw.filter((channel) =>
        channel && channel.id && channel.isStreamChannel === true &&
        ((Array.isArray(channel.catalogCandidates) && channel.catalogCandidates.length) ||
          channel.discovering === true)
      );
    } catch (_) {
      return [];
    }
  }

  function readGames() {
    try {
      const raw = JSON.parse(localStorage.getItem(SNAPSHOT_KEY) || '[]');
      if (!Array.isArray(raw)) return [];
      return raw.filter((game) =>
        game && game.id && game.league && game.away && game.home &&
        String(game.state || '').toLowerCase() !== 'post'
      );
    } catch (_) {
      return [];
    }
  }

  function teamName(team) {
    return String(team && (team.fullName || team.name || team.abbr) || 'TBD');
  }

  function matchup(game) {
    if (game && game.isStreamChannel) return String(game.title || game.name || 'Live Channel');
    return teamName(game.away) + ' vs ' + teamName(game.home);
  }

  function gameKey(game) {
    return (game && game.isStreamChannel ? 'CHANNEL:' : String(game.league || '') + ':') +
      String(game && game.id || '');
  }

  function formatLocalDateTime(date) {
    if (!date || !Number.isFinite(date.getTime())) return '';
    try {
      return new Intl.DateTimeFormat(undefined, {
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        timeZoneName: 'short'
      }).format(date);
    } catch (_) {
      return date.toLocaleString();
    }
  }

  function parseFeedWallClock(game) {
    // Some feeds provide a readable schedule string such as
    // "11/8 - 12:00 PM EST" instead of an ISO timestamp.
    const raw = String(game && (game.date || game.startTime || game.startDate) || '');
    const detail = [game && game.shortDetail, game && game.statusName, game && game.description]
      .filter(Boolean).join(' ');
    const scheduleText = [raw, detail].filter(Boolean).join(' ');
    const time = scheduleText.match(/(\d{1,2}):(\d{2})\s*(AM|PM)\s*(EST|EDT|CST|CDT|MST|MDT|PST|PDT|AKST|AKDT|HST|AST|ADT|ET|CT|MT|PT|UTC|GMT)\b/i);
    if (!time) return null;

    const rawDate = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    const displayDate = scheduleText.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
    let year = rawDate ? Number(rawDate[1]) : (displayDate && displayDate[3] ? Number(displayDate[3]) : new Date().getFullYear());
    if (year < 100) year += 2000;
    const month = rawDate ? Number(rawDate[2]) : (displayDate ? Number(displayDate[1]) : NaN);
    const day = rawDate ? Number(rawDate[3]) : (displayDate ? Number(displayDate[2]) : NaN);
    if (!Number.isInteger(month) || !Number.isInteger(day) || month < 1 || month > 12 || day < 1 || day > 31) return null;

    let hour = Number(time[1]) % 12;
    if (time[3].toUpperCase() === 'PM') hour += 12;
    const minute = Number(time[2]);
    const zone = time[4].toUpperCase();
    const offsets = {
      EST: -5, EDT: -4, CST: -6, CDT: -5, MST: -7, MDT: -6,
      PST: -8, PDT: -7, AKST: -9, AKDT: -8, HST: -10,
      AST: -4, ADT: -3, UTC: 0, GMT: 0
    };
    if (Object.prototype.hasOwnProperty.call(offsets, zone)) {
      return new Date(Date.UTC(year, month - 1, day, hour, minute) - offsets[zone] * 60000);
    }

    const zoneNames = { ET: 'America/New_York', CT: 'America/Chicago', MT: 'America/Denver', PT: 'America/Los_Angeles' };
    const timeZone = zoneNames[zone];
    if (!timeZone) return null;
    const target = Date.UTC(year, month - 1, day, hour, minute);
    let guess = target;
    try {
      const formatter = new Intl.DateTimeFormat('en-US', {
        timeZone, year: 'numeric', month: 'numeric', day: 'numeric',
        hour: 'numeric', minute: 'numeric', hourCycle: 'h23'
      });
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const parts = Object.fromEntries(formatter.formatToParts(new Date(guess)).map((part) => [part.type, Number(part.value)]));
        const represented = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
        guess += target - represented;
      }
      return new Date(guess);
    } catch (_) {
      return null;
    }
  }

  function formatGameLocalDateTime(game) {
    const raw = String(game && (game.date || game.startTime || game.startDate) || '').trim();
    if (!raw) {
      const fromFeedText = parseFeedWallClock(game);
      return fromFeedText ? formatLocalDateTime(fromFeedText) : '';
    }
    const hasExplicitZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw);
    // When the raw value is timezone-naive, prefer any timezone in the
    // feed's readable schedule text so the event is not mistaken for local time.
    if (!hasExplicitZone) {
      const fromFeedText = parseFeedWallClock(game);
      if (fromFeedText) return formatLocalDateTime(fromFeedText);
    }
    const timestamp = new Date(raw);
    if (Number.isFinite(timestamp.getTime())) return formatLocalDateTime(timestamp);
    const fromFeedText = parseFeedWallClock(game);
    return fromFeedText ? formatLocalDateTime(fromFeedText) : '';
  }

  function gameStatus(game) {
    const state = String(game.state || '').toLowerCase();
    if (state === 'in') {
      return String(game.shortDetail || game.statusName || 'LIVE').trim() || 'LIVE';
    }
    const localDateTime = formatGameLocalDateTime(game);
    if (localDateTime) return localDateTime;
    return String(game.shortDetail || game.statusName || 'UPCOMING').trim();
  }


  function escapeText(value) {
    return String(value == null ? '' : value);
  }

  function setGlobalStatus(message) {
    if (els.globalStatus) els.globalStatus.textContent = message;
  }

  function setSlotStatus(slot, message, show = true) {
    if (!slot || !slot.status) return;
    slot.status.textContent = message;
    slot.status.hidden = !show;
  }

  function sortGames(rows) {
    return rows.slice().sort((a, b) => {
      const rank = (game) => String(game.state || '').toLowerCase() === 'in' ? 0 : 1;
      return rank(a) - rank(b) ||
        String(a.date || '').localeCompare(String(b.date || '')) ||
        matchup(a).localeCompare(matchup(b));
    });
  }

  function activeSlotCount() {
    return slots.slice(0, layout).filter(Boolean).length;
  }

  function firstEmptySlot() {
    for (let i = 0; i < layout; i += 1) {
      if (!slots[i]) return i;
    }
    return -1;
  }

  function updateHeader() {
    const used = activeSlotCount();
    if (els.summary) {
      els.summary.textContent = used + ' of ' + layout + ' screens in use · Add games or live channels to fill the remaining screens.';
    }
    if (els.add) {
      els.add.disabled = used >= layout;
      els.add.textContent = used >= layout ? 'ALL SCREENS FULL' : '＋ ADD GAME';
    }
    els.layoutButtons.forEach((button) => {
      const active = String(button.dataset.layout) === layoutMode;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    if (els.loadLayout) {
      try { els.loadLayout.hidden = !localStorage.getItem(SAVED_LAYOUT_KEY); } catch (_) {}
    }
  }

  function supportsAirPlay(video) {
    // Only expose AirPlay when the browser provides Apple's native AirPlay
    // picker. The generic Remote Playback API can exist on Windows/Android
    // and must not be mislabeled as AirPlay.
    return !!(video && typeof video.webkitShowPlaybackTargetPicker === 'function');
  }

  function sourceHasRemoteHeaders(source) {
    const headers = source && source.headers && typeof source.headers === 'object'
      ? source.headers : {};
    const relayHeaders = source && source.relayHeaders && typeof source.relayHeaders === 'object'
      ? source.relayHeaders : {};
    return Object.keys(headers).length > 0 || Object.keys(relayHeaders).length > 0;
  }

  function launchAirPlay(slot) {
    if (!slot || slot.destroyed) return;
    const source = slot.streams[slot.currentSourceIndex];
    if (!source || !source.url) {
      setSlotStatus(slot, 'Choose a stream source before using AirPlay.');
      return;
    }
    if (sourceHasRemoteHeaders(source)) {
      setSlotStatus(slot, 'This source requires private headers and cannot be handed directly to AirPlay. Try another source.');
      return;
    }
    const type = String(source.type || '').toLowerCase();
    if (type === 'dash' || /\.mpd(?:$|[?#])/i.test(String(source.url))) {
      setSlotStatus(slot, 'AirPlay needs a direct HLS or video URL. Choose an HLS source instead.');
      return;
    }

    let url;
    try {
      url = new URL(String(source.url));
      if (url.protocol !== 'https:' || url.username || url.password) throw new Error('An HTTPS media URL is required for AirPlay.');
    } catch (error) {
      setSlotStatus(slot, error.message || 'This source cannot be sent to AirPlay.');
      return;
    }

    // hls.js uses Media Source Extensions, which cannot be transferred to
    // AirPlay as a remote playback URL. Switch this element to the original
    // HLS playlist so Safari can hand the URL to the Apple TV.
    destroyPlayback(slot);
    slot.video.setAttribute('x-webkit-airplay', 'allow');
    slot.video.disableRemotePlayback = false;
    slot.video.src = url.toString();
    slot.video.load();
    setAudioOwner(slot.index);

    try {
      if (typeof slot.video.webkitShowPlaybackTargetPicker === 'function') {
        slot.video.webkitShowPlaybackTargetPicker();
      } else if (slot.video.remote && typeof slot.video.remote.prompt === 'function') {
        slot.video.remote.prompt().catch((error) => {
          setSlotStatus(slot, 'AirPlay device picker could not open: ' + (error && error.message || 'unsupported browser'));
        });
      } else {
        setSlotStatus(slot, 'AirPlay is available in Safari on Apple devices. Open MultiView in Safari to use it.');
        return;
      }
      slot.video.play().catch(() => {});
      setSlotStatus(slot, 'Choose an AirPlay device from the system picker.');
    } catch (error) {
      setSlotStatus(slot, 'AirPlay could not start: ' + (error && error.message || error));
    }
  }

  function setFullscreenState(isFullscreen) {
    document.body.classList.toggle('mv-fullscreen', isFullscreen);
    if (!isFullscreen) {
      document.body.classList.remove('mv-idle');
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = null;
      if (document.body.classList.contains('mv-tv-casting')) {
        document.body.classList.remove('mv-tv-casting');
        try { if (screen.orientation && typeof screen.orientation.unlock === 'function') screen.orientation.unlock(); } catch (_) {}
      }
    } else {
      revealFullscreenControls();
    }
    if (els.fullscreen) {
      els.fullscreen.hidden = isFullscreen;
      els.fullscreen.setAttribute('aria-pressed', String(isFullscreen));
      els.fullscreen.textContent = isFullscreen ? 'EXIT FULLSCREEN' : '⛶ FULLSCREEN';
    }
    if (els.exitFullscreen) els.exitFullscreen.hidden = !isFullscreen;
    if (els.summary) els.summary.hidden = isFullscreen;
    const toolbar = document.querySelector('.mv-toolbar');
    if (toolbar) toolbar.hidden = isFullscreen;
    const footer = document.querySelector('.mv-footer');
    if (footer) footer.hidden = isFullscreen;
  }

  function revealFullscreenControls() {
    if (!document.body.classList.contains('mv-fullscreen')) return;
    document.body.classList.remove('mv-idle');
    if (idleTimer) clearTimeout(idleTimer);
    const delay = window.matchMedia && window.matchMedia('(max-width: 760px)').matches ? 3800 : 2600;
    idleTimer = setTimeout(() => {
      if (document.body.classList.contains('mv-fullscreen') && !els.picker.hidden) return;
      if (document.body.classList.contains('mv-fullscreen')) document.body.classList.add('mv-idle');
    }, delay);
  }

  async function enterBorderlessFullscreen() {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      }
    } catch (_) {
      // Some mobile browsers do not expose document fullscreen. Use the
      // fixed-viewport fallback below so the video grid still fills the page.
    }
    pseudoFullscreen = !document.fullscreenElement;
    setFullscreenState(true);
    if (pseudoFullscreen) {
      setGlobalStatus('Full-viewport mode enabled. Your browser may keep its own top and bottom bars visible.');
    }
  }

  async function exitBorderlessFullscreen() {
    if (document.fullscreenElement) {
      try { await document.exitFullscreen(); } catch (_) {}
    }
    pseudoFullscreen = false;
    setFullscreenState(false);
    if (document.body.classList.contains('mv-tv-casting')) {
      document.body.classList.remove('mv-tv-casting');
      try { if (screen.orientation && typeof screen.orientation.unlock === 'function') screen.orientation.unlock(); } catch (_) {}
    }
  }

  function renderGrid() {
    els.grid.dataset.layout = layoutMode;
    els.grid.replaceChildren();
    for (let i = 0; i < layout; i += 1) {
      const slot = slots[i];
      if (slot) {
        slot.index = i;
        slot.tile.dataset.slotIndex = String(i);
        els.grid.appendChild(slot.tile);
      } else {
        const ph = createPlaceholder(i);
        ph.dataset.slotIndex = String(i);
        els.grid.appendChild(ph);
      }
    }
    updateHeader();
  }

  function swapSlots(fromIdx, toIdx) {
    if (fromIdx === toIdx || fromIdx == null || toIdx == null) return;
    if (fromIdx < 0 || fromIdx >= layout || toIdx < 0 || toIdx >= layout) return;
    const temp = slots[fromIdx];
    slots[fromIdx] = slots[toIdx];
    slots[toIdx] = temp;
    if (audioOwner === fromIdx) audioOwner = toIdx;
    else if (audioOwner === toIdx) audioOwner = fromIdx;
    renderGrid();
    setAudioOwner(audioOwner);
    setGlobalStatus('Swapped screen positions without reloading.');
  }

  function applyQualityCapToSlot(slot) {
    if (!slot || !slot.hls) return;
    try {
      const levels = Array.isArray(slot.hls.levels) ? slot.hls.levels : [];
      if (!maxQualityHeight || !levels.length) {
        slot.hls.autoLevelCapping = -1;
        return;
      }
      let cap = -1;
      for (let i = 0; i < levels.length; i += 1) {
        const h = Number(levels[i] && levels[i].height) || 0;
        if (h > 0 && h <= maxQualityHeight) cap = i;
      }
      slot.hls.autoLevelCapping = cap >= 0 ? cap : 0;
    } catch (_) {}
  }

  function createPlaceholder(index) {
    const tile = document.createElement('article');
    tile.className = 'mv-tile';
    const body = document.createElement('div');
    body.className = 'mv-placeholder';
    const icon = document.createElement('div');
    icon.className = 'mv-placeholder-icon';
    icon.textContent = '+';
    const title = document.createElement('strong');
    title.textContent = 'Add a game';
    const note = document.createElement('span');
    note.textContent = 'Choose a live or upcoming matchup and load its available stream sources.';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mv-add-placeholder';
    button.textContent = 'CHOOSE GAME';
    button.addEventListener('click', () => openPicker(index));
    body.append(icon, title, note, button);
    tile.appendChild(body);
    return tile;
  }

  function createSlot(game, index) {
    const tile = document.createElement('article');
    tile.className = 'mv-tile is-loading';
    tile.draggable = true;
    tile.dataset.slotIndex = String(index);

    const head = document.createElement('div');
    head.className = 'mv-tile-head';
    const titleWrap = document.createElement('div');
    titleWrap.className = 'mv-tile-title';
    const dot = document.createElement('span');
    dot.className = 'mv-live-dot';
    dot.hidden = String(game.state || '').toLowerCase() !== 'in';
    const healthDot = document.createElement('span');
    healthDot.className = 'mv-health-dot';
    healthDot.title = 'Stream health';
    const clutchPill = document.createElement('span');
    clutchPill.className = 'mv-clutch-pill';
    const clInfo = SA ? SA.evaluateClutchGame(game) : null;
    clutchPill.hidden = !clInfo;
    if (clInfo) {
      clutchPill.textContent = 'CLUTCH';
      clutchPill.title = clInfo.reason;
    }
    const title = document.createElement('strong');
    title.textContent = matchup(game);
    titleWrap.append(dot, healthDot, clutchPill, title);

    const actions = document.createElement('div');
    actions.className = 'mv-tile-actions';
    const liveEdgeBtn = document.createElement('button');
    liveEdgeBtn.type = 'button';
    liveEdgeBtn.className = 'mv-live-edge-btn';
    liveEdgeBtn.textContent = 'LIVE';
    liveEdgeBtn.title = 'Jump back to live edge';
    liveEdgeBtn.hidden = true;
    const playPause = makeIconButton('Ⅱ', 'Pause or resume this stream');
    const fullscreen = makeIconButton('⛶', 'Expand this screen');
    const remove = makeIconButton('×', 'Remove this game');
    const airplayButton = makeIconButton('AIRPLAY', 'Play this game on an Apple TV using AirPlay');
    airplayButton.classList.add('mv-remote-btn', 'mv-airplay-btn');
    airplayButton.hidden = true;
    actions.append(liveEdgeBtn, playPause, airplayButton, fullscreen, remove);
    head.append(titleWrap, actions);

    const stage = document.createElement('div');
    stage.className = 'mv-video-stage';
    const video = document.createElement('video');
    airplayButton.hidden = !supportsAirPlay(video);
    video.autoplay = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.muted = true;
    video.volume = 0.8;
    const status = document.createElement('div');
    status.className = 'mv-stage-status';
    status.setAttribute('role', 'status');
    status.textContent = 'Searching available streams…';
    stage.append(video, status);

    const footer = document.createElement('div');
    footer.className = 'mv-tile-footer';
    const sourceSelect = document.createElement('select');
    sourceSelect.className = 'mv-source-select';
    sourceSelect.setAttribute('aria-label', 'Stream source');
    sourceSelect.disabled = true;
    const firstOption = document.createElement('option');
    firstOption.textContent = 'Finding sources…';
    sourceSelect.appendChild(firstOption);

    const audio = document.createElement('button');
    audio.type = 'button';
    audio.className = 'mv-audio-toggle';
    audio.textContent = 'MUTED';
    audio.title = 'Enable audio for this game. Other games will be muted.';

    const volume = document.createElement('input');
    volume.className = 'mv-volume';
    volume.type = 'range';
    volume.min = '0';
    volume.max = '1';
    volume.step = '0.01';
    volume.value = '0.8';
    volume.setAttribute('aria-label', 'Game volume');

    footer.append(sourceSelect, audio, volume);
    tile.append(head, stage, footer);

    const slot = {
      index, game, tile, title, video, stage, status, sourceSelect, healthDot, liveEdgeBtn, clutchPill,
      audio, volume, playPause, airplayButton, fullscreen, hls: null, dash: null,
      streams: [], currentSourceIndex: -1, fatalRetries: 0, destroyed: false
    };

    video.addEventListener('playing', () => {
      tile.classList.remove('is-loading');
      setSlotStatus(slot, '', false);
      playPause.textContent = 'Ⅱ';
      playPause.title = 'Pause this stream';
    });
    video.addEventListener('waiting', () => {
      setSlotStatus(slot, 'Buffering…');
      tile.classList.add('is-loading');
    });
    video.addEventListener('error', () => {
      if (!slot.destroyed) setSlotStatus(slot, 'Playback error. Try another source.');
      tile.classList.remove('is-loading');
    });
    video.addEventListener('pause', () => {
      if (!slot.destroyed) {
        playPause.textContent = '▶';
        playPause.title = 'Resume this stream';
      }
    });

    sourceSelect.addEventListener('change', () => {
      const selected = Number(sourceSelect.value);
      if (Number.isInteger(selected)) void playSlotSource(slot, selected);
    });

    audio.addEventListener('click', () => {
      setAudioOwner(audioOwner === slot.index ? null : slot.index);
    });

    // Click video stage to select audio quickly
    stage.addEventListener('click', () => {
      if (audioOwner !== slot.index) setAudioOwner(slot.index);
    });

    // Optional audio-follow-hover behavior
    tile.addEventListener('pointerenter', () => {
      if (hoverAudioEnabled && !slot.destroyed && audioOwner !== slot.index) {
        setAudioOwner(slot.index);
      }
    });

    // Drag-and-drop position swapping without reloading streams
    tile.addEventListener('dragstart', (event) => {
      dragSourceIndex = slot.index;
      tile.classList.add('is-drag-source');
      try { event.dataTransfer.setData('text/plain', String(slot.index)); } catch (_) {}
    });
    tile.addEventListener('dragend', () => {
      dragSourceIndex = null;
      tile.classList.remove('is-drag-source');
      document.querySelectorAll('.is-drag-over').forEach((n) => n.classList.remove('is-drag-over'));
    });
    tile.addEventListener('dragover', (event) => {
      if (dragSourceIndex === null || dragSourceIndex === slot.index) return;
      event.preventDefault();
      tile.classList.add('is-drag-over');
    });
    tile.addEventListener('dragleave', () => {
      tile.classList.remove('is-drag-over');
    });
    tile.addEventListener('drop', (event) => {
      event.preventDefault();
      tile.classList.remove('is-drag-over');
      if (dragSourceIndex !== null && dragSourceIndex !== slot.index) {
        swapSlots(dragSourceIndex, slot.index);
      }
      dragSourceIndex = null;
    });

    liveEdgeBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      try {
        const s = video.seekable;
        if (s && s.length > 0) video.currentTime = Math.max(0, s.end(s.length - 1) - 1);
        video.play().catch(() => {});
      } catch (_) {}
      liveEdgeBtn.hidden = true;
    });

    volume.addEventListener('input', () => {
      video.volume = Number(volume.value);
      if (audioOwner !== slot.index) setAudioOwner(slot.index);
    });

    playPause.addEventListener('click', () => {
      if (video.paused) {
        if (slot.hls) {
          try { slot.hls.startLoad(); } catch (_) {}
        }
        if (slot.dash && typeof slot.dash.play === 'function') {
          try { slot.dash.play(); } catch (_) {}
        }
        video.play().catch(() => setSlotStatus(slot, 'Playback could not resume. Choose another source.'));
      } else {
        video.pause();
        if (slot.hls) {
          try { slot.hls.stopLoad(); } catch (_) {}
        }
        if (slot.dash && typeof slot.dash.pause === 'function') {
          try { slot.dash.pause(); } catch (_) {}
        }
      }
    });

    fullscreen.addEventListener('click', async () => {
      if (document.body.classList.contains('mv-fullscreen')) {
        const maximized = tile.classList.toggle('is-maximized');
        fullscreen.textContent = maximized ? '⛶' : '⛶';
        fullscreen.title = maximized ? 'Restore MultiView grid' : 'Expand this screen';
        return;
      }
      try {
        if (document.fullscreenElement === stage) await document.exitFullscreen();
        else await stage.requestFullscreen();
      } catch (_) {
        tile.classList.toggle('is-maximized');
      }
    });

    airplayButton.addEventListener('click', () => launchAirPlay(slot));
    remove.addEventListener('click', () => removeSlot(index));
    return slot;
  }

  function makeIconButton(label, title) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mv-icon-btn';
    button.textContent = label;
    button.title = title;
    button.setAttribute('aria-label', title);
    return button;
  }

  function setAudioOwner(index) {
    audioOwner = index;
    slots.forEach((slot, slotIndex) => {
      if (!slot) return;
      const enabled = slotIndex === audioOwner;
      slot.video.muted = !enabled;
      slot.tile.classList.toggle('is-audio-owner', enabled);
      slot.audio.classList.toggle('is-active', enabled);
      slot.audio.textContent = enabled ? 'AUDIO ON' : 'MUTED';
      slot.audio.title = enabled
        ? 'Mute this game'
        : 'Enable audio. Every other game will be muted.';
    });
  }

  function destroyPlayback(slot) {
    if (!slot) return;
    if (slot.hls) {
      try { slot.hls.destroy(); } catch (_) {}
      slot.hls = null;
    }
    if (slot.dash) {
      try { slot.dash.reset(); } catch (_) {}
      slot.dash = null;
    }
    try { slot.video.pause(); } catch (_) {}
    slot.video.removeAttribute('src');
    slot.video.load();
  }

  function removeSlot(index) {
    const slot = slots[index];
    if (!slot) return;
    slot.destroyed = true;
    destroyPlayback(slot);
    if (audioOwner === index) audioOwner = null;
    slots[index] = null;
    setAudioOwner(audioOwner);
    renderGrid();
    setGlobalStatus('Game removed. Add another matchup whenever you are ready.');
  }

  function qualityRank(stream) {
    const values = [stream && stream.resolution, stream && stream.quality, stream && stream.name];
    let rank = 0;
    for (const value of values) {
      const match = String(value || '').match(/\b(2160|1440|1080|960|900|864|720|576|540|480|360|240)p?\b/i);
      if (match) rank = Math.max(rank, Number(match[1]));
    }
    return rank;
  }

  function fillSourceSelector(slot) {
    slot.streams.sort((a, b) => qualityRank(b) - qualityRank(a));
    slot.sourceSelect.replaceChildren();
    slot.streams.forEach((source, index) => {
      const option = document.createElement('option');
      option.value = String(index);
      const quality = source.resolution && source.resolution !== 'Unknown' ? source.resolution : '';
      const premium = source.premium === true || /premium/i.test((source.name || '') + ' ' + (source.description || ''));
      option.textContent = (premium ? 'PREMIUM · ' : '') + [quality, source.name || 'Stream ' + (index + 1)].filter(Boolean).join(' · ');
      slot.sourceSelect.appendChild(option);
    });
    slot.sourceSelect.disabled = slot.streams.length === 0;
    if (slot.streams.length) {
      slot.sourceSelect.value = '0';
    }
  }

  async function resolveSlot(slot) {
    if (!slot || slot.destroyed || slots[slot.index] !== slot) return;

    // Channel tiles (such as NFL RedZone) arrive with resolved addon stream
    // sources. They share the same HLS playback, source selector, and audio
    // controls as matchup tiles, but do not need an ESPN game lookup.
    if (slot.game && slot.game.isStreamChannel) {
      let supplied = Array.isArray(slot.game.streams) ? slot.game.streams.slice() : [];
      if (!supplied.length) {
        if (!window.widget || typeof window.widget.resolveCatalogStreams !== 'function') {
          setSlotStatus(slot, 'The addon channel resolver is unavailable. Refresh Scores and try again.');
          slot.tile.classList.remove('is-loading');
          return;
        }
        const candidates = Array.isArray(slot.game.catalogCandidates) ? slot.game.catalogCandidates : [];
        let lastMessage = 'No playable NFL RedZone sources were returned by the addon.';
        for (const candidate of candidates) {
          try {
            const result = await window.widget.resolveCatalogStreams(
              candidate.catalogId, candidate.catalogType || 'sport', candidate.id
            );
            const streams = result && result.ok && Array.isArray(result.streams) ? result.streams.slice() : [];
            if (streams.length) {
              supplied = streams;
              lastMessage = '';
              break;
            }
            lastMessage = result && result.message || lastMessage;
          } catch (error) {
            lastMessage = String(error && error.message || error || lastMessage);
          }
        }
        if (!supplied.length) {
          setSlotStatus(slot, lastMessage);
          slot.tile.classList.remove('is-loading');
          return;
        }
      }
      slot.streams = supplied;
      fillSourceSelector(slot);
      setGlobalStatus('Loaded ' + slot.streams.length + ' ' + matchup(slot.game) + ' source(s) into MultiView.');
      const requestedIndex = Number(slot.game.selectedIndex);
      const selectedIndex = Number.isInteger(requestedIndex) && requestedIndex >= 0 && requestedIndex < slot.streams.length
        ? requestedIndex : 0;
      await playSlotSource(slot, selectedIndex);
      return;
    }

    if (!window.widget || typeof window.widget.resolveLiveStream !== 'function') {
      setSlotStatus(slot, 'The stream resolver is unavailable. Refresh the app and try again.');
      slot.tile.classList.remove('is-loading');
      return;
    }
    try {
      const result = await window.widget.resolveLiveStream(slot.game);
      if (slot.destroyed || slots[slot.index] !== slot) return;
      if (!result || !result.ok || !Array.isArray(result.streams) || !result.streams.length) {
        setSlotStatus(slot, (result && result.message) || 'No compatible streams were found for this game.');
        slot.tile.classList.remove('is-loading');
        return;
      }
      slot.streams = result.streams.slice();
      fillSourceSelector(slot);
      setGlobalStatus('Loaded ' + slot.streams.length + ' source(s) for ' + matchup(slot.game) + '.');
      await playSlotSource(slot, 0);
    } catch (error) {
      if (slot.destroyed || slots[slot.index] !== slot) return;
      setSlotStatus(slot, 'Could not resolve this game: ' + (error && error.message || error));
      slot.tile.classList.remove('is-loading');
    }
  }

  async function playSlotSource(slot, sourceIndex) {
    if (!slot || slot.destroyed || !slot.streams[sourceIndex]) return;
    destroyPlayback(slot);
    slot.currentSourceIndex = sourceIndex;
    slot.fatalRetries = 0;
    const source = slot.streams[sourceIndex];
    const url = String(source.url || '');
    const type = String(source.type || 'auto').toLowerCase();
    const headers = source.headers && typeof source.headers === 'object' ? source.headers : {};
    const hasHeaders = Object.keys(headers).length > 0;
    slot.video.muted = audioOwner !== slot.index;
    slot.video.volume = Number(slot.volume.value || 0.8);
    slot.tile.classList.add('is-loading');
    setSlotStatus(slot, 'Connecting to ' + (source.name || 'selected source') + '…');

    const isDash = type === 'dash' || /\.mpd(?:$|[?#])/i.test(url);
    const isHls = type === 'hls' || /\.m3u8(?:$|[?#])/i.test(url) ||
      /mpegurl|x-mpegurl/i.test(source.mimeType || '');

    if (isDash) {
      const Dash = window.dashjs;
      if (!Dash || typeof Dash.MediaPlayer !== 'function' || hasHeaders) {
        setSlotStatus(slot, hasHeaders ? 'This DASH stream requires headers unsupported by the player.' : 'DASH playback is unavailable in this browser.');
        slot.tile.classList.remove('is-loading');
        return;
      }
      try {
        const instance = Dash.MediaPlayer().create();
        slot.dash = instance;
        instance.initialize(slot.video, url, true);
        return;
      } catch (_) {
        setSlotStatus(slot, 'Could not start this DASH source.');
        slot.tile.classList.remove('is-loading');
        return;
      }
    }

    if (isHls) {
      const Hls = window.Hls;
      if (Hls && Hls.isSupported()) {
        const config = {
          enableWorker: true,
          lowLatencyMode: false,
          // Each tile is much smaller than a full-screen player. Cap adaptive
          // quality to the rendered tile size so screen mirroring does not
          // decode unnecessarily high-resolution video for every tile.
          capLevelToPlayerSize: true,
          maxBufferLength: 10,
          maxMaxBufferLength: 20,
          backBufferLength: 10,
          manifestLoadingTimeOut: 15000,
          manifestLoadingMaxRetry: 2,
          levelLoadingTimeOut: 15000,
          levelLoadingMaxRetry: 3,
          fragLoadingTimeOut: 25000,
          fragLoadingMaxRetry: 3
        };
        if (hasHeaders) {
          config.xhrSetup = (xhr) => {
            Object.entries(headers).forEach(([key, value]) => {
              try { xhr.setRequestHeader(key, String(value)); } catch (_) {}
            });
          };
          config.fetchSetup = (context, init = {}) => {
            const merged = new Headers(init.headers || {});
            Object.entries(headers).forEach(([key, value]) => {
              try { merged.set(key, String(value)); } catch (_) {}
            });
            return new Request(context.url, { ...init, headers: merged });
          };
        }
        const instance = new Hls(config);
        slot.hls = instance;
        instance.on(Hls.Events.MANIFEST_PARSED, () => {
          if (slot.destroyed || slot.hls !== instance) return;
          applyQualityCapToSlot(slot);
          slot.video.play().catch(() => {
            setSlotStatus(slot, 'Stream ready. Press the play button in this screen to start.');
            slot.tile.classList.remove('is-loading');
          });
        });
        instance.on(Hls.Events.ERROR, (_event, data) => {
          if (!data || slot.hls !== instance) return;
          if (!data.fatal) return;
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR && slot.fatalRetries < 2) {
            slot.fatalRetries += 1;
            setSlotStatus(slot, 'Network hiccup. Reconnecting…');
            instance.startLoad();
            return;
          }
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR && slot.fatalRetries < 2) {
            slot.fatalRetries += 1;
            setSlotStatus(slot, 'Recovering video decoder…');
            instance.recoverMediaError();
            return;
          }
          setSlotStatus(slot, 'This source stopped responding. Choose another source.');
          slot.tile.classList.remove('is-loading');
        });
        instance.attachMedia(slot.video);
        instance.loadSource(url);
        return;
      }

      if (slot.video.canPlayType('application/vnd.apple.mpegurl') && !hasHeaders) {
        slot.video.src = url;
        slot.video.load();
        slot.video.play().catch(() => {
          setSlotStatus(slot, 'Stream ready. Press the play button in this screen to start.');
          slot.tile.classList.remove('is-loading');
        });
        return;
      }
      setSlotStatus(slot, hasHeaders
        ? 'This browser cannot attach the headers required by this HLS stream.'
        : 'HLS playback is not supported by this browser.');
      slot.tile.classList.remove('is-loading');
      return;
    }

    if (hasHeaders) {
      setSlotStatus(slot, 'This direct source requires request headers the browser cannot attach.');
      slot.tile.classList.remove('is-loading');
      return;
    }
    slot.video.src = url;
    slot.video.load();
    slot.video.play().catch(() => {
      setSlotStatus(slot, 'Media loaded. Press the play button in this screen to start.');
      slot.tile.classList.remove('is-loading');
    });
  }

  function openPicker(index) {
    targetSlot = index == null ? firstEmptySlot() : index;
    if (targetSlot < 0 || targetSlot >= layout || slots[targetSlot]) {
      setGlobalStatus('All visible screens are in use. Remove a game or switch to 4 View to add another.');
      return;
    }
    els.search.value = '';
    renderGameList();
    els.picker.hidden = false;
    els.search.focus();
  }

  function closePicker() {
    els.picker.hidden = true;
    targetSlot = null;
  }

  function renderChannelCard(channel) {
    const card = document.createElement('article');
    card.className = 'card mv-game-card mv-home-game-card mv-picker-channel-card';

    const top = document.createElement('div');
    top.className = 'card-top';
    const dot = document.createElement('span');
    dot.className = 'dot live';
    const status = document.createElement('span');
    status.className = 'status';
    status.textContent = 'LIVE CHANNEL';
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = 'NFL';

    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'game-watch-btn mv-game-add';
    add.textContent = channel.discovering ? 'SEARCHING…' : 'ADD';
    add.disabled = channel.discovering === true;
    add.setAttribute('aria-label', channel.discovering
      ? 'Searching addon catalogs for NFL RedZone'
      : 'Add ' + matchup(channel) + ' to MultiView');
    if (!channel.discovering) {
      add.addEventListener('click', () => void addGameToSlot(channel, targetSlot));
    }
    top.append(dot, status, tag, add);

    const name = document.createElement('strong');
    name.className = 'mv-picker-channel-title';
    name.textContent = String(channel.title || channel.name || 'NFL RedZone');
    const description = document.createElement('span');
    description.className = 'mv-picker-channel-description';
    description.textContent = channel.description || 'Live whip-around coverage · Add as one screen';

    card.append(top, name, description);
    return card;
  }

  function renderGameList() {
    const query = String(els.search.value || '').trim().toLowerCase();
    const activeKeys = new Set(slots.filter(Boolean).map((slot) => gameKey(slot.game)));
    const channelRows = channels.filter((channel) => {
      if (activeKeys.has(gameKey(channel))) return false;
      if (!query) return true;
      return (matchup(channel) + ' NFL live channel redzone').toLowerCase().includes(query);
    });
    const rows = sortGames(games).filter((game) => {
      if (activeKeys.has(gameKey(game))) return false;
      if (!query) return true;
      return (matchup(game) + ' ' + game.league + ' ' + gameStatus(game)).toLowerCase().includes(query);
    });

    els.list.replaceChildren();
    const total = rows.length + channelRows.length;
    els.gameCount.textContent =
      rows.length + ' game' + (rows.length === 1 ? '' : 's') +
      (channelRows.length ? ' · ' + channelRows.length + ' live channel' + (channelRows.length === 1 ? '' : 's') : '') +
      ' available';

    if (!total) {
      const empty = document.createElement('div');
      empty.className = 'mv-picker-empty';
      empty.textContent = games.length || channels.length
        ? 'No matching games or live channels. Try a different search or remove an existing screen.'
        : 'No upcoming/live games or channels were passed from Scores. Return to Scores, load schedules, then reopen MultiView.';
      els.list.appendChild(empty);
      return;
    }

    // Show available live channels first so they are easy to find, including
    // when the user searches for "RedZone".
    channelRows.forEach((channel) => {
      els.list.appendChild(renderChannelCard(channel));
    });

    rows.forEach((game) => {
      const isLive = String(game.state || '').toLowerCase() === 'in';
      const card = document.createElement('article');
      card.className = 'card mv-game-card mv-home-game-card';

      const top = document.createElement('div');
      top.className = 'card-top';
      const dot = document.createElement('span');
      dot.className = isLive ? 'dot live' : 'dot';
      const status = document.createElement('span');
      status.className = 'status';
      status.textContent = gameStatus(game);
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = String(game.league || '').toUpperCase();

      const add = document.createElement('button');
      add.type = 'button';
      add.className = 'game-watch-btn mv-game-add';
      add.textContent = 'ADD';
      add.setAttribute('aria-label', 'Add ' + matchup(game) + ' to MultiView');
      add.addEventListener('click', () => addGameToSlot(game, targetSlot));
      top.append(dot, status, tag, add);

      const makeTeamRow = (team, side) => {
        const row = document.createElement('div');
        row.className = 'team mv-picker-team-row';

        const spacer = document.createElement('span');
        spacer.className = 'mv-picker-team-spacer';
        spacer.setAttribute('aria-hidden', 'true');

        const frame = document.createElement('span');
        frame.className = 'team-logo-frame card-team-logo-frame';
        const logo = document.createElement('img');
        logo.className = 'logo';
        logo.alt = '';
        logo.loading = 'lazy';
        logo.decoding = 'async';
        const fallback = document.createElement('span');
        fallback.className = 'team-logo-fallback';
        const abbrForFallback = String(team && (team.abbr || team.shortName || team.name || team.fullName) || side);
        fallback.textContent = abbrForFallback.slice(0, 3).toUpperCase();
        fallback.hidden = true;
        if (team && team.logo) {
          logo.src = String(team.logo);
          logo.addEventListener('error', () => {
            logo.classList.add('broken');
            fallback.hidden = false;
          }, { once: true });
        } else {
          logo.classList.add('broken');
          fallback.hidden = false;
        }
        frame.append(logo, fallback);

        const name = document.createElement('span');
        name.className = 'abbr';
        const league = String(game.league || '').toUpperCase();
        name.textContent = ['CBB', 'CFB'].includes(league)
          ? String(team && (team.fullName || team.name || team.abbr) || side)
          : String(team && (team.abbr || team.name || team.fullName) || side);
        name.title = String(team && (team.fullName || team.name || team.abbr) || side);

        const rank = document.createElement('span');
        rank.className = 'team-rank-badge';
        const readPosition = (value) => {
          if (value === null || value === undefined) return null;
          const raw = String(value).trim();
          if (!raw || /^(NR|UNRANKED|N\/A|NONE|—|-)$/i.test(raw)) return null;
          const match = raw.match(/\d+/);
          if (!match) return null;
          const number = Number(match[0]);
          return Number.isInteger(number) && number > 0 && number !== 99 ? number : null;
        };
        const rankValue = [
          team && team.rank, team && team.ranking, team && team.nationalRank,
          team && team.apRank, team && team.pollRank
        ].map(readPosition).find((value) => value !== null) ?? null;
        const seedValue = [
          team && team.playoffSeed, team && team.postseasonSeed,
          team && team.tournamentSeed, team && team.seed
        ].map(readPosition).find((value) => value !== null) ?? null;
        rank.hidden = rankValue === null && seedValue === null;
        if (rankValue !== null) {
          rank.textContent = '#' + rankValue;
          rank.title = 'Team ranking ' + rankValue;
          rank.setAttribute('aria-label', 'Team ranking ' + rankValue);
        } else if (seedValue !== null) {
          rank.textContent = 'SEED ' + seedValue;
          rank.title = 'Playoff or tournament seed ' + seedValue;
          rank.setAttribute('aria-label', 'Playoff or tournament seed ' + seedValue);
        }

        const record = document.createElement('span');
        record.className = 'record';
        record.textContent = String(team && team.record || '');

        const score = document.createElement('span');
        score.className = 'score';
        score.textContent = isLive && team && team.score != null ? String(team.score) : '';
        if (isLive && team && team.score != null) score.classList.add('score-visible');

        row.append(spacer, frame, name, rank, record, score);
        return row;
      };

      card.append(top, makeTeamRow(game.away, 'Away'), makeTeamRow(game.home, 'Home'));
      els.list.appendChild(card);
    });
  }

  async function addGameToSlot(game, index) {
    if (!game || !Number.isInteger(index) || index < 0 || index >= layout || slots[index]) return;
    if (slots.some((slot) => slot && gameKey(slot.game) === gameKey(game))) {
      setGlobalStatus(matchup(game) + ' is already in MultiView.');
      return;
    }
    closePicker();
    const slot = createSlot(game, index);
    slots[index] = slot;
    renderGrid();
    setGlobalStatus((game.isStreamChannel ? 'Loading ' : 'Queued stream lookup for ') + matchup(game) + '…');
    const pending = resolveQueue.then(() => resolveSlot(slot));
    resolveQueue = pending.catch(() => {});
    await pending;
    renderGrid();
  }

  function addStreamChannelToFirstAvailable(payload) {
    if (!payload || !payload.id || !Array.isArray(payload.streams) || !payload.streams.length) {
      setGlobalStatus('The RedZone stream list is empty. Refresh RedZone sources and try again.');
      return;
    }
    const index = firstEmptySlot();
    if (index < 0) {
      setGlobalStatus('All MultiView screens are full. Remove a screen or switch to 4 View, then add RedZone.');
      return;
    }
    const channel = {
      id: String(payload.id),
      title: String(payload.title || 'Live Channel'),
      name: String(payload.title || 'Live Channel'),
      league: String(payload.league || 'NFL').toUpperCase(),
      state: 'in',
      isStreamChannel: true,
      streams: payload.streams.map((stream) => ({ ...stream })),
      selectedIndex: Number(payload.selectedIndex) || 0,
      catalogName: String(payload.catalogName || '')
    };
    void addGameToSlot(channel, index);
  }

  function setLayout(nextLayout) {
    const mode = String(nextLayout) === 'focus' ? 'focus' : (Number(nextLayout) === 4 ? '4' : '2');
    const nextCount = mode === '2' ? 2 : 4;
    if (mode === layoutMode) return;
    if (nextCount === 2 && (slots[2] || slots[3])) {
      const confirmed = window.confirm('Switching to 2 View will remove games in screens 3 and 4. Continue?');
      if (!confirmed) return;
      [2, 3].forEach(removeSlot);
    }
    layoutMode = mode;
    layout = nextCount;
    renderGrid();
    setGlobalStatus(mode === 'focus' ? 'Focus (1+3) layout enabled. Drag any game to the hero position.' : 'MultiView layout changed to ' + layout + ' screens.');
  }

  if (els.fullscreen) els.fullscreen.addEventListener('click', () => void enterBorderlessFullscreen());
  if (els.exitFullscreen) els.exitFullscreen.addEventListener('click', () => void exitBorderlessFullscreen());
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) pseudoFullscreen = false;
    const pageIsFullscreen = document.fullscreenElement === document.documentElement || pseudoFullscreen;
    setFullscreenState(pageIsFullscreen);
  });
  ['pointermove', 'pointerdown', 'touchstart', 'touchmove', 'wheel'].forEach((eventName) => {
    document.addEventListener(eventName, revealFullscreenControls, { passive: true });
  });
  document.addEventListener('keydown', (event) => {
    if (document.body.classList.contains('mv-fullscreen')) revealFullscreenControls();
  });

  document.addEventListener('keydown', (event) => {
    if ((event.key === 'f' || event.key === 'F') && !event.ctrlKey && !event.metaKey && !event.altKey &&
        !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement && document.activeElement.tagName)) {
      event.preventDefault();
      if (document.fullscreenElement || pseudoFullscreen) void exitBorderlessFullscreen();
      else void enterBorderlessFullscreen();
    }
  });

  els.add.addEventListener('click', () => openPicker());
  if (els.tvMode) els.tvMode.addEventListener('click', () => {
    if (els.tvHelp) els.tvHelp.hidden = false;
  });
  if (els.closeTvHelp) els.closeTvHelp.addEventListener('click', () => {
    if (els.tvHelp) els.tvHelp.hidden = true;
  });
  if (els.startTvCast) els.startTvCast.addEventListener('click', async () => {
    if (els.tvHelp) els.tvHelp.hidden = true;
    document.body.classList.add('mv-tv-casting');
    await enterBorderlessFullscreen();
    // Landscape gives the TV the intended wide 2-up / 4-up canvas.
    // Orientation locking is optional and only supported in some Android browsers.
    try {
      if (screen.orientation && typeof screen.orientation.lock === 'function') {
        await screen.orientation.lock('landscape');
      }
    } catch (_) {
      // The device may require automatic rotation to be enabled.
    }
    setGlobalStatus('TV layout ready. On Android, open Quick Settings and choose Cast / Screen Cast / Smart View, then select your TV. Google Home screen mirroring is another option.');
  });

  window.addEventListener('message', (event) => {
    if (event.origin !== location.origin || !event.data) return;
    if (event.data.type === 'scores-multiview-add-stream-channel') {
      addStreamChannelToFirstAvailable(event.data.payload);
    } else if (event.data.type === 'scores-multiview-set-channels') {
      channels = Array.isArray(event.data.channels) ? event.data.channels.filter((channel) =>
        channel && channel.id && channel.isStreamChannel === true &&
        ((Array.isArray(channel.catalogCandidates) && channel.catalogCandidates.length) ||
          channel.discovering === true)
      ) : [];
      try { localStorage.setItem(CHANNELS_KEY, JSON.stringify(channels)); } catch (_) {}
      renderGameList();
    }
  });

  els.closePicker.addEventListener('click', closePicker);
  els.picker.addEventListener('click', (event) => {
    if (event.target === els.picker) closePicker();
  });
  els.search.addEventListener('input', renderGameList);
  els.layoutButtons.forEach((button) => button.addEventListener('click', () => setLayout(button.dataset.layout)));

  if (els.hoverAudio) {
    els.hoverAudio.addEventListener('click', () => {
      hoverAudioEnabled = !hoverAudioEnabled;
      els.hoverAudio.classList.toggle('is-active', hoverAudioEnabled);
      els.hoverAudio.setAttribute('aria-pressed', String(hoverAudioEnabled));
      setGlobalStatus(hoverAudioEnabled ? 'Audio-follow-hover enabled.' : 'Audio-follow-hover turned off.');
    });
  }
  if (els.qualityCap) {
    els.qualityCap.addEventListener('change', () => {
      const val = els.qualityCap.value;
      maxQualityHeight = val === 'auto' ? 0 : Number(val) || 0;
      slots.forEach((s) => applyQualityCapToSlot(s));
      setGlobalStatus(maxQualityHeight ? `Capped HLS streams to max ${maxQualityHeight}p.` : 'HLS quality set to Auto.');
    });
  }
  if (els.clutchFill) {
    els.clutchFill.addEventListener('click', () => {
      const ranked = SA ? SA.sortGamesClutchFirst(games) : sortGames(games);
      const liveOnly = ranked.filter((g) => String(g.state || '').toLowerCase() === 'in');
      const activeKeys = new Set(slots.filter(Boolean).map((s) => gameKey(s.game)));
      let added = 0;
      for (const g of liveOnly) {
        if (activeKeys.has(gameKey(g))) continue;
        const idx = firstEmptySlot();
        if (idx < 0) break;
        activeKeys.add(gameKey(g));
        void addGameToSlot(g, idx);
        added += 1;
      }
      setGlobalStatus(added ? `Added ${added} live game(s) prioritized by closeness.` : 'No empty slots or additional live games to fill.');
    });
  }
  if (els.saveLayout) {
    els.saveLayout.addEventListener('click', () => {
      const payload = {
        layoutMode,
        maxQualityHeight,
        hoverAudioEnabled,
        games: slots.slice(0, layout).map((s) => (s ? s.game : null))
      };
      try {
        localStorage.setItem(SAVED_LAYOUT_KEY, JSON.stringify(payload));
        if (els.loadLayout) els.loadLayout.hidden = false;
        setGlobalStatus('Saved your current MultiView layout.');
      } catch (_) {}
    });
  }
  if (els.loadLayout) {
    els.loadLayout.addEventListener('click', () => {
      try {
        const saved = JSON.parse(localStorage.getItem(SAVED_LAYOUT_KEY) || 'null');
        if (!saved) return;
        setLayout(saved.layoutMode || '2');
        maxQualityHeight = Number(saved.maxQualityHeight) || 0;
        if (els.qualityCap) els.qualityCap.value = maxQualityHeight ? String(maxQualityHeight) : 'auto';
        hoverAudioEnabled = saved.hoverAudioEnabled === true;
        if (els.hoverAudio) {
          els.hoverAudio.classList.toggle('is-active', hoverAudioEnabled);
          els.hoverAudio.setAttribute('aria-pressed', String(hoverAudioEnabled));
        }
        const savedGames = Array.isArray(saved.games) ? saved.games : [];
        savedGames.forEach((g, idx) => {
          if (g && idx < layout && !slots[idx]) void addGameToSlot(g, idx);
        });
        setGlobalStatus('Restored your saved MultiView layout.');
      } catch (_) {}
    });
  }

  // Periodic stream health + live-edge check for all active tiles
  setInterval(() => {
    slots.forEach((slot) => {
      if (!slot || slot.destroyed) return;
      if (slot.healthDot && SA) {
        const h = SA.computeBufferHealthBadge(slot.video, slot.hls);
        slot.healthDot.className = 'mv-health-dot is-' + h;
        slot.healthDot.title = 'Stream health: ' + h;
      }
      if (slot.liveEdgeBtn && String(slot.game && slot.game.state || '').toLowerCase() === 'in') {
        try {
          const s = slot.video.seekable;
          slot.liveEdgeBtn.hidden = !(s && s.length > 0 && s.end(s.length - 1) - slot.video.currentTime > 15);
        } catch (_) {
          slot.liveEdgeBtn.hidden = true;
        }
      }
    });
  }, 2000);

  els.stopAll.addEventListener('click', () => {
    slots.forEach((slot) => {
      if (!slot) return;
      slot.video.pause();
      if (slot.hls) {
        try { slot.hls.stopLoad(); } catch (_) {}
      }
      if (slot.dash && typeof slot.dash.pause === 'function') {
        try { slot.dash.pause(); } catch (_) {}
      }
      slot.tile.classList.remove('is-loading');
      setSlotStatus(slot, 'Paused. Press the play button in this screen to resume.');
      slot.playPause.textContent = '▶';
      slot.playPause.title = 'Resume this stream';
    });
    setAudioOwner(null);
    setGlobalStatus('All MultiView streams paused. Resume any screen independently.');
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (!els.picker.hidden) {
      closePicker();
      return;
    }
    if (pseudoFullscreen && !document.fullscreenElement) {
      void exitBorderlessFullscreen();
    }
  });

  renderGrid();

  // Add-on channels such as NFL RedZone are passed as already-resolved
  // stream sources and occupy one MultiView tile like any other source.
  try {
    const pendingKey = 'scores-and-streams-multiview-pending-stream-v1';
    const pendingChannel = JSON.parse(localStorage.getItem(pendingKey) || 'null');
    if (pendingChannel) {
      localStorage.removeItem(pendingKey);
      addStreamChannelToFirstAvailable(pendingChannel);
    }
  } catch (error) {
    console.warn('[multiview] Could not restore pending stream channel:', error);
  }

  // If MultiView was launched from an already-playing live player, put that
  // matchup in the first tile automatically. The source player has already
  // been stopped before this iframe is opened, preventing overlapping audio.
  try {
    const startKey = 'scores-and-streams-multiview-start-v1';
    const startGame = JSON.parse(localStorage.getItem(startKey) || 'null');
    if (startGame && startGame.id && startGame.league && startGame.away && startGame.home) {
      localStorage.removeItem(startKey);
      const identity = gameKey(startGame);
      if (!slots.some((slot) => slot && gameKey(slot.game) === identity)) {
        const index = firstEmptySlot();
        if (index >= 0) void addGameToSlot(startGame, index);
      }
    }
  } catch (error) {
    console.warn('[multiview] Could not restore the current live matchup:', error);
  }

  if (!games.length && activeSlotCount() > 0) {
    setGlobalStatus('Live stream loaded. Add games or other channels to the remaining MultiView screens.');
  } else if (!games.length) {
    setGlobalStatus('No loaded game list was received. Return to Scores and reopen MultiView after loading schedules.');
  } else {
    setGlobalStatus(games.length + ' live or upcoming game(s) available from your loaded schedules.');
  }
})();