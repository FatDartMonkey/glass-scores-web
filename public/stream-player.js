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
  const airPlaySupported = typeof video.webkitShowPlaybackTargetPicker === 'function';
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
  const MAX_PLAYBACK_RECOVERIES = 2;
  const SOURCE_STARTUP_TIMEOUT_MS = 45000;
  const SOURCE_STALL_TIMEOUT_MS = 32000;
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

  const statusTextEl = document.getElementById('playerStatusText');
  const statusSwitchSourceBtn = document.getElementById('statusSwitchSource');
  function hasAlternateSources() {
    const movieSources = currentPlayerPayload && Array.isArray(currentPlayerPayload.movieSources)
      ? currentPlayerPayload.movieSources
      : [];
    return movieSources.length > 1 || streams.length > 1;
  }
  function showStatus(message, offerSourceSwitch = null) {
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

    // HLS fatal-error recovery notices can outlive the actual interruption:
    // a live feed may resume from its buffer without firing another "playing"
    // event. Clear those notices as soon as the media clock/buffer recovers.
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
        showStatus(message);
      }
    }, 1400);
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
    if (nextIndex < 0) {
      const msg = hasAlternateSources()
        ? 'This source did not start. Tap Switch source to try another one.'
        : 'This stream did not start. Try another source or go back to retry.';
      showStatus(msg, hasAlternateSources());
      console.warn('[stream-player] All unique sources were tried.', { attempted: Array.from(attemptedSourceIndexes), reason });
      return false;
    }
    const nextSource = streams[nextIndex];
    showStatus((reason || 'The stream did not start') + '. Switching to ' + (nextSource.name || ('Stream ' + (nextIndex + 1))) + '…');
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
    showStatus(reason === 'media'
      ? 'Recovering the video decoder…'
      : `The stream stalled. Reconnecting video segments (${attempt}/${MAX_PLAYBACK_RECOVERIES})…`);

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
  // Inspect the audio tracks before selecting a language.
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
  let preferredLanguage = 'eng';
  const isEnglishPref = () => /^(?:en|eng)(?:-|$)/i.test(String(preferredLanguage || ''));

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
  function actualHeight(info) {
    // Account for letterboxed widescreen encodes (e.g. 3840 × 1600).
    return Math.max(Number(info.height) || 0, Math.round((Number(info.width) || 0) * 9 / 16));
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
          signal:AbortSignal.timeout(Math.min(18000, Math.max(timeoutMs, 8000)))
        });
        if (!response.ok) throw Error('HTTP ' + response.status);
        path = (await response.json()).url;
      }
      if (!relayPath.test(path)) throw Error('Missing signed movie');
      item.originalPath = path;
      const res = await fetch(path + '?inspect=1', {
        cache:'no-store', credentials:'same-origin', redirect:'error', signal:AbortSignal.timeout(timeoutMs)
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

  // A playing video can have no decodable audio. Don't interrupt a stream that
  // is already decoding sound or override a mute or manual track choice.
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
    if (!movie?.isMovie || !isEnglishPref() || movie.audioIndex != null) return;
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
  // Ensure local movie/show playback starts in English when the file offers
  // a playable English track or a compatible English source exists.
  // For multi-audio selectable files, also force rewrite if Track 0 is not
  // main English (Chrome/Edge often play Track 0 even when FlagDefault is set
  // on another track). Fails open immediately if inspection is unavailable.
  async function ensureEnglishAudio(movie, initialIndex, allowAlternateSource = true) {
    const id = ++localCheck;
    const stillActive = () => id === localCheck && movie === currentPlayerPayload &&
      !audioSheet?.open && !sourceSheetEl?.open;
    const currentIdx = movie.activeMovieSourceIndex;
    showStatus('Checking audio language…', false);
    let info;
    try {
      info = await sourceInfo(movie, currentIdx, 4500);
    } catch {
      if (stillActive()) playSource(initialIndex);
      return;
    }
    if (!stillActive()) return;
    const active = defaultAudio(info);
    const activeTrack = info.tracks[active];
    const firstTrack = info.tracks[0];
    const multiSelectable = info.tracks.length > 1 && info.selectable;
    const engTrack = multiSelectable ? localEnglishCandidate(info) : -1;
    const firstIsMainEnglish = isEnglishTrack(firstTrack) && !isSecondaryEnglishTrack(firstTrack);
    const activeIsMainEnglish = isEnglishTrack(activeTrack) && !isSecondaryEnglishTrack(activeTrack);
    const singleOk = info.tracks.length === 1 && !isForeignTrack(activeTrack);
    if (singleOk || (isEnglishTrack(activeTrack) && (!multiSelectable || (firstIsMainEnglish && activeIsMainEnglish) || engTrack < 0 || (isSecondaryEnglishTrack(info.tracks[engTrack]) && activeIsMainEnglish)))) {
      playSource(initialIndex);
      return;
    }
    if (info.selectable) {
      const targetTrack = engTrack >= 0 ? engTrack : localEnglishCandidate(info);
      if (targetTrack >= 0) {
        const next = trackPayload(movie, currentIdx, targetTrack);
        next.localAudio = true;
        receivePayload(next, true);
        cinema?.toast('Playing in English');
        return;
      }
    }
    if (allowAlternateSource && isForeignTrack(activeTrack)) {
      const alternates = movie.movieSources
        .map((item, index) => ({
          index,
          rank: streamQualityRank(item),
          langRank: typeof item.langRank === 'number' ? item.langRank : 2
        }))
        .filter(row => row.index !== currentIdx && row.langRank > 0)
        .sort((a, b) => b.rank - a.rank || b.langRank - a.langRank)
        .slice(0, 4);
      const started = Date.now();
      for (const alt of alternates) {
        if (!stillActive() || Date.now() - started > 15000) break;
        showStatus('Finding English audio · Source ' + (alt.index + 1), false);
        let altInfo;
        try {
          altInfo = await sourceInfo(movie, alt.index, 6000);
        } catch (err) {
          if (/HTTP 429/.test(String(err?.message || ''))) break;
          continue;
        }
        if (!stillActive()) return;
        if (!/^(avc[13]|V_MPEG4\/ISO\/AVC|V_VP[89]|av01|V_AV1)$/.test(altInfo.video)) continue;
        const altEngTrack = localEnglishCandidate(altInfo);
        if (altEngTrack >= 0) {
          const next = trackPayload(movie, alt.index, altEngTrack);
          next.localAudio = true;
          receivePayload(next, true);
          cinema?.toast('Playing in English');
          return;
        }
      }
    }
    if (stillActive()) playSource(initialIndex);
  }
  function localValid(movie, id) {
    return id === localCheck && movie === currentPlayerPayload && !!video.getAttribute('src') &&
      !video.ended;
  }
  function applyLocalAudio(movie, index, audio) {
    const next = trackPayload(movie,index,audio);
    next.localAudio = true;
    receivePayload(next, true);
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
    const index = movie.activeMovieSourceIndex;
    try {
      if (!signedMovie(movie)) throw Error('Direct source');
      const info = await sourceInfo(movie,index);
      if (movie !== currentPlayerPayload || !audioSheet.open) return;
      const active = movie.audioIndex ?? defaultAudio(info);
      audioSummary.textContent = info.container.toUpperCase() + ' · ' + info.tracks.length +
        (info.tracks.length === 1 ? ' audio track' : ' audio tracks');
      if (!info.selectable && info.tracks.length > 1)
        audioSummary.textContent += ' This file cannot switch tracks through the relay.';
      info.tracks.forEach((track,i) => {
        row(trackTitle(track,i), active === i, info.selectable, () => {
          if (movie !== currentPlayerPayload) return;
          preferredLanguage = track.language && track.language !== 'und' ? track.language : '';
          const next = trackPayload(movie,index,i);
          next.localAudio = true;
          receivePayload(next, true);
        });
      });
    } catch {
      if (movie !== currentPlayerPayload || !audioSheet.open) return;
      const native = Array.from(video.audioTracks || []);
      audioSummary.textContent = native.length ? 'Device audio tracks' :
        'Tracks could not be read for this source. Try another source.';
      native.forEach((t,i) => row(t.label || t.language || 'Track ' + (i+1), t.enabled, true,
        () => native.forEach(x => { x.enabled = x === t; })));
    }
    if (localAudioHelp && signedMovie(movie)) {
      row('No sound? Find compatible audio',false,true,()=>findLocalAudio(movie));
    }
  }
  audioButton?.addEventListener('click',openAudioSheet);
  document.getElementById('closeAudio')?.addEventListener('click',() => audioSheet?.close());
  audioSheet?.addEventListener('close',showPlayerControls);
  audioSheet?.addEventListener('click',event => { if (event.target === audioSheet) audioSheet.close(); });

  // The shared player must know what it is playing before joining a TV.
  const canCastSports = () => !!currentPlayerPayload &&
    !currentPlayerPayload.isMovie && !currentPlayerPayload.isSeries;
  let sportsCastStarted = false;
  function configurePlayback() {
    const enabled = canCastSports();
    video.disableRemotePlayback = !enabled;
    video.setAttribute('x-webkit-airplay', enabled ? 'allow' : 'deny');
    video.setAttribute('airplay', enabled ? 'allow' : 'deny');
    for (const id of ['castLauncher', 'castButtonOverlay']) {
      const element = document.getElementById(id);
      if (element) element.hidden = !enabled;
    }
    if (!enabled) {
      remotePlayPause.hidden = castStop.hidden = true;
      return;
    }
    if (sportsCastStarted) {
      updateCastControls();
      return;
    }
    sportsCastStarted = true;
    if (window.cast?.framework) {
      initializeCast();
      return;
    }
    // Older cached player pages may already include the sender script.
    if (document.querySelector('script[src*="cast_sender.js"]')) {
      window.addEventListener('scores-cast-api', initializeCast);
      return;
    }
    window.__onGCastApiAvailable = available => { if (available) initializeCast(); };
    const sdk = document.createElement('script');
    sdk.src = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';
    document.head.append(sdk);
  }

  function updateCastControls() {
    if (!canCastSports()) return;
    const connected = !!(castContext && castContext.getCurrentSession());
    remotePlayPause.hidden = !connected; castStop.hidden = !connected;
    if (castButton) {
      castButton.textContent = connected ? 'Casting' : 'Cast to TV';
      castButton.setAttribute('aria-label', connected ? 'Casting to TV' : 'Cast to Chromecast');
      castButton.setAttribute('aria-pressed', connected ? 'true' : 'false');
    }
    updateVolumeControls();
    updatePlayerControls();
    if (connected && remotePlayer) remotePlayPause.textContent = remotePlayer.isPaused ? 'Play on TV' : 'Pause TV';
  }
  async function openCastPicker() {
    if (!canCastSports()) return;
    // Use the exact Google Cast Web Sender session flow used by the working
    // launcher in the player header. Keep requestSession in the original tap
    // call stack; Android browsers require a live user gesture.
    initializeCast();

    if (window.cast && window.cast.framework && castContext) {
      try {
        await castContext.requestSession();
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
    if (!canCastSports() || !window.cast || !window.cast.framework || castContext) return;
    try {
      castContext = cast.framework.CastContext.getInstance();
      castContext.setOptions({
        receiverApplicationId: chrome.cast.media.DEFAULT_MEDIA_RECEIVER_APP_ID,
        autoJoinPolicy: chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED
      });
      remotePlayer = new cast.framework.RemotePlayer();
      remoteController = new cast.framework.RemotePlayerController(remotePlayer);
      remoteController.addEventListener(cast.framework.RemotePlayerEventType.ANY_CHANGE, updateCastControls);
      castContext.addEventListener(cast.framework.CastContextEventType.CAST_STATE_CHANGED, updateCastControls);
      castContext.addEventListener(cast.framework.CastContextEventType.SESSION_STATE_CHANGED, (event) => {
        updateCastControls();
        const state = event && event.sessionState;
        if (state === cast.framework.SessionState.SESSION_STARTED || state === cast.framework.SessionState.SESSION_RESUMED) {
          if (canCastSports() && streams.length) castSelectedSource();
        }
      });
      updateCastControls();
    } catch (error) { console.warn('Google Cast could not initialize:', error); }
  }
  function requestMovieSource(index, time) {
    window.parent.postMessage({
      type: 'glass-scores-movie-select-source', index, startTime: Number(time) || 0
    }, location.origin);
  }

  async function castSelectedSource() {
    if (!canCastSports()) return;
    if (!castContext || !castContext.getCurrentSession()) {
      showStatus('Choose a Chromecast or Google TV device using the Cast icon.');
      return;
    }
    if (castLoadInProgress) return;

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
    castLoadInProgress = true;
    let phonePlaybackStopped = false;
    const session = castContext.getCurrentSession();
    const payload = currentPlayerPayload;
    try {
      // The player begins local playback as soon as the stream window opens.
      // Some providers allow only one active device/session, so release the
      // phone's HLS/DASH connection before the relay requests the same source.
      showStatus('Switching playback from this phone to Chromecast…');
      stopPlayback();
      phonePlaybackStopped = true;
      await new Promise(resolve => window.setTimeout(resolve, 1200));

      if (payload !== currentPlayerPayload) return;
      let mediaUrl = resolvedSourceUrl;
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

      if (payload !== currentPlayerPayload) return;
      const mediaInfo = new chrome.cast.media.MediaInfo(mediaUrl, contentType);
      const sourceStreamType = String(source.streamType || '').toUpperCase();
      const isVod = source.isLive === false || source.live === false || sourceStreamType === 'BUFFERED';
      mediaInfo.streamType = isVod
        ? chrome.cast.media.StreamType.BUFFERED
        : chrome.cast.media.StreamType.LIVE;
      const metadata = new chrome.cast.media.GenericMediaMetadata();
      metadata.title = currentPlayerPayload?.title || title.textContent || 'Glass Streams';
      metadata.subtitle = source.name || 'Sports stream';
      mediaInfo.metadata = metadata;

      const request = new chrome.cast.media.LoadRequest(mediaInfo);
      request.autoplay = true;
      if (savedResumeTime > 0) request.currentTime = savedResumeTime;
      const castResult = await session.loadMedia(request);
      if (payload !== currentPlayerPayload) return;
      if (typeof castResult === 'string' && castResult) throw Error(castResult);
      stopPlayback();
      showStatus('Chromecast accepted the stream request. Waiting for the TV to start playback…', hasAlternateSources());
      updateCastControls();
      console.info('Scores and Streams Cast load accepted:', {
        mediaSessionId: castResult && castResult.mediaSessionId,
        playerState: castResult && castResult.playerState,
        contentType,
        mediaUrlIsDirect: !mediaUrl.includes('/api/cast/relay/')
      });
    } catch (error) {
      if (payload !== currentPlayerPayload) return;
      const detail = String(error?.description || error?.message || error?.code || error || 'Unknown Cast error');
      if (phonePlaybackStopped) playSource(selectedIndex);
      showStatus('Chromecast could not load this stream: ' + detail +
        (phonePlaybackStopped ? '. Restarting local playback…' : '.'), hasAlternateSources());
    } finally {
      castLoadInProgress = false;
    }
  }
  remotePlayPause.addEventListener('click', () => { if (canCastSports() && remoteController) remoteController.playOrPause(); });
  castStop.addEventListener('click', () => { if (canCastSports() && castContext) castContext.endCurrentSession(true); updateCastControls(); });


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

    showStatus(`Connecting to ${source.name || 'selected stream'}… Buffering before fallback…`);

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
        showStatus('DASH playback is unavailable in this player. Trying the next source…');
        advanceToNextSource('DASH playback library is unavailable');
        return;
      }
      if (hasHeaders) {
        showStatus('This DASH source requires headers the player cannot attach. Trying the next source…');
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
            showStatus('DASH reported a playback issue. Holding this source while it buffers…');
          });
        }
        if (events.STREAM_INITIALIZED) {
          instance.on(events.STREAM_INITIALIZED, () => {
            if (dash !== instance) return;
            showStatus('DASH stream connected. Starting playback…');
            video.play().catch(() => {});
          });
        }
        instance.initialize(video, source.url, true);
      } catch (error) {
        dash = null;
        showStatus('Could not start this DASH stream. Trying the next source…');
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
      canCastSports() && airPlaySupported &&
      source.castSourceId &&
      video.canPlayType('application/vnd.apple.mpegurl')
    ) {
      showStatus('Preparing secure native HLS playback for AirPlay…');
      prepareAirPlaySession(source).then((relayUrl) => {
        if (streams[index] !== source) return;
        video.onerror = () => {
          if (streams[index] !== source) return;
          showStatus('Safari could not load the secure HLS stream. Try another stream source.');
        };
        video.onloadedmetadata = () => {
          if (streams[index] !== source) return;
          video.onloadedmetadata = null;
          showStatus('Native HLS connected. Starting playback…');
          video.play().catch(() => {
            showStatus('Native HLS is ready. Press Play, then tap AirPlay to send video to your television.');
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
              showStatus('A stream segment is delayed. HLS is retrying…');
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
          showStatus('Playlist loaded. Waiting for video segments…');
          // Arm before calling play(): the play() promise may remain pending
          // indefinitely while the browser is stuck waiting for the first frame.
          armPlaybackStartupWatchdog(instance);
          video.play().catch((error) => {
            if (hls !== instance) return;
            if (error && error.name === 'NotAllowedError') {
              window.clearTimeout(playbackStartupTimer);
              playbackStartupTimer = null;
              showStatus('Stream is ready. Press Play to begin playback.');
              console.info('[stream-player] Browser requires a manual Play action:', String(error.message || error));
              return;
            }
            showStatus('The playlist loaded, but playback has not started yet. Checking the stream connection…');
          });
        });

        instance.attachMedia(video);
        return;
      }

      if (!hasHeaders &&
          video.canPlayType('application/vnd.apple.mpegurl')) {
        video.dataset.errorMessage = 'The browser could not play this HLS source.';

        video.onloadedmetadata = () => {
          showStatus('HLS stream connected. Press Play if needed.');
          video.play().catch(() => {});
        };

        video.src = source.url;
        video.load();
        return;
      }

      showStatus('This HLS source is not supported by the current player. Trying the next source…');
      advanceToNextSource(hasHeaders
        ? 'The native HLS player cannot attach this source request headers'
        : 'HLS playback is not supported by this browser');
      return;
    }

    // Direct MP4, WebM, OGG and unknown HTTP/HTTPS media URLs.
    // Chromium will inspect the actual response content type.
    if (hasHeaders) {
      showStatus('This source requires request headers the native player cannot attach. Trying the next source…');
      advanceToNextSource('The browser cannot attach this source request headers');
      return;
    }

    video.dataset.errorMessage =
      'Chromium could not play this direct media URL. It may be expired, unsupported, or a webpage rather than a video stream.';

    let didSeekStart = false;
    video.onloadedmetadata = () => {
      const startAt = Number(currentPlayerPayload && currentPlayerPayload.startTime) || 0;
      if (!didSeekStart && currentPlayerPayload && currentPlayerPayload.isMovie && startAt > 0 && Number.isFinite(video.duration) && startAt < video.duration) {
        didSeekStart = true;
        try { video.currentTime = startAt; } catch (_) {}
      }
      showStatus(currentPlayerPayload && currentPlayerPayload.isSeries ? 'Starting episode…' : (currentPlayerPayload && currentPlayerPayload.isMovie ? 'Starting movie…' : 'Direct media source loaded. Starting playback…'));

      video.play().catch(() => {
        showStatus('The source loaded. Press Play to start playback.');
      });
    };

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
    showStatus('Loading ' + (currentPlayerPayload.nextEpisode.label || 'next episode') + '…', false);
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

  function receivePayload(payload, switchingSource = false) {
    if (!payload || !Array.isArray(payload.streams)) {
      showStatus('The player did not receive a valid stream list.');
      return;
    }

    localCheck++;
    if (localAudioHelp) localAudioHelp.hidden = true;
    if (audioSheet?.open) audioSheet.close();
    if (audioButton) audioButton.hidden = !payload.isMovie;
    currentPlayerPayload = payload;
    nextEpDismissed = false;
    nextEpTriggered = false;
    hideNextEpisodeCard(false);
    title.textContent = payload.title || (payload.isSeries ? 'Show' : (payload.isMovie ? 'Movie' : 'Live game'));

    const isMovie = payload.isMovie === true;
    const isSeries = payload.isSeries === true;
    configurePlayback();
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

    streams = sortStreamsByQuality(payload.streams);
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
      showStatus('No playable stream sources were supplied for this game. Return to Scores and try again later.');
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
        : 'Selecting source';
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
          movieSources.forEach((src, idx) => {
            const measured = src.inspected?.tracks.map(t => t.codec + (t.channels ? ' ' + t.channels + 'ch' : '')).join(', ');
            const row = document.createElement('button');
            row.type = 'button';
            row.className = 'source-row' + (idx === activeMovieIdx ? ' is-active' : '');
            const qual = document.createElement('strong');
            qual.textContent = src.resolution || 'HD';
            const nameEl = document.createElement('small');
            nameEl.textContent = measured
              ? src.inspected.video + ' · ' + measured
              : (src.name || `Source ${idx + 1}`);
            const action = document.createElement('span');
            action.className = 'source-action';
            action.textContent = idx === activeMovieIdx ? 'Playing' : 'Switch';
            row.append(qual, nameEl, action);
            row.addEventListener('click', () => {
              if (sourceSheet?.open) sourceSheet.close();
              if (idx === activeMovieIdx) return;
              showStatus('Switching movie source…', false);
              requestMovieSource(idx, video.getAttribute('src') ? video.currentTime : currentPlayerPayload.startTime);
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
    if (isMovie && isEnglishPref() && !payload.localAudio && payload.audioIndex == null && signedMovie(payload)) {
      void ensureEnglishAudio(payload, initial, !switchingSource);
    } else playSource(initial);
  }

  sourceSelect.addEventListener('change', () => {
    const index = Number(sourceSelect.value);
    if (!Number.isInteger(index)) return;
    if (typeof window.__nuvioSyncSourceUi === 'function') window.__nuvioSyncSourceUi(index);
    attemptedSourceIndexes.clear();
    if (canCastSports() && castContext?.getCurrentSession()) castSelectedSource(); else playSource(index);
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
    const { muted, volume } = video;
    if (volumeControl) {
      volumeControl.value = muted ? '0' : String(volume);
      volumeControl.setAttribute('aria-label', 'Volume');
    }
    if (muteButton) {
      muteButton.dataset.state = muted || !volume ? 'muted' : (volume < 0.5 ? 'low' : 'high');
      const title = muted || !volume ? 'Unmute' : 'Mute';
      muteButton.setAttribute('aria-label', title);
      muteButton.title = title;
    }
  }

  if (volumeControl) volumeControl.addEventListener('input', () => {
    const nextVolume = Math.max(0, Math.min(1, Number(volumeControl.value)));
    video.volume = nextVolume;
    video.muted = nextVolume === 0;
    updateVolumeControls();
  });
  if (muteButton) muteButton.addEventListener('click', () => {
    video.muted = video.volume > 0 && !video.muted;
    if (!video.muted && video.volume === 0) video.volume = 0.5;
    updateVolumeControls();
  });
  video.addEventListener('volumechange', updateVolumeControls);
  updateVolumeControls();

  function updatePlayerControls() {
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
    if (video.paused) video.play().catch(() => showStatus('Tap Play to start this stream.'));
    else video.pause();
    updatePlayerControls();
  });
  if (seekControl) {
    seekControl.addEventListener('input', () => { seekingFromControl = true; });
    seekControl.addEventListener('change', () => {
      const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
      if (duration) video.currentTime = duration * Number(seekControl.value) / 1000;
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
    scheduleBufferStatus(playbackStarted
      ? 'Buffering live stream… Holding this source while it recovers.'
      : 'Waiting for the first video segments… Buffering before trying another source.');
    const generation = playbackGeneration;
    if (playbackStarted) armSourceStallWatchdog(activeSourceIndex, generation, SOURCE_STALL_TIMEOUT_MS);
    if (hls && !playbackRetryTimer) {
      armPlaybackStallWatchdog(hls, playbackStarted ? 10000 : 25000);
    }
  });
  video.addEventListener('stalled', () => {
    if (video.paused || video.ended) return;
    // "stalled" reports a delayed network read, not necessarily a frozen picture.
    // Wait for the readyState check before displaying a warning.
    scheduleBufferStatus('The stream connection paused. Holding the screen while the feed recovers…');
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
    }
  });

  window.streamPlayer.onFullscreenChange(setFullscreen);
  window.addEventListener('message', event => {
    if (event.origin !== location.origin || event.source !== window.parent || !currentPlayerPayload?.isMovie) return;
    if (event.data?.type === 'glass-switch-ready' && event.data.payload?.isMovie) {
      receivePayload(event.data.payload, true);
    } else if (event.data?.type === 'glass-switch-failed') {
      showStatus('Could not open that source. Try another one.', true);
    }
  });
  if (panel && window.attachCinemaControls) {
    try {
      cinema = window.attachCinemaControls({
        format:formatPlayerTime, sources:openSourceSheet, audio:openAudioSheet,
        reveal:showPlayerControls, hold:keepPlayerControlsVisible,
        state() {
          const movie = currentPlayerPayload;
          const duration = video.duration;
          const source = movie?.movieSources?.[movie.activeMovieSourceIndex] || streams[Number(sourceSelect.value || 0)];
          return {
            time:Number(video.currentTime) || 0, duration, tv:false,
            canSeek:Number.isFinite(duration) && duration > 0,
            movie:!!movie?.isMovie, title:movie?.title || title.textContent,
            quality:source?.resolution || 'Auto'
          };
        },
        seek(seconds) {
          video.currentTime = seconds;
          updatePlayerControls();
        },
        pause() {
          video.pause();
        }
      });
    } catch (error) { console.warn('Player settings unavailable',error); }
  }
  window.streamPlayer.onLoad(receivePayload);
})();
