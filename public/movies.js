'use strict';

(() => {
  const api = window.MovieAddon;
  const $ = id => document.getElementById(id);
  const el = (tag, cls, value) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (value) n.textContent = value;
    return n;
  };
  const icon = name => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const use = document.createElementNS(svg.namespaceURI, 'use');
    svg.setAttribute('aria-hidden', 'true');
    use.setAttribute('href', '#' + name);
    svg.append(use);
    return svg;
  };
  function button(text, symbol, fn, cls) {
    const b = el('button', cls);
    if (symbol) b.append(icon(symbol));
    if (text) b.append(document.createTextNode(text));
    b.onclick = fn;
    return b;
  }
  async function json(url, timeout = 13000) {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeout), credentials: 'omit',
      redirect: url.startsWith('https://v3-cinemeta.strem.io/') ? 'follow' : 'error', cache: 'no-store', referrerPolicy: 'no-referrer' });
    if (!res.ok) throw Error('Unavailable');
    return res.json();
  }

  // Keep the add-on setting separate from history and from the sports player.
  function device(action, value) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open('glass-movies', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('settings');
      open.onerror = open.onblocked = () => reject(Error('Storage unavailable'));
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('settings', action === 'get' ? 'readonly' : 'readwrite');
        const store = tx.objectStore('settings');
        const req = action === 'put' ? store.put(value, 'torbox') : store[action]('torbox');
        tx.oncomplete = () => { db.close(); resolve(req.result); };
        tx.onabort = () => { db.close(); reject(Error('Storage unavailable')); };
      };
    });
  }

  let secret = '';
  let shared = false;
  let retryAt = 0;
  function cooldownText() {
    return 'Torrentio is limiting requests. Try again in ' + Math.max(1, Math.ceil((retryAt - Date.now()) / 1000)) + ' seconds.';
  }
    const lookups = new Map();
  async function discover(id) {
    if (!/^tt\d{5,12}$/.test(id)) throw Error('Invalid movie.');
    if (Date.now() < retryAt) throw Error(cooldownText());
    const cached = lookups.get(id);
    if (cached && cached.until > Date.now()) return cached.data;
    const url = 'https://torrentio.strem.fun/sort=seeders|sizefilter=4GB/stream/movie/' + id + '.json';
    const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer',
      redirect: 'error', signal: AbortSignal.timeout(20000) });
    if (response.status === 429) {
      const retry = response.headers.get('Retry-After') || '';
      retryAt = Math.max(Date.now() + 60000, /^\d+$/.test(retry) ? Date.now() + Number(retry) * 1000 : Date.parse(retry) || 0);
      throw Error(cooldownText());
    }
    if (!response.ok) throw Error('Torrentio HTTP ' + response.status);
    const results = await response.json();
    const labels = new Map();
    for (const s of results.streams || []) {
      const hash = String(s.infoHash || '').toLowerCase();
      if (!/^[a-f0-9]{40}$/.test(hash) || labels.has(hash)) continue;
      const label = [s.name, s.title, s.description].join(' ');
      labels.set(hash, {
        quality: label.match(/\b(4k|2160p|1080p|720p|480p|360p)\b/i)?.[0] || 'Video',
        codec: label.match(/\b(HEVC|H[. ]?26[45]|x26[45]|AV1|MP4|MKV)\b/i)?.[0] || ''
      });
      if (labels.size === 50) break;
    }
    if (!labels.size) throw Error('Torrentio returned no matching sources under 4 GB.');
    const data = await sharedRequest('sources/' + id, { hashes: [...labels.keys()] });
    const streams = data.streams.map(s => {
      const label = labels.get(s.hash);
      return { ticket: s.ticket, cached: true, quality: label.quality,
        info: [(s.size / 1024 ** 3).toFixed(2) + ' GB', label.codec].filter(Boolean).join(' · ') };
    });
    if (lookups.size > 24) lookups.clear();
    const result = { streams };
    lookups.set(id, { data: result, until: Date.now() + 120000 });
    return result;
  }

  async function choose(s, b, id) {
    if (!s.ticket) return play(s.url, s);
    if (b.disabled) return;
    b.disabled = true;
    $('streamStatus').textContent = 'Opening cached video…';
    try {
      const result = await sharedRequest('select', { ticket: s.ticket });
      if (id === loadID) {
        $('streamStatus').textContent = 'Choose a source.';
        play(result.url, s);
      }
    } catch (error) {
      const message = String(error?.message || '');
      const safe = /^(TorBox HTTP [0-9]{3}|Shared playback HTTP [0-9]{3}|Unexpected provider response|Provider unreachable)$/.test(message) ? message : error?.name === 'TimeoutError' ? 'Request timed out' : 'Playback request failed';
      if (id === loadID) $('streamStatus').textContent = 'Could not open source. ' + safe + '.';
    } finally { b.disabled = false; }
  }

  async function sharedRequest(path, body) {
    if (path.startsWith("sources/") && Date.now() < retryAt) throw Error(cooldownText());
    const response = await fetch('/api/movies/' + path, { ...(body ? {method:'POST', headers:{'Content-Type':'application/json'},body:JSON.stringify(body)} : {}), credentials: 'same-origin',
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(25000) });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      if (response.status === 429 && Number(data.wait) > 0) {
        retryAt = Date.now() + Number(data.wait) * 1000;
        throw Error(cooldownText());
      }
      const reason = String(data.reason || '');
      const msg = /^(TorBox HTTP [0-9]{3}|Torrentio HTTP [0-9]{3}|Unexpected provider response|Provider unreachable)$/.test(reason) ? reason : 'Shared playback HTTP ' + response.status;
      throw Error(msg);
    }
    return response.json();
  }
  let providerRevision = 0;
  const stateKey = 'glass-movie-library-v1';
  let saved = [], history = [];
  try {
    const data = JSON.parse(localStorage.getItem(stateKey));
    if (Array.isArray(data?.saved)) saved = data.saved;
    if (Array.isArray(data?.history)) history = data.history;
  } catch {}
  function persist() {
    try { localStorage.setItem(stateKey, JSON.stringify({ saved, history })); }
    catch { notice('Your browser could not save the movie list and progress.'); }
  }
  function notice(text, retry) {
    $('notice').hidden = !text || $('home').hidden;
    $('notice').textContent = text;
    if (retry) $('notice').append(button('Retry', null, retry));
  }
  function connection(message) {
    if (shared) {
      $('light').classList.add('on');
      for (const node of $('config').querySelectorAll('label, input, .actions, p:not(#connection)')) node.hidden = true;
      $('connection').textContent = 'This site provides TorBox playback. Select a movie and choose Watch now. No personal key is needed.';
      return;
    }
    $('light').classList.toggle('on', Boolean(secret));
    $('forget').hidden = !secret;
    $('connection').textContent = message || (secret ? 'TorBox configuration saved.' : 'No account connected.');
    $('key').placeholder = secret ? 'Paste a replacement only to change accounts' : 'Paste your key or manifest URL';
    $('connect').textContent = secret ? 'Check connection' : 'Connect';
  }
  function settings() {
    $('key').value = '';
    connection();
    $('config').showModal();
  }
  $('settings').onclick = settings;
  $('config').onclose = () => { $('key').value = ''; };
  async function restore() {
    const revision = providerRevision;
    try {
      shared = (await sharedRequest('status')).enabled === true;
      if (shared) {
        connection();
        if ($('details').open) drawButtons();
        return;
      }
    } catch {}
    try {
      const value = await device('get');
      if (value && revision === providerRevision) secret = api.keyFrom(value);
    } catch {}
    connection();
  }
  const providerReady = restore();

  $('connect').onclick = async () => {
    let key;
    try { key = api.keyFrom($('key').value || secret); }
    catch { connection('Use a TorBox key or a Torrentio manifest containing a TorBox key.'); return; }
    const rev = ++providerRevision;
    $('key').value = '';
    $('connect').disabled = true;
    $('connection').textContent = 'Checking Torrentio…';
    try {
      const manifest = await json(api.endpoint(key));
      if (!manifest.types?.includes('movie') ||
          !manifest.resources?.some(r => (r.name || r) === 'stream')) throw Error('Movie streams unavailable');
      if (rev !== providerRevision) return;
      secret = key;
      const remember = $('remember').checked;
      try {
        await device(remember ? 'put' : 'delete', key);
        if (rev === providerRevision) connection(remember ? 'Torrentio connected. Saved on this device.' : 'Connected for this tab.');
      } catch { connection('Connected for this tab. Could not update device storage.'); }
      if ($('details').open && rev === providerRevision) drawDetails();
    } catch {
      if (rev === providerRevision) connection('Could not load a movie manifest. Check the configuration and network, then retry.');
    } finally { $('connect').disabled = false; }
  };
  $('forget').onclick = async () => {
    ++providerRevision;
    secret = '';
    $('key').value = '';
    $('sources').replaceChildren();
    if ($('details').open) drawDetails();
    try { await device('delete'); connection('Disconnected. Saved key removed.'); }
    catch { connection('Storage unavailable. Clear this site’s browser data to remove the saved key.'); }
  };
  for (const b of document.querySelectorAll('.close')) b.onclick = () => b.closest('dialog').close();

  const isSaved = m => saved.some(x => x.id === m.id);
  const resume = m => history.find(x => x.movie.id === m.id);
  function facts(m) {
    const line = el('div', 'facts');
    if (m.rating && !['N/A', '0'].includes(m.rating)) line.append(el('span', 'rating', '★ ' + m.rating));
    for (const label of [m.year, m.runtime, m.genres.slice(0, 3).join(' · ')]) {
      if (label) line.append(el('span', '', label));
    }
    return line;
  }
  function listButton(m) {
    return button(isSaved(m) ? 'In my list' : 'My list', isSaved(m) ? 'check' : 'plus', () => {
      saved = isSaved(m) ? saved.filter(x => x.id !== m.id) : [m, ...saved];
      persist();
      if ($('details').open) drawButtons();
      if (spotlight[featureIndex]?.id === m.id) feature(featureIndex);
      if (location.hash === '#library') library();
    });
  }
  function card(m) {
    const b = button('', null, () => detail(m), 'card');
    const cover = el('span', 'cover');
    if (m.poster) {
      const img = el('img');
      img.alt = '';
      img.loading = 'lazy';
      img.src = m.poster;
      img.onerror = () => img.remove();
      cover.append(img);
    }
    const progress = resume(m);
    if (progress) {
      const bar = el('progress');
      bar.max = progress.duration;
      bar.value = progress.time;
      cover.append(bar);
    }
    b.append(cover, el('strong', '', m.name), el('small', '', [m.year, m.genres[0]].filter(Boolean).join(' · ')));
    b.title = m.name;
    return b;
  }

  function shelf(name, movies) {
    const row = el('section', 'shelf');
    const header = el('div', 'rowHeading');
    const track = el('div', 'track');
    const arrows = el('div', 'arrows');
    for (const direction of [-1, 1]) {
      const b = button('', 'back', () => track.scrollBy({
        left: track.clientWidth * 0.78 * direction,
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
      }));
      b.setAttribute('aria-label', (direction < 0 ? 'Previous ' : 'More ') + name);
      arrows.append(b);
    }
    header.append(el('h2', '', name), arrows);
    track.append(...movies.map(card));
    row.append(header, track);
    return row;
  }

  let spotlight = [], featureIndex = 0;
  function feature(index) {
    const m = spotlight[index];
    if (!m) return;
    featureIndex = index;
    const art = $('backdrop');
    art.hidden = !m.background;
    art.onerror = () => { art.hidden = true; };
    if (m.background && art.src !== m.background) art.src = m.background;
    const title = el('h1', '', m.name);
    const actions = el('div', 'actions');
    actions.append(button(resume(m) ? 'Resume' : 'Watch now', 'play', () => detail(m, true), 'primary'), listButton(m));
    $('feature').replaceChildren(title, facts(m), el('p', '', m.description), actions);
    if (m.logo) {
      const img = el('img', 'logo');
      img.alt = m.name;
      img.onload = () => title.replaceChildren(img);
      img.src = m.logo;
    }
    $('dots').replaceChildren(...spotlight.map((movie, i) => {
      const b = button('', null, () => feature(i));
      b.setAttribute('aria-label', movie.name);
      b.setAttribute('aria-pressed', String(i === index));
      return b;
    }));
  }
  setInterval(() => {
    if (spotlight.length && !$('home').hidden && !document.hidden && scrollY < 100 &&
        !document.querySelector('dialog[open], #hero:focus-within, #feature:hover, #dots:hover') &&
        !matchMedia('(prefers-reduced-motion: reduce)').matches) feature((featureIndex + 1) % spotlight.length);
  }, 11000);

  async function catalog(search, genre) {
    const body = await json(api.catalogURL(search, genre));
    if (!Array.isArray(body.metas)) throw Error('No movie catalog');
    return body.metas.map(api.movie).filter(Boolean);
  }
  function recent() {
    $('recent')?.remove();
    if (history.length) {
      const row = shelf('Continue watching', history.map(h => h.movie));
      row.id = 'recent';
      $('shelves').prepend(row);
    }
  }
  async function home() {
    $('shelves').replaceChildren();
    recent();
    notice('Loading movies…');
    try {
      const movies = await catalog();
      if (!movies.length) throw Error('Empty');
      notice('');
      spotlight = movies.filter(m => m.background).slice(0, 5);
      if (!spotlight.length) spotlight = movies.slice(0, 5);
      feature(0);
      $('shelves').append(shelf('Popular movies', movies.slice(0, 24)));
    } catch {
      notice('Cinemeta is unavailable right now.', home);
      return;
    }
    for (const genre of ['Action', 'Sci-Fi', 'Comedy', 'Thriller', 'Animation', 'Documentary']) {
      const row = el('div');
      $('shelves').append(row);
      catalog('', genre).then(items => {
        if (items.length) row.replaceWith(shelf(genre, items.slice(0, 20)));
      }).catch(() => row.remove());
    }
  }
  let searchJob, searchID = 0;
  function library() {
    $('results').replaceChildren(...saved.map(card));
    $('message').textContent = saved.length ? '' : 'Add a film to My list to keep it here.';
  }
  $('query').oninput = () => {
    clearTimeout(searchJob);
    const id = ++searchID;
    const term = $('query').value.trim();
    $('results').replaceChildren();
    $('message').textContent = term ? 'Searching…' : '';
    if (!term) return;
    searchJob = setTimeout(async () => {
      try {
        const items = await catalog(term);
        if (id !== searchID) return;
        $('results').replaceChildren(...items.map(card));
        $('message').textContent = items.length ? '' : 'No matching movies.';
      } catch { if (id === searchID) $('message').textContent = 'Search failed. Try again.'; }
    }, 320);
  };
  function route() {
    ++searchID;
    clearTimeout(searchJob);
    const view = ['#search', '#library'].includes(location.hash) ? location.hash : '#home';
    for (const a of document.querySelectorAll('nav a')) {
      if (a.hash === view) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    $('home').hidden = view !== '#home';
    $('browse').hidden = view === '#home';
    $('notice').hidden = view !== '#home' || !$('notice').textContent;
    $('query').hidden = view !== '#search';
    $('viewName').textContent = view === '#library' ? 'My list' : 'Search';
    if (view === '#library') library();
    if (view === '#search') { $('query').focus(); $('query').oninput(); }
    scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);

  let selected, loadID = 0;
  function drawButtons() {
    const label = resume(selected) ? 'Resume' : 'Watch now';
    $('detailButtons').replaceChildren(button((shared || secret) ? label : 'Connect TorBox', 'play',
      (shared || secret) ? loadStreams : settings, 'primary'), listButton(selected));
  }
  function drawMetadata() {
    $('detailTitle').textContent = selected.name;
    $('description').textContent = selected.description;
    $('facts').replaceChildren(facts(selected));
    $('detailArt').hidden = !selected.background;
    if (selected.background) $('detailArt').src = selected.background;
    $('detailArt').onerror = () => { $('detailArt').hidden = true; };
  }
  function drawDetails() {
    drawMetadata();
    $('sourcePanel').hidden = true;
    $('sources').replaceChildren();
    drawButtons();
  }
  function detail(m, watch = false) {
    selected = m;
    drawDetails();
    $('details').showModal();
    $('details').scrollTop = 0;
    if ((!m.description || !m.runtime) && /^tt\d{5,12}$/.test(m.id)) {
      // Search can return only an ID, a poster and a year. Keep the selected
      // source and the viewer's scroll position intact as full details arrive.
      const url = 'https://v3-cinemeta.strem.io/meta/movie/' + m.id + '.json';
      json(url).then(data => {
        const full = api.movie(data.meta);
        if (selected !== m || !full || full.id !== m.id) return;
        for (const [field, value] of Object.entries(full)) {
          if (value && (!Array.isArray(value) || value.length)) m[field] = value;
        }
        drawMetadata();
      }).catch(() => {});
    }
    if (watch) providerReady.then(() => {
      if (selected !== m || !$('details').open) return;
      if (shared || secret) loadStreams();
      else settings();
    });
  }
  $('details').onclose = () => {
    ++loadID;
    $('sources').replaceChildren();
    selected = null;
  };
  async function loadStreams() {
    const id = ++loadID;
    const rev = providerRevision;
    $('sourcePanel').hidden = false;
    $('streamStatus').textContent = 'Checking Torrentio…';
    $('sources').replaceChildren();
    $('sourcePanel').scrollIntoView({ block: 'nearest' });
    try {
      const data = shared ? await discover(selected.id) : await json(api.endpoint(secret, selected.id), 25000);
      if (id !== loadID || rev !== providerRevision) return;
      const choices = shared ? data.streams : api.sources(data.streams);
      $('streamStatus').textContent = choices.length
        ? 'TorBox · Choose a compatible source. MP4 with H.264 works best in browsers.'
        : 'No compatible cached sources found. Try another movie.';
      choices.forEach((s, i) => {
        const b = button('', null, () => choose(s, b, id), 'source');
        b.append(el('strong', '', s.quality), el('small', '', [s.cached ? 'Cached' : '', s.info].filter(Boolean).join(' · ')), icon('play'));
        b.title = 'Play source ' + (i + 1);
        $('sources').append(b);
      });
    } catch (err) {
      if (id !== loadID || rev !== providerRevision) return;
      $('streamStatus').textContent = shared ? 'Could not load sources. ' + err.message : 'Could not load sources. Check your connection and TorBox settings.';
    }
    $('sources').append(button('Add-on settings', 'sliders', settings, 'source'));
    $('sourcePanel').scrollIntoView({ block: 'nearest' });
  }

  const cinemaFrame = $('cinemaFrame');
  let playingMovie = null;
  function saveProgress(time, duration, ended) {
    if (!playingMovie || !Number.isFinite(duration) || !duration || time < 5) return;
    history = history.filter(item => item.movie.id !== playingMovie.id);
    if (!ended && time < duration * .96) {
      history.unshift({ movie: playingMovie, time, duration });
    }
    history = history.slice(0, 20);
    persist();
  }
  function closeCinema() {
    if (cinemaFrame) cinemaFrame.src = 'about:blank';
    if ($('cinema').open) $('cinema').close();
  }
  function play(url, meta) {
    playingMovie = selected;
    const start = resume(selected)?.time || 0;
    const id = (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
    const label = [meta?.cached ? 'Cached' : '', meta?.info].filter(Boolean).join(' · ') || selected.name;
    const payload = {
      isMovie: true,
      title: selected.name,
      league: selected.year ? 'MOVIE · ' + selected.year : 'MOVIE',
      startTime: start,
      streams: [{
        url,
        name: label,
        resolution: meta?.quality || 'HD',
        type: 'video',
        isLive: false,
        streamType: 'BUFFERED'
      }],
      selectedIndex: 0
    };
    try { localStorage.setItem('glass-scores-stream-' + id, JSON.stringify(payload)); } catch {}
    cinemaFrame.src = '/stream-player.html?session=' + encodeURIComponent(id);
    if (!$('cinema').open) $('cinema').showModal();
  }
  window.addEventListener('message', event => {
    if (event.origin !== location.origin || !event.data) return;
    if (event.data.type === 'glass-scores-nuvio-player-close') {
      closeCinema();
    } else if (event.data.type === 'glass-scores-movie-progress') {
      saveProgress(Number(event.data.time), Number(event.data.duration), Boolean(event.data.ended));
    }
  });
  $('cinema').onclose = () => {
    if (cinemaFrame) cinemaFrame.src = 'about:blank';
    recent();
    if (selected) drawButtons();
    if (selected?.id === spotlight[featureIndex]?.id) feature(featureIndex);
    playingMovie = null;
  };
  route();
  void home();
})();
