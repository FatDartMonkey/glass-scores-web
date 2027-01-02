'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../public/sports-hub-utils.js');

test('sortStandingsRows orders NBA by rank and NFL by playoffSeed', () => {
  const nba = [
    { name: 'B', rank: 3 },
    { name: 'A', rank: 1 },
    { name: 'C', rank: null }
  ];
  assert.deepEqual(utils.sortStandingsRows(nba, 'NBA').map(r => r.name), ['A', 'B', 'C']);

  const nfl = [
    { name: 'Wildcard', rank: 1, playoffSeed: '5' },
    { name: 'TopSeed', rank: 2, playoffSeed: '1' }
  ];
  assert.deepEqual(utils.sortStandingsRows(nfl, 'NFL').map(r => r.name), ['TopSeed', 'Wildcard']);
});

test('sortStandingsRows falls back to points desc for soccer when rank missing', () => {
  const clubs = [
    { name: 'Mid', points: '30' },
    { name: 'Top', points: '42' },
    { name: 'Low', points: '18' }
  ];
  assert.deepEqual(utils.sortStandingsRows(clubs, 'SOCCER').map(r => r.name), ['Top', 'Mid', 'Low']);
});

test('standingsColumnsForLeague returns soccer GP/W-D-L/GD/PTS and formats diff', () => {
  const cols = utils.standingsColumnsForLeague('SOCCER');
  assert.deepEqual(cols.map(c => c.label), ['GP', 'W-D-L', 'GD', 'PTS']);
  const row = { played: '20', wins: '14', ties: '3', losses: '3', diff: '22', points: '45' };
  assert.equal(cols[1].value(row), '14-3-3');
  assert.equal(cols[2].value(row), '+22');
  assert.equal(cols[3].value(row), '45');
  assert.equal(utils.formatDiff('+15'), '+15');
  assert.equal(utils.formatDiff('-5'), '-5');
  assert.equal(utils.formatDiff('0'), '0');
});

test('filterStandingsGroups matches team name, abbr, or group name', () => {
  const groups = [
    { name: 'Eastern Conference', rows: [{ name: 'Boston Celtics', abbr: 'BOS' }, { name: 'Miami Heat', abbr: 'MIA' }] },
    { name: 'Western Conference', rows: [{ name: 'Denver Nuggets', abbr: 'DEN' }] }
  ];
  assert.equal(utils.filterStandingsGroups(groups, 'celtics').length, 1);
  assert.equal(utils.filterStandingsGroups(groups, 'celtics')[0].rows[0].abbr, 'BOS');
  assert.equal(utils.filterStandingsGroups(groups, 'western')[0].rows.length, 1);
  assert.equal(utils.filterStandingsGroups(groups, '').length, 2);
});

test('filterScheduleGames & groupScheduleGames handle status, league, query, and grouping', () => {
  const games = [
    { id: '1', league: 'NBA', state: 'post', date: '2027-01-02T01:00:00Z', home: { name: 'Lakers', abbr: 'LAL' }, away: { name: 'Heat', abbr: 'MIA' } },
    { id: '2', league: 'NBA', state: 'in', date: '2027-01-02T03:00:00Z', home: { name: 'Celtics', abbr: 'BOS' }, away: { name: 'Knicks', abbr: 'NYK' } },
    { id: '3', league: 'NFL', state: 'pre', date: '2027-01-02T20:00:00Z', home: { name: 'Bills', abbr: 'BUF' }, away: { name: 'Chiefs', abbr: 'KC' } }
  ];
  assert.deepEqual(utils.filterScheduleGames(games, { status: 'live' }).map(g => g.id), ['2']);
  assert.deepEqual(utils.filterScheduleGames(games, { league: 'NFL' }).map(g => g.id), ['3']);
  assert.deepEqual(utils.filterScheduleGames(games, { query: 'bos' }).map(g => g.id), ['2']);

  const counts = utils.countGamesByLeague(games);
  assert.equal(counts[''].total, 3);
  assert.equal(counts[''].live, 1);
  assert.equal(counts.NBA.total, 2);
  assert.equal(counts.NBA.live, 1);

  const byTime = utils.groupScheduleGames(games, 'time', { NBA: 'NBA', NFL: 'NFL' }, ['NBA', 'NFL']);
  assert.deepEqual(byTime.map(b => b.key), ['live', 'upcoming', 'final']);

  const byLeague = utils.groupScheduleGames(games, 'league', { NBA: 'NBA', NFL: 'NFL' }, ['NBA', 'NFL']);
  assert.deepEqual(byLeague.map(b => b.key), ['live', 'NBA', 'NFL']);
});

test('splitTeamSchedule puts live first, upcoming asc, recent desc', () => {
  const schedule = [
    { id: 'r1', state: 'post', date: '2026-12-20T00:00:00Z', home: {}, away: {} },
    { id: 'r2', state: 'post', date: '2026-12-28T00:00:00Z', home: {}, away: {} },
    { id: 'u2', state: 'pre', date: '2027-01-10T00:00:00Z', home: {}, away: {} },
    { id: 'u1', state: 'pre', date: '2027-01-03T00:00:00Z', home: {}, away: {} },
    { id: 'l1', state: 'in', date: '2027-01-02T00:00:00Z', home: {}, away: {} }
  ];
  assert.deepEqual(utils.splitTeamSchedule(schedule, 'upcoming').map(g => g.id), ['l1', 'u1', 'u2']);
  assert.deepEqual(utils.splitTeamSchedule(schedule, 'recent').map(g => g.id), ['r2', 'r1']);
  assert.deepEqual(utils.splitTeamSchedule(schedule, 'all').map(g => g.id), ['l1', 'u1', 'u2', 'r2', 'r1']);
});

test('dayOffsetFromIsoDate and toIsoDateInput round-trip cleanly', () => {
  const ref = new Date(2027, 0, 2, 12, 0, 0);
  assert.equal(utils.toIsoDateInput(ref), '2027-01-02');
  assert.equal(utils.dayOffsetFromIsoDate('2027-01-02', ref), 0);
  assert.equal(utils.dayOffsetFromIsoDate('2027-01-05', ref), 3);
  assert.equal(utils.dayOffsetFromIsoDate('2027-01-01', ref), -1);
  assert.equal(utils.dayOffsetFromIsoDate('invalid', ref), null);
});
