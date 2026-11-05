'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { getCacheEntry, setCacheEntry, pruneCache } = require('../lib/cache-utils');
test('expired entries are removed on read', () => {
  const cache = new Map([['old', { value: 1, expiresAt: 99 }]]);
  assert.equal(getCacheEntry(cache, 'old', 100), undefined);
  assert.equal(cache.has('old'), false);
});
test('pending entries survive their nominal TTL', () => {
  const entry = { value: null, expiresAt: 1, pending: true };
  const cache = new Map([['pending', entry]]);
  assert.equal(getCacheEntry(cache, 'pending', 100), entry);
  pruneCache(cache, 10, 100);
  assert.equal(cache.get('pending'), entry);
});
test('cache reads refresh LRU order and insertion enforces the size limit', () => {
  const cache = new Map([['a', { value: 'a' }], ['b', { value: 'b' }]]);
  assert.equal(getCacheEntry(cache, 'a').value, 'a');
  setCacheEntry(cache, 'c', { value: 'c' }, 2);
  assert.deepEqual([...cache.keys()], ['a', 'c']);
  assert.equal(cache.has('b'), false);
});
test('expired entries are pruned before the LRU size cap', () => {
  const cache = new Map([
    ['expired', { value: 1, expiresAt: 10 }],
    ['fresh', { value: 2, expiresAt: 1000 }]
  ]);
  pruneCache(cache, 1, 20);
  assert.deepEqual([...cache.keys()], ['fresh']);
});
test('entries without TTLs remain cacheable and are still size bounded', () => {
  const cache = new Map();
  setCacheEntry(cache, 'a', { value: 1 }, 1);
  setCacheEntry(cache, 'b', { value: 2 }, 1);
  assert.equal(cache.size, 1);
  assert.equal(cache.has('b'), true);
});
