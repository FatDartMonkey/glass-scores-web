'use strict';
const crypto = require('node:crypto');
const sleepDefault = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function getLockKey(prefix, key) {
  return String(prefix || 'scores-lock:') + crypto.createHash('sha256').update(String(key)).digest('hex');
}
async function acquireSharedLock(options = {}) {
  if (typeof options.command !== 'function') throw new TypeError('A shared-cache command function is required.');
  const key = String(options.key || '');
  if (!key) throw new TypeError('A lock key is required.');
  const lockKey = getLockKey(options.prefix, key);
  const leaseMs = Math.max(1000, Number(options.leaseMs) || 30000);
  const waitMs = Math.max(0, Number(options.waitMs) || 0);
  const pollMs = Math.max(10, Number(options.pollMs) || 250);
  const sleep = options.sleep || sleepDefault;
  const now = options.now || (() => Date.now());
  const random = options.random || Math.random;
  const token = crypto.randomBytes(16).toString('hex');
  const deadline = now() + waitMs;
  do {
    const result = await options.command(['SET', lockKey, token, 'NX', 'PX', String(leaseMs)]);
    if (result === undefined) return false;
    if (result === 'OK') {
      let released = false;
      return {
        lockKey,
        release: async () => {
          if (released) return;
          released = true;
          await options.command([
            'EVAL',
            "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
            '1', lockKey, token
          ]);
        }
      };
    }
    if (now() >= deadline) break;
    await sleep(pollMs + Math.floor(random() * Math.min(100, pollMs)));
  } while (now() < deadline);
  return null;
}
async function waitForSharedResult(options = {}) {
  if (typeof options.command !== 'function') throw new TypeError('A shared-cache command function is required.');
  const storageKey = String(options.storageKey || '');
  if (!storageKey) throw new TypeError('A shared result key is required.');
  const lockKey = String(options.lockKey || '');
  const waitMs = Math.max(0, Number(options.waitMs) || 0);
  const pollMs = Math.max(10, Number(options.pollMs) || 250);
  const sleep = options.sleep || sleepDefault;
  const now = options.now || (() => Date.now());
  const random = options.random || Math.random;
  const deadline = now() + waitMs;
  do {
    const value = await options.command(['GET', storageKey]);
    if (value === undefined) return { status: 'unavailable' };
    if (typeof value === 'string') {
      try {
        const entry = JSON.parse(value);
        if (entry && entry.result && Number(entry.expiresAt) > now()) {
          return { status: 'result', result: entry.result, expiresAt: Number(entry.expiresAt) };
        }
      } catch (_) {}
    }
    if (lockKey) {
      const lockValue = await options.command(['GET', lockKey]);
      if (lockValue === undefined) return { status: 'unavailable' };
      if (lockValue === null) return { status: 'released' };
    }
    if (now() >= deadline) break;
    await sleep(pollMs + Math.floor(random() * Math.min(100, pollMs)));
  } while (now() < deadline);
  return { status: 'timeout' };
}
module.exports = { acquireSharedLock, waitForSharedResult, getLockKey };
