'use strict';

(() => {
  // Prevent page-level pinch/double-tap zoom from changing the player viewport.
  // This is scoped to the standalone stream player; sliders and buttons remain usable.
  const preventPlayerZoom = (event) => {
    if (event.cancelable) event.preventDefault();
  };
  document.addEventListener('gesturestart', preventPlayerZoom, { passive: false });
  document.addEventListener('gesturechange', preventPlayerZoom, { passive: false });
  document.addEventListener('gestureend', preventPlayerZoom, { passive: false });
  document.addEventListener('touchmove', (event) => {
    if (event.touches && event.touches.length > 1) preventPlayerZoom(event);
  }, { passive: false });

  const video = document.getElementById('playerVideo');
  const status = document.getElementById('playerStatus');
  const title = document.getElementById('gameTitle');
  const sourceSelect = document.getElementById('sourceSelect');
  const playPauseButton = document.getElementById('videoPlayPause');
  const seekControl = document.getElementById('videoSeek');
  const currentTimeLabel = document.getElementById('videoCurrentTime');
  const durationLabel = document.getElementById('videoDuration');
  const fullscreenButton = document.getElementById('videoFullscreen');
  const volumeControl = document.getElementById('videoVolume');
  const muteButton = document.getElementById('videoMute');
  const videoStage = document.querySelector('.video-stage');
  const playerHeader = document.getElementById('playerHeader');
  const mobilePlayerLayout = document.documentElement.classList.contains('mobile-player-layout');
  let analyticsPlaybackSent = false;
  const panel = document.getElementById('cinemaPanel');
  const recoveryApi = window.StreamRecovery || null;
  const cooldownTracker = recoveryApi ? recoveryApi.createCooldownTracker() : null;
  const isMiniEmbed = new URLSearchParams(location.search).get('mini') === '1';
  if (isMiniEmbed) document.documentElement.classList.add('is-mini-embed');
  let cinema = null;
  let currentPlayerPayload = null;
  const multiViewButtons = [
    document.getElementById('openMultiViewBtn'),
    document.getElementById('multiViewOverlayBtn')
  ].filter(Boolean);

  function openMultiViewFromPlayer() {
    const key = 'scores-and-streams-multiview-games-v1';
    try {
      const saved = JSON.parse(localStorage.getItem(key) || '[]');
      const supplied = currentPlayerPayload && currentPlayerPayload.multiViewGames;
      const games = Array.isArray(supplied) && supplied.length ? supplied : (Array.isArray(saved) ? saved : []);
      const game = currentPlayerPayload && currentPlayerPayload.multiViewGame;
      if (game && game.id && game.league && game.away && game.home) {
        const identity = String(game.league).toUpperCase() + ':' + String(game.id);
        const next = games.filter((item) =>
          String(item && item.league || '').toUpperCase() + ':' + String(item && item.id || '') !== identity
        );
        next.unshift(game);
        games.splice(0, games.length, ...next);
      }
      localStorage.setItem(key, JSON.stringify(games.slice(0, 240)));
    } catch (error) {
      console.warn('[stream-player] Could not prepare the MultiView schedule:', error);
    }

    const overlay = document.getElementById('playerMultiViewOverlay');
    const frame = document.getElementById('playerMultiViewFrame');
    if (!overlay || !frame) {
      showStatus('MultiView could not be loaded inside the player. Please refresh the app.');
      return;
    }

    // Hand the current matchup to MultiView, then fully tear down this player.
    // Leaving the original HLS/DASH instance alive behind the overlay causes
    // duplicate audio and can keep a provider session connected twice.
    try {
      const game = currentPlayerPayload && currentPlayerPayload.multiViewGame;
      if (game && game.id && game.league && game.away && game.home) {
        localStorage.setItem('scores-and-streams-multiview-start-v1', JSON.stringify(game));
      } else {
        localStorage.removeItem('scores-and-streams-multiview-start-v1');
      }
    } catch (error) {
      console.warn('[stream-player] Could not hand the current game to MultiView:', error);
    }
    stopPlayback();
    overlay.hidden = false;
    frame.src = '/multiview.html?v=multiview-audio-pip-20261107-1';
  }

  function closeMultiViewFromPlayer() {
    const overlay = document.getElementById('playerMultiViewOverlay');
    const frame = document.getElementById('playerMultiViewFrame');
    if (overlay) overlay.hidden = true;
    if (frame) frame.src = 'about:blank';
  }

  multiViewButtons.forEach((button) => button.addEventListener('click', openMultiViewFromPlayer));
  const closePlayerMultiView = document.getElementById('closePlayerMultiView');
  if (closePlayerMultiView) closePlayerMultiView.addEventListener('click', closeMultiViewFromPlayer);
  window.addEventListener('message', (event) => {
    if (event.origin === location.origin && event.data && event.data.type === 'scores-multiview-close') {
      closeMultiViewFromPlayer();
    }
  });
  if (window.scoresAnalytics) window.scoresAnalytics.track('stream_player_open', { view: 'stream-player' });
  video.addEventListener('playing', () => {
    if (analyticsPlaybackSent) return;
    analyticsPlaybackSent = true;
    if (window.scoresAnalytics) window.scoresAnalytics.track('stream_playback_started', { view: 'stream-player' });
  }, { passive: true });

  let controlsHideTimer = null;
  let seekingFromControl = false;
  let streams = [];
  let hls = null;
  let dash = null;
  let castContext = null;
  let remotePlayer = null;
  let remoteController = null;
  let castLoadInProgress = false;
  let automaticMovieRetry = false;
  let airPlaySupported = typeof video.webkitShowPlaybackTargetPicker === 'function';
  let playbackGeneration = 0;
  let playbackStarted = false;
  let playbackRetryAttempts = 0;
  let playbackStartupTimer = null;
  let playbackStallTimer = null;
  let playbackRetryTimer = null;
  let playbackStableTimer = null;
  let playbackSourceTimer = null;
  let bufferStatusTimer = null;
  let sourceAdvanceTimer = null;
  let activeSourceIndex = -1;
  const attemptedSourceIndexes = new Set();
  const attemptedMovieSourceIndexes = new Set();
  const MAX_AUTO_MOVIE_RETRIES = 8;
  const MAX_PLAYBACK_RECOVERIES = 2;
  const SOURCE_STARTUP_TIMEOUT_MS = 45000;
  const SOURCE_STALL_TIMEOUT_MS = 32000;
  function timeoutSignal(ms) {
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      return AbortSignal.timeout(ms);
    }
    const ctrl = new AbortController();
    window.setTimeout(() => ctrl.abort(), ms);
    return ctrl.signal;
  }
  const canPlayMkv = (() => {
    try { return Boolean(video && typeof video.canPlayType === 'function' && video.canPlayType('video/x-matroska')); }
    catch { return false; }
  })();
  const canPlayWebm = (() => {
    try { return Boolean(video && typeof video.canPlayType === 'function' && video.canPlayType('video/webm')); }
    catch { return false; }
  })();
  function isUnplayableContainer(source) {
    if (!source) return false;
    const mime = String(source.mimeType || '').split(';')[0].trim().toLowerCase();
    const urlPath = String(source.url || '').split(/[?#]/)[0].toLowerCase();
    if (/^video\/(?:x-msvideo|avi|x-flv|x-ms-wmv)$/.test(mime) || /\.(?:avi|flv|wmv)$/.test(urlPath)) return true;
    if (!canPlayMkv && (mime === 'video/x-matroska' || /\.mkv$/.test(urlPath))) return true;
    if (!canPlayWebm && (mime === 'video/webm' || /\.webm$/.test(urlPath))) return true;
    if ((recoveryApi && recoveryApi.isUnsupportedVideoCodec && recoveryApi.isUnsupportedVideoCodec(source)) ||
        (audioLang && audioLang.isUnsupportedVideoCodecHint && audioLang.isUnsupportedVideoCodecHint(source))) return true;
    return false;
  }
  const remotePlayPause = document.getElementById('remotePlayPause');
  const castStop = document.getElementById('castStop');
  const castButton = document.getElementById('castButton');
  // Keep Android's visual viewport height in sync with browser chrome,
  // orientation changes, and fullscreen transitions.
  function updateVisiblePlayerHeight() {
    const viewportHeight = window.visualViewport && Number(window.visualViewport.height) > 0
      ? window.visualViewport.height
      : window.innerHeight;
    if (Number.isFinite(viewportHeight) && viewportHeight > 0) {
      document.documentElement.style.setProperty('--gs-visible-height', Math.round(viewportHeight) + 'px');
    }
  }
  updateVisiblePlayerHeight();
  window.addEventListener('resize', updateVisiblePlayerHeight, { passive: true });
  window.addEventListener('orientationchange', () => window.setTimeout(updateVisiblePlayerHeight, 80), { passive: true });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', updateVisiblePlayerHeight, { passive: true });
    window.visualViewport.addEventListener('scroll', updateVisiblePlayerHeight, { passive: true });
  }
  document.addEventListener('fullscreenchange', updateVisiblePlayerHeight);

  const loadingScreenEl = document.getElementById('loadingScreen');
  const loadingScreenTextEl = document.getElementById('loadingScreenText');
  function showLoadingScreen(message = 'Loading…') {
    if (loadingScreenTextEl) loadingScreenTextEl.textContent = String(message || 'Loading…');
    if (loadingScreenEl) {
      loadingScreenEl.classList.remove('is-hidden');
      loadingScreenEl.setAttribute('aria-busy', 'true');
    }
    hideStatus();
  }
  function hideLoadingScreen() {
    if (loadingScreenEl) {
      loadingScreenEl.classList.add('is-hidden');
      loadingScreenEl.setAttribute('aria-busy', 'false');
    }
  }

  const statusTextEl = document.getElementById('playerStatusText');
  const statusSwitchSourceBtn = document.getElementById('statusSwitchSource');
  function hasAlternateSources() {
    const movieSources = currentPlayerPayload && Array.isArray(currentPlayerPayload.movieSources)
      ? currentPlayerPayload.movieSources
      : [];
    return movieSources.length > 1 || streams.length > 1;
  }
  function showStatus(message, offerSourceSwitch = null) {
    hideLoadingScreen();
    const text = String(message || '');
    if (statusTextEl) statusTextEl.textContent = text;
    else status.textContent = text;
    const autoOffer = offerSourceSwitch === null
      ? hasAlternateSources() && /(could not|did not start|failed|unsupported|expired|all available sources|try another|switch source)/i.test(text)
      : !!offerSourceSwitch && hasAlternateSources();
    if (statusSwitchSourceBtn) statusSwitchSourceBtn.hidden = !autoOffer;
    status.classList.toggle('has-action', autoOffer);
    status.hidden = false;
  }

  function hideStatus() {
    if (statusSwitchSourceBtn) statusSwitchSourceBtn.hidden = true;
    status.classList.remove('has-action');
    status.hidden = true;
  }

  if (statusSwitchSourceBtn) {
    statusSwitchSourceBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      openSourceSheet();
    });
  }

  function clearBufferStatus() {
    window.clearTimeout(bufferStatusTimer);
    bufferStatusTimer = null;

    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      hideLoadingScreen();
    }

    const message = String((statusTextEl || status).textContent || '');
    if (/^(Buffering live stream|The stream connection paused|The stream stalled\. Reconnecting video segments|A stream segment is delayed|Playlist loaded\. Waiting for video segments|Waiting for the first video segments)/i.test(message)) {
      hideStatus();
    }

    if (playbackStarted && !video.paused && !video.ended &&
        video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
      window.clearTimeout(playbackRetryTimer);
      window.clearTimeout(playbackStallTimer);
      playbackRetryTimer = null;
      playbackStallTimer = null;
    }
  }

  function scheduleBufferStatus(message) {
    window.clearTimeout(bufferStatusTimer);
    bufferStatusTimer = window.setTimeout(() => {
      bufferStatusTimer = null;
      if (!video.paused && !video.ended && video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) {
        showLoadingScreen(message || 'Loading…');
      }
    }, 1200);
  }

  function clearPlaybackHealthTimers() {
    window.clearTimeout(playbackStartupTimer);
    window.clearTimeout(playbackStallTimer);
    window.clearTimeout(playbackRetryTimer);
    window.clearTimeout(playbackStableTimer);
    window.clearTimeout(playbackSourceTimer);
    window.clearTimeout(bufferStatusTimer);
    window.clearTimeout(sourceAdvanceTimer);
    bufferStatusTimer = null;
    playbackStartupTimer = null;
    playbackStallTimer = null;
    playbackRetryTimer = null;
    playbackStableTimer = null;
    playbackSourceTimer = null;
    sourceAdvanceTimer = null;
  }

  function armSourceStartupWatchdog(index, generation) {
    window.clearTimeout(playbackSourceTimer);
    playbackSourceTimer = window.setTimeout(() => {
      playbackSourceTimer = null;
      if (generation !== playbackGeneration || index !== activeSourceIndex || playbackStarted) return;
      if (video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA && video.currentTime > 0) return;
      if (video.paused && video.currentSrc && video.readyState >= HTMLMediaElement.HAVE_METADATA) {
        showStatus('The stream is ready. Press Play to begin playback.');
        return;
      }
      advanceToNextSource('The stream did not start within the buffer window');
    }, SOURCE_STARTUP_TIMEOUT_MS);
  }

  function armSourceStallWatchdog(index, generation, delay = SOURCE_STALL_TIMEOUT_MS) {
    window.clearTimeout(playbackSourceTimer);
    const startTime = Number(video.currentTime) || 0;
    playbackSourceTimer = window.setTimeout(() => {
      playbackSourceTimer = null;
      if (generation !== playbackGeneration || index !== activeSourceIndex || video.paused || video.ended) return;
      const progressed = (Number(video.currentTime) || 0) > startTime + 0.25;
      if (progressed && video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) return;
      advanceToNextSource('The stream remained stalled after buffering and recovery attempts');
    }, delay);
  }

  function advanceToNextSource(reason) {
    if (sourceAdvanceTimer) return true;
    if (!streams.length || activeSourceIndex < 0) {
      showStatus(String(reason || 'This stream could not be played.') + '.');
      return false;
    }
    attemptedSourceIndexes.add(activeSourceIndex);
    const currentSource = streams[activeSourceIndex];
    const currentUrl = String(currentSource && currentSource.url || '');
    let nextIndex = -1;
    if (recoveryApi) {
      nextIndex = recoveryApi.pickNextHealthySource(streams, activeSourceIndex, {
        attemptedIndexes: attemptedSourceIndexes,
        isUnreliable: (src) => Boolean(cooldownTracker && cooldownTracker.isUnreliable(src)),
        isUnplayable: (src) => isUnplayableContainer(src) || String(src.url || '') === currentUrl,
        hasBadAudio: (src) => Boolean(window.AudioLanguage?.appleCompatTier && window.AudioLanguage.appleCompatTier(src) === 1)
      });
    }
    if (nextIndex < 0) {
      for (let offset = 1; offset <= streams.length; offset += 1) {
        const candidateIndex = (activeSourceIndex + offset) % streams.length;
        const candidate = streams[candidateIndex];
        if (!candidate || !candidate.url || attemptedSourceIndexes.has(candidateIndex)) continue;
        if (String(candidate.url) === currentUrl) {
          attemptedSourceIndexes.add(candidateIndex);
          continue;
        }
        nextIndex = candidateIndex;
        break;
      }
    }
    if (cooldownTracker && currentSource) {
      cooldownTracker.markUnreliable(currentSource, reason || 'failure');
    }
    if (nextIndex < 0) {
      if (currentPlayerPayload?.isMovie && advanceMovieSource(reason)) return true;
      const msg = hasAlternateSources()
        ? (!canPlayMkv
          ? 'This source format is not supported on iPhone/iPad (e.g. MKV). Tap Switch source to pick an MP4 stream.'
          : 'This source did not start. Tap Switch source to try another one.')
        : (!canPlayMkv
          ? 'This stream could not play on this device. Try another source or go back to retry.'
          : 'This stream did not start. Try another source or go back to retry.');
      showStatus(msg, hasAlternateSources());
      console.warn('[stream-player] All unique sources were tried.', { attempted: Array.from(attemptedSourceIndexes), reason });
      return false;
    }
    showRecoveryNotice('Switched to a backup source', true);
    showLoadingScreen('Loading…');
    sourceSelect.value = String(nextIndex);
    console.warn('[stream-player] Advancing to next source.', { from: activeSourceIndex, to: nextIndex, reason });
    sourceAdvanceTimer = window.setTimeout(() => {
      sourceAdvanceTimer = null;
      if (sourceSelect.value !== String(nextIndex) || activeSourceIndex === nextIndex) return;
      playSource(nextIndex, { automatic: true });
    }, 900);
    return true;
  }

  function stopPlayback() {
    playbackGeneration += 1;
    clearPlaybackHealthTimers();
    playbackStarted = false;
    playbackRetryAttempts = 0;
    if (hls) {
      try { hls.destroy(); } catch (_) {}
      hls = null;
    }
    if (dash) {
      try { dash.reset(); } catch (_) {}
      dash = null;
    }
    try { video.pause(); } catch (_) {}
    video.removeAttribute('src');
    video.load();
  }

  function scheduleHlsRecovery(instance, reason, errorDetails = '') {
    if (!instance || hls !== instance || playbackRetryTimer) return;
    if (playbackRetryAttempts >= MAX_PLAYBACK_RECOVERIES) {
      console.warn('[stream-player] Playback recovery limit reached; trying another source.', { reason, attempts: playbackRetryAttempts });
      advanceToNextSource('This source failed after two recovery attempts');
      return;
    }

    const attempt = ++playbackRetryAttempts;
    const generation = playbackGeneration;
    const delay = attempt === 1 ? 1200 : 3500;
    showLoadingScreen('Loading…');

    playbackRetryTimer = window.setTimeout(() => {
      playbackRetryTimer = null;
      if (generation !== playbackGeneration || hls !== instance) return;
      try {
        if (reason === 'media') {
          instance.recoverMediaError();
        } else if (reason === 'network' && /manifest/i.test(String(errorDetails))) {
          // A fatal manifest request needs a new playlist request; startLoad()
          // alone only resumes segment loading after a playlist is available.
          const activeSource = streams[activeSourceIndex];
          if (!activeSource || !activeSource.url) {
            advanceToNextSource('The playlist could not be loaded');
            return;
          }
          instance.loadSource(activeSource.url);
        } else {
          instance.startLoad(-1);
        }
      } catch (error) {
        console.warn('[stream-player] HLS recovery attempt failed:', error);
      }
      if (!video.paused) video.play().catch(() => {});
      if (!playbackStarted) armPlaybackStartupWatchdog(instance, 18000);
      else armPlaybackStallWatchdog(instance, 10000);
    }, delay);
  }

  function armPlaybackStartupWatchdog(instance, delay = 25000) {
    window.clearTimeout(playbackStartupTimer);
    const generation = playbackGeneration;
    playbackStartupTimer = window.setTimeout(() => {
      playbackStartupTimer = null;
      if (generation !== playbackGeneration || hls !== instance || playbackStarted || video.paused || video.ended) return;
      if (video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA && video.currentTime > 0) return;
      scheduleHlsRecovery(instance, 'startup');
    }, delay);
  }

  function armPlaybackStallWatchdog(instance, delay = 10000) {
    window.clearTimeout(playbackStallTimer);
    const generation = playbackGeneration;
    playbackStallTimer = window.setTimeout(() => {
      playbackStallTimer = null;
      if (generation !== playbackGeneration || hls !== instance || video.paused || video.ended) return;
      if (video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) return;
      scheduleHlsRecovery(instance, 'stall');
    }, delay);
  }

  function markPlaybackStarted() {
    clearBufferStatus();
    playbackStarted = true;
    window.clearTimeout(playbackSourceTimer);
    playbackSourceTimer = null;
    window.clearTimeout(playbackStartupTimer);
    window.clearTimeout(playbackStallTimer);
    window.clearTimeout(playbackRetryTimer);
    playbackStartupTimer = null;
    playbackStallTimer = null;
    playbackRetryTimer = null;
    hideLoadingScreen();
    hideStatus();

    // Only reset the retry budget after playback has remained healthy for a
    // while, so a rapid connect/buffer/connect loop cannot retry forever.
    window.clearTimeout(playbackStableTimer);
    const generation = playbackGeneration;
    playbackStableTimer = window.setTimeout(() => {
      if (generation === playbackGeneration && !video.paused && video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
        playbackRetryAttempts = 0;
      }
    }, 45000);
  }

  function isHlsSource(source) {
    if (!source || !source.url) return false;
    return String(source.type || '').toLowerCase() === 'hls' ||
      /\.m3u8(?:$|[?#])/i.test(source.url) ||
      /mpegurl|x-mpegurl/i.test(source.mimeType || '');
  }

  function selectedStream() {
    return streams[Number(sourceSelect.value || 0)] || null;
  }

  async function prepareAirPlaySession(source) {
    if (!airPlaySupported || !source || !isHlsSource(source) || !source.castSourceId) {
      throw new Error('This source is not eligible for secure AirPlay.');
    }
    if (source.airPlayRelayUrl && source.airPlayRelayExpiresAt > Date.now() + 60000) {
      return source.airPlayRelayUrl;
    }
    if (source._airPlaySessionPromise) return source._airPlaySessionPromise;

    source._airPlaySessionPromise = (async () => {
      try {
        const response = await fetch('/api/cast/session', {
          method: 'POST',
          credentials: 'same-origin',
          cache: 'no-store',
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json'
          },
          body: JSON.stringify({ sourceId: source.castSourceId, mode: 'airplay' })
        });
        let session;
        try { session = await response.json(); }
        catch (_) { throw new Error('The secure AirPlay service returned an invalid response.'); }
        if (!response.ok || !session || !session.ok || !session.relayUrl) {
          throw new Error(session && session.error || ('Secure AirPlay service error ' + response.status + '.'));
        }
        source.airPlayRelayUrl = session.relayUrl;
        source.airPlayRelayExpiresAt = Date.now() +
          Math.max(60, Number(session.expiresInSeconds) || 7200) * 1000;
        delete source.airPlayRelayError;
        return source.airPlayRelayUrl;
      } catch (error) {
        source.airPlayRelayError = String(error && error.message || error);
        throw error;
      }
    })();

    try {
      return await source._airPlaySessionPromise;
    } finally {
      delete source._airPlaySessionPromise;
    }
  }

  const pipButton = document.getElementById('videoPip');

  function updatePictureInPictureControl() {
    if (!pipButton) return;
    const nativePip = !!(document.pictureInPictureEnabled && video && typeof video.requestPictureInPicture === 'function');
    const webkitPip = !!(video && typeof video.webkitSetPresentationMode === 'function');
    pipButton.hidden = !nativePip && !webkitPip;
    pipButton.title = nativePip || webkitPip ? 'Picture in Picture' : 'Picture-in-Picture is not supported by this browser';
    pipButton.setAttribute('aria-label', pipButton.title);
  }

  async function togglePictureInPicture() {
    if (!video || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
      showStatus('Start the stream before entering Picture-in-Picture.');
      return;
    }
    try {
      if (document.pictureInPictureElement === video) {
        await document.exitPictureInPicture();
        return;
      }
      if (typeof video.webkitSetPresentationMode === 'function') {
        video.webkitSetPresentationMode(video.webkitPresentationMode === 'picture-in-picture' ? 'inline' : 'picture-in-picture');
        return;
      }
      if (document.pictureInPictureEnabled && typeof video.requestPictureInPicture === 'function') {
        await video.requestPictureInPicture();
        return;
      }
      showStatus('Picture-in-Picture is not supported in this browser. Try Chrome on Android or a supported desktop browser.');
    } catch (error) {
      showStatus('Picture-in-Picture could not start: ' + (error && error.message || 'the browser blocked the request'));
    }
  }

  if (pipButton) pipButton.addEventListener('click', togglePictureInPicture);
  video.addEventListener('enterpictureinpicture', () => {
    if (pipButton) pipButton.setAttribute('aria-pressed', 'true');
  });
  video.addEventListener('leavepictureinpicture', () => {
    if (pipButton) pipButton.setAttribute('aria-pressed', 'false');
  });
  video.addEventListener('loadedmetadata', updatePictureInPictureControl);
  video.addEventListener('emptied', updatePictureInPictureControl);
  updatePictureInPictureControl();

  function initializeAirPlay() {
    airPlaySupported = !!(video && typeof video.webkitShowPlaybackTargetPicker === 'function');
    if (!airPlaySupported) return;
    // Use iPadOS's native AirPlay control in the video controls.
    video.setAttribute('x-webkit-airplay', 'allow');
    video.setAttribute('airplay', 'allow');
  }

  function setFullscreen(value) {
    const active = !!value;
    document.body.classList.toggle('fullscreen', active);
    document.documentElement.classList.toggle('stream-fullscreen', active);
    if (fullscreenButton) {
      fullscreenButton.dataset.state = active ? 'active' : 'inactive';
      fullscreenButton.setAttribute('aria-label', active ? 'Exit fullscreen' : 'Enter fullscreen');
      fullscreenButton.title = active ? 'Exit fullscreen' : 'Fullscreen';
    }
    // Recalculate the video stage after the browser changes viewport chrome.
    if (active) {
      window.requestAnimationFrame(() => {
        videoStage?.style.setProperty('height', '100%');
        videoStage?.style.setProperty('min-height', '0');
      });
    } else {
      videoStage?.style.removeProperty('height');
      videoStage?.style.removeProperty('min-height');
    }
  }
  // Read actual sample descriptions. Release labels only set the probe order.
  const audioButton = document.getElementById('videoAudio');
  const audioSheet = document.getElementById('audioSheet');
  const audioList = document.getElementById('audioList');
  const audioSummary = document.getElementById('audioSummary');
  const audioLang = window.AudioLanguage;
  const isEnglishTrack = track => audioLang
    ? audioLang.isEnglishTrack(track)
    : !!(track && (/^(?:en|eng)(?:[-_]|$)/i.test(String(track.language || '')) || /\b(?:eng(?:lish)?)\b/i.test(String(track.name || ''))));
  const isForeignTrack = track => audioLang
    ? audioLang.isForeignTrack(track)
    : !!(track && !isEnglishTrack(track) && track.language && !/^(?:und|mul|zxx|qaa)$/i.test(String(track.language)));
  const matchesPreferredLanguage = (track, pref = preferredLanguage) => audioLang
    ? audioLang.matchesPreferredLanguage(track, pref)
    : !!(track && pref && String(track.language || '').toLowerCase() === String(pref).toLowerCase());
  const isSecondaryEnglishTrack = track => audioLang
    ? audioLang.isSecondaryEnglishTrack(track)
    : !!(track && /\b(?:commentary|director|audio[- ]?description|descriptive|narration)\b/i.test(String(track.name || '')));
  const relayPath = /^\/api\/movies\/play\/[\w-]+$/;
  let audioScan = 0;
  let preferredLanguage = 'eng';
  const isEnglishPref = () => /^(?:en|eng)(?:-|$)/i.test(String(preferredLanguage || ''));
  const isMobilePlayback = () => Boolean(audioLang?.isMobileDevice?.());
  const is4KSource = (item) => audioLang?.is4KStream
    ? audioLang.is4KStream(item)
    : streamQualityRank(item) >= 2160;

  function signedMovie(movie) {
    return !!(movie?.isMovie && movie.movieSources?.length && movie.streams?.[0]?.url &&
      relayPath.test(movie.streams[0].url.split('?')[0]));
  }
  function trackTitle(track, index) {
    let name = track.language || 'und';
    if (name === 'und') name = 'Track ' + (index + 1);
    else {
      try { name = new Intl.DisplayNames(['en'], {type:'language'}).of(name) || name; } catch {}
    }
    const channels = ({1:'Mono',2:'Stereo',6:'5.1',8:'7.1'})[track.channels] ||
      (track.channels ? track.channels + ' channels' : '');
    return [name, track.name, track.codec, channels].filter(Boolean).join(' · ');
  }
  function defaultAudio(info) {
    return Math.max(0, info.tracks.findIndex(t => t.enabled));
  }
  function castAudioScore(info, index) {
    if (audioLang?.castTrackScore) return audioLang.castTrackScore(info, index, preferredLanguage);
    const track = info.tracks[index];
    if (!track || (!info.selectable && defaultAudio(info) !== index)) return -1;
    const container = String(info.container || '').toLowerCase();
    const video = String(info.video || '');
    const codec = String(track.codec || '').toUpperCase().replace(/^A_/, '')
      .replace(/^AAC\/.*$/, 'AAC').replace(/^MPEG\/L3$/, 'MP3')
      .replace(/^EAC3$/, 'E-AC-3').replace(/^AC3$/, 'AC-3');
    const mp4 = container === 'mp4' && /^(avc1|avc3|hvc1|hev1)$/i.test(video);
    const webm = container === 'webm' && /^V_VP[89]$/i.test(video);
    const mkv = container === 'mkv' && /^(V_MPEG4\/ISO\/AVC|V_MPEGH\/ISO\/HEVC|V_VP[89])$/i.test(video);
    if (!(mp4 && /^(AAC|MP3|AC-3|E-AC-3|FLAC)$/.test(codec)) &&
        !(webm && /^(OPUS|VORBIS)$/.test(codec)) &&
        !(mkv && /^(AAC|MP3|OPUS|VORBIS|FLAC|AC-3|E-AC-3)$/.test(codec))) return -1;
    const langScore = matchesPreferredLanguage(track, preferredLanguage)
      ? (isSecondaryEnglishTrack(track) ? 80 : 160) : 0;
    const channels = Number(track.channels) || 0;
    return langScore + (container === 'mp4' ? 20 : container === 'webm' ? 18 : 6) +
      (/^(avc1|avc3|V_MPEG4\/ISO\/AVC)$/i.test(video) ? 12 : /^V_VP[89]$/i.test(video) ? 8 : 4) +
      (codec === 'AAC' ? 14 : codec === 'MP3' ? 10 : /^(OPUS|VORBIS)$/.test(codec) ? 9 : codec === 'FLAC' ? 7 : codec === 'E-AC-3' ? 5 : 3) +
      (channels === 2 ? 14 : channels === 1 ? 9 : channels > 2 ? 1 : 5) +
      (track.enabled ? 1 : 0);
  }
  function bestAudio(info) {
    let best = -1, score = -1;
    info.tracks.forEach((track,index) => {
      const value = castAudioScore(info,index);
      if (value > score) { best = index; score = value; }
    });
    return best;
  }
  function actualHeight(info) {
    // Account for letterboxed widescreen encodes (e.g. 3840 × 1600).
    return Math.max(info.height, Math.round(info.width * 9 / 16));
  }
  function sourceInfo(movie, index, timeoutMs = 15000) {
    const item = movie.movieSources[index];
    if (!item) return Promise.reject(Error('Missing source'));
    if (item.probe) return item.probe;
    item.probe = (async () => {
      let path = item.originalPath;
      if (!path && index === movie.activeMovieSourceIndex) path = movie.streams[0].url.split('?')[0];
      if (!path && item.ticket) {
        const response = await fetch('/api/movies/select', {
          method:'POST', credentials:'same-origin', cache:'no-store', redirect:'error',
          headers:{'Content-Type':'application/json'}, body:JSON.stringify({ticket:item.ticket}),
          signal:timeoutSignal(Math.min(18000, Math.max(timeoutMs, 8000)))
        });
        if (!response.ok) throw Error('HTTP ' + response.status);
        path = (await response.json()).url;
      }
      if (!relayPath.test(path)) throw Error('Missing signed movie');
      item.originalPath = path;
      const res = await fetch(path + '?inspect=1', {
        cache:'no-store', credentials:'same-origin', redirect:'error', signal:timeoutSignal(timeoutMs)
      });
      if (!res.ok) {
        res.body?.cancel?.().catch(() => {});
        throw Error('HTTP ' + res.status);
      }
      const ctype = (res.headers.get('content-type') || '').toLowerCase();
      if (!ctype.includes('json')) {
        res.body?.cancel?.().catch(() => {});
        throw Error('No metadata');
      }
      const info = await res.json();
      if (!info.tracks?.length || !relayPath.test(info.playPath)) throw Error('No tracks');
      item.inspected = info;
      const height = actualHeight(info);
      if (height > 0) item.resolution = height === 2160 ? '4K' : height + 'p';
      return info;
    })().catch(error => { item.probe = null; throw error; });
    return item.probe;
  }
  function moviePosition(movie) {
    if (remoteMovie()) return Number(remotePlayer.currentTime) || 0;
    if (video.getAttribute('src') && video.readyState) return Number(video.currentTime) || 0;
    return Number(movie.startTime) || 0;
  }
  function trackPayload(movie,index,trackIndex) {
    const item = movie.movieSources[index], info = item.inspected;
    const url = info.selectable ? info.playPath + '?audio=' + trackIndex : item.originalPath;
    const mimeType = info.container === 'mp4' ? 'video/mp4' :
      info.container === 'webm' ? 'video/webm' : 'video/x-matroska';
    return { ...movie, localAudio:false, startTime:moviePosition(movie), selectedIndex:0, fullscreen:false,
      activeMovieSourceIndex:index, audioIndex:trackIndex, streams:[{
        ...movie.streams[0], url, mimeType, resolution:item.resolution, name:item.name
      }] };
  }

  async function scanForTV(movie, onlyCurrent = false, retry = false) {
    const session = castContext?.getCurrentSession();
    if (!session || preparingTVSource || castLoadInProgress) return;
    localCheck++;
    if (localAudioHelp) localAudioHelp.hidden = true;
    const id = ++audioScan;
    const valid = () => id === audioScan && currentPlayerPayload === movie &&
      castContext?.getCurrentSession() === session;
    preparingTVSource = true;
    let best = null, error = '';
    const order = movie.movieSources.map((item,index) => ({
      index,
      height:streamQualityRank(item),
      langEligible:(typeof item.langRank === 'number' ? item.langRank : 2) > 0 ? 1 : 0,
      hint:tvScore(item)
    })).filter(row => onlyCurrent ? row.index === movie.activeMovieSourceIndex : !triedOnTV.has(row.index))
      .sort((a,b) => b.langEligible-a.langEligible || b.height-a.height || b.hint-a.hint);
    const started = Date.now();
    try {
      for (const row of order) {
        if (!valid() || manualSelection) break;
        if (best && (!preferredLanguage || best.matchesLang) && row.height < best.height) break;
        if (Date.now()-started > 30000) { error = 'Track check timed out.'; break; }
        const item = movie.movieSources[row.index];
        showStatus('Checking TV audio · ' + (item.resolution || 'Video') + ' · Source ' + (row.index+1), false);
        let info;
        try { info = await sourceInfo(movie,row.index); }
        catch (e) {
          if (/HTTP 429/.test(e.message)) { error = 'Source limit reached. Try again shortly.'; break; }
          error = 'Some sources could not be inspected.';
          continue;
        }
        const audio = bestAudio(info);
        if (audio < 0) continue;
        const height = actualHeight(info) || row.height;
        const score = castAudioScore(info,audio);
        const matchesLang = matchesPreferredLanguage(info.tracks[audio], preferredLanguage);
        const beatsBest = !best ||
          (preferredLanguage && matchesLang && !best.matchesLang) ||
          ((!preferredLanguage || matchesLang === best.matchesLang) &&
            (height > best.height || (height === best.height && score > best.score)));
        if (beatsBest) best = {index:row.index, audio, height, score, matchesLang};
        // No need to resolve other downloads at this resolution once we have
        // a universal MP4 H.264 stereo AAC match in the preferred language.
        const t = info.tracks[audio];
        if (height >= row.height && info.container === 'mp4' && /^avc/i.test(info.video) &&
            t.codec === 'AAC' && t.channels === 2 &&
            (!preferredLanguage || matchesLang) && !isSecondaryEnglishTrack(t)) break;
      }
    } finally {
      if (audioScan === id) preparingTVSource = false;
    }
    if (!valid()) {
      if (movie === currentPlayerPayload && !castContext?.getCurrentSession() && !video.getAttribute('src')) playSource(0);
      return;
    }
    if (useManualSelection()) return;
    if (best) {
      receivePayload(trackPayload(movie,best.index,best.audio), true, !retry);
      return;
    }
    if (!video.getAttribute('src') && !remoteMovie()) playSource(0);
    const message = error || 'No TV-compatible audio track found. Try another source (MP4, WebM, or MKV with AAC/AC-3).';
    showStatus(message,true);
    const notice = document.getElementById('castNotice');
    if (notice) {
      notice.textContent = message + ' · Dismiss';
      notice.hidden = false;
      notice.onclick = () => { notice.hidden = true; };
    }
    updateTVAudioAction();
  }

  // A playing video can have no decodable audio. Don't interrupt a stream that
  // is already decoding sound, a mute choice, a manual track choice, or Cast.
  const localAudioHelp = document.getElementById('localAudioHelp');
  let localCheck = 0;
  function localAudioScore(info, index) {
    const track = info.tracks[index];
    if (!track || (!info.selectable && index !== defaultAudio(info))) return -1;
    const codec = track.codec.toUpperCase().replace(/^AAC\/.*$/, 'AAC');
    const mime = {
      AAC:'audio/mp4; codecs="mp4a.40.2"', MP3:'audio/mpeg', 'MPEG/L3':'audio/mpeg',
      OPUS:'audio/webm; codecs="opus"', VORBIS:'audio/webm; codecs="vorbis"',
      'AC-3':'audio/mp4; codecs="ac-3"', 'E-AC-3':'audio/mp4; codecs="ec-3"',
      AC3:'audio/mp4; codecs="ac-3"', EAC3:'audio/mp4; codecs="ec-3"', FLAC:'audio/flac'
    }[codec];
    if (!mime || !video.canPlayType?.(mime)) return -1;
    return (matchesPreferredLanguage(track, preferredLanguage) ? 40 : 0) +
      (isSecondaryEnglishTrack(track) ? -8 : 0) +
      (track.channels === 2 ? 12 : track.channels === 1 ? 4 : 0) +
      (codec === 'AAC' ? 10 : codec === 'OPUS' || codec === 'MP3' ? 7 : 0) + (track.enabled ? 1 : 0);
  }
  function localCandidate(info, except) {
    let best = -1, score = -1;
    info.tracks.forEach((track,i) => {
      if (i === except) return;
      const value = localAudioScore(info,i);
      if (value > score) { best = i; score = value; }
    });
    return best;
  }
  function localEnglishCandidate(info) {
    let best = -1, score = -1;
    info.tracks.forEach((track, i) => {
      if (!isEnglishTrack(track)) return;
      const value = localAudioScore(info, i);
      if (value > score) { best = i; score = value; }
    });
    return best;
  }
  function selectNativeEnglishAudioTrack() {
    const movie = currentPlayerPayload;
    if (!movie?.isMovie || remoteMovie() || !isEnglishPref() || movie.audioIndex != null) return;
    const native = Array.from(video.audioTracks || []);
    if (native.length < 2) return;
    let best = null, bestScore = -1;
    for (const track of native) {
      const candidate = { language: track.language, name: track.label };
      if (!isEnglishTrack(candidate)) continue;
      const score = (isSecondaryEnglishTrack(candidate) ? 0 : 10) + (/main|default/i.test(String(track.kind || '')) ? 2 : 0);
      if (score > bestScore) { best = track; bestScore = score; }
    }
    if (!best) return;
    if (best.enabled && native.every(t => t === best || !t.enabled)) return;
    native.forEach(t => { t.enabled = t === best; });
  }
  video.addEventListener('loadedmetadata', selectNativeEnglishAudioTrack);
  // Check audio language in the background after playback has already started,
  // so iOS-compatible MP4 sources begin playing immediately without stalling on
  // /api/movies/info. Switches only if an unsupported MKV or foreign default
  // track is actually detected.
  function isUnsupportedVideoCodecInfo(info) {
    if (!info) return false;
    const v = String(info.video || info.codec || '').trim();
    if (!v) return false;
    return Boolean(recoveryApi?.isUnsupportedVideoCodec?.(v) || audioLang?.isUnsupportedVideoCodecHint?.(v));
  }
  async function verifyPlayableVideoCodec(movie) {
    const id = ++localCheck;
    const stillActive = () => id === localCheck && movie === currentPlayerPayload &&
      !castContext?.getCurrentSession() && !preparingTVSource && !manualSelection;
    const currentIdx = movie.activeMovieSourceIndex;
    let info;
    try {
      info = await sourceInfo(movie, currentIdx, 3000);
    } catch {
      return;
    }
    if (!stillActive()) return;
    if (isUnsupportedVideoCodecInfo(info)) {
      if (cooldownTracker && movie.movieSources?.[currentIdx]) {
        cooldownTracker.markUnreliable(movie.movieSources[currentIdx], 'unsupported-video');
      }
      if (advanceMovieSource('Switching to another source…')) return;
      showStatus('This source can’t play video here. Try another.', hasAlternateSources());
    }
  }
  async function ensureEnglishAudio(movie, initialIndex, allowAlternateSource = true) {
    const id = ++localCheck;
    const stillActive = () => id === localCheck && movie === currentPlayerPayload &&
      !castContext?.getCurrentSession() && !preparingTVSource && !manualSelection &&
      !audioSheet?.open && !sourceSheetEl?.open;
    const currentIdx = movie.activeMovieSourceIndex;
    let info;
    try {
      info = await sourceInfo(movie, currentIdx, 3000);
    } catch {
      return;
    }
    if (!stillActive()) return;
    if (isUnsupportedVideoCodecInfo(info)) {
      if (cooldownTracker && movie.movieSources?.[currentIdx]) {
        cooldownTracker.markUnreliable(movie.movieSources[currentIdx], 'unsupported-video');
      }
      if (advanceMovieSource('Switching to another source…')) return;
      showStatus('This source can’t play video here. Try another.', hasAlternateSources());
      return;
    }
    if (!canPlayMkv && info.container === 'mkv') {
      advanceMovieSource('Switching to another source…');
      return;
    }
    const active = defaultAudio(info);
    const activeTrack = info.tracks[active];
    const firstTrack = info.tracks[0];
    const multiSelectable = info.tracks.length > 1 && info.selectable;
    const engTrack = multiSelectable ? localEnglishCandidate(info) : -1;
    const firstIsMainEnglish = isEnglishTrack(firstTrack) && !isSecondaryEnglishTrack(firstTrack);
    const activeIsMainEnglish = isEnglishTrack(activeTrack) && !isSecondaryEnglishTrack(activeTrack);
    const singleOk = info.tracks.length === 1 && !isForeignTrack(activeTrack);
    if (singleOk || (isEnglishTrack(activeTrack) && (!multiSelectable || (firstIsMainEnglish && activeIsMainEnglish) || engTrack < 0 || (isSecondaryEnglishTrack(info.tracks[engTrack]) && activeIsMainEnglish)))) {
      return;
    }
    if (info.selectable) {
      const targetTrack = engTrack >= 0 ? engTrack : localEnglishCandidate(info);
      if (targetTrack >= 0) {
        const next = trackPayload(movie, currentIdx, targetTrack);
        next.localAudio = true;
        receivePayload(next, true, false);
        cinema?.toast('Playing in English');
        return;
      }
    }
    if (allowAlternateSource && isForeignTrack(activeTrack)) {
      const alternates = movie.movieSources
        .map((item, index) => ({
          index,
          rank: streamQualityRank(item),
          tier: audioLang?.streamQualityTier ? audioLang.streamQualityTier(item) : 0,
          compat: audioLang?.appleCompatTier ? audioLang.appleCompatTier(item) : 1,
          langRank: typeof item.langRank === 'number' ? item.langRank : 2
        }))
        .filter(row => row.index !== currentIdx && row.langRank > 0 && (canPlayMkv || row.compat > 0) && (!isMobilePlayback() || !is4KSource(movie.movieSources[row.index])))
        .sort((a, b) => a.tier - b.tier || b.compat - a.compat || b.rank - a.rank || b.langRank - a.langRank)
        .slice(0, 4);
      const started = Date.now();
      for (const alt of alternates) {
        if (!stillActive() || Date.now() - started > 9000) break;
        let altInfo;
        try {
          altInfo = await sourceInfo(movie, alt.index, 4000);
        } catch (err) {
          if (/HTTP 429/.test(String(err?.message || ''))) break;
          continue;
        }
        if (!stillActive()) return;
        if (isMobilePlayback() && actualHeight(altInfo) >= 2160) continue;
        if (altInfo.container !== 'mp4' || !/^(?:avc[13]|hvc1|hev1)$/i.test(altInfo.video)) {
          if (!canPlayMkv || !/^(avc[13]|V_MPEG4\/ISO\/AVC|V_VP[89]|av01|V_AV1)$/.test(altInfo.video)) continue;
        }
        const altEngTrack = localEnglishCandidate(altInfo);
        if (altEngTrack >= 0) {
          const next = trackPayload(movie, alt.index, altEngTrack);
          next.localAudio = true;
          receivePayload(next, true, false);
          cinema?.toast('Playing in English');
          return;
        }
      }
    }
  }
  function localValid(movie, id) {
    return id === localCheck && movie === currentPlayerPayload && !!video.getAttribute('src') &&
      !remoteMovie() && !preparingTVSource && !automaticMovieRetry && !castLoadInProgress && !video.ended;
  }
  function applyLocalAudio(movie, index, audio) {
    const next = trackPayload(movie,index,audio);
    next.localAudio = true;
    receivePayload(next,true,false);
    cinema?.toast('Switched to ' + trackTitle(movie.movieSources[index].inspected.tracks[audio],audio));
  }
  function showAudioHelp() {
    if (!localAudioHelp) return;
    localAudioHelp.hidden = false;
    const id = localCheck;
    window.setTimeout(() => { if (id === localCheck) localAudioHelp.hidden = true; },12000);
    localAudioHelp.textContent = 'No sound? Find compatible audio';
    localAudioHelp.onclick = () => {
      localAudioHelp.hidden = true;
      void findLocalAudio(currentPlayerPayload);
    };
  }
  async function findLocalAudio(movie) {
    if (!signedMovie(movie)) return openSourceSheet();
    const id = ++localCheck;
    const current = movie.activeMovieSourceIndex;
    const order = movie.movieSources.map((item,index) => ({index, rank:streamQualityRank(item)}))
      .filter(row => row.index === current || !isMobilePlayback() || !is4KSource(movie.movieSources[row.index]))
      .sort((a,b) => (b.index === current) - (a.index === current) || b.rank - a.rank);
    const start = Date.now();
    for (const {index} of order) {
      if (!localValid(movie,id)) return;
      if (Date.now()-start > 30000) break;
      cinema?.toast('Checking audio · Source ' + (index+1));
      let info;
      try { info = await sourceInfo(movie,index); }
      catch (err) { if (/HTTP 429/.test(err.message)) break; continue; }
      if (!localValid(movie,id)) return;
      if (index !== current && isMobilePlayback() && actualHeight(info) >= 2160) continue;
      const skip = index === current ? movie.audioIndex ?? defaultAudio(info) : -1;
      const best = localCandidate(info,skip);
      if (best < 0) continue;
      // For alternate files also require a known browser-friendly video format.
      if (index !== current && !/^(avc[13]|V_MPEG4\/ISO\/AVC|V_VP[89]|av01|V_AV1)$/.test(info.video)) continue;
      applyLocalAudio(movie,index,best);
      return;
    }
    if (localValid(movie,id)) {
      cinema?.toast('No compatible alternate found. Try another source.');
      openSourceSheet();
    }
  }
  video.addEventListener('playing', () => {
    const movie = currentPlayerPayload;
    if (!signedMovie(movie) || movie.audioIndex != null || video.webkitAudioDecodedByteCount > 0) return;
    const id = localCheck, start = video.currentTime;
    const check = () => localValid(movie,id) && !video.paused && !video.seeking &&
      !video.muted && video.volume > 0 && video.currentTime > start + .5 &&
      !(video.webkitAudioDecodedByteCount > 0) && !audioSheet?.open && !sourceSheetEl?.open && !panel?.open;
    window.setTimeout(async () => {
      if (!check()) return;
      const index = movie.activeMovieSourceIndex;
      let info;
      try { info = await sourceInfo(movie,index); } catch { return; }
      if (!check()) return;
      const active = defaultAudio(info);
      const codec = info.tracks[active].codec;
      const incompatible = /^(E-?AC-?3|AC-?3|DTS.*|TRUEHD|MLP)$/i.test(codec) && localAudioScore(info,active) < 0;
      const silent = video.webkitAudioDecodedByteCount === 0 && video.webkitVideoDecodedByteCount > 0;
      if (!incompatible && !silent) return;
      const best = localCandidate(info, active);
      if (best >= 0 && incompatible) applyLocalAudio(movie,index,best);
      else showAudioHelp();
    },2500);
  });

  async function openAudioSheet() {
    const movie = currentPlayerPayload;
    if (!movie?.isMovie || !audioSheet || audioSheet.open) return;
    localCheck++;
    if (localAudioHelp) localAudioHelp.hidden = true;
    audioList.replaceChildren();
    audioSummary.textContent = 'Reading audio tracks…';
    keepPlayerControlsVisible();
    audioSheet.showModal();
    const row = (label,active,available,action) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'source-row' + (active ? ' is-active' : '');
      b.setAttribute('aria-pressed',String(active));
      b.textContent = label + (active ? ' · Selected' : '');
      b.disabled = !available;
      b.onclick = () => { audioSheet.close(); if (!active) action(); };
      audioList.append(b);
    };
    if (castLoadInProgress || preparingTVSource || automaticMovieRetry) {
      audioSummary.textContent = 'TV playback is connecting. Reopen Audio when it starts.';
      return;
    }
    const index = movie.activeMovieSourceIndex;
    try {
      if (!signedMovie(movie)) throw Error('Direct source');
      const info = await sourceInfo(movie,index);
      if (movie !== currentPlayerPayload || !audioSheet.open) return;
      const active = movie.audioIndex ?? defaultAudio(info);
      const tv = !!remoteMovie();
      audioSummary.textContent = info.container.toUpperCase() + ' · ' + info.tracks.length +
        (info.tracks.length === 1 ? ' audio track' : ' audio tracks') +
        (tv ? ' · Only TV-compatible tracks can be selected.' : '');
      if (!info.selectable && info.tracks.length > 1)
        audioSummary.textContent += ' This file cannot switch tracks through the relay.';
      info.tracks.forEach((track,i) => {
        const safe = castAudioScore(info,i) >= 0;
        row(trackTitle(track,i) + (safe ? ' · TV' : ''), active === i,
          info.selectable && (!tv || safe), () => {
            if (movie !== currentPlayerPayload) return;
            preferredLanguage = track.language && track.language !== 'und' ? track.language : '';
            const next = trackPayload(movie,index,i);
            next.localAudio = !tv;
            receivePayload(next, true, false);
          });
      });
    } catch {
      if (movie !== currentPlayerPayload || !audioSheet.open) return;
      const native = Array.from(video.audioTracks || []);
      audioSummary.textContent = native.length ? 'Device audio tracks' :
        'Tracks could not be read for this source. Try another source.';
      native.forEach((t,i) => row(t.label || t.language || 'Track ' + (i+1), t.enabled, !remoteMovie(),
        () => native.forEach(x => { x.enabled = x === t; })));
    }
    if (!remoteMovie() && localAudioHelp && signedMovie(movie)) {
      row('No sound? Find compatible audio',false,true,()=>findLocalAudio(movie));
    }
  }
  audioButton?.addEventListener('click',openAudioSheet);
  document.getElementById('closeAudio')?.addEventListener('click',() => audioSheet?.close());
  audioSheet?.addEventListener('close',showPlayerControls);
  audioSheet?.addEventListener('click',event => { if (event.target === audioSheet) audioSheet.close(); });

  let sentMovieSession = null;
  function handOffMovie(force = false) {
    const session = castContext?.getCurrentSession();
    if (!session || !currentPlayerPayload?.isMovie || !streams.length || castLoadInProgress || automaticMovieRetry || preparingTVSource) return;
    if (!force && sentMovieSession === session) return;
    sentMovieSession = session;
    triedOnTV.clear();
    if (signedMovie(currentPlayerPayload)) void scanForTV(currentPlayerPayload);
    else startBestTVSource(force);
  }

  function startBestTVSource(force = false) {
    const movie = currentPlayerPayload;
    const index = tvCandidate(movie, true);
    const active = movie.movieSources?.[movie.activeMovieSourceIndex];
    const score = tvScore(movie.movieSources?.[index]);
    if (!force && window.parent !== window && score > 0 && score > tvScore(active)) {
      triedOnTV.add(index);
      preparingTVSource = true;
      showStatus('Opening TV source · ' + movie.movieSources[index].resolution, false);
      requestMovieSource(index, video.currentTime || movie.startTime);
      return;
    }
    void castSelectedSource();
  }

  function updateCastControls() {
    const connected = !!(castContext && castContext.getCurrentSession());
    remotePlayPause.hidden = !connected; castStop.hidden = !connected;
    if (castButton) {
      castButton.textContent = connected ? 'Casting' : 'Cast to TV';
      castButton.setAttribute('aria-label', connected ? 'Casting to TV' : 'Cast to Chromecast');
      castButton.setAttribute('aria-pressed', connected ? 'true' : 'false');
    }
    updateTVAudioAction();
    updateVolumeControls();
    updatePlayerControls();
    if (connected && remotePlayer) remotePlayPause.textContent = remotePlayer.isPaused ? 'Play on TV' : 'Pause TV';
  }
  async function openCastPicker() {
    // Use the exact Google Cast Web Sender session flow used by the working
    // launcher in the player header. Keep requestSession in the original tap
    // call stack; Android browsers require a live user gesture.
    initializeCast();

    if (window.cast && window.cast.framework && castContext) {
      try {
        if (currentPlayerPayload?.isMovie && castContext.getCurrentSession()) {
          handOffMovie(true);
          return;
        }
        await castContext.requestSession();
        handOffMovie();
        return;
      } catch (error) {
        // User cancellation should not trigger a second picker.
        if (error && (error.code === 'cancel' || error.code === 'cancelled' ||
            error.name === 'AbortError')) return;
        console.warn('[stream-player] Google Cast session request failed:', error);
      }
    }

    // Standards-based fallback only when the Google Cast sender is unavailable
    // or cannot start a session. Do not prefer this path on Android: it can
    // report a picker interaction without creating the Cast session used by
    // castSelectedSource().
    const remotePlayback = video && video.remote;
    if (remotePlayback && typeof remotePlayback.prompt === 'function') {
      try {
        await remotePlayback.prompt();
        return;
      } catch (error) {
        if (error && error.name === 'AbortError') return;
        console.warn('[stream-player] Remote Playback fallback failed:', error);
        showStatus('The browser could not open the TV picker: ' +
          String(error && (error.message || error.name) || 'unsupported playback source') + '.');
        return;
      }
    }

    showStatus('Chromecast is unavailable in this browser session. Open Glass Streams in Chrome, then try again.');
    console.warn('[stream-player] No Cast picker is available.', {
      castApi: !!window.cast,
      framework: !!(window.cast && window.cast.framework),
      castContext: !!castContext,
      remotePlayback: !!remotePlayback,
      userAgent: navigator.userAgent
    });
  }
  const castButtonOverlay = document.getElementById('castButtonOverlay');
  if (castButtonOverlay) castButtonOverlay.addEventListener('click', openCastPicker);

  function initializeCast() {
    if (!window.cast || !window.cast.framework || castContext) return;
    try {
      castContext = cast.framework.CastContext.getInstance();
      castContext.setOptions({
        receiverApplicationId: chrome.cast.media.DEFAULT_MEDIA_RECEIVER_APP_ID,
        autoJoinPolicy: chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED
      });
      remotePlayer = new cast.framework.RemotePlayer();
      remoteController = new cast.framework.RemotePlayerController(remotePlayer);
      remoteController.addEventListener(cast.framework.RemotePlayerEventType.ANY_CHANGE, updateCastControls);
      remoteController.addEventListener(cast.framework.RemotePlayerEventType.PLAYER_STATE_CHANGED, () => {
        if (!remotePlayer) return;
        const pState = remotePlayer.playerState;
        if (!currentPlayerPayload?.isMovie || castLoadInProgress) return;
        const mediaSession = castContext.getCurrentSession()?.getMediaSession?.();
        if (pState === 'IDLE' && mediaSession?.idleReason === 'ERROR') {
          showStatus('Your TV could not decode this video format. Try another source (e.g., 1080p x264 / MP4).', hasAlternateSources());
        }
      });
      castContext.addEventListener(cast.framework.CastContextEventType.CAST_STATE_CHANGED, updateCastControls);
      castContext.addEventListener(cast.framework.CastContextEventType.SESSION_STATE_CHANGED, (event) => {
        updateCastControls();
        const state = event && event.sessionState;
        if (state === cast.framework.SessionState.SESSION_ENDED) sentMovieSession = null;
        if (state === cast.framework.SessionState.SESSION_STARTED || state === cast.framework.SessionState.SESSION_RESUMED) {
          if (currentPlayerPayload?.isMovie) handOffMovie();
          else if (streams.length) castSelectedSource();
        }
      });
      updateCastControls();
      handOffMovie();
    } catch (error) { console.warn('Google Cast could not initialize:', error); }
  }
  // A successful LOAD response can precede a decoder error or endless buffering.
  // Only accept playback from this URL, never the previous Cast media session.
  async function loadMovieOnTV(session, request) {
    let poll;
    try {
      await new Promise((resolve, reject) => {
        const started = Date.now();
        const previous = session.getMediaSession?.();
        let requestedPlay = false;
        let firstPosition = null;
        let nextStatusAt = 0;
        let lastState = 'no media received';
        const check = () => {
          if (manualSelection) return reject(Error('Changing source'));
          if (castContext.getCurrentSession() !== session) return reject(Error('TV disconnected'));
          const media = session.getMediaSession?.();
          if (media?.media && (media.media.contentId === request.media.contentId || media.media.contentId === request.media.contentUrl)) {
            lastState = media.playerState || 'loading';
            // Check receiver-reported progress, not a sender-side time estimate.
            if (lastState === 'PLAYING') {
              const position = media.currentTime;
              if (Number.isFinite(position)) {
                if (firstPosition === null || position < firstPosition) firstPosition = position;
                if (position >= firstPosition + 0.5) return resolve();
              }
              lastState = 'clock stalled';
              if (Date.now() >= nextStatusAt && media.getStatus) {
                nextStatusAt = Date.now() + 1500;
                try { media.getStatus(null, () => {}, () => {}); } catch {}
              }
            }
            if (lastState === 'PAUSED' && !requestedPlay && media.play) {
              requestedPlay = true;
              media.play(null, () => {}, () => reject(Error('TV declined Play')));
            }
            if (media.playerState === 'IDLE' && media.idleReason === 'ERROR' && media !== previous)
              return reject(Error('TV reported a media error'));
          }
          if (Date.now() - started >= 16000) reject(Error('TV did not start playback (' + lastState + ')'));
        };
        poll = setInterval(check, 250);
        session.loadMedia(request).then(result => {
          if (typeof result === 'string' && result) reject(Error(result));
          else check();
        }, reject);
      });
    } finally {
      clearInterval(poll);
    }
  }

  // Only rank plausible Cast sources. The receiver confirms actual playback.
  // Resolution wins first. Format points below 1000 can only break ties.
  function tvScore(source) {
    if (!source) return -1;
    if (source.inspected) {
      const best = bestAudio(source.inspected);
      return best < 0 ? -1 : actualHeight(source.inspected) * 1000 + castAudioScore(source.inspected, best);
    }
    const label = source.name + ' ' + source.resolution;
    if (/\b(?:av1|avi|xvid|divx|dts(?:[- .]?hd)?|truehd|wmv|flv)\b/i.test(label)) return -1;
    const mp4 = /\b(?:mp4|m4v)\b/i.test(label);
    const webm = /\bwebm\b/i.test(label);
    const mkv = /\bmkv\b/i.test(label);
    const avc = /[xh].?264|\bavc\b/i.test(label);
    const vp = /\bvp[89]\b/i.test(label);
    const hevc = /[xh].?265|\bhevc\b/i.test(label);
    const aac = /\baac\b/i.test(label);
    const opusOrVorbis = /\b(?:opus|vorbis|mp3)\b/i.test(label);
    const flac = /\bflac\b/i.test(label);
    const eac3 = /\b(?:e[ .-]?ac[ .-]?3|ddp|dd\+|eac3)\b/i.test(label);
    const ac3 = /\b(?:ac[ .-]?3|ac3|dd(?=[ .-]?[257][.]\d))\b/i.test(label);
    const stereo = /\b(?:stereo|2ch|2\.0)\b(?!\s*[GM]B)/i.test(label);
    const surround = /[57]\.1(?!\d|\s*[GM]B)|\b[68]ch\b/i.test(label);
    const hdrPenalty = /\b(?:dolby[ .-]?vision|dovi|dv)\b/i.test(label) ? -12
      : /\b(?:hdr10\+?|hdr)\b/i.test(label) ? -6 : 0;
    const format = Math.max(1,
      (mp4 ? 20 : webm ? 18 : mkv ? 6 : 10) +
      (avc ? 12 : vp ? 8 : hevc ? 4 : 6) +
      (aac ? 14 : opusOrVorbis ? 9 : flac ? 7 : eac3 ? 5 : ac3 ? 3 : 6) +
      (stereo ? 14 : surround ? 1 : 8) +
      hdrPenalty
    );
    return streamQualityRank(source) * 1000 + format;
  }

  const triedOnTV = new Set();
  function tvCandidate(movie, skipTried = false, audioRetry = false) {
    let best;
    let score = 0;
    for (const [index, source] of (movie.movieSources || []).entries()) {
      if (index === movie.activeMovieSourceIndex || (skipTried && triedOnTV.has(index))) continue;
      if (audioRetry && /[57]\.1(?!\d|\s*[GM]B)|[68]ch/i.test(source.name)) continue;
      const rank = tvScore(source);
      if (rank > score) { best = index; score = rank; }
    }
    return best;
  }

  let preparingTVSource = false;
  let manualSelection = null;
  function useManualSelection() {
    if (!manualSelection) return false;
    const { index, time } = manualSelection;
    manualSelection = null;
    preparingTVSource = false;
    automaticMovieRetry = false;
    requestMovieSource(index, time);
    return true;
  }
  function pickNextMovieSourceIndex(movie) {
    const list = Array.isArray(movie?.movieSources) ? movie.movieSources : [];
    const block4K = isMobilePlayback() && !castContext?.getCurrentSession();
    const candidates = list
      .map((src, pos) => ({
        src,
        idx: src && src.index != null ? Number(src.index) : pos,
        tier: audioLang?.streamQualityTier ? audioLang.streamQualityTier(src) : 0,
        compat: audioLang?.appleCompatTier ? audioLang.appleCompatTier(src) : 1,
        codecCompat: audioLang?.compatCodecRank ? audioLang.compatCodecRank(src) : 0,
        langEligible: (typeof src?.langRank === 'number' ? src.langRank : 2) > 0 ? 1 : 0,
        rank: streamQualityRank(src)
      }))
      .filter(({ src, idx, compat }) => {
        if (!src || !src.ticket) return false;
        if (attemptedMovieSourceIndexes.has(idx)) return false;
        if (block4K && is4KSource(src)) return false;
        if (!canPlayMkv && compat === 0) return false;
        if (recoveryApi?.isUnsupportedVideoCodec?.(src) || audioLang?.isUnsupportedVideoCodecHint?.(src)) return false;
        return true;
      });
    candidates.sort((a, b) =>
      b.langEligible - a.langEligible ||
      a.tier - b.tier ||
      b.compat - a.compat ||
      b.rank - a.rank ||
      b.codecCompat - a.codecCompat
    );
    return candidates.length ? candidates[0].idx : -1;
  }
  function advanceMovieSource(reason) {
    const movie = currentPlayerPayload;
    if (!movie?.isMovie || !Array.isArray(movie.movieSources) || movie.movieSources.length < 2) return false;
    if (!window.parent || window.parent === window || castContext?.getCurrentSession() || preparingTVSource) return false;
    const currentIdx = Number.isInteger(Number(movie.activeMovieSourceIndex)) ? Number(movie.activeMovieSourceIndex) : 0;
    attemptedMovieSourceIndexes.add(currentIdx);
    if (attemptedMovieSourceIndexes.size >= Math.min(movie.movieSources.length, MAX_AUTO_MOVIE_RETRIES)) return false;
    const nextIdx = pickNextMovieSourceIndex(movie);
    if (nextIdx < 0) return false;
    attemptedMovieSourceIndexes.add(nextIdx);
    automaticMovieRetry = true;
    showLoadingScreen('Loading…');
    requestMovieSource(nextIdx, moviePosition(movie));
    return true;
  }
  function requestMovieSource(index, time) {
    window.parent.postMessage({
      type: 'glass-scores-movie-select-source', index, startTime: Number(time) || 0
    }, location.origin);
  }

  function remoteMovie() {
    return currentPlayerPayload?.isMovie && castContext?.getCurrentSession() &&
      remotePlayer?.isMediaLoaded && !video.getAttribute('src') && remoteController;
  }

  function updateTVAudioAction() {
    const button = document.getElementById('tvAudioHelp');
    if (!button) return;
    button.hidden = !remoteMovie() || castLoadInProgress || automaticMovieRetry || preparingTVSource;
    if (button.hidden) return;
    if (remotePlayer.isMuted) button.textContent = 'Unmute TV';
    else if (remotePlayer.volumeLevel === 0) button.textContent = 'TV volume is zero';
    else button.textContent = 'No sound? Try another source';
    status.classList.add('has-action');
  }

  async function castSelectedSource(allowAlternate = true) {
    if (!castContext || !castContext.getCurrentSession()) {
      showStatus('Choose a Chromecast or Google TV device using the Cast icon.');
      return;
    }
    if (castLoadInProgress || automaticMovieRetry) return;

    // The player already sorts streams by resolution and honors manual picks.
    const selectedIndex = Number(sourceSelect.value || 0);
    const source = streams[selectedIndex];
    if (!source || !source.url) {
      showStatus('Select a valid stream before casting.');
      return;
    }
    let resolvedSourceUrl = '';
    try {
      resolvedSourceUrl = new URL(String(source.url || '').trim(), location.origin).href;
    } catch (_) {}
    if (!/^https?:\/\//i.test(resolvedSourceUrl)) {
      showStatus('This source does not have a web media URL and cannot be cast.');
      return;
    }

    const type = String(source.type || '').toLowerCase();
    const isDash = type === 'dash' || /\.mpd(?:$|[?#])/i.test(resolvedSourceUrl);
    const isHls = type === 'hls' || /\.m3u8(?:$|[?#])/i.test(resolvedSourceUrl) ||
      /mpegurl|x-mpegurl/i.test(source.mimeType || '');
    let contentType = source.mimeType || '';
    if (isHls) contentType = 'application/x-mpegurl';
    else if (isDash) contentType = 'application/dash+xml';
    else if (!contentType) contentType = 'video/mp4';

    const headers = source.headers && typeof source.headers === 'object' ? source.headers : {};
    if (!source.castSourceId && Object.keys(headers).length) {
      showStatus('This stream has no secure relay registration. Reopen the stream and try again.');
      return;
    }

    const isVodPreview = String(source.streamType || '').toUpperCase() === 'BUFFERED' || source.isLive === false || source.live === false;
    const savedResumeTime = isVodPreview
      ? (video.getAttribute("src") && Number.isFinite(video.currentTime) && video.currentTime > 0
        ? video.currentTime
        : Number(currentPlayerPayload && currentPlayerPayload.startTime) || 0)
      : 0;
    const notice = document.getElementById('castNotice');
    if (notice) notice.hidden = true;
    castLoadInProgress = true;
    let phonePlaybackStopped = false;
    const session = castContext.getCurrentSession();
    const movie = currentPlayerPayload?.isMovie ? currentPlayerPayload : null;
    if (movie) {
      triedOnTV.add(movie.activeMovieSourceIndex);
      movie.startTime = savedResumeTime;
    }
    try {
      // The player begins local playback as soon as the stream window opens.
      // Some providers allow only one active device/session, so release the
      // phone's HLS/DASH connection before the relay requests the same source.
      showStatus('Switching playback from this phone to Chromecast…');
      stopPlayback();
      phonePlaybackStopped = true;
      if (!movie) await new Promise(resolve => window.setTimeout(resolve, 1200));

      let mediaUrl = resolvedSourceUrl;
      // Start the signed movie immediately. Resolve the second URL in parallel
      // so a slow CDN probe cannot leave an idle receiver on its splash screen.
      let directLink = Promise.resolve(null);
      if (movie) {
        const play = new URL(resolvedSourceUrl);
        if (!play.search && play.origin === location.origin && /^\/api\/movies\/play\/[\w-]+$/.test(play.pathname)) {
          directLink = fetch('/api/movies/cast-url', {
            method: 'POST', credentials: 'same-origin', cache: 'no-store',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ playUrl: play.pathname }),
            signal: timeoutSignal(10000)
          }).then(r => r.ok ? r.json() : null).catch(() => null);
        } else if (/\.mkv(?:$|[?#])/i.test(mediaUrl)) contentType = 'video/x-matroska';
        else if (/\.webm(?:$|[?#])/i.test(mediaUrl)) contentType = 'video/webm';
      }
      if (source.castSourceId && source.castRequiresRelay) {
        showStatus('Preparing a secure TV stream…');
        const response = await fetch('/api/cast/session', {
          method: 'POST',
          credentials: 'same-origin',
          cache: 'no-store',
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json'
          },
          body: JSON.stringify({ sourceId: source.castSourceId })
        });
        let session;
        try { session = await response.json(); }
        catch (_) { throw new Error('The secure cast service returned an invalid response.'); }
        if (!response.ok || !session || !session.ok || !session.relayUrl) {
          throw new Error(session && session.error || ('Secure cast service error ' + response.status + '.'));
        }
        mediaUrl = session.relayUrl;

        // Check the first playlist only after local playback has been released.
        if (isHls) {
          const probe = await fetch(mediaUrl, {
            method: 'GET',
            cache: 'no-store',
            headers: { Accept: 'application/vnd.apple.mpegurl, application/x-mpegurl, */*' }
          });
          if (!probe.ok) {
            const detail = (await probe.text().catch(() => '')).slice(0, 260);
            throw new Error('The relay could not retrieve the HLS playlist (HTTP ' +
              probe.status + '). ' + detail);
          }
          const playlistText = await probe.text();
          if (!playlistText.trimStart().startsWith('#EXTM3U')) {
            throw new Error('The provider did not return a valid HLS playlist. The relay response was not an #EXTM3U manifest.');
          }
        }
      }

      const mediaInfo = new chrome.cast.media.MediaInfo(mediaUrl, contentType);
      const sourceStreamType = String(source.streamType || '').toUpperCase();
      const isVod = source.isLive === false || source.live === false || sourceStreamType === 'BUFFERED';
      mediaInfo.streamType = isVod
        ? chrome.cast.media.StreamType.BUFFERED
        : chrome.cast.media.StreamType.LIVE;
      const metadata = new chrome.cast.media.GenericMediaMetadata();
      metadata.title = currentPlayerPayload?.title || title.textContent || 'Glass Streams';
      metadata.subtitle = source.name || (currentPlayerPayload && currentPlayerPayload.isMovie ? 'Movie' : 'Sports stream');
      mediaInfo.metadata = metadata;

      let castResult;
      if (movie) {
        const sendMovie = async url => {
          if (castContext.getCurrentSession() !== session) throw Error('TV disconnected');
          const id = url.length > 950 ? 'movie-' + crypto.randomUUID() : url;
          const info = new chrome.cast.media.MediaInfo(id, contentType);
          if (id !== url) info.contentUrl = url;
          info.streamType = chrome.cast.media.StreamType.BUFFERED;
          info.metadata = metadata;
          const request = new chrome.cast.media.LoadRequest(info);
          request.autoplay = true;
          if (savedResumeTime > 0) request.currentTime = savedResumeTime;
          await loadMovieOnTV(session, request);
        };
        showStatus('Waiting for the TV to start the movie…', false);
        try {
          await sendMovie(mediaUrl);
        } catch (error) {
          if (manualSelection || session !== castContext.getCurrentSession()) throw error;
          const direct = await directLink;
          if (manualSelection || !direct?.ok || !/^https:\/\//i.test(direct.url) || session !== castContext.getCurrentSession()) throw error;
          if (direct.contentType?.startsWith('video/')) contentType = direct.contentType;
          showStatus('TV could not start the first link. Trying the direct link…', false);
          mediaUrl = direct.url;
          await sendMovie(mediaUrl);
        }
        const quality = movie.movieSources?.[movie.activeMovieSourceIndex]?.resolution || source.resolution;
        const track = movie.movieSources?.[movie.activeMovieSourceIndex]?.inspected?.tracks[movie.audioIndex];
        const details = [quality !== 'Video' ? quality : '', track && trackTitle(track, movie.audioIndex)];
        showStatus(['Playing on TV', ...details].filter(Boolean).join(' · '), hasAlternateSources());
      } else {
        const request = new chrome.cast.media.LoadRequest(mediaInfo);
        request.autoplay = true;
        if (savedResumeTime > 0) request.currentTime = savedResumeTime;
        castResult = await session.loadMedia(request);
        if (typeof castResult === 'string' && castResult) throw Error(castResult);
        stopPlayback();
        showStatus('Chromecast accepted the stream request. Waiting for the TV to start playback…', hasAlternateSources());
      }
      updateCastControls();
      console.info('Scores and Streams Cast load accepted:', {
        mediaSessionId: castResult && castResult.mediaSessionId,
        playerState: castResult && castResult.playerState,
        contentType,
        mediaUrlIsDirect: !mediaUrl.includes('/api/movies/play/') && !mediaUrl.includes('/api/cast/relay/')
      });
    } catch (error) {
      if (movie && phonePlaybackStopped) {
        movie.startTime = savedResumeTime;
        if (useManualSelection()) return;
        if (signedMovie(movie) && allowAlternate && session === castContext.getCurrentSession()) {
          queueMicrotask(() => {
            if (movie === currentPlayerPayload && castContext?.getCurrentSession() === session)
              void scanForTV(movie,false,true);
          });
          return;
        }
        const index = allowAlternate && session === castContext.getCurrentSession()
          ? tvCandidate(movie, true) : undefined;
        if (index !== undefined && window.parent !== window) {
          automaticMovieRetry = true;
          showStatus('Trying a more compatible movie source on TV…', false);
          window.parent.postMessage({
            type: 'glass-scores-movie-select-source', index, startTime: savedResumeTime
          }, location.origin);
          return;
        }
      }
      console.error('Cast media load failed:', error);
      const detail = String(error && (error.description || error.message || error.code) || error || 'Unknown Cast error');
      const hint = currentPlayerPayload && currentPlayerPayload.isMovie && hasAlternateSources()
        ? ' Try another source (MP4 H.264 stereo AAC is most compatible).'
        : '';
      const message = 'Chromecast could not load this stream: ' + detail + '.' + hint;
      if (phonePlaybackStopped) {
        // Restore the phone player if TV handoff fails.
        playSource(selectedIndex);
        if (movie) {
          const notice = document.getElementById('castNotice');
          if (notice) {
            notice.textContent = 'TV playback failed · ' + contentType.replace('video/', '') + ' · ' +
              (/^TV [a-zA-Z ()]+$/.test(detail) ? detail : 'Load failed') + ' · Dismiss';
            notice.hidden = false;
            notice.onclick = () => { notice.hidden = true; };
          }
        }
        showStatus(message + ' Restarting local playback…', hasAlternateSources());
      } else {
        showStatus(message, hasAlternateSources());
      }
    } finally {
      castLoadInProgress = false;
      updateTVAudioAction();
    }
  }
  document.getElementById('tvAudioHelp')?.addEventListener('click', () => {
    if (!remoteMovie()) return;
    if (remotePlayer.isMuted) return remoteController.muteOrUnmute();
    if (remotePlayer.volumeLevel === 0) {
      showStatus('Turn up the TV using its remote or the volume slider.', true);
      return;
    }
    if (signedMovie(currentPlayerPayload)) {
      const movie = currentPlayerPayload;
      const tracks = movie.movieSources[movie.activeMovieSourceIndex]?.inspected;
      if (tracks?.tracks.some((t,i) => i !== movie.audioIndex && castAudioScore(tracks,i) >= 0))
        return openAudioSheet();
      return void scanForTV(movie,false,true);
    }
    // For a manual audio retry, prefer alternatives without surround sound.
    const index = tvCandidate(currentPlayerPayload, true, true) ?? tvCandidate(currentPlayerPayload, true);
    if (index === undefined) return openSourceSheet();
    preparingTVSource = true;
    showStatus('Trying another source for TV audio…', false);
    updateTVAudioAction();
    requestMovieSource(index, remotePlayer.currentTime);
  });
  remotePlayPause.addEventListener('click', () => { if (remoteController) remoteController.playOrPause(); });
  castStop.addEventListener('click', () => { if (castContext) castContext.endCurrentSession(true); updateCastControls(); });


  /* GLASS_SCORES_HIGHEST_QUALITY_AUTOPLAY_V3 */
  function streamQualityRank(stream) {
    const rankValues = (values) => {
      let rank = 0;
      for (const value of values) {
        const text = String(value == null ? '' : value).toLowerCase();
        const dimensions = text.match(/\b\d{3,4}\s*[x×]\s*(\d{3,4})\b/);
        if (dimensions) rank = Math.max(rank, Number(dimensions[1]));
        const matches = text.match(/\b(?:2160|1440|1080|960|900|864|720|576|540|480|360|240)p?\b/g) || [];
        for (const match of matches) rank = Math.max(rank, parseInt(match, 10));
        if (/\b(?:4k|uhd)\b/.test(text)) rank = Math.max(rank, 2160);
      }
      return rank;
    };

    const declaredResolution = rankValues([stream && stream.resolution]);
    if (declaredResolution) return declaredResolution;

    const structuredMetadata = rankValues([
      stream && stream.quality,
      stream && stream.videoQuality,
      stream && stream.video_resolution,
      stream && stream.height,
      stream && stream.videoHeight,
      stream && stream.width && (stream.height || stream.videoHeight)
        ? String(stream.width) + 'x' + String(stream.height || stream.videoHeight)
        : ''
    ]);
    if (structuredMetadata) return structuredMetadata;

    return rankValues([stream && stream.name, stream && stream.title, stream && stream.description, stream && stream.url]);
  }

  function sortStreamsByQuality(streamList) {
    return streamList
      .map((stream, index) => ({ stream, index, quality: streamQualityRank(stream) }))
      .sort((a, b) => (b.quality - a.quality) || (a.index - b.index))
      .map(entry => entry.stream);
  }
  /* END GLASS_SCORES_HIGHEST_QUALITY_AUTOPLAY_V3 */
  function playSource(index, options = {}) {
    const source = streams[index];
    if (!source || !source.url) return;

    if (!options.automatic) attemptedSourceIndexes.clear();
    stopPlayback();
    activeSourceIndex = index;
    attemptedSourceIndexes.add(index);
    const generation = playbackGeneration;
    armSourceStartupWatchdog(index, generation);

    // Clear any pending native-video handlers from the previous source.
    video.onloadedmetadata = null;
    video.onerror = null;

    showLoadingScreen('Loading…');

    const headers = source.headers && typeof source.headers === 'object'
      ? source.headers
      : {};

    const hasHeaders = Object.keys(headers).length > 0;
    const HlsLib = window.Hls;
    const sourceType = String(source.type || 'auto').toLowerCase();

    // MPEG-DASH playback via the locally bundled dash.js player.
    if (
      sourceType === 'dash' ||
      /\.mpd(?:$|[?#])/i.test(source.url)
    ) {
      const DashLib = window.dashjs;
      if (!DashLib || typeof DashLib.MediaPlayer !== 'function') {
        showLoadingScreen('Loading…');
        advanceToNextSource('DASH playback library is unavailable');
        return;
      }
      if (hasHeaders) {
        showLoadingScreen('Loading…');
        advanceToNextSource('DASH source requires unsupported request headers');
        return;
      }
      try {
        const instance = DashLib.MediaPlayer().create();
        dash = instance;
        const events = DashLib.MediaPlayer.events || {};
        if (events.ERROR) {
          instance.on(events.ERROR, () => {
            if (dash !== instance) return;
            console.warn('[stream-player] DASH reported a playback error; allowing its buffer window to recover.');
            showLoadingScreen('Loading…');
          });
        }
        if (events.STREAM_INITIALIZED) {
          instance.on(events.STREAM_INITIALIZED, () => {
            if (dash !== instance) return;
            video.play().catch(() => {});
          });
        }
        instance.initialize(video, source.url, true);
      } catch (error) {
        dash = null;
        showLoadingScreen('Loading…');
        advanceToNextSource('DASH initialization failed');
      }
      return;
    }

    const isHls =
      sourceType === 'hls' ||
      /\.m3u8(?:$|[?#])/i.test(source.url) ||
      /mpegurl|x-mpegurl/i.test(source.mimeType || '');

    // On Safari/iPadOS, prefer native HLS through the secure relay.
    // HLS.js uses MSE/Managed Media Source, which is not itself transferable
    // to an AirPlay receiver. Native HLS gives AirPlay a real playlist URL.
    // The relay applies the provider's server-side headers and rewrites every
    // HLS child resource, so Safari and the TV do not need provider headers.
    if (
      isHls &&
      airPlaySupported &&
      source.castSourceId &&
      video.canPlayType('application/vnd.apple.mpegurl')
    ) {
      showLoadingScreen('Loading…');
      prepareAirPlaySession(source).then((relayUrl) => {
        if (streams[index] !== source) return;
        video.onerror = () => {
          if (streams[index] !== source) return;
          showStatus('Could not load this stream. Try another source.');
        };
        video.onloadedmetadata = () => {
          if (streams[index] !== source) return;
          video.onloadedmetadata = null;
          video.play().catch(() => {
            showStatus('Ready. Tap Play to start playback.');
          });
        };
        video.src = relayUrl;
        video.load();
      }).catch((error) => {
        if (streams[index] !== source) return;
        console.warn('Native AirPlay HLS setup failed:', error);
        advanceToNextSource('Native HLS setup failed');
      });
      return;
    }

    // Existing HLS.js playback path.
    if (isHls) {
      if (HlsLib && HlsLib.isSupported()) {
        const config = {
          enableWorker: true,
          // These addon streams are regular HLS playlists, not guaranteed
          // Low-Latency HLS. Avoid chasing the live edge too aggressively.
          lowLatencyMode: false,
          liveSyncDurationCount: 4,
          liveMaxLatencyDurationCount: 12,
          maxLiveSyncPlaybackRate: 1.03,
          maxBufferLength: 45,
          maxMaxBufferLength: 90,
          maxBufferHole: 0.5,
          highBufferWatchdogPeriod: 2,
          nudgeOnVideoHole: true,
          backBufferLength: 90,
          // Bounded retry policy for intermittent CDN/segment failures.
          manifestLoadingTimeOut: 15000,
          manifestLoadingMaxRetry: 3,
          manifestLoadingRetryDelay: 1000,
          levelLoadingTimeOut: 15000,
          levelLoadingMaxRetry: 4,
          levelLoadingRetryDelay: 1000,
          fragLoadingTimeOut: 25000,
          fragLoadingMaxRetry: 6,
          fragLoadingRetryDelay: 1000,
          fragLoadingMaxRetryTimeout: 12000
        };

        if (hasHeaders) {
          config.xhrSetup = (xhr) => {
            for (const [key, value] of Object.entries(headers)) {
              try {
                xhr.setRequestHeader(key, String(value));
              } catch (_) {}
            }
          };

          config.fetchSetup = (context, init = {}) => {
            const merged = new Headers(init.headers || {});

            for (const [key, value] of Object.entries(headers)) {
              try {
                merged.set(key, String(value));
              } catch (_) {}
            }

            return new Request(context.url, {
              ...init,
              headers: merged
            });
          };
        }

        const instance = new HlsLib(config);
        hls = instance;

        instance.on(HlsLib.Events.ERROR, (_event, data) => {
          if (!data || hls !== instance) return;

          if (!data.fatal) {
            // HLS.js normally retries transient segment/playlist errors itself.
            // Keep the user informed without tearing down an otherwise healthy
            // playback session or treating one dropped segment as a dead stream.
            if (/FRAG_LOAD_(ERROR|TIMEOUT)|LEVEL_LOAD_(ERROR|TIMEOUT)|MANIFEST_LOAD_(ERROR|TIMEOUT)/.test(String(data.details || '')) &&
                !video.paused && video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) {
              showLoadingScreen('Loading…');
            }
            return;
          }

          console.warn('[stream-player] Fatal HLS error:', {
            type: data.type,
            details: data.details,
            responseCode: data.response?.code || data.networkDetails?.status || null,
            reason: data.reason || ''
          });

          if (data.type === HlsLib.ErrorTypes.NETWORK_ERROR) {
            scheduleHlsRecovery(instance, 'network', data.details);
          } else if (data.type === HlsLib.ErrorTypes.MEDIA_ERROR) {
            scheduleHlsRecovery(instance, 'media');
          } else {
            try { instance.destroy(); } catch (_) {}
            if (hls === instance) hls = null;
            advanceToNextSource('This HLS source could not be decoded');
          }
        });

        instance.on(HlsLib.Events.MEDIA_ATTACHED, () => {
          instance.loadSource(source.url);
        });

        instance.on(HlsLib.Events.MANIFEST_PARSED, () => {
          if (hls !== instance) return;
          if (isMobilePlayback() && Array.isArray(instance.levels) && instance.levels.length) {
            let maxNon4K = -1;
            instance.levels.forEach((lvl, i) => {
              const h = Number(lvl?.height || 0);
              const w = Number(lvl?.width || 0);
              if ((h === 0 || h < 2160) && (w === 0 || w < 3840)) {
                const prevH = maxNon4K >= 0 ? Number(instance.levels[maxNon4K]?.height || 0) : -1;
                if (maxNon4K < 0 || h >= prevH) maxNon4K = i;
              }
            });
            if (maxNon4K >= 0 && maxNon4K < instance.levels.length - 1) {
              instance.autoLevelCapping = maxNon4K;
              if (instance.currentLevel > maxNon4K) instance.currentLevel = maxNon4K;
            }
          }
          showLoadingScreen('Loading…');
          // Arm before calling play(): the play() promise may remain pending
          // indefinitely while the browser is stuck waiting for the first frame.
          armPlaybackStartupWatchdog(instance);
          video.play().catch((error) => {
            if (hls !== instance) return;
            if (error && error.name === 'NotAllowedError') {
              window.clearTimeout(playbackStartupTimer);
              playbackStartupTimer = null;
              showStatus('Ready. Tap Play to start playback.');
              console.info('[stream-player] Browser requires a manual Play action:', String(error.message || error));
              return;
            }
            showLoadingScreen('Loading…');
          });
        });

        instance.attachMedia(video);
        return;
      }

      if (!hasHeaders &&
          video.canPlayType('application/vnd.apple.mpegurl')) {
        video.dataset.errorMessage = 'The browser could not play this HLS source.';

        video.onloadedmetadata = () => {
          video.play().catch(() => {
            showStatus('Ready. Tap Play to start playback.');
          });
        };

        video.preload = 'auto';
        video.src = source.url;
        video.load();
        return;
      }

      showLoadingScreen('Loading…');
      advanceToNextSource(hasHeaders
        ? 'The native HLS player cannot attach this source request headers'
        : 'HLS playback is not supported by this browser');
      return;
    }

    // Direct MP4, WebM, OGG and unknown HTTP/HTTPS media URLs.
    // Chromium will inspect the actual response content type.
    if (hasHeaders) {
      showLoadingScreen('Loading…');
      advanceToNextSource('The browser cannot attach this source request headers');
      return;
    }

    if (currentPlayerPayload?.isMovie && isUnplayableContainer(source)) {
      if (advanceMovieSource('Switching to another source…')) return;
      showStatus('This source can’t play video here. Try another.', hasAlternateSources());
      return;
    }

    video.dataset.errorMessage = !canPlayMkv
      ? 'This browser could not play this video format. Try an MP4 source from Sources.'
      : 'This browser could not play this direct media URL. It may be expired, unsupported, or a webpage rather than a video stream.';

    let didSeekStart = false;
    const applyResumeSeek = () => {
      const startAt = Number(currentPlayerPayload && currentPlayerPayload.startTime) || 0;
      if (didSeekStart || !currentPlayerPayload || !currentPlayerPayload.isMovie) return;
      if (!(startAt > 0 && Number.isFinite(video.duration) && startAt < video.duration)) return;
      if (video.seekable && video.seekable.length > 0) {
        didSeekStart = true;
        try { video.currentTime = startAt; } catch (_) {}
      }
    };
    video.onloadedmetadata = () => {
      applyResumeSeek();
      if (!didSeekStart && currentPlayerPayload?.isMovie && Number(currentPlayerPayload.startTime) > 0) {
        video.addEventListener('canplay', applyResumeSeek, { once: true });
      }
      video.play().catch((err) => {
        if (err && err.name === 'NotAllowedError') {
          showStatus('Ready. Tap Play to start playback.');
        } else {
          showStatus('Ready. Tap Play to start playback.');
        }
      });
    };

    video.preload = 'auto';
    video.src = source.url;
    video.load();
  }

  let nextEpCountdownTimer = null;
  let nextEpCountdownLeft = 0;
  let nextEpDismissed = false;
  let nextEpTriggered = false;
  const nextEpCard = document.getElementById('nextEpisodeCard');
  const nextEpThumb = document.getElementById('nextEpThumb');
  const nextEpKicker = document.getElementById('nextEpKicker');
  const nextEpTitle = document.getElementById('nextEpTitle');
  const nextEpSub = document.getElementById('nextEpSub');
  const nextEpPlayBtn = document.getElementById('nextEpPlayBtn');
  const nextEpCancelBtn = document.getElementById('nextEpCancelBtn');
  const nextEpHeaderBtn = document.getElementById('nextEpisodeHeaderBtn');

  function clearNextEpisodeTimer() {
    if (nextEpCountdownTimer) {
      window.clearInterval(nextEpCountdownTimer);
      nextEpCountdownTimer = null;
    }
  }

  function hideNextEpisodeCard(dismiss = false) {
    clearNextEpisodeTimer();
    if (dismiss) nextEpDismissed = true;
    if (nextEpCard) nextEpCard.hidden = true;
  }

  function triggerNextEpisode() {
    if (nextEpTriggered) return;
    if (!currentPlayerPayload || !currentPlayerPayload.nextEpisode) return;
    nextEpTriggered = true;
    clearNextEpisodeTimer();
    if (nextEpCard) nextEpCard.hidden = true;
    showLoadingScreen('Loading…');
    try {
      window.parent.postMessage({ type: 'glass-scores-series-next-episode' }, location.origin);
    } catch (_) {}
  }

  function showNextEpisodeCard(withCountdown) {
    const next = currentPlayerPayload && currentPlayerPayload.nextEpisode;
    if (!next || !nextEpCard || nextEpDismissed || nextEpTriggered) return;
    if (nextEpKicker) nextEpKicker.textContent = 'Up next · ' + (next.label || 'Next episode');
    if (nextEpTitle) nextEpTitle.textContent = next.title || 'Next episode';
    if (nextEpThumb) {
      if (next.thumbnail) {
        nextEpThumb.hidden = false;
        nextEpThumb.src = next.thumbnail;
        nextEpThumb.onerror = () => { nextEpThumb.hidden = true; };
      } else {
        nextEpThumb.hidden = true;
      }
    }
    nextEpCard.hidden = false;
    if (withCountdown) {
      clearNextEpisodeTimer();
      nextEpCountdownLeft = 5;
      if (nextEpSub) nextEpSub.textContent = 'Playing automatically in ' + nextEpCountdownLeft + 's…';
      if (nextEpPlayBtn) nextEpPlayBtn.textContent = 'Play now';
      nextEpCountdownTimer = window.setInterval(() => {
        if (cinema?.allowNext() === false) {
          clearNextEpisodeTimer();
          showNextEpisodeCard(false);
          return;
        }
        nextEpCountdownLeft -= 1;
        if (nextEpCountdownLeft <= 0) {
          triggerNextEpisode();
          return;
        }
        if (nextEpSub) nextEpSub.textContent = 'Playing automatically in ' + nextEpCountdownLeft + 's…';
      }, 1000);
    } else if (!nextEpCountdownTimer) {
      if (nextEpSub) nextEpSub.textContent = 'Skip credits and start now';
      if (nextEpPlayBtn) nextEpPlayBtn.textContent = 'Play next';
    }
  }

  if (nextEpPlayBtn) nextEpPlayBtn.addEventListener('click', (e) => { e.stopPropagation(); triggerNextEpisode(); });
  if (nextEpCancelBtn) nextEpCancelBtn.addEventListener('click', (e) => { e.stopPropagation(); hideNextEpisodeCard(true); });
  if (nextEpHeaderBtn) nextEpHeaderBtn.addEventListener('click', (e) => { e.stopPropagation(); triggerNextEpisode(); });

  function receivePayload(payload, switchingSource = false, allowAlternate = true) {
    if (!payload || !Array.isArray(payload.streams)) {
      showStatus('The player did not receive a valid stream list.');
      return;
    }

    audioScan++;
    localCheck++;
    if (localAudioHelp) localAudioHelp.hidden = true;
    if (audioSheet?.open) audioSheet.close();
    if (audioButton) audioButton.hidden = !payload.isMovie;
    if (!switchingSource && !automaticMovieRetry) attemptedMovieSourceIndexes.clear();
    currentPlayerPayload = payload;
    if (payload.isMovie && Number.isInteger(Number(payload.activeMovieSourceIndex))) {
      attemptedMovieSourceIndexes.add(Number(payload.activeMovieSourceIndex));
    }
    nextEpDismissed = false;
    nextEpTriggered = false;
    hideNextEpisodeCard(false);
    title.textContent = payload.title || (payload.isSeries ? 'Show' : (payload.isMovie ? 'Movie' : 'Live game'));

    const isMovie = payload.isMovie === true;
    const isSeries = payload.isSeries === true;
    if (panel && isSeries) title.textContent = title.textContent.replace(/ · S\d+ E\d+$/, '');
    const backBtn = document.getElementById('returnToScores');
    if (backBtn) backBtn.setAttribute('aria-label', isMovie ? 'Back to Movies & Shows' : 'Back to Sports');
    if (nextEpHeaderBtn) {
      const hasNext = isSeries && Boolean(payload.nextEpisode);
      nextEpHeaderBtn.hidden = !hasNext;
      if (hasNext) nextEpHeaderBtn.title = 'Next: ' + (payload.nextEpisode.label || 'Episode') + (payload.nextEpisode.title ? ' — ' + payload.nextEpisode.title : '');
    }
    multiViewButtons.forEach((btn) => { btn.hidden = isMovie; });
    const liveDotEl = document.getElementById('liveDotIndicator');
    if (liveDotEl) liveDotEl.hidden = isMovie;
    const durationWrap = document.getElementById('videoDurationWrap');
    if (durationWrap && isMovie) durationWrap.classList.remove('is-live');
    if (durationLabel && isMovie) durationLabel.textContent = '0:00';

    // Remember the requested source before sorting or removing duplicate URLs.
    // The selectedIndex comes from the source selector in the game/catalog view.
    const requestedIndex = Number(payload.selectedIndex);
    const requestedSource = Number.isInteger(requestedIndex) &&
      requestedIndex >= 0 && requestedIndex < payload.streams.length
      ? payload.streams[requestedIndex]
      : null;
    const requestedUrl = String(requestedSource && requestedSource.url || '').trim();

    const rawStreams = Array.isArray(payload.streams) ? payload.streams : [];
    let allow4kOnPc = true;
    try {
      const savedPrefs = JSON.parse(localStorage.getItem('glass-preferences-v1') || '{}');
      if (savedPrefs && savedPrefs.allow4kOnPc === false) allow4kOnPc = false;
    } catch {}
    const isMob = isMobilePlayback();
    const block4KHere = (isMob || !allow4kOnPc) && !castContext?.getCurrentSession();
    const deviceStreams = block4KHere
      ? (audioLang?.filterStreamsForDevice ? audioLang.filterStreamsForDevice(rawStreams, isMob, allow4kOnPc) : rawStreams.filter(s => !is4KSource(s)))
      : rawStreams;
    const blockedOnly4K = block4KHere && rawStreams.length > 0 && deviceStreams.length === 0;

    streams = sortStreamsByQuality(deviceStreams);
    const uniqueStreams = [];
    const seenUrls = new Set();
    for (const stream of streams) {
      const url = String(stream && stream.url || '').trim();
      if (!url || seenUrls.has(url)) continue;
      seenUrls.add(url);
      uniqueStreams.push(stream);
    }
    streams = uniqueStreams;
    if (!streams.length) {
      sourceSelect.replaceChildren();
      sourceSelect.disabled = true;
      showStatus(blockedOnly4K
        ? '4K streams are only played on PCs. No lower-resolution source is available for this mobile device.'
        : 'No playable stream sources were supplied for this game. Return to Scores and try again later.');
      return;
    }
    const sourceSheet = document.getElementById('sourceSheet');
    const sourceSheetList = document.getElementById('sourceSheetList');
    const sourcePickerBtn = document.getElementById('sourcePickerBtn');
    const sourcePickerLabel = document.getElementById('sourcePickerLabel');
    const playerMetaLeague = document.getElementById('playerMetaLeague');
    const playerMetaSource = document.getElementById('playerMetaSource');

    if (playerMetaLeague) {
      playerMetaLeague.textContent = payload.league ? (isSeries ? String(payload.league) : String(payload.league).toUpperCase()) : 'Glass Streams';
    }

    const movieSources = isMovie && Array.isArray(payload.movieSources) ? payload.movieSources : [];
    const activeMovieIdx = Number.isInteger(Number(payload.activeMovieSourceIndex)) ? Number(payload.activeMovieSourceIndex) : 0;

    const syncSourceUi = (activeIdx) => {
      const current = movieSources.length ? movieSources[activeMovieIdx] : streams[activeIdx];
      const label = current
        ? `${current.resolution || 'HD'} · ${current.name || `Stream ${activeIdx + 1}`}`
        : '';
      if (playerMetaSource) playerMetaSource.textContent = label;
      if (sourcePickerLabel) {
        sourcePickerLabel.textContent = current && current.resolution
          ? `${current.resolution}`
          : 'Sources';
      }
      if (sourcePickerBtn) sourcePickerBtn.disabled = movieSources.length < 1 && streams.length < 1;
      if (sourceSheetList) {
        sourceSheetList.replaceChildren();
        if (movieSources.length) {
          const ranked = movieSources
            .map((src, idx) => ({
              src,
              idx: src.index != null ? src.index : idx,
              score: tvScore(src),
              tier: audioLang?.streamQualityTier ? audioLang.streamQualityTier(src) : 0,
              compat: audioLang?.appleCompatTier ? audioLang.appleCompatTier(src) : 1,
              codecCompat: audioLang?.compatCodecRank ? audioLang.compatCodecRank(src) : 0,
              rank: streamQualityRank(src)
            }))
            .filter(({ src }) => !block4KHere || !is4KSource(src));
          if (castContext?.getCurrentSession()) ranked.sort((a, b) => b.score - a.score);
          else ranked.sort((a, b) =>
            Number(Boolean(recoveryApi?.isUnsupportedVideoCodec?.(a.src) || audioLang?.isUnsupportedVideoCodecHint?.(a.src))) -
              Number(Boolean(recoveryApi?.isUnsupportedVideoCodec?.(b.src) || audioLang?.isUnsupportedVideoCodecHint?.(b.src))) ||
            a.tier - b.tier ||
            b.compat - a.compat ||
            b.rank - a.rank ||
            b.codecCompat - a.codecCompat ||
            a.idx - b.idx
          );
          ranked.forEach(({ src, idx }) => {
            const unsupportedVideo = Boolean(recoveryApi?.isUnsupportedVideoCodec?.(src) || audioLang?.isUnsupportedVideoCodecHint?.(src));
            const recommended = !unsupportedVideo && src.inspected && bestAudio(src.inspected) >= 0;
            const measured = src.inspected?.tracks.map(t => t.codec + (t.channels ? ' ' + t.channels + 'ch' : '')).join(', ');
            const row = document.createElement('button');
            row.type = 'button';
            row.className = 'source-row' + (idx === activeMovieIdx ? ' is-active' : '');
            if (recommended) row.classList.add('tv-choice');
            const qual = document.createElement('strong');
            qual.textContent = src.resolution || 'HD';
            const nameEl = document.createElement('small');
            nameEl.textContent = unsupportedVideo
              ? 'Can’t play video here'
              : (measured
                ? (recommended ? 'TV audio · ' : '') + src.inspected.video + ' · ' + measured
                : (src.name || `Source ${idx + 1}`));
            const action = document.createElement('span');
            action.className = 'source-action';
            action.textContent = unsupportedVideo ? 'Unavailable' : (idx === activeMovieIdx ? 'Playing' : 'Switch');
            row.append(qual, nameEl, action);
            row.addEventListener('click', () => {
              if (sourceSheet?.open) sourceSheet.close();
              if (idx === activeMovieIdx) return;
              attemptedMovieSourceIndexes.clear();
              showLoadingScreen('Loading…');
              const time = remoteMovie() ? remotePlayer.currentTime :
                (video.getAttribute('src') ? video.currentTime : currentPlayerPayload.startTime);
              if (castLoadInProgress || automaticMovieRetry || preparingTVSource) {
                manualSelection = { index: idx, time };
              } else requestMovieSource(idx, time);
            });
            sourceSheetList.append(row);
          });
          return;
        }
        streams.forEach((stream, idx) => {
          const row = document.createElement('button');
          row.type = 'button';
          row.className = 'source-row' + (idx === activeIdx ? ' is-active' : '');
          const qual = document.createElement('strong');
          qual.textContent = stream.resolution || 'Auto';
          const nameEl = document.createElement('small');
          nameEl.textContent = stream.name || `Stream ${idx + 1}`;
          const action = document.createElement('span');
          action.className = 'source-action';
          action.textContent = idx === activeIdx ? 'Playing' : 'Play';
          row.append(qual, nameEl, action);
          row.addEventListener('click', () => {
            sourceSelect.value = String(idx);
            sourceSelect.dispatchEvent(new Event('change'));
            if (sourceSheet && sourceSheet.open) sourceSheet.close();
          });
          sourceSheetList.append(row);
        });
      }
    };

    sourceSelect.replaceChildren();
    streams.forEach((stream, index) => {
      const option = document.createElement('option');
      option.value = String(index);
      option.textContent = `${stream.resolution || 'Unknown'} · ${stream.name || `Stream ${index + 1}`}`;
      sourceSelect.append(option);
    });
    sourceSelect.disabled = streams.length < 2;
    attemptedSourceIndexes.clear();

    const matchingRequestedIndex = requestedUrl
      ? streams.findIndex(stream => String(stream && stream.url || '').trim() === requestedUrl)
      : -1;
    const initial = matchingRequestedIndex >= 0 ? matchingRequestedIndex : 0;
    sourceSelect.value = String(initial);
    syncSourceUi(initial);
    window.__nuvioSyncSourceUi = syncSourceUi;
    cinema?.change();

    if (payload.fullscreen) {
      window.streamPlayer.toggleFullscreen(true).then(setFullscreen).catch(() => {});
    }
    if (isMovie && castContext?.getCurrentSession() && !payload.localAudio) {
      if (switchingSource && signedMovie(payload) && payload.audioIndex == null)
        void scanForTV(payload,true);
      else if (switchingSource) void castSelectedSource(allowAlternate);
      else handOffMovie();
    } else if (isMovie && isUnplayableContainer(streams[initial])) {
      showLoadingScreen('Loading…');
      if (!advanceMovieSource('Switching to another source…')) {
        playSource(initial);
      }
    } else {
      playSource(initial);
      if (isMovie && !payload.localAudio && signedMovie(payload)) {
        if (isEnglishPref() && payload.audioIndex == null) {
          void ensureEnglishAudio(payload, initial, !switchingSource);
        } else {
          void verifyPlayableVideoCodec(payload);
        }
      }
    }
  }




  sourceSelect.addEventListener('change', () => {
    const index = Number(sourceSelect.value);
    if (!Number.isInteger(index)) return;
    if (typeof window.__nuvioSyncSourceUi === 'function') window.__nuvioSyncSourceUi(index);
    attemptedSourceIndexes.clear();
    if (castContext && castContext.getCurrentSession()) castSelectedSource(); else playSource(index);
  });

  const sourcePickerBtnEl = document.getElementById('sourcePickerBtn');
  const sourceSheetEl = document.getElementById('sourceSheet');
  const closeSourceSheetEl = document.getElementById('closeSourceSheet');
  function openSourceSheet() {
    if (!sourceSheetEl || sourceSheetEl.open) return;
    window.__nuvioSyncSourceUi?.(Number(sourceSelect.value || 0));
    localCheck++;
    if (localAudioHelp) localAudioHelp.hidden = true;
    keepPlayerControlsVisible();
    sourceSheetEl.showModal();
    const active = sourceSheetEl.querySelector('.is-active');
    if (active) active.scrollIntoView({ block: 'nearest' });
  }
  for (const button of [sourcePickerBtnEl, document.getElementById('videoSources')]) {
    button?.addEventListener('click', openSourceSheet);
  }
  sourceSheetEl?.addEventListener('close', showPlayerControls);
  if (closeSourceSheetEl && sourceSheetEl) {
    closeSourceSheetEl.addEventListener('click', () => sourceSheetEl.close());
  }
  if (sourceSheetEl) {
    sourceSheetEl.addEventListener('click', (event) => {
      if (event.target === sourceSheetEl) sourceSheetEl.close();
    });
  }

  function formatPlayerTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
    const whole = Math.floor(seconds);
    const hours = Math.floor(whole / 3600);
    const minutes = Math.floor(whole / 60) % 60;
    const prefix = hours ? hours + ':' + String(minutes).padStart(2, '0') : String(minutes);
    return prefix + ':' + String(whole % 60).padStart(2, '0');
  }

  function updateVolumeControls() {
    const tv = remoteMovie();
    const muted = tv ? remotePlayer.isMuted : video.muted;
    const volume = tv ? remotePlayer.volumeLevel : video.volume;
    if (volumeControl) {
      volumeControl.value = muted ? '0' : String(volume);
      volumeControl.setAttribute('aria-label', tv ? 'TV volume' : 'Volume');
    }
    if (muteButton) {
      muteButton.dataset.state = muted || !volume ? 'muted' : (volume < 0.5 ? 'low' : 'high');
      const title = (muted || (!tv && !volume) ? 'Unmute' : 'Mute') + (tv ? ' TV' : '');
      muteButton.setAttribute('aria-label', title);
      muteButton.title = title;
    }
  }

  if (volumeControl) volumeControl.addEventListener('input', () => {
    const nextVolume = Math.max(0, Math.min(1, Number(volumeControl.value)));
    if (remoteMovie()) {
      if (remotePlayer.canControlVolume === false) {
        showStatus('Use your TV remote to change the volume.', true);
        updateVolumeControls();
        return;
      }
      remotePlayer.volumeLevel = nextVolume;
      remoteController.setVolumeLevel();
      if (remotePlayer.isMuted && nextVolume > 0) remoteController.muteOrUnmute();
    } else {
      video.volume = nextVolume;
      video.muted = nextVolume === 0;
    }
    updateVolumeControls();
  });
  if (muteButton) muteButton.addEventListener('click', () => {
    if (remoteMovie()) return remoteController.muteOrUnmute();
    video.muted = video.volume > 0 && !video.muted;
    if (!video.muted && video.volume === 0) video.volume = 0.5;
    updateVolumeControls();
  });
  video.addEventListener('volumechange', updateVolumeControls);
  updateVolumeControls();

  function updatePlayerControls() {
    if (remoteMovie()) {
      playPauseButton.dataset.state = remotePlayer.isPaused ? 'paused' : 'playing';
      playPauseButton.setAttribute('aria-label', remotePlayer.isPaused ? 'Play on TV' : 'Pause TV');
      document.getElementById('videoDurationWrap')?.classList.remove('is-live');
      if (durationLabel) durationLabel.textContent = formatPlayerTime(remotePlayer.duration);
      if (currentTimeLabel) currentTimeLabel.textContent = formatPlayerTime(remotePlayer.currentTime);
      if (seekControl && !seekingFromControl) {
        seekControl.disabled = !remotePlayer.canSeek || !remotePlayer.duration;
        if (remotePlayer.duration) seekControl.value = String(Math.round(remotePlayer.currentTime / remotePlayer.duration * 1000));
      }
      return;
    }
    if (playPauseButton) {
      playPauseButton.dataset.state = video.paused ? 'paused' : 'playing';
      playPauseButton.setAttribute('aria-label', video.paused ? 'Play' : 'Pause');
    }
    const isLive = !(Number.isFinite(video.duration) && video.duration > 0);
    const durationWrap = document.getElementById('videoDurationWrap');
    const liveDot = document.getElementById('liveDotIndicator');
    if (durationWrap) durationWrap.classList.toggle('is-live', isLive);
    if (liveDot) liveDot.hidden = !isLive;
    if (durationLabel) {
      durationLabel.textContent = isLive ? 'LIVE' : formatPlayerTime(video.duration);
    }
    if (currentTimeLabel) currentTimeLabel.textContent = formatPlayerTime(video.currentTime);
    if (seekControl && !seekingFromControl) {
      const duration = isLive ? 0 : video.duration;
      seekControl.disabled = !duration;
      seekControl.value = duration ? String(Math.round(video.currentTime / duration * 1000)) : '0';
    }
  }

  function hidePlayerControls(force = false) {
    if (controlsHideTimer) window.clearTimeout(controlsHideTimer);
    controlsHideTimer = null;
    if (panel?.open) return;
    if (!force && (video.paused || video.ended || seekingFromControl || sourceSheetEl?.open || audioSheet?.open)) return;

    videoStage?.classList.add('controls-hidden');
    videoStage?.classList.remove('controls-visible');
    if (playerHeader) {
      document.body.classList.add('player-chrome-hidden');
    }
  }

  function scheduleControlsHide() {
    if (controlsHideTimer) window.clearTimeout(controlsHideTimer);
    controlsHideTimer = null;
    if (video.paused || video.ended || seekingFromControl) return;
    // Start the inactivity countdown from the most recent user interaction.
    controlsHideTimer = window.setTimeout(() => hidePlayerControls(false), 3200);
  }

  function showPlayerControls() {
    videoStage?.classList.remove('controls-hidden');
    videoStage?.classList.add('controls-visible');
    if (playerHeader) {
      document.body.classList.remove('player-chrome-hidden');
    }
    scheduleControlsHide();
  }

  function keepPlayerControlsVisible() {
    if (controlsHideTimer) window.clearTimeout(controlsHideTimer);
    controlsHideTimer = null;
    videoStage?.classList.remove('controls-hidden');
    videoStage?.classList.add('controls-visible');
    if (playerHeader) {
      document.body.classList.remove('player-chrome-hidden');
    }
  }

  if (videoStage) {
    const isTouchLayout = mobilePlayerLayout || window.matchMedia('(pointer: coarse)').matches;
    // Touchscreens can emit compatibility pointer/mouse movement events while a
    // finger is down. Only real mouse/pen movement should continually reset the
    // timer; a tap reveals controls and touchend restarts the inactivity timer.
    document.addEventListener('pointermove', (event) => {
      if (!isTouchLayout && event.pointerType !== 'touch') showPlayerControls();
    }, { passive: true });
    document.addEventListener('pointerdown', showPlayerControls, { passive: true });
    document.addEventListener('touchstart', showPlayerControls, { passive: true });
    document.addEventListener('touchend', () => {
      if (isTouchLayout) scheduleControlsHide();
    }, { passive: true });
    if (!isTouchLayout) document.addEventListener('mousemove', showPlayerControls, { passive: true });
    // CRITICAL: On touchscreens, lifting a finger fires pointerleave BEFORE the
    // synthetic click event. Hiding controls with pointer-events: none there
    // cancels Play/Pause, Mute, PiP, Fullscreen, Back, Cast, and Sources taps.
    const handlePointerLeave = (event) => {
      if (isTouchLayout || (event && event.pointerType !== 'mouse')) return;
      const related = event && event.relatedTarget;
      if (related && (videoStage.contains(related) || playerHeader?.contains(related))) return;
      hidePlayerControls(false);
    };
    videoStage.addEventListener('pointerleave', handlePointerLeave);
    playerHeader?.addEventListener('pointerleave', handlePointerLeave);
    window.addEventListener('blur', () => {
      if (!isTouchLayout) hidePlayerControls(false);
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) hidePlayerControls(true);
    });
    document.addEventListener('pointerdown', (event) => {
      if (!videoStage.contains(event.target) && !playerHeader?.contains(event.target)) hidePlayerControls(false);
    }, true);
    videoStage.addEventListener('focusin', showPlayerControls);
    playerHeader?.addEventListener('focusin', showPlayerControls);
    const handleChromeFocusOut = () => {
      window.setTimeout(() => {
        if (!videoStage.contains(document.activeElement) && !playerHeader?.contains(document.activeElement)) {
          if (video.paused || video.ended) keepPlayerControlsVisible();
          else showPlayerControls();
        }
      }, 0);
    };
    videoStage.addEventListener('focusout', handleChromeFocusOut);
    playerHeader?.addEventListener('focusout', handleChromeFocusOut);
    video.addEventListener('click', showPlayerControls);
    video.addEventListener('playing', showPlayerControls);
    video.addEventListener('pause', keepPlayerControlsVisible);
    video.addEventListener('ended', keepPlayerControlsVisible);
  }

  if (playPauseButton) playPauseButton.addEventListener('click', () => {
    if (remoteMovie()) return remoteController.playOrPause();
    if (video.paused) video.play().catch(() => showStatus('Tap Play to start this stream.'));
    else video.pause();
    updatePlayerControls();
  });
  if (seekControl) {
    seekControl.addEventListener('input', () => { seekingFromControl = true; });
    seekControl.addEventListener('change', () => {
      const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
      if (remoteMovie() && remotePlayer.canSeek && remotePlayer.duration) {
        remotePlayer.currentTime = remotePlayer.duration * Number(seekControl.value) / 1000;
        remoteController.seek();
      } else if (duration) video.currentTime = duration * Number(seekControl.value) / 1000;
      seekingFromControl = false;
      updatePlayerControls();
    });
  }
  ['play', 'pause', 'timeupdate', 'loadedmetadata', 'durationchange', 'ended'].forEach((eventName) => {
    video.addEventListener(eventName, updatePlayerControls);
  });
  if (fullscreenButton) fullscreenButton.addEventListener('click', async (event) => {
    event.preventDefault();
    event.stopPropagation();
    try {
      const active = await window.streamPlayer.toggleFullscreen();
      setFullscreen(active);
      fullscreenButton.setAttribute('aria-label', active ? 'Exit fullscreen' : 'Enter fullscreen');
      fullscreenButton.title = active ? 'Exit fullscreen' : 'Fullscreen';
      showPlayerControls();
    } catch (error) {
      // The fallback is CSS viewport fullscreen when native fullscreen is denied.
      setFullscreen(true);
      showPlayerControls();
    }
  });
  const syncFullscreenButtonState = () => {
    const active = !!(
      document.fullscreenElement ||
      document.webkitFullscreenElement ||
      (video && video.webkitDisplayingFullscreen) ||
      document.body.classList.contains('fullscreen')
    );
    if (fullscreenButton) {
      fullscreenButton.dataset.state = active ? 'active' : 'inactive';
      fullscreenButton.setAttribute('aria-label', active ? 'Exit fullscreen' : 'Enter fullscreen');
      fullscreenButton.title = active ? 'Exit fullscreen' : 'Fullscreen';
    }
  };
  document.addEventListener('fullscreenchange', syncFullscreenButtonState);
  document.addEventListener('webkitfullscreenchange', syncFullscreenButtonState);
  if (video) {
    video.addEventListener('webkitbeginfullscreen', syncFullscreenButtonState);
    video.addEventListener('webkitendfullscreen', syncFullscreenButtonState);
  }

  video.addEventListener('playing', markPlaybackStarted);
  video.addEventListener('canplay', clearBufferStatus);
  video.addEventListener('loadeddata', () => {
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && !video.paused) hideLoadingScreen();
  });
  let lastMovieProgressPost = 0;
  function postMovieProgress(force) {
    if (!currentPlayerPayload || !currentPlayerPayload.isMovie) return;
    if (!window.parent || window.parent === window) return;
    const duration = Number(video.duration);
    const time = Number(video.currentTime);
    if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(time) || time < 5) return;
    const now = Date.now();
    if (!force && now - lastMovieProgressPost < 8000) return;
    lastMovieProgressPost = now;
    try {
      window.parent.postMessage({
        type: 'glass-scores-movie-progress',
        time,
        duration,
        ended: !!video.ended
      }, location.origin);
    } catch (_) {}
  }

  video.addEventListener('timeupdate', () => {
    // A number of live feeds briefly emit "stalled" while buffered video keeps
    // playing. Clear only buffering notices once the media clock advances.
    if (!video.paused && !video.ended && video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
      clearBufferStatus();
    }
    postMovieProgress(false);
    if (currentPlayerPayload && currentPlayerPayload.isSeries && currentPlayerPayload.nextEpisode &&
        Number.isFinite(video.duration) && video.duration > 60 && !video.ended) {
      const remaining = video.duration - video.currentTime;
      if (remaining <= 15 && remaining > 0) {
        showNextEpisodeCard(false);
      } else if (remaining > 20 && nextEpCard && !nextEpCard.hidden && !nextEpCountdownTimer) {
        hideNextEpisodeCard(false);
      }
    }
  });
  video.addEventListener('ended', () => {
    postMovieProgress(true);
    if (currentPlayerPayload && currentPlayerPayload.isSeries && currentPlayerPayload.nextEpisode) {
      showNextEpisodeCard(cinema?.allowNext() !== false);
    }
  });
  window.addEventListener('pagehide', () => postMovieProgress(true));
  window.addEventListener('beforeunload', () => postMovieProgress(true));
  video.addEventListener('pause', () => postMovieProgress(true));
  document.addEventListener('visibilitychange', () => { if (document.hidden) postMovieProgress(true); });
  video.addEventListener('waiting', () => {
    if (video.paused || video.ended) return;
    scheduleBufferStatus('Loading…');
    const generation = playbackGeneration;
    if (playbackStarted) armSourceStallWatchdog(activeSourceIndex, generation, SOURCE_STALL_TIMEOUT_MS);
    if (hls && !playbackRetryTimer) {
      armPlaybackStallWatchdog(hls, playbackStarted ? 10000 : 25000);
    }
  });
  video.addEventListener('stalled', () => {
    if (video.paused || video.ended) return;
    scheduleBufferStatus('Loading…');
    const generation = playbackGeneration;
    if (playbackStarted) armSourceStallWatchdog(activeSourceIndex, generation, SOURCE_STALL_TIMEOUT_MS);
    if (hls) armPlaybackStallWatchdog(hls, 10000);
  });
  video.addEventListener('error', () => {
    if (hls || dash || !streams[activeSourceIndex] || !video.error) return;
    console.warn('[stream-player] Native video error:', video.error);
    advanceToNextSource('The browser could not decode this source');
  });

  // The custom control bar owns fullscreen; keep it visible in document fullscreen.
  document.addEventListener('fullscreenchange', () => {
    document.body.classList.toggle('video-element-fullscreen', false);
  });

  document.addEventListener('keydown', (event) => {
    if (sourceSheetEl?.open || audioSheet?.open || panel?.open) return;
    if (event.target && /INPUT|SELECT|TEXTAREA/.test(event.target.tagName)) return;
    if ((event.key === 'a' || event.key === 'A') && !event.ctrlKey && !event.metaKey && !event.altKey && currentPlayerPayload?.isMovie) {
      event.preventDefault();
      void openAudioSheet();
      return;
    }
    if (event.key === 'Escape' && document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
      return;
    }
    if (event.key === ' ' || event.key === 'k' || event.key === 'K') {
      event.preventDefault();
      playPauseButton?.click();
    } else if (event.key === 'm' || event.key === 'M') {
      muteButton?.click();
    } else if (event.key === 'f' || event.key === 'F') {
      fullscreenButton?.click();
    } else if ((event.key === 's' || event.key === 'S') && sourcePickerBtnEl && !sourcePickerBtnEl.disabled) {
      openSourceSheet();
    } else if (event.key === 'i' || event.key === 'I') {
      toggleTechInfoPanel();
    }
  });

  // ---- Recovery notification banner ----
  const recoveryBanner = document.getElementById('recoveryBanner');
  const recoveryBannerText = document.getElementById('recoveryBannerText');
  let recoveryHideTimer = null;
  function showRecoveryNotice(text, autoHide = false) {
    if (!recoveryBanner || isMiniEmbed) return;
    if (recoveryBannerText) recoveryBannerText.textContent = String(text || 'Recovering stream…');
    recoveryBanner.hidden = false;
    window.clearTimeout(recoveryHideTimer);
    if (autoHide) {
      recoveryHideTimer = window.setTimeout(() => { recoveryBanner.hidden = true; }, 5000);
    }
  }
  function hideRecoveryNotice() {
    window.clearTimeout(recoveryHideTimer);
    if (recoveryBanner) recoveryBanner.hidden = true;
  }
  document.getElementById('recoveryRetryBtn')?.addEventListener('click', () => {
    hideRecoveryNotice();
    const savedTime = currentPlayerPayload?.isMovie ? (Number(video.currentTime) || 0) : 0;
    if (hls && !currentPlayerPayload?.isMovie) {
      try { hls.startLoad(-1); } catch {}
      video.play().catch(() => {});
    } else if (activeSourceIndex >= 0) {
      playSource(activeSourceIndex, { startTime: savedTime });
    }
  });
  document.getElementById('recoveryNextBtn')?.addEventListener('click', () => {
    hideRecoveryNotice();
    advanceToNextSource('Manual switch to next source');
  });
  document.getElementById('recoverySourcesBtn')?.addEventListener('click', () => {
    hideRecoveryNotice();
    openSourceSheet();
  });
  document.getElementById('recoveryDismissBtn')?.addEventListener('click', hideRecoveryNotice);

  // ---- Frozen-frame watchdog (differentiates intentional pause/seek) ----
  let lastProgressTime = 0;
  let lastProgressWall = Date.now();
  let waitingSinceWall = 0;
  let measuredFps = 0;
  let fpsLastFrames = 0;
  let fpsLastWall = 0;
  let recoveryCountThisSource = 0;
  let totalAutoSwitches = 0;
  let zeroVideoSinceWall = 0;

  function currentBlackScreenState() {
    let totalVideoFrames = null;
    if (typeof video.getVideoPlaybackQuality === 'function') {
      try {
        const q = video.getVideoPlaybackQuality();
        if (q && Number.isFinite(q.totalVideoFrames)) totalVideoFrames = q.totalVideoFrames;
      } catch {}
    }
    const vBytes = typeof video.webkitVideoDecodedByteCount === 'number' ? video.webkitVideoDecodedByteCount : null;
    const aBytes = typeof video.webkitAudioDecodedByteCount === 'number' ? video.webkitAudioDecodedByteCount : null;
    if (recoveryApi?.hasBlackScreenSignal) {
      return recoveryApi.hasBlackScreenSignal({
        readyState: video.readyState,
        currentTime: video.currentTime,
        videoWidth: video.videoWidth,
        videoHeight: video.videoHeight,
        totalVideoFrames,
        webkitVideoDecodedByteCount: vBytes,
        webkitAudioDecodedByteCount: aBytes
      });
    }
    return (video.readyState >= 2 || (Number(video.currentTime) || 0) >= 0.25) &&
      (Number(video.videoWidth) === 0 || Number(video.videoHeight) === 0);
  }

  function checkBlackScreenAndRecover() {
    if (document.hidden || !recoveryApi || video.paused || video.seeking || video.ended) {
      zeroVideoSinceWall = 0;
      return false;
    }
    if (!playbackStarted && video.readyState < 2 && (Number(video.currentTime) || 0) < 0.25) {
      zeroVideoSinceWall = 0;
      return false;
    }
    if (!currentBlackScreenState()) {
      zeroVideoSinceWall = 0;
      return false;
    }
    const now = Date.now();
    if (!zeroVideoSinceWall) {
      zeroVideoSinceWall = now;
      return false;
    }
    const blackScreenMs = now - zeroVideoSinceWall;
    if (blackScreenMs < (recoveryApi.BLACK_SCREEN_MS || 2800)) return false;

    zeroVideoSinceWall = 0;
    const savedPos = currentPlayerPayload?.isMovie ? (Number(video.currentTime) || 0) : 0;
    const movieHasAlt = Boolean(currentPlayerPayload?.isMovie && Array.isArray(currentPlayerPayload.movieSources) && currentPlayerPayload.movieSources.length > 1);
    const hasAlt = currentPlayerPayload?.isMovie ? movieHasAlt : hasAlternateSources();
    const action = recoveryApi.chooseRecoveryAction({
      blackScreen: true,
      totalSwitches: totalAutoSwitches,
      hasAlternate: hasAlt
    });
    if (action !== 'switch-source') {
      showStatus('This source can’t play video here. Try another.', hasAlt);
      return false;
    }
    totalAutoSwitches += 1;
    recoveryCountThisSource = 0;
    if (cooldownTracker && streams[activeSourceIndex]) {
      cooldownTracker.markUnreliable(streams[activeSourceIndex], 'black-screen');
    }
    showRecoveryNotice('Switching to another source…', true);
    if (currentPlayerPayload?.isMovie) {
      const currentIdx = Number.isInteger(Number(currentPlayerPayload.activeMovieSourceIndex))
        ? Number(currentPlayerPayload.activeMovieSourceIndex) : 0;
      attemptedMovieSourceIndexes.add(currentIdx);
      const nextIdx = pickNextMovieSourceIndex(currentPlayerPayload);
      if (nextIdx >= 0) {
        attemptedMovieSourceIndexes.add(nextIdx);
        automaticMovieRetry = true;
        showLoadingScreen('Switching source…');
        requestMovieSource(nextIdx, savedPos);
        return true;
      }
      showStatus('No other working sources available.', false);
      return false;
    }
    return advanceToNextSource('Switching to another source…');
  }

  function noteTimeAdvance() {
    const t = Number(video.currentTime) || 0;
    if (Number(video.videoWidth) > 0 && Number(video.videoHeight) > 0) zeroVideoSinceWall = 0;
    if (Math.abs(t - lastProgressTime) > 0.05) {
      lastProgressTime = t;
      lastProgressWall = Date.now();
      waitingSinceWall = 0;
      if (recoveryBanner && !recoveryBanner.hidden && /recovering|buffering|frozen/i.test(recoveryBannerText?.textContent || '')) {
        hideRecoveryNotice();
      }
      if (cooldownTracker && streams[activeSourceIndex]) {
        cooldownTracker.clear(streams[activeSourceIndex]);
      }
    }
  }
  video.addEventListener('timeupdate', noteTimeAdvance, { passive: true });
  video.addEventListener('loadstart', () => { zeroVideoSinceWall = 0; }, { passive: true });
  video.addEventListener('loadeddata', () => {
    if (Number(video.videoWidth) > 0 && Number(video.videoHeight) > 0) zeroVideoSinceWall = 0;
    else if (!zeroVideoSinceWall) zeroVideoSinceWall = Date.now();
  }, { passive: true });
  video.addEventListener('playing', () => {
    waitingSinceWall = 0;
    lastProgressWall = Date.now();
    if (Number(video.videoWidth) === 0 || Number(video.videoHeight) === 0) {
      if (!zeroVideoSinceWall) zeroVideoSinceWall = Date.now();
    } else {
      zeroVideoSinceWall = 0;
    }
  }, { passive: true });
  video.addEventListener('seeking', () => { lastProgressWall = Date.now(); waitingSinceWall = 0; zeroVideoSinceWall = 0; }, { passive: true });
  video.addEventListener('seeked', () => { lastProgressWall = Date.now(); lastProgressTime = Number(video.currentTime) || 0; }, { passive: true });
  video.addEventListener('pause', () => { waitingSinceWall = 0; zeroVideoSinceWall = 0; }, { passive: true });
  video.addEventListener('waiting', () => { if (!waitingSinceWall) waitingSinceWall = Date.now(); }, { passive: true });

  window.setInterval(() => {
    if (document.hidden || !recoveryApi) return;
    if (!playbackStarted) {
      checkBlackScreenAndRecover();
      return;
    }
    const now = Date.now();
    // Estimate real FPS only via getVideoPlaybackQuality delta when browser exposes it
    if (typeof video.getVideoPlaybackQuality === 'function') {
      try {
        const q = video.getVideoPlaybackQuality();
        if (q && Number.isFinite(q.totalVideoFrames)) {
          if (fpsLastWall > 0 && now - fpsLastWall >= 1500) {
            const dt = (now - fpsLastWall) / 1000;
            const df = q.totalVideoFrames - fpsLastFrames;
            if (df >= 0 && !video.paused && !video.seeking) {
              measuredFps = df / dt;
            }
          }
          fpsLastFrames = q.totalVideoFrames;
          fpsLastWall = now;
        }
      } catch {}
    }

    const frozenMs = video.paused || video.seeking || video.ended ? 0 : Math.max(0, now - lastProgressWall);
    const waitingMs = waitingSinceWall && !video.paused && !video.seeking ? Math.max(0, now - waitingSinceWall) : 0;
    const blackScreenMs = zeroVideoSinceWall && !video.paused && !video.seeking && !video.ended ? Math.max(0, now - zeroVideoSinceWall) : 0;
    if (checkBlackScreenAndRecover()) return;
    const state = recoveryApi.classifyPlaybackState({
      started: playbackStarted,
      paused: video.paused,
      ended: video.ended,
      seeking: video.seeking,
      readyState: video.readyState,
      frozenMs,
      waitingMs,
      stalledMs: waitingMs,
      blackScreenMs
    });

    if (state.severity === 'soft' && recoveryCountThisSource === 0) {
      recoveryCountThisSource += 1;
      const action = recoveryApi.chooseRecoveryAction({
        attemptsOnSource: 0,
        totalSwitches: totalAutoSwitches,
        isHls: Boolean(hls),
        hasAlternate: hasAlternateSources(),
        errorType: state.failure === 'buffering' ? 'buffering' : 'network'
      });
      if (action === 'hls-start-load' && hls) {
        showRecoveryNotice('Reconnecting stream…');
        try { hls.startLoad(currentPlayerPayload?.isMovie ? -1 : (Number(hls.liveSyncPosition) || -1)); } catch {}
        video.play().catch(() => {});
      } else if (action === 'soft-nudge') {
        showRecoveryNotice('Refreshing playback buffer…');
        video.play().catch(() => {});
      }
    } else if (state.severity === 'hard') {
      lastProgressWall = now;
      waitingSinceWall = 0;
      const savedPos = currentPlayerPayload?.isMovie ? (Number(video.currentTime) || 0) : 0;
      const action = recoveryApi.chooseRecoveryAction({
        attemptsOnSource: recoveryCountThisSource,
        totalSwitches: totalAutoSwitches,
        isHls: Boolean(hls),
        hasAlternate: currentPlayerPayload?.isMovie
          ? Boolean(Array.isArray(currentPlayerPayload.movieSources) && currentPlayerPayload.movieSources.length > 1)
          : hasAlternateSources(),
        blackScreen: state.status === 'black-screen',
        errorType: state.failure === 'frozen-video' ? 'media' : 'network'
      });
      recoveryCountThisSource += 1;
      if (action === 'hls-media-recover' && hls) {
        showRecoveryNotice('Recovering video decoder…');
        try { hls.recoverMediaError(); } catch {}
        video.play().catch(() => {});
      } else if (action === 'reload-same' && activeSourceIndex >= 0) {
        showRecoveryNotice(currentPlayerPayload?.isMovie ? 'Reloading stream at current position…' : 'Returning to live edge…');
        playSource(activeSourceIndex, { automatic: true, startTime: savedPos });
      } else if (action === 'switch-source') {
        totalAutoSwitches += 1;
        recoveryCountThisSource = 0;
        if (cooldownTracker && streams[activeSourceIndex]) {
          cooldownTracker.markUnreliable(streams[activeSourceIndex], state.failure || 'stalled');
        }
        if (currentPlayerPayload?.isMovie) {
          const currentIdx = Number.isInteger(Number(currentPlayerPayload.activeMovieSourceIndex))
            ? Number(currentPlayerPayload.activeMovieSourceIndex) : 0;
          attemptedMovieSourceIndexes.add(currentIdx);
          const nextIdx = pickNextMovieSourceIndex(currentPlayerPayload);
          if (nextIdx >= 0) {
            attemptedMovieSourceIndexes.add(nextIdx);
            automaticMovieRetry = true;
            requestMovieSource(nextIdx, savedPos);
          }
        } else {
          advanceToNextSource(state.failure || 'Stream remained frozen');
        }
      }
    }
    if (techInfoPanel && !techInfoPanel.hidden) updateTechInfoPanel();
  }, 1500);

  // ---- Optional Technical Info Panel (real measurements only) ----
  const techInfoBtn = document.getElementById('techInfoBtn');
  const techInfoPanel = document.getElementById('techInfoPanel');
  const techInfoGrid = document.getElementById('techInfoGrid');
  const techInfoEmpty = document.getElementById('techInfoEmpty');
  function updateTechInfoPanel() {
    if (!techInfoPanel || !techInfoGrid || !recoveryApi) return;
    const stats = recoveryApi.collectRealMediaStats({ video, hls, measuredFps });
    techInfoGrid.replaceChildren();
    if (!stats.length) {
      if (techInfoEmpty) techInfoEmpty.hidden = false;
      return;
    }
    if (techInfoEmpty) techInfoEmpty.hidden = true;
    for (const row of stats) {
      const dt = document.createElement('dt');
      dt.textContent = row.label;
      const dd = document.createElement('dd');
      dd.textContent = row.value;
      techInfoGrid.append(dt, dd);
    }
  }
  function toggleTechInfoPanel(force) {
    if (!techInfoPanel) return;
    const show = typeof force === 'boolean' ? force : techInfoPanel.hidden;
    techInfoPanel.hidden = !show;
    if (techInfoBtn) techInfoBtn.setAttribute('aria-pressed', String(show));
    if (show) updateTechInfoPanel();
  }
  techInfoBtn?.addEventListener('click', () => toggleTechInfoPanel());
  document.getElementById('techInfoClose')?.addEventListener('click', () => toggleTechInfoPanel(false));

  // ---- Universal Mini Player pop-out & control bridge ----
  const popMiniBtn = document.getElementById('popMiniBtn');
  if (popMiniBtn) {
    if (isMiniEmbed) popMiniBtn.hidden = true;
    popMiniBtn.addEventListener('click', () => {
      if (!currentPlayerPayload) return;
      const session = new URLSearchParams(location.search).get('session') || '';
      const payload = {
        sessionId: session,
        title: currentPlayerPayload.title || title?.textContent || 'Now Playing',
        subtitle: currentPlayerPayload.league || '',
        kind: currentPlayerPayload.isMovie ? 'movie' : 'sports',
        isLive: !currentPlayerPayload.isMovie,
        currentTime: Number(video.currentTime) || 0,
        streamPayload: currentPlayerPayload
      };
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'gs-open-mini-player', payload }, location.origin);
      }
    });
  }

  // Handle control commands from Universal Mini Player or Game Night progress save
  window.addEventListener('message', (event) => {
    if (event.origin !== location.origin || !event.data || typeof event.data !== 'object') return;
    const d = event.data;
    if (d.type === 'gs-mini-set-audio') {
      if (typeof d.muted === 'boolean') video.muted = d.muted;
      if (Number.isFinite(d.volume)) video.volume = Math.max(0, Math.min(1, d.volume));
    } else if (d.type === 'gs-mini-toggle-play') {
      if (video.paused) video.play().catch(() => {});
      else video.pause();
    } else if (d.type === 'gs-mini-pip') {
      void togglePictureInPicture();
    } else if (d.type === 'gs-mini-fullscreen') {
      fullscreenButton?.click();
    } else if (d.type === 'gs-save-progress-now' && currentPlayerPayload?.isMovie) {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({
          type: 'glass-scores-movie-progress',
          time: Number(video.currentTime) || 0,
          duration: Number(video.duration) || 0
        }, location.origin);
      }
    }
  });

  if (isMiniEmbed) {
    window.setInterval(() => {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({
          type: 'gs-mini-progress',
          currentTime: Number(video.currentTime) || 0,
          duration: Number(video.duration) || 0,
          playing: !video.paused && !video.ended
        }, location.origin);
      }
    }, 1500);
  }

  initializeAirPlay();
  window.addEventListener('scores-cast-api', initializeCast);
  if (window.__scoresCastAvailable && window.cast && window.cast.framework) initializeCast();
  window.streamPlayer.onFullscreenChange(setFullscreen);
  window.addEventListener('message', event => {
    if (event.origin !== location.origin || event.source !== window.parent || !currentPlayerPayload?.isMovie) return;
    if ((event.data?.type === 'glass-switch-ready' || event.data?.type === 'glass-switch-failed') && useManualSelection()) return;
    if (event.data?.type === 'glass-switch-ready' && event.data.payload?.isMovie) {
      const allowAlternate = !automaticMovieRetry;
      preparingTVSource = false;
      automaticMovieRetry = false;
      receivePayload(event.data.payload, true, allowAlternate);
    } else if (event.data?.type === 'glass-switch-failed') {
      if (preparingTVSource) {
        preparingTVSource = false;
        if (remoteMovie()) {
          showStatus('That source was unavailable. Select another one.', true);
          updateTVAudioAction();
        } else if (castContext?.getCurrentSession()) {
          if (triedOnTV.size < 3) startBestTVSource();
          else void castSelectedSource(false);
        } else if (!video.getAttribute('src')) playSource(0);
        return;
      }
      if (automaticMovieRetry) {
        automaticMovieRetry = false;
        if (advanceMovieSource('That source was unavailable')) return;
        playSource(0);
      }
      showStatus('Could not open that source. Try another one.', true);
    }
  });
  if (panel && window.attachCinemaControls) {
    try {
      cinema = window.attachCinemaControls({
        format:formatPlayerTime, sources:openSourceSheet, audio:openAudioSheet,
        reveal:showPlayerControls, hold:keepPlayerControlsVisible,
        state() {
          const tv = !!remoteMovie(), movie = currentPlayerPayload;
          const duration = tv ? remotePlayer.duration : video.duration;
          const source = movie?.movieSources?.[movie.activeMovieSourceIndex] || streams[Number(sourceSelect.value || 0)];
          return {
            time:Number(tv ? remotePlayer.currentTime : video.currentTime) || 0, duration, tv,
            canSeek:Number.isFinite(duration) && duration > 0 && (!tv || remotePlayer.canSeek),
            movie:!!movie?.isMovie, title:movie?.title || title.textContent,
            quality:source?.resolution || 'Auto',
            imdbId:movie?.imdbId || '',
            mediaType:movie?.mediaType || (movie?.isSeries ? 'series' : 'movie'),
            season:movie?.season,
            episode:movie?.episode,
            autoSubtitles:Boolean(movie?.autoSubtitles),
            sourceHint:source?.name || ''
          };
        },
        seek(seconds) {
          if (remoteMovie()) { remotePlayer.currentTime = seconds; remoteController.seek(); }
          else video.currentTime = seconds;
          updatePlayerControls();
        },
        pause() {
          if (!remoteMovie()) video.pause();
          else if (!remotePlayer.isPaused) remoteController.playOrPause();
        }
      });
    } catch (error) { console.warn('Player settings unavailable',error); }
  }
  window.streamPlayer.onLoad(receivePayload);
})();
