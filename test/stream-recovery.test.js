'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const recovery = require('../public/stream-recovery.js');

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => { data.set(k, String(v)); },
    removeItem: (k) => { data.delete(k); }
  };
}

test('classifyPlaybackState ignores intentional pause, seeking, and ended states', () => {
  assert.equal(recovery.classifyPlaybackState({ paused: true, started: true, frozenMs: 30000 }).status, 'healthy');
  assert.equal(recovery.classifyPlaybackState({ seeking: true, started: true, stalledMs: 30000 }).status, 'healthy');
  assert.equal(recovery.classifyPlaybackState({ ended: true, started: true, frozenMs: 30000 }).status, 'healthy');
  assert.equal(recovery.classifyPlaybackState({ manualHold: true, started: true, frozenMs: 30000 }).status, 'healthy');
});

test('classifyPlaybackState detects soft/hard frozen video and excessive buffering', () => {
  assert.equal(recovery.classifyPlaybackState({ started: true, frozenMs: 9000 }).severity, 'soft');
  assert.equal(recovery.classifyPlaybackState({ started: true, frozenMs: 20000 }).severity, 'hard');
  assert.equal(recovery.classifyPlaybackState({ started: true, waitingMs: 12000, readyState: 2 }).severity, 'soft');
  assert.equal(recovery.classifyPlaybackState({ started: true, stalledMs: 25000 }).severity, 'hard');
});

test('chooseRecoveryAction prevents infinite loops and escalates cleanly', () => {
  assert.equal(recovery.chooseRecoveryAction({ isHls: true, errorType: 'network', attemptsOnSource: 0, hasAlternate: true }), 'hls-start-load');
  assert.equal(recovery.chooseRecoveryAction({ isHls: true, errorType: 'network', attemptsOnSource: 1, hasAlternate: true }), 'reload-same');
  assert.equal(recovery.chooseRecoveryAction({ isHls: true, errorType: 'network', attemptsOnSource: 2, hasAlternate: true, totalSwitches: 0 }), 'switch-source');
  assert.equal(recovery.chooseRecoveryAction({ isHls: true, errorType: 'network', attemptsOnSource: 3, hasAlternate: true, totalSwitches: 6, maxSwitches: 6 }), 'give-up');
  assert.equal(recovery.chooseRecoveryAction({ unsupported: true, hasAlternate: true, totalSwitches: 0 }), 'switch-source');
  assert.equal(recovery.chooseRecoveryAction({ unsupported: true, hasAlternate: false }), 'give-up');
});

test('cooldown tracker expires and escalates backoff accurately', () => {
  const store = memoryStorage();
  const tracker = recovery.createCooldownTracker(store);
  const src = { hash: 'abc123', name: 'Source 1' };
  const t0 = 1_000_000;
  assert.equal(tracker.isUnreliable(src, t0), false);
  const first = tracker.markUnreliable(src, 'stall', t0);
  assert.equal(first.fails, 1);
  assert.equal(tracker.isUnreliable(src, t0 + 1000), true);
  assert.equal(tracker.isUnreliable(src, first.until + 1), false);

  tracker.markUnreliable(src, 'stall', t0);
  const second = tracker.markUnreliable(src, 'error', t0 + 100);
  assert.ok(second.until - (t0 + 100) >= first.until - t0);
});

test('pickNextHealthySource skips incompatible audio when compatible exists', () => {
  const sources = [
    { id: 's0', audioBad: false },
    { id: 's1', audioBad: true },
    { id: 's2', audioBad: false }
  ];
  const idx = recovery.pickNextHealthySource(sources, 0, {
    attemptedIndexes: new Set([0]),
    hasBadAudio: (s) => s.audioBad
  });
  assert.equal(idx, 2);

  // If s2 is cooling, still prefers cooling compatible only after healthy? Healthy badAudio tier 2 vs cooling tier 3:
  const idx2 = recovery.pickNextHealthySource(sources, 0, {
    attemptedIndexes: new Set([0]),
    isUnreliable: (s) => s.id === 's2',
    hasBadAudio: (s) => s.audioBad
  });
  assert.equal(idx2, 1);
});

test('collectRealMediaStats returns only genuine obtainable measurements', () => {
  const stats = recovery.collectRealMediaStats({
    video: {
      videoWidth: 1920,
      videoHeight: 1080,
      currentTime: 10,
      buffered: { length: 1, start: () => 0, end: () => 22.5 },
      getVideoPlaybackQuality: () => ({ droppedVideoFrames: 2, totalVideoFrames: 1000 })
    },
    hls: {
      currentLevel: 0,
      levels: [{ videoCodec: 'avc1.640028', audioCodec: 'mp4a.40.2', bitrate: 5_200_000 }],
      bandwidthEstimate: 12_400_000,
      latency: 4.3
    },
    measuredFps: 59.94
  });
  const keys = stats.map((s) => s.key);
  assert.deepEqual(keys, ['resolution', 'fps', 'videoCodec', 'audioCodec', 'bitrate', 'buffer', 'dropped', 'throughput', 'latency']);

  const empty = recovery.collectRealMediaStats({ video: { videoWidth: 0, videoHeight: 0 } });
  assert.equal(empty.length, 0);
});

test('classifyPlaybackState and chooseRecoveryAction handle black-screen / zero-dimension video', () => {
  const res = recovery.classifyPlaybackState({ started: true, blackScreenMs: recovery.BLACK_SCREEN_MS });
  assert.equal(res.status, 'black-screen');
  assert.equal(res.severity, 'hard');
  assert.equal(recovery.classifyPlaybackState({ started: true, paused: true, blackScreenMs: 10000 }).status, 'healthy');
  assert.equal(recovery.chooseRecoveryAction({ blackScreen: true, hasAlternate: true, totalSwitches: 0 }), 'switch-source');
  assert.equal(recovery.chooseRecoveryAction({ blackScreen: true, hasAlternate: false }), 'give-up');
});

test('isUnsupportedVideoCodec detects VVC / H.266 streams without flagging H.264/HEVC', () => {
  assert.equal(recovery.isUnsupportedVideoCodec({ info: '1080p vvc1 · E-AC-3 7ch' }), true);
  assert.equal(recovery.isUnsupportedVideoCodec({ name: 'Movie.2026.1080p.H266.WEB-DL.mp4' }), true);
  assert.equal(recovery.isUnsupportedVideoCodec({ name: 'Movie_vvc1_1080p.mp4' }), true);
  assert.equal(recovery.isUnsupportedVideoCodec({ name: '1080p MP4', inspected: { video: 'vvc1' } }), true);
  assert.equal(recovery.isUnsupportedVideoCodec({ name: '1080p MP4', inspected: { video: 'V_MPEGI/ISO/VVC' } }), true);
  assert.equal(recovery.isUnsupportedVideoCodec({ info: '1080p H.264 · AAC 2ch' }), false);
  assert.equal(recovery.isUnsupportedVideoCodec({ info: '4K HEVC · HDR · AAC', inspected: { video: 'hvc1' } }), false);
});

test('hasBlackScreenSignal catches zero dimensions and zero decoded frames even when dimensions are advertised', () => {
  assert.equal(recovery.hasBlackScreenSignal({ readyState: 0, currentTime: 0, videoWidth: 0, videoHeight: 0 }), false);
  assert.equal(recovery.hasBlackScreenSignal({ readyState: 3, currentTime: 0.5, videoWidth: 0, videoHeight: 0 }), true);
  assert.equal(recovery.hasBlackScreenSignal({ readyState: 3, currentTime: 1.5, videoWidth: 1920, videoHeight: 1080, totalVideoFrames: 0 }), true);
  assert.equal(recovery.hasBlackScreenSignal({ readyState: 3, currentTime: 1.5, videoWidth: 1920, videoHeight: 1080, totalVideoFrames: 36 }), false);
  assert.equal(recovery.hasBlackScreenSignal({ readyState: 3, currentTime: 1.5, videoWidth: 1920, videoHeight: 1080, webkitVideoDecodedByteCount: 0, webkitAudioDecodedByteCount: 24000 }), true);
  assert.equal(recovery.hasBlackScreenSignal({ readyState: 3, currentTime: 1.5, videoWidth: 1920, videoHeight: 1080, webkitVideoDecodedByteCount: 150000, webkitAudioDecodedByteCount: 24000 }), false);
});
