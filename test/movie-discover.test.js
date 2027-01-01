'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const addon = require('../public/movie-addon.js');
const discover = require('../public/movie-discover.js');

test('catalogURL supports year, imdbRating, and skip pagination without breaking defaults', () => {
  assert.equal(addon.catalogURL('', '', 'movie'), 'https://v3-cinemeta.strem.io/catalog/movie/top.json');
  assert.equal(
    addon.catalogURL('', '2026', 'movie', { catalogId: 'year', skip: 50 }),
    'https://v3-cinemeta.strem.io/catalog/movie/year/genre=2026&skip=50.json'
  );
  assert.equal(
    addon.catalogURL('', 'Sci-Fi', 'series', { catalogId: 'imdbRating', skip: 100 }),
    'https://v3-cinemeta.strem.io/catalog/series/imdbRating/genre=Sci-Fi&skip=100.json'
  );
  assert.equal(
    addon.catalogURL('', '', 'movie', { catalogId: 'invalid', skip: -5 }),
    'https://v3-cinemeta.strem.io/catalog/movie/top.json'
  );
});

test('sortItems sorts by newest, oldest, rating (with RT override), title, and runtime', () => {
  const sample = [
    { id: 'tt1', type: 'movie', name: 'Bravo', year: '2018', rating: '7.2', runtime: '140 min' },
    { id: 'tt2', type: 'movie', name: 'Alpha', year: '2025', rating: '6.8', runtime: '95 min' },
    { id: 'tt3', type: 'movie', name: 'Charlie', year: '1999', rating: '8.7', runtime: '2h 10m' }
  ];

  assert.deepEqual(discover.sortItems(sample, 'popular').map(x => x.id), ['tt1', 'tt2', 'tt3']);
  assert.deepEqual(discover.sortItems(sample, 'newest').map(x => x.id), ['tt2', 'tt1', 'tt3']);
  assert.deepEqual(discover.sortItems(sample, 'oldest').map(x => x.id), ['tt3', 'tt1', 'tt2']);
  assert.deepEqual(discover.sortItems(sample, 'rating').map(x => x.id), ['tt3', 'tt1', 'tt2']);
  assert.deepEqual(discover.sortItems(sample, 'title').map(x => x.id), ['tt2', 'tt1', 'tt3']);
  assert.deepEqual(discover.sortItems(sample, 'runtime').map(x => x.id), ['tt2', 'tt3', 'tt1']);

  const rtMap = new Map([['tt2', { rt: 96, fresh: true }]]);
  assert.deepEqual(discover.sortItems(sample, 'rating', rtMap).map(x => x.id), ['tt2', 'tt3', 'tt1']);
});

test('filterItems filters by type, genre, minRating, decade, and query', () => {
  const sample = [
    { id: 'tt1', type: 'movie', name: 'Dune', year: '2021', rating: '8.0', genres: ['Sci-Fi', 'Adventure'] },
    { id: 'tt2', type: 'movie', name: 'Blade Runner', year: '1982', rating: '8.1', genres: ['Sci-Fi', 'Thriller'] },
    { id: 'tt3', type: 'series', name: 'Andor', year: '2022–2025', rating: '8.4', genres: ['Sci-Fi', 'Action'] },
    { id: 'tt4', type: 'movie', name: 'Okay Comedy', year: '2023', rating: '5.5', genres: ['Comedy'] }
  ];

  assert.deepEqual(discover.filterItems(sample, { type: 'movie', genre: 'Sci-Fi' }).map(x => x.id), ['tt1', 'tt2']);
  assert.deepEqual(discover.filterItems(sample, { minRating: 7 }).map(x => x.id), ['tt1', 'tt2', 'tt3']);
  assert.deepEqual(discover.filterItems(sample, { decade: '2020s', type: 'movie' }).map(x => x.id), ['tt1', 'tt4']);
  assert.deepEqual(discover.filterItems(sample, { decade: '1980s' }).map(x => x.id), ['tt2']);
  assert.deepEqual(discover.filterItems(sample, { query: 'runner' }).map(x => x.id), ['tt2']);
  assert.deepEqual(discover.filterItems(sample, { excludeIds: new Set(['tt1', 'tt2', 'tt3']) }).map(x => x.id), ['tt4']);
});

test('franchise matching filters cleanly and identifies franchises for detail pages', () => {
  const johnWick = discover.FRANCHISES.find(f => f.id === 'john-wick');
  const results = [
    { id: 'tt1', type: 'movie', name: 'John Wick', year: '2014' },
    { id: 'tt2', type: 'movie', name: 'John Wick: Chapter 4', year: '2023' },
    { id: 'tt3', type: 'movie', name: 'Random Action Flick', year: '2020' },
    { id: 'tt4', type: 'movie', name: 'John Wick: Chapter 3 - Parabellum: HBO First Look', year: '2019' },
    { id: 'tt5', type: 'movie', name: 'John Wick 3: Truth Serum', year: '2019' },
    { id: 'tt6', type: 'movie', name: 'Like John Wick', year: '2024' },
    { id: 'tt1', type: 'movie', name: 'John Wick', year: '2014' }
  ];
  assert.deepEqual(discover.filterFranchiseResults(results, johnWick).map(x => x.id), ['tt1', 'tt2']);

  assert.equal(discover.findFranchiseForItem({ type: 'movie', name: 'Star Wars: Episode V - The Empire Strikes Back' })?.id, 'star-wars');
  assert.equal(discover.findFranchiseForItem({ type: 'movie', name: 'The Dark Knight' })?.id, 'batman');
  assert.equal(discover.findFranchiseForItem({ type: 'movie', name: 'Dune: Part Two' })?.id, 'dune');
  assert.equal(discover.findFranchiseForItem({ type: 'movie', name: 'Completely Original Movie' }), null);
});

test('computeSimilar ranks genre overlap, matching type, and era proximity', () => {
  const target = { id: 't0', type: 'movie', name: 'Target', year: '2022', rating: '8.0', genres: ['Sci-Fi', 'Action'] };
  const pool = [
    target,
    { id: 't1', type: 'movie', name: 'Both Genres Close Year', year: '2023', rating: '7.9', genres: ['Sci-Fi', 'Action'] },
    { id: 't2', type: 'movie', name: 'One Genre Old', year: '1985', rating: '6.0', genres: ['Sci-Fi'] },
    { id: 't3', type: 'movie', name: 'No Overlap', year: '2022', rating: '9.0', genres: ['Romance', 'Drama'] },
    { id: 't4', type: 'series', name: 'Series Both Genres', year: '2022', rating: '8.2', genres: ['Sci-Fi', 'Action'] }
  ];
  const sim = discover.computeSimilar(target, pool, 5);
  assert.deepEqual(sim.map(x => x.id), ['t1', 't4', 't2']);
});

test('pickSurprise excludes watched items and respects minimum rating', () => {
  const pool = [
    { id: 'w1', rating: '8.5' },
    { id: 'low', rating: '5.0' },
    { id: 'good', rating: '7.8' }
  ];
  const picked = discover.pickSurprise(pool, { excludeIds: new Set(['w1']), minRating: 6.5, rng: () => 0 });
  assert.equal(picked.id, 'good');
  assert.equal(discover.pickSurprise([]), null);
});

test('buildDiscoverHash and parseDiscoverHash round-trip cleanly', () => {
  const hash = discover.buildDiscoverHash({
    mode: 'genre',
    genre: 'Sci-Fi',
    feed: 'imdbRating',
    sort: 'rating',
    minRating: 7,
    decade: '2020s'
  });
  assert.equal(hash, '#discover?genre=Sci-Fi&feed=imdbRating&sort=rating&minRating=7&decade=2020s');
  const parsed = discover.parseDiscoverHash(hash);
  assert.equal(parsed.mode, 'genre');
  assert.equal(parsed.genre, 'Sci-Fi');
  assert.equal(parsed.feed, 'imdbRating');
  assert.equal(parsed.sort, 'rating');
  assert.equal(parsed.minRating, 7);
  assert.equal(parsed.decade, '2020s');

  const fHash = discover.buildDiscoverHash({ mode: 'franchise', franchise: 'john-wick', sort: 'oldest' });
  const fParsed = discover.parseDiscoverHash(fHash);
  assert.equal(fParsed.mode, 'franchise');
  assert.equal(fParsed.franchise, 'john-wick');
  assert.equal(fParsed.sort, 'oldest');
});
