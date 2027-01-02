'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const gn = require('../public/game-night-utils.js');

test('normalizeGameNightPrefs validates intervals and defaults safely', () => {
  assert.deepEqual(gn.normalizeGameNightPrefs({}), { enabled: true, leadMinutes: 15, autoOpenMini: false });
  assert.equal(gn.normalizeGameNightPrefs({ leadMinutes: 30 }).leadMinutes, 30);
  assert.equal(gn.normalizeGameNightPrefs({ leadMinutes: 12 }).leadMinutes, 15);
  assert.equal(gn.normalizeGameNightPrefs({ autoOpenMini: true }).autoOpenMini, true);
});

test('parseFavoriteEntries supports string and object team formats', () => {
  const favs = gn.parseFavoriteEntries({
    favorites: [
      'NBA:2',
      { league: 'SOCCER', id: '360', name: 'Manchester United', abbr: 'MUN' },
      { league: 'NFL', id: '2', name: 'Buffalo Bills', abbr: 'BUF' }
    ]
  });
  assert.equal(favs.length, 3);
  assert.equal(favs[0].league, 'NBA');
  assert.equal(favs[0].id, '2');
  assert.equal(favs[1].abbr, 'MUN');
});

test('evaluateGameNightAlerts returns upcoming favorite games within lead window and respects snooze/dismiss', () => {
  const now = Date.parse('2027-01-02T20:00:00Z');
  const favorites = [{ league: 'NBA', id: '2', name: 'Boston Celtics', abbr: 'BOS' }];
  const games = [
    { id: 'g1', league: 'NBA', state: 'pre', date: '2027-01-02T20:10:00Z', home: { id: '2', name: 'Celtics', abbr: 'BOS' }, away: { id: '13', name: 'Lakers', abbr: 'LAL' } },
    { id: 'g2', league: 'NBA', state: 'pre', date: '2027-01-02T22:00:00Z', home: { id: '2', name: 'Celtics', abbr: 'BOS' }, away: { id: '14', name: 'Heat', abbr: 'MIA' } },
    { id: 'g3', league: 'NBA', state: 'pre', date: '2027-01-02T20:05:00Z', home: { id: '9', name: 'Warriors', abbr: 'GSW' }, away: { id: '10', name: 'Rockets', abbr: 'HOU' } }
  ];

  const a1 = gn.evaluateGameNightAlerts(games, favorites, { now, leadMinutes: 15 });
  assert.equal(a1.length, 1);
  assert.equal(a1[0].game.id, 'g1');
  assert.equal(a1[0].countdown, 'Starts in 10 min');

  const a2 = gn.evaluateGameNightAlerts(games, favorites, { now, leadMinutes: 5 });
  assert.equal(a2.length, 0);

  const aSnoozed = gn.evaluateGameNightAlerts(games, favorites, { now, leadMinutes: 15, snoozed: { 'NBA:g1': now + 60000 } });
  assert.equal(aSnoozed.length, 0);

  const aDismissed = gn.evaluateGameNightAlerts(games, favorites, { now, leadMinutes: 15, dismissed: new Set(['NBA:g1']) });
  assert.equal(aDismissed.length, 0);
});

test('evaluateGameNightAlerts prioritizes live favorite games and marks autoOpenEligible', () => {
  const now = Date.parse('2027-01-02T20:05:00Z');
  const favorites = [{ league: 'SOCCER', id: '359', name: 'Arsenal', abbr: 'ARS' }];
  const games = [
    { id: 's1', league: 'SOCCER', state: 'in', date: '2027-01-02T20:00:00Z', home: { id: '359', name: 'Arsenal', abbr: 'ARS' }, away: { id: '360', name: 'Man Utd', abbr: 'MUN' } }
  ];
  const alerts = gn.evaluateGameNightAlerts(games, favorites, { now, leadMinutes: 15 });
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].isLive, true);
  assert.equal(alerts[0].autoOpenEligible, true);
  assert.equal(alerts[0].countdown, 'LIVE NOW');
});
