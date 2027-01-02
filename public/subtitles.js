'use strict';

// Pure helpers for fetching, filtering, and converting OpenSubtitles v3 tracks
// to WebVTT with optional timing offset. Used by cinema-controls.js and Node tests.
(function () {
  const ADDON_ORIGIN = 'https://opensubtitles-v3.strem.io';
  const ID_PATTERN = /^tt\d{5,12}$/;

  const LANG_NAMES = {
    eng: 'English',
    spa: 'Spanish',
    fre: 'French',
    fra: 'French',
    ger: 'German',
    deu: 'German',
    ita: 'Italian',
    por: 'Portuguese',
    pob: 'Portuguese (BR)',
    rus: 'Russian',
    ukr: 'Ukrainian',
    pol: 'Polish',
    tur: 'Turkish',
    ara: 'Arabic',
    hin: 'Hindi',
    jpn: 'Japanese',
    kor: 'Korean',
    chi: 'Chinese',
    zho: 'Chinese',
    dut: 'Dutch',
    nld: 'Dutch',
    swe: 'Swedish',
    nor: 'Norwegian',
    dan: 'Danish',
    fin: 'Finnish',
    ell: 'Greek',
    gre: 'Greek',
    heb: 'Hebrew',
    cze: 'Czech',
    ces: 'Czech',
    hun: 'Hungarian',
    rum: 'Romanian',
    ron: 'Romanian',
    vie: 'Vietnamese',
    tha: 'Thai',
    ind: 'Indonesian'
  };

  function subtitlesURL(imdbId, type = 'movie', season, episode) {
    const id = String(imdbId || '').trim();
    if (!ID_PATTERN.test(id)) return '';
    if (type === 'series') {
      const s = Number(season);
      const e = Number(episode);
      if (!Number.isInteger(s) || s < 0 || s > 200 || !Number.isInteger(e) || e < 1 || e > 5000) return '';
      return ADDON_ORIGIN + '/subtitles/series/' + id + ':' + s + ':' + e + '.json';
    }
    return ADDON_ORIGIN + '/subtitles/movie/' + id + '.json';
  }

  function safeSubtitleURL(raw) {
    try {
      const u = new URL(String(raw || ''));
      if (u.protocol !== 'https:' || u.username || u.password) return '';
      const host = u.hostname.toLowerCase();
      if (host === 'localhost' || host.endsWith('.local') || /^\d+\.\d+\.\d+\.\d+$/.test(host)) return '';
      if (!host.endsWith('.strem.io') && host !== 'strem.io' && !host.endsWith('.opensubtitles.org') && host !== 'opensubtitles.org') {
        return '';
      }
      return u.href;
    } catch {
      return '';
    }
  }

  function langLabel(code) {
    const c = String(code || '').trim().toLowerCase();
    if (LANG_NAMES[c]) return LANG_NAMES[c];
    if (/^[a-z]{2,3}$/.test(c)) {
      try {
        return new Intl.DisplayNames(['en'], { type: 'language' }).of(c) || c.toUpperCase();
      } catch {
        return c.toUpperCase();
      }
    }
    return 'Unknown';
  }

  function isEnglishSub(sub) {
    const c = String(sub?.lang || '').trim().toLowerCase();
    return c === 'eng' || c === 'en' || c.startsWith('en-');
  }

  function cleanSubLabel(sub, index = 0) {
    const lang = langLabel(sub?.lang);
    const fmt = String(sub?.releaseFormat || '').trim();
    const rawName = String(sub?.subtitleFileName || sub?.movieReleaseName || '').trim();
    const tags = [];
    if (fmt && fmt.length <= 16) tags.push(fmt);
    if (/\b(?:sdh|hi|hearing[- ]?impaired)\b/i.test(rawName)) tags.push('SDH');
    else if (/\bforced\b/i.test(rawName)) tags.push('Forced');
    if (sub?.releaseGroup && String(sub.releaseGroup).length <= 16) tags.push(String(sub.releaseGroup));
    const suffix = tags.length ? tags.join(' · ') : ('Option ' + (index + 1));
    return lang + ' · ' + suffix;
  }

  function rankSubtitles(list, hintText = '', englishOnly = false) {
    const hint = String(hintText || '').toLowerCase();
    const items = [];
    const seen = new Set();
    for (const s of Array.isArray(list) ? list : []) {
      const url = safeSubtitleURL(s?.url);
      if (!url || seen.has(url)) continue;
      if (englishOnly && !isEnglishSub(s)) continue;
      seen.add(url);
      let score = 0;
      if (isEnglishSub(s)) score += 100;
      if (String(s?.SubEncoding || '').toUpperCase() === 'UTF-8') score += 15;
      const name = String(s?.subtitleFileName || s?.movieReleaseName || '').toLowerCase();
      if (/\bforced\b/.test(name)) score -= 25;
      if (/\b(?:sdh|hearing)\b/.test(name)) score -= 5;
      if (hint) {
        if (hint.includes('web-dl') || hint.includes('webdl')) {
          if (/web[ .-]?dl/.test(name)) score += 20;
        } else if (hint.includes('webrip') && /webrip/.test(name)) {
          score += 20;
        } else if (hint.includes('bluray') && /blu[ .-]?ray|bdrip|brrip/.test(name)) {
          score += 20;
        } else if (hint.includes('remux') && /remux/.test(name)) {
          score += 22;
        }
        const grp = String(s?.releaseGroup || '').toLowerCase();
        if (grp.length >= 3 && hint.includes(grp)) score += 18;
      }
      items.push({
        id: String(s?.id || url),
        url,
        lang: String(s?.lang || 'und').toLowerCase(),
        langName: langLabel(s?.lang),
        releaseFormat: String(s?.releaseFormat || ''),
        releaseGroup: String(s?.releaseGroup || ''),
        subtitleFileName: String(s?.subtitleFileName || ''),
        score
      });
    }
    items.sort((a, b) => b.score - a.score);
    return items.map((item, idx) => ({
      ...item,
      label: cleanSubLabel(item, idx)
    }));
  }

  function formatVttTime(ms) {
    const clamped = Math.max(0, Math.round(ms));
    const h = Math.floor(clamped / 3600000);
    const m = Math.floor((clamped % 3600000) / 60000);
    const s = Math.floor((clamped % 60000) / 1000);
    const r = clamped % 1000;
    const pad = (n, w = 2) => String(n).padStart(w, '0');
    return pad(h) + ':' + pad(m) + ':' + pad(s) + '.' + pad(r, 3);
  }

  function parseTimestampMs(raw) {
    const m = String(raw || '').trim().match(/^(?:(\d{1,2}):)?(\d{2}):(\d{2})[,.](\d{3})$/);
    if (!m) return NaN;
    const h = Number(m[1] || 0);
    const min = Number(m[2]);
    const sec = Number(m[3]);
    const ms = Number(m[4]);
    return ((h * 3600) + (min * 60) + sec) * 1000 + ms;
  }

  function toWebVTT(rawText, offsetSeconds = 0) {
    const text = String(rawText || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    if (!text.includes('-->')) throw Error('Invalid subtitle format');
    const offsetMs = Math.round((Number(offsetSeconds) || 0) * 1000);
    const lines = text.split('\n');
    const out = ['WEBVTT', ''];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (i === 0 && /^WEBVTT\b/.test(line)) continue;
      if (line.includes('-->')) {
        const parts = line.split('-->');
        const startRaw = parts[0].trim();
        const rightTokens = parts[1].trim().split(/\s+/);
        const endRaw = rightTokens[0];
        const rest = rightTokens.slice(1).join(' ');
        const startMs = parseTimestampMs(startRaw);
        const endMs = parseTimestampMs(endRaw);
        if (Number.isFinite(startMs) && Number.isFinite(endMs)) {
          const ns = Math.max(0, startMs + offsetMs);
          const ne = Math.max(ns + 100, endMs + offsetMs);
          out.push(formatVttTime(ns) + ' --> ' + formatVttTime(ne) + (rest ? ' ' + rest : ''));
          continue;
        }
      }
      out.push(line);
    }
    return out.join('\n');
  }

  const api = {
    subtitlesURL,
    safeSubtitleURL,
    langLabel,
    isEnglishSub,
    rankSubtitles,
    toWebVTT,
    formatVttTime
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.GlassSubtitles = api;
})();
