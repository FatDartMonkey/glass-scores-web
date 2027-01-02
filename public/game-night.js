'use strict';

// Game Night Mode: polls favorite teams' real schedules across leagues and shows
// a polished alert over movies or sports when a favorite team is about to play
// or has just started. Supports Switch to game (auto-saving movie progress),
// Watch in mini player, Add to MultiView, Remind me later, and Dismiss.
(function () {
  if (window.GlassGameNight) return;

  const PREFS_KEY = 'glass-preferences-v1';
  const SETTINGS_KEY = 'glass-scores-settings-v1';
  const MV_GAMES_KEY = 'scores-and-streams-multiview-games-v1';
  const MV_START_KEY = 'scores-and-streams-multiview-start-v1';
  const SNOOZE_KEY = 'gs-game-night-snoozed-v1';
  const DISMISS_KEY = 'gs-game-night-dismissed-v1';
  const AUTO_OPEN_KEY = 'gs-game-night-auto-opened-v1';
  const POLL_MS = 60_000;
  const DEFAULT_LEAGUES = ['NBA', 'NFL', 'MLB', 'CBB', 'CFB', 'SOCCER'];

  let bannerEl = null;
  let activeAlert = null;
  let pollTimer = null;
  let snoozed = readJsonObj(SNOOZE_KEY);
  let dismissed = new Set(readJsonArr(DISMISS_KEY));
  let autoOpened = new Set(readJsonArr(AUTO_OPEN_KEY));

  function readJsonObj(key) {
    try {
      const v = JSON.parse(localStorage.getItem(key) || '{}');
      return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch { return {}; }
  }

  function readJsonArr(key) {
    try {
      const v = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(v) ? v : [];
    } catch { return []; }
  }

  function writeJson(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  }

  function getPrefs() {
    const raw = readJsonObj(PREFS_KEY);
    if (window.GlassGameNightUtils || window.GameNightUtils) {
      return (window.GameNightUtils || window.GlassGameNightUtils).normalizeGameNightPrefs(raw.gameNight);
    }
    const lead = Number(raw.gameNight?.leadMinutes);
    return {
      enabled: typeof raw.gameNight?.enabled === 'boolean' ? raw.gameNight.enabled : true,
      leadMinutes: [5, 10, 15, 30].includes(lead) ? lead : 15,
      autoOpenMini: Boolean(raw.gameNight?.autoOpenMini)
    };
  }

  function getFavorites() {
    const settings = readJsonObj(SETTINGS_KEY);
    const utils = window.GameNightUtils;
    if (utils && typeof utils.parseFavoriteEntries === 'function') {
      return utils.parseFavoriteEntries(settings);
    }
    return Array.isArray(settings.favorites) ? settings.favorites : [];
  }

  function todayCompact() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}${m}${day}`;
  }

  async function fetchLiveGamesForLeagues(favorites) {
    const leagues = new Set();
    for (const fav of favorites) {
      const l = String(fav.league || '').toUpperCase();
      if (l.startsWith('SOCCER')) leagues.add('SOCCER');
      else if (DEFAULT_LEAGUES.includes(l)) leagues.add(l);
    }
    const targetLeagues = leagues.size ? [...leagues] : DEFAULT_LEAGUES;
    const date = todayCompact();
    const reqs = targetLeagues.slice(0, 8).map((league) => ({ league, date }));
    try {
      const res = await fetch('/api/scores/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ requests: reqs })
      });
      if (!res.ok) return [];
      const payload = await res.json().catch(() => null);
      if (!payload || !Array.isArray(payload.results)) return [];
      const games = [];
      for (const entry of payload.results) {
        const list = entry?.result?.games || entry?.result?.events || [];
        if (Array.isArray(list)) {
          for (const g of list) {
            if (g && g.id) games.push({ ...g, league: g.league || entry.league });
          }
        }
      }
      return games;
    } catch {
      return [];
    }
  }

  function saveMovieProgressIfPlaying() {
    const cinemaFrame = document.getElementById('cinemaFrame');
    if (cinemaFrame && cinemaFrame.contentWindow) {
      try {
        cinemaFrame.contentWindow.postMessage({ type: 'gs-save-progress-now' }, location.origin);
      } catch {}
    }
    window.dispatchEvent(new CustomEvent('glass-save-movie-progress'));
  }

  async function resolveStreamForGame(game) {
    if (window.widget && typeof window.widget.resolveLiveStream === 'function') {
      return window.widget.resolveLiveStream(game, { forceRefresh: false });
    }
    const res = await fetch('/api/stream/resolve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ game, forceRefresh: false })
    });
    return res.json().catch(() => null);
  }

  function saveGameToMultiview(game, setAsStart = false) {
    const list = readJsonArr(MV_GAMES_KEY);
    const idKey = `${String(game.league || '').toUpperCase()}:${String(game.id)}`;
    const next = list.filter((g) => `${String(g?.league || '').toUpperCase()}:${String(g?.id || '')}` !== idKey);
    next.unshift(game);
    writeJson(MV_GAMES_KEY, next.slice(0, 240));
    if (setAsStart) writeJson(MV_START_KEY, game);
  }

  async function openGameInMini(game) {
    saveMovieProgressIfPlaying();
    const resolved = await resolveStreamForGame(game).catch(() => null);
    const title = `${game.away?.name || game.away?.abbr || 'Away'} at ${game.home?.name || game.home?.abbr || 'Home'}`;
    if (!resolved || !resolved.ok || !Array.isArray(resolved.streams) || !resolved.streams.length) {
      // Navigate to Sports Hub if stream isn't ready yet so user sees the matchup.
      location.assign('/#sports');
      return false;
    }
    const payload = {
      title,
      league: game.league,
      streams: resolved.streams,
      multiViewGame: game,
      autoplayMutedFallback: true
    };
    if (window.GlassMiniPlayer) {
      const st = window.GlassMiniPlayer.getState();
      if (st.open && st.primary && !st.secondary) {
        window.GlassMiniPlayer.openSecondary({ title, kind: 'sports', isLive: true, game, streamPayload: payload });
      } else {
        window.GlassMiniPlayer.openPrimary({ title, kind: 'sports', isLive: true, game, streamPayload: payload });
      }
      return true;
    }
    return false;
  }

  function ensureBanner() {
    if (bannerEl) return bannerEl;
    bannerEl = document.createElement('aside');
    bannerEl.id = 'gsGameNightBanner';
    bannerEl.className = 'gs-gn-banner';
    bannerEl.setAttribute('role', 'status');
    bannerEl.setAttribute('aria-live', 'polite');
    bannerEl.hidden = true;
    document.body.append(bannerEl);
    return bannerEl;
  }

  function hideBanner() {
    activeAlert = null;
    if (bannerEl) bannerEl.hidden = true;
  }

  function renderAlert(alert) {
    activeAlert = alert;
    const el = ensureBanner();
    const g = alert.game;
    const away = g.away || {};
    const home = g.home || {};
    const awayName = away.fullName || away.name || away.abbr || 'Away';
    const homeName = home.fullName || home.name || home.abbr || 'Home';
    const awayLogo = away.logo ? `<img src="${away.logo.replace(/"/g, '&quot;')}" alt="">` : '';
    const homeLogo = home.logo ? `<img src="${home.logo.replace(/"/g, '&quot;')}" alt="">` : '';
    const metaParts = [g.league || '', g.broadcast || '', g.shortDetail || ''].filter(Boolean);

    el.innerHTML = `
      <div class="gs-gn-head">
        <span class="gs-gn-eyebrow ${alert.isLive ? 'is-live' : ''}">Game Night · ${alert.countdown}</span>
        <button type="button" class="gs-gn-dismiss-x" data-gn="dismiss" aria-label="Dismiss game alert">×</button>
      </div>
      <div class="gs-gn-matchup">
        <div class="gs-gn-team">${awayLogo}<strong>${escapeHtml(awayName)}</strong></div>
        <span class="gs-gn-vs">@</span>
        <div class="gs-gn-team">${homeLogo}<strong>${escapeHtml(homeName)}</strong></div>
      </div>
      ${metaParts.length ? `<p class="gs-gn-meta">${escapeHtml(metaParts.join(' · '))}</p>` : ''}
      <div class="gs-gn-actions">
        <button type="button" class="gs-gn-btn is-primary" data-gn="switch">Switch to game</button>
        <button type="button" class="gs-gn-btn" data-gn="mini">Watch in mini player</button>
        <button type="button" class="gs-gn-btn" data-gn="multiview">Add to MultiView</button>
      </div>
      <div class="gs-gn-footer">
        <button type="button" class="gs-gn-link" data-gn="snooze">Remind me later (5m)</button>
        <button type="button" class="gs-gn-link" data-gn="dismiss">Dismiss</button>
      </div>
    `;

    el.querySelectorAll('[data-gn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.gn;
        if (action === 'dismiss') {
          dismissed.add(alert.key);
          writeJson(DISMISS_KEY, [...dismissed].slice(-120));
          hideBanner();
        } else if (action === 'snooze') {
          snoozed[alert.key] = Date.now() + 5 * 60 * 1000;
          writeJson(SNOOZE_KEY, snoozed);
          hideBanner();
        } else if (action === 'switch') {
          saveMovieProgressIfPlaying();
          dismissed.add(alert.key);
          writeJson(DISMISS_KEY, [...dismissed].slice(-120));
          hideBanner();
          if (location.pathname.includes('movies')) {
            writeJson('gs-pending-game-switch-v1', g);
            location.assign('/#sports');
          } else {
            window.dispatchEvent(new CustomEvent('glass-open-sport-game', { detail: g }));
          }
        } else if (action === 'mini') {
          dismissed.add(alert.key);
          writeJson(DISMISS_KEY, [...dismissed].slice(-120));
          hideBanner();
          void openGameInMini(g);
        } else if (action === 'multiview') {
          saveGameToMultiview(g, true);
          hideBanner();
          const mvFrame = document.getElementById('multiViewInAppFrame');
          const mvWrap = document.getElementById('multiViewInApp');
          if (mvWrap && mvFrame) {
            mvWrap.hidden = false;
            mvFrame.src = '/multiview.html';
          } else {
            location.assign('/multiview.html');
          }
        }
      });
    });

    el.hidden = false;
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  async function checkNow() {
    const prefs = getPrefs();
    if (!prefs.enabled) {
      hideBanner();
      return;
    }
    const utils = window.GameNightUtils;
    if (!utils) return;
    const favorites = getFavorites();
    if (!favorites.length) return;

    const games = await fetchLiveGamesForLeagues(favorites);
    if (!games.length) return;

    const alerts = utils.evaluateGameNightAlerts(games, favorites, {
      now: Date.now(),
      leadMinutes: prefs.leadMinutes,
      snoozed,
      dismissed
    });

    if (!alerts.length) return;
    const top = alerts[0];

    if (prefs.autoOpenMini && top.autoOpenEligible && !autoOpened.has(top.key)) {
      autoOpened.add(top.key);
      writeJson(AUTO_OPEN_KEY, [...autoOpened].slice(-120));
      const opened = await openGameInMini(top.game);
      if (opened) return;
    }

    if (!activeAlert || activeAlert.key !== top.key) {
      renderAlert(top);
    }
  }

  function start() {
    if (pollTimer) return;
    setTimeout(() => void checkNow(), 4000);
    pollTimer = window.setInterval(() => {
      if (!document.hidden) void checkNow();
    }, POLL_MS);
  }

  window.addEventListener('glass-preferences-updated', () => void checkNow());
  window.addEventListener('storage', (e) => {
    if (e.key === SETTINGS_KEY || e.key === PREFS_KEY) void checkNow();
  });

  window.GlassGameNight = {
    checkNow,
    getPrefs,
    showAlert: renderAlert,
    dismissAll: hideBanner
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
