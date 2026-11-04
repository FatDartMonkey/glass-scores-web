'use strict';

(() => {
  const video = document.getElementById('playerVideo');
  const status = document.getElementById('playerStatus');
  const title = document.getElementById('gameTitle');
  const sourceSelect = document.getElementById('sourceSelect');
  let streams = [];
  let hls = null;
  let dash = null;
  let castContext = null;
  let remotePlayer = null;
  let remoteController = null;
  let castLoadInProgress = false;
  let airPlaySupported = typeof video.webkitShowPlaybackTargetPicker === 'function';
  let airPlayAvailable = false;
  let airPlaySwitching = false;
  const airPlayButton = document.getElementById('airPlayButton');
  const remotePlayPause = document.getElementById('remotePlayPause');
  const castStop = document.getElementById('castStop');
  function showStatus(message) {
    status.textContent = message;
    status.hidden = false;
  }

  function hideStatus() {
    status.hidden = true;
  }

  function stopPlayback() {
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

  function isHlsSource(source) {
    if (!source || !source.url) return false;
    return String(source.type || '').toLowerCase() === 'hls' ||
      /\.m3u8(?:$|[?#])/i.test(source.url) ||
      /mpegurl|x-mpegurl/i.test(source.mimeType || '');
  }

  function selectedStream() {
    return streams[Number(sourceSelect.value || 0)] || null;
  }

  function updateAirPlayControls() {
    if (!airPlayButton) return;
    const source = selectedStream();
    const eligible = airPlaySupported && airPlayAvailable &&
      isHlsSource(source) && !!source.castSourceId;
    const sessionReady = !!(source && source.airPlayRelayUrl &&
      source.airPlayRelayExpiresAt > Date.now() + 60000);
    if (source && source.airPlayRelayUrl && !sessionReady) {
      delete source.airPlayRelayUrl;
      delete source.airPlayRelayExpiresAt;
    }
    airPlayButton.hidden = !eligible;
    airPlayButton.disabled = !eligible || !!(source && source._airPlaySessionPromise);
    airPlayButton.textContent = video.webkitCurrentPlaybackTargetIsWireless ? 'AirPlay Connected' : 'AirPlay';
    airPlayButton.title = source && source._airPlaySessionPromise
      ? 'Preparing secure AirPlay stream…'
      : (source && source.airPlayRelayError
        ? 'Tap to retry secure AirPlay setup'
        : 'Play this stream on an AirPlay device');
    if (eligible && !source.airPlayRelayUrl && !source._airPlaySessionPromise && !source.airPlayRelayError) {
      prepareAirPlaySession(source).catch((error) => {
        console.warn('AirPlay relay preparation failed:', error);
        showStatus('AirPlay could not prepare this stream: ' + String(error && error.message || error));
      });
    }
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
      updateAirPlayControls();
    }
  }

  function activateAirPlayRelay(source) {
    if (!source || !source.airPlayRelayUrl || airPlaySwitching) return;
    const relayUrl = source.airPlayRelayUrl;
    if (video.currentSrc === relayUrl || video.src === relayUrl) return;

    airPlaySwitching = true;
    showStatus('Preparing native Safari video for AirPlay…');

    // AirPlay must be offered while Safari owns a native HLS media pipeline.
    // HLS.js uses Media Source Extensions, which can expose an audio-only route.
    if (hls) {
      const activeHls = hls;
      hls = null;
      try { activeHls.destroy(); } catch (_) {}
    }
    if (dash) {
      try { dash.reset(); } catch (_) {}
      dash = null;
    }
    try { video.pause(); } catch (_) {}
    video.onloadedmetadata = () => {
      video.onloadedmetadata = null;
      airPlaySwitching = false;
      video.play().then(() => {
        showStatus('Native HLS is ready. Tap AirPlay again to choose your television.');
      }).catch((error) => {
        showStatus('Native HLS is loaded. Press Play, then tap AirPlay to choose your television.');
        console.warn('Native HLS playback could not start automatically:', error);
      });
    };
    video.onerror = () => {
      airPlaySwitching = false;
      showStatus('Safari could not load the secure HLS stream. Try another stream source.');
    };
    video.src = relayUrl;
    video.load();
  }

  function initializeAirPlay() {
    airPlaySupported = !!(video && typeof video.webkitShowPlaybackTargetPicker === 'function');
    if (!airPlaySupported || !airPlayButton) return;

    video.setAttribute('x-webkit-airplay', 'allow');
    video.setAttribute('airplay', 'allow');
    video.addEventListener('webkitplaybacktargetavailabilitychanged', (event) => {
      airPlayAvailable = event && event.availability === 'available';
      updateAirPlayControls();
    });
    video.addEventListener('webkitcurrentplaybacktargetiswirelesschanged', () => {
      const wireless = !!video.webkitCurrentPlaybackTargetIsWireless;
      if (wireless) {
        showStatus('AirPlay video connection selected. Waiting for the television to begin playback…');
      } else if (selectedStream() && selectedStream().airPlayRelayUrl) {
        showStatus('AirPlay disconnected. Playback is available on this device.');
      }
      updateAirPlayControls();
    });
    airPlayButton.addEventListener('click', () => {
      const source = selectedStream();
      if (!source) {
        showStatus('Select an HLS stream before using AirPlay.');
        return;
      }
      if (!source.airPlayRelayUrl) {
        delete source.airPlayRelayError;
        showStatus('Preparing a secure AirPlay connection…');
        prepareAirPlaySession(source).then(() => {
          showStatus('Secure AirPlay stream prepared. Tap AirPlay again to continue.');
        }).catch((error) => {
          showStatus('AirPlay setup failed: ' + String(error && error.message || error));
        });
        return;
      }

      const relayUrl = source.airPlayRelayUrl;
      const nativeHlsReady = video.src === relayUrl &&
        video.readyState >= HTMLMediaElement.HAVE_METADATA;

      // First tap replaces HLS.js/MSE with Safari's native HLS pipeline.
      // The next explicit tap opens the AirPlay picker while the native video
      // is active; calling the picker against the old MSE pipeline can expose
      // an audio-only route on some iPadOS versions.
      if (!nativeHlsReady) {
        if (video.src === relayUrl || video.currentSrc === relayUrl) {
          showStatus('The secure native HLS video is still loading. Try AirPlay again once playback begins.');
        } else {
          activateAirPlayRelay(source);
        }
        return;
      }

      if (airPlaySwitching) {
        showStatus('Safari is still preparing the native HLS video. Try AirPlay again in a moment.');
        return;
      }

      try {
        // Keep this synchronous inside the second user tap for WebKit gesture policy.
        video.webkitShowPlaybackTargetPicker();
      } catch (error) {
        showStatus('Safari could not open the AirPlay picker: ' + String(error && error.message || error));
      }
    });
    updateAirPlayControls();
  }

  function setFullscreen(value) {
    document.body.classList.toggle('fullscreen', !!value);
  }
  function updateCastControls() {
    const connected = !!(castContext && castContext.getCurrentSession());
    remotePlayPause.hidden = !connected; castStop.hidden = !connected;
    if (connected && remotePlayer) remotePlayPause.textContent = remotePlayer.isPaused ? 'Play on TV' : 'Pause TV';
  }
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
      castContext.addEventListener(cast.framework.CastContextEventType.CAST_STATE_CHANGED, updateCastControls);
      castContext.addEventListener(cast.framework.CastContextEventType.SESSION_STATE_CHANGED, (event) => {
        updateCastControls();
        const state = event && event.sessionState;
        if (state === cast.framework.SessionState.SESSION_STARTED || state === cast.framework.SessionState.SESSION_RESUMED) {
          castSelectedSource();
        }
      });
      updateCastControls();
    } catch (error) { console.warn('Google Cast could not initialize:', error); }
  }
  async function castSelectedSource() {
    if (!castContext || !castContext.getCurrentSession()) {
      showStatus('Choose a Chromecast or Google TV device using the Cast icon.');
      return;
    }
    if (castLoadInProgress) return;

    const selectedIndex = Number(sourceSelect.value || 0);
    const source = streams[selectedIndex];
    if (!source || !source.url) {
      showStatus('Select a valid stream before casting.');
      return;
    }
    if (!/^https?:\/\//i.test(source.url)) {
      showStatus('This source does not have a web media URL and cannot be cast.');
      return;
    }

    const type = String(source.type || '').toLowerCase();
    const isDash = type === 'dash' || /\.mpd(?:$|[?#])/i.test(source.url);
    const isHls = type === 'hls' || /\.m3u8(?:$|[?#])/i.test(source.url) ||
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

    castLoadInProgress = true;
    let phonePlaybackStopped = false;
    try {
      // The player begins local playback as soon as the stream window opens.
      // Some providers allow only one active device/session, so release the
      // phone's HLS/DASH connection before the relay requests the same source.
      showStatus('Switching playback from this phone to Chromecast…');
      stopPlayback();
      phonePlaybackStopped = true;
      await new Promise(resolve => window.setTimeout(resolve, 1200));

      let mediaUrl = source.url;
      if (source.castSourceId) {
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
      metadata.title = title.textContent || 'Scores and Streams';
      metadata.subtitle = source.name || 'Sports stream';
      mediaInfo.metadata = metadata;

      const request = new chrome.cast.media.LoadRequest(mediaInfo);
      request.autoplay = true;
      const castResult = await castContext.getCurrentSession().loadMedia(request);
      stopPlayback();
      showStatus('Chromecast accepted the stream request. Waiting for the TV to start playback…');
      updateCastControls();
      console.info('Scores and Streams Cast load accepted:', {
        mediaSessionId: castResult && castResult.mediaSessionId,
        playerState: castResult && castResult.playerState,
        mediaUrlIsRelay: mediaUrl.includes('/api/cast/relay/')
      });
    } catch (error) {
      console.error('Cast media load failed:', error);
      const message = 'Chromecast could not load this stream: ' +
        String(error && (error.description || error.message || error.code) || error || 'Unknown Cast error') +
        '.';
      if (phonePlaybackStopped) {
        // Restore the phone player if TV handoff fails.
        playSource(selectedIndex);
        showStatus(message + ' Restarting playback on this phone…');
      } else {
        showStatus(message);
      }
    } finally {
      castLoadInProgress = false;
    }
  }
  remotePlayPause.addEventListener('click', () => { if (remoteController) remoteController.playOrPause(); });
  castStop.addEventListener('click', () => { if (castContext) castContext.endCurrentSession(true); updateCastControls(); });


  /* GLASS_SCORES_HIGHEST_QUALITY_AUTOPLAY */

  function streamQualityRank(stream) {
    const metadata = [
      stream && stream.resolution,
      stream && stream.quality,
      stream && stream.videoQuality,
      stream && stream.height,
      stream && stream.videoHeight,
      stream && stream.name,
      stream && stream.title,
      stream && stream.description,
      stream && stream.url
    ].filter(value => value !== undefined && value !== null)
     .join(' ')
     .toLowerCase();

    let rank = 0;

    const dimensions = metadata.match(
      /\b\d{3,4}\s*[x×]\s*(\d{3,4})\b/
    );

    if (dimensions) {
      rank = Math.max(rank, Number(dimensions[1]));
      rank = Math.max(rank, Number(dimensions[2]));
    }

    const matches = metadata.match(
      /\b(?:2160|1440|1080|960|900|864|720|576|540|480|360|240)p?\b/g
    ) || [];

    for (const match of matches) {
      rank = Math.max(rank, parseInt(match, 10));
    }

    if (/\b(?:4k|uhd)\b/.test(metadata)) {
      rank = Math.max(rank, 2160);
    }

    return rank;
  }

  function sortStreamsByQuality(streamList) {
    return streamList
      .map((stream, index) => ({
        stream,
        index,
        quality: streamQualityRank(stream)
      }))
      .sort((a, b) =>
        (b.quality - a.quality) || (a.index - b.index)
      )
      .map(entry => entry.stream);
  }

  /* END GLASS_SCORES_HIGHEST_QUALITY_AUTOPLAY */
  function playSource(index) {
    const source = streams[index];
    if (!source || !source.url) return;

    stopPlayback();

    // Clear any pending native-video handlers from the previous source.
    video.onloadedmetadata = null;

    showStatus(`Connecting to ${source.name || 'selected stream'}…`);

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
        showStatus('DASH playback library is unavailable. Refresh the app after the dash.js dependency installs.');
        return;
      }
      if (hasHeaders) {
        showStatus('This DASH source requires custom request headers that the current DASH player cannot attach.');
        return;
      }
      try {
        const instance = DashLib.MediaPlayer().create();
        dash = instance;
        const events = DashLib.MediaPlayer.events || {};
        if (events.ERROR) {
          instance.on(events.ERROR, () => {
            if (dash === instance) showStatus('This DASH stream could not be played. It may be offline, expired, or blocked by its provider.');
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
        showStatus('Could not start this DASH stream: ' + String(error && error.message || error));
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
        showStatus('Could not prepare native HLS playback: ' + String(error && error.message || error));
      });
      return;
    }

    // Existing HLS.js playback path.
    if (isHls) {
      if (HlsLib && HlsLib.isSupported()) {
        const config = {
          enableWorker: true,
          lowLatencyMode: true,
          backBufferLength: 90,
          liveSyncDurationCount: 3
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
          if (!data || !data.fatal || hls !== instance) return;

          if (data.type === HlsLib.ErrorTypes.NETWORK_ERROR) {
            showStatus(
              'This HLS stream could not be reached. It may be offline, expired, or blocked by its CORS policy.'
            );
          } else if (data.type === HlsLib.ErrorTypes.MEDIA_ERROR) {
            try {
              instance.recoverMediaError();
            } catch (_) {
              showStatus('The video decoder could not recover this HLS stream.');
            }
          } else {
            showStatus('This HLS source could not be played. Try another source.');

            try {
              instance.destroy();
            } catch (_) {}

            if (hls === instance) hls = null;
          }
        });

        instance.on(HlsLib.Events.MEDIA_ATTACHED, () => {
          instance.loadSource(source.url);
        });

        instance.on(HlsLib.Events.MANIFEST_PARSED, () => {
          showStatus('HLS stream connected. Starting playback…');
          video.play().catch(() => {});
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

      showStatus(
        hasHeaders
          ? 'This HLS source requires request headers unavailable to the native player.'
          : 'HLS playback is not supported by this Chromium build.'
      );

      return;
    }

    // Direct MP4, WebM, OGG and unknown HTTP/HTTPS media URLs.
    // Chromium will inspect the actual response content type.
    if (hasHeaders) {
      showStatus(
        'This source requires custom request headers. Native browser video cannot attach those headers.'
      );
      return;
    }

    video.dataset.errorMessage =
      'Chromium could not play this direct media URL. It may be expired, unsupported, or a webpage rather than a video stream.';

    video.onloadedmetadata = () => {
      showStatus('Direct media source loaded. Starting playback…');

      video.play().catch(() => {
        showStatus('The source loaded. Press Play to start playback.');
      });
    };

    video.src = source.url;
    video.load();
  }


  function receivePayload(payload) {
    if (!payload || !Array.isArray(payload.streams)) {
      showStatus('The player did not receive a valid stream list.');
      return;
    }

    title.textContent = payload.title || 'Live game';
    streams = sortStreamsByQuality(payload.streams);
    sourceSelect.replaceChildren();
    streams.forEach((stream, index) => {
      const option = document.createElement('option');
      option.value = String(index);
      option.textContent = `${stream.resolution || 'Unknown'} · ${stream.name || `Stream ${index + 1}`}`;
      sourceSelect.append(option);
    });
    sourceSelect.disabled = streams.length < 2;

    // Sorted list puts the highest available quality first.
    const initial = 0;
    sourceSelect.value = String(initial);

    if (payload.fullscreen) {
      window.streamPlayer.toggleFullscreen(true).then(setFullscreen).catch(() => {});
    }
    playSource(initial);
    updateAirPlayControls();
  }




  sourceSelect.addEventListener('change', () => {
    const index = Number(sourceSelect.value);
    if (!Number.isInteger(index)) return;
    if (castContext && castContext.getCurrentSession()) castSelectedSource(); else playSource(index);
    updateAirPlayControls();
  });
  video.addEventListener('playing', hideStatus);
  video.addEventListener('waiting', () => showStatus('Buffering live stream…'));
  video.addEventListener('error', () => {
    if (!hls) showStatus('The video element reported a playback error. Try another source.');
  });

  // Do not intercept the video's native fullscreen button. Chromium owns that
  // control, which prevents the old top-right exit button/redirect loop.
  document.addEventListener('fullscreenchange', () => {
    document.body.classList.toggle('video-element-fullscreen', document.fullscreenElement === video);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
  });

  initializeAirPlay();
  window.addEventListener('scores-cast-api', initializeCast);
  if (window.__scoresCastAvailable && window.cast && window.cast.framework) initializeCast();
  window.streamPlayer.onFullscreenChange(setFullscreen);
  window.streamPlayer.onLoad(receivePayload);
})();
