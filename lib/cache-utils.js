'use strict';
function expiryOf(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const value = Number(entry.expiresAt);
  return Number.isFinite(value) && value > 0 ? value : null;
}
function getCacheEntry(cache, key, now = Date.now()) {
  if (!(cache instanceof Map)) throw new TypeError('cache must be a Map');
  const entry = cache.get(key);
  if (entry === undefined) return undefined;
  const expiresAt = expiryOf(entry);
  if (expiresAt !== null && expiresAt <= now && entry.pending !== true) {
    cache.delete(key);
    return undefined;
  }
  cache.delete(key);
  cache.set(key, entry);
  return entry;
}
function pruneCache(cache, maxEntries, now = Date.now()) {
  if (!(cache instanceof Map)) throw new TypeError('cache must be a Map');
  const limit = Math.max(1, Math.floor(Number(maxEntries) || 1));
  for (const [key, entry] of cache) {
    if (entry && entry.pending === true) continue;
    const expiresAt = expiryOf(entry);
    if (expiresAt !== null && expiresAt <= now) cache.delete(key);
  }
  while (cache.size > limit) {
    let oldestKey;
    for (const [key, entry] of cache) {
      if (!entry || entry.pending !== true) { oldestKey = key; break; }
    }
    if (oldestKey === undefined) oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
  return cache.size;
}
function setCacheEntry(cache, key, entry, maxEntries, now = Date.now()) {
  if (!(cache instanceof Map)) throw new TypeError('cache must be a Map');
  cache.delete(key);
  cache.set(key, entry);
  pruneCache(cache, maxEntries, now);
  return entry;
}
module.exports = { getCacheEntry, setCacheEntry, pruneCache };
