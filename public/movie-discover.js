'use strict';

// Pure discovery, genre, franchise, sorting, filtering, and similarity helpers
// for Movies & Shows. Shared by public/movies.js and Node unit tests.
(function () {
  const MOVIE_GENRES = [
    'Action', 'Adventure', 'Animation', 'Biography', 'Comedy', 'Crime',
    'Documentary', 'Drama', 'Family', 'Fantasy', 'History', 'Horror',
    'Mystery', 'Romance', 'Sci-Fi', 'Sport', 'Thriller', 'War', 'Western'
  ];

  const SERIES_EXTRA_GENRES = ['Reality-TV', 'Talk-Show', 'Game-Show'];

  function getGenres(typeFilter = 'all') {
    if (typeFilter === 'series') return [...MOVIE_GENRES, ...SERIES_EXTRA_GENRES];
    return [...MOVIE_GENRES];
  }

  const RECENT_YEARS = ['2026', '2025', '2024', '2023', '2022', '2021', '2020', '2019', '2018', '2017', '2016', '2015', '2010', '2000', '1990'];

  const DECADES = [
    { id: 'all', label: 'All eras' },
    { id: '2020s', label: '2020s' },
    { id: '2010s', label: '2010s' },
    { id: '2000s', label: '2000s' },
    { id: '1990s', label: '1990s' },
    { id: '1980s', label: '1980s' },
    { id: 'classic', label: 'Pre-1980' }
  ];

  const SORT_OPTIONS = [
    { id: 'popular', label: 'Most popular' },
    { id: 'newest', label: 'Newest first' },
    { id: 'oldest', label: 'Oldest first' },
    { id: 'rating', label: 'Highest rated' },
    { id: 'title', label: 'Title A–Z' },
    { id: 'runtime', label: 'Shortest runtime' }
  ];

  const FEED_OPTIONS = [
    { id: 'top', label: 'Popular' },
    { id: 'imdbRating', label: 'Top rated' },
    { id: 'year:2026', label: 'New in 2026' },
    { id: 'year:2025', label: '2025' }
  ];

  const FRANCHISES = [
    { id: 'star-wars', name: 'Star Wars', tagline: 'A galaxy far, far away', queries: ['Star Wars', 'Mandalorian'], match: /\b(?:star wars|mandalorian|andor|ahsoka|obi-wan|rogue one|solo: a star wars|book of boba fett)\b/i, type: 'all', tint: '#23324a' },
    { id: 'marvel', name: 'Marvel / Avengers', tagline: 'Infinity & Multiverse sagas', queries: ['Avengers', 'Iron Man', 'Captain America', 'Guardians of the Galaxy'], match: /\b(?:avengers|iron man|captain america|thor|guardians of the galaxy|black panther|doctor strange|ant-man|black widow|thunderbolts|loki|wandavision|captain marvel)\b/i, type: 'all', tint: '#4b2528' },
    { id: 'spider-man', name: 'Spider-Man', tagline: 'Live-action & Spider-Verse', queries: ['Spider-Man'], match: /\bspider[- ]?man\b/i, type: 'all', tint: '#4c222d' },
    { id: 'batman', name: 'Batman', tagline: 'Gotham City chronicles', queries: ['Batman', 'The Dark Knight'], match: /\b(?:batman|the dark knight|dark knight rises|dark knight returns)\b/i, type: 'all', tint: '#262b38' },
    { id: 'harry-potter', name: 'Harry Potter', tagline: 'Wizarding World saga', queries: ['Harry Potter', 'Fantastic Beasts'], match: /\b(?:harry potter|fantastic beasts)\b/i, type: 'movie', tint: '#3d3020' },
    { id: 'lotr', name: 'Lord of the Rings', tagline: 'Middle-earth adventures', queries: ['Lord of the Rings', 'The Hobbit'], match: /\b(?:lord of the rings|the hobbit|rings of power)\b/i, type: 'all', tint: '#2a3a2d' },
    { id: 'john-wick', name: 'John Wick', tagline: 'High Table action saga', queries: ['John Wick'], match: /\b(?:john wick|ballerina.*john wick|the continental)\b/i, type: 'all', tint: '#2f293b' },
    { id: 'dune', name: 'Dune', tagline: 'Arrakis sci-fi epic', queries: ['Dune'], match: /\bdune\b/i, type: 'all', tint: '#4a3520' },
    { id: 'mission-impossible', name: 'Mission: Impossible', tagline: 'IMF espionage thrillers', queries: ['Mission: Impossible'], match: /\bmission\s*[: ]?\s*impossible\b/i, type: 'movie', tint: '#273444' },
    { id: 'fast-furious', name: 'Fast & Furious', tagline: 'Street racing & heists', queries: ['Fast & Furious', 'Fast Five', 'Furious 7'], match: /\b(?:fast\s*(?:&|and)\s*furious|2 fast 2 furious|tokyo drift|fast five|furious 7|fast x|hobbs\s*(?:&|and)\s*shaw|the fate of the furious)\b/i, type: 'movie', tint: '#3f2e22' },
    { id: 'jurassic', name: 'Jurassic', tagline: 'Dinosaurs unleashed', queries: ['Jurassic Park', 'Jurassic World'], match: /\bjurassic\b/i, type: 'all', tint: '#233b2e' },
    { id: 'james-bond', name: 'James Bond', tagline: '007 spy classics', queries: ['James Bond', 'Casino Royale', 'Skyfall'], match: /\b(?:james bond|casino royale|skyfall|spectre|no time to die|quantum of solace|goldeneye|goldfinger|from russia with love|live and let die|dr\.? no|thunderball|licence to kill|tomorrow never dies|die another day|the world is not enough|octopussy|moonraker|for your eyes only)\b/i, type: 'movie', tint: '#2c313c' },
    { id: 'matrix', name: 'The Matrix', tagline: 'Enter the simulation', queries: ['The Matrix'], match: /\bthe matrix\b/i, type: 'movie', tint: '#1f362b' },
    { id: 'x-men', name: 'X-Men', tagline: 'Mutants & Wolverine', queries: ['X-Men', 'Deadpool', 'Wolverine'], match: /\b(?:x[- ]men|wolverine|deadpool|logan)\b/i, type: 'all', tint: '#333447' },
    { id: 'pirates', name: 'Pirates of the Caribbean', tagline: 'High-seas fantasy', queries: ['Pirates of the Caribbean'], match: /\bpirates of the caribbean\b/i, type: 'movie', tint: '#253940' },
    { id: 'indiana-jones', name: 'Indiana Jones', tagline: 'Classic globe-trotting adventure', queries: ['Indiana Jones'], match: /\bindiana jones\b/i, type: 'movie', tint: '#423322' },
    { id: 'alien', name: 'Alien', tagline: 'Sci-fi survival horror', queries: ['Alien', 'Aliens', 'Prometheus'], match: /\b(?:alien\b|aliens\b|prometheus)\b/i, type: 'movie', tint: '#1f2e2d' },
    { id: 'planet-apes', name: 'Planet of the Apes', tagline: 'Rise, dawn & kingdom', queries: ['Planet of the Apes'], match: /\bplanet of the apes\b/i, type: 'movie', tint: '#2f3829' },
    { id: 'hunger-games', name: 'The Hunger Games', tagline: 'Panem rebellion saga', queries: ['The Hunger Games'], match: /\bhunger games\b/i, type: 'movie', tint: '#442b23' },
    { id: 'rocky', name: 'Rocky & Creed', tagline: 'Championship boxing drama', queries: ['Rocky', 'Creed'], match: /\b(?:rocky(?:\s+(?:ii|iii|iv|v|balboa|2|3|4|5))?$|creed(?:\s+(?:ii|iii|2|3))?$)\b/i, type: 'movie', tint: '#3c2b2b' },
    { id: 'godfather', name: 'The Godfather', tagline: 'Corleone crime trilogy', queries: ['The Godfather'], match: /\bthe godfather\b/i, type: 'movie', tint: '#302424' },
    { id: 'toy-story', name: 'Toy Story', tagline: 'Pixar classic adventures', queries: ['Toy Story'], match: /\btoy story\b/i, type: 'movie', tint: '#273a52' },
    { id: 'shrek', name: 'Shrek', tagline: 'Far Far Away comedy', queries: ['Shrek', 'Puss in Boots'], match: /\b(?:shrek|puss in boots)\b/i, type: 'movie', tint: '#2d3f26' },
    { id: 'mad-max', name: 'Mad Max', tagline: 'Wasteland road epics', queries: ['Mad Max', 'Furiosa'], match: /\b(?:mad max|furiosa)\b/i, type: 'movie', tint: '#4c2e1f' },
    { id: 'blade-runner', name: 'Blade Runner', tagline: 'Neo-noir cyberpunk', queries: ['Blade Runner'], match: /\bblade runner\b/i, type: 'movie', tint: '#253145' },
    { id: 'back-to-future', name: 'Back to the Future', tagline: 'Time-travel trilogy', queries: ['Back to the Future'], match: /\bback to the future\b/i, type: 'movie', tint: '#25354c' },
    { id: 'scream', name: 'Scream', tagline: 'Meta slasher mystery', queries: ['Scream'], match: /\bscream\b/i, type: 'movie', tint: '#382531' },
    { id: 'conjuring', name: 'The Conjuring', tagline: 'Paranormal universe', queries: ['The Conjuring', 'Annabelle', 'The Nun'], match: /\b(?:the conjuring|annabelle|the nun)\b/i, type: 'movie', tint: '#2e2629' },
    { id: 'bourne', name: 'Jason Bourne', tagline: 'Covert espionage thrillers', queries: ['Bourne'], match: /\bbourne\b/i, type: 'movie', tint: '#24313d' },
    { id: 'transformers', name: 'Transformers', tagline: 'Autobots vs Decepticons', queries: ['Transformers', 'Bumblebee'], match: /\b(?:transformers|bumblebee)\b/i, type: 'movie', tint: '#2b3248' }
  ];

  function parseYear(yearStr) {
    const m = String(yearStr || '').match(/\b(19\d{2}|20\d{2})\b/);
    return m ? Number(m[1]) : 0;
  }

  function parseRating(ratingStr) {
    const s = String(ratingStr || '').trim();
    if (!s || s === 'N/A') return 0;
    const n = parseFloat(s);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  function parseRuntimeMinutes(runtimeStr) {
    const s = String(runtimeStr || '').trim().toLowerCase();
    if (!s) return 0;
    let total = 0;
    const h = s.match(/(\d+)\s*h/);
    const m = s.match(/(\d+)\s*m(?:in)?/);
    if (h) total += Number(h[1]) * 60;
    if (m) total += Number(m[1]);
    if (!total) {
      const bare = s.match(/^(\d+)$/);
      if (bare) total = Number(bare[1]);
    }
    return total;
  }

  function effectiveRating(item, rtLookup) {
    if (rtLookup && item?.id) {
      const rt = typeof rtLookup.get === 'function' ? rtLookup.get(item.id) : rtLookup[item.id];
      if (rt && Number.isInteger(rt.rt)) return rt.rt / 10;
    }
    return parseRating(item?.rating);
  }

  function matchesDecade(year, decade) {
    if (!decade || decade === 'all') return true;
    if (!year) return false;
    if (decade === '2020s') return year >= 2020 && year <= 2029;
    if (decade === '2010s') return year >= 2010 && year <= 2019;
    if (decade === '2000s') return year >= 2000 && year <= 2009;
    if (decade === '1990s') return year >= 1990 && year <= 1999;
    if (decade === '1980s') return year >= 1980 && year <= 1989;
    if (decade === 'classic') return year < 1980;
    if (/^\d{4}$/.test(decade)) return year === Number(decade);
    return true;
  }

  function dedupeItems(items) {
    const seen = new Set();
    const out = [];
    for (const item of Array.isArray(items) ? items : []) {
      if (!item || !item.id || seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
    }
    return out;
  }

  const FRANCHISE_NOISE = /\b(?:first look|making of|behind the scenes|truth serum|like john wick|honest trailer|pitch meeting|explained|recap|featurette|blooper|outtake|deleted scene|fan film|parody|spoof|tribute to|how to draw)\b/i;

  function filterFranchiseResults(items, franchise) {
    if (!franchise) return dedupeItems(items);
    const filtered = dedupeItems(items).filter(item => {
      const name = String(item.name || '');
      if (FRANCHISE_NOISE.test(name)) return false;
      if (franchise.type && franchise.type !== 'all' && item.type !== franchise.type) return false;
      if (franchise.match && !franchise.match.test(name)) return false;
      return true;
    });
    return filtered;
  }

  function findFranchiseForItem(item) {
    if (!item?.name) return null;
    const name = String(item.name);
    for (const f of FRANCHISES) {
      if (f.type && f.type !== 'all' && item.type !== f.type) continue;
      if (f.match && f.match.test(name)) return f;
    }
    return null;
  }

  function filterItems(items, opts = {}) {
    const type = opts.type || 'all';
    const genre = opts.genre && opts.genre !== 'all' ? String(opts.genre).toLowerCase() : '';
    const minRating = Number(opts.minRating) || 0;
    const decade = opts.decade || 'all';
    const query = String(opts.query || '').trim().toLowerCase();
    const rtLookup = opts.rtLookup || null;
    const excludeSet = opts.excludeIds instanceof Set ? opts.excludeIds : null;

    return dedupeItems(items).filter(item => {
      if (excludeSet && excludeSet.has(item.id)) return false;
      if (type !== 'all' && (item.type || 'movie') !== type) return false;
      if (genre) {
        const genres = Array.isArray(item.genres) ? item.genres : [];
        if (!genres.some(g => String(g || '').toLowerCase() === genre)) return false;
      }
      if (decade !== 'all' && !matchesDecade(parseYear(item.year), decade)) return false;
      if (minRating > 0 && effectiveRating(item, rtLookup) < minRating) return false;
      if (query) {
        const hay = [item.name, item.year, ...(item.genres || [])].join(' ').toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }

  function sortItems(items, mode = 'popular', rtLookup = null) {
    const list = dedupeItems(items);
    if (mode === 'popular') return list;
    const copy = [...list];
    if (mode === 'newest') {
      copy.sort((a, b) => (parseYear(b.year) - parseYear(a.year)) || (effectiveRating(b, rtLookup) - effectiveRating(a, rtLookup)));
    } else if (mode === 'oldest') {
      copy.sort((a, b) => {
        const ay = parseYear(a.year) || 9999;
        const by = parseYear(b.year) || 9999;
        return (ay - by) || String(a.name || '').localeCompare(String(b.name || ''));
      });
    } else if (mode === 'rating') {
      copy.sort((a, b) => (effectiveRating(b, rtLookup) - effectiveRating(a, rtLookup)) || (parseYear(b.year) - parseYear(a.year)));
    } else if (mode === 'title') {
      copy.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
    } else if (mode === 'runtime') {
      copy.sort((a, b) => {
        const ar = parseRuntimeMinutes(a.runtime) || 9999;
        const br = parseRuntimeMinutes(b.runtime) || 9999;
        return (ar - br) || (effectiveRating(b, rtLookup) - effectiveRating(a, rtLookup));
      });
    }
    return copy;
  }

  function computeSimilar(target, pool, limit = 10) {
    if (!target || !target.id) return [];
    const targetGenres = new Set((target.genres || []).map(g => String(g || '').toLowerCase()));
    const targetYear = parseYear(target.year);
    const scored = [];
    for (const item of dedupeItems(pool)) {
      if (item.id === target.id) continue;
      let score = 0;
      const itemGenres = (item.genres || []).map(g => String(g || '').toLowerCase());
      let overlap = 0;
      for (const g of itemGenres) {
        if (targetGenres.has(g)) overlap++;
      }
      if (!overlap && targetGenres.size > 0) continue;
      score += overlap * 3;
      if ((item.type || 'movie') === (target.type || 'movie')) score += 2;
      const y = parseYear(item.year);
      if (targetYear && y) {
        const diff = Math.abs(targetYear - y);
        if (diff <= 5) score += 2;
        else if (diff <= 15) score += 1;
      }
      const r = parseRating(item.rating);
      if (r >= 7.5) score += 1.5;
      else if (r >= 6.5) score += 0.75;
      scored.push({ item, score });
    }
    scored.sort((a, b) => b.score - a.score || parseRating(b.item.rating) - parseRating(a.item.rating));
    return scored.slice(0, limit).map(s => s.item);
  }

  function pickSurprise(pool, opts = {}) {
    const excludeIds = opts.excludeIds instanceof Set ? opts.excludeIds : new Set();
    const minRating = Number(opts.minRating) || 0;
    const rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
    const clean = dedupeItems(pool);
    if (!clean.length) return null;
    const preferred = clean.filter(item => !excludeIds.has(item.id) && (minRating <= 0 || parseRating(item.rating) >= minRating));
    const fallback = clean.filter(item => !excludeIds.has(item.id));
    const bucket = preferred.length ? preferred : (fallback.length ? fallback : clean);
    const idx = Math.floor(Math.max(0, Math.min(0.999999, rng())) * bucket.length);
    return bucket[idx] || null;
  }

  function buildDiscoverHash(state = {}) {
    const params = new URLSearchParams();
    if (state.mode && state.mode !== 'genre') params.set('mode', state.mode);
    if (state.mode === 'franchise' && state.franchise) params.set('franchise', state.franchise);
    else if (state.mode === 'year' && state.year) params.set('year', state.year);
    else if (state.genre && state.genre !== 'All') params.set('genre', state.genre);
    if (state.feed && state.feed !== 'top' && state.mode !== 'franchise' && state.mode !== 'year') params.set('feed', state.feed);
    if (state.sort && state.sort !== 'popular') params.set('sort', state.sort);
    if (state.minRating && Number(state.minRating) > 0) params.set('minRating', String(state.minRating));
    if (state.decade && state.decade !== 'all' && state.mode !== 'year') params.set('decade', state.decade);
    const qs = params.toString();
    return '#discover' + (qs ? '?' + qs : '');
  }

  function parseDiscoverHash(hash) {
    const raw = String(hash || '');
    const qIndex = raw.indexOf('?');
    const params = new URLSearchParams(qIndex >= 0 ? raw.slice(qIndex + 1) : '');
    const modeRaw = params.get('mode') || (params.get('franchise') ? 'franchise' : params.get('year') ? 'year' : 'genre');
    const mode = ['genre', 'franchise', 'year'].includes(modeRaw) ? modeRaw : 'genre';
    return {
      mode,
      genre: params.get('genre') || 'All',
      franchise: params.get('franchise') || FRANCHISES[0].id,
      year: params.get('year') || '2026',
      feed: params.get('feed') || 'top',
      sort: params.get('sort') || (mode === 'franchise' ? 'oldest' : 'popular'),
      minRating: Number(params.get('minRating')) || 0,
      decade: params.get('decade') || 'all'
    };
  }

  const api = {
    MOVIE_GENRES,
    SERIES_EXTRA_GENRES,
    RECENT_YEARS,
    DECADES,
    SORT_OPTIONS,
    FEED_OPTIONS,
    FRANCHISES,
    getGenres,
    parseYear,
    parseRating,
    parseRuntimeMinutes,
    effectiveRating,
    matchesDecade,
    dedupeItems,
    filterFranchiseResults,
    findFranchiseForItem,
    filterItems,
    sortItems,
    computeSimilar,
    pickSurprise,
    buildDiscoverHash,
    parseDiscoverHash
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.MovieDiscover = api;
})();
