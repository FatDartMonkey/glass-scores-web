'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const backup = require('../public/library-backup.js');

const dune = {
  id: 'tt1160419',
  type: 'movie',
  name: 'Dune',
  poster: 'https://images.metahub.space/poster/small/tt1160419/img',
  background: 'http://insecure.example/bg.jpg',
  year: '2021',
  genres: ['Sci-Fi', 'Adventure'],
  cast: ['Timothee Chalamet'],
  director: ['Denis Villeneuve'],
  trailers: ['8g18jFHCLXk', 'bad-id']
};

const andor = {
  id: 'tt9253284',
  type: 'series',
  name: 'Andor',
  poster: 'https://images.metahub.space/poster/small/tt9253284/img',
  year: '2022–2025'
};

test('buildBackupPayload and parseAndValidateBackup sanitize URLs, trailer IDs, and preferences', () => {
  const payload = backup.buildBackupPayload(
    {
      saved: [dune, { id: 'bad', name: 'Invalid' }, dune],
      watchedMovies: { tt1160419: true, badid: true },
      episodeState: {
        tt9253284: {
          watched: { '1:1': true, 'bad': true },
          progress: { '1:2': { time: 120, duration: 2400 } },
          last: { season: 1, episode: 2, time: 120, duration: 2400 }
        }
      },
      collections: [
        { id: 'sci-fi-favs', name: 'Sci-Fi Favs', items: [dune, andor, dune] }
      ],
      history: [{ movie: dune, time: 300, duration: 9000 }],
      recentSearches: ['Dune', 'Andor']
    },
    { start: 'movies', resume: true, rotate: false, streamMode: 'hdr', allow4kOnPc: false, autoSubtitles: true }
  );

  assert.equal(payload.app, 'glass-streams');
  assert.equal(payload.version, 1);

  const parsed = backup.parseAndValidateBackup(JSON.stringify(payload));
  assert.equal(parsed.summary.saved, 1);
  assert.equal(parsed.summary.watchedMovies, 1);
  assert.equal(parsed.summary.shows, 1);
  assert.equal(parsed.summary.collections, 1);
  assert.equal(parsed.library.saved[0].background, '');
  assert.deepEqual(parsed.library.saved[0].trailers, ['8g18jFHCLXk']);
  assert.deepEqual(parsed.library.collections[0].items.map(i => i.id), ['tt1160419', 'tt9253284']);
  assert.deepEqual(parsed.preferences, {
    start: 'movies',
    resume: true,
    rotate: false,
    streamMode: 'hdr',
    allow4kOnPc: false,
    autoSubtitles: true
  });
});

test('parseAndValidateBackup rejects empty, invalid JSON, wrong app, and oversized backups', () => {
  assert.throws(() => backup.parseAndValidateBackup(''), /empty/i);
  assert.throws(() => backup.parseAndValidateBackup('{oops'), /valid json/i);
  assert.throws(() => backup.parseAndValidateBackup(JSON.stringify({ app: 'other-app', library: {} })), /not a glass streams/i);
  assert.throws(() => backup.parseAndValidateBackup(JSON.stringify({ app: 'glass-streams' })), /no library data/i);
  assert.throws(() => backup.parseAndValidateBackup('x'.repeat(5 * 1024 * 1024 + 1)), /5 MB/i);
});

test('mergeLibraries supports both merge and replace modes without losing data', () => {
  const current = {
    saved: [dune],
    watchedMovies: { tt1160419: true },
    episodeState: {
      tt9253284: { watched: { '1:1': true }, progress: {}, last: { season: 1, episode: 1, time: 0, duration: 0 } }
    },
    collections: [{ id: 'favs', name: 'Favorites', items: [dune] }],
    history: [{ movie: dune, time: 100, duration: 1000 }],
    recentSearches: ['Dune']
  };
  const incoming = {
    saved: [andor, dune],
    watchedMovies: { tt0468569: true },
    episodeState: {
      tt9253284: { watched: { '1:2': true }, progress: { '1:3': { time: 50, duration: 2000 } }, last: { season: 1, episode: 2, time: 0, duration: 0 } }
    },
    collections: [
      { id: 'favs', name: 'Favorites', items: [andor] },
      { id: 'weekend', name: 'Weekend', items: [andor] }
    ],
    history: [{ movie: andor, time: 200, duration: 2000 }],
    recentSearches: ['Blade Runner', 'dune']
  };

  const merged = backup.mergeLibraries(current, incoming, 'merge');
  assert.deepEqual(merged.saved.map(i => i.id).sort(), ['tt1160419', 'tt9253284']);
  assert.deepEqual(merged.watchedMovies, { tt0468569: true, tt1160419: true });
  assert.deepEqual(merged.episodeState.tt9253284.watched, { '1:1': true, '1:2': true });
  assert.equal(merged.episodeState.tt9253284.progress['1:3'].time, 50);
  assert.equal(merged.collections.length, 2);
  assert.deepEqual(merged.collections[0].items.map(i => i.id), ['tt1160419', 'tt9253284']);
  assert.deepEqual(merged.recentSearches, ['Dune', 'Blade Runner']);

  const replaced = backup.mergeLibraries(current, incoming, 'replace');
  assert.deepEqual(replaced.watchedMovies, { tt0468569: true });
  assert.deepEqual(replaced.episodeState.tt9253284.watched, { '1:2': true });
});
