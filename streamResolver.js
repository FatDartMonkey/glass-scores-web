'use strict';

const fs = require('node:fs/promises');
const { AsyncLocalStorage } = require('node:async_hooks');
const { createProviderQueue } = require('./lib/provider-queue');
const { acquireSharedLock, waitForSharedResult, getLockKey } = require('./lib/shared-lock');

const MANIFEST_CACHE_MS = 5 * 60 * 1000;
const LEGACY_FREE_MANIFEST_FALLBACK_URL = 'https://sports.highfly.to/eyJmcmVlVXNlcklkIjoiM2JiZTQ3OTktY2RjOC00YTViLWEyODItZGQ0MzNiZDIwMjI2LmU0MDhmOGEzZmVhZTgwZWUifQ/manifest.json';
const CATALOG_CACHE_MS = 3 * 60 * 1000;
const LIVE_CATALOG_CACHE_MS = 2 * 60 * 1000;
const STREAM_CACHE_MS = 3 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 20000;
const MAX_CANDIDATES_TO_TRY = 3;
const RATE_LIMIT_BASE_MS = 60 * 1000;
const RATE_LIMIT_MAX_MS = 15 * 60 * 1000;
const cache = new Map();

// Provider-wide cooldown: after HTTP 429, pause every addon lookup until
// Retry-After (or a conservative fallback backoff) expires.
let providerRateLimitUntil = 0;
let providerRateLimitStreak = 0;
const MIN_PROVIDER_REQUEST_INTERVAL_MS = Math.max(250, Math.min(10000, Number(process.env.STREAM_PROVIDER_INTERVAL_MS) || 500));
const PROVIDER_CONCURRENCY = Math.max(1, Math.min(4, Number.parseInt(process.env.STREAM_PROVIDER_CONCURRENCY || '3', 10) || 3));
const MAX_PROVIDER_QUEUE_DEPTH = Math.max(10, Math.min(2000, Number(process.env.STREAM_PROVIDER_QUEUE_MAX) || 100));
const providerRequestContext = new AsyncLocalStorage();
const providerQueue = createProviderQueue({
  concurrency: PROVIDER_CONCURRENCY,
  maxQueued: MAX_PROVIDER_QUEUE_DEPTH,
  minIntervalMs: MIN_PROVIDER_REQUEST_INTERVAL_MS
});
let providerRequestCount = 0;
let providerFailureCount = 0;
let providerConsecutiveFailures = 0;
let providerCircuitOpenUntil = 0;

const TEAM_ALIASES = {
  NBA: {
    ATL: ['Atlanta Hawks', 'Hawks'], BOS: ['Boston Celtics', 'Celtics'],
    BKN: ['Brooklyn Nets', 'Nets'], CHA: ['Charlotte Hornets', 'Hornets'],
    CHI: ['Chicago Bulls', 'Bulls'], CLE: ['Cleveland Cavaliers', 'Cavaliers'],
    DAL: ['Dallas Mavericks', 'Mavericks'], DEN: ['Denver Nuggets', 'Nuggets'],
    DET: ['Detroit Pistons', 'Pistons'], GS: ['Golden State Warriors', 'Warriors'],
    GSW: ['Golden State Warriors', 'Warriors'], HOU: ['Houston Rockets', 'Rockets'],
    IND: ['Indiana Pacers', 'Pacers'], LAC: ['LA Clippers', 'Los Angeles Clippers', 'Clippers'],
    LAL: ['Los Angeles Lakers', 'Lakers'], MEM: ['Memphis Grizzlies', 'Grizzlies'],
    MIA: ['Miami Heat', 'Heat'], MIL: ['Milwaukee Bucks', 'Bucks'],
    MIN: ['Minnesota Timberwolves', 'Timberwolves'], NO: ['New Orleans Pelicans', 'Pelicans'],
    NY: ['New York Knicks', 'Knicks'], NYK: ['New York Knicks', 'Knicks'],
    OKC: ['Oklahoma City Thunder', 'Thunder'], ORL: ['Orlando Magic', 'Magic'],
    PHI: ['Philadelphia 76ers', '76ers', 'Sixers'], PHX: ['Phoenix Suns', 'Suns'],
    POR: ['Portland Trail Blazers', 'Trail Blazers', 'Blazers'], SAC: ['Sacramento Kings', 'Kings'],
    SA: ['San Antonio Spurs', 'Spurs'], SAS: ['San Antonio Spurs', 'Spurs'],
    TOR: ['Toronto Raptors', 'Raptors'], UTA: ['Utah Jazz', 'Jazz'], UTAH: ['Utah Jazz', 'Jazz'],
    WSH: ['Washington Wizards', 'Wizards'], WAS: ['Washington Wizards', 'Wizards']
  },
  NFL: {
    ARI: ['Arizona Cardinals', 'Cardinals'], ATL: ['Atlanta Falcons', 'Falcons'],
    BAL: ['Baltimore Ravens', 'Ravens'], BUF: ['Buffalo Bills', 'Bills'],
    CAR: ['Carolina Panthers', 'Panthers'], CHI: ['Chicago Bears', 'Bears'],
    CIN: ['Cincinnati Bengals', 'Bengals'], CLE: ['Cleveland Browns', 'Browns'],
    DAL: ['Dallas Cowboys', 'Cowboys'], DEN: ['Denver Broncos', 'Broncos'],
    DET: ['Detroit Lions', 'Lions'], GB: ['Green Bay Packers', 'Packers'],
    HOU: ['Houston Texans', 'Texans'], IND: ['Indianapolis Colts', 'Colts'],
    JAX: ['Jacksonville Jaguars', 'Jaguars'], KC: ['Kansas City Chiefs', 'Chiefs'],
    LV: ['Las Vegas Raiders', 'Raiders'], LAC: ['Los Angeles Chargers', 'Chargers'],
    LAR: ['Los Angeles Rams', 'Rams'], MIA: ['Miami Dolphins', 'Dolphins'],
    MIN: ['Minnesota Vikings', 'Vikings'], NE: ['New England Patriots', 'Patriots'],
    NO: ['New Orleans Saints', 'Saints'], NYG: ['New York Giants', 'Giants'],
    NYJ: ['New York Jets', 'Jets'], PHI: ['Philadelphia Eagles', 'Eagles'],
    PIT: ['Pittsburgh Steelers', 'Steelers'], SF: ['San Francisco 49ers', '49ers', 'Niners'],
    SEA: ['Seattle Seahawks', 'Seahawks'], TB: ['Tampa Bay Buccaneers', 'Buccaneers', 'Bucs'],
    TEN: ['Tennessee Titans', 'Titans'], WSH: ['Washington Commanders', 'Commanders'],
    WAS: ['Washington Commanders', 'Commanders']
  }
};

function normalizeGame(input) {
  if (!input || typeof input !== 'object') throw new TypeError('A game object is required.');

  const league = String(input.league || '').toUpperCase();
  const eventId = String(input.id || input.eventId || '').trim();
  const date = String(input.date || '').slice(0, 10);
  const away = normalizeTeam(input.away);
  const home = normalizeTeam(input.home);
  const state = String(input.state || '').toLowerCase();

  if (!['NBA', 'NFL', 'CBB', 'CFB', 'MLB', 'SOCCER', 'UFC'].includes(league)) throw new TypeError('This sport is not supported by the Sports Streams resolver.');
  if (!eventId) throw new TypeError('The ESPN event ID is missing.');
  if (!(away.fullName || away.name || away.abbr) || !(home.fullName || home.name || home.abbr)) throw new TypeError('Both competitor names are required.');

  return { league, eventId, date, state, name: String(input.name || input.eventName || '').trim(), away, home };
}

function normalizeTeam(team) {
  team = team && typeof team === 'object' ? team : {};
  return {
    abbr: String(team.abbr || team.abbreviation || '').trim().toUpperCase(),
    name: String(team.name || team.shortName || '').trim(),
    fullName: String(team.fullName || team.displayName || team.name || '').trim()
  };
}

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function teamAliases(team, league) {
  const configured = (TEAM_ALIASES[league] && TEAM_ALIASES[league][team.abbr]) || [];
  const sourceNames = [team.fullName, team.name, ...configured, team.abbr];
  const aliases = new Set();

  for (const sourceName of sourceNames) {
    const normalized = normalizeText(sourceName);
    if (!normalized) continue;

    if (normalized.length >= 3 || normalized === team.abbr.toLowerCase()) {
      aliases.add(normalized);
    }

    // College team names frequently combine a school abbreviation/location
    // with a mascot, while streaming catalogs shorten the same event to the
    // location (for example "LSU New Orleans Privateers" -> "New Orleans").
    // Add contiguous two-or-more-word fragments so both naming styles match
    // without weakening matching to arbitrary single-word overlaps.
    const words = normalized.split(' ').filter(Boolean);
    for (let start = 0; start < words.length; start += 1) {
      for (let end = start + 2; end <= words.length; end += 1) {
        aliases.add(words.slice(start, end).join(' '));
      }
    }
  }

  return [...aliases]
    .filter((value) => value && (value.length >= 3 || value === team.abbr.toLowerCase()))
    .sort((a, b) => b.length - a.length);
}

function hasAlias(text, alias, abbr) {
  if (!alias) return false;
  // Very short abbreviations must match as whole words, never as substrings.
  if (abbr && alias === abbr.toLowerCase()) {
    const parts = text.split(' ');
    return parts.includes(alias);
  }
  return (` ${text} `).includes(` ${alias} `);
}

function candidateText(meta) {
  const values = [
    meta && meta.id, meta && meta.name, meta && meta.title,
    meta && meta.description, meta && meta.releaseInfo, meta && meta.year,
    meta && meta.slug, meta && meta.eventName, meta && meta.sport
  ];
  if (Array.isArray(meta && meta.genres)) values.push(meta.genres.join(' '));
  if (Array.isArray(meta && meta.videos)) {
    for (const video of meta.videos) {
      if (!video) continue;
      values.push(video.title, video.name, video.id, video.url, video.hlsUrl, video.streamUrl);
    }
  }
  if (Array.isArray(meta && meta.streams)) {
    for (const stream of meta.streams) {
      if (!stream) continue;
      values.push(stream.name, stream.title, stream.url, stream.hlsUrl, stream.streamUrl);
    }
  }
  return normalizeText(values.filter(Boolean).join(' '));
}

function matchCandidate(meta, game, catalogId, catalogPriority) {
  const text = candidateText(meta);
  const awayAliases = teamAliases(game.away, game.league);
  const homeAliases = teamAliases(game.home, game.league);
  const awayMatched = awayAliases.some((alias) => hasAlias(text, alias, game.away.abbr));
  const homeMatched = homeAliases.some((alias) => hasAlias(text, alias, game.home.abbr));
  if (game.league === 'UFC') {
    // Fight streams are usually catalogued by the event card rather than each
    // individual bout. Accept a specific ESPN event title as an alternate
    // match, while avoiding generic labels such as just "UFC Fight Night".
    const eventAlias = normalizeText(game.name);
    const eventWords = eventAlias.split(' ').filter(Boolean).length;
    const specificEventMatch = eventAlias.length >= 12 && (eventWords >= 4 || /\d/.test(eventAlias)) && hasAlias(text, eventAlias);
    if (!(awayMatched && homeMatched) && !specificEventMatch) return null;
  } else if (!awayMatched || !homeMatched) {
    return null;
  }

  let score = 100 + catalogPriority;
  if (game.state === 'in' && catalogId === 'sports_live') score += 30;
  if (game.state !== 'in' && catalogId === 'sports_today') score += 20;

  const compactDate = game.date.replace(/-/g, '');
  if (compactDate.length === 8 && text.includes(compactDate)) score += 25;

  return { meta, score, catalogId };
}


/**
 * Stremio catalog search is inconsistent across addons: some search by full
 * title, others tokenize team names or only index short names. Keep a small,
 * bounded set of matchup-specific queries and still validate both teams
 * locally with matchCandidate before accepting any result.
 */
function matchupSearchTerms(game) {
  const awayFull = game.away.fullName || game.away.name || game.away.abbr;
  const homeFull = game.home.fullName || game.home.name || game.home.abbr;
  const awayShort = game.away.name || game.away.abbr || awayFull;
  const homeShort = game.home.name || game.home.abbr || homeFull;
  const pairs = [
    [awayFull, homeFull],
    [awayShort, homeShort],
    [game.away.abbr, game.home.abbr]
  ];
  const seen = new Set();
  return pairs
    .map((parts) => parts.filter(Boolean).join(' ').trim())
    .filter((term) => {
      const key = normalizeText(term);
      if (!key || key.length < 3 || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
function normalizeManifestUrl(value) {
  let normalized = String(value || '').trim();
  if ((normalized.startsWith('"') && normalized.endsWith('"')) ||
      (normalized.startsWith("'") && normalized.endsWith("'"))) {
    normalized = normalized.slice(1, -1).trim();
  }
  return normalized;
}

function safeManifestUrl(value) {
  let url;
  try { url = new URL(normalizeManifestUrl(value)); } catch (_) {
    throw new TypeError('The Sports Streams manifest URL is invalid.');
  }
  if (url.protocol !== 'https:') throw new TypeError('The Sports Streams manifest must use HTTPS.');
  const host = url.hostname.toLowerCase();
  const isHighfly = host === 'highfly.to' || host.endsWith('.highfly.to') ||
    host === 'highfly.is' || host.endsWith('.highfly.is');
  if (!isHighfly) {
    throw new TypeError('The manifest host is not a supported Sports Streams host.');
  }
  if (!url.pathname.toLowerCase().endsWith('/manifest.json')) {
    throw new TypeError('The configured addon URL must end with /manifest.json.');
  }
  if (url.username || url.password) throw new TypeError('Credentials must not be embedded in the manifest URL.');
  return url;
}

function addonBase(manifestUrl) {
  const url = safeManifestUrl(manifestUrl);
  const basePath = url.pathname.replace(/\/manifest\.json$/i, '').replace(/\/$/, '');
  return { origin: url.origin, basePath };
}

function apiUrl(base, resource, type, id) {
  const safeId = encodeURIComponent(String(id));
  return `${base.origin}${base.basePath}/${resource}/${encodeURIComponent(type)}/${safeId}.json`;
}

function isRateLimitText(value) {
  return /\b(rate[\s-]?limit(?:ed)?|too many requests|http\s*429|quota exceeded)\b/i
    .test(String(value || ''));
}

function rateLimitMessage(retryAt = providerRateLimitUntil) {
  const seconds = Math.max(1, Math.ceil((Number(retryAt || 0) - Date.now()) / 1000));
  const minutes = Math.ceil(seconds / 60);
  const duration = seconds >= 60
    ? `${minutes} minute${minutes === 1 ? '' : 's'}`
    : `${seconds} second${seconds === 1 ? '' : 's'}`;
  return `Sports Streams rate limit reached. Please wait about ${duration} before trying again.`;
}

function makeRateLimitError(retryAt = providerRateLimitUntil) {
  const error = new Error(rateLimitMessage(retryAt));
  error.code = 'RATE_LIMITED';
  error.status = 429;
  error.retryAt = Number(retryAt || providerRateLimitUntil || (Date.now() + RATE_LIMIT_BASE_MS));
  return error;
}

function retryAfterMilliseconds(response) {
  const raw = response && response.headers && typeof response.headers.get === 'function'
    ? response.headers.get('retry-after')
    : '';
  if (!raw) return 0;

  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.max(1000, seconds * 1000);

  const date = Date.parse(raw);
  return Number.isFinite(date) ? Math.max(1000, date - Date.now()) : 0;
}

function activateRateLimit(response) {
  providerRateLimitStreak += 1;
  const serverDelay = retryAfterMilliseconds(response);
  const fallbackDelay = Math.min(
    RATE_LIMIT_MAX_MS,
    RATE_LIMIT_BASE_MS * (2 ** Math.max(0, providerRateLimitStreak - 1))
  );
  providerRateLimitUntil = Math.max(providerRateLimitUntil, Date.now() + (serverDelay || fallbackDelay));
  return makeRateLimitError(providerRateLimitUntil);
}

function assertProviderAvailable() {
  const now = Date.now();
  if (now < providerRateLimitUntil) throw makeRateLimitError(providerRateLimitUntil);
  if (now < providerCircuitOpenUntil) {
    const error = new Error('The stream provider is temporarily unavailable. Please retry shortly.');
    error.code = 'PROVIDER_CIRCUIT_OPEN';
    error.retryAt = providerCircuitOpenUntil;
    throw error;
  }
  if (providerCircuitOpenUntil && now >= providerCircuitOpenUntil) {
    providerCircuitOpenUntil = 0;
    providerConsecutiveFailures = 0;
  }
}
function recordProviderFailure(error) {
  providerFailureCount += 1;
  if (error && error.code === 'RATE_LIMITED') return;
  providerConsecutiveFailures += 1;
  if (providerConsecutiveFailures >= 5) {
    const delay = Math.min(120000, 10000 * (2 ** Math.min(4, providerConsecutiveFailures - 5)));
    providerCircuitOpenUntil = Math.max(providerCircuitOpenUntil, Date.now() + delay);
  }
}
function recordProviderSuccess() {
  providerConsecutiveFailures = 0;
  providerCircuitOpenUntil = 0;
}

function payloadHasRateLimitMessage(payload) {
  if (!payload || typeof payload !== 'object') return false;

  const values = [
    payload.error,
    payload.message,
    payload.detail,
    payload.statusText
  ];

  const rows = Array.isArray(payload.streams)
    ? payload.streams
    : Array.isArray(payload.results) ? payload.results : [];

  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    values.push(row.error, row.message, row.name, row.title, row.description, row.label);
  }

  return values.some((value) => {
    if (typeof value === 'string') return isRateLimitText(value);
    if (value && typeof value === 'object') {
      return isRateLimitText(value.message || value.description || value.code);
    }
    return false;
  });
}

function providerRequestStage(rawUrl) {
  try {
    const pathname = new URL(rawUrl).pathname.toLowerCase();
    if (/\/manifest\.json$/.test(pathname)) return 'manifest';
    if (/\/catalog\//.test(pathname)) return 'catalog';
    if (/\/stream\//.test(pathname)) return 'stream';
  } catch (_) {}
  return 'provider';
}

async function fetchJson(url, fetchImpl) {
  const fetcher = typeof fetchImpl === 'function' ? fetchImpl : globalThis.fetch;
  if (typeof fetcher !== 'function') throw new Error('This Electron/Node runtime does not provide fetch().');

  return providerQueue.run(async () => {
    assertProviderAvailable();
    providerRequestCount += 1;
    const cacheOptions = { fetchImpl };
    const redisConfigured = !!sharedCacheConfig(cacheOptions);
    const cooldownKey = 'scores-streams:provider-cooldown:v1';
    let providerLock = null;
    const lockStartedAt = Date.now();

    try {
      if (redisConfigured) {
        const sharedCooldown = await sharedCacheCommand(cacheOptions, ['GET', cooldownKey]);
        const sharedUntil = Number(sharedCooldown || 0);
        if (sharedUntil > Date.now()) {
          providerRateLimitUntil = Math.max(providerRateLimitUntil, sharedUntil);
          assertProviderAvailable();
        }
        const acquired = await acquireSharedLock({
          command: (command) => sharedCacheCommand(cacheOptions, command),
          key: 'provider-addon-request-slot',
          prefix: 'scores-streams:provider-slot:v1:',
          leaseMs: REQUEST_TIMEOUT_MS + MIN_PROVIDER_REQUEST_INTERVAL_MS + 8000,
          waitMs: Math.max(1000, Number(process.env.STREAM_SHARED_PROVIDER_WAIT_MS) || 20000),
          pollMs: 300
        });
        if (acquired === false) {
          // Redis outage: local provider queue/pacing remains active.
        } else if (!acquired) {
          const error = new Error('The shared stream provider queue is full. Retry shortly.');
          error.code = 'PROVIDER_QUEUE_FULL';
          error.retryAfterMs = MIN_PROVIDER_REQUEST_INTERVAL_MS * 2;
          throw error;
        } else {
          providerLock = acquired;
        }
      }

      const response = await fetcher(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      });
      if (response && response.status === 429) {
        const error = activateRateLimit(response);
        recordProviderFailure(error);
        if (redisConfigured) {
          const cooldown = Math.max(1000, providerRateLimitUntil - Date.now());
          await sharedCacheCommand(cacheOptions, [
            'SET', cooldownKey, String(Date.now() + cooldown), 'PX', String(cooldown)
          ]);
        }
        throw error;
      }
      if (!response || !response.ok) {
        const statusCode = response && response.status ? response.status : 0;
        const stage = providerRequestStage(url);
        const status = statusCode ? ` (HTTP ${statusCode})` : '';
        const error = new Error(`Sports Streams ${stage} request failed${status}.`);
        error.status = statusCode;
        error.stage = stage;
        recordProviderFailure(error);
        throw error;
      }
      const payload = await response.json();
      if (payloadHasRateLimitMessage(payload)) {
        const error = activateRateLimit(null);
        recordProviderFailure(error);
        if (redisConfigured) {
          const cooldown = Math.max(1000, providerRateLimitUntil - Date.now());
          await sharedCacheCommand(cacheOptions, [
            'SET', cooldownKey, String(Date.now() + cooldown), 'PX', String(cooldown)
          ]);
        }
        throw error;
      }

      providerRateLimitStreak = 0;
      recordProviderSuccess();
      return payload;
    } catch (error) {
      if (!error || (error.code !== 'RATE_LIMITED' && error.code !== 'PROVIDER_CIRCUIT_OPEN' && error.code !== 'PROVIDER_QUEUE_FULL')) {
        recordProviderFailure(error);
      }
      throw error;
    } finally {
      if (providerLock) {
        const remaining = Math.max(0, MIN_PROVIDER_REQUEST_INTERVAL_MS - (Date.now() - lockStartedAt));
        if (remaining) await new Promise((resolve) => setTimeout(resolve, remaining));
        await providerLock.release();
      }
    }
  }, providerRequestContext.getStore() || {});
}

const transientFetchFailures = new Map();
const TRANSIENT_FETCH_BACKOFF_MS = 5000;
const MAX_CATALOG_CACHE_ENTRIES = 500;
const MAX_TRANSIENT_FAILURE_ENTRIES = 500;

async function fetchCachedJson(url, fetchImpl, ttlMs) {
  const now = Date.now();
  const context = providerRequestContext.getStore() || {};
  const isStreamUrl = new URL(url).pathname.includes('/stream/');
  if (context.forceRefresh === true) {
    cache.delete(url + '|client:' + String(context.clientId || 'anonymous'));
    cache.delete(url);
    transientFetchFailures.delete(url + '|client:' + String(context.clientId || 'anonymous'));
    transientFetchFailures.delete(url);
  }
  const sharePlayableUrls = process.env.STREAM_SHARE_PLAYABLE_URLS === 'true';
  const cacheKey = isStreamUrl && !sharePlayableUrls
    ? url + '|client:' + String(context.clientId || 'anonymous')
    : url;

  const existing = cache.get(cacheKey);
  if (context.forceRefresh !== true && existing && (existing.pending === true || existing.expiresAt > now)) {
    cache.delete(cacheKey);
    cache.set(cacheKey, existing);
    return existing.promise;
  }

  const failed = transientFetchFailures.get(cacheKey);
  if (context.forceRefresh !== true && failed && failed.expiresAt > now) throw failed.error;
  if (failed) transientFetchFailures.delete(cacheKey);

  const promise = fetchJson(url, fetchImpl);
  const cacheEntry = { expiresAt: now + ttlMs, promise, pending: true };
  cache.set(cacheKey, cacheEntry);
  while (cache.size > MAX_CATALOG_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }

  try {
    const payload = await promise;
    transientFetchFailures.delete(cacheKey);
    return payload;
  } catch (error) {
    cache.delete(cacheKey);
    if (!error || error.code !== 'RATE_LIMITED') {
      transientFetchFailures.delete(cacheKey);
      transientFetchFailures.set(cacheKey, {
        error,
        expiresAt: Date.now() + TRANSIENT_FETCH_BACKOFF_MS
      });
      for (const [entry, value] of transientFetchFailures) {
        if (value.expiresAt <= Date.now()) transientFetchFailures.delete(entry);
      }
      while (transientFetchFailures.size > MAX_TRANSIENT_FAILURE_ENTRIES) {
        transientFetchFailures.delete(transientFetchFailures.keys().next().value);
      }
    }
    throw error;
  } finally {
    cacheEntry.pending = false;
    if (isStreamUrl && !sharePlayableUrls && cache.get(cacheKey) === cacheEntry) cache.delete(cacheKey);
  }
}

async function ensureStreamConfig(configPath, defaultManifestUrl) {
  if (!configPath) throw new TypeError('The Sports Streams config path is required.');

  // Cloudflare Pages Functions have no persistent local filesystem. In the
  // Cloudflare deployment, the manifest URL is supplied as an encrypted
  // environment secret and must never be written to a local file.
  if (String(configPath).startsWith('cloudflare:')) return configPath;

  const initial = {
    manifestUrl: String(defaultManifestUrl || '').trim(),
    note: 'Keep this file private. The manifest URL contains your personal addon configuration.'
  };
  await fs.mkdir(require('node:path').dirname(configPath), { recursive: true });
  try {
    await fs.access(configPath);
  } catch (_) {
    await fs.writeFile(configPath, JSON.stringify(initial, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' })
      .catch((error) => { if (error.code !== 'EEXIST') throw error; });
  }
  return configPath;
}

async function loadManifestUrl(configPath, defaultManifestUrl) {
  await ensureStreamConfig(configPath, defaultManifestUrl);
  if (String(configPath).startsWith('cloudflare:')) {
    const cloudflareManifestUrl = normalizeManifestUrl(defaultManifestUrl);
    if (!cloudflareManifestUrl) {
      throw new Error('The Sports Streams addon manifest URL is not configured. Add SPORTS_ADDON_MANIFEST_URL to Cloudflare Pages secrets.');
    }
    safeManifestUrl(cloudflareManifestUrl);
    return cloudflareManifestUrl;
  }
  let config;
  try {
    config = JSON.parse(await fs.readFile(configPath, 'utf8'));
  } catch (_) {
    throw new Error(`The Sports Streams configuration file is invalid JSON: ${configPath}`);
  }
  // Deployment environment variables intentionally override any older
  // manifest URL persisted on disk. This lets a service owner upgrade tiers
  // without deleting the existing config volume.
  const manifestUrl = normalizeManifestUrl(defaultManifestUrl || config.manifestUrl || '');
  if (!manifestUrl) throw new Error(`Add your Sports Streams manifest URL to ${configPath}.`);
  safeManifestUrl(manifestUrl);
  return manifestUrl;
}

function preferredCatalogs(manifest, league) {
  const sportCatalog = {
    NBA: 'sports_basketball', CBB: 'sports_basketball',
    NFL: 'sports_american_football', CFB: 'sports_american_football',
    MLB: 'sports_baseball', SOCCER: 'sports_football', UFC: 'sports_fight'
  }[league];
  const ids = ['sports_live', 'sports_today', sportCatalog].filter(Boolean);
  const catalogList = Array.isArray(manifest.catalogs) ? manifest.catalogs : [];
  const selected = ids.map((id) => catalogList.find((item) =>
    item && item.type === 'sport' && item.id === id
  )).filter(Boolean);
  return selected.map((item, index) => ({ ...item, priority: ids.length - index }));
}

function extractMetas(payload) {
  if (Array.isArray(payload && payload.metas)) return payload.metas;
  if (Array.isArray(payload && payload.items)) return payload.items;
  if (Array.isArray(payload && payload.results)) return payload.results;
  return [];
}

async function fetchCatalog(base, catalog, fetchImpl, search, skip = 0) {
  const url = new URL(apiUrl(base, 'catalog', catalog.type || 'sport', catalog.id));
  url.searchParams.set('skip', String(Math.max(0, Math.floor(Number(skip) || 0))));
  if (search) url.searchParams.set('search', String(search).slice(0, 100));
  const cacheMs = String(catalog && catalog.id || '') === 'sports_live'
    ? LIVE_CATALOG_CACHE_MS
    : CATALOG_CACHE_MS;
  const payload = await fetchCachedJson(url.toString(), fetchImpl, cacheMs);
  return extractMetas(payload).filter((meta) => meta && meta.id);
}


const ADDON_SPORT_GROUPS = [
  { key: 'basketball', label: 'Basketball', icon: '🏀', patterns: /basketball|nba|wnba|ncaam|college hoops/ },
  { key: 'american-football', label: 'American Football', icon: '🏈', patterns: /american football|nfl|ncaaf|cfb|gridiron/ },
  { key: 'australian-football', label: 'Australian Football', icon: '🏉', patterns: /afl|australian rules|australian football/ },
  { key: 'soccer', label: 'Soccer', icon: '⚽', patterns: /soccer|association football|football/ },
  { key: 'hockey', label: 'Hockey', icon: '🏒', patterns: /ice hockey|hockey|nhl/ },
  { key: 'baseball', label: 'Baseball', icon: '⚾', patterns: /baseball|mlb/ },
  { key: 'motorsports', label: 'Motorsports', icon: '🏎️', patterns: /motor.?sport|formula.?1|\bf1\b|nascar|motogp|racing/ },
  { key: 'fight-sports', label: 'Fighting Sports', icon: '🥊', patterns: /fight|ufc|mma|boxing|kick.?boxing/ },
  { key: 'table-tennis', label: 'Table Tennis', icon: '🏓', patterns: /table tennis|ping pong/ },
  { key: 'tennis', label: 'Tennis', icon: '🎾', patterns: /tennis|atp|wta/ },
  { key: 'rugby', label: 'Rugby', icon: '🏉', patterns: /rugby/ },
  { key: 'golf', label: 'Golf', icon: '⛳', patterns: /golf|pga|lpga/ },
  { key: 'billiards', label: 'Billiards', icon: '🎱', patterns: /billiard|snooker|pool/ },
  { key: 'cricket', label: 'Cricket', icon: '🏏', patterns: /cricket|icc/ },
  { key: 'darts', label: 'Darts', icon: '🎯', patterns: /darts|pdc/ },
  { key: 'volleyball', label: 'Volleyball', icon: '🏐', patterns: /volleyball/ },
  { key: 'badminton', label: 'Badminton', icon: '🏸', patterns: /badminton/ },
  { key: 'handball', label: 'Handball', icon: '🤾', patterns: /handball/ },
  { key: 'cycling', label: 'Cycling', icon: '🚴', patterns: /cycling|bicycle|tour de france/ },
  { key: 'wrestling', label: 'Wrestling', icon: '🤼', patterns: /wrestling/ },
  { key: 'athletics', label: 'Athletics', icon: '🏃', patterns: /athletics|track and field/ },
  { key: 'swimming', label: 'Swimming', icon: '🏊', patterns: /swimming|aquatics/ },
  { key: 'winter-sports', label: 'Winter Sports', icon: '🎿', patterns: /skiing|ski jump|winter sport|figure skating|biathlon/ },
  { key: 'esports', label: 'Esports', icon: '🎮', patterns: /esports|e sports|gaming/ },
  { key: 'horse-racing', label: 'Horse Racing', icon: '🏇', patterns: /horse racing|horse.?race/ },
  { key: 'other-sports', label: 'Other Sports', icon: '🏆', patterns: /other|misc|more sports|multi.?sport/ }
];

function addonCatalogText(catalog) {
  const extra = Array.isArray(catalog && catalog.extra)
    ? catalog.extra.map((item) => typeof item === 'string' ? item : JSON.stringify(item)).join(' ')
    : (catalog && catalog.extra && typeof catalog.extra === 'object'
      ? Object.values(catalog.extra).join(' ')
      : String(catalog && catalog.extra || ''));
  return normalizeText([
    catalog && catalog.id,
    catalog && catalog.type,
    catalog && catalog.name,
    catalog && catalog.title,
    catalog && catalog.description,
    catalog && catalog.genre,
    catalog && catalog.genres,
    extra
  ].filter(Boolean).join(' '));
}

function isAlwaysOnCatalog(value) {
  const text = normalizeText(typeof value === 'string' ? value : addonCatalogText(value));
  const type = value && typeof value === 'object' ? String(value.type || '').toLowerCase() : '';
  return /^(?:tv|channel|channels)$/.test(type) ||
    /(?:24\s*7|24\s*hours?|24h|always.?on|always.?available|round the clock|continuous|non.?stop|live tv|tv channel|\bchannels?\b)/i.test(text);
}

function isLiveNowMeta(meta, catalog) {
  if (String(catalog && catalog.id || '') === 'sports_live') return true;
  if (!meta || typeof meta !== 'object') return false;
  if (
    meta.isLive === true ||
    meta.live === true ||
    meta.liveNow === true ||
    meta.inProgress === true ||
    meta.ongoing === true
  ) return true;

  const statusValues = [
    meta.status,
    meta.state,
    meta.liveStatus,
    meta.eventStatus,
    meta.gameStatus,
    meta.badge,
    meta.statusText
  ];

  const text = statusValues.map((value) => {
    if (value && typeof value === 'object') {
      return [
        value.name, value.displayName, value.description,
        value.state, value.type, value.detail, value.shortDetail
      ].filter(Boolean).join(' ');
    }
    return String(value || '');
  }).join(' ').toLowerCase();

  return /\b(live|in progress|in-progress|ongoing|playing)\b/.test(text);
}

function isAlwaysOnMeta(meta) {
  const extra = Array.isArray(meta && meta.extra)
    ? meta.extra.map((item) => typeof item === 'string' ? item : JSON.stringify(item)).join(' ')
    : (meta && meta.extra && typeof meta.extra === 'object'
      ? Object.values(meta.extra).join(' ')
      : String(meta && meta.extra || ''));
  const text = normalizeText([
    meta && meta.id,
    meta && meta.name,
    meta && meta.title,
    meta && meta.description,
    meta && meta.releaseInfo,
    meta && meta.year,
    meta && meta.type,
    meta && meta.kind,
    meta && meta.channel,
    meta && meta.channelType,
    Array.isArray(meta && meta.genres) ? meta.genres.join(' ') : '',
    extra
  ].filter(Boolean).join(' '));
  return meta && (
    meta.is24x7 === true ||
    meta.alwaysOn === true ||
    meta.liveTv === true ||
    meta.isChannel === true
  ) || isAlwaysOnCatalog(text);
}

function classifyAddonSport(catalog) {
  const id = String(catalog && catalog.id || '').toLowerCase();
  const name = addonCatalogText(catalog);
  if (isAlwaysOnCatalog(catalog)) return { key: 'always-on', label: '24/7 Channels', icon: '📡' };
  const catalogName = normalizeText([
    catalog && catalog.name,
    catalog && catalog.title,
    catalog && catalog.description
  ].filter(Boolean).join(' '));
  const genericCatalogId = /^sports_(?:live|today)(?:_|$)/.test(id);
  const genericCatalogName = /(?:^|\s)(?:all sports|sports live|live sports|sports today|today sports?)(?:\s|$)/.test(catalogName);
  if (genericCatalogId || genericCatalogName) {
    return { key: 'all-sports', label: 'All Sports', icon: '📺' };
  }
  const known = ADDON_SPORT_GROUPS.find((item) => item.patterns.test(id + ' ' + name));
  if (known) return known;

  // Keep newly added addon sports discoverable as their own category instead
  // of collapsing every unmapped sport into one generic bucket.
  if (/other|misc|more sports|multi.?sport/.test(id + ' ' + name)) {
    return { key: 'other-sports', label: 'Other Sports', icon: '🏆' };
  }
  const rawId = String(catalog && catalog.id || catalog && catalog.name || 'other-sport');
  const catalogKey = rawId.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'other-sport';
  const label = String(catalog && (catalog.name || catalog.title) || rawId)
    .replace(/^sports[\s:_-]*/i, '')
    .trim() || 'Other Sport';
  return { key: 'catalog-' + catalogKey, label, icon: '🏆' };
}

function buildAddonCatalogGroups(manifest) {
  const source = Array.isArray(manifest && manifest.catalogs) ? manifest.catalogs : [];
  const catalogRows = source
    .filter((catalog) => {
      if (!catalog || !catalog.id) return false;
      const type = String(catalog.type || 'sport').toLowerCase();
      return type === 'sport' || isAlwaysOnCatalog(catalog);
    })
    .map((catalog) => {
      const type = String(catalog.type || 'sport');
      const is24x7 = isAlwaysOnCatalog(catalog);
      return {
        id: String(catalog.id),
        type,
        name: String(catalog.name || catalog.title || catalog.id),
        description: String(catalog.description || ''),
        extra: catalog.extra || [],
        sportKey: '',
        sportLabel: '',
        is24x7,
        isDedicated: true
      };
    });

  const grouped = new Map();
  for (const row of catalogRows) {
    const sport = classifyAddonSport(row);
    row.sportKey = sport.key;
    row.sportLabel = sport.label;
    if (!grouped.has(sport.key)) {
      grouped.set(sport.key, {
        key: sport.key,
        label: sport.label,
        icon: sport.icon,
        kind: sport.key === 'always-on' ? 'always-on' :
          sport.key === 'all-sports' ? 'all-sports' : 'sport',
        catalogs: []
      });
    }
    grouped.get(sport.key).catalogs.push(row);
  }

  // The addon exposes a dedicated sports_live catalog. Its event IDs are the
  // allow-list for every sport category; sports_today and sport-specific
  // catalogs may contain scheduled fixtures and must never be shown by themselves.
  const liveCatalog = catalogRows.find((row) => row.id === 'sports_live') ||
    catalogRows.find((row) => row.sportKey === 'all-sports' &&
      /live now|live matches|live sports/i.test(row.name + ' ' + row.description)) ||
    null;

  const alwaysOn = grouped.get('always-on') || {
    key: 'always-on',
    label: '24/7 Channels',
    icon: '📡',
    kind: 'always-on',
    catalogs: []
  };

  const sportOrder = ADDON_SPORT_GROUPS.map((item) => item.key);
  const sports = [...grouped.values()]
    .filter((group) =>
      group.kind === 'sport' &&
      group.key !== 'basketball' &&
      group.key !== 'all-sports' &&
      group.catalogs.length
    )
    .sort((a, b) => {
      const aIndex = sportOrder.indexOf(a.key);
      const bIndex = sportOrder.indexOf(b.key);
      const aRank = aIndex < 0 ? 999 : aIndex;
      const bRank = bIndex < 0 ? 999 : bIndex;
      return aRank - bRank || String(a.label).localeCompare(String(b.label));
    });

  const allSportsCatalogs = catalogRows.filter((row) =>
    row.type === 'sport' &&
    row.sportKey !== 'always-on' &&
    row.sportKey !== 'all-sports' &&
    row.sportKey !== 'basketball' &&
    row.id !== (liveCatalog && liveCatalog.id) &&
    row.id !== 'sports_today'
  );
  const allSports = {
    key: 'all-sports',
    label: 'All Sports',
    icon: '📺',
    kind: 'all-sports',
    catalogs: allSportsCatalogs
  };

  return {
    categories: [alwaysOn, allSports, ...sports],
    liveCatalog: liveCatalog ? {
      id: liveCatalog.id,
      type: liveCatalog.type || 'sport',
      name: liveCatalog.name || 'Live Now'
    } : null,
    catalogCount: catalogRows.length,
    sportCount: sports.length,
    supportedStreamTypes: ['hls', 'dash', 'file', 'auto']
  };
}

async function loadAddonContext(options = {}) {
  const configPath = options.configPath;
  const manifestUrl = await loadManifestUrl(configPath, options.defaultManifestUrl);
  const fallbackManifestUrl = normalizeManifestUrl(
    options.fallbackManifestUrl || LEGACY_FREE_MANIFEST_FALLBACK_URL
  );
  const fetchManifest = (url) => options.forceRefresh === true
    ? fetchJson(url, options.fetchImpl)
    : fetchCachedJson(url, options.fetchImpl, MANIFEST_CACHE_MS);

  let effectiveManifestUrl = manifestUrl;
  let manifestFallbackUsed = false;
  let manifest;
  try {
    manifest = await fetchManifest(manifestUrl);
  } catch (primaryError) {
    // When an account changes tiers, its current manifest can return HTTP 403.
    // Try the previously working free manifest once, then use that same base
    // URL for catalogs and stream lookups if it succeeds.
    if (
      !primaryError ||
      primaryError.status !== 403 ||
      !fallbackManifestUrl ||
      fallbackManifestUrl === manifestUrl
    ) {
      throw primaryError;
    }

    safeManifestUrl(fallbackManifestUrl);
    try {
      manifest = await fetchManifest(fallbackManifestUrl);
      effectiveManifestUrl = fallbackManifestUrl;
      manifestFallbackUsed = true;
    } catch (fallbackError) {
      const fallbackStatus = fallbackError && fallbackError.status
        ? ` (HTTP ${fallbackError.status})`
        : '';
      const error = new Error(
        `Configured Sports Streams manifest request failed (HTTP 403); older free manifest fallback also failed${fallbackStatus}.`
      );
      error.status = fallbackError && fallbackError.status || 403;
      error.stage = 'manifest';
      throw error;
    }
  }

  const base = addonBase(effectiveManifestUrl);
  const resources = Array.isArray(manifest && manifest.resources) ? manifest.resources : [];
  const hasCatalog = resources.some((resource) =>
    resource === 'catalog' || (resource && resource.name === 'catalog')
  );
  const hasStreams = resources.some((resource) =>
    resource === 'stream' || (resource && resource.name === 'stream')
  );
  if (!hasCatalog || !hasStreams) {
    throw new Error('The configured addon does not expose both catalog and stream resources.');
  }

  return { manifest, base, configPath, manifestFallbackUsed };
}

async function listAddonCatalogs(options = {}) {
  try {
    const context = await loadAddonContext(options);
    const grouped = buildAddonCatalogGroups(context.manifest);
    return { ok: true, ...grouped, manifestFallbackUsed: context.manifestFallbackUsed === true };
  } catch (error) {
    if (error && error.code === 'RATE_LIMITED') {
      return { ok: false, reason: 'RATE_LIMITED', message: error.message, retryAt: error.retryAt };
    }
    return {
      ok: false,
      reason: 'CATALOGS_UNAVAILABLE',
      message: String(error && error.message || error || 'Could not load Sports Streams catalogs.')
    };
  }
}

async function getAddonCatalogItems(catalogId, catalogType = 'sport', skip = 0, search = '', options = {}) {
  const id = String(catalogId || '').trim();
  const type = String(catalogType || 'sport').trim();
  const offset = Math.max(0, Math.min(500, Math.floor(Number(skip) || 0)));
  if (!id || id.length > 160 || !/^[a-z0-9_-]{1,32}$/i.test(type)) {
    return { ok: false, reason: 'INVALID_CATALOG', message: 'Invalid catalog selection.' };
  }

  try {
    const context = await loadAddonContext(options);
    const catalog = (context.manifest.catalogs || []).find((item) =>
      item && String(item.id || '') === id && String(item.type || 'sport') === type
    );
    if (!catalog) {
      return { ok: false, reason: 'CATALOG_NOT_FOUND', message: 'That catalog is not present in the configured addon.' };
    }

    const metas = await fetchCatalog(context.base, catalog, options.fetchImpl, search, offset);
    const items = metas.map((meta) => ({
      id: String(meta.id),
      title: String(meta.name || meta.title || meta.description || meta.id).slice(0, 180),
      description: String(meta.description || '').slice(0, 500),
      poster: String(meta.poster || meta.logo || ''),
      background: String(meta.background || ''),
      releaseInfo: String(meta.releaseInfo || meta.year || ''),
      genres: Array.isArray(meta.genres) ? meta.genres.map(String).slice(0, 10) : [],
      is24x7: isAlwaysOnMeta(meta) || isAlwaysOnCatalog(catalog),
      isLiveNow: isLiveNowMeta(meta, catalog),
      sport: String(meta.sport || meta.sportName || meta.league || meta.category || ''),
      status: String(
        (meta.status && typeof meta.status === 'object'
          ? (meta.status.displayName || meta.status.name || meta.status.state || '')
          : meta.status) ||
        meta.liveStatus || meta.eventStatus || meta.state || ''
      ),
      raw: meta
    }));
    return {
      ok: true,
      catalog: { id, type, name: String(catalog.name || catalog.title || id) },
      items,
      skip: offset,
      nextSkip: offset + metas.length,
      hasMore: metas.length >= 20 && offset + metas.length < 500
    };
  } catch (error) {
    if (error && error.code === 'RATE_LIMITED') {
      return { ok: false, reason: 'RATE_LIMITED', message: error.message, retryAt: error.retryAt };
    }
    return {
      ok: false,
      reason: 'CATALOG_FETCH_FAILED',
      message: String(error && error.message || error || 'Could not load catalog entries.')
    };
  }
}

async function resolveAddonCatalogItem(catalogId, catalogType, metaId, options = {}) {
  const id = String(catalogId || '').trim();
  const type = String(catalogType || 'sport').trim();
  const eventId = String(metaId || '').trim();
  if (!id || id.length > 160 || !eventId || eventId.length > 500 ||
      !/^[a-z0-9_-]{1,32}$/i.test(type)) {
    return { ok: false, reason: 'INVALID_EVENT', message: 'Invalid stream catalog event.' };
  }

  try {
    const context = await loadAddonContext(options);
    const catalog = (context.manifest.catalogs || []).find((item) =>
      item && String(item.id || '') === id && String(item.type || 'sport') === type
    );
    if (!catalog) {
      return { ok: false, reason: 'CATALOG_NOT_FOUND', message: 'That catalog is not present in the configured addon.' };
    }

    const payload = await fetchCachedJson(
      apiUrl(context.base, 'stream', type, eventId),
      options.fetchImpl,
      STREAM_CACHE_MS
    );
    const streams = hlsSourcesFrom(payload);
    const typeCounts = streams.reduce((counts, stream) => {
      const key = stream.type === 'hls'
        ? 'hls'
        : stream.type === 'dash'
          ? 'dash'
          : stream.type === 'file'
            ? 'file'
            : 'auto';
      counts[key] = (counts[key] || 0) + 1;
      return counts;
    }, {});
    return {
      ok: true,
      catalog: { id, type, name: String(catalog.name || catalog.title || id) },
      eventId,
      providerSourceCount: Array.isArray(payload && payload.streams)
        ? payload.streams.length
        : Array.isArray(payload && payload.results) ? payload.results.length : 0,
      streams,
      typeCounts,
      unsupportedCount: 0,
      message: streams.length
        ? ''
        : 'The addon did not return any compatible direct media sources for this event.'
    };
  } catch (error) {
    if (error && error.code === 'RATE_LIMITED') {
      return { ok: false, reason: 'RATE_LIMITED', message: error.message, retryAt: error.retryAt };
    }
    return {
      ok: false,
      reason: 'STREAM_LOOKUP_FAILED',
      message: String(error && error.message || error || 'Could not resolve this event.')
    };
  }
}


function sourceHeaders(stream) {
  const hints = stream && stream.behaviorHints && stream.behaviorHints.proxyHeaders;
  const raw = (hints && hints.request) || stream.headers || stream.requestHeaders || {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { player: {}, relay: {} };
  const player = {};
  const relay = {};
  for (const [key, value] of Object.entries(raw).slice(0, 24)) {
    if (typeof value !== 'string' || value.length > 2048 || /[\r\n]/.test(value)) continue;
    if (/^(host|content-length|connection|accept-encoding|transfer-encoding|sec-|access-control-|proxy-)/i.test(key)) continue;
    if (!/^[a-z0-9-]{1,80}$/i.test(key)) continue;
    relay[key] = value;
    if (!/^(origin|referer|cookie|user-agent)$/i.test(key)) player[key] = value;
  }
  return { player, relay };
}

function validateHlsUrl(value) {
  let url;
  try { url = new URL(String(value || '')); } catch (_) {
    throw new TypeError('The stream URL is invalid.');
  }
  if (url.protocol !== 'https:') throw new TypeError('Only HTTPS HLS streams can be played.');
  if (url.username || url.password) throw new TypeError('The stream URL must not contain embedded credentials.');
  if (!url.pathname.toLowerCase().replace(/\/$/, '').endsWith('.m3u8')) {
    throw new TypeError('This source is not a direct HLS .m3u8 playlist.');
  }
  return url.toString();
}

function normalizeResolution(value) {
  if (value == null || value === '') return '';
  const text = String(value).trim().toLowerCase();
  const match = text.match(/(?:^|\b)(2160|1440|1080|720|576|540|480|360|240)p?(?:\b|$)/);
  if (match) return `${match[1]}p`;
  const dimensions = text.match(/(?:^|\b)(\d{3,4})\s*[x×]\s*(\d{3,4})(?:\b|$)/);
  if (dimensions) return `${dimensions[2]}p`;
  if (/4k|uhd/.test(text)) return '2160p';
  if (/full[ -]?hd|fhd/.test(text)) return '1080p';
  if (/hd/.test(text)) return '720p+';
  if (/sd/.test(text)) return 'SD';
  return '';
}

function inferStreamResolution(item, name, url) {
  const explicit = [
    item && item.resolution,
    item && item.quality,
    item && item.videoQuality,
    item && item.video_resolution,
    item && item.height,
    item && item.videoHeight,
    item && item.width && item.height ? `${item.width}x${item.height}` : ''
  ];
  for (const value of explicit) {
    const resolution = normalizeResolution(value);
    if (resolution) return resolution;
  }

  const text = [
    name,
    item && item.title,
    item && item.description,
    item && item.label,
    url
  ].filter(Boolean).join(' ');
  return normalizeResolution(text) || 'Unknown';
}

function validateDirectMediaUrl(value) {
  let url;

  try {
    url = new URL(String(value || ''));
  } catch (_) {
    throw new TypeError('Invalid direct stream URL.');
  }

  if (!['https:', 'http:'].includes(url.protocol)) {
    throw new TypeError('Only HTTP and HTTPS media URLs are accepted.');
  }

  if (url.username || url.password) {
    throw new TypeError('Embedded URL credentials are not accepted.');
  }

  return url;
}

function inferDirectStreamType(item, url, mimeType) {
  const hints = [
    item && item.type,
    item && item.streamType,
    item && item.mimeType,
    item && item.mime,
    item && item.contentType,
    item && item.format,
    item && item.container,
    item && item.source,
    item && item.sourceLabel,
    item && item.channelName,
    item && item.channel,
    item && item.name,
    item && item.title
  ];
  const hint = hints.filter(Boolean).join(' ').toLowerCase();
  const pathname = url.pathname.toLowerCase();

  if (
    /\.m3u8(?:$|[?#])/i.test(url.href) ||
    /mpegurl|application\/x-mpegurl|\bhls\b/i.test(hint)
  ) return 'hls';

  if (
    /\.mpd(?:$|[?#])/i.test(url.href) ||
    /dash|dash\+xml/i.test(hint)
  ) return 'dash';

  if (
    /\.(mp4|m4v|mov|webm|ogv|ogg)$/i.test(pathname) ||
    /^video\/(mp4|webm|ogg)/i.test(mimeType || '')
  ) return 'file';

  // Highfly Premium's CDN backup can be returned as an opaque CDN endpoint
  // without an .m3u8 suffix or a MIME type. It is an HLS source, not a web page.
  if (/\bcdn\b/i.test(hint) && /premium/i.test(hint)) return 'hls';

  return 'auto';
}

// Temporary compatibility mode.
// Preserve HLS support while accepting other direct media URLs.
function isPremiumStream(item) {
  if (!item || typeof item !== 'object') return false;

  // Providers may expose premium/locked status explicitly.
  const explicitFlags = [
    item.premium,
    item.isPremium,
    item.locked,
    item.isLocked,
    item.requiresSubscription,
    item.subscriptionRequired,
    item.requiresPremium,
    item.paywalled,
    item.isPaywalled
  ];

  if (explicitFlags.some((value) => value === true)) {
    return true;
  }

  // Some providers expose the restriction only through display text,
  // such as "🔒 Leaf (Strong)".
  const text = [
    item.name,
    item.title,
    item.description,
    item.label,
    item.badge,
    item.type
  ]
    .filter((value) => value != null)
    .map((value) => String(value))
    .join(' ')
    .toLowerCase();

  const premiumMarkers = [
    '🔒',
    '🔐',
    'premium',
    'subscription',
    'subscriber',
    'paywall',
    'paywalled',
    'paid',
    'members only',
    'member only',
    'vip',
    'locked',
    'requires subscription',
    'requires a subscription'
  ];

  return premiumMarkers.some((marker) => text.includes(marker));
}
function hlsSourcesFrom(streamPayload, options = {}) {
  const rawStreams = Array.isArray(streamPayload && streamPayload.streams)
    ? streamPayload.streams
    : Array.isArray(streamPayload && streamPayload.results)
      ? streamPayload.results
      : [];

  const accepted = [];

  for (const rawItem of rawStreams) {
    const item = rawItem && typeof rawItem === 'object'
      ? rawItem
      : { url: rawItem };

    // Premium sources are valid for this configured account. Preserve the
    // provider flag for display/diagnostics, but do not discard the source.
    const providerLabel = [
      item.name,
      item.title,
      item.description,
      item.label,
      item.source,
      item.sourceLabel,
      item.error,
      item.message
    ].filter(Boolean).join(' ');

    // Highfly can return this informational row alongside real streams.
    // It is a player recommendation, not a playable source URL.
    if (/\btip\b.*\bexternal player\b|\buse an external player\b/i.test(providerLabel)) continue;

    // Some addons put a rate-limit response into the stream list as if it
    // were a playable source. Convert that placeholder into a real cooldown.
    if (isRateLimitText(providerLabel)) {
      throw activateRateLimit(null);
    }

    const candidateUrl =
      item.url ||
      item.hlsUrl ||
      item.streamUrl ||
      item.externalUrl;

    if (typeof candidateUrl !== 'string' || !candidateUrl.trim()) continue;

    try {
      const parsedUrl = validateDirectMediaUrl(candidateUrl);
      const url = parsedUrl.toString();

      const mimeCandidate = String(
        item.mimeType || item.mime || item.contentType || item.content_type || ''
      ).trim().toLowerCase();

      const mimeType = /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(mimeCandidate)
        ? mimeCandidate
        : '';

      const premium = isPremiumStream(item);
      // Live playback must use the non-premium addon sources. Premium/locked
      // entries can remain in a mixed response after an account tier changes.
      if (premium && options.allowPremium !== true) continue;

      const inferredType = inferDirectStreamType(item, parsedUrl, mimeType);
      const type = premium && inferredType === 'auto' &&
        /\bcdn\b/i.test(providerLabel)
        ? 'hls'
        : inferredType;

      const rawName = String(
        item.name ||
        item.title ||
        item.description ||
        item.sourceLabel ||
        item.source ||
        `Stream ${accepted.length + 1}`
      ).slice(0, 140);
      const channelName = String(item.channelName || item.channel || '').trim();
      const name = premium && /\bcdn\b/i.test(providerLabel)
        ? ('CDN' + (channelName ? ' · ' + channelName : ''))
        : (premium && !/premium/i.test(rawName) ? rawName + ' (Premium)' : rawName);

      const requestHeaders = sourceHeaders(item);
      accepted.push({
        url,
        type,
        mimeType,
        name,
        resolution: inferStreamResolution(item, rawName + ' ' + providerLabel, url),
        quality: String(item.quality || item.videoQuality || item.video_resolution || ''),
        width: Number(item.width) || undefined,
        height: Number(item.height || item.videoHeight) || undefined,
        bitrateKbps: Number(item.bitrateKbps || item.bitrate) || undefined,
        description: String(item.description || item.title || '').slice(0, 240),
        premium,
        headers: requestHeaders.player,
        relayHeaders: requestHeaders.relay
      });
    } catch (_) {
      // Invalid URLs and unsafe protocols remain excluded.
    }
  }

  return accepted;
}

function normalizeAddonCatalogItems(catalogInput, skip, payload) {
  const catalog = catalogInput && typeof catalogInput === 'object' ? catalogInput : {};
  const id = String(catalog.id || '').trim();
  const type = String(catalog.type || 'sport').trim();
  if (!id || !/^[a-z0-9_-]{1,32}$/i.test(type)) {
    return { ok: false, reason: 'INVALID_CATALOG', message: 'Invalid catalog selection.' };
  }
  const offset = Math.max(0, Math.min(500, Math.floor(Number(skip) || 0)));
  const metas = extractMetas(payload).filter((meta) => meta && meta.id);
  const items = metas.map((meta) => ({
    id: String(meta.id),
    title: String(meta.name || meta.title || meta.description || meta.id).slice(0, 180),
    description: String(meta.description || '').slice(0, 500),
    poster: String(meta.poster || meta.logo || ''),
    background: String(meta.background || ''),
    releaseInfo: String(meta.releaseInfo || meta.year || ''),
    genres: Array.isArray(meta.genres) ? meta.genres.map(String).slice(0, 10) : [],
    is24x7: isAlwaysOnMeta(meta) || isAlwaysOnCatalog(catalog),
    isLiveNow: isLiveNowMeta(meta, catalog),
    sport: String(meta.sport || meta.sportName || meta.league || meta.category || ''),
    status: String((meta.status && typeof meta.status === 'object'
      ? (meta.status.displayName || meta.status.name || meta.status.state || '')
      : meta.status) || meta.liveStatus || meta.eventStatus || meta.state || ''),
    raw: meta
  }));
  return {
    ok: true,
    catalog: { id, type, name: String(catalog.name || catalog.title || id) },
    items,
    skip: offset,
    nextSkip: offset + metas.length,
    hasMore: metas.length >= 20 && offset + metas.length < 500
  };
}

function normalizeAddonStreams(catalogInput, metaId, payload) {
  const catalog = catalogInput && typeof catalogInput === 'object' ? catalogInput : {};
  const id = String(catalog.id || '').trim();
  const type = String(catalog.type || 'sport').trim();
  const eventId = String(metaId || '').trim();
  if (!id || !eventId || !/^[a-z0-9_-]{1,32}$/i.test(type)) {
    return { ok: false, reason: 'INVALID_EVENT', message: 'Invalid stream catalog event.' };
  }
  const streams = hlsSourcesFrom(payload);
  const rawStreams = Array.isArray(payload && payload.streams) ? payload.streams
    : Array.isArray(payload && payload.results) ? payload.results : [];
  const typeCounts = streams.reduce((counts, stream) => {
    const key = stream.type === 'hls' ? 'hls' : stream.type === 'dash' ? 'dash' : stream.type === 'file' ? 'file' : 'auto';
    counts[key] = (counts[key] || 0) + 1;
    return counts;
  }, {});
  return {
    ok: true,
    catalog: { id, type, name: String(catalog.name || catalog.title || id) },
    eventId,
    providerSourceCount: rawStreams.length,
    streams,
    typeCounts,
    unsupportedCount: 0,
    message: streams.length ? '' : 'The addon did not return any compatible direct media sources for this event.'
  };
}
async function resolveAnyLiveCatalogStreams(manifest, base, options, configPath) {
  const catalogList = Array.isArray(manifest && manifest.catalogs)
    ? manifest.catalogs
    : [];

  const liveCatalogs = catalogList
    .filter((catalog) => {
      if (!catalog || (catalog.type && catalog.type !== 'sport')) return false;

      const identity = `${catalog.id || ''} ${catalog.name || ''} ${catalog.title || ''}`;
      return /(^|[^a-z0-9])live([^a-z0-9]|$)/i.test(identity);
    })
    .sort((a, b) => {
      if (a.id === 'sports_live') return -1;
      if (b.id === 'sports_live') return 1;
      return 0;
    });

  if (!liveCatalogs.length) {
    return {
      ok: true,
      testMode: true,
      streams: [],
      liveEvents: [],
      liveEventCount: 0,
      message: 'The addon manifest does not expose a live sports catalog.',
      configPath
    };
  }

  const candidates = [];
  const seen = new Set();
  const catalogErrors = [];

  // Query catalogs sequentially. This avoids a parallel request burst.
  for (const catalog of liveCatalogs) {
    try {
      const metas = await fetchCatalog(base, catalog, options.fetchImpl);
      for (const meta of metas) {
        const id = String(meta && meta.id || '');
        if (!id || seen.has(id)) continue;
        seen.add(id);
        candidates.push({ meta, catalog });
      }
    } catch (error) {
      if (error && error.code === 'RATE_LIMITED') throw error;
      catalogErrors.push(
        `${catalog.name || catalog.id}: ${String(error && error.message || error || 'Catalog request failed')}`
      );
    }
  }

  // Diagnostic catalog scans run one stream request at a time and stop
  // immediately if the provider rate-limits the app.
  const events = new Array(candidates.length);
  let rateLimited = false;
  let rateLimitRetryAt = 0;

  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index];
    const meta = candidate.meta;
    const title = String(
      meta.name || meta.title || meta.description || meta.id
    ).slice(0, 160);

    const event = {
      id: String(meta.id),
      title,
      catalogId: candidate.catalog.id,
      description: String(meta.description || '').slice(0, 240),
      streamCount: null,
      hlsCount: 0,
      streams: [],
      error: ''
    };

    try {
      const payload = await fetchCachedJson(
        apiUrl(base, 'stream', candidate.catalog.type || 'sport', meta.id),
        options.fetchImpl,
        STREAM_CACHE_MS
      );

      const rawStreams = Array.isArray(payload && payload.streams)
        ? payload.streams
        : Array.isArray(payload && payload.results)
          ? payload.results
          : [];

      const playableStreams = hlsSourcesFrom(payload)
        .slice(0, 12)
        .map((stream) => ({
          ...stream,
          name: `${title} · ${stream.name || 'Stream'}`.slice(0, 160),
          eventTitle: title,
          eventId: String(meta.id),
          catalogId: candidate.catalog.id
        }));

      event.streamCount = rawStreams.length;
      event.hlsCount = playableStreams.length;
      event.streams = playableStreams;
    } catch (error) {
      event.error = String(error && error.message || error || 'Could not check this event.');
      events[index] = event;

      if (error && error.code === 'RATE_LIMITED') {
        rateLimited = true;
        rateLimitRetryAt = Number(error.retryAt || providerRateLimitUntil);

        for (let remaining = index + 1; remaining < candidates.length; remaining += 1) {
          const skipped = candidates[remaining];
          events[remaining] = {
            id: String(skipped.meta.id),
            title: String(skipped.meta.name || skipped.meta.title || skipped.meta.description || skipped.meta.id).slice(0, 160),
            catalogId: skipped.catalog.id,
            description: String(skipped.meta.description || '').slice(0, 240),
            streamCount: null,
            hlsCount: 0,
            streams: [],
            error: 'Not checked because the provider rate limit was reached.'
          };
        }
        break;
      }
    }

    events[index] = event;
  }

  return {
    ok: true,
    provider: 'Sports Streams',
    title: 'Sports Streams Live Catalog Test',
    eventId: 'live-catalog-test',
    streams: [],
    testMode: true,
    liveEventCount: events.length,
    liveEvents: events,
    catalogErrors,
    rateLimited,
    retryAt: rateLimited ? rateLimitRetryAt : 0,
    message: events.length
      ? ''
      : catalogErrors.length
        ? `Could not load the live catalog: ${catalogErrors.join(' | ')}`
        : 'No events were returned by the live catalog.',
    configPath
  };
}

async function resolveCatalogSearchStream(query, options = {}) {
  const configPath = options.configPath;
  const normalizedQuery = normalizeText(query);

  if (normalizedQuery !== 'nfl redzone' && normalizedQuery !== 'redzone') {
    return {
      ok: false,
      reason: 'INVALID_CATALOG_SEARCH',
      message: 'This catalog search is not supported.',
      configPath
    };
  }

  try {
    const manifestUrl = await loadManifestUrl(
      configPath,
      options.defaultManifestUrl
    );

    const base = addonBase(manifestUrl);
    const manifest = await fetchCachedJson(
      manifestUrl,
      options.fetchImpl,
      MANIFEST_CACHE_MS
    );

    const resources = Array.isArray(manifest.resources) ? manifest.resources : [];
    const hasCatalog = resources.some((resource) =>
      resource === 'catalog' || (resource && resource.name === 'catalog')
    );
    const hasStreams = resources.some((resource) =>
      resource === 'stream' || (resource && resource.name === 'stream')
    );

    if (!hasCatalog || !hasStreams) {
      return {
        ok: false,
        reason: 'ADDON_UNSUPPORTED',
        message: 'The configured addon does not expose both catalog and stream resources.',
        configPath
      };
    }

    const allCatalogs = Array.isArray(manifest.catalogs) ? manifest.catalogs : [];

    // RedZone can be listed under a generic sports catalog name.
    // Search every sports catalog rather than guessing its category.
    const preferredIds = ['sports_live', 'sports_today', 'sports_american_football'];
    const catalogs = preferredIds
      .map((id) => allCatalogs.find((catalog) =>
        catalog && catalog.type === 'sport' && catalog.id === id
      ))
      .filter(Boolean);

    if (!catalogs.length) {
      return {
        ok: false,
        reason: 'CATALOG_MISSING',
        message: 'No sports catalogs were listed by the configured addon.',
        configPath
      };
    }
    const searchTerms = ['NFL RedZone', 'RedZone'];
    const candidates = [];
    const seen = new Set();

    // Search a small relevant catalog set sequentially, not every catalog
    // and term in a parallel burst.
    for (const catalog of catalogs) {
      for (const term of searchTerms) {
        const metas = await fetchCatalog(base, catalog, options.fetchImpl, term);
        for (const meta of metas) {
          const id = String(meta && meta.id || '');
          if (!id) continue;

          const text = normalizeText([
            meta.id,
            meta.name,
            meta.title,
            meta.description
          ].filter(Boolean).join(' '));

          const isRedZone = text.includes('redzone') || text.includes('red zone');
          if (!isRedZone) continue;

          const key = `${catalog.id}:${id}`;
          if (seen.has(key)) continue;
          seen.add(key);
          candidates.push({
            meta,
            catalog,
            score: text.includes('nfl') ? 20 : 10
          });
        }
      }
    }

    candidates.sort((a, b) => b.score - a.score);
    candidates.splice(2);

    if (!candidates.length) {
      return {
        ok: false,
        reason: 'NO_EVENT_MATCH',
        message: 'Your Sports Streams catalog did not return an NFL RedZone listing. The official NFL+ option is available separately.',
        configPath
      };
    }

    let providerSourcesFound = 0;

    for (const candidate of candidates) {
      try {
        const payload = await fetchCachedJson(
          apiUrl(
            base,
            'stream',
            candidate.catalog.type || 'sport',
            candidate.meta.id
          ),
          options.fetchImpl,
          STREAM_CACHE_MS
        );

        const rawStreams = Array.isArray(payload && payload.streams)
          ? payload.streams
          : Array.isArray(payload && payload.results)
            ? payload.results
            : [];

        providerSourcesFound += rawStreams.length;

        const streams = hlsSourcesFrom(payload)
          .slice(0, 12)
          .map((stream) => ({
            ...stream,
            name: `NFL RedZone · ${stream.name || 'Stream'}`,
            eventTitle: 'NFL RedZone',
            eventId: String(candidate.meta.id),
            catalogId: candidate.catalog.id
          }));

        if (streams.length) {
          return {
            ok: true,
            provider: 'Sports Streams',
            title: 'NFL RedZone',
            eventId: String(candidate.meta.id),
            streams,
            configPath
          };
        }
      } catch (error) {
        // A provider rate limit is global: stop immediately and surface it.
        if (error && error.code === 'RATE_LIMITED') throw error;
        // Other failures may continue to the next bounded candidate.
      }
    }

    return {
      ok: false,
      reason: providerSourcesFound ? 'NO_DIRECT_STREAMS' : 'NO_STREAMS',
      message: providerSourcesFound
        ? 'The addon returned RedZone entries, but none contained a supported direct stream URL.'
        : 'The addon listed NFL RedZone but did not return stream sources.',
      configPath
    };
  } catch (error) {
    return resolverErrorResult(
      error,
      configPath,
      'Could not search the Sports Streams catalog.'
    );
  }
}
function resolverErrorResult(error, configPath, fallbackMessage) {
  if (error && error.code === 'RATE_LIMITED') {
    return {
      ok: false,
      reason: 'RATE_LIMITED',
      message: rateLimitMessage(error.retryAt),
      retryAt: Number(error.retryAt || providerRateLimitUntil),
      configPath
    };
  }
  return {
    ok: false,
    reason: 'ADDON_REQUEST_FAILED',
    message: String(error && error.message || error || fallbackMessage),
    configPath
  };
}

async function resolveStreamUncached(gameInput, options = {}) {
  if (
    gameInput &&
    typeof gameInput === 'object' &&
    String(gameInput.catalogSearch || '') === 'NFL RedZone'
  ) {
    return resolveCatalogSearchStream('NFL RedZone', options);
  }

  if (gameInput && gameInput.testCatalog === true) {
    const configPath = options.configPath;

    try {
      const manifestUrl = await loadManifestUrl(
        configPath,
        options.defaultManifestUrl
      );
      const base = addonBase(manifestUrl);
      const manifest = await fetchCachedJson(
        manifestUrl,
        options.fetchImpl,
        MANIFEST_CACHE_MS
      );

      const resources = Array.isArray(manifest.resources) ? manifest.resources : [];
      const hasCatalog = resources.some((resource) =>
        resource === 'catalog' || (resource && resource.name === 'catalog')
      );
      const hasStreams = resources.some((resource) =>
        resource === 'stream' || (resource && resource.name === 'stream')
      );

      if (!hasCatalog || !hasStreams) {
        return {
          ok: false,
          reason: 'ADDON_UNSUPPORTED',
          message: 'This addon manifest does not expose both catalog and stream resources.',
          configPath
        };
      }

      return await resolveAnyLiveCatalogStreams(
        manifest,
        base,
        options,
        configPath
      );
    } catch (error) {
      return resolverErrorResult(
        error,
        configPath,
        'Could not contact the Sports Streams addon.'
      );
    }
  }
  let game;
  try { game = normalizeGame(gameInput); } catch (error) {
    return { ok: false, reason: 'INVALID_GAME', message: error.message };
  }

  if (game.state === 'post' && options.allowAnyLiveFallback !== true) {
    return { ok: false, reason: 'GAME_FINISHED', message: 'This game has finished. Live streams are only checked for upcoming or in-progress games.' };
  }

  const configPath = options.configPath;
  try {
    const manifestUrl = await loadManifestUrl(configPath, options.defaultManifestUrl);
    const base = addonBase(manifestUrl);
    const manifest = await fetchCachedJson(manifestUrl, options.fetchImpl, MANIFEST_CACHE_MS);

    const resources = Array.isArray(manifest.resources) ? manifest.resources : [];
    const hasCatalog = resources.some((resource) => resource === 'catalog' || (resource && resource.name === 'catalog'));
    const hasStreams = resources.some((resource) => resource === 'stream' || (resource && resource.name === 'stream'));
    if (!hasCatalog || !hasStreams) {
      return { ok: false, reason: 'ADDON_UNSUPPORTED', message: 'This addon manifest does not expose both catalog and stream resources.' };
    }
    // TEMPORARY TEST MODE: scan the general live catalog instead of
    // requiring the event to match one of the ESPN-supported leagues.
    if (options.allowAnyLiveFallback === true) {
      return await resolveAnyLiveCatalogStreams(manifest, base, options, configPath);
    }

    const preferred = preferredCatalogs(manifest, game.league);
    if (!preferred.length) {
      return { ok: false, reason: 'CATALOG_MISSING', message: `The addon manifest does not list the ${game.league} catalog. Check its sport filters.`, configPath };
    }

    // Keep one matchup lookup lean: use the live/today feed plus the
    // sport-specific catalog as a single fallback. Do not scan all feeds.
    const liveCatalog = preferred.find((item) => item.id === 'sports_live');
    const todayCatalog = preferred.find((item) => item.id === 'sports_today');
    const sportCatalogId = ({
      NBA: 'sports_basketball', CBB: 'sports_basketball',
      NFL: 'sports_american_football', CFB: 'sports_american_football',
      MLB: 'sports_baseball', SOCCER: 'sports_football', UFC: 'sports_fight'
    })[game.league];
    const sportCatalog = preferred.find((item) => item.id === sportCatalogId);
    const catalogQueue = (game.state === 'in'
      ? [liveCatalog, sportCatalog]
      : [todayCatalog, sportCatalog])
      .filter((item, index, all) => item && all.findIndex((other) => other && other.id === item.id) === index);
    const catalogs = catalogQueue.length ? catalogQueue : [preferred[preferred.length - 1]];

    const candidateMap = new Map();
    const addCandidate = (meta, catalog) => {
      if (!meta || !meta.id || !catalog) return;
      const match = matchCandidate(meta, game, catalog.id, catalog.priority);
      if (!match) return;

      // Keep catalog identity in the key: an addon can expose the same event
      // ID under more than one catalog, and its stream resource type must
      // match the catalog that produced the metadata.
      const catalogType = String(catalog.type || 'sport');
      const key = catalogType + ':' + String(catalog.id) + ':' + String(meta.id);
      const prior = candidateMap.get(key);
      if (!prior || match.score > prior.score) {
        candidateMap.set(key, {
          ...match,
          catalog,
          catalogType,
          catalogId: String(catalog.id)
        });
      }
    };

    // A live-game lookup should not wait for one catalog request to finish
    // before even starting the sport-specific feed. Fetch only the two
    // relevant catalogs concurrently; provider-wide pacing still applies.
    const catalogResults = await Promise.allSettled(
      catalogs.map((catalog) => fetchCatalog(base, catalog, options.fetchImpl)
        .then((metas) => ({ catalog, metas })))
    );

    for (const result of catalogResults) {
      if (result.status === 'rejected') {
        if (result.reason && result.reason.code === 'RATE_LIMITED') throw result.reason;
        continue;
      }
      const { catalog, metas } = result.value;
      for (const meta of metas) addCandidate(meta, catalog);
    }

    // Scheduled games are not always present in sports_today. Some provider
    // manifests expose them only through sports_live or the sport-specific
    // feed, even before ESPN marks the game in progress. If the normal feed
    // scan misses, search those three relevant catalogs using a few matchup
    // forms. Each query is bounded and runs through the shared provider queue.
    if (!candidateMap.size) {
      const fallbackCatalogs = (game.state === 'in'
        ? [liveCatalog, sportCatalog, todayCatalog]
        : [todayCatalog, sportCatalog, liveCatalog])
        .filter((catalog, index, rows) => catalog &&
          rows.findIndex((other) => other &&
            String(other.id) === String(catalog.id) &&
            String(other.type || 'sport') === String(catalog.type || 'sport')) === index);

      searchLoop:
      for (const term of matchupSearchTerms(game)) {
        const searchResults = await Promise.allSettled(
          fallbackCatalogs.map((catalog) =>
            fetchCatalog(base, catalog, options.fetchImpl, term)
              .then((metas) => ({ catalog, metas }))
          )
        );

        for (const result of searchResults) {
          if (result.status === 'rejected') {
            if (result.reason && result.reason.code === 'RATE_LIMITED') throw result.reason;
            continue;
          }
          const { catalog, metas } = result.value;
          for (const meta of metas) addCandidate(meta, catalog);
        }

        // One successful matchup-specific query is enough; don't fan out to
        // more provider searches once we have verified event candidates.
        if (candidateMap.size) break searchLoop;
      }
    }

    const candidates = [...candidateMap.values()]
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_CANDIDATES_TO_TRY);
    if (!candidates.length) {
      return {
        ok: false,
        reason: 'NO_EVENT_MATCH',
        message: `Sports Streams did not return a catalog event matching ${game.away.fullName || game.away.name || game.away.abbr} vs ${game.home.fullName || game.home.name || game.home.abbr}. Try refreshing the catalog.`,
        configPath
      };
    }

    let nonHlsCount = 0;
    for (const candidate of candidates) {
      const streamUrl = apiUrl(base, 'stream', candidate.catalogType || 'sport', candidate.meta.id);
      let payload;
      try {
        payload = await fetchCachedJson(streamUrl, options.fetchImpl, STREAM_CACHE_MS);
      } catch (error) {
        if (error && error.code === 'RATE_LIMITED') throw error;
        continue;
      }
      const streams = Array.isArray(payload && payload.streams) ? payload.streams : [];
      nonHlsCount += streams.length;
      const hlsStreams = hlsSourcesFrom(payload);
      if (!hlsStreams.length) continue;

      const eventTitle = String(candidate.meta.name || candidate.meta.title || `${game.away.abbr} @ ${game.home.abbr}`).slice(0, 160);
      return {
        ok: true,
        provider: 'Sports Streams',
        title: eventTitle,
        eventId: String(candidate.meta.id),
        streams: hlsStreams,
        configPath
      };
    }

    return {
      ok: false,
      reason: nonHlsCount ? 'NO_HLS_STREAM' : 'NO_STREAMS',
      message: nonHlsCount
        ? 'The addon returned sources for this event, but none was a direct HTTPS .m3u8 playlist that the embedded HLS player can use.'
        : 'The addon catalog matched this game, but it did not return any stream sources for it yet.',
      configPath
    };
  } catch (error) {
    return resolverErrorResult(
      error,
      configPath,
      'Could not contact the Sports Streams addon.'
    );
  }
}


// Resolve a completed matchup from the addon's dedicated Premium Recaps catalog.
// Recaps are separate from live events: never query the live feed for a finished
// game, and only try catalog entries explicitly identified as recap/replay feeds.
async function resolveGameRecap(gameInput, options = {}) {
  let game;
  try {
    game = normalizeGame({ ...(gameInput || {}), state: 'post' });
  } catch (error) {
    return { ok: false, reason: 'INVALID_GAME', message: error.message };
  }

  const configPath = options.configPath;
  try {
    const manifestUrl = await loadManifestUrl(configPath, options.defaultManifestUrl);
    const base = addonBase(manifestUrl);
    const manifest = await fetchCachedJson(manifestUrl, options.fetchImpl, MANIFEST_CACHE_MS);
    const resources = Array.isArray(manifest && manifest.resources) ? manifest.resources : [];
    const hasCatalog = resources.some((resource) => resource === 'catalog' || (resource && resource.name === 'catalog'));
    const hasStreams = resources.some((resource) => resource === 'stream' || (resource && resource.name === 'stream'));
    if (!hasCatalog || !hasStreams) {
      return { ok: false, reason: 'ADDON_UNSUPPORTED', message: 'The configured addon does not expose both catalog and stream resources.' };
    }

    const catalogRows = Array.isArray(manifest.catalogs) ? manifest.catalogs : [];
    const recapCatalogs = catalogRows.filter((catalog) => {
      if (!catalog || !catalog.id) return false;
      const extra = Array.isArray(catalog.extra)
        ? catalog.extra.map((item) => typeof item === 'string' ? item : JSON.stringify(item)).join(' ')
        : (catalog.extra && typeof catalog.extra === 'object'
          ? Object.values(catalog.extra).join(' ')
          : String(catalog.extra || ''));
      const identity = normalizeText([
        catalog.id, catalog.type, catalog.name, catalog.title, catalog.description,
        catalog.genre, Array.isArray(catalog.genres) ? catalog.genres.join(' ') : '',
        extra
      ].filter(Boolean).join(' '));
      return /\b(recap|recaps|replay|replays|highlights|completed|vod|archive|past matches|full matches)\b/.test(identity);
    });

    if (!recapCatalogs.length) {
      const available = catalogRows.slice(0, 30).map((catalog) =>
        String(catalog && (catalog.name || catalog.title || catalog.id) || '')
      ).filter(Boolean);
      return {
        ok: false,
        reason: 'RECAP_CATALOG_MISSING',
        message: 'No Premium Recaps/VOD catalog was advertised by this manifest. Available catalogs: ' +
          (available.join(', ') || 'none') + '. Confirm the Premium manifest URL is the one being used by the server.',
        availableCatalogs: available,
        configPath
      };
    }

    const matches = new Map();
    const catalogErrors = [];
    for (const catalog of recapCatalogs.slice(0, 5)) {
      const catalogMatchCountBefore = matches.size;
      const addMatches = (rows) => {
        for (const meta of rows) {
          const match = matchCandidate(meta, game, String(catalog.id), 0);
          if (!match) continue;
          const key = String(catalog.type || 'sport') + ':' + String(catalog.id) + ':' + String(meta.id);
          const prior = matches.get(key);
          if (!prior || match.score > prior.score) {
            matches.set(key, { ...match, catalog, key });
          }
        }
      };

      try {
        // Different Stremio catalog implementations tokenize search
        // differently. Try a few compact forms before paging the catalog.
        const awayName = game.away.fullName || game.away.name || game.away.abbr;
        const homeName = game.home.fullName || game.home.name || game.home.abbr;
        const searchTerms = [
          awayName + ' ' + homeName,
          awayName + ' vs ' + homeName,
          game.away.name + ' ' + game.home.name,
          game.away.abbr + ' ' + game.home.abbr,
          'streamed ' + game.league.toLowerCase()
        ].map((value) => String(value || '').trim())
          .filter((value, index, rows) => value && rows.indexOf(value) === index);

        for (const term of searchTerms) {
          const rows = await fetchCatalog(base, catalog, options.fetchImpl, term, 0);
          addMatches(rows);
          if (matches.size > catalogMatchCountBefore) break;
        }

        // Search may be unsupported or overly strict. Search the newest
        // recap pages locally; each page is fetched sequentially to avoid
        // bursting the provider with recap requests.
        if (matches.size === catalogMatchCountBefore) {
          const pageSize = 20;
          const maxPages = 10;
          for (let page = 0; page < maxPages; page += 1) {
            const rows = await fetchCatalog(base, catalog, options.fetchImpl, '', page * pageSize);
            if (!rows.length) break;
            addMatches(rows);
            if (matches.size > catalogMatchCountBefore || rows.length < pageSize) break;
          }
        }
      } catch (error) {
        if (error && error.code === 'RATE_LIMITED') throw error;
        catalogErrors.push(String(catalog.name || catalog.id) + ': ' + String(error && error.message || error));
      }
    }

    const candidates = [...matches.values()]
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);
    if (!candidates.length) {
      return {
        ok: false,
        reason: 'RECAP_NOT_FOUND',
        message: 'The Premium Recaps catalog loaded, but no entry matched both teams. ' +
          'Catalog errors: ' + (catalogErrors.join(' | ') || 'none'),
        catalogErrors,
        configPath
      };
    }

    const directPlaylistForMeta = (meta) => {
      const candidates = [
        meta && meta.url, meta && meta.hlsUrl, meta && meta.streamUrl,
        meta && meta.playlistUrl, meta && meta.playlist,
        ...(Array.isArray(meta && meta.videos) ? meta.videos.map((video) =>
          video && (video.url || video.hlsUrl || video.streamUrl || video.playlistUrl)
        ) : [])
      ];
      for (const value of candidates) {
        if (typeof value !== 'string' || !/\.m3u8(?:$|[?#])/i.test(value)) continue;
        try {
          const parsed = validateDirectMediaUrl(value);
          if (parsed.protocol === 'https:') return parsed.toString();
        } catch (_) {}
      }

      // Highfly's Premium recap playlist URL is /vod/{recap-id}/playlist.m3u8.
      // Some catalog entries expose that recap ID directly rather than a
      // normal Stremio stream object, so use the ID as the VOD directory.
      const recapId = String(meta && (meta.id || meta.slug || meta.vodId) || '').trim();
      if (/^streamed_[a-z0-9_-]{8,220}$/i.test(recapId)) {
        return 'https://recaps.highfly.to/vod/' + encodeURIComponent(recapId) + '/playlist.m3u8';
      }

      // Some recap catalogs expose only the numeric VOD id. The supplied
      // Highfly playlist pattern uses "streamed_{sport}_{team_a}_{team_b}_{id}".
      // Re-create that directory using alphabetically ordered team slugs.
      if (/^\d{3,12}$/.test(recapId)) {
        const sportSlug = ({
          NBA: 'basketball', CBB: 'basketball',
          NFL: 'american_football', CFB: 'american_football',
          MLB: 'baseball', SOCCER: 'football', UFC: 'fight'
        })[game.league];
        const teamSlugs = [
          game.away.fullName || game.away.name || game.away.abbr,
          game.home.fullName || game.home.name || game.home.abbr
        ].map((value) => normalizeText(value).replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''))
          .filter(Boolean)
          .sort();
        if (sportSlug && teamSlugs.length === 2) {
          const vodSlug = 'streamed_' + sportSlug + '_' + teamSlugs.join('_') + '_' + recapId;
          return 'https://recaps.highfly.to/vod/' + encodeURIComponent(vodSlug) + '/playlist.m3u8';
        }
      }
      return '';
    };

    let providerSourcesFound = 0;
    for (const candidate of candidates) {
      const type = String(candidate.catalog.type || 'sport');
      let payload = null;
      try {
        payload = await fetchCachedJson(
          apiUrl(base, 'stream', type, candidate.meta.id),
          options.fetchImpl,
          STREAM_CACHE_MS
        );
      } catch (error) {
        if (error && error.code === 'RATE_LIMITED') throw error;
        catalogErrors.push(String(candidate.meta.name || candidate.meta.id) + ': ' + String(error && error.message || error));
      }

      const rawStreams = Array.isArray(payload && payload.streams)
        ? payload.streams
        : Array.isArray(payload && payload.results) ? payload.results : [];
      providerSourcesFound += rawStreams.length;
      // Recap catalog is intentionally separate from live non-premium playback.
      let streams = hlsSourcesFrom(payload, { allowPremium: true }).slice(0, 16);

      if (!streams.length) {
        const directUrl = directPlaylistForMeta(candidate.meta);
        if (directUrl) {
          streams = [{
            url: directUrl,
            type: 'hls',
            mimeType: 'application/vnd.apple.mpegurl',
            name: 'Premium Recap',
            resolution: 'Unknown',
            description: 'Highfly Premium completed-game recap',
            headers: {},
            relayHeaders: {}
          }];
        }
      }

      // Last-chance extraction for providers that put the playlist directly
      // in metadata instead of returning a stream resource payload.
      if (!streams.length) {
        streams = hlsSourcesFrom({
          streams: [
            ...(Array.isArray(candidate.meta.videos) ? candidate.meta.videos : []),
            candidate.meta
          ]
        }, { allowPremium: true }).slice(0, 16);
      }

      streams = streams.map((stream) => ({
        ...stream,
        name: String(stream.name || 'Recap').slice(0, 140),
        eventTitle: String(candidate.meta.name || candidate.meta.title || 'Game Recap').slice(0, 160),
        eventId: String(candidate.meta.id),
        catalogId: String(candidate.catalog.id),
        catalogType: type
      }));
      if (streams.length) {
        return {
          ok: true,
          provider: 'Sports Streams Premium',
          recap: true,
          title: String(candidate.meta.name || candidate.meta.title || 'Game Recap').slice(0, 160),
          eventId: String(candidate.meta.id),
          catalogId: String(candidate.catalog.id),
          streams,
          configPath
        };
      }
    }

    return {
      ok: false,
      reason: providerSourcesFound ? 'NO_PLAYABLE_RECAP' : 'NO_RECAP_STREAMS',
      message: providerSourcesFound
        ? 'The recap was found, but the addon did not return a supported direct media source.'
        : 'The recap catalog entries were found, but none returned a stream. ' +
          'Catalog errors: ' + (catalogErrors.join(' | ') || 'none'),
      catalogErrors,
      configPath
    };
  } catch (error) {
    if (error && error.code === 'RATE_LIMITED') {
      return { ok: false, reason: 'RATE_LIMITED', message: error.message, retryAt: error.retryAt };
    }
    return resolverErrorResult(error, configPath, 'Could not contact the Sports Streams Premium Recaps catalog.');
  }
}


// Process-wide game resolution cache. All visitors on this server instance
// share completed results and in-flight promises for the same matchup.
const crypto = require('node:crypto');
const gameResolutionCache = new Map();
const gameResolutionInFlight = new Map();
const GAME_RESOLUTION_SUCCESS_TTL_MS = 3 * 60 * 1000;
const GAME_RESOLUTION_NEGATIVE_TTL_MS = 60 * 1000;
const GAME_RESOLUTION_CACHE_MAX = 500;
const SHARED_CACHE_PREFIX = 'scores-streams:game-resolution:v2:';

function gameResolutionKey(game, options = {}) {
  const manifestIdentity = String(options.defaultManifestUrl || options.configPath || 'configured-addon');
  return [
    manifestIdentity,
    game.league,
    game.eventId,
    game.date,
    game.away.abbr || game.away.fullName,
    game.home.abbr || game.home.fullName
  ].map((part) => String(part || '').trim().toLowerCase()).join('|');
}

function sharedCacheConfig(options = {}) {
  const url = String(options.sharedCacheUrl || process.env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/$/, '');
  const token = String(options.sharedCacheToken || process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (!url || !token) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return null;
    return { url, token };
  } catch (_) {
    return null;
  }
}

async function sharedCacheCommand(options, command) {
  const config = sharedCacheConfig(options);
  if (!config) return undefined;
  try {
    const response = await (options.fetchImpl || globalThis.fetch)(config.url, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + config.token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(command),
      signal: AbortSignal.timeout(1800)
    });
    if (!response.ok) return undefined;
    const payload = await response.json();
    return payload && !payload.error ? payload.result : undefined;
  } catch (_) {
    return undefined;
  }
}

function sharedCacheStorageKey(key) {
  return SHARED_CACHE_PREFIX + crypto.createHash('sha256').update(key).digest('hex');
}

function copyResolutionResult(result) {
  if (!result || typeof result !== 'object') return result;
  return {
    ...result,
    ...(Array.isArray(result.streams)
      ? { streams: result.streams.map((stream) => ({ ...stream })) }
      : {})
  };
}

function isCacheableGameResolution(result) {
  if (!result || typeof result !== 'object') return false;
  if (result.ok === true && Array.isArray(result.streams) && result.streams.length > 0) return true;
  return ['NO_EVENT_MATCH', 'NO_HLS_STREAM', 'NO_STREAMS', 'GAME_FINISHED'].includes(result.reason);
}

async function resolveStreamInternal(gameInput, options = {}) {
  if (
    gameInput && typeof gameInput === 'object' &&
    (gameInput.testCatalog === true || String(gameInput.catalogSearch || '') === 'NFL RedZone')
  ) return resolveStreamUncached(gameInput, options);

  let normalized;
  try { normalized = normalizeGame(gameInput); }
  catch (_) { return resolveStreamUncached(gameInput, options); }

  const sharePlayableUrls = process.env.STREAM_SHARE_PLAYABLE_URLS === 'true' || options.sharePlayableUrls === true;
  const clientId = String(options.clientId || 'anonymous');
  const baseKey = gameResolutionKey(normalized, options);
  const key = sharePlayableUrls ? baseKey : baseKey + '|client:' + clientId;
  const storageKey = sharedCacheStorageKey(key);

  if (options.forceRefresh === true) {
    gameResolutionCache.delete(key);
    await sharedCacheCommand(options, ['DEL', storageKey]);
    const freshResult = await resolveStreamUncached(gameInput, options);
    if (isCacheableGameResolution(freshResult)) {
      const ttl = freshResult.ok ? GAME_RESOLUTION_SUCCESS_TTL_MS : GAME_RESOLUTION_NEGATIVE_TTL_MS;
      const expiresAt = Date.now() + ttl;
      const safeResult = copyResolutionResult(freshResult);
      gameResolutionCache.set(key, { result: safeResult, expiresAt });
      if (!freshResult.ok || sharePlayableUrls) {
        await sharedCacheCommand(options, [
          'SET', storageKey, JSON.stringify({ result: safeResult, expiresAt }), 'PX', String(ttl)
        ]);
      }
    }
    return freshResult;
  }

  const cached = gameResolutionCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return copyResolutionResult(cached.result);
  if (cached) gameResolutionCache.delete(key);
  const sharedValue = await sharedCacheCommand(options, ['GET', storageKey]);
  if (typeof sharedValue === 'string') {
    try {
      const entry = JSON.parse(sharedValue);
      if (entry && entry.result && Number(entry.expiresAt) > Date.now()) {
        gameResolutionCache.set(key, { result: entry.result, expiresAt: Number(entry.expiresAt) });
        return copyResolutionResult(entry.result);
      }
    } catch (_) {}
  }

  const sharedConfigured = !!sharedCacheConfig(options);
  let lock = null;
  let sharedUnavailable = false;
  if (sharedConfigured) {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const acquired = await acquireSharedLock({
        command: (command) => sharedCacheCommand(options, command),
        key,
        prefix: 'scores-streams:game-resolution-lock:v2:',
        leaseMs: Math.max(30000, Number(process.env.STREAM_SHARED_LOCK_LEASE_MS) || 90000),
        waitMs: Math.max(0, Number(process.env.STREAM_SHARED_LOCK_WAIT_MS) || 12000),
        pollMs: Math.max(100, Number(process.env.STREAM_SHARED_LOCK_POLL_MS) || 350)
      });
      if (acquired === false) { sharedUnavailable = true; break; }
      if (acquired) { lock = acquired; break; }

      const waiting = await waitForSharedResult({
        command: (command) => sharedCacheCommand(options, command),
        storageKey,
        lockKey: getLockKey('scores-streams:game-resolution-lock:v2:', key),
        waitMs: Math.max(0, Number(process.env.STREAM_SHARED_LOCK_WAIT_MS) || 12000),
        pollMs: Math.max(100, Number(process.env.STREAM_SHARED_LOCK_POLL_MS) || 350)
      });
      if (waiting.status === 'result') {
        gameResolutionCache.set(key, { result: waiting.result, expiresAt: waiting.expiresAt });
        return copyResolutionResult(waiting.result);
      }
      if (waiting.status === 'unavailable') { sharedUnavailable = true; break; }
      if (waiting.status === 'timeout') {
        const error = new Error('A stream lookup is already running on another server. Please retry shortly.');
        error.code = 'STREAM_LOOKUP_IN_PROGRESS';
        error.retryAfterMs = 1000;
        throw error;
      }
    }
    if (!lock && !sharedUnavailable) {
      const error = new Error('Stream lookup coordination is busy. Retry shortly.');
      error.code = 'STREAM_LOOKUP_IN_PROGRESS';
      error.retryAfterMs = 1000;
      throw error;
    }
  }

  if (lock) {
    const secondValue = await sharedCacheCommand(options, ['GET', storageKey]);
    if (typeof secondValue === 'string') {
      try {
        const entry = JSON.parse(secondValue);
        if (entry && entry.result && Number(entry.expiresAt) > Date.now()) {
          gameResolutionCache.set(key, { result: entry.result, expiresAt: Number(entry.expiresAt) });
          await lock.release();
          return copyResolutionResult(entry.result);
        }
      } catch (_) {}
    }
  }

  const resultPromise = resolveStreamUncached(gameInput, options);
  try {
    const result = await resultPromise;
    if (isCacheableGameResolution(result)) {
      const ttl = result.ok ? GAME_RESOLUTION_SUCCESS_TTL_MS : GAME_RESOLUTION_NEGATIVE_TTL_MS;
      const expiresAt = Date.now() + ttl;
      const safeResult = copyResolutionResult(result);
      gameResolutionCache.set(key, { result: safeResult, expiresAt });
      if (gameResolutionCache.size > GAME_RESOLUTION_CACHE_MAX) {
        for (const [cacheKey, value] of gameResolutionCache) {
          if (value.expiresAt <= Date.now() || gameResolutionCache.size > GAME_RESOLUTION_CACHE_MAX) gameResolutionCache.delete(cacheKey);
        }
      }
      if (!result.ok || sharePlayableUrls) {
        await sharedCacheCommand(options, [
          'SET', storageKey, JSON.stringify({ result: safeResult, expiresAt }), 'PX', String(ttl)
        ]);
      }
    }
    return result;
  } finally {
    if (lock) {
      try { await lock.release(); } catch (_) { /* cache outage must not discard a resolved stream */ }
    }
  }
}

function resolveStream(gameInput, options = {}) {
  const priority = String(gameInput && gameInput.state || '').toLowerCase() === 'in' ? 10 : 0;
  const clientId = String(options.clientId || 'anonymous');
  return providerRequestContext.run({ clientId, priority, forceRefresh: options.forceRefresh === true }, async () => {
    if (
      gameInput &&
      typeof gameInput === 'object' &&
      (gameInput.testCatalog === true || String(gameInput.catalogSearch || '') === 'NFL RedZone')
    ) return resolveStreamInternal(gameInput, options);

    let normalized;
    try { normalized = normalizeGame(gameInput); }
    catch (_) { return resolveStreamInternal(gameInput, options); }
    const sharePlayableUrls = process.env.STREAM_SHARE_PLAYABLE_URLS === 'true' || options.sharePlayableUrls === true;
    const baseKey = gameResolutionKey(normalized, options);
    const key = sharePlayableUrls ? baseKey : baseKey + '|client:' + clientId;
    if (options.forceRefresh === true) {
      return resolveStreamInternal(gameInput, options);
    }

    const existing = gameResolutionInFlight.get(key);
    if (existing) return copyResolutionResult(await existing);

    const pending = resolveStreamInternal(gameInput, options);
    gameResolutionInFlight.set(key, pending);
    try {
      return await pending;
    } finally {
      if (gameResolutionInFlight.get(key) === pending) gameResolutionInFlight.delete(key);
    }
  });
}
function withProviderRequestContext(options = {}, callback) {
  return providerRequestContext.run({
    clientId: String(options.clientId || 'anonymous'),
    priority: Math.max(0, Math.min(10, Number(options.priority) || 0))
  }, callback);
}

function getStreamResolverDiagnostics() {
  return {
    processLocal: true,
    ...providerQueue.getStats(),
    providerRequestCount,
    providerFailureCount,
    providerRateLimitUntil,
    providerRateLimitStreak,
    providerConsecutiveFailures,
    providerCircuitOpenUntil,
    providerMinIntervalMs: MIN_PROVIDER_REQUEST_INTERVAL_MS,
    providerConcurrency: PROVIDER_CONCURRENCY,
    providerQueueLimit: MAX_PROVIDER_QUEUE_DEPTH,
    localCatalogCacheEntries: cache.size,
    localResolutionCacheEntries: gameResolutionCache.size,
    inFlightGameResolutions: gameResolutionInFlight.size
  };
}

function clearResolverCache() {
  cache.clear();
  transientFetchFailures.clear();
  gameResolutionCache.clear();
}

module.exports = {
  ensureStreamConfig,
  resolveStream,
  resolveGameRecap,
  listAddonCatalogs,
  getAddonCatalogItems,
  resolveAddonCatalogItem,
  validateHlsUrl,
  buildAddonCatalogGroups,
  normalizeAddonCatalogItems,
  normalizeAddonStreams,
  clearResolverCache,
  getStreamResolverDiagnostics,
  withProviderRequestContext
};
