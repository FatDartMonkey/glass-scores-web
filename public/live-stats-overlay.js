'use strict';

(() => {
  const U = window.GlassSportsAdvancedUtils || null;
  const stage = document.querySelector('.video-stage');
  const headerControls = document.querySelector('#playerHeader .controls');
  const video = document.getElementById('playerVideo');
  if (!stage || !headerControls || !video) return;

  const isMiniEmbed = new URLSearchParams(location.search).get('mini') === '1';
  if (isMiniEmbed) return;

  let currentGame = null;
  let activeTab = 'box';
  let refreshTimer = null;
  let lastData = { summary: null, winprob: null, standings: null };
  let isOpen = false;
  let liveLagTimer = null;

  function readSpoilerFree() {
    try {
      const p = JSON.parse(localStorage.getItem('glass-streams-prefs-v1') || '{}');
      return !!(p && p.sports && p.sports.spoilerFree);
    } catch (_) {
      return false;
    }
  }

  async function apiCall(channel, args) {
    const res = await fetch('/api/call', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ channel, args })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data && data.ok === false && data.error) throw new Error(data.error);
    return data && Object.prototype.hasOwnProperty.call(data, 'result') ? data.result : data;
  }

  // Stats toggle button in player header
  const statsBtn = document.createElement('button');
  statsBtn.id = 'liveStatsBtn';
  statsBtn.type = 'button';
  statsBtn.className = 'nav-pill-btn';
  statsBtn.title = 'Live Stats Overlay (B)';
  statsBtn.setAttribute('aria-label', 'Toggle live statistics overlay');
  statsBtn.setAttribute('aria-pressed', 'false');
  statsBtn.hidden = true;
  statsBtn.innerHTML = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h16M7 16v-5M12 16V7M17 16v-3"/></svg><span class="hide-sm">Stats</span>';
  const techBtn = document.getElementById('techInfoBtn');
  if (techBtn) headerControls.insertBefore(statsBtn, techBtn);
  else headerControls.appendChild(statsBtn);

  // Instant replay -15s button (only shown when seekable range allows)
  const returnLiveBtn = document.createElement('button');
  returnLiveBtn.id = 'gsReturnLiveBtn';
  returnLiveBtn.type = 'button';
  returnLiveBtn.className = 'gs-return-live-btn';
  returnLiveBtn.textContent = 'Return to Live';
  returnLiveBtn.hidden = true;
  stage.appendChild(returnLiveBtn);

  returnLiveBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    try {
      const seekable = video.seekable;
      if (seekable && seekable.length > 0) {
        const edge = seekable.end(seekable.length - 1);
        video.currentTime = Math.max(0, edge - 1);
      }
      video.play().catch(() => {});
    } catch (_) {}
    returnLiveBtn.hidden = true;
  });

  // Live Statistics slide-out overlay inside .video-stage (works in fullscreen!)
  const panel = document.createElement('aside');
  panel.id = 'gsLiveStatsOverlay';
  panel.className = 'gs-live-stats';
  panel.setAttribute('aria-label', 'Live game statistics');
  panel.hidden = true;

  const head = document.createElement('div');
  head.className = 'gs-ls-head';
  const headTitle = document.createElement('strong');
  headTitle.textContent = 'Live Stats';
  const headActions = document.createElement('div');
  headActions.style.display = 'flex';
  headActions.style.gap = '6px';
  headActions.style.alignItems = 'center';
  const refreshBtn = document.createElement('button');
  refreshBtn.type = 'button';
  refreshBtn.className = 'gs-ls-refresh';
  refreshBtn.textContent = '↻ Refresh';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'gs-ls-close';
  closeBtn.setAttribute('aria-label', 'Close live stats');
  closeBtn.textContent = '×';
  headActions.append(refreshBtn, closeBtn);
  head.append(headTitle, headActions);

  const scorebar = document.createElement('div');
  scorebar.className = 'gs-ls-scorebar';

  const tabs = document.createElement('div');
  tabs.className = 'gs-ls-tabs';
  tabs.setAttribute('role', 'tablist');
  const tabDefs = [
    ['box', 'Box Score'],
    ['pbp', 'Play-by-Play'],
    ['prob', 'Win Prob'],
    ['standings', 'Standings']
  ];
  const tabBtns = new Map();
  for (const [key, label] of tabDefs) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'gs-ls-tab' + (key === activeTab ? ' is-active' : '');
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', String(key === activeTab));
    b.textContent = label;
    b.addEventListener('click', () => {
      activeTab = key;
      for (const [k, btn] of tabBtns.entries()) {
        btn.classList.toggle('is-active', k === activeTab);
        btn.setAttribute('aria-selected', String(k === activeTab));
      }
      renderTab();
    });
    tabBtns.set(key, b);
    tabs.appendChild(b);
  }

  const body = document.createElement('div');
  body.className = 'gs-ls-body';
  panel.append(head, scorebar, tabs, body);
  stage.appendChild(panel);

  function renderScorebar() {
    scorebar.replaceChildren();
    if (!currentGame) return;
    const sp = readSpoilerFree();
    const mask = (v) => (U ? U.maskScoreValue(v, sp) : (sp ? '••' : String(v ?? '')));
    const sum = lastData.summary;
    const away = (sum && sum.away) || currentGame.away || {};
    const home = (sum && sum.home) || currentGame.home || {};
    const statusText = (sum && (sum.shortDetail || sum.status)) || currentGame.shortDetail || currentGame.status || '';
    const isLive = String((sum && sum.state) || currentGame.state || '').toLowerCase() === 'in';

    const makeTeam = (t, isHome) => {
      const d = document.createElement('div');
      d.className = 'gs-ls-team' + (isHome ? ' is-home' : '');
      const img = document.createElement('img');
      if (t.logo) img.src = t.logo;
      else img.hidden = true;
      img.alt = '';
      const name = document.createElement('strong');
      name.textContent = t.abbr || t.name || t.fullName || 'TBD';
      const sc = document.createElement('span');
      sc.className = 'gs-ls-score';
      sc.textContent = t.score != null && t.score !== '' ? mask(t.score) : '';
      if (isHome) d.append(sc, name, img);
      else d.append(img, name, sc);
      return d;
    };

    const clock = document.createElement('div');
    clock.className = 'gs-ls-clock' + (isLive ? ' is-live' : '');
    clock.textContent = statusText || (isLive ? 'LIVE' : currentGame.league || '');
    scorebar.append(makeTeam(away, false), clock, makeTeam(home, true));
  }

  function renderBoxTab() {
    const sum = lastData.summary;
    if (!sum) {
      const p = document.createElement('p');
      p.className = 'gs-ls-empty';
      p.textContent = 'Box score data is unavailable for this event right now.';
      body.appendChild(p);
      return;
    }

    const teamStats = Array.isArray(sum.teamStats) ? sum.teamStats : (sum.comparison || []);
    if (Array.isArray(teamStats) && teamStats.length) {
      const sec = document.createElement('section');
      const h = document.createElement('h3');
      h.className = 'gs-ls-section-title';
      h.textContent = 'Team Stats';
      sec.appendChild(h);
      teamStats.slice(0, 14).forEach((row) => {
        const div = document.createElement('div');
        div.className = 'gs-ls-stat-row';
        const away = document.createElement('span');
        away.className = 'away';
        away.textContent = String(row.away ?? row.awayValue ?? '—');
        const label = document.createElement('span');
        label.className = 'label';
        label.textContent = String(row.label || row.name || '');
        const home = document.createElement('span');
        home.className = 'home';
        home.textContent = String(row.home ?? row.homeValue ?? '—');
        div.append(away, label, home);
        sec.appendChild(div);
      });
      body.appendChild(sec);
    }

    const boxTeams = Array.isArray(sum.boxScore) ? sum.boxScore : (Array.isArray(sum.players) ? sum.players : []);
    if (boxTeams.length) {
      for (const team of boxTeams) {
        const athletes = Array.isArray(team.players) ? team.players : (Array.isArray(team.athletes) ? team.athletes : []);
        const labels = Array.isArray(team.labels) ? team.labels.slice(0, 5) : [];
        if (!athletes.length) continue;
        const sec = document.createElement('section');
        const h = document.createElement('h3');
        h.className = 'gs-ls-section-title';
        h.textContent = String(team.teamName || team.name || team.abbr || 'Players');
        sec.appendChild(h);
        const tbl = document.createElement('table');
        tbl.className = 'gs-ls-table';
        const thead = document.createElement('thead');
        const htr = document.createElement('tr');
        const pth = document.createElement('th');
        pth.textContent = 'Player';
        htr.appendChild(pth);
        labels.forEach((l) => {
          const th = document.createElement('th');
          th.textContent = String(l);
          htr.appendChild(th);
        });
        thead.appendChild(htr);
        const tbody = document.createElement('tbody');
        athletes.slice(0, 10).forEach((p) => {
          const tr = document.createElement('tr');
          const nameTd = document.createElement('td');
          nameTd.textContent = String(p.name || p.shortName || 'Player');
          tr.appendChild(nameTd);
          const stats = Array.isArray(p.stats) ? p.stats : [];
          labels.forEach((_, idx) => {
            const td = document.createElement('td');
            td.textContent = String(stats[idx] ?? '—');
            tr.appendChild(td);
          });
          tbody.appendChild(tr);
        });
        tbl.append(thead, tbody);
        sec.appendChild(tbl);
        body.appendChild(sec);
      }
    }

    if (!body.children.length) {
      const p = document.createElement('p');
      p.className = 'gs-ls-empty';
      p.textContent = 'Live stats will appear once the game is underway.';
      body.appendChild(p);
    }
  }

  function renderPbpTab() {
    const sum = lastData.summary;
    const plays = sum && Array.isArray(sum.plays) ? sum.plays : [];
    if (!plays.length) {
      const p = document.createElement('p');
      p.className = 'gs-ls-empty';
      p.textContent = 'Play-by-play is not available for this matchup yet.';
      body.appendChild(p);
      return;
    }
    const sp = readSpoilerFree();
    const recent = plays.slice(-30).reverse();
    for (const pl of recent) {
      const row = document.createElement('div');
      row.className = 'gs-ls-play';
      const meta = document.createElement('div');
      meta.className = 'gs-ls-play-meta';
      const left = document.createElement('span');
      left.textContent = [pl.period ? `P${pl.period}` : '', pl.clock || ''].filter(Boolean).join(' · ') || 'Update';
      const right = document.createElement('span');
      if (!sp && (pl.awayScore != null || pl.homeScore != null)) {
        right.textContent = `${pl.awayScore ?? ''} – ${pl.homeScore ?? ''}`;
      }
      meta.append(left, right);
      const text = document.createElement('div');
      text.textContent = sp ? 'Play hidden (Spoiler-Free Mode active)' : String(pl.text || pl.description || '');
      row.append(meta, text);
      body.appendChild(row);
    }
  }

  function renderProbTab() {
    const wp = U ? U.parseWinProbabilitySeries(lastData.winprob) : { points: [], latestHomePct: null };
    if (!wp.points.length) {
      const p = document.createElement('p');
      p.className = 'gs-ls-empty';
      p.textContent = 'Live win probability data is not published for this event yet.';
      body.appendChild(p);
      return;
    }
    const wrap = document.createElement('div');
    wrap.className = 'gs-ls-winprob-wrap';
    const summary = document.createElement('div');
    summary.className = 'gs-ls-winprob-summary';
    const awayName = (currentGame.away && (currentGame.away.abbr || currentGame.away.name)) || 'Away';
    const homeName = (currentGame.home && (currentGame.home.abbr || currentGame.home.name)) || 'Home';
    const sp = readSpoilerFree();
    const s1 = document.createElement('span');
    s1.textContent = sp ? `${awayName}: ••%` : `${awayName}: ${(100 - wp.latestHomePct).toFixed(1)}%`;
    const s2 = document.createElement('span');
    s2.textContent = sp ? `${homeName}: ••%` : `${homeName}: ${wp.latestHomePct.toFixed(1)}%`;
    summary.append(s1, s2);
    wrap.appendChild(summary);

    if (!sp) {
      const ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('viewBox', '0 0 320 120');
      svg.setAttribute('class', 'gs-ls-winprob-svg');
      const mid = document.createElementNS(ns, 'line');
      mid.setAttribute('x1', '0'); mid.setAttribute('x2', '320');
      mid.setAttribute('y1', '60'); mid.setAttribute('y2', '60');
      mid.setAttribute('stroke', 'rgba(255,255,255,0.18)');
      mid.setAttribute('stroke-dasharray', '4 4');
      svg.appendChild(mid);

      const d = wp.points.map((pt, i) => {
        const x = wp.points.length === 1 ? 160 : (i / (wp.points.length - 1)) * 316 + 2;
        const y = 114 - (pt.homePct / 100) * 108;
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      }).join(' ');
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', d);
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', '#7cd6ff');
      path.setAttribute('stroke-width', '2.5');
      svg.appendChild(path);
      wrap.appendChild(svg);
    }

    const note = document.createElement('p');
    note.className = 'gs-ls-empty';
    note.textContent = `Line tracks ${homeName} win probability from ESPN live feed.`;
    wrap.appendChild(note);
    body.appendChild(wrap);
  }

  function renderStandingsTab() {
    const st = lastData.standings;
    const groups = st && Array.isArray(st.groups) ? st.groups : [];
    if (!groups.length) {
      const p = document.createElement('p');
      p.className = 'gs-ls-empty';
      p.textContent = 'Standings are unavailable for this league right now.';
      body.appendChild(p);
      return;
    }
    const activeIds = new Set([
      currentGame.away && String(currentGame.away.id || ''),
      currentGame.home && String(currentGame.home.id || '')
    ].filter(Boolean));
    for (const grp of groups.slice(0, 4)) {
      const sec = document.createElement('section');
      const h = document.createElement('h3');
      h.className = 'gs-ls-section-title';
      h.textContent = String(grp.name || 'Standings');
      sec.appendChild(h);
      const tbl = document.createElement('table');
      tbl.className = 'gs-ls-table';
      const tbody = document.createElement('tbody');
      (grp.rows || []).slice(0, 12).forEach((r, idx) => {
        const tr = document.createElement('tr');
        if (activeIds.has(String(r.id || ''))) tr.style.background = 'rgba(124,214,255,0.14)';
        const name = document.createElement('td');
        name.textContent = `${r.rank || idx + 1}. ${r.name || r.abbr || 'Team'}`;
        const rec = document.createElement('td');
        rec.textContent = r.points != null && r.points !== '' ? `${r.points} pts` : `${r.wins || 0}-${r.losses || 0}`;
        const strk = document.createElement('td');
        strk.textContent = r.streak || r.gb || '';
        tr.append(name, rec, strk);
        tbody.appendChild(tr);
      });
      tbl.appendChild(tbody);
      sec.appendChild(tbl);
      body.appendChild(sec);
    }
  }

  function renderTab() {
    renderScorebar();
    body.replaceChildren();
    if (activeTab === 'box') renderBoxTab();
    else if (activeTab === 'pbp') renderPbpTab();
    else if (activeTab === 'prob') renderProbTab();
    else renderStandingsTab();
  }

  async function refreshData() {
    if (!currentGame || !currentGame.league || !currentGame.id) return;
    body.replaceChildren();
    const loading = document.createElement('p');
    loading.className = 'gs-ls-empty';
    loading.textContent = 'Loading live game data…';
    body.appendChild(loading);
    const league = currentGame.league;
    const eventId = currentGame.id;
    const comp = currentGame.competitionId || undefined;
    const [sumRes, wpRes, stRes] = await Promise.allSettled([
      apiCall('summary:fetch', [league, eventId, comp]),
      apiCall('winprobability:fetch', [league, eventId]),
      apiCall('standings:fetch', [league, false, comp])
    ]);
    if (sumRes.status === 'fulfilled') lastData.summary = sumRes.value;
    if (wpRes.status === 'fulfilled') lastData.winprob = wpRes.value;
    if (stRes.status === 'fulfilled') lastData.standings = stRes.value;
    renderTab();
  }

  function setOpen(next) {
    isOpen = !!next;
    panel.hidden = !isOpen;
    statsBtn.setAttribute('aria-pressed', String(isOpen));
    if (refreshTimer) { clearInterval(refreshTimer); refreshTimer = null; }
    if (isOpen && currentGame) {
      void refreshData();
      refreshTimer = setInterval(() => {
        if (isOpen && document.visibilityState === 'visible') void refreshData();
      }, 30000);
    }
  }

  statsBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setOpen(!isOpen);
  });
  closeBtn.addEventListener('click', () => setOpen(false));
  refreshBtn.addEventListener('click', () => void refreshData());
  document.addEventListener('keydown', (e) => {
    if ((e.key === 'b' || e.key === 'B') && !e.ctrlKey && !e.metaKey && !e.altKey && !statsBtn.hidden &&
        !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement && document.activeElement.tagName)) {
      e.preventDefault();
      setOpen(!isOpen);
    }
  });

  // Read game payload saved by sports-home / renderer
  function hydrateGameFromSession() {
    try {
      const sid = new URLSearchParams(location.search).get('session');
      if (!sid) return;
      const payload = JSON.parse(localStorage.getItem('glass-scores-stream-' + sid) || 'null');
      const g = payload && payload.multiViewGame;
      if (g && g.id && g.league) {
        currentGame = g;
        statsBtn.hidden = false;
        renderScorebar();
      }
    } catch (_) {}
  }

  // Monitor live-edge lag so Return to Live button appears accurately
  function startLiveEdgeMonitor() {
    if (liveLagTimer) clearInterval(liveLagTimer);
    liveLagTimer = setInterval(() => {
      if (!currentGame || String(currentGame.state || '').toLowerCase() !== 'in') {
        returnLiveBtn.hidden = true;
        return;
      }
      try {
        const seekable = video.seekable;
        if (seekable && seekable.length > 0 && Number.isFinite(video.currentTime)) {
          const edge = seekable.end(seekable.length - 1);
          const lag = edge - video.currentTime;
          returnLiveBtn.hidden = !(lag > 14);
        } else {
          returnLiveBtn.hidden = true;
        }
      } catch (_) {
        returnLiveBtn.hidden = true;
      }
    }, 1500);
  }

  hydrateGameFromSession();
  startLiveEdgeMonitor();

  window.GlassLiveStatsOverlay = {
    setGame(game) {
      currentGame = game && game.id && game.league ? game : null;
      statsBtn.hidden = !currentGame;
      if (!currentGame) setOpen(false);
    },
    toggle() { if (!statsBtn.hidden) setOpen(!isOpen); },
    open() { if (!statsBtn.hidden) setOpen(true); },
    close() { setOpen(false); }
  };
})();
