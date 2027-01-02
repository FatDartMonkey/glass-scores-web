'use strict';

(() => {
  const api = window.MovieAddon;
  const $ = id => document.getElementById(id);
  const el = (tag, cls, value) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (value != null && value !== '') n.textContent = value;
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
    b.type = 'button';
    if (symbol) b.append(icon(symbol));
    if (text) b.append(document.createTextNode(text));
    b.onclick = fn;
    return b;
  }
  function timeoutSignal(ms) {
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      return AbortSignal.timeout(ms);
    }
    const ctrl = new AbortController();
    setTimeout(() => ctrl.abort(), ms);
    return ctrl.signal;
  }
  function sourceSortPrefs() {
    const opts = window.glassOptions || {};
    const mode = opts.streamMode || 'best';
    const preferMp4 = mode === 'mp4' || (mode === 'best' && opts.preferMp4 !== false);
    return { ...opts, preferMp4 };
  }
  async function json(url, timeout = 13000) {
    const res = await fetch(url, {
      signal: timeoutSignal(timeout),
      credentials: 'omit',
      redirect: url.startsWith('https://v3-cinemeta.strem.io/') ? 'follow' : 'error',
      cache: 'no-store',
      referrerPolicy: 'no-referrer'
    });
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

  // ---- Rotten Tomatoes score fetching (real Wikidata/OMDb/RT via /api/movies/ratings) ----
  const rtCache = new Map();
  const rtPending = new Set();
  const rtQueued = new Map();
  let rtFlushTimer = null;

  function makeRtIcon(fresh) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    if (fresh) {
      const body = document.createElementNS(svg.namespaceURI, 'circle');
      body.setAttribute('cx', '12');
      body.setAttribute('cy', '13.5');
      body.setAttribute('r', '7.6');
      body.setAttribute('fill', '#fa320a');
      const stem = document.createElementNS(svg.namespaceURI, 'path');
      stem.setAttribute('d', 'M12 6c0-1.6 1-2.8 2.2-3.2M12 6.5 9.2 4.8l1.6 2.8-2.8.6 3 .9L12 11l1-1.9 3-.9-2.8-.6 1.6-2.8Z');
      stem.setAttribute('fill', '#2db43e');
      svg.append(body, stem);
    } else {
      const splat = document.createElementNS(svg.namespaceURI, 'path');
      splat.setAttribute('d', 'm12 3 2.1 4.4 4.9-1.2-2.2 4.3 4.2 2.9-4.7 1.3.7 4.9-4.3-2.5L9.2 21l.2-4.9-4.8-.9 3.6-3.4-2.1-4.5 4.7 1.6Z');
      splat.setAttribute('fill', '#46be4f');
      svg.append(splat);
    }
    return svg;
  }

  function makeRtPill(rating, compact = false) {
    if (!rating || !Number.isInteger(rating.rt)) return null;
    const cls = compact
      ? ('scorePill ' + (rating.fresh ? 'rt-fresh' : 'rt-rotten'))
      : ('rtBadge ' + (rating.fresh ? 'fresh' : 'rotten'));
    const pill = el('span', cls);
    pill.append(makeRtIcon(rating.fresh), document.createTextNode(rating.rt + '%'));
    pill.title = (rating.certified ? 'Certified Fresh · ' : '') + 'Rotten Tomatoes: ' + rating.rt + '%';
    return pill;
  }

  function renderCardScores(cardEl, item) {
    const host = cardEl.querySelector('.cardScores');
    if (!host) return;
    host.replaceChildren();
    const rt = rtCache.get(item.id);
    const rtPill = makeRtPill(rt, true);
    if (rtPill) {
      host.append(rtPill);
    } else if (item.rating && !['N/A', '0', '0.0'].includes(item.rating)) {
      host.append(el('span', 'scorePill imdb', '★ ' + item.rating));
    }
  }

  function paintRatingsForIds(ids) {
    const idSet = new Set(ids);
    for (const cardEl of document.querySelectorAll('.card[data-imdb-id]')) {
      const id = cardEl.dataset.imdbId;
      if (!idSet.has(id)) continue;
      const item = cardItems.get(cardEl);
      if (item) renderCardScores(cardEl, item);
    }
    const heroItem = previewItem || spotlight[featureIndex];
    if (heroItem && idSet.has(heroItem.id) && !$('home').hidden) {
      const existingFacts = $('feature').querySelector('.facts');
      if (existingFacts) existingFacts.replaceWith(facts(heroItem));
    }
    if (selected && idSet.has(selected.id) && $('details').open) {
      drawMetadata();
    }
  }

  async function flushRatings() {
    rtFlushTimer = null;
    const entries = [...rtQueued.entries()].slice(0, 40);
    const batch = entries.map(([id, meta]) => {
      rtQueued.delete(id);
      rtPending.add(id);
      return meta;
    });
    const batchIds = batch.map(b => b.id);
    if (!batchIds.length) return;
    try {
      const res = await fetch('/api/movies/ratings', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: batch }),
        signal: timeoutSignal(15000)
      });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        const ratings = (data && data.ratings) || {};
        for (const id of batchIds) {
          const entry = ratings[id];
          if (entry && Number.isInteger(Number(entry.rt))) {
            rtCache.set(id, {
              rt: Number(entry.rt),
              fresh: Boolean(entry.fresh ?? entry.rt >= 60),
              certified: Boolean(entry.certified)
            });
          } else {
            rtCache.set(id, null);
          }
        }
        paintRatingsForIds(batchIds);
      } else {
        for (const id of batchIds) rtCache.set(id, null);
      }
    } catch {
      // Leave uncached so a later hover can retry once online.
    } finally {
      for (const id of batchIds) rtPending.delete(id);
      if (rtQueued.size && !rtFlushTimer) rtFlushTimer = setTimeout(flushRatings, 220);
    }
  }

  function queueRatings(input, immediate = false) {
    let added = false;
    for (const raw of Array.isArray(input) ? input : [input]) {
      const isObj = raw && typeof raw === 'object';
      const id = isObj ? String(raw.id || '') : String(raw || '');
      if (!/^tt\d{5,12}$/.test(id)) continue;
      if (rtCache.has(id) || rtPending.has(id) || rtQueued.has(id)) continue;
      rtQueued.set(id, isObj
        ? { id, name: raw.name || '', year: raw.year || '', type: raw.type === 'series' ? 'series' : 'movie' }
        : { id });
      added = true;
    }
    if (!added) return;
    if (immediate) {
      if (rtFlushTimer) clearTimeout(rtFlushTimer);
      void flushRatings();
    } else if (!rtFlushTimer) {
      rtFlushTimer = setTimeout(flushRatings, 240);
    }
  }

  // ---- Smooth hover background crossfade (Hero + full-page Ambient Backdrop) ----
  const ambientWrap = $('ambientBackdrop');
  const ambientLayers = [$('ambientImgA'), $('ambientImgB')];
  let ambientActiveIdx = 0;
  let ambientUrl = '';

  const heroLayers = [$('backdrop'), $('backdropAlt')];
  let heroActiveIdx = 0;
  let heroUrl = '';
  let hoverLeaveTimer = null;
  let hoveringCard = false;

  function crossfadeLayer(layers, currentIdx, currentUrl, nextUrl, hideWhenEmpty = false) {
    if (!nextUrl) {
      if (hideWhenEmpty) {
        layers.forEach(img => { img.classList.remove('visible'); img.hidden = true; });
      }
      return { idx: currentIdx, url: '' };
    }
    if (nextUrl === currentUrl) {
      layers[currentIdx].hidden = false;
      layers[currentIdx].classList.add('visible');
      return { idx: currentIdx, url: currentUrl };
    }
    const nextIdx = currentIdx === 0 ? 1 : 0;
    const incoming = layers[nextIdx];
    const outgoing = layers[currentIdx];
    incoming.hidden = false;
    incoming.onload = () => {
      if (incoming.dataset.targetUrl !== nextUrl) return;
      incoming.classList.add('visible');
      outgoing.classList.remove('visible');
    };
    incoming.onerror = () => {
      if (incoming.dataset.targetUrl === nextUrl) incoming.classList.remove('visible');
    };
    incoming.dataset.targetUrl = nextUrl;
    incoming.src = nextUrl;
    if (incoming.complete && incoming.naturalWidth > 0) {
      incoming.classList.add('visible');
      outgoing.classList.remove('visible');
    }
    return { idx: nextIdx, url: nextUrl };
  }

  function setHeroBackground(url) {
    const res = crossfadeLayer(heroLayers, heroActiveIdx, heroUrl, url, true);
    heroActiveIdx = res.idx;
    heroUrl = res.url;
  }

  function setAmbientBackground(url) {
    if (!ambientWrap) return;
    if (!url) {
      ambientWrap.classList.remove('active');
      return;
    }
    const res = crossfadeLayer(ambientLayers, ambientActiveIdx, ambientUrl, url, false);
    ambientActiveIdx = res.idx;
    ambientUrl = res.url;
    ambientWrap.classList.add('active');
  }

  function previewHoverBackground(item) {
    if (hoverLeaveTimer) { clearTimeout(hoverLeaveTimer); hoverLeaveTimer = null; }
    hoveringCard = true;
    previewItem = item;
    const art = item.background || item.poster;
    if (art) {
      setAmbientBackground(art);
      if (!$('home').hidden) setHeroBackground(art);
    }
    if (!$('home').hidden) {
      renderHeroContent(item);
    }
  }

  function restoreHoverBackground() {
    if (hoverLeaveTimer) clearTimeout(hoverLeaveTimer);
    hoverLeaveTimer = setTimeout(() => {
      hoverLeaveTimer = null;
      hoveringCard = false;
      previewItem = null;
      const spot = spotlight[featureIndex];
      if (!$('home').hidden && spot) {
        setHeroBackground(spot.background || spot.poster || '');
        renderHeroContent(spot);
      }
      if (!$('home').hidden && scrollY < 180) setAmbientBackground('');
      else if (!$('home').hidden) setAmbientBackground(spot?.background || spot?.poster || '');
      else setAmbientBackground('');
    }, 240);
  }

  // ---- TorBox / Torrentio stream lookup ----
  let secret = '';
  let shared = false;
  let retryAt = 0;
  function cooldownText() {
    return 'Torrentio is limiting requests. Try again in ' + Math.max(1, Math.ceil((retryAt - Date.now()) / 1000)) + ' seconds.';
  }

  function parseTorrentioEpisodeSize(text) {
    const m = /💾\s*([\d.,]+)\s*(GB|MB)/i.exec(String(text || ''));
    if (!m) return '';
    const val = m[1].replace(',', '.');
    return val + ' ' + m[2].toUpperCase();
  }

  function lookupKey(item, ep) {
    if (item.type === 'series' && ep) return 'series:' + item.id + ':' + ep.season + ':' + ep.episode;
    return 'movie:' + item.id;
  }

  function movieResolution(stream) {
    const label = [stream.behaviorHints?.filename, stream.name, stream.title, stream.description]
      .filter(Boolean).join(' ').replace(/_/g, ' ');
    const match = label.match(/\b(4k|uhd|(?:2160|1440|1080|900|720|576|540|480|360|240)p)\b/i);
    if (match) return /^uhd$/i.test(match[1]) ? '4K' : match[1];
    const dimensions = label.match(/\b\d{3,4}\s*[x×]\s*(\d{3,4})\b/i);
    return dimensions ? dimensions[1] + 'p' : 'Video';
  }

  // Keep only format hints. Never pass raw provider titles, file paths or URLs
  // to the source picker. Prefer the file name over release/folder names.
  function mediaHints(stream) {
    const label = [stream.behaviorHints?.filename, stream.title, stream.description, stream.name]
      .filter(Boolean).join(' ').replace(/_/g, ' ');
    const lang = window.AudioLanguage;
    const qTags = lang ? lang.qualityTags(label) : [];
    const video = label.match(/\b(HEVC|H[. ]?26[45]|x26[45]|AV1|AVC)\b/i)?.[0] || '';
    const container = label.match(/\b(mp4|m4v|mkv|webm|mov|avi)\b/i)?.[1]?.toUpperCase() || '';
    const sound = label.match(/\b(?:true[ .-]?hd|dts(?:[ .-]?hd(?:[ .-]?ma)?)?|e[ .-]?ac[ .-]?3|ac[ .-]?3|ddp|dd\+|dd(?=[ .-]?[257][.]\d)|atmos|(?:he[ .-]?)?aac(?:[ .-]?lc)?|flac|opus|mp3)(?=[^a-z]|$)/i);
    const audio = sound ? sound[0].toUpperCase().replace(/[ .-]/g, '') : '';
    const tail = sound ? label.slice(sound.index + sound[0].length, sound.index + sound[0].length + 16) : '';
    const channels = tail.match(/^[ .-]*([1257][.][01]|[268]ch|stereo)(?!\d)/i)?.[1] ||
      label.match(/\b(stereo|[268]ch|[57]\.1)\b/i)?.[1] || '';
    const parts = [];
    const seen = new Set();
    for (const part of [...qTags, video, container, audio, channels]) {
      if (!part) continue;
      const key = part.toLowerCase().replace(/[ .-]/g, '');
      if (seen.has(key)) continue;
      seen.add(key);
      parts.push(part);
    }
    return parts.join(' · ');
  }

  const lookups = new Map();
  async function discover(item, ep) {
    const isSeries = item.type === 'series' && ep;
    if (!/^tt\d{5,12}$/.test(item.id)) throw Error('Invalid title.');
    if (Date.now() < retryAt) throw Error(cooldownText());
    const key = lookupKey(item, ep);
    const cached = lookups.get(key);
    if (cached && cached.until > Date.now()) return cached.data;

    const targetPath = isSeries
      ? 'series/' + item.id + ':' + ep.season + ':' + ep.episode
      : 'movie/' + item.id;
    const url = 'https://torrentio.strem.fun/sort=seeders|sizefilter=6GB/stream/' + targetPath + '.json';
    const response = await fetch(url, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      signal: timeoutSignal(20000)
    });
    if (response.status === 429) {
      const retry = response.headers.get('Retry-After') || '';
      retryAt = Math.max(Date.now() + 60000, /^\d+$/.test(retry) ? Date.now() + Number(retry) * 1000 : Date.parse(retry) || 0);
      throw Error(cooldownText());
    }
    if (!response.ok) throw Error('Torrentio HTTP ' + response.status);
    const results = await response.json();
    const resRank = q => {
      const m = String(q || '').toLowerCase();
      if (m === '4k' || m === '2160p') return 2160;
      const n = parseInt(m, 10);
      return Number.isFinite(n) ? n : 0;
    };
    const audioLang = window.AudioLanguage;
    const labels = new Map();
    for (const s of results.streams || []) {
      const hash = String(s.infoHash || '').toLowerCase();
      if (!/^[a-f0-9]{40}$/.test(hash) || labels.has(hash)) continue;
      const langText = [s.behaviorHints?.filename, s.name, s.title, s.description].filter(Boolean).join(' ');
      labels.set(hash, {
        quality: movieResolution(s),
        formats: mediaHints(s),
        rawText: langText,
        langRank: audioLang ? audioLang.englishLanguageRank(langText) : 2,
        langTag: audioLang ? audioLang.languageLabel(langText) : '',
        epSize: isSeries ? parseTorrentioEpisodeSize(s.title || s.description) : ''
      });
      if (labels.size === 50) break;
    }
    if (!labels.size) throw Error('Torrentio returned no matching sources under 6 GB.');
    const sourcePath = isSeries
      ? 'sources/' + item.id + ':' + ep.season + ':' + ep.episode
      : 'sources/' + item.id;
    const data = await sharedRequest(sourcePath, { hashes: [...labels.keys()] });
    const streams = data.streams.map(s => {
      const label = labels.get(s.hash);
      const sizeText = s.isPack
        ? (label.epSize || (s.size / 1024 ** 3).toFixed(2) + ' GB')
        : (s.size / 1024 ** 3).toFixed(2) + ' GB';
      const sizeBytes = s.isPack ? 0 : (Number(s.size) || 0);
      const score = audioLang
        ? audioLang.qualityScore(label.rawText, label.quality, sizeBytes)
        : undefined;
      const isCam = audioLang ? audioLang.isCamStream({ info: label.rawText, quality: label.quality }) : false;
      const qualityTier = audioLang ? audioLang.streamQualityTier({ info: label.rawText, quality: label.quality, isCam }) : 0;
      return {
        ticket: s.ticket,
        cached: true,
        quality: label.quality,
        langRank: label.langRank,
        qualityScore: score,
        sizeBytes,
        isCam,
        qualityTier,
        info: [sizeText, label.langTag, label.formats, s.isPack ? 'Season pack' : ''].filter(Boolean).join(' · ')
      };
    });
    if (audioLang) {
      streams.sort((a, b) => audioLang.compareSources(a, b, sourceSortPrefs()));
    } else {
      streams.sort((a, b) => resRank(b.quality) - resRank(a.quality));
    }
    if (lookups.size > 36) lookups.clear();
    const result = { streams };
    lookups.set(key, { data: result, until: Date.now() + 120000 });
    return result;
  }

  let movieChoices = [];
  let activeMovieSourceIndex = 0;
  let playingItem = null;
  let playingEpisode = null;

  async function choose(s, b, id, idx = 0, overrideStartTime = null) {
    activeMovieSourceIndex = idx;
    if (!s.ticket) {
      play(s.url, s, idx, overrideStartTime);
      return true;
    }
    if (b && b.disabled) return false;
    if (b) b.disabled = true;
    $('streamStatus').textContent = 'Loading…';
    try {
      const result = await sharedRequest('select', { ticket: s.ticket });
      if (id === loadID) {
        $('streamStatus').textContent = '';
        play(result.url, { ...s, mimeType: result.mimeType || s.mimeType || '' }, idx, overrideStartTime);
        return true;
      }
    } catch (error) {
      const message = String(error?.message || '');
      const safe = /^(TorBox HTTP [0-9]{3}|Shared playback HTTP [0-9]{3}|Unexpected provider response|Provider unreachable)$/.test(message)
        ? message
        : error?.name === 'TimeoutError' ? 'Request timed out' : 'Playback request failed';
      if (id === loadID) $('streamStatus').textContent = 'Could not open source. ' + safe + '.';
    } finally {
      if (b) b.disabled = false;
    }
    return false;
  }

  async function sharedRequest(path, body) {
    if (path.startsWith('sources/') && Date.now() < retryAt) throw Error(cooldownText());
    const response = await fetch('/api/movies/' + path, {
      ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      signal: timeoutSignal(25000)
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      if (response.status === 429 && Number(data.wait) > 0) {
        retryAt = Date.now() + Number(data.wait) * 1000;
        throw Error(cooldownText());
      }
      const reason = String(data.reason || '');
      const msg = /^(TorBox HTTP [0-9]{3}|Torrentio HTTP [0-9]{3}|Unexpected provider response|Provider unreachable)$/.test(reason)
        ? reason
        : 'Shared playback HTTP ' + response.status;
      throw Error(msg);
    }
    return response.json();
  }

  // ---- Local library, episode tracking, watched movies & recent searches ----
  const discoverApi = window.MovieDiscover;
  let providerRevision = 0;
  const stateKey = 'glass-movie-library-v1';
  let saved = [], history = [], episodeState = {}, watchedMovies = {}, recentSearches = [], collections = [];
  let activeCollectionId = 'all';

  function loadLibraryFromStorage() {
    try {
      const data = JSON.parse(localStorage.getItem(stateKey));
      saved = Array.isArray(data?.saved) ? data.saved.map(x => ({ ...x, type: x.type === 'series' ? 'series' : 'movie' })) : [];
      history = Array.isArray(data?.history)
        ? data.history.map(h => h?.movie ? { ...h, movie: { ...h.movie, type: h.movie.type === 'series' ? 'series' : 'movie' } } : null).filter(Boolean)
        : [];
      episodeState = (data?.episodeState && typeof data.episodeState === 'object') ? data.episodeState : {};
      watchedMovies = (data?.watchedMovies && typeof data.watchedMovies === 'object') ? data.watchedMovies : {};
      recentSearches = Array.isArray(data?.recentSearches) ? data.recentSearches.filter(x => typeof x === 'string' && x.trim()).slice(0, 6) : [];
      collections = Array.isArray(data?.collections)
        ? data.collections.filter(c => c && c.id && c.name && Array.isArray(c.items))
        : [];
    } catch {}
  }
  loadLibraryFromStorage();

  function persist() {
    try { localStorage.setItem(stateKey, JSON.stringify({ saved, history, episodeState, watchedMovies, recentSearches, collections })); }
    catch { notice('Your browser could not save your list and watch progress.'); }
  }

  window.addEventListener('glass-library-updated', () => {
    loadLibraryFromStorage();
    recent();
    if (location.hash === '#library') library();
    if (discoverState?.mode === 'franchise') renderFranchiseGrid();
    if (selected && $('details').open) { drawButtons(); drawMetadata(); renderSeasonPanel(); }
  });

  const catalogPool = new Map();
  function rememberItems(items) {
    for (const item of Array.isArray(items) ? items : []) {
      if (item?.id) catalogPool.set(item.id, item);
    }
    if (catalogPool.size > 600) {
      const keep = [...catalogPool.entries()].slice(-400);
      catalogPool.clear();
      for (const [k, v] of keep) catalogPool.set(k, v);
    }
  }
  function bindHorizontalWheel(container) {
    if (!container || container.dataset.wheelBound) return;
    container.dataset.wheelBound = '1';
    container.addEventListener('wheel', event => {
      if (container.scrollWidth <= container.clientWidth) return;
      if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
        const prev = container.scrollLeft;
        container.scrollLeft += event.deltaY;
        if (container.scrollLeft !== prev) event.preventDefault();
      }
    }, { passive: false });
  }

  function epKey(s, e) { return s + ':' + e; }
  function shortEpLabel(ep) { return ep ? ('S' + ep.season + ' E' + ep.episode) : ''; }
  function getShowState(showId) {
    if (!episodeState[showId]) episodeState[showId] = { watched: {}, progress: {}, last: null };
    return episodeState[showId];
  }
  function isEpisodeWatched(showId, s, e) {
    return Boolean(episodeState[showId]?.watched?.[epKey(s, e)]);
  }
  function getEpisodeProgress(showId, s, e) {
    return episodeState[showId]?.progress?.[epKey(s, e)] || null;
  }
  function markEpisodeWatched(showId, s, e) {
    const st = getShowState(showId);
    st.watched[epKey(s, e)] = true;
    delete st.progress[epKey(s, e)];
    persist();
  }

  function pickDefaultEpisode(showId, seasons) {
    const regular = seasons.filter(g => g.season > 0);
    const pool = regular.length ? regular : seasons;
    if (!pool.length) return null;
    const flat = pool.flatMap(g => g.episodes);
    if (!flat.length) return null;
    const st = episodeState[showId];
    if (st?.last) {
      const lastEp = flat.find(x => x.season === st.last.season && x.episode === st.last.episode);
      if (lastEp) {
        if (!isEpisodeWatched(showId, lastEp.season, lastEp.episode)) return lastEp;
        const idx = flat.indexOf(lastEp);
        if (idx >= 0 && idx + 1 < flat.length) return flat[idx + 1];
        return lastEp;
      }
    }
    return flat.find(x => !isEpisodeWatched(showId, x.season, x.episode)) || flat[0];
  }

  function getNextEpisode(seasons, curSeason, curEpisode) {
    const regular = seasons.filter(g => g.season > 0);
    const pool = regular.length ? regular : seasons;
    const flat = pool.flatMap(g => g.episodes);
    const idx = flat.findIndex(x => x.season === curSeason && x.episode === curEpisode);
    if (idx >= 0 && idx + 1 < flat.length) return flat[idx + 1];
    return null;
  }

  function notice(text, retry) {
    $('notice').hidden = !text || $('home').hidden;
    $('notice').textContent = text;
    if (retry) $('notice').append(button('Retry', null, retry));
  }

  function connection(message) {
    if (shared) {
      $('light')?.classList.add('on');
      for (const node of $('config').querySelectorAll('label, input, .actions, p:not(#connection)')) node.hidden = true;
      $('connection').textContent = 'This site provides TorBox playback for movies and shows. No personal key is needed.';
      return;
    }
    $('light')?.classList.toggle('on', Boolean(secret));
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
  if ($('settings')) $('settings').onclick = settings;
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
      if (!manifest.types?.some(t => t === 'movie' || t === 'series') ||
          !manifest.resources?.some(r => (r.name || r) === 'stream')) throw Error('Streams unavailable');
      if (rev !== providerRevision) return;
      secret = key;
      const remember = $('remember').checked;
      try {
        await device(remember ? 'put' : 'delete', key);
        if (rev === providerRevision) connection(remember ? 'Torrentio connected. Saved on this device.' : 'Connected for this tab.');
      } catch { connection('Connected for this tab. Could not update device storage.'); }
      if ($('details').open && rev === providerRevision) drawDetails();
    } catch {
      if (rev === providerRevision) connection('Could not load the add-on manifest. Check the configuration and network, then retry.');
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

  function facts(m, interactive = false) {
    const line = el('div', 'facts');
    const rt = makeRtPill(rtCache.get(m.id), false);
    if (rt) {
      line.append(rt);
    } else if (m.rating && !['N/A', '0', '0.0'].includes(m.rating)) {
      line.append(el('span', 'rating', '★ ' + m.rating));
    }
    const typeLabel = m.type === 'series' ? 'Show' : '';
    for (const label of [typeLabel, m.year, m.runtime]) {
      if (label) line.append(el('span', '', label));
    }
    if (m.type !== 'series' && watchedMovies[m.id]) {
      line.append(el('span', 'watchedTag', 'Watched'));
    }
    const genres = (m.genres || []).slice(0, 3);
    if (genres.length) {
      if (interactive && discoverApi) {
        const gWrap = el('span', '');
        genres.forEach((g, idx) => {
          if (idx > 0) gWrap.append(document.createTextNode(' · '));
          const btn = el('button', 'genreLink', g);
          btn.type = 'button';
          btn.title = 'Browse ' + g;
          btn.onclick = () => {
            if ($('details').open) $('details').close();
            openDiscover({ mode: 'genre', genre: g, feed: 'top', sort: 'popular', minRating: 0, decade: 'all' });
          };
          gWrap.append(btn);
        });
        line.append(gWrap);
      } else {
        line.append(el('span', '', genres.join(' · ')));
      }
    }
    return line;
  }

  function listButton(m) {
    return button(isSaved(m) ? 'In my list' : 'My list', isSaved(m) ? 'check' : 'plus', () => {
      saved = isSaved(m) ? saved.filter(x => x.id !== m.id) : [m, ...saved];
      persist();
      if ($('details').open) drawButtons();
      const activeHero = previewItem || spotlight[featureIndex];
      if (activeHero?.id === m.id) renderHeroContent(activeHero);
      if (location.hash === '#library') library();
    });
  }

  const cardItems = new WeakMap();
  function card(m) {
    const b = button('', null, () => detail(m), 'card');
    b.dataset.imdbId = m.id;
    cardItems.set(b, m);
    const cover = el('span', 'cover');
    const showPosterFallback = () => {
      if (!cover.querySelector('.posterFallback')) {
        cover.append(el('span', 'posterFallback', m.name));
      }
    };
    if (m.poster) {
      const img = el('img');
      img.alt = '';
      img.loading = 'lazy';
      img.src = m.poster;
      img.onerror = () => { img.remove(); showPosterFallback(); };
      cover.append(img);
    } else {
      showPosterFallback();
    }
    const hover = el('span', 'cardHover');
    const scores = el('span', 'cardScores');
    hover.append(scores);
    cover.append(hover);

    const progress = resume(m);
    if (progress) {
      if (progress.season != null && progress.episode != null) {
        cover.append(el('span', 'epBadge', 'S' + progress.season + ' · E' + progress.episode));
      }
      if (progress.duration > 0) {
        const bar = el('progress');
        bar.max = progress.duration;
        bar.value = progress.time;
        cover.append(bar);
      }
    }
    b.append(
      cover,
      el('strong', '', m.name),
      el('small', '', [m.type === 'series' ? 'Show' : '', m.year, m.genres[0]].filter(Boolean).join(' · '))
    );
    b.title = m.name;
    renderCardScores(b, m);

    const onEnter = () => {
      queueRatings(m, true);
      previewHoverBackground(m);
    };
    b.addEventListener('pointerenter', onEnter);
    b.addEventListener('focus', onEnter);
    b.addEventListener('pointerleave', restoreHoverBackground);
    b.addEventListener('blur', restoreHoverBackground);
    return b;
  }

  function shelf(name, items) {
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
    track.append(...items.map(card));
    row.append(header, track);
    queueRatings(items);
    return row;
  }

  // ---- Filtering (All / Movies / Shows) ----
  let activeFilter = 'all';
  function syncFilterButtons() {
    for (const b of document.querySelectorAll('.typeFilter button[data-filter]')) {
      b.setAttribute('aria-pressed', String(b.dataset.filter === activeFilter));
    }
  }
  for (const b of document.querySelectorAll('.typeFilter button[data-filter]')) {
    b.onclick = () => {
      const next = b.dataset.filter;
      if (next === activeFilter) return;
      activeFilter = next;
      syncFilterButtons();
      if (!$('home').hidden) void home();
      else if (!$('discover').hidden) void loadDiscover(true);
      else if (location.hash === '#library') library();
      else if (location.hash === '#search') $('query').oninput();
    };
  }

  function interleave(a, b) {
    const out = [];
    const max = Math.max(a.length, b.length);
    for (let i = 0; i < max; i++) {
      if (a[i]) out.push(a[i]);
      if (b[i]) out.push(b[i]);
    }
    return out;
  }

  // ---- Hero Spotlight ----
  let spotlight = [], featureIndex = 0;
  let previewItem = null;
  let heroRenderToken = 0;

  function renderHeroContent(m) {
    if (!m) return;
    const token = ++heroRenderToken;
    const title = el('h1', '', m.name);
    const actions = el('div', 'actions');
    const prog = resume(m);
    const watchLabel = m.type === 'series'
      ? (prog?.episode != null ? ('Resume S' + prog.season + ' E' + prog.episode) : 'Watch S1 E1')
      : (prog ? 'Resume' : 'Watch now');
    actions.append(button(watchLabel, 'play', () => detail(m, true), 'primary'), listButton(m));
    $('feature').replaceChildren(title, facts(m), el('p', '', m.description), actions);
    if (m.logo) {
      const img = el('img', 'logo');
      img.alt = m.name;
      img.onload = () => {
        if (heroRenderToken === token) title.replaceChildren(img);
      };
      img.src = m.logo;
    }
  }

  function feature(index) {
    const m = spotlight[index];
    if (!m) return;
    featureIndex = index;
    if (!hoveringCard) {
      setHeroBackground(m.background || m.poster || '');
      renderHeroContent(m);
    }
    $('dots').replaceChildren(...spotlight.map((item, i) => {
      const b = button('', null, () => feature(i));
      b.setAttribute('aria-label', item.name);
      b.setAttribute('aria-pressed', String(i === index));
      return b;
    }));
  }
  setInterval(() => {
    const shelfScroll = $('shelves')?.scrollTop || 0;
    if (window.glassOptions?.rotate !== false && spotlight.length && !$('home').hidden && !document.hidden && scrollY < 100 && shelfScroll < 100 && !hoveringCard &&
        !document.querySelector('dialog[open], #hero:focus-within, #feature:hover, #dots:hover') &&
        !matchMedia('(prefers-reduced-motion: reduce)').matches) feature((featureIndex + 1) % spotlight.length);
  }, 11000);

  async function catalog(search, genre, type = 'movie', options = {}) {
    const body = await json(api.catalogURL(search, genre, type, options));
    if (!Array.isArray(body.metas)) throw Error('No catalog');
    const items = body.metas.map(m => api.mediaItem(m, type)).filter(Boolean);
    rememberItems(items);
    return items;
  }

  async function mixedCatalog(search, genre, filter = activeFilter, options = {}) {
    if (filter === 'movie') return catalog(search, genre, 'movie', options);
    if (filter === 'series') return catalog(search, genre, 'series', options);
    const [mRes, sRes] = await Promise.allSettled([
      catalog(search, genre, 'movie', options),
      catalog(search, genre, 'series', options)
    ]);
    const movies = mRes.status === 'fulfilled' ? mRes.value : [];
    const shows = sRes.status === 'fulfilled' ? sRes.value : [];
    if (!movies.length && !shows.length && mRes.status === 'rejected' && sRes.status === 'rejected') {
      throw Error('Catalog unavailable');
    }
    return interleave(movies, shows);
  }

  function franchiseShelf(name, franchises) {
    const row = el('section', 'shelf');
    const header = el('div', 'rowHeading');
    const track = el('div', 'franchiseTrack');
    const arrows = el('div', 'arrows');
    for (const direction of [-1, 1]) {
      const b = button('', 'back', () => track.scrollBy({
        left: track.clientWidth * 0.78 * direction,
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
      }));
      b.setAttribute('aria-label', (direction < 0 ? 'Previous ' : 'More ') + name);
      arrows.append(b);
    }
    const right = el('div', 'filterRowActions');
    const seeAll = el('button', 'inlineActionLink', 'See all');
    seeAll.type = 'button';
    seeAll.onclick = () => openDiscover({ mode: 'franchise', sort: 'oldest' });
    right.append(seeAll, arrows);
    header.append(el('h2', '', name), right);
    for (const f of franchises) {
      const tile = el('button', 'franchiseTile');
      tile.type = 'button';
      if (f.tint) tile.style.setProperty('--tile-tint', f.tint);
      const prog = discoverApi?.franchiseProgress ? discoverApi.franchiseProgress(f, watchedMovies, episodeState) : null;
      tile.append(el('strong', '', f.name), el('small', '', f.tagline));
      if (prog && prog.total > 0) {
        const meta = el('div', 'franchiseMeta');
        meta.append(el('span', '', prog.watched ? `${prog.watched} / ${prog.total} watched` : `${prog.total} titles`));
        tile.append(meta);
        if (prog.watched > 0) {
          const bar = el('div', 'franchiseProgressTrack');
          const fill = el('div', 'franchiseProgressFill');
          fill.style.width = prog.percent + '%';
          bar.append(fill);
          tile.append(bar);
        }
      }
      tile.onclick = () => openDiscover({ mode: 'franchise', franchise: f.id, sort: 'oldest' });
      track.append(tile);
    }
    row.append(header, track);
    return row;
  }

  function openSurpriseFrom(pool) {
    if (!discoverApi) return;
    const watchedIds = new Set(Object.keys(watchedMovies).filter(k => watchedMovies[k]));
    const pick = discoverApi.pickSurprise(pool, { excludeIds: watchedIds, minRating: 6.5 });
    if (pick) detail(pick);
  }

  $('homeDiscoverBtn').onclick = () => openDiscover({ mode: 'genre', genre: 'All', feed: 'top', sort: 'popular' });
  $('homeSurpriseBtn').onclick = async () => {
    const btn = $('homeSurpriseBtn');
    const pool = [...catalogPool.values()].filter(x => activeFilter === 'all' || (x.type || 'movie') === activeFilter);
    if (pool.length >= 6) {
      openSurpriseFrom(pool);
      return;
    }
    btn.disabled = true;
    try {
      const items = await mixedCatalog('', '', activeFilter, { catalogId: 'imdbRating' });
      openSurpriseFrom(items);
    } catch {} finally { btn.disabled = false; }
  };

  function recent() {
    $('recent')?.remove();
    const filtered = history.filter(h => activeFilter === 'all' || (h.movie.type || 'movie') === activeFilter);
    if (filtered.length) {
      const row = shelf('Continue watching', filtered.map(h => h.movie));
      row.id = 'recent';
      $('shelves').prepend(row);
    }
  }

  let homeLoadID = 0;
  async function home() {
    const reqId = ++homeLoadID;
    $('shelves').replaceChildren();
    recent();
    notice(activeFilter === 'movie' ? 'Loading movies…' : activeFilter === 'series' ? 'Loading shows…' : 'Loading movies and shows…');
    try {
      const wantMovies = activeFilter === 'all' || activeFilter === 'movie';
      const wantShows = activeFilter === 'all' || activeFilter === 'series';
      const [mRes, sRes] = await Promise.allSettled([
        wantMovies ? catalog('', '', 'movie') : Promise.resolve([]),
        wantShows ? catalog('', '', 'series') : Promise.resolve([])
      ]);
      if (reqId !== homeLoadID) return;
      const movies = mRes.status === 'fulfilled' ? mRes.value : [];
      const shows = sRes.status === 'fulfilled' ? sRes.value : [];
      if (!movies.length && !shows.length) throw Error('Empty');
      notice('');

      const heroPool = interleave(movies.filter(m => m.background), shows.filter(s => s.background));
      spotlight = heroPool.length ? heroPool.slice(0, 6) : interleave(movies, shows).slice(0, 6);
      feature(0);
      queueRatings(spotlight);

      if (wantMovies && movies.length) $('shelves').append(shelf('Popular movies', movies.slice(0, 24)));
      if (wantShows && shows.length) $('shelves').append(shelf('Popular shows', shows.slice(0, 24)));
    } catch {
      if (reqId === homeLoadID) notice('Cinemeta is unavailable right now.', home);
      return;
    }

    // Add New Releases (2026), Iconic Franchises, and Top Rated shelves
    const newRow = el('div');
    $('shelves').append(newRow);
    mixedCatalog('', '2026', activeFilter, { catalogId: 'year' }).then(items => {
      if (reqId !== homeLoadID) return;
      if (items.length) newRow.replaceWith(shelf('New in 2026', items.slice(0, 22)));
      else newRow.remove();
    }).catch(() => newRow.remove());

    if (discoverApi?.FRANCHISES?.length) {
      $('shelves').append(franchiseShelf('Iconic franchises', discoverApi.FRANCHISES.slice(0, 14)));
    }

    const topRow = el('div');
    $('shelves').append(topRow);
    mixedCatalog('', '', activeFilter, { catalogId: 'imdbRating' }).then(items => {
      if (reqId !== homeLoadID) return;
      if (items.length) topRow.replaceWith(shelf('Top rated', items.slice(0, 22)));
      else topRow.remove();
    }).catch(() => topRow.remove());

    const genres = activeFilter === 'series'
      ? ['Drama', 'Crime', 'Comedy', 'Sci-Fi', 'Action', 'Animation']
      : ['Action', 'Sci-Fi', 'Comedy', 'Thriller', 'Animation', 'Documentary'];
    for (const genre of genres) {
      const row = el('div');
      $('shelves').append(row);
      mixedCatalog('', genre, activeFilter).then(items => {
        if (reqId !== homeLoadID) return;
        if (items.length) row.replaceWith(shelf(genre, items.slice(0, 22)));
        else row.remove();
      }).catch(() => row.remove());
    }
  }

  // ---- Discover view (Genres, Franchises, By Year, Sorting, Pagination) ----
  let discoverState = discoverApi
    ? discoverApi.parseDiscoverHash('')
    : { mode: 'genre', genre: 'All', franchise: 'star-wars', year: '2026', feed: 'top', sort: 'popular', minRating: 0, decade: 'all' };
  let discoverRawItems = [];
  let discoverSkip = 0;
  let discoverHasMore = false;
  let discoverReqID = 0;
  let discoverLoading = false;

  function openDiscover(patch = {}) {
    discoverState = { ...discoverState, ...patch };
    const nextHash = discoverApi ? discoverApi.buildDiscoverHash(discoverState) : '#discover';
    if (location.hash === nextHash) {
      route();
    } else {
      location.hash = nextHash;
    }
  }

  function syncDiscoverControls() {
    for (const b of document.querySelectorAll('#discoverModeTabs button[data-mode]')) {
      b.setAttribute('aria-pressed', String(b.dataset.mode === discoverState.mode));
    }
    $('discoverFeed').value = discoverState.feed;
    $('discoverSort').value = discoverState.sort;
    $('discoverMinRating').value = String(discoverState.minRating || 0);
    $('discoverDecade').value = discoverState.decade || 'all';

    $('discoverFeedWrap').hidden = discoverState.mode !== 'genre';
    $('discoverDecadeWrap').hidden = discoverState.mode === 'year';
    $('genreStrip').hidden = discoverState.mode !== 'genre';
    $('yearStrip').hidden = discoverState.mode !== 'year';
    $('franchisePanel').hidden = discoverState.mode !== 'franchise';

    const dirty = discoverState.minRating > 0 || discoverState.decade !== 'all' ||
      (discoverState.mode === 'genre' && (discoverState.genre !== 'All' || discoverState.feed !== 'top' || discoverState.sort !== 'popular')) ||
      (discoverState.mode === 'year' && discoverState.sort !== 'popular');
    $('discoverResetBtn').hidden = !dirty;

    renderGenreStrip();
    renderYearStrip();
    renderFranchiseGrid();
  }

  function renderGenreStrip() {
    const strip = $('genreStrip');
    if (!discoverApi || !strip) return;
    const genres = ['All', ...discoverApi.getGenres(activeFilter)];
    strip.replaceChildren(...genres.map(g => {
      const b = el('button', 'chipBtn', g);
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-pressed', String(discoverState.genre === g));
      b.onclick = () => {
        discoverState.genre = g;
        syncDiscoverControls();
        void loadDiscover(true);
      };
      return b;
    }));
    bindHorizontalWheel(strip);
    const activeChip = strip.querySelector('[aria-pressed="true"]');
    if (activeChip && strip.scrollWidth > strip.clientWidth) {
      strip.scrollLeft = Math.max(0, activeChip.offsetLeft - strip.offsetLeft - (strip.clientWidth - activeChip.offsetWidth) / 2);
    }
  }

  function renderYearStrip() {
    const strip = $('yearStrip');
    if (!discoverApi || !strip) return;
    strip.replaceChildren(...discoverApi.RECENT_YEARS.map(y => {
      const b = el('button', 'chipBtn', y);
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-pressed', String(discoverState.year === y));
      b.onclick = () => {
        discoverState.year = y;
        syncDiscoverControls();
        void loadDiscover(true);
      };
      return b;
    }));
    bindHorizontalWheel(strip);
    const activeChip = strip.querySelector('[aria-pressed="true"]');
    if (activeChip && strip.scrollWidth > strip.clientWidth) {
      strip.scrollLeft = Math.max(0, activeChip.offsetLeft - strip.offsetLeft - (strip.clientWidth - activeChip.offsetWidth) / 2);
    }
  }

  function renderFranchiseGrid() {
    const grid = $('franchiseGrid');
    if (!discoverApi || !grid) return;
    const term = ($('franchiseFilterInput')?.value || '').trim();
    const matched = term && discoverApi.findMatchingFranchises
      ? new Set(discoverApi.findMatchingFranchises(term).map(f => f.id))
      : null;
    const lc = term.toLowerCase();
    const list = discoverApi.FRANCHISES.filter(f =>
      !term || (matched && matched.has(f.id)) || f.name.toLowerCase().includes(lc) || f.tagline.toLowerCase().includes(lc)
    );
    grid.replaceChildren(...list.map(f => {
      const tile = el('button', 'franchiseTile' + (discoverState.franchise === f.id ? ' active' : ''));
      tile.type = 'button';
      if (f.tint) tile.style.setProperty('--tile-tint', f.tint);
      tile.setAttribute('aria-pressed', String(discoverState.franchise === f.id));
      const prog = discoverApi?.franchiseProgress ? discoverApi.franchiseProgress(f, watchedMovies, episodeState) : null;
      tile.append(el('strong', '', f.name), el('small', '', f.tagline));
      if (prog && prog.total > 0) {
        const meta = el('div', 'franchiseMeta');
        meta.append(el('span', '', prog.watched ? `${prog.watched} / ${prog.total} watched` : `${prog.total} titles`));
        tile.append(meta);
        if (prog.watched > 0) {
          const bar = el('div', 'franchiseProgressTrack');
          const fill = el('div', 'franchiseProgressFill');
          fill.style.width = prog.percent + '%';
          bar.append(fill);
          tile.append(bar);
        }
      }
      tile.onclick = () => {
        discoverState.franchise = f.id;
        discoverState.sort = 'oldest';
        syncDiscoverControls();
        void loadDiscover(true);
      };
      return tile;
    }));
  }

  function renderDiscoverResults() {
    if (!discoverApi) return;
    const filtered = discoverApi.filterItems(discoverRawItems, {
      type: activeFilter,
      genre: discoverState.mode === 'genre' && discoverState.genre !== 'All' ? discoverState.genre : '',
      minRating: discoverState.minRating,
      decade: discoverState.mode === 'year' ? 'all' : discoverState.decade,
      rtLookup: rtCache
    });
    const sorted = discoverApi.sortItems(filtered, discoverState.sort, rtCache);
    $('discoverResults').replaceChildren(...sorted.map(card));
    queueRatings(sorted);

    const activeFranchise = discoverApi.FRANCHISES.find(f => f.id === discoverState.franchise);
    const labelParts = [];
    if (discoverState.mode === 'franchise' && activeFranchise) {
      labelParts.push(activeFranchise.name);
    } else if (discoverState.mode === 'year') {
      labelParts.push('Released in ' + discoverState.year);
    } else {
      labelParts.push(discoverState.genre === 'All' ? 'All genres' : discoverState.genre);
      const feedLabel = discoverApi.FEED_OPTIONS.find(f => f.id === discoverState.feed)?.label;
      if (feedLabel) labelParts.push(feedLabel);
    }
    if (discoverState.minRating > 0) labelParts.push(discoverState.minRating + '+ rating');
    if (discoverState.mode !== 'year' && discoverState.decade !== 'all') labelParts.push(discoverState.decade);
    labelParts.push(sorted.length + (sorted.length === 1 ? ' title' : ' titles'));
    $('discoverSummary').textContent = labelParts.join(' · ');

    if (!discoverLoading) {
      let emptyMsg = 'No titles found.';
      if (discoverRawItems.length) {
        if (activeFilter === 'series' && discoverRawItems.every(x => (x.type || 'movie') === 'movie')) {
          emptyMsg = `All ${discoverRawItems.length} titles here are movies — switch the filter to All or Movies.`;
        } else if (activeFilter === 'movie' && discoverRawItems.every(x => x.type === 'series')) {
          emptyMsg = `All ${discoverRawItems.length} titles here are series — switch the filter to All or Series.`;
        } else {
          emptyMsg = 'No titles match your current rating or era filters. Try widening them.';
        }
      }
      $('discoverMessage').textContent = sorted.length ? '' : emptyMsg;
    }
    $('discoverMore').hidden = !discoverHasMore || discoverLoading || discoverState.mode === 'franchise';
  }

  const franchiseCache = new Map();
  const franchiseItemCache = new Map();
  async function fetchSingleFranchiseEntry(entry) {
    const key = entry.type + ':' + entry.id;
    if (franchiseItemCache.has(key)) return franchiseItemCache.get(key);
    const url = 'https://v3-cinemeta.strem.io/meta/' + entry.type + '/' + entry.id + '.json';
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const data = await json(url, 12000);
        const meta = data?.meta;
        if (!meta) continue;
        const item = entry.type === 'series' ? api.series(meta) : api.movie(meta);
        if (item) {
          franchiseItemCache.set(key, item);
          return item;
        }
      } catch {}
    }
    return null;
  }

  async function fetchFranchiseItems(franchise) {
    if (franchiseCache.has(franchise.id)) return franchiseCache.get(franchise.id);
    const entries = discoverApi.franchiseEntries(franchise, 'all');
    const results = new Array(entries.length).fill(null);
    let cursor = 0;
    const concurrency = Math.min(6, Math.max(1, entries.length));
    const workers = Array.from({ length: concurrency }, async () => {
      while (cursor < entries.length) {
        const i = cursor++;
        results[i] = await fetchSingleFranchiseEntry(entries[i]);
      }
    });
    await Promise.all(workers);
    const items = discoverApi.dedupeItems(results.filter(Boolean));
    rememberItems(items);
    if (items.length === entries.length && entries.length > 0) {
      franchiseCache.set(franchise.id, items);
    }
    return items;
  }

  async function loadDiscover(reset = true) {
    if (!discoverApi) return;
    if (reset) {
      discoverSkip = 0;
      discoverRawItems = [];
      discoverHasMore = false;
      $('discoverResults').replaceChildren();
    }
    const reqId = ++discoverReqID;
    discoverLoading = true;
    $('discoverMessage').textContent = reset ? 'Loading titles…' : 'Loading more…';
    $('discoverMore').disabled = true;

    try {
      if (discoverState.mode === 'franchise') {
        const franchise = discoverApi.FRANCHISES.find(f => f.id === discoverState.franchise) || discoverApi.FRANCHISES[0];
        const items = await fetchFranchiseItems(franchise);
        if (reqId !== discoverReqID) return;
        discoverRawItems = discoverApi.filterFranchiseResults(items, franchise);
        discoverHasMore = false;
      } else if (discoverState.mode === 'year') {
        const items = await mixedCatalog('', discoverState.year, activeFilter, { catalogId: 'year', skip: discoverSkip });
        if (reqId !== discoverReqID) return;
        discoverRawItems = reset ? items : discoverApi.dedupeItems([...discoverRawItems, ...items]);
        discoverSkip += 50;
        discoverHasMore = items.length >= 20;
      } else {
        let catalogId = 'top';
        let genreParam = discoverState.genre === 'All' ? '' : discoverState.genre;
        if (discoverState.feed === 'imdbRating') catalogId = 'imdbRating';
        else if (discoverState.feed.startsWith('year:')) {
          catalogId = 'year';
          genreParam = discoverState.feed.slice(5);
        }
        const items = await mixedCatalog('', genreParam, activeFilter, { catalogId, skip: discoverSkip });
        if (reqId !== discoverReqID) return;
        discoverRawItems = reset ? items : discoverApi.dedupeItems([...discoverRawItems, ...items]);
        discoverSkip += 50;
        discoverHasMore = items.length >= 20;
      }
      if (reqId !== discoverReqID) return;
      discoverLoading = false;
      $('discoverMore').disabled = false;
      renderDiscoverResults();
    } catch {
      if (reqId !== discoverReqID) return;
      discoverLoading = false;
      $('discoverMore').disabled = false;
      $('discoverMessage').textContent = 'Could not load catalog right now. Please try again.';
    }
  }

  for (const b of document.querySelectorAll('#discoverModeTabs button[data-mode]')) {
    b.onclick = () => {
      const nextMode = b.dataset.mode;
      if (nextMode === discoverState.mode) return;
      discoverState.mode = nextMode;
      if (nextMode === 'franchise') discoverState.sort = 'oldest';
      else if (discoverState.sort === 'oldest') discoverState.sort = 'popular';
      syncDiscoverControls();
      window.history.replaceState(null, '', discoverApi.buildDiscoverHash(discoverState));
      void loadDiscover(true);
    };
  }
  $('discoverFeed').onchange = () => {
    discoverState.feed = $('discoverFeed').value;
    syncDiscoverControls();
    window.history.replaceState(null, '', discoverApi.buildDiscoverHash(discoverState));
    void loadDiscover(true);
  };
  $('discoverSort').onchange = () => {
    discoverState.sort = $('discoverSort').value;
    syncDiscoverControls();
    window.history.replaceState(null, '', discoverApi.buildDiscoverHash(discoverState));
    renderDiscoverResults();
  };
  $('discoverMinRating').onchange = () => {
    discoverState.minRating = Number($('discoverMinRating').value) || 0;
    syncDiscoverControls();
    window.history.replaceState(null, '', discoverApi.buildDiscoverHash(discoverState));
    renderDiscoverResults();
  };
  $('discoverDecade').onchange = () => {
    discoverState.decade = $('discoverDecade').value || 'all';
    syncDiscoverControls();
    window.history.replaceState(null, '', discoverApi.buildDiscoverHash(discoverState));
    renderDiscoverResults();
  };
  $('discoverResetBtn').onclick = () => {
    discoverState = {
      ...discoverState,
      genre: 'All',
      feed: 'top',
      sort: discoverState.mode === 'franchise' ? 'oldest' : 'popular',
      minRating: 0,
      decade: 'all'
    };
    syncDiscoverControls();
    window.history.replaceState(null, '', discoverApi.buildDiscoverHash(discoverState));
    void loadDiscover(true);
  };
  $('discoverMore').onclick = () => { if (!discoverLoading) void loadDiscover(false); };
  $('franchiseFilterInput').oninput = () => renderFranchiseGrid();
  $('discoverSurpriseBtn').onclick = () => {
    if (!discoverApi) return;
    const pool = discoverApi.filterItems(discoverRawItems, {
      type: activeFilter,
      genre: discoverState.mode === 'genre' && discoverState.genre !== 'All' ? discoverState.genre : '',
      minRating: discoverState.minRating,
      decade: discoverState.mode === 'year' ? 'all' : discoverState.decade
    });
    openSurpriseFrom(pool.length ? pool : [...catalogPool.values()]);
  };

  // ---- Search & Library ----
  let searchJob, searchID = 0;
  let lastSearchItems = [];

  function saveRecentSearch(term) {
    const clean = term.trim();
    if (clean.length < 2) return;
    recentSearches = [clean, ...recentSearches.filter(x => x.toLowerCase() !== clean.toLowerCase())].slice(0, 6);
    persist();
  }

  function renderSearchExtras() {
    const extras = $('searchExtras');
    if (!extras) return;
    const term = $('query').value.trim();
    const showExtras = location.hash === '#search' && !term;
    extras.hidden = !showExtras;
    if (!showExtras) return;

    const recentHost = $('recentSearches');
    if (recentSearches.length) {
      recentHost.hidden = false;
      recentHost.replaceChildren(el('span', 'recentLabel', 'Recent:'));
      for (const termItem of recentSearches) {
        const b = el('button', 'recentLink', termItem);
        b.type = 'button';
        b.onclick = () => { $('query').value = termItem; $('query').oninput(); };
        recentHost.append(b);
      }
      const clearBtn = el('button', 'recentClear', 'Clear');
      clearBtn.type = 'button';
      clearBtn.onclick = () => { recentSearches = []; persist(); renderSearchExtras(); };
      recentHost.append(clearBtn);
    } else {
      recentHost.hidden = true;
    }

    const chipHost = $('searchFranchiseChips');
    if (discoverApi && chipHost) {
      const moreBtn = el('button', 'chipBtn', 'All ' + discoverApi.FRANCHISES.length + ' franchises →');
      moreBtn.type = 'button';
      moreBtn.onclick = () => openDiscover({ mode: 'franchise', sort: 'oldest' });
      chipHost.replaceChildren(
        ...discoverApi.FRANCHISES.slice(0, 14).map(f => {
          const b = el('button', 'chipBtn', f.name);
          b.type = 'button';
          b.onclick = () => openDiscover({ mode: 'franchise', franchise: f.id, sort: 'oldest' });
          return b;
        }),
        moreBtn
      );
      bindHorizontalWheel(chipHost);
    }
  }

  function createCollection(name) {
    const clean = String(name || '').trim().slice(0, 40);
    if (!clean) return null;
    const existing = collections.find(c => c.name.toLowerCase() === clean.toLowerCase());
    if (existing) return existing;
    const id = 'col-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
    const col = { id, name: clean, items: [] };
    collections.push(col);
    persist();
    return col;
  }

  function renderCollectionBar() {
    const tabsHost = $('collectionTabs');
    const delBtn = $('deleteCollectionBtn');
    if (!tabsHost) return;
    if (activeCollectionId !== 'all' && !collections.some(c => c.id === activeCollectionId)) {
      activeCollectionId = 'all';
    }
    const mkTab = (id, label, count) => {
      const b = el('button', 'chipBtn', count != null ? `${label} (${count})` : label);
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-pressed', String(activeCollectionId === id));
      b.onclick = () => { activeCollectionId = id; library(); };
      return b;
    };
    tabsHost.replaceChildren(
      mkTab('all', 'All saved', saved.length),
      ...collections.map(c => mkTab(c.id, c.name, c.items.length))
    );
    bindHorizontalWheel(tabsHost);
    if (delBtn) delBtn.hidden = activeCollectionId === 'all';
  }

  if ($('createCollectionBtn')) {
    $('createCollectionBtn').onclick = () => {
      const input = $('newCollectionInput');
      const col = createCollection(input?.value);
      if (!col) return;
      input.value = '';
      activeCollectionId = col.id;
      library();
    };
  }
  if ($('newCollectionInput')) {
    $('newCollectionInput').addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); $('createCollectionBtn')?.click(); }
    });
  }
  if ($('deleteCollectionBtn')) {
    $('deleteCollectionBtn').onclick = () => {
      if (activeCollectionId === 'all') return;
      collections = collections.filter(c => c.id !== activeCollectionId);
      activeCollectionId = 'all';
      persist();
      library();
    };
  }

  function library() {
    renderCollectionBar();
    const filterTerm = ($('libraryFilter')?.value || '').trim().toLowerCase();
    const sortMode = $('browseSort')?.value || 'popular';
    const activeCol = activeCollectionId === 'all' ? null : collections.find(c => c.id === activeCollectionId);
    const sourceItems = activeCol ? activeCol.items : saved;
    let items = sourceItems.filter(x => activeFilter === 'all' || (x.type || 'movie') === activeFilter);
    if (filterTerm) {
      items = items.filter(x => [x.name, x.year, ...(x.genres || [])].join(' ').toLowerCase().includes(filterTerm));
    }
    if (discoverApi && sortMode !== 'popular') {
      items = discoverApi.sortItems(items, sortMode, rtCache);
    }
    $('results').replaceChildren(...items.map(card));
    queueRatings(items);
    const inProgress = history.filter(h => h.time > 0 && (activeFilter === 'all' || (h.movie.type || 'movie') === activeFilter)).length;
    const watchedCount = Object.values(watchedMovies).filter(Boolean).length;
    const stats = [];
    if (activeCol) stats.push(`${activeCol.name}: ${activeCol.items.length}`);
    else stats.push(saved.length + ' saved');
    if (collections.length && !activeCol) stats.push(collections.length + (collections.length === 1 ? ' list' : ' lists'));
    if (inProgress) stats.push(inProgress + ' in progress');
    if (watchedCount) stats.push(watchedCount + ' watched');
    $('browseStats').textContent = stats.join(' · ');
    $('browseStats').hidden = !saved.length && !collections.length && !inProgress && !watchedCount;
    $('message').textContent = items.length ? '' : (
      activeCol
        ? `No titles in "${activeCol.name}" yet. Open any movie or show and tap Lists to add it.`
        : (saved.length ? 'Nothing matching this filter in My list.' : 'Add a movie or show to My list to keep it here.')
    );
  }

  function renderSearchResults() {
    const sortMode = $('browseSort')?.value || 'popular';
    const items = (discoverApi && sortMode !== 'popular')
      ? discoverApi.sortItems(lastSearchItems, sortMode, rtCache)
      : lastSearchItems;
    $('results').replaceChildren(...items.map(card));
    queueRatings(items);
  }

  $('libraryFilter').oninput = () => { if (location.hash === '#library') library(); };
  $('browseSort').onchange = () => {
    if (location.hash === '#library') library();
    else if (location.hash === '#search') renderSearchResults();
  };

  $('query').oninput = () => {
    clearTimeout(searchJob);
    const id = ++searchID;
    const term = $('query').value.trim();
    lastSearchItems = [];
    $('results').replaceChildren();
    $('browseStats').hidden = true;
    renderSearchExtras();
    $('message').textContent = term ? 'Searching…' : '';
    if (!term) return;
    searchJob = setTimeout(async () => {
      try {
        const matchedFranchises = discoverApi?.findMatchingFranchises
          ? discoverApi.findMatchingFranchises(term).slice(0, 1)
          : [];
        const [catalogRes, franchiseRes] = await Promise.allSettled([
          mixedCatalog(term, '', activeFilter),
          matchedFranchises.length ? fetchFranchiseItems(matchedFranchises[0]) : Promise.resolve([])
        ]);
        if (id !== searchID) return;
        const catalogItems = catalogRes.status === 'fulfilled' ? catalogRes.value : [];
        const rawFranchiseItems = franchiseRes.status === 'fulfilled' ? franchiseRes.value : [];
        const franchiseItems = rawFranchiseItems.filter(x => activeFilter === 'all' || (x.type || 'movie') === activeFilter);
        if (catalogRes.status === 'rejected' && !franchiseItems.length) {
          throw catalogRes.reason;
        }
        const items = discoverApi
          ? discoverApi.dedupeItems([...franchiseItems, ...catalogItems])
          : [...franchiseItems, ...catalogItems];
        lastSearchItems = items;
        saveRecentSearch(term);
        renderSearchResults();
        if (matchedFranchises.length && franchiseItems.length) {
          $('browseStats').textContent = `${matchedFranchises[0].name} collection · ${franchiseItems.length} titles included`;
          $('browseStats').hidden = false;
        } else {
          $('browseStats').hidden = true;
        }
        $('message').textContent = items.length ? '' : 'No matching titles found.';
      } catch {
        if (id === searchID) $('message').textContent = 'Search failed. Try again.';
      }
    }, 300);
  };

  // Keyboard shortcut: "/" jumps to Search when not typing in an input or dialog
  document.addEventListener('keydown', event => {
    if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.querySelector('dialog[open]')) return;
    event.preventDefault();
    location.hash = '#search';
  });

  function route() {
    ++searchID;
    clearTimeout(searchJob);
    const rawHash = location.hash || '#home';
    const view = rawHash.startsWith('#discover') ? '#discover'
      : ['#search', '#library'].includes(rawHash) ? rawHash : '#home';
    for (const a of document.querySelectorAll('nav a')) {
      if (a.hash === view) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    $('home').hidden = view !== '#home';
    $('discover').hidden = view !== '#discover';
    $('browse').hidden = view === '#home' || view === '#discover';
    $('notice').hidden = view !== '#home' || !$('notice').textContent;
    $('query').hidden = view !== '#search';
    $('libraryFilter').hidden = view !== '#library';
    if ($('collectionBar')) $('collectionBar').hidden = view !== '#library';
    $('browseStats').hidden = view !== '#library';
    $('viewName').textContent = view === '#library' ? 'My list' : 'Search';
    if (view === '#library') {
      $('searchExtras').hidden = true;
      library();
    } else if (view === '#search') {
      $('query').focus();
      $('query').oninput();
    } else if (view === '#discover') {
      if (discoverApi) discoverState = discoverApi.parseDiscoverHash(rawHash);
      syncDiscoverControls();
      void loadDiscover(true);
    }
    setAmbientBackground('');
    if ($('shelves')) $('shelves').scrollTop = 0;
    scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);

  // ---- Details dialog + Series Seasons/Episodes ----
  let selected = null;
  let selectedSeasons = [];
  let activeSeasonNum = 1;
  let selectedEpisode = null;
  let loadID = 0;

  function openTrailer(ytId) {
    if (!/^[A-Za-z0-9_-]{11}$/.test(String(ytId || ''))) return;
    const frame = $('trailerFrame');
    const dialog = $('trailerDialog');
    if (!frame || !dialog) return;
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.src = 'https://www.youtube-nocookie.com/embed/' + ytId + '?autoplay=1&rel=0&playsinline=1';
    if (!dialog.open) dialog.showModal();
  }
  if ($('trailerDialog')) {
    $('trailerDialog').querySelector('.close').onclick = () => $('trailerDialog').close();
    $('trailerDialog').onclose = () => { if ($('trailerFrame')) $('trailerFrame').src = 'about:blank'; };
    $('trailerDialog').addEventListener('click', e => {
      if (e.target === $('trailerDialog')) $('trailerDialog').close();
    });
  }

  function renderCollectionPicker() {
    const picker = $('collectionPicker');
    if (!picker || !selected) return;
    const listWrap = el('div', 'collectionPickerList');
    if (collections.length) {
      for (const col of collections) {
        const has = col.items.some(i => i.id === selected.id);
        const btn = el('button', 'collectionToggle', (has ? '✓ ' : '+ ') + col.name);
        btn.type = 'button';
        btn.setAttribute('aria-pressed', String(has));
        btn.onclick = () => {
          if (has) col.items = col.items.filter(i => i.id !== selected.id);
          else col.items.unshift({ ...selected });
          persist();
          renderCollectionPicker();
          if (location.hash === '#library') library();
        };
        listWrap.append(btn);
      }
    } else {
      listWrap.append(el('span', 'small', 'Create a list below (e.g. Movie Night, Rewatches).'));
    }
    const newRow = el('div', 'collectionPickerNew');
    const input = el('input');
    input.type = 'text';
    input.maxLength = 40;
    input.placeholder = 'New list name…';
    input.setAttribute('aria-label', 'New list name');
    const addBtn = el('button', 'quickActionBtn', 'Add');
    addBtn.type = 'button';
    const submit = () => {
      const col = createCollection(input.value);
      if (!col) return;
      if (!col.items.some(i => i.id === selected.id)) col.items.unshift({ ...selected });
      persist();
      renderCollectionPicker();
      if (location.hash === '#library') library();
    };
    addBtn.onclick = submit;
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
    newRow.append(input, addBtn);
    picker.replaceChildren(listWrap, newRow);
  }

  function renderCredits() {
    const panel = $('creditsPanel');
    if (!panel || !selected) return;
    const dirs = Array.isArray(selected.director) ? selected.director : [];
    const cast = Array.isArray(selected.cast) ? selected.cast : [];
    if (!dirs.length && !cast.length) { panel.hidden = true; panel.replaceChildren(); return; }
    panel.hidden = false;
    const buildRow = (label, names) => {
      const row = el('div', 'creditRow');
      row.append(el('span', 'creditLabel', label));
      names.forEach((name, idx) => {
        if (idx > 0) row.append(el('span', 'creditSep', '·'));
        const b = el('button', 'creditLink', name);
        b.type = 'button';
        b.title = 'Search titles featuring ' + name;
        b.onclick = () => {
          if ($('details').open) $('details').close();
          activeFilter = 'all';
          syncFilterButtons();
          location.hash = '#search';
          $('query').value = name;
          $('query').oninput();
        };
        row.append(b);
      });
      return row;
    };
    const rows = [];
    if (dirs.length) rows.push(buildRow('Director', dirs));
    if (cast.length) rows.push(buildRow('Cast', cast));
    panel.replaceChildren(...rows);
  }

  function drawButtons() {
    if (!selected) return;
    const isSeries = selected.type === 'series';
    let label = 'Watch now';
    if (isSeries) {
      if (selectedEpisode) {
        const epProg = getEpisodeProgress(selected.id, selectedEpisode.season, selectedEpisode.episode);
        label = (epProg ? 'Resume ' : 'Watch ') + shortEpLabel(selectedEpisode);
      } else {
        label = 'Watch S1 E1';
      }
    } else if (resume(selected)) {
      label = 'Resume';
    }
    const onWatch = () => {
      if (!(shared || secret)) return settings();
      if (isSeries && !selectedEpisode) {
        $('episodeStatus').textContent = 'Loading episodes…';
        return;
      }
      void loadStreams(selectedEpisode);
    };
    const btns = [
      button((shared || secret) ? label : 'Connect TorBox', 'play', onWatch, 'primary'),
      listButton(selected)
    ];
    if (Array.isArray(selected.trailers) && selected.trailers.length) {
      btns.push(button('Trailer', 'film', () => openTrailer(selected.trailers[0])));
    }
    btns.push(button('Lists', 'plus', () => {
      const picker = $('collectionPicker');
      if (!picker) return;
      if (!picker.hidden) { picker.hidden = true; return; }
      renderCollectionPicker();
      picker.hidden = false;
    }));
    if (!isSeries) {
      const isWatched = Boolean(watchedMovies[selected.id]);
      btns.push(button(isWatched ? 'Watched' : 'Mark watched', 'check', () => {
        if (watchedMovies[selected.id]) delete watchedMovies[selected.id];
        else watchedMovies[selected.id] = true;
        persist();
        drawButtons();
        drawMetadata();
        if (location.hash === '#library') library();
      }));
    }
    const franchiseMatch = discoverApi?.findFranchiseForItem(selected);
    if (franchiseMatch) {
      btns.push(button(franchiseMatch.name + ' series', 'compass', () => {
        if ($('details').open) $('details').close();
        openDiscover({ mode: 'franchise', franchise: franchiseMatch.id, sort: 'oldest' });
      }));
    }
    if (resume(selected)) {
      btns.push(button('Remove progress', 'trash', () => {
        history = history.filter(x => x.movie.id !== selected.id);
        persist();
        recent();
        drawButtons();
        if (location.hash === '#library') library();
      }, 'dangerGhost'));
    }
    $('detailButtons').replaceChildren(...btns);
  }

  function drawMetadata() {
    if (!selected) return;
    $('detailTitle').textContent = selected.name;
    $('description').textContent = selected.description;
    $('facts').replaceChildren(facts(selected, true));
    renderCredits();
    const art = selected.background || selected.poster;
    $('detailArt').hidden = !art;
    if (art) $('detailArt').src = art;
    $('detailArt').onerror = () => { $('detailArt').hidden = true; };
  }

  function renderSeasonPanel() {
    const panel = $('episodePanel');
    if (!selected || selected.type !== 'series') {
      panel.hidden = true;
      return;
    }
    panel.hidden = false;
    const tabs = $('seasonTabs');
    const list = $('episodeList');
    const totalEps = selectedSeasons.reduce((sum, g) => sum + g.episodes.length, 0);
    const regularCount = selectedSeasons.filter(g => g.season > 0).length;
    $('episodeMeta').textContent = selectedSeasons.length
      ? `${regularCount || selectedSeasons.length} ${(regularCount || selectedSeasons.length) === 1 ? 'season' : 'seasons'} · ${totalEps} episodes`
      : '';

    tabs.replaceChildren(...selectedSeasons.map(group => {
      const b = button(group.label, null, () => {
        activeSeasonNum = group.season;
        renderSeasonPanel();
      }, 'seasonTab');
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(group.season === activeSeasonNum));
      return b;
    }));
    if (!tabs.dataset.wheelBound) {
      tabs.dataset.wheelBound = '1';
      tabs.addEventListener('wheel', event => {
        if (tabs.scrollWidth <= tabs.clientWidth) return;
        if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
          const prev = tabs.scrollLeft;
          tabs.scrollLeft += event.deltaY;
          if (tabs.scrollLeft !== prev) event.preventDefault();
        }
      }, { passive: false });
    }
    const activeGroup = selectedSeasons.find(g => g.season === activeSeasonNum) || selectedSeasons[0];
    if (!activeGroup) {
      list.replaceChildren();
      return;
    }
    activeSeasonNum = activeGroup.season;
    const selectedTab = tabs.querySelector('[aria-selected="true"]');
    if (selectedTab && tabs.scrollWidth > tabs.clientWidth) {
      const left = selectedTab.offsetLeft - tabs.offsetLeft;
      const right = left + selectedTab.offsetWidth;
      if (left < tabs.scrollLeft) tabs.scrollLeft = Math.max(0, left - 12);
      else if (right > tabs.scrollLeft + tabs.clientWidth) tabs.scrollLeft = right - tabs.clientWidth + 12;
    }
    $('episodeStatus').textContent = '';

    const markSeasonBtn = $('markSeasonBtn');
    if (markSeasonBtn) {
      const allWatched = activeGroup.episodes.length > 0 && activeGroup.episodes.every(ep => isEpisodeWatched(selected.id, ep.season, ep.episode));
      markSeasonBtn.hidden = !activeGroup.episodes.length;
      markSeasonBtn.textContent = allWatched ? `Unmark ${activeGroup.label}` : `Mark ${activeGroup.label} watched`;
      markSeasonBtn.onclick = () => {
        const st = getShowState(selected.id);
        for (const ep of activeGroup.episodes) {
          const k = epKey(ep.season, ep.episode);
          if (allWatched) delete st.watched[k];
          else { st.watched[k] = true; delete st.progress[k]; }
        }
        persist();
        renderSeasonPanel();
        drawButtons();
      };
    }

    list.replaceChildren(...activeGroup.episodes.map(ep => {
      const isCurrent = selectedEpisode && selectedEpisode.season === ep.season && selectedEpisode.episode === ep.episode;
      const watched = isEpisodeWatched(selected.id, ep.season, ep.episode);
      const prog = getEpisodeProgress(selected.id, ep.season, ep.episode);
      const cardBtn = button('', null, () => {
        selectedEpisode = ep;
        renderSeasonPanel();
        drawButtons();
        if (shared || secret) void loadStreams(ep);
        else settings();
      }, 'episodeCard' + (isCurrent ? ' active' : ''));

      const thumb = el('span', 'episodeThumb');
      if (ep.thumbnail || selected.background) {
        const img = el('img');
        img.alt = '';
        img.loading = 'lazy';
        img.src = ep.thumbnail || selected.background;
        img.onerror = () => img.remove();
        thumb.append(img);
      }
      const playOver = el('span', 'epPlayIcon');
      playOver.append(icon('play'));
      thumb.append(playOver);
      if (watched) {
        const wBadge = el('span', 'epWatchedBadge');
        wBadge.title = 'Watched';
        wBadge.append(icon('check'));
        thumb.append(wBadge);
      }
      if (prog && prog.duration > 0) {
        const bar = el('progress');
        bar.max = prog.duration;
        bar.value = prog.time;
        thumb.append(bar);
      }

      const body = el('span', 'epBody');
      const titleRow = el('span', 'epTitleRow');
      titleRow.append(el('strong', '', 'E' + ep.episode + ' · ' + ep.title));
      const meta = el('span', 'epMeta');
      if (ep.released) {
        const air = Date.parse(ep.released);
        if (Number.isFinite(air)) {
          const d = new Date(air);
          const dateLabel = d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
          meta.append(el('span', '', air > Date.now() ? ('Airs ' + dateLabel) : dateLabel));
        }
      }
      if (ep.rating) meta.append(el('span', 'epRating', '★ ' + ep.rating));
      if (watched) meta.append(el('span', '', 'Watched'));
      body.append(titleRow);
      if (meta.childNodes.length) body.append(meta);
      if (ep.overview) body.append(el('p', 'epDesc', ep.overview));

      cardBtn.append(thumb, body);
      return cardBtn;
    }));
  }

  function drawDetails() {
    drawMetadata();
    $('sourcePanel').hidden = true;
    $('sources').replaceChildren();
    renderSeasonPanel();
    drawButtons();
  }

  function renderSimilar(m, extraPool = []) {
    const panel = $('similarPanel');
    const track = $('similarTrack');
    const browseBtn = $('similarBrowseGenre');
    if (!discoverApi || !panel || !track) return;
    const similar = discoverApi.computeSimilar(m, [...catalogPool.values(), ...extraPool], 10);
    if (!similar.length) {
      panel.hidden = true;
      return;
    }
    panel.hidden = false;
    track.replaceChildren(...similar.map(card));
    bindHorizontalWheel(track);
    queueRatings(similar);
    const primaryGenre = (m.genres || [])[0];
    if (primaryGenre && browseBtn) {
      browseBtn.hidden = false;
      browseBtn.textContent = 'Browse ' + primaryGenre;
      browseBtn.onclick = () => {
        if ($('details').open) $('details').close();
        openDiscover({ mode: 'genre', genre: primaryGenre, feed: 'top', sort: 'popular' });
      };
    } else if (browseBtn) {
      browseBtn.hidden = true;
    }
  }

  function detail(m, watch = false) {
    selected = m;
    selectedSeasons = [];
    selectedEpisode = null;
    activeSeasonNum = 1;
    queueRatings(m, true);
    drawDetails();
    $('details').showModal();
    $('details').scrollTop = 0;

    // Load Similar Titles from pool immediately, then enrich from primary genre catalog
    renderSimilar(m);
    const primaryGenre = (m.genres || [])[0];
    if (primaryGenre && discoverApi) {
      catalog('', primaryGenre, m.type === 'series' ? 'series' : 'movie').then(items => {
        if (selected === m && $('details').open) renderSimilar(m, items);
      }).catch(() => {});
    }

    if (m.type === 'series' && /^tt\d{5,12}$/.test(m.id)) {
      $('episodePanel').hidden = false;
      $('episodeStatus').textContent = 'Loading seasons and episodes…';
      $('seasonTabs').replaceChildren();
      $('episodeList').replaceChildren();
      json('https://v3-cinemeta.strem.io/meta/series/' + m.id + '.json', 18000).then(data => {
        if (selected !== m) return;
        const full = api.series(data.meta);
        if (full && full.id === m.id) {
          for (const [field, value] of Object.entries(full)) {
            if (value && (!Array.isArray(value) || value.length)) m[field] = value;
          }
          drawMetadata();
          renderSimilar(m);
        }
        selectedSeasons = api.normalizeEpisodes(data.meta);
        if (!selectedSeasons.length) {
          $('episodeStatus').textContent = 'No episodes listed for this show yet.';
          return;
        }
        const initialEp = pickDefaultEpisode(m.id, selectedSeasons);
        selectedEpisode = initialEp;
        activeSeasonNum = initialEp ? initialEp.season : selectedSeasons[0].season;
        renderSeasonPanel();
        drawButtons();
        if (watch) {
          providerReady.then(() => {
            if (selected !== m || !$('details').open || !selectedEpisode) return;
            if (shared || secret) void loadStreams(selectedEpisode);
            else settings();
          });
        }
      }).catch(() => {
        if (selected === m) $('episodeStatus').textContent = 'Could not load episode list right now.';
      });
      return;
    }

    if ((!m.description || !m.runtime || !m.cast?.length || !m.trailers?.length) && /^tt\d{5,12}$/.test(m.id)) {
      json('https://v3-cinemeta.strem.io/meta/movie/' + m.id + '.json').then(data => {
        const full = api.movie(data.meta);
        if (selected !== m || !full || full.id !== m.id) return;
        for (const [field, value] of Object.entries(full)) {
          if (value && (!Array.isArray(value) || value.length)) m[field] = value;
        }
        drawMetadata();
        drawButtons();
        renderSimilar(m);
      }).catch(() => {});
    }
    if (watch) {
      providerReady.then(() => {
        if (selected !== m || !$('details').open) return;
        if (shared || secret) void loadStreams();
        else settings();
      });
    }
  }

  $('details').onclose = () => {
    ++loadID;
    $('sources').replaceChildren();
    $('similarPanel').hidden = true;
    $('similarTrack').replaceChildren();
    if ($('collectionPicker')) $('collectionPicker').hidden = true;
    if ($('creditsPanel')) { $('creditsPanel').hidden = true; $('creditsPanel').replaceChildren(); }
    if ($('markSeasonBtn')) $('markSeasonBtn').hidden = true;
    selected = null;
    selectedSeasons = [];
    selectedEpisode = null;
  };

  async function loadStreams(ep = null, options = {}) {
    if (!selected) return false;
    const targetItem = selected;
    const targetEp = targetItem.type === 'series' ? (ep || selectedEpisode) : null;
    if (targetItem.type === 'series' && !targetEp) return false;

    const id = ++loadID;
    const rev = providerRevision;
    movieChoices = [];
    activeMovieSourceIndex = 0;
    selectedEpisode = targetEp;
    $('sourcePanel').hidden = false;
    $('sourceHeading').textContent = targetEp
      ? ('Sources · ' + shortEpLabel(targetEp) + ' — ' + targetEp.title)
      : 'Choose a source';
    $('streamStatus').textContent = 'Loading…';
    $('sources').replaceChildren();
    if (!options.silent) $('sourcePanel').scrollIntoView({ block: 'nearest' });

    const renderSourceRows = (choices) => {
      $('sources').replaceChildren();
      choices.forEach((s, i) => {
        const b = button('', null, () => choose(s, b, id, i), 'source');
        b.append(el('strong', '', s.quality), el('small', '', [s.cached ? 'Cached' : '', s.info].filter(Boolean).join(' · ')), icon('play'));
        b.title = 'Play source ' + (i + 1);
        $('sources').append(b);
      });
      $('sources').append(button('Add-on settings', 'sliders', settings, 'source'));
    };

    try {
      const data = shared
        ? await discover(targetItem, targetEp)
        : await json(api.endpoint(secret, targetItem.id, targetItem.type, targetEp?.season, targetEp?.episode), 25000);
      if (id !== loadID || rev !== providerRevision) return false;
      const choices = shared ? data.streams : api.sources(data.streams);
      if (!shared) {
        const byURL = new Map((data.streams || []).map(item => [item?.url, item]));
        for (const choice of choices) {
          const original = byURL.get(choice.url);
          if (!original) continue;
          const resolution = movieResolution(original);
          if (resolution !== 'Video') choice.quality = resolution;
          const extra = mediaHints(original).split(' · ').filter(tag =>
            tag && !choice.info.toLowerCase().includes(tag.toLowerCase()));
          choice.info = [choice.info, ...extra].join(' · ');
          if (window.AudioLanguage) {
            const rawText = [original.behaviorHints?.filename, original.name, original.title, original.description].filter(Boolean).join(' ');
            choice.qualityScore = window.AudioLanguage.qualityScore(rawText, choice.quality);
          }
        }
        if (window.AudioLanguage) choices.sort((a, b) => window.AudioLanguage.compareSources(a, b, sourceSortPrefs()));
      }
      const audioLang = window.AudioLanguage;
      const isMobile = Boolean(audioLang?.isMobileDevice?.());
      const allow4kOnPc = window.glassOptions?.allow4kOnPc !== false;
      const rawCount = choices.length;
      let deviceChoices = audioLang ? audioLang.filterStreamsForDevice(choices, isMobile, allow4kOnPc) : choices;
      if (audioLang && deviceChoices.length) {
        if (deviceChoices.some(s => !audioLang.isCamStream(s))) {
          deviceChoices = deviceChoices.filter(s => !audioLang.isCamStream(s));
        }
        if (deviceChoices.some(s => audioLang.streamQualityTier(s) === 0)) {
          deviceChoices = deviceChoices.filter(s => audioLang.streamQualityTier(s) === 0);
        }
        deviceChoices.sort((a, b) => audioLang.compareSources(a, b, sourceSortPrefs()));
      }
      const skipped4k = rawCount - deviceChoices.length;
      movieChoices = deviceChoices;
      if (!deviceChoices.length) {
        $('streamStatus').textContent = skipped4k > 0
          ? (isMobile
            ? 'Only 4K sources were found' + (targetEp ? ' for ' + shortEpLabel(targetEp) : '') + '. 4K playback is limited to PCs.'
            : 'Only 4K sources were found. Enable "Allow 4K on PC" in Options to play them.')
          : 'No compatible cached sources found' + (targetEp ? ' for ' + shortEpLabel(targetEp) : '') + '. Try another ' + (targetEp ? 'episode.' : 'movie.');
        renderSourceRows(deviceChoices);
        return false;
      }
      $('streamStatus').textContent = 'Loading…';
      const ok = await choose(deviceChoices[0], null, id, 0);
      if (id !== loadID || rev !== providerRevision) return false;
      if (!ok) {
        renderSourceRows(deviceChoices);
      } else {
        // Keep the source list hidden while the player is launching; populate quietly
        // after open so it's ready if the user closes the player and wants to pick manually.
        $('sourcePanel').hidden = true;
        renderSourceRows(deviceChoices);
        $('streamStatus').textContent = skipped4k > 0
          ? (isMobile ? '4K hidden on mobile · Select a source or tap Watch to play.' : '4K disabled in Options · Select a source or tap Watch to play.')
          : 'Select a source or tap Watch to play.';
      }
      return ok;
    } catch (err) {
      if (id !== loadID || rev !== providerRevision) return false;
      $('streamStatus').textContent = shared
        ? 'Could not load sources. ' + err.message
        : 'Could not load sources. Check your connection and TorBox settings.';
      $('sources').append(button('Add-on settings', 'sliders', settings, 'source'));
      return false;
    }
  }

  // ---- Cinema Player & Progress + Next Episode Autoplay ----
  const cinemaFrame = $('cinemaFrame');
  function saveProgress(time, duration, ended) {
    if (!playingItem || !Number.isFinite(duration) || !duration || time < 5) return;
    const isSeries = playingItem.type === 'series' && playingEpisode;
    const finished = ended || time >= duration * 0.92;

    if (isSeries) {
      const st = getShowState(playingItem.id);
      const k = epKey(playingEpisode.season, playingEpisode.episode);
      if (finished) {
        st.watched[k] = true;
        delete st.progress[k];
      } else {
        st.progress[k] = { time, duration };
      }
      st.last = { season: playingEpisode.season, episode: playingEpisode.episode, time: finished ? 0 : time, duration };
      history = history.filter(item => item.movie.id !== playingItem.id);
      const nextEp = finished ? getNextEpisode(selectedSeasons, playingEpisode.season, playingEpisode.episode) : null;
      if (finished && nextEp) {
        st.last = { season: nextEp.season, episode: nextEp.episode, time: 0, duration: 0 };
        history.unshift({ movie: playingItem, season: nextEp.season, episode: nextEp.episode, time: 0, duration: 0 });
      } else if (!finished) {
        history.unshift({ movie: playingItem, season: playingEpisode.season, episode: playingEpisode.episode, time, duration });
      }
      history = history.slice(0, 24);
      persist();
      return;
    }

    history = history.filter(item => item.movie.id !== playingItem.id);
    if (!ended && time < duration * 0.96) {
      history.unshift({ movie: playingItem, time, duration });
    }
    history = history.slice(0, 24);
    persist();
  }

  function closeCinema() {
    if (cinemaFrame) cinemaFrame.src = 'about:blank';
    if ($('cinema').open) $('cinema').close();
  }

  function play(url, meta, sourceIdx = 0, overrideStartTime = null) {
    playingItem = selected;
    playingEpisode = selected?.type === 'series' ? selectedEpisode : null;
    const isSeries = Boolean(playingItem?.type === 'series' && playingEpisode);
    const savedStart = isSeries
      ? (getEpisodeProgress(playingItem.id, playingEpisode.season, playingEpisode.episode)?.time || 0)
      : (resume(selected)?.time || 0);
    const start = overrideStartTime != null && Number.isFinite(overrideStartTime) && overrideStartTime >= 0
      ? overrideStartTime
      : window.glassOptions?.resume === false ? 0 : savedStart;
    const nextEp = isSeries ? getNextEpisode(selectedSeasons, playingEpisode.season, playingEpisode.episode) : null;
    const id = (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
    const label = [meta?.cached ? 'Cached' : '', meta?.info].filter(Boolean).join(' · ') || selected.name;
    const payload = {
      isMovie: true,
      isSeries,
      imdbId: selected?.id || '',
      mediaType: isSeries ? 'series' : 'movie',
      season: isSeries ? playingEpisode.season : undefined,
      episode: isSeries ? playingEpisode.episode : undefined,
      autoSubtitles: Boolean(window.glassOptions?.autoSubtitles),
      title: isSeries ? (selected.name + ' · ' + shortEpLabel(playingEpisode)) : selected.name,
      league: isSeries
        ? (shortEpLabel(playingEpisode) + ' · ' + playingEpisode.title)
        : (selected.year ? 'MOVIE · ' + selected.year : 'MOVIE'),
      startTime: start,
      nextEpisode: nextEp ? {
        season: nextEp.season,
        episode: nextEp.episode,
        label: shortEpLabel(nextEp),
        title: nextEp.title,
        thumbnail: nextEp.thumbnail || selected.background || ''
      } : null,
      activeMovieSourceIndex: sourceIdx,
      movieSources: movieChoices.map((s, idx) => ({
        index: idx,
        // Only opaque, short-lived selection tickets. No provider credentials.
        ticket: s.ticket || undefined,
        resolution: s.quality || 'HD',
        langRank: typeof s.langRank === 'number' ? s.langRank : 2,
        qualityTier: typeof s.qualityTier === 'number' ? s.qualityTier : undefined,
        name: [s.cached ? 'Cached' : '', s.info].filter(Boolean).join(' · ') || `Source ${idx + 1}`
      })),
      streams: [{
        url,
        name: label,
        resolution: meta?.quality || 'HD',
        type: 'video',
        mimeType: meta?.mimeType || '',
        isLive: false,
        streamType: 'BUFFERED'
      }],
      selectedIndex: 0
    };
    if (overrideStartTime != null) {
      if ($('cinema').open) cinemaFrame.contentWindow.postMessage({ type: 'glass-switch-ready', payload }, location.origin);
      return;
    }
    try { localStorage.setItem('glass-scores-stream-' + id, JSON.stringify(payload)); } catch {}
    cinemaFrame.src = '/stream-player.html?session=' + encodeURIComponent(id);
    if (!$('cinema').open) $('cinema').showModal();
  }

  let advancingEpisode = false;
  async function playNextEpisodeFromPlayer() {
    if (advancingEpisode || !selected || selected.type !== 'series' || !selectedEpisode) return;
    const nextEp = getNextEpisode(selectedSeasons, selectedEpisode.season, selectedEpisode.episode);
    if (!nextEp) { closeCinema(); return; }
    advancingEpisode = true;
    try {
      markEpisodeWatched(selected.id, selectedEpisode.season, selectedEpisode.episode);
      selectedEpisode = nextEp;
      activeSeasonNum = nextEp.season;
      renderSeasonPanel();
      drawButtons();
      const ok = await loadStreams(nextEp, { silent: true });
      if (!ok) {
        closeCinema();
        $('sourcePanel').scrollIntoView({ block: 'nearest' });
      }
    } finally {
      advancingEpisode = false;
    }
  }

  let switching = false;
  window.addEventListener('message', event => {
    if (event.origin !== location.origin || event.source !== cinemaFrame.contentWindow || !event.data) return;
    if (event.data.type === 'glass-scores-nuvio-player-close') {
      closeCinema();
    } else if (event.data.type === 'glass-scores-movie-progress') {
      saveProgress(Number(event.data.time), Number(event.data.duration), Boolean(event.data.ended));
    } else if (event.data.type === 'glass-scores-movie-select-source') {
      const idx = Number(event.data.index);
      const next = movieChoices[idx];
      if (!next || !selected || switching || !$('cinema').open) return;
      switching = true;
      const time = Math.max(0, Number(event.data.startTime) || 0);
      const failed = () => cinemaFrame.contentWindow?.postMessage({type: 'glass-switch-failed'}, location.origin);
      choose(next, null, loadID, idx, time).then(ok => {
        if (!ok) failed();
      }, failed).finally(() => { switching = false; });
    } else if (event.data.type === 'glass-scores-series-next-episode') {
      void playNextEpisodeFromPlayer();
    }
  });

  $('cinema').onclose = () => {
    if (cinemaFrame) cinemaFrame.src = 'about:blank';
    recent();
    if (selected) {
      if (selected.type === 'series' && selectedSeasons.length) renderSeasonPanel();
      drawButtons();
    }
    if (selected?.id === spotlight[featureIndex]?.id) feature(featureIndex);
    playingItem = null;
    playingEpisode = null;
  };

  window.GlassMovies = {
    openItem(raw, watch = false) {
      if (!raw || !raw.id) return false;
      const type = raw.type === 'series' ? 'series' : 'movie';
      const normalized = (api && typeof api.mediaItem === 'function' ? api.mediaItem(raw, type) : null) || {
        ...raw,
        type,
        name: raw.name || raw.title || raw.id
      };
      rememberItems([normalized]);
      detail(normalized, Boolean(watch));
      return true;
    },
    buildShelf(name, rawItems) {
      const normalized = (Array.isArray(rawItems) ? rawItems : [])
        .map(raw => {
          if (!raw || !raw.id) return null;
          const type = raw.type === 'series' ? 'series' : 'movie';
          return (api && typeof api.mediaItem === 'function' ? api.mediaItem(raw, type) : null) || {
            ...raw,
            type,
            name: raw.name || raw.title || raw.id
          };
        })
        .filter(Boolean);
      if (!normalized.length) return null;
      rememberItems(normalized);
      return shelf(name, normalized);
    }
  };

  route();
  void home();
})();
