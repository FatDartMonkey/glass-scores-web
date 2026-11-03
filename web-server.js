'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');
const apiCore = require('./web-api-core');
const { ensureStreamConfig, resolveStream } = require('./streamResolver');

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
  // Use the direct socket address. Do not trust arbitrary X-Forwarded-For values.
  return req.socket?.remoteAddress || 'unknown';
}

function allowRequest(req, bucket, limit, windowMs = 60_000) {
  const key = `${bucket}:${getClientKey(req)}`;
  const now = Date.now();
  const old = rateLimits.get(key);
  const state = old && old.resetAt > now ? old : { count: 0, resetAt: now + windowMs };
  state.count += 1;
  rateLimits.set(key, state);
  if (rateLimits.size > 5000) {
    for (const [entry, value] of rateLimits) if (value.resetAt <= now) rateLimits.delete(entry);
  }
  return state.count <= limit;
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Request body is too large.'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch (_) {
        reject(Object.assign(new Error('Request body must be valid JSON.'), { statusCode: 400 }));
      }
    });
    req.on('error', reject);
  });
}

async function handleApi(req, res, url) {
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

  if (url.pathname === '/api/stream/resolve' && req.method === 'POST') {
    if (!allowRequest(req, 'stream', 12)) {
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
        fetchImpl: (target, init) => fetch(target, init)
      });
      // Do not disclose server file paths or the configured manifest URL to the browser.
      const safe = { ...result };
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
  // HLS.js is loaded from the installed npm dependency, not copied into the public folder.
  const filePath = pathname === '/vendor/hls.min.js'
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
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin'
    };
    if (ext === '.html') headers['Cache-Control'] = 'no-cache';
    else if (ext === '.webmanifest') headers['Cache-Control'] = 'public, max-age=3600';
    else headers['Cache-Control'] = 'public, max-age=3600';
    res.writeHead(200, headers);
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(filePath).pipe(res);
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
