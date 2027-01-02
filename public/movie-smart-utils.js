'use strict';
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.GlassMovieSmartUtils = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const DEFAULT_AV_PREFS = {
    audioLang: 'eng',
    subtitleLang: 'eng',
    subtitleFont: 'sans',
    subtitleSize: 'md',
    subtitleColor: '#ffffff',
    subtitleBgOpacity: 0.65,
    subtitlePosition: 'bottom',
    subtitleOffsetSec: 0,
    audioDelayMs: 0,
    autoNextEpisode: true,
    hoverTrailerDelayMs: 1800
  };

  function normalizeAVPrefs(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const size = ['sm', 'md', 'lg', 'xl'].includes(src.subtitleSize) ? src.subtitleSize : 'md';
    const font = ['sans', 'serif', 'mono'].includes(src.subtitleFont) ? src.subtitleFont : 'sans';
    const pos = ['bottom', 'higher', 'top'].includes(src.subtitlePosition) ? src.subtitlePosition : 'bottom';
    const color = /^#[0-9a-f]{6}$/i.test(String(src.subtitleColor || '')) ? String(src.subtitleColor) : '#ffffff';
    const bg = Number(src.subtitleBgOpacity);
    const offset = Number(src.subtitleOffsetSec);
    const delay = Number(src.audioDelayMs);
    const trailerDelay = Number(src.hoverTrailerDelayMs);
    return {
      audioLang: String(src.audioLang || 'eng').toLowerCase().slice(0, 8),
      subtitleLang: String(src.subtitleLang || 'eng').toLowerCase().slice(0, 8),
      subtitleFont: font,
      subtitleSize: size,
      subtitleColor: color,
      subtitleBgOpacity: Number.isFinite(bg) ? Math.max(0, Math.min(1, bg)) : 0.65,
      subtitlePosition: pos,
      subtitleOffsetSec: Number.isFinite(offset) ? Math.max(-15, Math.min(15, Math.round(offset * 4) / 4)) : 0,
      audioDelayMs: Number.isFinite(delay) ? Math.max(0, Math.min(1000, Math.round(delay))) : 0,
      autoNextEpisode: src.autoNextEpisode !== false,
      hoverTrailerDelayMs: [0, 1200, 1800, 2500, 4000].includes(trailerDelay) ? trailerDelay : 1800
    };
  }

  function recordSourceAttempt(historyMap, key, ok, now = Date.now()) {
    const map = historyMap && typeof historyMap === 'object' ? { ...historyMap } : {};
    const k = String(key || '').trim();
    if (!k) return map;
    const prev = map[k] && typeof map[k] === 'object' ? map[k] : { ok: 0, fail: 0, lastAt: 0 };
    map[k] = {
      ok: prev.ok + (ok ? 1 : 0),
      fail: prev.fail + (ok ? 0 : 1),
      lastAt: now,
      lastOk: !!ok
    };
    return map;
  }

  function scoreSourceAdjustment(source, historyMap, netInfo) {
    let delta = 0;
    const key = String((source && (source.ticket || source.infoHash || source.url || source.name)) || '');
    const entry = key && historyMap && historyMap[key];
    if (entry && typeof entry === 'object') {
      delta += Math.min(300, (Number(entry.ok) || 0) * 120);
      delta -= Math.min(900, (Number(entry.fail) || 0) * 320);
      if (entry.lastOk === false) delta -= 200;
    }

    const sizeBytes = Number(source && source.sizeBytes) || 0;
    const sizeGB = sizeBytes > 0 ? sizeBytes / (1024 ** 3) : 0;
    const saveData = Boolean(netInfo && netInfo.saveData);
    const downlink = Number(netInfo && netInfo.downlink) || 0; // Mbps
    const eff = String((netInfo && netInfo.effectiveType) || '').toLowerCase();

    if (saveData || eff === '2g' || eff === 'slow-2g' || (downlink > 0 && downlink < 3)) {
      if (sizeGB > 3) delta -= 600;
      else if (sizeGB > 0 && sizeGB <= 1.6) delta += 200;
    } else if (eff === '3g' || (downlink > 0 && downlink < 8)) {
      if (sizeGB > 5) delta -= 350;
    }
    return delta;
  }

  function buildRecommendationsFromHistory(historyItems, poolItems, limit = 12) {
    const history = Array.isArray(historyItems) ? historyItems : [];
    const pool = Array.isArray(poolItems) ? poolItems : [];
    if (!history.length || !pool.length) return { anchor: null, items: [] };

    const seenIds = new Set();
    const genreWeights = new Map();
    let anchor = null;

    for (let i = 0; i < history.length; i += 1) {
      const m = history[i] && (history[i].movie || history[i]);
      if (!m || !m.id) continue;
      seenIds.add(String(m.id));
      if (!anchor && (m.name || m.title)) anchor = m;
      const weight = Math.max(1, 5 - i);
      const genres = Array.isArray(m.genres) ? m.genres : [];
      for (const g of genres) {
        const key = String(g || '').trim().toLowerCase();
        if (key) genreWeights.set(key, (genreWeights.get(key) || 0) + weight);
      }
    }

    const scored = [];
    for (const item of pool) {
      if (!item || !item.id || seenIds.has(String(item.id))) continue;
      const genres = Array.isArray(item.genres) ? item.genres : [];
      let score = 0;
      for (const g of genres) {
        score += genreWeights.get(String(g || '').trim().toLowerCase()) || 0;
      }
      const rating = Number(item.imdbRating || item.rating) || 0;
      if (score > 0 || rating >= 7.5) {
        score += rating * 0.6;
        scored.push({ item, score });
      }
    }
    scored.sort((a, b) => b.score - a.score);
    return {
      anchor,
      items: scored.slice(0, limit).map((x) => x.item)
    };
  }

  function sortFranchiseItems(items, order = 'release') {
    const list = Array.isArray(items) ? items.slice() : [];
    const yearOf = (it) => {
      const m = String((it && (it.year || it.releaseInfo || it.released)) || '').match(/(\d{4})/);
      return m ? Number(m[1]) : 9999;
    };
    if (order === 'newest') {
      return list.sort((a, b) => yearOf(b) - yearOf(a) || String(a.name || '').localeCompare(String(b.name || '')));
    }
    if (order === 'rating') {
      return list.sort((a, b) => (Number(b.imdbRating) || 0) - (Number(a.imdbRating) || 0));
    }
    return list.sort((a, b) => yearOf(a) - yearOf(b) || String(a.name || '').localeCompare(String(b.name || '')));
  }

  function extractUpcomingReleases(items, refYear = new Date().getFullYear()) {
    const list = Array.isArray(items) ? items : [];
    return list.filter((it) => {
      if (!it || !it.id) return false;
      const raw = String(it.released || it.releaseInfo || it.year || '');
      const m = raw.match(/(\d{4})/);
      if (!m) return false;
      const y = Number(m[1]);
      return y >= refYear;
    }).sort((a, b) => {
      const da = Date.parse(a.released || '') || (Number(String(a.year || a.releaseInfo).match(/\d{4}/)?.[0]) || 9999) * 1e10;
      const db = Date.parse(b.released || '') || (Number(String(b.year || b.releaseInfo).match(/\d{4}/)?.[0]) || 9999) * 1e10;
      return da - db;
    });
  }

  return {
    DEFAULT_AV_PREFS,
    normalizeAVPrefs,
    recordSourceAttempt,
    scoreSourceAdjustment,
    buildRecommendationsFromHistory,
    sortFranchiseItems,
    extractUpcomingReleases
  };
});
