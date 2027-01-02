'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../public/movie-smart-utils.js');

test('normalizeAVPrefs clamps offsets and validates enums safely', () => {
  const out = utils.normalizeAVPrefs({
    subtitleSize: 'giant',
    subtitleOffsetSec: 22.3,
    audioDelayMs: -50,
    subtitleBgOpacity: 1.5,
    subtitleColor: 'red',
    autoNextEpisode: false
  });
  assert.equal(out.subtitleSize, 'md');
  assert.equal(out.subtitleOffsetSec, 15);
  assert.equal(out.audioDelayMs, 0);
  assert.equal(out.subtitleBgOpacity, 1);
  assert.equal(out.subtitleColor, '#ffffff');
  assert.equal(out.autoNextEpisode, false);
});

test('recordSourceAttempt and scoreSourceAdjustment penalize failures and oversized files on slow links', () => {
  let hist = {};
  hist = utils.recordSourceAttempt(hist, 'src-good', true);
  hist = utils.recordSourceAttempt(hist, 'src-bad', false);
  const goodDelta = utils.scoreSourceAdjustment({ ticket: 'src-good', sizeBytes: 1.2 * 1024 ** 3 }, hist, { effectiveType: '3g' });
  const badDelta = utils.scoreSourceAdjustment({ ticket: 'src-bad', sizeBytes: 5.5 * 1024 ** 3 }, hist, { saveData: true });
  assert.ok(goodDelta > 0);
  assert.ok(badDelta < -500);
});

test('buildRecommendationsFromHistory ranks matching genres and excludes watched items', () => {
  const history = [{ movie: { id: 'tt1', name: 'Dune', genres: ['Sci-Fi', 'Adventure'] } }];
  const pool = [
    { id: 'tt1', name: 'Dune', genres: ['Sci-Fi'], imdbRating: 8.5 },
    { id: 'tt2', name: 'Blade Runner', genres: ['Sci-Fi'], imdbRating: 8.1 },
    { id: 'tt3', name: 'Romcom', genres: ['Romance'], imdbRating: 6.0 }
  ];
  const rec = utils.buildRecommendationsFromHistory(history, pool);
  assert.equal(rec.anchor.name, 'Dune');
  assert.equal(rec.items[0].id, 'tt2');
  assert.ok(rec.items.every((x) => x.id !== 'tt1'));
});

test('sortFranchiseItems handles release and newest ordering', () => {
  const items = [
    { name: 'Part 2', year: '2024' },
    { name: 'Part 1', year: '2021' }
  ];
  assert.equal(utils.sortFranchiseItems(items, 'release')[0].name, 'Part 1');
  assert.equal(utils.sortFranchiseItems(items, 'newest')[0].name, 'Part 2');
});
