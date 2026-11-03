'use strict';

// ESPN does not expose a stable public boxing scoreboard endpoint like it does
// for NBA/NFL/UFC. Its maintained boxing schedule is published as an ESPN
// schedule article, so this adapter treats ESPN as the source of truth and
// normalizes that editorial schedule into the same fight-card shape used by
// Glass Scores matchup cards.

const ESPN_BOXING_SCHEDULE_URL = 'https://www.espn.com/boxing/story/_/id/12508267/boxing-schedule';
const ESPN_BOXING_SCHEDULE_FALLBACK_URL = 'https://www.espn.in/boxing/story/_/id/12508267/boxing-schedule';
const CACHE_TTL_MS = 5 * 60 * 1000;
const cache = { value: null, expiresAt: 0, promise: null };

class BoxingApiError extends Error {
  constructor(message, status = 502, code = 'boxing_espn_error', details = {}) {
    super(message);
    this.name = 'BoxingApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function stripHtml(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '\n')
    .replace(/<style[\s\S]*?<\/style>/gi, '\n')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p\s*>/gi, '\n')
    .replace(/<\/li\s*>/gi, '\n')
    .replace(/<\/h[1-6]\s*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&ndash;|&#8211;/gi, '–')
    .replace(/&mdash;|&#8212;/gi, '—')
    .replace(/&ldquo;|&#8220;/gi, '“')
    .replace(/&rdquo;|&#8221;/gi, '”')
    .replace(/&rsquo;|&#8217;/gi, '’')
    .replace(/&#x27;/gi, "'")
    .replace(/&#x2F;/gi, '/')
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

function monthNumber(name) {
  const months = {
    january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
    july: 7, august: 8, september: 9, october: 10, november: 11, december: 12
  };
  return months[String(name || '').toLowerCase()] || 0;
}

function toIsoDate(month, day, year = new Date().getFullYear()) {
  const monthNum = monthNumber(month);
  const d = Number(day);
  if (!monthNum || !Number.isInteger(d) || d < 1 || d > 31) return '';
  return `${year}-${String(monthNum).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function cleanFightText(value) {
  return String(value || '')
    .replace(/^[*•\-]\s*/, '')
    .replace(/^Title fight:\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseFightLine(line, event) {
  const raw = cleanFightText(line);
  if (!raw || !/\bvs\.?\b/i.test(raw)) return null;
  if (/^(full schedule|key dates|april|may|june|july|august|september|october|november|december)$/i.test(raw)) return null;

  const titleFight = /^Title fight:/i.test(String(line || ''));
  const match = raw.match(/^(.+?)\s+vs\.?\s+(.+?)(?:,\s*(.*))?$/i);
  if (!match) return null;

  const fighterA = String(match[1] || '').trim();
  const fighterB = String(match[2] || '').trim();
  let detail = String(match[3] || '').trim();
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
  const boutId = `espn-${event.date}-${fighterA}-${fighterB}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 180);

  return {
    id: boutId,
    eventId: event.id,
    date: event.date,
    eventName: event.eventName,
    venue: event.venue,
    location: event.location,
    broadcast: event.broadcast,
    titleFight: titleFight || !!title,
    title,
    rounds,
    weightClass,
    kind: 'professional',
    state: 'pre',
    fighterA,
    fighterB,
    away: {
      id: `${boutId}-a`,
      name: fighterA,
      fullName: fighterA,
      abbr: fighterA.split(/\s+/).slice(-1)[0].slice(0, 12).toUpperCase(),
      score: 0
    },
    home: {
      id: `${boutId}-b`,
      name: fighterB,
      fullName: fighterB,
      abbr: fighterB.split(/\s+/).slice(-1)[0].slice(0, 12).toUpperCase(),
      score: 0
    }
  };
}

function parseSchedule(html) {
  const text = stripHtml(html);
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  const start = lines.findIndex((line) => /^Full schedule:?$/i.test(line));
  const source = start >= 0 ? lines.slice(start + 1) : lines;
  const year = new Date().getFullYear();
  const events = [];
  let currentDate = '';
  let currentLocation = '';
  let currentBroadcast = '';
  let currentEvent = null;

  const dateHeader = /^(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2})(?:\s*:\s*(.*))?$/i;

  for (const line of source) {
    const dateMatch = line.match(dateHeader);
    if (dateMatch) {
      const date = toIsoDate(dateMatch[1], dateMatch[2], year);
      const descriptor = String(dateMatch[3] || '').trim();
      currentDate = date;
      currentLocation = descriptor;
      const broadcastMatch = descriptor.match(/\(([^)]+)\)/);
      currentBroadcast = broadcastMatch ? broadcastMatch[1].trim() : '';
      const cleanLocation = descriptor.replace(/\s*\([^)]*\)\s*/g, '').replace(/\s+-\s+Watch here.*$/i, '').trim();
      currentEvent = {
        id: `espn-${date}-${cleanLocation}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
        date,
        eventName: cleanLocation || 'Boxing Card',
        venue: cleanLocation,
        location: cleanLocation,
        broadcast: currentBroadcast,
        fights: []
      };
      events.push(currentEvent);
      continue;
    }

    if (!currentDate || !currentEvent) continue;
    const fight = parseFightLine(line, currentEvent);
    if (fight) currentEvent.fights.push(fight);
  }

  const allFights = events.flatMap((event) => event.fights);
  const now = Date.now();
  const upcoming = allFights
    .filter((fight) => {
      const time = Date.parse(`${fight.date}T23:59:59`);
      return Number.isFinite(time) && time >= now - 24 * 60 * 60 * 1000;
    })
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));

  const upcomingEvents = events
    .map((event) => ({ ...event, fights: event.fights.filter((fight) => upcoming.includes(fight)) }))
    .filter((event) => event.fights.length)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));

  return {
    source: 'ESPN Boxing Schedule',
    sourceUrl: ESPN_BOXING_SCHEDULE_URL,
    updatedAt: Date.now(),
    events: upcomingEvents,
    fights: upcoming
  };
}

async function fetchSchedulePage(url) {
  const response = await fetch(url, {
    headers: {
      Accept: 'text/html,application/xhtml+xml',
      'User-Agent': 'Mozilla/5.0 (compatible; ScoresAndStreams/1.0; +https://scores-and-streams.onrender.com/)'
    },
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new BoxingApiError(`ESPN boxing schedule returned HTTP ${response.status}.`, response.status, 'espn_http_error');
  const html = await response.text();
  if (!html || /enable JavaScript|verify that you're not a robot/i.test(html)) {
    throw new BoxingApiError('ESPN blocked the schedule request with a verification page.', 503, 'espn_blocked');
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
        if (value.fights.length || value.events.length) {
          cache.value = value;
          cache.expiresAt = Date.now() + CACHE_TTL_MS;
          return value;
        }
        lastError = new BoxingApiError('ESPN returned the boxing schedule, but no upcoming fights were found.', 502, 'empty_schedule');
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError || new BoxingApiError('Could not load the ESPN boxing schedule.');
  })();
  try {
    return await cache.promise;
  } finally {
    cache.promise = null;
  }
}

async function getDashboard(forceRefresh = false) {
  const schedule = await getSchedule(forceRefresh);
  return {
    ok: true,
    configured: true,
    provider: 'ESPN',
    source: schedule.source,
    sourceUrl: schedule.sourceUrl,
    updatedAt: schedule.updatedAt,
    upcoming: { data: schedule.fights, meta: { events: schedule.events.length } },
    events: schedule.events
  };
}

async function getUpcoming(days = 30) {
  const schedule = await getSchedule(false);
  const horizon = Math.min(180, Math.max(1, Number(days) || 30));
  const end = Date.now() + horizon * 24 * 60 * 60 * 1000;
  const data = schedule.fights.filter((fight) => {
    const time = Date.parse(`${fight.date}T23:59:59`);
    return Number.isFinite(time) && time <= end;
  });
  return { ok: true, data, meta: { events: schedule.events.length, source: 'ESPN' } };
}

async function getStatus() {
  return {
    ok: true,
    configured: true,
    provider: 'ESPN',
    sourceUrl: ESPN_BOXING_SCHEDULE_URL,
    cached: !!cache.value && cache.expiresAt > Date.now(),
    updatedAt: cache.value?.updatedAt || null
  };
}

function clearCache() {
  cache.value = null;
  cache.expiresAt = 0;
}

module.exports = {
  BoxingApiError,
  isConfigured: () => true,
  getDashboard,
  getUpcoming,
  getStatus,
  clearCache
};
