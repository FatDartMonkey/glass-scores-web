'use strict';
(() => {
  const byId = id => document.getElementById(id);
  if (!byId('scoresPanel') || !window.widget || !window.GlassFormat) return;
  const home = document.createElement('section');
  home.id = 'sportsCinema';
  home.setAttribute('aria-label', 'Sports home');
  home.innerHTML = `
    <div class="stadium">
      <div class="field"></div>
      <header>
        <strong class="wordmark">GLASS <span>SCORES</span></strong>
        <nav aria-label="Browse"><button aria-current="page" id="sportsTop">Sports</button><a href="/movies.html">Movies</a><button id="allScores">Scores</button></nav>
        <button id="sportMulti">▦ &nbsp; MultiView</button>
      </header>
      <div id="sportHero" aria-live="off"><div class="spotText"><small>GLASS SCORES</small><h1>Today in sports</h1><p>Loading matchups…</p></div></div>
      <div id="sportDots"></div>
    </div>
    <nav id="sportFilters" aria-label="Filter matchups"></nav>
    <div id="sportRows"></div>
    <button id="sportMore">All leagues &amp; standings &nbsp; ›</button>`;
  document.body.append(home);
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.id = 'sportsHomeReturn';
  trigger.textContent = '‹ Sports';
  document.querySelector('.header .actions')?.prepend(trigger);
  const leagues = ['NBA', 'NFL', 'CFB', 'CBB', 'MLB', 'SOCCER', 'UFC'];
  const labels = { CFB: 'College football', CBB: 'College basketball', SOCCER: 'Soccer', UFC: 'MMA' };
  const name = t => t.fullName || t.name || t.abbr || '';
  const text = (tag, str, cls) => {
    const n = document.createElement(tag);
    n.textContent = str;
    if (cls) n.className = cls;
    return n;
  };
  function button(label, fn, cls) {
    const b = text('button', label, cls);
    b.type = 'button';
    b.onclick = fn;
    return b;
  }
  let selected = '', games = [], index = 0, loading = false, pending;
  const identity = g => g.league + '-' + g.id;
  const visible = () => games.filter(g => !selected || selected === g.league);
  function hide() {
    home.hidden = true;
    clearTimeout(pending);
    sessionStorage.setItem('glass-sports-screen', 'scores');
  }
  function show() {
    home.hidden = false;
    sessionStorage.removeItem('glass-sports-screen');
    home.scrollTo(0, 0);
    load();
  }
  trigger.onclick = show;
  byId('allScores').onclick = hide;
  byId('sportMore').onclick = hide;
  byId('sportsTop').onclick = () => { selected = ''; index = 0; render(); home.scrollTo(0, 0); };
  byId('sportMulti').onclick = () => { hide(); byId('multiViewBtn').click(); };
  function openGame(g, watch) {
    hide();
    const drawer = byId('closeSettingsBtn');
    if (drawer && !byId('settingsDrawer')?.hidden) drawer.click();
    document.querySelector('.app-rail [data-home-view="scores"]')?.click();
    document.querySelector('.league-sidebar [data-tab="' + g.league + '"]')?.click();
    const start = Date.now();
    function find() {
      if (!home.hidden) return;
      const tile = [...document.querySelectorAll('#list .card')].find(c => c.__glassScoresGameId === String(g.id));
      if (tile) {
        const play = tile.querySelector('.game-watch-btn');
        if (watch && play && !play.hidden && !play.disabled && play.getClientRects().length) play.click();
        else tile.click();
      } else if (Date.now() - start < 7000) pending = setTimeout(find, 140);
    }
    pending = setTimeout(find, 120);
  }
  function logo(t) {
    const fallback = text('b', t.abbr || name(t).slice(0, 3));
    const url = t.logo || t.logoUrl || t.logoDark || t.logoLight;
    if (!url) return fallback;
    const img = document.createElement('img');
    img.alt = '';
    img.onerror = () => img.replaceWith(fallback);
    img.src = url;
    return img;
  }
  function status(g) {
    if (g.state === 'post') return 'Final';
    const start = new Date(g.date || g.startTime);
    if (g.state === 'in') return 'Live · ' + (g.shortDetail || g.displayClock || 'In progress');
    return isNaN(start) ? g.shortDetail || 'Scheduled' : start.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});
  }
  function color(t, fallback) {
    const hex = String(t.color || t.primaryColor || '').replace('#', '');
    return /^[a-f0-9]{6}$/i.test(hex) && !/^(0{6}|f{6})$/i.test(hex) ? '#' + hex : fallback;
  }
  function feature() {
    const items = visible().slice(0, 6);
    const area = byId('sportHero');
    const dots = byId('sportDots');
    dots.replaceChildren();
    const g = items[index] || items[0];
    const copy = text('div', '', 'spotText');
    if (!g) {
      copy.append(text('small', 'GLASS SCORES'), text('h1', selected ? labels[selected] || selected : 'Today in sports'),
        text('p', 'No matchups available for today.'), button('Browse schedules', hide, 'whiteAction'));
      area.replaceChildren(copy);
      return;
    }
    home.style.setProperty('--visitor', color(g.away, '#3365ae'));
    home.style.setProperty('--host', color(g.home, '#b55236'));
    const art = text('div', '', 'matchArt');
    art.append(logo(g.away), text('i', 'VS'), logo(g.home));
    const heading = text('h1', '');
    heading.append(text('span', name(g.away)), text('span', name(g.home)));
    const actions = text('div', '', 'spotActions');
    if (g.state === 'in') actions.append(button('▶  Watch live', () => openGame(g, true), 'whiteAction'));
    actions.append(button('Match details', () => openGame(g, false), g.state === 'in' ? '' : 'whiteAction'));
    copy.append(text('small', (labels[g.league] || g.league) + '   /   ' + status(g), g.state === 'in' ? 'onAir' : ''), heading);
    if (g.state !== 'pre' && g.away.score != null && g.home.score != null) copy.append(text('p', g.away.abbr + '  ' + g.away.score + '    –    ' + g.home.score + '  ' + g.home.abbr));
    copy.append(actions);
    area.replaceChildren(art, copy);
    items.forEach((item, i) => {
      const b = button('', () => { index = i; feature(); });
      b.setAttribute('aria-label', name(item.away) + ' vs ' + name(item.home));
      b.setAttribute('aria-pressed', String(g === item));
      dots.append(b);
    });
  }
  function card(g) {
    const b = button('', () => openGame(g, false), 'gamePoster');
    b.style.setProperty('--team', color(g.home, '#4475ad'));
    const cover = text('span', '', 'sportCover');
    cover.append(text('small', status(g), g.state === 'in' ? 'onAir' : ''));
    for (const t of [g.away, g.home]) {
      const line = text('span', '', 'sideLine');
      line.append(logo(t), text('strong', t.name || t.abbr || name(t)), text('b', g.state === 'pre' ? '' : String(t.score ?? '')));
      cover.append(line);
    }
    b.append(cover, text('strong', name(g.away) + ' vs ' + name(g.home), 'gameTitle'), text('span', (labels[g.league] || g.league) + ' · ' + status(g), 'gameFoot'));
    return b;
  }
  function render() {
    feature();
    const filters = byId('sportFilters');
    filters.replaceChildren();
    for (const code of ['', ...leagues]) {
      const b = button(labels[code] || code || 'All sports', () => { selected = code; index = 0; render(); });
      b.setAttribute('aria-pressed', String(selected === code));
      filters.append(b);
    }
    const rows = byId('sportRows');
    const offsets = [...rows.querySelectorAll('.gameTrack')].map(n => n.scrollLeft);
    rows.replaceChildren();
    const active = visible();
    const sections = [['Live now', active.filter(g => g.state === 'in')], ...leagues.map(l => [labels[l] || l, active.filter(g => g.league === l && g.state !== 'in')])];
    for (const [label, list] of sections) {
      if (!list.length) continue;
      const row = text('section', '', 'sportRow');
      const head = text('div', '', 'sportHead');
      const track = text('div', '', 'gameTrack');
      head.append(text('h2', label));
      for (const d of [-1, 1]) {
        const b = button(d < 0 ? '‹' : '›', () => track.scrollBy({left: d * track.clientWidth * .8, behavior: 'smooth'}));
        b.setAttribute('aria-label', (d < 0 ? 'Previous ' : 'More ') + label);
        head.append(b);
      }
      track.append(...list.map(card));
      row.append(head, track);
      rows.append(row);
      track.scrollLeft = offsets[rows.children.length - 1] || 0;
    }
  }
  async function load() {
    if (loading || home.hidden || document.hidden) return;
    loading = true;
    try {
      const date = window.GlassFormat.toEspnDate(new Date());
      const data = await Promise.allSettled(leagues.map(code => window.widget.fetchLeagueScores(code, date)));
      const next = data.flatMap((r, i) => (r.value?.games || []).filter(g => g.home && g.away).map(g => ({...g, league: leagues[i]})));
      const rank = g => g.state === 'in' ? 0 : g.state === 'pre' ? 1 : 2;
      const prev = visible()[index];
      if (next.length || !games.length) games = next.sort((a,b) => rank(a) - rank(b));
      index = prev ? Math.max(0, visible().slice(0,6).findIndex(g => identity(g) === identity(prev))) : 0;
      render();
    } finally { loading = false; }
  }
  setInterval(load, 45000);
  document.addEventListener('visibilitychange', load);
  setInterval(() => {
    const count = Math.min(visible().length,6);
    if (count < 2 || home.hidden || document.hidden || home.scrollTop > 50 || home.matches(':focus-within') ||
        matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    index = (index + 1) % count;
    feature();
  }, 12000);
  if (sessionStorage.getItem('glass-sports-screen') === 'scores' && location.hash !== '#sports') hide();
  else show();
})();
