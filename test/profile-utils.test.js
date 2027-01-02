'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../public/profile-utils.js');

test('createProfile and removeProfile manage isolated profiles safely', () => {
  const initial = utils.createDefaultStore();
  const { store, profile } = utils.createProfile(initial, { name: 'Alex', avatar: 'ember' });
  assert.equal(store.profiles.length, 2);
  assert.equal(profile.name, 'Alex');
  assert.throws(() => utils.removeProfile(store, 'guest'));
  const removed = utils.removeProfile({ ...store, activeProfileId: profile.id }, profile.id);
  assert.equal(removed.profiles.length, 1);
  assert.equal(removed.activeProfileId, 'guest');
});

test('isLikelyTvUserAgent detects smart TVs and consoles without matching desktop', () => {
  assert.equal(utils.isLikelyTvUserAgent('Mozilla/5.0 (SMART-TV; Linux; Tizen 6.0)'), true);
  assert.equal(utils.isLikelyTvUserAgent('Mozilla/5.0 (PlayStation 5)'), true);
  assert.equal(utils.isLikelyTvUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'), false);
});
