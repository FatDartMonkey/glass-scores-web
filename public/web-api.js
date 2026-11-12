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

  // GLASS_SCORES_SHARED_ACCESS_V1
  let accessFlow = null;

  async function ensureAccess() {
    if (accessFlow) return accessFlow;

    accessFlow = (async () => {
      const response = await fetch('/api/auth/session', {
        credentials: 'same-origin',
        cache: 'no-store'
      });

      let session;
      try { session = await response.json(); }
      catch (_) { throw new Error('Could not verify Glass Scores access.'); }

      if (!response.ok) {
        throw new Error(session.error || 'Could not verify Glass Scores access.');
      }

      if (!session.required || session.authenticated) return true;

      const password = window.prompt('Enter the Glass Scores access password:');

      if (password === null || !password.trim()) {
        throw new Error('Glass Scores requires an access password.');
      }

      const loginResponse = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify({ password })
      });

      let login;
      try { login = await loginResponse.json(); }
      catch (_) { throw new Error('Invalid sign-in response from Glass Scores.'); }

      if (!loginResponse.ok || !login.ok) {
        window.alert(login.error || 'Glass Scores sign-in failed.');
        throw new Error(login.error || 'Glass Scores sign-in failed.');
      }

      return true;
    })();

    try { return await accessFlow; }
    finally { accessFlow = null; }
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

    let response = await send();

    if (response.status === 401) {
      await ensureAccess();
      response = await send();
    }

    return response;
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
    const response = await fetchWithAccess('/api/stream/resolve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ game, forceRefresh: options.forceRefresh === true })
    });
    let payload;
    try { payload = await response.json(); } catch (_) {
      throw new Error(`The stream service returned HTTP ${response.status}.`);
    }
    if (!response.ok) throw new Error(payload.message || `Stream service error ${response.status}`);
    return payload;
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
    fetchStreamCatalogs: (forceRefresh = false) => callStreamApi('/api/streams/catalogs' + (forceRefresh ? '?force=1' : '')), 
    fetchStreamCatalog: (catalogId, catalogType, skip = 0, search = '') => callStreamApi('/api/streams/catalog', { catalogId, catalogType, skip, search }),
    resolveCatalogStreams: (catalogId, catalogType, metaId) => callStreamApi('/api/streams/resolve', { catalogId, catalogType, metaId }),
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
