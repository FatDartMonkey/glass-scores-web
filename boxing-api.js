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



const BOXLIVE_SCHEDULE_URL = 'https://box.live/upcoming-fights-schedule/';
const BOXLIVE_BASE_URL = 'https://box.live';
const BOXLIVE_CACHE_TTL_MS = 15 * 60 * 1000;
const boxLiveCache = { value: null, expiresAt: 0, promise: null };
const boxLivePageCache = new Map();

function boxLiveCanonicalTimeZone(value) {
  return String(value || '').trim().split('/').map(part =>
    part.split('_').map(word => word ? word[0].toUpperCase() + word.slice(1).toLowerCase() : '').join('_')
  ).join('/');
}

function boxLiveLocalTimeToIso(dateValue, timeValue, zoneValue) {
  const date = String(dateValue || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const clock = String(timeValue || '').match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i);
  if (!date || !clock || !zoneValue) return '';
  const zone = boxLiveCanonicalTimeZone(zoneValue);
  let hour = Number(clock[1]) % 12;
  if (/p/i.test(clock[3])) hour += 12;
  const minute = Number(clock[2] || 0);
  const target = Date.UTC(Number(date[1]), Number(date[2]) - 1, Number(date[3]), hour, minute);
  let guess = target;
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    });
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const parts = Object.fromEntries(formatter.formatToParts(new Date(guess)).map(part => [part.type, part.value]));
      const represented = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day),
        Number(parts.hour), Number(parts.minute), Number(parts.second));
      guess = target - (represented - guess);
    }
    return new Date(guess).toISOString();
  } catch (_) {
    return '';
  }
}

function boxLiveText(html) {
  return stripHtml(String(html || '')
    .replace(/<script(?![^>]*application\/(?:ld\+)?json)[\s\S]*?<\/script>/gi, '\n')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<[^>]*class=["'][^"']*(?:icon|social|share)[^"']*["'][^>]*>[\s\S]*?<\/[^>]+>/gi, ' '));
}

function boxLiveScheduleLinks(html) {
  const links = [];
  const seen = new Set();
  const anchorPattern = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = anchorPattern.exec(String(html || '')))) {
    const href = match[1].match(/\bhref\s*=\s*(["'])(.*?)\1/i)?.[2] || '';
    if (!href) continue;
    let url;
    try { url = new URL(href.replace(/&amp;/g, '&'), BOXLIVE_BASE_URL); } catch (_) { continue; }
    if (url.hostname !== 'box.live' || !/^\/fights\/[^/]+\/?$/i.test(url.pathname)) continue;
    url.search = '';
    url.hash = '';
    const normalizedUrl = url.toString();
    if (seen.has(normalizedUrl)) continue;
    seen.add(normalizedUrl);
    links.push({
      url: normalizedUrl,
      slug: decodeURIComponent(url.pathname.split('/').filter(Boolean).pop() || '').toLowerCase(),
      text: stripHtml(match[2]).toLowerCase()
    });
  }
  return links;
}

function boxLiveNameMatchesFight(name, text) {
  const tokens = normalizeFighterName(name).split(' ').filter(token => token.length > 1);
  if (!tokens.length) return false;
  const target = normalizeFighterName(text).split(' ');
  // Box.Live fight URLs commonly use surnames only (for example,
  // /fights/reda-vs-wyllie/). Match both surnames to avoid loose matches.
  return target.includes(tokens[tokens.length - 1]);
}

function boxLiveLinkMatchesFight(link, fight) {
  const haystack = link.slug + ' ' + link.text;
  const first = fight.fighterA || fight.away?.name || fight.away?.fullName;
  const second = fight.fighterB || fight.home?.name || fight.home?.fullName;
  return boxLiveNameMatchesFight(first, haystack) && boxLiveNameMatchesFight(second, haystack);
}

function boxLiveSlugForFight(fight) {
  const lastName = value => {
    const tokens = normalizeFighterName(value).split(' ').filter(Boolean);
    return slug(tokens[tokens.length - 1] || '');
  };
  const a = lastName(fight.fighterA || fight.away?.name || fight.away?.fullName);
  const b = lastName(fight.fighterB || fight.home?.name || fight.home?.fullName);
  if (!a || !b || a === b) return '';
  return BOXLIVE_BASE_URL + '/fights/' + a + '-vs-' + b + '/';
}

function boxLiveReadField(lines, pattern, lookAhead = 2) {
  const index = lines.findIndex(line => pattern.test(line));
  if (index < 0) return '';
  const first = lines[index].replace(pattern, '').replace(/^[:\s–—-]+/, '').trim();
  const next = lines.slice(index + 1, index + 1 + lookAhead).join(' ').trim();
  return [first, next].filter(Boolean).join(' ').slice(0, 220);
}

function parseBoxLiveFightPage(html, fallbackDate = '') {
  const lines = boxLiveText(html).split('\n').map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const fullText = lines.join('\n');
  const dateLine = lines.find(line => parseScheduleDateLine(line)) || '';
  const pageDate = parseScheduleDateLine(dateLine) || fallbackDate;
  const ringwalkText = boxLiveReadField(lines, /\bestimated\s+ring\s*walks?\s*:?\s*/i, 3);
  const broadcastText = boxLiveReadField(lines, /\bbroadcast\s+start\s*time\s*:?\s*/i, 3);
  const eventStartText = boxLiveReadField(lines, /\b(?:estimated\s+)?event\s+start\s*time\s*:?\s*/i, 3);
  const venueText = boxLiveReadField(lines, /\b(?:venue|location)\s*:?\s*/i, 2);
  const timePattern = /(?:\b(?:MON|TUE|WED|THU|FRI|SAT|SUN)\b[,.]?\s*)?(\d{1,2})(?::(\d{2}))?\s*(AM|PM)\s*\(?\s*([A-Z][A-Z_]+\/[A-Z][A-Z_]+)\s*\)?/i;
  const ringMatch = ringwalkText.match(timePattern);
  const eventMatch = eventStartText.match(timePattern);
  const makeTime = match => match
    ? { label: match[1] + ':' + String(match[2] || '00').padStart(2, '0') + ' ' + match[3].toUpperCase() + ' (' + match[4] + ')',
        iso: boxLiveLocalTimeToIso(pageDate, match[1] + ':' + (match[2] || '00') + ' ' + match[3], match[4]) }
    : { label: '', iso: '' };
  const ringTime = makeTime(ringMatch);
  const eventTime = makeTime(eventMatch);
  const heading = lines.slice(0, 8).find(line => /\bvs\.?\b/i.test(line)) || '';
  const contest = fullText.match(/\b(\d{1,2})\s*[- ]?round\s+contest\s*@\s*([a-z][a-z -]{2,45})/i);
  const titleLine = lines.find(line => /\b(?:WBA|WBC|IBF|WBO|IBO|WBF|interim|unified|world)\b.{0,90}\b(?:title|championship)\b/i.test(line)) || '';
  const titleText = !!titleLine || /(?:world|interim|unified|ibf|wbc|wba|wbo|ibo)\s+(?:title|championship)|title\s+(?:fight|contest)|championship\s+(?:fight|contest)/i.test(fullText);
  const inferredVenue = lines.slice(0, 35).find(line =>
    /\b(?:arena|stadium|centre|center|theatre|theater|hall|casino|auditorium)\b/i.test(line) &&
    !/fight menu|the tape|full card|champions|rankings/i.test(line)
  ) || '';
  return {
    date: pageDate, heading,
    ringWalkTimeUtc: ringTime.iso, ringWalkTimeLabel: ringTime.label,
    eventStartTimeUtc: eventTime.iso, eventStartTimeLabel: eventTime.label,
    broadcastStartTimeLabel: broadcastText, venue: venueText || inferredVenue,
    rounds: contest ? Number(contest[1]) : null,
    weightClass: contest ? contest[2].trim() : '',
    title: titleLine, titleFight: titleText, source: 'Box.Live', sourceUrl: ''
  };
}

async function fetchBoxLiveHtml(url, timeout = 4500) {
  const response = await fetch(url, {
    headers: {
      Accept: 'text/html,application/xhtml+xml',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126 Safari/537.36',
      Referer: BOXLIVE_BASE_URL + '/'
    },
    signal: AbortSignal.timeout(timeout)
  });
  if (!response.ok) throw new BoxingApiError('Box.Live returned HTTP ' + response.status + '.', response.status, 'boxlive_http_error');
  const html = await response.text();
  if (!html || /access denied|captcha|verify you are human|cloudflare ray id/i.test(html)) {
    throw new BoxingApiError('Box.Live did not return a readable fight page.', 503, 'boxlive_blocked');
  }
  return html;
}

async function fetchBoxLivePageDetails(url, fallbackDate = '') {
  const cached = boxLivePageCache.get(url);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const html = await fetchBoxLiveHtml(url);
  const detail = parseBoxLiveFightPage(html, fallbackDate);
  if (!detail.ringWalkTimeUtc && !detail.eventStartTimeUtc && !detail.broadcastStartTimeLabel && !detail.titleFight) return null;
  detail.sourceUrl = url;
  boxLivePageCache.set(url, { value: detail, expiresAt: Date.now() + BOXLIVE_CACHE_TTL_MS });
  while (boxLivePageCache.size > 120) boxLivePageCache.delete(boxLivePageCache.keys().next().value);
  return detail;
}

async function fetchBoxLiveSchedule(fights, forceRefresh = false) {
  if (!forceRefresh && boxLiveCache.value && boxLiveCache.expiresAt > Date.now()) return boxLiveCache.value;
  if (boxLiveCache.promise) return boxLiveCache.promise;
  boxLiveCache.promise = (async () => {
    let links = [];
    try {
      const scheduleHtml = await fetchBoxLiveHtml(BOXLIVE_SCHEDULE_URL, 5500);
      links = boxLiveScheduleLinks(scheduleHtml);
    } catch (scheduleError) {
      // The schedule index may block automated requests while individual fight
      // detail URLs remain readable. Still try direct surname-based details.
      console.warn('[boxing] Box.Live schedule index unavailable; trying individual fight pages:', scheduleError.message);
    }
    const candidates = [];
    for (const fight of fights.slice().sort((a, b) => String(a.date).localeCompare(String(b.date))).slice(0, 48)) {
      const link = links.find(item => boxLiveLinkMatchesFight(item, fight));
      const url = link?.url || boxLiveSlugForFight(fight);
      if (url) candidates.push({ fight, url });
    }
    const unique = [...new Map(candidates.map(item => [item.url, item])).values()].slice(0, 18);
    const details = [];
    let cursor = 0;
    const workers = Array.from({ length: Math.min(6, unique.length) }, async () => {
      while (cursor < unique.length) {
        const item = unique[cursor++];
        try {
          const detail = await fetchBoxLivePageDetails(item.url, item.fight.date);
          if (detail) details.push({ ...detail, fighterA: item.fight.fighterA || item.fight.away?.name, fighterB: item.fight.fighterB || item.fight.home?.name });
        } catch (error) {
          if (!['boxlive_http_error', 'boxlive_blocked'].includes(error.code)) {
            console.warn('[boxing] Box.Live detail lookup failed:', error.message);
          }
        }
      }
    });
    await Promise.all(workers);
    boxLiveCache.value = details;
    boxLiveCache.expiresAt = Date.now() + BOXLIVE_CACHE_TTL_MS;
    return details;
  })();
  try { return await boxLiveCache.promise; }
  finally { boxLiveCache.promise = null; }
}

function mergeBoxLiveSchedule(schedule, details) {
  if (!schedule || !Array.isArray(schedule.fights) || !Array.isArray(details) || !details.length) return schedule;
  const enrichedFights = schedule.fights.map(fight => {
    const match = details.find(candidate => {
      if (candidate.date && fight.date && candidate.date !== fight.date) return false;
      const a = fight.fighterA || fight.away?.name || fight.away?.fullName;
      const b = fight.fighterB || fight.home?.name || fight.home?.fullName;
      return (fightNewsNamesMatch(a, candidate.fighterA) && fightNewsNamesMatch(b, candidate.fighterB)) ||
        (fightNewsNamesMatch(a, candidate.fighterB) && fightNewsNamesMatch(b, candidate.fighterA));
    });
    if (!match) return fight;
    return {
      ...fight,
      titleFight: !!(fight.titleFight || fight.title || match.titleFight),
      title: fight.title || match.title || '',
      rounds: fight.rounds || match.rounds || null,
      weightClass: fight.weightClass || match.weightClass || '',
      ringWalkTime: match.ringWalkTimeUtc || fight.ringWalkTime || '',
      ringWalkTimeLabel: match.ringWalkTimeLabel || fight.ringWalkTimeLabel || '',
      mainEventTime: match.eventStartTimeUtc || fight.mainEventTime || '',
      mainEventTimeLabel: match.eventStartTimeLabel || fight.mainEventTimeLabel || '',
      startTime: match.ringWalkTimeUtc || match.eventStartTimeUtc || fight.startTime || '',
      startTimeLabel: match.ringWalkTimeLabel || match.eventStartTimeLabel || fight.startTimeLabel || '',
      startTimeType: match.ringWalkTimeUtc ? 'ring_walks' :
        (match.eventStartTimeUtc ? 'event_start' : fight.startTimeType || ''),
      broadcastStartTimeLabel: match.broadcastStartTimeLabel || fight.broadcastStartTimeLabel || '',
      venue: match.venue || fight.venue || fight.location || '',
      scheduleTimeSource: 'Box.Live',
      scheduleSourceUrl: match.sourceUrl || ''
    };
  });
  return { ...schedule, fights: enrichedFights, timeSource: 'Box.Live' };
}



/*
 * The Odds API is used exclusively through its no-odds Events endpoint.
 * Do not call /odds, /events/{id}/odds, or import bookmaker/market fields.
 * GET /v4/sports/{sport}/events returns event names + commence_time only
 * and does not consume The Odds API usage quota.
 */
const THE_ODDS_API_SPORT_KEY = 'boxing_boxing';
const THE_ODDS_API_EVENTS_URL = 'https://api.the-odds-api.com/v4/sports/' +
  THE_ODDS_API_SPORT_KEY + '/events';
const THE_ODDS_API_CACHE_TTL_MS = 10 * 60 * 1000;
const theOddsApiBoxingCache = { value: null, expiresAt: 0, promise: null };

function theOddsApiKey() {
  return String(process.env.THE_ODDS_API_KEY || process.env.ODDS_API_KEY || '').trim();
}

function theOddsApiEventTimeIsValid(value) {
  const raw = String(value || '').trim();
  if (!raw) return false;
  const timestamp = Date.parse(raw);
  return Number.isFinite(timestamp) && /^\d{4}-\d{2}-\d{2}T/.test(raw);
}

function theOddsApiEventMatchesFight(event, fight) {
  if (!event || !fight) return false;
  const home = String(event.homeTeam || event.home_team || '').trim();
  const away = String(event.awayTeam || event.away_team || '').trim();
  if (!home || !away) return false;

  const fighterA = fight.fighterA || fight.away?.name || fight.away?.fullName;
  const fighterB = fight.fighterB || fight.home?.name || fight.home?.fullName;
  const direct = fightNewsNamesMatch(fighterA, away) && fightNewsNamesMatch(fighterB, home);
  const reversed = fightNewsNamesMatch(fighterA, home) && fightNewsNamesMatch(fighterB, away);
  if (!direct && !reversed) return false;

  // Prevent matching a different rematch or historical listing with the same
  // names. Allow one calendar day either side for timezone/date-line differences.
  if (fight.date) {
    const eventDate = String(event.commenceTime || event.commence_time || '').slice(0, 10);
    const fightDate = String(fight.date).slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(eventDate) && /^\d{4}-\d{2}-\d{2}$/.test(fightDate)) {
      const dayDifference = Math.abs(Date.parse(eventDate + 'T12:00:00Z') - Date.parse(fightDate + 'T12:00:00Z')) / 86400000;
      if (dayDifference > 1) return false;
    }
  }
  return true;
}

async function fetchTheOddsApiBoxingEvents(forceRefresh = false) {
  const apiKey = theOddsApiKey();
  if (!apiKey) return { configured: false, events: [], source: 'The Odds API' };

  if (!forceRefresh && theOddsApiBoxingCache.value &&
      theOddsApiBoxingCache.expiresAt > Date.now()) {
    return theOddsApiBoxingCache.value;
  }
  if (theOddsApiBoxingCache.promise) return theOddsApiBoxingCache.promise;

  theOddsApiBoxingCache.promise = (async () => {
    const url = THE_ODDS_API_EVENTS_URL +
      '?apiKey=' + encodeURIComponent(apiKey) +
      '&dateFormat=iso';
    const response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'ScoresAndStreams/2.1 (boxing match-time lookup)'
      },
      signal: AbortSignal.timeout(9000)
    });

    let payload = null;
    try { payload = await response.json(); }
    catch (_) {
      throw new BoxingApiError('The Odds API returned an unreadable Boxing events response.', 502, 'theodds_invalid_json');
    }

    if (!response.ok) {
      const message = payload && (payload.message || payload.error);
      const detail = typeof message === 'string' ? message : '';
      if (response.status === 401) {
        throw new BoxingApiError('The Odds API rejected THE_ODDS_API_KEY. Check the THE_ODDS_API_KEY secret in Cloudflare Pages settings.', 401, 'theodds_unauthorized');
      }
      if (response.status === 403) {
        throw new BoxingApiError('The Odds API key does not have access to the Boxing events feed.', 403, 'theodds_forbidden');
      }
      if (response.status === 429) {
        throw new BoxingApiError('The Odds API rate limit was reached. Existing Boxing times will be retained.', 429, 'theodds_rate_limited');
      }
      throw new BoxingApiError('The Odds API Boxing events request failed (HTTP ' + response.status + ')' +
        (detail ? ': ' + detail : '') + '.', response.status, 'theodds_http_error');
    }

    if (!Array.isArray(payload)) {
      throw new BoxingApiError('The Odds API Boxing events response was not an event list.', 502, 'theodds_invalid_events');
    }

    // Intentionally whitelist only the event identifier, participants, sport
    // identity, and commence_time. Any odds/bookmaker/market data is discarded.
    const events = payload
      .filter(event => event &&
        event.sport_key === THE_ODDS_API_SPORT_KEY &&
        theOddsApiEventTimeIsValid(event.commence_time) &&
        event.home_team && event.away_team)
      .map(event => ({
        id: String(event.id || ''),
        sportKey: THE_ODDS_API_SPORT_KEY,
        homeTeam: String(event.home_team),
        awayTeam: String(event.away_team),
        commenceTime: new Date(event.commence_time).toISOString()
      }));

    const result = {
      configured: true,
      source: 'The Odds API',
      events,
      totalEvents: payload.length,
      updatedAt: Date.now()
    };
    theOddsApiBoxingCache.value = result;
    theOddsApiBoxingCache.expiresAt = Date.now() + THE_ODDS_API_CACHE_TTL_MS;
    return result;
  })();

  try { return await theOddsApiBoxingCache.promise; }
  finally { theOddsApiBoxingCache.promise = null; }
}

function mergeTheOddsApiBoxingTimes(schedule, result) {
  if (!schedule || !Array.isArray(schedule.fights) ||
      !result || !Array.isArray(result.events) || !result.events.length) {
    return schedule;
  }

  let matchedFights = 0;
  const fights = schedule.fights.map(fight => {
    const match = result.events.find(event => theOddsApiEventMatchesFight(event, fight));
    if (!match) return fight;

    // Preserve a bout-specific Box.Live ring-walk estimate; otherwise use the
    // Odds API commence_time as the scheduled match start, replacing generic
    // event/card/broadcast start estimates from lower-priority sources.
    const hasRingWalk = !!(fight.ringWalkTime || fight.ringWalkTimeLabel ||
      fight.startTimeType === 'ring_walks');
    if (hasRingWalk) return {
      ...fight,
      theOddsApiEventId: match.id,
      theOddsApiCommenceTime: match.commenceTime
    };

    matchedFights += 1;
    return {
      ...fight,
      theOddsApiEventId: match.id,
      theOddsApiCommenceTime: match.commenceTime,
      startTime: match.commenceTime,
      startTimeLabel: '',
      startTimeType: 'the_odds_api_match',
      scheduleTimeSource: 'The Odds API',
      scheduleSourceUrl: 'https://the-odds-api.com/sports/boxing-odds.html'
    };
  });

  return {
    ...schedule,
    fights,
    timeSources: {
      ...(schedule.timeSources || {}),
      theOddsApi: {
        configured: true,
        eventsReturned: result.events.length,
        matchedFights,
        updatedAt: result.updatedAt
      }
    }
  };
}

const FIGHTNEWS_SCHEDULE_URL = 'https://schedule.fightnews.com/index.html';
const FIGHTNEWS_CACHE_TTL_MS = 15 * 60 * 1000;
const fightNewsCache = { value: null, expiresAt: 0, promise: null };

function normalizeFighterName(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/\b(jr|sr|ii|iii|iv)\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}

function fightNewsNamesMatch(left, right) {
  const a = normalizeFighterName(left).split(' ').filter(Boolean);
  const b = normalizeFighterName(right).split(' ').filter(Boolean);
  if (!a.length || !b.length || a[0] !== b[0]) return false;
  if (a.join(' ') === b.join(' ')) return true;
  const shorter = a.length <= b.length ? a : b;
  const longer = a.length <= b.length ? b : a;
  return shorter.filter(token => longer.includes(token)).length >= Math.max(1, shorter.length - 1);
}

function parseScheduleDateLine(line) {
  if (/^updated\b/i.test(line)) return '';
  const match = String(line || '').match(/\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan\.?|Feb\.?|Mar\.?|Apr\.?|Jun\.?|Jul\.?|Aug\.?|Sep\.?|Sept\.?|Oct\.?|Nov\.?|Dec\.?)\s+(\d{1,2})(?:st|nd|rd|th)?[,]?\s+(\d{4})\b/i);
  return match ? dateIso(match[1], match[2], Number(match[3])) : '';
}

function parseClockToIso(dateValue, label) {
  const dateMatch = String(dateValue || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const raw = String(label || '').trim();
  const clock = raw.match(/(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)/i);
  if (!dateMatch || !clock) return '';
  let hour = Number(clock[1]) % 12;
  if (/p/i.test(clock[3])) hour += 12;
  const minute = Number(clock[2] || 0);
  let offsetMinutes = null;
  const gmt = raw.match(/\b(?:GMT|UTC)\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?/i);
  if (gmt) {
    offsetMinutes = (Number(gmt[2]) * 60 + Number(gmt[3] || 0)) * (gmt[1] === '-' ? -1 : 1);
  } else {
    const zone = raw.match(/\b(EST|EDT|CST|CDT|MST|MDT|PST|PDT|ET|CT|MT|PT)\b/i);
    if (zone) {
      const key = zone[1].toUpperCase();
      const offsets = { EST: -300, EDT: -240, CST: -360, CDT: -300, MST: -420, MDT: -360, PST: -480, PDT: -420 };
      if (Object.prototype.hasOwnProperty.call(offsets, key)) {
        offsetMinutes = offsets[key];
      } else {
        const year = Number(dateMatch[1]), month = Number(dateMatch[2]), day = Number(dateMatch[3]);
        const nthSunday = (m, n) => 1 + ((7 - new Date(Date.UTC(year, m - 1, 1)).getUTCDay()) % 7) + (n - 1) * 7;
        const dstStart = nthSunday(3, 2), dstEnd = nthSunday(11, 1);
        const isDst = (month > 3 && month < 11) || (month === 3 && day >= dstStart) || (month === 11 && day < dstEnd);
        offsetMinutes = ({ ET: -300, CT: -360, MT: -420, PT: -480 })[key] + (isDst ? 60 : 0);
      }
    }
  }
  if (offsetMinutes === null) return '';
  const utc = Date.UTC(Number(dateMatch[1]), Number(dateMatch[2]) - 1, Number(dateMatch[3]), hour, minute) - offsetMinutes * 60000;
  return new Date(utc).toISOString();
}

function cleanFightNewsName(value) {
  return String(value || '')
    .replace(/\s*\(\s*\d{1,3}\s*[-–]\s*\d{1,3}(?:\s*[-–]\s*\d{1,3})?(?:\s*\([^)]*\))?\s*\)\s*/g, ' ')
    .replace(/\s+/g, ' ').replace(/^[,.:;\s]+|[,.:;\s]+$/g, '').trim();
}

function parseFightNewsSchedule(html) {
  const lines = stripHtml(html).split('\n').map(line => line.replace(/^#+\s*/, '').trim()).filter(Boolean);
  const bouts = [];
  const byKey = new Map();
  let activeDate = '';
  let current = null;

  for (const line of lines) {
    const parsedDate = parseScheduleDateLine(line);
    if (parsedDate) { activeDate = parsedDate; current = null; continue; }

    if (!/^fight card\b/i.test(line)) {
      const matchup = line.match(/^(.{2,100}?)\s*vs\.?\s*(.{2,130})$/i);
      if (matchup) {
        const fighterA = cleanFightNewsName(matchup[1]);
        const fighterB = cleanFightNewsName(matchup[2]);
        if (fighterA && fighterB && fighterA.length < 90 && fighterB.length < 90) {
          const key = [activeDate, normalizeFighterName(fighterA), normalizeFighterName(fighterB)].join('|');
          current = byKey.get(key);
          if (!current) {
            current = {
              date: activeDate, fighterA, fighterB, cardRole: '', cardRoleLabel: '',
              titleFight: false, title: '', cardStartTimeUtc: '', eventStartTimeUtc: '',
              broadcastStartTimeUtc: '', mainEventTimeUtc: '', ringWalkTimeUtc: '',
              cardStartTimeLabel: '', eventStartTimeLabel: '', broadcastStartTimeLabel: '',
              mainEventTimeLabel: '', ringWalkTimeLabel: '', source: 'FightNews Boxing Schedule'
            };
            byKey.set(key, current);
            bouts.push(current);
          }
          continue;
        }
      }
    }

    if (!current) continue;
    const role = line.match(/\b(co[- ]?main event|main event|undercard|prelims?|preliminary card)\b/i);
    if (role) {
      const roleText = role[0].replace(/\s+/g, ' ').trim();
      current.cardRoleLabel = roleText;
      current.cardRole = /co[- ]?main/i.test(roleText) ? 'co_main_event'
        : /main event/i.test(roleText) ? 'main_event'
        : /prelim/i.test(roleText) ? 'prelims' : 'undercard';
      const detail = line.slice(role.index + role[0].length).replace(/^[:\s–—-]+/, '').trim();
      if (/\b(title|champion|championship|WBA|WBC|IBF|WBO|IBO|interim|world)\b/i.test(detail)) {
        current.titleFight = true;
        current.title = detail || current.title;
      }
    }

    const timeLine = line.match(/\b(estimated\s+ring\s+walks?|ring\s+walks?|estimated\s+event\s+start|event\s+start|broadcast\s+start|card\s+start|first\s+bell|main\s+event)\s*:?\s*(.*)$/i);
    if (timeLine) {
      const label = timeLine[1].toLowerCase().replace(/\s+/g, ' ');
      const timeText = timeLine[2].trim();
      const clock = timeText.match(/\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)(?:\s*(?:GMT|UTC)\s*[+-]\s*\d{1,2}(?::?\d{2})?|\s*(?:EST|EDT|CST|CDT|MST|MDT|PST|PDT|ET|CT|MT|PT))?/i);
      if (clock) {
        const timeLabel = clock[0].trim();
        const iso = parseClockToIso(activeDate || current.date, timeLabel);
        if (/ring walk/.test(label)) {
          current.ringWalkTimeLabel = timeLabel; current.ringWalkTimeUtc = iso;
        } else if (/main event/.test(label)) {
          current.mainEventTimeLabel = timeLabel; current.mainEventTimeUtc = iso;
        } else if (/first bell|card start/.test(label)) {
          current.cardStartTimeLabel = timeLabel; current.cardStartTimeUtc = iso;
        } else if (/broadcast/.test(label)) {
          current.broadcastStartTimeLabel = timeLabel; current.broadcastStartTimeUtc = iso;
        } else {
          current.eventStartTimeLabel = timeLabel; current.eventStartTimeUtc = iso;
        }
      }
    }
  }
  return { source: 'FightNews Boxing Schedule', sourceUrl: FIGHTNEWS_SCHEDULE_URL, bouts };
}

async function fetchFightNewsSchedule(forceRefresh = false) {
  if (!forceRefresh && fightNewsCache.value && fightNewsCache.expiresAt > Date.now()) return fightNewsCache.value;
  if (fightNewsCache.promise) return fightNewsCache.promise;
  fightNewsCache.promise = (async () => {
    const response = await fetch(FIGHTNEWS_SCHEDULE_URL, {
      headers: {
        Accept: 'text/html,application/xhtml+xml',
        'User-Agent': 'Mozilla/5.0 (compatible; ScoresAndStreams/2.1; +https://github.com/FatDartMonkey/glass-scores-web)'
      },
      signal: AbortSignal.timeout(5000)
    });
    if (!response.ok) throw new BoxingApiError('FightNews boxing schedule returned HTTP ' + response.status + '.', response.status, 'fightnews_http_error');
    const html = await response.text();
    if (!html || /enable JavaScript|verify that you're not a robot|access denied/i.test(html)) {
      throw new BoxingApiError('FightNews returned a verification page instead of the boxing schedule.', 503, 'fightnews_blocked');
    }
    const result = parseFightNewsSchedule(html);
    if (!result.bouts.length) throw new BoxingApiError('FightNews schedule did not contain any parseable bouts.', 502, 'fightnews_empty_schedule');
    fightNewsCache.value = result;
    fightNewsCache.expiresAt = Date.now() + FIGHTNEWS_CACHE_TTL_MS;
    return result;
  })();
  try { return await fightNewsCache.promise; }
  finally { fightNewsCache.promise = null; }
}

function mergeFightNewsSchedule(schedule, supplemental) {
  if (!schedule || !Array.isArray(schedule.fights) || !supplemental || !Array.isArray(supplemental.bouts)) return schedule;
  const enrichedFights = schedule.fights.map(fight => {
    const match = supplemental.bouts.find(candidate => {
      if (candidate.date && fight.date && candidate.date !== fight.date) return false;
      const a = fight.fighterA || fight.away?.name;
      const b = fight.fighterB || fight.home?.name;
      return (fightNewsNamesMatch(a, candidate.fighterA) && fightNewsNamesMatch(b, candidate.fighterB)) ||
        (fightNewsNamesMatch(a, candidate.fighterB) && fightNewsNamesMatch(b, candidate.fighterA));
    });
    if (!match) return fight;
    const mainEventTime = match.mainEventTimeUtc || match.eventStartTimeUtc || '';
    const startTime = match.ringWalkTimeUtc || (match.cardRole === 'main_event' ? mainEventTime : '') ||
      match.eventStartTimeUtc || match.cardStartTimeUtc || match.broadcastStartTimeUtc || fight.startTime || '';
    const startTimeLabel = match.ringWalkTimeLabel ||
      (match.cardRole === 'main_event' ? (match.mainEventTimeLabel || match.eventStartTimeLabel) : '') ||
      match.eventStartTimeLabel || match.cardStartTimeLabel || match.broadcastStartTimeLabel || fight.startTimeLabel || '';
    return {
      ...fight,
      cardRole: match.cardRole || fight.cardRole || '',
      cardRoleLabel: match.cardRoleLabel || fight.cardRoleLabel || '',
      titleFight: !!(fight.titleFight || fight.title || match.titleFight),
      title: fight.title || match.title || '',
      startTime, startTimeLabel,
      startTimeType: match.ringWalkTimeUtc ? 'ring_walks' :
        (match.cardRole === 'main_event' && match.mainEventTimeUtc ? 'main_event' :
          (match.eventStartTimeUtc ? 'event_start' : (match.cardStartTimeUtc ? 'card_start' : 'broadcast_start'))),
      cardStartTime: match.cardStartTimeUtc || '',
      cardStartTimeLabel: match.cardStartTimeLabel || '',
      mainEventTime: match.mainEventTimeUtc || '',
      mainEventTimeLabel: match.mainEventTimeLabel || '',
      ringWalkTime: match.ringWalkTimeUtc || '',
      ringWalkTimeLabel: match.ringWalkTimeLabel || '',
      scheduleTimeSource: 'FightNews Boxing Schedule',
      scheduleSourceUrl: FIGHTNEWS_SCHEDULE_URL
    };
  });
  return { ...schedule, fights: enrichedFights, timeSource: 'FightNews Boxing Schedule' };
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
      'User-Agent': 'Mozilla/5.0 (compatible; ScoresAndStreams/2.1; +https://github.com/FatDartMonkey/glass-scores-web)'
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
      'User-Agent': 'Mozilla/5.0 (compatible; ScoresAndStreams/2.1; +https://github.com/FatDartMonkey/glass-scores-web)'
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
        let value = await fetchSchedulePage(url);
        if (value.fights.length >= 1) {
          // ESPN remains the primary source for bouts and fighter data. Add
          // FightNews time/card-role metadata when it is reachable; failure of
          // the supplemental source must never take the ESPN schedule offline.
          // Query supplemental sources together. FightNews stays as fallback;
          // Box.Live takes precedence when its individual detail pages provide data.
          const [fightNewsResult, boxLiveResult, theOddsApiResult] = await Promise.allSettled([
            fetchFightNewsSchedule(forceRefresh),
            fetchBoxLiveSchedule(value.fights, forceRefresh),
            fetchTheOddsApiBoxingEvents(forceRefresh)
          ]);
          if (fightNewsResult.status === 'fulfilled') {
            value = mergeFightNewsSchedule(value, fightNewsResult.value);
          } else {
            console.warn('[boxing] FightNews timing enrichment unavailable:', fightNewsResult.reason?.message || fightNewsResult.reason);
          }
          if (boxLiveResult.status === 'fulfilled') {
            value = mergeBoxLiveSchedule(value, boxLiveResult.value);
          } else {
            console.warn('[boxing] Box.Live timing enrichment unavailable:', boxLiveResult.reason?.message || boxLiveResult.reason);
          }
          if (theOddsApiResult.status === 'fulfilled') {
            value = mergeTheOddsApiBoxingTimes(value, theOddsApiResult.value);
          } else {
            console.warn('[boxing] The Odds API match-time lookup unavailable:', theOddsApiResult.reason?.message || theOddsApiResult.reason);
          }
          cache.value = value;
          cache.expiresAt = Date.now() + CACHE_TTL_MS;
          return value;
        }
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
  return {
    ok: true,
    configured: true,
    provider: 'ESPN',
    sourceUrl: ESPN_BOXING_SCHEDULE_URL,
    cached: !!cache.value && cache.expiresAt > Date.now(),
    updatedAt: cache.value?.updatedAt || null,
    supplementalSources: {
      boxLive: { enabled: true, source: 'Box.Live' },
      fightNews: { enabled: true, source: 'FightNews Boxing Schedule' },
      theOddsApi: {
        enabled: !!theOddsApiKey(),
        configured: !!theOddsApiKey(),
        source: 'The Odds API',
        endpoint: '/v4/sports/boxing_boxing/events',
        cached: !!theOddsApiBoxingCache.value && theOddsApiBoxingCache.expiresAt > Date.now(),
        matchedFights: cache.value?.timeSources?.theOddsApi?.matchedFights || 0
      }
    }
  };
}
function clearCache() { cache.value = null; cache.expiresAt = 0; fightNewsCache.value = null; fightNewsCache.expiresAt = 0; boxLiveCache.value = null; boxLiveCache.expiresAt = 0; boxLivePageCache.clear(); theOddsApiBoxingCache.value = null; theOddsApiBoxingCache.expiresAt = 0; fighterProfileCache.clear(); rankingsCache.value = null; rankingsCache.expiresAt = 0; }

module.exports = { BoxingApiError, isConfigured: () => true, getDashboard, getUpcoming, getStatus, clearCache, parseSchedule, fetchTheOddsApiBoxingEvents, mergeTheOddsApiBoxingTimes, theOddsApiEventMatchesFight, parseFightNewsSchedule, mergeFightNewsSchedule, parseBoxLiveFightPage, boxLiveScheduleLinks, mergeBoxLiveSchedule, getRankings, parseDivisionalRankings, getFighterProfiles };
