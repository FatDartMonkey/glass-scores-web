(() => {
  const key = 'glass-preferences-v1';
  const prefs = window.glassOptions = { start: 'ask', resume: true, rotate: true };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem(key))); } catch {}
  function save() {
    try { localStorage.setItem(key, JSON.stringify(prefs)); } catch {}
  }

  const root = ['/', '/index', '/index.html'].includes(location.pathname);
  const landing = root && !location.hash && !location.search;
  if (landing && prefs.start === 'movies') {
    location.replace('/movies.html');
    return;
  }

  document.addEventListener('DOMContentLoaded', () => {
    const header = document.querySelector(root ? '#sportsCinema header' : 'body > header');
    if (!header) return;
    const tools = document.createElement('div');
    tools.className = 'gs-tools';
    const multi = document.getElementById('sportMulti');
    if (multi) tools.append(multi);
    const open = document.createElement('button');
    open.type = 'button';
    open.id = 'gsOpen';
    open.title = 'Options';
    open.setAttribute('aria-label', 'Options');
    open.setAttribute('aria-haspopup', 'dialog');
    open.innerHTML = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 7h4m5 0h9M3 17h10m5 0h3"/><circle cx="9" cy="7" r="2.5"/><circle cx="15" cy="17" r="2.5"/></svg><span>Options</span>';
    tools.append(open);
    header.append(tools);

    const panel = document.createElement('dialog');
    panel.id = 'gsPanel';
    panel.setAttribute('aria-labelledby', 'gsTitle');
    document.body.append(panel);
    const brand = '<small>GLASS STREAMS</small>';
    function setup() {
      if (!root) return location.assign('/#setup');
      const drawer = document.getElementById('settingsDrawer');
      if (drawer?.hidden) document.getElementById('settingsBtn')?.click();
      document.getElementById('closeSettingsBtn')?.focus();
    }

    open.onclick = () => {
      panel.oncancel = null;
      panel.innerHTML = brand + `
        <h2 id="gsTitle">Options</h2>
        <label>Start page<select id="gsStart">
          <option value="ask">Ask each time</option>
          <option value="movies">Movies</option>
          <option value="sports">Sports</option>
        </select></label>
        <label>Resume movies and shows<input type="checkbox" id="gsResume"></label>
        <label>Rotate featured titles and games<input type="checkbox" id="gsRotate"></label>
        <button id="gsSetup">Sports setup <span> · Leagues and teams</span></button>
        <button class="gs-done">Done</button>`;
      const start = panel.querySelector('select');
      start.value = prefs.start;
      start.onchange = () => { prefs.start = start.value; save(); };
      for (const [id, prop] of [['gsResume','resume'], ['gsRotate','rotate']]) {
        const input = document.getElementById(id);
        input.checked = prefs[prop];
        input.onchange = () => { prefs[prop] = input.checked; save(); };
      }
      panel.querySelector('#gsSetup').onclick = () => { panel.close(); setup(); };
      panel.querySelector('.gs-done').onclick = () => panel.close();
      panel.showModal();
    };

    if (root && location.hash === '#setup') {
      history.replaceState(null, '', '/#sports');
      setup();
    } else if (landing && prefs.start === 'ask') {
      panel.innerHTML = brand + `
        <h2 id="gsTitle">What do you want to watch?</h2>
        <button id="gsMovies"><strong>Movies &amp; shows</strong><span>Browse titles or pick up where you left off</span></button>
        <button id="gsSports"><strong>Sports</strong><span>Follow teams and watch live games</span></button>
        <label>Remember my choice<input type="checkbox" checked></label>`;
      panel.oncancel = event => event.preventDefault();
      function choose(section) {
        if (panel.querySelector('input').checked) { prefs.start = section; save(); }
        if (section === 'movies') return location.replace('/movies.html');
        panel.close();
        setup();
      }
      panel.querySelector('#gsMovies').onclick = () => choose('movies');
      panel.querySelector('#gsSports').onclick = () => choose('sports');
      panel.showModal();
    }
  });
})();
