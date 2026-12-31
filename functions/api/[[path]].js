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
  const supportedHost = host === "highfly.to" || host.endsWith(".highfly.to");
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
      headers: { Accept: "application/json" },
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

function accessRequired(env) {
  return String(env.REQUIRE_ACCESS_PASSWORD || "").toLowerCase() === "true";
}

function accessPassword(env) {
  return String(env.GLASS_SCORES_ACCESS_PASSWORD || "");
}

function accessSigningSecret(env) {
  return String(env.GLASS_SCORES_SESSION_SECRET || "");
}

async function createAccessCookieToken(env) {
  const secret = accessSigningSecret(env);
  if (secret.length < 32) throw new Error("GLASS_SCORES_SESSION_SECRET must be set to a random secret of at least 32 characters.");
  const payload = bytesToBase64Url(new TextEncoder().encode(JSON.stringify({
    exp: Date.now() + ACCESS_TTL_SECONDS * 1000,
    nonce: bytesToBase64Url(crypto.getRandomValues(new Uint8Array(18)))
  })));
  const signature = await crypto.subtle.sign("HMAC", await hmacKey(secret), new TextEncoder().encode(payload));
  return payload + "." + bytesToBase64Url(new Uint8Array(signature));
}

async function hasValidAccessSession(request, env) {
  const value = cookieValue(request, "glass_scores_session");
  if (!value || value.length > 2048) return false;
  const parts = value.split(".");
  if (parts.length !== 2) return false;
  const secret = accessSigningSecret(env);
  if (secret.length < 32) return false;
  try {
    const valid = await crypto.subtle.verify(
      "HMAC", await hmacKey(secret), base64UrlToBytes(parts[1]), new TextEncoder().encode(parts[0])
    );
    if (!valid) return false;
    const payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(parts[0])));
    return Number(payload.exp) > Date.now();
  } catch (_) {
    return false;
  }
}

async function passwordMatches(candidate, expected) {
  const left = await sha256(String(candidate || ""));
  const right = await sha256(expected);
  let mismatch = 0;
  for (let i = 0; i < left.length; i += 1) mismatch |= left[i] ^ right[i];
  return mismatch === 0 && String(candidate || "").length === expected.length;
}

function setSessionCookie(request, token, maxAge) {
  const secure = new URL(request.url).protocol === "https:";
  return "glass_scores_session=" + token + "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" + maxAge + (secure ? "; Secure" : "");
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

// Coalesce requests in the same Pages isolate. Cache successful results only
// in memory. Never put the credential-bearing provider URL in a shared cache.
const movieLookups = new Map();
let movieCooldown = 0;
async function movieLookup(envKey, id) {
  const now = Date.now();
  const cacheId = bytesToBase64Url(await sha256(envKey + ":" + id));
  const cached = movieLookups.get(cacheId);
  if (cached && cached.until > now) return cached.task;
  if (movieCooldown > now) return { wait: Math.ceil((movieCooldown - now) / 1000) };
  const entry = { until: now + 120000 };
  entry.task = (async () => {
    const endpoint = "https://torrentio.strem.fun/sort=seeders|sizefilter=4GB|torbox=" +
      envKey + "/stream/movie/" + id + ".json";
    const response = await fetch(endpoint, { redirect: "manual", signal: AbortSignal.timeout(20000),
      headers: { Accept: "application/json" } }).catch(() => null);
    if (!response) return { reason: "Provider unreachable" };
    if (response.status === 429) {
      const hint = response.headers.get("Retry-After") || "";
      const until = /^\d+$/.test(hint) ? Date.now() + Number(hint) * 1000 : Date.parse(hint);
      movieCooldown = Math.max(movieCooldown, until || 0, Date.now() + 60000);
      return { wait: Math.ceil((movieCooldown - Date.now()) / 1000) };
    }
    if (!response.ok) return { reason: "Torrentio HTTP " + response.status };
    const data = await response.json().catch(() => null);
    if (!Array.isArray(data?.streams)) return { reason: "Unexpected provider response" };
    return { streams: data.streams.slice(0, 80) };
  })();
  if (movieLookups.size >= 64) movieLookups.delete(movieLookups.keys().next().value);
  movieLookups.set(cacheId, entry);
  let result;
  try { result = await entry.task; return result; }
  finally { if (!result?.streams?.length && movieLookups.get(cacheId) === entry) movieLookups.delete(cacheId); }
}

// Shared movie credentials stay in Pages secrets. Only opaque, expiring
// same-origin playback URLs leave this function.
async function sharedMovies(request, env, url) {
  const key = String(env.GLASS_MOVIE_TORBOX_KEY || "").trim();
  const enabled = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(key);
  const fail = status => jsonResponse(status, { ok: false });
  if (!["GET", "HEAD"].includes(request.method)) return fail(405);
  const site = request.headers.get("Sec-Fetch-Site");
  if (site && site !== "same-origin") return fail(403);
  if (url.pathname === "/api/movies/status") return jsonResponse(200, { enabled });
  if (!enabled) return fail(404);
  // Domain separation prevents these tokens from ever being accepted by the cast relay.
  const tokenEnv = { CAST_RELAY_SECRET: "glass-movie-v1:" + key };
  const allowed = target => target.protocol === "https:" && !target.username &&
    !target.password && !target.port && (target.hostname === "torrentio.strem.fun" ||
    target.hostname === "torbox.app" || target.hostname.endsWith(".torbox.app"));
  const list = /^\/api\/movies\/sources\/(tt\d{5,12})$/.exec(url.pathname);
  if (list) {
    if (!allowRequest(request, "movie-list", 20)) return fail(429);
    const data = await movieLookup(key, list[1]);
    if (data.wait) return jsonResponse(429, { wait: data.wait }, { "Retry-After": String(data.wait) });
    if (data.reason) return jsonResponse(502, { reason: data.reason });
    const streams = [];
    const seen = new Set();
    for (const item of data.streams.slice(0, 80)) {
      if (!item?.url || item.behaviorHints?.proxyHeaders || seen.has(item.url)) continue;
      let target;
      try { target = new URL(item.url); } catch { continue; }
      if (!allowed(target) || target.href.length > 3500) continue;
      seen.add(item.url);
      const label = [item.name, item.title, item.description].join(" ");
      const quality = label.match(/\b(4k|2160p|1080p|720p|480p|360p)\b/i)?.[0] || "Video";
      const size = label.match(/\b\d+(?:[.,]\d+)?\s*[GM]B\b/i)?.[0];
      const tags = label.match(/\b(?:HEVC|H[. ]?26[45]|x26[45]|AV1|DV|HDR10|HDR|BluRay|WEB-DL|MP4|MKV|AAC|Atmos)\b/ig) || [];
      const token = await encryptRelayToken({ url: target.href, expiresAt: Date.now() + 6 * 3600000 }, tokenEnv);
      streams.push({ quality, cached: /\[TB\+\]/i.test(label), url: "/api/movies/play/" + token,
        info: [size, ...new Set(tags.map(tag => tag.toUpperCase()))].filter(Boolean).join(" · ") || "TorBox" });
    }
    return jsonResponse(200, { streams });
  }
  const match = /^\/api\/movies\/play\/([\w-]+)$/.exec(url.pathname);
  if (!match) return fail(404);
  if (!allowRequest(request, "movie-play", 180)) return fail(429);
  const source = await decryptRelayToken(match[1], tokenEnv);
  if (!source) return fail(403);
  const range = request.headers.get("Range");
  if (range && !/^bytes=\d*-\d*$/.test(range)) return fail(416);
  let target = new URL(source.url);
  for (let n = 0; n < 5; n++) {
    if (!allowed(target)) return fail(502);
    const upstream = await fetch(target.href, { method: request.method, redirect: "manual",
      headers: range ? { Range: range } : {} });
    if ([301,302,303,307,308].includes(upstream.status)) {
      await upstream.body?.cancel();
      if (!upstream.headers.has("Location")) return fail(502);
      target = new URL(upstream.headers.get("Location"), target);
      continue;
    }
    const type = (upstream.headers.get("Content-Type") || "").split(";")[0].toLowerCase();
    if (![200,206].includes(upstream.status) || !/^(video\/[-+.\w]+|application\/octet-stream)$/.test(type)) {
      await upstream.body?.cancel();
      return fail(upstream.status === 416 ? 416 : 502);
    }
    const headers = new Headers({ "Content-Type": type, "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin" });
    for (const h of ["Accept-Ranges", "Content-Length", "Content-Range"]) {
      if (upstream.headers.has(h)) headers.set(h, upstream.headers.get(h));
    }
    return new Response(upstream.body, { status: upstream.status, headers });
  }
  return fail(502);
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
    const required = accessRequired(env);
    return jsonResponse(200, {
      ok: true,
      required,
      authenticated: !required || await hasValidAccessSession(request, env)
    });
  }

  if (url.pathname === "/api/auth/login" && method === "POST") {
    if (!accessRequired(env)) return jsonResponse(200, { ok: true, required: false });
    if (!allowRequest(request, "auth-login", 12)) return jsonResponse(429, { ok: false, error: "Too many sign-in attempts. Wait and try again." });
    const expected = accessPassword(env);
    if (expected.length < 16) return jsonResponse(500, { ok: false, error: "Access protection is enabled, but GLASS_SCORES_ACCESS_PASSWORD is not configured correctly in Cloudflare." });
    const body = await readJson(request);
    if (!await passwordMatches(body.password, expected)) return jsonResponse(401, { ok: false, error: "Incorrect Glass Scores access password." });
    let token;
    try {
      token = await createAccessCookieToken(env);
    } catch (error) {
      return jsonResponse(500, { ok: false, error: String(error.message || "The Cloudflare session secret is missing.") });
    }
    return jsonResponse(200, { ok: true }, { "Set-Cookie": setSessionCookie(request, token, ACCESS_TTL_SECONDS) });
  }

  if (url.pathname === "/api/auth/logout" && method === "POST") {
    return jsonResponse(200, { ok: true }, { "Set-Cookie": setSessionCookie(request, "", 0) });
  }

  if (url.pathname.startsWith("/api/") && accessRequired(env) &&
      !["/api/health", "/api/auth/session", "/api/auth/login"].includes(url.pathname) &&
      !await hasValidAccessSession(request, env)) {
    return jsonResponse(401, { ok: false, error: "Sign in to use Scores and Streams." });
  }

  if (url.pathname.startsWith("/api/movies/")) {
    try { return await sharedMovies(request, env, url); }
    catch { return jsonResponse(502, { ok: false, error: "Movie service unavailable." }); }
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
