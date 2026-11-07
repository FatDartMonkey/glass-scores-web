'use strict';

(() => {
  const SNAPSHOT_KEY = 'scores-and-streams-multiview-games-v1';
  const CAST_RECEIVER_APP_ID = 'REPLACE_WITH_REGISTERED_CAST_RECEIVER_APP_ID';
  const CAST_NAMESPACE = 'urn:x-cast:com.scoresandstreams.multiview';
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
    castMultiView: document.getElementById('castMultiViewBtn')
  };

  let layout = 2;
  let targetSlot = null;
  let audioOwner = null;
  let resolveQueue = Promise.resolve();
  let castContext = null;
  let castApiAvailable = false;
  let pseudoFullscreen = false;
  let idleTimer = null;
  let games = readGames();
  const slots = [null, null, null, null];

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
    return teamName(game.away) + ' vs ' + teamName(game.home);
  }

  function gameKey(game) {
    return String(game.league || '') + ':' + String(game.id || '');
  }

  function gameStatus(game) {
    const state = String(game.state || '').toLowerCase();
    if (state === 'in') {
      return String(game.shortDetail || game.statusName || 'LIVE').trim() || 'LIVE';
    }
    return String(game.shortDetail || game.statusName || game.date || 'UPCOMING').trim();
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
      els.summary.textContent = used + ' of ' + layout + ' screens in use · Add live or upcoming games from your loaded schedules.';
    }
    if (els.add) {
      els.add.disabled = used >= layout;
      els.add.textContent = used >= layout ? 'ALL SCREENS FULL' : '＋ ADD GAME';
    }
    els.layoutButtons.forEach((button) => {
      const active = Number(button.dataset.layout) === layout;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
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

  function setCastAvailability(available) {
    castApiAvailable = available === true;
    if (els.castMultiView) els.castMultiView.disabled = !castApiAvailable;
  }

  function initializeCastSdk() {
    window.__onGCastApiAvailable = (available) => {
      if (!available || !window.cast || !window.cast.framework || !window.chrome || !window.chrome.cast) {
        setCastAvailability(false);
        return;
      }
      try {
        castContext = window.cast.framework.CastContext.getInstance();
        castContext.setOptions({
          receiverApplicationId: CAST_RECEIVER_APP_ID === 'REPLACE_WITH_REGISTERED_CAST_RECEIVER_APP_ID'
            ? (window.chrome.cast.media.DEFAULT_MEDIA_RECEIVER_APP_ID || 'CC1AD845')
            : CAST_RECEIVER_APP_ID,
          autoJoinPolicy: window.chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED
        });
        setCastAvailability(true);
      } catch (error) {
        console.warn('[multiview] Google Cast initialization failed:', error);
        setCastAvailability(false);
      }
    };

    if (window.cast && window.cast.framework && window.chrome && window.chrome.cast) {
      window.__onGCastApiAvailable(true);
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';
    script.async = true;
    script.onerror = () => {
      setCastAvailability(false);
      console.info('[multiview] Google Cast SDK is unavailable in this browser.');
    };
    document.head.appendChild(script);
  }

  async function castSlot(slot) {
    if (!slot || slot.destroyed || !castApiAvailable || !castContext) {
      setSlotStatus(slot, 'Google Cast is not available in this browser. Try Chrome on desktop or Android.');
      return;
    }
    const source = slot.streams[slot.currentSourceIndex];
    if (!source || !source.url) {
      setSlotStatus(slot, 'Choose a stream source before casting.');
      return;
    }
    if (sourceHasRemoteHeaders(source)) {
      setSlotStatus(slot, 'This source requires private request headers that a standard Cast receiver cannot use. Try another source.');
      return;
    }

    let mediaUrl;
    try {
      mediaUrl = new URL(String(source.url));
      if (mediaUrl.protocol !== 'https:' || mediaUrl.username || mediaUrl.password) {
        throw new Error('A public HTTPS stream URL is required for Chromecast.');
      }
    } catch (error) {
      setSlotStatus(slot, error.message || 'This stream URL cannot be sent to Chromecast.');
      return;
    }

    const type = String(source.type || '').toLowerCase();
    const isHlsSource = type === 'hls' || /\.m3u8(?:$|[?#])/i.test(mediaUrl.href);
    const isDashSource = type === 'dash' || /\.mpd(?:$|[?#])/i.test(mediaUrl.href);
    const mimeType = isHlsSource
      ? 'application/x-mpegURL'
      : isDashSource
        ? 'application/dash+xml'
        : (source.mimeType || (type === 'file' ? 'video/mp4' : ''));
    if (!mimeType) {
      setSlotStatus(slot, 'This stream type cannot be identified for Chromecast playback.');
      return;
    }

    try {
      setSlotStatus(slot, 'Connecting to Chromecast…');
      let session = castContext.getCurrentSession();
      if (!session) {
        await castContext.requestSession();
        session = castContext.getCurrentSession();
      }
      if (!session) throw new Error('No Cast device was selected.');

      const mediaInfo = new window.chrome.cast.media.MediaInfo(mediaUrl.toString(), mimeType);
      mediaInfo.streamType = String(slot.game.state || '').toLowerCase() === 'in'
        ? window.chrome.cast.media.StreamType.LIVE
        : window.chrome.cast.media.StreamType.BUFFERED;
      const metadata = new window.chrome.cast.media.GenericMediaMetadata();
      metadata.title = matchup(slot.game);
      metadata.subtitle = source.name || 'Scores & Streams';
      mediaInfo.metadata = metadata;

      const request = new window.chrome.cast.media.LoadRequest(mediaInfo);
      request.autoplay = true;
      await session.loadMedia(request);

      if (slot.hls) {
        try { slot.hls.stopLoad(); } catch (_) {}
      }
      if (slot.dash && typeof slot.dash.pause === 'function') {
        try { slot.dash.pause(); } catch (_) {}
      }
      slot.video.pause();
      setSlotStatus(slot, 'Playing ' + matchup(slot.game) + ' on your Cast device.');
      setGlobalStatus('Casting ' + matchup(slot.game) + '. This sends one game, not the full four-screen grid.');
    } catch (error) {
      const message = error && (error.description || error.message) || 'Cast could not start.';
      setSlotStatus(slot, 'Chromecast error: ' + message);
    }
  }

  async function castEntireMultiView() {
    if (CAST_RECEIVER_APP_ID === 'REPLACE_WITH_REGISTERED_CAST_RECEIVER_APP_ID') {
      setGlobalStatus('The custom MultiView receiver is ready in the code, but Google Cast registration is required. Register /cast-multiview-receiver.html in the Google Cast SDK Developer Console, then replace CAST_RECEIVER_APP_ID in public/multiview.js with its app ID.');
      return;
    }
    if (!castApiAvailable || !castContext) {
      setGlobalStatus('Google Cast is unavailable in this browser. Open MultiView in Chrome on a Cast-compatible device.');
      return;
    }
    const selected = slots.slice(0, layout).filter(Boolean);
    if (!selected.length) {
      setGlobalStatus('Add at least one game before casting MultiView.');
      return;
    }
    const streams = [];
    for (const slot of selected) {
      const source = slot.streams[slot.currentSourceIndex];
      if (!source || !source.url) {
        setSlotStatus(slot, 'Choose a stream source before casting.');
        setGlobalStatus('Every screen needs a loaded stream source before casting.');
        return;
      }
      if (sourceHasRemoteHeaders(source)) {
        setSlotStatus(slot, 'This source needs private request headers and cannot be sent directly to the Cast receiver.');
        setGlobalStatus('One or more selected streams require private headers. Choose compatible public sources for casting.');
        return;
      }
      let url;
      try {
        url = new URL(String(source.url));
        if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Only public HTTPS streams can be cast.');
      } catch (error) {
        setGlobalStatus(error.message || 'One of the selected streams has an unsupported URL.');
        return;
      }
      streams.push({
        title: matchup(slot.game),
        url: url.toString(),
        type: String(source.type || (/\\.m3u8(?:$|[?#])/i.test(url.href) ? 'hls' : /\\.mpd(?:$|[?#])/i.test(url.href) ? 'dash' : '')),
        mimeType: source.mimeType || ''
      });
    }

    try {
      setGlobalStatus('Connecting to your Cast device…');
      let session = castContext.getCurrentSession();
      if (!session) {
        await castContext.requestSession();
        session = castContext.getCurrentSession();
      }
      if (!session) throw new Error('No Cast device was selected.');
      await session.sendMessage(CAST_NAMESPACE, {
        type: 'MULTIVIEW_LOAD',
        payload: { layout: streams.length > 2 ? 4 : layout, streams }
      });
      selected.forEach((slot) => {
        if (slot.hls) { try { slot.hls.stopLoad(); } catch (_) {} }
        if (slot.dash && typeof slot.dash.pause === 'function') { try { slot.dash.pause(); } catch (_) {} }
        slot.video.pause();
        setSlotStatus(slot, 'Playing on your Cast device.');
      });
      setGlobalStatus('Casting ' + streams.length + ' stream(s) in a ' + (streams.length > 2 ? '2×2' : '2-screen') + ' MultiView layout. Use the TV screen controls to switch audio.');
    } catch (error) {
      setGlobalStatus('MultiView Cast failed: ' + (error && (error.description || error.message) || 'Could not connect to the receiver.'));
    }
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
  }

  function renderGrid() {
    els.grid.dataset.layout = String(layout);
    els.grid.replaceChildren();
    for (let i = 0; i < layout; i += 1) {
      const slot = slots[i];
      if (slot) els.grid.appendChild(slot.tile);
      else els.grid.appendChild(createPlaceholder(i));
    }
    updateHeader();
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

    const head = document.createElement('div');
    head.className = 'mv-tile-head';
    const titleWrap = document.createElement('div');
    titleWrap.className = 'mv-tile-title';
    const dot = document.createElement('span');
    dot.className = 'mv-live-dot';
    dot.hidden = String(game.state || '').toLowerCase() !== 'in';
    const title = document.createElement('strong');
    title.textContent = matchup(game);
    titleWrap.append(dot, title);

    const actions = document.createElement('div');
    actions.className = 'mv-tile-actions';
    const playPause = makeIconButton('Ⅱ', 'Pause or resume this stream');
    const fullscreen = makeIconButton('⛶', 'Expand this screen');
    const remove = makeIconButton('×', 'Remove this game');
    const castButton = makeIconButton('CAST', 'Cast this game to a Chromecast or Google Cast TV');
    castButton.classList.add('mv-remote-btn', 'mv-cast-btn');
    castButton.hidden = !castApiAvailable;
    const airplayButton = makeIconButton('AIRPLAY', 'Play this game on an Apple TV using AirPlay');
    airplayButton.classList.add('mv-remote-btn', 'mv-airplay-btn');
    airplayButton.hidden = true;
    actions.append(playPause, airplayButton, fullscreen, remove);
    castButton.hidden = true;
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
      index, game, tile, title, video, stage, status, sourceSelect,
      audio, volume, playPause, castButton, airplayButton, fullscreen, hls: null, dash: null,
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
      setAudioOwner(audioOwner === index ? null : index);
    });

    volume.addEventListener('input', () => {
      video.volume = Number(volume.value);
      if (audioOwner !== index) setAudioOwner(index);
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

    castButton.addEventListener('click', () => void castSlot(slot));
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
          maxBufferLength: 15,
          maxMaxBufferLength: 30,
          backBufferLength: 20,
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

  function renderGameList() {
    const query = String(els.search.value || '').trim().toLowerCase();
    const activeKeys = new Set(slots.filter(Boolean).map((slot) => gameKey(slot.game)));
    const rows = sortGames(games).filter((game) => {
      if (activeKeys.has(gameKey(game))) return false;
      if (!query) return true;
      return (matchup(game) + ' ' + game.league + ' ' + gameStatus(game)).toLowerCase().includes(query);
    });
    els.list.replaceChildren();
    els.gameCount.textContent = rows.length + ' game' + (rows.length === 1 ? '' : 's') + ' available';
    if (!rows.length) {
      const empty = document.createElement('div');
      empty.className = 'mv-picker-empty';
      empty.textContent = games.length
        ? 'No matching games. Try a different search or remove an existing screen.'
        : 'No upcoming or live games were passed from the main Scores screen. Return to Scores, load a league schedule, then reopen MultiView.';
      els.list.appendChild(empty);
      return;
    }

    rows.forEach((game) => {
      const row = document.createElement('div');
      row.className = 'mv-game-row';
      const info = document.createElement('div');
      info.className = 'mv-game-info';
      const name = document.createElement('strong');
      name.textContent = matchup(game);
      const detail = document.createElement('span');
      detail.textContent = String(game.league).toUpperCase() + ' · ' + gameStatus(game);
      info.append(name, detail);
      const add = document.createElement('button');
      add.type = 'button';
      add.className = 'mv-game-add';
      add.textContent = 'ADD';
      add.addEventListener('click', () => addGameToSlot(game, targetSlot));
      row.append(info, add);
      els.list.appendChild(row);
    });
  }

  async function addGameToSlot(game, index) {
    if (!game || !Number.isInteger(index) || index < 0 || index >= layout || slots[index]) return;
    if (slots.some((slot) => slot && gameKey(slot.game) === gameKey(game))) {
      setGlobalStatus('That game is already in MultiView.');
      return;
    }
    closePicker();
    const slot = createSlot(game, index);
    slots[index] = slot;
    renderGrid();
    setGlobalStatus('Queued stream lookup for ' + matchup(game) + '…');
    const pending = resolveQueue.then(() => resolveSlot(slot));
    resolveQueue = pending.catch(() => {});
    await pending;
    renderGrid();
  }

  function setLayout(nextLayout) {
    const next = Number(nextLayout);
    if (![2, 4].includes(next) || next === layout) return;
    if (next === 2 && (slots[2] || slots[3])) {
      const confirmed = window.confirm('Switching to 2 View will remove games in screens 3 and 4. Continue?');
      if (!confirmed) return;
      [2, 3].forEach(removeSlot);
    }
    layout = next;
    renderGrid();
    setGlobalStatus('MultiView layout changed to ' + layout + ' screens.');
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
  if (els.castMultiView) els.castMultiView.addEventListener('click', () => void castEntireMultiView());
  els.closePicker.addEventListener('click', closePicker);
  els.picker.addEventListener('click', (event) => {
    if (event.target === els.picker) closePicker();
  });
  els.search.addEventListener('input', renderGameList);
  els.layoutButtons.forEach((button) => button.addEventListener('click', () => setLayout(button.dataset.layout)));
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

  initializeCastSdk();
  renderGrid();
  if (!games.length) {
    setGlobalStatus('No loaded game list was received. Return to Scores and reopen MultiView after loading schedules.');
  } else {
    setGlobalStatus(games.length + ' live or upcoming game(s) available from your loaded schedules.');
  }
})();