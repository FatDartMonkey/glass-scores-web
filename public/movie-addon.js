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

  function endpoint(key, id) {
    if (!keyPattern.test(key) || (id !== undefined && !idOK(id))) throw Error('Invalid input');
    const base = provider + '/sort=seeders|sizefilter=4GB|torbox=' + key;
    return base + (id === undefined ? '/manifest.json' : '/stream/movie/' + id + '.json');
  }

  function catalogURL(search, genre) {
    const extra = search ? 'search=' + encodeURIComponent(search) : genre ? 'genre=' + encodeURIComponent(genre) : '';
    return catalog + '/catalog/movie/top' + (extra ? '/' + extra : '') + '.json';
  }

  function mediaURL(value) {
    try {
      const u = new URL(value);
      if (u.protocol === 'https:' && !u.username && !u.password) return u.href;
    } catch {}
    return '';
  }

  function movie(m) {
    if (!m || !idOK(m.id) || !m.name || (m.type && m.type !== 'movie')) return null;
    return {
      id: m.id, name: String(m.name).slice(0, 160),
      poster: mediaURL(m.poster), background: mediaURL(m.background), logo: mediaURL(m.logo),
      year: String(m.releaseInfo || m.year || m.released || '').slice(0, 4),
      genres: Array.isArray(m.genres) ? m.genres.slice(0, 4).map(String) : [],
      runtime: String(m.runtime || ''), rating: String(m.imdbRating || ''),
      description: String(m.description || '').slice(0, 1500)
    };
  }

  function sources(list) {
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
      const label = [s.name, s.title || s.description].filter(Boolean).join(' ').replace(/\s+/g, ' ');
      const quality = label.match(/\b(4k|2160p|1080p|720p|480p|360p)\b/i)?.[0] || 'Video';
      const size = label.match(/\b\d+(?:[.,]\d+)?\s*[GM]B\b/i)?.[0];
      const tags = label.match(/\b(?:HEVC|H[. ]?26[45]|x26[45]|AV1|DV|HDR10|HDR|BluRay|WEB-DL|MP4|MKV|AAC|Atmos)\b/ig) || [];
      const info = [size, ...new Set(tags.map(x => x.toUpperCase()))].filter(Boolean).join(' · ');
      results.push({ url, quality, info: info || 'TorBox', cached: /\[TB\+\]/i.test(label) });
    }
    return results;
  }

  const api = { keyFrom, endpoint, catalogURL, movie, sources };
  if (typeof module !== 'undefined') module.exports = api;
  else window.MovieAddon = api;
})();
