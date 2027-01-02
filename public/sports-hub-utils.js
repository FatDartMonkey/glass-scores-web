'use strict';
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.GlassSportsHubUtils = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const SOCCER_COMPETITIONS = [
    { id: 'eng.1', label: 'Premier League' },
    { id: 'eng.2', label: 'Championship' },
    { id: 'esp.1', label: 'La Liga' },
    { id: 'ger.1', label: 'Bundesliga' },
    { id: 'ita.1', label: 'Serie A' },
    { id: 'fra.1', label: 'Ligue 1' },
    { id: 'usa.1', label: 'MLS' },
    { id: 'mex.1', label: 'Liga MX' },
    { id: 'uefa.champions', label: 'Champions League' },
    { id: 'uefa.europa', label: 'Europa League' },
    { id: 'ned.1', label: 'Eredivisie' },
    { id: 'por.1', label: 'Primeira Liga' },
    { id: 'sco.1', label: 'Scottish Premiership' },
    { id: 'bra.1', label: 'Brasileirão' },
    { id: 'conmebol.libertadores', label: 'Copa Libertadores' },
    { id: 'usa.nwsl', label: 'NWSL' }
  ];

  const STANDINGS_LEAGUES = [
    { id: 'NBA', label: 'NBA' },
    { id: 'NFL', label: 'NFL' },
    { id: 'MLB', label: 'MLB' },
    { id: 'SOCCER', label: 'Soccer' },
    { id: 'CBB', label: 'CBB' },
    { id: 'CFB', label: 'CFB' },
    { id: 'UFC', label: 'MMA' },
    { id: 'F1', label: 'F1' },
    { id: 'BOXING', label: 'Boxing' }
  ];

  function parseNumericRank(value) {
    const match = String(value == null ? '' : value).match(/[0-9]+/);
    const num = match ? Number(match[0]) : NaN;
    return Number.isFinite(num) && num > 0 ? num : null;
  }

  function sortStandingsRows(rows, league) {
    const list = Array.isArray(rows) ? rows.slice() : [];
    const upper = String(league || '').toUpperCase();
    if (upper === 'NBA' || upper === 'NFL' || upper === 'SOCCER') {
      list.sort((a, b) => {
        const ra = upper === 'NFL'
          ? parseNumericRank(a && (a.playoffSeed || a.rank))
          : parseNumericRank(a && (a.rank || a.playoffSeed));
        const rb = upper === 'NFL'
          ? parseNumericRank(b && (b.playoffSeed || b.rank))
          : parseNumericRank(b && (b.rank || b.playoffSeed));
        if (ra !== null && rb !== null) return ra - rb;
        if (ra !== null) return -1;
        if (rb !== null) return 1;
        if (upper === 'SOCCER') {
          const pa = Number(String((a && a.points) || '').replace(/[^0-9.-]/g, ''));
          const pb = Number(String((b && b.points) || '').replace(/[^0-9.-]/g, ''));
          if (Number.isFinite(pa) && Number.isFinite(pb) && pa !== pb) return pb - pa;
        }
        return 0;
      });
    }
    return list;
  }

  function classifyStandingsRow(row, index, league, groupName) {
    const upper = String(league || '').toUpperCase();
    if (upper === 'MLB') {
      const clincher = String((row && row.clincher) || '').toLowerCase();
      if (/clinch|x-|y-|z-/.test(clincher)) return { label: 'Clinched', kind: 'clinched' };
      const seed = parseNumericRank(row && (row.playoffSeed || row.rank));
      if (seed && seed <= 6) return { label: 'Playoff', kind: 'playoff' };
      if (index === 0) return { label: 'Leader', kind: 'playoff' };
      return { label: '', kind: '' };
    }
    const explicitSeed = parseNumericRank(row && (row.playoffSeed || row.rank));
    const rank = explicitSeed || index + 1;
    if (upper === 'NBA') {
      if (rank <= 6) return { label: 'Playoff', kind: 'playoff' };
      if (rank <= 10) return { label: 'Play-In', kind: 'playin' };
      return { label: '', kind: '' };
    }
    if (upper === 'NFL') {
      if (/\b(north|south|east|west)\b/i.test(String(groupName || ''))) {
        return index === 0 ? { label: 'Leader', kind: 'playoff' } : { label: '', kind: '' };
      }
      if (rank <= 7) return { label: 'Playoff', kind: 'playoff' };
      return { label: '', kind: '' };
    }
    if (upper === 'SOCCER') {
      const r = parseNumericRank(row && row.rank) || index + 1;
      if (r <= 4) return { label: 'UCL', kind: 'playoff' };
      if (r === 5) return { label: 'UEL', kind: 'playin' };
      if (r >= 18) return { label: 'Rel.', kind: 'relegation' };
    }
    return { label: '', kind: '' };
  }

  function standingsColumnsForLeague(league) {
    const upper = String(league || '').toUpperCase();
    if (upper === 'SOCCER') {
      return [
        { key: 'played', label: 'GP', value: (r) => r.played || '—' },
        {
          key: 'wdl',
          label: 'W-D-L',
          value: (r) => `${r.wins || '0'}-${r.ties || '0'}-${r.losses || '0'}`
        },
        { key: 'diff', label: 'GD', value: (r) => formatDiff(r.diff), hideMobile: true },
        { key: 'points', label: 'PTS', value: (r) => r.points || '—', strong: true }
      ];
    }
    if (upper === 'NFL') {
      return [
        {
          key: 'record',
          label: 'W-L',
          value: (r) => `${r.wins || '0'}-${r.losses || '0'}${r.ties && r.ties !== '0' ? `-${r.ties}` : ''}`,
          strong: true
        },
        { key: 'pct', label: 'PCT', value: (r) => r.pct || '—' },
        { key: 'diff', label: 'DIFF', value: (r) => formatDiff(r.diff), hideMobile: true },
        { key: 'streak', label: 'STRK', value: (r) => r.streak || '—', hideMobile: true }
      ];
    }
    if (upper === 'CBB' || upper === 'CFB') {
      return [
        {
          key: 'record',
          label: 'W-L',
          value: (r) => `${r.wins || '0'}-${r.losses || '0'}${r.ties && r.ties !== '0' ? `-${r.ties}` : ''}`,
          strong: true
        },
        { key: 'pct', label: 'PCT', value: (r) => r.pct || '—' },
        { key: 'streak', label: 'STRK', value: (r) => r.streak || '—', hideMobile: true }
      ];
    }
    return [
      {
        key: 'record',
        label: 'W-L',
        value: (r) => `${r.wins || '0'}-${r.losses || '0'}${r.ties && r.ties !== '0' ? `-${r.ties}` : ''}`,
        strong: true
      },
      { key: 'pct', label: 'PCT', value: (r) => r.pct || '—' },
      { key: 'gb', label: 'GB', value: (r) => r.gb || '—' },
      { key: 'streak', label: 'STRK', value: (r) => r.streak || '—', hideMobile: true }
    ];
  }

  function formatDiff(raw) {
    if (raw == null || raw === '') return '—';
    const text = String(raw).trim();
    if (!text) return '—';
    const n = Number(text.replace(/[^0-9.-]/g, ''));
    if (!Number.isFinite(n)) return text;
    if (n > 0) return '+' + n;
    return String(n);
  }

  function standingsLegendForLeague(league) {
    const upper = String(league || '').toUpperCase();
    if (upper === 'NBA') {
      return [
        { kind: 'playoff', text: 'Top 6: Playoff' },
        { kind: 'playin', text: '7–10: Play-In' }
      ];
    }
    if (upper === 'NFL' || upper === 'MLB') {
      return [{ kind: 'playoff', text: 'Division leader / Playoff position' }];
    }
    if (upper === 'SOCCER') {
      return [
        { kind: 'playoff', text: 'Top 4: UCL' },
        { kind: 'playin', text: '5th: UEL' },
        { kind: 'relegation', text: '18–20: Relegation' }
      ];
    }
    return [];
  }

  function filterStandingsGroups(groups, query) {
    const list = Array.isArray(groups) ? groups : [];
    const q = String(query || '').trim().toLowerCase();
    if (!q) return list;
    const out = [];
    for (const group of list) {
      const groupMatch = String(group.name || '').toLowerCase().includes(q);
      const rows = (Array.isArray(group.rows) ? group.rows : []).filter((row) => {
        if (groupMatch) return true;
        const hay = [row.name, row.abbr, row.nickname, row.weightClass].filter(Boolean).join(' ').toLowerCase();
        return hay.includes(q);
      });
      if (rows.length) out.push({ ...group, rows });
    }
    return out;
  }

  function statusRank(game) {
    const st = game && game.state;
    if (st === 'in') return 0;
    if (st === 'pre') return 1;
    return 2;
  }

  function sortScheduleGames(games) {
    return (Array.isArray(games) ? games.slice() : []).sort((a, b) => {
      const ra = statusRank(a);
      const rb = statusRank(b);
      if (ra !== rb) return ra - rb;
      const ta = Date.parse((a && (a.date || a.startTime)) || '');
      const tb = Date.parse((b && (b.date || b.startTime)) || '');
      const fa = Number.isFinite(ta);
      const fb = Number.isFinite(tb);
      if (fa && fb && ta !== tb) return ta - tb;
      if (fa !== fb) return fa ? -1 : 1;
      return 0;
    });
  }

  function filterScheduleGames(games, opts) {
    const { league = '', status = 'all', query = '' } = opts || {};
    const q = String(query || '').trim().toLowerCase();
    const list = Array.isArray(games) ? games : [];
    return list.filter((g) => {
      if (!g || !g.home || !g.away) return false;
      if (league && g.league !== league) return false;
      if (status === 'live' && g.state !== 'in') return false;
      if (status === 'upcoming' && g.state !== 'pre') return false;
      if (status === 'final' && g.state !== 'post') return false;
      if (q) {
        const hay = [
          g.away.fullName, g.away.name, g.away.abbr,
          g.home.fullName, g.home.name, g.home.abbr,
          g.league, g.venue, g.broadcast, g.competitionName
        ].filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function countGamesByLeague(games) {
    const counts = { '': { total: 0, live: 0 } };
    for (const g of Array.isArray(games) ? games : []) {
      if (!g || !g.home || !g.away) continue;
      counts[''].total += 1;
      if (g.state === 'in') counts[''].live += 1;
      const key = String(g.league || '');
      if (!counts[key]) counts[key] = { total: 0, live: 0 };
      counts[key].total += 1;
      if (g.state === 'in') counts[key].live += 1;
    }
    return counts;
  }

  function groupScheduleGames(games, mode, leagueLabels, leagueOrder) {
    const sorted = sortScheduleGames(games);
    const labels = leagueLabels || {};
    if (mode === 'time') {
      const buckets = [
        { key: 'live', label: 'Live now', items: sorted.filter((g) => g.state === 'in') },
        { key: 'upcoming', label: 'Upcoming', items: sorted.filter((g) => g.state === 'pre') },
        { key: 'final', label: 'Final', items: sorted.filter((g) => g.state === 'post') }
      ];
      return buckets.filter((b) => b.items.length > 0);
    }
    const order = Array.isArray(leagueOrder) ? leagueOrder : [];
    const byLeague = new Map();
    for (const g of sorted) {
      const key = String(g.league || 'OTHER');
      if (!byLeague.has(key)) byLeague.set(key, []);
      byLeague.get(key).push(g);
    }
    const live = sorted.filter((g) => g.state === 'in');
    const groups = [];
    if (live.length) groups.push({ key: 'live', label: 'Live now', items: live });
    const keys = [...byLeague.keys()].sort((a, b) => {
      const ia = order.indexOf(a);
      const ib = order.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });
    for (const k of keys) {
      const items = byLeague.get(k).filter((g) => g.state !== 'in');
      if (items.length) groups.push({ key: k, label: labels[k] || k, items });
    }
    return groups;
  }

  function splitTeamSchedule(schedule, mode) {
    const list = Array.isArray(schedule) ? schedule.filter((g) => g && g.home && g.away) : [];
    const upcoming = list
      .filter((g) => g.state === 'in' || g.state === 'pre')
      .sort((a, b) => {
        if (a.state === 'in' && b.state !== 'in') return -1;
        if (b.state === 'in' && a.state !== 'in') return 1;
        return (Date.parse(a.date || '') || 0) - (Date.parse(b.date || '') || 0);
      });
    const recent = list
      .filter((g) => g.state === 'post')
      .sort((a, b) => (Date.parse(b.date || '') || 0) - (Date.parse(a.date || '') || 0));
    if (mode === 'upcoming') return upcoming;
    if (mode === 'recent') return recent;
    return [...upcoming, ...recent];
  }

  function toIsoDateInput(dateObj) {
    const d = dateObj instanceof Date ? dateObj : new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function dayOffsetFromIsoDate(isoStr, refDate) {
    const match = String(isoStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    const target = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0, 0);
    const base = refDate instanceof Date ? new Date(refDate) : new Date();
    base.setHours(12, 0, 0, 0);
    const diffMs = target.getTime() - base.getTime();
    return Math.round(diffMs / (24 * 60 * 60 * 1000));
  }

  return {
    SOCCER_COMPETITIONS,
    STANDINGS_LEAGUES,
    parseNumericRank,
    sortStandingsRows,
    classifyStandingsRow,
    standingsColumnsForLeague,
    standingsLegendForLeague,
    formatDiff,
    filterStandingsGroups,
    sortScheduleGames,
    filterScheduleGames,
    countGamesByLeague,
    groupScheduleGames,
    splitTeamSchedule,
    toIsoDateInput,
    dayOffsetFromIsoDate
  };
});
