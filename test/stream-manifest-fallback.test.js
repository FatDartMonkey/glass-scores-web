const test = require('node:test');
const assert = require('node:assert/strict');
const resolver = require('../streamResolver');

const LEGACY_FREE_MANIFEST_URL = 'https://sports.highfly.to/eyJmcmVlVXNlcklkIjoiM2JiZTQ3OTktY2RjOC00YTViLWEyODItZGQ0MzNiZDIwMjI2LmU0MDhmOGEzZmVhZTgwZWUifQ/manifest.json';
const CURRENT_MANIFEST_URL = 'https://sports.highfly.to/current-account/manifest.json';

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

test('falls back to the older free manifest after the configured manifest returns HTTP 403', async () => {
  resolver.clearResolverCache();
  const requested = [];
  const manifest = {
    resources: ['catalog', 'stream'],
    catalogs: [{ type: 'sport', id: 'sports_live', name: 'Live Now' }]
  };

  const result = await resolver.listAddonCatalogs({
    configPath: 'cloudflare:environment',
    defaultManifestUrl: CURRENT_MANIFEST_URL,
    forceRefresh: true,
    fetchImpl: async (url) => {
      requested.push(url);
      if (url === CURRENT_MANIFEST_URL) return jsonResponse({ error: 'forbidden' }, 403);
      if (url === LEGACY_FREE_MANIFEST_URL) return jsonResponse(manifest);
      throw new Error('Unexpected provider URL');
    }
  });

  assert.equal(result.ok, true);
  assert.equal(result.manifestFallbackUsed, true);
  assert.deepEqual(requested, [CURRENT_MANIFEST_URL, LEGACY_FREE_MANIFEST_URL]);
});

test('does not use the older free manifest when the configured manifest succeeds', async () => {
  resolver.clearResolverCache();
  const requested = [];
  const manifest = {
    resources: ['catalog', 'stream'],
    catalogs: [{ type: 'sport', id: 'sports_live', name: 'Live Now' }]
  };

  const result = await resolver.listAddonCatalogs({
    configPath: 'cloudflare:environment',
    defaultManifestUrl: CURRENT_MANIFEST_URL,
    forceRefresh: true,
    fetchImpl: async (url) => {
      requested.push(url);
      if (url === CURRENT_MANIFEST_URL) return jsonResponse(manifest);
      throw new Error('The fallback should not be requested');
    }
  });

  assert.equal(result.ok, true);
  assert.equal(result.manifestFallbackUsed, false);
  assert.deepEqual(requested, [CURRENT_MANIFEST_URL]);
});
