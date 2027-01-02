'use strict';
(() => {
  const byId = id => document.getElementById(id);
  if (!byId('scoresPanel') || !window.widget || !window.GlassFormat) return;

  const MY_LIST_KEY = 'glass-sports-mylist-v1';
  const LEAGUES = ['NBA', 'NFL', 'CFB', 'CBB', 'MLB', 'SOCCER', 'UFC'];
  const LABELS = {
    NBA: 'NBA',
    NFL: 'NFL',
    CFB: 'College Football',
    CBB: 'College Basketball',
    MLB: 'MLB',
    SOCCER: 'Soccer',
    UFC: 'MMA'
  };

  function readMyList() {
    try {
      const parsed = JSON.parse(localStorage.getItem(MY_LIST_KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }
  function saveMyList(list) {
    try { localStorage.setItem(MY_LIST_KEY, JSON.stringify(list.slice(0, 60))); } catch (_) {}
  }

  const iconSvg = (pathD, fillOnly = false) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', pathD);
    if (fillOnly) {
      path.setAttribute('fill', 'currentColor');
      path.setAttribute('stroke', 'none');
    }
    svg.append(path);
    return svg;
  };

  const home = document.createElement('section');
  home.id = 'sportsCinema';
  home.setAttribute('aria-label', 'Sports home');
  home.innerHTML = `
    <header>
      <strong class="sc-brand" aria-label="Glass Streams">GLASS <span>STREAMS</span></strong>
      <nav aria-label="Sports navigation">
        <button type="button" id="scNavHome" aria-current="page">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10 12 3l9 7v10H15v-7H9v7H3Z"/></svg>
          <span>Home</span>
        </button>
        <button type="button" id="scNavSearch">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
          <span>Search</span>
        </button>
        <button type="button" id="scNavList">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4Z"/></svg>
          <span>My list</span>
        </button>
        <a href="/movies.html" id="scNavMovies">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 4 5 9m9-5-3 5m9-5-3 5"/></svg>
          <span>Movies</span>
        </a>
      </nav>
      <button type="button" id="sportMulti">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h5m5 0h8M3 17h9m5 0h4"/><circle cx="10.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/></svg>
        <span>MultiView</span>
        <span class="sc-dot" id="scLiveDot"></span>
      </button>
    </header>

    <div id="sportHomeView">
      <div class="sc-hero" id="sportHeroWrap">
        <div class="sc-field"></div>
        <div id="sportHero"></div>
        <div id="sportDots" aria-label="Featured matchup selection"></div>
      </div>
      <div id="sportAlert" class="sc-alert" hidden role="alert"></div>
      <div class="sc-toolbar">
        <nav id="sportFilters" aria-label="Filter leagues"></nav>
        <div class="sc-datebar" aria-label="Choose game date">
          <button type="button" id="scPrevDay" aria-label="Previous day">‹</button>
          <span class="sc-date-label" id="scDateLabel">Today</span>
          <button type="button" id="scNextDay" aria-label="Next day">›</button>
        </div>
      </div>
      <div id="sportRows"></div>
      <button type="button" class="sc-footer-link" id="sportMore">Standings &amp; full schedules &nbsp;›</button>
    </div>

    <section id="sportBrowse" hidden>
      <h1 id="sportBrowseTitle">Search</h1>
      <input id="sportQuery" type="search" autocomplete="off" placeholder="Search teams, games, or leagues" aria-label="Search teams and games" maxlength="100">
      <div id="sportTeamResults" hidden></div>
      <p id="sportBrowseMsg" role="status"></p>
      <div id="sportResults"></div>
    </section>
  `;
  document.body.append(home);

  const detailDialog = document.createElement('dialog');
  detailDialog.id = 'sportDetailDialog';
  detailDialog.className = 'nuvio-dialog';
  detailDialog.setAttribute('aria-labelledby', 'sportDetailTitle');
  detailDialog.innerHTML = `
    <button type="button" class="nuvio-dialog-close" id="sportDetailClose" aria-label="Close match details">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
    </button>
    <div class="nuvio-match-art" id="sportDetailArt"></div>
    <div class="nuvio-match-body">
      <div class="nuvio-match-kicker" id="sportDetailKicker"></div>
      <h2 id="sportDetailTitle"></h2>
      <div class="nuvio-match-score" id="sportDetailScore" hidden></div>
      <p class="nuvio-match-desc" id="sportDetailDesc"></p>
      <div class="nuvio-match-actions" id="sportDetailActions"></div>
      <section class="nuvio-source-panel" id="sportSourcePanel" hidden>
        <h3>Choose a source</h3>
        <p class="nuvio-source-status" id="sportSourceStatus" role="status" aria-live="polite"></p>
        <div class="nuvio-sources-list" id="sportSourcesList"></div>
      </section>
    </div>`;
  document.body.append(detailDialog);

  const cinemaDialog = document.createElement('dialog');
  cinemaDialog.id = 'sportCinemaPlayer';
  cinemaDialog.className = 'nuvio-player-dialog';
  cinemaDialog.setAttribute('aria-label', 'Live stream player');
  const cinemaFrame = document.createElement('iframe');
  cinemaFrame.id = 'sportCinemaFrame';
  cinemaFrame.title = 'Glass Streams Live Player';
  cinemaFrame.allow = 'autoplay; fullscreen; picture-in-picture; encrypted-media';
  cinemaFrame.allowFullscreen = true;
  cinemaDialog.append(cinemaFrame);
  document.body.append(cinemaDialog);

  function closeCinemaPlayer() {
    cinemaFrame.src = 'about:blank';
    if (cinemaDialog.open) cinemaDialog.close();
  }
  function openCinemaPlayer(payload) {
    const id = (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
    try { localStorage.setItem('glass-scores-stream-' + id, JSON.stringify(payload || {})); } catch (_) {}
    cinemaFrame.src = '/stream-player.html?session=' + encodeURIComponent(id);
    if (!cinemaDialog.open) cinemaDialog.showModal();
    return Promise.resolve({ ok: true, mode: 'nuvio-overlay' });
  }
  window.__openNuvioStreamOverlay = openCinemaPlayer;
  window.addEventListener('message', (event) => {
    if (event.origin === location.origin && event.data && event.data.type === 'glass-scores-nuvio-player-close') {
      closeCinemaPlayer();
    }
  });
  cinemaDialog.addEventListener('close', () => {
    cinemaFrame.src = 'about:blank';
  });

  byId('sportDetailClose').onclick = () => detailDialog.close();
  detailDialog.addEventListener('click', (event) => {
    if (event.target === detailDialog) detailDialog.close();
  });
  let detailLoadSeq = 0;
  detailDialog.addEventListener('close', () => { ++detailLoadSeq; });

  // Style the Box Score header with the shared Nuvio GLASS SCORES brand mark
  const statsTitle = document.querySelector('#statsDrawer .overlay-header .overlay-title');
  if (statsTitle) {
    statsTitle.innerHTML = '<span class="nuvio-header-brand">GLASS <span>STREAMS</span></span>';
  }
  const closeStatsBtn = byId('closeStatsBtn');
  if (closeStatsBtn) closeStatsBtn.textContent = '‹ Sports';

  // Ensure the Standings overlay has a matching floating Nuvio header
  const standingsPanel = byId('standingsPanel');
  if (standingsPanel && !standingsPanel.querySelector('.nuvio-standings-header')) {
    const standingsHeader = document.createElement('div');
    standingsHeader.className = 'nuvio-standings-header';
    standingsHeader.innerHTML = `
      <button type="button" class="back-btn" id="closeNuvioStandingsBtn">‹ Sports</button>
      <span class="overlay-title"><span class="nuvio-header-brand">GLASS <span>STREAMS</span></span></span>
      <span class="nuvio-header-right"></span>
    `;
    standingsPanel.prepend(standingsHeader);
    byId('closeNuvioStandingsBtn').onclick = () => {
      document.body.classList.remove('nuvio-standings-open');
    };
  }
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && document.body.classList.contains('nuvio-standings-open')) {
      document.body.classList.remove('nuvio-standings-open');
    }
  });

  const teamName = t => (t && (t.fullName || t.name || t.abbr)) || '';
  const el = (tag, str, cls) => {
    const n = document.createElement(tag);
    if (str != null) n.textContent = str;
    if (cls) n.className = cls;
    return n;
  };
  function btn(label, fn, cls, icon) {
    const b = document.createElement('button');
    b.type = 'button';
    if (cls) b.className = cls;
    if (icon) b.append(icon);
    if (label) b.append(document.createTextNode(label));
    b.onclick = fn;
    return b;
  }

  let view = 'home'; // 'home' | 'search' | 'list'
  let selected = '';
  let games = [];
  let myList = readMyList();
  let index = 0;
  let loading = false;
  let lastError = '';
  let errorCode = '';
  let dayOffset = 0;

  const gameId = g => String(g.league || '') + '-' + String(g.id || '');
  const inMyList = g => myList.some(item => gameId(item) === gameId(g));
  function toggleMyList(g) {
    const id = gameId(g);
    if (inMyList(g)) {
      myList = myList.filter(item => gameId(item) !== id);
    } else {
      myList = [g, ...myList.filter(item => gameId(item) !== id)];
    }
    saveMyList(myList);
    render();
  }

  const visible = () => games.filter(g => !selected || selected === g.league);
  function selectedDateObj() {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + dayOffset);
    return d;
  }
  function formatDateLabel() {
    if (dayOffset === 0) return 'Today';
    if (dayOffset === -1) return 'Yesterday';
    if (dayOffset === 1) return 'Tomorrow';
    return selectedDateObj().toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  }

  function show() {
    home.hidden = false;
    document.body.classList.remove('nuvio-standings-open');
    home.scrollTo(0, 0);
    setView(view);
    load();
  }
  function setView(next) {
    view = next;
    byId('sportHomeView').hidden = next !== 'home';
    byId('sportBrowse').hidden = next === 'home';
    byId('scNavHome').setAttribute('aria-current', next === 'home' ? 'page' : 'false');
    byId('scNavSearch').setAttribute('aria-current', next === 'search' ? 'page' : 'false');
    byId('scNavList').setAttribute('aria-current', next === 'list' ? 'page' : 'false');
    if (next !== 'home') {
      byId('sportBrowseTitle').textContent = next === 'search' ? 'Search' : 'My list';
      byId('sportQuery').hidden = next !== 'search';
      if (next === 'search') byId('sportQuery').focus();
    }
    render();
  }

  byId('scNavHome').onclick = () => { setView('home'); home.scrollTo(0, 0); };
  byId('scNavSearch').onclick = () => { setView('search'); home.scrollTo(0, 0); };
  byId('scNavList').onclick = () => { setView('list'); home.scrollTo(0, 0); };
  byId('sportMore').onclick = () => {
    document.querySelector('.app-rail [data-home-view="standings"]')?.click();
    document.body.classList.add('nuvio-standings-open');
    if (standingsPanel) standingsPanel.scrollTop = 0;
  };
  byId('sportMulti').onclick = () => { byId('multiViewBtn')?.click(); };
  byId('scPrevDay').onclick = () => { dayOffset--; index = 0; load(); };
  byId('scNextDay').onclick = () => { dayOffset++; index = 0; load(); };
  byId('sportQuery').addEventListener('input', () => {
    renderBrowse();
    scheduleTeamSearch();
  });

  function openClassicGameDetails(g) {
    if (detailDialog.open) detailDialog.close();
    const drawer = byId('statsDrawer');
    if (drawer) {
      drawer.style.setProperty('--away-color', color(g.away, '#275a99'));
      drawer.style.setProperty('--home-color', color(g.home, '#a13e2f'));
      drawer.scrollTop = 0;
    }
    if (typeof window.__openStatsDrawer === 'function') {
      window.__openStatsDrawer(g);
    } else {
      document.querySelector('.league-sidebar [data-tab="' + g.league + '"]')?.click();
      const tile = [...document.querySelectorAll('#list .card')].find(c => c.__glassScoresGameId === String(g.id));
      if (tile) tile.click();
    }
  }

  function logo(t) {
    const fallback = el('b', (t && (t.abbr || teamName(t).slice(0, 3))) || '?');
    const url = t && (t.logo || t.logoUrl || t.logoDark || t.logoLight);
    if (!url) return fallback;
    const img = document.createElement('img');
    img.alt = '';
    img.loading = 'lazy';
    img.onerror = () => img.replaceWith(fallback);
    img.src = url;
    return img;
  }
  function status(g) {
    if (g.state === 'post') return 'Final';
    const start = new Date(g.date || g.startTime);
    if (g.state === 'in') return g.shortDetail || g.displayClock || 'Live';
    return isNaN(start) ? g.shortDetail || 'Scheduled' : start.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  function color(t, fallback) {
    const hex = String((t && (t.color || t.primaryColor)) || '').replace('#', '');
    return /^[a-f0-9]{6}$/i.test(hex) && !/^(0{6}|f{6})$/i.test(hex) ? '#' + hex : fallback;
  }

  async function resolveGameSources(g, isRecap, autoPlayFirst = false) {
    const seq = ++detailLoadSeq;
    const panel = byId('sportSourcePanel');
    const statusEl = byId('sportSourceStatus');
    const listEl = byId('sportSourcesList');
    panel.hidden = false;
    statusEl.className = 'nuvio-source-status';
    statusEl.textContent = isRecap ? 'Checking for game recaps…' : 'Searching for live streams…';
    listEl.replaceChildren();
    panel.scrollIntoView({ block: 'nearest' });
    const launchStream = (streamList, idx) => {
      openCinemaPlayer({
        title: `${teamName(g.away)} vs ${teamName(g.home)}`,
        gameId: String(g.id),
        league: g.league,
        streams: streamList,
        selectedIndex: idx,
        multiViewGame: g,
        multiViewGames: games
      });
    };
    try {
      const result = isRecap && typeof window.widget.resolveGameRecap === 'function'
        ? await window.widget.resolveGameRecap(g, { forceRefresh: false })
        : await window.widget.resolveLiveStream(g, { forceRefresh: false });
      if (seq !== detailLoadSeq) return;
      const streamList = Array.isArray(result && result.streams) ? result.streams : [];
      if (!result || !result.ok || !streamList.length) {
        statusEl.className = 'nuvio-source-status error';
        statusEl.textContent = (result && (result.message || result.error)) || 'No compatible streams found for this matchup yet.';
        return;
      }
      if (autoPlayFirst) {
        panel.hidden = true;
        // Leave selectedIndex unset so autoplay uses the highest resolution.
        launchStream(streamList);
      }
      statusEl.textContent = `${streamList.length} source${streamList.length === 1 ? '' : 's'} available · Select one to play`;
      streamList.forEach((stream, idx) => {
        const rowBtn = document.createElement('button');
        rowBtn.type = 'button';
        rowBtn.className = 'nuvio-source-btn';
        rowBtn.append(
          el('strong', stream.resolution || 'HD'),
          el('small', stream.name || stream.title || `Stream ${idx + 1}`),
          iconSvg('M7 5v14l11-7z', true)
        );
        rowBtn.onclick = () => launchStream(streamList, idx);
        listEl.append(rowBtn);
      });
    } catch (error) {
      if (seq !== detailLoadSeq) return;
      panel.hidden = false;
      statusEl.className = 'nuvio-source-status error';
      statusEl.textContent = String((error && error.message) || 'Could not load streams.');
    }
  }

  function openGame(g, autoWatch) {
    const isFinished = g.state === 'post';
    const isLive = g.state === 'in';
    const art = byId('sportDetailArt');
    art.style.setProperty('--visitor', color(g.away, '#3365ae'));
    art.style.setProperty('--host', color(g.home, '#b55236'));
    art.replaceChildren(logo(g.away), el('i', 'VS'), logo(g.home));

    const kicker = byId('sportDetailKicker');
    kicker.replaceChildren();
    if (isLive) kicker.append(el('span', '', 'dot'));
    kicker.append(el('span', `${LABELS[g.league] || g.league} · ${status(g)}`));

    byId('sportDetailTitle').textContent = `${teamName(g.away)} vs ${teamName(g.home)}`;

    const scoreEl = byId('sportDetailScore');
    if (g.state !== 'pre' && g.away.score != null && g.home.score != null) {
      scoreEl.textContent = `${g.away.abbr || teamName(g.away)} ${g.away.score} – ${g.home.score} ${g.home.abbr || teamName(g.home)}`;
      scoreEl.hidden = false;
    } else {
      scoreEl.hidden = true;
    }

    const metaBits = [g.venue, g.broadcast].filter(Boolean);
    byId('sportDetailDesc').textContent = metaBits.length
      ? metaBits.join(' · ')
      : isLive
        ? 'Stream live right inside the Nuvio cinema player, or inspect the box score.'
        : isFinished
          ? 'This matchup is final. Check for recap streams or open the box score.'
          : 'Streams appear closer to tipoff or kickoff.';

    const syncActions = () => {
      const saved = inMyList(g);
      byId('sportDetailActions').replaceChildren(
        btn(isFinished ? 'Check recaps' : 'Watch now', () => resolveGameSources(g, isFinished, true), 'primary', iconSvg('M6 4v16l14-8z', true)),
        btn(saved ? 'In my list' : 'My list', () => { toggleMyList(g); syncActions(); }, '', iconSvg(saved ? 'm4 12 5 5L20 6' : 'M5 12h14M12 5v14')),
        btn('Box score', () => openClassicGameDetails(g))
      );
    };
    syncActions();

    byId('sportSourcePanel').hidden = true;
    byId('sportSourcesList').replaceChildren();
    if (!detailDialog.open) detailDialog.showModal();
    detailDialog.scrollTop = 0;

    if (autoWatch) resolveGameSources(g, isFinished, true);
  }

  function renderHero() {
    const items = visible().slice(0, 6);
    const heroWrap = byId('sportHeroWrap');
    const area = byId('sportHero');
    const dots = byId('sportDots');
    const alertEl = byId('sportAlert');
    dots.replaceChildren();

    if (lastError) {
      alertEl.hidden = false;
      alertEl.replaceChildren(el('span', lastError), btn('Retry', () => load()));
    } else {
      alertEl.hidden = true;
    }

    const g = items[index] || items[0];
    const copy = el('div', '', 'sc-feature');
    if (!g) {
      heroWrap.style.setProperty('--visitor', '#1d4e89');
      heroWrap.style.setProperty('--host', '#5d2f44');
      const title = selected ? (LABELS[selected] || selected) : 'Live sports';
      const subtitle = loading
        ? 'Loading today’s matchups…'
        : lastError
          ? 'Scores could not be loaded until the issue below is resolved.'
          : `No games scheduled for ${formatDateLabel()}.`;
      const actions = el('div', '', 'sc-actions');
      actions.append(btn(lastError ? 'Retry' : 'Previous day', () => {
        if (lastError) load();
        else { dayOffset--; index = 0; load(); }
      }, 'primary'));
      if (!lastError) {
        actions.append(btn('Next day', () => { dayOffset++; index = 0; load(); }));
      }
      copy.append(
        el('h1', title),
        el('div', formatDateLabel(), 'sc-facts'),
        el('p', subtitle),
        actions
      );
      area.replaceChildren(copy);
      return;
    }

    heroWrap.style.setProperty('--visitor', color(g.away, '#275a99'));
    heroWrap.style.setProperty('--host', color(g.home, '#a13e2f'));

    const art = el('div', '', 'sc-match-art');
    art.append(logo(g.away), el('i', 'VS'), logo(g.home));

    const facts = el('div', '', 'sc-facts');
    if (g.state === 'in') facts.append(el('span', 'LIVE', 'sc-live-tag'));
    facts.append(el('span', LABELS[g.league] || g.league));
    facts.append(el('span', status(g)));
    if (g.state !== 'pre' && g.away.score != null && g.home.score != null) {
      facts.append(el('span', `${g.away.abbr || ''} ${g.away.score} – ${g.home.score} ${g.home.abbr || ''}`.trim()));
    }

    const descBits = [g.venue, g.broadcast].filter(Boolean);
    const saved = inMyList(g);
    const actions = el('div', '', 'sc-actions');
    actions.append(
      btn(g.state === 'in' ? 'Watch live' : g.state === 'post' ? 'Check recaps' : 'Watch', () => openGame(g, true), 'primary', iconSvg('M6 4v16l14-8z', true)),
      btn(saved ? 'In my list' : 'My list', () => toggleMyList(g), '', iconSvg(saved ? 'm4 12 5 5L20 6' : 'M5 12h14M12 5v14')),
      btn('Details', () => openGame(g, false))
    );

    copy.append(
      el('h1', `${teamName(g.away)} vs ${teamName(g.home)}`),
      facts,
      el('p', descBits.length ? descBits.join(' · ') : `${LABELS[g.league] || g.league} matchup · ${formatDateLabel()}`),
      actions
    );
    area.replaceChildren(art, copy);

    items.forEach((item, i) => {
      const d = btn('', () => { index = i; renderHero(); });
      d.setAttribute('aria-label', `${teamName(item.away)} vs ${teamName(item.home)}`);
      d.setAttribute('aria-pressed', String(g === item));
      dots.append(d);
    });
  }

  function card(g) {
    const b = btn('', () => openGame(g, false), 'sc-card');
    const cover = el('span', '', 'sc-cover');
    cover.style.setProperty('--away', color(g.away, '#275a99'));
    cover.style.setProperty('--home', color(g.home, '#a13e2f'));

    const top = el('span', '', 'sc-cover-top');
    top.append(el('span', LABELS[g.league] || g.league), el('span', g.broadcast || ''));

    const teams = el('span', '', 'sc-cover-teams');
    const awayRow = el('span', '', 'sc-cover-team');
    awayRow.append(logo(g.away), el('b', g.away.abbr || teamName(g.away).slice(0, 4)));
    const mid = g.state !== 'pre' && g.away.score != null && g.home.score != null
      ? el('span', `${g.away.score} – ${g.home.score}`, 'sc-cover-score')
      : el('span', 'VS', 'sc-cover-vs');
    const homeRow = el('span', '', 'sc-cover-team');
    homeRow.append(logo(g.home), el('b', g.home.abbr || teamName(g.home).slice(0, 4)));
    teams.append(awayRow, mid, homeRow);

    const badge = el('span', status(g), 'sc-cover-status' + (g.state === 'in' ? ' live' : ''));
    cover.append(top, teams, badge);

    b.append(
      cover,
      el('strong', `${teamName(g.away)} vs ${teamName(g.home)}`),
      el('small', `${LABELS[g.league] || g.league} · ${status(g)}`)
    );
    return b;
  }

  const teamScheduleCache = new Map();
  let teamSearchSeq = 0;
  let teamSearchTimer = 0;

  function fetchTeamSchedule(team) {
    const key = [team.league, team.competitionId || '', team.id].join(':');
    const cached = teamScheduleCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.promise;
    const promise = window.widget.searchTeamSchedule(team.league, team.id, '', team.competitionId)
      .then(res => {
        if (!res || !res.ok) throw Error('Schedule unavailable');
        return Array.isArray(res.results) ? res.results : [];
      })
      .catch(err => {
        teamScheduleCache.delete(key);
        throw err;
      });
    teamScheduleCache.set(key, { promise, expiresAt: Date.now() + 2 * 60 * 1000 });
    return promise;
  }

  function pickTeamNextGame(schedule) {
    if (!Array.isArray(schedule) || !schedule.length) return null;
    const live = schedule.find(g => g && g.state === 'in');
    if (live) return live;
    const cutoff = Date.now() - 3 * 60 * 60 * 1000;
    const upcoming = schedule
      .filter(g => {
        if (!g || g.state !== 'pre') return false;
        const ts = Date.parse(g.date || '');
        return !Number.isFinite(ts) || ts >= cutoff;
      })
      .sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0));
    return upcoming[0] || null;
  }

  function findLoadedTeamNextGame(team) {
    const id = String(team.id || '');
    if (!id) return null;
    const matches = games.filter(g =>
      g && g.league === team.league &&
      (String(g.home?.id || '') === id || String(g.away?.id || '') === id)
    );
    return pickTeamNextGame(matches);
  }

  function formatNextGameLabel(g, team) {
    const isHome = String(g.home?.id || '') === String(team.id || '');
    const opp = isHome ? g.away : g.home;
    const oppLabel = (opp && (opp.abbr || opp.shortName || opp.name)) || 'TBD';
    const prefix = isHome ? 'vs ' : '@ ';
    if (g.state === 'in') {
      const clock = String(g.statusDetail || g.shortDetail || g.displayClock || 'Live').trim();
      return { live: true, text: `LIVE · ${prefix}${oppLabel}${clock ? ' · ' + clock : ''}` };
    }
    const d = g.date ? new Date(g.date) : null;
    if (!d || Number.isNaN(d.getTime())) {
      return { live: false, text: `Next: Scheduled ${prefix}${oppLabel}` };
    }
    const now = new Date();
    const tom = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    let when;
    if (d.toDateString() === now.toDateString()) when = 'Today';
    else if (d.toDateString() === tom.toDateString()) when = 'Tomorrow';
    else {
      when = d.toLocaleDateString([], {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' })
      });
    }
    const rawDetail = String(g.statusDetail || g.shortDetail || '');
    const isTbd = /\b(?:tbd|tba|postponed|ppd|cancel)/i.test(rawDetail);
    const timeStr = isTbd
      ? rawDetail
      : d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return { live: false, text: `Next: ${when}${timeStr ? ' · ' + timeStr : ''} ${prefix}${oppLabel}` };
  }

  function scheduleTeamSearch() {
    clearTimeout(teamSearchTimer);
    const wrap = byId('sportTeamResults');
    if (view !== 'search') {
      if (wrap) { wrap.hidden = true; wrap.replaceChildren(); }
      return;
    }
    const q = byId('sportQuery').value.trim();
    if (q.length < 2) {
      ++teamSearchSeq;
      if (wrap) { wrap.hidden = true; wrap.replaceChildren(); }
      return;
    }
    const seq = ++teamSearchSeq;
    teamSearchTimer = setTimeout(async () => {
      if (seq !== teamSearchSeq || view !== 'search') return;
      if (typeof window.widget.searchTeams !== 'function') return;
      try {
        const res = await window.widget.searchTeams(q);
        if (seq !== teamSearchSeq || view !== 'search') return;
        const list = res && res.ok && Array.isArray(res.results) ? res.results : [];
        const seen = new Set();
        const unique = list.filter(t => {
          const k = t && t.id ? `${t.league}:${t.id}` : '';
          if (!k || seen.has(k)) return false;
          seen.add(k);
          return true;
        }).slice(0, 6);
        if (!unique.length) {
          wrap.hidden = true;
          wrap.replaceChildren();
          return;
        }
        const heading = el('h2', 'Teams & next game', 'sc-team-heading');
        const grid = el('div', '', 'sc-team-grid');
        wrap.replaceChildren(heading, grid);
        wrap.hidden = false;

        unique.forEach((team) => {
          const item = el('button', '', 'sc-team-card');
          item.type = 'button';
          item.disabled = true;
          const logoWrap = el('span', '', 'sc-team-logo');
          logoWrap.append(logo(team));
          const meta = el('span', '', 'sc-team-meta');
          meta.append(
            el('strong', team.name || team.fullName || 'Team'),
            el('small', [LABELS[team.league] || team.league, team.abbr].filter(Boolean).join(' · '))
          );
          const nextLine = el('span', 'Finding next game…', 'sc-team-next is-muted');
          meta.append(nextLine);
          item.append(logoWrap, meta);
          grid.append(item);

          const applyGame = (g, emptyText = '') => {
            if (!item.isConnected || seq !== teamSearchSeq) return;
            nextLine.classList.remove('is-live', 'is-muted');
            if (!g) {
              nextLine.classList.add('is-muted');
              nextLine.textContent = emptyText || 'No upcoming game scheduled';
              item.disabled = true;
              item.onclick = null;
              return;
            }
            const formatted = formatNextGameLabel(g, team);
            nextLine.textContent = formatted.text;
            if (formatted.live) nextLine.classList.add('is-live');
            item.disabled = false;
            item.onclick = () => openGame({ ...g, league: g.league || team.league }, false);
          };

          const localNext = findLoadedTeamNextGame(team);
          if (localNext) applyGame(localNext);
          fetchTeamSchedule(team)
            .then(schedule => {
              const next = pickTeamNextGame(schedule);
              if (next) applyGame(next);
              else if (!localNext) applyGame(null, 'No upcoming game scheduled');
            })
            .catch(() => {
              if (!localNext) applyGame(null, 'Schedule unavailable');
            });
        });
        const msg = byId('sportBrowseMsg');
        if (msg && msg.textContent.startsWith('No games matching')) {
          msg.textContent = '';
        }
      } catch {
        if (seq === teamSearchSeq && wrap) {
          wrap.hidden = true;
          wrap.replaceChildren();
        }
      }
    }, 220);
  }

  function renderBrowse() {
    const msg = byId('sportBrowseMsg');
    const grid = byId('sportResults');
    const teamWrap = byId('sportTeamResults');
    grid.replaceChildren();
    if (view === 'list') {
      if (teamWrap) { teamWrap.hidden = true; teamWrap.replaceChildren(); }
      if (!myList.length) {
        msg.textContent = 'Your list is empty. Tap + My list on any game to save it here.';
        return;
      }
      msg.textContent = `${myList.length} saved matchup${myList.length === 1 ? '' : 's'}`;
      grid.append(...myList.map(card));
      return;
    }
    const q = byId('sportQuery').value.trim().toLowerCase();
    const matches = games.filter(g => {
      if (!q) return true;
      const hay = [teamName(g.away), teamName(g.home), g.away?.abbr, g.home?.abbr, g.league, LABELS[g.league], g.venue, g.broadcast].join(' ').toLowerCase();
      return hay.includes(q);
    });
    if (!matches.length) {
      msg.textContent = lastError || (q ? `No games matching "${q}" on ${formatDateLabel()}.` : `No games scheduled for ${formatDateLabel()}.`);
      return;
    }
    msg.textContent = q ? `${matches.length} game${matches.length === 1 ? '' : 's'} on ${formatDateLabel()}` : `${matches.length} matchups · ${formatDateLabel()}`;
    grid.append(...matches.map(card));
  }

  function render() {
    byId('scDateLabel').textContent = formatDateLabel();
    const hasLive = games.some(g => g.state === 'in');
    byId('scLiveDot').classList.toggle('live', hasLive);

    if (view !== 'home') {
      renderBrowse();
      return;
    }

    renderHero();

    const filters = byId('sportFilters');
    filters.replaceChildren();
    for (const code of ['', ...LEAGUES]) {
      const fBtn = btn(LABELS[code] || 'All sports', () => { selected = code; index = 0; render(); });
      fBtn.setAttribute('aria-pressed', String(selected === code));
      filters.append(fBtn);
    }

    const rows = byId('sportRows');
    const offsets = [...rows.querySelectorAll('.sc-track')].map(n => n.scrollLeft);
    rows.replaceChildren();
    const active = visible();
    const sections = [
      ['Live now', active.filter(g => g.state === 'in')],
      ...LEAGUES.map(l => [LABELS[l] || l, active.filter(g => g.league === l && g.state !== 'in')])
    ];
    for (const [label, list] of sections) {
      if (!list.length) continue;
      const shelf = el('section', '', 'sc-shelf');
      const head = el('div', '', 'sc-row-head');
      const arrows = el('div', '', 'sc-arrows');
      const track = el('div', '', 'sc-track');
      const prevBtn = btn('', () => track.scrollBy({ left: -track.clientWidth * 0.8, behavior: 'smooth' }), '', iconSvg('m15 5-7 7 7 7'));
      prevBtn.setAttribute('aria-label', 'Previous ' + label);
      const nextBtn = btn('', () => track.scrollBy({ left: track.clientWidth * 0.8, behavior: 'smooth' }), '', iconSvg('m9 5 7 7-7 7'));
      nextBtn.setAttribute('aria-label', 'Next ' + label);
      arrows.append(prevBtn, nextBtn);
      head.append(el('h2', label), arrows);
      track.append(...list.map(card));
      shelf.append(head, track);
      rows.append(shelf);
      track.scrollLeft = offsets[rows.children.length - 1] || 0;
    }
  }

  async function load() {
    if (loading || home.hidden || document.hidden) return;
    loading = true;
    lastError = '';
    errorCode = '';
    try {
      const date = window.GlassFormat.toEspnDate(selectedDateObj());
      const data = await Promise.allSettled(LEAGUES.map(code => window.widget.fetchLeagueScores(code, date)));
      const next = [];
      let firstErr = null;
      data.forEach((r, i) => {
        if (r.status === 'fulfilled' && r.value && Array.isArray(r.value.games)) {
          for (const g of r.value.games) {
            if (g && g.home && g.away) next.push({ ...g, league: LEAGUES[i] });
          }
        } else if (r.status === 'rejected' && !firstErr) {
          firstErr = r.reason;
        }
      });
      if (!next.length && firstErr) {
        lastError = String((firstErr && firstErr.message) || 'Could not load sports scores.');
        errorCode = (firstErr && firstErr.code) || '';
      }
      const rank = g => g.state === 'in' ? 0 : g.state === 'pre' ? 1 : 2;
      const prev = visible()[index];
      games = next.sort((a, b) => rank(a) - rank(b));
      index = prev ? Math.max(0, visible().slice(0, 6).findIndex(g => gameId(g) === gameId(prev))) : 0;
      render();
    } catch (err) {
      lastError = String((err && err.message) || 'Could not load sports scores.');
      errorCode = (err && err.code) || '';
      render();
    } finally {
      loading = false;
    }
  }

  setInterval(load, 45000);
  document.addEventListener('visibilitychange', load);
  setInterval(() => {
    const count = Math.min(visible().length, 6);
    if (window.glassOptions?.rotate === false || view !== 'home' || count < 2 || home.hidden || document.hidden || home.scrollTop > 50 ||
        home.matches(':focus-within') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    index = (index + 1) % count;
    renderHero();
  }, 12000);

  show();
})();
