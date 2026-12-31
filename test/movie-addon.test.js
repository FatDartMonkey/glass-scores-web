'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const api = require('../public/movie-addon.js');

test('configured Torrentio manifest keeps seed sorting and size limit for movies', () => {
  const key = randomUUID();
  const base = 'https://torrentio.strem.fun/sort=seeders|sizefilter=4GB|torbox=' + key;
  assert.equal(api.keyFrom(base + '/manifest.json'), key);
  assert.equal(api.keyFrom(base.replaceAll('|', '%7C') + '/manifest.json'), key);
  assert.equal(api.keyFrom(key), key);
  assert.equal(api.endpoint(key), base + '/manifest.json');
  assert.equal(api.endpoint(key, 'tt1234567'), base + '/stream/movie/tt1234567.json');
  assert.throws(() => api.keyFrom(base.replace('fun/', 'fun.invalid/') + '/manifest.json'));
  assert.throws(() => api.keyFrom(base.replace('https:', 'http:') + '/manifest.json'));
  assert.throws(() => api.endpoint(key, '../other'));
  assert.throws(() => api.endpoint('invalid'));
});

test('only movie metadata is kept, never stream fields', () => {
  assert.equal(api.catalogURL('a / b&c'), 'https://v3-cinemeta.strem.io/catalog/movie/top/search=a%20%2F%20b%26c.json');
  assert.ok(api.catalogURL('', 'Sci-Fi').endsWith('/genre=Sci-Fi.json'));
  assert.equal(api.movie({id: 'tt1234567', type: 'series', name: 'Show'}), null);
  const m = api.movie({id: 'tt1234567', name: 'Movie', releaseInfo: '2025', poster: 'javascript:void(0)', streams: [{}], url: 'private'});
  assert.equal(m.year, '2025');
  assert.equal(m.poster, '');
  assert.ok(!('streams' in m || 'url' in m));
});

test('source picker limits destinations and builds labels without credential or filename text', () => {
  const key = randomUUID();
  const url = 'https://torrentio.strem.fun/resolve/torbox/' + key + '/video';
  const sources = api.sources([
    { url, name: '[TB+] Torrentio 1080p', title: key + ' movie.mkv 2.4 GB HEVC' },
    { url }, { url: 'http://torrentio.strem.fun/play' }, { infoHash: 'abc' },
    { url: 'https://example.invalid' }, { url: 'https://cdn.torbox.app.invalid' },
    { url: 'https://cdn.torbox.app/play', behaviorHints: { proxyHeaders: {} } },
    { url: 'https://cdn.torbox.app/play', name: '720p' }
  ]);
  assert.equal(sources.length, 2);
  assert.equal(sources[0].quality, '1080p');
  assert.equal(sources[0].cached, true);
  assert.ok(sources[0].info.includes('2.4 GB'));
  assert.ok(!sources[0].info.includes(key));
});
