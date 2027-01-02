'use strict';

// The URL contains a credential. Keep it off the server, out of logs and out of DOM labels.
(function () {
  const provider = 'https://torrentio.strem.fun';
  const catalog = 'https://v3-cinemeta.strem.io';
  const idOK = id => /^tt\d{5,12}$/.test(id);
  const keyPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

  function keyFrom(value) {
    const input = String(value).trim();
    if (keyPattern.test(input)) return input;
    const url = new URL(input);
    if (url.origin !== provider || url.username || url.password || url.search || url.hash) throw Error('Invalid provider');
    const parts = decodeURIComponent(url.pathname).split('/');
    if (parts.length !== 3 || parts[2] !== 'manifest.json') throw Error('Invalid path');
    const key = parts[1].split('|').find(x => x.startsWith('torbox='))?.slice(7);
    if (!keyPattern.test(key || '')) throw Error('Invalid key');
    return key;
  }

  const typeOK = t => t === 'movie' || t === 'series';

  function endpoint(key, id, type = 'movie', season, episode) {
    if (!keyPattern.test(key)) throw Error('Invalid input');
    const base = provider + '/sort=seeders|sizefilter=6GB|torbox=' + key;
    if (id === undefined) return base + '/manifest.json';
    if (!idOK(id) || !typeOK(type)) throw Error('Invalid input');
    if (type === 'series') {
      const s = Number(season);
      const e = Number(episode);
      if (!Number.isInteger(s) || s < 0 || s > 200 || !Number.isInteger(e) || e < 1 || e > 5000) {
        throw Error('Invalid episode');
      }
      return base + '/stream/series/' + id + ':' + s + ':' + e + '.json';
    }
    return base + '/stream/movie/' + id + '.json';
  }

  function catalogURL(search, genre, type = 'movie', options = {}) {
    const safeType = typeOK(type) ? type : 'movie';
    const rawCat = options && typeof options === 'object' ? options.catalogId : '';
    const catalogId = ['top', 'year', 'imdbRating'].includes(rawCat) ? rawCat : 'top';
    const skip = options && Number.isInteger(options.skip) && options.skip > 0 ? options.skip : 0;
    const extraParts = [];
    if (search) extraParts.push('search=' + encodeURIComponent(search));
    else if (genre) extraParts.push('genre=' + encodeURIComponent(genre));
    if (skip > 0) extraParts.push('skip=' + skip);
    const extra = extraParts.join('&');
    return catalog + '/catalog/' + safeType + '/' + catalogId + (extra ? '/' + extra : '') + '.json';
  }

  function mediaURL(value) {
    try {
      const u = new URL(value);
      if (u.protocol === 'https:' && !u.username && !u.password) return u.href;
    } catch {}
    return '';
  }

  function cleanYear(m, type) {
    const raw = String(m.releaseInfo || m.year || m.released || '').trim();
    if (type === 'series') {
      const range = raw.match(/^\d{4}(?:\s*[–-]\s*(?:\d{4})?)?/);
      if (range) return range[0].replace(/\s+/g, '');
    }
    return raw.slice(0, 4);
  }

  function extractTrailers(m) {
    const out = [];
    const seen = new Set();
    const push = id => {
      const clean = String(id || '').trim();
      if (/^[A-Za-z0-9_-]{11}$/.test(clean) && !seen.has(clean)) {
        seen.add(clean);
        out.push(clean);
      }
    };
    for (const t of Array.isArray(m?.trailerStreams) ? m.trailerStreams : []) push(t?.ytId);
    for (const t of Array.isArray(m?.trailers) ? m.trailers : []) {
      if (!t?.type || /trailer|teaser/i.test(String(t.type))) push(t?.source);
    }
    return out.slice(0, 3);
  }

  function mediaItem(m, fallbackType = 'movie') {
    if (!m || !idOK(m.id) || !m.name) return null;
    const rawType = m.type ? String(m.type).toLowerCase() : fallbackType;
    if (!typeOK(rawType)) return null;
    return {
      id: m.id,
      type: rawType,
      name: String(m.name).slice(0, 160),
      poster: mediaURL(m.poster),
      background: mediaURL(m.background),
      logo: mediaURL(m.logo),
      year: cleanYear(m, rawType),
      status: rawType === 'series' ? String(m.status || '').slice(0, 40) : '',
      genres: Array.isArray(m.genres) ? m.genres.slice(0, 4).map(String) : [],
      runtime: String(m.runtime || ''),
      rating: String(m.imdbRating || ''),
      description: String(m.description || '').slice(0, 1500),
      cast: Array.isArray(m.cast) ? m.cast.slice(0, 8).map(x => String(x || '').slice(0, 80)).filter(Boolean) : [],
      director: Array.isArray(m.director) ? m.director.slice(0, 3).map(x => String(x || '').slice(0, 80)).filter(Boolean) : [],
      trailers: extractTrailers(m)
    };
  }

  function movie(m) {
    if (!m || (m.type && m.type !== 'movie')) return null;
    return mediaItem(m, 'movie');
  }

  function series(m) {
    if (!m || (m.type && m.type !== 'series')) return null;
    return mediaItem(m, 'series');
  }

  function normalizeEpisodes(meta) {
    const list = Array.isArray(meta?.videos) ? meta.videos : [];
    const seen = new Set();
    const seasonsMap = new Map();
    for (const v of list) {
      if (!v) continue;
      const season = Number(v.season);
      const episode = Number(v.episode ?? v.number);
      if (!Number.isInteger(season) || season < 0 || season > 200 || !Number.isInteger(episode) || episode < 1 || episode > 5000) continue;
      const key = season + ':' + episode;
      if (seen.has(key)) continue;
      seen.add(key);
      if (!seasonsMap.has(season)) seasonsMap.set(season, []);
      const releasedRaw = String(v.released || v.firstAired || '');
      seasonsMap.get(season).push({
        season,
        episode,
        id: meta.id + ':' + season + ':' + episode,
        title: String(v.name || v.title || ('Episode ' + episode)).slice(0, 180),
        overview: String(v.overview || v.description || '').slice(0, 900),
        thumbnail: mediaURL(v.thumbnail),
        released: releasedRaw,
        rating: v.rating && String(v.rating) !== '0' ? String(v.rating) : ''
      });
    }
    const seasonNumbers = [...seasonsMap.keys()].sort((a, b) => {
      if (a === 0 && b !== 0) return 1;
      if (b === 0 && a !== 0) return -1;
      return a - b;
    });
    return seasonNumbers.map(num => ({
      season: num,
      label: num === 0 ? 'Specials' : 'Season ' + num,
      episodes: seasonsMap.get(num).sort((a, b) => a.episode - b.episode)
    }));
  }

  function getAudioLang() {
    if (typeof window !== 'undefined' && window.AudioLanguage) return window.AudioLanguage;
    if (typeof require === 'function') return require('./audio-language.js');
    return null;
  }

  function sources(list) {
    const lang = getAudioLang();
    const seen = new Set();
    const results = [];
    for (const s of Array.isArray(list) ? list : []) {
      const url = mediaURL(s?.url);
      // Accept direct provider links only. Torrent-only results need a separate client.
      if (!url || s.behaviorHints?.proxyHeaders || seen.has(url)) continue;
      const parsedUrl = new URL(url);
      const host = parsedUrl.hostname.toLowerCase();
      if (host === 'localhost' || host.endsWith('.local') || host.includes(':') || /^\d+\.\d+\.\d+\.\d+$/.test(host)) continue;
      if (host !== 'torrentio.strem.fun' && host !== 'torbox.app' && !host.endsWith('.torbox.app') && !/(?:^|\.)tb-cdn\./.test(host)) continue;
      seen.add(url);
      const rawLabel = [s.behaviorHints?.filename, s.name, s.title || s.description].filter(Boolean).join(' ').replace(/\s+/g, ' ');
      const label = [s.name, s.title || s.description].filter(Boolean).join(' ').replace(/\s+/g, ' ');
      const quality = label.match(/\b(4k|2160p|1080p|720p|480p|360p)\b/i)?.[0] || 'Video';
      const size = label.match(/\b\d+(?:[.,]\d+)?\s*[GM]B\b/i)?.[0];
      const tags = label.match(/\b(?:HEVC|H[. ]?26[45]|x26[45]|AV1|DV|Dolby[ .-]?Vision|HDR10(?:\+|Plus)?|HDR|HLG|10[ .-]?bit|IMAX|Remux|BluRay|WEB-DL|WEBRip|MP4|MKV|TrueHD|DTS(?:-HD(?: MA)?)?|DDP|EAC3|AC3|AAC|Atmos)\b/ig) || [];
      const langRank = lang ? lang.englishLanguageRank(rawLabel) : 2;
      const langTag = lang ? lang.languageLabel(rawLabel) : '';
      const profile = lang ? lang.qualityProfile(rawLabel, quality) : null;
      const mergedTags = [];
      const seenTags = new Set();
      for (const t of [...(profile ? profile.tags : []), ...tags.map(x => x.toUpperCase())]) {
        const key = t.toLowerCase().replace(/[ .-]/g, '');
        if (!t || seenTags.has(key)) continue;
        seenTags.add(key);
        mergedTags.push(t);
      }
      const info = [size, langTag, ...mergedTags].filter(Boolean).join(' · ');
      results.push({
        url,
        quality,
        info: info || 'TorBox',
        cached: /\[TB\+\]/i.test(label),
        langRank,
        qualityScore: profile ? profile.score : undefined
      });
    }
    if (lang) {
      results.sort((a, b) => lang.compareSources(a, b, { streamMode: 'hdr' }));
    } else {
      const resRank = q => {
        const m = String(q || '').toLowerCase();
        if (m === '4k' || m === '2160p') return 2160;
        const n = parseInt(m, 10);
        return Number.isFinite(n) ? n : 0;
      };
      results.sort((a, b) => (resRank(b.quality) - resRank(a.quality)) || (Number(b.cached) - Number(a.cached)));
    }
    return results;
  }

  const api = { keyFrom, endpoint, catalogURL, mediaItem, movie, series, normalizeEpisodes, sources };
  if (typeof module !== 'undefined') module.exports = api;
  else window.MovieAddon = api;
})();
