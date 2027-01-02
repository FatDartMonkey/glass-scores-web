'use strict';
(() => {
  const byId = id => document.getElementById(id);
  if (!byId('scoresPanel') || !window.widget || !window.GlassFormat) return;

  const U = window.GlassSportsHubUtils;
  const MY_LIST_KEY = 'glass-sports-mylist-v1';
  const LEAGUES = ['NBA', 'NFL', 'CFB', 'CBB', 'MLB', 'SOCCER', 'UFC'];
  const LABELS = {
    NBA: 'NBA',
    NFL: 'NFL',
    CFB: 'College Football',
    CBB: 'College Basketball',
    MLB: 'MLB',
    SOCCER: 'Soccer',
    UFC: 'MMA',
    F1: 'Formula 1',
    BOXING: 'Boxing'
  };
  const SHORT_LABELS = {
    NBA: 'NBA',
    NFL: 'NFL',
    CFB: 'CFB',
    CBB: 'CBB',
    MLB: 'MLB',
    SOCCER: 'Soccer',
    UFC: 'MMA',
    F1: 'F1',
    BOXING: 'Boxing'
  };
  const SOCCER_COMPETITIONS = (U && U.SOCCER_COMPETITIONS) || [
    { id: 'eng.1', label: 'Premier League' },
    { id: 'esp.1', label: 'La Liga' },
    { id: 'ger.1', label: 'Bundesliga' },
    { id: 'ita.1', label: 'Serie A' },
    { id: 'fra.1', label: 'Ligue 1' },
    { id: 'usa.1', label: 'MLS' },
    { id: 'uefa.champions', label: 'Champions League' }
  ];
  const STANDINGS_LEAGUES = (U && U.STANDINGS_LEAGUES) || [
    { id: 'NBA', label: 'NBA' },
    { id: 'NFL', label: 'NFL' },
    { id: 'MLB', label: 'MLB' },
    { id: 'SOCCER', label: 'Soccer' },
    { id: 'CBB', label: 'CBB' },
    { id: 'CFB', label: 'CFB' },
    { id: 'UFC', label: 'MMA' },
    { id: 'F1', label: 'F1' },
    { id: 'BOXING', label: 'Boxing' }
  ];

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
        <button type="button" id="scNavSchedule">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M8 2v4M16 2v4M3 10h18"/></svg>
          <span>Schedule</span>
        </button>
        <button type="button" id="scNavStandings">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h16M6 16h3v4H6zM10.5 11h3v9h-3zM15 6h3v14h-3z"/></svg>
          <span>Standings</span>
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
      <div class="sc-header-actions">
        <button type="button" id="sportMulti">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h5m5 0h8M3 17h9m5 0h4"/><circle cx="10.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/></svg>
          <span class="sc-multi-label">MultiView</span>
          <span class="sc-dot" id="scLiveDot"></span>
        </button>
        <button type="button" id="sportSettingsBtn" class="sc-icon-pill" title="Sports settings & favorite teams" aria-label="Settings">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
        </button>
      </div>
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
          <button type="button" id="scTodayBtn" class="sc-today-btn" hidden>Today</button>
          <button type="button" id="scNextDay" aria-label="Next day">›</button>
        </div>
      </div>
      <div id="sportHomeContext" class="sc-home-context" hidden></div>
      <div id="sportRows"></div>
      <div class="sc-footer-actions">
        <button type="button" class="sc-footer-link" id="sportMoreSchedule">Full schedule &nbsp;›</button>
        <button type="button" class="sc-footer-link" id="sportMore">Standings &amp; rankings &nbsp;›</button>
      </div>
    </div>

    <section id="sportScheduleView" class="sc-page" hidden aria-label="Full schedule">
      <div class="sc-page-head">
        <div>
          <h1 id="scSchedTitle">Full Schedule</h1>
          <p class="sc-page-sub" id="scSchedSub">All matchups across leagues.</p>
        </div>
        <div class="sc-page-head-actions">
          <div class="sc-segmented" role="group" aria-label="Group games">
            <button type="button" id="scSchedGroupLeague" aria-pressed="true">By league</button>
            <button type="button" id="scSchedGroupTime" aria-pressed="false">By time</button>
          </div>
          <button type="button" id="scSchedRefresh" class="sc-subtle-btn" aria-label="Refresh schedule">↻ Refresh</button>
        </div>
      </div>
      <div class="sc-day-strip-wrap">
        <button type="button" id="scSchedPrevDay" class="sc-strip-arrow" aria-label="Previous day">‹</button>
        <div id="scSchedDayStrip" class="sc-day-strip" role="tablist" aria-label="Choose date"></div>
        <button type="button" id="scSchedNextDay" class="sc-strip-arrow" aria-label="Next day">›</button>
        <label class="sc-date-jump" title="Jump to any date">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M8 2v4M16 2v4M3 10h18"/></svg>
          <span class="sc-sr-only">Jump to date</span>
          <input type="date" id="scSchedDateInput" aria-label="Jump to date">
        </label>
      </div>
      <div class="sc-control-row">
        <nav id="scSchedLeagues" class="sc-tab-strip" aria-label="Filter schedule by league"></nav>
        <select id="scSchedSoccerComp" class="sc-select" aria-label="Soccer competition" hidden></select>
      </div>
      <div class="sc-control-row sc-control-row-secondary">
        <div class="sc-segmented" id="scSchedStatus" role="group" aria-label="Filter by status">
          <button type="button" data-status="all" aria-pressed="true">All</button>
          <button type="button" data-status="live" aria-pressed="false">Live</button>
          <button type="button" data-status="upcoming" aria-pressed="false">Upcoming</button>
          <button type="button" data-status="final" aria-pressed="false">Final</button>
        </div>
        <input type="search" id="scSchedFilter" class="sc-inline-input" placeholder="Filter team, broadcast, or venue" autocomplete="off" aria-label="Filter schedule">
      </div>
      <div id="scSchedAlert" class="sc-alert sc-alert-inline" hidden role="alert"></div>
      <div id="scSchedBody" class="sc-sched-body" aria-live="polite"></div>
    </section>

    <section id="sportStandingsView" class="sc-page" hidden aria-label="Standings and rankings">
      <div class="sc-page-head">
        <div>
          <h1 id="scStandTitle">Standings</h1>
          <p class="sc-page-sub" id="scStandSub">Select any team to view its full schedule.</p>
        </div>
        <div class="sc-page-head-actions">
          <button type="button" id="scStandViewSchedule" class="sc-subtle-btn">Full schedule ›</button>
          <button type="button" id="scStandRefresh" class="sc-subtle-btn" aria-label="Refresh standings">↻ Refresh</button>
        </div>
      </div>
      <div class="sc-control-row">
        <nav id="scStandLeagues" class="sc-tab-strip" aria-label="Choose league standings"></nav>
      </div>
      <div class="sc-control-row sc-control-row-secondary">
        <div class="sc-stand-extra" id="scStandExtra">
          <select id="scStandSoccerComp" class="sc-select" aria-label="Soccer competition" hidden></select>
          <div class="sc-segmented" id="scStandF1Mode" role="group" aria-label="Formula 1 championship" hidden>
            <button type="button" data-f1="drivers" aria-pressed="true">Drivers</button>
            <button type="button" data-f1="constructors" aria-pressed="false">Constructors</button>
          </div>
          <select id="scStandF1Season" class="sc-select" aria-label="Formula 1 season" hidden>
            <option value="2026">2026 season</option>
            <option value="2025">2025 season</option>
            <option value="2024">2024 season</option>
          </select>
        </div>
        <input type="search" id="scStandFilter" class="sc-inline-input" placeholder="Filter teams, conferences, or fighters" autocomplete="off" aria-label="Filter standings">
      </div>
      <div id="scStandLegend" class="sc-legend" hidden></div>
      <div id="scStandBody" class="sc-stand-body" aria-live="polite"></div>
    </section>

    <section id="sportTeamScheduleView" class="sc-page" hidden aria-label="Team schedule">
      <div class="sc-team-sched-top">
        <button type="button" id="scTeamSchedBack" class="sc-subtle-btn">‹ Back</button>
        <button type="button" id="scTeamSchedRefresh" class="sc-subtle-btn" aria-label="Refresh team schedule">↻ Refresh</button>
      </div>
      <div id="scTeamSchedHeader" class="sc-team-sched-header"></div>
      <div class="sc-control-row sc-control-row-secondary">
        <div class="sc-segmented" id="scTeamSchedMode" role="group" aria-label="Team schedule filter">
          <button type="button" data-mode="upcoming" aria-pressed="true">Upcoming</button>
          <button type="button" data-mode="recent" aria-pressed="false">Recent</button>
          <button type="button" data-mode="all" aria-pressed="false">All games</button>
        </div>
      </div>
      <div id="scTeamSchedBody" class="sc-sched-body" aria-live="polite"></div>
    </section>

    <section id="sportBrowse" hidden>
      <h1 id="sportBrowseTitle">Search</h1>
      <input id="sportQuery" type="search" autocomplete="off" placeholder="Search teams, games, or leagues" aria-label="Search teams and games" maxlength="100">
      <div id="sportTeamResults" hidden></div>
      <p id="sportBrowseMsg" role="status"></p>
      <div id="sportResults"></div>
    </section>
  `;
  document.body.append(home);

  // Populate soccer competition selects
  for (const selId of ['scSchedSoccerComp', 'scStandSoccerComp']) {
    const sel = byId(selId);
    if (!sel) continue;
    for (const c of SOCCER_COMPETITIONS) {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = c.label;
      sel.append(opt);
    }
  }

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

  // Style the Box Score header with the shared Nuvio GLASS STREAMS brand mark
  const statsTitle = document.querySelector('#statsDrawer .overlay-header .overlay-title');
  if (statsTitle) {
    statsTitle.innerHTML = '<span class="nuvio-header-brand">GLASS <span>STREAMS</span></span>';
  }
  const closeStatsBtn = byId('closeStatsBtn');
  if (closeStatsBtn) closeStatsBtn.textContent = '‹ Sports';

  // Legacy #standingsPanel safety: reparent to body if ever invoked via nuvio-standings-open
  const standingsPanel = byId('standingsPanel');
  let standingsHomeParent = standingsPanel ? standingsPanel.parentNode : null;
  let standingsHomeNext = standingsPanel ? standingsPanel.nextSibling : null;
  function syncLegacyStandingsPlacement(open) {
    if (!standingsPanel) return;
    if (open) {
      if (standingsPanel.parentNode !== document.body) document.body.append(standingsPanel);
      document.body.classList.add('nuvio-standings-open');
    } else {
      document.body.classList.remove('nuvio-standings-open');
      if (standingsHomeParent && standingsPanel.parentNode === document.body) {
        standingsHomeParent.insertBefore(standingsPanel, standingsHomeNext);
      }
    }
  }
  if (standingsPanel && !standingsPanel.querySelector('.nuvio-standings-header')) {
    const standingsHeader = document.createElement('div');
    standingsHeader.className = 'nuvio-standings-header';
    standingsHeader.innerHTML = `
      <button type="button" class="back-btn" id="closeNuvioStandingsBtn">‹ Sports</button>
      <span class="overlay-title"><span class="nuvio-header-brand">GLASS <span>STREAMS</span></span></span>
      <span class="nuvio-header-right"></span>
    `;
    standingsPanel.prepend(standingsHeader);
    byId('closeNuvioStandingsBtn').onclick = () => syncLegacyStandingsPlacement(false);
  }
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && document.body.classList.contains('nuvio-standings-open')) {
      syncLegacyStandingsPlacement(false);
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

  let view = 'home'; // 'home' | 'schedule' | 'standings' | 'team' | 'search' | 'list'
  let previousView = 'home';
  let selected = '';
  let games = [];
  let hasLoadedOnce = false;
  let myList = readMyList();
  let index = 0;
  let loading = false;
  let lastError = '';
  let dayOffset = 0;

  // Schedule state
  let schedLeague = '';
  let schedStatus = 'all';
  let schedGroup = 'league';
  let schedSoccerComp = 'eng.1';
  let schedGames = [];
  let schedLoadedKey = '';
  let schedLoading = false;
  let schedError = '';
  let schedSeq = 0;

  // Standings state
  let standLeague = 'NBA';
  let standSoccerComp = 'eng.1';
  let standF1Mode = 'drivers';
  let standF1Season = Number(byId('scStandF1Season')?.value) || 2026;
  let standLoading = false;
  let standError = '';
  let standSeq = 0;
  let standData = null; // normalized { type, title, subtitle, groups, divisions, drivers, constructors }
  const standCache = new Map();

  // Team full schedule state
  let activeTeam = null;
  let teamSchedMode = 'upcoming';
  let teamSchedData = [];
  let teamSchedLoading = false;
  let teamSchedError = '';
  let teamSchedSeq = 0;
  const teamScheduleCache = new Map();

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
  function selectedDateObj(offset = dayOffset) {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + offset);
    return d;
  }
  function formatDateLabel(offset = dayOffset) {
    if (offset === 0) return 'Today';
    if (offset === -1) return 'Yesterday';
    if (offset === 1) return 'Tomorrow';
    return selectedDateObj(offset).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  }
  function soccerCompLabel(id) {
    const found = SOCCER_COMPETITIONS.find(c => c.id === id);
    return found ? found.label : 'Soccer';
  }
  function dateIso(offset = dayOffset) {
    if (U && U.toIsoDateInput) return U.toIsoDateInput(selectedDateObj(offset));
    const d = selectedDateObj(offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function show() {
    home.hidden = false;
    syncLegacyStandingsPlacement(false);
    home.scrollTo(0, 0);
    setView(view);
    load();
  }
  function setView(next, opts = {}) {
    if (next !== view && view !== 'team') previousView = view;
    view = next;
    byId('sportHomeView').hidden = next !== 'home';
    byId('sportScheduleView').hidden = next !== 'schedule';
    byId('sportStandingsView').hidden = next !== 'standings';
    byId('sportTeamScheduleView').hidden = next !== 'team';
    byId('sportBrowse').hidden = next !== 'search' && next !== 'list';

    const navMap = {
      scNavHome: next === 'home',
      scNavSchedule: next === 'schedule',
      scNavStandings: next === 'standings' || (next === 'team' && previousView === 'standings'),
      scNavSearch: next === 'search' || (next === 'team' && previousView === 'search'),
      scNavList: next === 'list'
    };
    for (const [id, active] of Object.entries(navMap)) {
      const node = byId(id);
      if (node) node.setAttribute('aria-current', active ? 'page' : 'false');
    }

    if (next === 'search' || next === 'list') {
      byId('sportBrowseTitle').textContent = next === 'search' ? 'Search' : 'My list';
      byId('sportQuery').hidden = next !== 'search';
      if (next === 'search') byId('sportQuery').focus();
    }
    if (next === 'schedule') {
      if (opts.league !== undefined) schedLeague = opts.league;
      ensureScheduleLoaded(opts.force === true);
    }
    if (next === 'standings') {
      if (opts.league && STANDINGS_LEAGUES.some(l => l.id === opts.league)) standLeague = opts.league;
      loadStandings(opts.force === true);
    }
    render();
  }

  function openScheduleView(league) {
    setView('schedule', { league: league !== undefined ? league : selected });
    home.scrollTo(0, 0);
  }
  function openStandingsView(league) {
    const target = league && STANDINGS_LEAGUES.some(l => l.id === league)
      ? league
      : (selected && STANDINGS_LEAGUES.some(l => l.id === selected) ? selected : standLeague);
    setView('standings', { league: target });
    home.scrollTo(0, 0);
  }

  byId('scNavHome').onclick = () => { setView('home'); home.scrollTo(0, 0); };
  byId('scNavSchedule').onclick = () => { setView('schedule'); home.scrollTo(0, 0); };
  byId('scNavStandings').onclick = () => { setView('standings'); home.scrollTo(0, 0); };
  byId('scNavSearch').onclick = () => { setView('search'); home.scrollTo(0, 0); };
  byId('scNavList').onclick = () => { setView('list'); home.scrollTo(0, 0); };
  byId('sportMore').onclick = () => openStandingsView();
  byId('sportMoreSchedule').onclick = () => openScheduleView();
  byId('sportMulti').onclick = () => { byId('multiViewBtn')?.click(); };
  byId('sportSettingsBtn').onclick = () => { byId('settingsBtn')?.click(); };
  byId('scPrevDay').onclick = () => { dayOffset--; index = 0; load(); };
  byId('scNextDay').onclick = () => { dayOffset++; index = 0; load(); };
  byId('scTodayBtn').onclick = () => { dayOffset = 0; index = 0; load(); };
  byId('sportQuery').addEventListener('input', () => {
    renderBrowse();
    scheduleTeamSearch();
  });

  // Schedule controls
  byId('scSchedPrevDay').onclick = () => { dayOffset--; index = 0; load(); ensureScheduleLoaded(true); renderSchedule(); };
  byId('scSchedNextDay').onclick = () => { dayOffset++; index = 0; load(); ensureScheduleLoaded(true); renderSchedule(); };
  byId('scSchedDateInput').addEventListener('change', (e) => {
    const off = U && U.dayOffsetFromIsoDate ? U.dayOffsetFromIsoDate(e.target.value) : null;
    if (off !== null && Number.isFinite(off)) {
      dayOffset = off;
      index = 0;
      load();
      ensureScheduleLoaded(true);
      renderSchedule();
    }
  });
  byId('scSchedRefresh').onclick = () => { ensureScheduleLoaded(true); load(); };
  byId('scSchedGroupLeague').onclick = () => { schedGroup = 'league'; renderSchedule(); };
  byId('scSchedGroupTime').onclick = () => { schedGroup = 'time'; renderSchedule(); };
  byId('scSchedSoccerComp').addEventListener('change', (e) => {
    schedSoccerComp = e.target.value || 'eng.1';
    ensureScheduleLoaded(true);
  });
  byId('scSchedStatus').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-status]');
    if (!b) return;
    schedStatus = b.dataset.status || 'all';
    renderSchedule();
  });
  byId('scSchedFilter').addEventListener('input', () => renderSchedule());

  // Standings controls
  byId('scStandViewSchedule').onclick = () => {
    const mapped = LEAGUES.includes(standLeague) ? standLeague : '';
    openScheduleView(mapped);
  };
  byId('scStandRefresh').onclick = () => loadStandings(true);
  byId('scStandSoccerComp').addEventListener('change', (e) => {
    standSoccerComp = e.target.value || 'eng.1';
    loadStandings(false);
  });
  byId('scStandF1Mode').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-f1]');
    if (!b) return;
    standF1Mode = b.dataset.f1 === 'constructors' ? 'constructors' : 'drivers';
    renderStandings();
  });
  byId('scStandF1Season').addEventListener('change', (e) => {
    standF1Season = Number(e.target.value) || 2026;
    loadStandings(true);
  });
  byId('scStandFilter').addEventListener('input', () => renderStandings());

  // Team schedule controls
  byId('scTeamSchedBack').onclick = () => {
    setView(previousView === 'team' ? 'standings' : previousView);
    home.scrollTo(0, 0);
  };
  byId('scTeamSchedRefresh').onclick = () => {
    if (activeTeam) {
      const key = [activeTeam.league, activeTeam.competitionId || '', activeTeam.id].join(':');
      teamScheduleCache.delete(key);
      loadActiveTeamSchedule();
    }
  };
  byId('scTeamSchedMode').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-mode]');
    if (!b) return;
    teamSchedMode = b.dataset.mode || 'upcoming';
    renderTeamSchedule();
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
    img.referrerPolicy = 'no-referrer';
    img.onerror = () => img.replaceWith(fallback);
    img.src = url;
    return img;
  }
  function status(g) {
    if (g.state === 'post') return g.shortDetail || 'Final';
    const start = new Date(g.date || g.startTime);
    if (g.state === 'in') return g.shortDetail || g.displayClock || 'Live';
    const rawDetail = String(g.shortDetail || g.statusDetail || '');
    if (/\b(?:tbd|tba|postponed|ppd|cancel)/i.test(rawDetail)) return rawDetail;
    return isNaN(start) ? rawDetail || 'Scheduled' : start.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  function formatGameDateShort(g) {
    const d = new Date(g.date || g.startTime);
    if (isNaN(d)) return '';
    const now = new Date();
    const tom = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    if (d.toDateString() === now.toDateString()) return 'Today';
    if (d.toDateString() === tom.toDateString()) return 'Tomorrow';
    return d.toLocaleDateString([], {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' })
    });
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
    const dateBit = formatGameDateShort(g);
    kicker.append(el('span', [LABELS[g.league] || g.league, dateBit, status(g)].filter(Boolean).join(' · ')));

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
        ? 'Stream live right inside the cinema player, or inspect the box score.'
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

  function renderSkeletonShelves() {
    const rows = byId('sportRows');
    rows.replaceChildren();
    for (let s = 0; s < 2; s++) {
      const shelf = el('section', '', 'sc-shelf sc-skeleton-shelf');
      const head = el('div', '', 'sc-row-head');
      head.append(el('span', '', 'sc-skel sc-skel-title'));
      const track = el('div', '', 'sc-track');
      for (let i = 0; i < 6; i++) {
        const c = el('div', '', 'sc-card sc-skel-card');
        c.append(el('span', '', 'sc-cover sc-skel'), el('span', '', 'sc-skel sc-skel-line'), el('span', '', 'sc-skel sc-skel-line short'));
        track.append(c);
      }
      shelf.append(head, track);
      rows.append(shelf);
    }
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
      const subtitle = loading && !hasLoadedOnce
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
        actions.append(btn('Standings', () => openStandingsView(selected || 'NBA')));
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
    top.append(el('span', SHORT_LABELS[g.league] || g.league), el('span', g.broadcast || ''));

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

  function scheduleRow(g, opts = {}) {
    const { showDate = false, focusTeamId = '' } = opts;
    const isLive = g.state === 'in';
    const isFinal = g.state === 'post';
    const hasScore = g.state !== 'pre' && g.away.score != null && g.home.score != null;
    const awayWon = isFinal && hasScore && Number(g.away.score) > Number(g.home.score);
    const homeWon = isFinal && hasScore && Number(g.home.score) > Number(g.away.score);

    const row = el('div', '', 'sc-match-row' + (isLive ? ' is-live' : '') + (isFinal ? ' is-final' : ''));
    const mainBtn = document.createElement('button');
    mainBtn.type = 'button';
    mainBtn.className = 'sc-match-row-btn';
    mainBtn.onclick = () => openGame(g, false);

    // Status / Time column
    const statusCol = el('div', '', 'sc-mr-status');
    if (showDate) {
      statusCol.append(el('span', formatGameDateShort(g), 'sc-mr-date'));
    }
    const statusMain = el('span', '', 'sc-mr-clock' + (isLive ? ' live' : ''));
    if (isLive) statusMain.append(el('i', '', 'sc-live-pip'));
    statusMain.append(document.createTextNode(status(g)));
    statusCol.append(statusMain);

    // Teams column
    const teamsCol = el('div', '', 'sc-mr-teams');
    const makeTeamLine = (team, won, isHomeSide) => {
      const line = el('div', '', 'sc-mr-team' + (won ? ' is-winner' : ''));
      const isFocused = focusTeamId && String(team && team.id || '') === String(focusTeamId);
      if (isFocused) line.classList.add('is-focus');
      const logoBox = el('span', '', 'sc-mr-logo');
      logoBox.append(logo(team));
      const nameWrap = el('span', '', 'sc-mr-name-wrap');
      const prefix = focusTeamId && !isFocused ? (isHomeSide ? '@ ' : 'vs ') : '';
      nameWrap.append(el('span', prefix + (teamName(team) || 'TBD'), 'sc-mr-name'));
      if (team && team.record) nameWrap.append(el('span', String(team.record), 'sc-mr-rec'));
      line.append(logoBox, nameWrap);
      if (hasScore) {
        line.append(el('span', String(team.score), 'sc-mr-score'));
      }
      return line;
    };
    teamsCol.append(makeTeamLine(g.away, awayWon, false), makeTeamLine(g.home, homeWon, true));

    // Meta column
    const metaCol = el('div', '', 'sc-mr-meta');
    const metaLine1 = [SHORT_LABELS[g.league] || g.league, g.broadcast].filter(Boolean).join(' · ');
    if (metaLine1) metaCol.append(el('span', metaLine1, 'sc-mr-league'));
    if (g.venue) metaCol.append(el('span', g.venue, 'sc-mr-venue'));

    mainBtn.append(statusCol, teamsCol, metaCol);

    const saved = inMyList(g);
    const saveBtn = btn('', (e) => { e.stopPropagation(); toggleMyList(g); }, 'sc-mr-save' + (saved ? ' active' : ''), iconSvg(saved ? 'm4 12 5 5L20 6' : 'M6 3h12v18l-6-4-6 4Z'));
    saveBtn.setAttribute('aria-label', saved ? 'Remove from My list' : 'Save to My list');
    saveBtn.setAttribute('aria-pressed', String(saved));

    row.append(mainBtn, saveBtn);
    return row;
  }

  // ---- FULL SCHEDULE VIEW ----
  async function ensureScheduleLoaded(force = false) {
    const date = window.GlassFormat.toEspnDate(selectedDateObj(dayOffset));
    const isSoccerComp = schedLeague === 'SOCCER';
    const key = isSoccerComp ? `${date}:SOCCER:${schedSoccerComp}` : `${date}:ALL`;
    if (!force && schedLoadedKey === key && schedGames.length) {
      renderSchedule();
      return;
    }
    if (!force && !isSoccerComp && hasLoadedOnce && schedLoadedKey === `${date}:ALL`) {
      renderSchedule();
      return;
    }
    const seq = ++schedSeq;
    schedLoading = true;
    schedError = '';
    renderSchedule();
    try {
      let next = [];
      let firstErr = null;
      if (isSoccerComp) {
        const res = await window.widget.fetchLeagueScores('SOCCER', date, schedSoccerComp);
        if (seq !== schedSeq) return;
        const arr = res && Array.isArray(res.games) ? res.games : [];
        next = arr.filter(g => g && g.home && g.away).map(g => ({ ...g, league: 'SOCCER', competitionId: schedSoccerComp }));
      } else {
        const data = await Promise.allSettled(LEAGUES.map(code => window.widget.fetchLeagueScores(code, date)));
        if (seq !== schedSeq) return;
        data.forEach((r, i) => {
          if (r.status === 'fulfilled' && r.value && Array.isArray(r.value.games)) {
            for (const g of r.value.games) {
              if (g && g.home && g.away) next.push({ ...g, league: LEAGUES[i] });
            }
          } else if (r.status === 'rejected' && !firstErr) {
            firstErr = r.reason;
          }
        });
        if (!next.length && firstErr) schedError = String((firstErr && firstErr.message) || 'Could not load schedule.');
      }
      schedGames = U && U.sortScheduleGames ? U.sortScheduleGames(next) : next;
      schedLoadedKey = key;
    } catch (err) {
      if (seq !== schedSeq) return;
      schedError = String((err && err.message) || 'Could not load schedule.');
    } finally {
      if (seq === schedSeq) {
        schedLoading = false;
        renderSchedule();
      }
    }
  }

  function renderSchedule() {
    const titleEl = byId('scSchedTitle');
    const subEl = byId('scSchedSub');
    const stripEl = byId('scSchedDayStrip');
    const dateInput = byId('scSchedDateInput');
    const leaguesEl = byId('scSchedLeagues');
    const soccerSel = byId('scSchedSoccerComp');
    const alertEl = byId('scSchedAlert');
    const bodyEl = byId('scSchedBody');

    const activeSource = (schedLeague === 'SOCCER' && schedLoadedKey.includes(`:SOCCER:${schedSoccerComp}`))
      ? schedGames
      : (schedGames.length && schedLoadedKey.startsWith(window.GlassFormat.toEspnDate(selectedDateObj(dayOffset))) ? schedGames : games);

    titleEl.textContent = schedLeague === 'SOCCER'
      ? `${soccerCompLabel(schedSoccerComp)} Schedule`
      : schedLeague
        ? `${LABELS[schedLeague] || schedLeague} Schedule`
        : 'Full Schedule';

    const counts = U ? U.countGamesByLeague(activeSource) : { '': { total: activeSource.length, live: 0 } };
    const liveCount = activeSource.filter(g => g.state === 'in').length;
    const upCount = activeSource.filter(g => g.state === 'pre').length;
    const finCount = activeSource.filter(g => g.state === 'post').length;
    subEl.textContent = schedLoading && !activeSource.length
      ? `Loading ${formatDateLabel()} matchups…`
      : `${formatDateLabel()} · ${liveCount} live · ${upCount} upcoming · ${finCount} final`;

    // Day strip: -1 to +5 around today (or centered on dayOffset if far away)
    stripEl.replaceChildren();
    const startOff = dayOffset < -1 || dayOffset > 5 ? dayOffset - 2 : -1;
    for (let i = 0; i < 7; i++) {
      const off = startOff + i;
      const d = selectedDateObj(off);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sc-day-btn';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(off === dayOffset));
      const top = off === 0 ? 'Today' : off === -1 ? 'Yest' : off === 1 ? 'Tmrw' : d.toLocaleDateString([], { weekday: 'short' });
      const bot = d.toLocaleDateString([], { month: 'short', day: 'numeric' });
      b.append(el('span', top, 'sc-day-top'), el('span', bot, 'sc-day-bot'));
      b.onclick = () => {
        dayOffset = off;
        index = 0;
        load();
        ensureScheduleLoaded(true);
        renderSchedule();
      };
      stripEl.append(b);
    }
    dateInput.value = dateIso(dayOffset);

    byId('scSchedGroupLeague').setAttribute('aria-pressed', String(schedGroup === 'league'));
    byId('scSchedGroupTime').setAttribute('aria-pressed', String(schedGroup === 'time'));
    byId('scSchedStatus').querySelectorAll('button[data-status]').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.status === schedStatus));
    });

    leaguesEl.replaceChildren();
    for (const code of ['', ...LEAGUES]) {
      const c = counts[code] || { total: 0, live: 0 };
      const label = code ? (SHORT_LABELS[code] || code) : 'All sports';
      const b = btn('', () => {
        schedLeague = code;
        if (code === 'SOCCER') ensureScheduleLoaded(true);
        else ensureScheduleLoaded(false);
        renderSchedule();
      }, 'sc-tab-btn');
      b.setAttribute('aria-pressed', String(schedLeague === code));
      if (c.live > 0) b.append(el('span', '', 'sc-tab-live'));
      b.append(document.createTextNode(label));
      if (c.total > 0 && schedLeague !== 'SOCCER') b.append(el('span', String(c.total), 'sc-tab-count'));
      leaguesEl.append(b);
    }
    soccerSel.hidden = schedLeague !== 'SOCCER';
    soccerSel.value = schedSoccerComp;

    if (schedError) {
      alertEl.hidden = false;
      alertEl.replaceChildren(el('span', schedError), btn('Retry', () => ensureScheduleLoaded(true)));
    } else {
      alertEl.hidden = true;
    }

    bodyEl.replaceChildren();
    if (schedLoading && !activeSource.length) {
      for (let i = 0; i < 6; i++) {
        bodyEl.append(el('div', '', 'sc-skel sc-skel-row'));
      }
      return;
    }

    const q = byId('scSchedFilter').value.trim();
    const filtered = U
      ? U.filterScheduleGames(activeSource, { league: schedLeague === 'SOCCER' ? '' : schedLeague, status: schedStatus, query: q })
      : activeSource;

    if (!filtered.length) {
      const empty = el('div', '', 'sc-empty-state');
      empty.append(
        el('strong', q || schedStatus !== 'all' ? 'No matching matchups' : `No games scheduled for ${formatDateLabel()}`),
        el('p', q || schedStatus !== 'all' ? 'Try clearing your filters or picking another date.' : 'Try jumping to yesterday or tomorrow to see more games.')
      );
      const act = el('div', '', 'sc-empty-actions');
      if (q || schedStatus !== 'all' || schedLeague) {
        act.append(btn('Reset filters', () => {
          schedLeague = '';
          schedStatus = 'all';
          byId('scSchedFilter').value = '';
          ensureScheduleLoaded(false);
          renderSchedule();
        }, 'primary'));
      }
      act.append(btn('Previous day', () => { dayOffset--; load(); ensureScheduleLoaded(true); }));
      act.append(btn('Next day', () => { dayOffset++; load(); ensureScheduleLoaded(true); }));
      empty.append(act);
      bodyEl.append(empty);
      return;
    }

    const groups = U
      ? U.groupScheduleGames(filtered, schedGroup, LABELS, LEAGUES)
      : [{ key: 'all', label: 'Matchups', items: filtered }];

    for (const grp of groups) {
      const sec = el('section', '', 'sc-sched-group');
      const head = el('div', '', 'sc-sched-group-head');
      const h2 = el('h2', grp.label);
      const meta = el('span', `${grp.items.length} ${grp.items.length === 1 ? 'game' : 'games'}`, 'sc-sched-group-count');
      head.append(h2, meta);
      if (grp.key !== 'live' && grp.key !== 'upcoming' && grp.key !== 'final' && STANDINGS_LEAGUES.some(l => l.id === grp.key)) {
        const standLink = btn('Standings ›', () => openStandingsView(grp.key), 'sc-inline-link');
        head.append(standLink);
      }
      const listWrap = el('div', '', 'sc-sched-list');
      grp.items.forEach(g => listWrap.append(scheduleRow(g)));
      sec.append(head, listWrap);
      bodyEl.append(sec);
    }
  }

  // ---- STANDINGS VIEW ----
  async function loadStandings(force = false) {
    const key = standLeague === 'SOCCER'
      ? `SOCCER:${standSoccerComp}`
      : standLeague === 'F1'
        ? `F1:${standF1Season}`
        : standLeague;

    if (!force) {
      const cached = standCache.get(key);
      if (cached && cached.expiresAt > Date.now()) {
        standData = cached.value;
        standError = '';
        standLoading = false;
        renderStandings();
        return;
      }
    }

    const seq = ++standSeq;
    standLoading = true;
    standError = '';
    renderStandings();

    try {
      let resultData = null;
      if (standLeague === 'BOXING') {
        const res = await fetch('/api/boxing/rankings' + (force ? '?force=1' : ''), {
          credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' }
        });
        const payload = await res.json().catch(() => null);
        if (seq !== standSeq) return;
        if (!res.ok || payload?.ok === false) {
          throw new Error(payload?.error || payload?.message || 'Boxing rankings are temporarily unavailable.');
        }
        resultData = {
          type: 'boxing',
          title: 'Boxing Divisional Rankings',
          subtitle: 'Top 10 fighters per professional weight division · ESPN',
          updatedAt: payload.updatedAt,
          divisions: Array.isArray(payload.divisions) ? payload.divisions : []
        };
      } else if (standLeague === 'F1') {
        if (typeof window.widget.fetchMotorsportsF1 !== 'function') {
          throw new Error('Formula 1 standings are unavailable right now.');
        }
        const res = await window.widget.fetchMotorsportsF1(force, standF1Season);
        if (seq !== standSeq) return;
        const f1 = (res && (res.data || res)) || {};
        if (res && res.ok === false) throw new Error(res.error || 'Formula 1 standings are unavailable.');
        resultData = {
          type: 'f1',
          title: 'Formula 1 Championship',
          subtitle: `${standF1Season} season · Driver and constructor standings`,
          drivers: Array.isArray(f1.drivers) ? f1.drivers : [],
          constructors: Array.isArray(f1.constructors) ? f1.constructors : []
        };
      } else {
        const res = await window.widget.fetchStandings(standLeague, force, standLeague === 'SOCCER' ? standSoccerComp : undefined);
        if (seq !== standSeq) return;
        if (!res || !res.ok || !res.standings || !Array.isArray(res.standings.groups) || !res.standings.groups.length) {
          throw new Error((res && res.error) || 'Standings are not available for this league right now.');
        }
        if (standLeague === 'UFC') {
          const dates = res.standings.snapshotDates || {};
          resultData = {
            type: 'ufc',
            title: 'MMA Fighter Rankings',
            subtitle: `Media Panel P4P: ${dates.mediaP4P || '—'} · Meta divisions: ${dates.metaDivisions || '—'}`,
            groups: res.standings.groups
          };
        } else {
          resultData = {
            type: 'table',
            league: standLeague,
            competitionId: standLeague === 'SOCCER' ? standSoccerComp : '',
            title: standLeague === 'SOCCER'
              ? `${soccerCompLabel(standSoccerComp)} Table`
              : `${LABELS[standLeague] || standLeague} Standings`,
            subtitle: 'Click any team row to view its full schedule.',
            groups: res.standings.groups
          };
        }
      }
      standData = resultData;
      standCache.set(key, { value: resultData, expiresAt: Date.now() + 5 * 60 * 1000 });
    } catch (err) {
      if (seq !== standSeq) return;
      standData = null;
      standError = String((err && err.message) || err || 'Could not load standings.');
    } finally {
      if (seq === standSeq) {
        standLoading = false;
        renderStandings();
      }
    }
  }

  function renderStandings() {
    const titleEl = byId('scStandTitle');
    const subEl = byId('scStandSub');
    const navEl = byId('scStandLeagues');
    const soccerSel = byId('scStandSoccerComp');
    const f1ModeEl = byId('scStandF1Mode');
    const f1SeasonEl = byId('scStandF1Season');
    const legendEl = byId('scStandLegend');
    const bodyEl = byId('scStandBody');

    navEl.replaceChildren();
    for (const item of STANDINGS_LEAGUES) {
      const b = btn(item.label, () => {
        standLeague = item.id;
        byId('scStandFilter').value = '';
        loadStandings(false);
      }, 'sc-tab-btn');
      b.setAttribute('aria-pressed', String(standLeague === item.id));
      navEl.append(b);
    }

    soccerSel.hidden = standLeague !== 'SOCCER';
    soccerSel.value = standSoccerComp;
    f1ModeEl.hidden = standLeague !== 'F1';
    f1SeasonEl.hidden = standLeague !== 'F1';
    const extraWrap = byId('scStandExtra');
    if (extraWrap) extraWrap.hidden = soccerSel.hidden && f1ModeEl.hidden && f1SeasonEl.hidden;
    f1SeasonEl.value = String(standF1Season);
    f1ModeEl.querySelectorAll('button[data-f1]').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.f1 === standF1Mode));
    });

    titleEl.textContent = standData && standData.title
      ? standData.title
      : (standLeague === 'SOCCER' ? `${soccerCompLabel(standSoccerComp)} Table` : `${LABELS[standLeague] || standLeague} Standings`);
    subEl.textContent = standLoading
      ? 'Loading live rankings…'
      : (standData && standData.subtitle) || 'Standings and rankings across leagues.';

    const legend = U && standLeague !== 'UFC' && standLeague !== 'F1' && standLeague !== 'BOXING'
      ? U.standingsLegendForLeague(standLeague)
      : [];
    if (legend.length) {
      legendEl.hidden = false;
      legendEl.replaceChildren(...legend.map(item => {
        const s = el('span', '', `sc-legend-item is-${item.kind}`);
        s.append(el('i', '', 'sc-legend-bar'), document.createTextNode(item.text));
        return s;
      }));
    } else {
      legendEl.hidden = true;
      legendEl.replaceChildren();
    }

    bodyEl.replaceChildren();
    if (standLoading && !standData) {
      for (let i = 0; i < 2; i++) {
        const card = el('div', '', 'sc-stand-card sc-skel-card');
        card.append(el('div', '', 'sc-skel sc-skel-title'));
        for (let r = 0; r < 6; r++) card.append(el('div', '', 'sc-skel sc-skel-table-row'));
        bodyEl.append(card);
      }
      return;
    }
    if (standError) {
      const empty = el('div', '', 'sc-empty-state');
      empty.append(el('strong', 'Standings unavailable'), el('p', standError));
      empty.append(btn('Retry', () => loadStandings(true), 'primary'));
      bodyEl.append(empty);
      return;
    }
    if (!standData) return;

    const filterQ = byId('scStandFilter').value.trim().toLowerCase();
    const SA = window.GlassSportsAdvancedUtils || null;
    const bracketData = SA && ['NBA', 'NFL', 'MLB'].includes(standData.league)
      ? SA.buildPlayoffBracketFromStandings(standData)
      : null;

    if (bracketData) {
      const modeKey = window.__gsStandBracketMode === 'bracket' ? 'bracket' : 'table';
      const sw = el('div', '', 'sc-bracket-switch');
      const tBtn = btn('Standings Table', () => {
        window.__gsStandBracketMode = 'table';
        renderStandings();
      }, 'sc-tab-btn');
      tBtn.setAttribute('aria-pressed', String(modeKey === 'table'));
      const bBtn = btn('Playoff Bracket', () => {
        window.__gsStandBracketMode = 'bracket';
        renderStandings();
      }, 'sc-tab-btn');
      bBtn.setAttribute('aria-pressed', String(modeKey === 'bracket'));
      sw.append(tBtn, bBtn);
      bodyEl.append(sw);

      if (modeKey === 'bracket') {
        const note = el('p', bracketData.note, 'sc-bracket-note');
        bodyEl.append(note);
        const grid = el('div', '', 'sc-bracket-grid');
        for (const conf of bracketData.conferences) {
          const card = el('section', '', 'sc-stand-card sc-bracket-card');
          card.append(el('h2', conf.name, 'sc-stand-card-title'));
          const colsWrap = el('div', '', 'sc-bracket-rounds');
          for (const round of conf.rounds) {
            const rCol = el('div', '', 'sc-bracket-round');
            rCol.append(el('h3', round.title, 'sc-bracket-round-title'));
            for (const m of round.matchups) {
              const box = el('div', '', 'sc-bracket-match');
              box.append(el('div', m.label, 'sc-bracket-match-label'));
              const mkSide = (t) => {
                if (!t) return el('div', 'BYE', 'sc-bracket-team is-bye');
                const row = btn('', () => {
                  if (t.id) openTeamSchedule({ id: t.id, name: t.name, abbr: t.abbr, logo: t.logo, league: standData.league, record: t.record });
                }, 'sc-bracket-team');
                const sd = el('span', String(t.seed), 'sc-bracket-seed');
                const lg = el('span', '', 'sc-tbl-logo');
                lg.append(logo(t));
                const nm = el('strong', t.name, 'sc-bracket-name');
                const rc = el('span', t.record, 'sc-bracket-rec');
                row.append(sd, lg, nm, rc);
                return row;
              };
              box.append(mkSide(m.top), mkSide(m.bottom));
              rCol.append(box);
            }
            colsWrap.append(rCol);
          }
          card.append(colsWrap);
          grid.append(card);
        }
        bodyEl.append(grid);
        return;
      }
    }

    if (standData.type === 'boxing') {
      const divs = (standData.divisions || []).filter(d => {
        if (!filterQ) return true;
        if (String(d.label || d.name || '').toLowerCase().includes(filterQ)) return true;
        return (d.fighters || []).some(f => String(f.name || '').toLowerCase().includes(filterQ));
      });
      if (!divs.length) {
        bodyEl.append(el('div', 'No boxing divisions match your filter.', 'sc-empty-inline'));
        return;
      }
      const grid = el('div', '', 'sc-stand-grid');
      for (const div of divs) {
        const card = el('section', '', 'sc-stand-card');
        card.append(el('h2', div.label || div.name || 'Weight Class', 'sc-stand-card-title'));
        const tbl = document.createElement('table');
        tbl.className = 'sc-table';
        const thead = document.createElement('thead');
        const htr = document.createElement('tr');
        htr.append(el('th', 'RK', 'num'), el('th', 'Fighter'), el('th', 'Record', 'num'));
        thead.append(htr);
        const tbody = document.createElement('tbody');
        (div.fighters || []).forEach((f, idx) => {
          const tr = document.createElement('tr');
          if (f.title) tr.className = 'is-clinched';
          const nameTd = document.createElement('td');
          const wrap = el('div', '', 'sc-tbl-stack');
          wrap.append(el('span', f.name || 'Unknown fighter', 'sc-tbl-name'));
          const sub = f.title ? 'Champion' : (f.nextFight ? `Next: ${f.nextFight}` : f.lastFight ? `Last: ${f.lastFight}` : '');
          if (sub) wrap.append(el('span', sub, 'sc-tbl-sub'));
          nameTd.append(wrap);
          tr.append(el('td', String(f.rank ?? idx + 1), 'num muted'), nameTd, el('td', f.record || '—', 'num strong'));
          tbody.append(tr);
        });
        tbl.append(thead, tbody);
        card.append(tbl);
        grid.append(card);
      }
      bodyEl.append(grid);
      return;
    }

    if (standData.type === 'f1') {
      const isDrivers = standF1Mode === 'drivers';
      const rows = (isDrivers ? standData.drivers : standData.constructors).filter(r => {
        if (!filterQ) return true;
        return [r.name, r.team].filter(Boolean).join(' ').toLowerCase().includes(filterQ);
      });
      if (!rows.length) {
        bodyEl.append(el('div', 'No Formula 1 standings match your filter.', 'sc-empty-inline'));
        return;
      }
      const card = el('section', '', 'sc-stand-card sc-stand-card-wide');
      card.append(el('h2', isDrivers ? 'Driver Championship' : 'Constructor Championship', 'sc-stand-card-title'));
      const tbl = document.createElement('table');
      tbl.className = 'sc-table';
      const thead = document.createElement('thead');
      const htr = document.createElement('tr');
      htr.append(el('th', 'POS', 'num'), el('th', isDrivers ? 'Driver' : 'Constructor'));
      if (isDrivers) htr.append(el('th', 'Team', 'hide-sm'));
      htr.append(el('th', 'PTS', 'num'), el('th', 'W', 'num'), el('th', 'POD', 'num hide-sm'));
      thead.append(htr);
      const tbody = document.createElement('tbody');
      rows.forEach((r, i) => {
        const tr = document.createElement('tr');
        if (i === 0) tr.className = 'is-clinched';
        tr.append(el('td', String(r.rank || i + 1), 'num muted'));
        const nameTd = document.createElement('td');
        const wrap = el('div', '', 'sc-tbl-stack');
        wrap.append(el('span', r.name || '—', 'sc-tbl-name'));
        if (isDrivers && r.team) wrap.append(el('span', r.team, 'sc-tbl-sub show-sm'));
        nameTd.append(wrap);
        tr.append(nameTd);
        if (isDrivers) tr.append(el('td', r.team || '—', 'hide-sm muted'));
        tr.append(
          el('td', String(r.points ?? '—'), 'num strong'),
          el('td', String(r.wins ?? '—'), 'num'),
          el('td', String(r.podiums ?? r.top5 ?? '—'), 'num hide-sm')
        );
        tbody.append(tr);
      });
      tbl.append(thead, tbody);
      card.append(tbl);
      bodyEl.append(card);
      return;
    }

    if (standData.type === 'ufc') {
      const groups = U ? U.filterStandingsGroups(standData.groups, filterQ) : standData.groups;
      if (!groups.length) {
        bodyEl.append(el('div', 'No fighters or divisions match your filter.', 'sc-empty-inline'));
        return;
      }
      const grid = el('div', '', 'sc-stand-grid');
      for (const grp of groups) {
        const card = el('section', '', 'sc-stand-card');
        card.append(el('h2', [grp.name, grp.boardLabel].filter(Boolean).join(' · '), 'sc-stand-card-title'));
        const tbl = document.createElement('table');
        tbl.className = 'sc-table';
        const thead = document.createElement('thead');
        const htr = document.createElement('tr');
        htr.append(el('th', 'RK', 'num'), el('th', 'Fighter'));
        if (grp.hasRecords !== false) htr.append(el('th', 'Record', 'num'));
        htr.append(el('th', 'Trend', 'num'));
        thead.append(htr);
        const tbody = document.createElement('tbody');
        (grp.rows || []).forEach((f, idx) => {
          const isChamp = f.isChampion || f.rank === 0 || f.rankLabel === 'C';
          const tr = document.createElement('tr');
          if (isChamp) tr.className = 'is-clinched';
          tr.append(el('td', f.rankLabel || String(f.rank ?? idx + 1), 'num' + (isChamp ? ' strong' : ' muted')));
          const nameTd = document.createElement('td');
          const wrap = el('div', '', 'sc-tbl-stack');
          wrap.append(el('span', f.name || f.fullName || 'Fighter', 'sc-tbl-name'));
          if (isChamp || f.nickname) wrap.append(el('span', isChamp ? 'Champion' : f.nickname, 'sc-tbl-sub'));
          nameTd.append(wrap);
          tr.append(nameTd);
          if (grp.hasRecords !== false) tr.append(el('td', f.recordSummary || '—', 'num'));
          tr.append(el('td', f.trend || '—', 'num muted'));
          tbody.append(tr);
        });
        tbl.append(thead, tbody);
        card.append(tbl);
        grid.append(card);
      }
      bodyEl.append(grid);
      return;
    }

    // Standard ESPN league tables (NBA, NFL, MLB, SOCCER, CBB, CFB)
    const groups = U ? U.filterStandingsGroups(standData.groups, filterQ) : standData.groups;
    if (!groups.length) {
      bodyEl.append(el('div', 'No teams match your filter.', 'sc-empty-inline'));
      return;
    }
    const cols = U ? U.standingsColumnsForLeague(standData.league) : [];
    const grid = el('div', '', groups.length === 1 ? 'sc-stand-grid sc-stand-single' : 'sc-stand-grid');
    for (const grp of groups) {
      const card = el('section', '', 'sc-stand-card');
      card.append(el('h2', grp.name || 'League', 'sc-stand-card-title'));
      const tableWrap = el('div', '', 'sc-table-wrap');
      const tbl = document.createElement('table');
      tbl.className = 'sc-table';
      const thead = document.createElement('thead');
      const htr = document.createElement('tr');
      htr.append(el('th', '#', 'num'), el('th', standData.league === 'SOCCER' ? 'Club' : 'Team'));
      cols.forEach(c => htr.append(el('th', c.label, 'num' + (c.hideMobile ? ' hide-sm' : ''))));
      thead.append(htr);

      const tbody = document.createElement('tbody');
      const sortedRows = U ? U.sortStandingsRows(grp.rows, standData.league) : (grp.rows || []);
      sortedRows.forEach((r, idx) => {
        const clsInfo = U ? U.classifyStandingsRow(r, idx, standData.league, grp.name) : { kind: '' };
        const tr = document.createElement('tr');
        if (clsInfo.kind) tr.classList.add(`is-${clsInfo.kind}`);
        const clickable = Boolean(r.id);
        if (clickable) {
          tr.classList.add('is-clickable');
          tr.tabIndex = 0;
          const openThisTeam = () => openTeamSchedule({
            id: r.id,
            name: r.name || r.abbr || 'Team',
            abbr: r.abbr || '',
            logo: r.logo || '',
            league: standData.league,
            competitionId: standData.competitionId || undefined,
            record: standData.league === 'SOCCER'
              ? `${r.wins || '0'}-${r.ties || '0'}-${r.losses || '0'} · ${r.points || '0'} pts`
              : `${r.wins || '0'}-${r.losses || '0'}${r.ties && r.ties !== '0' ? `-${r.ties}` : ''}`
          });
          tr.onclick = openThisTeam;
          tr.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openThisTeam();
            }
          });
        }
        const displayRank = standData.league === 'NBA' ? idx + 1 : (r.rank || r.playoffSeed || idx + 1);
        tr.append(el('td', String(displayRank), 'num muted'));
        const teamTd = document.createElement('td');
        const teamWrap = el('div', '', 'sc-tbl-team');
        const logoSpan = el('span', '', 'sc-tbl-logo');
        logoSpan.append(logo(r));
        teamWrap.append(logoSpan);
        const nameText = r.nationalRank ? `#${r.nationalRank} ${r.name || r.abbr || 'Team'}` : (r.name || r.abbr || 'Team');
        teamWrap.append(el('span', nameText, 'sc-tbl-name'));
        if (clickable) teamWrap.append(el('span', '›', 'sc-tbl-chev'));
        teamTd.append(teamWrap);
        tr.append(teamTd);
        cols.forEach(c => {
          tr.append(el('td', c.value(r), 'num' + (c.strong ? ' strong' : '') + (c.hideMobile ? ' hide-sm' : '')));
        });
        tbody.append(tr);
      });
      tbl.append(thead, tbody);
      tableWrap.append(tbl);
      card.append(tableWrap);
      grid.append(card);
    }
    bodyEl.append(grid);
  }

  // ---- TEAM FULL SCHEDULE VIEW ----
  function fetchTeamSchedule(team) {
    const key = [team.league, team.competitionId || '', team.id].join(':');
    const cached = teamScheduleCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.promise;
    const promise = window.widget.searchTeamSchedule(team.league, team.id, '', team.competitionId)
      .then(res => {
        if (!res || !res.ok) throw Error((res && res.error) || 'Schedule unavailable');
        return Array.isArray(res.results) ? res.results : [];
      })
      .catch(err => {
        teamScheduleCache.delete(key);
        throw err;
      });
    teamScheduleCache.set(key, { promise, expiresAt: Date.now() + 2 * 60 * 1000 });
    return promise;
  }

  function openTeamSchedule(team) {
    if (!team || !team.id) return;
    activeTeam = team;
    teamSchedMode = 'upcoming';
    teamSchedData = [];
    teamSchedError = '';
    setView('team');
    home.scrollTo(0, 0);
    loadActiveTeamSchedule();
  }

  async function loadActiveTeamSchedule() {
    if (!activeTeam) return;
    const seq = ++teamSchedSeq;
    teamSchedLoading = true;
    teamSchedError = '';
    renderTeamSchedule();
    try {
      const list = await fetchTeamSchedule(activeTeam);
      if (seq !== teamSchedSeq) return;
      teamSchedData = list.map(g => ({ ...g, league: g.league || activeTeam.league }));
    } catch (err) {
      if (seq !== teamSchedSeq) return;
      teamSchedError = String((err && err.message) || 'Could not load this team’s schedule.');
    } finally {
      if (seq === teamSchedSeq) {
        teamSchedLoading = false;
        renderTeamSchedule();
      }
    }
  }

  function renderTeamSchedule() {
    const backBtn = byId('scTeamSchedBack');
    backBtn.textContent = `‹ ${previousView === 'standings' ? 'Standings' : previousView === 'search' ? 'Search' : 'Schedule'}`;
    const header = byId('scTeamSchedHeader');
    const bodyEl = byId('scTeamSchedBody');
    if (!activeTeam) {
      header.replaceChildren();
      bodyEl.replaceChildren();
      return;
    }

    const logoWrap = el('div', '', 'sc-team-sched-logo');
    logoWrap.append(logo(activeTeam));
    const copy = el('div', '', 'sc-team-sched-copy');
    const leagueLabel = activeTeam.league === 'SOCCER' && activeTeam.competitionId
      ? soccerCompLabel(activeTeam.competitionId)
      : (LABELS[activeTeam.league] || activeTeam.league);
    copy.append(el('span', leagueLabel, 'sc-team-sched-kicker'));
    copy.append(el('h1', activeTeam.name || activeTeam.fullName || 'Team'));
    const upList = U ? U.splitTeamSchedule(teamSchedData, 'upcoming') : teamSchedData.filter(g => g.state !== 'post');
    const recList = U ? U.splitTeamSchedule(teamSchedData, 'recent') : teamSchedData.filter(g => g.state === 'post');
    const metaBits = [activeTeam.record].filter(Boolean);
    if (!teamSchedLoading && teamSchedData.length) {
      metaBits.push(`${upList.length} upcoming`, `${recList.length} completed`);
    }
    if (metaBits.length) copy.append(el('p', metaBits.join(' · '), 'sc-page-sub'));
    header.replaceChildren(logoWrap, copy);

    byId('scTeamSchedMode').querySelectorAll('button[data-mode]').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.mode === teamSchedMode));
    });

    bodyEl.replaceChildren();
    if (teamSchedLoading && !teamSchedData.length) {
      for (let i = 0; i < 6; i++) bodyEl.append(el('div', '', 'sc-skel sc-skel-row'));
      return;
    }
    if (teamSchedError) {
      const empty = el('div', '', 'sc-empty-state');
      empty.append(el('strong', 'Team schedule unavailable'), el('p', teamSchedError));
      empty.append(btn('Retry', () => loadActiveTeamSchedule(), 'primary'));
      bodyEl.append(empty);
      return;
    }

    const shown = U ? U.splitTeamSchedule(teamSchedData, teamSchedMode) : teamSchedData;
    if (!shown.length) {
      const empty = el('div', '', 'sc-empty-state');
      empty.append(
        el('strong', teamSchedMode === 'upcoming' ? 'No upcoming games listed' : 'No games in this view'),
        el('p', 'Try switching between Upcoming, Recent, and All games.')
      );
      if (teamSchedMode !== 'all' && teamSchedData.length) {
        empty.append(btn('Show all games', () => { teamSchedMode = 'all'; renderTeamSchedule(); }, 'primary'));
      }
      bodyEl.append(empty);
      return;
    }

    const listWrap = el('div', '', 'sc-sched-list');
    shown.forEach(g => listWrap.append(scheduleRow(g, { showDate: true, focusTeamId: activeTeam.id })));
    bodyEl.append(listWrap);
  }

  // ---- SEARCH & TEAM NEXT GAME ----
  let teamSearchSeq = 0;
  let teamSearchTimer = 0;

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
          const shell = el('div', '', 'sc-team-card-shell');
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

          const fullSchedBtn = btn('Schedule ›', () => openTeamSchedule(team), 'sc-team-sched-link');
          fullSchedBtn.setAttribute('aria-label', `Full schedule for ${team.name || team.fullName || 'team'}`);
          shell.append(item, fullSchedBtn);
          grid.append(shell);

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
    byId('scTodayBtn').hidden = dayOffset === 0;
    const hasLive = games.some(g => g.state === 'in');
    byId('scLiveDot').classList.toggle('live', hasLive);

    if (view === 'schedule') { renderSchedule(); return; }
    if (view === 'standings') { renderStandings(); return; }
    if (view === 'team') { renderTeamSchedule(); return; }
    if (view === 'search' || view === 'list') { renderBrowse(); return; }

    renderHero();

    const counts = U ? U.countGamesByLeague(games) : {};
    const filters = byId('sportFilters');
    filters.replaceChildren();
    for (const code of ['', ...LEAGUES]) {
      const c = counts[code] || { total: 0, live: 0 };
      const fBtn = btn('', () => { selected = code; index = 0; render(); });
      fBtn.setAttribute('aria-pressed', String(selected === code));
      if (c.live > 0) fBtn.append(el('span', '', 'sc-tab-live'));
      fBtn.append(document.createTextNode(code ? (SHORT_LABELS[code] || code) : 'All sports'));
      if (hasLoadedOnce && c.total > 0) fBtn.append(el('span', String(c.total), 'sc-tab-count'));
      filters.append(fBtn);
    }

    const ctxBar = byId('sportHomeContext');
    if (selected) {
      ctxBar.hidden = false;
      ctxBar.replaceChildren(
        el('span', `${LABELS[selected] || selected} · ${formatDateLabel()}`, 'sc-home-context-label'),
        btn('Full schedule ›', () => openScheduleView(selected), 'sc-inline-link'),
        ...(STANDINGS_LEAGUES.some(l => l.id === selected)
          ? [btn('Standings ›', () => openStandingsView(selected), 'sc-inline-link')]
          : [])
      );
    } else {
      ctxBar.hidden = true;
      ctxBar.replaceChildren();
    }

    if (loading && !hasLoadedOnce) {
      renderSkeletonShelves();
      return;
    }

    const rows = byId('sportRows');
    const offsets = [...rows.querySelectorAll('.sc-track')].map(n => n.scrollLeft);
    rows.replaceChildren();
    const active = visible();
    const sections = [
      ['Live now', '', active.filter(g => g.state === 'in')],
      ...LEAGUES.map(l => [LABELS[l] || l, l, active.filter(g => g.league === l && g.state !== 'in')])
    ];
    for (const [label, leagueCode, list] of sections) {
      if (!list.length) continue;
      const shelf = el('section', '', 'sc-shelf');
      const head = el('div', '', 'sc-row-head');
      const titleWrap = el('div', '', 'sc-row-title');
      titleWrap.append(el('h2', label), el('span', `${list.length}`, 'sc-row-count'));
      if (leagueCode && STANDINGS_LEAGUES.some(l => l.id === leagueCode)) {
        titleWrap.append(btn('Standings ›', () => openStandingsView(leagueCode), 'sc-inline-link sc-row-link'));
      }
      const arrows = el('div', '', 'sc-arrows');
      const track = el('div', '', 'sc-track');
      const prevBtn = btn('', () => track.scrollBy({ left: -track.clientWidth * 0.8, behavior: 'smooth' }), '', iconSvg('m15 5-7 7 7 7'));
      prevBtn.setAttribute('aria-label', 'Previous ' + label);
      const nextBtn = btn('', () => track.scrollBy({ left: track.clientWidth * 0.8, behavior: 'smooth' }), '', iconSvg('m9 5 7 7-7 7'));
      nextBtn.setAttribute('aria-label', 'Next ' + label);
      arrows.append(prevBtn, nextBtn);
      head.append(titleWrap, arrows);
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
    if (!hasLoadedOnce) render();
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
      }
      const rank = g => g.state === 'in' ? 0 : g.state === 'pre' ? 1 : 2;
      const prev = visible()[index];
      games = next.sort((a, b) => rank(a) - rank(b));
      hasLoadedOnce = true;
      if (schedLeague !== 'SOCCER' && (!schedLoadedKey || schedLoadedKey === `${date}:ALL`)) {
        schedGames = U && U.sortScheduleGames ? U.sortScheduleGames(games) : games.slice();
        schedLoadedKey = `${date}:ALL`;
      }
      index = prev ? Math.max(0, visible().slice(0, 6).findIndex(g => gameId(g) === gameId(prev))) : 0;
      render();
    } catch (err) {
      lastError = String((err && err.message) || 'Could not load sports scores.');
      hasLoadedOnce = true;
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

  window.addEventListener('glass-open-sport-game', (e) => {
    const g = e && e.detail;
    if (g && g.id) openGame(g, g.state === 'in');
  });
  try {
    const pendingRaw = localStorage.getItem('gs-pending-game-switch-v1');
    if (pendingRaw) {
      localStorage.removeItem('gs-pending-game-switch-v1');
      const pg = JSON.parse(pendingRaw);
      if (pg && pg.id) setTimeout(() => openGame(pg, pg.state === 'in'), 300);
    }
  } catch {}

  show();
})();
