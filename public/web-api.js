'use strict';

(() => {
  const SETTINGS_KEY = 'glass-scores-settings-v1';
  const STREAM_KEY_PREFIX = 'glass-scores-stream-';

  function readSettings() {
    try {
      const value = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
      return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    } catch (_) {
      return {};
    }
  }

  function writeSettings(patch) {
    const next = Object.assign({}, readSettings(), patch || {});
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    return next;
  }

  async function ensureAccess() {
    return true;
  }

  let streamClientId = '';

  function getStreamClientId() {
    if (streamClientId) return streamClientId;
    const storageKey = 'scores-and-streams-stream-client-id';
    try {
      const stored = window.localStorage.getItem(storageKey);
      if (stored && /^[a-zA-Z0-9_-]{16,128}$/.test(stored)) {
        streamClientId = stored;
        return streamClientId;
      }
    } catch (_) {}

    let created = '';
    try {
      if (window.crypto && typeof window.crypto.randomUUID === 'function') {
        created = window.crypto.randomUUID().replace(/-/g, '');
      } else if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
        const bytes = new Uint8Array(24);
        window.crypto.getRandomValues(bytes);
        created = Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
      }
    } catch (_) {}
    if (!created) created = (Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)).slice(0, 48);

    streamClientId = created;
    try { window.localStorage.setItem(storageKey, streamClientId); } catch (_) {}
    return streamClientId;
  }

  async function fetchWithAccess(url, options) {
    await ensureAccess();

    const send = () => {
      const requestOptions = Object.assign({}, options || {}, { credentials: 'same-origin' });
      if (typeof Headers !== 'undefined') {
        const headers = new Headers(requestOptions.headers || {});
        headers.set('X-Stream-Client-Id', getStreamClientId());
        requestOptions.headers = headers;
      } else {
        requestOptions.headers = Object.assign({}, requestOptions.headers || {}, {
          'X-Stream-Client-Id': getStreamClientId()
        });
      }
      return fetch(url, requestOptions);
    };

    return send();
  }
  async function callApi(method, args = []) {
    const response = await fetchWithAccess('/api/call', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ method, args })
    });
    let payload;
    try { payload = await response.json(); } catch (_) {
      throw new Error(`The Glass Scores server returned HTTP ${response.status}.`);
    }
    if (!response.ok) throw new Error(payload.error || `Server error ${response.status}`);
    return payload;
  }

  // Combine same-tick league/date reads into one Pages Function invocation.
  // Each schedule still has its own edge-cache key and freshness window.
  const scoreBatchQueue = [];
  const scoreBatchInFlight = new Map();
  let scoreBatchFlushScheduled = false;
  let scoreBatchFlushRunning = false;
  const SCORE_BATCH_MAX_ENTRIES = 20;

  function scheduleScoreBatchFlush() {
    if (scoreBatchFlushScheduled || scoreBatchFlushRunning || !scoreBatchQueue.length) return;
    scoreBatchFlushScheduled = true;
    Promise.resolve().then(() => flushScoreBatchQueue());
  }

  async function flushScoreBatchQueue() {
    scoreBatchFlushScheduled = false;
    if (scoreBatchFlushRunning || !scoreBatchQueue.length) return;
    scoreBatchFlushRunning = true;
    const batch = scoreBatchQueue.splice(0, SCORE_BATCH_MAX_ENTRIES);

    try {
      const response = await fetchWithAccess('/api/scores/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({
          requests: batch.map((item) => ({
            league: item.league,
            date: item.date,
            competitionId: item.competitionId
          }))
        })
      });
      let payload;
      try { payload = await response.json(); } catch (_) {
        throw new Error(`The scoreboard service returned HTTP ${response.status}.`);
      }
      if (!response.ok || !payload || payload.ok !== true || !Array.isArray(payload.results) ||
          payload.results.length !== batch.length) {
        throw new Error(payload && payload.error || `Scoreboard batch failed with HTTP ${response.status}.`);
      }
      batch.forEach((item, index) => {
        const entry = payload.results[index];
        if (entry && entry.league === item.league && entry.date === item.date &&
            entry.result && typeof entry.result === 'object') {
          item.resolve(entry.result);
        } else {
          item.reject(new Error('The scoreboard batch returned an incomplete result.'));
        }
      });
    } catch (error) {
      batch.forEach((item) => item.reject(error));
    } finally {
      for (const item of batch) {
        if (scoreBatchInFlight.get(item.key) === item.promise) scoreBatchInFlight.delete(item.key);
      }
      scoreBatchFlushRunning = false;
      if (scoreBatchQueue.length) scheduleScoreBatchFlush();
    }
  }

  function fetchLeagueScoresBatched(leagueValue, dateValue, competitionValue) {
    const league = String(leagueValue || '').trim().toUpperCase();
    const date = String(dateValue || '').trim();
    const competitionId = league === 'SOCCER' ? String(competitionValue || '').trim() : '';
    const key = JSON.stringify([league, date, competitionId]);
    const existing = scoreBatchInFlight.get(key);
    if (existing) return existing;

    let resolveRequest;
    let rejectRequest;
    const promise = new Promise((resolve, reject) => {
      resolveRequest = resolve;
      rejectRequest = reject;
    });
    scoreBatchInFlight.set(key, promise);
    scoreBatchQueue.push({
      key, league, date, competitionId, promise,
      resolve: resolveRequest, reject: rejectRequest
    });
    scheduleScoreBatchFlush();
    return promise;
  }

  async function resolveLiveStream(game, options = {}) {
    try {
      const response = await fetchWithAccess('/api/stream/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ game, forceRefresh: options.forceRefresh === true })
      });
      if (response.status !== 404) {
        const payload = await response.json().catch(() => null);
        if (response.ok && payload && typeof payload === 'object') {
          if (payload.ok && Array.isArray(payload.streams) && payload.streams.length) {
            return payload;
          }
          // Only stop on game-level terminal reasons; if the server could not reach
          // the provider (for example a Cloudflare edge manifest 403), fall back to
          // direct browser CORS fetch against the addon manifest.
          const serverFallbackReasons = new Set([
            'CONFIG_REQUIRED',
            'RESOLVE_ERROR',
            'ADDON_REQUEST_FAILED',
            'CATALOGS_UNAVAILABLE',
            'CATALOG_FETCH_FAILED',
            'STREAM_LOOKUP_FAILED'
          ]);
          if (payload.reason && !serverFallbackReasons.has(payload.reason)) {
            return payload;
          }
          const browserResult = await resolveBrowserLiveStream(game, options);
          if (browserResult && browserResult.ok) return browserResult;
          if (browserResult && browserResult.reason && browserResult.reason !== 'BROWSER_PROVIDER_FETCH_FAILED') {
            return browserResult;
          }
          return payload;
        }
      }
    } catch (_) {}
    return resolveBrowserLiveStream(game, options);
  }

  async function resolveGameRecap(game, options = {}) {
    const response = await fetchWithAccess('/api/stream/recap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ game, forceRefresh: options.forceRefresh === true })
    });
    let payload;
    try { payload = await response.json(); } catch (_) {
      throw new Error(`The recap service returned HTTP ${response.status}.`);
    }
    if (!response.ok) throw new Error(payload.message || `Recap service error ${response.status}`);
    return payload;
  }

  let browserAddonManifestCache = null;
  let browserAddonManifestUrlCache = '';
  let browserAddonManifestFetchedAt = 0;

  async function getBrowserAddonContext(forceRefresh = false) {
    const cacheFresh = browserAddonManifestCache &&
      Date.now() - browserAddonManifestFetchedAt < 5 * 60 * 1000;
    if (!forceRefresh && cacheFresh) {
      return {
        manifestUrl: browserAddonManifestUrlCache,
        manifest: browserAddonManifestCache,
        base: browserAddonBase(browserAddonManifestUrlCache)
      };
    }

    const configResponse = await fetchWithAccess('/api/streams/browser-config', {
      method: 'GET',
      headers: { 'Accept': 'application/json' },
      cache: 'no-store'
    });
    let config;
    try { config = await configResponse.json(); }
    catch (_) { throw new Error('Could not read the Sports Streams browser configuration.'); }
    if (!configResponse.ok || !config || !config.ok || !config.manifestUrl) {
      throw new Error(config && (config.error || config.message) || 'Sports Streams is not configured.');
    }

    const manifestUrl = String(config.manifestUrl).trim().replace(/^(['"])(.*)\1$/, '$2').trim();
    let response;
    try {
      response = await fetch(manifestUrl, {
        method: 'GET',
        mode: 'cors',
        credentials: 'omit',
        cache: forceRefresh ? 'no-store' : 'default',
        headers: { 'Accept': 'application/json' }
      });
    } catch (error) {
      const detail = error && error.name === 'TypeError'
        ? 'The browser could not reach the Sports Streams manifest directly (network or CORS blocked).'
        : String(error && error.message || error);
      throw new Error('Sports Streams browser manifest request failed: ' + detail);
    }
    if (!response.ok) {
      throw new Error('Sports Streams browser manifest request failed (HTTP ' + response.status + ').');
    }

    const manifest = await response.json();
    if (!manifest || typeof manifest !== 'object' || !Array.isArray(manifest.resources) ||
        !Array.isArray(manifest.catalogs)) {
      throw new Error('Highfly returned an invalid Stremio manifest.');
    }

    browserAddonManifestUrlCache = manifestUrl;
    browserAddonManifestCache = manifest;
    browserAddonManifestFetchedAt = Date.now();
    return { manifestUrl, manifest, base: browserAddonBase(manifestUrl) };
  }

  function browserAddonBase(manifestUrl) {
    const parsed = new URL(manifestUrl);
    const basePath = parsed.pathname.replace(/\/manifest\.json$/i, '').replace(/\/$/, '');
    return { origin: parsed.origin, basePath };
  }

  function browserAddonResourceUrl(base, resource, type, id, params = {}) {
    const path = [base.basePath, resource, encodeURIComponent(type || 'sport'),
      encodeURIComponent(id)].filter(Boolean).join('/');
    const url = new URL(path + '.json', base.origin);
    for (const [key, value] of Object.entries(params || {})) {
      if (value !== undefined && value !== null && String(value) !== '') {
        url.searchParams.set(key, String(value));
      }
    }
    return url.toString();
  }

  async function fetchBrowserAddonJson(url) {
    let response;
    try {
      response = await fetch(url, {
        method: 'GET',
        mode: 'cors',
        credentials: 'omit',
        cache: 'no-store',
        headers: { 'Accept': 'application/json' }
      });
    } catch (error) {
      const detail = error && error.name === 'TypeError'
        ? 'The browser could not read Highfly directly. Its CORS policy may differ for this site.'
        : String(error && error.message || error);
      throw new Error('Direct Sports Streams request failed: ' + detail);
    }
    if (!response.ok) {
      throw new Error('Sports Streams browser request failed (HTTP ' + response.status + ').');
    }
    try { return await response.json(); }
    catch (_) { throw new Error('Highfly returned a response that was not valid JSON.'); }
  }

  async function processBrowserProviderPayload(path, body) {
    const response = await fetchWithAccess(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(body || {})
    });
    let payload;
    try { payload = await response.json(); }
    catch (_) { throw new Error('The stream processor returned HTTP ' + response.status + '.'); }
    if (!response.ok) throw new Error(payload.error || payload.message || 'The stream processor failed.');
    return payload;
  }

  function browserNormalizeText(value) {
    return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
  }

  function browserTeamAliases(team) {
    const values = [team && team.fullName, team && team.name, team && team.abbr];
    const aliases = new Set();
    for (const value of values) {
      const normalized = browserNormalizeText(value);
      if (!normalized) continue;
      aliases.add(normalized);
      const words = normalized.split(' ').filter(Boolean);
      if (words.length > 1 && words[words.length - 1].length >= 3) aliases.add(words[words.length - 1]);
    }
    return [...aliases].sort((a, b) => b.length - a.length);
  }

  function browserCandidateText(meta) {
    const values = [meta && meta.id, meta && meta.name, meta && meta.title,
      meta && meta.description, meta && meta.releaseInfo, meta && meta.year,
      meta && meta.slug, meta && meta.eventName, meta && meta.sport];
    for (const key of ['genres', 'videos', 'streams']) {
      if (!Array.isArray(meta && meta[key])) continue;
      for (const item of meta[key]) {
        if (!item) continue;
        if (typeof item === 'string') values.push(item);
        else values.push(item.title, item.name, item.id, item.url, item.hlsUrl, item.streamUrl);
      }
    }
    return browserNormalizeText(values.filter(Boolean).join(' '));
  }

  function browserHasAlias(text, alias) {
    return alias.length <= 4
      ? text.split(' ').includes(alias)
      : (' ' + text + ' ').includes(' ' + alias + ' ');
  }

  function browserGameMatches(meta, game) {
    const text = browserCandidateText(meta);
    const isRedZone = String(game && game.catalogSearch || '') === 'NFL RedZone' || String(game && game.id || '') === 'nfl-redzone';
    if (isRedZone) return text.includes('redzone') || text.includes('red zone');
    const away = browserTeamAliases(game.away || {});
    const home = browserTeamAliases(game.home || {});
    return away.some((alias) => browserHasAlias(text, alias)) &&
      home.some((alias) => browserHasAlias(text, alias));
  }

  function browserSportCatalogId(league) {
    return ({
      NBA: 'sports_basketball', CBB: 'sports_basketball',
      NFL: 'sports_american_football', CFB: 'sports_american_football',
      MLB: 'sports_baseball', SOCCER: 'sports_football', UFC: 'sports_fight'
    })[String(league || '').toUpperCase()] || '';
  }

  async function fetchBrowserCatalogRaw(context, catalog, skip = 0, search = '') {
    const url = browserAddonResourceUrl(
      context.base, 'catalog', catalog.type || 'sport', catalog.id,
      { skip, search }
    );
    return fetchBrowserAddonJson(url);
  }

  async function resolveBrowserLiveStream(game, options = {}) {
    const normalizedGame = game && typeof game === 'object' ? game : {};
    const league = String(normalizedGame.league || '').toUpperCase();
    if (normalizedGame.state === 'post') {
      return { ok: false, reason: 'GAME_FINISHED', message: 'This game has finished.' };
    }
    try {
      const context = await getBrowserAddonContext(options.forceRefresh === true);
      const allSportsCatalogs = context.manifest.catalogs.filter((item) =>
        item && item.id && (item.type || 'sport') === 'sport'
      );
      if (!allSportsCatalogs.length) {
        return { ok: false, reason: 'CATALOG_MISSING', message: 'The addon has no sports catalogs.' };
      }

      const live = allSportsCatalogs.find((item) => item.id === 'sports_live');
      const today = allSportsCatalogs.find((item) => item.id === 'sports_today');
      const sportId = browserSportCatalogId(league);
      const sport = allSportsCatalogs.find((item) => item.id === sportId);
      const preferred = (normalizedGame.state === 'in'
        ? [live, sport, today] : [today, sport, live])
        .filter((item, index, rows) => item && rows.findIndex((other) =>
          other && other.id === item.id && (other.type || 'sport') === (item.type || 'sport')) === index);
      const isRedZone = String(normalizedGame.catalogSearch || '') === 'NFL RedZone' || String(normalizedGame.id || '') === 'nfl-redzone';
      const catalogs = isRedZone
        ? allSportsCatalogs
        : (preferred.length ? preferred.slice(0, 2) : allSportsCatalogs.slice(0, 2));

      const candidateMap = new Map();
      const addMatches = (catalog, payload) => {
        const metas = Array.isArray(payload && payload.metas) ? payload.metas
          : Array.isArray(payload && payload.items) ? payload.items
          : Array.isArray(payload && payload.results) ? payload.results : [];
        for (const meta of metas) {
          if (!meta || !meta.id || !browserGameMatches(meta, normalizedGame)) continue;
          const key = String(catalog.type || 'sport') + ':' + String(catalog.id) + ':' + String(meta.id);
          if (!candidateMap.has(key)) candidateMap.set(key, { catalog, meta });
        }
      };

      const primary = await Promise.allSettled(catalogs.map(async (catalog) => ({
        catalog, payload: await fetchBrowserCatalogRaw(context, catalog)
      })));
      for (const result of primary) {
        if (result.status === 'fulfilled') addMatches(result.value.catalog, result.value.payload);
      }

      if (!candidateMap.size) {
        const terms = isRedZone ? ['NFL RedZone', 'RedZone'] : [
          normalizedGame.away && (normalizedGame.away.fullName || normalizedGame.away.name),
          normalizedGame.home && (normalizedGame.home.fullName || normalizedGame.home.name)
        ].filter((item) => String(item || '').trim().length >= 4);
        for (const term of terms.slice(0, 2)) {
          const searched = await Promise.allSettled(catalogs.map(async (catalog) => ({
            catalog, payload: await fetchBrowserCatalogRaw(context, catalog, 0, term)
          })));
          for (const result of searched) {
            if (result.status === 'fulfilled') addMatches(result.value.catalog, result.value.payload);
          }
          if (candidateMap.size) break;
        }
      }

      const candidates = [...candidateMap.values()].slice(0, 3);
      if (!candidates.length) {
        return {
          ok: false,
          reason: 'NO_EVENT_MATCH',
          message: 'Stremio returned catalogs, but no event matched this matchup.'
        };
      }

      for (const candidate of candidates) {
        const payload = await fetchBrowserAddonJson(browserAddonResourceUrl(
          context.base, 'stream', candidate.catalog.type || 'sport', candidate.meta.id
        ));
        const result = await processBrowserProviderPayload('/api/streams/browser/process-streams', {
          catalog: candidate.catalog, metaId: candidate.meta.id, payload
        });
        if (result && result.ok && Array.isArray(result.streams) && result.streams.length) {
          return {
            ok: true,
            provider: 'Sports Streams',
            title: String(candidate.meta.name || candidate.meta.title || 'Live event').slice(0, 160),
            eventId: String(candidate.meta.id),
            streams: result.streams
          };
        }
      }
      return {
        ok: false,
        reason: 'NO_STREAMS',
        message: 'The matching catalog event did not return a compatible playable stream.'
      };
    } catch (error) {
      return {
        ok: false,
        reason: 'BROWSER_PROVIDER_FETCH_FAILED',
        message: String(error && error.message || 'Could not contact Highfly from this browser.')
      };
    }
  }

  async function callStreamApi(path, body) {
    const response = await fetchWithAccess(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    let payload;
    try { payload = await response.json(); }
    catch (_) { throw new Error(`The Sports Streams service returned HTTP ${response.status}.`); }
    if (!response.ok) throw new Error(payload.message || payload.error || `Sports Streams error ${response.status}`);
    return payload;
  }

  function openStreamWindow(payload) {
    if (typeof window.__openNuvioStreamOverlay === 'function') {
      return Promise.resolve(window.__openNuvioStreamOverlay(payload || {}));
    }

    const id = (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
    localStorage.setItem(STREAM_KEY_PREFIX + id, JSON.stringify(payload || {}));
    const url = `/stream-player.html?session=${encodeURIComponent(id)}`;
    const mobile = matchMedia('(max-width: 760px)').matches ||
      /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

    if (mobile) {
      window.location.assign(url);
      return Promise.resolve({ ok: true, mode: 'same-tab' });
    }

    const popup = window.open(url, 'glass-scores-stream', 'popup,width=1100,height=720,resizable=yes');
    if (!popup) {
      // A provider lookup may finish after the browser's popup-activation window.
      // Fall back to a full-page player rather than failing the Watch action.
      window.location.assign(url);
      return Promise.resolve({ ok: true, mode: 'same-tab' });
    }
    try { popup.opener = null; } catch (_) {}
    return Promise.resolve({ ok: true, mode: 'window' });
  }

  const widget = {
    fetchScores: (dateStr, soccerCompetitionId) => callApi('scores:fetch', [dateStr, soccerCompetitionId]),
    fetchCalendarMonth: (year, month, leagues, soccerCompetitionId) => callApi('calendar:fetch-month', [year, month, leagues, soccerCompetitionId]),
    fetchLeagueScores: (league, dateStr, competitionId, knownGameIds) => fetchLeagueScoresBatched(league, dateStr, competitionId),
    // Pages Function isolate memory is temporary, so a broad rolling warm-up is not durable.
    // Dates are cached on demand at the edge instead of launching a 17-day job per visitor.
    warmScoreboardRange: async () => ({ ok: true, scheduled: 0, disabled: true }),
    fetchStandings: (league, forceRefresh, competitionId) => callApi('standings:fetch', [league, forceRefresh === true, competitionId]),
    fetchMotorsportsF1: (forceRefresh, season) => callApi('motorsports:f1:fetch', [forceRefresh === true, Number(season) || undefined]),
    fetchWinProbability: (league, eventId) => callApi('winprobability:fetch', [league, eventId]),
    fetchSummary: (league, eventId, competitionId) => callApi('summary:fetch', [league, eventId, competitionId]),
    fetchSoccerMatch: (game, forceRefresh = false) => callApi('soccer:match:fetch', [game, forceRefresh]),
    fetchRoster: (league, teamId) => callApi('roster:fetch', [league, teamId]),
    fetchPlayer: (league, athleteId) => callApi('player:fetch', [league, athleteId]),
    searchPlayers: (query, league) => callApi('player:search', [query, league]),
    searchGames: (query) => callApi('game:search', [query]),
    searchTeams: (query) => callApi('team:search', [query]),
    fetchTeamDirectory: (league, competitionId) => callApi('teams:directory', [league, competitionId]),
    searchTeamSchedule: (league, teamId, query, competitionId) => callApi('team:schedule', [league, teamId, query, competitionId]),
    fetchTeamCenter: (league, teamId, competitionId) => callApi('team:center:fetch', [league, teamId, competitionId]),
    openExternal: (rawUrl) => {
      try {
        const url = new URL(String(rawUrl || ''), location.href);
        if (url.protocol !== 'https:') return Promise.resolve({ ok: false });
        const opened = window.open(url.toString(), '_blank', 'noopener,noreferrer');
        return Promise.resolve({ ok: !!opened });
      } catch (_) {
        return Promise.resolve({ ok: false });
      }
    },
    resolveLiveStream,
    resolveGameRecap,
    fetchStreamCatalogs: async (forceRefresh = false) => {
      try {
        const payload = await callStreamApi('/api/streams/catalogs' + (forceRefresh ? '?force=1' : ''));
        if (payload && payload.ok) return payload;
      } catch (_) {}
      try {
        const context = await getBrowserAddonContext(forceRefresh === true);
        return await processBrowserProviderPayload('/api/streams/browser/process-manifest', { manifest: context.manifest });
      } catch (error) {
        return { ok: false, reason: 'BROWSER_PROVIDER_FETCH_FAILED', message: String(error && error.message || error) };
      }
    },
    fetchStreamCatalog: async (catalogId, catalogType, skip = 0, search = '') => {
      try {
        const payload = await callStreamApi('/api/streams/catalog', { catalogId, catalogType, skip, search });
        if (payload && payload.ok) return payload;
      } catch (_) {}
      try {
        const context = await getBrowserAddonContext(false);
        const catalog = context.manifest.catalogs.find((item) => String(item && item.id || '') === String(catalogId || '') && String(item && item.type || 'sport') === String(catalogType || 'sport'));
        if (!catalog) return { ok: false, reason: 'CATALOG_NOT_FOUND', message: 'That catalog is not present in the addon manifest.' };
        const payload = await fetchBrowserCatalogRaw(context, catalog, skip, search);
        return await processBrowserProviderPayload('/api/streams/browser/process-catalog', { catalog, skip, payload });
      } catch (error) {
        return { ok: false, reason: 'BROWSER_PROVIDER_FETCH_FAILED', message: String(error && error.message || error) };
      }
    },
    resolveCatalogStreams: async (catalogId, catalogType, metaId) => {
      try {
        const payload = await callStreamApi('/api/streams/resolve', { catalogId, catalogType, metaId });
        if (payload && payload.ok) return payload;
      } catch (_) {}
      try {
        const context = await getBrowserAddonContext(false);
        const catalog = context.manifest.catalogs.find((item) => String(item && item.id || '') === String(catalogId || '') && String(item && item.type || 'sport') === String(catalogType || 'sport'));
        if (!catalog) return { ok: false, reason: 'CATALOG_NOT_FOUND', message: 'That catalog is not present in the addon manifest.' };
        const payload = await fetchBrowserAddonJson(browserAddonResourceUrl(context.base, 'stream', catalog.type || 'sport', metaId));
        return await processBrowserProviderPayload('/api/streams/browser/process-streams', { catalog, metaId, payload });
      } catch (error) {
        return { ok: false, reason: 'BROWSER_PROVIDER_FETCH_FAILED', message: String(error && error.message || error) };
      }
    },
    openStreamWindow,
    onStreamPlayerClosed: (callback) => {
      if (typeof callback !== 'function') return;
      window.addEventListener('message', (event) => {
        if (event.origin === location.origin && event.data?.type === 'glass-scores-player-closed') callback(event.data.payload);
      });
    },
    getState: async () => ({ pinned: false, glassMode: 'css', settings: readSettings() }),
    saveSettings: async (patch) => writeSettings(patch),
    setPinned: async () => false,
    setFullscreen: async (value) => {
      try {
        if (value === false && document.fullscreenElement) await document.exitFullscreen();
        else if (value !== false && !document.fullscreenElement) await document.documentElement.requestFullscreen();
        return !!document.fullscreenElement;
      } catch (_) { return !!document.fullscreenElement; }
    },
    getFullscreenState: async () => !!document.fullscreenElement,
    onFullscreenChanged: (callback) => {
      if (typeof callback !== 'function') return;
      document.addEventListener('fullscreenchange', () => callback(!!document.fullscreenElement));
    },
    minimize: () => {},
    close: () => {
      if (history.length > 1) history.back();
    }
  };

  window.widget = Object.assign(window.widget || {}, widget);
})();
