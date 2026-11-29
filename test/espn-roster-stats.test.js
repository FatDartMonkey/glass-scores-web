'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeRosterSeasonStats } = require('../espn');

test('roster stats prefer the current regular-season overview split', () => {
  const result = normalizeRosterSeasonStats({
    statistics: {
      labels: ['GP', 'PTS'],
      splits: [
        { displayName: 'Career', stats: [300, 18.2] },
        { displayName: '2026-27 Regular Season', stats: [12, 24.5] }
      ]
    }
  });

  assert.deepEqual(result, {
    seasonLabel: '2026-27 Regular Season',
    labels: ['GP', 'PTS'],
    values: ['12', '24.5']
  });
});

test('roster stats fall back to totals from the athlete stats endpoint', () => {
  const result = normalizeRosterSeasonStats({}, {
    season: { year: 2026 },
    categories: [{
      displayName: 'Offensive',
      labels: ['GP', 'PTS', 'REB'],
      totals: [12, 24.5, 7.1]
    }]
  });

  assert.deepEqual(result, {
    seasonLabel: '2026',
    labels: ['GP', 'PTS', 'REB'],
    values: ['12', '24.5', '7.1']
  });
});

test('roster stats fall back to season rows from grouped athlete stats', () => {
  const result = normalizeRosterSeasonStats({}, {
    categories: [{
      displayName: 'Offensive',
      labels: ['GP', 'PTS'],
      statistics: [{
        season: { displayName: '2026 Regular Season' },
        stats: [12, 23.4]
      }]
    }]
  });

  assert.deepEqual(result, {
    seasonLabel: '2026 Regular Season',
    labels: ['GP', 'PTS'],
    values: ['12', '23.4']
  });
});

test('roster stats fall back to Core API athlete statistics', () => {
  const result = normalizeRosterSeasonStats({}, {}, {
    splits: {
      displayName: '2026 Season',
      categories: [{
        displayName: 'Offensive',
        stats: [
          { abbreviation: 'GP', displayValue: '12' },
          { abbreviation: 'PTS', perGameDisplayValue: '21.7' }
        ]
      }]
    }
  });

  assert.deepEqual(result, {
    seasonLabel: '2026 Season',
    labels: ['GP', 'PTS'],
    values: ['12', '21.7']
  });
});

test('roster stats return null when ESPN has no usable stats', () => {
  assert.equal(normalizeRosterSeasonStats({}, {}, {}), null);
});
