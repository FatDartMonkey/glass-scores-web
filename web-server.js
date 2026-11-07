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
  clearResolverCache,
  getStreamResolverDiagnostics,
  withProviderRequestContext
} = require('./streamResolver');

const PORT = Number(process.env.PORT || 3000);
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
/* GLASS_SCORES_SHARED_ACCESS_V1 */
const ACCESS_REQUIRED =
  String(process.env.REQUIRE_ACCESS_PASSWORD || '').toLowerCase() === 'true';

const ACCESS_PASSWORD = String(process.env.GLASS_SCORES_ACCESS_PASSWORD || '');
const ACCESS_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const accessSessions = new Map();

if (ACCESS_REQUIRED && ACCESS_PASSWORD.length < 16) {
  throw new Error('GLASS_SCORES_ACCESS_PASSWORD must be at least 16 characters.');
}

function getAccessCookie(req) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const item = part.trim();
    if (item.startsWith('glass_scores_session=')) {
      return item.slice('glass_scores_session='.length);
    }
  }
  return '';
}

function setAccessCookie(req, res, id, maxAge) {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0].trim().toLowerCase();
  const secure = !!req.socket?.encrypted || forwardedProto === 'https';

  res.setHeader(
    'Set-Cookie',
    `glass_scores_session=${id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`
  );
}

function hasValidAccessSession(req) {
  const id = getAccessCookie(req);
  if (!id) return false;

  const expiresAt = accessSessions.get(id);
  if (!expiresAt) return false;

  if (expiresAt <= Date.now()) {
    accessSessions.delete(id);
    return false;
  }

  return true;
}

function matchesAccessPassword(candidate) {
  const expected = Buffer.from(ACCESS_PASSWORD, 'utf8');
  const supplied = Buffer.from(String(candidate || ''), 'utf8');

  if (expected.length !== supplied.length) return false;
  return crypto.timingSafeEqual(expected, supplied);
}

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

  if (url.pathname === '/api/cast/config' && req.method === 'GET') {
    const receiverApplicationId = String(process.env.CAST_RECEIVER_APP_ID || '').trim();
    const valid = /^[A-F0-9]{8}$/i.test(receiverApplicationId);
    json(res, 200, {
      ok: true,
      configured: valid,
      receiverApplicationId: valid ? receiverApplicationId : ''
    });
    return true;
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

  // GLASS_SCORES_SHARED_ACCESS_V1
  if (url.pathname === '/api/auth/session' && req.method === 'GET') {
    json(res, 200, {
      ok: true,
      required: ACCESS_REQUIRED,
      authenticated: !ACCESS_REQUIRED || hasValidAccessSession(req)
    });
    return true;
  }

  if (url.pathname === '/api/auth/login' && req.method === 'POST') {
    if (!ACCESS_REQUIRED) {
      json(res, 200, { ok: true, required: false });
      return true;
    }

    if (!allowRequest(req, 'auth-login', 12)) {
      json(res, 429, { ok: false, error: 'Too many sign-in attempts. Wait and try again.' });
      return true;
    }

    const body = await readJson(req);

    if (!matchesAccessPassword(body.password)) {
      json(res, 401, { ok: false, error: 'Incorrect Glass Scores access password.' });
      return true;
    }

    if (accessSessions.size >= 5000) {
      const now = Date.now();
      for (const [sessionId, expiresAt] of accessSessions) {
        if (expiresAt <= now) accessSessions.delete(sessionId);
      }
      while (accessSessions.size >= 5000) {
        const oldestSession = accessSessions.keys().next().value;
        if (oldestSession === undefined) break;
        accessSessions.delete(oldestSession);
      }
    }

    const id = crypto.randomBytes(32).toString('hex');
    accessSessions.set(id, Date.now() + ACCESS_SESSION_TTL_MS);

    if (accessSessions.size > 5000) {
      const now = Date.now();
      for (const [key, expiresAt] of accessSessions) {
        if (expiresAt <= now) accessSessions.delete(key);
      }
    }

    setAccessCookie(req, res, id, Math.floor(ACCESS_SESSION_TTL_MS / 1000));
    json(res, 200, { ok: true });
    return true;
  }

  if (url.pathname === '/api/auth/logout' && req.method === 'POST') {
    accessSessions.delete(getAccessCookie(req));
    setAccessCookie(req, res, '', 0);
    json(res, 200, { ok: true });
    return true;
  }

  if (
    ACCESS_REQUIRED &&
    url.pathname.startsWith('/api/') &&
    url.pathname !== '/api/health' &&
    url.pathname !== '/api/auth/session' &&
    url.pathname !== '/api/auth/login' &&
    !hasValidAccessSession(req)
  ) {
    json(res, 401, { ok: false, error: 'Sign in to use Glass Scores.' });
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
        { clientId: getStreamClientKey(req), priority: 6 },
        () => resolveGameRecap({ ...game, state: 'post' }, {
          configPath: CONFIG_PATH,
          defaultManifestUrl: process.env.SPORTS_ADDON_MANIFEST_URL || '',
          clientId: getStreamClientKey(req),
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
