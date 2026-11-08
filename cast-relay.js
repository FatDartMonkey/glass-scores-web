'use strict';

const crypto = require('node:crypto');
const dns = require('node:dns').promises;
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');

const SOURCE_TTL_MS = 15 * 60 * 1000;
const SESSION_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_SESSIONS = 600;
const MAX_RESOURCES = 12000;
const MAX_PLAYLIST_BYTES = 4 * 1024 * 1024;
const MAX_ACTIVE_RELAY_REQUESTS = Math.max(100, Math.min(5000, Number(process.env.STREAM_RELAY_MAX_CONCURRENT) || 500));


function createCastRelay(options = {}) {
  const sources = new Map();
  const sessions = new Map();
  let activeRelayRequests = 0;
  let totalRelayRequests = 0;
  let rejectedRelayRequests = 0;
  const allowRequest = typeof options.allowRequest === 'function'
    ? options.allowRequest
    : () => true;

  function sendJson(res, status, value, cors = false) {
    const body = Buffer.from(JSON.stringify(value));
    const headers = {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': body.length,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    };
    if (cors) Object.assign(headers, corsHeaders());
    res.writeHead(status, headers);
    res.end(body);
  }

  function corsHeaders() {
    return {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
      'Access-Control-Allow-Headers': 'Range, Accept, Origin, Content-Type, If-Range',
      'Access-Control-Expose-Headers': 'Accept-Ranges, Content-Length, Content-Range, Content-Type, ETag, Last-Modified',
      'Cross-Origin-Resource-Policy': 'cross-origin'
    };
  }

  function sweep() {
    const now = Date.now();
    for (const [id, source] of sources) {
      if (!source || source.expiresAt <= now) sources.delete(id);
    }
    for (const [id, session] of sessions) {
      if (!session || session.expiresAt <= now) sessions.delete(id);
    }
    while (sources.size > 4000) sources.delete(sources.keys().next().value);
    while (sessions.size > MAX_SESSIONS) sessions.delete(sessions.keys().next().value);
  }

  function sanitizeHeaders(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const safe = {};
    for (const [key, raw] of Object.entries(value).slice(0, 24)) {
      if (typeof raw !== 'string' || raw.length > 2048 || /[\r\n]/.test(raw)) continue;
      if (!/^[a-z0-9-]{1,80}$/i.test(key)) continue;
      if (/^(host|content-length|connection|accept-encoding|transfer-encoding|sec-|access-control-|proxy-)/i.test(key)) continue;
      safe[key] = raw;
    }
    return safe;
  }

  function registerSources(result) {
    if (!result || result.ok !== true || !Array.isArray(result.streams)) return result;
    sweep();
    const streams = result.streams.map((stream) => {
      if (!stream || typeof stream !== 'object') return stream;
      let target;
      try { target = new URL(String(stream.url || '')); } catch (_) { return stream; }
      if (!['https:', 'http:'].includes(target.protocol) || target.username || target.password) return stream;
      if (target.port && target.port !== (target.protocol === 'https:' ? '443' : '80')) return stream;
      target.hash = '';

      const sourceId = crypto.randomBytes(18).toString('hex');
      const relayHeaders = sanitizeHeaders(stream.relayHeaders || stream.castHeaders || stream.headers);
      sources.set(sourceId, {
        url: target.toString(),
        type: String(stream.type || 'auto').toLowerCase(),
        mimeType: String(stream.mimeType || ''),
        headers: relayHeaders,
        expiresAt: Date.now() + SOURCE_TTL_MS
      });

      // Only proxy media through this app when provider headers are required.
      // Public HLS/MP4 URLs can be fetched directly by the Cast receiver, avoiding
      // an unnecessary extra network hop through the app host.
      const safe = { ...stream, castSourceId: sourceId, castRequiresRelay: Object.keys(relayHeaders).length > 0 };
      delete safe.relayHeaders;
      delete safe.castHeaders;
      return safe;
    });
    return { ...result, streams };
  }

  function isSameOrigin(req) {
    const originHeader = String(req.headers.origin || '');
    const host = String(req.headers.host || '').toLowerCase();
    if (!originHeader || !host) return false;
    try {
      const origin = new URL(originHeader);
      const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
        .split(',')[0].trim().toLowerCase();
      const expected = forwardedProto
        ? forwardedProto + ':'
        : (req.socket && req.socket.encrypted ? 'https:' : 'http:');
      return origin.host.toLowerCase() === host && origin.protocol === expected;
    } catch (_) {
      return false;
    }
  }

  function isPublicIPv4(address) {
    const parts = String(address).split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
    const [a, b, c] = parts;
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && (b === 0 || b === 168)) return false;
    if (a === 192 && b === 88 && c === 99) return false;
    if (a === 198 && (b === 18 || b === 19 || b === 51)) return false;
    if (a === 203 && b === 0 && c === 113) return false;
    return true;
  }

  function isPublicIPv6(address) {
    const value = String(address).toLowerCase().split('%')[0];
    if (value.startsWith('::ffff:')) {
      const mapped = value.slice(7);
      return net.isIP(mapped) === 4 && isPublicIPv4(mapped);
    }
    if (value === '::' || value === '::1') return false;
    const first = parseInt(value.split(':')[0] || '0', 16);
    if (!Number.isFinite(first) || first < 0x2000 || first > 0x3fff) return false;
    if (/^2001:db8:/i.test(value) || /^2001:0:/i.test(value)) return false;
    return true;
  }

  function isPublicAddress(address) {
    const value = String(address || '').replace(/^\[|\]$/g, '');
    const family = net.isIP(value);
    if (family === 4) return isPublicIPv4(value);
    if (family === 6) return isPublicIPv6(value);
    return false;
  }

  async function validatePublicTarget(rawUrl) {
    let target;
    try { target = new URL(String(rawUrl || '')); }
    catch (_) { throw new Error('The upstream media URL is invalid.'); }

    if (!['https:', 'http:'].includes(target.protocol) || target.username || target.password ||
        (target.port && target.port !== (target.protocol === 'https:' ? '443' : '80')) || !target.hostname) {
      throw new Error('The cast relay only accepts public HTTP/HTTPS media URLs on their standard ports.');
    }

    const host = target.hostname.replace(/^\[|\]$/g, '');
    if (/\.(localhost|local|internal|test|invalid|example)$/i.test(host)) {
      throw new Error('Private or reserved hostnames cannot be relayed.');
    }

    let addresses;
    const literalFamily = net.isIP(host);
    if (literalFamily) addresses = [{ address: host, family: literalFamily }];
    else addresses = await dns.lookup(host, { all: true, verbatim: true });

    if (!Array.isArray(addresses) || !addresses.length ||
        addresses.some((item) => !isPublicAddress(item.address))) {
      throw new Error('The media hostname did not resolve exclusively to public IP addresses.');
    }
    target.hash = '';
    return { target, host, address: addresses[0] };
  }

  function relayResourceUrl(session, rawUrl, forcePlaylist = false) {
    let target;
    try { target = new URL(String(rawUrl || '')); }
    catch (_) { throw new Error('The HLS playlist contains an invalid resource URL.'); }
    if (!['https:', 'http:'].includes(target.protocol) || target.username || target.password ||
        (target.port && target.port !== (target.protocol === 'https:' ? '443' : '80'))) {
      throw new Error('The HLS playlist references a non-web or credential-bearing resource.');
    }
    target.hash = '';
    const key = target.toString();
    let resourceId = session.urlIds.get(key);
    if (!resourceId) {
      if (session.resources.size >= MAX_RESOURCES) throw new Error('This stream contains too many media resources.');
      resourceId = crypto.randomBytes(12).toString('hex');
      session.resources.set(resourceId, { url: key, forcePlaylist: !!forcePlaylist });
      session.urlIds.set(key, resourceId);
    } else if (forcePlaylist) {
      const item = session.resources.get(resourceId);
      if (item) item.forcePlaylist = true;
    }
    return session.publicOrigin + '/api/cast/relay/' + session.id + '/' + resourceId;
  }

  async function requestUpstream(rawUrl, baseHeaders, clientRequest, redirects = 0, trustedOrigin = '') {
    const checked = await validatePublicTarget(rawUrl);
    const target = checked.target;
    const headers = { ...baseHeaders };
    if (target.protocol !== 'https:') {
      for (const key of Object.keys(headers)) {
        if (/^(authorization|cookie|proxy-authorization)$/i.test(key)) delete headers[key];
      }
    }
    if (trustedOrigin && target.origin !== trustedOrigin) {
      for (const key of Object.keys(headers)) {
        if (/^(authorization|cookie|proxy-authorization)$/i.test(key)) delete headers[key];
      }
    }

    for (const key of Object.keys(headers)) {
      if (/^(host|content-length|connection|accept-encoding|transfer-encoding|sec-|access-control-|proxy-)/i.test(key)) delete headers[key];
    }
    if (!headers.accept) headers.accept = String(clientRequest.headers.accept || '*/*');
    headers['accept-encoding'] = 'identity';
    if (clientRequest.headers.range) headers.range = clientRequest.headers.range;
    if (clientRequest.headers['if-range']) headers['if-range'] = clientRequest.headers['if-range'];

    const outcome = await new Promise((resolve, reject) => {
      const transport = target.protocol === 'https:' ? https : http;
      const request = transport.request({
        protocol: target.protocol,
        hostname: checked.host,
        port: target.port || (target.protocol === 'https:' ? 443 : 80),
        method: clientRequest.method === 'HEAD' ? 'HEAD' : 'GET',
        path: target.pathname + target.search,
        headers,
        ...(target.protocol === 'https:' ? { servername: net.isIP(checked.host) ? undefined : checked.host } : {}),
        lookup: (_hostname, lookupOptions, callback) => {
          if (lookupOptions && lookupOptions.all) callback(null, [checked.address]);
          else callback(null, checked.address.address, checked.address.family);
        }
      }, (response) => {
        const status = Number(response.statusCode || 0);
        const location = response.headers.location;
        if ([301, 302, 303, 307, 308].includes(status) && location) {
          response.resume();
          if (redirects >= 5) {
            reject(new Error('The provider redirected this stream too many times.'));
            return;
          }
          let next;
          try { next = new URL(location, target); }
          catch (_) { reject(new Error('The provider returned an invalid media redirect.')); return; }
          const nextHeaders = { ...headers };
          if (next.origin !== target.origin) {
            for (const key of Object.keys(nextHeaders)) {
              if (/^(authorization|cookie|proxy-authorization)$/i.test(key)) delete nextHeaders[key];
            }
          }
          requestUpstream(next.toString(), nextHeaders, clientRequest, redirects + 1, trustedOrigin).then(resolve, reject);
          return;
        }
        resolve({ response, finalUrl: target.toString() });
      });
      request.setTimeout(30000, () => request.destroy(new Error('The upstream media request timed out.')));
      request.on('error', reject);
      request.end();
    });
    return outcome;
  }

  async function collectPlaylist(stream) {
    const chunks = [];
    let length = 0;
    for await (const chunk of stream) {
      length += chunk.length;
      if (length > MAX_PLAYLIST_BYTES) {
        stream.destroy();
        throw new Error('The upstream HLS playlist exceeded the size limit.');
      }
      chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString('utf8');
  }

  function rewritePlaylist(text, baseUrl, session) {
    return String(text).split(/\r?\n/).map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        return line.replace(/URI=(["'])(.*?)\1/gi, (match, quote, rawUri) => {
          if (/^(data:|skd:|urn:)/i.test(rawUri)) return match;
          const target = new URL(rawUri, baseUrl);
          const isPlaylist = /\.m3u8(?:$|[?#])/i.test(target.pathname + target.search);
          return 'URI=' + quote + relayResourceUrl(session, target.toString(), isPlaylist) + quote;
        });
      }
      const target = new URL(trimmed, baseUrl);
      const isPlaylist = /\.m3u8(?:$|[?#])/i.test(target.pathname + target.search);
      return line.replace(trimmed, relayResourceUrl(session, target.toString(), isPlaylist));
    }).join('\n');
  }

  function setRelayHeaders(res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Range, Accept, Origin, Content-Type, If-Range');
    res.setHeader('Access-Control-Expose-Headers', 'Accept-Ranges, Content-Length, Content-Range, Content-Type, ETag, Last-Modified');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
  }

  function createSession(req, res, body) {
    if (!isSameOrigin(req)) {
      sendJson(res, 403, { ok: false, error: 'Cast sessions can only be created by Scores and Streams.' });
      return;
    }
    if (!allowRequest(req, 'cast-session', 30)) {
      sendJson(res, 429, { ok: false, error: 'Too many cast sessions. Wait a moment and try again.' });
      return;
    }

    sweep();
    const sourceId = String(body && body.sourceId || '');
    if (!/^[a-f0-9]{36}$/i.test(sourceId)) {
      sendJson(res, 400, { ok: false, error: 'This stream is not registered for secure casting. Reopen the stream and try again.' });
      return;
    }
    const source = sources.get(sourceId);
    if (!source || source.expiresAt <= Date.now()) {
      sendJson(res, 410, { ok: false, error: 'This stream selection expired. Reopen the stream and cast again.' });
      return;
    }
    if (source.type === 'dash' || /dash\+xml/i.test(source.mimeType)) {
      sendJson(res, 415, { ok: false, error: 'MPEG-DASH is not supported by the secure relay yet. Choose an HLS source for TV casting.' });
      return;
    }

    const origin = new URL(String(req.headers.origin));
    const id = crypto.randomBytes(24).toString('hex');
    const session = {
      id,
      publicOrigin: origin.origin,
      headers: source.headers,
      sourceOrigin: new URL(source.url).origin,
      resources: new Map(),
      urlIds: new Map(),
      // Give the previous direct phone connection time to close before the
      // first upstream request made for an AirPlay handoff.
      initialRequestDelayMs: String(body && body.mode || '').toLowerCase() === 'airplay' ? 1200 : 0,
      expiresAt: Date.now() + SESSION_TTL_MS
    };
    sessions.set(id, session);

    const firstIsPlaylist = source.type === 'hls' || /mpegurl/i.test(source.mimeType) ||
      /\.m3u8(?:$|[?#])/i.test(source.url);
    const relayUrl = relayResourceUrl(session, source.url, firstIsPlaylist);
    sweep();
    sendJson(res, 200, {
      ok: true,
      relayUrl,
      expiresInSeconds: Math.floor(SESSION_TTL_MS / 1000)
    });
  }

  async function handleRequest(req, res, url) {
    setRelayHeaders(res);
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return true;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendJson(res, 405, { ok: false, error: 'Method not allowed.' }, true);
      return true;
    }
    const match = url.pathname.match(/^\/api\/cast\/relay\/([a-f0-9]{48})\/([a-f0-9]{24})$/i);
    if (!match) {
      sendJson(res, 404, { ok: false, error: 'Cast relay resource not found.' }, true);
      return true;
    }
    if (!allowRequest(req, 'cast-relay', 2400, 60 * 1000)) {
      sendJson(res, 429, { ok: false, error: 'Cast relay request rate exceeded.' }, true);
      return true;
    }

    sweep();
    const session = sessions.get(match[1]);
    const resource = session && session.resources.get(match[2]);
    if (!session || session.expiresAt <= Date.now() || !resource) {
      sendJson(res, 410, { ok: false, error: 'This cast session expired. Reopen the stream and cast again.' }, true);
      return true;
    }

    if (activeRelayRequests >= MAX_ACTIVE_RELAY_REQUESTS) {
      rejectedRelayRequests += 1;
      res.setHeader('Retry-After', '2');
      sendJson(res, 503, { ok: false, error: 'The stream relay is at capacity. Retry shortly.' }, true);
      return true;
    }

    activeRelayRequests += 1;
    totalRelayRequests += 1;
    let slotReleased = false;
    const releaseSlot = () => {
      if (slotReleased) return;
      slotReleased = true;
      activeRelayRequests = Math.max(0, activeRelayRequests - 1);
    };
    res.once('finish', releaseSlot);
    res.once('close', releaseSlot);

    let upstream;
    try {
      if (session.initialRequestDelayMs > 0 && resource.forcePlaylist && req.method === 'GET') {
        const delayMs = session.initialRequestDelayMs;
        session.initialRequestDelayMs = 0;
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
      upstream = await requestUpstream(resource.url, session.headers, req, 0, session.sourceOrigin);
      const response = upstream.response;
      const contentType = String(response.headers['content-type'] || '').toLowerCase();
      const finalTarget = new URL(upstream.finalUrl);
      const isPlaylist = resource.forcePlaylist ||
        /\.m3u8(?:$|[?#])/i.test(finalTarget.pathname + finalTarget.search) ||
        /mpegurl/i.test(contentType);

      if (isPlaylist && req.method !== 'HEAD' && response.statusCode >= 200 && response.statusCode < 300) {
        const text = await collectPlaylist(response);
        const rewritten = rewritePlaylist(text, upstream.finalUrl, session);
        const body = Buffer.from(rewritten, 'utf8');
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
        res.setHeader('Content-Length', body.length);
        res.writeHead(response.statusCode || 200);
        res.end(body);
        return true;
      }

      for (const name of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified']) {
        if (response.headers[name] !== undefined) res.setHeader(name, response.headers[name]);
      }
      res.writeHead(response.statusCode || 502);
      if (req.method === 'HEAD' || response.statusCode === 204 || response.statusCode === 304) {
        response.resume();
        res.end();
        return true;
      }
      res.on('close', () => {
        if (!res.writableEnded && !response.destroyed) response.destroy();
      });
      response.on('error', () => res.destroy());
      response.pipe(res);
      return true;
    } catch (error) {
      if (upstream && upstream.response && !upstream.response.destroyed) upstream.response.destroy();
      if (!res.headersSent) sendJson(res, 502, { ok: false, error: String(error && error.message || 'Upstream media request failed.') }, true);
      else res.destroy();
      return true;
    }
  }

  function getDiagnostics() {
    return {
      processLocal: true,
      activeRelayRequests,
      maxActiveRelayRequests: MAX_ACTIVE_RELAY_REQUESTS,
      totalRelayRequests,
      rejectedRelayRequests,
      activeSessions: sessions.size,
      registeredSources: sources.size,
      sessionAffinityRequired: true
    };
  }

  return { registerSources, createSession, handleRequest, getDiagnostics };
}

module.exports = { createCastRelay };
