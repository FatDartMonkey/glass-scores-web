import apiCore from "../../boxing-hook.js";
import * as resolver from "../../streamResolver.js";

const CONFIG_PATH = "cloudflare:environment";
const ACCESS_TTL_SECONDS = 7 * 24 * 60 * 60;
const SOURCE_TTL_MS = 15 * 60 * 1000;
const RELAY_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_JSON_BODY_BYTES = 64 * 1024;
const MAX_PLAYLIST_BYTES = 4 * 1024 * 1024;
const MAX_RELAY_URL_LENGTH = 18000;
const rateLimits = new Map();
const keyPromises = new Map();
// Coalesce identical cache misses within one Pages Function isolate.
const edgeCacheInFlight = new Map();

function jsonResponse(status, value, extraHeaders = {}) {
  const headers = new Headers(extraHeaders);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(JSON.stringify(value), { status, headers });
}

function getClientKey(request) {
  const ip = String(request.headers.get("CF-Connecting-IP") || "").trim();
  return ip || "unknown";
}

function allowRequest(request, bucket, limit, windowMs = 60000) {
  const now = Date.now();
  const key = bucket + ":" + getClientKey(request);
  const prior = rateLimits.get(key);
  const state = prior && prior.resetAt > now ? prior : { count: 0, resetAt: now + windowMs };
  state.count += 1;
  rateLimits.set(key, state);
  if (rateLimits.size > 5000) {
    for (const [entryKey, entry] of rateLimits) {
      if (!entry || entry.resetAt <= now) rateLimits.delete(entryKey);
    }
    while (rateLimits.size > 5000) rateLimits.delete(rateLimits.keys().next().value);
  }
  return state.count <= limit;
}


const NOVEMBER_FREE_MANIFEST_SHA256 = "5be82a10730dcda1b4d1e632baa1401d0b2e1f8a9a4655cff058bb4eafbb151c";

function inspectManifestSetting(rawValue) {
  const original = String(rawValue || "");
  const trimmed = original.trim();
  let normalized = trimmed;
  const quoteWrapped = (normalized.startsWith("\"") && normalized.endsWith("\"")) ||
    (normalized.startsWith("'") && normalized.endsWith("'"));
  if (quoteWrapped) normalized = normalized.slice(1, -1).trim();
  let parsed = null;
  try { parsed = new URL(normalized); } catch (_) {}
  const host = parsed ? parsed.hostname.toLowerCase() : "";
  const supportedHost = host === "highfly.to" || host.endsWith(".highfly.to") ||
    host === "highfly.is" || host.endsWith(".highfly.is");
  const validPath = !!(parsed && parsed.pathname.toLowerCase().endsWith("/manifest.json"));
  return {
    normalized,
    configured: !!normalized,
    host: host || null,
    usesHttps: !!(parsed && parsed.protocol === "https:"),
    supportedHost,
    validPath,
    hadOuterWhitespace: original !== original.trim(),
    hadOuterQuotes: quoteWrapped
  };
}

async function probeProviderJson(target) {
  try {
    const response = await fetch(target, {
      method: "GET",
      headers: {
        Accept: "application/json, text/plain, */*",
        "Accept-Language": "en-US,en;q=0.9",
        "User-Agent": "Mozilla/5.0 (compatible; GlassScores/2.1)"
      },
      signal: AbortSignal.timeout(12000)
    });
    const result = {
      httpStatus: response.status,
      ok: response.ok,
      contentType: String(response.headers.get("Content-Type") || "").split(";")[0] || null,
      jsonValid: false,
      itemCount: null,
      catalogs: []
    };
    if (!response.ok) {
      try { await response.body?.cancel(); } catch (_) {}
      return result;
    }
    const payload = await response.json();
    result.jsonValid = !!payload && typeof payload === "object" && !Array.isArray(payload);
    const rows = Array.isArray(payload && payload.metas) ? payload.metas
      : Array.isArray(payload && payload.items) ? payload.items
      : Array.isArray(payload && payload.results) ? payload.results : null;
    if (rows) result.itemCount = rows.length;
    if (Array.isArray(payload && payload.catalogs)) {
      result.itemCount = payload.catalogs.length;
      result.catalogs = payload.catalogs
        .filter((item) => item && item.type === "sport" && typeof item.id === "string")
        .slice(0, 2)
        .map((item) => ({ type: item.type, id: item.id }));
    }
    return result;
  } catch (error) {
    return { httpStatus: 0, ok: false, jsonValid: false, itemCount: null, error: String(error && error.name || "NetworkError") };
  }
}

async function runSportsProviderCheck(env) {
  const setting = inspectManifestSetting(env.SPORTS_ADDON_MANIFEST_URL);
  const normalized = setting.normalized;
  const expectedHostAndPath = setting.usesHttps && setting.supportedHost && setting.validPath;
  const fingerprint = normalized ? Array.from(await sha256(normalized), (byte) => byte.toString(16).padStart(2, "0")).join("") : "";
  const config = {
    configured: setting.configured,
    host: setting.host,
    usesHttps: setting.usesHttps,
    supportedHost: setting.supportedHost,
    pathEndsWithManifestJson: setting.validPath,
    hadOuterWhitespace: setting.hadOuterWhitespace,
    hadOuterQuotes: setting.hadOuterQuotes,
    matchesNovemberFreeManifest: fingerprint === NOVEMBER_FREE_MANIFEST_SHA256
  };
  if (!setting.configured || !expectedHostAndPath) {
    return { ok: false, reason: "INVALID_MANIFEST_CONFIGURATION", config, message: "The Cloudflare variable is empty or is not a valid HTTPS Highfly manifest URL." };
  }

  const parsed = new URL(normalized);
  const basePath = parsed.pathname.replace(/\/manifest\.json$/i, "").replace(/\/$/, "");
  const root = parsed.origin + basePath;
  const manifest = await probeProviderJson(normalized);
  // Use the manifest’s actual sports catalog IDs when available. If the manifest
  // itself is blocked, probe the IDs used by the older free Sports Streams setup.
  const idsToProbe = manifest.catalogs.length
    ? manifest.catalogs
    : [{ type: "sport", id: "sports_live" }, { type: "sport", id: "sports_today" }];
  const catalogProbes = [];
  for (const catalog of idsToProbe) {
    const type = String(catalog.type || "sport");
    const id = String(catalog.id || "");
    if (!id) continue;
    const target = root + "/catalog/" + encodeURIComponent(type) + "/" + encodeURIComponent(id) + ".json?skip=0";
    const result = await probeProviderJson(target);
    catalogProbes.push({ catalogId: id, ...result });
  }
  const manifestSummary = { ...manifest };
  delete manifestSummary.catalogs;

  const anyCatalogWorks = catalogProbes.some((item) => item.ok && item.jsonValid);
  let conclusion = "MIXED_PROVIDER_RESPONSE";
  if (manifest.ok && manifest.jsonValid && anyCatalogWorks) conclusion = "MANIFEST_AND_CATALOGS_WORK";
  else if (!manifest.ok && anyCatalogWorks) conclusion = "MANIFEST_BLOCKED_BUT_CATALOGS_WORK_STATIC_MANIFEST_MAY_WORK";
  else if (!manifest.ok && catalogProbes.length && catalogProbes.every((item) => item.httpStatus === 403)) conclusion = "MANIFEST_AND_CATALOGS_BLOCKED_STATIC_MANIFEST_WILL_NOT_FIX_ACCESS";
  else if (!manifest.ok && catalogProbes.every((item) => item.httpStatus === 404)) conclusion = "MANIFEST_BLOCKED_CATALOG_IDS_NOT_FOUND";

  return {
    ok: true,
    config,
    manifest: { ...manifestSummary, itemCount: manifest.jsonValid ? manifest.itemCount : null },
    catalogProbes,
    conclusion
  };
}
async function readJson(request) {
  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > MAX_JSON_BODY_BYTES) throw Object.assign(new Error("Request body is too large."), { status: 413 });
  const buffer = await request.arrayBuffer();
  if (buffer.byteLength > MAX_JSON_BODY_BYTES) throw Object.assign(new Error("Request body is too large."), { status: 413 });
  try {
    const value = buffer.byteLength ? JSON.parse(new TextDecoder().decode(buffer)) : {};
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("Request body must be a JSON object.");
    }
    return value;
  } catch (_) {
    throw Object.assign(new Error("Request body must be valid JSON."), { status: 400 });
  }
}

function cookieValue(request, name) {
  const cookies = String(request.headers.get("Cookie") || "").split(";");
  for (const part of cookies) {
    const item = part.trim();
    if (item.startsWith(name + "=")) return item.slice(name.length + 1);
  }
  return "";
}

function bytesToBase64Url(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(value) {
  const normalized = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function sha256(value) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(value))));
}

async function hmacKey(secret) {
  const cacheKey = "hmac:" + secret;
  if (!keyPromises.has(cacheKey)) {
    keyPromises.set(cacheKey, crypto.subtle.importKey(
      "raw", await sha256(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]
    ));
  }
  return keyPromises.get(cacheKey);
}

async function aesKey(secret) {
  const cacheKey = "aes:" + secret;
  if (!keyPromises.has(cacheKey)) {
    keyPromises.set(cacheKey, crypto.subtle.importKey(
      "raw", await sha256(secret), { name: "AES-GCM" }, false, ["encrypt", "decrypt"]
    ));
  }
  return keyPromises.get(cacheKey);
}



async function digestKey(value) {
  return bytesToBase64Url(await sha256(value));
}

async function cachedJson(context, request, cacheName, keyValue, ttlSeconds, loader) {
  const cache = typeof caches !== "undefined" ? caches.default : null;
  if (!ttlSeconds) return loader();

  const keyHash = await digestKey(cacheName + ":" + keyValue);
  const cacheUrl = new URL("/__scores_edge_cache__/" + cacheName + "/" + keyHash, request.url);
  const cacheKey = new Request(cacheUrl.toString(), { method: "GET" });
  const flightKey = cacheUrl.toString();

  // The Cache API is local to a Cloudflare data center. This in-isolate
  // single-flight layer prevents concurrent requests in the same isolate
  // from all missing the cache and hitting the upstream provider together.
  const existing = edgeCacheInFlight.get(flightKey);
  if (existing) {
    const shared = (await existing).clone();
    const headers = new Headers(shared.headers);
    headers.set("X-Scores-Cache", "COALESCED");
    return new Response(shared.body, {
      status: shared.status,
      statusText: shared.statusText,
      headers
    });
  }

  const pending = (async () => {
    if (cache) {
      try {
        const hit = await cache.match(cacheKey);
        if (hit) {
          const hitHeaders = new Headers(hit.headers);
          hitHeaders.set("X-Scores-Cache", "HIT");
          return new Response(hit.body, {
            status: hit.status,
            statusText: hit.statusText,
            headers: hitHeaders
          });
        }
      } catch (_) {}
    }

    const response = await loader();
    if (response.status < 200 || response.status >= 300) return response;
    const payload = await response.clone().json().catch(() => null);
    if (payload && (payload.ok === false || payload.error)) return response;

    const headers = new Headers(response.headers);
    headers.set("Cache-Control", "public, max-age=" + ttlSeconds);
    headers.set("X-Scores-Cache", "MISS");
    const cacheable = new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers
    });

    if (cache) {
      try {
        const put = cache.put(cacheKey, cacheable.clone());
        if (context && context.waitUntil) context.waitUntil(put);
        else await put;
      } catch (_) {}
    }
    return cacheable;
  })();

  edgeCacheInFlight.set(flightKey, pending);
  try {
    return await pending;
  } finally {
    if (edgeCacheInFlight.get(flightKey) === pending) edgeCacheInFlight.delete(flightKey);
  }
}

function apiCallTtl(method, args = []) {
  if (method === "scores:fetch" || method === "scores:fetch-league") {
    const dateValue = String(method === "scores:fetch" ? (args[0] || "") : (args[1] || ""));
    if (!/^\d{8}$/.test(dateValue)) return 20;
    const now = new Date();
    const today = String(now.getUTCFullYear()) +
      String(now.getUTCMonth() + 1).padStart(2, "0") +
      String(now.getUTCDate()).padStart(2, "0");
    const yesterdayDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
    const yesterday = String(yesterdayDate.getUTCFullYear()) +
      String(yesterdayDate.getUTCMonth() + 1).padStart(2, "0") +
      String(yesterdayDate.getUTCDate()).padStart(2, "0");
    if (dateValue > today) return 15 * 60;
    if (dateValue < yesterday) return 24 * 60 * 60;
    return 20;
  }
  const ttl = {
    "calendar:fetch-month": 300,
    "summary:fetch": 15,
    "standings:fetch": 300,
    "roster:fetch": 600,
    "player:fetch": 0,
    "teams:directory": 900,
    "team:schedule": 180,
    "team:center:fetch": 60,
    "player:search": 60,
    "game:search": 30,
    "team:search": 60,
    "winprobability:fetch": 10,
    "motorsports:f1:fetch": 120,
    "boxing:status": 180,
    "boxing:dashboard": 180,
    "boxing:upcoming": 180,
    "boxing:rankings": 1800,
    "boxing:profiles": 1800,
    "soccer:match:fetch": 45
  };
  return ttl[method] || 0;
}

function getStreamClientKey(request) {
  const supplied = String(request.headers.get("X-Stream-Client-Id") || "").trim();
  if (/^[a-zA-Z0-9_-]{16,128}$/.test(supplied)) return "browser:" + supplied;
  return "ip:" + getClientKey(request);
}

function sanitizeRelayHeaders(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const safe = {};
  let total = 0;
  for (const entry of Object.entries(value).slice(0, 24)) {
    const key = entry[0];
    const raw = entry[1];
    if (typeof raw !== "string" || raw.length > 2048 || /[\r\n]/.test(raw)) continue;
    if (!/^[a-z0-9-]{1,80}$/i.test(key)) continue;
    if (/^(host|content-length|connection|accept-encoding|transfer-encoding|sec-|access-control-|proxy-)/i.test(key)) continue;
    total += key.length + raw.length;
    if (total > 6144) break;
    safe[key] = raw;
  }
  return safe;
}

async function encryptRelayToken(payload, env) {
  const secret = String(env.CAST_RELAY_SECRET || "");
  if (secret.length < 32) throw new Error("CAST_RELAY_SECRET is not configured. Add a random secret of at least 32 characters in Cloudflare Pages settings.");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new TextEncoder().encode(JSON.stringify(payload));
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(secret), data));
  const token = bytesToBase64Url(new Uint8Array([...iv, ...encrypted]));
  if (token.length > MAX_RELAY_URL_LENGTH) throw new Error("This provider returned request headers that are too large for secure casting.");
  return token;
}

async function decryptRelayToken(token, env) {
  const secret = String(env.CAST_RELAY_SECRET || "");
  if (secret.length < 32 || !token || token.length > MAX_RELAY_URL_LENGTH) return null;
  try {
    const bytes = base64UrlToBytes(token);
    if (bytes.length < 29) return null;
    const iv = bytes.slice(0, 12);
    const encrypted = bytes.slice(12);
    const data = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await aesKey(secret), encrypted);
    const payload = JSON.parse(new TextDecoder().decode(data));
    if (!payload || Number(payload.expiresAt) <= Date.now()) return null;
    return payload;
  } catch (_) {
    return null;
  }
}

async function registerCastSources(result, env) {
  if (!result || result.ok !== true || !Array.isArray(result.streams)) return result;
  const streams = [];
  for (const stream of result.streams) {
    if (!stream || typeof stream !== "object") {
      streams.push(stream);
      continue;
    }
    let target;
    try {
      target = new URL(String(stream.url || ""));
    } catch (_) {
      streams.push(stream);
      continue;
    }
    if (!["https:", "http:"].includes(target.protocol) || target.username || target.password ||
        (target.port && target.port !== (target.protocol === "https:" ? "443" : "80"))) {
      streams.push(stream);
      continue;
    }
    target.hash = "";
    const relayHeaders = sanitizeRelayHeaders(stream.relayHeaders || stream.castHeaders || stream.headers);
    const safe = { ...stream };
    delete safe.relayHeaders;
    delete safe.castHeaders;
    safe.castRequiresRelay = Object.keys(relayHeaders).length > 0;
    safe.castSourceId = "";
    if (safe.castRequiresRelay && String(env.CAST_RELAY_SECRET || "").length >= 32) {
      safe.castSourceId = await encryptRelayToken({
        v: 1,
        url: target.toString(),
        sourceOrigin: target.origin,
        type: String(stream.type || "auto").toLowerCase(),
        mimeType: String(stream.mimeType || ""),
        headers: relayHeaders,
        expiresAt: Date.now() + SOURCE_TTL_MS
      }, env);
    }
    streams.push(safe);
  }
  return { ...result, streams };
}

function isSafeRelayUrl(rawUrl) {
  let target;
  try {
    target = new URL(String(rawUrl || ""));
  } catch (_) {
    return false;
  }
  if (!["https:", "http:"].includes(target.protocol) || target.username || target.password ||
      (target.port && target.port !== (target.protocol === "https:" ? "443" : "80")) || !target.hostname) return false;
  const host = target.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") ||
      host.endsWith(".internal") || host.endsWith(".test") || host.endsWith(".invalid") || host.endsWith(".example")) return false;
  if (host.includes(":")) return false;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) {
    const parts = host.split(".").map(Number);
    if (parts.some((part) => part < 0 || part > 255)) return false;
    const a = parts[0];
    const b = parts[1];
    const c = parts[2];
    if (a === 0 || a === 10 || a === 127 || a >= 224 ||
        (a === 100 && b >= 64 && b <= 127) ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && (b === 0 || b === 168)) ||
        (a === 192 && b === 88 && c === 99) ||
        (a === 198 && (b === 18 || b === 19 || b === 51)) ||
        (a === 203 && b === 0 && c === 113)) return false;
  }
  return true;
}

async function createCastSession(request, env, body) {
  const origin = String(request.headers.get("Origin") || "");
  const requestOrigin = new URL(request.url).origin;
  if (!origin || origin !== requestOrigin) return jsonResponse(403, { ok: false, error: "Cast sessions can only be created by Scores and Streams." });
  if (!allowRequest(request, "cast-session", 30)) return jsonResponse(429, { ok: false, error: "Too many cast sessions. Wait a moment and try again." });
  const source = await decryptRelayToken(String(body.sourceId || ""), env);
  if (!source || !source.url || !isSafeRelayUrl(source.url)) {
    return jsonResponse(410, { ok: false, error: "This stream selection expired or is not registered. Reopen the stream and cast again." });
  }
  if (source.type === "dash" || /dash\+xml/i.test(source.mimeType || "")) {
    return jsonResponse(415, { ok: false, error: "MPEG-DASH is not supported by the secure relay yet. Choose an HLS source for TV casting." });
  }
  const token = await encryptRelayToken({
    v: 1,
    url: source.url,
    sourceOrigin: source.sourceOrigin || new URL(source.url).origin,
    type: source.type,
    mimeType: source.mimeType,
    headers: source.headers || {},
    expiresAt: Date.now() + RELAY_TTL_MS
  }, env);
  return jsonResponse(200, {
    ok: true,
    relayUrl: requestOrigin + "/api/cast/relay/" + token,
    expiresInSeconds: Math.floor(RELAY_TTL_MS / 1000)
  });
}

async function fetchRelayUpstream(rawUrl, payload, request, redirects) {
  if (!isSafeRelayUrl(rawUrl)) throw new Error("The HLS playlist references a blocked or invalid media URL.");
  const target = new URL(rawUrl);
  const headers = new Headers(payload.headers || {});
  if (target.origin !== String(payload.sourceOrigin || "")) {
    headers.delete("Authorization");
    headers.delete("Cookie");
    headers.delete("Proxy-Authorization");
  }
  headers.set("Accept", request.headers.get("Accept") || "*/*");
  const range = request.headers.get("Range");
  const ifRange = request.headers.get("If-Range");
  if (range) headers.set("Range", range);
  if (ifRange) headers.set("If-Range", ifRange);
  const response = await fetch(target.toString(), {
    method: request.method === "HEAD" ? "HEAD" : "GET",
    headers,
    redirect: "manual",
    signal: AbortSignal.timeout(30000)
  });
  if ([301, 302, 303, 307, 308].includes(response.status)) {
    const location = response.headers.get("Location");
    if (!location || redirects >= 5) throw new Error("The stream provider redirected this request too many times.");
    await response.body?.cancel().catch(() => {});
    const next = new URL(location, target);
    const nextPayload = { ...payload, url: next.toString() };
    return fetchRelayUpstream(next.toString(), nextPayload, request, redirects + 1);
  }
  return response;
}

async function readPlaylistLimited(response) {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      length += part.value.byteLength;
      if (length > MAX_PLAYLIST_BYTES) {
        await reader.cancel();
        throw new Error("The upstream HLS playlist exceeded the size limit.");
      }
      chunks.push(part.value);
    }
  } finally {
    try { reader.releaseLock(); } catch (_) {}
  }
  const merged = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}

async function rewritePlaylist(playlist, baseUrl, payload, env, origin) {
  const lines = String(playlist || "").split(/\r?\n/);
  const result = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      result.push(line);
      continue;
    }
    if (trimmed.startsWith("#")) {
      const rewritten = await replacePlaylistUris(line, baseUrl, payload, env, origin);
      result.push(rewritten);
      continue;
    }
    const target = new URL(trimmed, baseUrl);
    const childToken = await encryptRelayToken({ ...payload, url: target.toString() }, env);
    result.push(line.replace(trimmed, origin + "/api/cast/relay/" + childToken));
  }
  return result.join("\n");
}

async function replacePlaylistUris(line, baseUrl, payload, env, origin) {
  const matches = [...String(line).matchAll(/URI=(["'])(.*?)\1/gi)];
  if (!matches.length) return line;
  let output = line;
  for (let i = matches.length - 1; i >= 0; i -= 1) {
    const match = matches[i];
    const rawUri = match[2];
    if (/^(data:|skd:|urn:)/i.test(rawUri)) continue;
    const target = new URL(rawUri, baseUrl);
    const childToken = await encryptRelayToken({ ...payload, url: target.toString() }, env);
    const replacement = "URI=" + match[1] + origin + "/api/cast/relay/" + childToken + match[1];
    output = output.slice(0, match.index) + replacement + output.slice(match.index + match[0].length);
  }
  return output;
}

async function relayMedia(request, env) {
  const match = new URL(request.url).pathname.match(/^\/api\/cast\/relay\/([A-Za-z0-9_-]+)$/);
  if (!match) return jsonResponse(404, { ok: false, error: "Cast relay resource not found." });
  if (request.method !== "GET" && request.method !== "HEAD") return jsonResponse(405, { ok: false, error: "Method not allowed." });
  if (!allowRequest(request, "cast-relay", 2400, 60000)) {
    return jsonResponse(429, { ok: false, error: "Cast relay request rate exceeded." }, { "Retry-After": "2" });
  }
  const payload = await decryptRelayToken(match[1], env);
  if (!payload || !payload.url || !isSafeRelayUrl(payload.url)) {
    return jsonResponse(410, { ok: false, error: "This cast session expired. Reopen the stream and cast again." });
  }
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
    "Access-Control-Allow-Headers": "Range, Accept, Origin, Content-Type, If-Range",
    "Access-Control-Expose-Headers": "Accept-Ranges, Content-Length, Content-Range, Content-Type, ETag, Last-Modified",
    "Cross-Origin-Resource-Policy": "cross-origin",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store"
  };
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  try {
    const upstream = await fetchRelayUpstream(payload.url, payload, request, 0);
    const contentType = String(upstream.headers.get("Content-Type") || "").toLowerCase();
    const finalUrl = upstream.url || payload.url;
    const isPlaylist = /\.m3u8(?:$|[?#])/i.test(new URL(finalUrl).pathname + new URL(finalUrl).search) || /mpegurl/i.test(contentType);
    if (isPlaylist && request.method !== "HEAD" && upstream.ok) {
      const playlist = await readPlaylistLimited(upstream);
      const rewritten = await rewritePlaylist(playlist, finalUrl, payload, env, new URL(request.url).origin);
      headers["Content-Type"] = "application/vnd.apple.mpegurl; charset=utf-8";
      return new Response(rewritten, { status: upstream.status, headers });
    }
    for (const name of ["Content-Type", "Content-Length", "Content-Range", "Accept-Ranges", "ETag", "Last-Modified"]) {
      const value = upstream.headers.get(name);
      if (value) headers[name] = value;
    }
    return new Response(request.method === "HEAD" ? null : upstream.body, {
      status: upstream.status,
      headers
    });
  } catch (error) {
    return jsonResponse(502, { ok: false, error: String(error && error.message || "Upstream media request failed.") }, headers);
  }
}

// Only the viewer requests public Torrentio metadata. Validate every reported hash
// against TorBox and authorize cached video files only. Never accept arbitrary URLs.
function extractTorboxKeyFromEnv(envObj) {
  const uuidPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
  const candidates = [
    envObj.GLASS_MOVIE_TORBOX_KEY,
    envObj.TORRENTIO_MANIFEST_URL,
    envObj.GLASS_MOVIE_MANIFEST_URL,
    envObj.MOVIE_ADDON_MANIFEST_URL
  ];
  for (const raw of candidates) {
    const input = String(raw || "").trim();
    if (!input) continue;
    if (uuidPattern.test(input)) return input;
    try {
      const parsed = new URL(input);
      if (parsed.origin !== "https://torrentio.strem.fun" || parsed.username || parsed.password) continue;
      const segments = decodeURIComponent(parsed.pathname).split("/").filter(Boolean);
      for (const seg of segments) {
        const pair = seg.split("|").find((part) => part.startsWith("torbox="));
        const candidate = pair ? pair.slice(7).trim() : "";
        if (uuidPattern.test(candidate)) return candidate;
      }
    } catch {}
  }
  return "";
}

const MOVIE_RATINGS_CACHE = new Map();
const MOVIE_RATINGS_TTL_MS = 24 * 60 * 60 * 1000;
const MOVIE_RATINGS_MISS_TTL_MS = 2 * 60 * 60 * 1000;

async function fetchRtScoreFromPage(item) {
  if (!item || !item.name) return null;
  const isSeries = item.type === "series";
  const section = isSeries ? "tv" : "m";
  const rawName = String(item.name).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  const slugBase = rawName.replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  const slugKeepHyphen = rawName.replace(/['’]/g, "").replace(/[^a-z0-9-]+/g, "_").replace(/^_+|_+$/g, "").replace(/_+-+_+/g, "-");
  if (!slugBase || slugBase.length > 100) return null;
  const yearMatch = /^(\d{4})/.exec(String(item.year || ""));
  const year = yearMatch ? yearMatch[1] : "";
  const candidates = [...new Set([
    year && !isSeries ? `${slugBase}_${year}` : "",
    slugBase,
    slugKeepHyphen !== slugBase ? slugKeepHyphen : ""
  ].filter(Boolean))];
  const normTitle = s => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const expectedNorm = normTitle(item.name);

  for (const slug of candidates) {
    try {
      const res = await fetch(`https://www.rottentomatoes.com/${section}/${encodeURIComponent(slug)}`, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          Accept: "text/html"
        },
        redirect: "follow",
        signal: AbortSignal.timeout(5500)
      });
      if (!res.ok) continue;
      const html = await res.text();
      const titleMatch = /<title>([^<]+)<\/title>/i.exec(html);
      const pageTitle = normTitle((titleMatch ? titleMatch[1] : "").replace(/\|\s*rotten\s*tomatoes.*$/i, "").replace(/season\s*\d+/i, ""));
      if (expectedNorm && pageTitle && !pageTitle.includes(expectedNorm) && !expectedNorm.includes(pageTitle)) continue;
      const cardMatch = /<script[^>]*id=["']media-scorecard-json["'][^>]*>([\s\S]*?)<\/script>/i.exec(html);
      if (!cardMatch) continue;
      const card = JSON.parse(cardMatch[1]);
      const critics = card && card.criticsScore;
      const pctMatch = critics && /^(\d{1,3})%$/.exec(String(critics.scorePercent || (critics.score ? critics.score + "%" : "")).trim());
      if (!pctMatch) continue;
      const score = Number(pctMatch[1]);
      if (Number.isInteger(score) && score >= 0 && score <= 100) {
        return { rt: score, fresh: score >= 60, certified: Boolean(critics.certified) };
      }
    } catch {}
  }
  return null;
}

async function fetchRottenTomatoesScores(rawInput, omdbKey) {
  const itemMeta = new Map();
  const idList = [];
  for (const entry of Array.isArray(rawInput) ? rawInput : []) {
    if (typeof entry === "string" && /^tt\d{5,12}$/.test(entry)) {
      idList.push(entry);
    } else if (entry && typeof entry === "object" && /^tt\d{5,12}$/.test(String(entry.id || ""))) {
      const id = String(entry.id);
      idList.push(id);
      if (entry.name) {
        itemMeta.set(id, {
          id,
          name: String(entry.name).slice(0, 120),
          year: String(entry.year || "").slice(0, 9),
          type: entry.type === "series" ? "series" : "movie"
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
    await Promise.allSettled(missing.map(async id => {
      try {
        const res = await fetch("https://www.omdbapi.com/?i=" + encodeURIComponent(id) + "&apikey=" + encodeURIComponent(omdbKey), {
          signal: AbortSignal.timeout(5000)
        });
        if (!res.ok) return;
        const body = await res.json().catch(() => null);
        const rtEntry = Array.isArray(body?.Ratings) ? body.Ratings.find(r => r && r.Source === "Rotten Tomatoes") : null;
        const match = rtEntry && /^(\d{1,3})%$/.exec(String(rtEntry.Value || "").trim());
        const score = match ? Number(match[1]) : NaN;
        if (Number.isInteger(score) && score >= 0 && score <= 100) {
          setCache(id, { rt: score, fresh: score >= 60 });
        }
      } catch {}
    }));
  }
  const afterOmdb = missing.filter(id => !ratings[id]);
  if (afterOmdb.length) {
    try {
      const values = afterOmdb.map(id => `"${id}"`).join(" ");
      const sparql = `SELECT ?imdb ?rt WHERE { VALUES ?imdb { ${values} } ?item wdt:P345 ?imdb . ?item p:P444 ?stmt . ?stmt ps:P444 ?rt ; pq:P459 wd:Q108403393 . }`;
      const res = await fetch("https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(sparql), {
        headers: {
          Accept: "application/sparql-results+json",
          "User-Agent": "GlassStreams/1.0 (https://glass-scores-web)"
        },
        signal: AbortSignal.timeout(8000)
      });
      if (res.ok) {
        const body = await res.json().catch(() => null);
        const rows = Array.isArray(body?.results?.bindings) ? body.results.bindings : [];
        const found = new Map();
        for (const row of rows) {
          const imdb = String(row?.imdb?.value || "").trim();
          const rawScore = String(row?.rt?.value || "").trim();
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
    } catch {}
  }
  const afterWiki = missing.filter(id => !ratings[id]);
  const rtCandidates = afterWiki.filter(id => itemMeta.has(id)).slice(0, 6);
  if (rtCandidates.length) {
    await Promise.allSettled(rtCandidates.map(async id => {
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

// Read only metadata ranges. Skip mdat and sample tables, even for a tail moov.
async function inspectMovie(source, allowed) {
  let target = new URL(source.url);
  let size, requests = 0;
  const pages = [];
  const signal = AbortSignal.timeout(12000);
  const invalid = () => { throw Error("Unsupported media header"); };
  async function read(offset, length) {
    if (!Number.isSafeInteger(offset) || offset < 0 || length < 1 || length > 65536) invalid();
    for (const p of pages) {
      if (offset >= p.start && offset + length <= p.start + p.data.length)
        return p.data.subarray(offset - p.start, offset - p.start + length);
    }
    for (;;) {
      if (++requests > 18 || !allowed(target)) invalid();
      const res = await fetch(target.href, { signal, redirect: "manual",
        headers: { Range: "bytes=" + offset + "-" + (offset + 65535), "Accept-Encoding": "identity" } });
      if ([301,302,303,307,308].includes(res.status) && res.headers.has("Location")) {
        await res.body?.cancel();
        target = new URL(res.headers.get("Location"), target);
        continue;
      }
      const m = /^bytes (\d+)-(\d+)\/(\d+)$/i.exec(res.headers.get("Content-Range") || "");
      if (res.status !== 206 || !m || +m[1] !== offset || +m[2] > offset + 65535 ||
          (size && size !== +m[3]) || !Number.isSafeInteger(+m[3]) || +m[3] <= +m[2]) {
        await res.body?.cancel();
        invalid();
      }
      size = +m[3];
      const data = new Uint8Array(+m[2] - offset + 1);
      const reader = res.body.getReader();
      let total = 0;
      try {
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) break;
          data.set(chunk.value, total);
          total += chunk.value.length;
        }
      } finally { await reader.cancel().catch(() => {}); }
      if (total !== data.length || total < length) invalid();
      pages.push({ start: offset, data });
      return data.subarray(0, length);
    }
  }
  const view = b => new DataView(b.buffer, b.byteOffset, b.length);
  const text = b => new TextDecoder().decode(b).split("\0")[0].trim().slice(0, 80);
  const tracks = [], layout = [];
  let video = "", width = 0, height = 0, container = "mp4", fragmented = false;
  let budget = 1400;
  async function* boxes(start, end) {
    for (let p = start; p + 8 <= end;) {
      if (--budget < 0) invalid();
      const head = await read(p, 8);
      let n = view(head).getUint32(0), body = p + 8;
      if (n === 1) {
        n = Number(view(await read(body, 8)).getBigUint64(0));
        body += 8;
      } else if (n === 0) n = end - p;
      if (n < body - p || p + n > end) invalid();
      yield { start: p, body, end: p + n, type: text(head.subarray(4)) };
      p += n;
    }
  }
  async function child(parent, type, skip = 0) {
    if (parent) for await (const box of boxes(parent.body + skip, parent.end)) {
      if (box.type === type) return box;
    }
  }
  const prefix = (box, n) => box && box.end - box.body >= n ? read(box.body, n) : invalid();

  // Parse the MPEG-4 ES descriptor and AudioSpecificConfig. MP4 sample entry
  // channelcount is often hard-coded to 2, including on 5.1 releases.
  function audioConfig(b) {
    let p = 4;
    function descriptor(tag) {
      if (b[p++] !== tag) return false;
      for (let i = 0; i < 4 && p < b.length; i++) if (!(b[p++] & 128)) return true;
      return false;
    }
    if (!descriptor(3)) return null;
    p += 2;
    const flags = b[p++];
    if (flags & 128) p += 2;
    if (flags & 64) p += 1 + b[p];
    if (flags & 32) p += 2;
    if (!descriptor(4)) return null;
    const object = b[p];
    if ([0x69, 0x6b].includes(object)) return { codec: "MP3" };
    if (![0x40,0x66,0x67,0x68].includes(object)) return null;
    p += 13;
    if (!descriptor(5) || p + 2 > b.length) return null;
    const profile = b[p] >> 3;
    if (![2,5,29].includes(profile)) return null;
    if (((b[p] & 7) * 2 + (b[p + 1] >> 7)) === 15) p += 3;
    const channels = [0,1,2,3,4,5,6,8][(b[p + 1] >> 3) & 15] || 0;
    return { codec: "AAC", channels, profile };
  }
  async function mp4Track(box) {
    const mdia = await child(box, "mdia");
    if (!mdia) return;
    const handler = text((await prefix(await child(mdia, "hdlr"),12)).subarray(8));
    if (!["soun","vide"].includes(handler)) return;
    const table = await child(await child(mdia,"minf"),"stbl");
    const desc = await child(table,"stsd");
    if (!desc || view(await prefix(desc,8)).getUint32(4) !== 1) invalid();
    const entry = (await boxes(desc.body + 8, desc.end).next()).value;
    if (!entry) invalid();
    if (handler === "vide") {
      const h = view(await prefix(entry,28)).getUint16(26);
      if (h > height) { height = h; width = view(await prefix(entry,28)).getUint16(24); video = entry.type; }
      return;
    }
    const tk = await child(box,"tkhd"), md = await child(mdia,"mdhd");
    const flags = (await prefix(tk,4))[3];
    const langOffset = (await prefix(md,1))[0] ? 32 : 20;
    const lang = view(await prefix(md,langOffset + 2)).getUint16(langOffset);
    const language = [10,5,0].map(s => String.fromCharCode(96 + ((lang >> s) & 31))).join("");
    const sample = view(await prefix(entry,28));
    const t = { language: /^[a-z]{3}$/.test(language) ? language : "und",
      codec: entry.type, channels: sample.getUint16(16), enabled: !!(flags & 1) };
    if (entry.type === "mp4a") {
      const es = await child(entry,"esds",sample.getUint16(8) === 1 ? 44 : 28);
      t.codec = "Unknown";
      if (es && es.end > es.body) Object.assign(t, audioConfig(await prefix(es,Math.min(512,es.end-es.body))));
    } else if (entry.type === ".mp3") t.codec = "MP3";
    else if (entry.type === "ac-3") t.codec = "AC-3";
    else if (entry.type === "ec-3") t.codec = "E-AC-3";
    tracks.push(t);
    layout.push([box.start+4,tk.body+3,flags]);
  }
  const header = await read(0,8);
  if (view(header).getUint32(0) === 0x1a45dfa3) {
    // Matroska and WebM use EBML variable-length integers.
    const data = pages[0].data;
    function vint(p, id) {
      if (!data[p]) invalid();
      const n = Math.clz32(data[p])-23;
      if (n > 8 || p+n > data.length) invalid();
      let value = id ? data[p] : (data[p] & (255 >> n));
      for (let j = 1; j < n; j++) value = value*256 + data[p+j];
      return [value,p+n];
    }
    function* elements(start,end) {
      for (let p=start; p<end && p<data.length;) {
        if (--budget < 0) invalid();
        const [id,q] = vint(p,true), [n,body] = vint(q,false);
        yield { id, start:p, body, end: Math.min(body+n,end) };
        p = body+n;
      }
    }
    function get(root,id) {
      if (root) for (const e of elements(root.body,root.end)) if (e.id===id) return e;
    }
    const str = e => e ? text(data.subarray(e.body,e.end)) : "";
    const num = e => e ? data.subarray(e.body,e.end).reduce((a,b)=>a*256+b,0) : 0;
    const root = {body:0,end:size};
    container = str(get(get(root,0x1a45dfa3),0x4282)) === "webm" ? "webm" : "mkv";
    const list = get(get(root,0x18538067),0x1654ae6b);
    if (!list || list.end>data.length) invalid();
    for (const e of elements(list.body,list.end)) {
      if (e.id !== 0xae) continue;
      const type = num(get(e,0x83)), codec = str(get(e,0x86));
      if (type===1) { video = codec; width = num(get(get(e,0xe0),0xb0)); height = num(get(get(e,0xe0),0xba)); }
      if (type!==2) continue;
      const flag = get(e,0x88);
      tracks.push({ language:str(get(e,0x22b59d)) || str(get(e,0x22b59c)) || "eng",
        name:str(get(e,0x536e)), codec:codec.replace(/^A_/,""), channels:num(get(get(e,0xe1),0x9f)) || 1,
        enabled:!flag || !!num(flag) });
      const lacing = get(e,0x9c);
      // The default FlagLacing value permits both laced and unlaced blocks.
      // A zero flag can be repurposed to explicitly clear FlagDefault.
      layout.push([e.start, e.end, flag ? flag.end-1 : 0,
        !flag && lacing && !num(lacing) ? lacing.start : 0, get(e,0xbf)?.start || 0]);
    }
    const crc = get(list,0xbf);
    if (layout.length > 1) {
      const start = layout[0][0], end = layout[layout.length-1][1];
      if (end-start > 4096) fragmented = true;
      else {
        const entries = layout.splice(0);
        layout.push({start, entries, crc: crc?.start, data:bytesToBase64Url(data.subarray(start,end))});
      }
    }
  } else {
    const moov = await child({body:0,end:size},"moov");
    if (!moov) invalid();
    for await (const box of boxes(moov.body,moov.end)) {
      if (box.type === "mvex") fragmented = true;
      if (box.type === "trak") await mp4Track(box);
    }
  }
  if (!video || !tracks.length || tracks.length>32 || height>16384) invalid();
  return { container, video, width, height, tracks, tracksCount:tracks.length, layout, size, fragmented };
}

// Only patch offsets from an authenticated relay token, never from client data.
// Replacing other track headers in MP4 with same-size free elements keeps every
// video offset, seek table and HTTP byte range intact.
function audioPatches(source, selected) {
  const patches = [];
  if (source.container === "mp4") {
    source.layout.forEach(([at,flag,value],i) => {
      if (i !== selected) patches.push([at,[102,114,101,101]]);
      else patches.push([flag,[value|3]]);
    });
  } else if (source.tracksCount > 1) {
    // Preserve all Matroska track numbers and block references. Put the chosen
    // entry first and change default flags without shifting the cluster index.
    const {start,entries,crc,data} = source.layout[0];
    const old = base64UrlToBytes(data);
    const bytes = new Uint8Array(old.length);
    const [from,to] = entries[selected];
    for (const [a,b,flag,lacing,checksum] of entries) {
      if (flag) old[flag-start] = a === from ? 1 : 0;
      if (lacing && a !== from) old[lacing-start] = 0x88;
      if (checksum) old[checksum-start] = 0xec;
    }
    bytes.set(old.subarray(from-start,to-start));
    bytes.set(old.subarray(0,from-start),to-from);
    bytes.set(old.subarray(to-start),to-start);
    if (crc) patches.push([crc,[0xec]]);
    patches.push([start,bytes]);
  }
  return patches.sort((a,b)=>a[0]-b[0]);
}

function trackBody(body, start, length, patches) {
  const relevant = patches.filter(([at,bytes]) => at < start+length && at+bytes.length > start);
  if (!body || !relevant.length) return body;
  const pair = typeof FixedLengthStream === "function" ? new FixedLengthStream(length) : new TransformStream();
  const reader = body.getReader(), writer = pair.writable.getWriter();
  let offset = start;
  const last = relevant[relevant.length-1];
  writer.closed.catch(() => { reader.cancel().catch(()=>{}); });
  (async () => {
    while (offset < last[0]+last[1].length) {
      const {done,value} = await reader.read();
      if (done) { await writer.close(); return; }
      for (const [at,bytes] of relevant) {
        for (let i=0; i<bytes.length; i++) {
          const j = at+i-offset;
          if (j>=0 && j<value.length) value[j]=bytes[i];
        }
      }
      offset += value.length;
      await writer.write(value);
    }
    reader.releaseLock();
    writer.releaseLock();
    await body.pipeTo(pair.writable);
  })().catch(() => {
    reader.cancel().catch(()=>{});
    writer.abort().catch(()=>{});
  });
  return pair.readable;
}

async function sharedMovies(request, env, url) {
  const key = extractTorboxKeyFromEnv(env);
  const enabled = Boolean(key);
  const fail = (status, reason) => jsonResponse(status, reason ? { ok: false, reason } : { ok: false });
  const fetchSite = request.headers.get("Sec-Fetch-Site");
  const reqOrigin = request.headers.get("Origin");
  const isPlayRequest = /^\/api\/movies\/play\/([\w-]+)$/.test(url.pathname) && ["GET", "HEAD", "OPTIONS"].includes(request.method);
  if (!isPlayRequest && fetchSite && fetchSite !== "same-origin" && (!reqOrigin || reqOrigin !== url.origin)) {
    return fail(403);
  }
  if (url.pathname === "/api/movies/status") return jsonResponse(200, { enabled });
  if (url.pathname === "/api/movies/ratings" && request.method === "POST") {
    const contentType = String(request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
    if ((reqOrigin && reqOrigin !== url.origin) || contentType !== "application/json") return fail(403);
    if (!allowRequest(request, "movie-ratings", 90)) return fail(429);
    const input = await readJson(request).catch(() => ({}));
    const raw = Array.isArray(input?.items) ? input.items : input?.ids;
    const ratings = await fetchRottenTomatoesScores(raw, env && env.OMDB_API_KEY || "");
    return jsonResponse(200, { ratings });
  }
  if (!enabled) return fail(404);
  const tokenEnv = { CAST_RELAY_SECRET: "glass-movie-direct-v2:" + key };
  const base = "https://api.torbox.app/v1/api/torrents/";
  const allowedApi = target => target.protocol === "https:" && !target.username &&
    !target.password && !target.port && (target.hostname === "torbox.app" || target.hostname.endsWith(".torbox.app"));
  const allowedMedia = target => target.protocol === "https:" && !target.username &&
    !target.password && (!target.port || target.port === "443") && isSafeRelayUrl(target.href);
  const isVideoExtension = pathname => /\.(mp4|m4v|mkv|webm|mov|avi)$/i.test(pathname || "");
  const mimeTypeFromExt = name => {
    const n = String(name || "");
    if (/\.mkv$/i.test(n)) return "video/x-matroska";
    if (/\.webm$/i.test(n)) return "video/webm";
    if (/\.mov$/i.test(n)) return "video/quicktime";
    if (/\.(mp4|m4v)$/i.test(n)) return "video/mp4";
    if (/\.avi$/i.test(n)) return "video/x-msvideo";
    return "";
  };
  const sniffMagicMime = bytes => {
    if (!bytes || bytes.length < 8) return "";
    if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
      let ascii = "";
      for (let i = 0; i < bytes.length; i++) ascii += String.fromCharCode(bytes[i]);
      return ascii.toLowerCase().includes("webm") ? "video/webm" : "video/x-matroska";
    }
    if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
      return "video/mp4";
    }
    return "";
  };
  const MAX_EPISODE_BYTES = 6 * 1024 ** 3;
  const MAX_SERIES_PACK_BYTES = 60 * 1024 ** 3;
  const baseName = name => String(name || "").split(/[\\/]/).pop() || "";
  const pickEpisodeFile = (files, season, episode) => {
    const videos = (Array.isArray(files) ? files : []).filter(f =>
      isVideoExtension(f && (f.name || f.short_name)) && Number(f.size) > 0 && Number(f.size) <= MAX_EPISODE_BYTES);
    if (!videos.length) return null;
    if (season == null || episode == null) {
      return videos.sort((a, b) => Number(b.size) - Number(a.size))[0];
    }
    const s = Number(season);
    const e = Number(episode);
    const sRe = new RegExp(`(?:^|[^\\d])s0*${s}[._\\s-]*e(?:p)?0*${e}(?:[^\\d]|$)`, "i");
    const sRangeRe = new RegExp(`(?:^|[^\\d])s0*${s}[._\\s-]*e(?:p)?\\d{1,3}[\\s._-]*(?:-|e)\\s*0*${e}(?:[^\\d]|$)`, "i");
    const xRe = new RegExp(`(?:^|[^\\d])0*${s}x0*${e}(?:[^\\d]|$)`, "i");
    const anySeasonRe = /(?:^|[^\d])s0*(\d{1,3})[._\s-]*e(?:p)?\d+/i;
    const epOnlyRe = new RegExp(`(?:^|[^\\d])(?:ep?|episode)[._\\s-]*0*${e}(?:[^\\d]|$)`, "i");
    const bySizeDesc = (a, b) => Number(b.size) - Number(a.size);
    const matchBy = fn => videos.filter(f => fn(baseName(f.short_name || f.name))).sort(bySizeDesc)[0];
    return (
      matchBy(n => sRe.test(n)) ||
      matchBy(n => xRe.test(n)) ||
      matchBy(n => sRangeRe.test(n)) ||
      matchBy(n => {
        const sm = anySeasonRe.exec(n);
        if (sm && Number(sm[1]) !== s) return false;
        return epOnlyRe.test(n);
      }) ||
      (videos.length === 1 ? videos[0] : null)
    );
  };
  async function provider(path, form) {
    let res;
    try {
      res = await fetch(base + path, {
        headers: { Authorization: "Bearer " + key, Accept: "application/json" },
        method: form ? "POST" : "GET", body: form, redirect: "manual", signal: AbortSignal.timeout(20000)
      });
    } catch {
      throw { status: 502, reason: "Provider unreachable" };
    }
    if (!res.ok) throw { status: 502, reason: "TorBox HTTP " + res.status };
    const body = await res.json().catch(() => null);
    if (!body || typeof body !== "object") throw { status: 502, reason: "Unexpected provider response" };
    return body.success ? body.data : null;
  }
  if (request.method === "POST") {
    const contentType = String(request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
    if ((reqOrigin && reqOrigin !== url.origin) || contentType !== "application/json") return fail(403);
    if (!allowRequest(request, "movie-list", 20)) return fail(429);
    const input = await readJson(request);
    const sourceMatch = /^\/api\/movies\/sources\/(tt\d{5,12})(?::(\d{1,3}):(\d{1,4}))?$/.exec(url.pathname);
    if (sourceMatch) {
      const isSeries = sourceMatch[2] !== undefined && sourceMatch[3] !== undefined;
      const season = isSeries ? Number(sourceMatch[2]) : null;
      const episode = isSeries ? Number(sourceMatch[3]) : null;
      if (isSeries && (!Number.isInteger(season) || season < 0 || season > 200 || !Number.isInteger(episode) || episode < 1 || episode > 5000)) {
        return fail(400);
      }
      if (!Array.isArray(input.hashes) || input.hashes.length > 50 ||
          input.hashes.some(h => typeof h !== "string" || !/^[0-9a-f]{40}$/.test(h))) return fail(400);
      const hashes = [...new Set(input.hashes)];
      if (!hashes.length) return jsonResponse(200, { streams: [] });
      let response;
      try {
        response = await fetch(base + "checkcached?format=list&list_files=true", {
          method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
          body: JSON.stringify({ hashes }), redirect: "manual", signal: AbortSignal.timeout(18000)
        });
      } catch {
        return fail(502, "Provider unreachable");
      }
      if (!response.ok) return fail(502, "TorBox HTTP " + response.status);
      const body = await response.json().catch(() => null);
      if (!body || !body.success) return fail(502, "Unexpected provider response");
      const cache = body.data || [];
      const entries = Array.isArray(cache) ? cache.map(m => [String(m?.hash || "").toLowerCase(), m]) : Object.entries(cache);
      const streams = [];
      for (const hash of hashes) {
        const matchEntry = entries.find(([k, m]) => (k && k.toLowerCase() === hash) || String(m?.hash || "").toLowerCase() === hash);
        const item = matchEntry ? matchEntry[1] : null;
        if (!item) continue;
        let size = Number(item?.size || 0);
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
        const ticket = await encryptRelayToken(payload, tokenEnv);
        streams.push({ hash, ticket, size, isPack: isSeries && Number(item?.size || 0) > size * 1.35 });
      }
      return jsonResponse(200, { streams });
    }
    if (url.pathname === "/api/movies/cast-url") {
      const playPath = String(input?.playUrl || "").trim();
      const pm = /^\/api\/movies\/play\/([\w-]+)$/.exec(playPath);
      if (!pm) return fail(400);
      const source = await decryptRelayToken(pm[1], tokenEnv);
      if (!source?.url) return fail(403);
      let target = new URL(source.url);
      let detectedType = "";
      let sniffedType = "";
      for (let n = 0; n < 6; n++) {
        if (!allowedApi(target) && !allowedMedia(target)) return jsonResponse(200, { ok: false, reason: "unsafe-url", contentType: source.mimeType || "" });
        const probe = await fetch(target.href, {
          method: "GET",
          redirect: "manual",
          headers: { Range: "bytes=0-31" },
          signal: AbortSignal.timeout(12000)
        }).catch(() => null);
        if (!probe) return jsonResponse(200, { ok: false, reason: "probe-failed", contentType: source.mimeType || "" });
        if ([301, 302, 303, 307, 308].includes(probe.status)) {
          await probe.body?.cancel().catch(() => {});
          const loc = probe.headers.get("Location");
          if (!loc) return jsonResponse(200, { ok: false, reason: "missing-location", contentType: source.mimeType || "" });
          target = new URL(loc, target);
          continue;
        }
        detectedType = (probe.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
        try {
          const buf = new Uint8Array(await probe.arrayBuffer());
          sniffedType = sniffMagicMime(buf);
        } catch {}
        break;
      }
      const contentType = sniffedType || (source.mimeType && source.mimeType.startsWith("video/") ? source.mimeType : "") ||
        mimeTypeFromExt(target.pathname) || (detectedType && detectedType.startsWith("video/") ? detectedType : "video/mp4");
      const host = target.hostname.toLowerCase();
      const includesKey = target.href.toLowerCase().includes(key.toLowerCase());
      const isApiHost = host === "api.torbox.app";
      if (includesKey || isApiHost || (!allowedApi(target) && !allowedMedia(target))) {
        return jsonResponse(200, {
          ok: false,
          reason: includesKey ? "includes-key" : (isApiHost ? "api-host" : "unsafe-url"),
          contentType
        });
      }
      return jsonResponse(200, { ok: true, url: target.href, contentType });
    }
    if (url.pathname !== "/api/movies/select") return fail(404);
    const selected = await decryptRelayToken(String(input.ticket || ""), tokenEnv);
    if (!selected?.hash || !/^[0-9a-f]{40}$/.test(selected.hash)) return fail(403);
    const selSeason = selected.season != null ? Number(selected.season) : null;
    const selEpisode = selected.episode != null ? Number(selected.episode) : null;
    const form = new FormData();
    form.set("magnet", "magnet:?xt=urn:btih:" + selected.hash);
    form.set("add_only_if_cached", "true");
    form.set("seed", "3");
    form.set("allow_zip", "false");
    const added = await provider("createtorrent", form);
    const id = Number(added?.torrent_id);
    if (!Number.isSafeInteger(id) || id <= 0) return fail(409);
    const record = await provider("mylist?bypass_cache=true&id=" + id);
    const torrent = Array.isArray(record) ? record.find(t => Number(t.id) === id) : record;
    if (String(torrent?.hash || "").toLowerCase() !== selected.hash) return fail(409);
    const file = pickEpisodeFile(torrent?.files, selSeason, selEpisode);
    if (!file || !Number.isInteger(file.id)) return fail(409, selSeason != null ? "Episode not found in pack" : undefined);
    const mimeType = mimeTypeFromExt(file.short_name || file.name) || "video/mp4";
    const download = await provider(
      "requestdl?token=" + encodeURIComponent(key) + "&torrent_id=" + id + "&file_id=" + file.id + "&zip_link=false&redirect=false"
    );
    let downloadUrl;
    try { downloadUrl = new URL(String(download || "")); } catch { return fail(502, "Unexpected provider response"); }
    if (!allowedApi(downloadUrl) && !allowedMedia(downloadUrl)) return fail(502, "Unexpected provider response");
    const token = await encryptRelayToken({ url: downloadUrl.href, mimeType, expiresAt: Date.now() + 10800000 }, tokenEnv);
    return jsonResponse(200, { url: "/api/movies/play/" + token, mimeType });
  }
  if (request.method === "OPTIONS" && /^\/api\/movies\/play\/([\w-]+)$/.test(url.pathname)) {
    return new Response(null, { status: 204, headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
      "Access-Control-Allow-Headers": "Range, Accept, Origin, Content-Type, If-Range",
      "Access-Control-Max-Age": "86400"
    } });
  }
  if (!["GET", "HEAD"].includes(request.method)) return fail(405);
  const match = /^\/api\/movies\/play\/([\w-]+)$/.exec(url.pathname);
  if (!match) return fail(404);
  if (!allowRequest(request, "movie-play", 180)) return fail(429);
  const source = await decryptRelayToken(match[1], tokenEnv);
  if (!source?.url) return fail(403);
  if (url.searchParams.has("inspect")) {
    if (request.method !== "GET" || source.layout || !allowRequest(request,"audio-info",30)) return fail(400);
    try {
      const info = await inspectMovie(source, u => allowedApi(u) || allowedMedia(u));
      const { container, video, width, height, tracks, layout, tracksCount, size, fragmented } = info;
      let playPath = url.pathname;
      const selectable = tracksCount > 1 && !fragmented;
      if (selectable) {
        const mimeType = container === "mp4" ? "video/mp4" : container === "webm" ? "video/webm" : "video/x-matroska";
        const token = await encryptRelayToken({ ...source, mimeType, layout, tracksCount, container, size }, tokenEnv);
        playPath = "/api/movies/play/" + token;
      }
      return jsonResponse(200,{container, video, width, height, tracks, playPath, selectable});
    } catch { return fail(422,"Audio metadata unavailable"); }
  }
  const audio = url.searchParams.get("audio");
  if (audio !== null && (!source.layout || !/^\d{1,2}$/.test(audio) || Number(audio) >= source.tracksCount)) return fail(400);
  const range = request.headers.get("Range");
  if (range && !/^bytes=\d*-\d*$/.test(range)) return fail(416);
  let target = new URL(source.url);
  for (let n = 0; n < 5; n++) {
    if (!allowedApi(target) && !allowedMedia(target)) return fail(502, "Unexpected provider response");
    let upstream;
    // Limit time to response headers. A Range body can stream for hours.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    try {
      upstream = await fetch(target.href, { method: request.method, redirect: "manual",
        headers: range ? { Range: range } : {}, signal: controller.signal });
    } catch {
      return fail(502, "Provider unreachable");
    } finally {
      clearTimeout(timer);
    }
    if ([301, 302, 303, 307, 308].includes(upstream.status)) {
      await upstream.body?.cancel();
      const loc = upstream.headers.get("Location");
      if (!loc) return fail(502, "Unexpected provider response");
      target = new URL(loc, target);
      continue;
    }
    const rawType = (upstream.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
    const okType = !rawType || /^(video\/[-+.\w]+|application\/(octet-stream|mp4|x-matroska|force-download)|binary\/octet-stream)$/.test(rawType);
    if (![200, 206].includes(upstream.status) || (!okType && !isVideoExtension(target.pathname))) {
      await upstream.body?.cancel();
      return fail(upstream.status === 416 ? 416 : 502, upstream.status === 416 ? undefined : "TorBox HTTP " + upstream.status);
    }
    const extType = mimeTypeFromExt(target.pathname) || "video/mp4";
    const tokenType = source.mimeType && String(source.mimeType).startsWith("video/") ? source.mimeType : "";
    const type = tokenType || (rawType && rawType.startsWith("video/") ? rawType : extType);
    const headers = new Headers({
      "Content-Type": type,
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "cross-origin",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Expose-Headers": "Accept-Ranges, Content-Length, Content-Range"
    });
    for (const h of ["Accept-Ranges", "Content-Length", "Content-Range"]) {
      if (upstream.headers.has(h)) headers.set(h, upstream.headers.get(h));
    }
    if (audio !== null && request.method === "GET" && upstream.body) {
      const part = /^bytes (\d+)-(\d+)\/(\d+)$/i.exec(headers.get("Content-Range") || "");
      const start = part ? +part[1] : 0;
      const length = part ? +part[2]-start+1 : Number(headers.get("Content-Length")) || source.size;
      if ((upstream.status === 206 && !part) || length < 1 ||
          (part ? +part[3] !== source.size : length !== source.size)) {
        await upstream.body.cancel();
        return fail(502,"Media changed. Reopen the movie.");
      }
      const body = trackBody(upstream.body,start,length,audioPatches(source,Number(audio)));
      return new Response(body, {status:upstream.status,headers});
    }
    return new Response(upstream.body, { status: upstream.status, headers });
  }
  return fail(502, "Unexpected provider response");
}

async function handleApi(context) {
  const request = context.request;
  const env = context.env || {};
  const url = new URL(request.url);
  const method = request.method.toUpperCase();

  if (url.pathname.startsWith("/api/cast/relay/")) {
    if (method === "OPTIONS") {
      return new Response(null, { status: 204, headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
        "Access-Control-Allow-Headers": "Range, Accept, Origin, Content-Type, If-Range",
        "Access-Control-Max-Age": "86400"
      } });
    }
    return relayMedia(request, env);
  }

  if (url.pathname === "/api/health" && method === "GET") {
    return jsonResponse(200, {
      ok: true,
      service: "scores-and-streams-cloudflare",
      version: "cloudflare-native-browser-addon-client",
      hosting: "Cloudflare Pages Functions",
      streamingConfigured: !!String(env.SPORTS_ADDON_MANIFEST_URL || "").trim(),
      legacyFreeManifestFallback: true,
      sportsStreamsRequestPath: "visitor-browser-direct",
      castRelay: "stateless-encrypted-tokens"
    });
  }

  if (url.pathname === "/api/auth/session" && method === "GET") {
    return jsonResponse(200, { ok: true, required: false, authenticated: true });
  }

  if ((url.pathname === "/api/auth/login" || url.pathname === "/api/auth/logout") && method === "POST") {
    return jsonResponse(200, { ok: true, required: false });
  }

  if (url.pathname.startsWith("/api/movies/")) {
    try { return await sharedMovies(request, env, url); }
    catch (error) {
      const status = Number(error?.status) || 502;
      const reason = typeof error?.reason === "string" ? error.reason : "Provider unreachable";
      return jsonResponse(status, { ok: false, reason, error: "Movie service unavailable." });
    }
  }

  if (url.pathname === "/api/analytics/config" && method === "GET") {
    const configuredId = String(env.GA_MEASUREMENT_ID || "").trim();
    const measurementId = /^G-[A-Z0-9]+$/i.test(configuredId) ? configuredId : "";
    return jsonResponse(200, { ok: true, enabled: !!measurementId, measurementId });
  }

  if (url.pathname === "/api/stream/diagnostics" && method === "GET") {
    return jsonResponse(200, {
      ok: true,
      resolver: resolver.getStreamResolverDiagnostics(),
      relay: { mode: "stateless-encrypted-tokens", processLocal: false, sessionAffinityRequired: false }
    });
  }

  if (url.pathname === "/api/stream/provider-check" && method === "GET") {
    if (!allowRequest(request, "stream-provider-check", 2, 300000)) {
      return jsonResponse(429, { ok: false, reason: "RATE_LIMITED", message: "Provider diagnostics are limited to two checks every five minutes." });
    }
    return jsonResponse(200, await runSportsProviderCheck(env));
  }

  // Provider requests originate in the visitor browser, as they do in Stremio Web.
  // The addon URL is an account-specific configuration and stays behind this access gate.
  if (url.pathname === "/api/streams/browser-config" && method === "GET") {
    if (!allowRequest(request, "stream-browser-config", 20)) {
      return jsonResponse(429, { ok: false, error: "Too many Sports Streams configuration requests." });
    }
    const setting = inspectManifestSetting(env.SPORTS_ADDON_MANIFEST_URL);
    if (!setting.configured || !setting.usesHttps || !setting.supportedHost || !setting.validPath) {
      return jsonResponse(503, { ok: false, error: "Sports Streams manifest configuration is invalid." });
    }
    return jsonResponse(200, { ok: true, manifestUrl: setting.normalized }, { "Cache-Control": "private, no-store" });
  }

  if (url.pathname === "/api/streams/browser/process-manifest" && method === "POST") {
    if (!allowRequest(request, "stream-browser-manifest", 60)) return jsonResponse(429, { ok: false, error: "Too many manifest processing requests." });
    const body = await readJson(request);
    const manifest = body.manifest;
    if (!manifest || typeof manifest !== "object" || Array.isArray(manifest) ||
        !Array.isArray(manifest.resources) || !Array.isArray(manifest.catalogs)) {
      return jsonResponse(400, { ok: false, reason: "INVALID_MANIFEST", message: "The provider did not return a valid Stremio manifest." });
    }
    const resources = manifest.resources.map((item) => typeof item === "string" ? item : String(item && item.name || ""));
    if (!resources.includes("catalog") || !resources.includes("stream")) {
      return jsonResponse(422, { ok: false, reason: "ADDON_UNSUPPORTED", message: "The addon must expose both catalog and stream resources." });
    }
    return jsonResponse(200, { ok: true, ...resolver.buildAddonCatalogGroups(manifest) });
  }

  if (url.pathname === "/api/streams/browser/process-catalog" && method === "POST") {
    if (!allowRequest(request, "stream-browser-catalog", 120)) return jsonResponse(429, { ok: false, error: "Too many catalog processing requests." });
    const body = await readJson(request);
    return jsonResponse(200, resolver.normalizeAddonCatalogItems(body.catalog, body.skip, body.payload));
  }

  if (url.pathname === "/api/streams/browser/process-streams" && method === "POST") {
    if (!allowRequest(request, "stream-browser-streams", 120)) return jsonResponse(429, { ok: false, error: "Too many stream processing requests." });
    const body = await readJson(request);
    const processed = resolver.normalizeAddonStreams(body.catalog, body.metaId, body.payload);
    return jsonResponse(200, await registerCastSources(processed, env));
  }

  if (url.pathname === "/api/cast/session" && method === "POST") {
    const body = await readJson(request);
    return createCastSession(request, env, body);
  }

  if (url.pathname === "/api/scores/batch" && method === "POST") {
    if (!allowRequest(request, "scores-batch", 60)) {
      return jsonResponse(429, { ok: false, error: "Too many scoreboard batches. Please wait a moment and try again." });
    }

    const body = await readJson(request);
    if (!Array.isArray(body.requests) || body.requests.length < 1 || body.requests.length > 20) {
      return jsonResponse(400, { ok: false, error: "A batch must contain between 1 and 20 scoreboard requests." });
    }

    const validLeagues = new Set(["NBA", "NFL", "CBB", "CFB", "MLB", "SOCCER", "UFC"]);
    const requests = [];
    for (const item of body.requests) {
      const league = String(item && item.league || "").trim().toUpperCase();
      const date = String(item && item.date || "").trim();
      if (!validLeagues.has(league) || !/^\d{8}$/.test(date)) {
        return jsonResponse(400, { ok: false, error: "Each scoreboard request requires a supported league and YYYYMMDD date." });
      }
      const competitionId = league === "SOCCER"
        ? String(item && item.competitionId || "").trim().slice(0, 100)
        : "";
      requests.push({ league, date, competitionId });
    }

    const results = new Array(requests.length);
    let cursor = 0;
    const workers = Array.from({ length: Math.min(6, requests.length) }, async () => {
      while (cursor < requests.length) {
        const index = cursor++;
        const item = requests[index];
        const args = [item.league, item.date, item.competitionId || undefined];
        const ttl = apiCallTtl("scores:fetch-league", args);
        const run = async () => {
          try {
            return jsonResponse(200, await apiCore.invoke("scores:fetch-league", args));
          } catch (error) {
            return jsonResponse(200, { ok: false, error: String(error && error.message || "Sports data request failed.") });
          }
        };
        try {
          const response = ttl
            ? await cachedJson(
                context,
                request,
                "api-call",
                "scores:fetch-league:" + JSON.stringify(args),
                ttl,
                run
              )
            : await run();
          results[index] = {
            league: item.league,
            date: item.date,
            result: await response.json()
          };
        } catch (error) {
          results[index] = {
            league: item.league,
            date: item.date,
            result: { ok: false, error: String(error && error.message || "Scoreboard request failed.") }
          };
        }
      }
    });
    await Promise.all(workers);
    return jsonResponse(200, { ok: true, results });
  }

  if (url.pathname === "/api/call" && method === "POST") {
    if (!allowRequest(request, "api", 180)) return jsonResponse(429, { ok: false, error: "Too many requests. Please wait a moment and try again." });
    const body = await readJson(request);
    const apiMethod = String(body.method || "");
    const args = Array.isArray(body.args) ? body.args : [];
    if (!apiCore.channels.includes(apiMethod)) return jsonResponse(400, { ok: false, error: "Unsupported Scores and Streams API operation." });
    if (args.length > 5) return jsonResponse(400, { ok: false, error: "Too many API arguments." });
    const ttl = apiCallTtl(apiMethod, args);
    // Cache a complete scoreboard snapshot independently of the caller's
    // known-game list. Differential score updates are useful in-process, but
    // must never become the shared edge-cache payload for another browser.
    const invokeArgs = apiMethod === "scores:fetch-league" ? args.slice(0, 3) : args;
    const cacheArgs = apiMethod === "scores:fetch-league" ? args.slice(0, 3) : args;
    const run = async () => {
      try {
        return jsonResponse(200, await apiCore.invoke(apiMethod, invokeArgs));
      } catch (error) {
        return jsonResponse(200, { ok: false, error: String(error && error.message || "Sports data request failed.") });
      }
    };
    if (!ttl) return run();
    return cachedJson(context, request, "api-call", apiMethod + ":" + JSON.stringify(cacheArgs), ttl, run);
  }

  const streamOptions = {
    configPath: CONFIG_PATH,
    defaultManifestUrl: String(env.SPORTS_ADDON_MANIFEST_URL || "").trim(),
    fetchImpl: (target, init) => fetch(target, init)
  };
  // Partition provider catalog edge-cache entries by the configured manifest.
  // The URL contains a private per-account token, so only its digest is used.
  const manifestCacheScope = streamOptions.defaultManifestUrl
    ? await digestKey(streamOptions.defaultManifestUrl)
    : "unconfigured";
  const clientId = getStreamClientKey(request);

  if (url.pathname === "/api/streams/catalogs" && method === "GET") {
    if (!allowRequest(request, "stream-catalogs", 30)) return jsonResponse(429, { ok: false, reason: "RATE_LIMITED", message: "Too many catalog refreshes. Wait a moment and try again." });
    const forceRefresh = url.searchParams.get("force") === "1";
    if (forceRefresh) resolver.clearResolverCache();
    const run = async () => {
      try {
        await resolver.ensureStreamConfig(CONFIG_PATH, streamOptions.defaultManifestUrl);
        const result = await resolver.withProviderRequestContext({ clientId, priority: 5 }, () =>
          resolver.listAddonCatalogs({ ...streamOptions, forceRefresh })
        );
        return jsonResponse(200, result);
      } catch (error) {
        return jsonResponse(200, { ok: false, reason: "CATALOGS_UNAVAILABLE", message: String(error && error.message || "Could not load Sports Streams catalogs.") });
      }
    };
    if (forceRefresh) return run();
    return cachedJson(context, request, "stream-catalogs", manifestCacheScope + ":all", 60, run);
  }

  if (url.pathname === "/api/streams/catalog" && method === "POST") {
    if (!allowRequest(request, "stream-catalog-items", 60)) return jsonResponse(429, { ok: false, reason: "RATE_LIMITED", message: "Too many catalog requests. Wait a moment and try again." });
    const body = await readJson(request);
    const run = async () => {
      try {
        await resolver.ensureStreamConfig(CONFIG_PATH, streamOptions.defaultManifestUrl);
        const result = await resolver.withProviderRequestContext({ clientId, priority: 5 }, () =>
          resolver.getAddonCatalogItems(body.catalogId, body.catalogType || "sport", body.skip || 0, body.search || "", streamOptions)
        );
        return jsonResponse(200, result);
      } catch (error) {
        return jsonResponse(200, { ok: false, reason: "CATALOG_FETCH_FAILED", message: String(error && error.message || "Could not load catalog entries.") });
      }
    };
    if (body.forceRefresh === true) return run();
    return cachedJson(context, request, "stream-catalog-items", manifestCacheScope + ":" + JSON.stringify([
      body.catalogId || "", body.catalogType || "sport", body.skip || 0, body.search || ""
    ]), 45, run);
  }

  if (url.pathname === "/api/streams/resolve" && method === "POST") {
    if (!allowRequest(request, "stream-item-resolve", 12)) return jsonResponse(429, { ok: false, reason: "RATE_LIMITED", message: "Too many stream lookups. Please wait before trying again." });
    const body = await readJson(request);
    try {
      await resolver.ensureStreamConfig(CONFIG_PATH, streamOptions.defaultManifestUrl);
      const result = await resolver.withProviderRequestContext({ clientId, priority: 7 }, () =>
        resolver.resolveAddonCatalogItem(body.catalogId, body.catalogType || "sport", body.metaId, streamOptions)
      );
      return jsonResponse(200, await registerCastSources(result, env));
    } catch (error) {
      return jsonResponse(200, { ok: false, reason: "STREAM_LOOKUP_FAILED", message: String(error && error.message || "Could not resolve this event.") });
    }
  }

  if (url.pathname === "/api/stream/resolve" && method === "POST") {
    if (!allowRequest(request, "stream", 60)) return jsonResponse(429, { ok: false, reason: "RATE_LIMITED", message: "Too many stream lookups. Please wait before trying again." });
    const body = await readJson(request);
    const game = body.game && typeof body.game === "object" ? body.game : null;
    if (!game) return jsonResponse(400, { ok: false, reason: "INVALID_GAME", message: "A valid game selection is required." });
    try {
      await resolver.ensureStreamConfig(CONFIG_PATH, streamOptions.defaultManifestUrl);
      const result = await resolver.resolveStream(game, {
        ...streamOptions,
        allowAnyLiveFallback: false,
        clientId,
        forceRefresh: body.forceRefresh === true
      });
      const registered = await registerCastSources(result, env);
      const safe = { ...registered };
      delete safe.configPath;
      if (!safe.ok && !streamOptions.defaultManifestUrl) {
        safe.reason = "CONFIG_REQUIRED";
        safe.message = "Add the Sports Streams addon manifest URL as the SPORTS_ADDON_MANIFEST_URL secret in Cloudflare Pages settings.";
      }
      return jsonResponse(200, safe);
    } catch (error) {
      return jsonResponse(200, { ok: false, reason: "RESOLVE_ERROR", message: String(error && error.message || "The stream provider could not be reached.") });
    }
  }

  if (url.pathname === "/api/stream/recap" && method === "POST") {
    if (!allowRequest(request, "stream-recap", 12)) return jsonResponse(429, { ok: false, reason: "RATE_LIMITED", message: "Too many recap lookups. Please wait before trying again." });
    const body = await readJson(request);
    const game = body.game && typeof body.game === "object" ? body.game : null;
    if (!game) return jsonResponse(400, { ok: false, reason: "INVALID_GAME", message: "A valid completed game is required." });
    try {
      await resolver.ensureStreamConfig(CONFIG_PATH, streamOptions.defaultManifestUrl);
      const result = await resolver.withProviderRequestContext({ clientId, priority: 6, forceRefresh: body.forceRefresh === true }, () =>
        resolver.resolveGameRecap({ ...game, state: "post" }, {
          ...streamOptions,
          clientId,
          forceRefresh: body.forceRefresh === true
        })
      );
      const registered = await registerCastSources(result, env);
      const safe = { ...registered };
      delete safe.configPath;
      return jsonResponse(200, safe);
    } catch (error) {
      return jsonResponse(200, { ok: false, reason: "RECAP_RESOLVE_ERROR", message: String(error && error.message || "The game recap could not be resolved.") });
    }
  }

  if (url.pathname.startsWith("/api/")) return jsonResponse(404, { ok: false, error: "API endpoint not found." });
  return jsonResponse(404, { ok: false, error: "Not found." });
}

export async function onRequest(context) {
  try {
    return await handleApi(context);
  } catch (error) {
    const status = Number(error && error.status) || 500;
    return jsonResponse(status, {
      ok: false,
      error: String(error && error.message || "The Cloudflare API request failed.")
    });
  }
}
