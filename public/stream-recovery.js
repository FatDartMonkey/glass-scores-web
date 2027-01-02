'use strict';

// Pure Automatic Stream Recovery, healthy source selection, cooldown tracking,
// and real-measurement formatting helpers. Shared by stream-player.js,
// multiview.js, and Node unit tests.
(function () {
  const COOLDOWN_STORAGE_KEY = 'gs-unreliable-sources-v1';
  const BASE_COOLDOWN_MS = 3 * 60 * 1000;
  const MAX_COOLDOWN_MS = 15 * 60 * 1000;
  const MAX_RECOVERIES_PER_SOURCE = 3;
  const FROZEN_SOFT_MS = 8500;
  const FROZEN_HARD_MS = 18000;
  const BUFFER_STALL_SOFT_MS = 11000;
  const BUFFER_STALL_HARD_MS = 24000;
  const BLACK_SCREEN_MS = 2800;

  function isUnsupportedVideoCodec(source) {
    if (!source) return false;
    const text = typeof source === 'string'
      ? source
      : [
          source.video,
          source.videoCodec,
          source.codec,
          source.inspected && source.inspected.video,
          source.inspected && source.inspected.codec,
          source.info,
          source.name,
          source.title,
          source.description,
          source.url
        ].filter(Boolean).join(' ');
    return /(?:^|[^a-z0-9])(?:vvc1?|vvi1|h\.?\s*266|mpeg-i\s*part\s*3|v_mpegi)(?:[^a-z0-9]|$)/i.test(text);
  }

  function hasBlackScreenSignal(metrics = {}) {
    const readyState = Number(metrics.readyState) || 0;
    const currentTime = Number(metrics.currentTime) || 0;
    const videoWidth = Number(metrics.videoWidth) || 0;
    const videoHeight = Number(metrics.videoHeight) || 0;
    if (readyState < 2 && currentTime < 0.25) return false;
    if (videoWidth <= 0 || videoHeight <= 0) return true;
    const hasFrameCounter = metrics.totalVideoFrames !== null && metrics.totalVideoFrames !== undefined && Number.isFinite(Number(metrics.totalVideoFrames));
    if (hasFrameCounter && Number(metrics.totalVideoFrames) === 0 && currentTime >= 0.75) {
      return true;
    }
    const hasWebkitCounters = metrics.webkitVideoDecodedByteCount !== null && metrics.webkitVideoDecodedByteCount !== undefined &&
      metrics.webkitAudioDecodedByteCount !== null && metrics.webkitAudioDecodedByteCount !== undefined;
    if (hasWebkitCounters && Number(metrics.webkitVideoDecodedByteCount) === 0 && Number(metrics.webkitAudioDecodedByteCount) > 0 && currentTime >= 0.75) {
      return true;
    }
    return false;
  }

  function loadCooldowns(storage) {
    const store = storage || (typeof sessionStorage !== 'undefined' ? sessionStorage : null);
    if (!store) return {};
    try {
      const raw = JSON.parse(store.getItem(COOLDOWN_STORAGE_KEY) || '{}');
      return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    } catch {
      return {};
    }
  }

  function saveCooldowns(map, storage) {
    const store = storage || (typeof sessionStorage !== 'undefined' ? sessionStorage : null);
    if (!store) return;
    try {
      store.setItem(COOLDOWN_STORAGE_KEY, JSON.stringify(map || {}));
    } catch {}
  }

  function sourceCooldownKey(source) {
    if (!source) return '';
    if (typeof source === 'string') return source.trim();
    const id = source.infoHash || source.hash || source.id || source.ticket || source.url || source.name || '';
    return String(id).trim().slice(0, 240);
  }

  function createCooldownTracker(storage) {
    let entries = loadCooldowns(storage);

    function prune(now = Date.now()) {
      let changed = false;
      for (const [k, v] of Object.entries(entries)) {
        if (!v || Number(v.until) <= now) {
          delete entries[k];
          changed = true;
        }
      }
      if (changed) saveCooldowns(entries, storage);
    }

    return {
      isUnreliable(source, now = Date.now()) {
        prune(now);
        const key = sourceCooldownKey(source);
        if (!key) return false;
        const row = entries[key];
        return Boolean(row && Number(row.until) > now);
      },
      markUnreliable(source, reason = 'error', now = Date.now()) {
        prune(now);
        const key = sourceCooldownKey(source);
        if (!key) return null;
        const prev = entries[key];
        const fails = (prev ? Number(prev.fails) || 0 : 0) + 1;
        const ttl = Math.min(MAX_COOLDOWN_MS, BASE_COOLDOWN_MS * Math.pow(2, Math.min(fails - 1, 3)));
        const next = {
          fails,
          reason: String(reason || 'error').slice(0, 120),
          markedAt: now,
          until: now + ttl
        };
        entries[key] = next;
        saveCooldowns(entries, storage);
        return next;
      },
      clear(source) {
        const key = sourceCooldownKey(source);
        if (!key || !entries[key]) return;
        delete entries[key];
        saveCooldowns(entries, storage);
      },
      resetAll() {
        entries = {};
        saveCooldowns(entries, storage);
      },
      getEntry(source, now = Date.now()) {
        prune(now);
        const key = sourceCooldownKey(source);
        return key ? entries[key] || null : null;
      },
      size(now = Date.now()) {
        prune(now);
        return Object.keys(entries).length;
      }
    };
  }

  // Differentiate intentional pause / seek / ended from genuine playback failures.
  function classifyPlaybackState(input) {
    const s = input || {};
    if (s.ended || s.paused || s.seeking || s.manualHold) {
      return { status: 'healthy', failure: null, severity: 'none' };
    }
    if (s.fatalError) {
      return { status: 'error', failure: s.fatalReason || 'media-error', severity: 'hard' };
    }
    const frozenMs = Math.max(0, Number(s.frozenMs) || 0);
    const stalledMs = Math.max(0, Number(s.stalledMs) || 0);
    const waitingMs = Math.max(0, Number(s.waitingMs) || 0);
    const blackScreenMs = Math.max(0, Number(s.blackScreenMs) || 0);
    const readyState = Number(s.readyState);

    if (s.started && blackScreenMs >= BLACK_SCREEN_MS) {
      return { status: 'black-screen', failure: 'black-screen', severity: 'hard' };
    }
    if (s.started && frozenMs >= FROZEN_HARD_MS) {
      return { status: 'frozen', failure: 'frozen-video', severity: 'hard' };
    }
    if (s.started && stalledMs >= BUFFER_STALL_HARD_MS) {
      return { status: 'stalled', failure: 'excessive-buffering', severity: 'hard' };
    }
    if (s.started && frozenMs >= FROZEN_SOFT_MS) {
      return { status: 'frozen', failure: 'frozen-video', severity: 'soft' };
    }
    if (s.started && (stalledMs >= BUFFER_STALL_SOFT_MS || (waitingMs >= BUFFER_STALL_SOFT_MS && readyState < 3))) {
      return { status: 'buffering', failure: 'buffering', severity: 'soft' };
    }
    return { status: 'healthy', failure: null, severity: 'none' };
  }

  // Tiered recovery planner with strict loop prevention.
  function chooseRecoveryAction(ctx) {
    const c = ctx || {};
    const attempts = Math.max(0, Number(c.attemptsOnSource) || 0);
    const totalSwitches = Math.max(0, Number(c.totalSwitches) || 0);
    const maxSwitches = Math.max(1, Number(c.maxSwitches) || 6);
    const maxPerSource = Math.max(1, Number(c.maxPerSource) || MAX_RECOVERIES_PER_SOURCE);
    const isHls = Boolean(c.isHls);
    const hasAlternate = Boolean(c.hasAlternate);
    const errorType = String(c.errorType || '');
    const unsupported = Boolean(c.unsupported);
    const blackScreen = Boolean(c.blackScreen);

    if (unsupported || blackScreen) {
      return hasAlternate && totalSwitches < maxSwitches ? 'switch-source' : 'give-up';
    }
    if (attempts >= maxPerSource) {
      return hasAlternate && totalSwitches < maxSwitches ? 'switch-source' : 'give-up';
    }
    if (isHls) {
      if (errorType === 'media') {
        if (attempts === 0) return 'hls-media-recover';
        if (attempts === 1) return 'hls-swap-audio-recover';
        return hasAlternate && totalSwitches < maxSwitches ? 'switch-source' : 'give-up';
      }
      if (errorType === 'network' || errorType === 'buffering') {
        if (attempts === 0) return 'hls-start-load';
        if (attempts === 1) return 'reload-same';
        return hasAlternate && totalSwitches < maxSwitches ? 'switch-source' : 'give-up';
      }
      if (attempts === 0) return 'hls-start-load';
      if (attempts === 1) return 'hls-media-recover';
      return 'reload-same';
    }
    // Progressive / DASH / native media
    if (attempts === 0) return 'soft-nudge';
    if (attempts === 1) return 'reload-same';
    return hasAlternate && totalSwitches < maxSwitches ? 'switch-source' : 'give-up';
  }

  // Pick next compatible healthy source while respecting audio compatibility and cooldowns.
  // Never picks a known incompatible audio source if a compatible alternative exists.
  function pickNextHealthySource(sources, currentIndex, opts = {}) {
    const list = Array.isArray(sources) ? sources : [];
    if (list.length <= 1) return -1;
    const attempted = opts.attemptedIndexes instanceof Set ? opts.attemptedIndexes : new Set();
    const isUnreliable = typeof opts.isUnreliable === 'function' ? opts.isUnreliable : () => false;
    const isUnplayable = typeof opts.isUnplayable === 'function' ? opts.isUnplayable : () => false;
    const hasBadAudio = typeof opts.hasBadAudio === 'function' ? opts.hasBadAudio : () => false;
    const allowCoolingFallback = opts.allowCoolingFallback !== false;

    const candidates = [];
    for (let i = 0; i < list.length; i++) {
      if (i === currentIndex || attempted.has(i)) continue;
      const src = list[i];
      if (!src || isUnplayable(src)) continue;
      candidates.push({
        index: i,
        cooling: Boolean(isUnreliable(src)),
        badAudio: Boolean(hasBadAudio(src))
      });
    }
    if (!candidates.length) return -1;

    // Tier 1: Healthy + compatible audio
    const tier1 = candidates.find(c => !c.cooling && !c.badAudio);
    if (tier1) return tier1.index;
    // Tier 2: Healthy (even if audio hint is uncertain/bad, better than failing)
    const tier2 = candidates.find(c => !c.cooling);
    if (tier2) return tier2.index;
    // Tier 3: Cooling fallback only if allowed and compatible audio
    if (allowCoolingFallback) {
      const tier3 = candidates.find(c => !c.badAudio);
      if (tier3) return tier3.index;
      return candidates[0].index;
    }
    return -1;
  }

  function formatBitrate(bps) {
    const n = Number(bps);
    if (!Number.isFinite(n) || n <= 0) return null;
    if (n >= 1_000_000) return (n / 1_000_000).toFixed(n >= 10_000_000 ? 1 : 2) + ' Mbps';
    if (n >= 1_000) return Math.round(n / 1_000) + ' kbps';
    return Math.round(n) + ' bps';
  }

  function formatBufferSeconds(seconds) {
    if (seconds == null || seconds === '') return null;
    const n = Number(seconds);
    if (!Number.isFinite(n) || n < 0) return null;
    return n.toFixed(1) + ' s';
  }

  function formatLatency(seconds) {
    if (seconds == null || seconds === '') return null;
    const n = Number(seconds);
    if (!Number.isFinite(n) || n <= 0) return null;
    return n.toFixed(1) + ' s';
  }

  function extractBufferAhead(video) {
    if (!video || !video.buffered || typeof video.buffered.length !== 'number') return null;
    const t = Number(video.currentTime);
    if (!Number.isFinite(t)) return null;
    for (let i = 0; i < video.buffered.length; i++) {
      const start = video.buffered.start(i);
      const end = video.buffered.end(i);
      if (t >= start - 0.25 && t <= end) {
        return Math.max(0, end - t);
      }
    }
    return video.buffered.length > 0 ? 0 : null;
  }

  // Returns ONLY genuine obtainable measurements for the Technical Info Panel.
  function collectRealMediaStats(opts = {}) {
    const video = opts.video || null;
    const hls = opts.hls || null;
    const fps = Number(opts.measuredFps);
    const items = [];

    if (video && Number(video.videoWidth) > 0 && Number(video.videoHeight) > 0) {
      items.push({ key: 'resolution', label: 'Resolution', value: `${video.videoWidth} × ${video.videoHeight}` });
    }
    if (Number.isFinite(fps) && fps > 0 && fps <= 240) {
      items.push({ key: 'fps', label: 'Frame rate', value: fps.toFixed(fps >= 29 && Math.abs(fps - Math.round(fps)) < 0.2 ? 0 : 1) + ' fps' });
    }

    let videoCodec = null;
    let audioCodec = null;
    let bitrateBps = null;
    let throughputBps = null;
    let liveLatencySec = null;

    if (hls && Array.isArray(hls.levels) && hls.currentLevel >= 0) {
      const lvl = hls.levels[hls.currentLevel];
      if (lvl) {
        if (lvl.videoCodec) videoCodec = String(lvl.videoCodec);
        if (lvl.audioCodec) audioCodec = String(lvl.audioCodec);
        if (!videoCodec && lvl.attrs && lvl.attrs.CODECS) {
          const parts = String(lvl.attrs.CODECS).split(',').map(s => s.trim()).filter(Boolean);
          if (parts[0]) videoCodec = parts[0];
          if (parts[1]) audioCodec = parts[1];
        }
        if (Number(lvl.bitrate) > 0) bitrateBps = Number(lvl.bitrate);
      }
    }
    if (hls && Number(hls.bandwidthEstimate) > 0) {
      throughputBps = Number(hls.bandwidthEstimate);
    }
    if (hls && Number.isFinite(hls.latency) && hls.latency > 0) {
      liveLatencySec = Number(hls.latency);
    }

    if (opts.videoCodec && !videoCodec) videoCodec = String(opts.videoCodec);
    if (opts.audioCodec && !audioCodec) audioCodec = String(opts.audioCodec);
    if (!bitrateBps && Number(opts.bitrateBps) > 0) bitrateBps = Number(opts.bitrateBps);

    if (videoCodec) items.push({ key: 'videoCodec', label: 'Video codec', value: videoCodec });
    if (audioCodec) items.push({ key: 'audioCodec', label: 'Audio codec', value: audioCodec });

    const bitrateStr = formatBitrate(bitrateBps);
    if (bitrateStr) items.push({ key: 'bitrate', label: 'Bitrate', value: bitrateStr });

    const bufAhead = extractBufferAhead(video);
    const bufStr = formatBufferSeconds(bufAhead);
    if (bufStr) items.push({ key: 'buffer', label: 'Buffer health', value: bufStr });

    if (video && typeof video.getVideoPlaybackQuality === 'function') {
      try {
        const q = video.getVideoPlaybackQuality();
        if (q && Number.isFinite(q.droppedVideoFrames) && Number.isFinite(q.totalVideoFrames) && q.totalVideoFrames > 0) {
          const pct = ((q.droppedVideoFrames / q.totalVideoFrames) * 100).toFixed(q.droppedVideoFrames ? 1 : 0);
          items.push({ key: 'dropped', label: 'Dropped frames', value: `${q.droppedVideoFrames} / ${q.totalVideoFrames} (${pct}%)` });
        }
      } catch {}
    }

    const thrStr = formatBitrate(throughputBps);
    if (thrStr) items.push({ key: 'throughput', label: 'Network throughput', value: thrStr });

    const latStr = formatLatency(liveLatencySec);
    if (latStr) items.push({ key: 'latency', label: 'Live latency', value: latStr });

    return items;
  }

  function computeStreamHealth(opts = {}) {
    const buf = Number(opts.bufferAhead);
    const stalls = Number(opts.recentStalls) || 0;
    const isError = Boolean(opts.isError);
    if (isError) return { level: 'down', label: 'Offline' };
    if (stalls >= 2 || (Number.isFinite(buf) && buf < 1.2)) return { level: 'weak', label: 'Buffering' };
    if (stalls === 1 || (Number.isFinite(buf) && buf < 3.5)) return { level: 'fair', label: 'Fair' };
    return { level: 'good', label: 'Healthy' };
  }

  const api = {
    COOLDOWN_STORAGE_KEY,
    BASE_COOLDOWN_MS,
    MAX_COOLDOWN_MS,
    MAX_RECOVERIES_PER_SOURCE,
    FROZEN_SOFT_MS,
    FROZEN_HARD_MS,
    BUFFER_STALL_SOFT_MS,
    BUFFER_STALL_HARD_MS,
    BLACK_SCREEN_MS,
    isUnsupportedVideoCodec,
    hasBlackScreenSignal,
    sourceCooldownKey,
    createCooldownTracker,
    classifyPlaybackState,
    chooseRecoveryAction,
    pickNextHealthySource,
    formatBitrate,
    formatBufferSeconds,
    formatLatency,
    extractBufferAhead,
    collectRealMediaStats,
    computeStreamHealth
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.StreamRecovery = api;
})();
