'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../public/sports-advanced-utils.js');

test('evaluateClutchGame detects close 4Q NBA game and ignores blowout', () => {
  const close = utils.evaluateClutchGame({
    id: '1', league: 'NBA', state: 'in', period: 4, clock: '1:18',
    away: { score: 102 }, home: { score: 104 }
  });
  assert.ok(close);
  assert.equal(close.isClutch, true);
  assert.equal(close.level, 'critical');
  assert.equal(close.margin, 2);

  const blowout = utils.evaluateClutchGame({
    id: '2', league: 'NBA', state: 'in', period: 4, clock: '1:18',
    away: { score: 82 }, home: { score: 118 }
  });
  assert.equal(blowout, null);
});

test('evaluateClutchGame detects late NFL one-score game and soccer stoppage', () => {
  const nfl = utils.evaluateClutchGame({
    id: '3', league: 'NFL', state: 'in', period: 4, clock: '1:45',
    away: { score: 21 }, home: { score: 24 }
  });
  assert.ok(nfl);
  assert.equal(nfl.level, 'critical');

  const soccer = utils.evaluateClutchGame({
    id: '4', league: 'SOCCER', state: 'in', shortDetail: "90+2'",
    away: { score: 1 }, home: { score: 1 }
  });
  assert.ok(soccer);
  assert.equal(soccer.isClutch, true);
  assert.equal(soccer.margin, 0);
});

test('sortGamesClutchFirst puts clutch live games before other live and upcoming games', () => {
  const sorted = utils.sortGamesClutchFirst([
    { id: 'pre', league: 'NBA', state: 'pre', date: '2027-01-02T22:00:00Z', away: {}, home: {} },
    { id: 'blow', league: 'NBA', state: 'in', period: 3, clock: '5:00', away: { score: 50 }, home: { score: 80 } },
    { id: 'cl', league: 'NBA', state: 'in', period: 4, clock: '0:42', away: { score: 108 }, home: { score: 109 } }
  ]);
  assert.equal(sorted[0].id, 'cl');
  assert.equal(sorted[1].id, 'blow');
  assert.equal(sorted[2].id, 'pre');
});

test('buildPlayoffBracketFromStandings builds projected NBA Play-In and First Round', () => {
  const rows = Array.from({ length: 12 }, (_, i) => ({
    id: String(i + 1), name: `Team ${i + 1}`, abbr: `T${i + 1}`, rank: i + 1, wins: 50 - i, losses: 10 + i
  }));
  const bracket = utils.buildPlayoffBracketFromStandings({ league: 'NBA', groups: [{ name: 'East', rows }] });
  assert.ok(bracket);
  assert.equal(bracket.projected, true);
  assert.equal(bracket.conferences[0].rounds[0].matchups[0].top.seed, 7);
  assert.equal(bracket.conferences[0].rounds[1].matchups[0].top.seed, 1);
  assert.equal(bracket.conferences[0].rounds[1].matchups[0].bottom.seed, 8);
});

test('parseWinProbabilitySeries normalizes 0-1 probabilities to percentages', () => {
  const out = utils.parseWinProbabilitySeries([
    { homeWinPercentage: 0.52, playText: 'Tip' },
    { homeWinPercentage: 0.785, playText: '3pt made' }
  ]);
  assert.equal(out.points.length, 2);
  assert.equal(out.latestHomePct, 78.5);
  assert.equal(out.points[1].awayPct, 21.5);
});
