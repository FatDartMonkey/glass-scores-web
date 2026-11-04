'use strict';

(() => {
  if (!window.cast || !cast.framework) return;
  const context = cast.framework.CastReceiverContext.getInstance();
  const playerManager = context.getPlayerManager();
  const errorPanel = document.getElementById('receiverError');

  function sanitizeHeaders(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const safe = {};
    for (const [key, rawValue] of Object.entries(value).slice(0, 24)) {
      if (typeof rawValue !== 'string' || rawValue.length > 2048) continue;
      if (!/^[a-z0-9-]{1,80}$/i.test(key)) continue;
      if (/^(host|content-length|connection|accept-encoding|sec-|access-control-)/i.test(key)) continue;
      safe[key] = rawValue;
    }
    return safe;
  }

  playerManager.setMediaPlaybackInfoHandler((loadRequestData, playbackConfig) => {
    const customData = loadRequestData && loadRequestData.customData &&
      loadRequestData.customData.scoresAndStreams;
    const headers = customData && customData.version === 1
      ? sanitizeHeaders(customData.headers)
      : {};
    if (Object.keys(headers).length) {
      const applyHeaders = (requestInfo) => {
        if (!requestInfo) return;
        requestInfo.headers = Object.assign({}, requestInfo.headers || {}, headers);
      };
      playbackConfig.manifestRequestHandler = applyHeaders;
      playbackConfig.segmentRequestHandler = applyHeaders;
      playbackConfig.licenseRequestHandler = applyHeaders;
    }
    return playbackConfig;
  });

  playerManager.addEventListener(cast.framework.events.EventType.ERROR, (event) => {
    const code = event && event.detailedErrorCode
      ? 'Playback error ' + event.detailedErrorCode
      : 'The TV could not load this stream.';
    errorPanel.textContent = code + ' The provider may block Cast receivers or cross-origin playback.';
    errorPanel.style.display = 'block';
  });
  playerManager.addEventListener(cast.framework.events.EventType.PLAYING, () => {
    errorPanel.style.display = 'none';
  });
  context.start();
})();
