'use strict';

// Pure Game Night Mode matching, lead-window alert evaluation, and preferences
// helpers. Shared by game-night.js, preferences.js, and Node unit tests.
(function () {
  const VALID_LEAD_MINUTES = [5, 10, 15, 30];
  const DEFAULT_PREFS = {
    enabled: true,
    leadMinutes: 15,
    autoOpenMini: false
  };

  function normalizeText(value) {
    return String(value || '')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function normalizeGameNightPrefs(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const lead = Number(src.leadMinutes);
    return {
      enabled: typeof src.enabled === 'boolean' ? src.enabled : DEFAULT_PREFS.enabled,
      leadMinutes: VALID_LEAD_MINUTES.includes(lead) ? lead : DEFAULT_PREFS.leadMinutes,
      autoOpenMini: Boolean(src.autoOpenMini)
    };
  }

  function parseFavoriteEntries(settings) {
    const s = settings && typeof settings === 'object' ? settings : {};
    const raw = Array.isArray(s.favorites) ? s.favorites : [];
    const out = [];
    for (const item of raw) {
      if (!item) continue;
      if (typeof item === 'string') {
        const parts = item.split(':');
        if (parts.length >= 2) {
          out.push({ league: String(parts[0]).toUpperCase(), id: parts.slice(1).join(':'), name: '', abbr: '' });
        } else {
          out.push({ league: '', id: '', name: item, abbr: '' });
        }
      } else if (typeof item === 'object') {
        out.push({
          league: String(item.league || '').toUpperCase(),
          id: String(item.id || item.teamId || ''),
          name: String(item.name || item.fullName || item.displayName || ''),
          abbr: String(item.abbr || item.abbreviation || '')
        });
      }
    }
    return out;
  }

  function teamMatchesFav(team, gameLeague, fav) {
    if (!team || !fav) return false;
    const leagueOk = !fav.league || !gameLeague ||
      fav.league === gameLeague ||
      (fav.league.startsWith('SOCCER') && gameLeague === 'SOCCER');
    if (!leagueOk) return false;
    if (fav.id && team.id && String(team.id) === fav.id) return true;
    const tName = normalizeText(team.fullName || team.name || team.shortName || '');
    const tAbbr = normalizeText(team.abbr || team.abbreviation || '');
    const fName = normalizeText(fav.name);
    const fAbbr = normalizeText(fav.abbr);
    if (fName && tName && (tName === fName || tName.includes(fName) || fName.includes(tName))) return true;
    if (fAbbr && tAbbr && fAbbr === tAbbr && fav.league) return true;
    return false;
  }

  function findMatchingFavorite(game, favorites) {
    if (!game || !Array.isArray(favorites) || !favorites.length) return null;
    const league = String(game.league || '').toUpperCase();
    for (const fav of favorites) {
      if (teamMatchesFav(game.home, league, fav) || teamMatchesFav(game.away, league, fav)) {
        return fav;
      }
    }
    return null;
  }

  function gameAlertKey(game) {
    return `${String(game?.league || '').toUpperCase()}:${String(game?.id || game?.eventId || '')}`;
  }

  function parseGameStartMs(game) {
    const raw = game && (game.date || game.startTime || game.startDate);
    if (!raw) return NaN;
    const ms = Date.parse(String(raw));
    return Number.isFinite(ms) ? ms : NaN;
  }

  function formatCountdownLabel(diffMs, state) {
    if (String(state || '').toLowerCase() === 'in') return 'LIVE NOW';
    const mins = Math.ceil(diffMs / 60000);
    if (mins <= 0) return 'Starting now';
    if (mins === 1) return 'Starts in 1 min';
    return `Starts in ${mins} min`;
  }

  function evaluateGameNightAlerts(games, favorites, opts = {}) {
    const list = Array.isArray(games) ? games : [];
    const favs = Array.isArray(favorites) ? favorites : [];
    if (!list.length || !favs.length) return [];

    const now = Number(opts.now) || Date.now();
    const leadMinutes = VALID_LEAD_MINUTES.includes(Number(opts.leadMinutes)) ? Number(opts.leadMinutes) : 15;
    const leadMs = leadMinutes * 60 * 1000;
    const snoozed = opts.snoozed && typeof opts.snoozed === 'object' ? opts.snoozed : {};
    const dismissed = opts.dismissed instanceof Set ? opts.dismissed : new Set(Array.isArray(opts.dismissed) ? opts.dismissed : []);
    const alerts = [];

    for (const game of list) {
      if (!game) continue;
      const state = String(game.state || '').toLowerCase();
      if (state === 'post' || state === 'final') continue;
      const key = gameAlertKey(game);
      if (!key || key.endsWith(':') || dismissed.has(key)) continue;
      if (Number(snoozed[key]) > now) continue;

      const fav = findMatchingFavorite(game, favs);
      if (!fav) continue;

      const startMs = parseGameStartMs(game);
      if (!Number.isFinite(startMs) && state !== 'in') continue;
      const diffMs = Number.isFinite(startMs) ? startMs - now : 0;

      const isJustLive = state === 'in' && (!Number.isFinite(startMs) || now - startMs <= 20 * 60 * 1000);
      const isUpcomingSoon = state !== 'in' && diffMs <= leadMs && diffMs >= -10 * 60 * 1000;
      if (!isJustLive && !isUpcomingSoon) continue;

      alerts.push({
        key,
        game,
        favorite: fav,
        isLive: state === 'in',
        diffMs,
        startMs: Number.isFinite(startMs) ? startMs : now,
        countdown: formatCountdownLabel(diffMs, state),
        autoOpenEligible: state === 'in' || (diffMs <= 60 * 1000 && diffMs >= -10 * 60 * 1000)
      });
    }

    alerts.sort((a, b) => Number(b.isLive) - Number(a.isLive) || a.diffMs - b.diffMs);
    return alerts;
  }

  const api = {
    VALID_LEAD_MINUTES,
    DEFAULT_PREFS,
    normalizeGameNightPrefs,
    parseFavoriteEntries,
    findMatchingFavorite,
    gameAlertKey,
    parseGameStartMs,
    formatCountdownLabel,
    evaluateGameNightAlerts
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.GameNightUtils = api;
})();
