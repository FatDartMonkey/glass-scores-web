'use strict';

const BOXING_API_BASE = 'https://api.boxingapi.net/v1';
const DEFAULT_CACHE_TTL_MS = 5 * 60 * 1000;
const UPCOMING_CACHE_TTL_MS = 2 * 60 * 1000;
const RESULTS_CACHE_TTL_MS = 90 * 1000;
const RANKINGS_CACHE_TTL_MS = 15 * 60 * 1000;
const cache = new Map();

class BoxingApiError extends Error {
  constructor(message, status = 502, code = 'boxing_api_error', details = {}) {
    super(message);
    this.name = 'BoxingApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function getApiKey() {
  return String(process.env.BOXING_API_KEY || '').trim();
}

function isConfigured() {
  return /^bx_live_[A-Za-z0-9_-]+$/.test(getApiKey());
}

function assertConfigured() {
  if (!isConfigured()) {
    throw new BoxingApiError(
      'Boxing data is not configured on the server. Add BOXING_API_KEY in the Render Environment settings.',
      503,
      'not_configured'
    );
  }
}

function cacheKey(path, query) {
  const params = new URLSearchParams();
  Object.entries(query || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  });
  const suffix = params.toString();
  return suffix ? `${path}?${suffix}` : path;
}

async function fetchJson(path, query = {}, ttlMs = DEFAULT_CACHE_TTL_MS) {
  assertConfigured();
  const key = cacheKey(path, query);
  const now = Date.now();
  const cached = cache.get(key);
  if (cached && cached.expiresAt > now) return cached.promise;

  const promise = (async () => {
    const url = `${BOXING_API_BASE}${path}${key.includes('?') ? '?' + key.split('?').slice(1).join('?') : ''}`;
    let response;
    try {
      response = await fetch(url, {
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${getApiKey()}`,
          'X-API-Key': getApiKey()
        },
        signal: AbortSignal.timeout(12000)
      });
    } catch (error) {
      throw new BoxingApiError(
        'The Boxing Data API could not be reached right now.',
        502,
        'upstream_unreachable',
        { cause: String(error?.message || error || '') }
      );
    }

    let payload = null;
    try { payload = await response.json(); } catch (_) {}

    if (!response.ok) {
      const apiError = payload?.error || {};
      const retryAfter = response.headers.get('retry-after') || '';
      const message = apiError.message ||
        (response.status === 401 ? 'The Boxing API key was rejected.' :
          response.status === 403 ? 'This Boxing API feature requires a higher plan.' :
            response.status === 429 ? 'The Boxing API rate limit has been reached. Try again later.' :
              `Boxing API request failed (HTTP ${response.status}).`);
      throw new BoxingApiError(message, response.status, apiError.code || 'upstream_error', {
        plan: apiError.plan || '',
        retryAfter
      });
    }

    return payload && typeof payload === 'object' ? payload : {};
  })();

  cache.set(key, { promise, expiresAt: now + ttlMs });
  try {
    return await promise;
  } catch (error) {
    cache.delete(key);
    throw error;
  }
}

function unwrap(payload) {
  return payload && Object.prototype.hasOwnProperty.call(payload, 'data')
    ? payload.data
    : payload;
}

function meta(payload) {
  return payload && payload.meta && typeof payload.meta === 'object' ? payload.meta : {};
}

function normalizeFighter(value) {
  const fighter = value && typeof value === 'object' ? value : {};
  const record = fighter.record && typeof fighter.record === 'object' ? fighter.record : {};
  return {
    id: String(fighter.id || fighter.fighter_id || ''),
    name: fighter.name || fighter.full_name || '',
    nickname: fighter.nickname || '',
    country: fighter.country || fighter.nationality || '',
    born: fighter.born || fighter.date_of_birth || '',
    birthplace: fighter.birthplace || fighter.birth_place || '',
    height: fighter.height || '',
    reach: fighter.reach || '',
    stance: fighter.stance || '',
    division: fighter.division || fighter.weight_class || '',
    proSince: fighter.professional_since || fighter.pro_since || '',
    record: {
      wins: Number(record.wins ?? fighter.wins ?? 0),
      losses: Number(record.losses ?? fighter.losses ?? 0),
      draws: Number(record.draws ?? fighter.draws ?? 0),
      noContests: Number(record.no_contests ?? record.noContests ?? fighter.no_contests ?? 0),
      insideDistance: Number(record.inside_distance ?? fighter.inside_distance ?? 0)
    },
    rating: fighter.rating ?? fighter.bxr ?? null,
    form: fighter.form ?? fighter.bxp ?? null,
    points: fighter.points ?? null,
    suspension: fighter.suspension || null
  };
}

function normalizeBout(value) {
  const bout = value && typeof value === 'object' ? value : {};
  const a = bout.a || bout.fighter_a || bout.boxer_a || {};
  const b = bout.b || bout.fighter_b || bout.boxer_b || {};
  const result = bout.result && typeof bout.result === 'object' ? bout.result : {};
  const titles = Array.isArray(bout.titles) ? bout.titles : [];
  return {
    id: String(bout.id || bout.bout_id || bout.fight_id || ''),
    date: bout.date || bout.start_date || '',
    kind: bout.kind || 'pro',
    weightClass: bout.weight_class || bout.division || bout.weight || '',
    event: bout.event || bout.card || bout.event_name || '',
    venue: bout.venue || bout.location || '',
    promoter: bout.promoter || '',
    referee: bout.referee || '',
    rounds: bout.rounds || bout.scheduled_rounds || result.rounds || '',
    winner: result.winner || bout.winner || '',
    method: result.method || result.method_of_victory || bout.method || '',
    resultRound: result.round || result.round_number || bout.round || '',
    received: result.received || '',
    disputed: bout.disputed === true,
    titles: titles.map((title) => {
      if (typeof title === 'string') return title;
      const org = title?.org?.abbreviation || title?.org?.short || title?.org?.name?.short || title?.org || '';
      const division = title?.weight?.class || title?.division || '';
      return [org, division].filter(Boolean).join(' ');
    }).filter(Boolean),
    a: { id: String(a.id || a.fighter_id || ''), name: a.name || a.full_name || '', country: a.country || '' },
    b: { id: String(b.id || b.fighter_id || ''), name: b.name || b.full_name || '', country: b.country || '' }
  };
}

async function getUpcoming(days = 14) {
  const safeDays = Math.min(30, Math.max(1, Number(days) || 14));
  const payload = await fetchJson('/fights/upcoming', { days: safeDays, per_page: 100 }, UPCOMING_CACHE_TTL_MS);
  const rows = Array.isArray(unwrap(payload)) ? unwrap(payload) : [];
  return { data: rows.map(normalizeBout), meta: meta(payload) };
}

async function getResults(which = 'today') {
  const endpoint = which === 'yesterday' ? '/results/yesterday' : '/results/today';
  const payload = await fetchJson(endpoint, {}, RESULTS_CACHE_TTL_MS);
  const rows = Array.isArray(unwrap(payload)) ? unwrap(payload) : [];
  return { data: rows.map(normalizeBout), meta: meta(payload) };
}

async function getBouts(query = {}) {
  const safe = {};
  for (const key of ['date', 'date_from', 'date_to', 'kind', 'fighter_id', 'women', 'method', 'promoter', 'disputed', 'per_page', 'page', 'cursor']) {
    if (query[key] !== undefined && query[key] !== '') safe[key] = query[key];
  }
  safe.per_page = Math.min(100, Math.max(1, Number(safe.per_page) || 50));
  const payload = await fetchJson('/bouts', safe, RESULTS_CACHE_TTL_MS);
  const rows = Array.isArray(unwrap(payload)) ? unwrap(payload) : [];
  return { data: rows.map(normalizeBout), meta: meta(payload) };
}

async function getRankings(query = {}) {
  const safe = {
    per_page: Math.min(200, Math.max(1, Number(query.per_page) || 25))
  };
  for (const key of ['body', 'division', 'women', 'month', 'page', 'cursor']) {
    if (query[key] !== undefined && query[key] !== '') safe[key] = query[key];
  }
  const payload = await fetchJson('/rankings', safe, RANKINGS_CACHE_TTL_MS);
  return { data: Array.isArray(unwrap(payload)) ? unwrap(payload) : [], meta: meta(payload) };
}

async function searchFighters(query, perPage = 20) {
  const q = String(query || '').trim();
  if (q.length < 2) return { data: [], meta: {} };
  const payload = await fetchJson('/fighters', { q, per_page: Math.min(50, Math.max(1, Number(perPage) || 20)) }, 10 * 60 * 1000);
  const rows = Array.isArray(unwrap(payload)) ? unwrap(payload) : [];
  return { data: rows.map(normalizeFighter), meta: meta(payload) };
}

async function getFighter(id) {
  const safeId = String(id || '').trim();
  if (!/^fi_[A-Za-z0-9_-]+$/.test(safeId)) {
    throw new BoxingApiError('Invalid boxing fighter id.', 400, 'invalid_id');
  }
  const payload = await fetchJson(`/fighters/${encodeURIComponent(safeId)}`, {}, 10 * 60 * 1000);
  const data = unwrap(payload) || {};
  return { data: normalizeFighter(data), meta: meta(payload) };
}

async function getFighterBouts(id, limit = 100) {
  const safeId = String(id || '').trim();
  if (!/^fi_[A-Za-z0-9_-]+$/.test(safeId)) {
    throw new BoxingApiError('Invalid boxing fighter id.', 400, 'invalid_id');
  }
  const payload = await fetchJson(`/fighters/${encodeURIComponent(safeId)}/bouts`, { per_page: Math.min(100, Math.max(1, Number(limit) || 100)) }, 10 * 60 * 1000);
  const rows = Array.isArray(unwrap(payload)) ? unwrap(payload) : [];
  return { data: rows.map(normalizeBout), meta: meta(payload) };
}

async function getFighterNext(id) {
  const safeId = String(id || '').trim();
  if (!/^fi_[A-Za-z0-9_-]+$/.test(safeId)) {
    throw new BoxingApiError('Invalid boxing fighter id.', 400, 'invalid_id');
  }
  const payload = await fetchJson(`/fighters/${encodeURIComponent(safeId)}/next`, {}, 2 * 60 * 1000);
  const rows = Array.isArray(unwrap(payload)) ? unwrap(payload) : [];
  return { data: rows.map(normalizeBout), meta: meta(payload) };
}

async function getBout(id) {
  const safeId = String(id || '').trim();
  if (!/^(?:bt_|fx_)[A-Za-z0-9_-]+$/.test(safeId)) {
    throw new BoxingApiError('Invalid boxing bout id.', 400, 'invalid_id');
  }
  const endpoint = safeId.startsWith('fx_') ? `/fights/${encodeURIComponent(safeId)}` : `/bouts/${encodeURIComponent(safeId)}`;
  const payload = await fetchJson(endpoint, {}, 2 * 60 * 1000);
  return { data: normalizeBout(unwrap(payload)), meta: meta(payload) };
}

async function getDashboard() {
  assertConfigured();
  const results = await Promise.allSettled([
    getUpcoming(14),
    getResults('today'),
    getResults('yesterday'),
    getRankings({ per_page: 200 })
  ]);
  const pick = (index) => results[index].status === 'fulfilled' ? results[index].value : { data: [], meta: {}, error: formatError(results[index].reason) };
  return {
    ok: true,
    configured: true,
    upcoming: pick(0),
    today: pick(1),
    yesterday: pick(2),
    rankings: pick(3),
    updatedAt: Date.now()
  };
}

function formatError(error) {
  return {
    message: String(error?.message || error || 'Boxing data request failed.'),
    code: String(error?.code || 'boxing_api_error'),
    status: Number(error?.status || 502)
  };
}

function clearCache() {
  cache.clear();
}

module.exports = {
  BoxingApiError,
  isConfigured,
  getApiKey,
  getDashboard,
  getUpcoming,
  getResults,
  getBouts,
  getRankings,
  searchFighters,
  getFighter,
  getFighterBouts,
  getFighterNext,
  getBout,
  clearCache,
  formatError
};
