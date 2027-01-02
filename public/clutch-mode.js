'use strict';

(() => {
  const U = window.GlassSportsAdvancedUtils || null;
  if (!U) return;

  const PREFS_KEY = 'glass-streams-prefs-v1';
  const DISMISS_KEY = 'gs-clutch-dismissed-v1';
  const POLL_MS = 45000;
  const LEAGUES = ['NBA', 'NFL', 'MLB', 'CBB', 'CFB', 'SOCCER'];

  let currentAlert = null;
  let toastEl = null;
  let lastAutoSwitchKey = '';

  function readSportsPrefs() {
    try {
      const p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
      const sp = (p && p.sports) || {};
      return {
        clutchAlerts: sp.clutchAlerts !== false,
        clutchAutoSwitch: sp.clutchAutoSwitch === true,
        spoilerFree: sp.spoilerFree === true,
        scoreboardDelaySeconds: Number(sp.scoreboardDelaySeconds) || 0
      };
    } catch (_) {
      return { clutchAlerts: true, clutchAutoSwitch: false, spoilerFree: false, scoreboardDelaySeconds: 0 };
    }
  }

  function loadDismissed() {
    try {
      const raw = JSON.parse(sessionStorage.getItem(DISMISS_KEY) || '[]');
      return new Set(Array.isArray(raw) ? raw : []);
    } catch (_) {
      return new Set();
    }
  }

  function dismissKey(key) {
    const s = loadDismissed();
    s.add(key);
    try { sessionStorage.setItem(DISMISS_KEY, JSON.stringify([...s])); } catch (_) {}
  }

  function ensureToast() {
    if (toastEl) return toastEl;
    toastEl = document.createElement('aside');
    toastEl.id = 'gsClutchToast';
    toastEl.className = 'gs-clutch-toast';
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite');
    toastEl.hidden = true;
    document.body.appendChild(toastEl);
    return toastEl;
  }

  function renderToast(entry) {
    const prefs = readSportsPrefs();
    const el = ensureToast();
    currentAlert = entry;
    el.replaceChildren();

    const g = entry.game;
    const cl = entry.clutch;
    const top = document.createElement('div');
    top.className = 'gs-clutch-top';
    const badge = document.createElement('span');
    badge.className = 'gs-clutch-badge';
    badge.textContent = `CLUTCH · ${String(g.league || '').toUpperCase()}`;
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'gs-clutch-close';
    closeBtn.setAttribute('aria-label', 'Dismiss clutch alert');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => {
      dismissKey(cl.key);
      el.hidden = true;
    });
    top.append(badge, closeBtn);

    const away = (g.away && (g.away.abbr || g.away.name || g.away.fullName)) || 'Away';
    const home = (g.home && (g.home.abbr || g.home.name || g.home.fullName)) || 'Home';
    const title = document.createElement('div');
    title.className = 'gs-clutch-title';
    title.textContent = prefs.spoilerFree
      ? `${away} @ ${home}`
      : `${away} ${g.away && g.away.score != null ? g.away.score : ''} @ ${home} ${g.home && g.home.score != null ? g.home.score : ''}`;

    const meta = document.createElement('div');
    meta.className = 'gs-clutch-meta';
    meta.textContent = prefs.spoilerFree ? 'Close game down the stretch' : `${cl.reason}${g.shortDetail ? ` · ${g.shortDetail}` : ''}`;

    const actions = document.createElement('div');
    actions.className = 'gs-clutch-actions';

    const watchBtn = document.createElement('button');
    watchBtn.type = 'button';
    watchBtn.className = 'gs-clutch-btn is-primary';
    watchBtn.textContent = 'Watch now';
    watchBtn.addEventListener('click', () => {
      dismissKey(cl.key);
      el.hidden = true;
      window.dispatchEvent(new CustomEvent('glass-open-sport-game', { detail: { game: g } }));
    });

    const miniBtn = document.createElement('button');
    miniBtn.type = 'button';
    miniBtn.className = 'gs-clutch-btn';
    miniBtn.textContent = 'Mini player';
    miniBtn.addEventListener('click', () => {
      dismissKey(cl.key);
      el.hidden = true;
      if (window.GlassMiniPlayer && typeof window.GlassMiniPlayer.openSecondary === 'function') {
        const label = `${away} vs ${home}`;
        const url = `/stream-player.html?mini=1&kind=sport&league=${encodeURIComponent(g.league || '')}&gameId=${encodeURIComponent(g.id || '')}&title=${encodeURIComponent(label)}`;
        window.GlassMiniPlayer.openSecondary({ kind: 'sport', title: label, url, live: true, game: g });
      }
    });

    const mvBtn = document.createElement('button');
    mvBtn.type = 'button';
    mvBtn.className = 'gs-clutch-btn';
    mvBtn.textContent = 'MultiView';
    mvBtn.addEventListener('click', () => {
      try { localStorage.setItem('scores-and-streams-multiview-start-v1', JSON.stringify(g)); } catch (_) {}
      dismissKey(cl.key);
      el.hidden = true;
      location.href = '/multiview.html';
    });

    actions.append(watchBtn, miniBtn, mvBtn);
    el.append(top, title, meta, actions);
    el.hidden = false;
  }

  function todayCompact() {
    const d = new Date();
    return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  }

  async function scanClutchGames() {
    const prefs = readSportsPrefs();
    if (!prefs.clutchAlerts) {
      if (toastEl) toastEl.hidden = true;
      return;
    }
    try {
      const date = todayCompact();
      const requests = LEAGUES.map((league) => ({ league, date }));
      const res = await fetch('/api/scores/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ requests })
      });
      if (!res.ok) return;
      const data = await res.json();
      const results = data && Array.isArray(data.results) ? data.results : [];
      const games = [];
      for (const entry of results) {
        const lg = entry && entry.league;
        const list = entry && entry.result && Array.isArray(entry.result.games) ? entry.result.games : [];
        for (const g of list) {
          if (g && String(g.state || '').toLowerCase() === 'in') games.push({ ...g, league: g.league || lg });
        }
      }
      const dismissed = loadDismissed();
      const clutchList = [];
      for (const g of games) {
        const cl = U.evaluateClutchGame(g);
        if (cl && !dismissed.has(cl.key)) clutchList.push({ game: g, clutch: cl });
      }
      clutchList.sort((a, b) => (b.clutch.urgency || 0) - (a.clutch.urgency || 0));
      if (!clutchList.length) {
        if (toastEl) toastEl.hidden = true;
        return;
      }
      const top = clutchList[0];
      renderToast(top);
      if (prefs.clutchAutoSwitch && top.clutch.level === 'critical' && lastAutoSwitchKey !== top.clutch.key) {
        lastAutoSwitchKey = top.clutch.key;
        window.dispatchEvent(new CustomEvent('glass-open-sport-game', { detail: { game: top.game } }));
      }
    } catch (_) {}
  }

  window.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => void scanClutchGames(), 4500);
    setInterval(() => {
      if (document.visibilityState === 'visible') void scanClutchGames();
    }, POLL_MS);
  });

  window.GlassClutchMode = {
    scan: scanClutchGames,
    showAlert: renderToast,
    getCurrent: () => currentAlert
  };
})();
