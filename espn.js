'use strict';

function normalizeLeaders(compLeaders) {
  if (!Array.isArray(compLeaders)) return [];
  const out = [];
  for (const cat of compLeaders) {
    const categoryName = cat.abbreviation || cat.shortDisplayName || cat.name || 'STAT';
    const entries = Array.isArray(cat && cat.leaders) ? cat.leaders : [];
    for (const top of entries) {
      if (!top || !top.athlete) continue;
      const athId = String(top.athlete.id || '');
      const rawHeadshot = (top.athlete.headshot && top.athlete.headshot.href) || (typeof top.athlete.headshot === 'string' ? top.athlete.headshot : '') || '';
      out.push({
        id: athId,
        teamId: String((top.team && top.team.id) || (top.athlete.team && top.athlete.team.id) || ''),
        team: (top.team && top.team.abbreviation) || (top.athlete.team && top.athlete.team.abbreviation) || '',
        category: categoryName,
        name: top.athlete.displayName || top.athlete.shortName || '',
        fullName: top.athlete.fullName || top.athlete.displayName || top.athlete.shortName || '',
        headshot: rawHeadshot,
        position: (top.athlete.position && top.athlete.position.abbreviation) || '',
        displayValue: top.displayValue || String(top.value || '')
      });
    }
  }
  return out;
}

function normalizeLogoUrl(value) {
  if (value && typeof value === 'object') value = value.href || value.url || value.src || '';
  let url = String(value || '').trim();
  if (!url) return '';
  if (url.startsWith('//')) url = 'https:' + url;
  else if (/^http:\/\//i.test(url)) url = url.replace(/^http:\/\//i, 'https://');
  else if (url.startsWith('/')) url = 'https://a.espncdn.com' + url;
  return /^https:\/\//i.test(url) ? url : '';
}

function teamLogoCandidates(team, league) {
  if (!team) return [];
  const candidates = [];
  const add = (value) => {
    const url = normalizeLogoUrl(value);
    if (url && !candidates.includes(url)) candidates.push(url);
  };

  const logos = Array.isArray(team.logos) ? team.logos.slice() : [];
  const relValues = (logo) => {
    const rel = logo && logo.rel;
    return (Array.isArray(rel) ? rel : rel ? [rel] : []).map((value) => String(value).toLowerCase());
  };
  const logoRank = (logo) => {
    const rel = relValues(logo);
    if (rel.includes('default')) return 0;
    if (rel.includes('full')) return 1;
    if (rel.some((value) => /scoreboard|primary/.test(value))) return 2;
    if (rel.includes('light') || rel.includes('dark')) return 3;
    return 4;
  };
  logos.sort((a, b) => logoRank(a) - logoRank(b));

  const abbr = String(team.abbreviation || team.abbr || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const id = String(team.id || '').replace(/[^0-9]/g, '');
  const sport = String(league || '').toUpperCase();

  // NCAA's ID-based CDN path is the most consistent source across the
  // thousands of college programs. ESPN's event payload sometimes supplies
  // alternate/wordmark URLs that render poorly or resolve to placeholder art.
  // Try the canonical square school mark first, then its JPG variant, and
  // only then the event's supplied logo variants.
  if ((sport === 'CBB' || sport === 'CFB') && id) {
    add(`https://a.espncdn.com/i/teamlogos/ncaa/500/${id}.png`);
    add(`https://a.espncdn.com/i/teamlogos/ncaa/500/${id}.jpg`);
  }

  for (const logo of logos) add(logo);
  add(team.logo);
  add(team.alternateLogo);
  add(team.logoDark);
  add(team.logoLight);

  if (sport === 'NBA' && abbr) {
    add(`https://a.espncdn.com/i/teamlogos/nba/500/${abbr}.png`);
    add(`https://a.espncdn.com/i/teamlogos/nba/500/scoreboard/${abbr}.png`);
  } else if (sport === 'NFL' && abbr) {
    add(`https://a.espncdn.com/i/teamlogos/nfl/500/scoreboard/${abbr}.png`);
    add(`https://a.espncdn.com/i/teamlogos/nfl/500/${abbr}.png`);
  } else if (sport === 'MLB' && abbr) {
    add(`https://a.espncdn.com/i/teamlogos/mlb/500/scoreboard/${abbr}.png`);
    add(`https://a.espncdn.com/i/teamlogos/mlb/500/${abbr}.png`);
  }
  return candidates;
}

function conferenceNameFromRaw(value) {
  if (!value) return '';
  if (Array.isArray(value)) {
    const selected = value.find((item) => item && item.isConference === true) ||
      value.find((item) => item && item.parent && item.parent.isConference === true) ||
      value[0];
    return conferenceNameFromRaw(selected);
  }
  if (typeof value === 'string') return value.trim();
  if (typeof value !== 'object') return '';
  if (value.parent && value.parent.isConference === true) {
    const parent = value.parent;
    return String(parent.shortName || parent.abbreviation || parent.displayName || parent.name || '').trim();
  }
  return String(value.shortName || value.abbreviation || value.displayName || value.name || '').trim();
}

function normalizeTeam(c, league) {
  const team = (c && c.team) || {};
  const score = Number(c && c.score);
  // Distinguish a real logo URL supplied by ESPN from the NCAA ID-derived
  // CDN guesses below. Some nonexistent NCAA assets return a placeholder
  // image with HTTP 200, which incorrectly prevents the browser fallback.
  const suppliedLogoValues = [
    ...(Array.isArray(team.logos) ? team.logos : []),
    team.logo, team.alternateLogo, team.logoDark, team.logoLight
  ];
  const hasExplicitLogo = suppliedLogoValues.some((value) => !!normalizeLogoUrl(value));
  const logos = teamLogoCandidates(team, league);
  const abbreviation = String(team.abbreviation || team.abbr || '---');
  const rawRank = (c && c.curatedRank && c.curatedRank.current) ??
    (team.curatedRank && team.curatedRank.current) ??
    (c && c.rank) ?? team.rank ?? null;
  const parsedRank = Number(String(rawRank == null ? '' : rawRank).replace(/[^0-9]/g, ''));
  const conference = [
    c && c.conference,
    c && c.groups,
    c && c.group,
    team.conference,
    team.conferenceName,
    team.groupName,
    team.groups,
    team.group
  ].map(conferenceNameFromRaw).find(Boolean) || '';
  const composedName = [team.location, team.name || team.nickname]
    .map((part) => String(part || '').trim())
    .filter(Boolean)
    .filter((part, index, parts) => index === 0 || part.toLowerCase() !== parts[index - 1].toLowerCase())
    .join(' ');
  const nameCandidates = [
    team.displayName,
    team.fullName,
    composedName,
    team.shortDisplayName,
    team.name,
    abbreviation
  ].map((value) => String(value || '').trim()).filter(Boolean);
  const fullName = nameCandidates.find((value) =>
    value !== abbreviation && !/[…]|\.\.\.$/.test(value) && value.length > 4
  ) || nameCandidates[0] || abbreviation;
  return {
    id: String(team.id || ''),
    abbr: abbreviation,
    name: team.shortDisplayName || fullName,
    fullName,
    color: team.color ? '#' + team.color : '#3b82f6',
    logo: logos[0] || '',
    logoCandidates: logos,
    hasExplicitLogo,
    score: Number.isFinite(score) ? score : 0,
    winner: !!(c && c.winner),
    record: (c && c.records && c.records[0] && c.records[0].summary) || '',
    rank: Number.isFinite(parsedRank) && parsedRank > 0 ? parsedRank : null,
    conference,
    leaders: normalizeLeaders(c && c.leaders)
  };
}


function normalizeTeamDirectory(json, league) {
  const rows = [];
  const pushRows = (entries) => {
    if (!Array.isArray(entries)) return;
    for (const entry of entries) rows.push(entry && entry.team ? entry.team : entry);
  };

  // ESPN's current team-directory response nests teams under
  // sports[0].leagues[0].teams[].team. Keep flat response support too.
  pushRows(json && json.teams);
  for (const sport of (json && json.sports) || []) {
    for (const leagueNode of sport.leagues || []) pushRows(leagueNode.teams);
  }
  for (const leagueNode of (json && json.leagues) || []) pushRows(leagueNode.teams);

  const seen = new Set();
  return rows.map((team) => {
    if (!team || team.id === undefined || team.id === null) return null;
    const id = String(team.id);
    if (seen.has(id)) return null;
    seen.add(id);
    const logoCandidates = teamLogoCandidates(team, league);
    return {
      id,
      league: String(league || '').toUpperCase(),
      name: team.displayName || team.fullName || team.name || team.shortDisplayName || team.abbreviation || 'Team',
      fullName: team.displayName || team.fullName || team.name || team.shortDisplayName || '',
      shortName: team.shortDisplayName || team.name || '',
      location: team.location || (team.address && team.address.city) || '',
      country: team.country || (team.address && team.address.country) || '',
      founded: team.founded || team.established || team.foundingYear || '',
      venue: (team.venue && (team.venue.fullName || team.venue.name)) || team.venueName || '',
      capacity: (team.venue && team.venue.capacity) || team.venueCapacity || '',
      website: (Array.isArray(team.links) ? team.links.find((link) => /official|website/i.test(String(link.text || link.rel || '')))?.href : '') || team.website || '',
      nickname: team.name || team.nickname || '',
      abbr: team.abbreviation || team.abbr || '',
      logo: logoCandidates[0] || '',
      logoCandidates,
      color: team.color ? '#' + String(team.color).replace(/^#/, '') : '#3b82f6'
    };
  }).filter(Boolean);
}

function normalizeFighterCompetitor(competitor, corner) {
  const athlete = competitor.athlete || competitor.player || {};
  const record = (competitor.records || []).find((item) => item.type === 'total' || item.name === 'overall') || (competitor.records || [])[0] || {};
  const name = athlete.displayName || athlete.fullName || athlete.shortName || competitor.displayName || 'Fighter';
  const headshot = athleteHeadshotUrl(athlete, 'UFC', athlete.id || competitor.id);
  const countryFlag = normalizeLogoUrl(athlete.flag);
  return {
    id: String(athlete.id || competitor.id || ''),
    abbr: athlete.shortName || name,
    name,
    fullName: name,
    color: '#7c6cff',
    headshot,
    countryFlag,
    logo: headshot || countryFlag,
    logoCandidates: [headshot, countryFlag].filter(Boolean),
    score: 0,
    record: record.summary || competitor.displayRecord || '',
    corner,
    winner: competitor.winner === true
  };
}

function normalizeEvent(ev, league) {
  const comp = ev && ev.competitions && ev.competitions[0];
  if (!comp) return null;

  if (String(league).toUpperCase() === 'UFC') {
    const fighters = (comp.competitors || []).slice().sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
    if (fighters.length < 2) return null;
    const status = comp.status || ev.status || {};
    const type = status.type || {};
    return {
      id: String(comp.id || ev.id), eventId: String(ev.id || comp.id), league: 'UFC',
      name: ev.name || ev.shortName || 'UFC Fight', boutClass: (comp.type && (comp.type.abbreviation || comp.type.text)) || '',
      date: comp.date || ev.date || null, state: type.state || 'pre', statusName: type.name || '',
      description: type.description || '', shortDetail: type.shortDetail || type.detail || '',
      period: Number(status.period) || 0, clock: status.displayClock || '',
      venue: (comp.venue && comp.venue.fullName) || '', broadcast: (comp.broadcasts && comp.broadcasts[0] && comp.broadcasts[0].names && comp.broadcasts[0].names.join('/')) || '',
      home: normalizeFighterCompetitor(fighters[0], 'CORNER 1'),
      away: normalizeFighterCompetitor(fighters[1], 'CORNER 2'), gameLeaders: []
    };
  }

  const status = comp.status || ev.status || {};
  const type = status.type || {};
  const competitors = comp.competitors || [];
  const home = competitors.find((c) => c.homeAway === 'home');
  const away = competitors.find((c) => c.homeAway === 'away');
  if (!home || !away) return null;

  const venue = (comp.venue && comp.venue.fullName) || '';
  const broadcast = (comp.broadcasts && comp.broadcasts[0] && comp.broadcasts[0].names && comp.broadcasts[0].names.join('/')) || '';

  const homeTeam = normalizeTeam(home, league);
  const awayTeam = normalizeTeam(away, league);
  const gameLeaders = normalizeLeaders(comp.leaders);
  if (gameLeaders.length) {
    for (const gl of gameLeaders) {
      const matchesHome = (gl.teamId && gl.teamId === homeTeam.id) || (gl.team && gl.team.toUpperCase() === homeTeam.abbr.toUpperCase());
      const matchesAway = (gl.teamId && gl.teamId === awayTeam.id) || (gl.team && gl.team.toUpperCase() === awayTeam.abbr.toUpperCase());
      if (matchesHome && !homeTeam.leaders.some((l) => l.id === gl.id && l.category === gl.category)) {
        homeTeam.leaders.push(gl);
      } else if (matchesAway && !awayTeam.leaders.some((l) => l.id === gl.id && l.category === gl.category)) {
        awayTeam.leaders.push(gl);
      }
    }
  }

  return {
    id: String(ev.id),
    league,
    date: ev.date || comp.date || null,
    state: type.state || 'pre',
    statusName: type.name || '',
    description: type.description || '',
    shortDetail: type.shortDetail || '',
    period: Number(status.period) || 0,
    clock: status.displayClock || '',
    venue,
    broadcast,
    home: homeTeam,
    away: awayTeam,
    gameLeaders
  };
}

function normalizeScoreboard(json, league) {
  const events = (json && json.events) || [];
  if (String(league).toUpperCase() === 'UFC') {
    const bouts = [];
    for (const event of events) {
      for (const competition of event.competitions || []) {
        const normalized = normalizeEvent({ ...event, competitions: [competition] }, league);
        if (normalized) bouts.push(normalized);
      }
    }
    return bouts;
  }
  return events.map((ev) => normalizeEvent(ev, league)).filter(Boolean);
}

function num(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function logoOf(team) {
  if (!team) return '';
  return team.logo || (team.logos && team.logos[0] && team.logos[0].href) || '';
}

function buildTeamIndex(json) {
  const byId = {};
  const add = (t) => {
    if (!t || t.id === undefined || t.id === null) return;
    const key = String(t.id);
    const cur = byId[key] || { abbr: '', name: '', logo: '', color: '#3b82f6' };
    byId[key] = {
      abbr: cur.abbr || t.abbreviation || '',
      name: cur.name || t.shortDisplayName || t.displayName || '',
      logo: cur.logo || logoOf(t),
      color: t.color ? '#' + t.color : cur.color
    };
  };
  for (const tb of (json && json.boxscore && json.boxscore.teams) || []) add(tb.team);
  const comp = json && json.header && json.header.competitions && json.header.competitions[0];
  for (const c of (comp && comp.competitors) || []) add(c.team);
  return byId;
}

function normalizeHeadshotUrl(value) {
  if (value && typeof value === 'object') {
    value = value.href || value.url || value.src || value.value || '';
  }
  let url = String(value || '').trim();
  if (!url) return '';
  if (url.startsWith('//')) url = 'https:' + url;
  else if (/^http:\/\//i.test(url)) url = url.replace(/^http:\/\//i, 'https://');
  else if (url.startsWith('/')) url = 'https://a.espncdn.com' + url;
  return /^https:\/\//i.test(url) ? url : '';
}

function athleteHeadshotCandidates(athlete, league, athleteId) {
  const candidates = [];
  const add = (value) => {
    const url = normalizeHeadshotUrl(value);
    if (url && !candidates.includes(url)) candidates.push(url);
  };

  if (athlete) {
    add(athlete.headshot);
    add(athlete.photo);
    add(athlete.image);
    add(athlete.picture);
    add(athlete.portrait);

    const images = []
      .concat(Array.isArray(athlete.images) ? athlete.images : [])
      .concat(Array.isArray(athlete.headshots) ? athlete.headshots : []);
    for (const image of images) add(image);

    for (const link of Array.isArray(athlete.links) ? athlete.links : []) {
      const rel = Array.isArray(link && link.rel) ? link.rel.map(String) : [String(link && link.rel || '')];
      if (rel.some((value) => /headshot|photo|image|playercard/i.test(value))) add(link && link.href);
    }
  }

  const id = String(athleteId || (athlete && athlete.id) || '').trim();
  const sport = String(league || '').toUpperCase();
  if (id && /^\d+$/.test(id)) {
    // Prefer the official image path for the relevant league. ESPN's summary
    // payload sometimes omits headshot metadata from play participants, even
    // though the athlete ID is present.
    const slugs = sport === 'NBA'
      ? ['nba']
      : sport === 'CBB'
        ? ['mens-college-basketball', 'college-basketball']
        : sport === 'NFL'
          ? ['nfl']
          : sport === 'CFB'
            ? ['college-football']
            : sport === 'MLB'
              ? ['mlb']
              : sport === 'SOCCER'
                ? ['soccer']
                : sport === 'UFC'
                  ? ['mma']
                  : [];
    for (const slug of slugs) {
      const path = `/i/headshots/${slug}/players/full/${id}.png`;
      add(`https://a.espncdn.com${path}`);
      add(`https://a.espncdn.com/combiner/i?img=${encodeURIComponent(path)}&w=96&h=96&scale=crop`);
    }
  }
  return candidates;
}

function athleteHeadshotUrl(athlete, league, athleteId) {
  return athleteHeadshotCandidates(athlete, league, athleteId)[0] || '';
}

function buildAthleteIndex(json, league) {
  const map = {};
  const addAthlete = (athlete, teamAbbr) => {
    if (!athlete) return;
    const id = String(athlete.id || athlete.athleteId || '');
    if (!id) return;
    const existing = map[id] || {};
    const candidates = athleteHeadshotCandidates(athlete, league, id);
    const merged = [...(existing.headshotCandidates || [])];
    for (const candidate of candidates) if (!merged.includes(candidate)) merged.push(candidate);
    map[id] = {
      id,
      name: athlete.shortName || athlete.displayName || athlete.fullName || athlete.name || existing.name || 'Player',
      fullName: athlete.fullName || athlete.displayName || athlete.shortName || athlete.name || existing.fullName || '',
      position: participantDisplayText(athlete.position) || existing.position || '',
      jersey: String(athlete.jersey || existing.jersey || ''),
      teamAbbr: teamAbbr || athlete.team && athlete.team.abbreviation || existing.teamAbbr || '',
      headshot: merged[0] || existing.headshot || '',
      headshotCandidates: merged
    };
  };

  const playerBlocks = (json && json.boxscore && json.boxscore.players) || [];
  for (const pb of playerBlocks) {
    const abbr = (pb.team && pb.team.abbreviation) || '';
    for (const sg of pb.statistics || []) {
      for (const a of sg.athletes || []) addAthlete(a.athlete || a, abbr);
    }
  }

  // Some ESPN responses include the athlete only on the play participant and
  // omit box-score player blocks/headshot metadata. Index those too.
  const addPlayParticipants = (play) => {
    for (const participant of (play && play.participants) || []) {
      const athlete = participant && (participant.athlete || participant.player || participant);
      addAthlete(athlete, (play.team && play.team.abbreviation) || '');
    }
  };
  for (const play of (json && json.plays) || []) addPlayParticipants(play);
  const drives = json && json.drives || {};
  const allDrives = [].concat(drives.previous || [], drives.current || []);
  for (const drive of allDrives) {
    for (const play of (drive && drive.plays) || []) addPlayParticipants(play);
  }
  if (league === 'SOCCER') {
    for (const roster of (json && json.rosters) || []) {
      const teamAbbr = roster && roster.team && roster.team.abbreviation || '';
      for (const entry of (roster && roster.roster) || []) {
        addAthlete(entry && (entry.athlete || entry.player || entry), teamAbbr);
      }
    }
    const soccerEvents = []
      .concat(json && json.keyEvents || [])
      .concat(json && json.scoringPlays || []);
    for (const event of soccerEvents) {
      const teamAbbr = event && event.team && event.team.abbreviation || '';
      for (const participant of (event && event.participants) || []) {
        const athlete = participant && (participant.athlete || participant.player || participant);
        addAthlete(athlete, teamAbbr);
      }
      if (event && (event.athlete || event.player)) {
        addAthlete(event.athlete || event.player, teamAbbr);
      }
    }
  }
  return map;
}

const MARKER_TYPE_RE = /^(end|start)\s+(of\s+)?(the\s+)?(period|game|quarter|half|overtime)/i;
const MARKER_TEXT_RE = /^(end|start) of (the )?(\d|game|half|overtime|ot)/i;

function participantDisplayText(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string' || typeof value === 'number') return String(value).trim();
  if (typeof value !== 'object') return '';
  return String(value.displayValue || value.displayName || value.shortDisplayName || value.abbreviation || value.name || value.text || value.description || value.summary || value.value || '').trim();
}

function normalizePlayParticipant(participant, playTeamAbbr, athletesById, league) {
  if (!participant || typeof participant !== 'object') return null;
  const athlete = participant.athlete || participant.player || participant;
  if (!athlete || typeof athlete !== 'object') return null;
  const id = String(athlete.id || athlete.athleteId || participant.athleteId || '').trim();
  const indexed = id && athletesById ? athletesById[id] : null;
  const name = String(athlete.shortName || athlete.displayName || athlete.fullName || athlete.name ||
    participant.shortName || participant.displayName || participant.name || (indexed && indexed.name) || '').trim();
  if (!id && !name) return null;

  const candidates = [];
  const addCandidate = (value) => {
    const normalized = normalizeHeadshotUrl(value);
    if (normalized && !candidates.includes(normalized)) candidates.push(normalized);
  };
  for (const value of (indexed && indexed.headshotCandidates) || []) addCandidate(value);
  for (const value of athleteHeadshotCandidates(athlete, league, id)) addCandidate(value);
  addCandidate(indexed && indexed.headshot);

  const role = participantDisplayText(participant.role) ||
    participantDisplayText(participant.type) ||
    participantDisplayText(participant.participantType) ||
    participantDisplayText(participant.description);
  const position = participantDisplayText(athlete.position) || participantDisplayText(participant.position);
  const playerTeam = athlete.team || participant.team || {};
  return {
    id,
    name: name || 'Player',
    fullName: athlete.fullName || athlete.displayName || name || 'Player',
    shortName: athlete.shortName || '',
    role,
    position,
    jersey: String(athlete.jersey || participant.jersey || ''),
    teamAbbr: playerTeam.abbreviation || playerTeam.abbr || (indexed && indexed.teamAbbr) || playTeamAbbr || '',
    headshot: candidates[0] || '',
    headshotCandidates: candidates
  };
}

function normalizePlay(p, teamsById, athletesById, league) {
  if (!p) return null;
  const typeText = (p.type && p.type.text) || participantDisplayText(p.type) || '';
  const text = p.text || p.shortText || '';
  if (!text && !typeText) return null;

  const start = p.start || {};
  const teamId = String((p.team && p.team.id) || (start.team && start.team.id) || '');
  const team = teamsById[teamId] || null;
  const teamAbbr = (p.team && p.team.abbreviation) || (start.team && start.team.abbreviation) || (team && team.abbr) || '';

  const rawParticipants = Array.isArray(p.participants) ? p.participants : [];
  const players = rawParticipants
    .map((participant) => normalizePlayParticipant(participant, teamAbbr, athletesById, league))
    .filter(Boolean);
  const seenPlayers = new Set();
  const uniquePlayers = players.filter((player) => {
    const key = player.id || player.name.toLowerCase();
    if (seenPlayers.has(key)) return false;
    seenPlayers.add(key);
    return true;
  });

  // ESPN occasionally omits a participant object even when the play text
  // explicitly names the player. Match full names against the game box score
  // index so the player card can still be shown without guessing identities.
  const normalizedPlayText = String(text || typeText).toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
  if (normalizedPlayText) {
    const inferredMentions = [];
    for (const indexedPlayer of Object.values(athletesById || {})) {
      const candidateNames = [indexedPlayer.fullName, indexedPlayer.name]
        .filter((value) => typeof value === 'string' && value.trim().length >= 5);
      const mentionIndexes = candidateNames.map((value) => {
        const normalizedName = value.toLowerCase().normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
        return normalizedName ? (' ' + normalizedPlayText + ' ').indexOf(' ' + normalizedName + ' ') : -1;
      }).filter((index) => index >= 0);
      if (!mentionIndexes.length || seenPlayers.has(String(indexedPlayer.id || ''))) continue;
      inferredMentions.push({
        player: indexedPlayer,
        textIndex: Math.min(...mentionIndexes)
      });
    }
    // Preserve the order players are named in the commentary. This matters
    // for NBA shots where the first named player is normally the shooter.
    inferredMentions.sort((a, b) => a.textIndex - b.textIndex);
    for (const mention of inferredMentions) {
      const indexedPlayer = mention.player;
      const inferred = normalizePlayParticipant({ athlete: indexedPlayer }, indexedPlayer.teamAbbr || teamAbbr, athletesById, league);
      if (!inferred) continue;
      seenPlayers.add(String(inferred.id || inferred.name).toLowerCase());
      uniquePlayers.push(inferred);
    }
  }

  // An assist is only confirmed from an explicit ESPN participant role,
  // assist field, or commentary phrase. Do not assume a second participant
  // is the assister: it may be a defender or another player involved.
  const explicitAssistPhrase = String(text || '').match(/\b(?:assisted by|assist(?:ed)? by)\s+([^.;(]+)/i);
  const explicitAssistNames = [];
  if (explicitAssistPhrase && explicitAssistPhrase[1]) explicitAssistNames.push(explicitAssistPhrase[1].trim());
  const assistValues = []
    .concat(Array.isArray(p.assists) ? p.assists : (p.assists ? [p.assists] : []))
    .concat(p.assistPlayer ? [p.assistPlayer] : [])
    .concat(p.assistingPlayer ? [p.assistingPlayer] : [])
    .concat(p.assistAthlete ? [p.assistAthlete] : []);
  for (const value of assistValues) {
    if (typeof value === 'string') explicitAssistNames.push(value.trim());
    else if (value && typeof value === 'object') {
      const candidate = value.athlete || value.player || value;
      if (candidate && typeof candidate === 'object' &&
          (candidate.id || candidate.athleteId || candidate.displayName || candidate.fullName || candidate.name)) {
        const normalized = normalizePlayParticipant({ athlete: candidate, role: 'Assist' }, teamAbbr, athletesById, league);
        if (normalized && !uniquePlayers.some((player) => player.id && player.id === normalized.id)) uniquePlayers.push(normalized);
        if (normalized) explicitAssistNames.push(normalized.fullName || normalized.name);
      }
    }
  }
  const assistRolePlayers = uniquePlayers.filter((player) => /\bassist(?:er|ed)?\b/i.test(String(player.role || '')));
  const normalizePlayerName = (value) => String(value || '').toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const textMatchedAssists = explicitAssistNames.map((name) => {
    const normalized = normalizePlayerName(name);
    if (!normalized) return null;
    return uniquePlayers.find((player) => normalizePlayerName(player.fullName || player.name) === normalized) ||
      uniquePlayers.find((player) => {
        const candidate = normalizePlayerName(player.fullName || player.name);
        return candidate && (candidate.endsWith(' ' + normalized) || normalized.endsWith(' ' + candidate));
      }) || null;
  }).filter(Boolean);
  const assistedBy = [];
  for (const player of assistRolePlayers.concat(textMatchedAssists)) {
    const key = player.id || normalizePlayerName(player.fullName || player.name);
    if (key && !assistedBy.some((existing) => (existing.id || normalizePlayerName(existing.fullName || existing.name)) === key)) {
      assistedBy.push(player);
    }
  }
  const isUnassisted = /\bunassisted\b/i.test(String(text || '')) ||
    p.assisted === false || p.assist === false || p.assistCount === 0;
  const assistStatus = assistedBy.length ? 'assisted' : isUnassisted ? 'unassisted' : 'unknown';

  // Preserve the legacy shooter fields used by the NBA shot chart.
  const primaryPlayer = uniquePlayers[0] || null;
  const shooterId = primaryPlayer ? primaryPlayer.id : '';
  const shooterName = primaryPlayer ? primaryPlayer.name : '';
  const shooterHeadshotCandidates = primaryPlayer ? primaryPlayer.headshotCandidates.slice() : [];
  const shooterHeadshot = primaryPlayer ? primaryPlayer.headshot : '';

  const coord = p.coordinate || null;
  const hasCoord = coord && Number.isFinite(Number(coord.x)) && Number.isFinite(Number(coord.y)) &&
                   Math.abs(Number(coord.x)) < 500 && Math.abs(Number(coord.y)) < 500;
  const isFreeThrow = /free throw/i.test(typeText) || /free throw/i.test(text);
  const shooting = !!p.shootingPlay && !isFreeThrow;
  const pointsAttempted = (p.pointsAttempted === 3 || /three point|3-pt|3pt/i.test(text) || /three point/i.test(typeText)) ? 3 : 2;
  const lowerText = String(text || typeText).toLowerCase();
  const end = p.end || {};

  return {
    id: String(p.id || p.sequenceNumber || ''),
    period: num(p.period && p.period.number) || 0,
    clock: (p.clock && p.clock.displayValue) || '',
    text: text || typeText,
    type: typeText,
    teamAbbr,
    teamLogo: team ? team.logo : '',
    teamColor: team ? team.color : '#3b82f6',
    scoring: !!p.scoringPlay,
    substitution: /substitution|enters the game|leaves the game/i.test(String(typeText)+' '+String(text)) ? (() => {
      const findRole = (pattern) => uniquePlayers.find((player) => pattern.test(String(player.role || '')));
      const incoming = findRole(/\b(?:enter(?:s|ed)?|incoming|sub(?:stitution)?\s+in|in)\b/i);
      const outgoing = findRole(/\b(?:exit(?:s|ed)?|outgoing|sub(?:stitution)?\s+out|out|leaves?)\b/i);
      return { on: incoming || null, off: outgoing || null };
    })() : null,
    shooting,
    made: shooting && !!p.scoringPlay,
    pointsAttempted,
    players: uniquePlayers,
    assistedBy,
    assistStatus,
    shooterId,
    shooterName,
    shooterHeadshot,
    shooterHeadshotCandidates,
    coord: hasCoord ? { x: Number(coord.x), y: Number(coord.y) } : null,
    scoreValue: num(p.scoreValue) || 0,
    awayScore: num(p.awayScore),
    homeScore: num(p.homeScore),
    marker: MARKER_TYPE_RE.test(typeText) || MARKER_TEXT_RE.test(text),
    situation: start.downDistanceText || start.shortDownDistanceText || '',
    down: num(start.down),
    distance: num(start.distance),
    yardsToGo: num(start.yardsToGo),
    yardLine: num(start.yardLine),
    endYardLine: num(end.yardLine),
    turnover: /intercept|fumble|turnover|lost fumble/i.test(lowerText),
    touchdown: /touchdown/i.test(lowerText),
    penalty: /penalty|penalized/i.test(lowerText),
    playType: typeText || ''
  };
}

function normalizeDrives(json, teamsById, athletesById, league) {
  const d = json && json.drives;
  if (!d) return [];
  const raw = [].concat(d.previous || []);
  const current = d.current || null;
  if (current && !raw.some((x) => String(x.id) === String(current.id))) raw.push(current);

  const out = [];
  for (const dr of raw) {
    const plays = (dr.plays || []).map((p) => normalizePlay(p, teamsById, athletesById, league)).filter(Boolean);
    if (!plays.length) continue;
    const team = dr.team || {};
    const idx = teamsById[String(team.id || '')] || {};
    const isCurrent = !!current && String(current.id) === String(dr.id);
    const start = dr.start || {};
    const end = dr.end || {};
    out.push({
      id: String(dr.id || out.length),
      teamAbbr: team.abbreviation || idx.abbr || '',
      teamLogo: logoOf(team) || idx.logo || '',
      result: dr.displayResult || dr.result || (isCurrent ? 'In progress' : ''),
      description: dr.description || '',
      isScore: !!dr.isScore,
      live: isCurrent && !dr.result && !dr.displayResult,
      period: num(start.period && start.period.number) || plays[0].period,
      clock: (start.clock && start.clock.displayValue) || plays[0].clock,
      startSituation: start.downDistanceText || start.shortDownDistanceText || '',
      startYardLine: num(start.yardLine),
      endYardLine: num(end.yardLine),
      yards: num(dr.yards ?? dr.netYards ?? dr.driveYards),
      numberOfPlays: num(dr.offensivePlays ?? dr.playsCount) || plays.length,
      timeElapsed: participantDisplayText(dr.timeElapsed),
      plays
    });
  }
  return out;
}

function normalizeSoccerPlay(event, teamsById, athletesById, index) {
  if (!event) return null;
  const rawType = (typeof event.type === 'string' ? event.type : null) ||
    (event.type && (event.type.text || event.type.name || event.type.displayName)) ||
    event.typeText || event.kind || '';
  const rawText = event.text || event.shortText || event.description || event.detail || rawType;
  const combined = String(rawType || '') + ' ' + String(rawText || '');
  const lower = combined.toLowerCase();
  let soccerKind = 'event';
  if (/own goal/.test(lower)) soccerKind = 'own-goal';
  else if (/penalty.{0,20}(goal|scored)|penalty goal/.test(lower) || (event.scoringPlay && /penalty/.test(lower))) soccerKind = 'penalty-goal';
  else if (event.scoringPlay || /\bgoal\b|scores?\b/.test(lower)) soccerKind = 'goal';
  else if (/red card|second yellow/.test(lower)) soccerKind = 'red-card';
  else if (/yellow card/.test(lower)) soccerKind = 'yellow-card';
  else if (/substitution|substituted|comes on|replaced by/.test(lower)) soccerKind = 'sub';
  else if (/var|video assistant/.test(lower)) soccerKind = 'var';
  else if (/offside/.test(lower)) soccerKind = 'offside';
  else if (/corner/.test(lower)) soccerKind = 'corner';
  else if (/save|saved/.test(lower)) soccerKind = 'save';
  else if (/shot|attempt/.test(lower)) soccerKind = 'shot';
  else if (/foul|free kick/.test(lower)) soccerKind = 'foul';

  const rawParticipants = Array.isArray(event.participants) ? event.participants.slice() : [];
  if (!rawParticipants.length && event.athlete) rawParticipants.push({ athlete: event.athlete });
  if (!rawParticipants.length && event.player && typeof event.player === 'object') rawParticipants.push({ athlete: event.player });
  // ESPN's Soccer key-event payload places the scorer first and the assist
  // provider second. Preserve this established ordering as an explicit role
  // for goal events only; substitutions use their own on/off roles.
  const participants = rawParticipants.map((participant, participantIndex) => {
    if (!['goal', 'penalty-goal'].includes(soccerKind) || participantIndex !== 1) return participant;
    const role = participant && (participant.role || participant.type || participant.participantType);
    if (role) return participant;
    return { ...participant, role: 'Assist' };
  });
  const clockValue = (typeof event.clock === 'string' ? event.clock : event.clock && (event.clock.displayValue || event.clock.value)) ||
    event.time || event.displayClock || event.clockText || '';
  const periodValue = event.period && (event.period.number || event.period.value) || event.period || 0;
  const typeText = typeof rawType === 'string' ? rawType : participantDisplayText(rawType);
  const shaped = {
    ...event,
    type: event.type && typeof event.type === 'object' ? event.type : { text: typeText },
    text: String(rawText || typeText || 'Match event'),
    clock: { displayValue: String(clockValue || '') },
    period: { number: num(periodValue) || 0 },
    participants,
    scoringPlay: soccerKind === 'goal' || soccerKind === 'own-goal' || soccerKind === 'penalty-goal' || event.scoringPlay === true
  };
  const play = normalizePlay(shaped, teamsById, athletesById, 'SOCCER');
  if (!play) return null;

  play.soccerKind = soccerKind;
  play.kind = soccerKind;
  play.scoring = ['goal', 'own-goal', 'penalty-goal'].includes(soccerKind);
  play.touchdown = false;
  play.shooting = soccerKind === 'shot' || soccerKind === 'save';
  play.teamAbbr = (event.team && event.team.abbreviation) || play.teamAbbr || '';
  play.teamLogo = teamsById[String(event.team && event.team.id || '')]?.logo || play.teamLogo || '';
  play.assistedBy = soccerKind === 'goal' && Array.isArray(play.assistedBy) ? play.assistedBy : [];
  play.assistStatus = play.assistedBy.length ? 'assisted' : 'unknown';
  play.eventIndex = index;
  return play;
}

function normalizePbp(json, league) {
  const teamsById = buildTeamIndex(json);
  const athletesById = buildAthleteIndex(json, league);

  if (league === 'SOCCER') {
    const rawEvents = Array.isArray(json && json.keyEvents) && json.keyEvents.length
      ? json.keyEvents
      : Array.isArray(json && json.scoringPlays) && json.scoringPlays.length
        ? json.scoringPlays
        : Array.isArray(json && json.plays) ? json.plays : [];
    const seen = new Set();
    const plays = rawEvents.map((event, index) => normalizeSoccerPlay(event, teamsById, athletesById, index))
      .filter((play) => {
        if (!play) return false;
        const key = play.id || [play.clock, play.teamAbbr, play.text].join(':');
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    return { kind: plays.length ? 'plays' : 'none', plays, drives: [], shots: [] };
  }

  if (league === 'NFL' || league === 'CFB') {
    const drives = normalizeDrives(json, teamsById, athletesById, league);
    if (drives.length) return { kind: 'drives', plays: [], drives, shots: [] };
  }

  const raw = Array.isArray(json && json.plays) ? json.plays : [];
  const plays = raw.map((p) => normalizePlay(p, teamsById, athletesById, league)).filter(Boolean);
  const shots = plays.filter((p) => p.shooting && p.coord);
  return { kind: plays.length ? 'plays' : 'none', plays, drives: [], shots };
}


function normalizeSoccerDetails(json, teamsById) {
  const keyEvents = [];
  const athletesById = buildAthleteIndex(json, 'SOCCER');
  const rawEvents = Array.isArray(json && json.keyEvents) && json.keyEvents.length
    ? json.keyEvents
    : Array.isArray(json && json.scoringPlays) && json.scoringPlays.length
      ? json.scoringPlays
      : Array.isArray(json && json.plays)
        ? json.plays
        : [];

  for (const ev of rawEvents) {
    if (!ev) continue;
    const normalizedPlay = normalizeSoccerPlay(ev, teamsById, athletesById, keyEvents.length);
    const typeText = String((ev.type && (ev.type.text || ev.type.name)) || (typeof ev.type === 'string' ? ev.type : '') || ev.text || '').trim();
    const clockValue = typeof ev.clock === 'string' ? ev.clock : ev.clock && (ev.clock.displayValue || ev.clock.value);
    const clock = String(clockValue || ev.time || ev.displayClock || ev.clockText || '').trim();
    const teamId = String((ev.team && ev.team.id) || '');
    const teamObj = teamsById[teamId] || {};
    const teamAbbr = (ev.team && ev.team.abbreviation) || teamObj.abbr || (normalizedPlay && normalizedPlay.teamAbbr) || '';
    const players = normalizedPlay && Array.isArray(normalizedPlay.players) ? normalizedPlay.players : [];
    const primary = players[0] || null;
    const secondary = players[1] || null;
    const player = (primary && (primary.fullName || primary.name)) || '';
    const secondaryPlayer = (secondary && (secondary.fullName || secondary.name)) || '';
    const kind = normalizedPlay ? normalizedPlay.soccerKind : 'event';
    const eventText = String((ev.text && typeof ev.text === 'string' ? ev.text : '') || ev.shortText || ev.description || typeText || 'Match event');

    keyEvents.push({
      id: String((normalizedPlay && normalizedPlay.id) || ev.id || keyEvents.length),
      kind,
      soccerKind: kind,
      clock: normalizedPlay && normalizedPlay.clock || clock,
      teamAbbr,
      teamLogo: normalizedPlay && normalizedPlay.teamLogo || teamObj.logo || '',
      player: player || String(ev.shortText || ev.text || typeText || 'Match event'),
      secondaryPlayer,
      players,
      assistedBy: normalizedPlay && normalizedPlay.assistedBy || [],
      assistStatus: normalizedPlay && normalizedPlay.assistStatus || 'unknown',
      scoring: !!(normalizedPlay && normalizedPlay.scoring),
      text: normalizedPlay && normalizedPlay.text || eventText
    });
  }

  const lineups = {};
  const rosters = Array.isArray(json && json.rosters) ? json.rosters : [];
  for (const r of rosters) {
    const abbr = (r && r.team && r.team.abbreviation) || '';
    if (!abbr) continue;
    const formation = String(r.formation || '').trim();
    const starters = [];
    const bench = [];
    for (const entry of (r.roster || [])) {
      const ath = entry.athlete || {};
      const athId = String(ath.id || '');
      const pObj = {
        id: athId,
        name: ath.displayName || ath.shortName || 'Player',
        jersey: entry.jersey || ath.jersey || '',
        position: (entry.position && entry.position.abbreviation) || (ath.position && ath.position.abbreviation) || '',
        headshot: (ath.headshot && ath.headshot.href) || (athId ? `https://a.espncdn.com/i/headshots/soccer/players/full/${athId}.png` : ''),
        starter: !!entry.starter,
        subbedIn: !!entry.subbedIn,
        subbedOut: !!entry.subbedOut
      };
      if (pObj.starter) starters.push(pObj);
      else bench.push(pObj);
    }
    lineups[abbr] = { formation, starters, bench };
  }

  return { keyEvents, lineups };
}

function normalizeSummary(json, league) {
  const box = (json && json.boxscore) || {};
  const playerBlocks = box.players || [];
  const teamBlocks = box.teams || [];

  const teams = {};

  for (const tb of teamBlocks) {
    const abbr = (tb.team && tb.team.abbreviation) || '---';
    teams[abbr] = {
      id: String((tb.team && tb.team.id) || ''),
      abbr,
      name: (tb.team && (tb.team.shortDisplayName || tb.team.displayName)) || abbr,
      logo: (tb.team && tb.team.logo) || '',
      teamStats: (tb.statistics || []).slice(0, league === 'SOCCER' ? 24 : 8).map((s) => ({
        label: s.label || s.abbreviation || s.name || '',
        value: s.displayValue || ''
      })),
      groups: []
    };
  }

  for (const pb of playerBlocks) {
    const abbr = (pb.team && pb.team.abbreviation) || '---';
    if (!teams[abbr]) {
      teams[abbr] = {
        id: String((pb.team && pb.team.id) || ''),
        abbr,
        name: (pb.team && (pb.team.shortDisplayName || pb.team.displayName)) || abbr,
        logo: (pb.team && pb.team.logo) || '',
        teamStats: [],
        groups: []
      };
    }

    const statGroups = pb.statistics || [];
    for (const sg of statGroups) {
      const labels = sg.labels || sg.names || [];
      const athletes = sg.athletes || [];
      if (!athletes.length) continue;

      const rows = [];
      for (const a of athletes) {
        const ath = a.athlete || {};
        const rawStats = a.stats || [];
        rows.push({
          id: String(ath.id || ''),
          name: ath.displayName || ath.shortName || 'Player',
          fullName: ath.displayName || ath.shortName || 'Player',
          headshot: (ath.headshot && ath.headshot.href) || athleteHeadshotUrl(ath, league, ath.id) || '',
          jersey: ath.jersey || '',
          position: (ath.position && ath.position.abbreviation) || '',
          starter: !!a.starter,
          active: !!a.active,
          didNotPlay: !!a.didNotPlay,
          reason: a.reason || 'DNP',
          stats: rawStats
        });
      }

      if (rows.length > 0) {
        teams[abbr].groups.push({
          name: sg.name || sg.type || (['NBA', 'CBB'].includes(league) ? 'Players' : 'Stat Group'),
          labels,
          rows
        });
      }
    }
  }

  const leaders = [];
  if (Array.isArray(json && json.leaders)) {
    for (const lBlock of json.leaders) {
      const tAbbr = (lBlock.team && lBlock.team.abbreviation) || '';
      for (const cat of lBlock.leaders || []) {
        const top = cat.leaders && cat.leaders[0];
        if (top && top.athlete) {
          leaders.push({
            id: String(top.athlete.id || ''),
            team: tAbbr,
            category: cat.displayName || cat.shortDisplayName || cat.name || '',
            name: top.athlete.displayName || top.athlete.shortName || '',
            headshot: (top.athlete.headshot && top.athlete.headshot.href) || athleteHeadshotUrl(top.athlete, league, top.athlete.id) || '',
            position: (top.athlete.position && top.athlete.position.abbreviation) || '',
            value: top.displayValue || ''
          });
        }
      }
    }
  }

  const comp = json && json.header && json.header.competitions && json.header.competitions[0];
  let headerStatus = null;
  if (comp) {
    const st = comp.status || {};
    const tp = st.type || {};
    const homeComp = (comp.competitors || []).find((c) => c.homeAway === 'home');
    const awayComp = (comp.competitors || []).find((c) => c.homeAway === 'away');
    headerStatus = {
      state: tp.state || null,
      statusName: tp.name || '',
      period: Number(st.period) || 0,
      clock: st.displayClock || '',
      shortDetail: tp.shortDetail || '',
      homeScore: homeComp ? Number(homeComp.score) : null,
      awayScore: awayComp ? Number(awayComp.score) : null
    };
  }

  // ESPN's game summary includes injury information for both teams.
  // Keep the raw injury objects intact so the renderer can display
  // ESPN's current status/detail text without losing fields.
  const injuries = Array.isArray(json && json.injuries)
    ? json.injuries
    : [];

  const soccer = league === 'SOCCER' ? normalizeSoccerDetails(json, buildTeamIndex(json)) : null;
  const pbp = normalizePbp(json, league);

  // Keep Soccer Play-by-Play available even when ESPN's event-summary
  // payload exposes key events through the Soccer detail normalizer but
  // omits or changes the standalone play list shape.
  if (league === 'SOCCER' && (!Array.isArray(pbp.plays) || !pbp.plays.length) &&
      soccer && Array.isArray(soccer.keyEvents) && soccer.keyEvents.length) {
    pbp.plays = soccer.keyEvents.map((event) => ({
      id: event.id || '',
      period: 0,
      clock: event.clock || '',
      text: event.text || event.player || 'Match event',
      type: event.kind || 'event',
      kind: event.kind || 'event',
      soccerKind: event.soccerKind || event.kind || 'event',
      teamAbbr: event.teamAbbr || '',
      teamLogo: event.teamLogo || '',
      scoring: !!event.scoring,
      shooting: false,
      players: Array.isArray(event.players) ? event.players : [],
      assistedBy: Array.isArray(event.assistedBy) ? event.assistedBy : [],
      assistStatus: event.assistStatus || 'unknown'
    }));
    pbp.kind = pbp.plays.length ? 'plays' : 'none';
  }

  return {
    teams,
    leaders,
    pbp,
    headerStatus,
    injuries,
    soccer
  };
}

function normalizeRoster(json) {
  const out = [];
  const raw = (json && json.athletes) || [];
  for (const item of raw) {
    if (Array.isArray(item.items)) {
      for (const p of item.items) out.push(extractRosterAthlete(p));
    } else if (item && item.id) {
      out.push(extractRosterAthlete(item));
    }
  }
  return out.filter(Boolean);
}

function extractRosterAthlete(p) {
  if (!p || !p.id) return null;
  return {
    id: String(p.id),
    name: p.shortName || p.displayName || p.fullName || '',
    fullName: p.displayName || p.fullName || '',
    jersey: p.jersey || '',
    position: (p.position && p.position.abbreviation) || '',
    age: p.age || '',
    height: p.displayHeight || '',
    weight: p.displayWeight || '',
    experience: (p.experience && p.experience.years !== undefined) ? (p.experience.years === 0 ? 'Rookie' : p.experience.years + ' yr') : '',
    college: (p.college && p.college.shortName) || (p.college && p.college.name) || '',
    headshot: (p.headshot && p.headshot.href) || athleteHeadshotUrl(p, '', p.id) || '',
    seasonStats: null
  };
}

// Normalize a player's current-season roster stats from the athlete overview endpoint.
// The stats and Core API fallbacks mirror the data sources used by the full player profile.
function normalizeRosterSeasonStats(overviewJson, statsJson, coreStatsJson) {
  const hasValues = (values) => Array.isArray(values) && values.some((value) =>
    value !== null && value !== undefined && String(value).trim() !== '' && String(value).trim() !== '—'
  );
  const toDisplayValue = (value) => {
    if (value === null || value === undefined || value === '') return '—';
    if (typeof value === 'object') return String(value.displayValue ?? value.perGameDisplayValue ?? value.value ?? '—');
    return String(value);
  };
  const makeResult = (seasonLabel, labels, values) => {
    if (!Array.isArray(labels) || !labels.length || !hasValues(values)) return null;
    return {
      seasonLabel: String(seasonLabel || 'Current Season'),
      labels: labels.map((label) => String(label)),
      values: values.slice(0, labels.length).map(toDisplayValue)
    };
  };

  const block = (overviewJson && overviewJson.statistics) ||
    (overviewJson && overviewJson.athlete && overviewJson.athlete.statistics) || {};
  const labels = Array.isArray(block.labels) ? block.labels : (Array.isArray(block.names) ? block.names : []);
  const splits = Array.isArray(block.splits) ? block.splits : [];
  const candidates = splits
    .filter((split) => split && Array.isArray(split.stats) && split.stats.length)
    .map((split, index) => {
      const label = String(split.displayName || split.abbreviation || split.name || split.type || 'Season');
      const type = String(split.type || '').toLowerCase();
      const display = label.toLowerCase();
      let score = 0;
      if (/regular season/.test(display)) score += 8;
      if (/total/.test(type) || /total/.test(display)) score += 3;
      if (/career|playoff|postseason|preseason/.test(display)) score -= 8;
      const yearMatch = label.match(/(20\d{2})/);
      if (yearMatch) score += Number(yearMatch[1]) / 10000;
      return { split, label, score, index };
    })
    .sort((a, b) => b.score - a.score || a.index - b.index);

  const chosen = candidates[0];
  if (chosen) {
    const result = makeResult(chosen.label, labels, chosen.split.stats);
    if (result) return result;
  }

  const directValues = Array.isArray(block.displayValues) && block.displayValues.length
    ? block.displayValues
    : (Array.isArray(block.values) ? block.values : []);
  const directResult = makeResult(
    overviewJson && overviewJson.season && (overviewJson.season.displayName || overviewJson.season.year),
    labels,
    directValues
  );
  if (directResult) return directResult;

  // ESPN sometimes publishes the roster but omits the overview split. The full
  // player profile already handles /stats and Core API response variants, so
  // reuse its normalizer rather than silently rendering an all-dash roster.
  const profile = normalizePlayerOverview(
    overviewJson || {},
    statsJson || {},
    coreStatsJson || {},
    {},
    {},
    {}
  );

  const profileSplit = Array.isArray(profile.seasonSplits)
    ? profile.seasonSplits.find((split) => split && hasValues(split.stats))
    : null;
  if (profileSplit && Array.isArray(profile.labels) && profile.labels.length) {
    const result = makeResult(profileSplit.label, profile.labels, profileSplit.stats);
    if (result) return result;
  }

  // Some /stats and Core API responses are grouped into separate tables.
  // Merge the newest available row from each group so team roster columns can
  // resolve points, rebounds, assists, passing, batting, and other stat labels.
  const merged = new Map();
  let seasonLabel = '';
  for (const table of (Array.isArray(profile.careerTables) ? profile.careerTables : [])) {
    if (!table || !Array.isArray(table.labels) || !Array.isArray(table.rows)) continue;
    const row = table.rows.find((candidate) => candidate && hasValues(candidate.stats));
    if (!row) continue;
    if (!seasonLabel) seasonLabel = row.season || table.draftSeason || 'Current Season';
    table.labels.forEach((label, index) => {
      const key = String(label || '').toUpperCase().replace(/[^A-Z0-9%]/g, '');
      if (!key || merged.has(key) || !Array.isArray(row.stats) || index >= row.stats.length) return;
      const value = toDisplayValue(row.stats[index]);
      if (value !== '—') merged.set(key, { label: String(label), value });
    });
  }

  if (!merged.size) return null;
  const entries = [...merged.values()];
  return {
    seasonLabel: String(seasonLabel || 'Current Season'),
    labels: entries.map((entry) => entry.label),
    values: entries.map((entry) => entry.value)
  };
}

function normalizeCareerHistory(statsJson, coreStatsJson) {
  const tables = [];
  const categories = Array.isArray(statsJson && statsJson.categories) ? statsJson.categories : [];
  const seasonFilter = Array.isArray(statsJson && statsJson.filters)
    ? statsJson.filters.find((filter) => /season/i.test(String(filter && (filter.name || filter.displayName) || '')))
    : null;
  const requestedSeason = (statsJson && statsJson.season && (statsJson.season.year || statsJson.season.displayName))
    || (seasonFilter && (seasonFilter.displayValue || seasonFilter.value))
    || (statsJson && statsJson.requestedYear) || '';

  for (const cat of categories) {
    if (!cat) continue;
    const labels = Array.isArray(cat.labels) ? cat.labels : (Array.isArray(cat.names) ? cat.names : []);
    const rows = [];
    for (const entry of (Array.isArray(cat.statistics) ? cat.statistics : [])) {
      if (!entry) continue;
      const season = (entry.season && (entry.season.displayName || entry.season.year))
        || entry.seasonDisplayName || entry.seasonYear || entry.year || '';
      const team = entry.teamAbbreviation || (entry.team && entry.team.abbreviation) || '';
      const values = Array.isArray(entry.stats) ? entry.stats : (Array.isArray(entry.values) ? entry.values : []);
      if (season && values.length) rows.push({
        season: String(season), team: String(team || '-'),
        stats: values.map((value) => value && typeof value === 'object'
          ? String(value.displayValue || value.value || '—') : String(value ?? '—'))
      });
    }

    // Current ESPN Web API totals appear directly on categories[].totals.
    if (!rows.length && labels.length && Array.isArray(cat.totals) && cat.totals.length) {
      const team = Array.isArray(statsJson.teams) && statsJson.teams[0]
        ? (statsJson.teams[0].abbreviation || statsJson.teams[0].displayName || '') : '';
      rows.push({
        season: String(requestedSeason || 'Current Season'), team: String(team || '-'),
        stats: cat.totals.map((value) => value && typeof value === 'object'
          ? String(value.displayValue || value.value || '—') : String(value ?? '—'))
      });
    }
    if (rows.length) tables.push({
      title: cat.displayName || cat.name || 'Season Statistics',
      labels: labels.map((label) => String(label)),
      rows: rows.slice().reverse(), draftSeason: rows[0] ? rows[0].season : ''
    });
  }

  // Core API v2 fallback.
  if (!tables.length) {
    const split = coreStatsJson && coreStatsJson.splits;
    const coreCategories = split && Array.isArray(split.categories) ? split.categories : [];
    for (const cat of coreCategories) {
      const entries = (Array.isArray(cat && cat.stats) ? cat.stats : []).filter((stat) => stat &&
        (stat.abbreviation || stat.shortDisplayName || stat.displayName || stat.name));
      if (!entries.length) continue;
      tables.push({
        title: cat.displayName || cat.name || 'Career Statistics',
        labels: entries.map((stat) => String(stat.abbreviation || stat.shortDisplayName || stat.displayName || stat.name)),
        rows: [{
          season: String(split.displayName || split.name || split.type || 'Career'),
          team: '-',
          stats: entries.map((stat) => String(stat.displayValue ?? stat.perGameDisplayValue ?? stat.value ?? '—'))
        }],
        draftSeason: ''
      });
    }
  }
  return tables;
}

function extractStatRanks(coreStatsJson, bioAthleteJson, ovJson) {
  const rankMap = {};
  const rankedList = [];
  const seenAbbr = new Set();

  const recordRank = (abbr, label, displayValue, rankNum, rankDisplay) => {
    if (!abbr) return;
    const r = Number(rankNum);
    if (!Number.isFinite(r) || r <= 0 || r > 600) return;
    const key = String(abbr).toUpperCase().trim();
    const cleanDisp = rankDisplay
      ? String(rankDisplay).replace(/^(\d+)$/, '#$1').replace(/^T(\d+)$/i, 'T-$1')
      : '#' + r;

    const entry = {
      abbr: key,
      label: label || key,
      value: displayValue !== undefined && displayValue !== null ? String(displayValue) : '',
      rank: r,
      rankDisplay: cleanDisp
    };

    if (!rankMap[key] || /avg|per game|%/i.test(String(label))) {
      rankMap[key] = entry;
    }

    if (!seenAbbr.has(key)) {
      seenAbbr.add(key);
      rankedList.push(entry);
    }
  };

  const splits = (coreStatsJson && coreStatsJson.splits) || {};
  const coreCats = Array.isArray(splits.categories) ? splits.categories : [];
  for (const cat of coreCats) {
    for (const st of cat.stats || []) {
      const abbr = st.abbreviation || st.shortDisplayName || st.name || '';
      const name = String(st.name || '');
      const dispName = st.shortDisplayName || st.displayName || abbr;
      const val = st.displayValue || st.perGameDisplayValue || st.value;

      if (st.perGameRank && Number(st.perGameRank) > 0) {
        recordRank(abbr, dispName, st.perGameDisplayValue || val, st.perGameRank, st.perGameRankDisplayValue);
      }
      if (st.rank && Number(st.rank) > 0) {
        let mappedAbbr = abbr;
        if (/avgPoints|pointsPerGame/i.test(name)) mappedAbbr = 'PTS';
        else if (/avgRebounds|reboundsPerGame/i.test(name)) mappedAbbr = 'REB';
        else if (/avgAssists|assistsPerGame/i.test(name)) mappedAbbr = 'AST';
        else if (/avgSteals|stealsPerGame/i.test(name)) mappedAbbr = 'STL';
        else if (/avgBlocks|blocksPerGame/i.test(name)) mappedAbbr = 'BLK';
        else if (/avgMinutes|minutesPerGame/i.test(name)) mappedAbbr = 'MIN';
        else if (/avgTurnovers|turnoversPerGame/i.test(name)) mappedAbbr = 'TO';
        else if (/fieldGoalPct/i.test(name)) mappedAbbr = 'FG%';
        else if (/threePointFieldGoalPct|threePointPct/i.test(name)) mappedAbbr = '3P%';
        else if (/freeThrowPct/i.test(name)) mappedAbbr = 'FT%';

        recordRank(mappedAbbr, dispName, val, st.rank, st.rankDisplayValue);
        if (mappedAbbr !== abbr) {
          recordRank(abbr, dispName, val, st.rank, st.rankDisplayValue);
        }
      }
    }
  }

  const summaryStats = (bioAthleteJson && bioAthleteJson.statsSummary && bioAthleteJson.statsSummary.statistics) || [];
  for (const st of summaryStats) {
    const abbr = st.abbreviation || st.shortDisplayName || st.name || '';
    const dispName = st.shortDisplayName || st.displayName || abbr;
    if (st.rank && Number(st.rank) > 0) {
      recordRank(abbr, dispName, st.displayValue, st.rank, st.rankDisplayValue);
    }
  }

  rankedList.sort((a, b) => a.rank - b.rank);
  return { rankMap, rankedList };
}

// Parses every game of the season from ESPN's full /gamelog endpoint (with fallback to overview.gamelog)
function extractFullSeasonGameLog(gamelogJson, ovJson) {
  const overviewGameLog = ovJson && (ovJson.gameLog || ovJson.gamelog);
  const candidates = [gamelogJson, overviewGameLog].filter((value) => value && typeof value === 'object');
  const source = candidates.find((value) => Array.isArray(value.events) && value.events.length)
    || candidates.find((value) => Array.isArray(value.seasonTypes) && value.seasonTypes.length)
    || candidates[0] || {};
  const allGames = [];
  const rawLabels = Array.isArray(source.displayNames) && source.displayNames.length
    ? source.displayNames
    : (Array.isArray(source.labels) ? source.labels : (Array.isArray(source.names) ? source.names : []));

  // Current ESPN Web API can return the game log as a flat events[] array.
  if (Array.isArray(source.events)) {
    const glLabels = rawLabels.map((label) => String(label || ''));
    const dateFor = (value) => {
      if (!value) return { timestamp: 0, date: '' };
      const parsed = new Date(value);
      return Number.isNaN(parsed.getTime())
        ? { timestamp: 0, date: String(value) }
        : { timestamp: parsed.getTime(), date: parsed.toLocaleDateString([], { month: 'short', day: 'numeric' }) };
    };
    for (const event of source.events) {
      if (!event || typeof event !== 'object') continue;
      const date = dateFor(event.date || event.gameDate || (event.competitions && event.competitions[0] && event.competitions[0].date));
      const opponent = event.opponent || event.team || {};
      const opponentName = opponent.abbreviation || opponent.shortDisplayName || opponent.displayName || opponent.name || '';
      const atVs = event.atVs || event.homeAwayLabel || (event.homeAway === 'away' ? 'at' : 'vs');
      const result = String(event.gameResult || event.result || event.resultText || '').trim();
      const stats = (Array.isArray(event.stats) ? event.stats : []).map((value) => value && typeof value === 'object'
        ? String(value.displayValue || value.value || '—') : String(value ?? '—'));
      allGames.push({
        eventId: String(event.id || event.eventId || ''),
        timestamp: date.timestamp,
        phase: String(event.phase || (source.season && (source.season.displayName || source.season.year)) || 'Season'),
        date: date.date,
        matchup: event.matchup || (opponentName ? `${atVs} ${opponentName}` : 'Game'),
        oppLogo: opponent.logo || '',
        winLoss: /^W\b/i.test(result) ? 'W' : (/^L\b/i.test(result) ? 'L' : ''),
        score: String(event.score || event.opponentScore || ''),
        result,
        stats
      });
    }
    allGames.sort((a,b) => (b.timestamp || 0) - (a.timestamp || 0));
    return { glLabels, seasonGames: allGames };
  }

  // Legacy response: seasonTypes[] plus an event-ID keyed metadata object.
  const glLabels = rawLabels;
  const eventsMap = source.events && typeof source.events === 'object' ? source.events : {};
  const seasonTypes = Array.isArray(source.seasonTypes) ? source.seasonTypes : [];
  const seen = new Set();
  for (const seasonType of seasonTypes) {
    const phaseName = seasonType.displayName || seasonType.name || 'Season';
    for (const category of seasonType.categories || []) {
      if (category.type === 'total') continue;
      for (const event of category.events || []) {
        const eventId = String(event.eventId || event.id || '');
        if (!eventId || seen.has(eventId)) continue;
        seen.add(eventId);
        const meta = eventsMap[eventId] || {};
        const opponent = meta.opponent || {};
        const opponentName = opponent.abbreviation || opponent.shortDisplayName || opponent.displayName || '';
        const result = String(meta.gameResult || '');
        const date = meta.gameDate || meta.date;
        const dateObj = date ? new Date(date) : null;
        const validDate = dateObj && !Number.isNaN(dateObj.getTime());
        allGames.push({
          eventId,
          timestamp: validDate ? dateObj.getTime() : 0,
          phase: phaseName,
          date: validDate ? dateObj.toLocaleDateString([], { month: 'short', day: 'numeric' }) : '',
          matchup: opponentName ? `${meta.atVs || 'vs'} ${opponentName}` : 'Game',
          oppLogo: opponent.logo || '',
          winLoss: result === 'W' || result === 'L' ? result : '',
          score: String(meta.score || ''),
          result: String(meta.result || `${result} ${meta.score || ''}`).trim(),
          stats: (event.stats || []).map((value) => value && typeof value === 'object'
            ? String(value.displayValue || value.value || '—') : String(value ?? '—'))
        });
      }
    }
  }
  allGames.sort((a,b) => (b.timestamp || 0) - (a.timestamp || 0));
  return { glLabels, seasonGames: allGames };
}

function normalizePlayerOverview(ovJson, statsJson, coreStatsJson, gamelogJson, athleteBio, athleteMeta) {
  const statsBlock = (ovJson && ovJson.statistics) || {};
  let labels = Array.isArray(statsBlock.labels) ? statsBlock.labels
    : (Array.isArray(statsBlock.names) ? statsBlock.names : []);
  const rawSplits = Array.isArray(statsBlock.splits) ? statsBlock.splits : [];
  let seasonSplits = rawSplits.map((split) => ({
    label: split.displayName || split.abbreviation || split.name || 'Season',
    stats: Array.isArray(split.stats) ? split.stats.map((value) => value && typeof value === 'object'
      ? String(value.displayValue || value.value || '—') : String(value ?? '—')) : []
  })).filter((split) => split.stats.length);

  // Some ESPN overview responses expose direct values rather than split rows.
  const overviewValues = Array.isArray(statsBlock.displayValues) && statsBlock.displayValues.length
    ? statsBlock.displayValues : (Array.isArray(statsBlock.values) ? statsBlock.values : []);
  if (!seasonSplits.length && overviewValues.length) {
    seasonSplits = [{
      label: (ovJson && ovJson.season && (ovJson.season.displayName || ovJson.season.year)) || 'Current Season',
      stats: overviewValues.map((value) => value && typeof value === 'object'
        ? String(value.displayValue || value.value || '—') : String(value ?? '—'))
    }];
  }
  if (!seasonSplits.length && statsJson && Array.isArray(statsJson.categories)) {
    const category = statsJson.categories.find((entry) => entry && Array.isArray(entry.labels)
      && Array.isArray(entry.totals) && entry.totals.length);
    if (category) {
      if (!labels.length) labels = category.labels;
      seasonSplits = [{
        label: (statsJson.season && (statsJson.season.displayName || statsJson.season.year)) || 'Current Season',
        stats: category.totals.map((value) => value && typeof value === 'object'
          ? String(value.displayValue || value.value || '—') : String(value ?? '—'))
      }];
    }
  }

  const careerTables = normalizeCareerHistory(statsJson, coreStatsJson);
  const { rankMap, rankedList } = extractStatRanks(coreStatsJson, athleteBio, ovJson);
  const { glLabels, seasonGames } = extractFullSeasonGameLog(gamelogJson, ovJson);
  const rotowire = (ovJson && ovJson.rotowire && (ovJson.rotowire.headline || ovJson.rotowire.news))
    ? { headline: ovJson.rotowire.headline || ovJson.rotowire.news || '', story: ovJson.rotowire.story || '' } : null;

  return {
    meta: athleteMeta || {}, labels, seasonSplits, statRanks: rankMap,
    rankedCategories: rankedList, careerTables, glLabels, seasonGames,
    recentGames: seasonGames.slice(0, 5), news: rotowire
  };
}

module.exports = {
  normalizeEvent,
  normalizeScoreboard,
  normalizeSummary,
  normalizePbp,
  normalizeRoster,
  normalizeRosterSeasonStats,
  normalizePlayerOverview,
  normalizeTeamDirectory,
  athleteHeadshotCandidates
};
