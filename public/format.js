'use strict';

// Pure display helpers. Loaded by the page as a plain script (window.GlassFormat)
// and by Node for tests (module.exports).
(function (root) {
  function periodLabel(period, league) {
    const sport = String(league || '').toUpperCase();

    // College basketball uses two halves followed by overtime periods.
    if (sport === 'CBB') {
      if (period <= 2) return period + 'H';
      const overtime = period - 2;
      return overtime === 1 ? 'OT' : overtime + 'OT';
    }

    if (period <= 4) return 'Q' + period;
    const n = period - 4;
    return n === 1 ? 'OT' : n + 'OT';
  }

  function startOfDay(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  }

  // Formats Date object to YYYYMMDD for ESPN API
  function toEspnDate(d) {
    const yr = d.getFullYear();
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    const da = String(d.getDate()).padStart(2, '0');
    return '' + yr + mo + da;
  }

  // Human-friendly date bar label: "Today · Oct 30", "Yesterday · Oct 29", "Fri, Nov 2"
  function formatDateHeading(selectedDate, now) {
    const ref = now || new Date();
    const diff = Math.round((startOfDay(selectedDate) - startOfDay(ref)) / 86400000);
    const shortDate = selectedDate.toLocaleDateString([], { month: 'short', day: 'numeric' });
    if (diff === 0) return 'Today · ' + shortDate;
    if (diff === -1) return 'Yesterday · ' + shortDate;
    if (diff === 1) return 'Tomorrow · ' + shortDate;
    return selectedDate.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  }

  // Local PC-clock kickoff text.
  // IMPORTANT: Do not specify a timezone here.
  // JavaScript/Electron will automatically use the Windows PC's
  // configured local timezone and daylight-saving rules.
  function formatKickoff(iso, now) {
    const d = new Date(iso);
    const ref = now || new Date();

    if (Number.isNaN(d.getTime())) return 'TBD';

    const time = d.toLocaleTimeString([], {
      hour: 'numeric',
      minute: '2-digit'
    });

    const dayDiff = Math.round(
      (startOfDay(d) - startOfDay(ref)) / 86400000
    );

    if (dayDiff === 0) return time;
    if (dayDiff === 1) return 'Tomorrow ' + time;
    if (dayDiff === -1) return 'Yesterday ' + time;
    if (dayDiff > 1 && dayDiff < 7) {
      return d.toLocaleDateString([], {
        weekday: 'short'
      }) + ' ' + time;
    }

    return d.toLocaleDateString([], {
      month: 'short',
      day: 'numeric'
    }) + ', ' + time;
  }

  // Returns { text, kind } where kind is 'live' | 'break' | 'pre' | 'final'.
  function statusInfo(g, now) {
    const when = now || new Date();
    const name = g.statusName || '';

    if (g.state === 'in') {
      if (name === 'STATUS_HALFTIME') return { text: 'HALFTIME', kind: 'break' };
      if (name === 'STATUS_END_PERIOD') return { text: 'END ' + periodLabel(g.period), kind: 'break' };
      if (/DELAY|SUSPEND/.test(name)) return { text: 'DELAYED', kind: 'break' };
      if (g.period > 0) return { text: (periodLabel(g.period, g.league) + ' ' + (g.clock || '')).trim(), kind: 'live' };
      return { text: (g.shortDetail || 'LIVE').toUpperCase(), kind: 'live' };
    }

    if (g.state === 'post') {
      if (name === 'STATUS_FINAL') {
        const overtimeThreshold = String(g.league || '').toUpperCase() === 'CBB' ? 2 : 4;
        return { text: g.period > overtimeThreshold ? 'FINAL/' + periodLabel(g.period, g.league) : 'FINAL', kind: 'final' };
      }
      return { text: (g.description || g.shortDetail || 'ENDED').toUpperCase(), kind: 'final' };
    }

    if (/POSTPONED|CANCELED|CANCELLED|SUSPENDED|DELAYED/.test(name)) {
      return { text: (g.description || 'POSTPONED').toUpperCase(), kind: 'pre' };
    }
    return { text: g.date ? formatKickoff(g.date, when) : 'TBD', kind: 'pre' };
  }

  function isGameFavorite(g, favorites) {
    if (!Array.isArray(favorites) || !favorites.length || !g) return false;
    const awayKey = g.league + ':' + (g.away && g.away.abbr);
    const homeKey = g.league + ':' + (g.home && g.home.abbr);
    return favorites.includes(awayKey) || favorites.includes(homeKey);
  }

  // Live games first, then upcoming (soonest first), then finished (latest first).
  // If favorites array + pinFavoritesFirst=true are passed, favorite games float to top of their state bucket or overall.
  function orderGames(games, favorites, pinFavoritesFirst) {
    const rank = { in: 0, pre: 1, post: 2 };
    return games.slice().sort((a, b) => {
      if (pinFavoritesFirst && Array.isArray(favorites) && favorites.length) {
        const fa = isGameFavorite(a, favorites) ? 0 : 1;
        const fb = isGameFavorite(b, favorites) ? 0 : 1;
        if (fa !== fb) return fa - fb;
      }
      const ra = rank[a.state] !== undefined ? rank[a.state] : 1;
      const rb = rank[b.state] !== undefined ? rank[b.state] : 1;
      if (ra !== rb) return ra - rb;
      const ta = Date.parse(a.date) || 0;
      const tb = Date.parse(b.date) || 0;
      return a.state === 'post' ? tb - ta : ta - tb;
    });
  }

  const api = {
    periodLabel,
    toEspnDate,
    formatDateHeading,
    formatKickoff,
    statusInfo,
    isGameFavorite,
    orderGames
  };
  root.GlassFormat = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
