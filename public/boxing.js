'use strict';

(() => {
  const STYLE_ID = 'glass-boxing-system-style';
  const PANEL_ID = 'boxingDatabasePanel';
  const NAV_ATTR = 'data-boxing-nav';
  const state = {
    loaded: false,
    loading: false,
    error: '',
    dashboard: null,
    body: 'wbc',
    division: '',
    women: false,
    searchRequest: 0,
    selectedFighter: null,
    selectedBout: null
  };

  const esc = (value) => String(value ?? '').replace(/[&<>\"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', "'": '&#39;'
  }[char]));

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      #${PANEL_ID}{padding:0 22px 42px;overflow:auto;height:100%;box-sizing:border-box}
      .boxing-shell{max-width:1500px;margin:0 auto}
      .boxing-hero{display:flex;align-items:flex-end;justify-content:space-between;gap:18px;padding:24px 0 18px;position:sticky;top:0;z-index:5;background:linear-gradient(to bottom,var(--panel-bg,#11151d) 78%,transparent)}
      .boxing-kicker{font-size:11px;letter-spacing:.16em;font-weight:800;opacity:.66;text-transform:uppercase}
      .boxing-title{font-size:32px;line-height:1.05;font-weight:900;margin:5px 0 7px}
      .boxing-subtitle{max-width:760px;opacity:.72;font-size:13px;line-height:1.5}
      .boxing-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
      .boxing-btn,.boxing-select,.boxing-search{border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.055);color:inherit;border-radius:10px;min-height:38px;box-sizing:border-box}
      .boxing-btn{padding:0 13px;font-weight:800;cursor:pointer}.boxing-btn:hover{background:rgba(255,255,255,.10)}
      .boxing-btn.primary{background:rgba(70,140,255,.18);border-color:rgba(90,155,255,.38)}
      .boxing-status{min-height:20px;font-size:12px;opacity:.7;margin:2px 0 14px}
      .boxing-grid{display:grid;grid-template-columns:minmax(0,1.45fr) minmax(320px,.9fr);gap:14px}
      .boxing-card{background:rgba(255,255,255,.045);border:1px solid rgba(255,255,255,.08);border-radius:16px;padding:16px;min-width:0;box-shadow:0 12px 35px rgba(0,0,0,.10)}
      .boxing-card.wide{grid-column:1/-1}.boxing-card-head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:12px}.boxing-card-title{font-weight:900;font-size:14px}.boxing-card-meta{font-size:11px;opacity:.55}
      .boxing-stat-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:14px}
      .boxing-stat{padding:14px;border-radius:13px;background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.06)}
      .boxing-stat-label{font-size:10px;letter-spacing:.11em;font-weight:800;opacity:.56}.boxing-stat-value{font-size:21px;font-weight:900;margin-top:5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.boxing-stat-detail{font-size:11px;opacity:.55;margin-top:3px}
      .boxing-search-row{display:flex;gap:8px;margin-bottom:12px}.boxing-search{flex:1;padding:0 12px;outline:none}.boxing-search:focus{border-color:rgba(90,155,255,.55)}
      .boxing-filter-row{display:flex;gap:7px;flex-wrap:wrap;margin-bottom:12px}.boxing-filter{border:1px solid rgba(255,255,255,.09);background:transparent;color:inherit;border-radius:999px;padding:7px 10px;font-size:11px;font-weight:800;cursor:pointer}.boxing-filter.active{background:rgba(70,140,255,.18);border-color:rgba(90,155,255,.4)}
      .boxing-fight-list{display:grid;gap:8px}.boxing-fight{display:grid;grid-template-columns:82px minmax(0,1fr) auto;gap:10px;align-items:center;padding:11px 10px;border-radius:12px;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.055);cursor:pointer}.boxing-fight:hover{background:rgba(255,255,255,.065)}
      .boxing-fight-date{font-size:11px;font-weight:800;opacity:.62}.boxing-fight-names{font-weight:850;line-height:1.3}.boxing-fight-names span{display:block}.boxing-fight-vs{font-size:9px;letter-spacing:.1em;opacity:.45}.boxing-fight-result{text-align:right;font-size:11px;font-weight:850}.boxing-fight-method{display:block;opacity:.58;font-size:10px;margin-top:2px}
      .boxing-rankings{display:grid;grid-template-columns:minmax(180px,.35fr) minmax(0,1fr);gap:12px}.boxing-rank-nav{display:flex;flex-direction:column;gap:6px}.boxing-rank-nav button{text-align:left}.boxing-rank-table{min-width:0}.boxing-rank-row{display:grid;grid-template-columns:42px minmax(0,1fr) 90px;gap:8px;align-items:center;padding:8px 10px;border-bottom:1px solid rgba(255,255,255,.055);font-size:12px}.boxing-rank-row.head{font-size:9px;letter-spacing:.12em;font-weight:900;opacity:.5;text-transform:uppercase}.boxing-rank-no{font-weight:900;opacity:.6}.boxing-rank-name{font-weight:800}.boxing-rank-country{font-size:10px;opacity:.52}.boxing-champ{font-size:10px;font-weight:900;padding:4px 6px;border-radius:6px;background:rgba(250,190,70,.12);color:#f2c56b;justify-self:end}
      .boxing-search-results{display:grid;gap:7px;margin-top:8px}.boxing-fighter-result{display:flex;align-items:center;gap:10px;padding:10px;border-radius:10px;background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.055);cursor:pointer}.boxing-fighter-result:hover{background:rgba(255,255,255,.065)}.boxing-avatar{width:36px;height:36px;border-radius:50%;display:grid;place-items:center;background:rgba(70,140,255,.14);font-weight:900;font-size:11px}.boxing-fighter-copy{min-width:0}.boxing-fighter-name{font-weight:850}.boxing-fighter-meta{font-size:10px;opacity:.55;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .boxing-profile{display:grid;grid-template-columns:1fr 1.2fr;gap:14px}.boxing-profile-hero{padding:16px;border-radius:13px;background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.06)}.boxing-profile-name{font-size:24px;font-weight:950}.boxing-profile-nick{opacity:.62;margin:3px 0 13px}.boxing-record{display:flex;gap:8px;flex-wrap:wrap}.boxing-record-chip{padding:8px 10px;border-radius:9px;background:rgba(255,255,255,.045);font-size:11px}.boxing-record-chip strong{font-size:16px;margin-right:4px}.boxing-profile-meta{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:13px}.boxing-meta-item{font-size:10px;opacity:.58}.boxing-meta-item strong{display:block;color:inherit;opacity:1;font-size:12px;margin-top:2px}.boxing-back{margin-bottom:10px}
      .boxing-empty{padding:18px;text-align:center;opacity:.58;font-size:12px;border:1px dashed rgba(255,255,255,.1);border-radius:12px}.boxing-error{padding:14px;border-radius:12px;background:rgba(220,70,70,.09);border:1px solid rgba(220,90,90,.18);font-size:12px}.boxing-error strong{display:block;margin-bottom:4px}.boxing-source{font-size:10px;opacity:.45;margin-top:12px}.boxing-source a{color:inherit}
      .boxing-table-scroll{overflow:auto}.boxing-table{width:100%;border-collapse:collapse;font-size:11px}.boxing-table th,.boxing-table td{text-align:left;padding:8px 7px;border-bottom:1px solid rgba(255,255,255,.055);white-space:nowrap}.boxing-table th{font-size:9px;letter-spacing:.1em;opacity:.5}.boxing-table td:first-child{font-weight:850}.boxing-title-pill{display:inline-block;padding:3px 6px;border-radius:6px;background:rgba(250,190,70,.1);font-size:9px;margin:2px 3px 2px 0}
      @media (max-width:1050px){.boxing-grid,.boxing-profile{grid-template-columns:1fr}.boxing-stat-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.boxing-rankings{grid-template-columns:1fr}.boxing-rank-nav{flex-direction:row;overflow:auto}.boxing-rank-nav button{white-space:nowrap}}
      @media (max-width:700px){#${PANEL_ID}{padding:0 12px 28px}.boxing-hero{align-items:flex-start;flex-direction:column}.boxing-title{font-size:26px}.boxing-fight{grid-template-columns:65px minmax(0,1fr);}.boxing-fight-result{grid-column:2;text-align:left}.boxing-stat-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
      body.theme-light #${PANEL_ID} .boxing-card,body.theme-light #${PANEL_ID} .boxing-stat,body.theme-light #${PANEL_ID} .boxing-fight,body.theme-light #${PANEL_ID} .boxing-fighter-result,body.theme-light #${PANEL_ID} .boxing-profile-hero{background:rgba(0,0,0,.035);border-color:rgba(0,0,0,.08)}
      .boxing-nav-link{display:flex!important;align-items:center;gap:9px;width:100%;text-align:left}.boxing-nav-link .league-mark{width:20px;text-align:center}
    `;
    document.head.append(style);
  }

  function createNavLink() {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'league-link boxing-nav-link';
    button.setAttribute(NAV_ATTR, 'true');
    button.title = 'Boxing database, rankings, fighters and fight results';
    button.innerHTML = '<span class="league-mark" aria-hidden="true">🥊</span><span>Boxing</span>';
    return button;
  }

  function mountNav() {
    const sidebars = [document.querySelector('.league-sidebar'), document.getElementById('mobileSportsDrawer')];
    sidebars.forEach((sidebar) => {
      if (!sidebar || sidebar.querySelector(`[${NAV_ATTR}]`)) return;
      const motorsports = sidebar.querySelector('.motorsports-sport-link');
      const button = createNavLink();
      if (motorsports && motorsports.parentNode === sidebar) motorsports.after(button);
      else sidebar.append(button);
    });
  }

  function mountPanel() {
    if (document.getElementById(PANEL_ID)) return document.getElementById(PANEL_ID);
    const main = document.getElementById('dashboardMain');
    if (!main) return null;
    const panel = document.createElement('section');
    panel.id = PANEL_ID;
    panel.className = 'home-view-panel';
    panel.hidden = true;
    panel.innerHTML = '<div class="boxing-shell"></div>';
    main.append(panel);
    return panel;
  }

  function panel() { return document.getElementById(PANEL_ID); }
  function root() { return panel()?.querySelector('.boxing-shell') || null; }

  function hideBoxing() {
    const p = panel();
    if (p) p.hidden = true;
    document.body.classList.remove('boxing-active');
    document.querySelectorAll(`[${NAV_ATTR}]`).forEach((button) => button.classList.remove('active'));
  }

  async function showBoxing() {
    const p = panel();
    if (!p) return;
    document.querySelectorAll('.dashboard-main > .home-view-panel').forEach((other) => {
      if (other !== p) { other.hidden = true; other.style.removeProperty('display'); }
    });
    const mainTabs = document.querySelector('.main-view-tabs');
    if (mainTabs) mainTabs.style.display = 'none';
    p.hidden = false;
    document.body.classList.add('boxing-active');
    document.querySelectorAll(`[${NAV_ATTR}]`).forEach((button) => button.classList.add('active'));
    if (!state.loaded) await loadDashboard(); else renderDashboard();
  }

  function restoreMainTabs() {
    const mainTabs = document.querySelector('.main-view-tabs');
    if (mainTabs) mainTabs.style.removeProperty('display');
  }

  function bindNavigation() {
    document.addEventListener('click', (event) => {
      const boxingButton = event.target.closest(`[${NAV_ATTR}]`);
      if (boxingButton) {
        event.preventDefault();
        event.stopPropagation();
        restoreMainTabs();
        showBoxing();
        return;
      }
      if (state.loaded || panel()) {
        const leavesBoxing = event.target.closest('.league-link, .main-view-tab, .motorsports-sport-link, .rail-btn');
        if (leavesBoxing && !event.target.closest(`[${NAV_ATTR}]`)) hideBoxing();
      }
    }, true);
  }

  function fmtDate(value, includeYear = false) {
    const date = new Date(value || '');
    if (!Number.isFinite(date.getTime())) return 'Date TBA';
    return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', ...(includeYear ? { year: 'numeric' } : {}) }).format(date);
  }

  function fmtDateTime(value) {
    const date = new Date(value || '');
    if (!Number.isFinite(date.getTime())) return 'Time TBA';
    return new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(date);
  }

  function initials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    return (parts.slice(0, 2).map((part) => part[0]).join('') || 'BX').toUpperCase();
  }

  function fighterRecord(fighter) {
    const r = fighter?.record || {};
    const base = `${Number(r.wins || 0)}-${Number(r.losses || 0)}-${Number(r.draws || 0)}`;
    return Number(r.noContests || 0) ? `${base}-${Number(r.noContests)}` : base;
  }

  function apiErrorMessage(response) {
    return response?.error?.message || response?.message || 'Boxing data is temporarily unavailable.';
  }

  async function getJson(url) {
    const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } });
    let payload = null;
    try { payload = await response.json(); } catch (_) {}
    if (!response.ok || payload?.ok === false) {
      const error = new Error(apiErrorMessage(payload));
      error.payload = payload;
      error.status = response.status;
      throw error;
    }
    return payload;
  }

  function loading(text = 'Loading boxing data…') {
    const r = root();
    if (!r) return;
    r.innerHTML = `<div class="boxing-card"><div class="boxing-empty">${esc(text)}</div></div>`;
  }

  async function loadDashboard(force = false) {
    if (state.loading) return;
    state.loading = true;
    state.error = '';
    if (!state.loaded || force) loading(force ? 'Refreshing the boxing database…' : 'Loading the boxing database…');
    try {
      state.dashboard = await getJson('/api/boxing/dashboard' + (force ? '?force=1' : ''));
      state.loaded = true;
      renderDashboard();
    } catch (error) {
      state.error = error.message || 'Could not load boxing data.';
      renderDashboard();
    } finally {
      state.loading = false;
    }
  }

  function section(title, content, metaText = '') {
    return `<section class="boxing-card"><div class="boxing-card-head"><div class="boxing-card-title">${esc(title)}</div>${metaText ? `<div class="boxing-card-meta">${esc(metaText)}</div>` : ''}</div>${content}</section>`;
  }

  function fightRow(fight, upcoming = false) {
    const a = fight?.a?.name || 'Fighter A';
    const b = fight?.b?.name || 'Fighter B';
    const result = upcoming ? (fight?.weightClass || 'Upcoming') : [fight?.winner, fight?.method, fight?.resultRound ? 'R' + fight.resultRound : ''].filter(Boolean).join(' · ');
    const titles = (fight?.titles || []).map((title) => `<span class="boxing-title-pill">${esc(title)}</span>`).join('');
    return `<button type="button" class="boxing-fight" data-bout-id="${esc(fight?.id || '')}">
      <div class="boxing-fight-date">${esc(fmtDate(fight?.date, true))}</div>
      <div class="boxing-fight-names"><span>${esc(a)}</span><span class="boxing-fight-vs">VS</span><span>${esc(b)}</span>${titles ? `<div>${titles}</div>` : ''}</div>
      <div class="boxing-fight-result">${esc(result || '—')}<span class="boxing-fight-method">${esc(fight?.event || fight?.venue || '')}</span></div>
    </button>`;
  }

  function rankingsData() {
    const rows = state.dashboard?.rankings?.data;
    return Array.isArray(rows) ? rows : [];
  }

  function currentRankingGroups() {
    const rows = rankingsData();
    return rows.filter((row) => String(row.body || '').toLowerCase() === state.body &&
      (!state.women || row.women === true) &&
      (!state.division || String(row.division || '').toLowerCase() === state.division.toLowerCase()));
  }

  function rankingDivisionOptions() {
    const divisions = [...new Set(rankingsData().filter((row) => String(row.body || '').toLowerCase() === state.body && (!state.women || row.women === true)).map((row) => row.division).filter(Boolean))];
    return divisions.sort((a, b) => String(a).localeCompare(String(b)));
  }

  function renderRankings() {
    const groups = currentRankingGroups();
    const bodies = ['wbc','wba','ibf','wbo','board','bxr','bxp','bxs'];
    const nav = bodies.map((body) => `<button type="button" class="boxing-filter ${state.body === body ? 'active' : ''}" data-boxing-body="${body}">${body.toUpperCase()}</button>`).join('');
    const divisions = rankingDivisionOptions();
    const select = `<select class="boxing-select" id="boxingDivisionSelect"><option value="">All divisions</option>${divisions.map((division) => `<option value="${esc(division)}" ${state.division === division ? 'selected' : ''}>${esc(division)}</option>`).join('')}</select>`;
    const groupMarkup = groups.length ? groups.map((group) => {
      const entries = Array.isArray(group.entries) ? group.entries : [];
      const champion = group.champion?.name || '';
      return `<div class="boxing-table-scroll"><div class="boxing-rank-row head"><span>#</span><span>${esc(group.division || 'Division')}</span><span>CHAMPION</span></div>
        <div class="boxing-rank-row"><span>—</span><span class="boxing-rank-name">${esc(champion || 'Vacant')}</span><span>${champion ? '<span class="boxing-champ">CHAMPION</span>' : '—'}</span></div>
        ${entries.slice(0, 15).map((entry) => `<div class="boxing-rank-row"><span class="boxing-rank-no">${esc(entry.rank)}</span><span><span class="boxing-rank-name">${esc(entry.name)}</span>${entry.country ? `<span class="boxing-rank-country"> · ${esc(entry.country)}</span>` : ''}</span><span>${entry.rank === 0 ? '<span class="boxing-champ">CHAMP</span>' : ''}</span></div>`).join('')}</div>`;
    }).join('') : '<div class="boxing-empty">No rankings matched this filter.</div>';
    return `<div class="boxing-filter-row">${nav}</div><div class="boxing-filter-row">${select}<button type="button" class="boxing-filter ${state.women ? 'active' : ''}" id="boxingWomenToggle">Women</button></div><div class="boxing-rankings"><div class="boxing-rank-nav">${groups.map((group) => `<button type="button" class="boxing-filter" data-boxing-division="${esc(group.division || '')}">${esc(group.division || 'Division')}</button>`).join('') || '<span class="boxing-card-meta">Choose a sanctioning body.</span>'}</div><div class="boxing-rank-table">${groupMarkup}</div></div>`;
  }

  function renderDashboard() {
    const r = root();
    if (!r) return;
    if (state.error) {
      r.innerHTML = `<div class="boxing-hero"><div><div class="boxing-kicker">BOXING DATABASE</div><div class="boxing-title">Boxing</div><div class="boxing-subtitle">Professional boxing results, upcoming fights, rankings and fighter profiles.</div></div></div><div class="boxing-error"><strong>Boxing data is not available yet.</strong>${esc(state.error)}<div class="boxing-source">Server setup: add <b>BOXING_API_KEY</b> to your Render Environment. The API key stays server-side and is never sent to the browser.</div></div>`;
      return;
    }
    const d = state.dashboard || {};
    const upcoming = Array.isArray(d.upcoming?.data) ? d.upcoming.data : [];
    const today = Array.isArray(d.today?.data) ? d.today.data : [];
    const yesterday = Array.isArray(d.yesterday?.data) ? d.yesterday.data : [];
    const ranked = rankingsData();
    const divisions = [...new Set(ranked.map((row) => row.division).filter(Boolean))].length;
    const fighters = ranked.reduce((sum, row) => sum + (Array.isArray(row.entries) ? row.entries.length : 0), 0);
    const titleFights = upcoming.filter((fight) => Array.isArray(fight.titles) && fight.titles.length).length;

    r.innerHTML = `<div class="boxing-hero"><div><div class="boxing-kicker">BOXING DATABASE</div><div class="boxing-title">Boxing</div><div class="boxing-subtitle">A dedicated boxing hub with current cards, recent results, sanctioning-body rankings, fighter search and deep career profiles.</div></div><div class="boxing-actions"><button type="button" class="boxing-btn primary" id="boxingRefreshBtn">Refresh</button></div></div>
      <div class="boxing-status">${state.loading ? 'Refreshing…' : `Updated ${esc(new Date(d.updatedAt || Date.now()).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))} · API data is UTC; display times use your local timezone.`}</div>
      <div class="boxing-stat-grid">
        <div class="boxing-stat"><div class="boxing-stat-label">UPCOMING</div><div class="boxing-stat-value">${upcoming.length}</div><div class="boxing-stat-detail">next 14 days</div></div>
        <div class="boxing-stat"><div class="boxing-stat-label">RECENT RESULTS</div><div class="boxing-stat-value">${today.length + yesterday.length}</div><div class="boxing-stat-detail">today + yesterday</div></div>
        <div class="boxing-stat"><div class="boxing-stat-label">TITLE FIGHTS</div><div class="boxing-stat-value">${titleFights}</div><div class="boxing-stat-detail">scheduled cards</div></div>
        <div class="boxing-stat"><div class="boxing-stat-label">RANKING LISTS</div><div class="boxing-stat-value">${ranked.length}</div><div class="boxing-stat-detail">${divisions} divisions · ${fighters} entries</div></div>
      </div>
      <div class="boxing-grid">
        ${section('Upcoming fights', upcoming.length ? `<div class="boxing-fight-list">${upcoming.slice(0, 10).map((fight) => fightRow(fight, true)).join('')}</div>` : '<div class="boxing-empty">No upcoming fights were returned.</div>', 'next 14 days')}
        ${section('Latest results', (today.length || yesterday.length) ? `<div class="boxing-fight-list">${today.concat(yesterday).slice(0, 10).map((fight) => fightRow(fight, false)).join('')}</div>` : '<div class="boxing-empty">No recent results were returned.</div>', 'today + yesterday')}
        <section class="boxing-card wide"><div class="boxing-card-head"><div class="boxing-card-title">Find a fighter</div><div class="boxing-card-meta">Search the Boxing Data API</div></div><div class="boxing-search-row"><input id="boxingFighterSearch" class="boxing-search" type="search" autocomplete="off" placeholder="Search a boxer — e.g. Naoya Inoue, Canelo Alvarez"><button type="button" class="boxing-btn" id="boxingFighterSearchBtn">Search</button></div><div id="boxingFighterResults" class="boxing-search-results"></div></section>
        <section class="boxing-card wide"><div class="boxing-card-head"><div class="boxing-card-title">World rankings</div><div class="boxing-card-meta">WBC · WBA · IBF · WBO · independent ratings</div></div><div id="boxingRankingsContainer">${renderRankings()}</div></section>
      </div>
      <div class="boxing-source">Primary source: Boxing Data API. Its documented dataset covers professional, amateur, Olympic, women's and bare-knuckle records, rankings and officials; access depth depends on the configured plan.</div>`;
    bindDashboardEvents();
  }

  function bindDashboardEvents() {
    document.getElementById('boxingRefreshBtn')?.addEventListener('click', () => loadDashboard(true));
    const input = document.getElementById('boxingFighterSearch');
    const run = () => searchFighters(input?.value || '');
    document.getElementById('boxingFighterSearchBtn')?.addEventListener('click', run);
    input?.addEventListener('keydown', (event) => { if (event.key === 'Enter') run(); });
    document.querySelectorAll('[data-bout-id]').forEach((button) => button.addEventListener('click', () => openBout(button.dataset.boutId)));
    document.querySelectorAll('[data-boxing-body]').forEach((button) => button.addEventListener('click', () => { state.body = button.dataset.boxingBody; state.division = ''; renderDashboard(); }));
    document.getElementById('boxingDivisionSelect')?.addEventListener('change', (event) => { state.division = event.target.value; renderDashboard(); });
    document.getElementById('boxingWomenToggle')?.addEventListener('click', () => { state.women = !state.women; state.division = ''; renderDashboard(); });
  }

  async function searchFighters(query) {
    const input = document.getElementById('boxingFighterSearch');
    const results = document.getElementById('boxingFighterResults');
    const q = String(query || '').trim();
    if (!results) return;
    if (q.length < 2) { results.innerHTML = '<div class="boxing-empty">Enter at least two characters.</div>'; return; }
    const request = ++state.searchRequest;
    results.innerHTML = '<div class="boxing-empty">Searching fighters…</div>';
    try {
      const payload = await getJson('/api/boxing/fighters?q=' + encodeURIComponent(q));
      if (request !== state.searchRequest) return;
      const rows = Array.isArray(payload.data) ? payload.data : [];
      results.innerHTML = rows.length ? rows.slice(0, 12).map((fighter) => `<button type="button" class="boxing-fighter-result" data-fighter-id="${esc(fighter.id)}"><span class="boxing-avatar">${esc(initials(fighter.name))}</span><span class="boxing-fighter-copy"><span class="boxing-fighter-name">${esc(fighter.name)}</span><span class="boxing-fighter-meta">${esc([fighterRecord(fighter), fighter.division, fighter.country].filter(Boolean).join(' · '))}</span></span></button>`).join('') : '<div class="boxing-empty">No fighters matched that search.</div>';
      results.querySelectorAll('[data-fighter-id]').forEach((button) => button.addEventListener('click', () => openFighter(button.dataset.fighterId)));
    } catch (error) {
      results.innerHTML = `<div class="boxing-error"><strong>Fighter search unavailable</strong>${esc(error.message)}<div class="boxing-source">Fighter search requires the Live plan or higher on Boxing Data API.</div></div>`;
    }
  }

  async function openFighter(id) {
    const r = root();
    if (!r) return;
    r.innerHTML = '<div class="boxing-empty">Loading fighter profile and bout history…</div>';
    try {
      const [profile, bouts, next] = await Promise.allSettled([
        getJson('/api/boxing/fighters/' + encodeURIComponent(id)),
        getJson('/api/boxing/fighters/' + encodeURIComponent(id) + '/bouts'),
        getJson('/api/boxing/fighters/' + encodeURIComponent(id) + '/next')
      ]);
      if (profile.status !== 'fulfilled') throw profile.reason;
      const fighter = profile.value.data;
      const history = bouts.status === 'fulfilled' && Array.isArray(bouts.value.data) ? bouts.value.data : [];
      const upcoming = next.status === 'fulfilled' && Array.isArray(next.value.data) ? next.value.data : [];
      r.innerHTML = `<div class="boxing-hero"><div><button type="button" class="boxing-btn boxing-back" id="boxingBack">← Back to Boxing</button><div class="boxing-kicker">FIGHTER PROFILE</div><div class="boxing-title">${esc(fighter.name)}</div><div class="boxing-subtitle">${esc([fighter.division, fighter.country].filter(Boolean).join(' · ') || 'Professional boxer')}</div></div></div><div class="boxing-profile"><section class="boxing-profile-hero"><div class="boxing-profile-name">${esc(fighter.name)}</div>${fighter.nickname ? `<div class="boxing-profile-nick">“${esc(fighter.nickname)}”</div>` : ''}<div class="boxing-record"><span class="boxing-record-chip"><strong>${esc(fighterRecord(fighter))}</strong> record</span><span class="boxing-record-chip"><strong>${esc(fighter.record?.insideDistance ?? '—')}</strong> inside distance</span>${fighter.rating != null ? `<span class="boxing-record-chip"><strong>${esc(fighter.rating)}</strong> rating</span>` : ''}</div><div class="boxing-profile-meta">${[['Division',fighter.division],['Country',fighter.country],['Born',fighter.born],['Birthplace',fighter.birthplace],['Height',fighter.height],['Reach',fighter.reach],['Stance',fighter.stance],['Pro since',fighter.proSince]].map(([label,value]) => `<div class="boxing-meta-item">${esc(label)}<strong>${esc(value || '—')}</strong></div>`).join('')}</div></section>${section('Career record', history.length ? `<div class="boxing-table-scroll"><table class="boxing-table"><thead><tr><th>DATE</th><th>OPPONENT</th><th>RESULT</th><th>METHOD</th><th>ROUND</th><th>VENUE</th></tr></thead><tbody>${history.slice(0, 30).map((bout) => `<tr><td>${esc(fmtDate(bout.date,true))}</td><td>${esc(bout.a?.id === fighter.id ? bout.b?.name : bout.a?.name || 'Opponent')}</td><td>${esc(bout.winner || '—')}</td><td>${esc(bout.method || '—')}</td><td>${esc(bout.resultRound || '—')}</td><td>${esc(bout.venue || '—')}</td></tr>`).join('')}</tbody></table></div>` : '<div class="boxing-empty">No bout history returned.</div>', `${history.length} bouts returned`)}</div><div class="boxing-grid"><section class="boxing-card wide"><div class="boxing-card-head"><div class="boxing-card-title">Next fights</div></div>${upcoming.length ? `<div class="boxing-fight-list">${upcoming.map((fight) => fightRow(fight,true)).join('')}</div>` : '<div class="boxing-empty">No upcoming fights are currently linked to this fighter.</div>'}</section></div>`;
      document.getElementById('boxingBack')?.addEventListener('click', renderDashboard);
      document.querySelectorAll('[data-bout-id]').forEach((button) => button.addEventListener('click', () => openBout(button.dataset.boutId)));
    } catch (error) {
      r.innerHTML = `<div class="boxing-error"><strong>Fighter profile unavailable</strong>${esc(error.message)}<div class="boxing-source">Fighter profiles, career bouts and next-fight data require the Live plan or higher.</div></div><button type="button" class="boxing-btn" id="boxingBackError">← Back</button>`;
      document.getElementById('boxingBackError')?.addEventListener('click', renderDashboard);
    }
  }

  async function openBout(id) {
    if (!id) return;
    try {
      const payload = await getJson('/api/boxing/bouts/' + encodeURIComponent(id));
      const bout = payload.data || {};
      const modal = document.createElement('div');
      modal.className = 'boxing-modal-overlay';
      modal.innerHTML = `<div class="boxing-modal boxing-card"><div class="boxing-card-head"><div><div class="boxing-kicker">FIGHT DETAIL</div><div class="boxing-card-title">${esc(bout.a?.name || 'Fighter A')} vs ${esc(bout.b?.name || 'Fighter B')}</div></div><button type="button" class="boxing-btn" data-close>Close</button></div><div class="boxing-profile-meta">${[['Date',fmtDate(bout.date,true)],['Result',bout.winner],['Method',bout.method],['Round',bout.resultRound],['Weight class',bout.weightClass],['Venue',bout.venue],['Promoter',bout.promoter],['Referee',bout.referee]].map(([label,value]) => `<div class="boxing-meta-item">${esc(label)}<strong>${esc(value || '—')}</strong></div>`).join('')}</div>${(bout.titles||[]).length ? `<div style="margin-top:14px">${bout.titles.map((title) => `<span class="boxing-title-pill">${esc(title)}</span>`).join('')}</div>` : ''}</div>`;
      const style = document.createElement('style');
      style.textContent = '.boxing-modal-overlay{position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.68);display:grid;place-items:center;padding:18px}.boxing-modal{width:min(720px,100%);max-height:90vh;overflow:auto}.boxing-modal .boxing-card-head{margin-bottom:0}';
      modal.append(style);
      document.body.append(modal);
      modal.addEventListener('click', (event) => { if (event.target === modal || event.target.closest('[data-close]')) modal.remove(); });
    } catch (error) {
      window.alert(error.message || 'Could not load fight details.');
    }
  }

  function init() {
    injectStyles();
    mountNav();
    mountPanel();
    bindNavigation();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
