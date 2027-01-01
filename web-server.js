'use strict';

const http = require('node:http');
const crypto = require('node:crypto');
const net = require('node:net');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');
const apiCore = require('./boxing-hook');
const { createCastRelay } = require('./cast-relay');
const {
  ensureStreamConfig,
  resolveStream,
  resolveGameRecap,
  listAddonCatalogs,
  getAddonCatalogItems,
  resolveAddonCatalogItem,
  buildAddonCatalogGroups,
  normalizeAddonCatalogItems,
  normalizeAddonStreams,
  clearResolverCache,
  getStreamResolverDiagnostics,
  withProviderRequestContext
} = require('./streamResolver');

const PORT = Number(
  process.env.DEFAULT_APP_PORT ||
  (process.env.PORT && process.env.PORT !== process.env.NGINX_PORT ? process.env.PORT : 3000)
) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.resolve(process.env.GLASS_SCORES_DATA_DIR || path.join(__dirname, 'server-data'));
const CONFIG_PATH = path.join(DATA_DIR, 'sportsAddonConfig.json');
const MAX_BODY_BYTES = 64 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};

const allowedMethods = new Set(apiCore.channels);
const rateLimits = new Map();

function json(res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload));
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(body);
}

function getClientKey(req) {
  // Render routes public traffic through Cloudflare. On Render, use the
  // Cloudflare-provided visitor IP rather than the shared proxy socket IP.
  if (String(process.env.RENDER || '').toLowerCase() === 'true') {
    const clientIp = String(req.headers['cf-connecting-ip'] || '').trim();
    if (clientIp && net.isIP(clientIp)) return clientIp;
  }

  // Local and direct deployments use the actual TCP peer address.
  return req.socket?.remoteAddress || 'unknown';
}

function getStreamClientKey(req) {
  const supplied = String(req.headers['x-stream-client-id'] || '').trim();
  if (/^[a-zA-Z0-9_-]{16,128}$/.test(supplied)) return 'browser:' + supplied;
  return 'ip:' + getClientKey(req);
}

const MAX_RATE_LIMIT_BUCKETS = 5000;
let lastRateLimitPruneAt = 0;

function pruneRateLimitBuckets(now = Date.now()) {
  if (rateLimits.size < MAX_RATE_LIMIT_BUCKETS && now - lastRateLimitPruneAt < 30_000) return;
  lastRateLimitPruneAt = now;
  for (const [key, value] of rateLimits) {
    if (!value || value.resetAt <= now) rateLimits.delete(key);
  }
  while (rateLimits.size >= MAX_RATE_LIMIT_BUCKETS) {
    const oldestKey = rateLimits.keys().next().value;
    if (oldestKey === undefined) break;
    rateLimits.delete(oldestKey);
  }
}

function allowRequest(req, bucket, limit, windowMs = 60_000) {
  const key = `${bucket}:${getClientKey(req)}`;
  const now = Date.now();
  const old = rateLimits.get(key);
  const state = old && old.resetAt > now ? old : { count: 0, resetAt: now + windowMs };
  state.count += 1;
  if (!old || old.resetAt <= now) pruneRateLimitBuckets(now);
  rateLimits.set(key, state);
  if (rateLimits.size > MAX_RATE_LIMIT_BUCKETS) pruneRateLimitBuckets(now);
  return state.count <= limit;
}

const castRelay = createCastRelay({ allowRequest });

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let settled = false;
    let oversized = false;
    const chunks = [];

    const fail = (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };

    req.on('data', (chunk) => {
      if (settled || oversized) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        oversized = true;
        chunks.length = 0;
        fail(Object.assign(new Error('Request body is too large.'), { statusCode: 413 }));
        // Keep draining the request so the server can send a clean 413 response.
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled || oversized) return;
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        const value = text ? JSON.parse(text) : {};
        settled = true;
        resolve(value);
      } catch (_) {
        fail(Object.assign(new Error('Request body must be valid JSON.'), { statusCode: 400 }));
      }
    });

    req.on('aborted', () => fail(Object.assign(new Error('Request was aborted.'), { statusCode: 400 })));
    req.on('error', fail);
  });
}

async function handleApi(req, res, url) {
  if (url.pathname.startsWith('/api/cast/relay/')) {
    return castRelay.handleRequest(req, res, url);
  }

  if (url.pathname === '/api/analytics/config' && req.method === 'GET') {
    const configuredId = String(process.env.GA_MEASUREMENT_ID || '').trim();
    const measurementId = /^G-[A-Z0-9]+$/i.test(configuredId) ? configuredId : '';
    json(res, 200, { ok: true, enabled: !!measurementId, measurementId });
    return true;
  }

  if (url.pathname === '/api/health' && req.method === 'GET') {
    let configExists = false;
    try { configExists = fs.existsSync(CONFIG_PATH); } catch (_) {}
    json(res, 200, {
      ok: true,
      service: 'glass-scores-web',
      version: '2.1.0',
      streamingConfigured: !!process.env.SPORTS_ADDON_MANIFEST_URL || configExists
    });
    return true;
  }

  if (url.pathname === '/api/auth/session' && req.method === 'GET') {
    json(res, 200, { ok: true, required: false, authenticated: true });
    return true;
  }

  if ((url.pathname === '/api/auth/login' || url.pathname === '/api/auth/logout') && req.method === 'POST') {
    json(res, 200, { ok: true, required: false });
    return true;
  }
  if (url.pathname === '/api/stream/diagnostics' && req.method === 'GET') {
    json(res, 200, {
      ok: true,
      resolver: getStreamResolverDiagnostics(),
      relay: castRelay.getDiagnostics()
    });
    return true;
  }

  if (url.pathname === '/api/cast/session' && req.method === 'POST') {
    const body = await readJson(req);
    castRelay.createSession(req, res, body);
    return true;
  }

  if (url.pathname === '/api/call' && req.method === 'POST') {
    if (!allowRequest(req, 'api', 180)) {
      json(res, 429, { ok: false, error: 'Too many requests. Please wait a moment and try again.' });
      return true;
    }
    const body = await readJson(req);
    const method = String(body.method || '');
    const args = Array.isArray(body.args) ? body.args : [];
    if (!allowedMethods.has(method)) {
      json(res, 400, { ok: false, error: 'Unsupported Glass Scores API operation.' });
      return true;
    }
    if (args.length > 5) {
      json(res, 400, { ok: false, error: 'Too many API arguments.' });
      return true;
    }
    try {
      const result = await apiCore.invoke(method, args);
      json(res, 200, result);
    } catch (error) {
      json(res, 200, { ok: false, error: String(error?.message || 'Sports data request failed.') });
    }
    return true;
  }


  if (url.pathname.startsWith('/api/movies/')) {
    return handleSharedMovies(req, res, url);
  }

  if (url.pathname === '/api/scores/batch' && req.method === 'POST') {
    if (!allowRequest(req, 'scores-batch', 60)) {
      json(res, 429, { ok: false, error: 'Too many scoreboard batches. Please wait a moment and try again.' });
      return true;
    }
    const body = await readJson(req);
    if (!Array.isArray(body.requests) || body.requests.length < 1 || body.requests.length > 20) {
      json(res, 400, { ok: false, error: 'A batch must contain between 1 and 20 scoreboard requests.' });
      return true;
    }
    const validLeagues = new Set(['NBA', 'NFL', 'CBB', 'CFB', 'MLB', 'SOCCER', 'UFC']);
    const requests = [];
    for (const item of body.requests) {
      const league = String((item && item.league) || '').trim().toUpperCase();
      const date = String((item && item.date) || '').trim();
      if (!validLeagues.has(league) || !/^\d{8}$/.test(date)) {
        json(res, 400, { ok: false, error: 'Each scoreboard request requires a supported league and YYYYMMDD date.' });
        return true;
      }
      const competitionId = league === 'SOCCER'
        ? String((item && item.competitionId) || '').trim().slice(0, 100)
        : '';
      requests.push({ league, date, competitionId });
    }
    const results = new Array(requests.length);
    let cursor = 0;
    const workers = Array.from({ length: Math.min(6, requests.length) }, async () => {
      while (cursor < requests.length) {
        const index = cursor++;
        const item = requests[index];
        const args = [item.league, item.date, item.competitionId || undefined];
        try {
          const result = await apiCore.invoke('scores:fetch-league', args);
          results[index] = { league: item.league, date: item.date, result };
        } catch (error) {
          results[index] = {
            league: item.league,
            date: item.date,
            result: { ok: false, error: String((error && error.message) || 'Scoreboard request failed.') }
          };
        }
      }
    });
    await Promise.all(workers);
    json(res, 200, { ok: true, results });
    return true;
  }

  if (url.pathname === '/api/streams/browser-config' && req.method === 'GET') {
    if (!allowRequest(req, 'stream-browser-config', 20)) {
      json(res, 429, { ok: false, error: 'Too many Sports Streams configuration requests.' });
      return true;
    }
    const raw = String(process.env.SPORTS_ADDON_MANIFEST_URL || '').trim().replace(/^(['"])(.*)\1$/, '$2').trim();
    let parsed = null;
    try { parsed = new URL(raw); } catch (_) {}
    const host = parsed ? parsed.hostname.toLowerCase() : '';
    const isHighfly = host === 'highfly.to' || host.endsWith('.highfly.to') ||
      host === 'highfly.is' || host.endsWith('.highfly.is');
    const valid = !!(parsed && parsed.protocol === 'https:' &&
      isHighfly &&
      parsed.pathname.toLowerCase().endsWith('/manifest.json'));
    if (!raw) {
      json(res, 503, { ok: false, error: 'Sports Streams is not configured. Set SPORTS_ADDON_MANIFEST_URL in environment secrets.' });
      return true;
    }
    if (!valid) {
      json(res, 503, { ok: false, error: 'Sports Streams manifest configuration is invalid.' });
      return true;
    }
    json(res, 200, { ok: true, manifestUrl: raw });
    return true;
  }

  if (url.pathname === '/api/streams/browser/process-manifest' && req.method === 'POST') {
    if (!allowRequest(req, 'stream-browser-manifest', 60)) {
      json(res, 429, { ok: false, error: 'Too many manifest processing requests.' });
      return true;
    }
    const body = await readJson(req);
    const manifest = body.manifest;
    if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest) ||
        !Array.isArray(manifest.resources) || !Array.isArray(manifest.catalogs)) {
      json(res, 400, { ok: false, reason: 'INVALID_MANIFEST', message: 'The provider did not return a valid Stremio manifest.' });
      return true;
    }
    const resources = manifest.resources.map((item) => typeof item === 'string' ? item : String((item && item.name) || ''));
    if (!resources.includes('catalog') || !resources.includes('stream')) {
      json(res, 422, { ok: false, reason: 'ADDON_UNSUPPORTED', message: 'The addon must expose both catalog and stream resources.' });
      return true;
    }
    json(res, 200, { ok: true, ...buildAddonCatalogGroups(manifest) });
    return true;
  }

  if (url.pathname === '/api/streams/browser/process-catalog' && req.method === 'POST') {
    if (!allowRequest(req, 'stream-browser-catalog', 120)) {
      json(res, 429, { ok: false, error: 'Too many catalog processing requests.' });
      return true;
    }
    const body = await readJson(req);
    json(res, 200, normalizeAddonCatalogItems(body.catalog, body.skip, body.payload));
    return true;
  }

  if (url.pathname === '/api/streams/browser/process-streams' && req.method === 'POST') {
    if (!allowRequest(req, 'stream-browser-streams', 120)) {
      json(res, 429, { ok: false, error: 'Too many stream processing requests.' });
      return true;
    }
    const body = await readJson(req);
    const processed = normalizeAddonStreams(body.catalog, body.metaId, body.payload);
    json(res, 200, castRelay.registerSources(processed));
    return true;
  }

  const streamOptions = {
    configPath: CONFIG_PATH,
    defaultManifestUrl: process.env.SPORTS_ADDON_MANIFEST_URL || '',
    fetchImpl: (target, init) => fetch(target, init)
  };

  if (url.pathname === '/api/streams/catalogs' && req.method === 'GET') {
    if (!allowRequest(req, 'stream-catalogs', 30)) {
      json(res, 429, { ok: false, reason: 'RATE_LIMITED', message: 'Too many catalog refreshes. Wait a moment and try again.' });
      return true;
    }
    try {
      await fs.promises.mkdir(DATA_DIR, { recursive: true });
      await ensureStreamConfig(CONFIG_PATH, process.env.SPORTS_ADDON_MANIFEST_URL || '');
      const forceRefresh = url.searchParams.get('force') === '1';
      if (forceRefresh) clearResolverCache();
      const result = await withProviderRequestContext(
        { clientId: getStreamClientKey(req), priority: 5 },
        () => listAddonCatalogs({ ...streamOptions, forceRefresh })
      );
      json(res, 200, result);
    } catch (error) {
      json(res, 200, { ok: false, reason: 'CATALOGS_UNAVAILABLE', message: String(error?.message || 'Could not load Sports Streams catalogs.') });
    }
    return true;
  }

  if (url.pathname === '/api/streams/catalog' && req.method === 'POST') {
    if (!allowRequest(req, 'stream-catalog-items', 60)) {
      json(res, 429, { ok: false, reason: 'RATE_LIMITED', message: 'Too many catalog requests. Wait a moment and try again.' });
      return true;
    }
    const body = await readJson(req);
    try {
      await fs.promises.mkdir(DATA_DIR, { recursive: true });
      await ensureStreamConfig(CONFIG_PATH, process.env.SPORTS_ADDON_MANIFEST_URL || '');
      const result = await withProviderRequestContext(
        { clientId: getStreamClientKey(req), priority: 5 },
        () => getAddonCatalogItems(
          body.catalogId,
          body.catalogType || 'sport',
          body.skip || 0,
          body.search || '',
          streamOptions
        )
      );
      json(res, 200, result);
    } catch (error) {
      json(res, 200, { ok: false, reason: 'CATALOG_FETCH_FAILED', message: String(error?.message || 'Could not load catalog entries.') });
    }
    return true;
  }

  if (url.pathname === '/api/streams/resolve' && req.method === 'POST') {
    if (!allowRequest(req, 'stream-item-resolve', 12)) {
      json(res, 429, { ok: false, reason: 'RATE_LIMITED', message: 'Too many stream lookups. Please wait before trying again.' });
      return true;
    }
    const body = await readJson(req);
    try {
      await fs.promises.mkdir(DATA_DIR, { recursive: true });
      await ensureStreamConfig(CONFIG_PATH, process.env.SPORTS_ADDON_MANIFEST_URL || '');
      const result = await withProviderRequestContext(
        { clientId: getStreamClientKey(req), priority: 7 },
        () => resolveAddonCatalogItem(
          body.catalogId,
          body.catalogType || 'sport',
          body.metaId,
          streamOptions
        )
      );
      json(res, 200, castRelay.registerSources(result));
    } catch (error) {
      json(res, 200, { ok: false, reason: 'STREAM_LOOKUP_FAILED', message: String(error?.message || 'Could not resolve this event.') });
    }
    return true;
  }

  if (url.pathname === '/api/stream/resolve' && req.method === 'POST') {
    if (!allowRequest(req, 'stream', 60)) {
      json(res, 429, {
        ok: false,
        reason: 'RATE_LIMITED',
        message: 'Too many stream lookups. Please wait before trying again.'
      });
      return true;
    }
    const body = await readJson(req);
    const game = body.game && typeof body.game === 'object' ? body.game : null;
    if (!game) {
      json(res, 400, { ok: false, reason: 'INVALID_GAME', message: 'A valid game selection is required.' });
      return true;
    }
    try {
      await fs.promises.mkdir(DATA_DIR, { recursive: true });
      await ensureStreamConfig(CONFIG_PATH, process.env.SPORTS_ADDON_MANIFEST_URL || '');
      const result = await resolveStream(game, {
        configPath: CONFIG_PATH,
        defaultManifestUrl: process.env.SPORTS_ADDON_MANIFEST_URL || '',
        allowAnyLiveFallback: false,
        clientId: getStreamClientKey(req),
        forceRefresh: body.forceRefresh === true,
        fetchImpl: (target, init) => fetch(target, init)
      });
      const registered = castRelay.registerSources(result);
      // Do not disclose server file paths or the configured manifest URL to the browser.
      const safe = { ...registered };
      delete safe.configPath;
      if (!safe.ok && !process.env.SPORTS_ADDON_MANIFEST_URL && !fs.existsSync(CONFIG_PATH)) {
        safe.reason = 'CONFIG_REQUIRED';
        safe.message = 'The stream provider has not been configured for this web app.';
      }
      json(res, 200, safe);
    } catch (error) {
      json(res, 200, {
        ok: false,
        reason: 'RESOLVE_ERROR',
        message: String(error?.message || 'The stream provider could not be reached.')
      });
    }
    return true;
  }

  if (url.pathname === '/api/stream/recap' && req.method === 'POST') {
    if (!allowRequest(req, 'stream-recap', 12)) {
      json(res, 429, {
        ok: false,
        reason: 'RATE_LIMITED',
        message: 'Too many recap lookups. Please wait before trying again.'
      });
      return true;
    }
    const body = await readJson(req);
    const game = body.game && typeof body.game === 'object' ? body.game : null;
    if (!game) {
      json(res, 400, { ok: false, reason: 'INVALID_GAME', message: 'A valid completed game is required.' });
      return true;
    }
    try {
      await fs.promises.mkdir(DATA_DIR, { recursive: true });
      await ensureStreamConfig(CONFIG_PATH, process.env.SPORTS_ADDON_MANIFEST_URL || '');
      const result = await withProviderRequestContext(
        { clientId: getStreamClientKey(req), priority: 6, forceRefresh: body.forceRefresh === true },
        () => resolveGameRecap({ ...game, state: 'post' }, {
          configPath: CONFIG_PATH,
          defaultManifestUrl: process.env.SPORTS_ADDON_MANIFEST_URL || '',
          clientId: getStreamClientKey(req),
          forceRefresh: body.forceRefresh === true,
          fetchImpl: (target, init) => fetch(target, init)
        })
      );
      const registered = castRelay.registerSources(result);
      const safe = { ...registered };
      delete safe.configPath;
      json(res, 200, safe);
    } catch (error) {
      json(res, 200, {
        ok: false,
        reason: 'RECAP_RESOLVE_ERROR',
        message: String(error?.message || 'The game recap could not be resolved.')
      });
    }
    return true;
  }

  if (url.pathname.startsWith('/api/')) {
    json(res, 404, { ok: false, error: 'API endpoint not found.' });
    return true;
  }
  return false;
}

// Shared TorBox movie proxy (matches functions/api/[[path]].js)
function isSafeMovieMediaUrl(rawUrl) {
  let target;
  try { target = new URL(String(rawUrl || '')); } catch (_) { return false; }
  if (target.protocol !== 'https:' || target.username || target.password ||
      (target.port && target.port !== '443') || !target.hostname) return false;
  const host = target.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') ||
      host.endsWith('.internal') || host.endsWith('.test') || host.endsWith('.invalid') ||
      host.endsWith('.example') || host.includes(':')) return false;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) {
    const parts = host.split('.').map(Number);
    if (parts.some((p) => p < 0 || p > 255)) return false;
    const [a, b, c] = parts;
    if (a === 0 || a === 10 || a === 127 || a >= 224 ||
        (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 0 || b === 168)) ||
        (a === 192 && b === 88 && c === 99) || (a === 198 && (b === 18 || b === 19 || b === 51)) ||
        (a === 203 && b === 0 && c === 113)) return false;
  }
  return true;
}

function movieTokenKey(secret) {
  return crypto.createHash('sha256').update('glass-movie-direct-v2:' + secret).digest();
}

function encryptMovieToken(payload, secret) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', movieTokenKey(secret), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, data]).toString('base64url');
}

function decryptMovieToken(token, secret) {
  try {
    const raw = Buffer.from(String(token || ''), 'base64url');
    if (raw.length < 29) return null;
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const data = raw.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', movieTokenKey(secret), iv);
    decipher.setAuthTag(tag);
    const parsed = JSON.parse(Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8'));
    if (!parsed || Number(parsed.expiresAt) <= Date.now()) return null;
    return parsed;
  } catch (_) {
    return null;
  }
}

function extractTorboxKeyFromEnv(envObj) {
  const uuidPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
  const candidates = [
    envObj.GLASS_MOVIE_TORBOX_KEY,
    envObj.TORRENTIO_MANIFEST_URL,
    envObj.GLASS_MOVIE_MANIFEST_URL,
    envObj.MOVIE_ADDON_MANIFEST_URL
  ];
  for (const raw of candidates) {
    const input = String(raw || '').trim();
    if (!input) continue;
    if (uuidPattern.test(input)) return input;
    try {
      const parsed = new URL(input);
      if (parsed.origin !== 'https://torrentio.strem.fun' || parsed.username || parsed.password) continue;
      const segments = decodeURIComponent(parsed.pathname).split('/').filter(Boolean);
      for (const seg of segments) {
        const pair = seg.split('|').find((part) => part.startsWith('torbox='));
        const candidate = pair ? pair.slice(7).trim() : '';
        if (uuidPattern.test(candidate)) return candidate;
      }
    } catch (_) {}
  }
  return '';
}

const MOVIE_RATINGS_CACHE = new Map();
const MOVIE_RATINGS_TTL_MS = 24 * 60 * 60 * 1000;
const MOVIE_RATINGS_MISS_TTL_MS = 2 * 60 * 60 * 1000;

async function fetchRtScoreFromPage(item) {
  if (!item || !item.name) return null;
  const isSeries = item.type === 'series';
  const section = isSeries ? 'tv' : 'm';
  const rawName = String(item.name).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  const slugBase = rawName.replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  const slugKeepHyphen = rawName.replace(/['’]/g, '').replace(/[^a-z0-9-]+/g, '_').replace(/^_+|_+$/g, '').replace(/_+-+_+/g, '-');
  if (!slugBase || slugBase.length > 100) return null;
  const yearMatch = /^(\d{4})/.exec(String(item.year || ''));
  const year = yearMatch ? yearMatch[1] : '';
  const candidates = [...new Set([
    year && !isSeries ? `${slugBase}_${year}` : '',
    slugBase,
    slugKeepHyphen !== slugBase ? slugKeepHyphen : ''
  ].filter(Boolean))];
  const normTitle = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const expectedNorm = normTitle(item.name);

  for (const slug of candidates) {
    try {
      const res = await fetch(`https://www.rottentomatoes.com/${section}/${encodeURIComponent(slug)}`, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'text/html'
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(5500)
      });
      if (!res.ok) continue;
      const html = await res.text();
      const titleMatch = /<title>([^<]+)<\/title>/i.exec(html);
      const pageTitle = normTitle((titleMatch ? titleMatch[1] : '').replace(/\|\s*rotten\s*tomatoes.*$/i, '').replace(/season\s*\d+/i, ''));
      if (expectedNorm && pageTitle && !pageTitle.includes(expectedNorm) && !expectedNorm.includes(pageTitle)) continue;
      const cardMatch = /<script[^>]*id=["']media-scorecard-json["'][^>]*>([\s\S]*?)<\/script>/i.exec(html);
      if (!cardMatch) continue;
      const card = JSON.parse(cardMatch[1]);
      const critics = card && card.criticsScore;
      const pctMatch = critics && /^(\d{1,3})%$/.exec(String(critics.scorePercent || (critics.score ? critics.score + '%' : '')).trim());
      if (!pctMatch) continue;
      const score = Number(pctMatch[1]);
      if (Number.isInteger(score) && score >= 0 && score <= 100) {
        return { rt: score, fresh: score >= 60, certified: Boolean(critics.certified) };
      }
    } catch (_) {}
  }
  return null;
}

async function fetchRottenTomatoesScores(rawInput, omdbKey) {
  const itemMeta = new Map();
  const idList = [];
  for (const entry of Array.isArray(rawInput) ? rawInput : []) {
    if (typeof entry === 'string' && /^tt\d{5,12}$/.test(entry)) {
      idList.push(entry);
    } else if (entry && typeof entry === 'object' && /^tt\d{5,12}$/.test(String(entry.id || ''))) {
      const id = String(entry.id);
      idList.push(id);
      if (entry.name) {
        itemMeta.set(id, {
          id,
          name: String(entry.name).slice(0, 120),
          year: String(entry.year || '').slice(0, 9),
          type: entry.type === 'series' ? 'series' : 'movie'
        });
      }
    }
  }
  const ids = [...new Set(idList)].slice(0, 40);
  const now = Date.now();
  const ratings = {};
  const missing = [];
  for (const id of ids) {
    const cached = MOVIE_RATINGS_CACHE.get(id);
    if (cached && cached.expiresAt > now) {
      if (cached.data) ratings[id] = cached.data;
    } else {
      missing.push(id);
    }
  }
  if (!missing.length) return ratings;

  const setCache = (id, data) => {
    if (MOVIE_RATINGS_CACHE.size > 4000) MOVIE_RATINGS_CACHE.clear();
    MOVIE_RATINGS_CACHE.set(id, { data, expiresAt: now + (data ? MOVIE_RATINGS_TTL_MS : MOVIE_RATINGS_MISS_TTL_MS) });
    if (data) ratings[id] = data;
  };

  if (omdbKey && missing.length <= 12) {
    await Promise.allSettled(missing.map(async (id) => {
      try {
        const res = await fetch('https://www.omdbapi.com/?i=' + encodeURIComponent(id) + '&apikey=' + encodeURIComponent(omdbKey), {
          signal: AbortSignal.timeout(5000)
        });
        if (!res.ok) return;
        const body = await res.json().catch(() => null);
        const rtEntry = Array.isArray(body && body.Ratings) ? body.Ratings.find((r) => r && r.Source === 'Rotten Tomatoes') : null;
        const match = rtEntry && /^(\d{1,3})%$/.exec(String(rtEntry.Value || '').trim());
        const score = match ? Number(match[1]) : NaN;
        if (Number.isInteger(score) && score >= 0 && score <= 100) {
          setCache(id, { rt: score, fresh: score >= 60 });
        }
      } catch (_) {}
    }));
  }

  const afterOmdb = missing.filter((id) => !ratings[id]);
  if (afterOmdb.length) {
    try {
      const values = afterOmdb.map((id) => `"${id}"`).join(' ');
      const sparql = `SELECT ?imdb ?rt WHERE { VALUES ?imdb { ${values} } ?item wdt:P345 ?imdb . ?item p:P444 ?stmt . ?stmt ps:P444 ?rt ; pq:P459 wd:Q108403393 . }`;
      const res = await fetch('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(sparql), {
        headers: {
          Accept: 'application/sparql-results+json',
          'User-Agent': 'GlassStreams/1.0 (https://glass-scores-web)'
        },
        signal: AbortSignal.timeout(8000)
      });
      if (res.ok) {
        const body = await res.json().catch(() => null);
        const rows = Array.isArray(body && body.results && body.results.bindings) ? body.results.bindings : [];
        const found = new Map();
        for (const row of rows) {
          const imdb = String(row && row.imdb && row.imdb.value || '').trim();
          const rawScore = String(row && row.rt && row.rt.value || '').trim();
          const m = /^(\d{1,3})%$/.exec(rawScore);
          if (!/^tt\d{5,12}$/.test(imdb) || !m) continue;
          const score = Number(m[1]);
          if (Number.isInteger(score) && score >= 0 && score <= 100 && !found.has(imdb)) {
            found.set(imdb, { rt: score, fresh: score >= 60 });
          }
        }
        for (const id of afterOmdb) {
          if (found.has(id)) setCache(id, found.get(id));
        }
      }
    } catch (_) {}
  }

  const afterWiki = missing.filter((id) => !ratings[id]);
  const rtCandidates = afterWiki.filter((id) => itemMeta.has(id)).slice(0, 6);
  if (rtCandidates.length) {
    await Promise.allSettled(rtCandidates.map(async (id) => {
      const score = await fetchRtScoreFromPage(itemMeta.get(id));
      setCache(id, score || null);
    }));
  }
  for (const id of afterWiki) {
    if (!ratings[id] && !MOVIE_RATINGS_CACHE.has(id) && !itemMeta.has(id)) {
      setCache(id, null);
    }
  }

  return ratings;
}

async function handleSharedMovies(req, res, url) {
  const key = extractTorboxKeyFromEnv(process.env);
  const enabled = Boolean(key);
  const fail = (status, reason) => {
    json(res, status, reason ? { ok: false, reason } : { ok: false });
    return true;
  };
  if (url.pathname === '/api/movies/status' && req.method === 'GET') {
    json(res, 200, { enabled });
    return true;
  }
  if (url.pathname === '/api/movies/ratings' && req.method === 'POST') {
    const contentType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (contentType !== 'application/json') return fail(403);
    if (!allowRequest(req, 'movie-ratings', 90)) return fail(429);
    const input = await readJson(req).catch(() => ({}));
    const raw = Array.isArray(input && input.items) ? input.items : (input && input.ids);
    const ratings = await fetchRottenTomatoesScores(raw, process.env.OMDB_API_KEY || '');
    json(res, 200, { ratings });
    return true;
  }
  if (!enabled) return fail(404);
  const base = 'https://api.torbox.app/v1/api/torrents/';
  const isVideoExt = (name) => /\.(mp4|m4v|mkv|webm|mov|avi)$/i.test(name || '');
  const mimeTypeFromExt = (name) => {
    const n = String(name || '');
    if (/\.mkv$/i.test(n)) return 'video/x-matroska';
    if (/\.webm$/i.test(n)) return 'video/webm';
    if (/\.mov$/i.test(n)) return 'video/quicktime';
    if (/\.(mp4|m4v)$/i.test(n)) return 'video/mp4';
    if (/\.avi$/i.test(n)) return 'video/x-msvideo';
    return '';
  };
  const sniffMagicMime = (bytes) => {
    if (!bytes || bytes.length < 8) return '';
    if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
      const ascii = Buffer.from(bytes).toString('latin1').toLowerCase();
      return ascii.includes('webm') ? 'video/webm' : 'video/x-matroska';
    }
    if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
      return 'video/mp4';
    }
    return '';
  };
  const MAX_EPISODE_BYTES = 6 * 1024 ** 3;
  const MAX_SERIES_PACK_BYTES = 60 * 1024 ** 3;
  const baseName = (name) => String(name || '').split(/[\\/]/).pop() || '';
  const pickEpisodeFile = (files, season, episode) => {
    const videos = (Array.isArray(files) ? files : [])
      .filter((f) => isVideoExt(f && (f.name || f.short_name)) && Number(f.size) > 0 && Number(f.size) <= MAX_EPISODE_BYTES);
    if (!videos.length) return null;
    if (season == null || episode == null) {
      return videos.sort((a, b) => Number(b.size) - Number(a.size))[0];
    }
    const s = Number(season);
    const e = Number(episode);
    const sRe = new RegExp(`(?:^|[^\\d])s0*${s}[._\\s-]*e(?:p)?0*${e}(?:[^\\d]|$)`, 'i');
    const sRangeRe = new RegExp(`(?:^|[^\\d])s0*${s}[._\\s-]*e(?:p)?\\d{1,3}[\\s._-]*(?:-|e)\\s*0*${e}(?:[^\\d]|$)`, 'i');
    const xRe = new RegExp(`(?:^|[^\\d])0*${s}x0*${e}(?:[^\\d]|$)`, 'i');
    const anySeasonRe = /(?:^|[^\d])s0*(\d{1,3})[._\s-]*e(?:p)?\d+/i;
    const epOnlyRe = new RegExp(`(?:^|[^\\d])(?:ep?|episode)[._\\s-]*0*${e}(?:[^\\d]|$)`, 'i');
    const bySizeDesc = (a, b) => Number(b.size) - Number(a.size);
    const matchBy = (fn) => videos.filter((f) => fn(baseName(f.short_name || f.name))).sort(bySizeDesc)[0];
    return (
      matchBy((n) => sRe.test(n)) ||
      matchBy((n) => xRe.test(n)) ||
      matchBy((n) => sRangeRe.test(n)) ||
      matchBy((n) => {
        const sm = anySeasonRe.exec(n);
        if (sm && Number(sm[1]) !== s) return false;
        return epOnlyRe.test(n);
      }) ||
      (videos.length === 1 ? videos[0] : null)
    );
  };
  const torboxCall = async (apiPath, form) => {
    let response;
    try {
      response = await fetch(base + apiPath, {
        headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' },
        method: form ? 'POST' : 'GET',
        body: form,
        redirect: 'manual',
        signal: AbortSignal.timeout(20000)
      });
    } catch (_) {
      throw Object.assign(new Error('Provider unreachable'), { status: 502, reason: 'Provider unreachable' });
    }
    if (!response.ok) {
      throw Object.assign(new Error('TorBox HTTP ' + response.status), { status: 502, reason: 'TorBox HTTP ' + response.status });
    }
    const body = await response.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      throw Object.assign(new Error('Unexpected provider response'), { status: 502, reason: 'Unexpected provider response' });
    }
    return body.success ? body.data : null;
  };

  try {
    if (req.method === 'POST') {
      const contentType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (contentType !== 'application/json') return fail(403);
      if (!allowRequest(req, 'movie-list', 20)) return fail(429);
      const input = await readJson(req);
      const sourceMatch = /^\/api\/movies\/sources\/(tt\d{5,12})(?::(\d{1,3}):(\d{1,4}))?$/.exec(url.pathname);
      if (sourceMatch) {
        const isSeries = sourceMatch[2] !== undefined && sourceMatch[3] !== undefined;
        const season = isSeries ? Number(sourceMatch[2]) : null;
        const episode = isSeries ? Number(sourceMatch[3]) : null;
        if (isSeries && (!Number.isInteger(season) || season < 0 || season > 200 || !Number.isInteger(episode) || episode < 1 || episode > 5000)) {
          return fail(400);
        }
        if (!Array.isArray(input.hashes) || input.hashes.length > 50 ||
            input.hashes.some((h) => typeof h !== 'string' || !/^[0-9a-f]{40}$/.test(h))) return fail(400);
        const hashes = [...new Set(input.hashes)];
        if (!hashes.length) { json(res, 200, { streams: [] }); return true; }
        let response;
        try {
          response = await fetch(base + 'checkcached?format=list&list_files=true', {
            method: 'POST',
            headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
            body: JSON.stringify({ hashes }),
            redirect: 'manual',
            signal: AbortSignal.timeout(18000)
          });
        } catch (_) {
          return fail(502, 'Provider unreachable');
        }
        if (!response.ok) return fail(502, 'TorBox HTTP ' + response.status);
        const body = await response.json().catch(() => null);
        if (!body || !body.success) return fail(502, 'Unexpected provider response');
        const cache = body.data || [];
        const entries = Array.isArray(cache)
          ? cache.map((m) => [String((m && m.hash) || '').toLowerCase(), m])
          : Object.entries(cache);
        const streams = [];
        for (const hash of hashes) {
          const hit = entries.find(([k, m]) => (k && k.toLowerCase() === hash) || String((m && m.hash) || '').toLowerCase() === hash);
          const item = hit ? hit[1] : null;
          if (!item) continue;
          let size = Number(item.size || 0);
          if (isSeries) {
            if (Array.isArray(item.files) && item.files.length) {
              const epFile = pickEpisodeFile(item.files, season, episode);
              if (!epFile) continue;
              size = Number(epFile.size || 0);
            } else if (!(size > 0 && size <= MAX_SERIES_PACK_BYTES)) {
              continue;
            }
          } else if (!(size > 0 && size <= MAX_EPISODE_BYTES)) {
            continue;
          }
          const payload = isSeries
            ? { hash, season, episode, expiresAt: Date.now() + 900000 }
            : { hash, expiresAt: Date.now() + 900000 };
          const ticket = encryptMovieToken(payload, key);
          streams.push({ hash, ticket, size, isPack: isSeries && Number(item.size || 0) > size * 1.35 });
        }
        json(res, 200, { streams });
        return true;
      }
      if (url.pathname === '/api/movies/cast-url') {
        const playPath = String(input && input.playUrl || '').trim();
        const pm = /^\/api\/movies\/play\/([\w-]+)$/.exec(playPath);
        if (!pm) return fail(400);
        const source = decryptMovieToken(pm[1], key);
        if (!source || !source.url) return fail(403);
        let target = new URL(source.url);
        let detectedType = '';
        let sniffedType = '';
        for (let n = 0; n < 6; n++) {
          if (!isSafeMovieMediaUrl(target.href)) return json(res, 200, { ok: false, reason: 'unsafe-url', contentType: source.mimeType || '' });
          const probe = await fetch(target.href, {
            method: 'GET',
            redirect: 'manual',
            headers: { Range: 'bytes=0-31' },
            signal: AbortSignal.timeout(12000)
          }).catch(() => null);
          if (!probe) return json(res, 200, { ok: false, reason: 'probe-failed', contentType: source.mimeType || '' });
          if ([301, 302, 303, 307, 308].includes(probe.status)) {
            await probe.body?.cancel().catch(() => {});
            const loc = probe.headers.get('location');
            if (!loc) return json(res, 200, { ok: false, reason: 'missing-location', contentType: source.mimeType || '' });
            target = new URL(loc, target);
            continue;
          }
          detectedType = (probe.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
          try {
            const buf = new Uint8Array(await probe.arrayBuffer());
            sniffedType = sniffMagicMime(buf);
          } catch (_) {}
          break;
        }
        let contentType = sniffedType || (source.mimeType && source.mimeType.startsWith('video/') ? source.mimeType : '') ||
          mimeTypeFromExt(target.pathname) || (detectedType && detectedType.startsWith('video/') ? detectedType : 'video/mp4');
        const host = target.hostname.toLowerCase();
        const includesKey = target.href.toLowerCase().includes(key.toLowerCase());
        const isApiHost = host === 'api.torbox.app';
        if (includesKey || isApiHost || !isSafeMovieMediaUrl(target.href)) {
          return json(res, 200, {
            ok: false,
            reason: includesKey ? 'includes-key' : (isApiHost ? 'api-host' : 'unsafe-url'),
            contentType
          });
        }
        json(res, 200, { ok: true, url: target.href, contentType });
        return true;
      }
      if (url.pathname !== '/api/movies/select') return fail(404);
      const selected = decryptMovieToken(String(input.ticket || ''), key);
      if (!selected || !selected.hash || !/^[0-9a-f]{40}$/.test(selected.hash)) return fail(403);
      const selSeason = selected.season != null ? Number(selected.season) : null;
      const selEpisode = selected.episode != null ? Number(selected.episode) : null;
      const form = new FormData();
      form.set('magnet', 'magnet:?xt=urn:btih:' + selected.hash);
      form.set('add_only_if_cached', 'true');
      form.set('seed', '3');
      form.set('allow_zip', 'false');
      const added = await torboxCall('createtorrent', form);
      const id = Number(added && added.torrent_id);
      if (!Number.isSafeInteger(id) || id <= 0) return fail(409);
      const record = await torboxCall('mylist?bypass_cache=true&id=' + id);
      const torrent = Array.isArray(record) ? record.find((t) => Number(t.id) === id) : record;
      if (String((torrent && torrent.hash) || '').toLowerCase() !== selected.hash) return fail(409);
      const file = pickEpisodeFile(torrent && torrent.files, selSeason, selEpisode);
      if (!file || !Number.isInteger(file.id)) return fail(409, selSeason != null ? 'Episode not found in pack' : undefined);
      const mimeType = mimeTypeFromExt(file.short_name || file.name) || 'video/mp4';
      const dl = await torboxCall(
        'requestdl?token=' + encodeURIComponent(key) + '&torrent_id=' + id + '&file_id=' + file.id + '&zip_link=false&redirect=false'
      );
      if (typeof dl !== 'string' || !isSafeMovieMediaUrl(dl)) return fail(502, 'Unexpected provider response');
      const token = encryptMovieToken({ url: dl, mimeType, expiresAt: Date.now() + 10800000 }, key);
      json(res, 200, { url: '/api/movies/play/' + token, mimeType });
      return true;
    }

    if (req.method === 'OPTIONS' && /^\/api\/movies\/play\/([\w-]+)$/.test(url.pathname)) {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
        'Access-Control-Allow-Headers': 'Range, Accept, Origin, Content-Type, If-Range',
        'Access-Control-Max-Age': '86400'
      });
      res.end();
      return true;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405);
    const match = /^\/api\/movies\/play\/([\w-]+)$/.exec(url.pathname);
    if (!match) return fail(404);
    if (!allowRequest(req, 'movie-play', 180)) return fail(429);
    const source = decryptMovieToken(match[1], key);
    if (!source || !source.url) return fail(403);
    if (url.searchParams.has('inspect')) {
      json(res, 422, { ok: false, reason: 'Inspection unavailable on this server' });
      return true;
    }
    const range = req.headers.range;
    if (range && !/^bytes=\d*-\d*$/.test(range)) return fail(416);
    let target = new URL(source.url);
    for (let n = 0; n < 5; n++) {
      if (!isSafeMovieMediaUrl(target.href)) return fail(502, 'Unexpected provider response');
      const upstream = await fetch(target.href, {
        method: req.method,
        redirect: 'manual',
        headers: range ? { Range: range } : {},
        signal: AbortSignal.timeout(25000)
      });
      if ([301, 302, 303, 307, 308].includes(upstream.status)) {
        await upstream.body?.cancel().catch(() => {});
        const loc = upstream.headers.get('location');
        if (!loc) return fail(502, 'Unexpected provider response');
        target = new URL(loc, target);
        continue;
      }
      const rawType = (upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      const okType = !rawType || /^(video\/[-+.\w]+|application\/(octet-stream|mp4|x-matroska|force-download)|binary\/octet-stream)$/.test(rawType);
      if (![200, 206].includes(upstream.status) || (!okType && !isVideoExt(target.pathname))) {
        await upstream.body?.cancel().catch(() => {});
        return fail(upstream.status === 416 ? 416 : 502, upstream.status === 416 ? undefined : 'TorBox HTTP ' + upstream.status);
      }
      const extType = mimeTypeFromExt(target.pathname) || 'video/mp4';
      const tokenType = source.mimeType && String(source.mimeType).startsWith('video/') ? source.mimeType : '';
      const headers = {
        'Content-Type': tokenType || (rawType && rawType.startsWith('video/') ? rawType : extType),
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'cross-origin',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers': 'Accept-Ranges, Content-Length, Content-Range'
      };
      for (const h of ['accept-ranges', 'content-length', 'content-range']) {
        const value = upstream.headers.get(h);
        if (value) headers[h] = value;
      }
      res.writeHead(upstream.status, headers);
      if (req.method === 'HEAD' || !upstream.body) { res.end(); return true; }
      const { Readable } = require('node:stream');
      Readable.fromWeb(upstream.body).pipe(res);
      return true;
    }
    return fail(502, 'Unexpected provider response');
  } catch (error) {
    return fail(Number(error && error.status) || 502, (error && error.reason) || 'Provider unreachable');
  }
}

function resolvePublicPath(pathname) {
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch (_) { return null; }
  if (decoded.includes('\\') || decoded.includes('\0')) return null;
  const relative = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const candidate = path.resolve(PUBLIC_DIR, relative);
  if (candidate !== PUBLIC_DIR && !candidate.startsWith(PUBLIC_DIR + path.sep)) return null;
  return candidate;
}

function serveFile(req, res, pathname) {
  // The service worker must be served from the site root so its scope can
  // control the PWA start URL. Keep the canonical copy outside /public and
  // expose it explicitly at /service-worker.js.
  const filePath = pathname === '/service-worker.js'
    ? path.join(__dirname, 'service-worker.js')
    : pathname === '/vendor/hls.min.js'
      ? path.join(__dirname, 'node_modules', 'hls.js', 'dist', 'hls.min.js')
      : resolvePublicPath(pathname);

  if (!filePath) {
    json(res, 400, { error: 'Invalid asset path.' });
    return;
  }

  fs.stat(filePath, (statError, stat) => {
    if (statError || !stat.isFile()) {
      json(res, 404, { error: 'Asset not found. Run npm install to install the web player dependency.' });
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const etag = `W/"${Math.trunc(stat.mtimeMs).toString(16)}-${stat.size.toString(16)}"`;
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'ETag': etag,
      'Last-Modified': stat.mtime.toUTCString(),
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin'
    };
    if (ext === '.html') headers['Cache-Control'] = 'no-cache';
    else if (ext === '.webmanifest') headers['Cache-Control'] = 'public, max-age=3600';
    else if (pathname === '/service-worker.js') headers['Cache-Control'] = 'no-cache, no-store, must-revalidate';
    else headers['Cache-Control'] = 'public, max-age=3600';

    const requestEtags = String(req.headers['if-none-match'] || '').split(',').map((value) => value.trim());
    if (requestEtags.includes(etag) || requestEtags.includes('*')) {
      res.writeHead(304, {
        'ETag': etag,
        'Last-Modified': headers['Last-Modified'],
        'Cache-Control': headers['Cache-Control']
      });
      res.end();
      return;
    }

    res.writeHead(200, headers);
    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    const stream = fs.createReadStream(filePath);
    stream.on('error', (error) => {
      if (!res.headersSent) json(res, 500, { error: 'Could not read the requested asset.' });
      else res.destroy(error);
    });
    stream.pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (url.pathname.startsWith('/api/')) {
      const handled = await handleApi(req, res, url);
      if (handled) return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      json(res, 405, { error: 'Method not allowed.' });
      return;
    }
    serveFile(req, res, url.pathname);
  } catch (error) {
    if (!res.headersSent) {
      json(res, error.statusCode || 500, { error: String(error.message || 'Server error.') });
    } else {
      res.destroy();
    }
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Glass Scores web app listening on http://${HOST}:${PORT}`);
});
