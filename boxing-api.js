'use strict';

const ESPN_BOXING_SCHEDULE_URL = 'https://www.espn.com/boxing/story/_/id/12508267/boxing-schedule';
const ESPN_BOXING_SCHEDULE_FALLBACK_URL = 'https://www.espn.in/boxing/story/_/id/12508267/boxing-schedule';
const CACHE_TTL_MS = 5 * 60 * 1000;
const cache = { value: null, expiresAt: 0, promise: null };

class BoxingApiError extends Error {
  constructor(message, status = 502, code = 'boxing_espn_error') {
    super(message); this.name = 'BoxingApiError'; this.status = status; this.code = code;
  }
}

function stripHtml(html) {
  return String(html || '')
    // Keep article structure before removing markup. ESPN uses a mix of headings,
    // paragraphs, list items and nested divs for its schedule article.
    .replace(/<script(?![^>]*application\/(?:ld\+)?json)[\s\S]*?<\/script>/gi, '\n')
    .replace(/<style[\s\S]*?<\/style>/gi, '\n')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, '\n')
    .replace(/<(?:br|hr)\b[^>]*\/?>/gi, '\n')
    .replace(/<\/(?:p|li|h[1-6]|article|section|div|tr)\s*>/gi, '\n')
    .replace(/<(?:p|li|h[1-6])\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&').replace(/&quot;|&#34;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'").replace(/&ndash;|&#8211;/gi, '–').replace(/&mdash;|&#8212;/gi, '—')
    .replace(/&ldquo;|&#8220;/gi, '“').replace(/&rdquo;|&#8221;/gi, '”').replace(/&rsquo;|&#8217;/gi, '’')
    .replace(/&#(\d+);/g, (_, n) => { const code = Number(n); return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' '; })
    .replace(/&#x([\da-f]+);/gi, (_, n) => { const code = parseInt(n, 16); return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' '; })
    .replace(/\r/g, '').split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}

const MONTHS = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
  may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9,
  september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12
};

function dateIso(month, day, year = new Date().getFullYear()) {
  const m = MONTHS[String(month || '').toLowerCase().replace(/\.$/, '')] || 0;
  const d = Number(day);
  if (!m || !Number.isInteger(d)) return '';
  return `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function slug(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 180);
}

function parseFightLine(line, event) {
  let raw = String(line || '').replace(/^[*•\-]\s*/, '').trim();
  if (!raw || !/\bvs\.?\b/i.test(raw)) return null;
  const titleFight = /^title fight:/i.test(raw) || /^championship:/i.test(raw);
  raw = raw.replace(/^(?:title fight|championship):\s*/i, '').trim();
  const match = raw.match(/^(.+?)\s+vs\.?\s+(.+?)(?:,\s*(.*))?$/i);
  if (!match) return null;
  const fighterA = match[1].trim();
  const fighterB = match[2].trim();
  let detail = (match[3] || '').trim();
  if (!fighterA || !fighterB) return null;

  const roundsMatch = detail.match(/\b(\d{1,2})\s*(?:rounds?|rds?)\b/i);
  const rounds = roundsMatch ? Number(roundsMatch[1]) : null;
  if (roundsMatch) detail = detail.replace(roundsMatch[0], '').replace(/^,\s*|,\s*$/g, '').trim();

  let title = '';
  const forMatch = detail.match(/\bfor\s+(.+)$/i);
  if (forMatch) {
    title = forMatch[1].trim();
    detail = detail.slice(0, forMatch.index).replace(/,\s*$/g, '').trim();
  }

  const weightClass = detail.replace(/^\(|\)$/g, '').trim();
  const id = `espn-${slug(event.date)}-${slug(fighterA)}-${slug(fighterB)}`;
  return {
    id, eventId: event.id, date: event.date, eventName: event.eventName, venue: event.venue,
    location: event.location, broadcast: event.broadcast, titleFight: titleFight || !!title,
    title, rounds, weightClass, kind: 'professional', state: 'pre',
    fighterA, fighterB,
    away: { id: `${id}-a`, name: fighterA, fullName: fighterA, abbr: fighterA.split(/\s+/).slice(-1)[0].slice(0, 12).toUpperCase(), score: 0 },
    home: { id: `${id}-b`, name: fighterB, fullName: fighterB, abbr: fighterB.split(/\s+/).slice(-1)[0].slice(0, 12).toUpperCase(), score: 0 }
  };
}

function parseSchedule(html) {
  const lines = stripHtml(html).split('\n').map((line) => line.trim()).filter(Boolean);
  const start = lines.findIndex((line) => /^Full schedule:?$/i.test(line));
  const source = start >= 0 ? lines.slice(start + 1) : lines;
  const currentYear = new Date().getFullYear();
  const events = [];
  let current = null;
  let monthContext = '';

  const makeEvent = (month, day, descriptor) => {
    const date = dateIso(month, day, currentYear);
    if (!date) return null;
    let detail = String(descriptor || '').trim().replace(/^[:–—-]+\s*/, '');
    const split = detail.split(/\s+--\s+|\s+—\s+/);
    const inlineFight = split.length > 1 ? split.slice(1).join(' -- ').trim() : '';
    if (split.length > 1) detail = split[0].trim();
    const broadcastMatch = detail.match(/\(([^)]+)\)/);
    const broadcast = broadcastMatch ? broadcastMatch[1].trim() : '';
    const location = detail.replace(/\s*\([^)]*\)\s*/g, '').replace(/\s+-\s+Watch here.*$/i, '').trim();
    const event = {
      id: `espn-${slug(date)}-${slug(location)}`, date,
      eventName: location || 'Boxing Card', venue: location, location, broadcast, fights: []
    };
    events.push(event);
    if (inlineFight) {
      const fight = parseFightLine(inlineFight, event);
      if (fight) event.fights.push(fight);
    }
    return event;
  };

  for (const rawLine of source) {
    const line = rawLine.replace(/^[*•\-]\s*/, '').trim();
    if (!line) continue;

    // ESPN has used both "Nov. 7: London ..." and a month heading followed
    // by "7: London ..." for the same schedule article.
    const fullDate = line.match(/^(January|February|March|April|May|June|July|August|September|October|November|December|Jan\.?|Feb\.?|Mar\.?|Apr\.?|Jun\.?|Jul\.?|Aug\.?|Sep\.?|Sept\.?|Oct\.?|Nov\.?|Dec\.?)\s+(\d{1,2})(?:st|nd|rd|th)?\s*:\s*(.*)$/i);
    if (fullDate) {
      current = makeEvent(fullDate[1], fullDate[2], fullDate[3]);
      continue;
    }

    const monthOnly = line.match(/^(January|February|March|April|May|June|July|August|September|October|November|December)\s*:?$/i);
    if (monthOnly) { monthContext = monthOnly[1]; current = null; continue; }

    const dayOnly = line.match(/^(\d{1,2})(?:st|nd|rd|th)?\s*:\s*(.+)$/i);
    if (dayOnly && monthContext) { current = makeEvent(monthContext, dayOnly[1], dayOnly[2]); continue; }

    if (!current) continue;
    const fight = parseFightLine(line, current);
    if (fight) current.fights.push(fight);
  }

  // Some ESPN page variants expose the schedule as plain text without the
  // "Full schedule" label. The parser above still scans all lines in that case.
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  const upcoming = events.flatMap((event) => event.fights).filter((fight) => {
    const time = Date.parse(`${fight.date}T23:59:59`);
    return Number.isFinite(time) && time >= cutoff;
  }).sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.eventName).localeCompare(String(b.eventName)));

  const upcomingIds = new Set(upcoming.map((fight) => fight.id));
  const upcomingEvents = events.map((event) => ({
    ...event, fights: event.fights.filter((fight) => upcomingIds.has(fight.id))
  })).filter((event) => event.fights.length);
  return {
    ok: true, source: 'ESPN Boxing Schedule', sourceUrl: ESPN_BOXING_SCHEDULE_URL,
    updatedAt: Date.now(), events: upcomingEvents, fights: upcoming
  };
}


const ESPN_BOXING_RANKINGS_URL = 'https://www.espn.com/boxing/story/_/id/21675272/divisional-rankings-best-top-10-fighters-per-division';
const rankingsCache = { value: null, expiresAt: 0, promise: null };

const fighterProfileCache = new Map();
const FIGHTER_PROFILE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const FIGHTER_PROFILE_NEGATIVE_TTL_MS = 12 * 60 * 60 * 1000;
const SPORTSDB_BASE = 'https://www.thesportsdb.com/api/v1/json/123';
let sportsDbQueue = Promise.resolve();
let lastSportsDbRequestAt = 0;

function normalizeFighterName(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
function delay(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
function safeText(value) {
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
}
function firstImage(value) {
  if (typeof value === 'string' && /^https?:\/\//i.test(value)) return value;
  if (Array.isArray(value)) {
    for (const item of value) { const found = firstImage(item); if (found) return found; }
  }
  if (value && typeof value === 'object') {
    for (const key of ['href', 'url', 'default', 'large', 'full', 'src']) {
      const found = firstImage(value[key]);
      if (found) return found;
    }
  }
  return '';
}
function extractBoxingRecord(text) {
  const value = String(text || '');
  const labelled = value.match(/(?:professional\s+)?(?:boxing\s+)?record(?:\s+of|\s+is|\s+stands?\s+at|:)?\s*(\d{1,3})\s*[-–]\s*(\d{1,3})\s*[-–]\s*(\d{1,2})/i);
  if (labelled) return labelled[1] + '-' + labelled[2] + '-' + labelled[3];
  const words = value.match(/\b(\d{1,3})\s+wins?\b[^.]{0,100}?\b(\d{1,3})\s+loss(?:es)?\b[^.]{0,80}?\b(\d{1,2})\s+draws?\b/i);
  return words ? words[1] + '-' + words[2] + '-' + words[3] : '';
}
function calculateAge(dateValue) {
  const date = new Date(dateValue);
  if (!dateValue || !Number.isFinite(date.getTime())) return '';
  const today = new Date();
  let age = today.getFullYear() - date.getFullYear();
  if (today.getMonth() < date.getMonth() || (today.getMonth() === date.getMonth() && today.getDate() < date.getDate())) age -= 1;
  return age >= 0 && age < 100 ? String(age) : '';
}
function isBoxingPlayer(candidate) {
  const sport = safeText(candidate.strSport).toLowerCase();
  const league = safeText(candidate.strLeague).toLowerCase();
  const team = safeText(candidate.strTeam).toLowerCase();
  const position = safeText(candidate.strPosition).toLowerCase();
  return sport.includes('fighting') || sport.includes('boxing') ||
    league.includes('boxing') || team.includes('boxing') ||
    position === 'boxer' || position.includes('professional boxer');
}
function exactSportsDbMatch(candidate, key) {
  const names = [candidate.strPlayer, candidate.strPlayerAlternate, candidate.strPlayer2]
    .map(normalizeFighterName).filter(Boolean);
  return names.includes(key) && isBoxingPlayer(candidate);
}
async function fetchSportsDbFighterProfile(name) {
  const key = normalizeFighterName(name);
  if (!key) return null;
  const cached = fighterProfileCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const run = sportsDbQueue.then(async () => {
    const wait = Math.max(0, 2100 - (Date.now() - lastSportsDbRequestAt));
    if (wait) await delay(wait);
    lastSportsDbRequestAt = Date.now();
    const url = SPORTSDB_BASE + '/searchplayers.php?p=' + encodeURIComponent(name);
    const response = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'ScoresAndStreams/2.1 (boxing profile lookup)' },
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error('TheSportsDB player search returned HTTP ' + response.status);
    const payload = await response.json();
    const players = Array.isArray(payload?.player) ? payload.player : (Array.isArray(payload?.players) ? payload.players : []);
    const candidate = players.find((item) => exactSportsDbMatch(item, key));
    if (!candidate) return null;
    const description = safeText(candidate.strDescriptionEN || candidate.strDescription);
    const birthDate = safeText(candidate.dateBorn);
    const id = safeText(candidate.idPlayer);
    return {
      id,
      name: safeText(candidate.strPlayer) || name,
      headshot: firstImage(candidate.strCutout) || firstImage(candidate.strThumb) || firstImage(candidate.strRender),
      record: extractBoxingRecord(description),
      nationality: safeText(candidate.strNationality),
      dateOfBirth: birthDate,
      age: calculateAge(birthDate),
      height: safeText(candidate.strHeight),
      weight: safeText(candidate.strWeight),
      reach: safeText(candidate.strReach),
      stance: safeText(candidate.strSide),
      division: safeText(candidate.strTeam) || safeText(candidate.strLeague),
      stats: {},
      description,
      profileUrl: id ? 'https://www.thesportsdb.com/player/' + encodeURIComponent(id) + '-' + String(candidate.strPlayer || name).toLowerCase().replace(/[^a-z0-9]+/g, '-') : '',
      imageSource: candidate.strCutout || candidate.strThumb ? 'TheSportsDB' : '',
      source: 'TheSportsDB',
      unavailable: false
    };
  });
  sportsDbQueue = run.catch(() => null);
  let value = null;
  try { value = await run; }
  catch (error) { console.warn('[boxing] TheSportsDB profile lookup failed for', name, error.message); }
  fighterProfileCache.set(key, {
    value,
    expiresAt: Date.now() + (value ? FIGHTER_PROFILE_TTL_MS : FIGHTER_PROFILE_NEGATIVE_TTL_MS)
  });
  return value;
}
async function fetchWikipediaFighterProfiles(names) {
  const profiles = {};
  const chunks = [];
  for (let i = 0; i < names.length; i += 40) chunks.push(names.slice(i, i + 40));
  for (const chunk of chunks) {
    const params = new URLSearchParams({
      action: 'query',
      format: 'json',
      formatversion: '2',
      prop: 'pageimages|extracts',
      piprop: 'thumbnail',
      pithumbsize: '420',
      exintro: '1',
      explaintext: '1',
      redirects: '1',
      titles: chunk.join('|'),
      origin: '*'
    });
    try {
      const response = await fetch('https://en.wikipedia.org/w/api.php?' + params.toString(), {
        headers: { Accept: 'application/json', 'User-Agent': 'ScoresAndStreams/2.1 (boxing profile lookup)' },
        signal: AbortSignal.timeout(12000)
      });
      if (!response.ok) continue;
      const payload = await response.json();
      const pages = Array.isArray(payload?.query?.pages) ? payload.query.pages :
        Object.values(payload?.query?.pages || {});
      for (const page of pages) {
        if (!page || page.missing || !page.title) continue;
        const key = normalizeFighterName(page.title);
        const requestedName = chunk.find((candidate) => normalizeFighterName(candidate) === key);
        if (!requestedName) continue;
        const description = safeText(page.extract);
        if (!/\bbox(?:er|ing)\b/i.test(description)) continue;
        profiles[normalizeFighterName(requestedName)] = {
          id: String(page.pageid || ''),
          name: page.title,
          headshot: firstImage(page.thumbnail?.source),
          record: extractBoxingRecord(description),
          nationality: '',
          dateOfBirth: '',
          age: '',
          height: '',
          weight: '',
          reach: '',
          stance: '',
          division: '',
          stats: {},
          description,
          profileUrl: page.content_urls?.desktop?.page || 'https://en.wikipedia.org/wiki/' + encodeURIComponent(page.title.replace(/ /g, '_')),
          imageSource: page.thumbnail?.source ? 'Wikipedia' : '',
          source: 'Wikipedia',
          unavailable: false
        };
      }
    } catch (error) {
      console.warn('[boxing] Wikipedia profile batch failed:', error.message);
    }
  }
  return profiles;
}
const BOXER_PROFILE_OVERRIDES = {
  'abraham perez': {
    id: 'salita-abraham-perez',
    name: 'Abraham Pérez',
    headshot: 'https://gpqnothlvhcijpufvyhi.supabase.co/storage/v1/object/public/public-media/2026-09/abraham-perez-a92e6f2c.png',
    record: '15-0-0 (7 KOs)',
    nationality: '',
    dateOfBirth: '',
    age: '27',
    height: '5 ft 4 in (163 cm)',
    weight: '112 lb',
    reach: '5 ft 7 in (170 cm)',
    stance: 'Orthodox',
    division: 'Flyweight',
    stats: { wins: 15, losses: 0, draws: 0, knockouts: 7 },
    description: 'WBA Interim Flyweight Champion. Official record and tale-of-the-tape data supplied by Salita Promotions.',
    profileUrl: 'https://www.salitapromotions.com/boxers/abraham-perez',
    imageSource: 'Salita Promotions',
    source: 'Salita Promotions',
    unavailable: false
  },
  'yankiel rivera': {
    id: 'wba-yankiel-rivera-17132',
    name: 'Yankiel Rivera Figueroa',
    headshot: 'https://wbaboxing.com/photos/boxers/yankiel-riverafigueroa.jpg',
    record: '7-0-1',
    nationality: 'Puerto Rico',
    dateOfBirth: '2005-11-29',
    age: '20',
    height: '5 ft 3 in',
    weight: '',
    reach: '',
    stance: '',
    division: 'Flyweight',
    stats: { wins: 7, losses: 0, draws: 1, knockoutRate: '38%' },
    description: 'Known as “El Doctorcito”. Official boxer profile and record supplied by the World Boxing Association.',
    profileUrl: 'https://www.wbaboxing.com/wba-boxer-profile?id=17132',
    imageSource: 'World Boxing Association',
    source: 'World Boxing Association',
    unavailable: false
  },
  'yankiel rivera figueroa': {
    id: 'wba-yankiel-rivera-17132',
    name: 'Yankiel Rivera Figueroa',
    headshot: 'https://wbaboxing.com/photos/boxers/yankiel-riverafigueroa.jpg',
    record: '7-0-1',
    nationality: 'Puerto Rico',
    dateOfBirth: '2005-11-29',
    age: '20',
    height: '5 ft 3 in',
    division: 'Flyweight',
    stats: { wins: 7, losses: 0, draws: 1, knockoutRate: '38%' },
    description: 'Known as “El Doctorcito”. Official boxer profile and record supplied by the World Boxing Association.',
    profileUrl: 'https://www.wbaboxing.com/wba-boxer-profile?id=17132',
    imageSource: 'World Boxing Association',
    source: 'World Boxing Association',
    unavailable: false
  }
};

async function getFighterProfiles(names = []) {
  const unique = [...new Map((Array.isArray(names) ? names : [])
    .map((name) => [normalizeFighterName(name), String(name || '').trim()])
    .filter(([key, name]) => key && name)).values()];
  const profiles = {};
  if (!unique.length) return { ok: true, source: 'TheSportsDB + Wikipedia + fight-card data', updatedAt: Date.now(), profiles };

  const wikiProfiles = await fetchWikipediaFighterProfiles(unique);
  Object.assign(profiles, wikiProfiles);

  // Curated official profiles take precedence for fighters whose promoter or
  // sanctioning body publishes a confirmed portrait and tale-of-the-tape.
  for (const name of unique) {
    const key = normalizeFighterName(name);
    const official = BOXER_PROFILE_OVERRIDES[key];
    if (!official) continue;
    profiles[key] = { ...official };
    fighterProfileCache.set(key, { value: profiles[key], expiresAt: Date.now() + FIGHTER_PROFILE_TTL_MS });
  }

  // Resolve TheSportsDB only for the featured bout. Other fighters resolve
  // from verified Wikipedia matches or through a targeted lookup when opened.
  for (const name of unique.slice(0, 2)) {
    const key = normalizeFighterName(name);
    if (profiles[key]?.source && profiles[key].source !== 'Wikipedia') continue;
    const cached = fighterProfileCache.get(key);
    let sportsDbProfile = cached && cached.expiresAt > Date.now() ? cached.value : undefined;
    if (sportsDbProfile === undefined) sportsDbProfile = await fetchSportsDbFighterProfile(name);
    const wiki = wikiProfiles[key] || null;
    if (sportsDbProfile) {
      profiles[key] = {
        ...wiki,
        ...sportsDbProfile,
        headshot: sportsDbProfile.headshot || wiki?.headshot || '',
        description: sportsDbProfile.description || wiki?.description || '',
        profileUrl: sportsDbProfile.profileUrl || wiki?.profileUrl || '',
        imageSource: sportsDbProfile.imageSource || wiki?.imageSource || '',
        source: sportsDbProfile.headshot ? 'TheSportsDB' : (wiki ? 'TheSportsDB + Wikipedia' : 'TheSportsDB')
      };
      fighterProfileCache.set(key, { value: profiles[key], expiresAt: Date.now() + FIGHTER_PROFILE_TTL_MS });
    } else if (wiki) {
      profiles[key] = wiki;
      fighterProfileCache.set(key, { value: wiki, expiresAt: Date.now() + FIGHTER_PROFILE_TTL_MS });
    } else {
      const empty = { id: '', name, headshot: '', record: '', description: '', profileUrl: '', source: 'Fight schedule data', unavailable: true };
      profiles[key] = empty;
      fighterProfileCache.set(key, { value: empty, expiresAt: Date.now() + FIGHTER_PROFILE_NEGATIVE_TTL_MS });
    }
  }

  for (const name of unique.slice(10)) {
    const key = normalizeFighterName(name);
    // Keep unmatched names unresolved so the detail view can request a targeted
    // TheSportsDB lookup when a user opens that specific bout.
    if (profiles[key]) {
      fighterProfileCache.set(key, { value: profiles[key], expiresAt: Date.now() + FIGHTER_PROFILE_TTL_MS });
    }
  }
  return { ok: true, source: 'TheSportsDB + Wikipedia + fight-card data', updatedAt: Date.now(), profiles };
}

function parseDivisionalRankings(html) {
  const lines = stripHtml(html).split('\n').map((line) => line.trim()).filter(Boolean);
  const divisions = [];
  let current = null;
  let fighter = null;
  const headingAliases = [
    ['HEAVYWEIGHT', /^HEAVYWEIGHT/i],
    ['CRUISERWEIGHT', /^CRUISERWEIGHT/i],
    ['BRIDGERWEIGHT', /^BRIDGERWEIGHT/i],
    ['LIGHT HEAVYWEIGHT', /^LIGHT[- ]HEAVYWEIGHT/i],
    ['SUPER MIDDLEWEIGHT', /^SUPER MIDDLEWEIGHT/i],
    ['MIDDLEWEIGHT', /^MIDDLEWEIGHT/i],
    ['JUNIOR MIDDLEWEIGHT', /^JUNIOR MIDDLEWEIGHT|^SUPER WELTERWEIGHT/i],
    ['WELTERWEIGHT', /^WELTERWEIGHT/i],
    ['JUNIOR WELTERWEIGHT', /^JUNIOR WELTERWEIGHT|^SUPER LIGHT WELTERWEIGHT/i],
    ['LIGHTWEIGHT', /^LIGHTWEIGHT/i],
    ['JUNIOR LIGHTWEIGHT', /^JUNIOR LIGHTWEIGHT|^SUPER FEATHERWEIGHT/i],
    ['FEATHERWEIGHT', /^FEATHERWEIGHT/i],
    ['JUNIOR FEATHERWEIGHT', /^JUNIOR FEATHERWEIGHT|^SUPER BANTAMWEIGHT/i],
    ['BANTAMWEIGHT', /^BANTAMWEIGHT/i],
    ['JUNIOR BANTAMWEIGHT', /^JUNIOR BANTAMWEIGHT|^SUPER FLYWEIGHT/i],
    ['FLYWEIGHT', /^FLYWEIGHT/i],
    ['JUNIOR FLYWEIGHT', /^JUNIOR FLYWEIGHT|^LIGHT FLYWEIGHT/i],
    ['STRAWWEIGHT', /^(?:STRAWWEIGHT|MINIMUMWEIGHT)/i]
  ];
  const isNoise = (line) => /^(?:ESPN|Editor's Picks|Related|For a list of|Click here|Read more|Share|Close|Image|play|[0-9]+:[0-9]{2}|THE PANEL:|Note:)/i.test(line);

  for (const line of lines) {
    const heading = headingAliases.find(([, pattern]) => pattern.test(line));
    const isSectionHeading = heading && line.length < 90 && !/^\d+\./.test(line);
    if (isSectionHeading) {
      current = { name: heading[0], label: line.replace(/\s+/g, ' ').trim(), fighters: [] };
      divisions.push(current);
      fighter = null;
      continue;
    }

    const rankMatch = line.match(/^(?:#\s*)?(\d{1,2})[.)]\s+(.+)$/);
    if (rankMatch && current) {
      const rank = Number(rankMatch[1]);
      if (rank < 1 || rank > 15) { fighter = null; continue; }
      const rawName = rankMatch[2].replace(/\s+(?:Image|PHOTO)$/i, '').trim();
      const name = rawName.replace(/,\s*(?:(?:WBC|WBA|IBF|WBO)\s*,?\s*)+(?:champion|titleholder|champ).*$/i, '').trim();
      fighter = {
        rank,
        name,
        title: /\b(?:champion|titleholder|champ)\b/i.test(rawName) ? rawName : '',
        record: '',
        lastFight: '',
        nextFight: '',
        previousRank: ''
      };
      current.fighters.push(fighter);
      continue;
    }
    if (!current || !fighter || isNoise(line)) continue;
    let match = line.match(/^Record:\s*(.+)$/i);
    if (match) { fighter.record = match[1].trim(); continue; }
    match = line.match(/^Last:\s*(.+)$/i);
    if (match) { fighter.lastFight = match[1].trim(); continue; }
    match = line.match(/^Next:\s*(.+)$/i);
    if (match) { fighter.nextFight = match[1].trim(); continue; }
    match = line.match(/^Previous ranking:\s*(.+)$/i);
    if (match) { fighter.previousRank = match[1].trim(); continue; }
    if (/^Note:/i.test(line) || /^For a list of the current champions/i.test(line)) fighter = null;
  }

  return {
    ok: true,
    source: 'ESPN Boxing Divisional Rankings',
    sourceUrl: ESPN_BOXING_RANKINGS_URL,
    updatedAt: Date.now(),
    divisions: divisions.filter((division) => division.fighters.length)
  };
}
async function fetchRankingsPage(url) {
  const response = await fetch(url, {
    headers: {
      Accept: 'text/html,application/xhtml+xml',
      'User-Agent': 'Mozilla/5.0 (compatible; ScoresAndStreams/2.1; +https://scores-and-streams.onrender.com/)'
    },
    signal: AbortSignal.timeout(20000)
  });
  if (!response.ok) throw new BoxingApiError(`ESPN boxing rankings returned HTTP ${response.status}.`, response.status, 'espn_rankings_http_error');
  const html = await response.text();
  if (!html || /enable JavaScript|verify that you're not a robot|access denied/i.test(html)) {
    throw new BoxingApiError('ESPN returned a verification page instead of the boxing rankings.', 503, 'espn_rankings_blocked');
  }
  const result = parseDivisionalRankings(html);
  if (!result.divisions.length) throw new BoxingApiError('ESPN rankings page loaded, but no divisional rankings could be parsed.', 502, 'empty_rankings');
  return result;
}

async function getRankings(forceRefresh = false) {
  if (!forceRefresh && rankingsCache.value && rankingsCache.expiresAt > Date.now()) return rankingsCache.value;
  if (rankingsCache.promise) return rankingsCache.promise;
  rankingsCache.promise = (async () => {
    let lastError = null;
    const urls = [
      ESPN_BOXING_RANKINGS_URL,
      'https://www.espn.in/boxing/story/_/id/21675272/divisional-rankings-best-top-10-fighters-per-division'
    ];
    for (const url of urls) {
      try {
        const value = await fetchRankingsPage(url);
        rankingsCache.value = value;
        rankingsCache.expiresAt = Date.now() + 30 * 60 * 1000;
        return value;
      } catch (error) { lastError = error; }
    }
    throw lastError || new BoxingApiError('Could not load ESPN divisional boxing rankings.');
  })();
  try { return await rankingsCache.promise; }
  finally { rankingsCache.promise = null; }
}

async function fetchSchedulePage(url) {
  const response = await fetch(url, {
    headers: {
      Accept: 'text/html,application/xhtml+xml',
      'User-Agent': 'Mozilla/5.0 (compatible; ScoresAndStreams/2.1; +https://scores-and-streams.onrender.com/)'
    },
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new BoxingApiError(`ESPN boxing schedule returned HTTP ${response.status}.`, response.status, 'espn_http_error');
  const html = await response.text();
  if (!html || /enable JavaScript|verify that you're not a robot|access denied/i.test(html)) {
    throw new BoxingApiError('ESPN returned a verification page instead of the boxing schedule.', 503, 'espn_blocked');
  }
  return parseSchedule(html);
}

async function getSchedule(forceRefresh = false) {
  if (!forceRefresh && cache.value && cache.expiresAt > Date.now()) return cache.value;
  if (cache.promise) return cache.promise;
  cache.promise = (async () => {
    let lastError = null;
    for (const url of [ESPN_BOXING_SCHEDULE_URL, ESPN_BOXING_SCHEDULE_FALLBACK_URL]) {
      try {
        const value = await fetchSchedulePage(url);
        if (value.fights.length >= 1) { cache.value = value; cache.expiresAt = Date.now() + CACHE_TTL_MS; return value; }
        lastError = new BoxingApiError('ESPN returned no upcoming boxing fights.', 502, 'empty_schedule');
      } catch (error) { lastError = error; }
    }
    throw lastError || new BoxingApiError('Could not load the ESPN boxing schedule.');
  })();
  try { return await cache.promise; } finally { cache.promise = null; }
}

async function getDashboard(forceRefresh = false) {
  const schedule = await getSchedule(forceRefresh);
  return { ok: true, configured: true, provider: 'ESPN', source: schedule.source, sourceUrl: schedule.sourceUrl, updatedAt: schedule.updatedAt, upcoming: { data: schedule.fights, meta: { events: schedule.events.length } }, events: schedule.events };
}

async function getUpcoming(days = 30, forceRefresh = false) {
  const schedule = await getSchedule(forceRefresh);
  const horizon = Date.now() + Math.min(180, Math.max(1, Number(days) || 30)) * 24 * 60 * 60 * 1000;
  const data = schedule.fights.filter((fight) => Date.parse(`${fight.date}T23:59:59`) <= horizon);
  return { ok: true, data, meta: { events: schedule.events.length, source: 'ESPN' } };
}

async function getStatus() {
  return { ok: true, configured: true, provider: 'ESPN', sourceUrl: ESPN_BOXING_SCHEDULE_URL, cached: !!cache.value && cache.expiresAt > Date.now(), updatedAt: cache.value?.updatedAt || null };
}
function clearCache() { cache.value = null; cache.expiresAt = 0; fighterProfileCache.clear(); rankingsCache.value = null; rankingsCache.expiresAt = 0; }

module.exports = { BoxingApiError, isConfigured: () => true, getDashboard, getUpcoming, getStatus, clearCache, parseSchedule, getRankings, parseDivisionalRankings, getFighterProfiles };
