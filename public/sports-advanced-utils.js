'use strict';
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.GlassSportsAdvancedUtils = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function toNumber(v) {
    if (v == null || v === '') return NaN;
    const n = Number(String(v).replace(/[^0-9.-]/g, ''));
    return Number.isFinite(n) ? n : NaN;
  }

  function parseClockSeconds(raw) {
    const text = String(raw || '').trim();
    if (!text) return null;
    // MM:SS or MM:SS.d
    const mmss = text.match(/(\d{1,3}):(\d{2})(?:\.\d+)?/);
    if (mmss) return Number(mmss[1]) * 60 + Number(mmss[2]);
    // SS.d seconds only (e.g. "14.2")
    const secs = text.match(/^(\d{1,2})(?:\.\d+)?$/);
    if (secs) return Number(secs[1]);
    return null;
  }

  function parseSoccerMinute(detail) {
    const text = String(detail || '');
    const match = text.match(/(\d{1,3})(?:\+(\d{1,2}))?\s*'/);
    if (!match) return null;
    return Number(match[1]) + (match[2] ? Number(match[2]) : 0);
  }

  function parsePeriodNumber(game) {
    const raw = game && (game.period ?? game.quarter ?? game.inning);
    const n = toNumber(raw);
    if (Number.isFinite(n) && n > 0) return n;
    const detail = String((game && (game.shortDetail || game.status || game.detail || game.statusName)) || '');
    if (/\b(OT|OVERTIME|EX)\b/i.test(detail)) return 99;
    const q = detail.match(/\b([1-9])(?:st|nd|rd|th)?\b/i);
    return q ? Number(q[1]) : null;
  }

  function evaluateClutchGame(game) {
    if (!game || String(game.state || '').toLowerCase() !== 'in') return null;
    const league = String(game.league || '').toUpperCase();
    const awayScore = toNumber(game.away && game.away.score);
    const homeScore = toNumber(game.home && game.home.score);
    if (!Number.isFinite(awayScore) || !Number.isFinite(homeScore)) return null;

    const margin = Math.abs(homeScore - awayScore);
    const detail = String(game.shortDetail || game.status || game.detail || game.statusName || '');
    const clockText = String(game.clock || game.displayClock || detail);
    const clockSec = parseClockSeconds(clockText);
    const period = parsePeriodNumber(game);
    const isOT = /\b(OT|OVERTIME|EXTRA|2OT|3OT|SO|PEN)\b/i.test(detail);
    const id = `${league}:${game.id || ''}`;

    if (league === 'NBA' || league === 'WNBA') {
      if (isOT) {
        return { isClutch: true, level: margin <= 4 ? 'critical' : 'high', reason: margin === 0 ? 'Tied in OT' : `${margin}-pt game in OT`, margin, urgency: 100 - margin * 3, key: id };
      }
      if (period === 4 && clockSec !== null && clockSec <= 300 && margin <= 6) {
        const critical = clockSec <= 120 && margin <= 3;
        return {
          isClutch: true,
          level: critical ? 'critical' : margin <= 4 ? 'high' : 'watch',
          reason: margin === 0 ? 'Tied in 4Q' : `${margin}-pt game · 4Q`,
          margin,
          urgency: (critical ? 95 : 75) - margin * 2 + Math.max(0, (300 - clockSec) / 30),
          key: id
        };
      }
      return null;
    }

    if (league === 'CBB' || league === 'NCAAW') {
      if (isOT) {
        return { isClutch: true, level: margin <= 4 ? 'critical' : 'high', reason: margin === 0 ? 'Tied in OT' : `${margin}-pt game in OT`, margin, urgency: 100 - margin * 3, key: id };
      }
      if (period === 2 && clockSec !== null && clockSec <= 300 && margin <= 6) {
        const critical = clockSec <= 120 && margin <= 3;
        return {
          isClutch: true,
          level: critical ? 'critical' : margin <= 4 ? 'high' : 'watch',
          reason: margin === 0 ? 'Tied late 2H' : `${margin}-pt game · 2H`,
          margin,
          urgency: (critical ? 94 : 74) - margin * 2 + Math.max(0, (300 - clockSec) / 30),
          key: id
        };
      }
      return null;
    }

    if (league === 'NFL' || league === 'CFB') {
      if (isOT) {
        return { isClutch: true, level: 'critical', reason: margin === 0 ? 'Tied in OT' : `OT · ${margin}-pt game`, margin, urgency: 105 - margin, key: id };
      }
      if (period === 4 && clockSec !== null && clockSec <= 360 && margin <= 8) {
        const critical = clockSec <= 120 && margin <= 7;
        return {
          isClutch: true,
          level: critical ? 'critical' : margin <= 3 ? 'high' : 'watch',
          reason: margin === 0 ? 'Tied in 4Q' : `One-score game · 4Q`,
          margin,
          urgency: (critical ? 96 : 78) - margin + Math.max(0, (360 - clockSec) / 30),
          key: id
        };
      }
      return null;
    }

    if (league === 'MLB') {
      if (period !== null && period >= 10 && margin <= 2) {
        return { isClutch: true, level: 'critical', reason: `Extras (${period}) · ${margin}-run game`, margin, urgency: 96 - margin * 4, key: id };
      }
      if (period !== null && period >= 8 && margin <= 2) {
        return { isClutch: true, level: period >= 9 && margin <= 1 ? 'critical' : 'high', reason: margin === 0 ? `Tied in ${period}th` : `${margin}-run game · ${period}th`, margin, urgency: 76 + (period - 8) * 10 - margin * 3, key: id };
      }
      return null;
    }

    if (league === 'SOCCER') {
      const minute = parseSoccerMinute(detail);
      if (/\b(PEN|ET)\b/i.test(detail)) {
        return { isClutch: true, level: 'critical', reason: margin === 0 ? 'Tied in extra time' : 'Late extra time', margin, urgency: 98 - margin * 5, key: id };
      }
      if (minute !== null && minute >= 80 && margin <= 1) {
        const critical = minute >= 88 && margin <= 1;
        return {
          isClutch: true,
          level: critical ? 'critical' : 'high',
          reason: margin === 0 ? `Level · ${minute}'` : `1-goal game · ${minute}'`,
          margin,
          urgency: (critical ? 92 : 76) + Math.min(10, minute - 80),
          key: id
        };
      }
      return null;
    }

    if (league === 'NHL') {
      if (isOT) return { isClutch: true, level: 'critical', reason: 'Overtime / Shootout', margin, urgency: 100, key: id };
      if (period === 3 && clockSec !== null && clockSec <= 300 && margin <= 1) {
        return { isClutch: true, level: clockSec <= 120 ? 'critical' : 'high', reason: margin === 0 ? 'Tied in 3rd' : '1-goal game · 3rd', margin, urgency: 88 - margin * 4, key: id };
      }
    }

    return null;
  }

  function sortGamesClutchFirst(games) {
    return (Array.isArray(games) ? games.slice() : []).sort((a, b) => {
      const ca = evaluateClutchGame(a);
      const cb = evaluateClutchGame(b);
      if (ca && cb) return (cb.urgency || 0) - (ca.urgency || 0);
      if (ca) return -1;
      if (cb) return 1;
      const la = String(a && a.state || '').toLowerCase() === 'in' ? 0 : (String(a && a.state || '').toLowerCase() === 'pre' ? 1 : 2);
      const lb = String(b && b.state || '').toLowerCase() === 'in' ? 0 : (String(b && b.state || '').toLowerCase() === 'pre' ? 1 : 2);
      if (la !== lb) return la - lb;
      return String(a && a.date || '').localeCompare(String(b && b.date || ''));
    });
  }

  function maskScoreValue(value, spoilerFree) {
    if (!spoilerFree) return value == null ? '' : String(value);
    if (value == null || value === '') return '';
    return '••';
  }

  function buildPlayoffBracketFromStandings(standData) {
    if (!standData || !Array.isArray(standData.groups) || !standData.groups.length) return null;
    const league = String(standData.league || '').toUpperCase();
    if (!['NBA', 'NFL', 'MLB'].includes(league)) return null;

    const conferences = [];
    for (const grp of standData.groups) {
      const rows = Array.isArray(grp.rows) ? grp.rows.slice() : [];
      if (rows.length < 4) continue;
      rows.sort((a, b) => {
        const ra = toNumber(a && (league === 'NFL' ? (a.playoffSeed || a.rank) : (a.rank || a.playoffSeed)));
        const rb = toNumber(b && (league === 'NFL' ? (b.playoffSeed || b.rank) : (b.rank || b.playoffSeed)));
        if (Number.isFinite(ra) && Number.isFinite(rb)) return ra - rb;
        if (Number.isFinite(ra)) return -1;
        if (Number.isFinite(rb)) return 1;
        return 0;
      });

      const pick = (seed) => {
        const r = rows[seed - 1];
        if (!r) return null;
        return {
          seed,
          id: r.id || '',
          name: r.name || r.abbr || 'TBD',
          abbr: r.abbr || '',
          logo: r.logo || '',
          record: `${r.wins || '0'}-${r.losses || '0'}${r.ties && r.ties !== '0' ? `-${r.ties}` : ''}`
        };
      };

      if (league === 'NBA' && rows.length >= 10) {
        conferences.push({
          name: grp.name || 'Conference',
          rounds: [
            {
              title: 'Play-In',
              matchups: [
                { label: '7 vs 8', top: pick(7), bottom: pick(8) },
                { label: '9 vs 10', top: pick(9), bottom: pick(10) }
              ]
            },
            {
              title: 'First Round (Projected)',
              matchups: [
                { label: '1 vs 8', top: pick(1), bottom: pick(8) },
                { label: '4 vs 5', top: pick(4), bottom: pick(5) },
                { label: '3 vs 6', top: pick(3), bottom: pick(6) },
                { label: '2 vs 7', top: pick(2), bottom: pick(7) }
              ]
            }
          ]
        });
      } else if (league === 'NFL' && rows.length >= 7) {
        conferences.push({
          name: grp.name || 'Conference',
          rounds: [
            {
              title: 'Bye',
              matchups: [{ label: '#1 Seed Bye', top: pick(1), bottom: null }]
            },
            {
              title: 'Wild Card (Projected)',
              matchups: [
                { label: '2 vs 7', top: pick(2), bottom: pick(7) },
                { label: '3 vs 6', top: pick(3), bottom: pick(6) },
                { label: '4 vs 5', top: pick(4), bottom: pick(5) }
              ]
            }
          ]
        });
      } else {
        conferences.push({
          name: grp.name || 'Division',
          rounds: [
            {
              title: 'Top Seeds (Projected)',
              matchups: [
                { label: '1 vs 4', top: pick(1), bottom: pick(4) },
                { label: '2 vs 3', top: pick(2), bottom: pick(3) }
              ]
            }
          ]
        });
      }
    }

    if (!conferences.length) return null;
    return {
      league,
      projected: true,
      note: 'Projected matchups generated from live standings seeds.',
      conferences
    };
  }

  function computeBufferHealthBadge(video, hls) {
    if (!video) return 'idle';
    if (video.error) return 'poor';
    if (video.readyState === 0) return 'idle';
    if (video.readyState < 3 && !video.paused) return 'warning';
    let ahead = 0;
    try {
      const t = Number(video.currentTime) || 0;
      const b = video.buffered;
      if (b && b.length) {
        for (let i = 0; i < b.length; i += 1) {
          if (t >= b.start(i) - 0.5 && t <= b.end(i)) {
            ahead = Math.max(0, b.end(i) - t);
            break;
          }
        }
      }
    } catch (_) {}
    if (ahead >= 4 || (hls && hls.latency != null && Number(hls.latency) < 12 && ahead >= 1.5)) return 'healthy';
    if (ahead >= 1.2) return 'warning';
    return video.paused ? 'healthy' : 'poor';
  }

  function parseWinProbabilitySeries(raw) {
    const items = Array.isArray(raw)
      ? raw
      : (raw && Array.isArray(raw.points) ? raw.points
        : (raw && Array.isArray(raw.winprobability) ? raw.winprobability : []));
    const points = [];
    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      let homePct = Number(item.homeWinPercentage ?? item.homePct ?? item.home);
      if (!Number.isFinite(homePct)) continue;
      if (homePct <= 1 && homePct >= 0) homePct = homePct * 100;
      homePct = Math.max(0, Math.min(100, homePct));
      points.push({
        homePct: Math.round(homePct * 10) / 10,
        awayPct: Math.round((100 - homePct) * 10) / 10,
        label: String(item.label || item.playText || item.clock || '')
      });
    }
    if (!points.length) return { points: [], latestHomePct: null };
    return {
      points,
      latestHomePct: points[points.length - 1].homePct
    };
  }

  return {
    parseClockSeconds,
    parseSoccerMinute,
    parsePeriodNumber,
    evaluateClutchGame,
    sortGamesClutchFirst,
    maskScoreValue,
    buildPlayoffBracketFromStandings,
    computeBufferHealthBadge,
    parseWinProbabilitySeries
  };
});
