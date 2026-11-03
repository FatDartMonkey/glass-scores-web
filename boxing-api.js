'use strict';

const BASE_URL = 'https://boxerbook.com/v1';
const CACHE_TTL_MS = 60 * 1000;
const cache = new Map();
const inFlight = new Map();

class BoxingApiError extends Error {
  constructor(message, status = 502, code = 'boxing_provider_error') { super(message); this.name = 'BoxingApiError'; this.status = status; this.code = code; }
}
function first(...values) { return values.find((v) => v !== undefined && v !== null && String(v).trim() !== ''); }
function text(value) { if (value === undefined || value === null) return ''; if (typeof value === 'string' || typeof value === 'number') return String(value).trim(); return String(first(value.name, value.full_name, value.display_name, value.label, '')).trim(); }
function personName(value) { return typeof value === 'string' ? value.trim() : text(value) || text(value?.person) || text(value?.fighter) || text(value?.boxer); }
function personImage(value) { if (!value || typeof value !== 'object') return ''; const candidate = first(value.headshot, value.image, value.image_url, value.photo, value.photo_url, value.avatar, value.picture); return typeof candidate === 'object' ? String(first(candidate.href, candidate.url, candidate.src, '') || '') : String(candidate || ''); }
function personRecord(value) { if (!value || typeof value !== 'object') return ''; return text(first(value.record, value.record_summary, value.recordSummary, value.pro_record, value.proRecord, value.fight_record, value.fightRecord, value.record_display, value.recordDisplay)); }
function dateOnly(value) { const raw = text(value); if (!raw) return ''; const m = raw.match(/(\d{4}-\d{2}-\d{2})/); if (m) return m[1]; const d = new Date(raw); return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : ''; }
function timestamp(value) { const raw = text(value); const d = raw ? new Date(raw) : null; return d && Number.isFinite(d.getTime()) ? d.getTime() : 0; }
function slug(value) { return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 150); }
function initials(name) { const parts = personName(name).split(/\s+/).filter(Boolean); return (parts.slice(0, 2).map((p) => p[0]).join('') || 'BX').toUpperCase(); }
function pickFighters(item) {
  const a = first(item.a, item.fighter_a, item.fighterA, item.boxer_a, item.boxerA, item.fighter1, item.boxer1, item.red, item.red_corner, item.side_a, item.sideA, item.a_name, item.fighter_a_name, item.boxer_a_name);
  const b = first(item.b, item.fighter_b, item.fighterB, item.boxer_b, item.boxerB, item.fighter2, item.boxer2, item.blue, item.blue_corner, item.side_b, item.sideB, item.b_name, item.fighter_b_name, item.boxer_b_name);
  return { a, b, aName: personName(a), bName: personName(b), aImage: personImage(a), bImage: personImage(b), aRecord: personRecord(a), bRecord: personRecord(b) };
}
function eventInfo(item) {
  const event = item.event || item.card || item.event_info || {};
  const venue = first(item.venue, event.venue, item.location_name);
  const city = first(item.city, event.city, item.location?.city);
  const country = first(item.country, event.country, item.location?.country);
  const broadcasts = Array.isArray(item.broadcasts) ? item.broadcasts.join(', ') : item.broadcasts;
  return { eventId: text(first(item.event_id, item.eventId, event.id)), eventName: text(first(event.name, item.event_name, item.eventName, venue, 'Boxing Card')), venue: text(venue), city: text(city), country: text(country), broadcast: text(first(item.broadcast, item.broadcaster, event.broadcast, event.broadcaster, broadcasts)) };
}
function normalizeFight(item, mode = 'upcoming') {
  if (!item || typeof item !== 'object') return null;
  const fighters = pickFighters(item); if (!fighters.aName || !fighters.bName) return null;
  const event = eventInfo(item);
  const startRaw = first(item.start_time_utc, item.startTimeUtc, item.start_time, item.startTime, item.datetime, item.date_time, item.scheduled_at, item.bout_date, item.date_utc, item.start_date, item.event_date, item.date);
  const date = dateOnly(startRaw || item.date); if (!date) return null;
  const id = text(first(item.id, item.bout_id, item.boutId)) || `boxerbook-${slug(date)}-${slug(fighters.aName)}-${slug(fighters.bName)}`;
  const title = text(first(item.title, item.title_name, item.championship, item.belt));
  const weightClass = text(first(item.weight_class, item.weightClass, item.division, item.weight));
  const rounds = Number(first(item.rounds, item.scheduled_rounds, item.scheduledRounds, 0)) || null;
  const result = item.result && typeof item.result === 'object' ? item.result : {};
  const winner = personName(first(item.winner, item.winner_name, result.winner));
  const method = text(first(item.method, result.method, result.outcome));
  const resultRound = Number(first(item.result_round, result.round, item.round, 0)) || null;
  const rawStatus = text(first(item.status, item.state, item.result_status)).toLowerCase();
  const live = rawStatus.includes('live') || rawStatus === 'in_progress' || rawStatus === 'in-progress';
  const finished = mode === 'results' || rawStatus.includes('final') || rawStatus.includes('complete') || !!winner || !!method;
  const startAt = timestamp(startRaw);
  const aRecord = fighters.aRecord || text(first(item.a_record, item.aRecord, item.red_record, item.redRecord, item.fighter_a_record, item.fighterARecord));
  const bRecord = fighters.bRecord || text(first(item.b_record, item.bRecord, item.blue_record, item.blueRecord, item.fighter_b_record, item.fighterBRecord));
  return {
    id, eventId: event.eventId || id, date, startTimeUtc: startAt ? new Date(startAt).toISOString() : startRaw || '', eventName: event.eventName, venue: event.venue,
    location: [event.city, event.country].filter(Boolean).join(', '), city: event.city, country: event.country, broadcast: event.broadcast,
    titleFight: !!title || /title|championship|belt/i.test(`${title} ${item.notes || ''}`), title, weightClass, rounds, winner, method, resultRound,
    state: finished ? 'post' : live ? 'in' : 'pre', live, finished, source: 'Boxerbook', sourceUrl: `https://boxerbook.com/v1/bouts/${encodeURIComponent(id)}`,
    fighterA: fighters.aName, fighterB: fighters.bName, fighterARecord: aRecord, fighterBRecord: bRecord, fighterAHeadshot: fighters.aImage, fighterBHeadshot: fighters.bImage,
    away: { id: `${id}-a`, name: fighters.aName, fullName: fighters.aName, abbr: initials(fighters.aName), score: 0, record: aRecord, headshot: fighters.aImage },
    home: { id: `${id}-b`, name: fighters.bName, fullName: fighters.bName, abbr: initials(fighters.bName), score: 0, record: bRecord, headshot: fighters.bImage }
  };
}
function extractRecords(payload) {
  const records = [];
  const seen = new Set();
  const visited = new Set();
  const looksLikeBout = (value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const fighters = pickFighters(value);
    return !!(fighters.aName && fighters.bName);
  };
  const visit = (value, depth = 0) => {
    if (!value || depth > 10) return;
    if (Array.isArray(value)) {
      value.forEach((entry) => visit(entry, depth + 1));
      return;
    }
    if (typeof value !== 'object' || visited.has(value)) return;
    visited.add(value);
    if (looksLikeBout(value)) {
      const id = text(first(value.id, value.bout_id, value.boutId, value.url)) ||
        [text(first(value.date, value.bout_date, value.date_utc)), pickFighters(value).aName, pickFighters(value).bName].join('|');
      if (!seen.has(id)) { seen.add(id); records.push(value); }
    }
    // Boxerbook responses have used both named collections and nested envelopes.
    // Walk all child arrays/objects so a {data:{items:[...]}} envelope is not lost.
    for (const [key, child] of Object.entries(value)) {
      if (child && typeof child === 'object') visit(child, depth + 1);
    }
  };
  visit(payload);
  return records;
}

async function providerFetch(path, query = {}) {
  const url = new URL(`${BASE_URL}${path}`); for (const [key,value] of Object.entries(query)) if (value !== undefined && value !== null && value !== '') url.searchParams.set(key,String(value));
  const key=url.toString(); const cached=cache.get(key); if(cached&&cached.expiresAt>Date.now())return cached.value; if(inFlight.has(key))return inFlight.get(key);
  const request=(async()=>{let response;try{response=await fetch(url,{headers:{Accept:'application/json','User-Agent':'ScoresAndStreams/2.1'},signal:AbortSignal.timeout(15000)});}catch(error){throw new BoxingApiError(`Boxerbook could not be reached: ${String(error?.message||error)}`,503,'boxing_provider_unreachable');}const payload=await response.json().catch(()=>null);if(!response.ok){const detail=text(payload?.detail||payload?.error||payload?.title)||`HTTP ${response.status}`;throw new BoxingApiError(`Boxerbook request failed: ${detail}`,response.status,`boxing_provider_http_${response.status}`);}cache.set(key,{value:payload,expiresAt:Date.now()+CACHE_TTL_MS});return payload;})();inFlight.set(key,request);try{return await request;}finally{inFlight.delete(key);}
}
async function getUpcoming(days=30){const horizonDays=Math.min(30,Math.max(1,Number(days)||30));const payload=await providerFetch('/schedule',{when:'30d'});const now=Date.now()-2*60*60*1000;const horizon=Date.now()+horizonDays*24*60*60*1000;const fights=extractRecords(payload).map((item)=>normalizeFight(item,'upcoming')).filter(Boolean).filter((fight)=>{const t=timestamp(fight.startTimeUtc||fight.date);return !t||(t>=now&&t<=horizon);});const unique=[...new Map(fights.map((fight)=>[fight.id,fight])).values()];unique.sort((a,b)=>String(a.startTimeUtc||a.date).localeCompare(String(b.startTimeUtc||b.date)));return{ok:true,provider:'Boxerbook',source:'Free open boxing API',updatedAt:Date.now(),data:unique};}
async function getResults(days=14){const horizonDays=Math.min(14,Math.max(1,Number(days)||14));const payload=await providerFetch('/results',{days:horizonDays});const results=extractRecords(payload).map((item)=>normalizeFight(item,'results')).filter(Boolean);const unique=[...new Map(results.map((fight)=>[fight.id,fight])).values()];unique.sort((a,b)=>String(b.date).localeCompare(String(a.date)));return{ok:true,provider:'Boxerbook',source:'Free open boxing API',updatedAt:Date.now(),count:unique.length,rawCount:extractRecords(payload).length,data:unique};}
async function getDashboard(forceRefresh=false){if(forceRefresh)cache.clear();const[upcoming,results]=await Promise.all([getUpcoming(30),getResults(14)]);return{ok:true,configured:true,provider:'Boxerbook',source:'Free open boxing API',sourceUrl:'https://boxerbook.com/developers',updatedAt:Math.max(upcoming.updatedAt,results.updatedAt),upcoming:upcoming.data,results:results.data};}
async function getStatus(){return{ok:true,configured:true,provider:'Boxerbook',source:'Free open JSON API; no key required',cachedEntries:cache.size};}
function clearCache(){cache.clear();}
module.exports={BoxingApiError,isConfigured:()=>true,getDashboard,getUpcoming,getResults,getStatus,clearCache};
