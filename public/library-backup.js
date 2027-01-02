'use strict';

// Pure JSON backup/restore validation and merge helpers for Glass Streams
// library data and preferences. Shared by preferences.js, movies.js, and tests.
(function () {
  const MAX_BACKUP_BYTES = 5 * 1024 * 1024;
  const ID_OK = id => /^tt\d{5,12}$/.test(String(id || ''));
  const STREAM_MODES = ['best', 'hdr', 'mp4', 'fast'];

  function cleanMediaItem(raw) {
    if (!raw || typeof raw !== 'object' || !ID_OK(raw.id) || !raw.name) return null;
    const type = raw.type === 'series' ? 'series' : 'movie';
    const safeUrl = val => {
      try {
        const u = new URL(String(val || ''));
        return u.protocol === 'https:' && !u.username && !u.password ? u.href : '';
      } catch {
        return '';
      }
    };
    return {
      id: String(raw.id),
      type,
      name: String(raw.name).slice(0, 160),
      poster: safeUrl(raw.poster),
      background: safeUrl(raw.background),
      logo: safeUrl(raw.logo),
      year: String(raw.year || '').slice(0, 20),
      status: type === 'series' ? String(raw.status || '').slice(0, 40) : '',
      genres: Array.isArray(raw.genres) ? raw.genres.slice(0, 6).map(x => String(x || '').slice(0, 40)).filter(Boolean) : [],
      runtime: String(raw.runtime || '').slice(0, 30),
      rating: String(raw.rating || '').slice(0, 10),
      description: String(raw.description || '').slice(0, 1500),
      cast: Array.isArray(raw.cast) ? raw.cast.slice(0, 8).map(x => String(x || '').slice(0, 80)).filter(Boolean) : [],
      director: Array.isArray(raw.director) ? raw.director.slice(0, 3).map(x => String(x || '').slice(0, 80)).filter(Boolean) : [],
      trailers: Array.isArray(raw.trailers) ? raw.trailers.map(String).filter(x => /^[A-Za-z0-9_-]{11}$/.test(x)).slice(0, 3) : []
    };
  }

  function cleanCollections(list) {
    if (!Array.isArray(list)) return [];
    const seenIds = new Set();
    const out = [];
    for (const col of list.slice(0, 50)) {
      if (!col || typeof col !== 'object') continue;
      const name = String(col.name || '').trim().slice(0, 50);
      const id = String(col.id || '').trim().slice(0, 64).replace(/[^a-zA-Z0-9_-]/g, '');
      if (!name || !id || seenIds.has(id)) continue;
      seenIds.add(id);
      const seenItems = new Set();
      const items = [];
      for (const rawItem of Array.isArray(col.items) ? col.items.slice(0, 500) : []) {
        const clean = cleanMediaItem(rawItem);
        if (!clean || seenItems.has(clean.id)) continue;
        seenItems.add(clean.id);
        items.push(clean);
      }
      out.push({ id, name, items });
    }
    return out;
  }

  function cleanLibrary(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const saved = [];
    const seenSaved = new Set();
    for (const item of Array.isArray(src.saved) ? src.saved.slice(0, 1000) : []) {
      const clean = cleanMediaItem(item);
      if (!clean || seenSaved.has(clean.id)) continue;
      seenSaved.add(clean.id);
      saved.push(clean);
    }

    const history = [];
    const seenHist = new Set();
    for (const entry of Array.isArray(src.history) ? src.history.slice(0, 100) : []) {
      const movie = cleanMediaItem(entry?.movie);
      if (!movie || seenHist.has(movie.id)) continue;
      seenHist.add(movie.id);
      const row = {
        movie,
        time: Math.max(0, Number(entry.time) || 0),
        duration: Math.max(0, Number(entry.duration) || 0)
      };
      if (Number.isInteger(entry.season) && entry.season >= 0) row.season = entry.season;
      if (Number.isInteger(entry.episode) && entry.episode >= 1) row.episode = entry.episode;
      history.push(row);
    }

    const episodeState = {};
    if (src.episodeState && typeof src.episodeState === 'object' && !Array.isArray(src.episodeState)) {
      for (const [showId, st] of Object.entries(src.episodeState)) {
        if (!ID_OK(showId) || !st || typeof st !== 'object') continue;
        const watched = {};
        if (st.watched && typeof st.watched === 'object') {
          for (const [k, v] of Object.entries(st.watched)) {
            if (/^\d{1,3}:\d{1,4}$/.test(k) && v) watched[k] = true;
          }
        }
        const progress = {};
        if (st.progress && typeof st.progress === 'object') {
          for (const [k, v] of Object.entries(st.progress)) {
            if (/^\d{1,3}:\d{1,4}$/.test(k) && v && typeof v === 'object') {
              progress[k] = {
                time: Math.max(0, Number(v.time) || 0),
                duration: Math.max(0, Number(v.duration) || 0)
              };
            }
          }
        }
        let last = null;
        if (st.last && Number.isInteger(st.last.season) && Number.isInteger(st.last.episode)) {
          last = {
            season: Math.max(0, st.last.season),
            episode: Math.max(1, st.last.episode),
            time: Math.max(0, Number(st.last.time) || 0),
            duration: Math.max(0, Number(st.last.duration) || 0)
          };
        }
        episodeState[showId] = { watched, progress, last };
      }
    }

    const watchedMovies = {};
    if (src.watchedMovies && typeof src.watchedMovies === 'object' && !Array.isArray(src.watchedMovies)) {
      for (const [id, v] of Object.entries(src.watchedMovies)) {
        if (ID_OK(id) && v) watchedMovies[id] = true;
      }
    }

    const recentSearches = Array.isArray(src.recentSearches)
      ? src.recentSearches.map(s => String(s || '').trim().slice(0, 80)).filter(Boolean).slice(0, 12)
      : [];

    const collections = cleanCollections(src.collections);

    return { saved, history, episodeState, watchedMovies, recentSearches, collections };
  }

  function cleanPreferences(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const out = {};
    if (['ask', 'movies', 'sports'].includes(raw.start)) out.start = raw.start;
    if (typeof raw.resume === 'boolean') out.resume = raw.resume;
    if (typeof raw.rotate === 'boolean') out.rotate = raw.rotate;
    if (STREAM_MODES.includes(raw.streamMode)) out.streamMode = raw.streamMode;
    if (typeof raw.allow4kOnPc === 'boolean') out.allow4kOnPc = raw.allow4kOnPc;
    if (typeof raw.autoSubtitles === 'boolean') out.autoSubtitles = raw.autoSubtitles;
    return out;
  }

  function buildBackupPayload(library, preferences) {
    return {
      app: 'glass-streams',
      version: 1,
      exportedAt: new Date().toISOString(),
      library: cleanLibrary(library),
      preferences: cleanPreferences(preferences) || {}
    };
  }

  function parseAndValidateBackup(rawText) {
    if (typeof rawText !== 'string' || !rawText.trim()) throw Error('Backup file is empty.');
    if (rawText.length > MAX_BACKUP_BYTES) throw Error('Backup file is larger than 5 MB.');
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      throw Error('Backup file is not valid JSON.');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw Error('Invalid backup format.');
    }
    if (parsed.app && parsed.app !== 'glass-streams') {
      throw Error('This file is not a Glass Streams backup.');
    }
    const rawLib = parsed.library || (parsed.saved || parsed.watchedMovies || parsed.episodeState || parsed.history || parsed.collections ? parsed : null);
    if (!rawLib) {
      throw Error('Backup file contains no library data.');
    }
    const library = cleanLibrary(rawLib);
    const preferences = cleanPreferences(parsed.preferences);
    const summary = {
      saved: library.saved.length,
      watchedMovies: Object.keys(library.watchedMovies).length,
      shows: Object.keys(library.episodeState).length,
      collections: library.collections.length,
      history: library.history.length
    };
    return { library, preferences, summary };
  }

  function mergeLibraries(current, incoming, mode = 'merge') {
    const inc = cleanLibrary(incoming);
    if (mode === 'replace') return inc;
    const cur = cleanLibrary(current);

    const savedMap = new Map();
    for (const item of [...inc.saved, ...cur.saved]) {
      if (!savedMap.has(item.id)) savedMap.set(item.id, item);
    }
    const histMap = new Map();
    for (const row of [...cur.history, ...inc.history]) {
      if (!histMap.has(row.movie.id)) histMap.set(row.movie.id, row);
    }
    const watchedMovies = { ...inc.watchedMovies, ...cur.watchedMovies };

    const episodeState = { ...cur.episodeState };
    for (const [showId, st] of Object.entries(inc.episodeState)) {
      const existing = episodeState[showId] || { watched: {}, progress: {}, last: null };
      episodeState[showId] = {
        watched: { ...existing.watched, ...st.watched },
        progress: { ...st.progress, ...existing.progress },
        last: existing.last || st.last
      };
    }

    const recentSearches = [];
    const seenTerms = new Set();
    for (const t of [...cur.recentSearches, ...inc.recentSearches]) {
      const k = t.toLowerCase();
      if (seenTerms.has(k)) continue;
      seenTerms.add(k);
      recentSearches.push(t);
      if (recentSearches.length >= 6) break;
    }

    const colMap = new Map();
    for (const col of [...cur.collections, ...inc.collections]) {
      if (!colMap.has(col.id)) {
        colMap.set(col.id, { id: col.id, name: col.name, items: [...col.items] });
      } else {
        const target = colMap.get(col.id);
        const ids = new Set(target.items.map(i => i.id));
        for (const item of col.items) {
          if (!ids.has(item.id)) { target.items.push(item); ids.add(item.id); }
        }
      }
    }

    return {
      saved: [...savedMap.values()],
      history: [...histMap.values()].slice(0, 24),
      episodeState,
      watchedMovies,
      recentSearches,
      collections: [...colMap.values()]
    };
  }

  const api = {
    STREAM_MODES,
    cleanLibrary,
    cleanPreferences,
    buildBackupPayload,
    parseAndValidateBackup,
    mergeLibraries
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.LibraryBackup = api;
})();
