'use strict';

const apiHandlers = new Map();
const app = {
  getPath(name) {
    const base = process.env.GLASS_SCORES_DATA_DIR || path.join(__dirname, 'data');
    return base;
  }
};
class BrowserWindow {}
const ipcMain = {
  handle(channel, handler) { apiHandlers.set(channel, handler); },
  on() {}
};
const net = { fetch: (...args) => globalThis.fetch(...args) };
const screen = { getAllDisplays: () => [] };
const shell = { openExternal: async () => {} };
const path = require('path');
const fs = require('fs');
const {
  normalizeScoreboard,
  normalizeSummary,
  normalizeRoster,
  normalizeRosterSeasonStats,
  normalizePlayerOverview,
  normalizeTeamDirectory,
  athleteHeadshotCandidates
} = require('./espn');
const { ensureStreamConfig, resolveStream } = require('./streamResolver');
const { scoreTeamMatch, splitMatchupQuery, gameIncludesTeam, normalizeTeamSearchText } = require('./team-search');
const { getMatchCenter } = require('./soccer-api');
const { getCacheEntry, setCacheEntry, pruneCache } = require('./lib/cache-utils');

// Personalized Sports Streams manifest supplied by the app owner. The URL is stored
// in Electron userData on first launch and is never exposed to the renderer.
const DEFAULT_SPORTS_ADDON_MANIFEST_URL = '';
// TEMPORARY TEST MODE: allow any event from the provider's live catalog.
const STREAM_TEST_MODE_ANY_LIVE = true;

const WIDTH = 1440;
const HEIGHT = 900;
const MIN_WIDTH = 960;
const MIN_HEIGHT = 640;
const MARGIN = 20;

const ENDPOINTS = {
  NFL: {
    sport: 'football', leagueSlug: 'nfl', cdnSport: 'nfl',
    standings: 'https://site.api.espn.com/apis/v2/sports/football/nfl/standings',
    base: 'https://site.api.espn.com/apis/site/v2/sports/football/nfl',
    scoreboard: 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard',
    summary: 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary',
    teams: 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams',
    athleteOverview: 'https://site.web.api.espn.com/apis/common/v3/sports/football/nfl/athletes',
    coreStats: 'https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/athletes'
  },
  CBB: {
    sport: 'basketball', leagueSlug: 'mens-college-basketball', cdnSport: 'mens-college-basketball',
    standings: 'https://site.api.espn.com/apis/v2/sports/basketball/mens-college-basketball/standings',
    base: 'https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball',
    scoreboard: 'https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard',
    summary: 'https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/summary',
    teams: 'https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/teams',
    athleteOverview: 'https://site.web.api.espn.com/apis/common/v3/sports/basketball/mens-college-basketball/athletes',
    coreStats: 'https://sports.core.api.espn.com/v2/sports/basketball/leagues/mens-college-basketball/athletes'
  },
  CFB: {
    sport: 'football', leagueSlug: 'college-football', cdnSport: 'college-football',
    standings: 'https://site.api.espn.com/apis/v2/sports/football/college-football/standings',
    base: 'https://site.api.espn.com/apis/site/v2/sports/football/college-football',
    scoreboard: 'https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard',
    summary: 'https://site.api.espn.com/apis/site/v2/sports/football/college-football/summary',
    teams: 'https://site.api.espn.com/apis/site/v2/sports/football/college-football/teams',
    athleteOverview: 'https://site.web.api.espn.com/apis/common/v3/sports/football/college-football/athletes',
    coreStats: 'https://sports.core.api.espn.com/v2/sports/football/leagues/college-football/athletes'
  },
  NBA: {
    sport: 'basketball', leagueSlug: 'nba', cdnSport: 'nba',
    standings: 'https://site.api.espn.com/apis/v2/sports/basketball/nba/standings',
    base: 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba',
    scoreboard: 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard',
    summary: 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary',
    teams: 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams',
    athleteOverview: 'https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/athletes',
    coreStats: 'https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba/athletes'
  },
  MLB: {
    sport: 'baseball', leagueSlug: 'mlb', cdnSport: 'mlb',
    standings: 'https://site.api.espn.com/apis/v2/sports/baseball/mlb/standings',
    base: 'https://site.api.espn.com/apis/site/v2/sports/baseball/mlb',
    scoreboard: 'https://site.api.espn.com/apis/site/v2/sports/baseball/mlb/scoreboard',
    summary: 'https://site.api.espn.com/apis/site/v2/sports/baseball/mlb/summary',
    teams: 'https://site.api.espn.com/apis/site/v2/sports/baseball/mlb/teams',
    athleteOverview: 'https://site.web.api.espn.com/apis/common/v3/sports/baseball/mlb/athletes',
    coreStats: 'https://sports.core.api.espn.com/v2/sports/baseball/leagues/mlb/athletes'
  },
  SOCCER: {
    sport: 'soccer', leagueSlug: 'eng.1', cdnSport: 'soccer',
    standings: 'https://site.api.espn.com/apis/v2/sports/soccer/eng.1/standings',
    base: 'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1',
    scoreboard: 'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard',
    summary: 'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/summary',
    teams: 'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/teams',
    athleteOverview: 'https://site.web.api.espn.com/apis/common/v3/sports/soccer/eng.1/athletes',
    coreStats: 'https://sports.core.api.espn.com/v2/sports/soccer/leagues/eng.1/athletes'
  },
  UFC: {
    sport: 'mma', leagueSlug: 'ufc', cdnSport: 'mma',
    standings: 'https://site.api.espn.com/apis/site/v2/sports/mma/ufc/rankings',
    rankings: 'https://site.api.espn.com/apis/site/v2/sports/mma/ufc/rankings',
    base: 'https://site.api.espn.com/apis/site/v2/sports/mma/ufc',
    scoreboard: 'https://site.api.espn.com/apis/site/v2/sports/mma/ufc/scoreboard',
    summary: 'https://site.api.espn.com/apis/site/v2/sports/mma/ufc/summary',
    athleteOverview: 'https://site.web.api.espn.com/apis/common/v3/sports/mma/ufc/athletes',
    coreStats: 'https://sports.core.api.espn.com/v2/sports/mma/leagues/ufc/athletes'
  }
};

const SOCCER_COMPETITIONS = {
  'eng.1': { name: 'Premier League', country: 'England' },
  'eng.2': { name: 'Championship', country: 'England' },
  'esp.1': { name: 'La Liga', country: 'Spain' },
  'ger.1': { name: 'Bundesliga', country: 'Germany' },
  'ita.1': { name: 'Serie A', country: 'Italy' },
  'fra.1': { name: 'Ligue 1', country: 'France' },
  'usa.1': { name: 'MLS', country: 'United States' },
  'mex.1': { name: 'Liga MX', country: 'Mexico' },
  'uefa.champions': { name: 'Champions League', country: 'Europe' },
  'uefa.europa': { name: 'Europa League', country: 'Europe' },
  'uefa.europa.conf': { name: 'Conference League', country: 'Europe' },
  'ned.1': { name: 'Eredivisie', country: 'Netherlands' },
  'por.1': { name: 'Primeira Liga', country: 'Portugal' },
  'sco.1': { name: 'Scottish Premiership', country: 'Scotland' },
  'bra.1': { name: 'Brasileirão', country: 'Brazil' },
  'conmebol.libertadores': { name: 'Copa Libertadores', country: 'South America' },
  'usa.nwsl': { name: 'NWSL', country: 'United States' }
};
const DEFAULT_SOCCER_COMPETITION = 'eng.1';

function getLeagueConfig(league, competitionId) {
  if (league !== 'SOCCER') return ENDPOINTS[league];
  const id = Object.prototype.hasOwnProperty.call(SOCCER_COMPETITIONS, competitionId)
    ? competitionId : DEFAULT_SOCCER_COMPETITION;
  const base = 'https://site.api.espn.com/apis/site/v2/sports/soccer/' + id;
  return {
    ...ENDPOINTS.SOCCER,
    leagueSlug: id,
    base,
    scoreboard: base + '/scoreboard',
    summary: base + '/summary',
    teams: base + '/teams',
    standings: 'https://site.api.espn.com/apis/v2/sports/soccer/' + id + '/standings',
    athleteOverview: 'https://site.web.api.espn.com/apis/common/v3/sports/soccer/' + id + '/athletes',
    coreStats: 'https://sports.core.api.espn.com/v2/sports/soccer/leagues/' + id + '/athletes'
  };
}

const SCORE_LEAGUES = ['NBA', 'NFL', 'CBB', 'CFB', 'MLB', 'SOCCER', 'UFC'];
const TEAM_LEAGUES = ['NBA', 'NFL', 'CBB', 'CFB', 'MLB', 'SOCCER'];

// ESPN team directories and team schedules are cached to keep interactive search
// responsive and avoid repeating the same requests while the user types.
const teamDirectoryCache = new Map();
const teamScheduleCache = new Map();
const TEAM_DIRECTORY_TTL_MS = 20 * 60 * 1000;
const TEAM_SCHEDULE_TTL_MS = 5 * 60 * 1000;
const ROSTER_SEASON_STATS_TTL_MS = 30 * 60 * 1000;
const rosterSeasonStatsCache = new Map();
const rosterSeasonStatsInFlight = new Map();

const DEFAULT_SETTINGS = {
  pinned: false,
  refreshIntervalSec: 15,
  theme: 'dark',
  defaultTab: 'LIVE',
  showRecords: true,
  showQuickLeaders: true,
  pinFavoritesFirst: true,
  compactCards: false,
  favorites: []
};

let win = null;
let settings = {};
const streamPlayerWindows = new Map();

const glassMode = 'css';

function sportsAddonConfigFile() {
  return path.join(app.getPath('userData'), 'sportsAddonConfig.json');
}

function assertTrustedMainFrame(event) {
  if (!win || win.isDestroyed() || event.sender !== win.webContents ||
      event.senderFrame !== win.webContents.mainFrame) {
    throw new Error('Untrusted renderer requested stream resolution.');
  }
}

function settingsFile() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function loadSettings() {
  try {
    const raw = JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) || {};
    return Object.assign({}, DEFAULT_SETTINGS, raw);
  } catch (_) {
    return Object.assign({}, DEFAULT_SETTINGS);
  }
}

function saveSettings() {
  try {
    fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
    fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2));
  } catch (_) {}
}

function positionIsVisible(x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  return screen.getAllDisplays().some((d) => {
    const b = d.workArea;
    return x >= b.x - 20 && y >= b.y - 20 && x + WIDTH <= b.x + b.width + 20 && y + HEIGHT <= b.y + b.height + 20;
  });
}

function createWindow() {
  const work = screen.getPrimaryDisplay().workArea;
  const windowWidth = Math.min(WIDTH, Math.max(640, work.width - MARGIN * 2));
  const windowHeight = Math.min(HEIGHT, Math.max(480, work.height - MARGIN * 2));
  let { x, y } = settings;
  const savedVisible = Number.isFinite(x) && Number.isFinite(y) && screen.getAllDisplays().some((d) => {
    const b = d.workArea; return x >= b.x - 20 && y >= b.y - 20 && x + windowWidth <= b.x + b.width + 20 && y + windowHeight <= b.y + b.height + 20;
  });
  if (!savedVisible) {
    x = work.x + Math.round((work.width - windowWidth) / 2);
    y = work.y + Math.round((work.height - windowHeight) / 2);
  }

  const options = {
    width: windowWidth,
    height: windowHeight,
    minWidth: Math.min(640, windowWidth),
    minHeight: Math.min(480, windowHeight),
    x,
    y,
    useContentSize: true,
    frame: false,
    resizable: true,
    maximizable: true,
    minimizable: true,
    fullscreenable: true,
    // Keep Scores and Streams visible in the Windows taskbar, including expanded view.
    skipTaskbar: false,
    show: false,
    title: 'Scores and Streams',
    alwaysOnTop: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false
    }
  };
win = new BrowserWindow(options);
  win.setMenuBarVisibility(false);

  win.loadFile(path.join(__dirname, 'index.html'), { query: { mode: 'css' } });
  win.once('ready-to-show', () => {
    if (!win || win.isDestroyed()) return;
    try { if (win.isMinimized()) win.restore(); } catch (_) {}
    win.setResizable(true);
    win.setMinimumSize(Math.min(640, windowWidth), Math.min(480, windowHeight));
    win.setPosition(x, y, false);
    win.setAlwaysOnTop(false);
    win.showInactive();
  });

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('enter-full-screen', () => { if (win && !win.isDestroyed()) win.webContents.send('win:fullscreen-changed', true); });
  win.on('leave-full-screen', () => {
    if (!win || win.isDestroyed()) return;

    const target = win;
    target.webContents.send("win:fullscreen-changed", false);

    const restoreBounds = preFullscreenBounds;
    const restoreMaximized = preFullscreenWasMaximized;

    preFullscreenBounds = null;
    preFullscreenWasMaximized = false;

    try {
      target.setResizable(true);

      if (restoreMaximized) {
        target.maximize();
      } else if (
        restoreBounds &&
        Number.isFinite(restoreBounds.width) &&
        Number.isFinite(restoreBounds.height)
      ) {
        target.setBounds(restoreBounds, false);
      }
    } catch (_) {}
  });

  let moveTimer = null;
  win.on('move', () => {
    clearTimeout(moveTimer);
    moveTimer = setTimeout(() => {
      if (!win || win.isDestroyed()) return;
      const [px, py] = win.getPosition();
      settings.x = px;
      settings.y = py;
      saveSettings();
    }, 400);
  });

  win.on('closed', () => {
    win = null;
  });
}

function sanitizeStreamPlayerPayload(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new TypeError('Stream player details are missing.');
  }

  if (!Array.isArray(payload.streams) || !payload.streams.length) {
    throw new TypeError('No stream sources were provided.');
  }

  const streams = payload.streams.slice(0, 12).map((stream, index) => {
    if (!stream || typeof stream !== 'object') {
      throw new TypeError(`Stream ${index + 1} is invalid.`);
    }

    let url;

    try {
      url = new URL(String(stream.url || ''));
    } catch (_) {
      throw new TypeError(`Stream ${index + 1} has an invalid URL.`);
    }

    if (!['https:', 'http:'].includes(url.protocol)) {
      throw new TypeError(`Stream ${index + 1} must use HTTP or HTTPS.`);
    }

    if (url.username || url.password) {
      throw new TypeError(`Stream ${index + 1} contains embedded credentials.`);
    }

    const rawType = String(stream.type || '').toLowerCase();

    const type = ['hls', 'dash', 'file', 'auto'].includes(rawType)
      ? rawType
      : 'auto';

    const rawMime = String(stream.mimeType || '').trim().toLowerCase();

    const mimeType = /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(rawMime)
      ? rawMime
      : '';

    const headers = {};

    if (stream.headers && typeof stream.headers === 'object' &&
        !Array.isArray(stream.headers)) {
      for (const [key, value] of Object.entries(stream.headers)) {
        if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,80}$/.test(key)) continue;

        if ([
          'host',
          'content-length',
          'connection',
          'origin',
          'referer'
        ].includes(key.toLowerCase())) continue;

        if (typeof value !== 'string' && typeof value !== 'number') continue;

        headers[key] = String(value).slice(0, 2048);
      }
    }

    return {
      name: String(stream.name || `Stream ${index + 1}`).slice(0, 120),
      resolution: String(stream.resolution || 'Unknown').slice(0, 24),
      url: url.toString(),
      type,
      mimeType,
      headers
    };
  });

  const requestedIndex = Number(payload.selectedIndex);

  const selectedIndex =
    Number.isInteger(requestedIndex) &&
    requestedIndex >= 0 &&
    requestedIndex < streams.length
      ? requestedIndex
      : 0;

  const league = String(payload.league || '').toUpperCase();

  const allowedLeagues = new Set([
    'NBA', 'NFL', 'CBB', 'CFB', 'MLB', 'SOCCER', 'UFC'
  ]);

  return {
    title: String(payload.title || 'Live game').slice(0, 180),
    gameId: String(payload.gameId || '').slice(0, 80),
    league: allowedLeagues.has(league) ? league : '',
    streams,
    selectedIndex,
    fullscreen: payload.fullscreen === true
  };
}

async function createStreamPlayerWindow(payload, ownerContents) {
  const owner = win && !win.isDestroyed() ? win : undefined;
  const targetDisplay = owner
    ? screen.getDisplayMatching(owner.getBounds())
    : screen.getPrimaryDisplay();
  const bounds = targetDisplay.workArea;
  const player = new BrowserWindow({
    // This is intentionally an independent top-level window, not a child of
    // the Scores and Streams widget. It can be resized, maximized, moved, or closed
    // without changing the main widget window.
    width: Math.min(1280, bounds.width),
    height: Math.min(800, bounds.height),
    minWidth: 560,
    minHeight: 360,
    x: bounds.x + Math.max(0, Math.round((bounds.width - Math.min(1280, bounds.width)) / 2)),
    y: bounds.y + Math.max(0, Math.round((bounds.height - Math.min(800, bounds.height)) / 2)),
    show: false,
    frame: true,
    resizable: true,
    maximizable: true,
    minimizable: true,
    autoHideMenuBar: true,
    fullscreenable: true,
    backgroundColor: '#050608',
    title: `Scores and Streams Live · ${payload.title}`,
    webPreferences: {
      preload: path.join(__dirname, 'stream-player-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false
    }
  });

  streamPlayerWindows.set(player, {
    ownerContents,
    returnPayload: {
      title: payload.title,
      gameId: payload.gameId,
      league: payload.league,
      streams: payload.streams,
      selectedIndex: payload.selectedIndex
    }
  });
  player.setMenuBarVisibility(false);
  player.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  player.webContents.on('will-navigate', (event) => event.preventDefault());
  player.on('enter-full-screen', () => {
    if (!player.isDestroyed()) player.webContents.send('stream-player:fullscreen-change', true);
  });
  player.on('leave-full-screen', () => {
    if (!player.isDestroyed()) player.webContents.send('stream-player:fullscreen-change', false);
  });
  player.on('closed', () => {
    streamPlayerWindows.delete(player);
  });

  try {
    await player.loadFile(path.join(__dirname, 'stream-player.html'));
    if (player.isDestroyed()) throw new Error('The stream player window was closed before it finished opening.');
    player.webContents.send('stream-player:init', payload);
    player.show();
    if (payload.fullscreen) {
      // Native Electron fullscreen covers the entire display, including the
      // Windows taskbar; this is intentionally separate from widget expand.
      player.setFullScreen(true);
    }
    return player;
  } catch (error) {
    if (!player.isDestroyed()) player.destroy();
    streamPlayerWindows.delete(player);
    throw error;
  }
}

function getStreamPlayerForEvent(event) {
  for (const player of streamPlayerWindows.keys()) {
    if (!player.isDestroyed() && player.webContents === event.sender) return player;
  }
  return null;
}



const apiResponseCache = new Map();
const API_CACHE_TTL_MS = 12 * 1000;

async function fetchJson(url) {
  const cacheKey = String(url || '').replace(/([?&])_t=\d+(&?)/, (_, p1, p2) => (p2 ? p1 : ''));
  const now = Date.now();
  pruneCache(apiResponseCache, 1600, now);
  const cached = getCacheEntry(apiResponseCache, cacheKey, now);
  if (cached && (cached.pending === true || cached.expiresAt > now)) return cached.promise;

  const requestPromise = (async () => {
    const res = await net.fetch(url, {
      headers: {
        Accept: 'application/json',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache'
      },
      signal: AbortSignal.timeout(12000)
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  })();

  const cacheEntry = { promise: requestPromise, expiresAt: now + API_CACHE_TTL_MS, pending: true };
  setCacheEntry(apiResponseCache, cacheKey, cacheEntry, 1600, now);
  try {
    return await requestPromise;
  } catch (err) {
    if (apiResponseCache.get(cacheKey) === cacheEntry) apiResponseCache.delete(cacheKey);
    throw err;
  } finally {
    cacheEntry.pending = false;
    pruneCache(apiResponseCache, 1600);
  }
}

const wikipediaPlayerPhotoCache = new Map();
const WIKIPEDIA_PLAYER_PHOTO_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function normalizePlayerPhotoName(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/ +/g, ' ');
}

async function lookupWikipediaPlayerPhoto(playerName, teamName = '') {
  const name = String(playerName || '').trim();
  if (!name || name.length < 4) return '';

  const normalizedName = normalizePlayerPhotoName(name);
  const cacheKey = normalizedName + '|' + normalizePlayerPhotoName(teamName);
  const cached = getCacheEntry(wikipediaPlayerPhotoCache, cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.url || '';

  const titleCandidates = [...new Set([
    name,
    name.normalize('NFD').replace(/[\u0300-\u036f]/g, ''),
    name.replace(/\s+/g, ' ').trim()
  ].filter(Boolean))];

  let imageUrl = '';
  for (const title of titleCandidates) {
    try {
      const pageTitle = encodeURIComponent(title.replace(/\s+/g, '_'));
      const url = 'https://en.wikipedia.org/api/rest_v1/page/summary/' + pageTitle;
      const response = await net.fetch(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'ScoresAndStreams/1.0 (player profile image lookup)'
        },
        signal: AbortSignal.timeout(6500)
      });
      if (!response.ok) continue;

      const page = await response.json();
      if (!page || page.type === 'disambiguation') continue;

      const returnedTitle = normalizePlayerPhotoName(
        page.titles && (page.titles.normalized || page.titles.canonical) || page.title
      );
      const requestedTokens = normalizedName.split(' ').filter((token) => token.length > 1);
      const returnedTokens = returnedTitle.split(' ');
      const exactMatch = returnedTitle === normalizedName;
      const strongTokenMatch = requestedTokens.length >= 2 &&
        requestedTokens.every((token) => returnedTokens.includes(token));
      if (!exactMatch && !strongTokenMatch) continue;

      const description = String(page.description || '').toLowerCase();
      const extract = String(page.extract || '').toLowerCase();
      const sportContext = /footballer|football player|soccer|association football|athlete|sportsperson/.test(description + ' ' + extract);
      if (!sportContext && !exactMatch) continue;

      const candidates = [
        page.originalimage && page.originalimage.source,
        page.thumbnail && page.thumbnail.source
      ].filter((value) => typeof value === 'string' && /^https:\/\/(?:upload|thumb)\.wikimedia\.org\//i.test(value));

      if (candidates.length) {
        imageUrl = candidates[0];
        break;
      }
    } catch (_) {
      // Continue to the next title variant; photo lookup must never block stats.
    }
  }

  setCacheEntry(wikipediaPlayerPhotoCache, cacheKey, {
    url: imageUrl,
    expiresAt: Date.now() + (imageUrl ? WIKIPEDIA_PLAYER_PHOTO_TTL_MS : 60 * 60 * 1000)
  }, 500);
  return imageUrl;
}

async function resolveCoreApiLink(value) {
  if (!value || typeof value !== 'object') return value;
  const ref = String(value.$ref || value.href || '').trim();
  if (!ref) return value;

  try {
    const url = new URL(ref);
    if (url.protocol !== 'https:' ||
        !['sports.core.api.espn.com', 'site.web.api.espn.com', 'site.api.espn.com'].includes(url.hostname)) {
      return value;
    }
    return await fetchJson(url.toString());
  } catch (_) {
    return value;
  }
}

async function resolveUfcEventReferences(entry) {
  async function expandContainer(value, depth = 0) {
    let resolved = await resolveCoreApiLink(value);
    if (!resolved || typeof resolved !== 'object' || Array.isArray(resolved) || depth > 2) {
      return resolved;
    }

    resolved = { ...resolved };
    const objectKeys = [
      'event', 'competition', 'opponent', 'opponentAthlete',
      'athlete', 'competitor', 'winner', 'homeCompetitor', 'awayCompetitor'
    ];

    for (const key of objectKeys) {
      if (resolved[key] && typeof resolved[key] === 'object') {
        resolved[key] = await resolveCoreApiLink(resolved[key]);
      }
    }

    for (const key of ['competitions', 'competitors', 'opponents', 'events']) {
      if (!Array.isArray(resolved[key])) continue;
      const expanded = [];
      for (let index = 0; index < resolved[key].length; index += 6) {
        const batch = await Promise.all(
          resolved[key].slice(index, index + 6).map((item) => expandContainer(item, depth + 1))
        );
        expanded.push(...batch);
      }
      resolved[key] = expanded;
    }

    return resolved;
  }

  return expandContainer(entry);
}

async function fetchCoreAthleteCollection(url, maxItems = 80) {
  const payload = await fetchJson(url);
  if (!payload || typeof payload !== 'object') return payload;

  const collectionKey = ['items', 'events', 'records', 'entries', 'results']
    .find((key) => Array.isArray(payload[key]));
  if (!collectionKey) return payload;

  const source = payload[collectionKey].slice(0, maxItems);
  const resolved = [];
  for (let index = 0; index < source.length; index += 6) {
    const batch = await Promise.all(
      source.slice(index, index + 6).map(resolveUfcEventReferences)
    );
    resolved.push(...batch);
  }

  return { ...payload, [collectionKey]: resolved };
}

function findUfcRecordSummary(payload) {
  if (!payload) return '';
  const candidates = [];

  function visit(value, depth = 0) {
    if (depth > 5 || value == null) return;
    if (Array.isArray(value)) {
      value.slice(0, 100).forEach((item) => visit(item, depth + 1));
      return;
    }
    if (typeof value !== 'object') return;

    const summary = value.summary || value.displayValue || value.recordSummary ||
      value.record || value.value || value.text;
    if (summary !== undefined && summary !== null && String(summary).trim()) {
      const label = [
        value.type?.name, value.type?.displayName, value.type,
        value.name, value.displayName, value.category
      ].map((part) => typeof part === 'object'
        ? (part.displayName || part.name || part.text || '')
        : String(part || '')
      ).join(' ').toLowerCase();

      candidates.push({
        value: typeof summary === 'object'
          ? (summary.summary || summary.displayValue || summary.value || summary.text || '')
          : summary,
        score: /overall|total|career|professional/.test(label) ? 10 : 0
      });
    }

    for (const key of ['items', 'records', 'record', 'categories', 'statistics', 'stats', 'career', 'total']) {
      if (value[key] !== undefined) visit(value[key], depth + 1);
    }
  }

  visit(payload);
  candidates.sort((a, b) => b.score - a.score);
  return candidates.length ? String(candidates[0].value || '').trim() : '';
}

function normalizeUfcFightHistory(sources, athleteId, athleteName) {
  const entries = [];
  const seenObjects = new Set();

  function collect(value, depth = 0) {
    if (depth > 6 || value == null) return;
    if (Array.isArray(value)) {
      value.slice(0, 120).forEach((item) => collect(item, depth + 1));
      return;
    }
    if (typeof value !== 'object' || seenObjects.has(value)) return;
    seenObjects.add(value);

    const fightKeys = [
      'eventId', 'event', 'competition', 'competitions', 'opponent', 'opponentAthlete',
      'gameResult', 'winLoss', 'fightResult', 'method', 'finish',
      'competitors', 'eventName', 'fightDate'
    ];
    if (fightKeys.some((key) => value[key] !== undefined && value[key] !== null)) {
      entries.push(value);
    }

    for (const key of [
      'items', 'events', 'eventLog', 'fightHistory', 'fights',
      'entries', 'results', 'seasonTypes', 'categories', 'gamelog'
    ]) {
      if (value[key] !== undefined) {
        const child = value[key];
        if (key === 'events' && child && typeof child === 'object' && !Array.isArray(child)) {
          Object.values(child).slice(0, 120).forEach((item) => collect(item, depth + 1));
        } else {
          collect(child, depth + 1);
        }
      }
    }
  }

  (Array.isArray(sources) ? sources : [sources]).forEach((source) => collect(source));

  const id = String(athleteId || '');
  const normalizedName = String(athleteName || '').trim().toLowerCase();
  const readText = (...values) => {
    for (const value of values) {
      if (value === null || value === undefined) continue;
      if (typeof value === 'object') {
        const nested = value.displayValue ?? value.summary ?? value.displayName ??
          value.fullName ?? value.shortName ?? value.name ?? value.text ??
          value.abbreviation ?? value.value;
        if (nested !== null && nested !== undefined && String(nested).trim()) {
          return String(nested).trim();
        }
        continue;
      }
      if (String(value).trim()) return String(value).trim();
    }
    return '';
  };

  const rows = [];
  const seen = new Set();

  for (const entry of entries) {
    const event = entry.event || entry.game || entry.eventInfo || entry.contest || {};
    const competition = entry.competition ||
      (Array.isArray(entry.competitions) ? entry.competitions[0] : null) ||
      (Array.isArray(event.competitions) ? event.competitions[0] : null) ||
      event;
    const competitors = Array.isArray(entry.competitors)
      ? entry.competitors
      : Array.isArray(competition?.competitors)
        ? competition.competitors
        : Array.isArray(event.competitors)
          ? event.competitors
          : [];

    const ownCompetitor = competitors.find((competitor) => {
      const athlete = competitor?.athlete || competitor?.player || competitor;
      const competitorId = String(athlete?.id || competitor?.athleteId || '');
      const competitorName = readText(athlete?.displayName, athlete?.fullName, athlete?.name).toLowerCase();
      return (id && competitorId === id) || (normalizedName && competitorName === normalizedName);
    });

    const otherCompetitor = competitors.find((competitor) => competitor !== ownCompetitor);
    const otherAthlete = otherCompetitor?.athlete || otherCompetitor?.player || otherCompetitor;

    const opponent = entry.opponent || entry.opponentAthlete ||
      entry.opposingAthlete || entry.opponentName || otherAthlete || {};
    const opponentName = readText(
      opponent?.athlete, opponent?.player,
      opponent?.displayName, opponent?.fullName, opponent?.name,
      opponent?.shortName, opponent?.abbreviation,
      typeof opponent === 'string' ? opponent : ''
    );

    const resultText = readText(
      entry.winLoss, entry.gameResult, entry.fightResult,
      entry.athleteResult, entry.outcome, entry.result,
      ownCompetitor?.result, ownCompetitor?.outcome
    );
    let winLoss = '';
    if (/^(w|win|won)\b/i.test(resultText)) winLoss = 'W';
    else if (/^(l|loss|lost)\b/i.test(resultText)) winLoss = 'L';
    else if (/draw|tie/i.test(resultText)) winLoss = 'D';
    else if (/no contest|\bnc\b/i.test(resultText)) winLoss = 'NC';

    if (!winLoss && ownCompetitor && otherCompetitor) {
      const winner = competitors.find((competitor) => competitor.winner === true || competitor.isWinner === true);
      if (winner) winLoss = winner === ownCompetitor ? 'W' : 'L';
    }

    const eventName = readText(
      entry.eventName, entry.eventTitle, entry.cardName,
      event.name, event.shortName, event.displayName,
      competition.name, competition.shortName, competition.displayName,
      entry.name, entry.title
    );
    const rawDate = readText(
      entry.date, entry.displayDate, entry.gameDate, entry.fightDate,
      event.date, event.startDate, competition.date, competition.startDate
    );
    let date = rawDate;
    if (rawDate) {
      const parsed = new Date(rawDate);
      if (!Number.isNaN(parsed.getTime())) {
        date = parsed.toLocaleDateString('en-US', {
          month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'
        });
      }
    }

    const method = readText(
      entry.method, entry.finish, entry.methodName,
      entry.resultDescription, entry.resultDetail,
      entry.outcome?.description, entry.outcome?.detail,
      entry.competitorResult?.description
    );
    const round = readText(entry.round, entry.roundNumber, entry.period, entry.rounds);
    const time = readText(entry.time, entry.fightTime, entry.timeRemaining, entry.duration);
    const phase = [
      round ? (/round/i.test(round) ? round : 'Round ' + round) : '',
      time
    ].filter(Boolean).join(' · ');
    const idKey = readText(entry.id, entry.eventId, event.id, competition.id);
    const key = [idKey, date, opponentName, eventName].join('|').toLowerCase();

    if (!opponentName && !eventName && !date) continue;
    if (seen.has(key)) continue;
    seen.add(key);

    rows.push({
      id: idKey,
      date,
      eventName,
      opponent: opponentName || 'Opponent not listed',
      winLoss,
      result: winLoss || resultText,
      method,
      phase,
      round,
      time,
      score: readText(entry.score, entry.displayResult, entry.details)
    });
  }

  rows.sort((a, b) => {
    const da = Date.parse(a.date || '') || 0;
    const db = Date.parse(b.date || '') || 0;
    return db - da;
  });
  return rows.slice(0, 75);
}

const scoreboardCache = new Map();
// Shared server-side matchup cache. Today's score/status snapshots refresh
// frequently; future and completed schedules remain reusable for much longer.
const SCOREBOARD_CACHE_TTL_MS = 8 * 1000;
const SCOREBOARD_STALE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function scoreboardFreshTtl(dateStr) {
  const value = String(dateStr || '');
  if (/^\d{6}$/.test(value)) return 10 * 60 * 1000;
  if (!/^\d{8}$/.test(value)) return SCOREBOARD_CACHE_TTL_MS;

  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const yesterdayDate = new Date(todayUtc - 24 * 60 * 60 * 1000);
  const yesterday = `${yesterdayDate.getUTCFullYear()}${String(yesterdayDate.getUTCMonth() + 1).padStart(2, '0')}${String(yesterdayDate.getUTCDate()).padStart(2, '0')}`;
  // Treat yesterday as active too, because users' local calendar day can lag
  // UTC by up to a full day. Only older dates get the long completed-game TTL.
  if (value < yesterday) return 24 * 60 * 60 * 1000;
  return SCOREBOARD_CACHE_TTL_MS;
}

function loadLeague(league, dateStr, competitionId) {
  const key = `${league}:${dateStr || 'today'}:${league === 'SOCCER' ? (competitionId || DEFAULT_SOCCER_COMPETITION) : ''}`;
  const now = Date.now();
  const freshTtl = scoreboardFreshTtl(dateStr);
  let cached = scoreboardCache.get(key);

  if (cached && cached.value && cached.staleUntil > now) {
    if (cached.expiresAt > now || cached.promise) return Promise.resolve(cached.value);

    // Stale-while-revalidate lets every user reuse the matchup list instantly
    // while one shared background request refreshes the changing score fields.
    const entry = cached;
    entry.promise = fetchLeagueScoreboard(league, dateStr, competitionId).then((games) => {
      entry.value = games;
      entry.expiresAt = Date.now() + freshTtl;
      entry.staleUntil = Date.now() + SCOREBOARD_STALE_TTL_MS;
      entry.promise = null;
      return games;
    }).catch((error) => {
      entry.promise = null;
      entry.expiresAt = Date.now() + Math.min(freshTtl, 30 * 1000);
      console.warn(`Scoreboard background refresh failed for ${key}:`, error && error.message || error);
      return entry.value;
    });
    return Promise.resolve(entry.value);
  }

  if (cached && cached.promise) return cached.promise;

  const entry = { value: null, promise: null, expiresAt: 0, staleUntil: 0 };
  const promise = fetchLeagueScoreboard(league, dateStr, competitionId).then((games) => {
    entry.value = games;
    entry.expiresAt = Date.now() + freshTtl;
    entry.staleUntil = Date.now() + SCOREBOARD_STALE_TTL_MS;
    entry.promise = null;
    return games;
  }).catch((error) => {
    if (scoreboardCache.get(key) === entry) scoreboardCache.delete(key);
    throw error;
  });
  entry.promise = promise;
  scoreboardCache.set(key, entry);

  if (scoreboardCache.size > 1800) {
    for (const [cacheKey, item] of scoreboardCache) {
      if (item.staleUntil && item.staleUntil <= now) scoreboardCache.delete(cacheKey);
    }
    while (scoreboardCache.size > 1800) {
      const oldestKey = scoreboardCache.keys().next().value;
      if (!oldestKey) break;
      scoreboardCache.delete(oldestKey);
    }
  }
  return promise;
}

async function fetchLeagueScoreboard(league, dateStr, competitionId) {
  const config = getLeagueConfig(league, competitionId);
  const base = config && config.scoreboard;
  if (!base) throw new Error('Unknown league: ' + league);

  // College scoreboards can contain far more fixtures than pro leagues on a
  // single date. ESPN's default page size can omit live games later in its
  // event list, which makes the Live page incomplete even though team
  // schedule search can still find those same games.
  const params = new URLSearchParams();
  if (dateStr && /^(?:\d{6}|\d{8})(?:-\d{8})?$/.test(dateStr)) params.set('dates', dateStr);

  // ESPN's men's college basketball scoreboard defaults to a narrower event
  // group and can omit Division I matchups such as LSU vs. New Orleans.
  // Match the broader query path used by game search so the main Live/Home
  // scoreboard receives the same full Division I event set.
  if (league === 'CBB') {
    params.set('groups', '50');
    params.set('limit', '1000');
  } else if (league === 'CFB') {
    params.set('limit', '500');
  } else if (String(dateStr || '').length === 6 || String(dateStr || '').includes('-')) {
    // Month calendar requests use ESPN's YYYYMM form. Ask for enough events
    // to include the full schedule for the month.
    params.set('limit', '1000');
  }

  params.set('_t', String(Date.now()));

  const json = await fetchJson(base + '?' + params.toString());
  const games = normalizeScoreboard(json, league);
  if (league === 'SOCCER') {
    const id = config.leagueSlug;
    const competition = SOCCER_COMPETITIONS[id];
    for (const game of games) { game.competitionId = id; game.competitionName = competition ? competition.name : 'Soccer'; }
  }
  indexPlayersFromGames(games, league);
  return games;
}

async function loadSummary(league, eventId, competitionId) {
  const config = getLeagueConfig(league, competitionId);
  const base = config && config.summary;
  if (!base) throw new Error('Unknown league: ' + league);
  const url = `${base}?event=${encodeURIComponent(eventId)}&_t=${Date.now()}`;
  const json = await fetchJson(url);
  const summary = normalizeSummary(json, league);

  // If ESPN's event summary omits injuries (common pregame), backfill from team/league injury feeds
  if (league !== 'SOCCER' && (!Array.isArray(summary.injuries) || !summary.injuries.length)) {
    const comp = json && json.header && json.header.competitions && json.header.competitions[0];
    const competitors = (comp && comp.competitors) || [];
    const teamBlocks = await Promise.all(
      competitors.map(async (c) => {
        const t = c && c.team;
        if (!t || !t.id) return null;
        try {
          const extras = await loadTeamExtras(league, String(t.id), {
            id: String(t.id),
            abbr: t.abbreviation || '',
            name: t.displayName || t.shortDisplayName || ''
          });
          const entries = injuryEntries(extras && extras.injuries);
          return entries.length ? { team: t, injuries: entries } : null;
        } catch (_) {
          return null;
        }
      })
    );
    summary.injuries = teamBlocks.filter(Boolean);
  }

  return summary;
}

async function loadRosterSeasonStats(league, athleteId, competitionId) {
  const ep = getLeagueConfig(league, competitionId);
  if (!ep || !ep.athleteOverview || !athleteId) return null;
  const key = `${league}:${competitionId || ''}:${athleteId}`;
  const cached = getCacheEntry(rosterSeasonStatsCache, key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  // Team pages can be opened from multiple search results or favorite cards.
  // Share one in-flight lookup per athlete to avoid duplicate ESPN requests.
  const pending = rosterSeasonStatsInFlight.get(key);
  if (pending) return pending;

  const task = (async () => {
    let overviewJson = null;
    let statsJson = null;
    let coreStatsJson = null;
    let value = null;

    const hasUsableStats = (result) => !!(
      result &&
      Array.isArray(result.labels) &&
      Array.isArray(result.values) &&
      result.values.some((item) => item !== null && item !== undefined &&
        String(item).trim() !== '' && String(item).trim() !== '—')
    );

    try {
      overviewJson = await fetchJson(`${ep.athleteOverview}/${encodeURIComponent(athleteId)}/overview`);
      value = normalizeRosterSeasonStats(overviewJson);
    } catch (_) {
      // Continue to the stats endpoint; some ESPN athletes do not expose /overview.
    }

    if (!hasUsableStats(value)) {
      try {
        statsJson = await fetchJson(`${ep.athleteOverview}/${encodeURIComponent(athleteId)}/stats`);
      } catch (_) {
        // The Core API below is the last fallback.
      }
      value = normalizeRosterSeasonStats(overviewJson, statsJson);
    }

    if (!hasUsableStats(value) && ep.coreStats) {
      try {
        coreStatsJson = await fetchJson(`${ep.coreStats}/${encodeURIComponent(athleteId)}/statistics`);
      } catch (_) {
        // Individual players can legitimately have no published season stats.
      }
      value = normalizeRosterSeasonStats(overviewJson, statsJson, coreStatsJson);
    }

    const ttl = hasUsableStats(value)
      ? ROSTER_SEASON_STATS_TTL_MS
      : 2 * 60 * 1000; // Retry unavailable/new-season stats sooner.
    setCacheEntry(rosterSeasonStatsCache, key, { value, expiresAt: Date.now() + ttl }, 8000);
    return value;
  })().finally(() => {
    rosterSeasonStatsInFlight.delete(key);
  });

  rosterSeasonStatsInFlight.set(key, task);
  return task;
}

async function enrichBasketballRosterWithSeasonStats(league, roster) {
  if (!['NBA', 'CBB'].includes(String(league || '').toUpperCase()) || !roster.length) return roster;

  // Limit concurrent ESPN athlete requests so opening a pregame roster does not
  // flood ESPN or delay the compact widget. The roster is still usable if a
  // player has no published statistics yet (season opener / newly signed player).
  let cursor = 0;
  const workerCount = Math.min(4, roster.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (cursor < roster.length) {
      const index = cursor++;
      const player = roster[index];
      player.seasonStats = await loadRosterSeasonStats(league, player.id);
    }
  });
  await Promise.all(workers);
  return roster;
}

async function loadRoster(league, teamId, competitionId) {
  const config = getLeagueConfig(league, competitionId);
  const base = config && config.teams;
  if (!base) throw new Error('Unknown league: ' + league);
  const url = `${base}/${encodeURIComponent(teamId)}/roster`;
  const json = await fetchJson(url);
  const roster = normalizeRoster(json);
  for (const p of roster) {
    if (!p.headshot) p.headshot = buildDefaultHeadshotUrl(league, p.id);
    registerPlayerInDatabase({
      id: p.id,
      name: p.fullName || p.name,
      league,
      position: p.position,
      jersey: p.jersey,
      headshot: p.headshot
    });
  }
  return enrichBasketballRosterWithSeasonStats(league, roster);
}

const playerDatabase = new Map();

function buildDefaultHeadshotUrl(league, athleteId) {
  const id = String(athleteId || '').replace(/[^0-9]/g, '');
  const lg = String(league || '').toUpperCase();
  if (!id) return '';
  if (lg === 'NBA') return `https://a.espncdn.com/i/headshots/nba/players/full/${id}.png`;
  if (lg === 'NFL') return `https://a.espncdn.com/i/headshots/nfl/players/full/${id}.png`;
  if (lg === 'MLB') return `https://a.espncdn.com/i/headshots/mlb/players/full/${id}.png`;
  if (lg === 'CBB') return `https://a.espncdn.com/i/headshots/mens-college-basketball/players/full/${id}.png`;
  if (lg === 'CFB') return `https://a.espncdn.com/i/headshots/college-football/players/full/${id}.png`;
  if (lg === 'SOCCER') return `https://a.espncdn.com/i/headshots/soccer/players/full/${id}.png`;
  if (lg === 'UFC') return `https://a.espncdn.com/i/headshots/mma/players/full/${id}.png`;
  return '';
}

function registerPlayerInDatabase(player) {
  if (!player || !player.id || !player.name) return;
  const lg = String(player.league || '').toUpperCase();
  const id = String(player.id).replace(/[^0-9]/g, '');
  if (!id || !SCORE_LEAGUES.includes(lg)) return;
  const key = `${lg}:${id}`;
  const existing = getCacheEntry(playerDatabase, key) || {};
  const headshot = player.headshot || existing.headshot || buildDefaultHeadshotUrl(lg, id);
  setCacheEntry(playerDatabase, key, {
    id,
    name: player.name || existing.name || '',
    league: lg,
    position: player.position || existing.position || '',
    jersey: player.jersey || existing.jersey || '',
    team: player.team || existing.team || '',
    teamAbbr: player.teamAbbr || existing.teamAbbr || '',
    headshot
  }, 12000);
}

function indexPlayersFromGames(games, league) {
  for (const g of games || []) {
    if (league === 'UFC') {
      for (const fighter of [g.away, g.home]) {
        if (fighter && fighter.id) {
          const hs = fighter.logo || buildDefaultHeadshotUrl('UFC', fighter.id);
          fighter.logo = hs;
          registerPlayerInDatabase({
            id: fighter.id,
            name: fighter.fullName || fighter.name,
            league: 'UFC',
            position: g.boutClass || 'UFC Fighter',
            team: fighter.record ? `Record: ${fighter.record}` : 'UFC',
            headshot: hs
          });
        }
      }
      continue;
    }
    const pools = []
      .concat(g.gameLeaders || [])
      .concat((g.away && g.away.leaders) || [])
      .concat((g.home && g.home.leaders) || []);
    for (const l of pools) {
      if (!l || !l.id) continue;
      if (!l.headshot) l.headshot = buildDefaultHeadshotUrl(league, l.id);
      registerPlayerInDatabase({
        id: l.id,
        name: l.fullName || l.name,
        league,
        position: l.position || '',
        teamAbbr: l.team || '',
        headshot: l.headshot
      });
    }
  }
}

function normalizeUfcFighterProfile(
  bio,
  coreBio,
  dbEntry,
  profile,
  statsJson,
  coreStatsJson,
  recordsJson
) {
  bio = bio || {};
  coreBio = coreBio || {};
  dbEntry = dbEntry || {};
  profile = profile || {};

  function readValue() {
    for (const value of arguments) {
      if (value === null || value === undefined) continue;

      if (typeof value === 'object') {
        const nested =
          value.displayValue ??
          value.text ??
          value.shortDisplayName ??
          value.displayName ??
          value.summary ??
          value.name ??
          value.value;

        if (nested !== null && nested !== undefined) {
          const text = String(nested).trim();

          if (text && text !== '[object Object]') {
            return text;
          }
        }

        continue;
      }

      const text = String(value).trim();

      if (text && text !== '[object Object]') {
        return text;
      }
    }

    return '';
  }

  const databaseTeam = String(dbEntry.team || '');

  const recordFromDatabase =
    databaseTeam.match(
      /\b\d{1,3}\s*-\s*\d{1,3}(?:\s*-\s*\d{1,3})?(?:\s*-\s*\d{1,3})?\b/
    );

  const bioRecords = Array.isArray(bio.records) ? bio.records : [];
  const coreRecords = Array.isArray(coreBio.records) ? coreBio.records : [];
  const allEmbeddedRecords = bioRecords.concat(coreRecords);
  const preferredEmbeddedRecord = allEmbeddedRecords.find((item) =>
    /overall|total|career|professional/i.test(
      [item.type, item.name, item.displayName, item.abbreviation]
        .map((value) => typeof value === 'object' ? (value.name || value.displayName || '') : String(value || ''))
        .join(' ')
    )
  ) || allEmbeddedRecords[0] || null;
  const endpointRecord = findUfcRecordSummary(recordsJson);
  const record = readValue(
    bio.recordSummary,
    bio.record,
    preferredEmbeddedRecord && preferredEmbeddedRecord.summary,
    preferredEmbeddedRecord && preferredEmbeddedRecord.displayValue,
    coreBio.recordSummary,
    coreBio.record,
    endpointRecord,
    recordFromDatabase && recordFromDatabase[0],
    profile.meta && profile.meta.experience
  );

  const rankSource = readValue(
    bio.currentRank,
    bio.rank,
    bio.ranking,
    coreBio.currentRank,
    coreBio.rank
  );

  const databaseRank = databaseTeam.match(/#\s*(\d+)/);
  const rankMatch = rankSource.match(/\d+/);

  const rank = rankMatch
    ? Number(rankMatch[0])
    : databaseRank
      ? Number(databaseRank[1])
      : null;

  const champion =
    bio.isChampion === true ||
    coreBio.isChampion === true ||
    /\bchampion\b/i.test(databaseTeam) ||
    /\bchampion\b/i.test(rankSource);

  let weightClass = readValue(
    bio.weightClass,
    bio.division,
    bio.position,
    coreBio.weightClass,
    coreBio.position,
    dbEntry.position
  );

  weightClass = weightClass.replace(/\s+Bout$/i, '').trim();

  if (/^UFC Fighter$/i.test(weightClass)) {
    weightClass = '';
  }

  const birthPlace =
    bio.birthPlace ||
    coreBio.birthPlace ||
    {};

  const birthplace = readValue(
    birthPlace.fullText,
    birthPlace.displayName,
    birthPlace.city && [
      birthPlace.city,
      birthPlace.state,
      birthPlace.country
    ].filter(Boolean).join(', ')
  );

  const nationality = readValue(
    bio.citizenship,
    bio.nationality,
    coreBio.citizenship,
    coreBio.nationality,
    birthPlace.country
  );

  const height = readValue(
    bio.displayHeight,
    coreBio.displayHeight,
    bio.height,
    coreBio.height
  );

  const weight = readValue(
    bio.displayWeight,
    coreBio.displayWeight,
    bio.weight,
    coreBio.weight
  );

  const reach = readValue(
    bio.displayReach,
    coreBio.displayReach,
    bio.reach,
    coreBio.reach
  );

  const stance = readValue(
    bio.stance,
    coreBio.stance
  );

  const age = readValue(
    bio.age,
    coreBio.age
  );

  const dateOfBirth = readValue(
    bio.dateOfBirth,
    bio.birthDate,
    coreBio.dateOfBirth,
    coreBio.birthDate
  );

  const recordParts = record.match(
    /^\s*(\d+)\s*-\s*(\d+)(?:\s*-\s*(\d+))?(?:\s*-\s*(\d+))?/
  );

  const wins = recordParts ? Number(recordParts[1]) : null;
  const losses = recordParts ? Number(recordParts[2]) : null;

  const draws = recordParts && recordParts[3]
    ? Number(recordParts[3])
    : null;

  const noContests = recordParts && recordParts[4]
    ? Number(recordParts[4])
    : null;

  const careerStats = [];
  const seenStats = new Set();

  function collectStats(blocks) {
    for (const block of blocks) {
      if (!block) continue;

      const category =
        block.displayName ||
        block.name ||
        block.abbreviation ||
        'Career Statistics';

      for (const stat of block.stats || []) {
        const label = readValue(
          stat.abbreviation,
          stat.shortDisplayName,
          stat.displayName,
          stat.name
        );

        const value = readValue(
          stat.displayValue,
          stat.value,
          stat.description
        );

        if (!label || !value) continue;

        const key = label.toLowerCase();

        if (seenStats.has(key)) continue;
        seenStats.add(key);

        careerStats.push({
          category,
          label,
          value
        });
      }
    }
  }

  for (const source of [statsJson, coreStatsJson]) {
    if (!source) continue;

    if (
      source.splits &&
      Array.isArray(source.splits.categories)
    ) {
      collectStats(source.splits.categories);
    }

    if (
      source.statistics &&
      Array.isArray(source.statistics.splits)
    ) {
      collectStats(
        source.statistics.splits.map(function(split) {
          return {
            displayName:
              split.displayName ||
              split.abbreviation ||
              'Career Statistics',
            stats: split.stats || []
          };
        })
      );
    }
  }

  return {
    record,
    wins,
    losses,
    draws,
    noContests,
    rank,
    isChampion: champion,
    rankDisplay: champion
      ? 'Champion'
      : rank
        ? '#' + rank
        : '',
    weightClass,
    height,
    weight,
    reach,
    stance,
    age,
    dateOfBirth,
    nationality,
    birthplace,
    headshot: readValue(
      bio.headshot,
      coreBio.headshot,
      dbEntry.headshot
    ),
    careerStats
  };
}

async function loadPlayerOverview(league, athleteId) {
  const safeLeague = String(league || '').toUpperCase();
  const ep = ENDPOINTS[safeLeague];
  if (!ep) throw new Error('Unknown league: ' + safeLeague);
  const id = encodeURIComponent(athleteId);
  const dbEntry = playerDatabase.get(`${safeLeague}:${athleteId}`) || {};

  const [overviewJson, statsJson, coreStatsJson, gamelogJson, bioJson, coreAthleteJson, recordsResult, eventLogResult] = await Promise.allSettled([
    ep.athleteOverview ? fetchJson(`${ep.athleteOverview}/${id}/overview`) : Promise.reject(),
    ep.athleteOverview ? fetchJson(`${ep.athleteOverview}/${id}/stats`) : Promise.reject(),
    ep.coreStats ? fetchJson(`${ep.coreStats}/${id}/statistics`) : Promise.reject(),
    ep.athleteOverview ? fetchJson(`${ep.athleteOverview}/${id}/gamelog`) : Promise.reject(),
    ep.athleteOverview ? fetchJson(`${ep.athleteOverview}/${id}/bio`) : Promise.reject(),
    ep.coreStats ? fetchJson(`${ep.coreStats}/${id}`) : Promise.reject(),
    safeLeague === 'UFC' && ep.coreStats
      ? fetchCoreAthleteCollection(`${ep.coreStats}/${id}/records?limit=40`, 40)
      : Promise.reject(),
    safeLeague === 'UFC' && ep.coreStats
      ? fetchCoreAthleteCollection(`${ep.coreStats}/${id}/eventlog?limit=100`, 80)
      : Promise.reject()
  ]);

  const ov = overviewJson.status === 'fulfilled' ? overviewJson.value : {};
  const st = statsJson.status === 'fulfilled' ? statsJson.value : {};
  const coreSt = coreStatsJson.status === 'fulfilled' ? coreStatsJson.value : {};
  const gl = gamelogJson.status === 'fulfilled' ? gamelogJson.value : {};
  const rawBio = bioJson.status === 'fulfilled' ? bioJson.value : {};
  const coreBio = coreAthleteJson.status === 'fulfilled' ? coreAthleteJson.value : {};
  const recordsJson = recordsResult.status === 'fulfilled' ? recordsResult.value : {};
  let eventLogJson = eventLogResult.status === 'fulfilled' ? eventLogResult.value : {};
  const rawBioAthlete = (rawBio && (rawBio.athlete || rawBio.player)) || rawBio || {};
  const overviewAthlete = (ov && (ov.athlete || ov.player)) || {};
  const bio = {
    ...(coreBio && typeof coreBio === 'object' ? coreBio : {}),
    ...(rawBio && typeof rawBio === 'object' ? rawBio : {}),
    ...(rawBioAthlete && typeof rawBioAthlete === 'object' ? rawBioAthlete : {}),
    ...(overviewAthlete && typeof overviewAthlete === 'object' ? overviewAthlete : {})
  };

  // Some ESPN MMA athlete IDs expose statisticslog more consistently than eventlog.
  // Try it only when eventlog did not return event entries.
  const hasEventLogItems = Array.isArray(eventLogJson.items) ? eventLogJson.items.length > 0
    : Array.isArray(eventLogJson.events) ? eventLogJson.events.length > 0
      : Array.isArray(eventLogJson.entries) ? eventLogJson.entries.length > 0
        : false;
  if (safeLeague === 'UFC' && ep.coreStats && !hasEventLogItems) {
    try {
      eventLogJson = await fetchCoreAthleteCollection(
        `${ep.coreStats}/${id}/statisticslog?limit=100`,
        80
      );
    } catch (_) {}
  }

  // ESPN soccer athlete records do not all expose the same image shape.
  // Collect every provider-supplied headshot/photo first, then add the direct
  // and image-combiner CDN URLs as fallbacks. The renderer can try each URL
  // rather than leaving a broken image when one CDN variant is missing.
  const imageSources = [
    bio,
    rawBio && rawBio.athlete,
    rawBio,
    ov && ov.athlete,
    coreBio
  ].filter((source) => source && typeof source === 'object');

  const headshotCandidates = [];
  for (const source of imageSources) {
    for (const candidate of athleteHeadshotCandidates({ ...source, id: '' }, safeLeague, '')) {
      if (!headshotCandidates.includes(candidate)) headshotCandidates.push(candidate);
    }
  }

  if (dbEntry.headshot && !headshotCandidates.includes(dbEntry.headshot)) {
    headshotCandidates.push(dbEntry.headshot);
  }

  for (const candidate of athleteHeadshotCandidates({}, safeLeague, athleteId)) {
    if (!headshotCandidates.includes(candidate)) headshotCandidates.push(candidate);
  }

  // Resolve missing soccer portraits server-side through the exact Wikipedia
  // page-summary endpoint. This avoids browser CORS/security restrictions and
  // handles accented player names such as Kylian Mbappé.
  if (safeLeague === 'SOCCER') {
    const profileName = bio.displayName || bio.fullName || coreBio.displayName || dbEntry.name || '';
    const profileTeam = (bio.team && bio.team.displayName) ||
      (bio.defaultTeam && bio.defaultTeam.displayName) || dbEntry.team || '';
    const wikipediaPhoto = await lookupWikipediaPlayerPhoto(profileName, profileTeam);
    if (wikipediaPhoto && !headshotCandidates.includes(wikipediaPhoto)) {
      headshotCandidates.push(wikipediaPhoto);
    }
  }

  const headshot = headshotCandidates[0] || buildDefaultHeadshotUrl(safeLeague, athleteId);

  const meta = {
    id: String(athleteId),
    league: safeLeague,
    name: bio.displayName || bio.fullName || bio.shortName || coreBio.displayName || coreBio.fullName || coreBio.shortName || dbEntry.name || 'Player',
    jersey: bio.jersey || coreBio.jersey || dbEntry.jersey || '',
    position: (bio.position && (bio.position.displayName || bio.position.abbreviation))
      || (coreBio.position && (coreBio.position.displayName || coreBio.position.abbreviation))
      || ( bio.weightClass && (bio.weightClass.text || bio.weightClass.shortName) )
      || dbEntry.position
      || (safeLeague === 'UFC' ? 'UFC Fighter' : ''),
    team: (bio.team && bio.team.displayName)
      || (bio.defaultTeam && bio.defaultTeam.displayName)
      || dbEntry.team
      || (safeLeague === 'UFC' ? 'UFC' : ''),
    teamAbbr: (bio.team && bio.team.abbreviation) || dbEntry.teamAbbr || '',
    headshot,
    headshotCandidates,
    heightWeight: [bio.displayHeight || coreBio.displayHeight, bio.displayWeight || coreBio.displayWeight, bio.displayReach ? `Reach ${bio.displayReach}` : ''].filter(Boolean).join(' · '),
    age: (bio.age || coreBio.age) ? `Age ${bio.age || coreBio.age}` : '',
    college: (bio.college && bio.college.name) || '',
    nationality: bio.citizenship || bio.nationality || bio.birthPlace?.country || '',
    draft: bio.displayDraft || (bio.stance ? `Stance: ${bio.stance.text || bio.stance}` : ''),
    experience: bio.displayExperience || (bio.record || '')
  };

  registerPlayerInDatabase({
    id: meta.id,
    name: meta.name,
    league: safeLeague,
    position: meta.position,
    jersey: meta.jersey,
    team: meta.team,
    teamAbbr: meta.teamAbbr,
    headshot: meta.headshot
  });

  const profile = normalizePlayerOverview(ov, st, coreSt, gl, bio, meta);

  if (safeLeague === 'UFC') {
    profile.fighter = normalizeUfcFighterProfile(
      bio,
      coreBio,
      dbEntry,
      profile,
      st,
      coreSt,
      recordsJson
    );
    profile.fightHistory = normalizeUfcFightHistory(
      [
        eventLogJson,
        gl,
        ov && ov.gamelog,
        profile.seasonGames,
        bio && bio.fightHistory,
        bio && bio.fights,
        bio && bio.events
      ],
      athleteId,
      meta.name
    );
  }

  // Enrich UFC fighters or Soccer players when standard seasonSplits are empty
  if ((!profile.seasonSplits || !profile.seasonSplits.length) && coreSt && coreSt.splits && Array.isArray(coreSt.splits.categories)) {
    const labels = [];
    const values = [];
    for (const cat of coreSt.splits.categories) {
      for (const stat of (cat.stats || []).slice(0, 10)) {
        const lb = stat.abbreviation || stat.shortDisplayName || stat.displayName || stat.name;
        const val = stat.displayValue ?? stat.value;
        if (lb && val !== undefined && val !== null && val !== '') {
          labels.push(String(lb).toUpperCase());
          values.push(String(val));
        }
      }
    }
    if (labels.length) {
      profile.labels = labels.slice(0, 10);
      profile.seasonSplits = [{ label: safeLeague === 'UFC' ? 'Career Fight Stats' : 'Season Totals', stats: values.slice(0, 10) }];
    }
  }

  const hasIdentity = Boolean(meta.name && meta.name !== 'Player');
  profile.dataAvailable = hasIdentity
    || (Array.isArray(profile.seasonSplits) && profile.seasonSplits.length > 0)
    || (Array.isArray(profile.seasonGames) && profile.seasonGames.length > 0)
    || (Array.isArray(profile.careerTables) && profile.careerTables.length > 0)
    || (Array.isArray(profile.rankedCategories) && profile.rankedCategories.length > 0);
  return profile;
}

function mapSearchLeague(rawLeague, rawSport) {
  const lg = String(rawLeague || '').toLowerCase();
  const sp = String(rawSport || '').toLowerCase();
  if (lg === 'nba') return 'NBA';
  if (lg === 'nfl') return 'NFL';
  if (lg === 'mlb') return 'MLB';
  if (lg === 'mens-college-basketball' || lg === 'cbb' || lg === 'ncaam') return 'CBB';
  if (lg === 'college-football' || lg === 'cfb' || lg === 'ncaaf') return 'CFB';
  if (lg === 'ufc' || sp === 'mma') return 'UFC';
  if (sp === 'soccer' || lg.includes('eng.') || lg.includes('uefa') || lg.includes('esp.') || lg.includes('ita.') || lg.includes('ger.') || lg.includes('fra.') || lg.includes('usa.')) return 'SOCCER';
  return '';
}

async function searchEspnPlayers(query, preferredLeague) {
  const q = String(query || '').trim();
  if (q.length < 2) return [];
  const lower = q.toLowerCase();
  const out = [];
  const seen = new Set();

  // 1. Search local indexed playerDatabase (includes UFC ranked fighters, Soccer rosters, NBA/NFL/MLB/College players)
  for (const entry of playerDatabase.values()) {
    if (entry.name && entry.name.toLowerCase().includes(lower)) {
      const key = `${entry.league}:${entry.id}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push(entry);
      }
    }
  }

  // 2. Query ESPN global player search (including NBA, NFL, MLB, CBB, CFB, SOCCER, and UFC)
  try {
    const url = `https://site.web.api.espn.com/apis/common/v3/search?query=${encodeURIComponent(q)}&limit=16&type=player`;
    const json = await fetchJson(url);
    const items = (json && json.items) || [];
    for (const it of items) {
      const lg = mapSearchLeague(it.league, it.sport);
      if (!lg) continue;
      const id = String(it.id || '').replace(/[^0-9]/g, '');
      if (!id) continue;
      const key = `${lg}:${id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const headshot = (it.headshot && it.headshot.href)
        || (it.images && it.images[0] && it.images[0].url)
        || buildDefaultHeadshotUrl(lg, id);
      const playerObj = {
        id,
        name: it.displayName || it.shortName || '',
        league: lg,
        position: it.position || (lg === 'UFC' ? 'UFC Fighter' : ''),
        jersey: it.jersey || '',
        team: (() => {
          const relationship = Array.isArray(it.teamRelationships) ? it.teamRelationships[0] : null;
          const core = relationship && relationship.core;
          const candidates = [core && core.displayName, core && core.shortDisplayName, core && core.name,
            relationship && relationship.displayName, relationship && relationship.name,
            typeof it.subtitle === 'string' ? it.subtitle : '', lg === 'UFC' ? 'UFC' : ''];
          return candidates.find((value) => typeof value === 'string' && value.trim()) || '';
        })(),
        teamAbbr: (() => {
          const relationship = Array.isArray(it.teamRelationships) ? it.teamRelationships[0] : null;
          const core = relationship && relationship.core;
          const value = core && (core.abbreviation || core.abbr) || relationship && (relationship.abbreviation || relationship.abbr);
          return typeof value === 'string' ? value : '';
        })(),
        headshot
      };
      registerPlayerInDatabase(playerObj);
      out.push(playerObj);
    }
  } catch (_) {}

  if (SCORE_LEAGUES.includes(preferredLeague)) {
    out.sort((a, b) => (a.league === preferredLeague ? -1 : 1) - (b.league === preferredLeague ? -1 : 1));
  }
  return out.slice(0, 12);
}

function pack(result) {
  return result.status === 'fulfilled'
    ? { ok: true, games: result.value }
    : { ok: false, error: String((result.reason && result.reason.message) || result.reason || 'Network error') };
}

ipcMain.handle('scores:fetch', async (_event, dateStr, soccerCompetitionId) => {
  const results = await Promise.allSettled(SCORE_LEAGUES.map((league) => loadLeague(league, dateStr, league === 'SOCCER' ? soccerCompetitionId : undefined)));
  const payload = { fetchedAt: Date.now(), dateStr: dateStr || null };
  SCORE_LEAGUES.forEach((league, index) => { payload[league] = pack(results[index]); });
  return payload;
});

const calendarMonthCache = new Map();
const CALENDAR_MONTH_TTL_MS = 5 * 60 * 1000;

ipcMain.handle('calendar:fetch-month', async (_event, year, month, requestedLeagues, soccerCompetitionId) => {
  const y = Number(year);
  const m = Number(month);
  if (!Number.isInteger(y) || y < 2000 || y > 2100 || !Number.isInteger(m) || m < 1 || m > 12) {
    throw new Error('A valid calendar month is required.');
  }

  const leagues = [...new Set((Array.isArray(requestedLeagues) ? requestedLeagues : [])
    .map((value) => String(value || '').toUpperCase())
    .filter((value) => SCORE_LEAGUES.includes(value)))];
  if (!leagues.length) return { dates: [], leagues: [], year: y, month: m };

  const competition = leagues.includes('SOCCER') &&
    Object.prototype.hasOwnProperty.call(SOCCER_COMPETITIONS, soccerCompetitionId)
    ? soccerCompetitionId : DEFAULT_SOCCER_COMPETITION;
  const key = `${y}-${String(m).padStart(2, '0')}:${leagues.slice().sort().join(',')}:${competition}`;
  const cached = getCacheEntry(calendarMonthCache, key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  if (cached && cached.promise) return cached.promise;

  // ESPN's Site scoreboard range syntax has regressed on several leagues.
  // YYYYMM is the supported month query; fall back to individual dates only
  // when a league rejects the month request.
  const monthKey = `${y}${String(m).padStart(2, '0')}`;
  const promise = Promise.allSettled(leagues.map(async (league) => {
    const leagueCompetition = league === 'SOCCER' ? competition : undefined;
    try {
      return { league, games: await loadLeague(league, monthKey, leagueCompetition), source: 'month' };
    } catch (monthError) {
      const lastDay = new Date(y, m, 0).getDate();
      const gamesById = new Map();
      const batchSize = 7;
      for (let day = 1; day <= lastDay; day += batchSize) {
        const dates = Array.from(
          { length: Math.min(batchSize, lastDay - day + 1) },
          (_, index) => `${y}${String(m).padStart(2, '0')}${String(day + index).padStart(2, '0')}`
        );
        const daily = await Promise.allSettled(dates.map((date) => loadLeague(league, date, leagueCompetition)));
        daily.forEach((result) => {
          if (result.status !== 'fulfilled') return;
          for (const game of result.value || []) {
            if (game && game.id) gamesById.set(String(game.id), game);
          }
        });
      }
      const games = [...gamesById.values()];
      if (!games.length) throw monthError;
      return { league, games, source: 'daily-fallback' };
    }
  })).then((results) => {
    const eventTimes = new Set();
    const successfulLeagues = [];
    const failedLeagues = [];
    results.forEach((settled, index) => {
      if (settled.status !== 'fulfilled' || !settled.value || !Array.isArray(settled.value.games)) {
        failedLeagues.push(leagues[index]);
        return;
      }
      const result = settled.value;
      successfulLeagues.push(result.league);
      for (const game of result.games) {
        const value = String(game && game.date || '');
        const time = Date.parse(value);
        if (Number.isFinite(time)) eventTimes.add(new Date(time).toISOString());
      }
    });
    return {
      eventTimes: [...eventTimes].sort(),
      leagues: successfulLeagues,
      failedLeagues,
      year: y,
      month: m
    };
  });
  const pendingEntry = { promise, expiresAt: 0, pending: true };
  setCacheEntry(calendarMonthCache, key, pendingEntry, 120);
  try {
    const value = await promise;
    setCacheEntry(calendarMonthCache, key, { value, expiresAt: Date.now() + CALENDAR_MONTH_TTL_MS }, 120);
    return value;
  } catch (error) {
    calendarMonthCache.delete(key);
    throw error;
  } finally {
    pendingEntry.pending = false;
    pruneCache(calendarMonthCache, 120);
  }
});

// Warm a rolling window of schedule snapshots in the shared server cache.
// This runs in the background so app startup never waits for the whole window.
const scoreboardWarmJobs = new Map();
ipcMain.handle('scores:warm-range', async (_event, requestedLeagues, soccerCompetitionId, pastDays, futureDays) => {
  const leagues = [...new Set((Array.isArray(requestedLeagues) ? requestedLeagues : [])
    .map((value) => String(value || '').toUpperCase())
    .filter((value) => SCORE_LEAGUES.includes(value)))];
  if (!leagues.length) return { ok: true, scheduled: 0 };
  const past = Math.max(0, Math.min(3, Number(pastDays) || 2));
  const future = Math.max(1, Math.min(21, Number(futureDays) || 14));
  const competition = Object.prototype.hasOwnProperty.call(SOCCER_COMPETITIONS, soccerCompetitionId)
    ? soccerCompetitionId : DEFAULT_SOCCER_COMPETITION;
  const dates = [];
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  for (let offset = -past; offset <= future; offset++) {
    const date = new Date(today);
    date.setDate(date.getDate() + offset);
    dates.push(`${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`);
  }
  const jobs = [];
  for (const league of leagues) {
    for (const date of dates) {
      const comp = league === 'SOCCER' ? competition : undefined;
      const key = `${league}:${date}:${league === 'SOCCER' ? competition : ''}`;
      const cachedEntry = scoreboardCache.get(key);
      if ((cachedEntry && (cachedEntry.promise || cachedEntry.expiresAt > Date.now())) || scoreboardWarmJobs.has(key)) continue;
      jobs.push({ key, league, date, comp });
    }
  }
  // Queue at a low concurrency to avoid stampeding ESPN during simultaneous
  // launches. A per-key lock prevents multiple users warming the same snapshot.
  for (const job of jobs) scoreboardWarmJobs.set(job.key, true);
  const runWarmQueue = async () => {
    let cursor = 0;
    const workers = Array.from({ length: Math.min(4, jobs.length) }, async () => {
      while (cursor < jobs.length) {
        const job = jobs[cursor++];
        try { await loadLeague(job.league, job.date, job.comp); }
        catch (error) { console.warn(`Schedule warm failed for ${job.key}:`, error && error.message || error); }
        finally { scoreboardWarmJobs.delete(job.key); }
      }
    });
    await Promise.all(workers);
  };
  if (jobs.length) void runWarmQueue();
  return { ok: true, scheduled: jobs.length, dates: dates.length, leagues: leagues.length };
});

ipcMain.handle('scores:fetch-league', async (_event, league, dateStr, competitionId, knownGameIds) => {
  const key = String(league || '').toUpperCase();
  const date = String(dateStr || '');

  if (!SCORE_LEAGUES.includes(key)) {
    return { ok: false, error: 'Unsupported league.' };
  }

  if (!/^\d{8}$/.test(date)) {
    return { ok: false, error: 'A valid YYYYMMDD date is required.' };
  }

  try {
    const games = await loadLeague(key, date, key === 'SOCCER' ? competitionId : undefined);
    const knownIds = new Set(
      (Array.isArray(knownGameIds) ? knownGameIds : [])
        .slice(0, 1200)
        .map((id) => String(id || '').trim())
        .filter((id) => /^\w{1,80}$/.test(id))
    );

    // The device already has the matchup cards, so send only live score/status
    // changes and schedule additions/removals instead of retransmitting cards.
    if (knownIds.size) {
      const currentIds = new Set(games.map((game) => String(game.id)));
      const scoreUpdates = games
        .filter((game) => knownIds.has(String(game.id)))
        .map((game) => ({
          id: String(game.id),
          state: game.state,
          statusName: game.statusName,
          description: game.description,
          shortDetail: game.shortDetail,
          period: game.period,
          clock: game.clock,
          homeScore: game.home && game.home.score,
          awayScore: game.away && game.away.score,
          homeWinner: game.home && game.home.winner,
          awayWinner: game.away && game.away.winner
        }));
      const newGames = games.filter((game) => !knownIds.has(String(game.id)));
      const removedGameIds = [...knownIds].filter((id) => !currentIds.has(id));
      return { ok: true, scoreUpdatesOnly: true, scoreUpdates, newGames, removedGameIds };
    }

    return { ok: true, games };
  } catch (error) {
    return {
      ok: false,
      error: String(error && error.message || error || 'Scoreboard request failed.')
    };
  }
});
ipcMain.handle('soccer:match:fetch', async (_event, game, forceRefresh) => {
  try {
    const summary = await getMatchCenter(game, forceRefresh === true);
    return { ok: true, summary };
  } catch (err) {
    return {
      ok: false,
      error: String((err && err.message) || err || 'Soccer match center fetch failed')
    };
  }
});

ipcMain.handle('summary:fetch', async (_event, league, eventId, competitionId) => {
  try {
    const data = await loadSummary(String(league || '').toUpperCase(), eventId, competitionId);
    return { ok: true, summary: data };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err || 'Summary fetch error') };
  }
});

const standingsCache = new Map();
const STANDINGS_TTL_MS = 5 * 60 * 1000;

function statLookup(stats, aliases) {
  const list = Array.isArray(stats) ? stats : [];
  const normalizedAliases = new Set(aliases.map((value) => String(value).toLowerCase().replace(/[^a-z0-9]/g, '')));
  const item = list.find((stat) => [stat.name, stat.abbreviation, stat.shortDisplayName, stat.displayName]
    .some((value) => value != null && normalizedAliases.has(String(value).toLowerCase().replace(/[^a-z0-9]/g, ''))));
  return item ? (item.displayValue ?? item.value ?? item.description ?? '') : '';
}

function normalizeStandings(json, league) {
  const groups = [];
  const addEntries = (entries, groupName, groupAbbr) => {
    if (!Array.isArray(entries) || !entries.length) return;
    const rows = entries.map((entry) => {
      const team = entry.team || {};
      const stats = Array.isArray(entry.stats) ? entry.stats : [];
      const rawRank = statLookup(stats, ['playoffseed', 'rank', 'playoffrank', 'seed']);
      const rankFromEntry = entry.seed || entry.rank || entry.playoffSeed;
      const rankNum = Number(String(rawRank || rankFromEntry || '').replace(/[^0-9.-]/g, ''));
      const logo = (team.logos && team.logos[0] && team.logos[0].href) || team.logo || '';
      return {
        id: String(team.id || ''), name: team.displayName || team.shortDisplayName || team.name || 'Team',
        abbr: team.abbreviation || team.abbr || '', logo,
        rank: Number.isFinite(rankNum) && rankNum > 0 ? rankNum : null,
        wins: statLookup(stats, ['wins', 'win', 'w']), losses: statLookup(stats, ['losses', 'loss', 'l']),
        ties: statLookup(stats, ['ties', 'tie', 'draws', 'draw', 'd']), pct: statLookup(stats, ['winpercent', 'winningpercentage', 'pct']),
        points: statLookup(stats, ['points', 'pts', 'leaguepoints', 'p']),
        played: statLookup(stats, ['gamesplayed', 'played', 'matchesplayed', 'mp']),
        gb: statLookup(stats, ['gamesbehind', 'gamesback', 'gb']), streak: statLookup(stats, ['streak', 'strk', 'form']),
        pointsFor: statLookup(stats, ['pointsfor', 'runsfor', 'goalsfor', 'gf']),
        pointsAgainst: statLookup(stats, ['pointsagainst', 'runsagainst', 'goalsagainst', 'ga']),
        diff: statLookup(stats, ['pointdifferential', 'differential', 'run_differential', 'goaldifference', 'goalsdifference', 'gd']),
        playoffSeed: statLookup(stats, ['playoffseed', 'seed']), clincher: statLookup(stats, ['clincher', 'playoffstatus']),
        rawStats: stats
      };
    }).filter((row) => row.name);
    if (rows.length) groups.push({
      name: groupName || 'League',
      abbr: String(groupAbbr || '').trim(),
      shortName: String(groupAbbr || '').trim(),
      rows
    });
  };
  const visit = (node, inheritedName = '', inheritedAbbr = '') => {
    if (!node || typeof node !== 'object') return;
    const name = node.displayName || node.fullName || node.name || inheritedName;
    const abbr = node.abbreviation || node.shortName || node.abbr || inheritedAbbr;
    if (node.standings && Array.isArray(node.standings.entries)) addEntries(node.standings.entries, name, abbr);
    else if (Array.isArray(node.entries)) addEntries(node.entries, name, abbr);
    for (const child of node.children || []) {
      visit(child, child.displayName || child.name || name, child.abbreviation || child.shortName || child.abbr || abbr);
    }
    for (const child of node.groups || []) {
      visit(child, child.displayName || child.name || name, child.abbreviation || child.shortName || child.abbr || abbr);
    }
    if (!node.children && !node.groups && node.standings && node.standings.children) {
      for (const child of node.standings.children) {
        visit(child, child.displayName || child.name || name, child.abbreviation || child.shortName || child.abbr || abbr);
      }
    }
  };
  visit(json, json && (json.displayName || json.name || json.abbreviation) || 'League',
    json && (json.abbreviation || json.shortName || '') || '');
  if (!groups.length && json && json.standings && Array.isArray(json.standings.entries)) {
    addEntries(json.standings.entries, 'League', '');
  }
  return { league, groups, updatedAt: Date.now() };
}

const cbbPollRankingsCache = { value: null, expiresAt: 0, promise: null };

async function loadCbbPollRankings(force = false) {
  const now = Date.now();
  if (!force && cbbPollRankingsCache.value && cbbPollRankingsCache.expiresAt > now) {
    return cbbPollRankingsCache.value;
  }
  if (cbbPollRankingsCache.promise) return cbbPollRankingsCache.promise;

  cbbPollRankingsCache.promise = (async () => {
    const url = 'https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/rankings?groups=50&_t=' + Date.now();
    const json = await fetchJson(url);
    const polls = Array.isArray(json && json.rankings) ? json.rankings.slice() : [];
    polls.sort((a, b) => {
      const priority = (poll) => {
        const label = String(poll && (poll.type || poll.name || poll.shortName) || '').toLowerCase();
        if (label === 'ap' || label.includes('ap top 25') || label.includes('ap poll')) return 0;
        if (label.includes('coaches')) return 1;
        return 2;
      };
      return priority(a) - priority(b);
    });

    const ranks = new Map();
    for (const poll of polls) {
      for (const entry of Array.isArray(poll && poll.ranks) ? poll.ranks : []) {
        const id = String(entry && entry.team && entry.team.id || '');
        const rank = Number(entry && (entry.current ?? entry.rank));
        if (!id || !Number.isFinite(rank) || rank < 1 || rank > 25 || ranks.has(id)) continue;
        ranks.set(id, rank);
      }
    }

    cbbPollRankingsCache.value = ranks;
    cbbPollRankingsCache.expiresAt = Date.now() + 5 * 60 * 1000;
    return ranks;
  })().finally(() => {
    cbbPollRankingsCache.promise = null;
  });

  return cbbPollRankingsCache.promise;
}
// College football's standings rank is a conference position, not a national poll rank.
// Load ESPN's separate poll feed and prefer the CFP committee list when available.
const cfbPollRankingsCache = { value: null, expiresAt: 0, promise: null };

async function loadCfbPollRankings(force = false) {
  const now = Date.now();
  if (!force && cfbPollRankingsCache.value && cfbPollRankingsCache.expiresAt > now) {
    return cfbPollRankingsCache.value;
  }
  if (cfbPollRankingsCache.promise) return cfbPollRankingsCache.promise;

  cfbPollRankingsCache.promise = (async () => {
    const url = 'https://site.api.espn.com/apis/site/v2/sports/football/college-football/rankings?_t=' + Date.now();
    const json = await fetchJson(url);
    const polls = Array.isArray(json && json.rankings) ? json.rankings.slice() : [];
    const pollLabel = (poll) => [poll && poll.type, poll && poll.name, poll && poll.shortName]
      .filter(Boolean).join(' ').toLowerCase();
    const priority = (poll) => {
      const label = pollLabel(poll);
      if (/\b(?:cfp|college football playoff|playoff committee)\b/.test(label)) return 0;
      if (label.includes('ap top 25') || label.includes('ap poll') || label.trim() === 'ap') return 1;
      if (label.includes('coaches')) return 2;
      return 3;
    };
    polls.sort((a, b) => priority(a) - priority(b));

    const ranks = new Map();
    for (const poll of polls) {
      for (const entry of Array.isArray(poll && poll.ranks) ? poll.ranks : []) {
        const id = String(entry && entry.team && entry.team.id || '');
        const rank = Number(entry && (entry.current ?? entry.rank));
        if (!id || !Number.isFinite(rank) || rank < 1 || rank > 25 || ranks.has(id)) continue;
        ranks.set(id, rank);
      }
    }

    cfbPollRankingsCache.value = ranks;
    cfbPollRankingsCache.expiresAt = Date.now() + 5 * 60 * 1000;
    return ranks;
  })().finally(() => {
    cfbPollRankingsCache.promise = null;
  });

  return cfbPollRankingsCache.promise;
}

function normalizeUfcRankings(json) {
  const groups = [];
  const rawRankings = Array.isArray(json && json.rankings) ? json.rankings : [];

  for (const division of rawRankings) {
    if (!division) continue;
    const divName = division.name || division.shortName || (division.type && division.type.text) || 'Weight Class';
    const rows = [];

    // Include division champion if listed separately on division.champion or rank 0
    const champAthlete = (division.champion && (division.champion.athlete || division.champion)) || null;
    if (champAthlete && (champAthlete.displayName || champAthlete.fullName || champAthlete.name)) {
      const cid = String(champAthlete.id || '');
      const hs = (champAthlete.headshot && champAthlete.headshot.href) || buildDefaultHeadshotUrl('UFC', cid);
      const rec = (division.champion && division.champion.recordSummary) || champAthlete.record || 'Champion';
      registerPlayerInDatabase({ id: cid, name: champAthlete.displayName || champAthlete.fullName, league: 'UFC', position: divName, team: `CHAMP · ${rec}`, headshot: hs });
      rows.push({
        id: cid,
        name: champAthlete.displayName || champAthlete.fullName || champAthlete.name,
        abbr: 'CHAMP',
        logo: hs,
        headshot: hs,
        rank: 0,
        rankLabel: 'C',
        isChampion: true,
        recordSummary: rec,
        weightClass: divName,
        trend: '—'
      });
    }

    const ranks = Array.isArray(division.ranks) ? division.ranks : [];
    for (const entry of ranks) {
      const ath = (entry && entry.athlete) || {};
      const id = String(ath.id || '');
      const name = ath.displayName || ath.fullName || ath.shortName || ath.name || '';
      if (!name) continue;
      const hs = (ath.headshot && ath.headshot.href)
        || (typeof ath.headshot === 'string' ? ath.headshot : '')
        || buildDefaultHeadshotUrl('UFC', id);
      const currentRank = Number(entry.current ?? entry.rank ?? rows.length + 1);
      const isChamp = currentRank === 0 || /champ/i.test(String(entry.type || ''));
      const rec = entry.recordSummary || ath.record || (ath.records && ath.records[0] && ath.records[0].summary) || '—';
      const nickname = ath.nickname ? `"${ath.nickname}"` : '';
      const trendVal = Number(entry.trend);
      const trend = Number.isFinite(trendVal) && trendVal !== 0
        ? (trendVal > 0 ? `▲${trendVal}` : `▼${Math.abs(trendVal)}`)
        : (typeof entry.trend === 'string' && entry.trend.trim() ? entry.trend.trim() : '—');

      registerPlayerInDatabase({
        id,
        name,
        league: 'UFC',
        position: divName,
        team: `${isChamp ? 'Champion' : '#' + currentRank} · ${rec}`,
        headshot: hs
      });

      rows.push({
        id,
        name,
        nickname,
        abbr: ath.shortName || name,
        logo: hs,
        headshot: hs,
        rank: isChamp ? 0 : currentRank,
        rankLabel: isChamp ? 'C' : String(currentRank),
        isChampion: isChamp,
        recordSummary: rec,
        weightClass: divName,
        trend
      });
    }

    if (rows.length) {
      groups.push({ name: divName, rows });
    }
  }

  return { league: 'UFC', isUfcRankings: true, groups, updatedAt: Date.now() };
}

/* GLASS_SCORES_UFCAL_RANKINGS_V1
   UFC media-panel P4P + Meta divisional rankings.
   The API key remains server-side and is never sent to the browser. */

const UFC_RANKINGS_TTL_MS = 12 * 60 * 60 * 1000;

function ufcRankingsDivisionLabel(slug) {
  const labels = {
    'mens-pound-for-pound': "Men's Pound-for-Pound",
    'womens-pound-for-pound': "Women's Pound-for-Pound",
    'strawweight': 'Strawweight',
    'flyweight': 'Flyweight',
    'bantamweight': 'Bantamweight',
    'featherweight': 'Featherweight',
    'lightweight': 'Lightweight',
    'welterweight': 'Welterweight',
    'middleweight': 'Middleweight',
    'light-heavyweight': 'Light Heavyweight',
    'heavyweight': 'Heavyweight',
    'womens-strawweight': "Women's Strawweight",
    'womens-flyweight': "Women's Flyweight",
    'womens-bantamweight': "Women's Bantamweight"
  };

  const key = String(slug || '').trim().toLowerCase();
  return labels[key] || key.split('-')
    .map((part) => part ? part[0].toUpperCase() + part.slice(1) : '')
    .join(' ');
}

async function fetchUfcRankingsBoard(apiKey, board) {
  const url = `https://api.ufcalendar.com/v1/rankings/ufc?board=${encodeURIComponent(board)}`;

  const response = await net.fetch(url, {
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    signal: AbortSignal.timeout(15000)
  });

  let payload = null;
  try {
    payload = await response.json();
  } catch (_) {
    throw new Error('The UFC rankings provider returned an unreadable response.');
  }

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error('The UFC rankings API key was rejected. Check UFCAL_API_KEY in Cloudflare Pages environment variables.');
    }
    if (response.status === 429) {
      throw new Error('The UFC rankings API quota was reached. Check the UFCalendar account usage or wait for its quota reset.');
    }
    if (response.status === 403) {
      throw new Error('The UFC rankings API key does not have access to this board. Check the UFCalendar account plan.');
    }

    const message = payload && payload.error && payload.error.message;
    throw new Error(`UFC rankings request failed (HTTP ${response.status})${message ? ': ' + message : ''}`);
  }

  const data = payload && payload.data;
  if (!data || !Array.isArray(data.divisions)) {
    throw new Error(`The UFC ${board} rankings response did not contain divisions.`);
  }

  return data;
}

function normalizeUfcRankingsFromBoards(officialBoard, metaBoard) {
  const groups = [];
  const p4pSlugs = new Set([
    'mens-pound-for-pound',
    'womens-pound-for-pound'
  ]);

  const addBoardGroups = (board, includeDivision, boardLabel) => {
    for (const division of board.divisions || []) {
      if (!division) continue;

      const slug = String(division.division || '').trim().toLowerCase();
      if (!slug || !includeDivision(slug)) continue;

      const entries = Array.isArray(division.entries) ? division.entries : [];
      const rows = [];

      for (let index = 0; index < entries.length; index += 1) {
        const entry = entries[index] || {};
        const name = String(
          entry.name ||
          (entry.fighter && entry.fighter.name) ||
          ''
        ).trim();

        if (!name) continue;

        const parsedRank = Number(entry.rank);
        const rank = Number.isFinite(parsedRank) && parsedRank >= 0
          ? parsedRank
          : index + 1;

        const isChampion = entry.is_champion === true || rank === 0;
        const movement = entry.movement == null ? null : Number(entry.movement);

        let trend = '—';
        if (entry.is_new === true) {
          trend = 'NEW';
        } else if (Number.isFinite(movement) && movement > 0) {
          trend = `▲${movement}`;
        } else if (Number.isFinite(movement) && movement < 0) {
          trend = `▼${Math.abs(movement)}`;
        }

        const fighterSlug = String(
          entry.fighter_slug ||
          (entry.fighter && entry.fighter.slug) ||
          ''
        ).trim();

        const profileUrl = /^[a-z0-9-]+$/i.test(fighterSlug)
          ? `https://www.ufc.com/athlete/${fighterSlug}`
          : '';

        const rawHeadshot =
          entry.headshot ||
          entry.photo ||
          entry.image ||
          (entry.fighter && (entry.fighter.headshot || entry.fighter.photo || entry.fighter.image)) ||
          '';
        const rankingHeadshot = typeof rawHeadshot === 'string'
          ? rawHeadshot
          : String(rawHeadshot.href || rawHeadshot.url || rawHeadshot.src || '');

        rows.push({
          id: entry.espn_athlete_id || entry.espnAthleteId || null,
          ufcalendarId: entry.fighter_id || (entry.fighter && entry.fighter.id) || null,
          fighterSlug,
          profileUrl,
          name,
          nickname: entry.nickname || (entry.fighter && entry.fighter.nickname) || '',
          abbr: name,
          logo: rankingHeadshot,
          headshot: rankingHeadshot,
          rank,
          rankLabel: isChampion ? 'C' : String(rank),
          isChampion,
          recordSummary: '',
          weightClass: ufcRankingsDivisionLabel(slug),
          trend
        });
      }

      rows.sort((a, b) => a.rank - b.rank);

      if (rows.length) {
        groups.push({
          name: ufcRankingsDivisionLabel(slug),
          boardLabel,
          hasRecords: false,
          rows
        });
      }
    }
  };

  // The media-panel board still carries the two pound-for-pound lists.
  addBoardGroups(
    officialBoard,
    (slug) => p4pSlugs.has(slug),
    'Media Panel'
  );

  // UFC's newer Meta board provides the current weight-class rankings.
  addBoardGroups(
    metaBoard,
    (slug) => !p4pSlugs.has(slug),
    'Meta Rankings'
  );

  if (!groups.length) {
    throw new Error('The UFC rankings provider returned no usable rankings.');
  }

  return {
    league: 'UFC',
    isUfcRankings: true,
    source: 'UFC.com public rankings via UFCalendar',
    sourceUrl: 'https://www.ufc.com/rankings',
    snapshotDates: {
      mediaP4P: officialBoard.snapshot_date || null,
      metaDivisions: metaBoard.snapshot_date || null
    },
    updatedAt: Date.now(),
    groups
  };
}

async function loadStandings(league, force = false, competitionId) {
  const cacheKey = league === 'SOCCER' ? 'SOCCER:' + (competitionId || DEFAULT_SOCCER_COMPETITION) : league;
  const cached = standingsCache.get(cacheKey);

  if (league === 'UFC') {
    const apiKey = String(process.env.UFCAL_API_KEY || '').trim();

    if (!apiKey) {
      throw new Error(
        'Current UFC rankings are not configured. Add your UFCalendar API key as the UFCAL_API_KEY secret in Cloudflare Pages settings, then redeploy.'
      );
    }

    if (!force && cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }

    const [officialBoard, metaBoard] = await Promise.all([
      fetchUfcRankingsBoard(apiKey, 'official'),
      fetchUfcRankingsBoard(apiKey, 'meta')
    ]);

    const value = normalizeUfcRankingsFromBoards(officialBoard, metaBoard);

    standingsCache.set('UFC', {
      value,
      expiresAt: Date.now() + UFC_RANKINGS_TTL_MS
    });

    return value;
  }

  const config = getLeagueConfig(league, competitionId);
  if (!config || !config.standings) {
    throw new Error(`${league} standings are not available from ESPN.`);
  }

  if (!force && cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const url = `${config.standings}?_t=${Date.now()}`;
  const [json, cbbPollRanks, cfbPollRanks] = await Promise.all([
    fetchJson(url),
    league === 'CBB' ? loadCbbPollRankings(force).catch((error) => {
      console.warn('[scores] ESPN CBB poll rankings unavailable:', error);
      return new Map();
    }) : Promise.resolve(new Map()),
    league === 'CFB' ? loadCfbPollRankings(force).catch((error) => {
      console.warn('[scores] ESPN CFB poll rankings unavailable:', error);
      return new Map();
    }) : Promise.resolve(new Map())
  ]);
  const value = normalizeStandings(json, league);
  const nationalRanks = league === 'CFB' ? cfbPollRanks : cbbPollRanks;
  if ((league === 'CBB' || league === 'CFB') && nationalRanks.size) {
    for (const group of value.groups || []) {
      for (const row of group.rows || []) {
        row.nationalRank = nationalRanks.get(String(row.id || '')) || null;
      }
    }
  }

  if (!value.groups.length) {
    throw new Error('ESPN returned no standings for this league yet.');
  }

  standingsCache.set(cacheKey, {
    value,
    expiresAt: Date.now() + STANDINGS_TTL_MS
  });

  return value;
}

ipcMain.handle('standings:fetch', async (_event, league, forceRefresh = false, competitionId) => {
  try {
    const key = String(league || '').toUpperCase();
    const standings = await loadStandings(key, forceRefresh === true, competitionId);
    return { ok: true, standings };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err || 'Standings fetch error') };
  }
});


const motorsportsF1Cache = new Map();
const MOTORSPORTS_F1_TTL_MS = 90 * 1000;

function f1Stat(stats, aliases) {
  const wanted = new Set(aliases.map((value) =>
    String(value).toLowerCase().replace(/[^a-z0-9]/g, '')
  ));
  const match = (Array.isArray(stats) ? stats : []).find((stat) =>
    [stat && stat.name, stat && stat.abbreviation, stat && stat.displayName,
      stat && stat.shortDisplayName, stat && stat.type]
      .some((value) => value != null &&
        wanted.has(String(value).toLowerCase().replace(/[^a-z0-9]/g, '')))
  );
  return match ? (match.displayValue ?? match.value ?? '') : '';
}

async function resolveF1ApiReference(value) {
  if (!value || typeof value !== 'object') return value;
  const rawRef = String(value.$ref || value.href || '').trim();
  if (!rawRef) return value;
  try {
    const url = new URL(rawRef.replace(/^http:/i, 'https:'));
    if (url.protocol !== 'https:' ||
        !['sports.core.api.espn.com', 'site.web.api.espn.com', 'site.api.espn.com'].includes(url.hostname)) {
      return value;
    }
    return await fetchJson(url.toString());
  } catch (_) {
    return value;
  }
}

function f1StandingEntries(payload) {
  const output = [];
  function visit(node, depth = 0) {
    if (!node || depth > 6) return;
    if (Array.isArray(node)) {
      node.forEach((item) => visit(item, depth + 1));
      return;
    }
    if (typeof node !== 'object') return;
    if (Array.isArray(node.entries)) output.push(...node.entries);
    else if (Array.isArray(node.items)) output.push(...node.items);
    if (Array.isArray(node.standings)) node.standings.forEach((item) => visit(item, depth + 1));
    if (Array.isArray(node.children)) node.children.forEach((item) => visit(item, depth + 1));
    if (Array.isArray(node.groups)) node.groups.forEach((item) => visit(item, depth + 1));
  }
  visit(payload);
  const seen = new Set();
  return output.filter((entry) => {
    if (!entry || typeof entry !== 'object') return false;
    const key = String(entry.id || entry.athlete && (entry.athlete.$ref || entry.athlete.id) || entry.name || '');
    if (key && seen.has(key)) return false;
    if (key) seen.add(key);
    return true;
  });
}

async function normalizeF1StandingRows(payload) {
  const entries = f1StandingEntries(payload).slice(0, 30);
  let cursor = 0;
  const workerCount = Math.min(6, entries.length);
  const rows = new Array(entries.length);

  const workers = Array.from({ length: workerCount }, async () => {
    while (cursor < entries.length) {
      const index = cursor++;
      const entry = entries[index] || {};
      const entityRef = entry.athlete || entry.team || entry.constructor ||
        entry.competitor || entry.entity || {};
      const recordRef = (Array.isArray(entry.records) && entry.records[0]) ||
        entry.record || entry.standing || {};
      const [entity, record] = await Promise.all([
        resolveF1ApiReference(entityRef),
        resolveF1ApiReference(recordRef)
      ]);
      const athlete = entity && typeof entity === 'object' ? entity : {};
      const recordData = record && typeof record === 'object' ? record : {};
      const stats = Array.isArray(recordData.stats) ? recordData.stats :
        (Array.isArray(entry.stats) ? entry.stats : []);
      const nestedTeam = athlete.team && typeof athlete.team === 'object'
        ? athlete.team : (entry.team && typeof entry.team === 'object' ? entry.team : {});
      const rankValue = f1Stat(stats, ['rank', 'position', 'place']) ||
        entry.rank || entry.position || index + 1;
      const numericRank = Number(String(rankValue).replace(/[^0-9.-]/g, ''));
      const name = athlete.displayName || athlete.fullName || athlete.name ||
        entry.displayName || entry.name || '';
      if (!name) continue;
      const teamLogo = nestedTeam.logo ||
        (Array.isArray(nestedTeam.logos) && nestedTeam.logos[0] && nestedTeam.logos[0].href) ||
        (nestedTeam.logos && nestedTeam.logos.href) || '';
      const headshot = athlete.headshot && (athlete.headshot.href || athlete.headshot) || '';
      rows[index] = {
        id: String(athlete.id || entry.id || ''),
        name,
        team: nestedTeam.displayName || nestedTeam.shortDisplayName || nestedTeam.name ||
          entry.teamName || (typeof entry.team === 'string' ? entry.team : ''),
        logo: String(teamLogo || ''),
        headshot: String(headshot || ''),
        rank: Number.isFinite(numericRank) && numericRank > 0 ? numericRank : index + 1,
        points: f1Stat(stats, ['championshipPts', 'points', 'pts', 'pointsTotal']),
        wins: f1Stat(stats, ['wins', 'win']),
        poles: f1Stat(stats, ['poles', 'polePositions']),
        top5: f1Stat(stats, ['top5', 'topFive']),
        top10: f1Stat(stats, ['top10', 'topTen']),
        podiums: f1Stat(stats, ['podiums', 'podium']),
        starts: f1Stat(stats, ['starts', 'races']),
        dnf: f1Stat(stats, ['dnf', 'didNotFinish']),
        behind: f1Stat(stats, ['behind', 'pointsBehind'])
      };
    }
  });

  await Promise.all(workers);
  return rows.filter(Boolean).sort((a, b) => a.rank - b.rank);
}

async function loadF1Standings(year, standingsId) {
  const urls = [
    'https://sports.core.api.espn.com/v2/sports/racing/leagues/f1/seasons/' +
      year + '/types/0/standings/' + standingsId + '?lang=en&region=us',
    'https://site.web.api.espn.com/apis/v2/sports/racing/f1/standings?seasontype=1&type=' +
      standingsId + '&level=3'
  ];
  let lastError = null;
  for (const url of urls) {
    try {
      const requestUrl = url + (url.includes('?') ? '&' : '?') + '_t=' + Date.now();
      const payload = await fetchJson(requestUrl);
      const rows = await normalizeF1StandingRows(payload);
      if (rows.length) return rows;
    } catch (error) {
      lastError = error;
    }
  }
  if (lastError) throw lastError;
  return [];
}

function normalizeF1Session(competition) {
  const type = competition.type || {};
  const statusType = competition.status && competition.status.type || {};
  const competitors = (Array.isArray(competition.competitors) ? competition.competitors : [])
    .map((item) => {
      const athlete = item.athlete || {};
      const team = item.team || {};
      const stats = Array.isArray(item.statistics) ? item.statistics : [];
      return {
        id: String(item.id || athlete.id || ''),
        position: Number(item.order || item.position || 0) || null,
        name: athlete.displayName || athlete.fullName || athlete.shortName || athlete.name ||
          item.displayName || item.name || 'Driver',
        team: team.displayName || team.shortDisplayName || team.name || '',
        winner: item.winner === true,
        time: f1Stat(stats, ['time', 'raceTime', 'totalTime']),
        gap: f1Stat(stats, ['behind', 'gap', 'timeBehind']),
        points: f1Stat(stats, ['points', 'championshipPts', 'pts']),
        status: f1Stat(stats, ['status', 'finishStatus'])
      };
    })
    .sort((a, b) => (a.position || 999) - (b.position || 999));

  return {
    id: String(competition.id || ''),
    name: type.text || type.displayName || type.abbreviation || competition.name || 'Session',
    abbreviation: String(type.abbreviation || type.shortName || ''),
    date: competition.date || competition.startDate || '',
    state: String(statusType.state || ''),
    status: statusType.detail || statusType.shortDetail || statusType.description || '',
    completed: statusType.completed === true || statusType.state === 'post',
    competitors
  };
}

function normalizeF1Event(event) {
  const sessions = (Array.isArray(event.competitions) ? event.competitions : [])
    .map(normalizeF1Session)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  return {
    id: String(event.id || ''),
    name: event.name || event.shortName || 'Grand Prix',
    shortName: event.shortName || event.name || 'Grand Prix',
    date: event.date || '',
    endDate: event.endDate || '',
    status: event.status && event.status.type &&
      (event.status.type.detail || event.status.type.shortDetail) || '',
    sessions
  };
}


const openF1SeasonCache = new Map();
const OPENF1_SEASON_TTL_MS = 90 * 1000;

let openF1RequestQueue = Promise.resolve();
let openF1LastRequestAt = 0;
const OPENF1_MIN_REQUEST_GAP_MS = 400;

function waitForOpenF1RequestSlot() {
  const next = openF1RequestQueue.then(async () => {
    const waitMs = OPENF1_MIN_REQUEST_GAP_MS - (Date.now() - openF1LastRequestAt);
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    openF1LastRequestAt = Date.now();
  });
  openF1RequestQueue = next.catch(() => {});
  return next;
}

async function fetchOpenF1Rows(resource, params = {}) {
  await waitForOpenF1RequestSlot();
  const url = new URL('https://api.openf1.org/v1/' + resource);
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  });
  const result = await fetchJson(url.toString());
  return Array.isArray(result) ? result : [];
}

function normalizeOpenF1Meeting(row) {
  return {
    meetingKey: String(row.meeting_key || ''),
    name: row.meeting_official_name || row.meeting_name ||
      (row.country_name ? row.country_name + ' Grand Prix' : 'Formula 1 Grand Prix'),
    country: row.country_name || '',
    countryCode: row.country_code || '',
    location: row.location || '',
    circuit: row.circuit_short_name || row.location || '',
    circuitType: row.circuit_type || '',
    circuitImage: row.circuit_image || '',
    countryFlag: row.country_flag || '',
    dateStart: row.date_start || '',
    dateEnd: row.date_end || '',
    gmtOffset: row.gmt_offset || '',
    isCancelled: row.is_cancelled === true,
    sessions: []
  };
}

function normalizeOpenF1Session(row) {
  return {
    sessionKey: String(row.session_key || ''),
    meetingKey: String(row.meeting_key || ''),
    name: row.session_name || row.session_type || 'Session',
    type: row.session_type || row.session_name || 'Session',
    dateStart: row.date_start || '',
    dateEnd: row.date_end || '',
    isCancelled: row.is_cancelled === true,
    year: Number(row.year || 0)
  };
}

function openF1SessionIsRace(session) {
  return String(session && (session.type || session.name) || '').trim().toLowerCase() === 'race';
}

function openF1SessionIsActiveOrFuture(session, now = Date.now()) {
  if (!session || session.isCancelled) return false;
  const end = Date.parse(session.dateEnd || '');
  if (Number.isFinite(end)) return end >= now;
  const start = Date.parse(session.dateStart || '');
  return Number.isFinite(start) && start >= now;
}

function openF1SortSessions(rows) {
  return rows.slice().sort((a, b) => Date.parse(a.dateStart || '') - Date.parse(b.dateStart || ''));
}

function formatOpenF1Duration(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return '';
  const minutes = Math.floor(number / 60);
  const seconds = number - minutes * 60;
  return minutes > 0
    ? String(minutes) + ':' + seconds.toFixed(3).padStart(6, '0')
    : seconds.toFixed(3) + 's';
}

async function loadOpenF1Season(year, forceRefresh = false) {
  const cacheKey = String(year);
  const cached = openF1SeasonCache.get(cacheKey);
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) return cached.value;

  const [meetingsResult, sessionsResult] = await Promise.allSettled([
    fetchOpenF1Rows('meetings', { year }),
    fetchOpenF1Rows('sessions', { year })
  ]);
  if (meetingsResult.status === 'rejected' && sessionsResult.status === 'rejected') {
    throw new Error('OpenF1 could not return the F1 meeting and session schedule.');
  }

  const meetings = meetingsResult.status === 'fulfilled'
    ? meetingsResult.value.map(normalizeOpenF1Meeting) : [];
  const sessions = sessionsResult.status === 'fulfilled'
    ? sessionsResult.value.map(normalizeOpenF1Session) : [];
  const meetingMap = new Map(meetings.map((meeting) => [meeting.meetingKey, meeting]));

  for (const session of sessions) {
    let meeting = meetingMap.get(session.meetingKey);
    if (!meeting) {
      meeting = {
        meetingKey: session.meetingKey,
        name: 'Formula 1 Grand Prix',
        country: '',
        countryCode: '',
        location: '',
        circuit: '',
        circuitType: '',
        circuitImage: '',
        countryFlag: '',
        dateStart: session.dateStart,
        dateEnd: session.dateEnd,
        gmtOffset: '',
        sessions: []
      };
      meetings.push(meeting);
      meetingMap.set(meeting.meetingKey, meeting);
    }
    meeting.sessions.push(session);
  }

  meetings.forEach((meeting) => {
    meeting.sessions = openF1SortSessions(meeting.sessions);
    const starts = meeting.sessions.map((session) => Date.parse(session.dateStart || '')).filter(Number.isFinite);
    const ends = meeting.sessions.map((session) => Date.parse(session.dateEnd || '')).filter(Number.isFinite);
    if (!meeting.dateStart && starts.length) meeting.dateStart = new Date(Math.min(...starts)).toISOString();
    if (!meeting.dateEnd && ends.length) meeting.dateEnd = new Date(Math.max(...ends)).toISOString();
  });
  meetings.sort((a, b) => Date.parse(a.dateStart || '') - Date.parse(b.dateStart || ''));

  const now = Date.now();
  const upcomingRaces = openF1SortSessions(
    sessions.filter((session) => openF1SessionIsRace(session) && openF1SessionIsActiveOrFuture(session, now))
  );

  const nextRaceSession = upcomingRaces[0] || null;
  const scheduleMeetings = meetings.slice();
  const scheduleSessions = sessions.slice();
  const scheduleMeetingMap = new Map(scheduleMeetings.map((meeting) => [meeting.meetingKey, meeting]));
  const nextRaceMeeting = nextRaceSession ? scheduleMeetingMap.get(nextRaceSession.meetingKey) || null : null;
  const nextMeetingSessions = nextRaceMeeting
    ? openF1SortSessions(nextRaceMeeting.sessions.filter((session) => openF1SessionIsActiveOrFuture(session, now)))
    : [];
  const nextScheduledSession = openF1SortSessions(
    scheduleSessions.filter((session) => openF1SessionIsActiveOrFuture(session, now))
  )[0] || null;

  const latestCompletedRace = openF1SortSessions(
    sessions.filter((session) => openF1SessionIsRace(session) && !session.isCancelled &&
      Number.isFinite(Date.parse(session.dateEnd || '')) && Date.parse(session.dateEnd || '') < now)
  ).slice(-1)[0] || null;

  let latestRaceData = null;
  let driverChampionship = [];
  let constructorChampionship = [];
  let latestRaceError = '';

  if (latestCompletedRace && latestCompletedRace.sessionKey) {
    const sessionKey = latestCompletedRace.sessionKey;
    const [driversResult, resultsResult, driverChampResult, teamChampResult] = await Promise.allSettled([
      fetchOpenF1Rows('drivers', { session_key: sessionKey }),
      fetchOpenF1Rows('session_result', { session_key: sessionKey }),
      fetchOpenF1Rows('championship_drivers', { session_key: sessionKey }),
      fetchOpenF1Rows('championship_teams', { session_key: sessionKey })
    ]);

    const drivers = driversResult.status === 'fulfilled' ? driversResult.value : [];
    const driverByNumber = new Map(drivers.map((driver) => [String(driver.driver_number), driver]));
    const meeting = scheduleMeetingMap.get(latestCompletedRace.meetingKey) ||
      meetingMap.get(latestCompletedRace.meetingKey) || null;

    const raceRows = resultsResult.status === 'fulfilled' ? resultsResult.value : [];
    raceRows.sort((a, b) => Number(a.position || 999) - Number(b.position || 999));
    latestRaceData = {
      session: latestCompletedRace,
      meeting,
      results: raceRows.map((result) => {
        const driver = driverByNumber.get(String(result.driver_number)) || {};
        const status = result.dsq ? 'DSQ' : result.dns ? 'DNS' : result.dnf ? 'DNF' : '';
        return {
          position: Number(result.position || 0) || null,
          driverNumber: Number(result.driver_number || 0) || null,
          name: driver.full_name || driver.broadcast_name || driver.name_acronym ||
            ('Driver ' + String(result.driver_number || '')),
          acronym: driver.name_acronym || '',
          team: driver.team_name || '',
          teamColour: driver.team_colour || '',
          headshot: driver.headshot_url || '',
          duration: formatOpenF1Duration(result.duration),
          gap: result.gap_to_leader == null ? '' : (Number(result.gap_to_leader) === 0
            ? 'LEADER'
            : (Number.isFinite(Number(result.gap_to_leader)) ? '+' + Number(result.gap_to_leader).toFixed(3) + 's' : String(result.gap_to_leader))),
          laps: Number(result.number_of_laps || 0) || null,
          status
        };
      })
    };

    if (driverChampResult.status === 'fulfilled' && driverChampResult.value.length) {
      driverChampionship = driverChampResult.value
        .slice()
        .sort((a, b) => Number(a.position_current || 999) - Number(b.position_current || 999))
        .map((row) => {
          const driver = driverByNumber.get(String(row.driver_number)) || {};
          return {
            id: String(row.driver_number || ''),
            name: driver.full_name || driver.broadcast_name || driver.name_acronym ||
              ('Driver ' + String(row.driver_number || '')),
            team: driver.team_name || '',
            headshot: driver.headshot_url || '',
            rank: Number(row.position_current || 0) || null,
            points: Number(row.points_current || 0),
            wins: '',
            podiums: ''
          };
        });
    }

    if (teamChampResult.status === 'fulfilled' && teamChampResult.value.length) {
      constructorChampionship = teamChampResult.value
        .slice()
        .sort((a, b) => Number(a.position_current || 999) - Number(b.position_current || 999))
        .map((row) => ({
          id: String(row.team_name || ''),
          name: row.team_name || 'Constructor',
          rank: Number(row.position_current || 0) || null,
          points: Number(row.points_current || 0),
          wins: '',
          podiums: ''
        }));
    }

    if (driversResult.status === 'rejected' || resultsResult.status === 'rejected') {
      latestRaceError = 'OpenF1 race results are temporarily unavailable.';
    }
  }

  const value = {
    year: Number(year),
    meetings: scheduleMeetings,
    sessions: scheduleSessions,
    nextRace: nextRaceSession ? {
      meeting: nextRaceMeeting,
      session: nextRaceSession,
      sessions: nextMeetingSessions
    } : null,
    nextSession: nextScheduledSession,
    latestRace: latestRaceData,
    drivers: driverChampionship,
    constructors: constructorChampionship,
    errors: {
      meetings: meetingsResult.status === 'rejected'
        ? String(meetingsResult.reason && meetingsResult.reason.message || meetingsResult.reason || '') : '',
      sessions: sessionsResult.status === 'rejected'
        ? String(sessionsResult.reason && sessionsResult.reason.message || sessionsResult.reason || '') : '',
      latestRace: latestRaceError
    },
    updatedAt: Date.now()
  };

  openF1SeasonCache.set(cacheKey, { value, expiresAt: Date.now() + OPENF1_SEASON_TTL_MS });
  return value;
}

const F1_CACHE_TTLS = {
  championship: 15 * 60 * 1000,
  schedule: 12 * 60 * 60 * 1000,
  completedResults: 30 * 60 * 1000
};
const f1JolpicaCache = new Map();
const f1JolpicaInflight = new Map();

async function fetchJolpica(resource, year, query = {}) {
  const url = new URL('https://api.jolpi.ca/ergast/f1/' + encodeURIComponent(String(year)) + '/' + resource.replace(/^\/+/, ''));
  Object.entries({ limit: 100, ...query }).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  });
  const response = await fetchJson(url.toString());
  const root = response && response.MRData;
  if (!root) throw new Error('Jolpica returned an unexpected F1 response for ' + resource);
  return { root, table: root.RaceTable || {}, data: root.StandingsTable || {} };
}

async function cachedF1Provider(key, ttl, loader, forceRefresh = false) {
  const now = Date.now();
  const current = f1JolpicaCache.get(key);
  if (!forceRefresh && current && current.expiresAt > now) return current.value;
  if (!forceRefresh && f1JolpicaInflight.has(key)) return f1JolpicaInflight.get(key);
  const promise = (async () => {
    try {
      const value = await loader();
      f1JolpicaCache.set(key, { value, expiresAt: Date.now() + ttl });
      return value;
    } finally {
      f1JolpicaInflight.delete(key);
    }
  })();
  f1JolpicaInflight.set(key, promise);
  return promise;
}

function jolpicaDriverRow(row) {
  const driver = row && row.Driver || {};
  const constructor = Array.isArray(row && row.Constructors) ? row.Constructors[0] || {} : {};
  const rawPosition = Number(row && row.position);
  return {
    id: String(driver.driverId || driver.permanentNumber || ''),
    name: [driver.givenName, driver.familyName].filter(Boolean).join(' ') || driver.code || '',
    code: driver.code || '',
    number: driver.permanentNumber || '',
    nationality: driver.nationality || '',
    dateOfBirth: driver.dateOfBirth || '',
    team: constructor.name || '',
    constructorId: constructor.constructorId || '',
    logo: '',
    headshot: '',
    rank: Number.isFinite(rawPosition) && rawPosition > 0 ? rawPosition : null,
    points: row && row.points != null ? Number(row.points) : null,
    wins: row && row.wins != null ? Number(row.wins) : null,
    podiums: null,
    poles: null,
    starts: null,
    source: 'Jolpica'
  };
}

function jolpicaConstructorRow(row) {
  const constructor = row && row.Constructor || {};
  const rawPosition = Number(row && row.position);
  return {
    id: String(constructor.constructorId || ''),
    name: constructor.name || '',
    nationality: constructor.nationality || '',
    rank: Number.isFinite(rawPosition) && rawPosition > 0 ? rawPosition : null,
    points: row && row.points != null ? Number(row.points) : null,
    wins: row && row.wins != null ? Number(row.wins) : null,
    podiums: null,
    drivers: [],
    source: 'Jolpica'
  };
}

async function loadJolpicaStandings(year, type, forceRefresh = false) {
  const path = type === 'drivers' ? 'driverStandings.json' : 'constructorStandings.json';
  return cachedF1Provider('jolpica:' + year + ':' + type, F1_CACHE_TTLS.championship, async () => {
    const { root } = await fetchJolpica('' + path, year, { limit: 100 });
    const lists = root.StandingsTable && root.StandingsTable.StandingsLists;
    const rows = Array.isArray(lists) && lists[0]
      ? (type === 'drivers' ? lists[0].DriverStandings : lists[0].ConstructorStandings) || []
      : [];
    if (!rows.length) throw new Error('Jolpica returned no ' + type + ' standings for ' + year + '.');
    return rows.map(type === 'drivers' ? jolpicaDriverRow : jolpicaConstructorRow);
  }, forceRefresh);
}

function jolpicaRace(race) {
  const circuit = race && race.Circuit || {};
  const location = circuit.Location || {};
  const sessions = [
    ['FirstPractice', 'Practice 1'], ['SecondPractice', 'Practice 2'],
    ['ThirdPractice', 'Practice 3'], ['Sprint', 'Sprint'],
    ['SprintQualifying', 'Sprint Qualifying'], ['Qualifying', 'Qualifying']
  ].map(([key, name]) => race && race[key] ? {
    name, type: name, dateStart: [race[key].date, race[key].time].filter(Boolean).join('T'),
    dateEnd: '', isCancelled: false, source: 'Jolpica'
  } : null).filter(Boolean);
  if (race && race.date) sessions.push({
    name: 'Race', type: 'Race',
    dateStart: [race.date, race.time].filter(Boolean).join('T'),
    dateEnd: '', isCancelled: false, source: 'Jolpica'
  });
  return {
    id: String(race && race.round || ''),
    round: Number(race && race.round) || null,
    name: race && race.raceName || 'Grand Prix',
    location: location.locality || '',
    country: location.country || '',
    circuit: circuit.circuitName || '',
    circuitId: circuit.circuitId || '',
    circuitUrl: circuit.url || '',
    startDate: race && race.date ? [race.date, race.time].filter(Boolean).join('T') : '',
    endDate: race && race.date ? [race.date, race.time].filter(Boolean).join('T') : '',
    sessions,
    isCancelled: false,
    source: 'Jolpica'
  };
}

async function loadJolpicaSchedule(year, forceRefresh = false) {
  return cachedF1Provider('jolpica:' + year + ':schedule', F1_CACHE_TTLS.schedule, async () => {
    const { root } = await fetchJolpica('races.json', year, { limit: 100 });
    const races = root.RaceTable && Array.isArray(root.RaceTable.Races) ? root.RaceTable.Races : [];
    if (!races.length) throw new Error('Jolpica returned no race calendar for ' + year + '.');
    return races.map((race) => {
      const normalized = jolpicaRace(race);
      normalized.sessions = (normalized.sessions || []).map((session) => ({
        ...session,
        sessionKey: '',
        sessionId: '',
        year: Number(year),
        providerSessionType: session.type
      }));
      return normalized;
    });
  }, forceRefresh);
}

async function loadJolpicaSeasonEntryLineups(year, forceRefresh = false) {
  return cachedF1Provider('jolpica:' + year + ':lineups', F1_CACHE_TTLS.schedule, async () => {
    const { root } = await fetchJolpica('races.json', year, { limit: 100 });
    const races = root.RaceTable && Array.isArray(root.RaceTable.Races) ? root.RaceTable.Races : [];
    const byConstructor = new Map();
    for (const race of races) {
      for (const row of race.Results || []) {
        const constructor = row.Constructor || {};
        const driver = row.Driver || {};
        const key = String(constructor.constructorId || '');
        const name = [driver.givenName, driver.familyName].filter(Boolean).join(' ').trim();
        if (!key || !name) continue;
        if (!byConstructor.has(key)) byConstructor.set(key, new Set());
        byConstructor.get(key).add(name);
      }
    }
    return byConstructor;
  }, forceRefresh);
}

async function loadJolpicaRaceResults(year, round, forceRefresh = false) {
  return cachedF1Provider('jolpica:' + year + ':results:' + round, F1_CACHE_TTLS.completedResults, async () => {
    const { root } = await fetchJolpica(String(round) + '/results.json', year, { limit: 100 });
    const races = root.RaceTable && Array.isArray(root.RaceTable.Races) ? root.RaceTable.Races : [];
    const race = races[0] || {};
    return {
      race: jolpicaRace(race),
      results: (race.Results || []).map((row) => {
        const normalized = jolpicaDriverRow(row);
        const status = row.status || '';
        return {
          ...normalized,
          position: Number(row.position) || null,
          grid: Number(row.grid) || null,
          time: row.Time && row.Time.time || '',
          gap: row.Time && row.Time.millis
            ? (Number(row.Time.millis) / 1000).toFixed(3) + 's'
            : row.FastestLap && row.FastestLap.Time && row.FastestLap.Time.time || '',
          points: row.points != null ? Number(row.points) : null,
          laps: Number(row.laps) || null,
          status,
          fastestLap: row.FastestLap && row.FastestLap.rank === '1',
          fastestLapTime: row.FastestLap && row.FastestLap.Time && row.FastestLap.Time.time || '',
          source: 'Jolpica'
        };
      }).sort((a, b) => (a.position || 999) - (b.position || 999))
    };
  }, forceRefresh);
}

async function loadMotorsportsF1(forceRefresh = false, requestedSeason) {
  const requestedYear = Number(requestedSeason);
  const year = Number.isInteger(requestedYear) && requestedYear >= 1950 && requestedYear <= new Date().getFullYear() + 2
    ? requestedYear : new Date().getFullYear();
  const cacheKey = 'F1:' + year;
  const cached = motorsportsF1Cache.get(cacheKey);
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) return cached.value;

  const [scheduleResult, driversResult, constructorsResult, lineupsResult, openF1Result] = await Promise.allSettled([
    loadJolpicaSchedule(year, forceRefresh),
    loadJolpicaStandings(year, 'drivers', forceRefresh),
    loadJolpicaStandings(year, 'constructors', forceRefresh),
    loadJolpicaSeasonEntryLineups(year, forceRefresh),
    loadOpenF1Season(year, forceRefresh)
  ]);

  const calendar = scheduleResult.status === 'fulfilled' ? scheduleResult.value : [];
  const openF1 = openF1Result.status === 'fulfilled' ? openF1Result.value : null;
  const openF1Calendar = openF1 && Array.isArray(openF1.meetings) ? openF1.meetings.map((meeting) => ({
    id: meeting.meetingKey, name: meeting.name, location: meeting.location,
    country: meeting.country, circuit: meeting.circuit,
    startDate: meeting.dateStart, endDate: meeting.dateEnd,
    sessions: meeting.sessions || [], source: 'OpenF1'
  })) : [];

  const normalizeMeetingKey = (value) => String(value || '')
    .toLowerCase()
    .normalize('NFD').replace(/[\\u0300-\\u036f]/g, '')
    .replace(/formula 1|grand prix|f1|gp/g, '')
    .replace(/[^a-z0-9]+/g, '');
  const enrichedCalendar = calendar.map((race) => {
    const raceName = normalizeMeetingKey(race.name);
    const raceCountry = normalizeMeetingKey(race.country);
    const raceCircuit = normalizeMeetingKey(race.circuit);
    const open = openF1Calendar.find((meeting) => {
      const meetingName = normalizeMeetingKey(meeting.name);
      const meetingCountry = normalizeMeetingKey(meeting.country);
      const meetingCircuit = normalizeMeetingKey(meeting.circuit);
      const nameMatch = raceName && meetingName &&
        (raceName.includes(meetingName) || meetingName.includes(raceName));
      const countryCircuitMatch = raceCountry && meetingCountry &&
        raceCountry === meetingCountry && raceCircuit && meetingCircuit &&
        (raceCircuit.includes(meetingCircuit) || meetingCircuit.includes(raceCircuit));
      const raceStartDay = String(race.startDate || '').slice(0, 10);
      const meetingStartDay = String(meeting.startDate || '').slice(0, 10);
      const dateMatch = raceStartDay && meetingStartDay && raceStartDay === meetingStartDay;
      const dayDiff = raceStartDay && meetingStartDay
        ? Math.abs(Date.parse(raceStartDay + 'T12:00:00Z') - Date.parse(meetingStartDay + 'T12:00:00Z'))
        : Infinity;
      const nearDateMatch = dayDiff <= 2 * 86400000 &&
        raceCountry && meetingCountry && raceCountry === meetingCountry;
      return nameMatch || countryCircuitMatch || dateMatch || nearDateMatch;
    });
    if (!open) return race;
    const sessions = open.sessions && open.sessions.length ? open.sessions : race.sessions;
    return { ...race, id: race.id || open.id, sessions, openF1MeetingKey: open.id, source: 'Jolpica + OpenF1' };
  });

  const drivers = driversResult.status === 'fulfilled' ? driversResult.value : [];
  const constructors = constructorsResult.status === 'fulfilled' ? constructorsResult.value : [];
  const seasonLineups = lineupsResult.status === 'fulfilled' ? lineupsResult.value : new Map();
  constructors.forEach((constructor) => {
    const names = seasonLineups.get(String(constructor.id || ''));
    constructor.drivers = names ? [...names].sort() : [];
  });

  const openLatest = openF1 && openF1.latestRace && openF1.latestRace.results && openF1.latestRace.results.length
    ? openF1.latestRace : null;
  let latestRace = openLatest;
  let latestRaceError = '';
  const now = Date.now();
  const completed = enrichedCalendar.filter((race) => {
    const raceStart = Date.parse(race.startDate || '');
    const weekendEnd = Date.parse(race.endDate || race.startDate || '');
    return Number.isFinite(weekendEnd) && weekendEnd < now && Number.isFinite(raceStart);
  }).sort((a, b) => Date.parse(a.startDate) - Date.parse(b.startDate));
  const latestCompletedRace = completed[completed.length - 1] || null;
  const openLatestRound = openLatest && openLatest.meeting
    ? Number(openLatest.meeting.round || 0) : 0;
  if (!openLatest || (latestCompletedRace && latestCompletedRace.round &&
      Number(latestCompletedRace.round) > openLatestRound)) {
    if (latestCompletedRace && latestCompletedRace.round) {
      try {
        const results = await loadJolpicaRaceResults(year, latestCompletedRace.round, forceRefresh);
        if (results.results.length) {
          latestRace = {
            session: { name: 'Race', dateStart: latestCompletedRace.startDate },
            meeting: latestCompletedRace,
            results: results.results.map((row) => ({
              position: row.position, name: row.name, team: row.team,
              duration: row.time, gap: row.gap, laps: row.laps,
              status: /disqualified/i.test(row.status) ? 'DSQ' : /did not start/i.test(row.status) ? 'DNS' : /retired|not classified/i.test(row.status) ? 'DNF' : '',
              points: row.points, grid: row.grid, fastestLap: row.fastestLap,
              fastestLapTime: row.fastestLapTime, headshot: row.headshot
            }))
          };
        }
      } catch (error) {
        latestRaceError = String(error && error.message || error);
      }
    }
  }

  const value = {
    ok: true,
    season: year,
    openF1,
    league: { name: 'Formula 1', abbreviation: 'F1', logo: '' },
    calendar: enrichedCalendar.length ? enrichedCalendar : openF1Calendar,
    events: [],
    drivers,
    constructors,
    latestRace,
    providers: {
      schedule: scheduleResult.status === 'fulfilled' ? 'Jolpica' : openF1Calendar.length ? 'OpenF1' : '',
      standings: drivers.length || constructors.length ? 'Jolpica' : '',
      results: latestRace && latestRace.results && latestRace.results.length ? (openLatest ? 'OpenF1' : 'Jolpica') : ''
    },
    errors: {
      schedule: scheduleResult.status === 'rejected' ? String(scheduleResult.reason && scheduleResult.reason.message || scheduleResult.reason || '') : '',
      drivers: driversResult.status === 'rejected' ? String(driversResult.reason && driversResult.reason.message || driversResult.reason || '') : '',
      constructors: constructorsResult.status === 'rejected' ? String(constructorsResult.reason && constructorsResult.reason.message || constructorsResult.reason || '') : '',
      openF1: openF1Result.status === 'rejected' ? String(openF1Result.reason && openF1Result.reason.message || openF1Result.reason || '') : '',
      latestRace: latestRaceError
    },
    updatedAt: Date.now()
  };
  motorsportsF1Cache.set(cacheKey, { value, expiresAt: Date.now() + MOTORSPORTS_F1_TTL_MS });
  return value;
}

ipcMain.handle('motorsports:f1:fetch', async (_event, forceRefresh = false, requestedSeason) => {
  try {
    return await loadMotorsportsF1(forceRefresh === true, requestedSeason);
  } catch (error) {
    return { ok: false, error: String(error && error.message || error || 'Could not load Formula 1 data.') };
  }
});

function normalizeProbabilityPoints(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.map((point, index) => {
    const value = point.homeWinPercentage ?? point.homeWinPct ?? point.homeWinProbability ?? point.homeProbability ?? point.homeWinProb;
    let home = Number(value);
    if (!Number.isFinite(home)) return null;
    if (home >= 0 && home <= 1) home *= 100;
    if (home < 0 || home > 100) return null;
    let tie = Number(point.tiePercentage ?? point.tiePct ?? point.tieProbability ?? 0);
    if (!Number.isFinite(tie)) tie = 0;
    if (tie >= 0 && tie <= 1) tie *= 100;
    if (tie < 0 || tie > 100 || home + tie > 100.5) return null;
    return {
      index,
      home: Math.round(home * 10) / 10,
      tie: Math.round(tie * 10) / 10,
      away: Math.round((100 - home - tie) * 10) / 10,
      period: Number(point.period || point.periodNumber || point.quarter || 0),
      clock: String(point.secondsLeft ?? point.clock ?? point.displayClock ?? ''),
      playId: String(point.playId || point.id || '')
    };
  }).filter(Boolean);
}

async function loadWinProbability(league, eventId) {
  const config = ENDPOINTS[league];
  if (!config || !config.cdnSport || league === 'UFC') throw new Error('Win probability is not available for this event type.');
  const url = new URL(`https://cdn.espn.com/core/${config.cdnSport}/game`);
  url.searchParams.set('xhr', '1');
  url.searchParams.set('gameId', String(eventId));
  if (league === 'SOCCER') url.searchParams.set('league', config.leagueSlug);
  const json = await fetchJson(url.toString());
  const pkg = json.gamepackageJSON || json.content && json.content.gamepackageJSON || json;
  const candidates = [pkg.winprobability, pkg.winProbability, pkg.probabilities, json.winprobability, json.winProbability];
  for (const candidate of candidates) {
    const points = normalizeProbabilityPoints(candidate);
    if (points.length) return { points, source: 'ESPN', homeTeamName: pkg.boxscore && pkg.boxscore.teams && pkg.boxscore.teams[1] && pkg.boxscore.teams[1].team && pkg.boxscore.teams[1].team.displayName || '', awayTeamName: pkg.boxscore && pkg.boxscore.teams && pkg.boxscore.teams[0] && pkg.boxscore.teams[0].team && pkg.boxscore.teams[0].team.displayName || '' };
  }
  throw new Error('ESPN has not published win-probability updates for this matchup.');
}

ipcMain.handle('winprobability:fetch', async (_event, league, eventId) => {
  try {
    const key = String(league || '').toUpperCase();
    const id = String(eventId || '');
    if (!ENDPOINTS[key] || !/^[a-zA-Z0-9_-]{1,40}$/.test(id)) throw new Error('Invalid game selection.');
    const result = await loadWinProbability(key, id);
    return { ok: true, ...result };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err || 'Win-probability fetch error') };
  }
});

ipcMain.handle('roster:fetch', async (_event, league, teamId) => {
  try {
    const roster = await loadRoster(league, teamId);
    return { ok: true, roster };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err || 'Roster fetch error') };
  }
});

ipcMain.handle('player:fetch', async (_event, league, athleteId) => {
  try {
    const profile = await loadPlayerOverview(league, athleteId);
    if (!profile || profile.dataAvailable === false) {
      return { ok: false, retryable: true, error: 'ESPN did not return usable player data. Try again in a moment.' };
    }
    return { ok: true, profile };
  } catch (err) {
    return { ok: false, retryable: true, error: String((err && err.message) || err || 'Player fetch error') };
  }
});

async function getEspnTeamDirectory(league, competitionId) {
  const config = getLeagueConfig(league, competitionId);
  if (!config || !config.teams) return [];
  const cacheKey = league === 'SOCCER'
    ? 'SOCCER:' + (competitionId || DEFAULT_SOCCER_COMPETITION)
    : league;
  const cached = getCacheEntry(teamDirectoryCache, cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.promise;

  const promise = (async () => {
    if (league === 'SOCCER') {
      // The /teams endpoint is the authoritative roster for a competition.
      // Standings are incomplete for cups, group-based tournaments, and
      // competitions whose table has not populated yet. Build Favorites from
      // the actual team directory first; only use standings as a fallback.
      const competition = SOCCER_COMPETITIONS[config.leagueSlug];
      let teams = [];
      let directoryError = null;

      try {
        const directoryJson = await fetchJson(`${config.teams}?limit=400&_t=${Date.now()}`);
        teams = normalizeTeamDirectory(directoryJson, 'SOCCER');
      } catch (error) {
        directoryError = error;
      }

      if (!teams.length) {
        try {
          const standingsJson = await fetchJson(`${config.standings}?_t=${Date.now()}`);
          const rows = normalizeStandings(standingsJson, 'SOCCER').groups
            .flatMap((group) => group.rows || []);
          teams = rows
            .filter((team) => team && team.id && team.name)
            .map((team) => ({
              id: String(team.id),
              league: 'SOCCER',
              name: team.name,
              fullName: team.name,
              shortName: team.name,
              abbr: team.abbr || team.id,
              logo: team.logo || '',
              logoCandidates: team.logo ? [team.logo] : [],
              color: '#3b82f6'
            }));
        } catch (standingsError) {
          const reason = standingsError && standingsError.message ||
            (directoryError && directoryError.message);
          throw new Error(`Unable to load ${competition ? competition.name : 'soccer'} teams${reason ? ': ' + reason : '.'}`);
        }
      }

      return [...new Map(teams
        .filter((team) => team && team.id && (team.name || team.fullName))
        .map((team) => [String(team.id), {
          ...team,
          id: String(team.id),
          league: 'SOCCER',
          competitionId: config.leagueSlug,
          competitionName: competition ? competition.name : 'Soccer'
        }])
      ).values()];
    }
    // Prefer ESPN's full team directory, but do not let a failed/empty
    // directory erase team search. Standings are a reliable secondary source
    // and already include team IDs, display names, abbreviations and logos.
    let directoryTeams = [];
    let directoryError = null;

    try {
      const json = await fetchJson(`${config.teams}?limit=400&_t=${Date.now()}`);
      directoryTeams = normalizeTeamDirectory(json, league);
    } catch (error) {
      directoryError = error;
    }

    if (directoryTeams.length) return directoryTeams;

    try {
      const standings = await loadStandings(league, false, competitionId);
      const rows = (standings.groups || []).flatMap((group) => group.rows || []);
      const fallbackTeams = rows
        .filter((team) => team && team.id && team.name)
        .map((team) => ({
          id: String(team.id),
          league,
          name: team.name,
          fullName: team.name,
          shortName: team.name,
          location: '',
          nickname: team.name,
          abbr: team.abbr || '',
          logo: team.logo || '',
          logoCandidates: team.logo ? [team.logo] : [],
          color: '#3b82f6'
        }));

      if (fallbackTeams.length) return fallbackTeams;
      throw new Error('ESPN standings did not contain any teams.');
    } catch (standingsError) {
      const reason = standingsError && standingsError.message ||
        (directoryError && directoryError.message);
      throw new Error(`Unable to load ${league} teams${reason ? ': ' + reason : '.'}`);
    }
  })();

  const cacheEntry = { promise, expiresAt: Date.now() + TEAM_DIRECTORY_TTL_MS, pending: true };
  setCacheEntry(teamDirectoryCache, cacheKey, cacheEntry, 80);
  try {
    return await promise;
  } catch (error) {
    if (teamDirectoryCache.get(cacheKey) === cacheEntry) teamDirectoryCache.delete(cacheKey);
    throw error;
  } finally {
    cacheEntry.pending = false;
    pruneCache(teamDirectoryCache, 80);
  }
}

async function getAllEspnTeams() {
  const leagues = TEAM_LEAGUES.filter((league) => league !== 'SOCCER');
  const soccerCompetitions = Object.keys(SOCCER_COMPETITIONS);
  const requests = [
    ...leagues.map((league) => getEspnTeamDirectory(league)),
    ...soccerCompetitions.map(async (competitionId) => {
      const teams = await getEspnTeamDirectory('SOCCER', competitionId);
      const competition = SOCCER_COMPETITIONS[competitionId];
      return teams.map((team) => ({
        ...team,
        league: 'SOCCER',
        competitionId,
        competitionName: competition ? competition.name : 'Soccer'
      }));
    })
  ];
  const results = await Promise.allSettled(requests);
  const unique = new Map();
  for (const result of results) {
    if (result.status !== 'fulfilled' || !Array.isArray(result.value)) continue;
    for (const team of result.value) {
      if (!team || !team.id) continue;
      const key = `${team.league}:${team.id}`;
      if (!unique.has(key)) unique.set(key, team);
    }
  }
  return [...unique.values()];
}

function currentSeasonForLeague(league) {
  const now = new Date();
  const year = now.getFullYear();
  // ESPN labels winter basketball seasons by the year in which they finish.
  if (league === 'NBA' || league === 'CBB') return now.getMonth() >= 6 ? year + 1 : year;
  return year;
}

function scheduleSeasonsForSearch(league, query) {
  const years = [...String(query || '').matchAll(/\b(20\d{2})\b/g)]
    .map((match) => Number(match[1]))
    .filter((year) => year >= 2000 && year <= 2100);
  if (years.length) return [...new Set(years)].slice(0, 4);
  const current = currentSeasonForLeague(league);
  return [current, current - 1];
}

function extractScheduleEventArray(json) {
  if (Array.isArray(json && json.events)) return json.events;
  if (Array.isArray(json && json.schedule && json.schedule.events)) return json.schedule.events;
  if (Array.isArray(json && json.content)) return json.content;
  return [];
}

async function loadTeamScheduleSeason(league, teamId, season, competitionId) {
  const config = getLeagueConfig(league, competitionId);
  if (!config || !/^[a-zA-Z0-9_-]{1,24}$/.test(String(teamId || ''))) return [];
  const key = `${league}:${competitionId || ''}:${teamId}:${season}`;
  const cached = getCacheEntry(teamScheduleCache, key);
  if (cached && cached.expiresAt > Date.now()) return cached.promise;

  const url = `${config.teams}/${encodeURIComponent(teamId)}/schedule?season=${encodeURIComponent(season)}&_t=${Date.now()}`;
  const promise = fetchJson(url).then((json) => {
    const events = extractScheduleEventArray(json);
    const games = normalizeScoreboard({ events }, league);
    if (league === 'SOCCER') {
      const competition = SOCCER_COMPETITIONS[config.leagueSlug];
      for (const game of games) {
        game.competitionId = config.leagueSlug;
        game.competitionName = competition ? competition.name : 'Soccer';
      }
    }
    return games;
  });
  const cacheEntry = { promise, expiresAt: Date.now() + TEAM_SCHEDULE_TTL_MS, pending: true };
  setCacheEntry(teamScheduleCache, key, cacheEntry, 500);
  try {
    return await promise;
  } catch (error) {
    if (teamScheduleCache.get(key) === cacheEntry) teamScheduleCache.delete(key);
    throw error;
  } finally {
    cacheEntry.pending = false;
    pruneCache(teamScheduleCache, 500);
  }
}

async function loadSoccerTeamFixtures(teamId, competitionId) {
  const config = getLeagueConfig('SOCCER', competitionId);
  if (!config || !/^[a-zA-Z0-9_-]{1,24}$/.test(String(teamId || ''))) return [];
  const key = `SOCCER:${competitionId || ''}:${teamId}:fixtures`;
  const cached = getCacheEntry(teamScheduleCache, key);
  if (cached && cached.expiresAt > Date.now()) return cached.promise;

  const allUrl = `https://site.api.espn.com/apis/site/v2/sports/soccer/all/teams/${encodeURIComponent(teamId)}/schedule?fixture=true&_t=${Date.now()}`;
  const fallbackUrl = `${config.teams}/${encodeURIComponent(teamId)}/schedule?fixture=true&_t=${Date.now()}`;
  const promise = (async () => {
    let events = [];
    let allSucceeded = false;
    let fallbackSucceeded = false;
    let lastError = null;
    try {
      const json = await fetchJson(allUrl);
      events = extractScheduleEventArray(json);
      allSucceeded = true;
    } catch (error) {
      lastError = error;
    }
    if (!events.length) {
      try {
        const json = await fetchJson(fallbackUrl);
        events = extractScheduleEventArray(json);
        fallbackSucceeded = true;
      } catch (error) {
        lastError = error;
      }
    }
    if (!allSucceeded && !fallbackSucceeded) {
      throw lastError || new Error('Soccer fixtures unavailable.');
    }
    if (!events.length) return [];

    const eventMeta = new Map();
    for (const ev of events) {
      if (ev && ev.id) eventMeta.set(String(ev.id), ev.league || null);
    }
    const games = normalizeScoreboard({ events }, 'SOCCER');
    const defaultComp = SOCCER_COMPETITIONS[config.leagueSlug];
    for (const game of games) {
      const leagueInfo = eventMeta.get(String(game.id));
      const slug = leagueInfo && leagueInfo.slug ? String(leagueInfo.slug) : '';
      game.competitionId = Object.prototype.hasOwnProperty.call(SOCCER_COMPETITIONS, slug)
        ? slug
        : config.leagueSlug;
      game.competitionName =
        (leagueInfo && (leagueInfo.shortName || leagueInfo.abbreviation || leagueInfo.name)) ||
        (defaultComp ? defaultComp.name : 'Soccer');
    }
    return games;
  })();

  const cacheEntry = { promise, expiresAt: Date.now() + TEAM_SCHEDULE_TTL_MS, pending: true };
  setCacheEntry(teamScheduleCache, key, cacheEntry, 500);
  try {
    return await promise;
  } catch (error) {
    if (teamScheduleCache.get(key) === cacheEntry) teamScheduleCache.delete(key);
    throw error;
  } finally {
    cacheEntry.pending = false;
    pruneCache(teamScheduleCache, 500);
  }
}

async function getTeamScheduleGames(team, query = '') {
  if (!team || !ENDPOINTS[team.league]) return [];
  const hasExplicitYear = /\b(20\d{2})\b/.test(String(query || ''));
  const seasons = scheduleSeasonsForSearch(team.league, query);
  const requests = seasons.map((season) => loadTeamScheduleSeason(team.league, team.id, season, team.competitionId));
  if (team.league === 'SOCCER' && !hasExplicitYear) {
    requests.push(loadSoccerTeamFixtures(team.id, team.competitionId));
  }
  const results = await Promise.allSettled(requests);
  const seen = new Set();
  const games = [];
  for (const result of results) {
    if (result.status !== 'fulfilled') continue;
    for (const game of result.value || []) {
      const key = `${game.league}:${game.id}`;
      if (!game.id || seen.has(key)) continue;
      seen.add(key);
      games.push(game);
    }
  }
  games.sort((a, b) => {
    const stateRank = (game) => game.state === 'in' ? 0 : game.state === 'pre' ? 1 : 2;
    const rank = stateRank(a) - stateRank(b);
    if (rank) return rank;
    if (a.state === 'pre') return new Date(a.date || 0) - new Date(b.date || 0);
    return new Date(b.date || 0) - new Date(a.date || 0);
  });
  return games;
}

async function searchEspnTeams(query) {
  const q = String(query || '').trim();
  if (q.length < 2) return [];
  const allTeams = await getAllEspnTeams();
  const parts = splitMatchupQuery(q);
  const results = [];

  if (parts.length > 1) {
    for (const part of parts) {
      const ranked = allTeams
        .map((team) => ({ team, score: scoreTeamMatch(part, team) }))
        .filter((item) => item.score >= 28)
        .sort((a, b) => b.score - a.score);
      if (ranked[0] && !results.some((team) => team.league === ranked[0].team.league && team.id === ranked[0].team.id)) {
        results.push(ranked[0].team);
      }
    }
    return results.slice(0, 4);
  }

  return allTeams
    .map((team) => ({ team, score: scoreTeamMatch(q, team) }))
    .filter((item) => item.score >= 28)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map((item) => item.team);
}

function dateRangeString(start, end) {
  const ymd = (date) => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}${m}${d}`;
  };
  return `${ymd(start)}-${ymd(end)}`;
}

async function searchEspnGames(query) {
  const q = String(query || '').trim();
  if (q.length < 2) return [];

  // Prefer full team schedules. This finds completed games from prior seasons
  // and future fixtures that are not in the currently selected scoreboard date.
  let matchedTeams = [];
  try {
    const allTeams = await getAllEspnTeams();
    const parts = splitMatchupQuery(q);
    if (parts.length > 1) {
      matchedTeams = parts.map((part) => allTeams
        .map((team) => ({ team, score: scoreTeamMatch(part, team) }))
        .sort((a, b) => b.score - a.score)[0])
        .filter((item) => item && item.score >= 28)
        .map((item) => item.team)
        .filter((team, index, list) => list.findIndex((candidate) => candidate.league === team.league && candidate.id === team.id) === index)
        .slice(0, 2);
    } else {
      matchedTeams = allTeams
        .map((team) => ({ team, score: scoreTeamMatch(q, team) }))
        .filter((item) => item.score >= 28)
        .sort((a, b) => b.score - a.score)
        .slice(0, 1)
        .map((item) => item.team);
    }

    if (matchedTeams.length) {
      const schedules = await Promise.allSettled(matchedTeams.map((team) => getTeamScheduleGames(team, q)));
      const collected = schedules.flatMap((result) => result.status === 'fulfilled' ? result.value : []);
      const unique = new Map(collected.map((game) => [`${game.league}:${game.id}`, game]));
      let games = [...unique.values()];

      if (matchedTeams.length > 1 && matchedTeams.every((team) => team.league === matchedTeams[0].league)) {
        const bothTeams = games.filter((game) => matchedTeams.every((team) => gameIncludesTeam(game, team)));
        if (bothTeams.length) games = bothTeams;
      } else if (matchedTeams.length === 1) {
        games = games.filter((game) => gameIncludesTeam(game, matchedTeams[0]));
      }

      games.sort((a, b) => {
        if (a.state === 'in' && b.state !== 'in') return -1;
        if (b.state === 'in' && a.state !== 'in') return 1;
        if (a.state === 'pre' && b.state !== 'pre') return -1;
        if (b.state === 'pre' && a.state !== 'pre') return 1;
        if (a.state === 'pre') return new Date(a.date || 0) - new Date(b.date || 0);
        return new Date(b.date || 0) - new Date(a.date || 0);
      });
      return games.slice(0, 32);
    }
  } catch (_) {
    // Fall through to date-range scoreboard search if ESPN's team directory or
    // team schedule is temporarily unavailable.
  }

  // General fallback is reserved for explicit game/date searches. Never
  // scan every league's historical schedule for ordinary player-name text.
  const explicitGameQuery =
    /\\b(?:vs?\\.?|versus|at|game|games|schedule|scores?|live|match|matches)\\b|@|\\b20\\d{2}\\b/i.test(q);
  if (!explicitGameQuery) return [];

  const end = new Date();
  end.setDate(end.getDate() + 45);
  const start = new Date();
  start.setDate(start.getDate() - 14);
  const range = dateRangeString(start, end);
  const configs = Object.entries(ENDPOINTS).map(([league, endpoint]) => [league, endpoint.scoreboard]);
  const results = await Promise.allSettled(configs.map(async ([league, base]) => {
    const extra = league === 'CBB' ? '&groups=50&limit=400' : '&limit=400';
    const json = await fetchJson(`${base}?dates=${range}${extra}&_t=${Date.now()}`);
    return normalizeScoreboard(json, league);
  }));

  const tokens = normalizeTeamSearchText(q).split(' ').filter((token) =>
    !['vs', 'versus', 'at', 'game', 'games', 'schedule', 'scores', 'score', 'live', 'match', 'matches', 'today', 'tomorrow', 'yesterday'].includes(token)
  );
  const matches = [];
  const seen = new Set();
  for (const result of results) {
    if (result.status !== 'fulfilled') continue;
    for (const game of result.value || []) {
      const haystack = normalizeTeamSearchText([
        game.league,
        game.home && game.home.name, game.home && game.home.fullName, game.home && game.home.abbr,
        game.away && game.away.name, game.away && game.away.fullName, game.away && game.away.abbr,
        game.date,
        game.date ? new Date(game.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : ''
      ].filter(Boolean).join(' '));
      if (!tokens.every((token) => haystack.includes(token))) continue;
      const key = `${game.league}:${game.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      matches.push(game);
    }
  }
  matches.sort((a, b) => {
    if (a.state === 'in' && b.state !== 'in') return -1;
    if (b.state === 'in' && a.state !== 'in') return 1;
    if (a.state === 'pre' && b.state !== 'pre') return -1;
    if (b.state === 'pre' && a.state !== 'pre') return 1;
    if (a.state === 'pre') return new Date(a.date || 0) - new Date(b.date || 0);
    return new Date(b.date || 0) - new Date(a.date || 0);
  });
  return matches.slice(0, 24);
}

ipcMain.handle('player:search', async (_event, query, league) => {
  try {
    const results = await searchEspnPlayers(query, league);
    return { ok: true, results };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err || 'Search error'), results: [] };
  }
});

ipcMain.handle('game:search', async (_event, query) => {
  try {
    const results = await searchEspnGames(query);
    return { ok: true, results };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err || 'Game search error'), results: [] };
  }
});

ipcMain.handle('team:search', async (_event, query) => {
  try {
    const results = await searchEspnTeams(query);
    return { ok: true, results };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err || 'Team search error'), results: [] };
  }
});

ipcMain.handle('teams:directory', async (_event, league, competitionId) => {
  try {
    const safeLeague = String(league || '').toUpperCase();
    if (!ENDPOINTS[safeLeague]) return { ok: false, error: 'Unknown league.', teams: [] };
    const teams = await getEspnTeamDirectory(safeLeague, safeLeague === 'SOCCER' ? competitionId : undefined);
    return { ok: true, league: safeLeague, teams };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err || 'Team directory error'), teams: [] };
  }
});

ipcMain.handle('team:schedule', async (_event, league, teamId, query, competitionId) => {
  try {
    const safeLeague = String(league || '').toUpperCase();
    const safeTeamId = String(teamId || '');
    if (!ENDPOINTS[safeLeague] || !/^[a-zA-Z0-9_-]{1,24}$/.test(safeTeamId)) {
      return { ok: false, error: 'Invalid team selection.', results: [] };
    }
    const safeCompetitionId = safeLeague === 'SOCCER' && Object.prototype.hasOwnProperty.call(SOCCER_COMPETITIONS, competitionId)
      ? competitionId : undefined;
    const teams = await getEspnTeamDirectory(safeLeague, safeCompetitionId);
    const directoryTeam = teams.find((candidate) => candidate.id === safeTeamId);
    const team = directoryTeam
      ? { ...directoryTeam, competitionId: safeCompetitionId || directoryTeam.competitionId }
      : { id: safeTeamId, league: safeLeague, name: 'Selected team', abbr: '', logo: '', competitionId: safeCompetitionId };
    const results = await getTeamScheduleGames(team, String(query || ''));
    return { ok: true, team, results };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err || 'Team schedule error'), results: [] };
  }
});

function injuryEntries(raw) {
  const groups = [];
  if (Array.isArray(raw?.injuries)) groups.push(...raw.injuries);
  if (Array.isArray(raw?.athletes)) groups.push(...raw.athletes);
  if (Array.isArray(raw?.items)) groups.push(...raw.items);
  const out = [];
  for (const group of groups) {
    if (Array.isArray(group?.injuries)) {
      for (const item of group.injuries) out.push({ ...item, team: item.team || group.team });
    } else out.push(group);
  }
  return out;
}

function filterInjuriesForTeam(raw, team) {
  if (!raw) return null;
  const wantedId = String(team?.id || '');
  const wantedAbbr = String(team?.abbr || team?.abbreviation || '').toLowerCase();
  const wantedName = String(team?.displayName || team?.name || '').toLowerCase();
  const entries = injuryEntries(raw);
  const filtered = entries.filter((entry) => {
    const t = entry?.team || entry?.athlete?.team || entry?.player?.team || {};
    const id = String(t?.id ?? entry?.teamId ?? entry?.athlete?.teamId ?? entry?.player?.teamId ?? '');
    const abbr = String(t?.abbreviation ?? t?.abbr ?? entry?.teamAbbreviation ?? '').toLowerCase();
    const name = String(t?.displayName ?? t?.name ?? entry?.teamName ?? '').toLowerCase();
    return (wantedId && id === wantedId) ||
      (wantedAbbr && abbr === wantedAbbr) ||
      (wantedName && (name === wantedName || name.includes(wantedName) || wantedName.includes(name)));
  });
  return { ...raw, injuries: filtered };
}

async function loadTeamExtras(league, teamId, selectedTeam, competitionId) {
  const config = getLeagueConfig(league, competitionId);
  if (!config || !/^[a-zA-Z0-9_-]{1,24}$/.test(String(teamId || ''))) throw new Error('Invalid team selection.');
  const base = `${config.teams}/${encodeURIComponent(teamId)}`;
  const [teamInjuries, leagueInjuries, news] = await Promise.allSettled([
    fetchJson(`${base}/injuries?_t=${Date.now()}`),
    fetchJson(`${config.base}/injuries?_t=${Date.now()}`),
    fetchJson(`${base}/news?limit=10&_t=${Date.now()}`)
  ]);

  let injuries = teamInjuries.status === 'fulfilled' ? teamInjuries.value : null;
  let injuryError = teamInjuries.status === 'rejected'
    ? String(teamInjuries.reason?.message || teamInjuries.reason || '') : '';

  // Always enforce the selected team. ESPN's response shape can vary, and a
  // league feed must never be allowed to leak injuries from other teams.
  if (injuries) injuries = filterInjuriesForTeam(injuries, selectedTeam || { id: teamId });
  const directCount = injuryEntries(injuries).length;
  if (!directCount && leagueInjuries.status === 'fulfilled') {
    injuries = filterInjuriesForTeam(leagueInjuries.value, selectedTeam || { id: teamId });
    injuryError = '';
  } else if (!directCount && leagueInjuries.status === 'rejected' && !injuryError) {
    injuryError = String(leagueInjuries.reason?.message || leagueInjuries.reason || '');
  }

  return {
    injuries,
    news: news.status === 'fulfilled' ? news.value : null,
    injuryError,
    newsError: news.status === 'rejected' ? String(news.reason?.message || news.reason || '') : ''
  };
}


// Loads a full team roster and adds current-season games played.
async function loadTeamCenterRoster(league, teamId, competitionId) {
  const safeLeague = String(league || "").toUpperCase();
  const roster = await loadRoster(safeLeague, teamId, competitionId);

  if (!Array.isArray(roster) || !roster.length) return [];

  // NBA and CBB already receive season statistics inside loadRoster().
  // Other supported leagues are enriched here for the Team Center.
  if (["NBA", "CBB"].includes(safeLeague)) return roster;
  if (!ENDPOINTS[safeLeague] || !ENDPOINTS[safeLeague].athleteOverview) return roster;

  let cursor = 0;
  const workerCount = Math.min(4, roster.length);

  const workers = Array.from({ length: workerCount }, async () => {
    while (cursor < roster.length) {
      const index = cursor++;
      const player = roster[index];
      if (!player || !player.id) continue;
      player.seasonStats = await loadRosterSeasonStats(safeLeague, player.id, competitionId);
    }
  });

  await Promise.all(workers);
  return roster;
}

// Find the selected team record in ESPN standings.
async function loadTeamStandingRecord(league, teamId, competitionId) {
  try {
    const safeLeague = String(league || "").toUpperCase();
    const standings = await loadStandings(safeLeague, false, competitionId);
    const groups = Array.isArray(standings && standings.groups)
      ? standings.groups
      : [];

    let found = null;

    for (const group of groups) {
      const rows = Array.isArray(group && group.rows) ? group.rows : [];
      found = rows.find((row) => String(row.id || "") === String(teamId || ""));
      if (found) break;
    }

    if (!found) return null;

    const parseCount = (value) => {
      if (value === null || value === undefined || String(value).trim() === "") return null;
      const number = Number(String(value).replace(/,/g, ""));
      return Number.isFinite(number) ? number : null;
    };

    const wins = parseCount(found.wins);
    const losses = parseCount(found.losses);
    const ties = parseCount(found.ties);

    if (wins === null || losses === null) return null;

    const gamesPlayed = parseCount(found.played) ?? (wins + losses + (ties || 0));
    const display = safeLeague === "SOCCER"
      ? wins + "-" + (ties || 0) + "-" + losses
      : wins + "-" + losses + ((ties || 0) > 0 ? "-" + ties : "");

    return {
      wins,
      losses,
      ties: ties || 0,
      gamesPlayed,
      pct: String(found.pct || ""),
      points: found.points ?? null,
      gamesBehind: found.gb ?? null,
      pointsFor: found.pointsFor ?? null,
      pointsAgainst: found.pointsAgainst ?? null,
      goalDifference: found.diff ?? null,
      rank: found.rank ?? null,
      streak: found.streak || '',
      display,
      source: "ESPN standings"
    };
  } catch (_) {
    return null;
  }
}

ipcMain.handle('team:center:fetch', async (_event, league, teamId, competitionId) => {
  try {
    const safeLeague = String(league || "").toUpperCase();
    const safeTeamId = String(teamId || "");

    if (!ENDPOINTS[safeLeague] || !/^[a-zA-Z0-9_-]{1,24}$/.test(safeTeamId)) {
      return { ok: false, error: "Invalid team selection." };
    }

    const safeCompetitionId = safeLeague === "SOCCER" && Object.prototype.hasOwnProperty.call(SOCCER_COMPETITIONS, competitionId)
      ? competitionId : undefined;
    const config = getLeagueConfig(safeLeague, safeCompetitionId);
    const teams = await getEspnTeamDirectory(safeLeague, safeCompetitionId);
    const directoryTeam = teams.find((candidate) => candidate.id === safeTeamId) || {
      id: safeTeamId, league: safeLeague, name: "Selected team", abbr: "", logo: ""
    };

    const [detailResult, scheduleResult, extrasResult, rosterResult, recordResult] = await Promise.allSettled([
      config && config.teams
        ? fetchJson(`${config.teams}/${encodeURIComponent(safeTeamId)}?_t=${Date.now()}`)
        : Promise.resolve(null),
      getTeamScheduleGames({ ...directoryTeam, competitionId: safeCompetitionId || directoryTeam.competitionId }, ""),
      loadTeamExtras(safeLeague, safeTeamId, directoryTeam, safeCompetitionId),
      loadTeamCenterRoster(safeLeague, safeTeamId, safeCompetitionId),
      loadTeamStandingRecord(safeLeague, safeTeamId, safeCompetitionId)
    ]);

    const rawDetail = detailResult.status === "fulfilled" ? detailResult.value : null;
    const rawTeam = rawDetail && (rawDetail.team || rawDetail.sports?.[0]?.leagues?.[0]?.teams?.[0]?.team || rawDetail);
    const team = {
      ...directoryTeam,
      ...(rawTeam && typeof rawTeam === "object" ? {
        name: rawTeam.displayName || rawTeam.fullName || rawTeam.name || directoryTeam.name,
        fullName: rawTeam.displayName || rawTeam.fullName || directoryTeam.fullName,
        location: rawTeam.location || directoryTeam.location || "",
        country: rawTeam.country || rawTeam.address?.country || directoryTeam.country || "",
        founded: rawTeam.founded || rawTeam.established || rawTeam.foundingYear || directoryTeam.founded || "",
        venue: rawTeam.venue?.fullName || rawTeam.venue?.name || rawTeam.venueName || directoryTeam.venue || "",
        capacity: rawTeam.venue?.capacity || rawTeam.venueCapacity || directoryTeam.capacity || "",
        website: (Array.isArray(rawTeam.links) ? rawTeam.links.find((link) => /official|website/i.test(String(link.text || link.rel || "")))?.href : "") || rawTeam.website || directoryTeam.website || "",
        color: rawTeam.color ? "#" + String(rawTeam.color).replace(/^#/, "") : directoryTeam.color
      } : {}),
      competitionId: safeCompetitionId || directoryTeam.competitionId,
      competitionName: directoryTeam.competitionName || (safeCompetitionId && SOCCER_COMPETITIONS[safeCompetitionId]?.name) || ""
    };

    const schedule = scheduleResult.status === "fulfilled"
      ? scheduleResult.value
      : [];

    const extras = extrasResult.status === "fulfilled"
      ? extrasResult.value
      : { injuries: null, news: null };

    const roster = rosterResult.status === "fulfilled"
      ? rosterResult.value
      : [];

    const teamRecord = recordResult.status === "fulfilled"
      ? recordResult.value
      : null;

    return {
      ok: true,
      team,
      schedule,
      roster,
      teamRecord,
      injuries: extras.injuries,
      news: extras.news,
      errors: {
        schedule: scheduleResult.status === "rejected"
          ? String(scheduleResult.reason?.message || scheduleResult.reason || "")
          : "",
        injuries: extras.injuryError || "",
        news: extras.newsError || "",
        roster: rosterResult.status === "rejected"
          ? String(rosterResult.reason?.message || rosterResult.reason || "")
          : "",
        record: recordResult.status === "rejected"
          ? String(recordResult.reason?.message || recordResult.reason || "")
          : ""
      }
    };
  } catch (err) {
    return {
      ok: false,
      error: String((err && err.message) || err || "Team center error")
    };
  }
});



module.exports = {
  channels: [...apiHandlers.keys()],
  invoke: async (channel, args = []) => {
    const handler = apiHandlers.get(channel);
    if (!handler) throw new Error(`Unsupported API method: ${channel}`);
    return handler({ sender: null, senderFrame: null }, ...(Array.isArray(args) ? args : []));
  }
};
