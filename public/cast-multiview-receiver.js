'use strict';

(() => {
  const NAMESPACE = 'urn:x-cast:com.scoresandstreams.multiview';
  const root = document.getElementById('receiverGrid');
  const status = document.getElementById('receiverStatus');
  const audioLabel = document.getElementById('receiverAudio');
  const slots = [];
  let audioIndex = 0;

  function setStatus(message) { if (status) status.textContent = message; }
  function setAudio(next) {
    audioIndex = next;
    slots.forEach((slot, index) => {
      slot.video.muted = index !== audioIndex;
      slot.audio.textContent = index === audioIndex ? 'AUDIO ON' : 'MUTED';
      slot.audio.classList.toggle('active', index === audioIndex);
    });
    if (audioLabel) audioLabel.textContent = 'Audio: ' + (slots[next] ? slots[next].title : 'None');
  }
  function stopAll() {
    slots.splice(0).forEach((slot) => {
      try { slot.video.pause(); } catch (_) {}
      if (slot.hls) { try { slot.hls.destroy(); } catch (_) {} }
      slot.tile.remove();
    });
  }
  function createTile(item, index) {
    const tile = document.createElement('section');
    tile.className = 'tile';
    const head = document.createElement('header');
    const title = document.createElement('strong');
    title.textContent = item.title || 'Live game ' + (index + 1);
    const audio = document.createElement('button');
    audio.type = 'button';
    audio.textContent = 'MUTED';
    audio.addEventListener('click', () => setAudio(index));
    head.append(title, audio);
    const video = document.createElement('video');
    video.autoplay = true;
    video.playsInline = true;
    video.controls = false;
    video.muted = true;
    const tileStatus = document.createElement('p');
    tileStatus.className = 'tile-status';
    tileStatus.textContent = 'Loading stream…';
    tile.append(head, video, tileStatus);
    root.append(tile);
    const slot = { tile, video, audio, title: title.textContent, hls: null };
    slots[index] = slot;
    const url = String(item.url || '');
    const type = String(item.type || '').toLowerCase();
    const isHls = type === 'hls' || /\.m3u8(?:$|[?#])/i.test(url);
    const isDash = type === 'dash' || /\.mpd(?:$|[?#])/i.test(url);
    if (!/^https:\/\//i.test(url)) {
      tileStatus.textContent = 'Only public HTTPS stream URLs can be played on the receiver.';
      return;
    }
    if (isHls && window.Hls && window.Hls.isSupported()) {
      const hls = new window.Hls({ enableWorker: true, maxBufferLength: 15, backBufferLength: 15 });
      slot.hls = hls;
      hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
        tileStatus.remove();
        video.play().catch(() => { tileStatus.textContent = 'Press play on the TV remote to start.'; });
      });
      hls.on(window.Hls.Events.ERROR, (_event, data) => {
        if (data && data.fatal) tileStatus.textContent = 'This stream cannot play on this Cast device.';
      });
      hls.loadSource(url);
      hls.attachMedia(video);
    } else if (isDash && window.dashjs && window.dashjs.MediaPlayer) {
      const dash = window.dashjs.MediaPlayer().create();
      slot.dash = dash;
      dash.initialize(video, url, true);
      tileStatus.remove();
    } else {
      video.src = url;
      video.addEventListener('playing', () => tileStatus.remove(), { once: true });
      video.addEventListener('error', () => { tileStatus.textContent = 'This stream format is not supported by this Cast device.'; });
      video.play().catch(() => { tileStatus.textContent = 'Press play on the TV remote to start.'; });
    }
  }
  function render(payload) {
    if (!payload || !Array.isArray(payload.streams)) return;
    const streams = payload.streams.slice(0, payload.layout === 2 ? 2 : 4);
    if (!streams.length) return;
    stopAll();
    root.className = streams.length === 2 ? 'grid two' : 'grid four';
    streams.forEach(createTile);
    setAudio(0);
    setStatus('Scores & Streams MultiView · ' + streams.length + ' streams');
  }

  if (!window.cast || !window.cast.framework) {
    setStatus('Google Cast receiver framework did not load.');
    return;
  }
  const context = window.cast.framework.CastReceiverContext.getInstance();
  context.addCustomMessageListener(NAMESPACE, (event) => {
    const data = event && event.data;
    if (data && data.type === 'MULTIVIEW_LOAD') render(data.payload);
    else if (data && data.type === 'MULTIVIEW_STOP') {
      stopAll();
      setStatus('Playback stopped.');
    }
  });
  context.start();
  setStatus('Ready for Scores & Streams MultiView.');
})();
