const test = require('node:test');
const assert = require('node:assert/strict');
const resolver = require('../streamResolver');

test('browser-fed manifest is normalized into the same catalog groups as the server resolver', () => {
  const result = resolver.buildAddonCatalogGroups({
    resources: ['catalog', 'stream'],
    catalogs: [
      { type: 'sport', id: 'sports_live', name: 'Live Now' },
      { type: 'sport', id: 'sports_basketball', name: 'Basketball' }
    ]
  });

  assert.equal(result.liveCatalog.id, 'sports_live');
  assert.ok(result.categories.some((group) => group.key === 'basketball'));
});

test('browser-fed catalog payload is normalized into Glass Scores catalog items', () => {
  const result = resolver.normalizeAddonCatalogItems(
    { type: 'sport', id: 'sports_live', name: 'Live Now' },
    0,
    { metas: [{ id: 'event-1', name: 'Kings vs Lakers', description: 'Live game', genres: ['basketball'] }] }
  );

  assert.equal(result.ok, true);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].id, 'event-1');
  assert.equal(result.items[0].isLiveNow, true);
});

test('browser-fed stream payload is sanitized and normalized before playback', () => {
  const result = resolver.normalizeAddonStreams(
    { type: 'sport', id: 'sports_live', name: 'Live Now' },
    'event-1',
    { streams: [{ name: 'HD', type: 'hls', url: 'https://cdn.example.com/live/index.m3u8' }] }
  );

  assert.equal(result.ok, true);
  assert.equal(result.eventId, 'event-1');
  assert.equal(result.streams.length, 1);
  assert.equal(result.streams[0].type, 'hls');
  assert.equal(result.streams[0].url, 'https://cdn.example.com/live/index.m3u8');
});
