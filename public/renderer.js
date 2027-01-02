'use strict';

/* Glass Scores: responsive readability, NFL team leaders and Open Match v1 */

(function () {
  const {
    periodLabel,
    statusInfo,
    orderGames,
    formatDateHeading,
    isGameFavorite
  } = window.GlassFormat;

  const MIN_SPIN_MS = 400;
  const TABS = ['NBA', 'NFL', 'MLB', 'UFC', 'SOCCER', 'CBB', 'CFB', 'LIVE'];
  const FAVORITE_LEAGUE_OPTIONS = [
    { sport: 'BASKETBALL', label: 'Basketball', leagues: [['NBA', 'NBA'], ['CBB', 'College Basketball']] },
    { sport: 'FOOTBALL', label: 'Football', leagues: [['NFL', 'NFL'], ['CFB', 'College Football']] },
    { sport: 'BASEBALL', label: 'Baseball', leagues: [['MLB', 'MLB']] },
    { sport: 'SOCCER', label: 'Soccer', leagues: [
      ['SOCCER:eng.1', 'Premier League'], ['SOCCER:eng.2', 'EFL Championship'],
      ['SOCCER:esp.1', 'La Liga'], ['SOCCER:ger.1', 'Bundesliga'],
      ['SOCCER:ita.1', 'Serie A'], ['SOCCER:fra.1', 'Ligue 1'],
      ['SOCCER:usa.1', 'MLS'], ['SOCCER:mex.1', 'Liga MX'],
      ['SOCCER:uefa.champions', 'Champions League'], ['SOCCER:uefa.europa', 'Europa League'],
      ['SOCCER:ned.1', 'Eredivisie'], ['SOCCER:por.1', 'Primeira Liga'],
      ['SOCCER:sco.1', 'Scottish Premiership'], ['SOCCER:bra.1', 'Brasileirão'],
      ['SOCCER:conmebol.libertadores', 'Copa Libertadores'], ['SOCCER:usa.nwsl', 'NWSL']
    ] },
    { sport: 'MMA', label: 'MMA', leagues: [['UFC', 'MMA / UFC']] }
  ];
  const FAVORITE_SPORT_OPTIONS = [
    { key: 'BASKETBALL', label: 'Basketball', icon: '🏀', leagues: ['NBA', 'CBB'] },
    { key: 'FOOTBALL', label: 'Football', icon: '🏈', leagues: ['NFL', 'CFB'] },
    { key: 'BASEBALL', label: 'Baseball', icon: '⚾', leagues: ['MLB'] },
    { key: 'SOCCER', label: 'Soccer', icon: '⚽', leagues: ['SOCCER'] },
    { key: 'MMA', label: 'MMA', icon: '🥊', leagues: ['UFC'] }
  ];


  const LEAGUES = ['NBA', 'NFL', 'MLB', 'SOCCER', 'CBB', 'CFB'];
  const SCORE_LEAGUES = ['NBA', 'NFL', 'CBB', 'CFB', 'MLB', 'SOCCER', 'UFC'];
  const PLAYOFF_LEAGUES = ['NBA', 'NFL', 'MLB'];

  // Use the device's local system clock and timezone for all dates and times.
  function localDateParts(value = new Date()) {
    const d = value instanceof Date ? value : new Date(value);
    return {
      year: d.getFullYear(),
      month: d.getMonth() + 1,
      day: d.getDate()
    };
  }

  function localTodayDate() {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0, 0);
  }

  function selectedDateParts(date) {
    const d = date instanceof Date ? date : new Date(date);
    return {
      year: d.getFullYear(),
      month: d.getMonth() + 1,
      day: d.getDate()
    };
  }

  function toEspnDateLocal(date) {
    return window.GlassFormat.toEspnDate(date instanceof Date ? date : new Date(date));
  }

  const params = new URLSearchParams(window.location.search);
  document.documentElement.classList.add('mode-' + (params.get('mode') === 'acrylic' ? 'acrylic' : 'css'));

  const els = {
    list: document.getElementById('list'),
    segmented: document.getElementById('segmented'),
    liveDot: document.getElementById('liveDot'),
    favCountBadge: document.getElementById('favCountBadge'),
    updated: document.getElementById('updated'),
    settingsBtn: document.getElementById('settingsBtn'),
    themeToggle: document.getElementById('themeToggle'),
    pin: document.getElementById('pin'),
    close: document.getElementById('close'),
    minimize: document.getElementById('minimize'),
    fullscreen: document.getElementById('fullscreen'),
    tabs: Array.from(document.querySelectorAll('.seg')),
    homeViewButtons: Array.from(document.querySelectorAll('[data-home-view]')),
    scoresPanel: document.getElementById('scoresPanel'),
    standingsPanel: document.getElementById('standingsPanel'),
    playoffPanel: document.getElementById('playoffPanel'),
    motorsportsPanel: document.getElementById('motorsportsPanel'),
    motorsports24x7Section: document.getElementById('motorsports24x7Section'),
    motorsports24x7Grid: document.getElementById('motorsports24x7Grid'),
    motorsports24x7Status: document.getElementById('motorsports24x7Status'),
    motorsportsRefreshBtn: document.getElementById('motorsportsRefreshBtn'),
    motorsportsSeasonSelect: document.getElementById('motorsportsSeasonSelect'),
    motorsportsStandingsMode: document.getElementById('motorsportsStandingsMode'),
    motorsportsStandingsPanel: document.getElementById('motorsportsStandingsPanel'),
    motorsportsStatus: document.getElementById('motorsportsStatus'),
    motorsportsSummary: document.getElementById('motorsportsSummary'),
    motorsportsNextRace: document.getElementById('motorsportsNextRace'),
    motorsportsLatestResults: document.getElementById('motorsportsLatestResults'),
    motorsportsDrivers: document.getElementById('motorsportsDrivers'),
    motorsportsConstructors: document.getElementById('motorsportsConstructors'),
    motorsportsDriversMeta: document.getElementById('motorsportsDriversMeta'),
    motorsportsConstructorsMeta: document.getElementById('motorsportsConstructorsMeta'),
    motorsportsCalendar: document.getElementById('motorsportsCalendar'),
    motorsportsCalendarMeta: document.getElementById('motorsportsCalendarMeta'),
    streamsRefreshBtn: document.getElementById('streamsRefreshBtn'),
    streamCatalogSearch: document.getElementById('streamCatalogSearch'),
    streamCatalogStatus: document.getElementById('streamCatalogStatus'),
    streamCatalogGrid: document.getElementById('streamCatalogGrid'),
    streamCatalogMore: document.getElementById('streamCatalogMore'),
    streamCatalogMoreBtn: document.getElementById('streamCatalogMoreBtn'),
    nflRedZonePanel: document.getElementById('nflRedZonePanel'),
    nflRedZoneStatus: document.getElementById('nflRedZoneStatus'),
    nflRedZoneSources: document.getElementById('nflRedZoneSources'),
    nflRedZoneRefreshBtn: document.getElementById('nflRedZoneRefreshBtn'),
    standingsContent: document.getElementById('standingsContent'),
    playoffContent: document.getElementById('playoffContent'),
    standingsTitle: document.getElementById('standingsTitle'),
    playoffTitle: document.getElementById('playoffTitle'),
    standingsLeagueSelect: document.getElementById('standingsLeagueSelect'),
    playoffLeagueSelect: document.getElementById('playoffLeagueSelect'),
    rightTeamComparison: document.getElementById('rightTeamComparison'),
    rightComparisonTitle: document.getElementById('rightComparisonTitle'),
    rightRailStatus: document.getElementById('rightRailStatus'),
    rightPlayerDetails: document.getElementById('rightPlayerDetails'),
    featuredGame: document.getElementById('featuredGame'),

    // Search bar
    searchWrap: document.getElementById('searchWrap'),
    playerSearchInput: document.getElementById('playerSearchInput'),
    clearSearchBtn: document.getElementById('clearSearchBtn'),
    searchResults: document.getElementById('searchResults'),

    prevDay: document.getElementById('prevDay'),
    nextDay: document.getElementById('nextDay'),
    dateDisplayBtn: document.getElementById('dateDisplayBtn'),
    dateLabel: document.getElementById('dateLabel'),
    dateInput: document.getElementById('dateInput'),
    soccerCompetitionSelect: document.getElementById('soccerCompetitionSelect'),
    cbbScheduleSort: document.getElementById('cbbScheduleSort'),
    cbbScheduleToolbar: document.getElementById('cbbScheduleToolbar'),
    cbbSchedulePicker: document.getElementById('cbbSchedulePicker'),
    cbbScheduleTrigger: document.getElementById('cbbScheduleTrigger'),
    cbbScheduleLabel: document.getElementById('cbbScheduleLabel'),
    cbbScheduleMenu: document.getElementById('cbbScheduleMenu'),
    cfbScheduleSort: document.getElementById('cfbScheduleSort'),
    cfbScheduleToolbar: document.getElementById('cfbScheduleToolbar'),
    cfbSchedulePicker: document.getElementById('cfbSchedulePicker'),
    cfbScheduleTrigger: document.getElementById('cfbScheduleTrigger'),
    cfbScheduleLabel: document.getElementById('cfbScheduleLabel'),
    cfbScheduleMenu: document.getElementById('cfbScheduleMenu'),
    soccerCompetitionPicker: document.getElementById('soccerCompetitionPicker'),
    soccerCompetitionTrigger: document.getElementById('soccerCompetitionTrigger'),
    soccerCompetitionMenu: document.getElementById('soccerCompetitionMenu'),
    soccerCompetitionLabel: document.getElementById('soccerCompetitionLabel'),
    // The blue Today shortcut has been intentionally removed from the UI.
    // Keep the reference null-safe for older index.html versions.
    todayBtn: document.getElementById('todayBtn'),

    statsDrawer: document.getElementById('statsDrawer'),
    closeStatsBtn: document.getElementById('closeStatsBtn'),
    refreshStatsBtn: document.getElementById('refreshStatsBtn'),
    statsHero: document.getElementById('statsHero'),
    detailTabs: Array.from(document.querySelectorAll('.detail-tab')),
    shotChartTabBtn: document.getElementById('shotChartTabBtn'),
    pbpLiveDot: document.getElementById('pbpLiveDot'),
    statsTeamTabs: document.getElementById('statsTeamTabs'),
    statsBody: document.getElementById('statsBody'),
    shotsToolbar: document.getElementById('shotsToolbar'),
    shotsBody: document.getElementById('shotsBody'),
    pbpToolbar: document.getElementById('pbpToolbar'),
    pbpBody: document.getElementById('pbpBody'),
    probabilityBody: document.getElementById('probabilityBody'),
    soccerStatsBody: document.getElementById('soccerStatsBody'),
    soccerLineupsBody: document.getElementById('soccerLineupsBody'),
    soccerTimelineBody: document.getElementById('soccerTimelineBody'),
    soccerPlayersBody: document.getElementById('soccerPlayersBody'),
    watchStatus: document.getElementById('watchStatus'),
    watchProvider: document.getElementById('watchProvider'),
    watchSourceSelect: document.getElementById('watchSourceSelect'),
    watchRefreshSourcesBtn: document.getElementById('watchRefreshSourcesBtn'),
    watchSourceResolution: document.getElementById('watchSourceResolution'),
    watchPlayBtn: document.getElementById('watchPlayBtn'),

    playerModal: document.getElementById('playerModal'),
    closePlayerBtn: document.getElementById('closePlayerBtn'),
    playerModalTitle: document.getElementById('playerModalTitle'),
    playerModalBody: document.getElementById('playerModalBody'),

    settingsDrawer: document.getElementById('settingsDrawer'),
    closeSettingsBtn: document.getElementById('closeSettingsBtn'),
    setTheme: document.getElementById('setTheme'),
    setRefresh: document.getElementById('setRefresh'),
    setDefaultTab: document.getElementById('setDefaultTab'),
    setPinFavs: document.getElementById('setPinFavs'),
    setShowRecords: document.getElementById('setShowRecords'),
    setShowLeaders: document.getElementById('setShowLeaders'),
    setCompact: document.getElementById('setCompact'),
    teamChipGrid: document.getElementById('teamChipGrid'),
    favTeamSearchInput: document.getElementById('favTeamSearchInput'),
    clearFavTeamSearch: document.getElementById('clearFavTeamSearch'),
    favLeagueFilters: document.getElementById('favLeagueFilters'),
    favoriteDirectoryCount: document.getElementById('favoriteDirectoryCount'),
    liveFilters: document.getElementById('liveFilters')
  };

  const state = {
  shotChartSignature: new Map(),
    tab: 'LIVE',
    homeView: 'scores',
    selectedDate: localTodayDate(),
    calendarDateKeys: new Set(),
    soccerCompetition: 'eng.1',
    data: {
      NBA: { games: [], loaded: false, error: null },
      NFL: { games: [], loaded: false, error: null },
      CBB: { games: [], loaded: false, error: null },
      CFB: { games: [], loaded: false, error: null },
      MLB: { games: [], loaded: false, error: null },
      SOCCER: { games: [], loaded: false, error: null },
      UFC: { games: [], loaded: false, error: null }
    },
    fetchedAt: null,
    loading: false,
    timer: null,
    pinned: true,
    favLeagueFilter: 'ALL',
    teamDirectories: { NBA: [], NFL: [], CBB: [], CFB: [], MLB: [], SOCCER: [] },
    teamDirectoryLoaded: { NBA: false, NFL: false, CBB: false, CFB: false, MLB: false, SOCCER: false },
    teamDirectoryLoading: false,
    cbbScheduleSort: 'time',
    cbbConferenceByTeamId: new Map(),
    cbbConferenceNames: [],
    cbbConferenceEntries: [],
    cbbConferenceAbbrByName: new Map(),
    cbbNationalRankByTeamId: new Map(),
    cbbConferenceLookupPromise: null,
    cbbConferenceLookupLoaded: false,
    cfbScheduleSort: 'time',
    cfbConferenceByTeamId: new Map(),
    cfbConferenceNames: [],
    cfbConferenceEntries: [],
    cfbConferenceAbbrByName: new Map(),
    cfbNationalRankByTeamId: new Map(),
    cfbConferenceLookupPromise: null,
    cfbConferenceLookupLoaded: false,
    liveLevelFilter: 'all',
    liveSportFilter: 'all',
    activeGame: null,
    activeStatsTeam: null,
    teamCenter: null,
    detailView: 'box',
    shotFilterTeam: 'ALL',
    shotFilterPlayer: 'ALL',
    shotFilterResult: 'ALL',
    pbpScoringOnly: false,
    summaryCache: new Map(),
    rightRailRequested: new Set(),
    standingsCache: new Map(),
    probabilityCache: new Map(),
    fullscreen: false,
    rosterCache: new Map(),
    playerCache: new Map(),
    motorsports: { loaded: false, loading: false, error: '', data: null, refreshTimer: null, season: new Date().getFullYear(), standingsMode: 'drivers' },
    streamsHub: {
      categories: [],
      categoriesLoaded: false,
      categoriesLoading: false,
      categoryKey: '',
      categoryProgress: new Map(),
      liveCatalog: null,
      liveNowIds: new Set(),
      liveNowKeys: new Set(),
      liveNowItems: [],
      liveNowFetchedAt: 0,
      liveNowLoading: false,
      liveNowPromise: null,
      forcedLiveGames: [],
      forcedLiveSyncAt: 0,
      forcedLiveSyncPromise: null,
      items: [],
      f1ChannelItems: [],
      f1ChannelSourceCache: new Map(),
      loading: false,
      error: '',
      search: '',
      expandedKey: ''
    },
    settings: {
      refreshIntervalSec: 15,
      theme: (window.glassOptions && ['dark', 'light', 'system'].includes(window.glassOptions.theme)) ? window.glassOptions.theme : 'dark',
      defaultTab: 'LIVE',
      showRecords: true,
      showQuickLeaders: true,
      pinFavoritesFirst: true,
      pinnedGameKey: '',
      compactCards: false,
      favorites: [],
      favoriteLeagues: [],
      favoriteSports: [],
      favoriteSetupComplete: false
    }
  };

  const nflRedZoneState = {
    loading: false,
    loadedAt: 0,
    promise: null,
    message: 'Checking your Sports Streams addon for NFL RedZone…',
    entries: []
  };

  const cards = new Map();
  const scoreboardClientCache = new Map();
  const SCOREBOARD_CLIENT_CACHE_TTL_MS = 5 * 1000;
  const SCOREBOARD_CLIENT_CACHE_MAX = 240;

  const SCOREBOARD_PERSISTENT_CACHE_KEY = 'scores-and-streams-scoreboards-v1';
  const SCOREBOARD_PERSISTENT_STALE_MS = 21 * 24 * 60 * 60 * 1000;
  let scoreboardPersistentCacheHydrated = false;

  function scoreboardClientCacheTtl(dateParam) {
    const value = String(dateParam || '');
    if (!/^\d{8}$/.test(value)) return 20 * 1000;
    const now = new Date();
    const today = toEspnDateLocal(now);
    const yesterdayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12, 0, 0, 0);
    const yesterday = toEspnDateLocal(yesterdayDate);
    if (value > today) return 15 * 60 * 1000;
    if (value < yesterday) return 24 * 60 * 60 * 1000;
    return 20 * 1000;
  }

  function hydratePersistentScoreboardCache() {
    if (scoreboardPersistentCacheHydrated) return;
    scoreboardPersistentCacheHydrated = true;
    try {
      const saved = JSON.parse(localStorage.getItem(SCOREBOARD_PERSISTENT_CACHE_KEY) || '{}');
      const entries = saved && saved.entries && typeof saved.entries === 'object' ? saved.entries : {};
      const now = Date.now();
      for (const [key, item] of Object.entries(entries)) {
        if (!item || !item.value || item.value.ok !== true || !Array.isArray(item.value.games)) continue;
        const savedAt = Number(item.savedAt) || 0;
        if (!savedAt || now - savedAt > SCOREBOARD_PERSISTENT_STALE_MS) continue;
        scoreboardClientCache.set(key, {
          value: item.value,
          expiresAt: savedAt + Math.max(0, Number(item.ttlMs) || 0),
          staleUntil: savedAt + SCOREBOARD_PERSISTENT_STALE_MS,
          savedAt
        });
      }
    } catch (_) {}
  }

  function persistScoreboardCacheEntry(key, value, ttlMs) {
    if (!value || value.ok !== true || !Array.isArray(value.games)) return;
    try {
      hydratePersistentScoreboardCache();
      let saved = {};
      try { saved = JSON.parse(localStorage.getItem(SCOREBOARD_PERSISTENT_CACHE_KEY) || '{}'); } catch (_) {}
      const entries = saved && saved.entries && typeof saved.entries === 'object' ? saved.entries : {};
      entries[key] = { value, savedAt: Date.now(), ttlMs };
      const ordered = Object.entries(entries)
        .sort((a, b) => Number(b[1] && b[1].savedAt || 0) - Number(a[1] && a[1].savedAt || 0))
        .slice(0, 36);
      localStorage.setItem(SCOREBOARD_PERSISTENT_CACHE_KEY, JSON.stringify({
        version: 1,
        entries: Object.fromEntries(ordered)
      }));
    } catch (_) {
      // Storage may be disabled or full; the in-memory and Cloudflare edge
      // caches still work normally.
    }
  }

  function updateVisibleScoreboardFromBackground(league, dateParam, result) {
    if (!result || result.ok !== true || dateParam !== toEspnDateLocal(state.selectedDate)) return;
    const visible = state.tab === 'LIVE'
      ? getHomeFavoriteLeagues().includes(league)
      : state.tab === 'FAV'
        ? (state.settings.favorites || []).some((item) => String(item).split(':')[0].toUpperCase() === league)
        : state.tab === league;
    if (!visible) return;
    state.data[league] = { games: result.games, loaded: true, error: null };
    state.fetchedAt = Date.now();
    renderHeader();
    renderList();
    renderFeaturedGame();
  }
  let scoreboardRequestSequence = 0;
  let customCalendarRequestSequence = 0;
  let customCalendarDateKeys = new Set();
  let customCalendarLoadedKey = '';

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function teamLogoUrls(team, league) {
    if (!team) return [];
    const values = [];
    const add = (value) => {
      if (value && typeof value === 'object') value = value.href || value.url || value.src || '';
      let url = String(value || '').trim();
      if (url.startsWith('//')) url = 'https:' + url;
      else if (/^http:\/\//i.test(url)) url = url.replace(/^http:\/\//i, 'https://');
      else if (url.startsWith('/')) url = 'https://a.espncdn.com' + url;
      if (/^https:\/\//i.test(url) && !values.includes(url)) values.push(url);
    };
    (Array.isArray(team.logoCandidates) ? team.logoCandidates : []).forEach(add);
    add(team.logo); add(team.logoDark); add(team.logoLight);
    (Array.isArray(team.logos) ? team.logos : []).forEach(add);
    const abbr = String(team.abbr || team.abbreviation || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const id = String(team.id || '').replace(/[^0-9]/g, '');
    const code = String(league || team.league || '').toUpperCase();
    if (code === 'NBA' && abbr) {
      add(`https://a.espncdn.com/i/teamlogos/nba/500/${abbr}.png`);
      add(`https://a.espncdn.com/i/teamlogos/nba/500/scoreboard/${abbr}.png`);
    } else if (code === 'NFL' && abbr) {
      add(`https://a.espncdn.com/i/teamlogos/nfl/500/scoreboard/${abbr}.png`);
      add(`https://a.espncdn.com/i/teamlogos/nfl/500/${abbr}.png`);
    } else if ((code === 'CBB' || code === 'CFB') && id) {
      add(`https://a.espncdn.com/i/teamlogos/ncaa/500/${id}.png`);
      add(`https://a.espncdn.com/i/teamlogos/ncaa/500/${id}.jpg`);
    }
    return values;
  }

  function applyTeamLogo(img, fallback, team, league, onFallback) {
    const candidates = teamLogoUrls(team, league);
    const signature = candidates.join('|');

    const showFallback = () => {
      // Inline !important deliberately outranks the legacy mobile/PWA rules
      // that previously forced failed images back to display:block.
      img.dataset.logoFailed = '1';
      img.style.setProperty('display', 'none', 'important');
      if (fallback) fallback.hidden = true;
      if (typeof onFallback === 'function') onFallback(true);
    };
    const showLogo = () => {
      delete img.dataset.logoFailed;
      img.style.removeProperty('display');
      if (fallback) fallback.hidden = true;
      if (typeof onFallback === 'function') onFallback(false);
    };

    if (img.dataset.logoSignature === signature) {
      if (img.dataset.logoFailed === '1') showFallback();
      return;
    }

    img.dataset.logoSignature = signature;
    img.alt = '';
    img.referrerPolicy = 'strict-origin-when-cross-origin';
    let index = -1;

    img.onerror = () => {
      index += 1;
      if (index < candidates.length) {
        img.style.removeProperty('display');
        img.src = candidates[index];
      } else {
        showFallback();
      }
    };
    img.onload = () => showLogo();

    if (!candidates.length) {
      showFallback();
      return;
    }

    showLogo();
    index = 0;
    img.src = candidates[index];
  }

  function createTeamLogoFrame(team, league, imageClass, frameClass) {
    const frame = el('span', `team-logo-frame ${frameClass || ''}`.trim());
    const img = el('img', imageClass || 'team-logo-image');
    const fallback = el('span', 'team-logo-fallback', String(team && (team.abbr || team.abbreviation) || '•').slice(0, 4));
    fallback.hidden = true;
    frame.append(img, fallback);
    applyTeamLogo(img, fallback, team, league);
    return frame;
  }

  const SEARCH_NOISE_WORDS = new Set([
    'vs','versus','at','game','games','matchup','matchups','upcoming','recent','schedule','results','scores','score',
    'stats','stat','player','players','team','teams','history','last','night','today','tomorrow','yesterday','next',
    'season','year','who','what','when','where','how','does','did','is','the','a','an','of','for','in','on','to',
    'me','show','find','look','up','latest','all','about','top','leading','leader','leaders','points','point','scoring',
    'rank','ranking','record','standings','basketball','football','nba','nfl','cbb','cfb','current','right','now'
  ]);

  function searchTokens(value) {
    return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/)
      .filter((token) => token.length > 1 && !SEARCH_NOISE_WORDS.has(token) && !/^\d{2,4}$/.test(token));
  }

  function tokenCloseMatch(queryToken, candidateToken) {
    if (queryToken === candidateToken) return true;
    if (queryToken.length >= 3 && candidateToken.length >= 3 &&
        (candidateToken.startsWith(queryToken) || queryToken.startsWith(candidateToken))) return true;
    if (Math.min(queryToken.length, candidateToken.length) < 5 || Math.abs(queryToken.length - candidateToken.length) > 1) return false;
    let prev = Array.from({ length: candidateToken.length + 1 }, (_, i) => i);
    for (let i = 1; i <= queryToken.length; i += 1) {
      const cur = [i];
      for (let j = 1; j <= candidateToken.length; j += 1) {
        cur[j] = Math.min(cur[j - 1] + 1, prev[j] + 1,
          prev[j - 1] + (queryToken[i - 1] === candidateToken[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[candidateToken.length] <= 1;
  }

  function isRelevantNamedResult(query, names, minimumMatches = 1) {
    const wanted = searchTokens(query);
    const haystack = searchTokens((Array.isArray(names) ? names : [names]).filter(Boolean).join(' '));
    if (!wanted.length || !haystack.length) return false;
    const matches = wanted.filter((token) => haystack.some((candidate) => tokenCloseMatch(token, candidate)));
    const uniqueMatches = new Set(matches);
    return uniqueMatches.size >= minimumMatches;
  }

  function isRelevantPlayer(query, player) {
    return isRelevantNamedResult(query, [player && player.name], 1);
  }

  function teamSearchScore(query, team) {
    if (!team) return 0;
    const wanted = searchTokens(query);
    if (!wanted.length) return 0;

    const aliases = [
      team.name, team.fullName, team.shortName,
      team.abbr, team.nickname
    ].filter(Boolean);

    let bestScore = 0;
    for (const alias of aliases) {
      const normalizedAlias = searchTokens(alias);
      if (!normalizedAlias.length) continue;

      const exactAlias = normalizedAlias.length === wanted.length &&
        wanted.every((token) => normalizedAlias.includes(token));
      if (exactAlias) {
        bestScore = Math.max(bestScore, 1000 + normalizedAlias.length);
        continue;
      }

      let matched = 0;
      let score = 0;
      for (const token of wanted) {
        if (normalizedAlias.includes(token)) {
          matched++;
          score += 100;
        } else if (normalizedAlias.some((candidate) =>
          token.length >= 3 && candidate.startsWith(token)
        )) {
          matched++;
          score += 60;
        } else if (normalizedAlias.some((candidate) =>
          tokenCloseMatch(token, candidate)
        )) {
          matched++;
          score += 25;
        }
      }

      if (matched === wanted.length) score += 200;
      if (matched) bestScore = Math.max(bestScore, score);
    }
    return bestScore;
  }

  function isRelevantTeam(query, team) {
    return teamSearchScore(query, team) > 0;
  }

  function isRelevantGame(query, game) {
    const names = [game && game.away && game.away.name, game && game.away && game.away.fullName,
      game && game.away && game.away.abbr, game && game.home && game.home.name,
      game && game.home && game.home.fullName, game && game.home && game.home.abbr];
    const matchup = /\b(?:vs?\.?|versus|at)\b|@/i.test(String(query || ''));
    return isRelevantNamedResult(query, names, matchup ? 2 : 1);
  }

  function formatClock(ts) {
    return new Date(ts).toLocaleTimeString([], {
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit'
    });
  }

  function isToday(d) {
    const selected = selectedDateParts(d);
    const now = localDateParts();
    return selected.year === now.year && selected.month === now.month && selected.day === now.day;
  }

  function resolvedTheme(preference = state.settings.theme) {
    if (preference === 'dark' || preference === 'light') return preference;
    try {
      return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    } catch (_) {
      return 'dark';
    }
  }

  function applyVisualSettings() {
    const s = state.settings;
    const preference = ['dark', 'light', 'system'].includes(s.theme) ? s.theme : 'dark';
    const theme = resolvedTheme(preference);

    // Apply the resolved palette on the document root AND body. The dashboard
    // contains its own nested translucent panels, so both are explicitly themed.
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.setAttribute('data-theme-preference', preference);
    document.body.setAttribute('data-theme', theme);
    document.body.classList.toggle('theme-light', theme === 'light');
    document.body.classList.toggle('theme-dark', theme === 'dark');

    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute(
        'content',
        theme === 'light' ? '#f4f6fa' : '#090a0e'
      );
    }
    try {
      const gp = JSON.parse(localStorage.getItem('glass-preferences-v1') || '{}');
      if (gp && gp.theme !== preference) {
        gp.theme = preference;
        localStorage.setItem('glass-preferences-v1', JSON.stringify(gp));
      }
      if (window.glassOptions) window.glassOptions.theme = preference;
    } catch (_) {}
    window.dispatchEvent(new CustomEvent('glass-theme-changed', { detail: { preference, resolved: theme } }));
    document.body.classList.toggle('hide-records', !s.showRecords);
    document.body.classList.toggle('hide-leaders', !s.showQuickLeaders);
    document.body.classList.toggle('compact', !!s.compactCards);

    if (els.themeToggle) {
      const nextTheme = theme === 'dark' ? 'light' : 'dark';
      els.themeToggle.title = `Switch to ${nextTheme} theme`;
      els.themeToggle.setAttribute('aria-label', `Switch to ${nextTheme} theme`);
      els.themeToggle.setAttribute('aria-pressed', String(theme === 'light'));
      els.themeToggle.innerHTML = theme === 'dark'
        ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.2 15.4A8.5 8.5 0 0 1 8.6 3.8 8.6 8.6 0 1 0 20.2 15.4Z"></path></svg>'
        : '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"></path></svg>';
    }

    if (els.setTheme) els.setTheme.value = preference;
    if (els.setRefresh) els.setRefresh.value = String(s.refreshIntervalSec ?? 15);
    if (els.setDefaultTab) els.setDefaultTab.value = s.defaultTab || 'LIVE';
    if (els.setPinFavs) els.setPinFavs.checked = !!s.pinFavoritesFirst;
    if (els.setShowRecords) els.setShowRecords.checked = !!s.showRecords;
    if (els.setShowLeaders) els.setShowLeaders.checked = !!s.showQuickLeaders;
    if (els.setCompact) els.setCompact.checked = !!s.compactCards;
  }

  async function updateSettings(patch) {
    Object.assign(state.settings, patch);
    applyVisualSettings();
    if (patch.favoriteLeagues || patch.favorites) renderFavoriteLeaguePills();
    if (patch.favoriteSports) renderFavoriteSportPills();
    renderList();
    renderFeaturedGame();
    schedule();
    try {
      await window.widget.saveSettings(patch);
    } catch (_) {}
    if (patch.favorites) { favoriteNextGameCache.clear(); if (state.tab === 'FAV') loadFavoriteNextGames(); }
    if (patch.favorites || patch.favoriteLeagues || patch.favoriteSports) { cards.clear(); if (state.tab === 'LIVE') void refresh(); }
  }

  function isTeamFav(league, abbr) {
    return state.settings.favorites.includes(league + ':' + abbr);
  }

  async function toggleFavoriteTeam(league, abbr) {
    const key = league + ':' + abbr;
    const list = state.settings.favorites.slice();
    const idx = list.indexOf(key);
    if (idx >= 0) list.splice(idx, 1);
    else list.push(key);
    await updateSettings({ favorites: list });
    renderTeamChips();
  }

  /* ---------------------------------------------------------------- */
  /* Global Player Search Bar                                          */
  /* ---------------------------------------------------------------- */
  let searchDebounce = null;
  let searchRequestSequence = 0;
  // Keep recently expanded team schedules warm as the user searches.
  const teamScheduleSearchCache = new Map();

  function closeSearchDropdown() {
    els.searchResults.hidden = true;
  }

  function clearSearch() {
    els.playerSearchInput.value = '';
    els.clearSearchBtn.hidden = true;
    els.searchResults.hidden = true;
    els.searchResults.replaceChildren();
    els.searchResults.classList.remove('has-search-game-results');
  }

  function syncSearchBarVisibility() {
    const anyDrawerOpen =
      (els.statsDrawer && !els.statsDrawer.hidden) ||
      (els.playerModal && !els.playerModal.hidden) ||
      (els.settingsDrawer && !els.settingsDrawer.hidden);
    if (els.searchWrap) {
      els.searchWrap.hidden = anyDrawerOpen;
    }
    if (anyDrawerOpen) {
      clearSearch();
    }
  }

  els.playerSearchInput.addEventListener('input', () => {
    const q = els.playerSearchInput.value.trim();
    els.clearSearchBtn.hidden = q.length === 0;
    clearTimeout(searchDebounce);
    const requestId = ++searchRequestSequence;
    if (q.length < 2) {
      els.searchResults.hidden = true;
      els.searchResults.replaceChildren();
      els.searchResults.classList.remove('has-search-game-results');
      return;
    }
    // Debounce player, team, and game searches.
    searchDebounce = setTimeout(() => runPlayerSearch(q, { requestId }), 300);
  });

  els.playerSearchInput.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    const q = els.playerSearchInput.value.trim();
    if (q.length < 2) return;
    event.preventDefault();
    clearTimeout(searchDebounce);
    const requestId = ++searchRequestSequence;
    // Enter immediately runs the regular ESPN player, team, and game search.
    if (window.scoresAnalytics) {
      const lengthBucket = q.length < 5 ? '2-4' : q.length < 10 ? '5-9' : '10-plus';
      window.scoresAnalytics.track('search_submit', { query_length_bucket: lengthBucket });
    }
    runPlayerSearch(q, { requestId });
  });

  els.clearSearchBtn.addEventListener('click', () => {
    searchRequestSequence += 1;
    clearTimeout(searchDebounce);
    clearSearch();
    els.playerSearchInput.focus();
  });

  function searchGameStatus(game) {
    if (!game) return '';
    if (game.state === 'in') return 'LIVE';
    if (game.state === 'pre') return game.shortDetail || game.description || 'UPCOMING';
    return game.shortDetail || game.statusName || 'FINAL';
  }

  function searchGameDate(game) {
    if (!game || !game.date) return '';
    const d = new Date(game.date);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
  }

  async function showTeamScheduleInSearch(team) {
    const query = els.playerSearchInput.value.trim();
    const requestId = ++searchRequestSequence;
    els.searchResults.hidden = false;
    els.searchResults.replaceChildren();
    els.searchResults.classList.remove('has-search-game-results');

    const toolbar = el('div', 'search-team-toolbar');
    const back = el('button', 'search-team-back', '← Search results');
    back.type = 'button';
    back.addEventListener('click', () => {
      const nextId = ++searchRequestSequence;
      runPlayerSearch(query, { requestId: nextId });
    });
    toolbar.append(back);
    els.searchResults.append(toolbar);

    const header = el('div', 'search-team-header');
    header.append(createTeamLogoFrame(team, team.league, 'search-team-header-logo', 'search-team-header-logo-frame'));
    const teamMeta = el('div', 'search-meta');
    teamMeta.append(
      el('div', 'search-team-header-name', team.name),
      el('div', 'search-sub', `${team.league}${team.abbr ? ' · ' + team.abbr : ''} · Recent and upcoming games`)
    );
    header.append(teamMeta);
    els.searchResults.append(header);
    const loading = el('div', 'search-empty', 'Loading team schedule…');
    els.searchResults.append(loading);

    try {
      const response = await window.widget.searchTeamSchedule(team.league, team.id, query, team.competitionId);
      if (requestId !== searchRequestSequence || els.playerSearchInput.value.trim() !== query) return;
      loading.remove();
      if (!response || !response.ok) {
        els.searchResults.append(el('div', 'search-empty', response && response.error || 'Could not load this team schedule.'));
        return;
      }

      const games = Array.isArray(response.results) ? response.results : [];
      const live = games.filter((game) => game.state === 'in');
      const recent = games.filter((game) => game.state === 'post')
        .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0)).slice(0, 10);
      const upcoming = games.filter((game) => game.state === 'pre')
        .sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0)).slice(0, 10);

      if (live.length) appendSearchSection('LIVE NOW', live.map((value) => ({ kind: 'game', value })));
      if (upcoming.length) appendSearchSection('UPCOMING GAMES', upcoming.map((value) => ({ kind: 'game', value })));
      if (recent.length) appendSearchSection('RECENT GAMES', recent.map((value) => ({ kind: 'game', value })));
      if (!live.length && !recent.length && !upcoming.length) {
        els.searchResults.append(el('div', 'search-empty', 'No recent or upcoming games were returned for this team.'));
      }
    } catch (error) {
      if (requestId !== searchRequestSequence) return;
      loading.textContent = error && error.message || 'Could not load this team schedule.';
    }
  }

  function createSearchFeaturedGameCard(game) {
    const card = el('section', 'featured-game search-game-card-result');
    const status = displayGameStatus(game, new Date());
    const isUfc = game.league === 'UFC';
    const heading = el('div', 'featured-heading');
    const headingText = game.state === 'in'
      ? 'LIVE NOW'
      : game.state === 'pre'
        ? 'UPCOMING MATCHUP'
        : 'FEATURED RESULT';
    heading.append(
      el('span', 'featured-live-dot'),
      el('span', '', headingText)
    );
    if (game.boutClass) heading.append(el('span', 'featured-meta', game.boutClass));

    const matchup = el('div', 'featured-matchup');
    const makeSide = (team, sideName) => {
      const side = el('div', 'featured-side');
      const logoUrl = String(team && (team.logo || team.logoUrl || team.teamLogo) || '').trim();
      if (logoUrl) {
        const img = el('img', 'featured-logo');
        img.src = logoUrl;
        img.alt = '';
        img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer';
        img.addEventListener('error', () => {
          img.remove();
          side.classList.add('featured-side-no-logo');
        });
        side.append(img);
      } else if (team) {
        const logoFrame = createTeamLogoFrame(
          team,
          game.league,
          'featured-logo search-featured-team-logo',
          'search-featured-team-logo-frame'
        );
        side.append(logoFrame);
      }

      side.append(el('strong', 'featured-name', team && (team.name || team.fullName || team.abbr) || sideName));
      if (team && team.record) side.append(el('span', 'featured-record', team.record));
      if (game.state !== 'pre' && !isUfc && team && team.score != null) {
        side.append(el('span', 'featured-score', String(team.score)));
      }
      if (isUfc && game.state === 'post' && team) {
        side.append(el('span', 'featured-score', team.winner ? 'WIN' : 'LOSS'));
      }
      if (isUfc && team && team.id) {
        side.style.cursor = 'pointer';
        side.title = `View ${team.fullName || team.name || sideName}'s UFC fighter profile`;
        side.addEventListener('click', (event) => {
          event.stopPropagation();
          clearSearch();
          openPlayerModal('UFC', team.id, team.fullName || team.name || sideName);
        });
      }
      return side;
    };

    if (game.away && game.home) {
      matchup.append(makeSide(game.away, 'Away team'));
      const middle = el('div', 'featured-versus');
      middle.append(
        el('span', 'featured-vs', 'VS'),
        el('span', 'featured-status', status.text || searchGameStatus(game))
      );
      matchup.append(middle, makeSide(game.home, 'Home team'));
    } else {
      const eventInfo = el('div', 'search-featured-event-info');
      eventInfo.append(
        el('strong', 'search-featured-event-name', game.eventName || game.name || game.title || 'Sports event'),
        el('span', 'featured-status', status.text || searchGameStatus(game))
      );
      matchup.append(eventInfo);
    }

    const actions = el('div', 'featured-actions');
    const open = el('button', 'featured-open', isUfc ? 'OPEN FIGHT' : 'OPEN MATCH');
    open.type = 'button';
    open.addEventListener('click', (event) => {
      event.stopPropagation();
      clearSearch();
      openStatsDrawer(game);
    });
    actions.append(open);

    const canWatch = (isUfc && game.state !== 'post') || (!isUfc && game.state === 'in');
    if (canWatch) {
      const watch = el('button', 'featured-watch', 'WATCH LIVE');
      watch.type = 'button';
      watch.dataset.gameKey = gameSettingsKey(game);
      applyGameWatchAvailability(watch, game);
      watch.disabled = false;
      watch.setAttribute('aria-disabled', 'false');
      watch.addEventListener('click', async (event) => {
        event.stopPropagation();
        clearSearch();
        await openWatchForGame(game);
      });
      actions.append(watch);
    }

    card.append(heading, matchup, actions);
    card.dataset.gameKey = gameSettingsKey(game);
    card.setAttribute('aria-label', `${game.away?.name || game.away?.abbr || game.name || 'Game'} vs ${game.home?.name || game.home?.abbr || ''}`);
    return card;
  }

  function appendSearchSection(title, items) {
    if (!items.length) return;
    // Search providers sometimes return nested objects for team/position
    // fields. Never allow JavaScript's generic "[object Object]" string
    // conversion to leak into visible search results.
    const searchText = (value, fields = ['displayName', 'shortDisplayName', 'name', 'fullName', 'abbreviation', 'abbr', 'shortName']) => {
      if (value == null || value === '') return '';
      if (typeof value === 'string' || typeof value === 'number') return String(value);
      if (Array.isArray(value)) return value.map((item) => searchText(item, fields)).filter(Boolean).join(', ');
      if (typeof value === 'object') {
        for (const field of fields) {
          const candidate = value[field];
          if (candidate != null && candidate !== value) {
            const text = searchText(candidate, fields);
            if (text) return text;
          }
        }
      }
      return '';
    };
    els.searchResults.append(el('div', 'search-section-title', title));
    for (const itemData of items) {
      if (itemData.kind === 'game') {
        els.searchResults.classList.add('has-search-game-results');
        els.searchResults.append(createSearchFeaturedGameCard(itemData.value));
        continue;
      }
      const item = el('button', 'search-item');
      item.type = 'button';

      if (itemData.kind === 'player') {
        const p = itemData.value;
        if (p.headshot) {
          const img = el('img', 'search-avatar');
          img.src = p.headshot;
          img.alt = '';
          img.loading = 'lazy';
          img.referrerPolicy = 'no-referrer';
          img.onerror = () => { img.style.display = 'none'; };
          item.append(img);
        } else {
          item.append(el('div', 'search-avatar-placeholder', p.league));
        }
        const meta = el('div', 'search-meta');
        meta.append(
          el('div', 'search-name', p.name),
          el('div', 'search-sub', [searchText(p.league), searchText(p.team) || searchText(p.teamAbbr), searchText(p.position), searchText(p.jersey) ? '#' + searchText(p.jersey) : ''].filter(Boolean).join(' · '))
        );
        item.append(meta, el('span', 'search-badge', 'Player'));
        item.onclick = () => {
          clearSearch();
          openPlayerModal(p.league, p.id, p.name);
        };
      } else if (itemData.kind === 'team') {
        const t = itemData.value;
        const teamResult = el('div', 'search-team-result');
        const teamRow = el('div', 'search-team-row');

        // Clicking the team card opens the full statistics/roster Team Center.
        const teamMain = el('button', 'search-item search-team-main');
        teamMain.type = 'button';
        teamMain.append(createTeamLogoFrame(t, t.league, 'search-team-logo', 'search-team-logo-frame'));
        const meta = el('div', 'search-meta');
        meta.append(
          el('div', 'search-name', t.name),
          el('div', 'search-sub', [t.league, t.abbr].filter(Boolean).join(' · '))
        );
        const nextGameEl = el('button', 'search-team-next', '');
        nextGameEl.type = 'button';
        nextGameEl.hidden = true;
        teamMain.append(meta, el('span', 'search-badge search-team-badge', 'Team'));
        teamMain.addEventListener('click', () => {
          openTeamCenter(t.league, t.id, t);
        });

        const fetchTeamScheduleCached = (team) => {
          const cacheKey = [team.league, team.competitionId || '', team.id].join(':');
          let cached = teamScheduleSearchCache.get(cacheKey);
          if (!cached || cached.expiresAt <= Date.now()) {
            const promise = window.widget.searchTeamSchedule(team.league, team.id, '', team.competitionId)
              .then((response) => {
                if (!response || !response.ok) {
                  throw new Error(response && response.error || 'Could not load this team schedule.');
                }
                return Array.isArray(response.results) ? response.results : [];
              })
              .catch((error) => {
                teamScheduleSearchCache.delete(cacheKey);
                throw error;
              });
            cached = { promise, expiresAt: Date.now() + 2 * 60 * 1000 };
            teamScheduleSearchCache.set(cacheKey, cached);
          }
          return cached.promise;
        };

        const pickNextGame = (schedule) => {
          if (!Array.isArray(schedule) || !schedule.length) return null;
          const liveGame = schedule.find((g) => g && g.state === 'in');
          if (liveGame) return liveGame;
          const cutoff = Date.now() - 3 * 60 * 60 * 1000;
          const upcoming = schedule
            .filter((g) => {
              if (!g || g.state !== 'pre') return false;
              const ts = Date.parse(g.date || '');
              return !Number.isFinite(ts) || ts >= cutoff;
            })
            .sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0));
          return upcoming[0] || null;
        };

        const findLocalNextGame = (team) => {
          const bucket = state.data && state.data[team.league];
          const list = bucket && Array.isArray(bucket.games) ? bucket.games : [];
          const teamId = String(team.id || '');
          if (!teamId || !list.length) return null;
          const matches = list.filter((g) =>
            g && (String(g.home && g.home.id || '') === teamId || String(g.away && g.away.id || '') === teamId)
          );
          return pickNextGame(matches);
        };

        const paintNextGame = (game, statusText = '') => {
          if (!nextGameEl.isConnected) return;
          nextGameEl.classList.remove('is-live', 'is-upcoming', 'is-muted');
          nextGameEl.onclick = null;
          nextGameEl.disabled = true;
          nextGameEl.title = '';
          if (!game) {
            if (!statusText) {
              nextGameEl.hidden = true;
              nextGameEl.textContent = '';
              return;
            }
            nextGameEl.hidden = false;
            nextGameEl.classList.add('is-muted');
            nextGameEl.textContent = statusText;
            return;
          }
          const isHome = String(game.home && game.home.id || '') === String(t.id || '');
          const opp = isHome ? game.away : game.home;
          const oppLabel = (opp && (opp.abbr || opp.shortName || opp.name)) || 'TBD';
          const prefix = isHome ? 'vs ' : '@ ';
          const d = game.date ? new Date(game.date) : null;
          let text = '';
          if (game.state === 'in') {
            nextGameEl.classList.add('is-live');
            const clock = String(game.statusDetail || game.status || 'Live').trim();
            text = `LIVE · ${prefix}${oppLabel}${clock ? ' · ' + clock : ''}`;
          } else {
            nextGameEl.classList.add('is-upcoming');
            let when = searchGameDate(game);
            if (d && !Number.isNaN(d.getTime())) {
              const now = new Date();
              const todayKey = now.toDateString();
              const tom = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
              if (d.toDateString() === todayKey) when = 'Today';
              else if (d.toDateString() === tom.toDateString()) when = 'Tomorrow';
              else {
                when = d.toLocaleDateString([], {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                  ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' })
                });
              }
              const rawStatus = String(game.statusDetail || game.status || '');
              const isTbd = /\b(?:tbd|tba|postponed|ppd|cancel)/i.test(rawStatus);
              const timeStr = isTbd
                ? rawStatus
                : d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
              text = `Next: ${when}${timeStr ? ' · ' + timeStr : ''} ${prefix}${oppLabel}`;
            } else {
              text = `Next: ${when || 'Scheduled'} ${prefix}${oppLabel}`;
            }
          }
          nextGameEl.textContent = text;
          nextGameEl.hidden = false;
          nextGameEl.disabled = false;
          nextGameEl.title = 'Open matchup details';
          nextGameEl.onclick = (event) => {
            event.preventDefault();
            event.stopPropagation();
            clearSearch();
            openStatsDrawer(game);
          };
        };

        // Attach nextGameEl before initial paintNextGame checks isConnected.
        teamResult.append(teamRow, nextGameEl);
        const teamPos = items.indexOf(itemData);
        const localNext = findLocalNextGame(t);
        if (localNext) {
          paintNextGame(localNext);
        } else if (teamPos < 4) {
          paintNextGame(null, 'Finding next game…');
        }
        if (teamPos < 4) {
          fetchTeamScheduleCached(t)
            .then((schedule) => {
              const next = pickNextGame(schedule);
              if (next) paintNextGame(next);
              else if (!localNext) paintNextGame(null, 'No upcoming game scheduled');
            })
            .catch(() => {
              if (!localNext) paintNextGame(null, '');
            });
        }

        // The Games pill sits beside the Team badge on this same result card.
        // It expands the selected team's schedule without replacing search results.
        const gamesToggle = el('button', 'search-badge search-team-games-toggle', 'Games ▾');
        gamesToggle.type = 'button';
        gamesToggle.setAttribute('aria-expanded', 'false');
        gamesToggle.setAttribute('aria-label', 'Show games for ' + (t.name || 'team'));
        const gamesPanel = el('div', 'search-team-games-panel');
        gamesPanel.hidden = true;

        gamesToggle.addEventListener('click', async (event) => {
          event.preventDefault();
          event.stopPropagation();

          const willExpand = gamesPanel.hidden;
          gamesPanel.hidden = !willExpand;
          gamesToggle.setAttribute('aria-expanded', String(willExpand));
          gamesToggle.textContent = willExpand ? 'Games ▴' : 'Games ▾';
          if (!willExpand) return;
          if (gamesPanel.dataset.loaded === 'true' || gamesPanel.dataset.loading === 'true') return;

          gamesPanel.dataset.loading = 'true';
          gamesPanel.replaceChildren(el('div', 'search-empty', 'Loading team games…'));

          const schedulePromise = fetchTeamScheduleCached(t);

          try {
            const schedule = await schedulePromise;
            if (!gamesPanel.isConnected) return;
            const nextFromSchedule = pickNextGame(schedule);
            if (nextFromSchedule) paintNextGame(nextFromSchedule);
            const live = schedule.filter((game) => game.state === 'in');
            const upcoming = schedule.filter((game) => game.state === 'pre')
              .sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0))
              .slice(0, 8);
            const recent = schedule.filter((game) => game.state === 'post')
              .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0))
              .slice(0, 4);

            gamesPanel.replaceChildren();
            const appendGames = (label, entries) => {
              if (!entries.length) return;
              gamesPanel.append(el('div', 'search-team-games-heading', label));
              for (const game of entries) gamesPanel.append(createSearchFeaturedGameCard(game));
            };
            appendGames('LIVE NOW', live);
            appendGames('UPCOMING GAMES', upcoming);
            appendGames('RECENT GAMES', recent);

            if (!live.length && !upcoming.length && !recent.length) {
              gamesPanel.append(el('div', 'search-empty', 'No recent or upcoming games are available.'));
            }
            gamesPanel.dataset.loaded = 'true';
          } catch (error) {
            if (!gamesPanel.isConnected) return;
            gamesPanel.replaceChildren(el('div', 'search-empty', error && error.message || 'Could not load this team schedule.'));
          } finally {
            delete gamesPanel.dataset.loading;
          }
        });

        teamRow.append(teamMain, gamesToggle);
        teamResult.append(gamesPanel);
        els.searchResults.append(teamResult);
        continue;
      } else {
        const g = itemData.value;
        const logoWrap = el('div', 'search-game-logos');
        for (const team of [g.away, g.home]) {
          if (team) logoWrap.append(createTeamLogoFrame(team, g.league, 'search-game-logo', 'search-game-logo-frame'));
        }
        item.append(logoWrap);

        const meta = el('div', 'search-meta search-game-meta');
        const matchup = el('div', 'search-game-matchup');
        matchup.append(
          el('span', '', `${g.away.abbr || g.away.name} ${g.state === 'pre' ? 'at' : g.away.score}`),
          el('span', 'search-game-divider', g.state === 'pre' ? ' @ ' : ' — '),
          el('span', '', `${g.state === 'pre' ? g.home.abbr || g.home.name : g.home.score}`)
        );
        meta.append(
          matchup,
          el('div', 'search-sub', `${g.league} · ${searchGameDate(g)} · ${searchGameStatus(g)}`)
        );
        const badge = el('span', `search-badge ${g.state === 'in' ? 'search-live-badge' : ''}`, g.state === 'in' ? 'LIVE' : 'Game');
        item.append(meta, badge);
        item.onclick = () => {
          clearSearch();
          openStatsDrawer(g);
        };
      }
      els.searchResults.append(item);
    }
  }

  async function runPlayerSearch(q, options = {}) {
    const requestId = Number.isInteger(options.requestId) ? options.requestId : ++searchRequestSequence;
    if (requestId !== searchRequestSequence) return;

    const isCurrent = () =>
      requestId === searchRequestSequence &&
      els.playerSearchInput.value.trim() === q;

    let players = [];
    let teams = [];
    let games = [];
    let playerDone = false;
    let teamDone = false;
    let gameDone = false;
    let gameSearchStarted = false;

    els.searchResults.hidden = false;
    els.searchResults.classList.remove('has-search-game-results');
    els.searchResults.replaceChildren(el('div', 'search-empty', 'Searching players and teams…'));

    const renderResults = () => {
      if (!isCurrent()) return;
      els.searchResults.replaceChildren();
      els.searchResults.classList.remove('has-search-game-results');

      if (teams.length) appendSearchSection('TEAMS', teams.map((value) => ({ kind: 'team', value })));
      if (players.length) appendSearchSection('PLAYERS', players.map((value) => ({ kind: 'player', value })));
      if (games.length) appendSearchSection('GAMES', games.map((value) => ({ kind: 'game', value })));

      if (!teams.length && !players.length && !games.length) {
        let message = 'No player, team, or game matches found.';
        if (!playerDone || !teamDone) message = 'Searching players and teams…';
        else if (gameSearchStarted && !gameDone) message = 'Searching games…';
        else if (gameSearchStarted && gameDone) message = 'No player, team, or game matches found.';
        els.searchResults.append(el('div', 'search-empty', message));
      } else if (gameSearchStarted && !gameDone) {
        els.searchResults.append(el('div', 'search-empty search-loading-more', 'Searching for matching games…'));
      }
    };

    const localPlayers = [];
    const seenPlayers = new Set();
    const lower = q.toLowerCase();

    for (const lg of SCORE_LEAGUES) {
      for (const game of state.data[lg].games) {
        const pools = [].concat(
          game.gameLeaders || [],
          (game.away && game.away.leaders) || [],
          (game.home && game.home.leaders) || []
        );
        for (const player of pools) {
          if (
            player && player.id && player.name &&
            player.name.toLowerCase().includes(lower) &&
            !seenPlayers.has(lg + ':' + player.id)
          ) {
            seenPlayers.add(lg + ':' + player.id);
            localPlayers.push({
              id: player.id,
              name: player.name,
              league: lg,
              position: player.position || '',
              team: '',
              headshot: player.headshot || ''
            });
          }
        }
      }
    }

    const preferredLeague = SCORE_LEAGUES.includes(state.tab) ? state.tab : 'NBA';

    // Player and team searches run independently. Render whichever responds
    // first instead of holding the whole dropdown for the slowest request.
    const playerPromise = Promise.resolve()
      .then(() => window.widget.searchPlayers(q, preferredLeague))
      .then((result) => {
        if (!isCurrent()) return;
        const remotePlayers = result && result.ok
          ? (result.results || []).filter((player) => isRelevantPlayer(q, player))
          : [];
        const keys = new Set();
        players = remotePlayers
          .concat(localPlayers.filter((candidate) => isRelevantPlayer(q, candidate)))
          .filter((player) => {
            const key = player && player.id ? `${player.league}:${player.id}` : '';
            if (!key || keys.has(key)) return false;
            keys.add(key);
            return true;
          })
          .slice(0, 6);
        playerDone = true;
        renderResults();
      })
      .catch((error) => {
        console.warn('Player search failed:', error);
        playerDone = true;
        renderResults();
      });

    const teamPromise = Promise.resolve()
      .then(() => window.widget.searchTeams(q))
      .then((result) => {
        if (!isCurrent()) return;
        const remoteTeams = result && result.ok
          ? (result.results || []).filter((team) => isRelevantTeam(q, team))
          : [];
        const rankedTeams = remoteTeams
          .map((team, index) => ({
            team,
            index,
            score: teamSearchScore(q, team)
          }))
          .sort((a, b) => b.score - a.score || a.index - b.index);

        const keys = new Set();
        teams = rankedTeams
          .map((entry) => entry.team)
          .filter((team) => {
            const key = team && team.id ? `${team.league}:${team.id}` : '';
            if (!key || keys.has(key)) return false;
            keys.add(key);
            return true;
          })
          .slice(0, 6);
        teamDone = true;
        renderResults();
      })
      .catch((error) => {
        console.warn('Team search failed:', error);
        teamDone = true;
        renderResults();
      });

    await Promise.allSettled([playerPromise, teamPromise]);
    if (!isCurrent()) return;

    // A plain team/player lookup does not need a historical schedule scan.
    // Search games for explicit game intent, or as a fallback when neither
    // the player nor team index recognized the query.
    const explicitGameQuery =
      /\\b(?:vs?\\.?|versus|at|game|games|schedule|scores?|live|match|matches)\\b|@|\\b20\\d{2}\\b/i.test(q);
    const shouldSearchGames = explicitGameQuery || (!teams.length && !players.length && q.length >= 4);

    if (!shouldSearchGames) {
      renderResults();
      return;
    }

    gameSearchStarted = true;
    renderResults();

    try {
      const gameResult = await window.widget.searchGames(q);
      if (!isCurrent()) return;
      games = gameResult && gameResult.ok
        ? (gameResult.results || []).filter((game) => isRelevantGame(q, game)).slice(0, 8)
        : [];
    } catch (error) {
      console.warn('Game search failed:', error);
      games = [];
    }

    gameDone = true;
    renderResults();
  }

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#searchWrap')) {
      closeSearchDropdown();
    }
  });

  /* ---------------------------------------------------------------- */
  /* Date Navigation                                                   */
  /* ---------------------------------------------------------------- */
  function formatSelectedDateLabel(date) {
    const d = new Date(date);
    if (Number.isNaN(d.getTime())) return 'Today';

    const selected = selectedDateParts(d);
    const now = localDateParts();
    const sameDay =
      selected.year === now.year &&
      selected.month === now.month &&
      selected.day === now.day;

    if (sameDay) return 'Today';

    const sameYear = selected.year === now.year;
    return d.toLocaleDateString([], {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      ...(sameYear ? {} : { year: 'numeric' })
    });
  }

  function paintDateBar() {
    els.dateLabel.textContent = formatSelectedDateLabel(state.selectedDate);
    if (els.todayBtn) els.todayBtn.hidden = true;
    const selected = selectedDateParts(state.selectedDate);
    const yyyy = selected.year;
    const mm = String(selected.month).padStart(2, '0');
    const dd = String(selected.day).padStart(2, '0');
    els.dateInput.value = `${yyyy}-${mm}-${dd}`;
    document.dispatchEvent(new CustomEvent('scores:selected-date-change', { detail: { date: els.dateInput.value } }));
  }

  function shiftDate(days) {
    const selected = selectedDateParts(state.selectedDate);
    const next = new Date(selected.year, selected.month - 1, selected.day + days, 12, 0, 0, 0);
    state.selectedDate = next;
    cards.clear();
    for (const league of SCORE_LEAGUES) {
      state.data[league] = { games: [], loaded: false, error: null };
    }
    paintDateBar();
    const request = refresh();
    renderList();
    renderFeaturedGame();
    renderRightRail();
    return request;
  }

  let nextGameDateSearchInFlight = false;

  function leaguesForNextDateSearch() {
    if (SCORE_LEAGUES.includes(state.tab)) {
      return [state.tab];
    }

    if (state.tab === 'FAV') {
      const favorites = Array.isArray(state.settings.favorites)
        ? state.settings.favorites
        : [];

      return [...new Set(
        favorites
          .map((value) => String(value).split(':')[0].toUpperCase())
          .filter((league) => SCORE_LEAGUES.includes(league))
      )];
    }

    return SCORE_LEAGUES.slice();
  }

  function motorsportsRaceDateKeys() {
    const data = state.motorsports && state.motorsports.data;
    const openF1 = data && data.openF1 || {};
    const meetings = Array.isArray(openF1.meetings) ? openF1.meetings : [];
    const dates = new Set();

    for (const meeting of meetings) {
      if (!meeting || meeting.isCancelled) continue;
      const sessions = Array.isArray(meeting.sessions) ? meeting.sessions : [];
      const raceSessions = sessions.filter((session) =>
        !session.isCancelled &&
        /^race$/i.test(String(session.type || session.name || '').trim())
      );
      const candidates = raceSessions.length
        ? raceSessions.map((session) => session.dateStart)
        : [meeting.dateStart];

      for (const value of candidates) {
        const date = new Date(value || '');
        if (!Number.isFinite(date.getTime())) continue;
        const localDate = new Date(
          date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0, 0
        );
        dates.add(toEspnDateLocal(localDate));
      }
    }
    return [...dates].filter(Boolean).sort();
  }

  function jumpToMotorsportsRaceDate(direction) {
    const dates = motorsportsRaceDateKeys();
    if (!dates.length) {
      if (els.motorsportsStatus) {
        els.motorsportsStatus.textContent =
          'The F1 race calendar is not loaded yet. Refresh F1 data and try again.';
      }
      return;
    }

    const current = toEspnDateLocal(state.selectedDate);
    const target = direction > 0
      ? dates.find((date) => date > current)
      : dates.slice().reverse().find((date) => date < current);

    if (!target) {
      if (els.motorsportsStatus) {
        els.motorsportsStatus.textContent = direction > 0
          ? 'You are already on the latest race date in the loaded F1 calendar.'
          : 'You are already on the earliest race date in the loaded F1 calendar.';
      }
      return;
    }

    // GlassFormat.toEspnDate() returns YYYYMMDD, not YYYY-MM-DD.
    const year = Number(target.slice(0, 4));
    const month = Number(target.slice(4, 6));
    const day = Number(target.slice(6, 8));
    if (!year || !month || !day) return;
    state.selectedDate = new Date(year, month - 1, day, 12, 0, 0, 0);
    cards.clear();
    paintDateBar();
    renderList();
    renderFeaturedGame();
  }

  async function findNearestEventDate(direction) {
    if (direction !== -1 && direction !== 1) return;

    // Boxing uses its own ESPN fight dates rather than the selected score league.
    if (document.body.classList.contains('boxing-active')) {
      if (nextGameDateSearchInFlight) return;
      nextGameDateSearchInFlight = true;
      const buttons = [els.prevDay, els.nextDay];
      buttons.forEach((button) => {
        if (button) { button.disabled = true; button.setAttribute('aria-busy', 'true'); }
      });
      try {
        await new Promise((resolve) => {
          let settled = false;
          const finish = (result) => { if (settled) return; settled = true; resolve(result || { moved: false }); };
          document.dispatchEvent(new CustomEvent('scores:boxing-date-navigation', { detail: { direction, resolve: finish } }));
          window.setTimeout(() => finish({ moved: false }), 12000);
        });
      } finally {
        nextGameDateSearchInFlight = false;
        buttons.forEach((button) => {
          if (button) { button.disabled = false; button.removeAttribute('aria-busy'); }
        });
      }
      return;
    }

    // In Motorsports, the shared date arrows move between F1 race dates.
    // Do not query the currently selected basketball/football score tab.
    if (state.homeView === 'motorsports') {
      if (nextGameDateSearchInFlight) return;
      if (!state.motorsports.loaded && !state.motorsports.loading) {
        await loadMotorsportsPage(false);
      }
      const buttons = [els.prevDay, els.nextDay];
      buttons.forEach((button) => {
        if (button) {
          button.disabled = true;
          button.setAttribute('aria-busy', 'true');
        }
      });
      try {
        jumpToMotorsportsRaceDate(direction);
      } finally {
        buttons.forEach((button) => {
          if (button) {
            button.disabled = false;
            button.removeAttribute('aria-busy');
          }
        });
      }
      return;
    }

    if (nextGameDateSearchInFlight) return;
    if (direction !== -1 && direction !== 1) return;

    const searchTab = state.tab;
    const leagues = leaguesForNextDateSearch();

    if (!leagues.length) return;

    if (!window.widget ||
        typeof window.widget.fetchLeagueScores !== 'function') {
      console.error('The league-specific schedule service is unavailable.');
      return;
    }

    nextGameDateSearchInFlight = true;

    const buttons = [els.prevDay, els.nextDay];
    const maxDays = searchTab === 'UFC' || searchTab === 'SOCCER'
      ? 240
      : searchTab === 'LIVE'
        ? 90
        : 120;

    // Search many dates concurrently for one league.
    // Use smaller batches when Home or Favorites requires multiple leagues.
    const batchSize = leagues.length === 1 ? 12 : 3;

    const startingDate = selectedDateParts(state.selectedDate);
    const startingDateKey = [
      startingDate.year,
      String(startingDate.month).padStart(2, '0'),
      String(startingDate.day).padStart(2, '0')
    ].join('-');

    buttons.forEach((button) => {
      if (button) {
        button.disabled = true;
        button.setAttribute('aria-busy', 'true');
      }
    });

    try {
      for (
        let batchStart = 1;
        batchStart <= maxDays;
        batchStart += batchSize
      ) {
        // Promise.all preserves date order, so the first matching
        // result is still the closest event in the requested direction.
        const offsets = Array.from(
          { length: Math.min(batchSize, maxDays - batchStart + 1) },
          (_, index) => batchStart + index
        );

        const results = await Promise.all(
          offsets.map(async (offset) => {
            const candidate = new Date(
              startingDate.year,
              startingDate.month - 1,
              startingDate.day + offset * direction,
              12, 0, 0, 0
            );

            const dateKey = toEspnDateLocal(candidate);

            try {
              let entries = [];

              if (leagues.length === 1) {
                const result = await window.widget.fetchLeagueScores(
                  leagues[0],
                  dateKey,
                  leagues[0] === 'SOCCER' ? state.soccerCompetition : undefined
                );

                entries = [{ league: leagues[0], result }];
              } else {
                const response = await window.widget.fetchScores(dateKey);

                entries = leagues.map((league) => ({
                  league,
                  result: response && response[league]
                }));
              }

              const successful = entries.filter((entry) =>
                entry.result &&
                entry.result.ok === true &&
                Array.isArray(entry.result.games)
              );

              const found = successful.some(({ result }) =>
                result.games.some((game) => {
                  if (!game) return false;

                  const gameTime = Date.parse(game.date || '');
                  if (!Number.isFinite(gameTime)) return false;

                  // Reject events that ESPN returned under an adjacent date.
                  if (
                    toEspnDateLocal(new Date(gameTime)) !== dateKey
                  ) return false;

                  if (
                    direction > 0 &&
                    !['pre', 'in'].includes(game.state)
                  ) return false;

                  if (
                    direction < 0 &&
                    !['pre', 'in', 'post'].includes(game.state)
                  ) return false;

                  if (
                    searchTab === 'FAV' &&
                    !isGameFavorite(game, state.settings.favorites)
                  ) return false;

                  return true;
                })
              );

              return {
                candidate,
                successful: successful.length > 0,
                found
              };
            } catch (error) {
              return {
                candidate,
                successful: false,
                found: false,
                error
              };
            }
          })
        );

        // If the user switched sections or chose another date during
        // the search, discard these results rather than moving them.
        if (state.tab !== searchTab) return;

        const currentDate = selectedDateParts(state.selectedDate);
        const currentDateKey = [
          currentDate.year,
          String(currentDate.month).padStart(2, '0'),
          String(currentDate.day).padStart(2, '0')
        ].join('-');

        if (currentDateKey !== startingDateKey) return;

        if (!results.some((item) => item.successful)) {
          throw new Error('No successful schedule responses were received.');
        }

        const nearest = results.find((item) => item.found);

        if (nearest) {
          state.selectedDate = nearest.candidate;
          cards.clear();

          paintDateBar();

          clearTimeout(state.timer);

          while (state.loading) {
            await sleep(100);
          }

          await refresh();
          return;
        }
      }

      // No matching date: retain the currently selected date.
      console.info(
        direction > 0
          ? 'No later event date found.'
          : 'No earlier event date found.'
      );
    } catch (error) {
      console.error('Nearest event search failed:', error);
    } finally {
      nextGameDateSearchInFlight = false;

      buttons.forEach((button) => {
        if (button) {
          button.disabled = false;
          button.removeAttribute('aria-busy');
        }
      });
    }
  }
  function jumpToDate(dateObj) {
    if (!(dateObj instanceof Date) || Number.isNaN(dateObj.getTime())) return;
    state.selectedDate = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate(), 12, 0, 0, 0);
    cards.clear();
    paintDateBar();
    refresh();
  }

  function buildTeamRow() {
    const root = el('div', 'team');
    const starBtn = el('button', 'star-btn', '☆');
    starBtn.type = 'button';
    starBtn.title = 'Toggle favorite team';
    const logoFrame = el('span', 'team-logo-frame card-team-logo-frame');
    const logo = el('img', 'logo');
    logo.alt = '';
    logo.decoding = 'async';
    const logoFallback = el('span', 'team-logo-fallback', '•');
    logoFallback.hidden = true;
    logoFrame.append(logo, logoFallback);
    const abbr = el('span', 'abbr');
    const rankBadge = el('span', 'team-rank-badge', '');
    rankBadge.hidden = true;
    const record = el('span', 'record');
    const score = el('span', 'score');
    root.append(starBtn, logoFrame, abbr, rankBadge, record, score);
    return { root, starBtn, logoFrame, logo, logoFallback, abbr, rankBadge, record, score };
  }

  function buildCard() {
    const root = el('article', 'card');
    const top = el('div', 'card-top');
    const dot = el('span', 'dot');
    const status = el('span', 'status');
    const hint = el('button', 'stats-pill-hint open-match-pill', 'OPEN MATCH');
    hint.type = 'button';
    hint.title = 'Open full game details';
    hint.setAttribute('aria-label', 'Open match details');
    const tag = el('span', 'tag');
    const pinMark = el('span', 'card-pinned-badge', 'PINNED');
    pinMark.hidden = true;
    const watchBtn = el('button', 'game-watch-btn', 'WATCH');
    watchBtn.type = 'button';
    watchBtn.title = 'Watch this game';
    top.append(dot, status, hint, tag, pinMark, watchBtn);
    const away = buildTeamRow();
    const home = buildTeamRow();
    const leaders = el('div', 'card-leaders');
    root.append(top, away.root, home.root, leaders);
    const view = { root, dot, status, hint, tag, pinMark, watchBtn, away, home, leaders, prev: null, game: null };
    root.addEventListener('contextmenu', (event) => {
      if (!view.game) return;
      event.preventDefault();
      showGameContextMenu(view.game, event.clientX, event.clientY);
    });
    return view;
  }

  function gameSettingsKey(game) {
    return game ? `${game.league || ''}:${game.id || game.eventId || game.name || ''}` : '';
  }

  function closeGameContextMenu() {
    const menu = document.getElementById('gameContextMenu');
    if (menu) menu.remove();
  }

  function showGameContextMenu(game, x, y) {
    const key = gameSettingsKey(game);
    if (!key || key.endsWith(':')) return;
    closeGameContextMenu();

    const menu = el('div', 'game-context-menu');
    menu.id = 'gameContextMenu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'Game options');

    const isPinned = String(state.settings.pinnedGameKey || '') === key;
    const pinAction = el('button', 'game-context-menu-item', isPinned ? 'Unpin game from top' : 'Pin game to top');
    pinAction.type = 'button';
    pinAction.setAttribute('role', 'menuitem');
    pinAction.addEventListener('click', async (event) => {
      event.stopPropagation();
      closeGameContextMenu();
      await updateSettings({ pinnedGameKey: isPinned ? '' : key });
    });

    const openAction = el('button', 'game-context-menu-item', 'Open match details');
    openAction.type = 'button';
    openAction.setAttribute('role', 'menuitem');
    openAction.addEventListener('click', (event) => {
      event.stopPropagation();
      closeGameContextMenu();
      openStatsDrawer(game);
    });

    menu.append(pinAction, openAction);
    document.body.append(menu);
    const left = Math.max(8, Math.min(Number(x) || 8, window.innerWidth - menu.offsetWidth - 8));
    const top = Math.max(8, Math.min(Number(y) || 8, window.innerHeight - menu.offsetHeight - 8));
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    pinAction.focus({ preventScroll: true });
  }

  document.addEventListener('pointerdown', (event) => {
    const menu = document.getElementById('gameContextMenu');
    if (menu && !menu.contains(event.target)) closeGameContextMenu();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeGameContextMenu();
  });
  window.addEventListener('blur', closeGameContextMenu);

  function prioritizePinnedGame(games) {
    const key = String(state.settings.pinnedGameKey || '');
    if (!key || !Array.isArray(games) || games.length < 2) return games;
    const index = games.findIndex((game) => gameSettingsKey(game) === key);
    if (index <= 0) return games;
    const ordered = games.slice();
    const [pinned] = ordered.splice(index, 1);
    ordered.unshift(pinned);
    return ordered;
  }

  function updateTeam(row, team, league, isLead, showScore, bumped, game) {
    const fav = isTeamFav(league, team.abbr);
    // CBB/CFB can receive ID-derived ESPN CDN URLs even when ESPN did not
    // provide a real team logo. Treat that case as a text fallback rather
    // than trusting a generic placeholder image that loads successfully.
    const isCollegeLeague = league === 'CBB' || league === 'CFB';
    const missingCollegeLogo = isCollegeLeague && team.hasExplicitLogo === false;
    // College abbreviations are often especially terse (or missing entirely).
    // Always render ESPN's full school name in CBB/CFB cards; logo availability
    // must never decide whether the user can read which school is playing.
    const collegeDisplayName = String(
      team.fullName || team.name || team.shortName || team.abbr || 'College team'
    ).trim();
    const displayTeamLabel = isCollegeLeague ? collegeDisplayName : team.abbr;
    row.root.classList.toggle('team-college-row', isCollegeLeague);
    row.root.dataset.teamId = team.id || '';
    row.root.dataset.teamLeague = league || '';
    row.root.dataset.teamName = team.name || team.abbr || '';
    row.root.onclick = (event) => {
      if (event.target.closest('.star-btn') || event.target.closest('.team-watch-btn')) return;
      event.stopPropagation();
      if (league === 'UFC' && team.id) openPlayerModal('UFC', team.id, team.fullName || team.name);
      else if (league !== 'UFC' && team.id) openTeamCenter(league, team.id, { ...team, competitionId: team.competitionId || (game && game.competitionId), competitionName: team.competitionName || (game && game.competitionName) });
    };
    row.root.classList.toggle('fighter-row', league === 'UFC');
    row.starBtn.hidden = league === 'UFC';
    row.starBtn.textContent = fav ? '\u2605' : '☆';
    row.starBtn.classList.toggle('starred', fav);
    row.starBtn.onclick = (e) => {
      e.stopPropagation();
      toggleFavoriteTeam(league, team.abbr);
    };

    applyTeamLogo(row.logo, row.logoFallback, team, league, (usingTextFallback) => {
      const useFullName = usingTextFallback || missingCollegeLogo;
      row.root.classList.toggle('team-no-logo', useFullName);
      if (useFullName) {
        row.logoFrame.style.setProperty('display', 'none', 'important');
        row.abbr.hidden = false;
        row.abbr.textContent = displayTeamLabel;
      } else {
        row.logoFrame.style.removeProperty('display');
        row.abbr.hidden = false;
        row.abbr.textContent = displayTeamLabel;
      }
    });
    // applyTeamLogo may see an already-loaded cached placeholder and skip
    // callbacks. Reapply the source-data decision after every card update.
    if (row.logo.dataset.logoFailed === '1' || missingCollegeLogo) {
      row.root.classList.add('team-no-logo');
      row.logoFrame.style.setProperty('display', 'none', 'important');
      row.abbr.hidden = false;
      row.abbr.textContent = String(team.fullName || team.name || team.shortName || team.abbr || 'Team');
    } else {
      row.root.classList.remove('team-no-logo');
      row.logoFrame.style.removeProperty('display');
      row.abbr.hidden = false;
      row.abbr.textContent = displayTeamLabel;
    }
    const nationalRank = league === 'CFB' ? cfbRankForTeam(team)
      : league === 'CBB' ? cbbRankForTeam(team) : null;
    // Both college sports use the same six-column row so the rank badge
    // sits beside the school name without displacing its record or score.
    row.root.classList.toggle('team-cbb-row', league === 'CBB' || league === 'CFB');
    if (row.rankBadge) {
      const rankLabel = league === 'CFB' ? 'College Football Top 25 rank #' : 'AP Top 25 rank #';
      row.rankBadge.hidden = !nationalRank;
      row.rankBadge.textContent = nationalRank ? '#' + nationalRank : '';
      row.rankBadge.title = nationalRank ? rankLabel + nationalRank : '';
      row.rankBadge.setAttribute('aria-label', nationalRank ? rankLabel + nationalRank : '');
    }
    row.record.textContent = team.record ? '(' + team.record + ')' : '';
    row.score.textContent = league === 'UFC'
      ? (game && game.state === 'post' ? (team.winner ? 'WIN' : 'LOSS') : '')
      : (showScore ? String(team.score) : '');
    row.score.classList.toggle('lead', showScore && isLead);
    row.score.classList.toggle('fighter-result', league === 'UFC' && game && game.state === 'post');

    if (bumped) {
      row.score.classList.remove('bump');
      void row.score.offsetWidth;
      row.score.classList.add('bump');
    }
  }

  function extractCardLeaders(game) {
    const items = [];
    const seen = new Set();
    const pools = []
      .concat(game.gameLeaders || [])
      .concat((game.away && game.away.leaders) || [])
      .concat((game.home && game.home.leaders) || []);

    for (const l of pools) {
      if (!l || !l.name || seen.has(l.name)) continue;
      seen.add(l.name);
      items.push(l);
      if (items.length >= 2) break;
    }
    return items;
  }

  function formatLeaderDisplayName(fullName) {
    const clean = String(fullName || '').trim().replace(/\s+/g, ' ');
    if (!clean) return '';

    const parts = clean.split(' ');
    if (parts.length < 2) return clean;

    const first = parts.shift();
    const initial = /^[A-Z]\.\s*$/i.test(first)
      ? first.trim().replace(/\.$/, '') + '.'
      : Array.from(first)[0].toUpperCase() + '.';

    return `${initial} ${parts.join(' ')}`;
  }

  function getBasketballTeamLeaders(team, game, summaryOverride) {
    const summary = summaryOverride || (game ? state.summaryCache.get(`${game.league}:${game.id}`) : null);
    const teamCodes = [team && team.abbr, team && team.name, team && team.fullName].filter(Boolean).map((v) => String(v).trim().toUpperCase());
    const teamId = String((team && team.id) || '');
    const matchTeam = (l) => {
      if (!l) return false;
      if (teamId && l.teamId && String(l.teamId) === teamId) return true;
      const code = String(l.team || l.teamAbbr || '').trim().toUpperCase();
      return code && teamCodes.includes(code);
    };
    const leaders = []
      .concat(Array.isArray(team && team.leaders) ? team.leaders : [])
      .concat(Array.isArray(game && game.gameLeaders) ? game.gameLeaders.filter(matchTeam) : [])
      .concat(Array.isArray(summary && summary.leaders) ? summary.leaders.filter(matchTeam) : []);
    const categoryOf = (leader) => String(leader && leader.category || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z]/g, '');

    const points = leaders.find((leader) => {
      const category = categoryOf(leader);
      return category === 'PTS' || category === 'POINT' || category.includes('POINT') || category.includes('SCOR');
    });
    const rebounds = leaders.find((leader) => {
      const category = categoryOf(leader);
      return category === 'REB' || category.includes('REB');
    });
    const assists = leaders.find((leader) => {
      const category = categoryOf(leader);
      return category === 'AST' || category.includes('ASSIST');
    });

    return [
      points && { leader: points, label: 'PTS' },
      rebounds && { leader: rebounds, label: 'REB' },
      assists && { leader: assists, label: 'AST' }
    ].filter((item) => item && item.leader && item.leader.name);
  }

  function getFootballTeamLeaders(team, game, summaryOverride) {
    if (!team || !game) return [];
    const summary = summaryOverride || state.summaryCache.get(`${game.league}:${game.id}`) || null;
    const teamCodes = [team.abbr, team.name, team.fullName].filter(Boolean).map((value) => String(value).trim().toUpperCase());
    const teamId = String(team.id || '');
    const scoreboard = Array.isArray(team.leaders) ? team.leaders : [];
    const gameLevelLeaders = (Array.isArray(game.gameLeaders) ? game.gameLeaders : []).filter((leader) => {
      if (teamId && leader?.teamId && String(leader.teamId) === teamId) return true;
      const code = String(leader?.team || leader?.teamAbbr || '').trim().toUpperCase();
      return code && teamCodes.includes(code);
    });
    const summaryLeaders = (Array.isArray(summary?.leaders) ? summary.leaders : []).filter((leader) => {
      if (teamId && leader?.teamId && String(leader.teamId) === teamId) return true;
      const code = String(leader?.team || leader?.teamAbbr || '').trim().toUpperCase();
      return !code || teamCodes.includes(code);
    });
    const boxLeaders = [];
    const boxTeam = summary?.teams && (summary.teams[team.abbr] || Object.values(summary.teams).find((t) => String(t.id) === teamId));
    if (boxTeam && Array.isArray(boxTeam.groups)) {
      for (const grp of boxTeam.groups) {
        const gName = String(grp.name || '').toUpperCase();
        if ((/PASS/.test(gName) || /RUSH/.test(gName)) && Array.isArray(grp.rows) && grp.rows[0]) {
          const topRow = grp.rows[0];
          const labels = Array.isArray(grp.labels) ? grp.labels : [];
          const stats = Array.isArray(topRow.stats) ? topRow.stats : [];
          const statParts = [];
          if (/PASS/.test(gName)) {
            if (stats[0]) statParts.push(stats[0]);
            if (stats[1]) statParts.push(`${stats[1]} YDS`);
            const tdIdx = labels.findIndex((l) => /^TD$/i.test(l));
            if (tdIdx >= 0 && Number(stats[tdIdx]) > 0) statParts.push(`${stats[tdIdx]} TD`);
            const intIdx = labels.findIndex((l) => /^INT$/i.test(l));
            if (intIdx >= 0 && Number(stats[intIdx]) > 0) statParts.push(`${stats[intIdx]} INT`);
          } else {
            if (stats[0]) statParts.push(`${stats[0]} CAR`);
            if (stats[1]) statParts.push(`${stats[1]} YDS`);
            const tdIdx = labels.findIndex((l) => /^TD$/i.test(l));
            if (tdIdx >= 0 && Number(stats[tdIdx]) > 0) statParts.push(`${stats[tdIdx]} TD`);
          }
          boxLeaders.push({
            id: topRow.id,
            name: topRow.fullName || topRow.name,
            fullName: topRow.fullName || topRow.name,
            headshot: topRow.headshot || '',
            category: /PASS/.test(gName) ? 'PASSING' : 'RUSHING',
            displayValue: statParts.join(', ') || (stats[1] ? `${stats[1]} YDS` : stats[0] || '')
          });
        }
      }
    }
    const seen = new Set();
    const candidates = scoreboard.concat(gameLevelLeaders, summaryLeaders, boxLeaders).filter((leader) => {
      if (!leader) return false;
      const key = `${leader.id || leader.name || ''}:${leader.category || ''}`.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const categoryOf = (leader) => String(leader.category || leader.label || leader.displayName || leader.shortDisplayName || leader.abbreviation || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const choose = (pattern) => {
      const matches = candidates.filter((leader) => pattern.test(categoryOf(leader)) && (leader.name || leader.fullName));
      return matches.find((leader) => /YDS|YARD/.test(categoryOf(leader))) || matches[0] || null;
    };
    const passing = choose(/PASSING|PASS|PYDS/);
    const rushing = choose(/RUSHING|RUSH|RYDS|CARRIES|CARRY/);
    return [passing && { leader: passing, label: 'PASS' }, rushing && { leader: rushing, label: 'RUSH' }].filter(Boolean);
  }

  function formatLeaderLastName(fullName) {
    const clean = String(fullName || '').trim().replace(/\s+/g, ' ');
    if (!clean) return 'Player';
    const parts = clean.split(' ');
    if (parts.length < 2) return clean;
    const suffixes = new Set(['jr', 'jr.', 'sr', 'sr.', 'ii', 'iii', 'iv', 'v']);
    if (parts.length >= 3 && suffixes.has(parts[parts.length - 1].toLowerCase())) {
      return parts[parts.length - 2];
    }
    return parts[parts.length - 1];
  }

  function appendFootballTeamLeaderSide(container, team, side, game) {
    const leaders = getFootballTeamLeaders(team, game);
    if (!leaders.length) return;
    const panel = el('div', `card-leader-side football-card-leader-side ${side}`);
    panel.append(el('span', 'card-leader-heading', `${team.abbr || team.name || 'TEAM'} LEADERS`));
    const stats = el('div', 'card-leader-stats');
    for (const item of leaders) {
      const leader = item.leader;
      const fullName = leader.fullName || leader.name || 'Player';
      const lastName = formatLeaderLastName(fullName);
      const chip = el('div', 'leader-chip football-stat-row');
      const nameEl = el('span', 'leader-name football-leader-lastname', lastName);
      nameEl.title = fullName;

      const copy = el('span', 'leader-copy football-leader-copy');
      copy.append(
        el('span', 'leader-label', item.label),
        nameEl
      );
      const rawStatLine = String(leader.displayValue || leader.value || '—');

      // Replace QB completions/attempts with completion percentage.
      const statLine = item.label === 'PASS'
        ? rawStatLine.replace(
            /(^|[,\s])(\d+)\s*\/\s*(\d+)(?=$|[,\s])/,
            (match, prefix, completions, attempts) => {
              const attemptCount = Number(attempts);
              if (!attemptCount || /\d+(?:\.\d+)?\s*%/.test(rawStatLine)) return match;

              const percentage = (
                Number(completions) / attemptCount * 100
              ).toFixed(1).replace(/\.0$/, '');

              return `${prefix}${percentage}%`;
            }
          )
        : rawStatLine;

      const statEl = el('strong', 'leader-number football-leader-statline', statLine);
      chip.append(copy, statEl);
      if (leader.id) {
        chip.style.cursor = 'pointer';
        chip.title = `View ${fullName}'s career stats`;
        chip.onclick = (event) => {
          event.stopPropagation();
          openPlayerModal(game.league, leader.id, fullName);
        };
      }
      stats.append(chip);
    }
    panel.append(stats);
    container.append(panel);
  }

  function appendTeamLeaderSide(container, team, side, game) {
    const leaders = getBasketballTeamLeaders(team, game);
    if (!leaders.length) return;

    const panel = el('div', `card-leader-side ${side}`);
    panel.append(el('span', 'card-leader-heading', `${team.abbr || team.name || 'TEAM'} LEADERS`));
    const stats = el('div', 'card-leader-stats');

    for (const item of leaders) {
      const leader = item.leader;
      const chip = el('div', 'leader-chip');

      // Small score cards use text-only leaders to reduce remote image requests.
      // The full player headshots remain available in player details and profile views.
      // The category and abbreviated name stay together on the left;
      // the numeric value is a separate, non-shrinking item on the right.
      const copy = el('span', 'leader-copy');
      const name = el('span', 'leader-name', formatLeaderDisplayName(leader.name));
      name.title = leader.name;
      copy.append(
        el('span', 'leader-label', item.label),
        name
      );

      const number = el('strong', 'leader-number', leader.displayValue || leader.value || '—');
      chip.append(copy, number);

      if (leader.id) {
        chip.style.cursor = 'pointer';
        chip.title = `View ${leader.name}'s career stats`;
        chip.onclick = (event) => {
          event.stopPropagation();
          openPlayerModal(game.league, leader.id, leader.name);
        };
      }

      stats.append(chip);
    }

    panel.append(stats);
    container.append(panel);
  }

  function gameHasPlayByPlay(game) {
    const cached = state.summaryCache.get(game.league + ':' + game.id);
    const pbp = cached && cached.pbp;
    if (!pbp) return false;
    if (Array.isArray(pbp.plays) && pbp.plays.length) return true;
    if (Array.isArray(pbp.drives) && pbp.drives.some((d) => Array.isArray(d.plays) && d.plays.length)) return true;
    return false;
  }

  function isRecentRecapGame(game) {
    if (!game || !isGameActuallyFinished(game)) return false;
    if (!['NBA', 'NFL', 'CBB', 'CFB', 'MLB', 'SOCCER', 'UFC'].includes(String(game.league || '').toUpperCase())) return false;
    const day = String(game.date || game.startTime || game.startDate || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
    const played = new Date(day + 'T00:00:00');
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (Number.isNaN(played.getTime())) return false;
    const ageDays = Math.floor((today.getTime() - played.getTime()) / 86400000);
    return ageDays >= 0 && ageDays <= 3;
  }

  function isGameActuallyFinished(game) {
    if (!game) return false;

    if (game.state === 'post') return true;

    const statusText = [
      game.statusName,
      game.shortDetail,
      game.description
    ]
      .filter(Boolean)
      .join(' ')
      .toUpperCase()
      .replace(/\s+/g, ' ')
      .trim();

    // ESPN can briefly leave a basketball game in state="in"
    // while reporting END Q4 / END OT. Treat those as final.
    if (['NBA', 'CBB'].includes(game.league)) {
      if (
        /\bFINAL\b/.test(statusText) ||
        /\bEND\s+(?:Q4|4Q)\b/.test(statusText) ||
        /\bEND\s+(?:OT|OVERTIME)\b/.test(statusText) ||
        /\bEND\s+(?:1|2|3|4)\s*OT\b/.test(statusText) ||
        /\bEND\s+GAME\b/.test(statusText)
      ) {
        return true;
      }
    }

    // Soccer
    if (game.league === 'SOCCER') {
      if (
        /\bFULL\s*TIME\b/.test(statusText) ||
        /\bFINAL\b/.test(statusText) ||
        /\bMATCH\s*ENDED\b/.test(statusText)
      ) {
        return true;
      }
    }

    // Baseball
    if (game.league === 'MLB') {
      if (
        /\bFINAL\b/.test(statusText) ||
        /\bGAME\s*OVER\b/.test(statusText)
      ) {
        return true;
      }
    }

    // NFL
    if (game.league === 'NFL' || game.league === 'CFB') {
      if (
        /\bFINAL\b/.test(statusText) ||
        /\bEND\s+(?:4Q|4TH)\b/.test(statusText) ||
        /\bEND\s+GAME\b/.test(statusText)
      ) {
        return true;
      }
    }

    // UFC
    if (game.league === 'UFC') {
      if (/\bFINAL\b/.test(statusText) || /\bENDED\b/.test(statusText)) {
        return true;
      }
    }

    return false;
  }

  function effectiveGameState(game) {
    if (!game) return 'pre';
    return isGameActuallyFinished(game) ? 'post' : game.state;
  }
  function displayGameStatus(game, now) {
    if (!game) return { text: '', kind: 'pre' };
    // ESPN period labels are sport-specific: baseball innings and soccer halves
    // should never be rendered as basketball-style quarters or overtime.
    if (game.league === 'MLB') {
      if (game.state === 'post') return { text: /CANCEL|POSTPON/i.test(game.statusName || '') ? 'POSTPONED' : 'FINAL', kind: 'final' };
      if (game.state === 'in') return { text: (game.shortDetail || game.description || (game.period ? `INNING ${game.period}` : 'LIVE')).toUpperCase(), kind: 'live' };
    }
    if (game.league === 'SOCCER') {
      if (game.state === 'post') return { text: /CANCEL|POSTPON/i.test(game.statusName || '') ? 'POSTPONED' : 'FULL TIME', kind: 'final' };
      if (game.state === 'in') {
        if (/HALFTIME/i.test(game.statusName || game.description || '')) return { text: 'HALFTIME', kind: 'break' };
        return { text: (game.shortDetail || game.description || (game.period ? `HALF ${game.period}` : 'LIVE')).toUpperCase(), kind: 'live' };
      }
    }
    if (game.league === 'UFC') {
      if (game.state === 'post') return { text: 'FINAL', kind: 'final' };
      if (game.state === 'in') return { text: (game.shortDetail || 'LIVE').toUpperCase(), kind: 'live' };
    }
    if (game.state === 'post') return statusInfo(game, now);
    if (game.state === 'in') return statusInfo(game, now);

    // Keep the normal scheduled date/time before tipoff. Only switch to
    // STARTING SOON once the actual scheduled start instant has arrived.
    const startMs = Date.parse(game.date || '');
    if (!Number.isFinite(startMs) || now.getTime() < startMs) {
      return statusInfo(game, now);
    }

    if (gameHasPlayByPlay(game)) return { text: 'STARTED', kind: 'live' };
    return { text: 'STARTING SOON', kind: 'break' };
  }

  const favoriteNextGameCache = new Map();
  let favoriteNextGameRequest = 0;

  function favoriteKeyParts(key) {
    const [league, abbr] = String(key || '').split(':');
    return { league: String(league || '').toUpperCase(), abbr: String(abbr || '').toUpperCase() };
  }

  function formatFavoriteNextGameDate(game) {
    if (!game || !game.date) return 'Next game date unavailable';
    const d = new Date(game.date);
    if (Number.isNaN(d.getTime())) return 'Next game date unavailable';
    return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  }

  function formatFavoriteNextGameTime(game) {
    if (!game || !game.date) return '';
    const d = new Date(game.date);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }

  async function loadFavoriteNextGames() {
    const favorites = state.settings.favorites.slice();
    const requestId = ++favoriteNextGameRequest;
    if (!favorites.length) {
      favoriteNextGameCache.clear();
      return;
    }

    const missing = favorites.filter((key) => !favoriteNextGameCache.has(key));
    if (!missing.length) return;

    const byLeague = new Map();
    for (const key of missing) {
      const { league } = favoriteKeyParts(key);
      if (!LEAGUES.includes(league)) continue;
      if (!byLeague.has(league)) byLeague.set(league, []);
    }

    try {
      for (const [league] of byLeague) {
        const res = await window.widget.fetchTeamDirectory(league);
        if (!res || !res.ok || !Array.isArray(res.teams)) continue;
        for (const key of missing.filter((value) => favoriteKeyParts(value).league === league)) {
          const { abbr } = favoriteKeyParts(key);
          const team = res.teams.find((candidate) => String(candidate.abbr || '').toUpperCase() === abbr);
          if (!team || !team.id) continue;

          try {
            const center = await window.widget.fetchTeamCenter(league, team.id);
            const schedule = Array.isArray(center?.schedule) ? center.schedule : [];
            const now = Date.now();
            const upcoming = schedule
              .filter((game) => {
                const t = Date.parse(game.date || '');
                return Number.isFinite(t) && t >= now && game.state !== 'post';
              })
              .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
            favoriteNextGameCache.set(key, { team, game: upcoming[0] || null });
          } catch (_) {
            favoriteNextGameCache.set(key, { team, game: null });
          }
        }
      }
    } catch (_) {}

    if (requestId === favoriteNextGameRequest && state.tab === 'FAV') {
      renderList();
    }
  }

  function renderFavoriteNextGames(nodes) {
    const favorites = state.settings.favorites.slice();
    if (!favorites.length) return;

    const section = el('section', 'favorite-next-games');
    const heading = el('div', 'favorite-next-games-heading', 'NEXT GAMES');
    section.append(heading);

    for (const key of favorites) {
      const entry = favoriteNextGameCache.get(key);
      if (!entry) continue;
      const team = entry.team || {};
      const game = entry.game;
      const row = el('button', 'favorite-next-game');
      row.type = 'button';
      row.onclick = () => {
        if (team.id) openTeamCenter(team.league || favoriteKeyParts(key).league, team.id, team);
      };

      row.append(createTeamLogoFrame(team, team.league || favoriteKeyParts(key).league, 'favorite-next-logo', 'favorite-next-logo-frame'));

      const copy = el('span', 'favorite-next-copy');
      copy.append(
        el('strong', '', team.name || team.abbr || favoriteKeyParts(key).abbr),
        el('span', '', game ? `${formatFavoriteNextGameDate(game)} · ${formatFavoriteNextGameTime(game)}` : 'No upcoming game found')
      );
      row.append(copy);

      if (game) {
        const isAway = game.away?.id === team.id;
        const opponent = isAway ? game.home : game.away;
        row.append(el('span', 'favorite-next-opponent', `${isAway ? '@' : 'vs'} ${opponent?.abbr || opponent?.name || 'TBD'}`));
      }
      section.append(row);
    }

    if (section.querySelector('.favorite-next-game')) nodes.unshift(section);
  }

  function updateCard(view, game, showLeagueTag) {
    view.game = game;
    view.root.__glassScoresGameId = String(game?.id || '');
    const effectiveState = effectiveGameState(game);
    const displayGame = effectiveState !== game.state
      ? { ...game, state: effectiveState }
      : game;

    const info = displayGameStatus(displayGame, new Date());
    const hasScore = game.state !== 'pre';
    const isFav = isGameFavorite(game, state.settings.favorites);

    view.root.classList.toggle('fav-card', isFav);
    view.root.onclick = () => openStatsDrawer(game);
    view.hint.onclick = (event) => { event.stopPropagation(); openStatsDrawer(game); };
    view.hint.textContent = game.league === 'UFC' ? 'OPEN FIGHT' : 'OPEN MATCH';
    view.hint.title = game.league === 'UFC' ? 'Open fight details' : 'Open full game details';
    view.hint.setAttribute('aria-label', `Open ${game.away?.name || game.away?.abbr || 'away team'} vs ${game.home?.name || game.home?.abbr || 'home team'}`);
    view.watchBtn.title = game.league === 'UFC' ? 'Watch this fight' : 'Watch this game';
    view.watchBtn.onclick = async (event) => {
      event.stopPropagation();
      await openWatchForGame(game);
    };
    const recapEligible = isRecentRecapGame(game);
    const watchEligible = recapEligible || (game.league === 'UFC'
      ? game.state !== 'post'
      : (game.state === 'in' || gameHasPlayByPlay(game)));
    view.watchBtn.textContent = recapEligible ? 'RECAP' : 'WATCH';

    // Do not probe the streaming provider for every live card during each
    // score refresh. Resolve sources only after the user clicks WATCH.
    view.watchBtn.hidden = !watchEligible;
    view.watchBtn.disabled = !watchEligible;
    applyGameWatchAvailability(view.watchBtn, game);
    view.watchBtn.setAttribute('aria-disabled', String(!watchEligible));
    view.watchBtn.title = recapEligible
      ? 'Watch this completed game recap'
      : (watchEligible ? 'Watch this game live' : 'No watch option is available for this game');
    if (!watchEligible) {
      view.watchBtn.classList.remove('stream-available');
      view.watchBtn.classList.add('stream-unavailable');
    }
    const pinnedKey = String(state.settings.pinnedGameKey || '');
    const isPinnedGame = !!pinnedKey && gameSettingsKey(game) === pinnedKey;
    view.root.classList.toggle('pinned-game-card', isPinnedGame);
    if (view.pinMark) view.pinMark.hidden = !isPinnedGame;

    view.dot.className = 'dot' + (info.kind === 'live' ? ' live' : info.kind === 'break' ? ' break' : '');
    view.status.textContent = info.text;
    view.tag.textContent = game.league === 'UFC' ? (game.boutClass || 'MMA') : (showLeagueTag ? game.league : '');

    const awayLead = hasScore && game.away.score > game.home.score;
    const homeLead = hasScore && game.home.score > game.away.score;

    const prev = view.prev;
    const awayBumped = !!prev && game.state === 'in' && game.away.score > prev.away;
    const homeBumped = !!prev && game.state === 'in' && game.home.score > prev.home;

    updateTeam(view.away, game.away, game.league, awayLead, hasScore, awayBumped, game);
    updateTeam(view.home, game.home, game.league, homeLead, hasScore, homeBumped, game);

    view.leaders.replaceChildren();
    const isBasketball = game.league === 'NBA' || game.league === 'CBB';
    const isNFL = game.league === 'NFL';
    view.leaders.classList.toggle('team-leader-layout', isBasketball || isNFL);
    view.leaders.classList.toggle('football-team-leader-layout', isNFL);

    if (isBasketball) {
      // Keep each team's scoring and rebounding leaders on its own side.
      appendTeamLeaderSide(view.leaders, game.away, 'away', game);
      appendTeamLeaderSide(view.leaders, game.home, 'home', game);
      if (!view.leaders.childElementCount) view.leaders.classList.remove('team-leader-layout');
    } else if (isNFL) {
      // NFL cards show each team's passing and rushing leaders.
      appendFootballTeamLeaderSide(view.leaders, game.away, 'away', game);
      appendFootballTeamLeaderSide(view.leaders, game.home, 'home', game);
      if (!view.leaders.childElementCount) view.leaders.classList.remove('team-leader-layout', 'football-team-leader-layout');
    } else {
      // Preserve the existing matchup-wide leader strip for other sports.
      const topLeaders = extractCardLeaders(game);
      for (const l of topLeaders) {
        const chip = el('span', 'leader-chip football-leader-chip');
        const copy = el('span', 'leader-copy');
        copy.append(
          el('span', 'leader-label', 'LEAD'),
          el('span', 'leader-name', l.name),
          el('strong', 'leader-number', l.displayValue || '—')
        );
        chip.append(copy);
        if (l.id) {
          chip.style.cursor = 'pointer';
          chip.title = 'View player career stats';
          chip.onclick = (e) => {
            e.stopPropagation();
            openPlayerModal(game.league, l.id, l.name);
          };
        }
        view.leaders.append(chip);
      }
    }

    view.prev = { away: game.away.score, home: game.home.score };
  }

  function allGamesCombined() {
    const combined = new Map();
    for (const league of SCORE_LEAGUES) {
      for (const game of state.data[league].games || []) {
        if (game && game.id) combined.set(String(game.league || league) + ':' + String(game.id), game);
      }
    }

    // The provider's dedicated Live Now feed independently confirms that an
    // event is currently being streamed. Prefer ESPN's scoreboard object,
    // but force its state into the Live category.
    for (const providerGame of state.streamsHub.forcedLiveGames || []) {
      if (!providerGame || !providerGame.id) continue;
      const key = String(providerGame.league) + ':' + String(providerGame.id);
      const existing = combined.get(key);
      if (existing) {
        if (existing.state !== 'post') {
          existing.state = 'in';
          existing.providerLive = true;
          if (!existing.statusName || /scheduled|pre.?game/i.test(existing.statusName)) {
            existing.statusName = 'LIVE · STREAM AVAILABLE';
          }
        }
      } else {
        combined.set(key, providerGame);
      }
    }
    return [...combined.values()];
  }

  function getHomeFavoriteLeagues() {
    const leagues = new Set((state.settings.favoriteLeagues || [])
      .map(value => String(value).toUpperCase())
      .filter(value => SCORE_LEAGUES.includes(value)));
    const favoriteSports = new Set(state.settings.favoriteSports || []);
    for (const sport of FAVORITE_SPORT_OPTIONS) {
      if (favoriteSports.has(sport.key)) sport.leagues.forEach(league => leagues.add(league));
    }
    if ((state.settings.favoriteLeagues || []).some(value => String(value).startsWith('SOCCER:'))) leagues.add('SOCCER');
    for (const key of state.settings.favorites || []) {
      const league = String(key).split(':')[0].toUpperCase();
      if (SCORE_LEAGUES.includes(league)) leagues.add(league);
    }
    return [...leagues];
  }

  function getHomeFavoriteSoccerCompetitions() {
    return new Set((state.settings.favoriteLeagues || [])
      .map(value => String(value))
      .filter(value => value.startsWith('SOCCER:'))
      .map(value => value.slice('SOCCER:'.length)));
  }
  function isFavoriteSetupEmpty() {
    return !getHomeFavoriteLeagues().length && !(state.settings.favorites || []).length;
  }
  function renderFavoriteSportPills() {
    const grid = document.getElementById('favoriteSportGrid');
    if (!grid) return;
    const selectedSports = new Set(favoriteSelectionDraft.favoriteSports || []);
    const selectedLeagues = new Set(favoriteSelectionDraft.favoriteLeagues || []);
    grid.replaceChildren();

    for (const sport of FAVORITE_SPORT_OPTIONS) {
      const option = el('section', 'favorite-sport-option' + (favoriteSportExpanded === sport.key ? ' expanded' : ''));
      const trigger = el('button', 'fav-league-pill favorite-sport-pill' +
        (selectedSports.has(sport.key) ? ' active' : '') +
        (favoriteSportExpanded === sport.key ? ' expanded' : ''),
        sport.icon + '  ' + sport.label);
      trigger.type = 'button';
      trigger.setAttribute('aria-expanded', String(favoriteSportExpanded === sport.key));
      trigger.setAttribute('aria-controls', 'favoriteSportLeagues-' + sport.key);
      trigger.addEventListener('click', () => {
        favoriteSportExpanded = favoriteSportExpanded === sport.key ? '' : sport.key;
        renderFavoriteSportPills();
      });
      option.append(trigger);

      if (favoriteSportExpanded === sport.key) {
        const panel = el('div', 'favorite-sport-leagues');
        panel.id = 'favoriteSportLeagues-' + sport.key;
        const allButton = el('button', 'fav-league-pill favorite-sport-all-pill' +
          (selectedSports.has(sport.key) ? ' active' : ''),
          selectedSports.has(sport.key) ? '✓ All ' + sport.label : '☆ Follow all ' + sport.label);
        allButton.type = 'button';
        allButton.setAttribute('aria-pressed', String(selectedSports.has(sport.key)));
        allButton.addEventListener('click', () => {
          const next = new Set(favoriteSelectionDraft.favoriteSports || []);
          if (next.has(sport.key)) next.delete(sport.key);
          else next.add(sport.key);
          favoriteSelectionDraft.favoriteSports = [...next];
          renderFavoriteSportPills();
          renderFavoriteSelectionConfirmState();
        });
        panel.append(allButton);

        const leagueGroup = FAVORITE_LEAGUE_OPTIONS.find(item => item.sport === sport.key);
        if (leagueGroup) {
          const leagueList = el('div', 'favorite-sport-league-list');
          for (const [code, label] of leagueGroup.leagues) {
            const isSelected = selectedLeagues.has(code);
            const leagueButton = el('button', 'fav-league-pill favorite-sport-league-pill' +
              (isSelected ? ' active' : ''), label);
            leagueButton.type = 'button';
            leagueButton.dataset.favoriteLeague = code;
            leagueButton.setAttribute('aria-pressed', String(isSelected));
            leagueButton.addEventListener('click', () => {
              const next = new Set(favoriteSelectionDraft.favoriteLeagues || []);
              if (next.has(code)) next.delete(code);
              else next.add(code);
              favoriteSelectionDraft.favoriteLeagues = [...next];
              renderFavoriteSportPills();
              renderFavoriteSelectionConfirmState();
            });
            leagueList.append(leagueButton);
          }
          panel.append(leagueList);
        }
        option.append(panel);
      }
      grid.append(option);
    }
    renderFavoriteSelectionConfirmState();
  }

  function conferenceLabelFromRaw(value) {
    if (!value) return '';
    if (Array.isArray(value)) {
      const conference = value.find((item) => item && item.isConference === true) ||
        value.find((item) => item && item.parent && item.parent.isConference === true) ||
        value[0];
      return conferenceLabelFromRaw(conference);
    }
    if (typeof value === 'string') return value.trim();
    if (typeof value !== 'object') return '';

    const parent = value.parent;
    if (parent && parent.isConference === true) {
      return String(parent.shortName || parent.abbreviation || parent.displayName || parent.name || '').trim();
    }
    return String(value.shortName || value.abbreviation || value.displayName || value.name || '').trim();
  }

  function directCbbConference(team) {
    if (!team) return '';
    return conferenceLabelFromRaw(
      team.conference || team.conferenceName || team.groupName || team.groups || team.group
    );
  }

  function cbbScheduleOptionItems() {
    return [
      { value: 'time', label: 'All games · Start time', section: 'SORT GAMES', detail: 'Keep games in tip-off order' },
      { value: 'ranked', label: 'Ranked matchups only', section: 'FILTER GAMES', detail: 'Hide every game without an AP Top 25 team' },
      { value: 'conference', label: 'Group by conference', section: 'SORT GAMES', detail: 'Organize the schedule by league' },
      { value: 'conference-ranked', label: 'Ranked games by conference', section: 'FILTER GAMES', detail: 'Show only AP Top 25 matchups, grouped by conference' },
      ...(state.cbbConferenceEntries || []).map((conference) => ({
        value: 'conference-filter:' + conference.name,
        label: conference.abbr || conference.name,
        section: 'INDIVIDUAL CONFERENCES',
        detail: conference.abbr ? conference.name : 'Show only this conference',
        conferenceName: conference.name
      }))
    ];
  }

  function refreshCbbScheduleSortOptions() {
    const select = els.cbbScheduleSort;
    if (!select) return;
    const current = state.cbbScheduleSort || 'time';
    const options = cbbScheduleOptionItems();
    select.replaceChildren();
    for (const item of options) {
      const option = document.createElement('option');
      option.value = item.value;
      option.textContent = item.label;
      option.title = item.detail || item.label;
      select.append(option);
    }
    select.value = options.some((item) => item.value === current) ? current : 'time';
    if (select.value !== current) state.cbbScheduleSort = select.value;
    updateCbbSchedulePicker();
  }

  function updateCbbSchedulePicker() {
    const select = els.cbbScheduleSort;
    const menu = els.cbbScheduleMenu;
    if (!select || !menu) return;
    const items = cbbScheduleOptionItems();
    const selected = items.find((item) => item.value === (state.cbbScheduleSort || 'time')) || items[0];
    if (els.cbbScheduleLabel) els.cbbScheduleLabel.textContent = selected ? selected.label : 'All games · Start time';

    menu.replaceChildren();
    let lastSection = '';
    for (const option of items) {
      if (option.section !== lastSection) {
        const heading = el('div', 'cbb-schedule-menu-heading', option.section);
        menu.append(heading);
        lastSection = option.section;
      }
      const active = option.value === state.cbbScheduleSort;
      const item = el('button', 'cbb-schedule-option' + (active ? ' active' : ''));
      item.type = 'button';
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', String(active));
      item.dataset.cbbScheduleValue = option.value;

      const copy = el('span', 'cbb-schedule-option-copy');
      const main = el('strong', 'cbb-schedule-option-main', option.label);
      copy.append(main);
      if (option.detail) copy.append(el('span', 'cbb-schedule-option-detail', option.detail));
      const check = el('span', 'cbb-schedule-option-check', active ? '✓' : '');
      item.append(copy, check);
      item.addEventListener('click', () => {
        closeCbbSchedulePicker();
        applyCbbScheduleSort(option.value);
      });
      menu.append(item);
    }
  }

  function closeCbbSchedulePicker() {
    if (!els.cbbScheduleMenu || !els.cbbScheduleTrigger) return;
    els.cbbScheduleMenu.hidden = true;
    els.cbbScheduleTrigger.setAttribute('aria-expanded', 'false');
    els.cbbSchedulePicker?.classList.remove('open');
  }

  function applyCbbScheduleSort(value) {
    const selected = String(value || 'time');
    const isBaseMode = ['time', 'ranked', 'conference', 'conference-ranked'].includes(selected);
    const conferenceName = selected.startsWith('conference-filter:')
      ? selected.slice('conference-filter:'.length)
      : '';
    const isKnownConference = conferenceName &&
      (state.cbbConferenceEntries || []).some((conference) =>
        conference.name.toLowerCase() === conferenceName.toLowerCase()
      );
    state.cbbScheduleSort = isBaseMode || isKnownConference ? selected : 'time';
    if (els.cbbScheduleSort) els.cbbScheduleSort.value = state.cbbScheduleSort;
    updateCbbSchedulePicker();
    renderList();
    renderFeaturedGame();
    if (!state.cbbConferenceLookupLoaded) {
      void ensureCbbConferenceLookup().then(() => {
        if (state.tab === 'CBB' && state.homeView === 'scores') {
          refreshCbbScheduleSortOptions();
          renderList();
          renderFeaturedGame();
        }
      });
    }
  }


  function cfbScheduleOptionItems() {
    return [
      { value: 'time', label: 'All games · Start time', section: 'SORT GAMES', detail: 'Keep games in kickoff order' },
      { value: 'ranked', label: 'Ranked matchups only', section: 'FILTER GAMES', detail: 'Hide every game without a CFP Top 25 team' },
      { value: 'conference', label: 'Group by conference', section: 'SORT GAMES', detail: 'Organize the schedule by conference' },
      { value: 'conference-ranked', label: 'Ranked games by conference', section: 'FILTER GAMES', detail: 'Show only ranked matchups, grouped by conference' },
      ...(state.cfbConferenceEntries || []).map((conference) => ({
        value: 'conference-filter:' + conference.name,
        label: conference.abbr || conference.name,
        section: 'INDIVIDUAL CONFERENCES',
        detail: conference.abbr ? conference.name : 'Show only this conference',
        conferenceName: conference.name
      }))
    ];
  }

  function refreshCfbScheduleSortOptions() {
    const select = els.cfbScheduleSort;
    if (!select) return;
    const current = state.cfbScheduleSort || 'time';
    const options = cfbScheduleOptionItems();
    select.replaceChildren();
    for (const item of options) {
      const option = document.createElement('option');
      option.value = item.value;
      option.textContent = item.label;
      option.title = item.detail || item.label;
      select.append(option);
    }
    select.value = options.some((item) => item.value === current) ? current : 'time';
    if (select.value !== current) state.cfbScheduleSort = select.value;
    updateCfbSchedulePicker();
  }

  function updateCfbSchedulePicker() {
    const menu = els.cfbScheduleMenu;
    if (!menu) return;
    const items = cfbScheduleOptionItems();
    const selected = items.find((item) => item.value === (state.cfbScheduleSort || 'time')) || items[0];
    if (els.cfbScheduleLabel) els.cfbScheduleLabel.textContent = selected ? selected.label : 'All games · Start time';
    menu.replaceChildren();
    let lastSection = '';
    for (const option of items) {
      if (option.section !== lastSection) {
        menu.append(el('div', 'cbb-schedule-menu-heading', option.section));
        lastSection = option.section;
      }
      const active = option.value === state.cfbScheduleSort;
      const item = el('button', 'cbb-schedule-option' + (active ? ' active' : ''));
      item.type = 'button';
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', String(active));
      item.dataset.cfbScheduleValue = option.value;
      const copy = el('span', 'cbb-schedule-option-copy');
      copy.append(el('strong', 'cbb-schedule-option-main', option.label));
      if (option.detail) copy.append(el('span', 'cbb-schedule-option-detail', option.detail));
      item.append(copy, el('span', 'cbb-schedule-option-check', active ? '✓' : ''));
      item.addEventListener('click', () => {
        closeCfbSchedulePicker();
        applyCfbScheduleSort(option.value);
      });
      menu.append(item);
    }
  }

  function closeCfbSchedulePicker() {
    if (!els.cfbScheduleMenu || !els.cfbScheduleTrigger) return;
    els.cfbScheduleMenu.hidden = true;
    els.cfbScheduleTrigger.setAttribute('aria-expanded', 'false');
    els.cfbSchedulePicker?.classList.remove('open');
  }

  function applyCfbScheduleSort(value) {
    const selected = String(value || 'time');
    const isBaseMode = ['time', 'ranked', 'conference', 'conference-ranked'].includes(selected);
    const conferenceName = selected.startsWith('conference-filter:')
      ? selected.slice('conference-filter:'.length) : '';
    const isKnownConference = conferenceName && (state.cfbConferenceEntries || []).some((conference) =>
      conference.name.toLowerCase() === conferenceName.toLowerCase()
    );
    state.cfbScheduleSort = isBaseMode || isKnownConference ? selected : 'time';
    if (els.cfbScheduleSort) els.cfbScheduleSort.value = state.cfbScheduleSort;
    updateCfbSchedulePicker();
    renderList();
    renderFeaturedGame();
    if (!state.cfbConferenceLookupLoaded) {
      void ensureCfbConferenceLookup().then(() => {
        if (state.tab === 'CFB' && state.homeView === 'scores') {
          refreshCfbScheduleSortOptions();
          renderList();
          renderFeaturedGame();
        }
      });
    }
  }

  if (els.cfbScheduleTrigger && els.cfbScheduleMenu) {
    els.cfbScheduleTrigger.addEventListener('click', () => {
      if (els.cfbScheduleMenu.hidden) {
        closeCbbSchedulePicker();
        els.cfbScheduleMenu.hidden = false;
        els.cfbScheduleTrigger.setAttribute('aria-expanded', 'true');
        els.cfbSchedulePicker?.classList.add('open');
      } else closeCfbSchedulePicker();
    });
    document.addEventListener('pointerdown', (event) => {
      if (els.cfbSchedulePicker && !els.cfbSchedulePicker.contains(event.target)) closeCfbSchedulePicker();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeCfbSchedulePicker();
    });
    els.cfbScheduleMenu.addEventListener('keydown', (event) => {
      if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
      event.preventDefault();
      const options = Array.from(els.cfbScheduleMenu.querySelectorAll('.cbb-schedule-option'));
      const index = options.indexOf(document.activeElement);
      const next = event.key === 'ArrowDown'
        ? Math.min(options.length - 1, index + 1)
        : Math.max(0, index - 1);
      options[next]?.focus();
    });
  }

  async function ensureCfbConferenceLookup() {
    if (state.cfbConferenceLookupLoaded) return state.cfbConferenceByTeamId;
    if (state.cfbConferenceLookupPromise) return state.cfbConferenceLookupPromise;
    state.cfbConferenceLookupPromise = (async () => {
      const response = await getStandings('CFB');
      if (!response || !response.ok || !response.standings) return state.cfbConferenceByTeamId;
      const next = new Map();
      const nationalRanks = new Map();
      const conferencesByName = new Map();
      for (const group of response.standings.groups || []) {
        const name = String(group && group.name || '').trim();
        const abbr = String(group && (group.abbr || group.shortName || group.abbreviation) || '').trim();
        if (!name || /^(league|overall|ncaa division i|division i|all teams|fbs)$/i.test(name)) continue;
        conferencesByName.set(name.toLowerCase(), { name, abbr });
        for (const team of group.rows || []) {
          if (!team || !team.id) continue;
          next.set(String(team.id), name);
          const candidates = [team.nationalRank, team.apRank, team.pollRank, team.curatedRank && (team.curatedRank.current ?? team.curatedRank.rank)];
          const rank = candidates.map(Number).find((value) => Number.isFinite(value) && value > 0 && value <= 25);
          if (rank) nationalRanks.set(String(team.id), rank);
        }
      }
      if (next.size) {
        state.cfbConferenceByTeamId = next;
        state.cfbConferenceEntries = [...conferencesByName.values()]
          .sort((a, b) => (a.abbr || a.name).localeCompare(b.abbr || b.name, undefined, { sensitivity: 'base' }));
        state.cfbConferenceNames = state.cfbConferenceEntries.map((conference) => conference.name);
        state.cfbConferenceAbbrByName = new Map(state.cfbConferenceEntries.map((conference) => [conference.name.toLowerCase(), conference.abbr]));
        state.cfbNationalRankByTeamId = nationalRanks;
        state.cfbConferenceLookupLoaded = true;
        refreshCfbScheduleSortOptions();
      }
      return state.cfbConferenceByTeamId;
    })().catch((error) => {
      console.warn('[scores] Could not load CFB conference/ranking labels:', error);
      return state.cfbConferenceByTeamId;
    }).finally(() => { state.cfbConferenceLookupPromise = null; });
    return state.cfbConferenceLookupPromise;
  }

  function cfbConferenceForTeam(team) {
    if (!team) return '';
    const mapped = team.id && state.cfbConferenceByTeamId.get(String(team.id));
    return String(mapped || directCbbConference(team) || '').trim();
  }

  function cfbGameConference(game) {
    const away = cfbConferenceForTeam(game && game.away);
    const home = cfbConferenceForTeam(game && game.home);
    const mode = String(state.cfbScheduleSort || '');
    const selectedConference = mode.startsWith('conference-filter:')
      ? mode.slice('conference-filter:'.length).trim() : '';
    const selectedMatchesGame = selectedConference &&
      [away, home].some((name) => String(name || '').toLowerCase() === selectedConference.toLowerCase());
    const fullName = selectedMatchesGame ? selectedConference : (away || home || 'Conference unavailable');
    return state.cfbConferenceAbbrByName.get(fullName.toLowerCase()) || fullName;
  }

  function cfbRankForTeam(team) {
    if (!team) return null;
    const candidates = [
      team.rank, team.nationalRank, team.apRank, team.pollRank,
      team.curatedRank && (team.curatedRank.current ?? team.curatedRank.rank),
      team.rankInfo && (team.rankInfo.current ?? team.rankInfo.rank),
      team.id ? state.cfbNationalRankByTeamId.get(String(team.id)) : null
    ];
    const rank = candidates.map(Number).find((value) => Number.isFinite(value) && value > 0 && value <= 25);
    return Number.isFinite(rank) ? rank : null;
  }

  function cfbGameRankInfo(game) {
    const ranks = [cfbRankForTeam(game && game.away), cfbRankForTeam(game && game.home)]
      .filter((value) => Number.isFinite(value) && value > 0);
    return { rankedCount: ranks.length, bestRank: ranks.length ? Math.min(...ranks) : Number.POSITIVE_INFINITY };
  }

  function compareCfbRankedGames(a, b) {
    const rankA = cfbGameRankInfo(a), rankB = cfbGameRankInfo(b);
    if (rankA.rankedCount !== rankB.rankedCount) return rankB.rankedCount - rankA.rankedCount;
    if (rankA.bestRank !== rankB.bestRank) return rankA.bestRank - rankB.bestRank;
    return 0;
  }

  function sortCfbScheduleGames(games) {
    const mode = state.cfbScheduleSort || 'time';
    if (mode === 'time' || mode.startsWith('conference-filter:')) return games;
    return games.map((game, index) => ({ game, index, conference: cfbGameConference(game) }))
      .sort((a, b) => {
        if (mode === 'conference' || mode === 'conference-ranked') {
          const order = a.conference.localeCompare(b.conference, undefined, { sensitivity: 'base' });
          if (order) return order;
        }
        if (mode === 'ranked' || mode === 'conference-ranked') {
          const rankOrder = compareCfbRankedGames(a.game, b.game);
          if (rankOrder) return rankOrder;
        }
        return a.index - b.index;
      }).map((entry) => entry.game);
  }

  if (els.cbbScheduleTrigger && els.cbbScheduleMenu) {
    els.cbbScheduleTrigger.addEventListener('click', () => {
      const opening = els.cbbScheduleMenu.hidden;
      if (opening) {
        els.cbbScheduleMenu.hidden = false;
        els.cbbScheduleTrigger.setAttribute('aria-expanded', 'true');
        els.cbbSchedulePicker?.classList.add('open');
      } else closeCbbSchedulePicker();
    });
    document.addEventListener('pointerdown', (event) => {
      if (els.cbbSchedulePicker && !els.cbbSchedulePicker.contains(event.target)) closeCbbSchedulePicker();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeCbbSchedulePicker();
    });
    els.cbbScheduleMenu.addEventListener('keydown', (event) => {
      if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
      event.preventDefault();
      const options = Array.from(els.cbbScheduleMenu.querySelectorAll('.cbb-schedule-option'));
      const index = options.indexOf(document.activeElement);
      const next = event.key === 'ArrowDown'
        ? Math.min(options.length - 1, index + 1)
        : Math.max(0, index - 1);
      options[next]?.focus();
    });
  }

  async function ensureCbbConferenceLookup() {
    if (state.cbbConferenceLookupLoaded) return state.cbbConferenceByTeamId;
    if (state.cbbConferenceLookupPromise) return state.cbbConferenceLookupPromise;

    state.cbbConferenceLookupPromise = (async () => {
      const response = await getStandings('CBB');
      if (!response || !response.ok || !response.standings) return state.cbbConferenceByTeamId;

      const next = new Map();
      const nationalRanks = new Map();
      const conferencesByName = new Map();
      for (const group of response.standings.groups || []) {
        const name = String(group && group.name || '').trim();
        const abbr = String(group && (group.abbr || group.shortName || group.abbreviation) || '').trim();
        if (!name || /^(league|overall|ncaa division i|division i|all teams)$/i.test(name)) continue;
        conferencesByName.set(name.toLowerCase(), { name, abbr });
        for (const team of group.rows || []) {
          if (!team || !team.id) continue;
          next.set(String(team.id), name);
          const nationalRank = Number(team.nationalRank);
          if (Number.isFinite(nationalRank) && nationalRank > 0 && nationalRank <= 25) {
            nationalRanks.set(String(team.id), nationalRank);
          }
        }
      }
      if (next.size) {
        state.cbbConferenceByTeamId = next;
        state.cbbConferenceEntries = [...conferencesByName.values()]
          .sort((a, b) => (a.abbr || a.name).localeCompare(b.abbr || b.name, undefined, { sensitivity: 'base' }));
        state.cbbConferenceNames = state.cbbConferenceEntries.map((conference) => conference.name);
        state.cbbConferenceAbbrByName = new Map(
          state.cbbConferenceEntries.map((conference) => [conference.name.toLowerCase(), conference.abbr])
        );
        state.cbbNationalRankByTeamId = nationalRanks;
        state.cbbConferenceLookupLoaded = true;
        refreshCbbScheduleSortOptions();
      }
      return state.cbbConferenceByTeamId;
    })().catch((error) => {
      console.warn('[scores] Could not load CBB conference/ranking labels:', error);
      return state.cbbConferenceByTeamId;
    }).finally(() => {
      state.cbbConferenceLookupPromise = null;
    });

    return state.cbbConferenceLookupPromise;
  }

  function cbbConferenceForTeam(team) {
    if (!team) return '';
    const mapped = team.id && state.cbbConferenceByTeamId.get(String(team.id));
    return String(mapped || directCbbConference(team) || '').trim();
  }

  function cbbGameConference(game) {
    const away = cbbConferenceForTeam(game && game.away);
    const home = cbbConferenceForTeam(game && game.home);
    const mode = String(state.cbbScheduleSort || '');
    const selectedConference = mode.startsWith('conference-filter:')
      ? mode.slice('conference-filter:'.length).trim()
      : '';

    // When a specific conference is selected, label every matchup involving
    // one of its teams with that conference only—even when the opponent is
    // from another conference.
    const selectedMatchesGame = selectedConference &&
      [away, home].some((name) =>
        String(name || '').toLowerCase() === selectedConference.toLowerCase()
      );
    const fullName = selectedMatchesGame
      ? selectedConference
      : (away || home || 'Conference unavailable');

    // For the general "group by conference" mode, assign cross-conference
    // games to one conference heading instead of showing "A vs B".
    return state.cbbConferenceAbbrByName.get(fullName.toLowerCase()) || fullName;
  }

  function cbbRankForTeam(team) {
    if (!team) return null;
    // ESPN may expose the poll position through different fields depending
    // on whether the team came from a scoreboard or a standings response.
    const candidates = [
      team.rank,
      team.nationalRank,
      team.apRank,
      team.pollRank,
      team.curatedRank && (team.curatedRank.current ?? team.curatedRank.rank),
      team.rankInfo && (team.rankInfo.current ?? team.rankInfo.rank),
      team.id ? state.cbbNationalRankByTeamId.get(String(team.id)) : null
    ];
    const rank = candidates
      .map((value) => Number(value))
      .find((value) => Number.isFinite(value) && value > 0 && value <= 25);
    return Number.isFinite(rank) ? rank : null;
  }

  function cbbGameRankInfo(game) {
    const ranks = [cbbRankForTeam(game && game.away), cbbRankForTeam(game && game.home)]
      .filter((value) => Number.isFinite(value) && value > 0);
    return {
      rankedCount: ranks.length,
      bestRank: ranks.length ? Math.min(...ranks) : Number.POSITIVE_INFINITY
    };
  }

  function compareCbbRankedGames(a, b) {
    const rankA = cbbGameRankInfo(a);
    const rankB = cbbGameRankInfo(b);
    if (rankA.rankedCount !== rankB.rankedCount) return rankB.rankedCount - rankA.rankedCount;
    if (rankA.bestRank !== rankB.bestRank) return rankA.bestRank - rankB.bestRank;
    return 0;
  }

  function sortCbbScheduleGames(games) {
    const mode = state.cbbScheduleSort || 'time';
    if (mode === 'time' || mode.startsWith('conference-filter:')) return games;

    return games.map((game, index) => ({
      game,
      index,
      conference: cbbGameConference(game)
    })).sort((a, b) => {
      if (mode === 'conference' || mode === 'conference-ranked') {
        const conferenceOrder = a.conference.localeCompare(b.conference, undefined, { sensitivity: 'base' });
        if (conferenceOrder) return conferenceOrder;
      }
      if (mode === 'ranked' || mode === 'conference-ranked') {
        const rankOrder = compareCbbRankedGames(a.game, b.game);
        if (rankOrder) return rankOrder;
      }
      return a.index - b.index;
    }).map((entry) => entry.game);
  }

  function gamesForTab() {
    const favorites = state.settings.favorites || [];
    const pinFavorites = state.settings.pinFavoritesFirst;

    // Compatibility for old internal Favorites references.
    if (state.tab === 'FAV') {
      const favoriteGames = allGamesCombined().filter((game) =>
        isGameFavorite(game, favorites)
      );

      return prioritizePinnedGame(
        orderGames(favoriteGames, favorites, true)
      );
    }

    // Home shows all games from selected leagues plus games featuring starred teams.
    if (state.tab === 'LIVE') {
      const leagues = getHomeFavoriteLeagues();
      const soccerCompetitions = getHomeFavoriteSoccerCompetitions();
      const games = allGamesCombined().filter(game => {
        if (isGameFavorite(game, favorites)) return true;
        if (game.league !== 'SOCCER') return leagues.includes(game.league);
        if (soccerCompetitions.size && !(state.settings.favoriteSports || []).includes('SOCCER')) {
          return soccerCompetitions.has(String(game.competitionId || ''));
        }
        return leagues.includes('SOCCER');
      });
      return prioritizePinnedGame(orderGames(games, favorites, true));
    }

    let orderedGames = orderGames(
      state.data[state.tab].games || [],
      favorites,
      pinFavorites
    );
    if (state.tab === 'CBB') {
      const scheduleMode = String(state.cbbScheduleSort || 'time');

      // Ranked modes are strict filters: never show an unranked matchup.
      // A game qualifies when at least one team is in the AP Top 25.
      if (scheduleMode === 'ranked' || scheduleMode === 'conference-ranked') {
        orderedGames = orderedGames.filter((game) =>
          cbbGameRankInfo(game).rankedCount > 0
        );
      }

      // An individual conference selection shows only true intraconference
      // matchups. Cross-conference games involving one selected team stay hidden.
      if (scheduleMode.startsWith('conference-filter:')) {
        const selectedConference = scheduleMode.slice('conference-filter:'.length).trim().toLowerCase();
        orderedGames = orderedGames.filter((game) => {
          const awayConference = cbbConferenceForTeam(game && game.away).toLowerCase();
          const homeConference = cbbConferenceForTeam(game && game.home).toLowerCase();
          return !!selectedConference &&
            awayConference === selectedConference &&
            homeConference === selectedConference;
        });
      }
    }

    if (state.tab === 'CFB') {
      const scheduleMode = String(state.cfbScheduleSort || 'time');
      if (scheduleMode === 'ranked' || scheduleMode === 'conference-ranked') {
        orderedGames = orderedGames.filter((game) => cfbGameRankInfo(game).rankedCount > 0);
      }
      if (scheduleMode.startsWith('conference-filter:')) {
        const selectedConference = scheduleMode.slice('conference-filter:'.length).trim().toLowerCase();
        orderedGames = orderedGames.filter((game) => {
          const awayConference = cfbConferenceForTeam(game && game.away).toLowerCase();
          const homeConference = cfbConferenceForTeam(game && game.home).toLowerCase();
          return !!selectedConference && awayConference === selectedConference && homeConference === selectedConference;
        });
      }
    }
    const sortedGames = state.tab === 'CBB' ? sortCbbScheduleGames(orderedGames)
      : state.tab === 'CFB' ? sortCfbScheduleGames(orderedGames) : orderedGames;
    return prioritizePinnedGame(sortedGames);
  }
  function emptyMessage() {
    const dateText = formatDateHeading(state.selectedDate, new Date());
    if (state.tab === 'FAV') {
      if (!state.settings.favorites.length) {
        return ['No favorite teams yet', 'Click the ? next to any team or open Settings (⚙) to pick your favorite teams.'];
      }
      return ['No favorite team games', `None of your starred teams play on ${dateText}. Use the previous/next date buttons to check past or upcoming games.`];
    }
    if (state.tab === 'LIVE') {
      if (isFavoriteSetupEmpty()) return ['Your Home screen is ready to personalize', 'Choose favorite leagues or star individual teams in Settings. Only those games will appear here.'];
      const homeLeagues = getHomeFavoriteLeagues();
      const failed = homeLeagues.filter(league => state.data[league].error);
      if (failed.length && !homeLeagues.some(league => state.data[league].loaded && !state.data[league].error)) {
        return ['Unable to load your scores', failed.map(league => league + ': ' + state.data[league].error).join(' · ') || 'Check your connection and try again.'];
      }
      const loaded = homeLeagues.some(league => state.data[league].loaded);
      if (!loaded) return ['Loading your favorites…', 'Your scores will appear as each league responds.'];
      if (state.loading && homeLeagues.some(league => !state.data[league].loaded)) {
        return ['Loading remaining favorites…', 'Showing games as each league finishes loading.'];
      }
      return ['No favorite games today', 'No games from your selected leagues or favorite teams are scheduled for this date. Update your favorites in Settings or choose another date.'];
    }
    if (state.tab === 'UFC') {
      const mma = state.data.UFC;

      if (!mma.loaded) {
        return mma.error
          ? ['Can’t reach ESPN', 'Retrying automatically…']
          : ['Loading MMA fights…', ''];
      }

      return [
        'No MMA fights',
        `No fights scheduled on ${dateText}. Click the date label to find the next date with fights.`
      ];
    }

    const d = state.data[state.tab];
    if (!d.loaded) {
      return d.error ? ['Can’t reach ESPN', 'Retrying automatically…'] : ['Loading scores…', ''];
    }
    return ['No ' + state.tab + ' games', `No games scheduled on ${dateText}. Use the previous/next date buttons to view other dates.`];
  }

  function updateLiveFilterCounts() {
    if (!els.liveFilters) return;
    const live = allGamesCombined().filter((game) => game.state === 'in');
    const countForLevel = (level) => level === 'all' ? live.length
      : live.filter((game) => level === 'pro' ? ['NBA', 'NFL', 'MLB', 'SOCCER', 'UFC'].includes(game.league) : ['CBB', 'CFB'].includes(game.league)).length;
    const countForSport = (sport) => {
      if (sport === 'all') return live.length;
      if (sport === 'basketball') return live.filter((game) => ['NBA', 'CBB'].includes(game.league)).length;
      if (sport === 'football') return live.filter((game) => ['NFL', 'CFB'].includes(game.league)).length;
      return live.filter((game) => game.league === sport).length;
    };
    els.liveFilters.querySelectorAll('[data-live-level]').forEach((button) => {
      const value = button.dataset.liveLevel;
      const active = state.liveLevelFilter === value;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
      const badge = button.querySelector('.live-filter-count');
      const count = countForLevel(value);
      badge.textContent = String(count);
      badge.hidden = count === 0;
    });
    els.liveFilters.querySelectorAll('[data-live-sport]').forEach((button) => {
      const value = button.dataset.liveSport;
      const active = state.liveSportFilter === value;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
      const badge = button.querySelector('.live-filter-count');
      const count = countForSport(value);
      badge.textContent = String(count);
      badge.hidden = count === 0;
    });
  }

  function animateLiveCardReflow(beforeRects = new Map()) {
    if (state.tab !== 'LIVE') return;

    requestAnimationFrame(() => {
      const liveRoots = Array.from(els.list.querySelectorAll('.card[data-glass-live-card]'));

      for (const root of liveRoots) {
        const key = root.__glassScoresGameKey;
        const before = beforeRects.get(key);
        if (!before) continue;

        const after = root.getBoundingClientRect();
        const dx = before.left - after.left;
        const dy = before.top - after.top;

        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;

        root.animate(
          [
            { transform: `translate(${dx}px, ${dy}px)` },
            { transform: 'translate(0, 0)' }
          ],
          {
            duration: 420,
            easing: 'cubic-bezier(.2,.8,.2,1)'
          }
        );
      }
    });
  }

  function renderNflRedZoneCard() {
    const card = el('article', 'card nfl-redzone-card');

    const top = el('div', 'card-top');
    const dot = el('span', 'dot');
    const status = el('span', 'status', 'LIVE CHANNEL');
    const tag = el('span', 'tag', 'NFL');
    top.append(dot, status, tag);

    const title = el('div', 'nfl-redzone-title', 'NFL REDZONE');
    const description = el(
      'div',
      'nfl-redzone-description',
      'Direct NFL RedZone streams from your configured Sports Streams addon.'
    );

    const actions = el('div', 'nfl-redzone-actions');

    const providerButton = el('button', 'nfl-redzone-btn primary', 'PLAY ADDON STREAM');
    providerButton.type = 'button';

    providerButton.addEventListener('click', async () => {
      providerButton.disabled = true;
      description.textContent = 'Searching your configured Sports Streams catalogs…';

      try {
        if (!window.widget || typeof window.widget.resolveLiveStream !== 'function') {
          throw new Error('The Sports Streams resolver is unavailable.');
        }

        const result = await window.widget.resolveLiveStream({
          id: 'nfl-redzone',
          catalogSearch: 'NFL RedZone',
          league: 'NFL',
          name: 'NFL RedZone',
          state: 'in',
          away: {
            abbr: 'NFL',
            name: 'NFL',
            fullName: 'NFL'
          },
          home: {
            abbr: 'RZ',
            name: 'RedZone',
            fullName: 'NFL RedZone'
          }
        });

        if (!result || !result.ok || !Array.isArray(result.streams) || !result.streams.length) {
          throw new Error(
            result && result.message
              ? result.message
              : 'No direct NFL RedZone stream was returned by your provider.'
          );
        }

        const opened = await window.widget.openStreamWindow({
          title: 'NFL RedZone',
          gameId: 'nfl-redzone',
          league: 'NFL',
          streams: result.streams,
          selectedIndex: 0,
          multiViewGames: buildMultiViewGamesSnapshot()
        });

        if (!opened || !opened.ok) {
          throw new Error(opened && opened.message || 'The RedZone player could not be opened.');
        }

        description.textContent =
          `Opened NFL RedZone with ${result.streams.length} provider source(s).`;
      } catch (error) {
        description.textContent = String(error && error.message || error);
      } finally {
        providerButton.disabled = false;
      }
    });

    actions.append(providerButton);
    card.append(top, title, description, actions);
    return card;
  }
  function isNflRedZoneEntry(entry) {
    if (!entry || typeof entry !== 'object') return false;
    const raw = entry.raw && typeof entry.raw === 'object' ? entry.raw : {};
    const values = [
      entry.title, entry.name, entry.description, entry.sport,
      entry.sportLabel, entry.catalogName, entry.status,
      raw.id, raw.name, raw.title, raw.description, raw.sport,
      raw.sportName, raw.league, raw.category, raw.channel,
      raw.channelName, raw.channelType, raw.type
    ].filter(Boolean).join(' ').toLowerCase();
    return /red\s*zone|redzone/.test(values);
  }

  function addNflRedZoneToMultiView(entry, selectedIndex = 0) {
    if (!entry || !Array.isArray(entry.streams) || !entry.streams.length) {
      setWatchStatus('Find RedZone streams first, then add them to MultiView.');
      return;
    }
    if (typeof sortStreamsByQualityInPlace === 'function') {
      sortStreamsByQualityInPlace(entry.streams);
    }
    const payload = {
      id: 'channel:nfl-redzone',
      title: 'NFL RedZone',
      league: 'NFL',
      state: 'in',
      isStreamChannel: true,
      catalogName: entry.resolvedCatalogName || entry.catalogName || 'Sports Streams',
      streams: entry.streams.map((stream) => ({ ...stream })),
      selectedIndex: Math.max(0, Math.min(entry.streams.length - 1, Number(selectedIndex) || 0))
    };

    const overlay = document.getElementById('multiViewInApp');
    const frame = document.getElementById('multiViewInAppFrame');
    if (overlay && !overlay.hidden && frame && frame.contentWindow) {
      frame.contentWindow.postMessage({
        type: 'scores-multiview-add-stream-channel',
        payload
      }, location.origin);
      return;
    }

    try {
      localStorage.setItem('scores-and-streams-multiview-pending-stream-v1', JSON.stringify(payload));
    } catch (error) {
      console.warn('[MultiView] Could not queue RedZone:', error);
      setWatchStatus('Could not add RedZone to MultiView. Storage may be unavailable.');
      return;
    }
    const button = document.getElementById('multiViewBtn');
    if (button) {
      button.click();
    } else {
      setWatchStatus('MultiView is not available on this page.');
    }
  }

  function renderNflRedZonePanel() {
    if (!els.nflRedZonePanel) return;
    const visible = state.homeView === 'scores' && state.tab === 'NFL';
    els.nflRedZonePanel.hidden = !visible;
    if (!visible) return;

    const cache = nflRedZoneState;
    if (els.nflRedZoneStatus) {
      els.nflRedZoneStatus.textContent = cache.loading
        ? 'Searching your American Football and live-channel catalogs for NFL RedZone…'
        : cache.message;
    }
    if (els.nflRedZoneRefreshBtn) els.nflRedZoneRefreshBtn.disabled = cache.loading;
    if (!els.nflRedZoneSources) return;
    els.nflRedZoneSources.replaceChildren();

    if (cache.loading && !cache.entries.length) return;
    if (!cache.entries.length) {
      if (!cache.loadedAt) {
        els.nflRedZoneSources.append(
          el('div', 'nfl-redzone-status', 'RedZone will appear here when it is found in your configured addon.')
        );
      }
      return;
    }

    for (const entry of cache.entries) {
      const row = el('div', 'nfl-redzone-entry');
      const copy = el('div', 'nfl-redzone-entry-copy');
      copy.append(
        el('strong', '', 'NFL RedZone'),
        el('small', '', entry.catalogName || 'Sports Streams · American Football')
      );
      row.append(copy);

      if (entry.sourcesLoading) {
        const loading = el('span', 'nfl-redzone-status', 'Checking stream sources…');
        row.append(loading);
      } else if (!entry.sourcesLoaded) {
        const find = el('button', 'nfl-redzone-find', 'FIND STREAMS');
        find.type = 'button';
        find.addEventListener('click', () => void loadNflRedZoneSources(entry));
        row.append(find);
      } else if (!entry.streams || !entry.streams.length) {
        const empty = el('span', 'nfl-redzone-status', entry.sourceMessage || 'No playable links returned.');
        row.append(empty);
        const retry = el('button', 'nfl-redzone-find', 'RETRY');
        retry.type = 'button';
        retry.addEventListener('click', () => {
          entry.sourcesLoaded = false;
          void loadNflRedZoneSources(entry);
        });
        row.append(retry);
      } else {
        const sourceList = el('div', 'nfl-redzone-source-list');
        entry.streams.forEach((stream, index) => {
          const button = el('button', 'nfl-redzone-source');
          button.type = 'button';
          const quality = stream.resolution && stream.resolution !== 'Unknown'
            ? stream.resolution
            : 'Quality unknown';
          const premium = stream.premium === true ||
            /premium/i.test((stream.name || '') + ' ' + (stream.description || ''));
          const details = el('span', 'nfl-redzone-source-copy');
          details.append(
            el('strong', '', [quality, stream.name || 'RedZone stream'].join(' · ')),
            el('small', '', premium ? 'PREMIUM SOURCE' : 'AVAILABLE STREAM')
          );
          button.append(details, el('span', 'nfl-redzone-play', 'PLAY ▶'));
          button.addEventListener('click', () => void openAddonStreamPlayer(entry, index));
          sourceList.append(button);
        });
        row.append(sourceList);
        const multiView = el('button', 'nfl-redzone-multiview-btn', 'ADD TO MULTIVIEW');
        multiView.type = 'button';
        multiView.title = 'Add NFL RedZone as one screen in MultiView';
        multiView.addEventListener('click', () => addNflRedZoneToMultiView(entry, 0));
        row.append(multiView);
      }
      els.nflRedZoneSources.append(row);
    }
  }

  function buildNflRedZoneTiles() {
    const cache = nflRedZoneState;
    if (cache.loading && !cache.entries.length) {
      const tile = el('article', 'card nfl-redzone-card');
      const top = el('div', 'card-top');
      top.append(el('span', 'dot live'), el('span', 'status', 'LIVE CHANNEL'), el('span', 'tag', 'NFL'));
      tile.append(top, el('div', 'nfl-redzone-title', 'NFL REDZONE'),
        el('div', 'nfl-redzone-description', 'Checking your Sports Streams addon…'));
      return [tile];
    }
    return cache.entries.map((entry) => {
      const tile = el('article', 'card nfl-redzone-card');
      const top = el('div', 'card-top');
      top.append(el('span', 'dot live'), el('span', 'status', 'LIVE CHANNEL'), el('span', 'tag', 'NFL'));
      const title = el('div', 'nfl-redzone-title', 'NFL REDZONE');
      const detail = el('div', 'nfl-redzone-description',
        entry.catalogName || 'Sports Streams · American Football');
      const action = el('button', 'nfl-redzone-btn primary', 'FIND STREAMS');
      action.type = 'button';

      if (entry.sourcesLoading) {
        action.textContent = 'LOADING STREAMS…';
        action.disabled = true;
      } else if (entry.sourcesLoaded && Array.isArray(entry.streams) && entry.streams.length) {
        action.textContent = 'PLAY REDZONE ▶';
        action.addEventListener('click', (event) => {
          event.stopPropagation();
          void openAddonStreamPlayer(entry, 0);
        });
        const multiViewAction = el('button', 'nfl-redzone-btn nfl-redzone-multiview-btn', 'ADD TO MULTIVIEW');
        multiViewAction.type = 'button';
        multiViewAction.addEventListener('click', (event) => {
          event.stopPropagation();
          addNflRedZoneToMultiView(entry, 0);
        });
        if (entry.streams.length > 1) {
          detail.textContent = entry.streams.length + ' available streams · ' + (entry.catalogName || 'Sports Streams');
        }
        tile.append(top, title, detail, action, multiViewAction);
        return tile;
      } else if (entry.sourcesLoaded) {
        action.textContent = 'RETRY STREAM SEARCH';
        detail.textContent = entry.sourceMessage || 'No playable streams returned.';
        action.addEventListener('click', (event) => {
          event.stopPropagation();
          entry.sourcesLoaded = false;
          void loadNflRedZoneSources(entry);
        });
      } else {
        action.addEventListener('click', (event) => {
          event.stopPropagation();
          void loadNflRedZoneSources(entry);
        });
      }

      tile.append(top, title, detail, action);
      return tile;
    });
  }

  async function loadNflRedZoneSources(entry) {
    if (!entry || entry.sourcesLoading || entry.sourcesLoaded) return;
    entry.sourcesLoading = true;
    renderNflRedZonePanel();
    renderList();
    try {
      // Resolve a small set of likely catalog matches in parallel instead of
      // waiting for each stale/empty catalog before trying the next one.
      const candidates = [entry].concat(
        Array.isArray(entry.alternateEntries) ? entry.alternateEntries : []
      ).slice(0, 4);
      const attempts = candidates.map((candidate) => (async () => {
        const result = await window.widget.resolveCatalogStreams(
          candidate.catalogId,
          candidate.catalogType,
          candidate.id
        );
        const streams = result && result.ok && Array.isArray(result.streams)
          ? result.streams.slice()
          : [];
        if (!streams.length) {
          throw new Error(result && result.message || 'No streams in ' + (candidate.catalogName || 'this catalog'));
        }
        return { candidate, streams };
      })());

      let lastMessage = 'No compatible NFL RedZone streams were returned.';
      try {
        const winner = await Promise.any(attempts);
        entry.streams = winner.streams;
        entry.resolvedCatalogName = winner.candidate.catalogName || entry.catalogName;
        lastMessage = '';
      } catch (aggregate) {
        entry.streams = [];
        const errors = aggregate && Array.isArray(aggregate.errors) ? aggregate.errors : [];
        if (errors.length) lastMessage = String(errors[0] && errors[0].message || errors[0]);
      }

      entry.sourceMessage = lastMessage;
      entry.sourcesLoaded = true;
      sortStreamsByQualityInPlace(entry.streams);
    } catch (error) {
      entry.streams = [];
      entry.sourcesLoaded = true;
      entry.sourceMessage = String(error && error.message || error || 'Could not resolve NFL RedZone streams.');
    } finally {
      entry.sourcesLoading = false;
      renderNflRedZonePanel();
      renderList();
    }
  }

  async function loadNflRedZoneCatalog(forceRefresh = false) {
    const cache = nflRedZoneState;
    if (!forceRefresh && cache.loadedAt && Date.now() - cache.loadedAt < 5 * 60 * 1000) {
      renderNflRedZonePanel();
      return cache.entries;
    }
    if (cache.promise) return cache.promise;

    cache.loading = true;
    cache.message = 'Searching your Sports Streams addon for NFL RedZone…';
    renderNflRedZonePanel();

    cache.promise = (async () => {
      try {
        const result = await window.widget.fetchStreamCatalogs(forceRefresh);
        if (!result || !result.ok) {
          throw new Error(result && result.message || 'Could not read the Sports Streams catalog.');
        }

        const categories = Array.isArray(result.categories) ? result.categories : [];
        const candidates = [];
        const seenCatalogs = new Set();
        const addCatalog = (catalog, priority) => {
          if (!catalog || !catalog.id) return;
          const key = String(catalog.type || 'sport') + ':' + String(catalog.id);
          if (seenCatalogs.has(key)) return;
          seenCatalogs.add(key);
          candidates.push({
            id: String(catalog.id),
            type: String(catalog.type || 'sport'),
            name: String(catalog.name || catalog.title || catalog.id),
            priority: Number(priority) || 0
          });
        };

        const football = categories.find((category) =>
          category && (category.key === 'american-football' ||
            /american football|nfl/i.test(String(category.label || category.name || '')))
        );
        const alwaysOn = categories.find((category) =>
          category && (category.key === 'always-on' || category.kind === 'always-on')
        );

        (football && Array.isArray(football.catalogs) ? football.catalogs : [])
          .forEach((catalog) => addCatalog(catalog, 0));
        (alwaysOn && Array.isArray(alwaysOn.catalogs) ? alwaysOn.catalogs : [])
          .forEach((catalog) => addCatalog(catalog, 1));
        if (result.liveCatalog) addCatalog(result.liveCatalog, 2);

        // Some addons publish RedZone under an all-sports or channel catalog
        // rather than their American Football category. Include only catalogs
        // whose own names imply football, NFL, live channels, or TV.
        const allSports = categories.find((category) => category && category.key === 'all-sports');
        (allSports && Array.isArray(allSports.catalogs) ? allSports.catalogs : [])
          .filter((catalog) => /football|nfl|channel|tv|live/i.test(
            String(catalog && (catalog.name || catalog.id) || '')
          ))
          .forEach((catalog) => addCatalog(catalog, 3));

        candidates.sort((a, b) => a.priority - b.priority);
        const matches = new Map();
        const scanCatalogs = candidates.slice(0, 8);

        const addMatches = (catalog, items) => {
          for (const item of items || []) {
            if (!isNflRedZoneEntry(item)) continue;
            const key = catalog.id + ':' + String(item.id || '');
            if (!item.id || matches.has(key)) continue;
            matches.set(key, {
              ...item,
              key,
              catalogId: catalog.id,
              catalogType: catalog.type,
              catalogName: catalog.name,
              catalogPriority: catalog.priority,
              sourcesLoaded: false,
              sourcesLoading: false,
              streams: []
            });
          }
        };

        // Query the likely catalogs concurrently; serial requests made a
        // RedZone lookup take as long as the sum of every provider response.
        const searchResults = await Promise.allSettled(scanCatalogs.map(async (catalog) => {
          const response = await window.widget.fetchStreamCatalog(
            catalog.id, catalog.type, 0, 'RedZone'
          );
          const rows = response && response.ok && Array.isArray(response.items) ? response.items : [];
          addMatches(catalog, rows);
          return rows;
        }));

        // Only if provider-side search returns no RedZone item anywhere do a
        // small fallback scan of the two highest-priority catalogs. These are
        // scanned concurrently, with at most two pages each.
        if (!matches.size) {
          const fallbackCatalogs = scanCatalogs.filter((catalog) => catalog.priority <= 1).slice(0, 2);
          await Promise.allSettled(fallbackCatalogs.map(async (catalog) => {
            for (const offset of [0, 20]) {
              const page = await window.widget.fetchStreamCatalog(
                catalog.id, catalog.type, offset, ''
              );
              const pageRows = page && page.ok && Array.isArray(page.items) ? page.items : [];
              addMatches(catalog, pageRows);
              if (pageRows.some(isNflRedZoneEntry) || pageRows.length < 20) break;
            }
          }));
        }

        searchResults.forEach((result, index) => {
          if (result.status === 'rejected') {
            console.warn('[NFL RedZone] Search failed for ' + scanCatalogs[index].name, result.reason);
          }
        });

        // RedZone can be listed by several addon catalogs (American Football,
        // 24/7 channels, and Live Now). Keep one visible tile and retain the
        // other catalog matches as fallbacks if the preferred source has no
        // playable streams.
        const redZoneMatches = [...matches.values()].sort((a, b) =>
          (Number(a.catalogPriority) || 0) - (Number(b.catalogPriority) || 0)
        );
        if (redZoneMatches.length) {
          const [primary, ...alternates] = redZoneMatches;
          primary.alternateEntries = alternates;
          cache.entries = [primary];
        } else {
          cache.entries = [];
        }
        cache.loadedAt = Date.now();
        cache.message = cache.entries.length
          ? 'NFL RedZone found in your addon. Find streams to load the available feeds.'
          : 'NFL RedZone was not found in the American Football, Live Now, or 24/7 channel catalogs.';
      } catch (error) {
        cache.message = String(error && error.message || error || 'Could not locate NFL RedZone.');
        cache.entries = [];
        cache.loadedAt = Date.now();
      } finally {
        cache.loading = false;
        cache.promise = null;
        renderNflRedZonePanel();
        renderList();
      }
      return cache.entries;
    })();
    return cache.promise;
  }

  function renderList() {
    if (els.nflRedZonePanel) els.nflRedZonePanel.hidden = true;
    const showRedZone = state.homeView === 'scores' && state.tab === 'NFL';
    if (showRedZone) {
      if (!nflRedZoneState.loading &&
          (!nflRedZoneState.loadedAt || Date.now() - nflRedZoneState.loadedAt >= 5 * 60 * 1000)) {
        void loadNflRedZoneCatalog(false);
      }
    }
    // Formula 1 has its own dashboard panel and data pipeline. Never render
    // the last-selected NBA/NFL/Soccer score list underneath that view.
    if (state.homeView === 'motorsports') {
      if (els.list) els.list.replaceChildren();
      return;
    }
    const tabGames = gamesForTab();
    const pinnedKey = String(state.settings.pinnedGameKey || '');

    // A pinned game is rendered in the large featured slot above the grid,
    // so remove it from the compact cards to avoid showing it twice.
    const pinnedInCurrentTab = !!pinnedKey &&
      tabGames.some((game) => gameSettingsKey(game) === pinnedKey);

    const games = pinnedKey
      ? tabGames.filter((game) => gameSettingsKey(game) !== pinnedKey)
      : tabGames;

    const showTag = state.tab === 'LIVE' || state.tab === 'FAV';
    const nodes = [];

    if (state.tab === 'FAV') {
      renderFavoriteNextGames(nodes);
    }

    /*
     * IMPORTANT:
     * Keep unfinished games together at the top.
     * Once a game becomes effectively "post"/finished, move it into
     * the finished section at the bottom of the Home schedule.
     *
     * effectiveGameState() is used instead of only game.state because
     * the app already has logic for recognizing games that are actually
     * finished even when ESPN has not immediately changed the raw state.
     */
    const unfinishedGames = games.filter(
      (game) => effectiveGameState(game) !== 'post'
    );

    const finishedGames = games.filter(
      (game) => effectiveGameState(game) === 'post'
    );

    const appendGameCards = (items) => {
      for (const game of items) {
        const key = game.league + ':' + game.id;

        let view = cards.get(key);

        if (!view) {
          view = buildCard();
          cards.set(key, view);
        }

        updateCard(view, game, showTag);
        nodes.push(view.root);
      }
    };

    const useCbbConferenceGroups = state.tab === 'CBB' && (
      ['conference', 'conference-ranked'].includes(state.cbbScheduleSort) ||
      String(state.cbbScheduleSort || '').startsWith('conference-filter:')
    );

    const appendCbbConferenceGroups = (items) => {
      const groups = new Map();
      for (const game of items) {
        const label = cbbGameConference(game);
        if (!groups.has(label)) groups.set(label, []);
        groups.get(label).push(game);
      }
      for (const [label, conferenceGames] of groups) {
        nodes.push(el('div', 'cbb-conference-heading',
          label + ' · ' + conferenceGames.length + (conferenceGames.length === 1 ? ' GAME' : ' GAMES')));
        appendGameCards(conferenceGames);
      }
    };

    /*
     * LIVE tab keeps its existing league grouping.
     * LIVE games cannot be finished, so no finished section is needed there.
     */
    if (state.tab === 'LIVE' && unfinishedGames.length) {
      const leagueOrder = [
        'NBA',
        'NFL',
        'MLB',
        'SOCCER',
        'UFC',
        'CBB',
        'CFB'
      ];

      for (const league of leagueOrder) {
        const leagueGames = unfinishedGames.filter(
          (game) => game.league === league
        );

        if (!leagueGames.length) continue;

        nodes.push(
          el(
            'div',
            'live-league-heading',
            `${league} · ${leagueGames.length} LIVE ${leagueGames.length === 1 ? 'GAME' : 'GAMES'}`
          )
        );

        appendGameCards(leagueGames);
      }
    } else {
      /*
       * HOME / normal tabs:
       * unfinished games first, finished games last.
       */
      if (useCbbConferenceGroups) appendCbbConferenceGroups(unfinishedGames);
      else appendGameCards(unfinishedGames);

      if (finishedGames.length) {
        nodes.push(
          el(
            'div',
            'finished-queue-heading',
            `FINISHED · ${finishedGames.length} ${finishedGames.length === 1 ? 'GAME' : 'GAMES'}`
          )
        );

        if (useCbbConferenceGroups) appendCbbConferenceGroups(finishedGames);
        else appendGameCards(finishedGames);
      }
    }

    if (!nodes.length && !pinnedInCurrentTab) {
      const [title, sub] = emptyMessage();
      const empty = el('div', 'empty');

      empty.append(el('strong', '', title));

      if (sub) {
        empty.append(document.createTextNode(sub));
      }
      const homeFailed = state.tab === 'LIVE' && getHomeFavoriteLeagues().some(league => state.data[league].error);
      const selectedFailed = state.tab !== 'LIVE' && state.tab !== 'FAV' && state.data[state.tab] && !!state.data[state.tab].error;
      if (homeFailed || selectedFailed) {
        const retry = el('button', 'empty-retry-btn', 'Retry loading scores');
        retry.type = 'button';
        retry.addEventListener('click', () => { void refresh(); });
        empty.append(retry);
      }

      nodes.push(empty);
    }

    if (showRedZone) nodes.unshift(...buildNflRedZoneTiles());
    els.list.replaceChildren(...nodes);

    const combined = allGamesCombined();
    const anyLive = combined.some((game) => game.state === 'in');

    els.liveDot.hidden = !anyLive;
    updateLiveFilterCounts();

    const favGamesCount = combined.filter(
      (game) => isGameFavorite(game, state.settings.favorites)
    ).length;

    els.favCountBadge.textContent = String(favGamesCount);
    els.favCountBadge.hidden = favGamesCount === 0;
  }
  function renderHeader() {
    const errs = SCORE_LEAGUES.filter((lg) => state.data[lg].error);
    const anyLive = allGamesCombined().some((g) => g.state === 'in');
    if (errs.length && state.fetchedAt) {
      els.updated.textContent = 'Offline · showing ' + formatClock(state.fetchedAt);
      els.updated.classList.add('error');
    } else if (errs.length) {
      els.updated.textContent = 'Can’t reach ESPN';
      els.updated.classList.add('error');
    } else if (state.fetchedAt) {
      els.updated.textContent = (anyLive ? 'LIVE · ' : 'Updated ') + formatClock(state.fetchedAt);
      els.updated.classList.remove('error');
    }
  }

  /* ---------------------------------------------------------------- */
  /* Game Drawer: Box Score, Shot Chart & Play-by-Play                 */
  /* ---------------------------------------------------------------- */
  // Watch Live is a launcher only: streams always play in their own
  // independent, resizable Electron window. The main widget never embeds
  // or restores a stream after the player window is closed.
  let watchResolvedStreams = [];
  // null/absent = not checked yet; true = playable provider source confirmed;
  // false = provider checked and returned no compatible playable source.
  const watchAvailabilityByGameKey = new Map();

  function setGameWatchAvailability(game, available) {
    const key = gameSettingsKey(game);
    if (!key) return;
    watchAvailabilityByGameKey.set(key, !!available);
    document.querySelectorAll('.game-watch-btn, .featured-watch').forEach((button) => {
      if (button.dataset.gameKey !== key) return;
      button.classList.toggle('stream-available', !!available);
      button.classList.toggle('stream-unavailable', !available);
      button.setAttribute('aria-label', available ? 'Playable stream source confirmed' : 'No playable stream source found');
      button.title = available ? 'Playable stream source confirmed' : 'No playable stream source currently available';
    });
  }

  const liveStreamCheckCache = new Map();
  let liveStreamCheckQueueRunning = false;
  let liveStreamProviderRetryAt = 0;

  function liveStreamCheckPayload(game) {
    return {
      id: String(game.id || ''),
      league: game.league,
      name: game.name || game.eventName || '',
      date: game.date || null,
      state: game.state,
      away: {
        abbr: game.away?.abbr,
        name: game.away?.name,
        fullName: game.away?.fullName
      },
      home: {
        abbr: game.home?.abbr,
        name: game.home?.name,
        fullName: game.home?.fullName
      }
    };
  }

  function liveStreamCheckDelay(ms) {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
  }

  async function checkLiveGameStreamAvailability(game) {
    const key = gameSettingsKey(game);
    if (!key || !window.widget || typeof window.widget.resolveLiveStream !== 'function') return 'unknown';
    const now = Date.now();
    const cached = liveStreamCheckCache.get(key);
    const inFlight = cached && cached.promise;
    if (inFlight) return inFlight;

    const cacheTtl = cached && cached.available === true
      ? 90000
      : cached && cached.available === false
        ? 180000
        : 45000;
    if (cached && now - cached.checkedAt < cacheTtl) {
      if (typeof cached.available === 'boolean') {
        setGameWatchAvailability(game, cached.available);
        return cached.available ? 'available' : 'unavailable';
      }
      return 'unknown';
    }

    const promise = (async () => {
      try {
        const result = await window.widget.resolveLiveStream(liveStreamCheckPayload(game));
        if (result && result.ok && Array.isArray(result.streams) && result.streams.length > 0) {
          liveStreamCheckCache.set(key, { available: true, checkedAt: Date.now() });
          setGameWatchAvailability(game, true);
          return 'available';
        }
        if (result && result.reason === 'RATE_LIMITED') {
          liveStreamProviderRetryAt = Math.max(
            Date.now() + 60000,
            Number(result.retryAt || result.retryAfter || 0)
          );
          return 'rate-limited';
        }
        if (result && ['NO_EVENT_MATCH', 'NO_HLS_STREAM', 'NO_STREAMS', 'GAME_FINISHED'].includes(result.reason)) {
          liveStreamCheckCache.set(key, { available: false, checkedAt: Date.now() });
          setGameWatchAvailability(game, false);
          return 'unavailable';
        }
        // Network, configuration, and provider errors are unknown—not proof
        // that the event has no stream. Leave the button neutral.
        return 'unknown';
      } catch (error) {
        console.warn('Automatic stream availability check failed:', error);
        return 'unknown';
      } finally {
        const current = liveStreamCheckCache.get(key);
        if (current && current.promise === promise) {
          liveStreamCheckCache.set(key, {
            available: current.available,
            checkedAt: Date.now()
          });
        }
      }
    })();

    liveStreamCheckCache.set(key, {
      available: cached ? cached.available : null,
      checkedAt: cached ? cached.checkedAt : 0,
      promise
    });
    return promise;
  }

  async function checkVisibleLiveGameStreams() {
    if (liveStreamCheckQueueRunning || Date.now() < liveStreamProviderRetryAt) return;
    if (!window.widget || typeof window.widget.resolveLiveStream !== 'function') return;
    liveStreamCheckQueueRunning = true;
    try {
      const unique = new Map();
      for (const game of allGamesCombined()) {
        if (!game || game.state !== 'in' || game.league === 'F1') continue;
        const key = gameSettingsKey(game);
        if (key) unique.set(key, game);
      }

      // Prioritize games whose cards are currently on screen so the user sees
      // the most useful WATCH results first, then check the remaining live slate.
      const visibleKeys = new Set();
      document.querySelectorAll('.game-watch-btn[data-game-key], .featured-watch[data-game-key]').forEach((button) => {
        const rect = button.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0 &&
            rect.bottom > 0 && rect.top < window.innerHeight) {
          visibleKeys.add(button.dataset.gameKey);
        }
      });
      const games = [...unique.values()].sort((a, b) => {
        const aVisible = visibleKeys.has(gameSettingsKey(a));
        const bVisible = visibleKeys.has(gameSettingsKey(b));
        return Number(bVisible) - Number(aVisible);
      });

      // Two concurrent lookups are enough to overlap network latency while
      // keeping pressure on the shared addon quota conservative. The resolver
      // already deduplicates/cache-shares catalog requests across these games.
      const CONCURRENCY = 2;
      let nextIndex = 0;
      let stoppedForRateLimit = false;
      const worker = async () => {
        while (nextIndex < games.length && !stoppedForRateLimit &&
               Date.now() >= liveStreamProviderRetryAt) {
          const game = games[nextIndex++];
          const result = await checkLiveGameStreamAvailability(game);
          if (result === 'rate-limited') {
            stoppedForRateLimit = true;
            break;
          }
        }
      };
      await Promise.all(
        Array.from({ length: Math.min(CONCURRENCY, games.length) }, () => worker())
      );
    } finally {
      liveStreamCheckQueueRunning = false;
    }
  }

  function applyGameWatchAvailability(button, game) {
    const key = gameSettingsKey(game);
    button.dataset.gameKey = key;
    const known = watchAvailabilityByGameKey.get(key);
    button.classList.toggle('stream-available', known === true);
    button.classList.toggle('stream-unavailable', known === false);
    if (known === true) button.title = 'Playable stream source confirmed';
    else if (known === false) button.title = 'No playable stream source currently available';
    else button.title = 'Check available stream sources';
  }

  let watchSelectedEventTitle = '';

  function setWatchStatus(message, provider = 'Sports Streams') {
    if (els.watchStatus) els.watchStatus.textContent = message;
    if (els.watchProvider) els.watchProvider.textContent = provider;
  }

  function stopWatchPlayback() {
    // Compatibility no-op: playback lives only in the separate player window.
  }

  let watchRequestId = 0;
  /* GLASS_SCORES_RENDERER_QUALITY_ORDER_V4 */
  function streamQualityRank(stream) {
    const rankValues = (values) => {
      let rank = 0;
      for (const value of values) {
        const text = String(value == null ? '' : value).toLowerCase();
        const dimensions = text.match(/(\d{3,4})\s*[x×]\s*(\d{3,4})/i);
        if (dimensions) rank = Math.max(rank, Number(dimensions[2]));
        const matches = text.match(/\b(2160|1440|1080|960|900|864|720|576|540|480|360|240)p?\b/g) || [];
        for (const match of matches) rank = Math.max(rank, parseInt(match, 10));
        if (/\b(4k|uhd)\b/i.test(text)) rank = Math.max(rank, 2160);
      }
      return rank;
    };

    // Trust the resolver's normalized resolution before names or channel branding.
    const declaredResolution = rankValues([stream && stream.resolution]);
    if (declaredResolution) return declaredResolution;

    const structuredMetadata = rankValues([
      stream && stream.quality,
      stream && stream.videoQuality,
      stream && stream.video_resolution,
      stream && stream.height,
      stream && stream.videoHeight,
      stream && stream.width && (stream.height || stream.videoHeight)
        ? String(stream.width) + 'x' + String(stream.height || stream.videoHeight)
        : ''
    ]);
    if (structuredMetadata) return structuredMetadata;

    return rankValues([stream && stream.name, stream && stream.title, stream && stream.description]);
  }

  function sortStreamsByQualityInPlace(streamList) {
    if (!Array.isArray(streamList)) return streamList;
    const sorted = streamList
      .map((stream, index) => ({ stream, index, rank: streamQualityRank(stream) }))
      .sort((a, b) => (b.rank - a.rank) || (a.index - b.index));
    for (let i = 0; i < sorted.length; i++) streamList[i] = sorted[i].stream;
    return streamList;
  }
  /* END GLASS_SCORES_RENDERER_QUALITY_ORDER_V4 */
  function setWatchSourceOptions(streams) {
    sortStreamsByQualityInPlace(streams);
    const select = els.watchSourceSelect;
    if (!select) return;
    select.replaceChildren();
    streams.forEach((stream, index) => {
      const option = document.createElement('option');
      option.value = String(index);
      const hasResolution = !!stream.resolution && stream.resolution !== 'Unknown';
      const resolution = hasResolution ? stream.resolution : '';
      const name = stream.name || `Stream ${index + 1}`;
      const premium = stream.premium === true || /premium/i.test(name + ' ' + (stream.description || ''));
      option.textContent = premium
        ? `PREMIUM · ${[resolution, name].filter(Boolean).join(' · ')}`
        : [resolution || 'Unknown', name].join(' · ');
      option.title = [stream.description, stream.type ? 'Type: ' + stream.type.toUpperCase() : '', premium ? 'Premium source' : '']
        .filter(Boolean).join(' · ');
      select.appendChild(option);
    });
    select.disabled = streams.length === 0;
    if (els.watchSourceResolution) {
      const first = streams[0];
      const firstPremium = !!(first && (first.premium === true || /premium/i.test((first.name || '') + ' ' + (first.description || ''))));
      const firstResolution = first && first.resolution && first.resolution !== 'Unknown'
        ? first.resolution
        : (firstPremium ? 'PREMIUM' : 'Unknown');
      els.watchSourceResolution.textContent = streams.length ? firstResolution : '—';
    }
    if (!streams.length) {
      const option = document.createElement('option');
      option.value = '';
      option.textContent = 'No HLS sources found';
      select.appendChild(option);
      select.disabled = true;
    }
  }

  function stopWatchPlayback() {
    // Kept as a compatibility no-op for the existing drawer lifecycle.
    // There is deliberately no embedded video player anymore.
  }

  async function openWatchForGame(game) {
    if (window.scoresAnalytics) window.scoresAnalytics.track('stream_open', { sport: String(game && game.league || 'unknown').toLowerCase() });
    state.activeGame = game;
    openStatsDrawer(game);
    setDetailView('watch');
    await loadWatchLive();
  }

  function ensureLiveCatalogPlayButton() {
    // The primary Play control now lives in the center of the watch stage.
    // Reuse it for catalog test events rather than adding a second button.
    if (!els.watchPlayBtn) return null;
    els.watchPlayBtn.disabled = watchResolvedStreams.length === 0;
    return els.watchPlayBtn;
  }
  function clearLiveCatalogEvents() {
    const stage = document.querySelector('.watch-stage');
    if (!stage) return;

    stage.classList.remove('live-catalog-mode');

    const panel = stage.querySelector('.live-catalog-events');
    if (panel) panel.remove();

    const icon = stage.querySelector('.watch-launcher-icon');
    const title = stage.querySelector('.watch-launcher-title');
    const launcher = stage.querySelector('.watch-launcher');

    if (launcher) launcher.hidden = false;
    if (icon) icon.hidden = false;
    if (title) title.hidden = false;
    const sourceRow = document.querySelector('.watch-source-row');
    const catalogPlayButton = document.getElementById('watchCatalogPlayBtn');
    if (catalogPlayButton) catalogPlayButton.remove();
    if (sourceRow) {
      sourceRow.style.display = "";
      sourceRow.style.alignItems = "";
      sourceRow.style.gap = "";
      sourceRow.style.minWidth = "";
      const sourceSelect = sourceRow.querySelector('#watchSourceSelect');
      if (sourceSelect) {
        sourceSelect.style.flex = "";
        sourceSelect.style.minWidth = "";
      }
    }
  }

  function renderLiveCatalogEvents(events) {
    const stage = document.querySelector('.watch-stage');
    if (!stage) return;

    stage.classList.add('live-catalog-mode');

    const icon = stage.querySelector('.watch-launcher-icon');
    const title = stage.querySelector('.watch-launcher-title');
    const launcher = stage.querySelector('.watch-launcher');

    if (launcher) launcher.hidden = true;
    if (icon) icon.hidden = true;
    if (title) title.hidden = true;
    ensureLiveCatalogPlayButton();

    let panel = stage.querySelector('.live-catalog-events');

    if (!panel) {
      panel = el('div', 'live-catalog-events');
      panel.id = 'liveCatalogEvents';
      stage.appendChild(panel);
    }

    panel.replaceChildren();

    panel.appendChild(
      el('div', 'live-catalog-list-heading',
        `${events.length} LIVE CATALOG EVENTS · SELECT AN EVENT TO INSPECT`)
    );

    if (!events.length) {
      panel.appendChild(
        el('div', 'live-catalog-empty', 'No events were returned by the live catalog.')
      );
      return;
    }

    events.forEach((event, index) => {
      const title = String(event.title || event.name || `Live event ${index + 1}`);
      const streams = Array.isArray(event.streams) ? event.streams : [];
      const sourceCount = event.streamCount;
      const hlsCount = Number(event.hlsCount) || streams.length;

      let detail;

      if (event.error) {
        detail = 'Source lookup failed';
      } else if (hlsCount > 0) {
        detail = `${sourceCount ?? hlsCount} provider source(s) · ${hlsCount} accepted direct sources`;
      } else if (sourceCount > 0) {
        detail = `${sourceCount} provider source(s) · No compatible HLS`;
      } else if (sourceCount === 0) {
        detail = 'No stream sources returned';
      } else {
        detail = 'Stream sources unavailable';
      }

      const row = el('button', 'live-catalog-event');
      row.type = 'button';
      row.title = event.description || title;

      const number = el('span', 'live-catalog-event-number', String(index + 1));
      const copy = el('span', 'live-catalog-event-copy');

      copy.append(
        el('strong', 'live-catalog-event-title', title),
        el('span', 'live-catalog-event-meta', detail)
      );

      const status = el(
        'span',
        'live-catalog-event-status' + (hlsCount > 0 ? ' has-streams' : ''),
        hlsCount > 0 ? `${hlsCount} HLS` : 'VIEW'
      );

      row.append(number, copy, status);

      row.addEventListener('click', () => {
        document.querySelectorAll('.live-catalog-event.selected')
          .forEach((item) => item.classList.remove('selected'));

        row.classList.add('selected');

        watchSelectedEventTitle = title;
        watchResolvedStreams = streams;
        const catalogPlayButton = document.getElementById('watchCatalogPlayBtn');
        if (catalogPlayButton) catalogPlayButton.disabled = watchResolvedStreams.length === 0;
        setWatchSourceOptions(watchResolvedStreams);

        if (els.watchPlayBtn) {
          els.watchPlayBtn.disabled = watchResolvedStreams.length === 0;
        }

        if (!watchResolvedStreams.length) {
          setWatchStatus(
            event.error ||
              (sourceCount > 0
                ? `${title}: ${sourceCount} provider source(s) were returned, but none is a playable direct HTTPS HLS source.`
                : `${title}: no stream sources were returned.`),
            'Sports Streams · No accepted direct sources'
          );
          return;
        }

        if (els.watchSourceSelect) els.watchSourceSelect.value = '0';

        setWatchStatus(
          `${title}: ${watchResolvedStreams.length} playable source(s) found. Press Play to open this event.`,
          'Sports Streams · Event selected'
        );
      });

      panel.appendChild(row);
    });
  }
  async function loadWatchLive(forceRefresh = false) {
    const game = state.activeGame;
    if (!game) return;

    watchResolvedStreams = [];
    watchSelectedEventTitle = '';
    setWatchSourceOptions([]);

    if (els.watchPlayBtn) els.watchPlayBtn.disabled = true;

    const requestId = ++watchRequestId;
    const isCatalogTest = game.testCatalog === true;

    if (!isCatalogTest) clearLiveCatalogEvents();

    const isRecap = isGameActuallyFinished(game);
    const launcherTitle = document.querySelector('.watch-launcher-title');
    if (launcherTitle) {
      launcherTitle.textContent = isRecap
        ? 'Game recap · opens in the cinema player'
        : 'Live stream · opens in the cinema player';
    }
    setWatchStatus(
      forceRefresh
        ? 'Refreshing the addon catalog and searching for new stream sources…'
        : isCatalogTest
          ? 'Scanning the provider live catalog and checking every event…'
          : isRecap
            ? 'Searching the Premium Recaps catalog for this completed game…'
            : 'Checking Sports Streams for this matchup…',
      isCatalogTest
        ? 'Sports Streams · Live Catalog Test'
        : isRecap
          ? 'Sports Streams Premium · Recap lookup'
          : 'Sports Streams · Connecting'
    );

    const resolver = isRecap
      ? window.widget && window.widget.resolveGameRecap
      : window.widget && window.widget.resolveLiveStream;
    if (typeof resolver !== 'function') {
      setWatchStatus(
        isRecap
          ? 'The Premium Recaps resolver is unavailable. Refresh the app after the update deploys.'
          : 'The Sports Streams resolver is unavailable. Restart the app after installing this update.'
      );
      return;
    }

    let result;

    try {
      result = await resolver({
        id: String(game.id || ''),
        testCatalog: isCatalogTest,
        league: game.league,
        name: game.name || game.eventName || '',
        date: game.date || null,
        state: isRecap ? 'post' : game.state,
        away: {
          abbr: game.away?.abbr,
          name: game.away?.name,
          fullName: game.away?.fullName
        },
        home: {
          abbr: game.home?.abbr,
          name: game.home?.name,
          fullName: game.home?.fullName
        }
      }, { forceRefresh: forceRefresh === true });
    } catch (error) {
      if (requestId !== watchRequestId) return;
      setWatchStatus(`Could not contact Sports Streams: ${error.message || error}`);
      return;
    }

    if (requestId !== watchRequestId || state.detailView !== 'watch') return;

    if (result && result.testMode === true) {
      const events = Array.isArray(result.liveEvents) ? result.liveEvents : [];

      renderLiveCatalogEvents(events);

      const scanMessage = result.rateLimited
        ? `Provider rate limit reached. The scan stopped early after finding ${events.length} event(s). ${result.message || ''}`.trim()
        : (events.length
            ? `Found ${events.length} live catalog event(s). All are displayed below. Select one to inspect its sources.`
            : (result.message || 'No events were returned by the Sports Streams live catalog.'));

      setWatchStatus(
        scanMessage,
        result.rateLimited
          ? 'Sports Streams · Rate limited'
          : 'Sports Streams · Live Catalog Test'
      );

      return;
    }

    if (!result || !result.ok || !Array.isArray(result.streams) || !result.streams.length) {
      let message = (result && result.message) ||
        (isRecap
          ? 'Sports Streams Premium has no recap source for this game.'
          : 'Sports Streams has no compatible stream source for this game.');

      if (result && result.configPath &&
          ['ADDON_REQUEST_FAILED', 'CATALOG_MISSING', 'ADDON_UNSUPPORTED'].includes(result.reason)) {
        message += `\n\nAddon configuration file:\n${result.configPath}`;
      }

      if (result && result.reason === 'RATE_LIMITED') {
        setWatchStatus(
          message,
          'Sports Streams · Rate limited'
        );
      } else {
        if (!isRecap) setGameWatchAvailability(game, false);
        setWatchStatus(
          message,
          isRecap ? 'Sports Streams Premium · Recap unavailable' : 'Sports Streams · No source'
        );
      }
      return;
    }

    watchResolvedStreams = result.streams;
    setGameWatchAvailability(game, watchResolvedStreams.length > 0);
    setWatchSourceOptions(watchResolvedStreams);

    if (els.watchSourceSelect) els.watchSourceSelect.value = '0';

    if (els.watchSourceResolution) {
      els.watchSourceResolution.textContent =
        watchResolvedStreams[0]?.resolution || 'Unknown';
    }

    if (els.watchPlayBtn) els.watchPlayBtn.disabled = false;

    const premiumCount = watchResolvedStreams.filter((stream) =>
      stream && (stream.premium === true || /premium/i.test((stream.name || '') + ' ' + (stream.description || '')))
    ).length;
    setWatchStatus(
      isRecap
        ? 'Premium recap ready. Press Play to watch the completed game, or choose another source.'
        : premiumCount
          ? `Found ${premiumCount} Premium source${premiumCount === 1 ? '' : 's'}, including any available CDN backup. Press Play or choose a source.`
          : 'Press Play to open the selected source, or choose another source.',
      isRecap
        ? 'Sports Streams Premium · Recap ready'
        : premiumCount
          ? `Sports Streams · Ready · ${premiumCount} Premium`
          : 'Sports Streams · Ready'
    );
  }
function buildMultiViewGamesSnapshot() {
    return allGamesCombined()
      .filter((game) => game && game.id && game.away && game.home &&
        ['NBA', 'NFL', 'CBB', 'CFB', 'MLB', 'SOCCER', 'UFC'].includes(String(game.league || '').toUpperCase()) &&
        !isGameActuallyFinished(game))
      .map((game) => ({
        id: String(game.id), league: String(game.league || '').toUpperCase(),
        date: game.date || game.startTime || game.startDate || null,
        state: String(game.state || '').toLowerCase(),
        name: game.name || game.eventName || '', eventName: game.eventName || '',
        statusName: game.statusName || '', shortDetail: game.shortDetail || '',
        away: {
          id: game.away.id || null, abbr: game.away.abbr || game.away.abbreviation || '',
          name: game.away.name || game.away.shortName || '',
          fullName: game.away.fullName || game.away.displayName || game.away.name || '',
          logo: game.away.logo || '',
          score: game.away.score ?? null, record: game.away.record || '',
          rank: game.away.rank ?? null, ranking: game.away.ranking ?? null,
          nationalRank: game.away.nationalRank ?? null, apRank: game.away.apRank ?? null, pollRank: game.away.pollRank ?? null,
          playoffSeed: game.away.playoffSeed ?? null, postseasonSeed: game.away.postseasonSeed ?? null,
          tournamentSeed: game.away.tournamentSeed ?? null, seed: game.away.seed ?? null,
        },
        home: {
          id: game.home.id || null, abbr: game.home.abbr || game.home.abbreviation || '',
          name: game.home.name || game.home.shortName || '',
          fullName: game.home.fullName || game.home.displayName || game.home.name || '',
          logo: game.home.logo || '',
          score: game.home.score ?? null, record: game.home.record || '',
          rank: game.home.rank ?? null, ranking: game.home.ranking ?? null,
          nationalRank: game.home.nationalRank ?? null, apRank: game.home.apRank ?? null, pollRank: game.home.pollRank ?? null,
          playoffSeed: game.home.playoffSeed ?? null, postseasonSeed: game.home.postseasonSeed ?? null,
          tournamentSeed: game.home.tournamentSeed ?? null, seed: game.home.seed ?? null,
        }
      }))
      .sort((a, b) => (a.state === 'in' ? 0 : 1) - (b.state === 'in' ? 0 : 1) ||
        String(a.date || '').localeCompare(String(b.date || '')))
      .slice(0, 240);
  }

  async function openWatchPlayerWindow() {
    if (!state.activeGame || !watchResolvedStreams.length) {
      setWatchStatus('Choose a game and wait for a compatible stream source before pressing Play.');
      return;
    }

    if (!window.widget || typeof window.widget.openStreamWindow !== 'function') {
      setWatchStatus('The separate stream player is unavailable. Restart Glass Scores after installing this update.');
      return;
    }

    sortStreamsByQualityInPlace(watchResolvedStreams);
    const selected = els.watchSourceSelect ? Number(els.watchSourceSelect.value) : 0;
    const selectedIndex = Number.isInteger(selected) && selected >= 0 && selected < watchResolvedStreams.length
      ? selected : 0;
    const game = state.activeGame;
    const selectedSourceForTitle = watchResolvedStreams[selectedIndex];
    const recapMode = isGameActuallyFinished(game);
    const gameTitle = game.testCatalog === true
      ? (watchSelectedEventTitle || selectedSourceForTitle?.eventTitle || 'Sports Streams Live Catalog Test')
      : `${game.away?.abbr || game.away?.name || 'Away'} vs ${game.home?.abbr || game.home?.name || 'Home'} · ${game.league || ''}${recapMode ? ' · Recap' : ''}`;
    if (els.watchPlayBtn) els.watchPlayBtn.disabled = true;
    try {
      const result = await window.widget.openStreamWindow({
        title: gameTitle,
        gameId: String(game.id || ''),
        league: game.league,
        streams: watchResolvedStreams,
        selectedIndex,
        multiViewGames: buildMultiViewGamesSnapshot(),
        multiViewGame: game && game.id && game.away && game.home && ['NBA', 'NFL', 'CBB', 'CFB', 'MLB', 'SOCCER', 'UFC'].includes(String(game.league || '').toUpperCase())
          ? {
              id: String(game.id),
              league: String(game.league || '').toUpperCase(),
              date: game.date || game.startTime || game.startDate || null,
              state: String(game.state || '').toLowerCase(),
              name: game.name || game.eventName || '',
              eventName: game.eventName || '',
              statusName: game.statusName || '',
              shortDetail: game.shortDetail || '',
              away: {
                id: game.away.id || null,
                abbr: game.away.abbr || game.away.abbreviation || '',
                name: game.away.name || game.away.shortName || '',
                fullName: game.away.fullName || game.away.displayName || game.away.name || '',
                logo: game.away.logo || '',
          score: game.away.score ?? null, record: game.away.record || '',
          rank: game.away.rank ?? null, ranking: game.away.ranking ?? null,
          nationalRank: game.away.nationalRank ?? null, apRank: game.away.apRank ?? null, pollRank: game.away.pollRank ?? null,
          playoffSeed: game.away.playoffSeed ?? null, postseasonSeed: game.away.postseasonSeed ?? null,
          tournamentSeed: game.away.tournamentSeed ?? null, seed: game.away.seed ?? null,
              },
              home: {
                id: game.home.id || null,
                abbr: game.home.abbr || game.home.abbreviation || '',
                name: game.home.name || game.home.shortName || '',
                fullName: game.home.fullName || game.home.displayName || game.home.name || '',
                logo: game.home.logo || '',
          score: game.home.score ?? null, record: game.home.record || '',
          rank: game.home.rank ?? null, ranking: game.home.ranking ?? null,
          nationalRank: game.home.nationalRank ?? null, apRank: game.home.apRank ?? null, pollRank: game.home.pollRank ?? null,
          playoffSeed: game.home.playoffSeed ?? null, postseasonSeed: game.home.postseasonSeed ?? null,
          tournamentSeed: game.home.tournamentSeed ?? null, seed: game.home.seed ?? null,
              }
            }
          : null
      });

      if (!result || !result.ok) {
        throw new Error((result && result.message) || 'Could not open the stream player window.');
      }

      const source = watchResolvedStreams[selectedIndex];
      setWatchStatus(
        `Opened ${source?.resolution || 'Unknown'} stream in a separate resizable window. You can move, resize, minimize, maximize, or close it independently.`,
        source?.name ? `Sports Streams · ${source.name}` : 'Sports Streams · Separate window'
      );
    } catch (error) {
      setWatchStatus(`Could not open the separate player: ${error.message || error}`);
    } finally {
      if (els.watchPlayBtn) els.watchPlayBtn.disabled = watchResolvedStreams.length === 0;
    }
  }

  function setDetailView(view) {
    state.detailView = ['pbp', 'shots', 'watch', 'prob', 'soccer-stats', 'soccer-lineups', 'soccer-timeline', 'soccer-players'].includes(view) ? view : 'box';
    els.statsDrawer.dataset.view = state.detailView;
    els.detailTabs.forEach((btn) => {
      const active = btn.dataset.view === state.detailView;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    if (state.detailView !== 'watch') stopWatchPlayback();
  }

  function closeTeamCenter() {
    const overlay = document.getElementById('teamCenter');
    if (overlay) overlay.remove();
    state.teamCenter = null;
    document.body.classList.remove('team-center-open');
    syncSearchBarVisibility();
  }

  function teamCenterOverlay() {
    let overlay = document.getElementById('teamCenter');
    if (overlay) return overlay;
    overlay = el('aside', 'overlay no-drag team-center-overlay');
    overlay.id = 'teamCenter';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.hidden = true;
    document.body.append(overlay);
    return overlay;
  }

  function formatTeamCenterDate(value) {
    if (!value) return 'Date TBD';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return 'Date TBD';
    return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  }

  function newsItemsFromEspn(raw) {
    const articles = Array.isArray(raw?.articles) ? raw.articles : Array.isArray(raw?.news) ? raw.news : [];
    return articles.slice(0, 10).map((a) => ({
      headline: a.headline || a.title || a.description || 'Team news',
      description: a.description || a.published || '',
      published: a.published || a.publishedAt || a.date || '',
      link: a.links?.web?.href || a.links?.mobile?.href || a.link || ''
    })).filter((a) => a.headline);
  }

  function cleanInjuryString(val) {
    if (!val) return '';
    if (typeof val === 'string') return val.trim();
    if (typeof val === 'number') return String(val);
    if (typeof val === 'object') {
      const candidate =
        val.detail ||
        val.description ||
        val.type ||
        val.side ||
        val.location ||
        val.name ||
        val.shortComment ||
        val.longComment ||
        val.status ||
        val.text ||
        '';
      return typeof candidate === 'string' ? candidate.trim() : '';
    }
    return '';
  }

  function formatInjuryItem(item) {
    const athlete = item.athlete || item.player || item;
    const injury = (item.injury && typeof item.injury === 'object') ? item.injury : {};
    const detailsObj =
      (item.details && typeof item.details === 'object') ? item.details :
      (injury.details && typeof injury.details === 'object') ? injury.details : {};
    const typeObj = injury.type || item.type || detailsObj.type || {};

    const rawStatus =
      cleanInjuryString(item.status) ||
      cleanInjuryString(item.displayStatus) ||
      cleanInjuryString(item.injuryStatus) ||
      cleanInjuryString(injury.status) ||
      cleanInjuryString(typeObj.description || typeObj.name || typeObj.abbreviation || typeObj) ||
      'Day-To-Day';

    const commentText =
      cleanInjuryString(item.shortComment) ||
      cleanInjuryString(item.longComment) ||
      cleanInjuryString(item.description) ||
      cleanInjuryString(item.detail) ||
      (typeof item.details === 'string' ? item.details.trim() : '') ||
      cleanInjuryString(item.note) ||
      cleanInjuryString(injury.description) ||
      cleanInjuryString(injury.detail) ||
      '';

    const specificType =
      cleanInjuryString(detailsObj.detail) ||
      cleanInjuryString(detailsObj.type) ||
      (typeof typeObj === 'string' ? typeObj.trim() : cleanInjuryString(typeObj.description || typeObj.name)) ||
      '';

    const sideText = cleanInjuryString(detailsObj.side || item.side || injury.side);
    const locationText = cleanInjuryString(item.location || injury.location || detailsObj.location);
    const bodyPart = [sideText, locationText].filter(Boolean).join(' ');

    const returnDate =
      cleanInjuryString(item.returnDate) ||
      cleanInjuryString(injury.returnDate) ||
      cleanInjuryString(detailsObj.returnDate);

    const pieces = [];
    const addPiece = (text) => {
      const clean = String(text || '').trim();
      if (!clean || clean === '[object Object]') return;
      if (clean.toLowerCase() === rawStatus.toLowerCase()) return;
      if (!pieces.some((existing) => existing.toLowerCase() === clean.toLowerCase())) {
        pieces.push(clean);
      }
    };

    if (specificType) addPiece(specificType);
    if (bodyPart) addPiece(bodyPart);
    if (!pieces.length && commentText) addPiece(commentText);
    else if (commentText && commentText.length <= 70) addPiece(commentText);

    if (returnDate) {
      const formattedReturn = formatTeamCenterDate(returnDate);
      if (formattedReturn && formattedReturn !== 'Date TBD') {
        addPiece(`Est. return: ${formattedReturn}`);
      }
    }

    const posObj = athlete?.position || item.position;
    const posStr = typeof posObj === 'string'
      ? posObj
      : cleanInjuryString(posObj?.abbreviation || posObj?.name || posObj?.displayName);

    return {
      id: String(athlete?.id || ''),
      name: cleanInjuryString(athlete?.displayName || athlete?.shortName || item.name) || 'Player',
      position: posStr,
      jersey: cleanInjuryString(athlete?.jersey || item.jersey),
      headshot: athlete?.headshot?.href || (typeof athlete?.headshot === 'string' ? athlete.headshot : '') || '',
      status: String(rawStatus).replace(/_/g, ' '),
      detail: pieces.join(' · ')
    };
  }

  function injuryItemsFromEspn(raw) {
    const groups = [];
    if (Array.isArray(raw?.injuries)) groups.push(...raw.injuries);
    if (Array.isArray(raw?.athletes)) groups.push(...raw.athletes);
    if (Array.isArray(raw?.items)) groups.push(...raw.items);

    const flattened = [];
    for (const group of groups) {
      const nested = Array.isArray(group?.injuries) ? group.injuries : null;
      if (nested) {
        for (const item of nested) flattened.push({ ...item, team: item.team || group.team });
      } else {
        flattened.push(group);
      }
    }

    return flattened.map(formatInjuryItem).filter((x) => x.name);
  }


  function appendTeamRecordAndRoster(body, team, payload, createSection) {
    const league = String(team && team.league || '').toUpperCase();
    const isSoccer = league === 'SOCCER';
    const isBasketball = ['NBA', 'CBB'].includes(league);
    const isFootball = ['NFL', 'CFB'].includes(league);
    const isBaseball = league === 'MLB';
    const recordSection = createSection(isSoccer ? 'TEAM RECORD' : 'SEASON RECORD');
    const record = payload && payload.teamRecord;

    if (record && record.display) {
      const recordGrid = el('div', 'team-center-record-grid');
      const recordItems = [
        { label: isSoccer ? 'LEAGUE RECORD' : 'RECORD', value: record.display, emphasis: true },
        { label: isSoccer ? 'PLAYED' : 'GAMES PLAYED', value: record.gamesPlayed },
        { label: 'WINS', value: record.wins }
      ];

      if (isSoccer || (!isBasketball && Number(record.ties) > 0)) {
        recordItems.push({ label: isSoccer ? 'DRAWS' : 'TIES', value: record.ties || 0 });
      }
      recordItems.push({ label: 'LOSSES', value: record.losses });

      if (record.rank !== null && record.rank !== undefined) {
        recordItems.push({ label: isSoccer ? 'POSITION' : 'RANK', value: '#' + record.rank });
      }

      if (isSoccer && record.points !== null && record.points !== undefined && String(record.points) !== '') {
        recordItems.push({ label: 'LEAGUE POINTS', value: record.points });
      }

      if (isBasketball || isFootball) {
        if (record.pointsFor !== null && record.pointsFor !== undefined && String(record.pointsFor) !== '') {
          recordItems.push({ label: 'POINTS FOR', value: record.pointsFor });
        }
        if (record.pointsAgainst !== null && record.pointsAgainst !== undefined && String(record.pointsAgainst) !== '') {
          recordItems.push({ label: 'POINTS AGAINST', value: record.pointsAgainst });
        }
        if (record.goalDifference !== null && record.goalDifference !== undefined && String(record.goalDifference) !== '') {
          recordItems.push({ label: 'POINT DIFF.', value: record.goalDifference });
        }
        if (record.gamesBehind !== null && record.gamesBehind !== undefined && String(record.gamesBehind) !== '') {
          recordItems.push({ label: 'GAMES BACK', value: record.gamesBehind });
        }
      } else if (isBaseball) {
        if (record.pointsFor !== null && record.pointsFor !== undefined && String(record.pointsFor) !== '') {
          recordItems.push({ label: 'RUNS FOR', value: record.pointsFor });
        }
        if (record.pointsAgainst !== null && record.pointsAgainst !== undefined && String(record.pointsAgainst) !== '') {
          recordItems.push({ label: 'RUNS AGAINST', value: record.pointsAgainst });
        }
        if (record.goalDifference !== null && record.goalDifference !== undefined && String(record.goalDifference) !== '') {
          recordItems.push({ label: 'RUN DIFF.', value: record.goalDifference });
        }
        if (record.gamesBehind !== null && record.gamesBehind !== undefined && String(record.gamesBehind) !== '') {
          recordItems.push({ label: 'GAMES BACK', value: record.gamesBehind });
        }
      } else if (isSoccer) {
        if (record.pointsFor !== null && record.pointsFor !== undefined && String(record.pointsFor) !== '') {
          recordItems.push({ label: 'GOALS FOR', value: record.pointsFor });
        }
        if (record.pointsAgainst !== null && record.pointsAgainst !== undefined && String(record.pointsAgainst) !== '') {
          recordItems.push({ label: 'GOALS AGAINST', value: record.pointsAgainst });
        }
        if (record.goalDifference !== null && record.goalDifference !== undefined && String(record.goalDifference) !== '') {
          recordItems.push({ label: 'GOAL DIFF.', value: record.goalDifference });
        }
      }

      if (record.streak) recordItems.push({ label: isSoccer ? 'FORM' : 'STREAK', value: record.streak });
      if (record.pct) recordItems.push({ label: 'WIN %', value: record.pct });

      for (const item of recordItems) {
        const card = el('div', 'team-center-record-card' + (item.emphasis ? ' featured' : ''));
        card.append(
          el('span', 'team-center-record-label', item.label),
          el('strong', 'team-center-record-value', String(item.value ?? '?'))
        );
        recordGrid.append(card);
      }

      recordSection.append(recordGrid);
      recordSection.append(el('div', 'team-center-data-source', record.source || 'ESPN'));
    } else {
      recordSection.append(el('div', 'empty', 'Current team record is not available from ESPN standings.'));
    }

    body.append(recordSection);

    const roster = Array.isArray(payload && payload.roster) ? payload.roster : [];
    const rosterSection = createSection('TEAM ROSTER (' + roster.length + ')');

    if (!roster.length) {
      rosterSection.append(el(
        'div',
        'empty',
        payload && payload.errors && payload.errors.roster
          ? 'ESPN could not load this team roster.'
          : 'No roster players were returned by ESPN.'
      ));
      body.append(rosterSection);
      return;
    }

    const rosterColumns = isBasketball ? [
      { label: 'GP', key: 'GP', aliases: ['GP', 'GAMESPLAYED', 'GAMES'] },
      { label: 'PTS', aliases: ['PTS', 'PPG', 'POINTSPERGAME', 'POINTS'] },
      { label: 'REB', aliases: ['REB', 'RPG', 'REBOUNDSPERGAME', 'REBOUNDS'] },
      { label: 'AST', aliases: ['AST', 'APG', 'ASSISTSPERGAME', 'ASSISTS'] },
      { label: 'FG%', aliases: ['FG%', 'FGPCT', 'FIELDGOALPCT', 'FIELDGOALPERCENTAGE'] },
      { label: '3P%', aliases: ['3P%', '3PT%', '3PCT', 'THREEPOINTPCT', 'THREEPOINTFIELDGOALPCT'] },
      { label: 'FT%', aliases: ['FT%', 'FTPCT', 'FREETHROWPCT', 'FREETHROWPERCENTAGE'] },
      { label: 'STL', aliases: ['STL', 'STEALS', 'STEALSPERGAME'] },
      { label: 'BLK', aliases: ['BLK', 'BLOCKS', 'BLOCKSPERGAME'] }
    ] : isFootball ? [
      { label: 'GP', key: 'GP', aliases: ['GP', 'GAMESPLAYED', 'GAMES'] },
      { label: 'PASS YDS', aliases: ['PASSYDS', 'PASSINGYARDS', 'PYDS'] },
      { label: 'PASS TD', aliases: ['PASSTD', 'PASSINGTOUCHDOWNS', 'PTD'] },
      { label: 'RUSH YDS', aliases: ['RUSHYDS', 'RUSHINGYARDS', 'RYDS'] },
      { label: 'RUSH TD', aliases: ['RUSHTD', 'RUSHINGTOUCHDOWNS', 'RTD'] },
      { label: 'REC YDS', aliases: ['RECYDS', 'RECEIVINGYARDS'] },
      { label: 'REC TD', aliases: ['RECTD', 'RECEIVINGTOUCHDOWNS'] },
      { label: 'TACKLES', aliases: ['TOT', 'TOTALTACKLES', 'TACKLES'] },
      { label: 'SACKS', aliases: ['SACK', 'SACKS'] },
      { label: 'INT', aliases: ['INT', 'INTERCEPTIONS'] }
    ] : isBaseball ? [
      { label: 'GP', key: 'GP', aliases: ['GP', 'GAMESPLAYED', 'GAMES'] },
      { label: 'AVG', aliases: ['AVG', 'BATTINGAVERAGE'] },
      { label: 'HR', aliases: ['HR', 'HOMERUNS'] },
      { label: 'RBI', aliases: ['RBI', 'RUNSBATTEDIN'] },
      { label: 'R', aliases: ['R', 'RUNS'] },
      { label: 'H', aliases: ['H', 'HITS'] },
      { label: 'SB', aliases: ['SB', 'STOLENBASES'] },
      { label: 'OPS', aliases: ['OPS', 'ONBASEPLUSSLUGGING'] }
    ] : [
      { label: 'APP', key: 'APP', aliases: ['APP', 'APPS', 'APPEARANCES', 'MATCHES', 'MATCHESPLAYED', 'GP'] },
      { label: 'G', aliases: ['G', 'GOALS', 'TOTALGOALS'] },
      { label: 'A', aliases: ['A', 'AST', 'ASSISTS', 'TOTALASSISTS'] },
      { label: 'MIN', aliases: ['MIN', 'MINUTES', 'MINUTESPLAYED'] }
    ];

    const seasonLabels = roster
      .map((player) => player.seasonStats && player.seasonStats.seasonLabel)
      .filter(Boolean);
    const seasonLabel = seasonLabels[0] || 'Current season';
    const rosterDescription = isBasketball
      ? 'Games / Points / Rebounds / Assists'
      : isFootball
        ? 'Games and key passing, rushing, receiving, and defensive stats'
        : isBaseball
          ? 'Games / Batting average / Home runs / RBI'
          : 'Appearances / Goals / Assists';

    rosterSection.append(el(
      'div',
      'team-center-roster-subtitle',
      seasonLabel + ' · ' + rosterDescription
    ));

    const wrap = el('div', 'team-center-roster-wrap');
    const table = el('table', 'team-center-roster-table');
    const thead = el('thead');
    const header = el('tr');
    header.append(el('th', '', 'PLAYER'), el('th', '', 'POSITION'));
    for (const column of rosterColumns) header.append(el('th', '', column.label));
    thead.append(header);
    table.append(thead);

    const tbody = el('tbody');
    for (const player of roster) {
      const row = el(
        'tr',
        player.id ? 'team-center-roster-row clickable-row' : 'team-center-roster-row'
      );
      const playerCell = el('td', 'team-center-roster-player');

      if (player.headshot) {
        const image = el('img', 'team-center-roster-headshot');
        image.src = player.headshot;
        image.alt = '';
        image.loading = 'lazy';
        image.referrerPolicy = 'strict-origin-when-cross-origin';
        image.addEventListener('error', () => image.remove(), { once: true });
        playerCell.append(image);
      }

      const playerCopy = el('span', 'team-center-roster-player-copy');
      const playerName = player.fullName || player.name || 'Player';
      const jersey = player.jersey ? ' #' + player.jersey : '';
      playerCopy.append(el('strong', '', playerName + jersey));
      const details = [player.experience, player.college].filter(Boolean).join(' | ');
      if (details) playerCopy.append(el('span', '', details));
      playerCell.append(playerCopy);
      row.append(playerCell, el('td', 'team-center-roster-position', player.position || '?'));

      for (const column of rosterColumns) {
        let value = typeof getRosterSeasonValue === 'function'
          ? getRosterSeasonValue(player, column.aliases)
          : '—';
        if ((value === '—' || value === '?') && column.key === 'GP') {
          const direct = player.gamesPlayed ?? player.gp ?? player.appearances;
          if (direct !== undefined && direct !== null && String(direct).trim()) value = String(direct);
        }
        row.append(el('td', 'team-center-roster-gp', value));
      }

      if (player.id) {
        row.title = 'View ' + playerName + ' player profile';
        row.addEventListener('click', () => openPlayerModal(team.league, player.id, playerName));
      }
      tbody.append(row);
    }

    table.append(tbody);
    wrap.append(table);
    rosterSection.append(wrap);
    body.append(rosterSection);
  }

  function renderTeamCenter(team, payload) {
    const overlay = teamCenterOverlay();
    overlay.replaceChildren();
    const header = el('div', 'overlay-header');
    const back = el('button', 'back-btn', '‹  Scores');
    back.type = 'button';
    back.onclick = closeTeamCenter;
    const title = el('span', 'overlay-title', `${team.name || team.abbr} · ${team.league}`);
    const spacer = el('span', 'header-spacer');
    header.append(back, title, spacer);
    overlay.append(header);

    const body = el('div', 'overlay-body team-center-body');
    const hero = el('section', 'team-center-hero');
    hero.append(createTeamLogoFrame(team, team.league, 'team-center-logo', 'team-center-logo-frame'));
    const heroCopy = el('div', 'team-center-hero-copy');
    heroCopy.append(el('strong', '', team.name || team.abbr), el('span', '', [team.competitionName || team.league, team.country, team.abbr].filter(Boolean).join(' · ')));
    const clubMeta = [team.location, team.founded ? 'Founded ' + team.founded : '', team.venue || team.stadium].filter(Boolean).join(' · ');
    if (clubMeta) heroCopy.append(el('small', 'team-center-club-meta', clubMeta));
    hero.append(heroCopy);
    body.append(hero);

    const schedule = Array.isArray(payload?.schedule) ? payload.schedule : [];
    const injuries = injuryItemsFromEspn(payload?.injuries);
    const news = newsItemsFromEspn(payload?.news);

    const section = (titleText) => {
      const s = el('section', 'team-center-section');
      s.append(el('div', 'stat-group-title', titleText));
      return s;
    };

    appendTeamRecordAndRoster(body, team, payload, section);

    if (team.country || team.competitionName || team.location || team.founded || team.venue || team.website) {
      const identitySection = section('CLUB INFORMATION');
      const facts = [
        ['COMPETITION', team.competitionName], ['COUNTRY', team.country], ['LOCATION', team.location],
        ['FOUNDED', team.founded], ['HOME GROUND', team.venue || team.stadium],
        ['CAPACITY', team.capacity || team.venueCapacity]
      ].filter((item) => item[1] !== undefined && item[1] !== null && String(item[1]).trim());
      const factsGrid = el('div', 'team-center-record-grid');
      for (const [label, value] of facts) {
        const card = el('div', 'team-center-record-card');
        card.append(el('span', 'team-center-record-label', label), el('strong', 'team-center-record-value', String(value)));
        factsGrid.append(card);
      }
      if (facts.length) identitySection.append(factsGrid);
      if (team.website && /^https:\/\//i.test(team.website)) {
        const website = el('button', 'team-center-news', 'OFFICIAL CLUB WEBSITE ↗');
        website.type = 'button'; website.onclick = () => window.widget.openExternal(team.website);
        identitySection.append(website);
      }
      body.append(identitySection);
    }

    const scheduleSection = section(team.league === 'SOCCER' ? 'GAMES' : 'SCHEDULE');
    if (!schedule.length) {
      scheduleSection.append(el('div', 'empty', 'No schedule available from ESPN.'));
    } else {
      const sorted = schedule.slice().sort((a,b) => {
        const aTime = new Date(a.date || 0).getTime();
        const bTime = new Date(b.date || 0).getTime();
        const now = Date.now();
        const ap = a.state === 'pre' ? 0 : a.state === 'in' ? 1 : 2;
        const bp = b.state === 'pre' ? 0 : b.state === 'in' ? 1 : 2;
        if (ap !== bp) return ap - bp;
        if (ap === 0) return aTime - bTime;
        return bTime - aTime;
      }).slice(0, 14);
      for (const game of sorted) {
        const isAway = game.away?.id === team.id;
        const opp = isAway ? game.home : game.away;
        const row = el('button', 'team-center-game');
        row.type = 'button';
        const result = game.state === 'pre' ? formatTeamCenterDate(game.date) : `${game.away?.score ?? 0} – ${game.home?.score ?? 0}`;
        const status = game.state === 'pre' ? (isAway ? '@ ' : 'vs ') + (opp?.abbr || opp?.name || 'Opponent') : `${game.statusName || 'Final'} · ${formatTeamCenterDate(game.date)}`;
        row.append(
          createTeamLogoFrame(opp || {}, game.league, 'team-center-opp-logo', 'team-center-opp-frame'),
          el('span', 'team-center-game-copy', `${formatTeamCenterDate(game.date)} · ${status}`),
          el('strong', 'team-center-game-result', result)
        );
        row.onclick = () => { closeTeamCenter(); openStatsDrawer(game); };
        scheduleSection.append(row);
      }
    }
    body.append(scheduleSection);

    const injurySection = section('INJURY REPORT');
    if (injuries.length) {
      for (const injury of injuries) {
        const row = el('div', 'team-center-injury');
        row.append(el('strong', '', injury.name), el('span', 'injury-status', injury.status));
        if (injury.detail) row.append(el('div', 'settings-hint', injury.detail));
        injurySection.append(row);
      }
    } else {
      injurySection.append(el('div', 'empty', payload?.errors?.injuries ? 'No injury report available from ESPN.' : 'No current injuries listed by ESPN.'));
    }
    body.append(injurySection);

    const newsSection = section('TEAM NEWS');
    if (news.length) {
      for (const item of news) {
        const row = el('button', 'team-center-news');
        row.type = 'button';
        row.append(el('strong', '', item.headline), el('span', '', item.published ? formatTeamCenterDate(item.published) : 'ESPN'));
        if (item.description) row.append(el('div', 'settings-hint', item.description));
        if (item.link) row.onclick = () => window.widget.openExternal(item.link);
        else row.disabled = true;
        newsSection.append(row);
      }
    } else {
      newsSection.append(el('div', 'empty', 'No team news available from ESPN.'));
    }
    body.append(newsSection);
    overlay.append(body);
  }

  async function openTeamCenter(league, teamId, fallbackTeam = {}) {
    closeSearchDropdown();
    const overlay = teamCenterOverlay();
    overlay.hidden = false;
    overlay.setAttribute('aria-hidden', 'false');
    document.body.classList.add('team-center-open');
    syncSearchBarVisibility();
    overlay.replaceChildren(el('div', 'overlay-header', ''), el('div', 'overlay-body', ''));
    const header = overlay.firstChild;
    const back = el('button', 'back-btn', '‹  Scores');
    back.type = 'button'; back.onclick = closeTeamCenter;
    header.append(back, el('span', 'overlay-title', `${fallbackTeam.name || fallbackTeam.abbr || 'Team'} · ${league}`), el('span', 'header-spacer'));
    overlay.lastChild.append(el('div', 'empty', 'Loading club profile, season performance, squad, fixtures, and news…'));
    try {
      const res = await window.widget.fetchTeamCenter(league, teamId, fallbackTeam.competitionId);
      if (!res?.ok) throw new Error(res?.error || 'Team Center unavailable');
      renderTeamCenter(res.team || { ...fallbackTeam, id: teamId, league }, res);
    } catch (err) {
      const body = overlay.lastChild;
      body.replaceChildren(el('div', 'empty', `Could not load Team Center: ${err.message || err}`));
    }
  }

  async function openStatsDrawer(game) {
    if (window.scoresAnalytics) window.scoresAnalytics.track('game_open', { sport: String(game && game.league || 'unknown').toLowerCase() });
    stopWatchPlayback();
    state.activeGame = game;
    const watchTab = els.detailTabs.find((btn) => btn.dataset.view === 'watch');
    if (watchTab) watchTab.textContent = isGameActuallyFinished(game) ? 'Watch Recap' : 'Watch Live';
    setDetailView('box');
    configureSoccerMatchTabs(game);
    els.statsDrawer.classList.toggle('fighter-game', game.league === 'UFC');
    els.statsDrawer.classList.toggle('no-shot-chart', ['MLB', 'SOCCER'].includes(game.league));

    document.body.classList.add('game-detail-open');
    state.activeStatsTeam = game.away.abbr;
    state.shotFilterTeam = 'ALL';
    state.shotFilterPlayer = 'ALL';
    state.shotFilterResult = 'ALL';
    if (els.shotChartTabBtn) {
      els.shotChartTabBtn.textContent = ['NFL','CFB'].includes(game.league) ? 'Drive Chart' : 'Shot Chart';
      els.shotChartTabBtn.hidden = ['MLB', 'SOCCER', 'UFC'].includes(game.league);
    }
    if (els.statsTeamTabs) els.statsTeamTabs.hidden = ['UFC', 'SOCCER'].includes(game.league);
    const probabilityTab = els.detailTabs.find((btn) => btn.dataset.view === 'prob');
    if (probabilityTab) probabilityTab.hidden = ['UFC', 'SOCCER'].includes(game.league);
    els.statsDrawer.hidden = false;
    syncSearchBarVisibility();
    els.statsDrawer.setAttribute('aria-hidden', 'false');
    if (els.pbpLiveDot) els.pbpLiveDot.hidden = game.state !== 'in';
    renderStatsHero(game);
    renderStatsTeamTabs(game);
    if (game.league === 'UFC') {
      const fightCopy = el('div', 'ufc-fight-detail');
      fightCopy.append(el('p', 'eyebrow', game.boutClass || 'MMA FIGHT'));
      fightCopy.append(el('h2', '', game.name || 'Fight card'));
      fightCopy.append(el('p', 'hub-subtitle', 'Tap either fighter below to view their MMA fighter profile, stats, and fight history.'));
      const fightersGrid = el('div', 'ufc-fighters-grid');
      for (const fighter of [game.away, game.home]) {
        if (!fighter) continue;
        const fCard = el('button', 'ufc-fighter-profile-card');
        fCard.type = 'button';
        const fighterInitials = el(
          'span',
          'ufc-fighter-card-headshot-fallback',
          playerInitials(fighter.fullName || fighter.name || 'Fighter')
        );
        fCard.append(fighterInitials);
        const hsUrl = fighter.headshot || (fighter.id ? defaultUfcHeadshot(fighter.id) : '');
        if (hsUrl) {
          const img = el('img', 'ufc-fighter-card-headshot');
          img.alt = (fighter.name || 'Fighter') + ' headshot';
          img.loading = 'lazy';
          img.referrerPolicy = 'no-referrer';
          img.addEventListener('error', () => {
            if (img.isConnected) img.replaceWith(fighterInitials);
          }, { once: true });
          img.src = hsUrl;
          fighterInitials.replaceWith(img);
        }
        const fInfo = el('div', 'ufc-fighter-card-info');
        fInfo.append(
          el('strong', 'ufc-fighter-card-name', fighter.fullName || fighter.name || 'Fighter'),
          el('span', 'ufc-fighter-card-record', fighter.record ? `Record: ${fighter.record}` : 'MMA Athlete'),
          el('span', 'ufc-fighter-card-cta', 'View Fighter Profile →')
        );
        fCard.append(fInfo);
        if (fighter.id) {
          fCard.onclick = () => openPlayerModal('UFC', fighter.id, fighter.fullName || fighter.name);
        }
        fightersGrid.append(fCard);
      }
      fightCopy.append(fightersGrid);
      els.statsBody.replaceChildren(fightCopy);
      els.shotsBody.replaceChildren(el('div', 'empty', 'Shot charts are not available for MMA fights.'));
      els.pbpBody.replaceChildren(el('div', 'empty', 'Round-by-round fight data is not available in this ESPN feed.'));
    } else {
      if (els.statsTeamTabs) els.statsTeamTabs.hidden = false;
      await loadAndRenderStats(game, game.state === 'in');
    }
  }

  async function renderWinProbability(game, forceRefresh = false) {
    if (!els.probabilityBody || !game) return;
    const key = `${game.league}:${game.id}`;
    const cached = state.probabilityCache.get(key);
    if (!forceRefresh && cached) { paintWinProbability(game, cached); return; }
    els.probabilityBody.replaceChildren(el('div', 'empty', 'Loading ESPN win probability…'));
    try {
      const result = await window.widget.fetchWinProbability(game.league, game.eventId || game.id);
      state.probabilityCache.set(key, result || { ok: false, error: 'No probability data.' });
      paintWinProbability(game, result || { ok: false, error: 'No probability data.' });
    } catch (error) {
      paintWinProbability(game, { ok: false, error: String(error?.message || error) });
    }
  }

  function paintWinProbability(game, result) {
    els.probabilityBody.replaceChildren();
    if (game.league === 'UFC') {
      els.probabilityBody.append(el('div', 'probability-empty', 'Win probability is not offered for MMA fights by the current ESPN feed.'));
      return;
    }
    if (!result || !result.ok || !Array.isArray(result.points) || !result.points.length) {
      els.probabilityBody.append(el('div', 'probability-empty', result?.error || 'ESPN has not published win-probability updates for this matchup.'));
      return;
    }
    const latest = result.points[result.points.length - 1];
    const header = el('div', 'probability-heading');
    header.append(el('div', 'eyebrow', 'ESPN LIVE MODEL'), el('h2', '', 'Win Probability'), el('p', 'hub-subtitle', `${game.away.name || game.away.abbr} vs ${game.home.name || game.home.abbr}`));
    const summary = el('div', 'probability-summary');
    const away = el('div', 'probability-team away'); away.append(el('span','probability-team-name',game.away.abbr || game.away.name),el('strong','',`${latest.away.toFixed(1)}%`));
    const home = el('div', 'probability-team home'); home.append(el('span','probability-team-name',game.home.abbr || game.home.name),el('strong','',`${latest.home.toFixed(1)}%`));
    const bar = el('div','probability-bar');
    const awayFill=el('span','probability-away-fill'); awayFill.style.width=`${latest.away}%`;
    const homeFill=el('span','probability-home-fill'); homeFill.style.width=`${latest.home}%`;
    if (latest.tie > 0) {
      const draw = el('div', 'probability-team draw'); draw.append(el('span','probability-team-name','DRAW'),el('strong','',`${latest.tie.toFixed(1)}%`));
      const drawFill=el('span','probability-draw-fill'); drawFill.style.width=`${latest.tie}%`;
      bar.append(awayFill,drawFill,homeFill);
      summary.append(away,draw,home,bar);
      summary.classList.add('three-way');
    } else {
      bar.append(awayFill,homeFill);
      summary.append(away,home,bar);
    }
    const chartWrap=el('div','probability-chart-wrap');
    const width=900,height=300,pad=28;
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'); svg.setAttribute('viewBox',`0 0 ${width} ${height}`); svg.setAttribute('role','img'); svg.setAttribute('aria-label','Win probability over the course of the game');
    [0,25,50,75,100].forEach((pct)=>{ const y=height-pad-(pct/100)*(height-pad*2); const line=document.createElementNS('http://www.w3.org/2000/svg','line'); line.setAttribute('x1',pad); line.setAttribute('x2',width-pad); line.setAttribute('y1',y); line.setAttribute('y2',y); line.setAttribute('class','probability-gridline'); svg.append(line); const label=document.createElementNS('http://www.w3.org/2000/svg','text'); label.setAttribute('x','2'); label.setAttribute('y',String(y+4)); label.setAttribute('class','probability-axis-label'); label.textContent=String(pct); svg.append(label); });
    const points=result.points.map((point,index)=>{ const x=pad+(index/Math.max(1,result.points.length-1))*(width-pad*2); const y=height-pad-(point.home/100)*(height-pad*2); return `${x},${y}`; }).join(' ');
    const line=document.createElementNS('http://www.w3.org/2000/svg','polyline'); line.setAttribute('points',points); line.setAttribute('class','probability-line'); svg.append(line);
    const last=result.points[result.points.length-1]; const cx=width-pad,cy=height-pad-(last.home/100)*(height-pad*2); const circle=document.createElementNS('http://www.w3.org/2000/svg','circle'); circle.setAttribute('cx',cx);circle.setAttribute('cy',cy);circle.setAttribute('r','6');circle.setAttribute('class','probability-point');svg.append(circle);
    chartWrap.append(svg);
    const note=el('p','probability-footnote','Percentages are from ESPN’s published game probability feed. A line is shown only when ESPN supplies historical updates; no in-house prediction is substituted.');
    els.probabilityBody.append(header,summary,chartWrap,note);
  }

  function closeStatsDrawer() {
    stopWatchPlayback();
    els.statsDrawer.hidden = true;
    syncSearchBarVisibility();
    els.statsDrawer.setAttribute('aria-hidden', 'true');
    state.activeGame = null;

    // Return to the compact current-games list after backing out.
    document.body.classList.remove('game-detail-open');
  }

  function renderStatsHero(game) {
    const info = displayGameStatus(game, new Date());
    const hasScore = game.state !== 'pre';
    if (els.pbpLiveDot) els.pbpLiveDot.hidden = game.state !== 'in';

    els.statsHero.replaceChildren();
    const awayBox = el('div', 'hero-team');
    awayBox.append(createTeamLogoFrame(game.away, game.league, 'hero-team-image', 'hero-team-logo-frame'),
      el('span', 'abbr', game.away.abbr), el('span', 'hero-score', hasScore ? String(game.away.score) : '-'));

    const mid = el('div', 'hero-status', info.text);

    const homeBox = el('div', 'hero-team');
    homeBox.append(el('span', 'hero-score', hasScore ? String(game.home.score) : '-'),
      el('span', 'abbr', game.home.abbr), createTeamLogoFrame(game.home, game.league, 'hero-team-image', 'hero-team-logo-frame'));

    els.statsHero.append(awayBox, mid, homeBox);
  }

  function renderStatsTeamTabs(game) {
    els.statsTeamTabs.replaceChildren();
    for (const t of [game.away, game.home]) {
      const btn = el('button', 'stats-tab-btn' + (state.activeStatsTeam === t.abbr ? ' active' : ''), `${t.name || t.abbr} (${t.abbr})`);
      btn.type = 'button';
      btn.onclick = () => {
        state.activeStatsTeam = t.abbr;
        renderStatsTeamTabs(game);
        const cached = state.summaryCache.get(game.league + ':' + game.id);
        if (cached) renderSummaryBody(game, cached);
      };
      els.statsTeamTabs.append(btn);
    }
  }

  async function loadAndRenderStats(game, forceRefresh) {
    const cacheKey = game.league + ':' + game.id;
    if (!forceRefresh && state.summaryCache.has(cacheKey)) {
      const cached = state.summaryCache.get(cacheKey);
      await renderSummaryBody(game, cached);
      const cachedShots = (cached && cached.pbp && cached.pbp.shots) || [];
const cachedShotSignature = cachedShots.map((s) => [
  s.id || '',
  s.clock || '',
  s.period || '',
  s.teamAbbr || '',
  s.shooterId || '',
  s.coord?.x ?? '',
  s.coord?.y ?? '',
  s.made ? '1' : '0'
].join(':')).join('|');

const cachedShotKey = game.league + ':' + game.id;

if (state.shotChartSignature.get(cachedShotKey) !== cachedShotSignature) {
  state.shotChartSignature.set(cachedShotKey, cachedShotSignature);
  renderShotChart(game, cached);
}
      renderPbp(game, cached);
      return;
    }

    els.refreshStatsBtn.classList.add('spin');
    if (!state.summaryCache.has(cacheKey)) {
      if (game.league === 'SOCCER') {
        // Paint fixture details immediately from the scoreboard payload. The
        // API enrichment fills in stats and match events when it arrives.
        renderSoccerOverview(game, null);
        els.soccerStatsBody.replaceChildren(el('div', 'empty', 'Loading match statistics…'));
        els.soccerLineupsBody.replaceChildren(el('div', 'empty', 'Loading confirmed lineups…'));
        els.soccerTimelineBody.replaceChildren(el('div', 'empty', 'Loading match timeline…'));
        els.soccerPlayersBody.replaceChildren(el('div', 'empty', 'Loading player statistics…'));
      } else {
        els.statsBody.replaceChildren(el('div', 'empty', 'Loading player stats & box score…'));
      }
      els.shotsBody.replaceChildren(el('div', 'empty', 'Loading shot chart…'));
      els.pbpBody.replaceChildren(el('div', 'empty', 'Loading play-by-play…'));
    }

    try {
      const request = game.league === 'SOCCER'
        ? window.widget.fetchSoccerMatch(game, forceRefresh === true)
        : window.widget.fetchSummary(game.league, game.eventId || game.id, game.competitionId);
      const res = await Promise.race([
        request,
        new Promise((_, reject) => window.setTimeout(
          () => reject(new Error('Match details are taking too long to load. Please refresh to try again.')),
          game.league === 'SOCCER' ? 15000 : 20000
        ))
      ]);
      if (res && res.ok && res.summary) {
        state.summaryCache.set(cacheKey, res.summary);
        if (res.summary.headerStatus && res.summary.headerStatus.state) {
          const hs = res.summary.headerStatus;
          game.state = hs.state || game.state;
          game.statusName = hs.statusName || game.statusName;
          game.period = hs.period || game.period;
          game.clock = hs.clock || game.clock;
          if (hs.awayScore !== null) game.away.score = hs.awayScore;
          if (hs.homeScore !== null) game.home.score = hs.homeScore;
          renderStatsHero(game);
        }
        await renderSummaryBody(game, res.summary);
        const liveShotList = (res.summary && res.summary.pbp && res.summary.pbp.shots) || [];
const liveShotSignature = liveShotList.map((s) => [
  s.id || '',
  s.clock || '',
  s.period || '',
  s.teamAbbr || '',
  s.shooterId || '',
  s.coord?.x ?? '',
  s.coord?.y ?? '',
  s.made ? '1' : '0'
].join(':')).join('|');

const liveShotKey = game.league + ':' + game.id;

if (state.shotChartSignature.get(liveShotKey) !== liveShotSignature) {
  state.shotChartSignature.set(liveShotKey, liveShotSignature);
  renderShotChart(game, res.summary);
}
        renderPbp(game, res.summary);
      } else {
        await renderPreGameOrFallback(
          game,
          (res && res.error) || 'Box score unavailable'
        );

        renderShotChart(game, null);

        // Do not leave Play-by-Play stuck on "Loading..."
        renderPbp(game, null);
      }
    } catch (err) {
      await renderPreGameOrFallback(
        game,
        String(err)
      );

      renderShotChart(game, null);

      // Always give PBP an actual result when the summary fails.
      renderPbp(game, null);
    } finally {
      els.refreshStatsBtn.classList.remove('spin');
    }
  }

  async function getTeamRoster(league, teamId) {
    if (!teamId) return [];
    const key = league + ':' + teamId;
    const cached = state.rosterCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.roster;
    try {
      const res = await window.widget.fetchRoster(league, teamId);
      if (res && res.ok && Array.isArray(res.roster)) {
        state.rosterCache.set(key, { roster: res.roster, expiresAt: Date.now() + 5 * 60 * 1000 });
        return res.roster;
      }
    } catch (_) {}
    return cached && Array.isArray(cached.roster) ? cached.roster : [];
  }

  function formatPregameRosterName(player) {
    const full = String(player && (player.fullName || player.name) || 'Player').trim().replace(/\s+/g, ' ');
    if (!full) return 'Player';
    if (/^[A-Z]\.\s/.test(full)) return full;
    const parts = full.split(' ');
    if (parts.length < 2) return full;
    return `${parts[0].charAt(0)}. ${parts.slice(1).join(' ')}`;
  }

  function getRosterSeasonValue(player, aliases) {
    const season = player && player.seasonStats;
    if (!season || !Array.isArray(season.labels) || !Array.isArray(season.values)) return '—';
    const normalize = (value) => String(value || '').toUpperCase().replace(/[^A-Z0-9%]/g, '');
    const wanted = aliases.map(normalize);
    let index = season.labels.findIndex((label) => wanted.includes(normalize(label)));
    if (index < 0) {
      index = season.labels.findIndex((label) => {
        const labelKey = normalize(label);
        return wanted.some((alias) => alias.length > 2 && (labelKey.startsWith(alias) || labelKey.endsWith(alias)));
      });
    }
    if (index < 0 || season.values[index] === undefined || season.values[index] === null || season.values[index] === '') return '—';
    return String(season.values[index]);
  }

  function renderPregameBasketballRoster(game, team, roster) {
    const columns = [
      { label: 'GP', aliases: ['GP', 'G', 'GAMES', 'GAMESPLAYED'] },
      { label: 'PTS', aliases: ['PTS', 'PPG', 'POINTS', 'POINTSPERGAME'] },
      { label: 'REB', aliases: ['REB', 'RPG', 'REBOUNDS', 'REBOUNDSPERGAME'] },
      { label: 'AST', aliases: ['AST', 'APG', 'ASSISTS', 'ASSISTSPERGAME'] },
      { label: 'MIN', aliases: ['MIN', 'MPG', 'MINUTES', 'MINUTESPERGAME'] },
      { label: 'FG%', aliases: ['FG%', 'FGPCT', 'FIELDGOALPCT', 'FIELDGOALPERCENTAGE'] },
      { label: '3P%', aliases: ['3P%', '3PT%', '3PCT', 'THREEPOINTPCT', 'THREEPOINTFIELDGOALPCT'] },
      { label: 'FT%', aliases: ['FT%', 'FTPCT', 'FREETHROWPCT', 'FREETHROWPERCENTAGE'] },
      { label: 'STL', aliases: ['STL', 'STEALS', 'STEALSPERGAME'] },
      { label: 'BLK', aliases: ['BLK', 'BLOCKS', 'BLOCKSPERGAME'] },
      { label: 'TO', aliases: ['TO', 'TOV', 'TURNOVERS', 'TURNOVERSPERGAME'] }
    ];
    const hasStats = roster.some((player) => player.seasonStats && player.seasonStats.values && player.seasonStats.values.length);
    const seasonLabels = roster.map((player) => player.seasonStats && player.seasonStats.seasonLabel).filter(Boolean);
    const seasonLabel = seasonLabels[0] || 'Current season';

    els.statsBody.append(el('div', 'stat-group-title', `${team.name} · ${seasonLabel} PLAYER STATS`));
    const hint = el('div', 'stat-scroll-hint');
    hint.append(
      el('span', '', hasStats ? 'SEASON STATS' : 'ROSTER'),
      el('span', '', 'Swipe sideways for all stats  ↔')
    );
    els.statsBody.append(hint);

    const wrap = el('div', 'stat-table-wrap compact-stat-scroll pregame-season-scroll');
    wrap.tabIndex = 0;
    wrap.setAttribute('role', 'region');
    wrap.setAttribute('aria-label', `${team.name} current season roster statistics. Scroll horizontally for all stats.`);

    // Expand the roster on desktop displays while preserving compact sizing on smaller screens.
    const wideRoster = window.innerWidth >= 1200;
    const availableWidth = Math.max(
      0,
      els.statsBody.clientWidth || (window.innerWidth - 48)
    );

    const playerWidth = wideRoster
      ? Math.max(240, Math.min(330, Math.round(availableWidth * 0.20)))
      : 136;

    const statWidth = wideRoster
      ? Math.max(72, Math.min(150, Math.floor((availableWidth - playerWidth) / columns.length)))
      : 44;

    const tableWidth = playerWidth + columns.length * statWidth;
    const table = el('table', 'stat-table compact-stat-table pregame-season-table');
    table.style.width = `${tableWidth}px`;
    table.style.minWidth = `${tableWidth}px`;
    table.style.setProperty('--boxscore-player-column-width', `${playerWidth}px`);
    table.style.setProperty('--boxscore-stat-column-width', `${statWidth}px`);

    const colgroup = el('colgroup');
    const playerCol = el('col');
    playerCol.style.width = `${playerWidth}px`;
    colgroup.append(playerCol);
    for (const _column of columns) {
      const col = el('col');
      col.style.width = `${statWidth}px`;
      colgroup.append(col);
    }
    table.append(colgroup);

    const thead = el('thead');
    const headerRow = el('tr');
    headerRow.append(el('th', '', 'PLAYER'));
    for (const column of columns) headerRow.append(el('th', '', column.label));
    thead.append(headerRow);
    table.append(thead);

    const tbody = el('tbody');
    for (const player of roster) {
      const row = el('tr', player.id ? 'clickable-row pregame-season-row' : 'pregame-season-row');
      row.title = `${player.fullName || player.name || 'Player'} · ${player.position || 'Player'} · ${player.experience || 'Experience unavailable'} · ${player.college || 'College unavailable'} \u2014 click for career stats`;
      if (player.id) row.onclick = () => openPlayerModal(game.league, player.id, player.fullName || player.name);

      const nameCell = el('td', 'boxscore-player-cell pregame-player-cell');
      const headshot = player.headshot ? el('img', 'boxscore-headshot') : el('span', 'boxscore-headshot boxscore-headshot-placeholder');
      if (player.headshot) {
        headshot.src = player.headshot;
        headshot.alt = '';
        headshot.loading = 'lazy';
        headshot.referrerPolicy = 'no-referrer';
        headshot.addEventListener('error', () => {
          headshot.classList.add('pregame-headshot-failed');
          headshot.removeAttribute('src');
        });
      }
      nameCell.append(headshot);

      const identity = el('span', 'boxscore-player-identity');
      const nameLine = el('span', 'boxscore-player-name pregame-player-name', formatPregameRosterName(player));
      nameLine.title = player.fullName || player.name || 'Player';
      if (player.jersey) nameLine.append(el('span', 'boxscore-jersey', '#' + player.jersey));
      const meta = [player.position, player.experience, player.college].filter(Boolean).join(' · ') || 'Player';
      identity.append(nameLine, el('span', 'boxscore-player-meta pregame-player-meta', meta));
      nameCell.append(identity);
      row.append(nameCell);

      for (const column of columns) {
        row.append(el('td', 'pregame-season-value', getRosterSeasonValue(player, column.aliases)));
      }
      tbody.append(row);
    }
    table.append(tbody);
    wrap.append(table);
    els.statsBody.append(wrap);

    if (!hasStats) {
      const note = el('div', 'settings-hint', 'Season averages are not published for these players yet. Rosters are available; tap any player for their profile.');
      els.statsBody.append(note);
    }
  }

  function renderPregameFootballRoster(game, team, roster) {
    const section = el(
      'section',
      'pregame-football-roster'
    );

    section.append(
      el(
        'div',
        'stat-group-title',
        `TEAM ROSTER (${roster.length})`
      )
    );

    const seasonLabels = roster
      .map((player) =>
        player &&
        player.seasonStats &&
        player.seasonStats.seasonLabel
      )
      .filter(Boolean);

    const seasonLabel =
      seasonLabels[0] ||
      'Regular Season';

    section.append(
      el(
        'div',
        'pregame-football-roster-subtitle',
        `${seasonLabel} · Games played`
      )
    );

    const wrap = el(
      'div',
      'stat-table-wrap pregame-football-roster-wrap'
    );

    const table = el(
      'table',
      'stat-table pregame-football-roster-table'
    );

    const colgroup = el('colgroup');

    const playerCol = el('col');
    playerCol.style.width = '58%';

    const positionCol = el('col');
    positionCol.style.width = '24%';

    const gpCol = el('col');
    gpCol.style.width = '18%';

    colgroup.append(
      playerCol,
      positionCol,
      gpCol
    );

    table.append(colgroup);

    const thead = el('thead');
    const headerRow = el('tr');

    headerRow.append(
      el('th', '', 'PLAYER'),
      el('th', '', 'POSITION'),
      el('th', '', 'GP')
    );

    thead.append(headerRow);
    table.append(thead);

    const tbody = el('tbody');

    for (const player of roster) {
      const playerName =
        player.fullName ||
        player.name ||
        'Player';

      const row = el(
        'tr',
        player.id
          ? 'clickable-row pregame-football-roster-row'
          : 'pregame-football-roster-row'
      );

      if (player.id) {
        row.title = `View ${playerName}'s career stats`;

        row.onclick = () => {
          openPlayerModal(
            game.league,
            player.id,
            playerName
          );
        };
      }

      // ------------------------------------------------------
      // PLAYER
      // ------------------------------------------------------

      const playerCell = el(
        'td',
        'pregame-football-player-cell'
      );

      if (player.headshot) {
        const image = el(
          'img',
          'pregame-football-headshot'
        );

        image.src = player.headshot;
        image.alt = '';
        image.loading = 'lazy';
        image.referrerPolicy = 'strict-origin-when-cross-origin';

        image.addEventListener(
          'error',
          () => image.remove(),
          { once: true }
        );

        playerCell.append(image);
      } else {
        playerCell.append(
          el(
            'span',
            'pregame-football-headshot pregame-football-headshot-placeholder',
            ''
          )
        );
      }

      const identity = el(
        'span',
        'pregame-football-player-identity'
      );

      const nameLine = el(
        'strong',
        'pregame-football-player-name',
        playerName +
          (
            player.jersey
              ? ` #${player.jersey}`
              : ''
          )
      );

      const metaParts = [
        player.experience,
        player.college
      ].filter(Boolean);

      const metaLine = el(
        'span',
        'pregame-football-player-meta',
        metaParts.length
          ? metaParts.join(' | ')
          : 'Player information unavailable'
      );

      identity.append(
        nameLine,
        metaLine
      );

      playerCell.append(identity);
      row.append(playerCell);

      // ------------------------------------------------------
      // POSITION
      // ------------------------------------------------------

      row.append(
        el(
          'td',
          'pregame-football-position',
          player.position || '—'
        )
      );

      // ------------------------------------------------------
      // GAMES PLAYED
      // ------------------------------------------------------

      const gamesPlayed = getRosterSeasonValue(
        player,
        [
          'GP',
          'G',
          'GAMES',
          'GAMESPLAYED',
          'APP',
          'APPS',
          'APPEARANCES',
          'MATCHES',
          'MATCHESPLAYED'
        ]
      );

      row.append(
        el(
          'td',
          'pregame-football-gp',
          gamesPlayed
        )
      );

      tbody.append(row);
    }

    table.append(tbody);
    wrap.append(table);
    section.append(wrap);

    els.statsBody.append(section);
  }

  async function renderPreGameOrFallback(game, reason) {
    els.statsBody.replaceChildren();
    if (game.league === 'SOCCER') {
      const cached = state.summaryCache.get(game.league + ':' + game.id);
      if (cached) {
        renderSoccerMatchScreen(game, cached);
      } else {
        els.statsBody.replaceChildren(el('div', 'empty', reason || 'Soccer match details are unavailable.'));
        [els.soccerStatsBody, els.soccerLineupsBody, els.soccerTimelineBody, els.soccerPlayersBody].forEach(function(body) {
          if (body) body.replaceChildren(el('div', 'empty', 'ESPN match data is not available right now.'));
        });
      }
      return;
    }

    // Soccer has its own match-level box-score and lineup renderer.
    // Never substitute a full-season club roster for a match box score.
    if (game.league === 'SOCCER') {
      const cachedSummary = state.summaryCache.get(
        game.league + ':' + game.id
      ) || null;

      if (cachedSummary) {
        renderSoccerTeamComparison(game, cachedSummary);
        renderSoccerMatchSections(game, cachedSummary);

        const teamEntries = Object.values(cachedSummary.teams || {});
        const hasTeamStats = teamEntries.some((team) =>
          Array.isArray(team.teamStats) && team.teamStats.length > 0
        );
        const hasPlayerStats = teamEntries.some((team) =>
          Array.isArray(team.groups) && team.groups.length > 0
        );

        const soccerData = cachedSummary.soccer || {};
        const hasEvents = Array.isArray(soccerData.keyEvents) &&
          soccerData.keyEvents.length > 0;

        const hasLineups = Object.values(soccerData.lineups || {}).some((lineup) =>
          (lineup.starters || []).length > 0 ||
          (lineup.bench || []).length > 0
        );

        if (!hasTeamStats && !hasPlayerStats && !hasEvents && !hasLineups) {
          const empty = el('div', 'empty');
          empty.append(
            el('strong', '', 'Soccer Match Statistics Not Available'),
            document.createTextNode(
              game.state === 'post'
                ? 'ESPN has not supplied match statistics or lineup details for this completed fixture.'
                : 'Match statistics and lineups will appear when ESPN publishes them.'
            )
          );
          els.statsBody.append(empty);
        }

        renderGameInjuryReport(game, cachedSummary);
      } else {
        const empty = el('div', 'empty');
        empty.append(
          el('strong', '', 'Soccer Match Details Not Available'),
          document.createTextNode(
            reason || 'ESPN could not provide match statistics for this fixture.'
          )
        );
        els.statsBody.append(empty);
      }

      return;
    }

    const activeTeamObj = state.activeStatsTeam === game.home.abbr ? game.home : game.away;

    const leaders = extractCardLeaders(game);
    if (leaders.length) {
      els.statsBody.append(el('div', 'stat-group-title', 'Season / Matchup Leaders (Tap for career stats)'));
      for (const leader of leaders) {
        const row = el('div', 'setting-row clickable-row');
        row.append(el('span', '', `${leader.name} ${leader.position ? '(' + leader.position + ')' : ''} · ${leader.category}`), el('strong', '', leader.displayValue));
        if (leader.id) row.onclick = () => openPlayerModal(game.league, leader.id, leader.name);
        els.statsBody.append(row);
      }
    }

    if (activeTeamObj && activeTeamObj.id) {
      els.statsBody.append(el('div', 'settings-hint pregame-roster-loading', `Loading ${activeTeamObj.name} roster and season stats…`));
      const roster = await getTeamRoster(
        game.league,
        activeTeamObj.id,
        activeTeamObj
      );
      els.statsBody.querySelector('.pregame-roster-loading')?.remove();
      if (roster.length) {
        if (['NBA', 'CBB'].includes(String(game.league || '').toUpperCase())) {
          renderPregameBasketballRoster(game, activeTeamObj, roster);
        } else {
          renderPregameFootballRoster(game, activeTeamObj, roster);
        }
        const cachedSummary = state.summaryCache.get(game.league + ':' + game.id);
        renderGameInjuryReport(game, cachedSummary);
        return;
      }
    }

    const empty = el('div', 'empty');
    empty.append(el('strong', '', 'Player Box Score Not Yet Available'), document.createTextNode(reason || 'The team roster is not available right now.'));
    els.statsBody.append(empty);
    const cachedSummary = state.summaryCache.get(game.league + ':' + game.id);
    if (cachedSummary) renderGameInjuryReport(game, cachedSummary);
  }

  function renderMomentumCard(game, summary) {
    if (game.state !== 'in') return null;
    const pbp = summary?.pbp;
    if (!pbp) return null;
    const plays = pbp.kind === 'drives'
      ? (pbp.drives || []).flatMap((d) => d.plays || [])
      : (pbp.plays || []);
    const scoring = plays.filter((p) => p.scoring && p.teamAbbr).slice().sort((a,b) => String(a.id).localeCompare(String(b.id), undefined, {numeric:true}));
    if (!scoring.length) return null;
    const teamMap = new Map([[game.away.abbr, game.away], [game.home.abbr, game.home]]);
    const runs = [];
    let current = null;
    let currentPoints = 0;
    let currentStart = 0;
    let largest = null;
    let prevAway = null;
    let prevHome = null;
    for (const p of scoring) {
      const awayScore = Number.isFinite(p.awayScore) ? p.awayScore : prevAway;
      const homeScore = Number.isFinite(p.homeScore) ? p.homeScore : prevHome;
      let delta = Number(p.scoreValue) || 0;
      if (Number.isFinite(awayScore) && Number.isFinite(homeScore) && Number.isFinite(prevAway) && Number.isFinite(prevHome)) {
        const aDelta = awayScore - prevAway;
        const hDelta = homeScore - prevHome;
        delta = p.teamAbbr === game.away.abbr ? aDelta : hDelta;
      }
      if (delta <= 0) continue;
      if (current === p.teamAbbr) currentPoints += delta;
      else {
        if (current) runs.push({team: current, points: currentPoints, start: currentStart});
        current = p.teamAbbr; currentPoints = delta; currentStart = runs.length;
      }
      prevAway = awayScore; prevHome = homeScore;
    }
    if (current) runs.push({team: current, points: currentPoints, start: currentStart});
    largest = runs.reduce((best, r) => !best || r.points > best.points ? r : best, null);
    const last = runs[runs.length - 1];
    if (!last) return null;
    const panel = el('section', 'momentum-card');
    const titleRow = el('div', 'momentum-title-row');
    titleRow.append(el('strong', '', 'GAME MOMENTUM'), el('span', 'momentum-live', 'LIVE'));
    panel.append(titleRow);
    const currentTeam = teamMap.get(last.team);
    const currentLabel = currentTeam?.name || last.team;
    const lead = el('div', 'momentum-current');
    lead.append(el('span', '', 'Current run'), el('strong', '', `${last.team} ${last.points}-0`), el('span', '', currentLabel));
    panel.append(lead);
    const bar = el('div', 'momentum-bar');
    for (const run of runs.slice(-12)) {
      const seg = el('span', 'momentum-segment' + (run.team === game.away.abbr ? ' away' : ' home'));
      seg.style.flexGrow = String(Math.max(1, Math.min(run.points, 20)));
      seg.title = `${run.team} ${run.points}-0 run`;
      bar.append(seg);
    }
    panel.append(bar);
    const footer = el('div', 'momentum-footer');
    footer.append(el('span', `Largest run: ${largest.team} ${largest.points}-0`));
    footer.append(el('span', `${runs.length} scoring runs`));
    panel.append(footer);
    return panel;
  }

  function extractTeamInjuriesForBoxScore(rawInjuries, teamObj) {
    if (!rawInjuries || !teamObj) return [];
    const wantedId = String(teamObj.id || '');
    const wantedAbbr = String(teamObj.abbr || teamObj.abbreviation || '').toLowerCase();
    const wantedName = String(teamObj.fullName || teamObj.name || '').toLowerCase();

    const blocks = Array.isArray(rawInjuries)
      ? rawInjuries
      : Array.isArray(rawInjuries.injuries)
        ? rawInjuries.injuries
        : [];

    const matchedEntries = [];

    for (const block of blocks) {
      if (!block) continue;
      const bTeam = block.team || block.athlete?.team || block.player?.team || {};
      const bId = String(bTeam.id ?? block.teamId ?? '');
      const bAbbr = String(bTeam.abbreviation ?? bTeam.abbr ?? block.teamAbbreviation ?? '').toLowerCase();
      const bName = String(bTeam.displayName ?? bTeam.shortDisplayName ?? bTeam.name ?? block.teamName ?? '').toLowerCase();

      const teamMatches =
        (wantedId && bId && wantedId === bId) ||
        (wantedAbbr && bAbbr && wantedAbbr === bAbbr) ||
        (wantedName && bName && (bName === wantedName || bName.includes(wantedName) || wantedName.includes(bName)));

      if (Array.isArray(block.injuries)) {
        if (teamMatches) {
          for (const item of block.injuries) {
            matchedEntries.push({ ...item, team: item.team || bTeam });
          }
        }
      } else if (teamMatches) {
        matchedEntries.push(block);
      }
    }

    return matchedEntries.map(formatInjuryItem).filter((entry) => entry.name);
  }

  function renderGameInjuryReport(game, summary) {
    const activeTeamObj = state.activeStatsTeam === game.home.abbr ? game.home : game.away;
    const injuries = extractTeamInjuriesForBoxScore(summary && summary.injuries, activeTeamObj);

    const section = el('section', 'boxscore-injury-section');
    section.append(
      el('div', 'stat-group-title', `${activeTeamObj.name || activeTeamObj.abbr} · INJURY REPORT (${injuries.length})`)
    );

    if (!injuries.length) {
      section.append(el('div', 'settings-hint', `No injuries currently reported for ${activeTeamObj.name || activeTeamObj.abbr}.`));
      els.statsBody.append(section);
      return;
    }

    const wrap = el('div', 'stat-table-wrap');
    const table = el('table', 'stat-table injury-report-table');
    const thead = el('thead');
    const htr = el('tr');
    htr.append(el('th', '', 'PLAYER'), el('th', '', 'STATUS'), el('th', '', 'DETAILS'));
    thead.append(htr);
    table.append(thead);

    const tbody = el('tbody');
    for (const item of injuries) {
      const tr = el('tr', item.id ? 'clickable-row' : '');
      if (item.id) {
        tr.title = `View ${item.name}'s career stats`;
        tr.onclick = () => openPlayerModal(game.league, item.id, item.name);
      }

      const playerTd = el('td', 'boxscore-player-cell');
      if (item.headshot) {
        const img = el('img', 'boxscore-headshot');
        img.src = item.headshot;
        img.alt = '';
        img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer';
        img.addEventListener('error', () => img.remove());
        playerTd.append(img);
      } else {
        playerTd.append(el('span', 'boxscore-headshot boxscore-headshot-placeholder', ''));
      }

      const identity = el('span', 'boxscore-player-identity');
      const nameLine = el('span', 'boxscore-player-name', item.name);
      if (item.jersey) nameLine.append(el('span', 'boxscore-jersey', '#' + item.jersey));
      identity.append(
        nameLine,
        el('span', 'boxscore-player-meta', item.position || 'Player')
      );
      playerTd.append(identity);

      const statusTd = el('td', '');
      const statusSlug = item.status.toLowerCase();
      const isOut = /out|ir|injured reserve|suspension/i.test(statusSlug);
      const isQuestionable = /doubtful|questionable|day-to-day|gtd/i.test(statusSlug);
      const statusTone = isOut ? 'out' : isQuestionable ? 'questionable' : 'probable';
      const statusSpan = el('span', `injury-status injury-status-${statusTone}`, item.status.toUpperCase());
      statusSpan.style.display = 'inline-block';
      statusSpan.style.padding = '2px 7px';
      statusSpan.style.borderRadius = '999px';
      statusSpan.style.fontSize = '10px';
      statusSpan.style.fontWeight = '700';
      statusSpan.style.letterSpacing = '0.04em';
      if (isOut) {
        statusSpan.style.color = '#ff6b6b';
        statusSpan.style.background = 'rgba(255, 69, 58, 0.16)';
      } else if (isQuestionable) {
        statusSpan.style.color = '#ffd60a';
        statusSpan.style.background = 'rgba(255, 214, 10, 0.16)';
      } else {
        statusSpan.style.color = '#30d158';
        statusSpan.style.background = 'rgba(48, 209, 88, 0.16)';
      }
      statusTd.append(statusSpan);

      const detailTd = el('td', 'injury-detail-cell', item.detail || '—');
      detailTd.style.whiteSpace = 'normal';
      detailTd.style.minWidth = '120px';
      tr.append(playerTd, statusTd, detailTd);
      tbody.append(tr);
    }

    table.append(tbody);
    wrap.append(table);
    section.append(wrap);
    els.statsBody.append(section);
  }


  function renderSoccerTeamComparison(game, summary) {
    if (!game || game.league !== 'SOCCER' || !summary) return false;

    const teams = [
      { side: 'away', team: game.away },
      { side: 'home', team: game.home }
    ];

    const metrics = new Map();

    for (const entry of teams) {
      const team = entry.team;
      if (!team) continue;

      const allTeams = summary.teams || {};
      const data = allTeams[team.abbr] ||
        Object.values(allTeams).find((candidate) =>
          String(candidate.id || '') === String(team.id || '')
        );

      for (const stat of (data?.teamStats || [])) {
        const label = String(stat.label || '').trim();
        if (!label) continue;

        const key = label.toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (!key) continue;

        if (!metrics.has(key)) {
          metrics.set(key, {
            label,
            away: '—',
            home: '—'
          });
        }

        const value = stat.value;
        metrics.get(key)[entry.side] =
          value !== null && value !== undefined && String(value).trim() !== ''
            ? String(value)
            : '—';
      }
    }

    const rows = Array.from(metrics.values()).slice(0, 20);
    if (!rows.length) return false;

    const section = el('section', 'soccer-team-stats-section');
    section.append(el('div', 'stat-group-title', 'MATCH STATISTICS'));

    const wrap = el('div', 'stat-table-wrap soccer-team-stats-wrap');
    const table = el('table', 'stat-table soccer-team-stats-table');
    table.setAttribute('aria-label', 'Soccer team match statistics');

    const thead = el('thead');
    const header = el('tr');

    header.append(el('th', '', 'STAT'));
    header.append(el('th', '', game.away.abbr || game.away.name || 'AWAY'));
    header.append(el('th', '', game.home.abbr || game.home.name || 'HOME'));

    thead.append(header);
    table.append(thead);

    const tbody = el('tbody');

    for (const stat of rows) {
      const row = el('tr');
      row.append(
        el('th', '', stat.label),
        el('td', '', stat.away),
        el('td', '', stat.home)
      );
      tbody.append(row);
    }

    table.append(tbody);
    wrap.append(table);
    section.append(wrap);
    els.statsBody.append(section);

    return true;
  }
  function renderSoccerMatchSections(game, summary) {
    if (game.league !== 'SOCCER' || !summary) return;
    const soccer = summary.soccer || {};
    const keyEvents = Array.isArray(soccer.keyEvents) ? soccer.keyEvents : [];

    // 1. Chronological Match Events Timeline (Goals, Cards, Substitutions, VAR)
    if (keyEvents.length) {
      const timelineSection = el('section', 'soccer-timeline-section');
      timelineSection.append(el('div', 'stat-group-title', 'MATCH EVENTS TIMELINE'));
      const list = el('div', 'soccer-timeline-list');
      for (const ev of keyEvents) {
        const row = el('div', `soccer-event-row ${ev.teamAbbr === game.home.abbr ? 'home' : 'away'} kind-${ev.kind}`);
        const badgeIcon = ev.kind === 'goal' ? '⚽'
          : ev.kind === 'penalty-goal' ? '⚽ (P)'
          : ev.kind === 'own-goal' ? '⚽ (OG)'
          : ev.kind === 'yellow-card' ? 'ðŸŸ¨'
          : ev.kind === 'red-card' ? 'ðŸŸ¥'
          : ev.kind === 'sub' ? 'ðŸ”„'
          : ev.kind === 'var' ? 'ðŸ“º VAR'
          : '•';
        const time = el('span', 'soccer-event-clock', ev.clock || '—');
        const icon = el('span', 'soccer-event-icon', badgeIcon);
        const teamTag = el('span', 'soccer-event-team', ev.teamAbbr || '');
        const copy = el('div', 'soccer-event-copy');
        copy.append(el('strong', 'soccer-event-player', ev.kind === 'sub' ? `ON: ${ev.playerOn || ev.player}` : ev.player));
        if (ev.secondaryPlayer) {
          const subLabel = ev.kind === 'sub' ? `OFF: ${ev.playerOff || ev.secondaryPlayer}` : `Assist: ${ev.secondaryPlayer}`;
          copy.append(el('span', 'soccer-event-sub', subLabel));
        } else if (ev.text && ev.text !== ev.player) {
          copy.append(el('span', 'soccer-event-sub', ev.text));
        }
        row.append(time, icon, teamTag, copy);
        list.append(row);
      }
      timelineSection.append(list);
      els.statsBody.append(timelineSection);
    }

    // 2. Tactical Formation & Starting XI / Substitutes for selected team
    const activeLineup = soccer.lineups && soccer.lineups[state.activeStatsTeam];
    if (activeLineup && (activeLineup.starters?.length || activeLineup.bench?.length)) {
      const lineupSection = el('section', 'soccer-lineup-section');
      const formationText = activeLineup.formation ? ` · FORMATION ${activeLineup.formation}` : '';
      lineupSection.append(el('div', 'stat-group-title', `${state.activeStatsTeam} LINEUP${formationText}`));

      const buildSoccerPlayerChip = (p, isStarter) => {
        const item = el('button', `soccer-lineup-player${isStarter ? ' starter' : ''}`);
        item.type = 'button';
        const hsUrl = p.headshot || (p.id ? `https://a.espncdn.com/i/headshots/soccer/players/full/${p.id}.png` : '');
        if (hsUrl) {
          const img = el('img', 'soccer-player-headshot');
          img.src = hsUrl;
          img.alt = '';
          img.loading = 'lazy';
          img.referrerPolicy = 'no-referrer';
          img.onerror = () => img.remove();
          item.append(img);
        } else {
          item.append(el('span', 'soccer-player-num', p.jersey ? `#${p.jersey}` : '•'));
        }
        item.append(
          el('strong', 'soccer-player-name', `${p.jersey ? '#' + p.jersey + ' ' : ''}${p.name}`),
          el('span', 'soccer-player-pos', p.position || '')
        );
        if (p.id) {
          item.title = `View ${p.name}'s player profile`;
          item.onclick = () => openPlayerModal('SOCCER', p.id, p.name);
        }
        return item;
      };

      if (activeLineup.starters?.length) {
        const grid = el('div', 'soccer-lineup-grid');
        for (const p of activeLineup.starters) grid.append(buildSoccerPlayerChip(p, true));
        lineupSection.append(grid);
      }

      if (activeLineup.bench?.length) {
        lineupSection.append(el('div', 'stat-group-title', `${state.activeStatsTeam} SUBSTITUTES (${activeLineup.bench.length})`));
        const benchGrid = el('div', 'soccer-lineup-grid bench');
        for (const p of activeLineup.bench) benchGrid.append(buildSoccerPlayerChip(p, false));
        lineupSection.append(benchGrid);
      }
      els.statsBody.append(lineupSection);
    }
  }

  function getSoccerTeamSummary(summary, team) {
    if (!summary || !team) {
      return { teamStats: [], groups: [] };
    }

    const allTeams = summary.teams || {};

    return allTeams[team.abbr] ||
      Object.values(allTeams).find(function(candidate) {
        return String(candidate.id || '') === String(team.id || '');
      }) ||
      { teamStats: [], groups: [] };
  }

  function getSoccerMatchStatRows(game, summary) {
    const result = new Map();

    [
      { side: 'away', team: game.away },
      { side: 'home', team: game.home }
    ].forEach(function(entry) {
      const data = getSoccerTeamSummary(summary, entry.team);

      (data.teamStats || []).forEach(function(stat) {
        const label = String(stat.label || stat.abbreviation || '').trim();
        if (!label) return;

        const key = label.toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (!key) return;

        if (!result.has(key)) {
          result.set(key, {
            key: key,
            label: label,
            away: '?',
            home: '?'
          });
        }

        const value = stat.value;

        result.get(key)[entry.side] =
          value !== null &&
          value !== undefined &&
          String(value).trim() !== ''
            ? String(value)
            : '?';
      });
    });

    const priority = [
      'POSSESSION',
      'TOTALSHOTS',
      'SHOTS',
      'SHOTSONTARGET',
      'SHOTSONGOAL',
      'CORNERS',
      'CORNERKICKS',
      'FOULS',
      'OFFSIDES',
      'SAVES',
      'YELLOWCARDS',
      'REDCARDS'
    ];

    return Array.from(result.values()).sort(function(a, b) {
      const ai = priority.indexOf(a.key);
      const bi = priority.indexOf(b.key);

      return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi);
    });
  }

  function formatSoccerStatusLabel(game, fallback) {
    const raw = String(
      game && (game.shortDetail || game.statusName || game.description) || fallback || ''
    ).trim();
    const normalized = raw
      .replace(/^STATUS[_\s-]*/i, '')
      .replace(/[_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (!normalized || /^(FULL TIME|FINAL|MATCH ENDED)$/i.test(normalized)) return 'FULL TIME';
    if (/^(HALF TIME|HALFTIME)$/i.test(normalized)) return 'HALF TIME';
    if (/^(IN PROGRESS|IN PROGRESS GAME)$/i.test(normalized)) return 'LIVE';
    return normalized.toUpperCase();
  }

  function renderSoccerOverview(game, summary) {
    const body = els.statsBody;
    body.replaceChildren();

    const status = game.state === 'post'
      ? 'FULL TIME'
      : game.state === 'in'
        ? (game.clock ? 'LIVE · ' + game.clock : 'LIVE')
        : 'UPCOMING';
    const scoreCard = el('section', 'soccer-overview-scorecard ' + (game.state === 'in' ? 'is-live' : game.state === 'post' ? 'is-finished' : 'is-upcoming'));

    [
      { team: game.away, side: 'away' },
      { team: game.home, side: 'home' }
    ].forEach(function(entry) {
      const team = entry.team || {};
      const panel = el('div', 'soccer-overview-team soccer-overview-team-' + entry.side);

      if (team.logo) {
        const logo = el('img', 'soccer-overview-logo');
        logo.src = team.logo;
        logo.alt = '';
        logo.loading = 'lazy';
        logo.decoding = 'async';
        logo.referrerPolicy = 'no-referrer';
        logo.addEventListener('error', function() { logo.remove(); });
        panel.append(logo);
      } else {
        panel.append(el('span', 'soccer-overview-logo-fallback', String(team.abbr || '—').slice(0, 3)));
      }

      panel.append(
        el('strong', 'soccer-overview-team-name', team.name || team.abbr || 'Team'),
        el('span', 'soccer-overview-abbr', team.abbr || (entry.side === 'away' ? 'AWAY' : 'HOME'))
      );

      const score = game.state === 'pre'
        ? '—'
        : String(team.score === undefined || team.score === null ? '0' : team.score);
      panel.append(el('strong', 'soccer-overview-score', score));
      scoreCard.append(panel);
    });

    const statusWrap = el('div', 'soccer-overview-status-wrap');
    const statusBadge = el('span', 'soccer-overview-status');
    if (game.state === 'in') statusBadge.append(el('span', 'soccer-overview-status-dot'));
    statusBadge.append(document.createTextNode(status));
    statusWrap.append(statusBadge);
    statusWrap.append(el('span', 'soccer-overview-status-caption',
      game.state === 'in' ? 'MATCH IN PROGRESS' : game.state === 'post' ? 'FINAL RESULT' : 'FIXTURE DETAILS'
    ));
    scoreCard.append(statusWrap);
    body.append(scoreCard);

    const details = el('section', 'soccer-overview-details');
    const kickoff = game.date && !Number.isNaN(new Date(game.date).getTime())
      ? new Date(game.date).toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
      : 'Not provided by ESPN';

    [
      ['MATCH STATUS', formatSoccerStatusLabel(game, status), '◷'],
      ['VENUE', game.venue || 'Not provided by ESPN', '⌖'],
      ['BROADCAST', game.broadcast || 'Not provided by ESPN', '▣'],
      ['KICKOFF', kickoff, '◴']
    ].forEach(function(pair) {
      const item = el('div', 'soccer-overview-detail');
      const label = el('span', 'soccer-overview-detail-label');
      label.append(el('span', 'soccer-overview-detail-icon', pair[2]), document.createTextNode(pair[0]));
      item.append(label, el('strong', 'soccer-overview-detail-value', pair[1]));
      details.append(item);
    });
    body.append(details);

    const rows = getSoccerMatchStatRows(game, summary);
    const highlights = rows.filter(function(stat) {
      return /possession|total.*shots|^shots$|shots.*target|shots.*goal|corner/i.test(stat.label);
    }).slice(0, 4);

    if (highlights.length) {
      const section = el('section', 'soccer-overview-highlights');
      section.append(el('div', 'stat-group-title', 'MATCH SNAPSHOT'));
      const grid = el('div', 'soccer-highlight-grid');

      highlights.forEach(function(stat) {
        const item = el('div', 'soccer-highlight-card');
        const valueRow = el('div', 'soccer-highlight-value-row');
        valueRow.append(
          el('strong', 'soccer-highlight-away', stat.away),
          el('span', 'soccer-highlight-separator', '—'),
          el('strong', 'soccer-highlight-home', stat.home)
        );
        item.append(
          el('span', 'soccer-highlight-label', stat.label),
          valueRow
        );

        const awayValue = Number.parseFloat(String(stat.away).replace(/,/g, ''));
        const homeValue = Number.parseFloat(String(stat.home).replace(/,/g, ''));
        if (Number.isFinite(awayValue) && Number.isFinite(homeValue) && awayValue >= 0 && homeValue >= 0 && awayValue + homeValue > 0) {
          const total = awayValue + homeValue;
          const meter = el('div', 'soccer-highlight-meter');
          const awayMeter = el('span', 'soccer-highlight-meter-away');
          const homeMeter = el('span', 'soccer-highlight-meter-home');
          awayMeter.style.width = (awayValue / total * 100).toFixed(1) + '%';
          homeMeter.style.width = (homeValue / total * 100).toFixed(1) + '%';
          meter.append(awayMeter, homeMeter);
          item.append(meter);
        }

        item.append(el('span', 'soccer-highlight-teams',
          (game.away.abbr || 'Away') + ' <-> ' + (game.home.abbr || 'Home')
        ));
        grid.append(item);
      });

      section.append(grid);
      body.append(section);
    }

    const events = summary && summary.soccer && Array.isArray(summary.soccer.keyEvents)
      ? summary.soccer.keyEvents.slice(-4).reverse()
      : [];
    const eventSection = el('section', 'soccer-overview-events');
    eventSection.append(el('div', 'stat-group-title', 'RECENT MATCH EVENTS'));

    if (events.length) {
      const list = el('div', 'soccer-overview-event-grid');
      const eventIcons = {
        goal: '⚽',
        'penalty-goal': '⚽',
        'own-goal': '⚽',
        'yellow-card': '🟨',
        'red-card': '🟥',
        sub: '↔',
        var: '▣',
        offside: '⚑',
        corner: '◈',
        save: '✋',
        shot: '◉',
        foul: '⚑'
      };
      const eventLabels = {
        goal: 'GOAL',
        'penalty-goal': 'PENALTY GOAL',
        'own-goal': 'OWN GOAL',
        'yellow-card': 'YELLOW CARD',
        'red-card': 'RED CARD',
        sub: 'SUBSTITUTION',
        var: 'VAR REVIEW',
        offside: 'OFFSIDE',
        corner: 'CORNER',
        save: 'SAVE',
        shot: 'SHOT',
        foul: 'FOUL'
      };

      events.forEach(function(event) {
        const kind = event.soccerKind || event.kind || 'event';
        const row = el('article', 'soccer-overview-event soccer-overview-event-' + kind);
        const top = el('div', 'soccer-overview-event-top');
        top.append(
          el('span', 'soccer-overview-event-time', event.clock || '—'),
          el('span', 'soccer-overview-event-type', eventLabels[kind] || 'MATCH EVENT')
        );
        row.append(top);

        const player = (event.players && event.players[0]) || null;
        const copy = el('div', 'soccer-overview-event-copy');
        if (player && player.headshot) {
          const image = el('img', 'soccer-overview-event-headshot');
          image.src = player.headshot;
          image.alt = '';
          image.loading = 'lazy';
          image.decoding = 'async';
          image.referrerPolicy = 'no-referrer';
          image.addEventListener('error', function() { image.remove(); });
          copy.append(image);
        }
        const textCopy = el('div', 'soccer-overview-event-text');
        const mainText = event.player || (player && (player.fullName || player.name)) || event.text || 'Match event';
        textCopy.append(el('strong', 'soccer-overview-event-player', mainText));
        const detailText = event.secondaryPlayer
          ? (kind === 'sub' ? 'OFF: ' : 'ASSIST: ') + event.secondaryPlayer
          : (event.text && event.text !== mainText ? event.text : eventLabels[kind] || 'Match event');
        if (detailText) textCopy.append(el('span', 'soccer-overview-event-detail', detailText));
        copy.append(textCopy);
        row.append(copy);

        if (event.teamAbbr) row.append(el('span', 'soccer-overview-event-team', event.teamAbbr));
        list.append(row);
      });
      eventSection.append(list);
    } else {
      eventSection.append(el('div', 'soccer-overview-events-empty', 'No match events have been published for this fixture yet.'));
    }
    body.append(eventSection);
  }

  function renderSoccerStatsPane(game, summary) {
    const body = els.soccerStatsBody;
    body.replaceChildren();

    const rows = getSoccerMatchStatRows(game, summary);

    if (!rows.length) {
      body.append(el(
        'div',
        'empty',
        'ESPN has not published team match statistics for this fixture.'
      ));
      return;
    }

    const heading = el('div', 'soccer-pane-heading');

    heading.append(
      el('span', 'eyebrow', 'MATCH CENTRE'),
      el('h2', '', 'Team Statistics'),
      el(
        'p',
        'hub-subtitle',
        (game.away.name || game.away.abbr) +
          ' vs ' +
          (game.home.name || game.home.abbr)
      )
    );

    body.append(heading);

    const wrap = el('div', 'stat-table-wrap soccer-stats-table-wrap');
    const table = el('table', 'stat-table soccer-stats-table');
    const thead = el('thead');
    const header = el('tr');

    header.append(
      el('th', '', 'STAT'),
      el('th', '', game.away.abbr || 'AWAY'),
      el('th', '', game.home.abbr || 'HOME')
    );

    thead.append(header);
    table.append(thead);

    const tbody = el('tbody');

    rows.forEach(function(stat) {
      const row = el('tr');

      row.append(
        el('th', '', stat.label),
        el('td', '', stat.away),
        el('td', '', stat.home)
      );

      tbody.append(row);
    });

    table.append(tbody);
    wrap.append(table);
    body.append(wrap);
  }

  function renderSoccerLineupsPane(game, summary) {
    const body = els.soccerLineupsBody;
    body.replaceChildren();

    const lineups = summary.soccer && summary.soccer.lineups || {};

    [game.away, game.home].forEach(function(team) {
      const lineup = lineups[team.abbr] ||
        Object.values(lineups).find(function(candidate) {
          return candidate.teamId &&
            String(candidate.teamId) === String(team.id || '');
        });

      const section = el('section', 'soccer-lineup-team');
      const title = el('div', 'soccer-lineup-team-title');

      if (team.logo) {
        const logo = el('img', 'soccer-lineup-team-logo');
        logo.src = team.logo;
        logo.alt = '';
        title.append(logo);
      }

      title.append(
        el('strong', '', team.name || team.abbr),
        el(
          'span',
          '',
          lineup && lineup.formation
            ? 'FORMATION ' + lineup.formation
            : 'FORMATION NOT PROVIDED'
        )
      );

      section.append(title);

      if (!lineup ||
          (!(lineup.starters || []).length &&
           !(lineup.bench || []).length)) {
        section.append(el(
          'div',
          'empty',
          'ESPN has not published the lineup for this team.'
        ));
        body.append(section);
        return;
      }

      function addPlayers(players, label, starter) {
        if (!players || !players.length) return;

        section.append(el('div', 'stat-group-title', label));

        const grid = el('div', 'soccer-lineup-player-grid');

        players.forEach(function(player) {
          const card = el(
            'button',
            'soccer-lineup-player-card' + (starter ? ' starter' : ' substitute')
          );

          card.type = 'button';

          if (player.headshot) {
            const img = el('img', 'soccer-lineup-player-image');
            img.src = player.headshot;
            img.alt = '';
            img.loading = 'lazy';
            img.referrerPolicy = 'no-referrer';
            img.addEventListener('error', function() {
              img.remove();
            });
            card.append(img);
          } else {
            card.append(el(
              'span',
              'soccer-lineup-player-placeholder',
              player.jersey ? '#' + player.jersey : '?'
            ));
          }

          const copy = el('span', 'soccer-lineup-player-copy');

          copy.append(
            el('strong', '', player.name || 'Player'),
            el(
              'span',
              '',
              [
                player.jersey ? '#' + player.jersey : '',
                player.position || '',
                player.subbedOut ? 'Subbed off' : '',
                player.subbedIn ? 'Subbed on' : ''
              ].filter(Boolean).join(' ? ')
            )
          );

          card.append(copy);

          if (player.id) {
            card.title = 'View ' + player.name + "'s player profile";
            card.onclick = function() {
              openPlayerModal('SOCCER', player.id, player.name);
            };
          }

          grid.append(card);
        });

        section.append(grid);
      }

      addPlayers(lineup.starters || [], 'STARTING XI', true);
      addPlayers(lineup.bench || [], 'SUBSTITUTES', false);
      body.append(section);
    });
  }

  function renderSoccerTimelinePane(game, summary) {
    const body = els.soccerTimelineBody;
    body.replaceChildren();

    const soccer = summary.soccer || {};

    let events = Array.isArray(soccer.keyEvents)
      ? soccer.keyEvents.slice()
      : [];

    if (!events.length && summary.pbp && Array.isArray(summary.pbp.plays)) {
      events = summary.pbp.plays.map(function(play) {
        return {
          kind: play.scoring ? 'goal' : 'event',
          clock: play.clock || '',
          teamAbbr: play.teamAbbr || '',
          shooterName: play.shooterName || '',
          player: play.shooterName || '',
          text: play.text || play.type || 'Match event'
        };
      });
    }

    if (!events.length) {
      body.append(el(
        'div',
        'empty',
        'ESPN has not supplied a detailed event timeline for this fixture.'
      ));
      return;
    }

    const heading = el('div', 'soccer-pane-heading');

    heading.append(
      el('span', 'eyebrow', 'MATCH CENTRE'),
      el('h2', '', 'Match Timeline')
    );

    body.append(heading);

    const list = el('div', 'soccer-match-timeline');

    const icons = {
      goal: '?',
      'penalty-goal': '? P',
      'own-goal': '? OG',
      'yellow-card': '??',
      'red-card': '??',
      sub: '??',
      var: '??'
    };

    events.forEach(function(event) {
      const row = el(
        'div',
        'soccer-match-event soccer-event-' + (event.kind || 'event')
      );

      row.append(
        el('span', 'soccer-match-event-clock', event.clock || '?'),
        el('span', 'soccer-match-event-icon', icons[event.kind] || '?')
      );

      const copy = el('div', 'soccer-match-event-copy');

      const primary = event.player ||
        event.shooterName ||
        event.text ||
        'Match event';

      copy.append(
        el('strong', '', primary),
        el('span', 'soccer-match-event-team', event.teamAbbr || '')
      );

      if (event.secondaryPlayer) {
        const detail = event.kind === 'sub'
          ? 'Off: ' + event.secondaryPlayer
          : 'Assist: ' + event.secondaryPlayer;

        copy.append(el('span', 'soccer-match-event-detail', detail));
      } else if (event.text && event.text !== primary) {
        copy.append(el('span', 'soccer-match-event-detail', event.text));
      }

      row.append(copy);
      list.append(row);
    });

    body.append(list);
  }

  function renderSoccerPlayersPane(game, summary) {
    const body = els.soccerPlayersBody;
    body.replaceChildren();

    const teams = [
      { team: game.away, data: getSoccerTeamSummary(summary, game.away) },
      { team: game.home, data: getSoccerTeamSummary(summary, game.home) }
    ];

    let renderedGroups = 0;

    teams.forEach(function(entry) {
      const groups = Array.isArray(entry.data.groups)
        ? entry.data.groups
        : [];

      if (!groups.length) return;

      const section = el('section', 'soccer-player-stats-team');

      section.append(el(
        'div',
        'soccer-player-stats-team-title',
        (entry.team.name || entry.team.abbr) + ' PLAYER STATISTICS'
      ));

      groups.forEach(function(group) {
        const labels = Array.isArray(group.labels) ? group.labels : [];
        const players = Array.isArray(group.rows) ? group.rows : [];

        if (!players.length || !labels.length) return;

        renderedGroups++;

        section.append(el(
          'div',
          'stat-group-title',
          group.name || 'PLAYER MATCH STATS'
        ));

        const wrap = el('div', 'stat-table-wrap soccer-player-stats-wrap');
        const table = el('table', 'stat-table soccer-player-stats-table');
        const thead = el('thead');
        const header = el('tr');

        header.append(el('th', '', 'PLAYER'));

        labels.forEach(function(label) {
          header.append(el('th', '', label));
        });

        thead.append(header);
        table.append(thead);

        const tbody = el('tbody');

        players.forEach(function(player) {
          const row = el('tr', player.id ? 'clickable-row' : '');
          const name = el('td', 'soccer-player-stats-name');

          if (player.headshot) {
            const img = el('img', 'soccer-player-stats-headshot');
            img.src = player.headshot;
            img.alt = '';
            img.loading = 'lazy';
            img.referrerPolicy = 'no-referrer';
            img.addEventListener('error', function() {
              img.remove();
            });
            name.append(img);
          }

          name.append(document.createTextNode(
            player.fullName || player.name || 'Player'
          ));

          row.append(name);

          if (player.didNotPlay || !player.stats || !player.stats.length) {
            const dnp = el('td', 'dnp-text', player.reason || 'DNP');
            dnp.colSpan = Math.max(1, labels.length);
            row.append(dnp);
          } else {
            labels.forEach(function(label, index) {
              const value = player.stats[index];

              row.append(el(
                'td',
                '',
                value === undefined || value === null || value === ''
                  ? '?'
                  : String(value)
              ));
            });
          }

          if (player.id) {
            row.title = 'View ' + (player.fullName || player.name || 'Player');
            row.onclick = function() {
              openPlayerModal(
                'SOCCER',
                player.id,
                player.fullName || player.name
              );
            };
          }

          tbody.append(row);
        });

        table.append(tbody);
        wrap.append(table);
        section.append(wrap);
      });

      body.append(section);
    });

    if (!renderedGroups) {
      const leaders = Array.isArray(summary.leaders)
        ? summary.leaders
        : [];

      if (leaders.length) {
        body.append(el('div', 'stat-group-title', 'MATCH LEADERS'));

        const grid = el('div', 'soccer-match-leaders-grid');

        leaders.forEach(function(leader) {
          const card = el('button', 'soccer-match-leader-card');
          card.type = 'button';

          card.append(
            el('span', 'soccer-match-leader-team', leader.team || ''),
            el('strong', '', leader.name || 'Player'),
            el('span', '', leader.category || 'MATCH LEADER'),
            el(
              'strong',
              'soccer-match-leader-value',
              leader.value || '?'
            )
          );

          if (leader.id) {
            card.onclick = function() {
              openPlayerModal('SOCCER', leader.id, leader.name);
            };
          }

          grid.append(card);
        });

        body.append(grid);
      } else {
        body.append(el(
          'div',
          'empty',
          'ESPN has not published individual player match statistics for this fixture.'
        ));
      }
    }
  }

  function renderSoccerMatchScreen(game, summary) {
    renderSoccerOverview(game, summary);
    renderSoccerStatsPane(game, summary);
    renderSoccerLineupsPane(game, summary);
    renderSoccerTimelinePane(game, summary);
    renderSoccerPlayersPane(game, summary);
  }

  function configureSoccerMatchTabs(game) {
    const isSoccer = game && game.league === 'SOCCER';

    const findTab = function(view) {
      return els.detailTabs.find(function(button) {
        return button.dataset.view === view;
      });
    };

    const box = findTab('box');
    const shots = findTab('shots');
    const pbp = findTab('pbp');
    const prob = findTab('prob');
    const watch = findTab('watch');

    if (box) {
      box.textContent = isSoccer ? 'Overview' : 'Box Score';
    }

    if (shots) {
      shots.hidden = isSoccer || ['MLB', 'UFC'].includes(game.league);
    }

    if (pbp) {
      // Soccer match events are already part of the Overview; avoid a duplicate tab.
      pbp.hidden = isSoccer;
      pbp.textContent = 'Play-by-Play';
    }

    if (isSoccer && state.detailView === 'pbp') {
      setDetailView('box');
    }
    if (prob) prob.hidden = isSoccer || game.league === 'UFC';
    if (watch) watch.hidden = false;

    [
      'soccer-stats',
      'soccer-lineups',
      'soccer-timeline',
      'soccer-players'
    ].forEach(function(view) {
      const button = findTab(view);
      if (button) button.hidden = !isSoccer;
    });

    els.statsDrawer.classList.toggle('soccer-game', isSoccer);
  }

  async function renderSummaryBody(game, summary) {
    if (game.league === 'SOCCER') {
      renderSoccerMatchScreen(game, summary);
      return;
    }
    els.statsBody.replaceChildren();
    const momentum = renderMomentumCard(game, summary);
    if (momentum) els.statsBody.append(momentum);
    if (game.league === 'SOCCER') {
      renderSoccerTeamComparison(game, summary);
      renderSoccerMatchSections(game, summary);
    }
    const teamData = summary.teams && summary.teams[state.activeStatsTeam];

    if (teamData && teamData.groups && teamData.groups.length) {
      if (Array.isArray(teamData.teamStats) && teamData.teamStats.length) {
        const teamSummary = el('section', 'boxscore-team-summary');
        const titleRow = el('div', 'boxscore-team-summary-title-row');
        if (teamData.logo) {
          const teamLogo = el('img', 'boxscore-team-summary-logo');
          teamLogo.src = teamData.logo;
          teamLogo.alt = '';
          teamLogo.loading = 'lazy';
          teamLogo.referrerPolicy = 'no-referrer';
          teamLogo.addEventListener('error', () => teamLogo.remove());
          titleRow.append(teamLogo);
        }
        titleRow.append(el('div', 'boxscore-team-summary-title', `${teamData.name || teamData.abbr || 'TEAM'} TOTALS`));
        teamSummary.append(titleRow);
        const track = el('div', 'boxscore-team-stat-track');
        track.tabIndex = 0;
        track.setAttribute('role', 'region');
        track.setAttribute('aria-label', 'Team totals. Scroll horizontally to view all statistics.');
        for (const stat of teamData.teamStats) {
          const item = el('div', 'boxscore-team-stat');
          item.append(
            el('strong', 'boxscore-team-stat-value', stat.value || '—'),
            el('span', 'boxscore-team-stat-label', stat.label || 'STAT')
          );
          track.append(item);
        }
        teamSummary.append(track);
        els.statsBody.append(teamSummary);
      }
      els.statsBody.append(el('div', 'settings-hint', 'Tap a player for career stats. Swipe sideways across the stat columns to see every value.'));
      for (const grp of teamData.groups) {
        els.statsBody.append(el('div', 'stat-group-title', grp.name));
        if ((grp.labels || []).length > 5) {
          const scrollHint = el('div', 'stat-scroll-hint');
          scrollHint.append(
            el('span', '', 'PLAYER STATS'),
            el('span', '', 'Swipe or scroll sideways for every stat  ↔')
          );
          els.statsBody.append(scrollHint);
        }
        const wrap = el('div', 'stat-table-wrap compact-stat-scroll');
        wrap.tabIndex = 0;
        wrap.setAttribute('role', 'region');
        wrap.setAttribute('aria-label', `${grp.name} player statistics. Scroll horizontally to view all columns.`);
        const table = el('table', 'stat-table compact-stat-table');
        table.setAttribute('aria-label', `${grp.name} player box score`);
        // Pin a readable player column and give every stat its own fixed-width cell.
        // The complete table remains horizontally scrollable instead of clipping values.
        const statLabels = Array.isArray(grp.labels) ? grp.labels : [];

        // Adapt live and completed box scores to larger displays.
        const wideBoxscore = window.innerWidth >= 1000;
        const availableWidth = Math.max(
          640,
          els.statsBody.clientWidth || (window.innerWidth - 48)
        );

        const playerColumnWidth = wideBoxscore
          ? Math.max(220, Math.min(360, Math.round(availableWidth * 0.20)))
          : 132;

        const statColumnWidth = wideBoxscore && statLabels.length
          ? Math.max(
              60,
              Math.min(
                126,
                Math.floor((availableWidth - playerColumnWidth) / statLabels.length)
              )
            )
          : 46;
        table.style.width = `max(100%, ${playerColumnWidth + statLabels.length * statColumnWidth}px)`;
        table.style.minWidth = `${playerColumnWidth + statLabels.length * statColumnWidth}px`;
        table.style.setProperty('--boxscore-player-column-width', `${playerColumnWidth}px`);
        table.style.setProperty('--boxscore-stat-column-width', `${statColumnWidth}px`);
        const colgroup = document.createElement('colgroup');
        const playerCol = document.createElement('col');
        playerCol.style.width = `${playerColumnWidth}px`;
        colgroup.append(playerCol);
        for (const _label of statLabels) {
          const statCol = document.createElement('col');
          statCol.style.width = `${statColumnWidth}px`;
          colgroup.append(statCol);
        }
        table.append(colgroup);

        const thead = el('thead');
        const htr = el('tr');
        htr.append(el('th', '', 'PLAYER'));
        for (const lb of grp.labels) htr.append(el('th', '', lb));
        thead.append(htr);
        table.append(thead);

        const tbody = el('tbody');

        /*
         * Live player sorting:
         * If this stat group contains a PTS/POINTS column,
         * put the highest scorer first.
         *
         * DNP players always stay at the bottom.
         */
        const ptsIndex = (grp.labels || []).findIndex((label) => {
          const normalized = String(label || '')
            .trim()
            .toUpperCase()
            .replace(/[^A-Z]/g, '');

          return normalized === 'PTS' ||
                 normalized === 'POINTS' ||
                 normalized === 'POINT';
        });

        const sortedRows = Array.isArray(grp.rows)
          ? grp.rows.map((player, originalIndex) => ({
              player,
              originalIndex
            })).sort((a, b) => {
              const pa = a.player;
              const pb = b.player;

              const aDnp = !!pa.didNotPlay || !pa.stats || !pa.stats.length;
              const bDnp = !!pb.didNotPlay || !pb.stats || !pb.stats.length;

              if (aDnp !== bDnp) {
                return aDnp ? 1 : -1;
              }

              if (ptsIndex < 0) {
                return a.originalIndex - b.originalIndex;
              }

              const parsePoints = (player) => {
                if (!player || !Array.isArray(player.stats)) return -Infinity;

                const raw = player.stats[ptsIndex];

                if (raw === undefined || raw === null || raw === '') {
                  return -Infinity;
                }

                const cleaned = String(raw)
                  .replace(/,/g, '')
                  .replace(/[^\d.-]/g, '');

                const value = Number(cleaned);

                return Number.isFinite(value) ? value : -Infinity;
              };

              const pointsA = parsePoints(pa);
              const pointsB = parsePoints(pb);

              if (pointsA !== pointsB) {
                return pointsB - pointsA;
              }

              return a.originalIndex - b.originalIndex;
            })
            .map((item) => item.player)
          : [];

        for (const p of sortedRows) {
          const tr = el('tr', p.id ? 'clickable-row' : '');
          if (p.id) {
            tr.title = 'Click for player profile and career statistics';
            tr.onclick = () => openPlayerModal(game.league, p.id, p.fullName || p.name);
          }
          const nameTd = el('td', 'boxscore-player-cell');
          if (p.headshot) {
            const img = el('img', 'boxscore-headshot');
            img.src = p.headshot;
            img.alt = '';
            img.loading = 'lazy';
            img.referrerPolicy = 'no-referrer';
            img.addEventListener('error', () => img.remove());
            nameTd.append(img);
          } else {
            nameTd.append(el('span', 'boxscore-headshot boxscore-headshot-placeholder', ''));
          }
          const identity = el('span', 'boxscore-player-identity');
          const nameLine = el('span', 'boxscore-player-name');
          const fullPlayerName = p.fullName || p.name || 'Player';
          const compactPlayerName = fullPlayerName.trim().split(/\s+/).length > 1
            ? `${fullPlayerName.trim().split(/\s+/)[0].charAt(0)}. ${fullPlayerName.trim().split(/\s+/).slice(1).join(' ')}`
            : fullPlayerName;
          nameLine.append(document.createTextNode(compactPlayerName));
          nameLine.title = fullPlayerName;
          if (p.jersey) nameLine.append(el('span', 'boxscore-jersey', '#' + p.jersey));
          if (p.active && game.state === 'in') {
            const onCourtDot = el('span', 'on-court-dot');
            onCourtDot.title = 'Currently on court';
            nameLine.append(onCourtDot);
          }
          identity.append(nameLine);
          identity.append(el('span', 'boxscore-player-meta', [p.position].filter(Boolean).join(' · ') || 'Player'));
          nameTd.append(identity);
          tr.append(nameTd);

          if (p.didNotPlay || !p.stats || !p.stats.length) {
            const dnpTd = el('td', 'dnp-text', p.reason || 'DNP');
            dnpTd.colSpan = Math.max(1, grp.labels.length);
            tr.append(dnpTd);
          } else {
            for (const val of p.stats) {
              tr.append(el('td', '', val));
            }
          }
          tbody.append(tr);
        }
        table.append(tbody);
        wrap.append(table);
        els.statsBody.append(wrap);
      }

      // Put the injury report at the very bottom of the selected team's
      // box-score / roster area.
      renderGameInjuryReport(game, summary);

      return;
    }

    await renderPreGameOrFallback(game, 'Live box score populates at tip-off / kickoff.');
  }

  /* ---------------------------------------------------------------- */
  /* Interactive NBA Shot Chart & NFL Drive Chart                      */
  /* ---------------------------------------------------------------- */
  function animateShotFromMarker(svg, cx, cy, shooterName) {
    if (!svg) return;

    // Remove an existing animation so hovering again restarts it cleanly.
    const oldBall = svg.querySelector('.shot-animation-ball');
    if (oldBall) oldBall.remove();

    const ns = 'http://www.w3.org/2000/svg';
    const ball = document.createElementNS(ns, 'circle');

    ball.setAttribute('class', 'shot-animation-ball');
    ball.setAttribute('cx', String(cx));
    ball.setAttribute('cy', String(cy));
    ball.setAttribute('r', '5');
    ball.setAttribute('fill', '#ffffff');
    ball.setAttribute('stroke', '#ff6b35');
    ball.setAttribute('stroke-width', '2');
    ball.style.pointerEvents = 'none';

    svg.appendChild(ball);

    const startX = cx;
    const startY = cy;
    const endX = 250;
    const endY = 52.5;
    const duration = 650;
    const startTime = performance.now();

    function easeOut(t) {
      return 1 - Math.pow(1 - t, 3);
    }

    function frame(now) {
      if (!ball.isConnected) return;

      const progress = Math.min(1, (now - startTime) / duration);
      const eased = easeOut(progress);

      const x = startX + (endX - startX) * eased;
      const baseY = startY + (endY - startY) * eased;

      // Small arc so the ball visibly travels toward the rim.
      const arc = Math.sin(progress * Math.PI) * -45;

      ball.setAttribute('cx', String(x));
      ball.setAttribute('cy', String(baseY + arc));

      if (progress < 1) {
        requestAnimationFrame(frame);
      } else {
        setTimeout(() => {
          if (ball.isConnected) ball.remove();
        }, 180);
      }
    }

    requestAnimationFrame(frame);
  }
  function renderShotChart(game, summary) {
    els.shotsToolbar.replaceChildren();
    els.shotsBody.replaceChildren();

    const pbp = (summary && summary.pbp) || { kind: 'none', shots: [], drives: [] };

    if (['NFL','CFB'].includes(game.league)) {
      renderNflDriveChart(game, pbp);
      return;
    }

    const allShots = pbp.shots || [];
    if (!allShots.length) {
      const empty = el('div', 'empty');
      empty.append(
        el('strong', '', 'Shot Chart Not Yet Available'),
        document.createTextNode('Live basketball court shot coordinates populate automatically as shots are taken.')
      );
      els.shotsBody.append(empty);
      return;
    }

    // Team Filter Pills (All / Away / Home)
    const teamSwitch = el('div', 'league-mini-switch');
    for (const opt of [
      { key: 'ALL', label: 'Both' },
      { key: game.away.abbr, label: game.away.abbr },
      { key: game.home.abbr, label: game.home.abbr }
    ]) {
      const btn = el('button', 'mini-tab' + (state.shotFilterTeam === opt.key ? ' active' : ''), opt.label);
      btn.type = 'button';
      btn.onclick = () => {
        state.shotFilterTeam = opt.key;
        state.shotFilterPlayer = 'ALL';
        renderShotChart(game, summary);
      };
      teamSwitch.append(btn);
    }

    // Player Filter Select
    const playerSelect = el('select', 'glass-select');
    playerSelect.append(new Option('All Players', 'ALL'));
    const shooters = new Map();
    for (const s of allShots) {
      if (state.shotFilterTeam !== 'ALL' && s.teamAbbr !== state.shotFilterTeam) continue;
      if (s.shooterName) shooters.set(s.shooterName, (shooters.get(s.shooterName) || 0) + 1);
    }
    Array.from(shooters.entries())
      .sort((a, b) => b[1] - a[1])
      .forEach(([name, count]) => {
        playerSelect.append(new Option(`${name} (${count})`, name));
      });
    playerSelect.value = shooters.has(state.shotFilterPlayer) ? state.shotFilterPlayer : 'ALL';
    playerSelect.onchange = (e) => {
      state.shotFilterPlayer = e.target.value;
      renderShotChart(game, summary);
    };

    els.shotsToolbar.append(teamSwitch, playerSelect);

    // Filter shots
    const filtered = allShots.filter((s) => {
      if (state.shotFilterTeam !== 'ALL' && s.teamAbbr !== state.shotFilterTeam) return false;
      if (state.shotFilterPlayer !== 'ALL' && s.shooterName !== state.shotFilterPlayer) return false;
      if (state.shotFilterResult === 'MADE' && !s.made) return false;
      if (state.shotFilterResult === 'MISS' && s.made) return false;
      return true;
    });

    const makes = filtered.filter((s) => s.made).length;
    const total = filtered.length;
    const fgPct = total ? ((makes / total) * 100).toFixed(1) + '%' : '0.0%';

    const threes = filtered.filter((s) => s.pointsAttempted === 3);
    const threeMakes = threes.filter((s) => s.made).length;
    const threePct = threes.length ? ((threeMakes / threes.length) * 100).toFixed(1) + '%' : '0.0%';

    // Summary Bar
    const summaryStrip = el('div', 'shot-summary-strip');
    summaryStrip.append(
      el('span', 'shot-stat-pill', `FG: ${makes}/${total} (${fgPct})`),
      el('span', 'shot-stat-pill', `3PT: ${threeMakes}/${threes.length} (${threePct})`)
    );
    els.shotsBody.append(summaryStrip);

    // SVG Half-Court Canvas (50ft wide x 47ft half-court)
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 500 470');
    svg.setAttribute('class', 'shot-court-svg');

    const courtMarkup = `
      <rect x="10" y="10" width="480" height="450" rx="12" fill="rgba(10,14,22,0.55)" stroke="rgba(255,255,255,0.22)" stroke-width="2"/>
      <!-- Paint / Key -->
      <rect x="170" y="10" width="160" height="190" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.22)" stroke-width="1.8"/>
      <!-- Free throw circle -->
      <circle cx="250" cy="200" r="60" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="1.8"/>
      <!-- Restricted area arc -->
      <path d="M 210 52 A 40 40 0 0 0 290 52" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="1.8"/>
      <!-- Backboard & Rim -->
      <line x1="220" y1="40" x2="280" y2="40" stroke="rgba(255,255,255,0.65)" stroke-width="3"/>
      <circle cx="250" cy="52.5" r="9" fill="none" stroke="#ff6b35" stroke-width="2.5"/>
      <!-- 3-Point Line -->
      <line x1="30" y1="10" x2="30" y2="140" stroke="rgba(255,255,255,0.28)" stroke-width="2"/>
      <line x1="470" y1="10" x2="470" y2="140" stroke="rgba(255,255,255,0.28)" stroke-width="2"/>
      <path d="M 30 140 A 237.5 237.5 0 0 0 470 140" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="2"/>
      <!-- Half court arc -->
      <path d="M 190 460 A 60 60 0 0 1 310 460" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="1.5"/>
    `;
    svg.innerHTML = courtMarkup;

    // Compact selected-shot card: defaults to the newest filtered attempt and
    // updates whenever the user hovers over or selects another court marker.
    const shotDetail = el('section', 'shot-detail-card');
    shotDetail.setAttribute('aria-live', 'polite');

    function showShotDetail(shot) {
      shotDetail.replaceChildren();
      if (!shot) {
        shotDetail.append(el('span', 'shot-detail-empty', 'Select a shot to see the shooter and result.'));
        return;
      }

      const portrait = el('div', 'shot-detail-portrait');
      const initials = String(shot.shooterName || 'Player')
        .split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
      const fallback = el('span', 'shot-detail-initials', initials || 'P');
      portrait.append(fallback);

      const headshotCandidates = Array.from(new Set([
        shot.shooterHeadshot,
        ...(Array.isArray(shot.shooterHeadshotCandidates) ? shot.shooterHeadshotCandidates : [])
      ].filter((url) => typeof url === 'string' && /^https:\/\//i.test(url))));
      if (headshotCandidates.length) {
        const img = el('img', 'shot-detail-headshot');
        img.alt = `${shot.shooterName || 'Player'} headshot`;
        img.loading = 'eager';
        img.decoding = 'async';
        img.referrerPolicy = 'strict-origin-when-cross-origin';
        let candidateIndex = 0;
        img.onerror = () => {
          candidateIndex += 1;
          if (candidateIndex < headshotCandidates.length) {
            img.src = headshotCandidates[candidateIndex];
          } else {
            img.remove();
          }
        };
        img.src = headshotCandidates[candidateIndex];
        portrait.append(img);
      }

      const copy = el('div', 'shot-detail-copy');
      const name = shot.shooterName || 'Unknown shooter';
      const playerName = el('div', 'shot-detail-player', name);
      playerName.title = name;
      const meta = [shot.teamAbbr, shot.period ? periodLabel(shot.period) : '', shot.clock]
        .filter(Boolean).join(' · ');
      copy.append(playerName, el('div', 'shot-detail-meta', meta || 'Shot attempt'));

      const resultText = shot.made ? `MADE · ${shot.pointsAttempted || 2}PT` : `MISSED · ${shot.pointsAttempted || 2}PT`;
      const result = el('span', 'shot-detail-result ' + (shot.made ? 'made' : 'miss'), resultText);
      const description = el('div', 'shot-detail-description', shot.text || resultText);
      shotDetail.append(portrait, copy, result, description);

      if (shot.shooterId) {
        shotDetail.classList.add('has-player');
        shotDetail.title = `Open ${name}'s player profile`;
        shotDetail.onclick = () => openPlayerModal(game.league, shot.shooterId, name);
      } else {
        shotDetail.classList.remove('has-player');
        shotDetail.onclick = null;
        shotDetail.removeAttribute('title');
      }
    }

    showShotDetail(filtered.length ? filtered[filtered.length - 1] : null);

    for (const s of filtered) {
      // Normalize ESPN half-court coordinates (typically x: 0..50, y: 0..47 or centered -25..25)
      let rawX = s.coord.x;
      let rawY = s.coord.y;
      let cx, cy;

      if (rawX >= -26 && rawX <= 26 && rawX < 0) {
        cx = 250 + rawX * 10;
      } else if (rawX <= 50) {
        cx = rawX * 10;
      } else {
        cx = 250 + (rawX - 250);
      }

      if (rawY > 47 && rawY <= 94) {
        rawY = 94 - rawY;
      }
      cy = 52.5 + rawY * 9.2;

      cx = Math.max(18, Math.min(482, cx));
      cy = Math.max(22, Math.min(448, cy));

      const gNode = document.createElementNS(ns, 'g');
      gNode.setAttribute('class', 'shot-marker ' + (s.made ? 'made' : 'miss'));

      if (s.made) {
        const c = document.createElementNS(ns, 'circle');
        c.setAttribute('cx', String(cx));
        c.setAttribute('cy', String(cy));
        c.setAttribute('r', '6');
        c.setAttribute('fill', '#30d158');
        c.setAttribute('fill-opacity', '0.88');
        c.setAttribute('stroke', '#ffffff');
        c.setAttribute('stroke-width', '1.4');
        gNode.appendChild(c);
      } else {
        const size = 4.6;
        const l1 = document.createElementNS(ns, 'line');
        l1.setAttribute('x1', String(cx - size));
        l1.setAttribute('y1', String(cy - size));
        l1.setAttribute('x2', String(cx + size));
        l1.setAttribute('y2', String(cy + size));
        l1.setAttribute('stroke', '#ff453a');
        l1.setAttribute('stroke-width', '2.2');
        l1.setAttribute('stroke-linecap', 'round');

        const l2 = document.createElementNS(ns, 'line');
        l2.setAttribute('x1', String(cx + size));
        l2.setAttribute('y1', String(cy - size));
        l2.setAttribute('x2', String(cx - size));
        l2.setAttribute('y2', String(cy + size));
        l2.setAttribute('stroke', '#ff453a');
        l2.setAttribute('stroke-width', '2.2');
        l2.setAttribute('stroke-linecap', 'round');
        gNode.append(l1, l2);
      }

      const resultLabel = s.made ? `Made ${s.pointsAttempted || 2}-point shot` : `Missed ${s.pointsAttempted || 2}-point shot`;
      const desc = `${s.shooterName || s.teamAbbr || 'Unknown shooter'} · ${resultLabel}`;
      gNode.setAttribute('tabindex', '0');
      gNode.setAttribute('role', 'button');
      gNode.setAttribute('aria-label', desc);
      gNode.setAttribute('title', desc);
      const selectShot = () => showShotDetail(s);
      gNode.addEventListener('mouseenter', () => {
        showShotDetail(s);
        // Only made shots animate.
        if (s.made) {
          animateShotFromMarker(svg, cx, cy, s.shooterName || s.teamAbbr || 'Shot');
        }
      });
      gNode.addEventListener('focus', selectShot);
      gNode.addEventListener('click', selectShot);
      gNode.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          selectShot();
        }
      });

      svg.appendChild(gNode);
    }

    const legend = el('div', 'shot-legend');
    legend.innerHTML = `<span class="legend-made">● Made (${makes})</span><span class="legend-miss">\u2715 Missed (${total - makes})</span>`;

    els.shotsBody.append(shotDetail, svg, legend);

    // --------------------------------------------------------
    // Latest-shot animation
    //
    // When the chart refreshes, animate a basketball from the
    // newest shot location toward the rim and show who shot it.
    // --------------------------------------------------------

    const latestShot = filtered.length ? filtered[filtered.length - 1] : null;

    if (latestShot && latestShot.coord) {
      let rawX = latestShot.coord.x;
      let rawY = latestShot.coord.y;

      let ballX;
      let ballY;

      if (rawX >= -26 && rawX <= 26 && rawX < 0) {
        ballX = 250 + rawX * 10;
      } else if (rawX <= 50) {
        ballX = rawX * 10;
      } else {
        ballX = 250 + (rawX - 250);
      }

      if (rawY > 47 && rawY <= 94) {
        rawY = 94 - rawY;
      }

      ballY = 52.5 + rawY * 9.2;

      ballX = Math.max(18, Math.min(482, ballX));
      ballY = Math.max(22, Math.min(448, ballY));

      const startX = ballX;
      const startY = ballY;

      // Ball starts at the actual shot location and travels
      // toward the rim.
      const endX = 250;
      const endY = 52.5;

      const ball = document.createElementNS(ns, 'circle');
      ball.setAttribute('class', 'shot-animation-ball');
      ball.setAttribute('cx', String(startX));
      ball.setAttribute('cy', String(startY));
      ball.setAttribute('r', '7');
      ball.setAttribute('fill', '#ffffff');
      ball.setAttribute('stroke', '#ff6b35');
      ball.setAttribute('stroke-width', '2');

      const ballText = document.createElementNS(ns, 'text');
      ballText.setAttribute('class', 'shot-animation-name');
      ballText.setAttribute('x', String(startX));
      ballText.setAttribute('y', String(Math.max(18, startY - 14)));
      ballText.setAttribute('text-anchor', 'middle');
      ballText.textContent =
        latestShot.shooterName ||
        latestShot.text ||
        'Shot';

      svg.appendChild(ball);
      svg.appendChild(ballText);

      const startTime = performance.now();
      const duration = 850;

      function animateShot(now) {
        const elapsed = now - startTime;
        const rawProgress = Math.min(1, elapsed / duration);

        // Ease-out motion.
        const p = 1 - Math.pow(1 - rawProgress, 3);

        // Give the ball a small arc.
        const arc = Math.sin(p * Math.PI) * -55;

        const x = startX + (endX - startX) * p;
        const y =
          startY +
          (endY - startY) * p +
          arc;

        ball.setAttribute('cx', String(x));
        ball.setAttribute('cy', String(y));

        ballText.setAttribute('x', String(x));
        ballText.setAttribute('y', String(y - 14));

        const scale = 1 + Math.sin(p * Math.PI) * 0.35;
        ball.setAttribute('r', String(7 * scale));

        if (rawProgress < 1) {
          requestAnimationFrame(animateShot);
        } else {
          ball.remove();
          ballText.remove();

          // Briefly emphasize the newest shot marker.
          const markers = svg.querySelectorAll('.shot-marker');
          const newestMarker = markers[markers.length - 1];

          if (newestMarker) {
            newestMarker.classList.add('shot-newest');

            setTimeout(() => {
              newestMarker.classList.remove('shot-newest');
            }, 900);
          }
        }
      }

      requestAnimationFrame(animateShot);
    }
  }

  function renderNflDriveChart(game, pbp) {
    const drives = pbp.drives || [];
    if (!drives.length) {
      els.shotsBody.append(el('div', 'empty', 'Drive chart populates once kickoff begins.'));
      return;
    }
    els.shotsBody.append(el('div', 'stat-group-title', 'Football Drive Progress & Scoring Summary'));
    for (const dr of drives.slice().reverse()) {
      const card = el('div', 'pbp-row' + (dr.isScore ? ' scoring' : ''));
      card.append(
        el('div', 'pbp-meta', `${dr.teamAbbr} · ${dr.result}`),
        el('div', 'pbp-text', dr.description || `${dr.plays.length} plays`)
      );
      els.shotsBody.append(card);
    }
  }

  /* ---------------------------------------------------------------- */
  /* Play-by-Play Renderer                                             */
  /* ---------------------------------------------------------------- */
  function pbpPlayersForPlay(play) {
    const players = Array.isArray(play && play.players) ? play.players.slice() : [];
    if (!players.length && play && play.shooterName) {
      players.push({
        id: String(play.shooterId || ''),
        name: play.shooterName,
        fullName: play.shooterName,
        role: '',
        position: '',
        teamAbbr: play.teamAbbr || '',
        headshot: play.shooterHeadshot || '',
        headshotCandidates: Array.isArray(play.shooterHeadshotCandidates) ? play.shooterHeadshotCandidates : []
      });
    }
    const seen = new Set();
    return players.filter((player) => {
      const name = String(player && (player.fullName || player.name) || '').trim();
      const key = String(player && player.id || name).toLowerCase();
      if (!name || seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 6);
  }

  function pbpActionLabel(play, game) {
    const text = [play && play.type, play && play.text].filter(Boolean).join(' ').toLowerCase();
    if (game && game.league === 'SOCCER') {
      const kind = String(play && (play.soccerKind || play.kind) || '');
      if (kind === 'own-goal' || /own goal/.test(text)) return 'OWN GOAL';
      if (kind === 'penalty-goal' || /penalty.{0,20}(goal|scored)|penalty goal/.test(text)) return 'PENALTY GOAL';
      if (kind === 'goal' || /\bgoal\b|scores?\b/.test(text)) return 'GOAL';
      if (kind === 'red-card' || /red card|second yellow/.test(text)) return 'RED CARD';
      if (kind === 'yellow-card' || /yellow card/.test(text)) return 'YELLOW CARD';
      if (kind === 'sub' || /substitution|substituted|comes on|replaced by/.test(text)) return 'SUBSTITUTION';
      if (kind === 'var' || /\bvar\b|video assistant/.test(text)) return 'VAR REVIEW';
      if (kind === 'offside' || /offside/.test(text)) return 'OFFSIDE';
      if (kind === 'corner' || /corner/.test(text)) return 'CORNER';
      if (kind === 'save' || /save|saved/.test(text)) return 'SAVE';
      if (kind === 'shot' || /shot|attempt/.test(text)) return 'SHOT';
      if (kind === 'foul' || /foul|free kick/.test(text)) return 'FOUL';
      return 'MATCH EVENT';
    }
    if ((play && play.touchdown) || /touchdown/.test(text)) return 'TOUCHDOWN';
    if ((play && play.turnover) || /intercept|fumble|turnover/.test(text)) return 'TURNOVER';
    if (/sack/.test(text)) return 'SACK';
    if ((play && play.penalty) || /penalty|penalized/.test(text)) return 'PENALTY';
    if (/field goal/.test(text)) return 'FIELD GOAL';
    if (/punt/.test(text)) return 'PUNT';
    if (/kickoff/.test(text)) return 'KICKOFF';
    if (/pass|incomplete|complete/.test(text)) return 'PASS PLAY';
    if (/rush|run for|rushing/.test(text)) return 'RUSH';
    if (/rebound/.test(text)) return 'REBOUND';
    if (/assist/.test(text)) return 'ASSIST';
    if (/steal/.test(text)) return 'STEAL';
    if (/block/.test(text)) return 'BLOCK';
    if (/foul/.test(text)) return 'FOUL';
    if (/substitution|enters the game|leaves the game/.test(text)) return 'SUBSTITUTION';
    if (play && play.shooting) return play.made ? 'MADE SHOT' : 'SHOT ATTEMPT';
    const type = String(play && play.type || '').trim();
    if (type) return type.toUpperCase().slice(0, 26);
    return game && game.league === 'NFL' ? 'PLAY' : 'GAME ACTION';
  }

  function createPbpAvatar(player, sizeClass) {
    const avatar = el('span', 'pbp-player-avatar' + (sizeClass ? ' ' + sizeClass : ''));
    const name = String(player && (player.fullName || player.name) || 'Player');
    const fallback = el('span', 'pbp-avatar-fallback', playerInitials(name));
    avatar.append(fallback);
    const candidates = Array.from(new Set([
      player && player.headshot,
      ...(Array.isArray(player && player.headshotCandidates) ? player.headshotCandidates : [])
    ].filter((url) => typeof url === 'string' && /^https:\/\//i.test(url))));
    if (!candidates.length) return avatar;

    const img = el('img', 'pbp-avatar-image');
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.referrerPolicy = 'strict-origin-when-cross-origin';
    let candidateIndex = 0;
    img.onload = () => { fallback.hidden = true; };
    img.onerror = () => {
      candidateIndex += 1;
      if (candidateIndex < candidates.length) img.src = candidates[candidateIndex];
      else img.hidden = true;
    };
    img.src = candidates[candidateIndex];
    avatar.append(img);
    return avatar;
  }

  function createPbpPlayerCard(player, game, compact) {
    const name = String(player && (player.fullName || player.name) || 'Player');
    const button = el('button', compact ? 'pbp-player-chip compact' : 'pbp-player-chip');
    button.type = 'button';
    button.disabled = !player || !player.id;
    button.title = player && player.id ? "Open " + name + "'s player profile" : name;
    button.setAttribute('aria-label', name + (player && (player.role || player.position) ? ', ' + (player.role || player.position) : ''));
    button.append(createPbpAvatar(player || {}, compact ? 'small' : 'large'));
    const copy = el('span', 'pbp-player-card-copy');
    const playerName = el('strong', 'pbp-player-card-name', name);
    playerName.title = name;
    const meta = [
      player && (player.role || player.position),
      player && player.teamAbbr
    ].filter(Boolean).join(' · ');
    copy.append(playerName, el('span', 'pbp-player-card-meta', meta || 'PLAYER'));
    button.append(copy);
    if (player && player.id) {
      button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        openPlayerModal(game.league, player.id, name);
      });
    }
    return button;
  }

  function renderPbpFocusCard(container, play, game, drive, isLatest) {
    container.replaceChildren();
    if (!play) {
      container.append(el('div', 'pbp-featured-empty', 'Select a play to view the players involved.'));
      return;
    }

    const participants = pbpPlayersForPlay(play);
    const teamAbbr = play.teamAbbr || (drive && drive.teamAbbr) || '';
    const top = el('div', 'pbp-featured-heading');
    const headingCopy = el('div', 'pbp-featured-heading-copy');
    headingCopy.append(
      el('span', 'pbp-featured-eyebrow', isLatest && game.state === 'in' ? 'LATEST PLAY' : 'PLAY DETAIL'),
      el('strong', 'pbp-featured-action', pbpActionLabel(play, game))
    );
    const time = (game.league === 'SOCCER'
      ? [play.clock, teamAbbr]
      : [play.period ? periodLabel(play.period) : '', play.clock, teamAbbr])
      .filter(Boolean).join(' · ');
    top.append(headingCopy, el('span', 'pbp-featured-time', time || 'PLAY LOG'));
    container.append(top);
    container.append(el('div', 'pbp-featured-description', play.text || play.type || 'Play description unavailable.'));
    if (play.substitution) {
      const on = play.substitution.on;
      const off = play.substitution.off;
      const playerName = (value) => value && typeof value === 'object' ? (value.fullName || value.name || 'Player') : String(value || '');
      const details = [on ? 'IN: ' + playerName(on) : '', off ? 'OUT: ' + playerName(off) : ''].filter(Boolean).join(' · ');
      if (details) container.append(el('div', 'pbp-featured-context substitution-detail', details));
    }

    if (participants.length) {
      const playerGrid = el('div', 'pbp-featured-players');
      participants.slice(0, game.league === 'NFL' || game.league === 'CFB' ? 4 : 3)
        .forEach((player) => playerGrid.append(createPbpPlayerCard(player, game, false)));
      container.append(playerGrid);
    } else {
      container.append(el('div', 'pbp-featured-no-players', 'ESPN did not identify a player for this action.'));
    }

    // NBA made field goals and Soccer goals get explicit attribution only
    // when an assister is present in ESPN's event participants.
    const isNbaMadeShot = game.league === 'NBA' && play.shooting && play.made;
    const isSoccerGoal = game.league === 'SOCCER' && play.soccerKind === 'goal';
    if (isNbaMadeShot || isSoccerGoal) {
      const assistLine = el('div', 'pbp-assist-line ' + (play.assistStatus || 'unknown'));
      if (Array.isArray(play.assistedBy) && play.assistedBy.length) {
        assistLine.append(el('span', 'pbp-assist-label', game.league === 'SOCCER' ? 'ASSIST' : 'ASSISTED BY'));
        const assistPlayers = el('div', 'pbp-assist-players');
        play.assistedBy.slice(0, 2).forEach((player) => {
          assistPlayers.append(createPbpPlayerCard(player, game, true));
        });
        assistLine.append(assistPlayers);
      } else if (isNbaMadeShot && play.assistStatus === 'unassisted') {
        assistLine.append(el('span', 'pbp-assist-label', 'UNASSISTED'));
      } else {
        assistLine.append(el('span', 'pbp-assist-label muted', 'ASSIST NOT LISTED BY ESPN'));
      }
      container.append(assistLine);
    }

    const context = [];
    if (play.situation) context.push(play.situation);
    if (play.yardLine !== null && play.yardLine !== undefined && Number.isFinite(Number(play.yardLine)) &&
        (game.league === 'NFL' || game.league === 'CFB')) context.push('YARD LINE ' + play.yardLine);
    if (drive && drive.result) context.push(drive.result);
    if (drive && drive.description && !context.includes(drive.description)) context.push(drive.description);
    if (context.length) container.append(el('div', 'pbp-featured-context', context.join(' · ')));

    if (play.awayScore !== null && play.awayScore !== undefined && play.homeScore !== null && play.homeScore !== undefined) {
      container.append(el('div', 'pbp-featured-score', game.away.abbr + ' ' + play.awayScore + ' — ' + game.home.abbr + ' ' + play.homeScore));
    }
  }

  function buildPlayRow(play, game, onFocus, drive) {
    const row = el('article', 'pbp-row' + (play.scoring ? ' scoring' : '') + (play.turnover ? ' turnover' : ''));
    row.tabIndex = 0;
    row.setAttribute('aria-label', [play.clock, pbpActionLabel(play, game), play.text].filter(Boolean).join(' · '));
    const top = el('div', 'pbp-row-heading');
    const period = game.league === 'SOCCER' ? '' : (play.period ? periodLabel(play.period) : (drive && drive.period ? periodLabel(drive.period) : ''));
    const meta = el('div', 'pbp-meta', [period, play.clock, play.teamAbbr || (drive && drive.teamAbbr) || ''].filter(Boolean).join(' · '));
    const tag = el('span', 'pbp-action-tag' + (play.scoring ? ' scoring' : '') + (play.turnover ? ' turnover' : ''), pbpActionLabel(play, game));
    top.append(meta, tag);
    row.append(top, el('div', 'pbp-text', play.text || play.type || 'Play event'));

    const participants = pbpPlayersForPlay(play);
    if (participants.length) {
      const playerStrip = el('div', 'pbp-row-players');
      participants.slice(0, 3).forEach((player) => playerStrip.append(createPbpPlayerCard(player, game, true)));
      if (participants.length > 3) playerStrip.append(el('span', 'pbp-more-players', '+' + (participants.length - 3)));
      row.append(playerStrip);
    }
    if (game.league === 'SOCCER' && play.soccerKind === 'sub' && play.substitution) {
      const subLine = el('div', 'pbp-row-assist substitution-detail');
      subLine.append(el('span', 'pbp-assist-label', 'ON'), el('strong', '', play.substitution.on || play.playerOn || play.shooterName || 'Player unavailable'));
      subLine.append(el('span', 'pbp-assist-label', 'OFF'), el('strong', '', play.substitution.off || play.playerOff || play.secondaryPlayer || 'Player unavailable'));
      row.append(subLine);
    }
    if (game.league === 'SOCCER' && ['goal','penalty-goal'].includes(play.soccerKind) &&
        Array.isArray(play.assistedBy) && play.assistedBy.length) {
      const assistTag = el('div', 'pbp-row-assist');
      assistTag.append(el('span', 'pbp-assist-label', 'ASSIST'));
      play.assistedBy.slice(0, 1).forEach((player) => assistTag.append(createPbpPlayerCard(player, game, true)));
      row.append(assistTag);
    }
    if (['NBA','CBB'].includes(game.league) && play.substitution && (play.substitution.on || play.substitution.off)) {
      const subLine = el('div', 'pbp-row-assist substitution-detail');
      if (play.substitution.on) subLine.append(el('span', 'pbp-assist-label', 'IN'), el('strong', '', play.substitution.on.fullName || play.substitution.on.name || String(play.substitution.on)));
      if (play.substitution.off) subLine.append(el('span', 'pbp-assist-label', 'OUT'), el('strong', '', play.substitution.off.fullName || play.substitution.off.name || String(play.substitution.off)));
      row.append(subLine);
    }
    if (game.league === 'NBA' && play.shooting && play.made &&
        Array.isArray(play.assistedBy) && play.assistedBy.length) {
      const assistTag = el('div', 'pbp-row-assist');
      assistTag.append(el('span', 'pbp-assist-label', 'AST'));
      play.assistedBy.slice(0, 1).forEach((player) => assistTag.append(createPbpPlayerCard(player, game, true)));
      row.append(assistTag);
    }

    if (play.awayScore !== null && play.awayScore !== undefined && play.homeScore !== null && play.homeScore !== undefined && (play.scoring || play.touchdown)) {
      row.append(el('div', 'pbp-score', game.away.abbr + ' ' + play.awayScore + ' - ' + game.home.abbr + ' ' + play.homeScore));
    }
    row.addEventListener('mouseenter', onFocus);
    row.addEventListener('focusin', onFocus);
    row.addEventListener('click', (event) => {
      if (!event.target.closest('.pbp-player-chip')) onFocus();
    });
    return row;
  }

  function renderPbp(game, summary) {
    els.pbpToolbar.replaceChildren();
    els.pbpBody.replaceChildren();

    // Always show a visible status in this pane, including for failed fetches.
    if (!summary) {
      els.pbpBody.append(el('div', 'empty', 'Match events could not be loaded. Use the refresh button to try again.'));
      return;
    }
    const pbp = (summary && summary.pbp) || { kind: 'none', plays: [], drives: [] };
    const allDrives = Array.isArray(pbp.drives) ? pbp.drives : [];
    const normalizedPlays = Array.isArray(pbp.plays) ? pbp.plays : [];
    // Some soccer competitions use provider-specific league codes instead of
    // the generic SOCCER label. The API source / soccer payload is authoritative.
    const isSoccerMatch = game.league === 'SOCCER' || summary?.source === 'api-football' ||
      !!(summary?.soccer && Array.isArray(summary.soccer.keyEvents));
    const soccerEvents = isSoccerMatch && summary && summary.soccer && Array.isArray(summary.soccer.keyEvents)
      ? summary.soccer.keyEvents
      : [];
    // The Overview can receive Soccer key events even when ESPN's standalone
    // play list is empty or omitted. Reuse those records so the two views never
    // disagree about whether the match has published events.
    const displayGame = isSoccerMatch && game.league !== 'SOCCER' ? { ...game, league: 'SOCCER' } : game;
    const soccerFallbackPlays = soccerEvents.map((event, index) => {
      const kind = event.soccerKind || event.kind || 'event';
      const players = Array.isArray(event.players) ? event.players : [];
      return {
        id: String(event.id || 'soccer-event-' + index),
        period: 0,
        clock: event.clock || '',
        text: event.text || event.player || 'Match event',
        shooterName: event.shooterName || event.player || '',
        playerOn: event.playerOn || '',
        playerOff: event.playerOff || '',
        substitution: event.substitution || (kind === 'sub' ? { on: event.playerOn || event.player || '', off: event.playerOff || event.secondaryPlayer || '' } : null),
        type: kind,
        kind,
        soccerKind: kind,
        teamAbbr: event.teamAbbr || '',
        teamLogo: event.teamLogo || '',
        scoring: event.scoring !== undefined ? !!event.scoring : ['goal', 'penalty-goal', 'own-goal'].includes(kind),
        shooting: false,
        players,
        assistedBy: Array.isArray(event.assistedBy) ? event.assistedBy : [],
        assistStatus: event.assistStatus || 'unknown'
      };
    });
    // Soccer match feeds may expose events in the Overview data even when
    // the standalone play list is absent. Prefer the richer of the two.
    const allPlays = isSoccerMatch && soccerFallbackPlays.length > normalizedPlays.length
      ? soccerFallbackPlays : (normalizedPlays.length ? normalizedPlays : soccerFallbackPlays);
    const hasDrivePlays = allDrives.some((drive) => Array.isArray(drive.plays) && drive.plays.length);
    if (!hasDrivePlays && !allPlays.length) {
      const empty = el('div', 'empty');
      const emptyMessage = isSoccerMatch
        ? (game.state === 'in'
          ? 'API-Football has not published match events for this fixture yet.'
          : 'API-Football has no event log available for this fixture.')
        : (game.state === 'in'
          ? 'ESPN has not published a detailed event log for this match yet.'
          : 'The event log will appear here when ESPN makes it available.');
      empty.append(
        el('strong', '', 'No play-by-play events supplied yet'),
        document.createTextNode(emptyMessage)
      );
      els.pbpBody.append(empty);
      return;
    }

    const filteredDrives = allDrives.slice().reverse().map((drive) => ({
      drive,
      plays: (Array.isArray(drive.plays) ? drive.plays : []).slice().reverse()
        .filter((play) => !state.pbpScoringOnly || play.scoring)
    })).filter((entry) => entry.plays.length);
    const orderedPlays = allPlays.slice().reverse().filter((play) => !state.pbpScoringOnly || play.scoring);
    const totalPlays = hasDrivePlays
      ? filteredDrives.reduce((count, entry) => count + entry.plays.length, 0)
      : orderedPlays.length;

    const filterBtn = el('button', 'mini-tab' + (state.pbpScoringOnly ? ' active' : ''), 'Scoring plays only');
    filterBtn.type = 'button';
    filterBtn.onclick = () => {
      state.pbpScoringOnly = !state.pbpScoringOnly;
      renderPbp(game, summary);
    };
    const countLabel = el('span', 'settings-hint', totalPlays + ' ' + (totalPlays === 1 ? 'play' : 'plays') + ' · ' + (game.state === 'in' ? 'Live auto-updating' : 'Play log'));
    countLabel.style.marginBottom = '0';
    els.pbpToolbar.append(countLabel, filterBtn);

    const spotlight = el('section', 'pbp-featured-play');
    spotlight.setAttribute('aria-live', 'polite');
    const feed = el('div', 'pbp-feed');
    els.pbpBody.append(spotlight, feed);

    let latestEntry = null;
    if (hasDrivePlays) {
      for (const entry of filteredDrives) {
        if (entry.plays.length) {
          latestEntry = { play: entry.plays[0], drive: entry.drive };
          break;
        }
      }
    } else if (orderedPlays.length) {
      latestEntry = { play: orderedPlays[0], drive: null };
    }
    renderPbpFocusCard(spotlight, latestEntry && latestEntry.play, displayGame, latestEntry && latestEntry.drive, true);

    const focusEntry = (play, drive) => () => {
      renderPbpFocusCard(spotlight, play, displayGame, drive, latestEntry && latestEntry.play === play);
    };
    const maxPlays = 180;
    let rendered = 0;
    if (hasDrivePlays) {
      for (const entry of filteredDrives) {
        if (rendered >= maxPlays) break;
        const drive = entry.drive;
        const group = el('section', 'pbp-drive-group');
        const heading = el('div', 'pbp-drive-heading');
        const title = (drive.teamAbbr ? drive.teamAbbr + ' · ' : '') + (drive.result || (drive.live ? 'Drive in progress' : 'Drive'));
        heading.append(el('strong', 'pbp-drive-title', title));
        const driveMeta = [
          drive.numberOfPlays ? drive.numberOfPlays + ' PLAYS' : '',
          drive.yards !== null && drive.yards !== undefined ? drive.yards + ' YDS' : '',
          drive.timeElapsed || ''
        ].filter(Boolean).join(' · ');
        if (driveMeta) heading.append(el('span', 'pbp-drive-meta', driveMeta));
        group.append(heading);
        for (const play of entry.plays) {
          if (rendered >= maxPlays) break;
          group.append(buildPlayRow(play, displayGame, focusEntry(play, drive), drive));
          rendered += 1;
        }
        feed.append(group);
      }
    } else {
      for (const play of orderedPlays.slice(0, maxPlays)) {
        feed.append(buildPlayRow(play, displayGame, focusEntry(play, null), null));
        rendered += 1;
      }
    }

    if (!rendered) feed.append(el('div', 'empty', 'No matching plays found.'));
  }

  /* ---------------------------------------------------------------- */
  /* Player Career & Season Stats Modal (Back to Draft Year)           */
  /* ---------------------------------------------------------------- */
  let playerModalLoadSequence = 0;

  async function openPlayerModal(league, athleteId, fallbackName, seedProfile = null) {
    const safeLeague = String(league || '').toUpperCase();
    if (!athleteId && !seedProfile) return;
    const requestSequence = ++playerModalLoadSequence;

    els.playerModal.hidden = false;
    syncSearchBarVisibility();
    els.playerModal.setAttribute('aria-hidden', 'false');
    els.playerModalTitle.textContent = fallbackName || 'Player Career Stats';
    els.playerModalBody.replaceChildren(el('div', 'empty',
      safeLeague === 'UFC'
        ? 'Building fighter profile from available ESPN and rankings data…'
        : 'Loading player profile and available career statistics…'));

    const key = safeLeague + ':' + (athleteId || ('ranked:' + String(fallbackName || 'fighter')));
    let profile = athleteId ? state.playerCache.get(key) : null;
    let loadError = '';

    if (profile && (!profile.meta || profile.meta.name === 'Player') &&
        !(profile.seasonSplits && profile.seasonSplits.length) &&
        !(profile.seasonGames && profile.seasonGames.length) &&
        !(profile.careerTables && profile.careerTables.length) &&
        !(profile.rankedCategories && profile.rankedCategories.length)) {
      state.playerCache.delete(key);
      profile = null;
    }

    if (athleteId && !profile) {
      try {
        const res = await window.widget.fetchPlayer(safeLeague, athleteId);
        if (res && res.ok && res.profile) {
          profile = res.profile;
          profile.meta = profile.meta || {};
          if (!profile.meta.name || profile.meta.name === 'Player') profile.meta.name = fallbackName || 'Player';
          if (!profile.meta.league) profile.meta.league = safeLeague;
          state.playerCache.set(key, profile);
        } else {
          loadError = String(res && (res.error || res.message) || 'The data provider returned an empty player profile.');
        }
      } catch (error) {
        loadError = String(error && error.message || error || 'Player profile request failed.');
      }
    }

    if (requestSequence !== playerModalLoadSequence || els.playerModal.hidden) return;

    if (seedProfile) {
      profile = profile || { meta: {}, fighter: {}, seasonGames: [], recentGames: [], labels: [], seasonSplits: [] };
      const seedMeta = seedProfile.meta || {};
      const loadedMeta = profile.meta || {};
      profile.meta = { ...seedMeta, ...loadedMeta };
      if (!profile.meta.name || profile.meta.name === 'Player') profile.meta.name = seedMeta.name || fallbackName || 'UFC Fighter';
      if (!profile.meta.league) profile.meta.league = 'UFC';
      if (!profile.meta.headshot) profile.meta.headshot = seedMeta.headshot || '';

      const seedFighter = seedProfile.fighter || {};
      const loadedFighter = profile.fighter || {};
      profile.fighter = { ...seedFighter, ...loadedFighter };
      for (const [field, value] of Object.entries(seedFighter)) {
        if (profile.fighter[field] === null || profile.fighter[field] === undefined ||
            String(profile.fighter[field]).trim() === '') profile.fighter[field] = value;
      }
    }

    if (!profile) {
      els.playerModalTitle.textContent = fallbackName || 'Player Profile';
      const message = el('div', 'empty', loadError
        ? `Could not load ${fallbackName || 'this player'}'s profile: ${loadError}`
        : 'Could not load player career profile.');
      const retry = el('button', 'player-subtab-btn', 'Retry');
      retry.type = 'button';
      retry.addEventListener('click', () => {
        if (athleteId) state.playerCache.delete(key);
        void openPlayerModal(safeLeague, athleteId, fallbackName, seedProfile);
      });
      els.playerModalBody.replaceChildren(message, retry);
      return;
    }

    profile.meta = profile.meta || {};
    if (!profile.meta.name || profile.meta.name === 'Player') profile.meta.name = fallbackName || (safeLeague === 'UFC' ? 'UFC Fighter' : 'Player');
    if (!profile.meta.league) profile.meta.league = safeLeague;
    renderPlayerModalBody(profile);
  }

  function closePlayerModal() {
    playerModalLoadSequence += 1;
    if (els.playerModal) {
      els.playerModal.hidden = true;
      syncSearchBarVisibility();
      els.playerModal.setAttribute('aria-hidden', 'true');
    }
  }

  function rankTierClass(rankNum) {
    if (!rankNum || !Number.isFinite(rankNum)) return '';
    if (rankNum <= 10) return 'tier-elite';   // Top 10 in league (Gold)
    if (rankNum <= 30) return 'tier-star';    // Top 30 in league (Green)
    if (rankNum <= 75) return 'tier-starter'; // Top 75 in league (Blue)
    return 'tier-qual';
  }

  function renderUfcPlayerModalBody(profile, activeTab) {
    const tab = activeTab || 'overview';
    const m = profile.meta || {};
    const fighter = profile.fighter || {};

    const body = els.playerModalBody;
    body.replaceChildren();

    if (m.name) {
      els.playerModalTitle.textContent = m.name;
    }

    const history = Array.isArray(profile.fightHistory) && profile.fightHistory.length
      ? profile.fightHistory
      : Array.isArray(profile.seasonGames)
        ? profile.seasonGames
        : Array.isArray(profile.recentGames)
          ? profile.recentGames
          : [];

    const derivedRecord = [fighter.wins, fighter.losses, fighter.draws]
      .every((value) => value !== null && value !== undefined)
      ? [fighter.wins, fighter.losses, fighter.draws].join('-')
      : '';
    const record = fighter.record || derivedRecord;
    const weightClass = fighter.weightClass || m.position || '';
    const headshot = fighter.headshot || m.headshot || '';

    // ----------------------------------------------------------
    // FIGHTER HEADER
    // ----------------------------------------------------------

    const hero = el('section', 'ufc-profile-hero');
    const initials = el(
      'span',
      'ufc-profile-headshot-fallback',
      playerInitials(m.name || 'UFC Fighter')
    );
    hero.append(initials);

    if (headshot) {
      const image = el('img', 'ufc-profile-headshot');
      image.alt = (m.name || 'MMA fighter') + ' headshot';
      image.loading = 'lazy';
      image.referrerPolicy = 'no-referrer';
      image.addEventListener('error', function() {
        if (image.isConnected) image.replaceWith(initials);
      }, { once: true });
      image.src = headshot;
      initials.replaceWith(image);
    }

    const identity = el('div', 'ufc-profile-identity');

    identity.append(
      el('div', 'ufc-profile-eyebrow', 'MMA FIGHTER PROFILE'),
      el('h2', 'ufc-profile-name', m.name || 'UFC Fighter')
    );

    const badges = el('div', 'ufc-profile-badges');

    if (fighter.isChampion) {
      badges.append(
        el('span', 'ufc-profile-badge champion', 'CHAMPION')
      );
    } else if (fighter.rankDisplay) {
      badges.append(
        el('span', 'ufc-profile-badge ranking', fighter.rankDisplay)
      );
    }

    if (weightClass) {
      badges.append(
        el('span', 'ufc-profile-badge division', weightClass)
      );
    }

    if (record) {
      badges.append(
        el('span', 'ufc-profile-badge record', record + ' PRO RECORD')
      );
    }

    identity.append(badges);
    hero.append(identity);
    body.append(hero);

    // ----------------------------------------------------------
    // MMA-SPECIFIC NAVIGATION
    // ----------------------------------------------------------

    const nav = el('div', 'player-subtabs ufc-profile-tabs');

    const tabs = [
      { id: 'overview', label: 'Fighter Overview' },
      { id: 'gamelog', label: 'Fight History (' + history.length + ')' },
      { id: 'career', label: 'Career Stats' }
    ];

    tabs.forEach(function(item) {
      const button = el(
        'button',
        'player-subtab-btn' + (tab === item.id ? ' active' : ''),
        item.label
      );

      button.type = 'button';
      button.onclick = function() {
        renderPlayerModalBody(profile, item.id);
      };

      nav.append(button);
    });

    body.append(nav);

    // ----------------------------------------------------------
    // METRIC HELPERS
    // ----------------------------------------------------------

    function metric(label, value, extraClass) {
      if (
        value === null ||
        value === undefined ||
        String(value).trim() === ''
      ) {
        return null;
      }

      const card = el(
        'div',
        'ufc-profile-metric' + (extraClass ? ' ' + extraClass : '')
      );

      card.append(
        el('span', 'ufc-profile-metric-label', label),
        el('strong', 'ufc-profile-metric-value', String(value))
      );

      return card;
    }

    function addSectionTitle(title, subtitle) {
      const sectionHead = el('div', 'ufc-profile-section-head');

      sectionHead.append(el('h3', '', title));

      if (subtitle) {
        sectionHead.append(el('p', '', subtitle));
      }

      body.append(sectionHead);
    }

    // ----------------------------------------------------------
    // COLLECT REAL ESPN CAREER STATISTICS
    // ----------------------------------------------------------

    const statisticRows = [];
    const usedLabels = new Set();

    function addStatistic(label, value, category) {
      if (
        !label ||
        value === null ||
        value === undefined ||
        String(value).trim() === ''
      ) {
        return;
      }

      const key = String(label).toLowerCase();

      if (usedLabels.has(key)) return;
      usedLabels.add(key);

      statisticRows.push({
        label: String(label),
        value: String(value),
        category: category || ''
      });
    }

    (fighter.careerStats || []).forEach(function(item) {
      addStatistic(item.label, item.value, item.category);
    });

    const labels = Array.isArray(profile.labels)
      ? profile.labels
      : [];

    const splits = Array.isArray(profile.seasonSplits)
      ? profile.seasonSplits
      : [];

    splits.forEach(function(split) {
      const values = Array.isArray(split.stats)
        ? split.stats
        : [];

      values.forEach(function(value, index) {
        const label = labels[index] || ('Stat ' + (index + 1));

        addStatistic(label, value, split.label);
      });
    });

    // ----------------------------------------------------------
    // TAB 1: FIGHTER OVERVIEW
    // ----------------------------------------------------------

    if (tab === 'overview') {
      addSectionTitle(
        'Fighter Profile',
        'Physical attributes and professional MMA record'
      );

      const metrics = el('div', 'ufc-profile-metrics');

      const metricCards = [
        metric('PRO RECORD', record || 'Not listed', 'record-card'),
        metric('WEIGHT CLASS', weightClass || 'Not listed'),
        metric('RANKING', fighter.rankDisplay || 'Not listed'),
        metric('WINS', fighter.wins),
        metric('LOSSES', fighter.losses),
        metric('DRAWS', fighter.draws),
        metric('NO CONTESTS', fighter.noContests)
      ];

      metricCards.forEach(function(card) {
        if (card) metrics.append(card);
      });

      if (metrics.childElementCount) {
        body.append(metrics);
      }

      addSectionTitle(
        'Physical Attributes',
        'Fighter measurements and fighting style'
      );

      const details = [
        ['Weight Class', weightClass],
        ['Height', fighter.height],
        ['Weight', fighter.weight],
        ['Reach', fighter.reach],
        ['Stance', fighter.stance],
        [
          'Age',
          fighter.age
            ? String(fighter.age).replace(/^Age\s*/i, '')
            : ''
        ],
        ['Nationality', fighter.nationality],
        ['Birthplace', fighter.birthplace],
        ['Date of Birth', fighter.dateOfBirth]
      ].filter(function(item) {
        return item[1] !== null &&
          item[1] !== undefined &&
          String(item[1]).trim() !== '';
      });

      if (details.length) {
        const detailGrid = el('div', 'ufc-profile-details');

        details.forEach(function(item) {
          const card = el('div', 'ufc-profile-detail-card');

          card.append(
            el('span', 'ufc-profile-detail-label', item[0]),
            el('strong', 'ufc-profile-detail-value', String(item[1]))
          );

          detailGrid.append(card);
        });

        body.append(detailGrid);
      } else {
        body.append(
          el(
            'div',
            'empty',
            'ESPN has not supplied additional physical or biography details for this fighter.'
          )
        );
      }

      if (statisticRows.length) {
        addSectionTitle(
          'Career Fight Statistics',
          'Statistics supplied by ESPN'
        );

        const grid = el('div', 'ufc-profile-stat-grid');

        statisticRows.slice(0, 12).forEach(function(item) {
          const card = el('div', 'ufc-profile-stat-card');

          card.append(
            el('span', 'ufc-profile-stat-label', item.label),
            el('strong', 'ufc-profile-stat-value', item.value)
          );

          grid.append(card);
        });

        body.append(grid);
      }

      return;
    }

    // ----------------------------------------------------------
    // TAB 2: FIGHT HISTORY
    // ----------------------------------------------------------

    if (tab === 'gamelog') {
      addSectionTitle(
        'Fight History',
        'Professional fight results returned by ESPN'
      );

      if (!history.length) {
        body.append(
          el(
            'div',
            'ufc-profile-empty',
            'ESPN has not returned fight-by-fight results for this fighter yet. Try refreshing the profile later.'
          )
        );

        return;
      }

      const list = el('div', 'ufc-profile-fight-list');

      history.forEach(function(fight) {
        const card = el('article', 'ufc-profile-fight-card');

        const result = String(
          fight.winLoss ||
          fight.result ||
          fight.outcome ||
          ''
        ).trim();

        const opponent =
          fight.opponent ||
          fight.opponentName ||
          fight.matchup ||
          'Opponent not listed';

        const date = fight.date || fight.displayDate || '';
        const eventName = fight.eventName || fight.eventTitle || fight.event || '';
        const method = fight.method || fight.finish || fight.resultDescription || '';
        const phase = fight.phase ||
          [fight.round ? 'Round ' + fight.round : '', fight.time || ''].filter(Boolean).join(' · ');

        const resultClass =
          /^W\b/i.test(result) || /^WIN\b/i.test(result)
            ? 'win'
            : /^L\b/i.test(result) || /^LOSS\b/i.test(result)
              ? 'loss'
              : /^D\b/i.test(result) || /^DRAW/i.test(result)
                ? 'draw'
                : 'other';

        const left = el('div', 'ufc-profile-fight-main');
        left.append(
          el('span', 'ufc-profile-fight-date', date || 'Date not listed'),
          el('strong', 'ufc-profile-fight-opponent', String(opponent))
        );
        if (eventName) {
          left.append(el('span', 'ufc-profile-fight-event', String(eventName)));
        }

        const right = el('div', 'ufc-profile-fight-result');
        right.append(
          el(
            'span',
            'ufc-profile-result-badge ' + resultClass,
            result || 'RESULT NOT LISTED'
          )
        );
        if (method) right.append(el('span', 'ufc-profile-fight-method', String(method)));
        if (phase) right.append(el('span', 'ufc-profile-fight-phase', phase));

        card.append(left, right);
        if (fight.score) card.append(el('span', 'ufc-profile-fight-score', fight.score));

        list.append(card);
      });

      body.append(list);
      return;
    }

    // ----------------------------------------------------------
    // TAB 3: CAREER STATS
    // ----------------------------------------------------------

    if (tab === 'career') {
      addSectionTitle(
        'Professional Career Record',
        'Official record information available from ESPN'
      );

      const recordGrid = el('div', 'ufc-profile-record-grid');

      const recordCards = [
        metric('TOTAL RECORD', record || 'Not listed', 'record-card'),
        metric('WINS', fighter.wins),
        metric('LOSSES', fighter.losses),
        metric('DRAWS', fighter.draws),
        metric('NO CONTESTS', fighter.noContests)
      ];

      recordCards.forEach(function(card) {
        if (card) recordGrid.append(card);
      });

      if (recordGrid.childElementCount) {
        body.append(recordGrid);
      }

      if (statisticRows.length) {
        addSectionTitle(
          'Career Fight Statistics',
          'Additional statistics published by ESPN'
        );

        const tableWrap = el('div', 'ufc-profile-career-table-wrap');
        const table = el('table', 'ufc-profile-career-table');

        const thead = el('thead');
        const heading = el('tr');

        heading.append(
          el('th', '', 'STATISTIC'),
          el('th', '', 'VALUE')
        );

        thead.append(heading);
        table.append(thead);

        const tbody = el('tbody');

        statisticRows.forEach(function(item) {
          const row = el('tr');

          row.append(
            el('td', '', item.label),
            el('td', 'ufc-profile-career-value', item.value)
          );

          tbody.append(row);
        });

        table.append(tbody);
        tableWrap.append(table);
        body.append(tableWrap);
      } else {
        body.append(
          el(
            'div',
            'ufc-profile-empty',
            'Additional career fight statistics have not been supplied by ESPN for this fighter. The professional record above is shown only when the profile feed provides it.'
          )
        );
      }

      return;
    }
  }

  const wikipediaPlayerPhotoCache = new Map();

  async function lookupWikipediaPlayerPhoto(playerName) {
    const name = String(playerName || '').trim();
    if (!name || name.length < 4) return '';

    const normalizedName = name.toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
      .replace(/ +/g, ' ');
    if (!normalizedName) return '';

    const cached = wikipediaPlayerPhotoCache.get(normalizedName);
    if (cached && cached.expiresAt > Date.now()) return cached.url || '';

    try {
      const params = new URLSearchParams({
        action: 'query',
        format: 'json',
        formatversion: '2',
        generator: 'search',
        gsrsearch: name,
        gsrnamespace: '0',
        gsrlimit: '10',
        prop: 'pageimages|pageterms',
        piprop: 'thumbnail',
        pithumbsize: '420',
        pilimit: '10',
        wbptterms: 'description',
        redirects: '1',
        origin: '*'
      });
      const response = await fetch('https://en.wikipedia.org/w/api.php?' + params.toString(), {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(5000)
      });
      if (!response.ok) throw new Error('Wikipedia image lookup failed: HTTP ' + response.status);

      const payload = await response.json();
      const pages = payload && payload.query && Array.isArray(payload.query.pages)
        ? payload.query.pages
        : [];
      const nameTokens = normalizedName.split(' ').filter((token) => token.length > 1);
      let best = '';
      let bestScore = 0;

      for (const page of pages) {
        const imageUrl = page && page.thumbnail && page.thumbnail.source;
        if (typeof imageUrl !== 'string' || !imageUrl.includes('upload.wikimedia.org')) continue;

        const title = String(page.title || '').toLowerCase()
          .replace(/[^a-z0-9]+/g, ' ')
          .trim()
          .replace(/ +/g, ' ');
        const titleTokens = title.split(' ');
        const allNameTokensMatch = nameTokens.length > 0 &&
          nameTokens.every((token) => titleTokens.includes(token));
        if (!allNameTokensMatch) continue;

        const description = page.terms && Array.isArray(page.terms.description)
          ? page.terms.description.join(' ').toLowerCase()
          : '';
        const sportContext = /footballer|soccer|football player|association football|athlete|sportsperson/.test(description);
        const exactTitle = title === normalizedName;
        if (!exactTitle && !sportContext) continue;

        const score = (exactTitle ? 100 : 70) + (sportContext ? 20 : 0);
        if (score > bestScore) {
          best = imageUrl;
          bestScore = score;
        }
      }

      wikipediaPlayerPhotoCache.set(normalizedName, {
        url: best,
        expiresAt: Date.now() + (best ? 7 * 24 * 60 * 60 * 1000 : 60 * 60 * 1000)
      });
      return best;
    } catch (_) {
      // Optional fallback only; a Wikipedia outage must not block player stats.
      wikipediaPlayerPhotoCache.set(normalizedName, {
        url: '',
        expiresAt: Date.now() + 10 * 60 * 1000
      });
      return '';
    }
  }

  function renderPlayerModalBody(profile, activeTab) {
    const tab = activeTab || 'overview'; // 'overview' | 'gamelog' | 'career'
    els.playerModalBody.replaceChildren();
    const m = profile.meta || {};
    if (m.name) els.playerModalTitle.textContent = m.name;

    if (String(m.league || '').toUpperCase() === 'UFC') {
      renderUfcPlayerModalBody(profile, tab);
      return;
    }

    // 1. Spacious Player Bio Header Card
    const hero = el('div', 'player-bio-card');
    const imageCandidates = [...new Set(
      [m.headshot, ...(Array.isArray(m.headshotCandidates) ? m.headshotCandidates : [])]
        .filter((value) => typeof value === 'string' && /^https:\/\//i.test(value))
    )];
    const imageFallback = el(
      'div',
      'player-headshot-fallback',
      playerInitials(m.name || 'Player')
    );

    if (imageCandidates.length || String(m.league || '').toUpperCase() === 'SOCCER') {
      const img = el('img', 'player-headshot');
      img.alt = (m.name || 'Player') + ' headshot';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';

      let candidateIndex = 0;
      let wikipediaAttempted = false;
      const tryNextHeadshot = async () => {
        if (!img.isConnected) return;

        if (candidateIndex < imageCandidates.length) {
          img.src = imageCandidates[candidateIndex++];
          return;
        }

        // ESPN's generic soccer headshot path is missing for some European
        // players. Try a matching Wikimedia/Wikipedia page thumbnail last.
        if (!wikipediaAttempted && String(m.league || '').toUpperCase() === 'SOCCER') {
          wikipediaAttempted = true;
          const wikipediaPhoto = await lookupWikipediaPlayerPhoto(m.name || '');
          if (wikipediaPhoto && img.isConnected) {
            img.src = wikipediaPhoto;
            return;
          }
        }

        if (img.isConnected) img.replaceWith(imageFallback);
      };

      img.addEventListener('error', () => {
        void tryNextHeadshot();
      });
      hero.append(img);

      if (imageCandidates.length) {
        img.src = imageCandidates[candidateIndex++];
      } else {
        void tryNextHeadshot();
      }
    } else {
      hero.append(imageFallback);
    }

    const info = el('div', 'player-bio-info');
    info.append(
      el('div', 'player-bio-name', `${m.name || 'Player'} ${m.jersey ? '#' + m.jersey : ''}`),
      el('div', 'player-bio-sub', [m.team, m.position, m.heightWeight, m.age].filter(Boolean).join(' · '))
    );
    const draftLine = [
      m.draft ? `Draft: ${m.draft}` : '',
      m.college ? `College: ${m.college}` : '',
      (String(m.league || '').toUpperCase() === 'SOCCER' && m.nationality) ? `Nationality: ${m.nationality}` : '',
      m.experience ? `Exp: ${m.experience}` : ''
    ].filter(Boolean).join(' · ');
    if (draftLine) {
      info.append(el('div', 'player-bio-draft', draftLine));
    }
    hero.append(info);
    els.playerModalBody.append(hero);

    const statRanks = profile.statRanks || {};
    const rankedList = profile.rankedCategories || [];
    const allSeasonGames = profile.seasonGames || profile.recentGames || [];

    // 2. Clean 3-Way Sub-Navigation inside Player Modal
    const subNav = el('div', 'player-subtabs');
    const tabDefs = [
      { id: 'overview', label: 'Season & Ranks' },
      { id: 'gamelog', label: `Game Log (${allSeasonGames.length})` },
      { id: 'career', label: 'Career History' }
    ];
    for (const td of tabDefs) {
      const btn = el('button', 'player-subtab-btn' + (tab === td.id ? ' active' : ''), td.label);
      btn.type = 'button';
      btn.onclick = () => renderPlayerModalBody(profile, td.id);
      subNav.append(btn);
    }
    els.playerModalBody.append(subNav);

    // TAB 1: OVERVIEW & LEAGUE RANKS
    if (tab === 'overview') {
      if (rankedList.length > 0) {
        els.playerModalBody.append(
          el('div', 'stat-group-title friendly-title', `${m.league || 'League'} Season Stat Ranks (Qualifying Players)`)
        );
        const grid = el('div', 'rank-cards-grid');
        for (const item of rankedList.slice(0, 12)) {
          const card = el('div', 'rank-stat-card');
          const topRow = el('div', 'rank-card-top');
          topRow.append(
            el('span', 'rank-cat-abbr', item.abbr),
            el('span', 'rank-badge ' + rankTierClass(item.rank), item.rankDisplay)
          );
          const valRow = el('div', 'rank-card-val', item.value);
          const subRow = el('div', 'rank-card-sub', item.label);
          card.append(topRow, valRow, subRow);
          grid.append(card);
        }
        els.playerModalBody.append(grid);
      }

      if (profile.labels && profile.labels.length && profile.seasonSplits && profile.seasonSplits.length) {
        els.playerModalBody.append(el('div', 'stat-group-title friendly-title', 'Current Season Splits'));
        const wrap = el('div', 'stat-table-wrap friendly-table-wrap');
        const table = el('table', 'stat-table friendly-table');
        const thead = el('thead');
        const htr = el('tr');
        htr.append(el('th', '', 'SPLIT'));
        for (const lb of profile.labels) htr.append(el('th', '', lb));
        thead.append(htr);
        table.append(thead);

        const tbody = el('tbody');
        profile.seasonSplits.forEach((sp, idx) => {
          const tr = el('tr');
          tr.append(el('td', '', sp.label));
          const isCurrentSeasonRow = idx === 0 || /regular|season|202/i.test(sp.label);
          sp.stats.forEach((v, colIdx) => {
            const td = el('td');
            td.append(el('div', 'cell-main-val', v));
            const colKey = String(profile.labels[colIdx] || '').toUpperCase().trim();
            const rkInfo = isCurrentSeasonRow && statRanks[colKey];
            if (rkInfo) {
              const badge = el('span', 'inline-rank-pill ' + rankTierClass(rkInfo.rank), rkInfo.rankDisplay);
              badge.title = `Ranked ${rkInfo.rankDisplay} among qualifying players in ${rkInfo.label}`;
              td.append(badge);
            }
            tr.append(td);
          });
          tbody.append(tr);
        });
        table.append(tbody);
        wrap.append(table);
        els.playerModalBody.append(wrap);
      }

      if (profile.news && profile.news.headline) {
        const grp = el('div', 'settings-group');
        grp.append(
          el('div', 'stat-group-title friendly-title', 'Latest Player Scouting & News'),
          el('div', 'pbp-text friendly-news', profile.news.headline)
        );
        els.playerModalBody.append(grp);
      }
      return;
    }

    // TAB 2: FULL SEASON GAME LOG (EVERY GAME THIS SEASON)
    if (tab === 'gamelog') {
      if (!allSeasonGames.length || !profile.glLabels || !profile.glLabels.length) {
        els.playerModalBody.append(el('div', 'empty', 'No games logged for the current season yet.'));
        return;
      }

      els.playerModalBody.append(
        el('div', 'stat-group-title friendly-title', `Every Game This Season (${allSeasonGames.length} Games Played)`)
      );
      const wrap = el('div', 'stat-table-wrap friendly-table-wrap');
      const table = el('table', 'stat-table friendly-table');
      const thead = el('thead');
      const htr = el('tr');
      htr.append(el('th', '', 'DATE / OPP'), el('th', '', 'RESULT'));
      for (const lb of profile.glLabels) htr.append(el('th', '', lb));
      thead.append(htr);
      table.append(thead);

      const tbody = el('tbody');
      for (const g of allSeasonGames) {
        const tr = el('tr');
        const gameTd = el('td');
        const dateSpan = el('span', 'gamelog-date', g.date ? g.date + ' ' : '');
        const oppSpan = el('strong', 'gamelog-opp', g.matchup);
        gameTd.append(dateSpan, oppSpan);

        const resTd = el('td');
        if (g.winLoss === 'W' || g.winLoss === 'L') {
          const wlBadge = el('span', 'wl-badge ' + (g.winLoss === 'W' ? 'win' : 'loss'), g.winLoss);
          resTd.append(wlBadge, document.createTextNode(' ' + (g.score || '')));
        } else {
          resTd.textContent = g.result || '-';
        }

        tr.append(gameTd, resTd);
        for (const v of g.stats) {
          tr.append(el('td', 'cell-main-val', v));
        }
        tbody.append(tr);
      }
      table.append(tbody);
      wrap.append(table);
      els.playerModalBody.append(wrap);
      return;
    }

    // TAB 3: YEAR-BY-YEAR CAREER HISTORY
    if (tab === 'career') {
      if (!profile.careerTables || !profile.careerTables.length) {
        els.playerModalBody.append(el('div', 'empty', 'Career season history is not available from this data provider yet.'));
        return;
      }
      for (const tbl of profile.careerTables) {
        const titleText = tbl.draftSeason
          ? `${tbl.title} (Every Season Back to ${tbl.draftSeason})`
          : tbl.title;
        els.playerModalBody.append(el('div', 'stat-group-title friendly-title', titleText));
        const wrap = el('div', 'stat-table-wrap friendly-table-wrap');
        const table = el('table', 'stat-table friendly-table');
        const thead = el('thead');
        const htr = el('tr');
        htr.append(el('th', '', 'SEASON'), el('th', '', 'TEAM'));
        for (const lb of tbl.labels) htr.append(el('th', '', lb));
        thead.append(htr);
        table.append(thead);

        const tbody = el('tbody');
        tbl.rows.forEach((r, rowIdx) => {
          const tr = el('tr');
          tr.append(el('td', '', r.season), el('td', 'career-team-cell', r.team));
          r.stats.forEach((val, colIdx) => {
            const td = el('td');
            td.append(el('div', 'cell-main-val', val));
            const colKey = String(tbl.labels[colIdx] || '').toUpperCase().trim();
            const rkInfo = rowIdx === 0 && statRanks[colKey];
            if (rkInfo) {
              const badge = el('span', 'inline-rank-pill ' + rankTierClass(rkInfo.rank), rkInfo.rankDisplay);
              td.append(badge);
            }
            tr.append(td);
          });
          tbody.append(tr);
        });
        if (tbl.totals && tbl.totals.length) {
          const ttr = el('tr', 'career-total-row');
          ttr.append(el('td', '', 'CAREER'), el('td', '', 'ALL'));
          for (const val of tbl.totals) ttr.append(el('td', 'cell-main-val', val));
          tbody.append(ttr);
        }
        table.append(tbody);
        wrap.append(table);
        els.playerModalBody.append(wrap);
      }
    }
  }
  /* ---------------------------------------------------------------- */
  /* Settings Drawer                                                   */
  /* ---------------------------------------------------------------- */
  let settingsDrawerBuilt = false;
  let favoriteOnboardingActive = false;
  let favoriteSelectionDraft = { favoriteSports: [], favoriteLeagues: [] };
  let favoriteOnboardingHiddenNodes = [];
  let favoriteSportExpanded = 'SOCCER';

  function buildSettingsDrawerUI() {
    if (settingsDrawerBuilt || !els.settingsDrawer) return;
    const body = els.settingsDrawer.querySelector('.overlay-body');
    if (!body) return;
    body.replaceChildren();
    body.classList.add('settings-drawer-body');

    const content = el('div', 'settings-content');
    const intro = el('div', 'settings-intro');
    intro.append(
      el('div', 'settings-intro-kicker', 'PERSONALIZE YOUR EXPERIENCE'),
      el('h2', 'settings-intro-title', 'Settings'),
      el('p', 'settings-intro-copy', 'Customize your scoreboard, choose your favorite teams, and control how often scores refresh.')
    );
    content.append(intro);

    const makeGroup = (title, hint) => {
      const group = el('section', 'settings-group settings-panel-group');
      group.setAttribute('aria-label', title);
      group.append(el('h3', 'settings-group-title', title));
      if (hint) group.append(el('p', 'settings-hint', hint));
      content.append(group);
      return group;
    };

    const makeSelectRow = (group, labelText, id, options, description) => {
      const row = el('div', 'setting-row settings-select-row');
      const copy = el('div', 'setting-copy');
      copy.append(el('span', 'setting-label', labelText));
      if (description) copy.append(el('span', 'setting-description', description));
      const select = el('select', 'glass-select');
      select.id = id;
      select.setAttribute('aria-label', labelText);
      for (const optionData of options) {
        const option = el('option', '', optionData.label);
        option.value = String(optionData.value);
        select.append(option);
      }
      row.append(copy, select);
      group.append(row);
      return select;
    };

    const makeToggleRow = (group, labelText, id, description) => {
      const row = el('label', 'setting-row toggle-row settings-toggle-row');
      const copy = el('span', 'setting-copy');
      copy.append(el('span', 'setting-label', labelText));
      if (description) copy.append(el('span', 'setting-description', description));
      const input = el('input', 'settings-toggle');
      input.type = 'checkbox';
      input.id = id;
      input.setAttribute('aria-label', labelText);
      row.append(copy, input);
      group.append(row);
      return input;
    };

    const appearance = makeGroup('Appearance', 'Choose the color theme used across the app.');
    els.setTheme = makeSelectRow(appearance, 'Color theme', 'setTheme', [
      { value: 'system', label: 'Use device setting' },
      { value: 'dark', label: 'Dark' },
      { value: 'light', label: 'Light' }
    ], 'System follows your phone or computer preference.');

    const scoreboard = makeGroup('Scoreboard', 'Control the live scoreboard layout and refresh behavior.');
    els.setRefresh = makeSelectRow(scoreboard, 'Automatic refresh', 'setRefresh', [
      { value: 0, label: 'Off' },
      { value: 15, label: 'Every 15 seconds' },
      { value: 30, label: 'Every 30 seconds' },
      { value: 60, label: 'Every minute' },
      { value: 120, label: 'Every 2 minutes' }
    ], 'Turning this off stops automatic score refreshes.');
    els.setDefaultTab = makeSelectRow(scoreboard, 'Default sport on launch', 'setDefaultTab',
      TABS.map((tab) => ({
        value: tab,
        label: tab === 'LIVE' ? 'Home · Live feed' : ({
          NBA: 'NBA', NFL: 'NFL', MLB: 'MLB', UFC: 'MMA',
          SOCCER: 'Soccer', CBB: 'College Basketball', CFB: 'College Football'
        }[tab] || tab)
      })),
      'Used the next time you open Scores and Streams.'
    );
    els.setCompact = makeToggleRow(scoreboard, 'Compact game cards', 'setCompact', 'Fit more games on the screen with tighter cards.');
    els.setShowRecords = makeToggleRow(scoreboard, 'Show team records', 'setShowRecords', 'Display each team’s current record beside its name.');
    els.setShowLeaders = makeToggleRow(scoreboard, 'Show quick player leaders', 'setShowLeaders', 'Show the leading player stats beneath game cards.');

    const favoriteSports = makeGroup('Favorite sports & leagues', 'Choose leagues to show every matchup from them on your Home screen. You can also follow individual teams below.');
    const sportPickerLabel = el('div', 'settings-group-title favorite-sport-section-label', 'Favorite sports');
    const sportPickerHint = el('p', 'settings-hint', 'Select a sport to expand its leagues, then choose individual leagues or follow the entire sport.');
    const sportPickerGrid = el('div', 'fav-league-filters favorite-sport-grid');
    sportPickerGrid.id = 'favoriteSportGrid';
    favoriteSports.append(sportPickerLabel, sportPickerHint, sportPickerGrid);
    const leaguePickerHint = el('p', 'settings-hint favorite-inline-league-hint',
      'Select a sport above to expand its leagues. Choose “Follow all” or select individual leagues.');
    favoriteSports.append(leaguePickerHint);
    const favoriteSelectionActions = el('div', 'favorite-selection-actions');
    const favoriteSelectionStatus = el('span', 'favorite-selection-status', 'Changes are not applied until you confirm.');
    favoriteSelectionStatus.id = 'favoriteSelectionStatus';
    const favoriteSelectionConfirm = el('button', 'favorite-selection-confirm', 'Confirm selections');
    favoriteSelectionConfirm.id = 'favoriteSelectionConfirm';
    favoriteSelectionConfirm.type = 'button';
    favoriteSelectionConfirm.addEventListener('click', () => { void confirmFavoriteSelection(); });
    favoriteSelectionActions.append(favoriteSelectionStatus, favoriteSelectionConfirm);
    favoriteSports.append(favoriteSelectionActions);
    const favorites = makeGroup('Favorite teams', 'Tap a team to add or remove it from your favorites. Search across supported leagues.');
    const searchWrap = el('div', 'favorite-search-wrap settings-favorite-search');
    const searchIcon = el('span', 'favorite-search-icon', '⌕');
    searchIcon.setAttribute('aria-hidden', 'true');
    els.favTeamSearchInput = el('input', '');
    els.favTeamSearchInput.id = 'favTeamSearchInput';
    els.favTeamSearchInput.type = 'search';
    els.favTeamSearchInput.placeholder = 'Search teams or schools…';
    els.favTeamSearchInput.autocomplete = 'off';
    els.favTeamSearchInput.setAttribute('aria-label', 'Search favorite teams');
    els.clearFavTeamSearch = el('button', '', '×');
    els.clearFavTeamSearch.id = 'clearFavTeamSearch';
    els.clearFavTeamSearch.type = 'button';
    els.clearFavTeamSearch.title = 'Clear search';
    els.clearFavTeamSearch.setAttribute('aria-label', 'Clear team search');
    els.clearFavTeamSearch.hidden = true;
    searchWrap.append(searchIcon, els.favTeamSearchInput, els.clearFavTeamSearch);
    favorites.append(searchWrap);

    els.favLeagueFilters = el('div', 'fav-league-filters');
    els.favLeagueFilters.id = 'favLeagueFilters';
    const leagueLabels = {
      ALL: 'All', NBA: 'NBA', NFL: 'NFL', MLB: 'MLB',
      SOCCER: 'Soccer', CBB: 'CBB', CFB: 'CFB'
    };
    for (const league of ['ALL', ...LEAGUES]) {
      const button = el('button', 'fav-league-pill', leagueLabels[league] || league);
      button.type = 'button';
      button.dataset.favLeague = league;
      button.setAttribute('aria-pressed', String(league === 'ALL'));
      els.favLeagueFilters.append(button);
    }
    favorites.append(els.favLeagueFilters);

    const favoritesMeta = el('div', 'settings-favorites-meta');
    els.favoriteDirectoryCount = el('span', 'favorite-directory-count');
    els.favoriteDirectoryCount.id = 'favoriteDirectoryCount';
    favoritesMeta.append(els.favoriteDirectoryCount);
    favorites.append(favoritesMeta);

    els.teamChipGrid = el('div', 'team-chip-grid');
    els.teamChipGrid.id = 'teamChipGrid';
    els.teamChipGrid.setAttribute('aria-live', 'polite');
    favorites.append(els.teamChipGrid);
    els.setPinFavs = makeToggleRow(
      favorites,
      'Pin favorites to the top',
      'setPinFavs',
      'Keep games featuring your favorite teams ahead of other games in the home feed.'
    );

    const privacy = makeGroup('Privacy & analytics', 'Choose whether this device sends anonymous usage events to help measure website activity.');
    els.setAnalyticsEnabled = makeToggleRow(
      privacy,
      'Share anonymous usage analytics',
      'setAnalyticsEnabled',
      'Measures visits and app interactions. Search text, names, and personal information are not sent.'
    );
    const analyticsStatus = el('p', 'settings-hint', 'Checking analytics availability…');
    analyticsStatus.id = 'analyticsPreferenceStatus';
    privacy.append(analyticsStatus);
    const syncAnalyticsPreference = () => {
      const analytics = window.scoresAnalytics;
      const status = analytics && typeof analytics.getStatus === 'function'
        ? analytics.getStatus()
        : { configured: false, enabled: false, doNotTrack: false };
      els.setAnalyticsEnabled.checked = !!status.enabled;
      els.setAnalyticsEnabled.disabled = !status.configured || !!status.doNotTrack;
      analyticsStatus.textContent = !status.configured
        ? 'Analytics is not configured by the site owner yet.'
        : status.doNotTrack
          ? 'Analytics is disabled because Do Not Track is enabled in this browser.'
          : status.enabled
            ? 'Analytics is enabled on this device. You can turn it off here.'
            : 'Analytics is off on this device.';
    };
    els.setAnalyticsEnabled.addEventListener('change', () => {
      if (window.scoresAnalytics) window.scoresAnalytics.setEnabled(els.setAnalyticsEnabled.checked);
      syncAnalyticsPreference();
    });
    window.addEventListener('scores-analytics-ready', syncAnalyticsPreference);
    syncAnalyticsPreference();

    const note = el('p', 'settings-footer-note',
      'Confirm your favorite sports and leagues to apply them to Home. Other settings are saved automatically.');
    content.append(note);
    body.append(content);
    settingsDrawerBuilt = true;
  }

  function openSettingsDrawer() {
    buildSettingsDrawerUI();
    favoriteSelectionDraft = {
      favoriteSports: [...(state.settings.favoriteSports || [])],
      favoriteLeagues: [...(state.settings.favoriteLeagues || [])]
    };
    els.settingsDrawer.hidden = false;
    syncSearchBarVisibility();
    els.settingsDrawer.setAttribute('aria-hidden', 'false');
    if (els.settingsBtn) els.settingsBtn.setAttribute('aria-expanded', 'true');
    applyVisualSettings();
    renderFavoriteLeaguePills();
    renderFavoriteSportPills();
    renderTeamChips();
    loadTeamDirectories();
  }

  async function finishFavoriteOnboarding() {
    if (!favoriteOnboardingActive) return;
    favoriteOnboardingActive = false;
    for (const node of favoriteOnboardingHiddenNodes) node.hidden = false;
    favoriteOnboardingHiddenNodes = [];
    document.getElementById('favoriteOnboardingBanner')?.remove();
    document.getElementById('favoriteOnboardingFooter')?.remove();
    els.settingsDrawer?.classList.remove('onboarding-active');
    await confirmFavoriteSelection();
    await updateSettings({ favoriteSetupComplete: true });
    closeSettingsDrawer();
  }

  function openFavoriteOnboarding() {
    buildSettingsDrawerUI();
    favoriteSelectionDraft = {
      favoriteSports: [...(state.settings.favoriteSports || [])],
      favoriteLeagues: [...(state.settings.favoriteLeagues || [])]
    };
    const body = els.settingsDrawer && els.settingsDrawer.querySelector('.overlay-body');
    const content = body && body.querySelector('.settings-content');
    const favoriteGroup = body && body.querySelector('[aria-label="Favorite teams"]');
    const sportsGroup = body && body.querySelector('[aria-label="Favorite sports & leagues"]');
    if (!body || !content || !favoriteGroup || !sportsGroup) return;
    document.getElementById('favoriteOnboardingBanner')?.remove();
    document.getElementById('favoriteOnboardingFooter')?.remove();
    favoriteOnboardingActive = true;
    els.settingsDrawer?.classList.add('onboarding-active');
    favoriteOnboardingHiddenNodes = Array.from(content.children).filter(node => node !== favoriteGroup && node !== sportsGroup);
    favoriteOnboardingHiddenNodes.forEach((node) => { node.hidden = true; });
    const banner = el('section', 'favorite-onboarding-banner');
    banner.id = 'favoriteOnboardingBanner';
    banner.append(
      el('span', 'favorite-onboarding-kicker', 'WELCOME TO GLASS SCORES'),
      el('h2', 'favorite-onboarding-title', 'Build your personalized Home screen'),
      el('p', 'favorite-onboarding-copy', 'Choose the sports or leagues you follow, then star individual teams. Home will show games from your selected leagues and matchups involving your favorite teams. You can change these choices anytime in Settings.')
    );
    const footer = el('div', 'favorite-onboarding-footer');
    footer.id = 'favoriteOnboardingFooter';
    const skip = el('button', 'favorite-onboarding-skip', 'Maybe later');
    skip.type = 'button';
    skip.addEventListener('click', () => { void finishFavoriteOnboarding(); });
    const done = el('button', 'favorite-onboarding-done', 'Confirm');
    done.type = 'button';
    done.addEventListener('click', () => { void finishFavoriteOnboarding(); });
    footer.append(skip, done);
    content.prepend(banner);
    content.append(footer);
    els.settingsDrawer.hidden = false;
    syncSearchBarVisibility();
    els.settingsDrawer.setAttribute('aria-hidden', 'false');
    if (els.settingsBtn) els.settingsBtn.setAttribute('aria-expanded', 'true');
    renderFavoriteLeaguePills();
    renderFavoriteSportPills();
    renderFavoriteLeaguePills();
    renderFavoriteSportPills();
    renderTeamChips();
    loadTeamDirectories();
    requestAnimationFrame(() => {
      sportsGroup.scrollIntoView({ block: 'start', behavior: 'smooth' });
    });
  }

  function closeSettingsDrawer() {
    if (favoriteOnboardingActive) {
      void finishFavoriteOnboarding();
      return;
    }
    els.settingsDrawer.hidden = true;
    syncSearchBarVisibility();
    els.settingsDrawer.setAttribute('aria-hidden', 'true');
    if (els.settingsBtn) els.settingsBtn.setAttribute('aria-expanded', 'false');
  }

  function normalizePickerText(value) {
    return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  }

  const SOCCER_FAVORITE_COMPETITIONS = [
    ['eng.1', 'Premier League'], ['eng.2', 'Championship'], ['esp.1', 'La Liga'],
    ['ger.1', 'Bundesliga'], ['ita.1', 'Serie A'], ['fra.1', 'Ligue 1'],
    ['usa.1', 'MLS'], ['mex.1', 'Liga MX'], ['uefa.champions', 'Champions League'],
    ['uefa.europa', 'Europa League'], ['ned.1', 'Eredivisie'], ['por.1', 'Primeira Liga'],
    ['sco.1', 'Scottish Premiership'], ['bra.1', 'Brasileirão'],
    ['conmebol.libertadores', 'Copa Libertadores'], ['usa.nwsl', 'NWSL']
  ];

  async function loadTeamDirectories() {
    if (state.teamDirectoryLoading) return;
    const pending = LEAGUES.filter((league) => !state.teamDirectoryLoaded[league]);
    if (!pending.length) return;
    state.teamDirectoryLoading = true;
    if (els.favoriteDirectoryCount) els.favoriteDirectoryCount.textContent = 'Loading full team directories…';
    try {
      await Promise.all(pending.map(async (league) => {
        if (league !== 'SOCCER') {
          try {
            const result = await window.widget.fetchTeamDirectory(league);
            if (result && result.ok && Array.isArray(result.teams)) {
              state.teamDirectories[league] = result.teams;
              state.teamDirectoryLoaded[league] = true;
            }
          } catch (_) {}
          return;
        }
        const results = await Promise.allSettled(SOCCER_FAVORITE_COMPETITIONS.map(async ([competitionId, competitionName]) => {
          const result = await window.widget.fetchTeamDirectory('SOCCER', competitionId);
          if (!result || !result.ok || !Array.isArray(result.teams)) throw new Error(result?.error || 'Team directory unavailable');
          return result.teams.map((team) => ({ ...team, league: 'SOCCER', competitionId, competitionName }));
        }));
        const teams = results.flatMap((result) => result.status === 'fulfilled' ? result.value : []);
        if (teams.length) {
          state.teamDirectories.SOCCER = teams;
          state.teamDirectoryLoaded.SOCCER = true;
        }
      }));
    } finally {
      state.teamDirectoryLoading = false;
      renderTeamChips();
    }
  }

  function renderFavoriteLeaguePills() {
    // Backward-compatible entry point for existing onboarding and Settings callers.
    renderFavoriteSportPills();
  }

  function favoriteSelectionHasChanges() {
    const currentSports = [...(state.settings.favoriteSports || [])].sort();
    const draftSports = [...(favoriteSelectionDraft.favoriteSports || [])].sort();
    const currentLeagues = [...(state.settings.favoriteLeagues || [])].sort();
    const draftLeagues = [...(favoriteSelectionDraft.favoriteLeagues || [])].sort();
    return JSON.stringify(currentSports) !== JSON.stringify(draftSports) ||
      JSON.stringify(currentLeagues) !== JSON.stringify(draftLeagues);
  }

  function renderFavoriteSelectionConfirmState() {
    const button = document.getElementById('favoriteSelectionConfirm');
    const status = document.getElementById('favoriteSelectionStatus');
    const hasChanges = favoriteSelectionHasChanges();
    if (button) button.disabled = !hasChanges;
    if (status) {
      status.textContent = hasChanges
        ? 'You have unconfirmed changes.'
        : 'Your selections are up to date.';
    }
  }

  async function confirmFavoriteSelection() {
    const favoriteSports = [...(favoriteSelectionDraft.favoriteSports || [])];
    const favoriteLeagues = [...(favoriteSelectionDraft.favoriteLeagues || [])];
    const hasChanges = favoriteSelectionHasChanges();
    if (hasChanges) {
      await updateSettings({ favoriteSports, favoriteLeagues });
    }
    renderFavoriteSportPills();
    renderFavoriteLeaguePills();
    const status = document.getElementById('favoriteSelectionStatus');
    if (status) status.textContent = 'Selections confirmed. Your Home feed will use these choices.';
  }

  function renderTeamChips() {
    const activeLeague = state.favLeagueFilter || 'ALL';
    const query = normalizePickerText(els.favTeamSearchInput && els.favTeamSearchInput.value);
    if (els.favLeagueFilters) {
      els.favLeagueFilters.querySelectorAll('[data-fav-league]').forEach((button) => {
        const active = button.dataset.favLeague === activeLeague;
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', String(active));
      });
    }
    if (els.clearFavTeamSearch) els.clearFavTeamSearch.hidden = !query;
    if (!els.teamChipGrid) return;
    els.teamChipGrid.replaceChildren();

    const leagues = activeLeague === 'ALL' ? LEAGUES : [activeLeague];
    const teams = [];
    for (const league of leagues) {
      const directory = state.teamDirectories[league] || [];
      for (const team of directory) teams.push({ ...team, league });
      // Fallback while a league directory is temporarily unavailable.
      if (!directory.length) {
        const fallback = state.data[league] ? state.data[league].games.flatMap((game) => [game.away, game.home]) : [];
        for (const team of fallback) {
          if (team && team.abbr) teams.push({ ...team, league });
        }
      }
    }

    const deduped = new Map();
    for (const team of teams) {
      // ESPN can list a club in both its domestic league and UEFA competition.
      // In Favorites it should appear once, with the first (domestic) league label.
      const identity = team.league === 'SOCCER'
        ? (team.id ? 'SOCCER:ID:' + team.id : 'SOCCER:ABBR:' + String(team.abbr || '').toUpperCase())
        : `${team.league}:${team.id || team.abbr}`;
      if (!deduped.has(identity)) deduped.set(identity, team);
    }
    const allUniqueTeams = [...deduped.values()];
    const filtered = allUniqueTeams.filter((team) => {
      if (!query) return true;
      const haystack = normalizePickerText([
        team.name, team.fullName, team.shortName, team.location,
        team.nickname, team.abbr, team.abbreviation, team.league, team.competitionName
      ].filter(Boolean).join(' '));
      return query.split(/\s+/).every((token) => haystack.includes(token));
    }).sort((a, b) => a.league.localeCompare(b.league) || String(a.name).localeCompare(String(b.name)));

    if (els.favoriteDirectoryCount) {
      const total = allUniqueTeams.length;
      els.favoriteDirectoryCount.textContent = total
        ? `${filtered.length.toLocaleString()} shown · ${total.toLocaleString()} unique teams`
        : (state.teamDirectoryLoading ? 'Loading teams…' : 'Team directory unavailable');
    }

    if (!filtered.length) {
      els.teamChipGrid.append(el('div', 'favorite-team-empty', query ? 'No teams match that search.' : 'No teams available. Check your connection and reopen Settings.'));
      return;
    }

    for (const team of filtered) {
      const abbr = team.abbr || team.abbreviation || '—';
      const fav = isTeamFav(team.league, abbr);
      const chip = el('button', `team-picker-item${fav ? ' active' : ''}`);
      chip.type = 'button';
      chip.setAttribute('aria-pressed', String(fav));
      chip.title = `${fav ? 'Remove' : 'Add'} ${team.name || abbr} (${team.league}) ${fav ? 'from' : 'to'} favorites`;
      chip.append(createTeamLogoFrame(team, team.league, 'team-picker-logo', 'team-picker-logo-frame'));
      const meta = el('span', 'team-picker-meta');
      meta.append(el('span', 'team-picker-name', team.fullName || team.name || team.shortName || abbr));
      meta.append(el('span', 'team-picker-sub', team.league === 'SOCCER' ? `${team.competitionName || 'Soccer'} · ${abbr}` : `${team.league} · ${abbr}${team.location && team.location !== team.name ? ' · ' + team.location : ''}`));
      chip.append(meta, el('span', 'team-picker-star', fav ? '\u2605' : '☆'));
      chip.onclick = () => toggleFavoriteTeam(team.league, abbr);
      els.teamChipGrid.append(chip);
    }
  }


  const STANDINGS_LABELS = {
    NBA: 'NBA', NFL: 'NFL', MLB: 'MLB', SOCCER: 'Premier League', CBB: 'College Basketball', CFB: 'College Football', UFC: 'MMA Rankings', F1: 'Formula 1', BOXING: 'Boxing Rankings'
  };

  state.ufcWeightClassFilter = 'ALL';

  function selectedStandingsLeague() {
    if (state.homeView === 'standings' && state.standingsPick && STANDINGS_LABELS[state.standingsPick]) return state.standingsPick;
    const selected = state.tab === 'F1' ? 'F1' : (SCORE_LEAGUES.includes(state.tab) ? state.tab : 'NBA');
    return selected;
  }


  function isExcludedStreamCategory(category) {
    if (!category || typeof category !== 'object') return false;
    const key = String(category.key || '').trim().toLowerCase();
    const label = String(category.label || category.name || '').trim().toLowerCase();
    const kind = String(category.kind || '').trim().toLowerCase();
    const combined = `${key} ${label} ${kind}`;
    const alwaysOn = /24\s*\/\s*7|always[\s_-]*on/.test(combined);
    const americanFootball = /^american[\s_-]*football(?:[\s_-]*streams?)?$/.test(key) ||
      /^american football(?: streams?)?$/.test(label);
    return alwaysOn || americanFootball;
  }

  function isMotorsportsStreamCategory(category) {
    if (!category || typeof category !== 'object') return false;
    const text = [category.key, category.label, category.name, category.kind].filter(Boolean).join(' ').toLowerCase();
    return /motor[\s_-]*sports?|racing|formula[\s_-]*1|\bf1\b|nascar|motogp/.test(text);
  }

  const STREAM_HUB_SPORT_HINTS = [
    { label: 'Basketball', icon: '🏀', words: ['basketball', 'nba', 'wnba', 'college basketball'] },
    { label: 'Soccer', icon: '⚽', words: ['soccer', 'premier league', 'champions league'] },
    { label: 'Hockey', icon: '🏒', words: ['hockey', 'nhl'] },
    { label: 'Baseball', icon: '⚾', words: ['baseball', 'mlb'] },
    { label: 'Motorsports', icon: '🏎️', words: ['motorsport', 'formula 1', 'f1', 'nascar', 'motogp'] },
    { label: 'Fight Sports', icon: '🥊', words: ['ufc', 'mma', 'boxing', 'fight'] },
    { label: 'Tennis', icon: '🎾', words: ['tennis', 'atp', 'wta'] },
    { label: 'Rugby', icon: '🏉', words: ['rugby'] },
    { label: 'Golf', icon: '⛳', words: ['golf', 'pga', 'lpga'] },
    { label: 'Billiards', icon: '🎱', words: ['billiard', 'snooker', 'pool'] },
    { label: 'Cricket', icon: '🏏', words: ['cricket', 'icc'] },
    { label: 'Darts', icon: '🎯', words: ['darts', 'pdc'] },
    { label: 'Volleyball', icon: '🏐', words: ['volleyball'] },
    { label: 'Table Tennis', icon: '🏓', words: ['table tennis', 'ping pong'] },
    { label: 'Badminton', icon: '🏸', words: ['badminton'] },
    { label: 'Handball', icon: '🤾', words: ['handball'] },
    { label: 'Cycling', icon: '🚴', words: ['cycling', 'tour de france'] },
    { label: 'Wrestling', icon: '🤼', words: ['wrestling'] },
    { label: 'Athletics', icon: '🏃', words: ['athletics', 'track and field'] },
    { label: 'Swimming', icon: '🏊', words: ['swimming', 'aquatics'] },
    { label: 'Esports', icon: '🎮', words: ['esports', 'e sports'] },
    { label: 'Australian Football', icon: '🏉', words: ['afl', 'australian rules'] }
  ];

  function inferStreamSportLabel(item) {
    const raw = item && item.raw && typeof item.raw === 'object' ? item.raw : {};
    const text = [
      item && item.sport, item && item.title, item && item.description,
      item && item.catalogName, raw.sport, raw.sportName, raw.league,
      raw.category, raw.competition,
      ...(Array.isArray(item && item.genres) ? item.genres : []),
      ...(Array.isArray(raw.genres) ? raw.genres : [])
    ].filter(Boolean).join(' ').toLowerCase();
    return STREAM_HUB_SPORT_HINTS.find((sport) =>
      sport.words.some((word) => text.includes(word))
    ) || { label: 'Other Sports', icon: '🏆' };
  }

  function streamHubEventKey(item) {
    const normalize = (value) => String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
      .replace(/\s+/g, ' ');
    const title = normalize(item && item.title);
    const date = normalize(String(item && item.releaseInfo || '').slice(0, 16));
    return title ? title + '|' + date : '';
  }

  async function loadLiveNowIndex(forceRefresh = false) {
    const hub = state.streamsHub;
    const cacheAgeMs = 12000;
    if (!forceRefresh && hub.liveNowFetchedAt &&
        Date.now() - hub.liveNowFetchedAt < cacheAgeMs) {
      return hub.liveNowIds;
    }
    if (hub.liveNowPromise) return hub.liveNowPromise;
    if (!hub.liveCatalog || !hub.liveCatalog.id) {
      throw new Error('The addon manifest does not expose its dedicated Live Now sports catalog. Scheduled events are being hidden rather than shown as live.');
    }

    hub.liveNowLoading = true;
    hub.liveNowPromise = (async () => {
      const ids = new Set();
      const keys = new Set();
      const liveItems = [];
      let skip = 0;
      let pages = 0;
      while (pages < 25 && skip < 500) {
        const response = await window.widget.fetchStreamCatalog(
          hub.liveCatalog.id, hub.liveCatalog.type || 'sport', skip, ''
        );
        if (!response || !response.ok) {
          throw new Error(response && response.message || 'Could not read the addon Live Now feed.');
        }
        const rows = Array.isArray(response.items) ? response.items : [];
        for (const entry of rows) {
          if (!entry || !entry.id) continue;
          ids.add(String(entry.id));
          liveItems.push(entry);
          const key = streamHubEventKey(entry);
          if (key) keys.add(key);
        }
        pages += 1;
        const nextSkip = Number(response.nextSkip);
        if (response.hasMore !== true || !Number.isFinite(nextSkip) || nextSkip <= skip) break;
        skip = nextSkip;
      }
      hub.liveNowIds = ids;
      hub.liveNowKeys = keys;
      hub.liveNowItems = liveItems;
      hub.liveNowFetchedAt = Date.now();
      return ids;
    })();
    try {
      return await hub.liveNowPromise;
    } finally {
      hub.liveNowLoading = false;
      hub.liveNowPromise = null;
    }
  }

  function providerLiveTitleTokens(item) {
    const normalize = (value) => String(value || '').normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
    return normalize(item && (item.title || item.name || item.description))
      .split(' ').filter((token) => token.length >= 2 &&
        !['vs', 'versus', 'at', 'live', 'now', 'game', 'match', 'basketball', 'football', 'ncaa', 'ncaam', 'ncaaf'].includes(token));
  }

  function providerLiveTitleMatchesGame(item, game) {
    const tokens = providerLiveTitleTokens(item);
    if (tokens.length < 2 || !game) return false;
    const names = [game.away && game.away.abbr, game.away && game.away.name, game.away && game.away.fullName,
      game.home && game.home.abbr, game.home && game.home.name, game.home && game.home.fullName].filter(Boolean).join(' ');
    const haystack = String(names).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
    return tokens.every((token) => haystack.includes(token));
  }

  function isNearProviderLiveStart(game, now) {
    const start = Date.parse(game && game.date || '');
    return Number.isFinite(start) && Math.abs(now - start) <= 18 * 60 * 60 * 1000;
  }

  async function syncProviderLiveGames(forceRefresh = false) {
    const hub = state.streamsHub;
    if (hub.forcedLiveSyncPromise) return hub.forcedLiveSyncPromise;
    if (!forceRefresh && hub.forcedLiveSyncAt && Date.now() - hub.forcedLiveSyncAt < 20000) return hub.forcedLiveGames;
    if (!window.widget || typeof window.widget.fetchStreamCatalogs !== 'function' ||
        typeof window.widget.fetchStreamCatalog !== 'function') return hub.forcedLiveGames;

    hub.forcedLiveSyncPromise = (async () => {
      try {
        if (!hub.liveCatalog || !hub.liveCatalog.id) {
          const catalogs = await window.widget.fetchStreamCatalogs(false);
          if (!catalogs || !catalogs.ok || !catalogs.liveCatalog || !catalogs.liveCatalog.id) return hub.forcedLiveGames;
          hub.liveCatalog = catalogs.liveCatalog;
        }
        await loadLiveNowIndex(forceRefresh);
        const liveItems = (hub.liveNowItems || []).filter((item) => item && item.id && providerLiveTitleTokens(item).length >= 2).slice(0, 40);
        const now = Date.now();
        const scoreboardGames = SCORE_LEAGUES.flatMap((league) => state.data[league].games || []);
        const forced = new Map();
        const unresolved = [];

        for (const item of liveItems) {
          const existing = scoreboardGames.find((game) => game.state !== 'post' &&
            isNearProviderLiveStart(game, now) && providerLiveTitleMatchesGame(item, game));
          if (existing) {
            existing.state = 'in';
            existing.providerLive = true;
            if (!existing.statusName || /scheduled|pre.?game/i.test(existing.statusName)) existing.statusName = 'LIVE · STREAM AVAILABLE';
            forced.set(String(existing.league) + ':' + String(existing.id), existing);
          } else {
            unresolved.push(item);
          }
        }

        // If ESPN's selected-day scoreboard omitted an event, recover the
        // actual ESPN game object from team schedules using the provider's
        // confirmed-live event title, then surface it in the Live feed.
        const lookups = unresolved.slice(0, 12).map(async (item) => {
          if (typeof window.widget.searchGames !== 'function') return null;
          const response = await window.widget.searchGames(String(item.title || item.name || ''));
          const results = Array.isArray(response && response.results) ? response.results : [];
          const match = results.filter((game) => game && game.state !== 'post' &&
            isNearProviderLiveStart(game, now) && providerLiveTitleMatchesGame(item, game))
            .sort((a, b) => Math.abs(Date.parse(a.date) - now) - Math.abs(Date.parse(b.date) - now))[0];
          if (!match) return null;
          match.state = 'in';
          match.providerLive = true;
          if (!match.statusName || /scheduled|pre.?game/i.test(match.statusName)) match.statusName = 'LIVE · STREAM AVAILABLE';
          return match;
        });
        const recovered = await Promise.allSettled(lookups);
        for (const result of recovered) {
          if (result.status !== 'fulfilled' || !result.value) continue;
          const game = result.value;
          forced.set(String(game.league) + ':' + String(game.id), game);
        }

        hub.forcedLiveGames = [...forced.values()];
        hub.forcedLiveSyncAt = Date.now();
        return hub.forcedLiveGames;
      } catch (error) {
        console.warn('Could not reconcile Sports Streams Live Now events with ESPN games:', error);
        return hub.forcedLiveGames;
      }
    })();
    try { return await hub.forcedLiveSyncPromise; }
    finally { hub.forcedLiveSyncPromise = null; }
  }

  function streamHubCategory() {
    return state.streamsHub.categories.find((category) =>
      category.key === state.streamsHub.categoryKey
    ) || null;
  }

  function renderStreamCategoryNav() {
    // Stream categories now appear only in the Motorsports section.
  }

  function isF1SkySportsChannelEntry(item) {
    if (!item || typeof item !== 'object') return false;
    const raw = item.raw && typeof item.raw === 'object' ? item.raw : {};
    const title = String(item.title || item.name || raw.name || raw.title || '');
    return /sky\s*sports?\s*f1|skyf1/i.test(title) &&
      !/grand prix|qualifying|practice|sprint|race weekend/i.test(title);
  }

  function f1SkySportsChannelQuality(item) {
    const raw = item && item.raw && typeof item.raw === 'object' ? item.raw : {};
    const text = [
      item && item.title, item && item.description,
      raw.name, raw.title, raw.description, raw.quality
    ].filter(Boolean).join(' ').toLowerCase();
    if (/\b4k\b|\buhd\b|2160p?|3840\s*[x×]/i.test(text)) return { label: '4K', resolution: '2160p' };
    if (/\bfhd\b|\b1080p?\b|1920\s*[x×]/i.test(text)) return { label: 'FHD', resolution: '1080p' };
    if (/\b720p?\b/i.test(text)) return { label: 'HD', resolution: '720p' };
    return { label: 'Sky Sports F1', resolution: '' };
  }

  function isFormulaOneLiveEvent(item) {
    if (!item || typeof item !== 'object') return false;
    const raw = item.raw && typeof item.raw === 'object' ? item.raw : {};
    const text = [
      item.title, item.description, item.sport, item.catalogName,
      raw.sport, raw.sportName, raw.league, raw.category,
      ...(Array.isArray(item.genres) ? item.genres : []),
      ...(Array.isArray(raw.genres) ? raw.genres : [])
    ].filter(Boolean).join(' ').toLowerCase();
    if (/\b(motogp|nascar|indycar|wec|imsa|formula e|formula 2|formula 3|rally)\b/.test(text)) return false;
    return /formula\s*1|\bf1\b|grand prix|qualifying|practice|sprint/.test(text);
  }

  function renderF1AlwaysOnChannels() {
    const section = els.motorsports24x7Section;
    const grid = els.motorsports24x7Grid;
    if (!section || !grid) return;
    const hub = state.streamsHub;
    const visible = state.homeView === 'motorsports';
    section.hidden = !visible;
    if (!visible) return;

    const channels = Array.isArray(hub.f1ChannelItems) ? hub.f1ChannelItems : [];
    if (els.motorsports24x7Status) {
      els.motorsports24x7Status.textContent = channels.length
        ? channels.length + ' permanent F1 channel feed(s) discovered from your configured addon.'
        : (hub.loading || hub.categoriesLoading
          ? 'Searching the Motorsports catalog for permanent F1 channel feeds…'
          : 'No permanent Sky Sports F1 channel feeds were returned by the configured addon.');
    }
    grid.replaceChildren();
    channels.forEach((channel) => {
      const quality = f1SkySportsChannelQuality(channel);
      const card = el('article', 'motorsports-24x7-card');
      const details = el('div', 'motorsports-24x7-copy');
      const badges = el('div', 'motorsports-24x7-badges');
      badges.append(
        el('span', 'stream-catalog-badge always-on', '24/7'),
        el('span', 'motorsports-24x7-quality', quality.label)
      );
      details.append(
        badges,
        el('strong', 'motorsports-24x7-title', channel.title || channel.name || 'Sky Sports F1'),
        el('span', 'motorsports-24x7-description', channel.description || channel.catalogName || 'Always-on Formula 1 channel feed')
      );
      const watch = el('button', 'motorsports-24x7-watch', 'WATCH CHANNEL');
      watch.type = 'button';
      watch.addEventListener('click', async () => {
        watch.disabled = true;
        watch.textContent = 'CHECKING…';
        if (els.motorsports24x7Status) els.motorsports24x7Status.textContent = 'Resolving ' + (channel.title || 'Sky Sports F1') + ' from your addon…';
        try {
          const streams = await resolveF1SkySportsChannelSources(channel);
          if (!streams.length) throw new Error('The addon did not return a playable source for this F1 channel.');
          sortStreamsByQualityInPlace(streams);
          const opened = await window.widget.openStreamWindow({
            title: channel.title || ('Sky Sports F1 ' + quality.label),
            gameId: 'f1-24x7:' + String(channel.id || channel.key),
            league: 'F1',
            streams,
            selectedIndex: 0,
            multiViewGames: buildMultiViewGamesSnapshot()
          });
          if (!opened || !opened.ok) throw new Error(opened && opened.message || 'The F1 channel player could not be opened.');
          if (els.motorsports24x7Status) els.motorsports24x7Status.textContent = 'Opened ' + (channel.title || 'Sky Sports F1') + ' · ' + streams.length + ' source(s).';
        } catch (error) {
          if (els.motorsports24x7Status) els.motorsports24x7Status.textContent = String(error && error.message || error || 'Could not open this F1 channel.');
        } finally {
          watch.disabled = false;
          watch.textContent = 'WATCH CHANNEL';
        }
      });
      card.append(details, watch);
      grid.append(card);
    });
  }

  function renderStreamHub() {
    renderF1AlwaysOnChannels();
    if (!els.streamCatalogGrid) return;
    renderStreamCategoryNav();

    if (els.streamCatalogStatus) {
      els.streamCatalogStatus.textContent = state.streamsHub.error ||
        (state.streamsHub.loading
          ? 'Loading addon catalog entries…'
          : (streamHubCategory() && streamHubCategory().key === 'always-on'
            ? state.streamsHub.items.length + ' always-on channels.'
            : state.streamsHub.items.length + ' events confirmed in the addon Live Now feed.'));
    }

    els.streamCatalogGrid.replaceChildren();
    if (state.streamsHub.loading && !state.streamsHub.items.length) {
      els.streamCatalogGrid.append(el('div', 'stream-hub-empty', 'Loading sports catalogs…'));
      if (els.streamCatalogMore) els.streamCatalogMore.hidden = true;
      return;
    }

    const query = String(state.streamsHub.search || '').trim().toLowerCase();
    const visibleItems = state.streamsHub.items.filter((item) => {
      if (!query) return true;
      return [
        item.title,
        item.description,
        item.catalogName,
        item.sportLabel,
        ...(Array.isArray(item.genres) ? item.genres : [])
      ].filter(Boolean).join(' ').toLowerCase().includes(query);
    });

    if (!visibleItems.length) {
      const category = streamHubCategory();
      let message = 'No live events were returned by this addon category.';
      if (query) {
        message = 'No catalog entries match your search.';
      }
      els.streamCatalogGrid.append(el('div', 'stream-hub-empty', message));
    }

    for (const item of visibleItems) {
      const card = el('article', 'stream-catalog-card');
      const head = el('div', 'stream-catalog-card-head');

      if (item.poster && String(item.poster).toLowerCase().startsWith('https://')) {
        const poster = el('img', 'stream-catalog-poster');
        poster.src = item.poster;
        poster.alt = '';
        poster.loading = 'lazy';
        poster.addEventListener('error', () => poster.remove(), { once: true });
        head.append(poster);
      }

      const copy = el('div', 'stream-catalog-card-copy');
      const badges = el('div', 'stream-catalog-badges');
      const sport = item.sportLabel || inferStreamSportLabel(item).label;
      if (item.is24x7) {
        badges.append(el('span', 'stream-catalog-badge always-on', '24/7'));
      } else {
        badges.append(
          el('span', 'stream-catalog-badge', sport),
          el('span', 'stream-catalog-badge live-now', 'LIVE NOW')
        );
      }
      copy.append(
        badges,
        el('strong', 'stream-catalog-title', item.title || 'Sports event'),
        el('span', 'stream-catalog-description', item.description || item.releaseInfo || item.catalogName || '')
      );
      head.append(copy);

      const actions = el('div', 'stream-catalog-actions');
      const expand = el(
        'button',
        'stream-catalog-open-btn',
        item.sourcesLoading ? 'Checking…' : item.sourcesLoaded
          ? ((state.streamsHub.expandedKey === item.key ? 'Hide Sources' : (item.streams.length + ' Sources')))
          : 'Find Streams'
      );
      expand.type = 'button';
      expand.disabled = item.sourcesLoading;
      expand.addEventListener('click', () => {
        if (state.streamsHub.expandedKey === item.key) {
          state.streamsHub.expandedKey = '';
          renderStreamHub();
          return;
        }
        state.streamsHub.expandedKey = item.key;
        if (!item.sourcesLoaded) void loadStreamHubItemSources(item);
        else renderStreamHub();
      });
      actions.append(expand);
      card.append(head, actions);

      if (state.streamsHub.expandedKey === item.key) {
        const sourcePanel = el('div', 'stream-catalog-sources');
        if (item.sourcesLoading) {
          sourcePanel.append(el('div', 'stream-source-empty', 'Checking the addon for compatible stream sources…'));
        } else if (!item.sourcesLoaded) {
          sourcePanel.append(el('div', 'stream-source-empty', 'Select Find Streams to inspect this event.'));
        } else if (!item.streams.length) {
          sourcePanel.append(el('div', 'stream-source-empty', item.sourceMessage || 'No compatible direct streams were returned.'));
          if (item.unsupportedCount) {
            sourcePanel.append(el('div', 'stream-source-note',
              item.unsupportedCount + ' DASH source(s) were skipped because DASH playback is not installed in this player.'));
          }
          const retry = el('button', 'stream-source-retry', 'Check Again');
          retry.type = 'button';
          retry.addEventListener('click', () => {
            item.sourcesLoaded = false;
            void loadStreamHubItemSources(item);
          });
          sourcePanel.append(retry);
        } else {
          item.streams.forEach((stream, index) => {
            const button = el('button', 'stream-source-option');
            button.type = 'button';
            const details = el('span', 'stream-source-option-copy');
            const label = [
              stream.resolution && stream.resolution !== 'Unknown' ? stream.resolution : '',
              stream.name || 'Stream'
            ].filter(Boolean).join(' · ');
            details.append(
              el('strong', '', label),
              el('small', '', (stream.premium === true || /premium/i.test((stream.name || '') + ' ' + (stream.description || ''))) ? 'PREMIUM SOURCE' : 'AVAILABLE STREAM')
            );
            button.append(details, el('span', 'stream-source-play', 'PLAY  ▶'));
            button.addEventListener('click', () => void openAddonStreamPlayer(item, index));
            sourcePanel.append(button);
          });
          if (item.channelSourceMessage) {
            sourcePanel.append(el('div', 'stream-source-note', item.channelSourceMessage));
          }
          if (item.unsupportedCount) {
            sourcePanel.append(el('div', 'stream-source-note',
              item.unsupportedCount + ' source(s) were not compatible with the current player and were hidden.'));
          }
        }
        card.append(sourcePanel);
      }
      els.streamCatalogGrid.append(card);
    }

    const category = streamHubCategory();
    const progress = category ? state.streamsHub.categoryProgress.get(category.key) : null;
    const hasMore = progress && Array.from(progress.values()).some((entry) => entry && entry.hasMore);
    if (els.streamCatalogMore) els.streamCatalogMore.hidden = !hasMore || state.streamsHub.loading;
  }

  async function resolveF1SkySportsChannelSources(channel) {
    const hub = state.streamsHub;
    if (!channel || !channel.key) return [];
    const cached = hub.f1ChannelSourceCache.get(channel.key);
    if (Array.isArray(cached)) return cached;
    try {
      const result = await window.widget.resolveCatalogStreams(
        channel.catalogId,
        channel.catalogType,
        channel.id
      );
      if (!result || !result.ok || !Array.isArray(result.streams) || !result.streams.length) return [];
      const quality = f1SkySportsChannelQuality(channel);
      const label = quality.label === 'Sky Sports F1'
        ? 'Sky Sports F1'
        : quality.label + ' · Sky Sports F1';
      const streams = result.streams.map((stream) => ({
        ...stream,
        name: (label + ' · ' + (stream.name || 'Stream')).slice(0, 140),
        resolution: (!stream.resolution || stream.resolution === 'Unknown')
          ? (quality.resolution || 'Unknown')
          : stream.resolution,
        description: [stream.description, 'Live Sky Sports F1 channel source'].filter(Boolean).join(' · '),
        f1ChannelSource: true
      }));
      hub.f1ChannelSourceCache.set(channel.key, streams);
      return streams;
    } catch (error) {
      console.warn('[streams] Could not resolve Sky Sports F1 channel source:', error);
      return [];
    }
  }

  async function loadStreamHubItemSources(item) {
    if (!item || item.sourcesLoading || item.sourcesLoaded) return;
    item.sourcesLoading = true;
    item.channelSourceMessage = '';
    renderStreamHub();
    try {
      try {
        const result = await window.widget.resolveCatalogStreams(
          item.catalogId,
          item.catalogType,
          item.id
        );
        item.streams = result && result.ok && Array.isArray(result.streams)
          ? result.streams.slice()
          : [];
        item.unsupportedCount = Number(result && result.unsupportedCount) || 0;
        item.sourceMessage = result && result.message ||
          (result && result.reason === 'RATE_LIMITED'
            ? 'The addon rate limit was reached. Wait before checking another event.'
            : 'No compatible direct streams were found.');
      } catch (error) {
        item.streams = [];
        item.sourceMessage = String(error && error.message || error || 'Could not load stream sources.');
      }

      const activeStreamCategory = streamHubCategory();
      const isMotorsportsStreamView = !!activeStreamCategory &&
        (activeStreamCategory.key === 'all-sports' || isMotorsportsStreamCategory(activeStreamCategory));
      const isF1EventCard = isMotorsportsStreamView && isFormulaOneLiveEvent(item);
      if (isF1EventCard && Array.isArray(state.streamsHub.f1ChannelItems)) {
        const seenUrls = new Set(item.streams.map((stream) => String(stream && stream.url || '')).filter(Boolean));
        let mergedChannelCount = 0;
        for (const channel of state.streamsHub.f1ChannelItems) {
          const channelStreams = await resolveF1SkySportsChannelSources(channel);
          for (const stream of channelStreams) {
            const url = String(stream && stream.url || '');
            if (url && seenUrls.has(url)) continue;
            if (url) seenUrls.add(url);
            item.streams.push(stream);
            mergedChannelCount += 1;
          }
        }
        if (mergedChannelCount) {
          item.channelSourceMessage = 'Merged ' + mergedChannelCount +
            ' Sky Sports F1 source(s) into this Grand Prix event.';
        } else if (state.streamsHub.f1ChannelItems.length) {
          item.channelSourceMessage = 'Sky Sports F1 feeds were detected, but the addon did not return playable links for them.';
        }
      }

      item.sourcesLoaded = true;
      if (item.streams.length) item.sourceMessage = '';
      sortStreamsByQualityInPlace(item.streams);
    } catch (error) {
      item.sourcesLoaded = true;
      item.streams = [];
      item.sourceMessage = String(error && error.message || error || 'Could not load stream sources.');
    } finally {
      item.sourcesLoading = false;
      renderStreamHub();
    }
  }

  async function openAddonStreamPlayer(item, selectedIndex) {
    if (!item || !Array.isArray(item.streams) || !item.streams.length) return;
    if (!window.widget || typeof window.widget.openStreamWindow !== 'function') {
      item.sourceMessage = 'The separate stream player is unavailable in this browser.';
      renderStreamHub();
      return;
    }
    try {
      sortStreamsByQualityInPlace(item.streams);
      const index = Math.max(0, Math.min(item.streams.length - 1, Number(selectedIndex) || 0));
      const selected = item.streams[index];
      const result = await window.widget.openStreamWindow({
        title: item.title || selected.eventTitle || 'Sports Streams',
        gameId: String(item.id || ''),
        league: 'STREAMS',
        streams: item.streams,
        selectedIndex: index,
        multiViewGames: buildMultiViewGamesSnapshot()
      });
      if (!result || !result.ok) throw new Error((result && result.message) || 'Could not open the stream player.');
      if (els.streamCatalogStatus) {
        els.streamCatalogStatus.textContent = 'Opened ' +
          (selected.resolution || 'selected') + ' source for ' + (item.title || 'this event') + '.';
      }
    } catch (error) {
      item.sourceMessage = String(error && error.message || error || 'Could not open stream player.');
      renderStreamHub();
    }
  }

  async function loadStreamHubCategory(categoryKey, append = false) {
    const hub = state.streamsHub;
    const category = hub.categories.find((item) => item.key === categoryKey);
    if (!category || isExcludedStreamCategory(category) || hub.loading) return;
    if (!append) {
      hub.categoryKey = categoryKey;
      hub.items = [];
      hub.f1ChannelItems = [];
      hub.f1ChannelSourceCache = new Map();
      hub.error = '';
      hub.expandedKey = '';
      hub.categoryProgress.set(categoryKey, new Map());
    }
    const progress = hub.categoryProgress.get(categoryKey) || new Map();
    hub.categoryProgress.set(categoryKey, progress);
    const dedupe = new Set(hub.items.map((item) => item.key));
    hub.loading = true;
    renderStreamHub();

    const catalogs = Array.isArray(category.catalogs) ? category.catalogs : [];
    if (!catalogs.length) {
      hub.loading = false;
      hub.error = 'No addon catalogs are available for this sport.';
      renderStreamHub();
      return;
    }

    const isAlwaysOn = category.key === 'always-on' || category.kind === 'always-on';
    let liveIds = new Set();
    let liveKeys = new Set();
    try {
      if (!isAlwaysOn) {
        try {
          liveIds = await loadLiveNowIndex();
          liveKeys = hub.liveNowKeys;
        } catch (error) {
          hub.error = String(error && error.message || error || 'The addon Live Now feed is unavailable.');
          hub.items = [];
          return;
        }
      }

      for (const catalog of catalogs) {
        let prior = progress.get(catalog.id) || { skip: 0, hasMore: true, done: false };
        if (append && !prior.hasMore) continue;
        let pages = 0;
        let skip = prior.skip;
        let hasMore = true;
        while (hasMore && skip < 500 && pages < 25) {
          const response = await window.widget.fetchStreamCatalog(
            catalog.id, catalog.type || 'sport', skip, ''
          );
          if (!response || !response.ok) {
            if (response && response.reason === 'RATE_LIMITED') {
              throw new Error(response.message || 'The Sports Streams provider rate limit was reached.');
            }
            progress.set(catalog.id, Object.assign({}, prior, { hasMore: false, done: true }));
            if (!hub.items.length) hub.error = (response && response.message) || 'Could not load this addon catalog.';
            break;
          }
          const rows = Array.isArray(response.items) ? response.items : [];
          for (const entry of rows) {
            if (!entry || !entry.id) continue;
            const isMotorsportsCatalog = category.key === 'all-sports' || isMotorsportsStreamCategory(category);
            if (isMotorsportsCatalog && isF1SkySportsChannelEntry(entry)) {
              const channelKey = catalog.id + ':' + entry.id;
              if (!hub.f1ChannelItems.some((channel) => channel.key === channelKey)) {
                hub.f1ChannelItems.push(Object.assign({}, entry, {
                  key: channelKey,
                  catalogId: catalog.id,
                  catalogType: catalog.type || 'sport',
                  catalogName: catalog.name || catalog.id
                }));
              }
              continue;
            }
            if (entry.is24x7 === true || catalog.is24x7 === true) continue;
            if (isAlwaysOn) {
              if (!entry.is24x7 && !catalog.is24x7) continue;
            } else {
              const eventKey = streamHubEventKey(entry);
              const inLiveIndex = liveIds.has(String(entry.id)) ||
                (eventKey && liveKeys.has(eventKey)) ||
                entry.isLiveNow === true;
              if (!inLiveIndex) continue;
              const inferred = inferStreamSportLabel(entry);
              if (inferred.label === 'Basketball') continue;
              if (category.key === 'all-sports' && inferred.label !== 'Motorsports') continue;
            }
            const inferred = isAlwaysOn ? null : inferStreamSportLabel(entry);
            const key = category.key === 'all-sports'
              ? String(entry.id)
              : catalog.id + ':' + entry.id;
            if (dedupe.has(key)) continue;
            dedupe.add(key);
            hub.items.push(Object.assign({}, entry, {
              key,
              catalogId: catalog.id,
              catalogType: catalog.type || 'sport',
              catalogName: catalog.name || (response.catalog && response.catalog.name) || catalog.id,
              sportLabel: isAlwaysOn ? '24/7 Channels' :
                category.key === 'all-sports' ? inferred.label : category.label,
              sportIcon: category.key === 'all-sports' ? inferred.icon : category.icon,
              categoryKey: category.key,
              isLiveNow: !isAlwaysOn,
              sourcesLoaded: false,
              sourcesLoading: false,
              streams: []
            }));
          }
          const nextSkip = Number(response.nextSkip);
          hasMore = response.hasMore === true && Number.isFinite(nextSkip) && nextSkip > skip;
          skip = hasMore ? nextSkip : skip + rows.length;
          pages += 1;
          progress.set(catalog.id, { skip, hasMore, done: !hasMore });
        }
      }
      if (!isAlwaysOn && !hub.items.length && !hub.error) {
        hub.error = 'No events are marked Live Now by the addon at the moment. Upcoming and scheduled matches are intentionally hidden.';
      }
    } catch (error) {
      hub.error = String(error && error.message || error || 'Could not load addon catalog.');
    } finally {
      hub.loading = false;
      renderStreamHub();
    }
  }

  function preferredMotorsportsStreamCategory(categories, preferredKey = '') {
    const list = Array.isArray(categories) ? categories : [];
    const requested = list.find((item) =>
      item.key === preferredKey && (isMotorsportsStreamCategory(item) || item.key === 'all-sports')
    );
    return requested ||
      list.find((item) => isMotorsportsStreamCategory(item)) ||
      list.find((item) => item.key === 'all-sports') ||
      null;
  }

  async function loadStreamHubCategories(forceRefresh = false, preferredCategoryKey = '') {
    const hub = state.streamsHub;
    if (hub.categoriesLoading) return;
    if (hub.categoriesLoaded && !forceRefresh) {
      const preferred = preferredMotorsportsStreamCategory(hub.categories, preferredCategoryKey);
      if (!preferred) {
        hub.categoryKey = '';
        hub.items = [];
        hub.error = 'The addon does not expose a Motorsports or All Sports live catalog.';
        renderStreamHub();
        return;
      }
      if (preferred.key !== hub.categoryKey || (!hub.items.length && !hub.loading && !hub.error)) {
        await loadStreamHubCategory(preferred.key, false);
      }
      return;
    }
    hub.categoriesLoading = true;
    hub.error = '';
    if (els.streamCatalogStatus) {
      els.streamCatalogStatus.textContent = 'Reading the Motorsports addon catalog and Live Now feed…';
    }
    if (els.streamCatalogGrid) els.streamCatalogGrid.replaceChildren();
    try {
      const result = await window.widget.fetchStreamCatalogs(forceRefresh);
      if (!result || !result.ok) {
        throw new Error((result && result.message) || 'Could not read the Sports Streams addon manifest.');
      }
      hub.categories = (Array.isArray(result.categories) ? result.categories : [])
        .filter((category) => category && category.key !== 'basketball' && !isExcludedStreamCategory(category));
      hub.liveCatalog = result.liveCatalog || null;
      hub.categoriesLoaded = true;
      hub.categoryProgress.clear();
      hub.liveNowIds = new Set();
      hub.liveNowKeys = new Set();
      hub.liveNowItems = [];
      hub.liveNowFetchedAt = 0;
      hub.f1ChannelItems = [];
      hub.f1ChannelSourceCache = new Map();
      hub.forcedLiveGames = [];
      hub.forcedLiveSyncAt = 0;
      const preferred = preferredMotorsportsStreamCategory(hub.categories, preferredCategoryKey);
      hub.categoryKey = preferred ? preferred.key : '';
      if (!preferred) hub.error = 'The addon does not expose a Motorsports or All Sports live catalog.';
    } catch (error) {
      hub.error = String(error && error.message || error || 'Could not load Motorsports stream catalogs.');
      hub.categoriesLoaded = false;
    } finally {
      hub.categoriesLoading = false;
      renderStreamHub();
    }
    if (!hub.error && hub.categoryKey) await loadStreamHubCategory(hub.categoryKey, false);
  }


  function motorsportsDate(value, includeYear = false) {
    const date = new Date(value || '');
    if (!Number.isFinite(date.getTime())) return 'Date TBA';
    const options = { month: 'short', day: 'numeric' };
    if (includeYear) options.year = 'numeric';
    return new Intl.DateTimeFormat(undefined, options).format(date);
  }

  function motorsportsDateTime(value) {
    const date = new Date(value || '');
    if (!Number.isFinite(date.getTime())) return 'Time TBA';
    return new Intl.DateTimeFormat(undefined, {
      weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'
    }).format(date);
  }

  function nextMotorsportsSessionDate() {
    const data = state.motorsports && state.motorsports.data;
    const openF1 = data && data.openF1 || {};
    const meetings = Array.isArray(openF1.meetings) ? openF1.meetings : [];
    const now = Date.now();
    const sessions = meetings.flatMap((meeting) =>
      (Array.isArray(meeting.sessions) ? meeting.sessions : []).map((session) => ({ session, meeting }))
    ).filter(({ session }) => {
      const start = Date.parse(session.dateStart || '');
      const end = Date.parse(session.dateEnd || session.dateStart || '');
      return Number.isFinite(start) && (start >= now || (Number.isFinite(end) && end >= now));
    }).sort((a, b) => Date.parse(a.session.dateStart) - Date.parse(b.session.dateStart));
    const target = sessions[0] && sessions[0].session.dateStart ||
      meetings.map((meeting) => meeting.dateStart).filter((value) => {
        const time = Date.parse(value || '');
        return Number.isFinite(time) && time >= now;
      }).sort((a, b) => Date.parse(a) - Date.parse(b))[0];
    if (!target) return null;
    const date = new Date(target);
    if (!Number.isFinite(date.getTime())) return null;
    return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0, 0);
  }

  function selectMotorsportsSessionDate(value) {
    const date = new Date(value || '');
    if (!Number.isFinite(date.getTime())) return;
    state.selectedDate = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0, 0);
    cards.clear();
    paintDateBar();
    renderList();
    renderFeaturedGame();
  }

  function startMotorsportsAutoRefresh() {
    const hub = state.motorsports;
    if (hub.refreshTimer) window.clearInterval(hub.refreshTimer);
    if (document.hidden || state.homeView !== 'motorsports') {
      hub.refreshTimer = null;
      return;
    }
    hub.refreshTimer = window.setInterval(() => {
      if (document.hidden || state.homeView !== 'motorsports') return;
      const streamHub = state.streamsHub;
      const jobs = [loadMotorsportsPage(true)];
      if (streamHub.categoriesLoaded && streamHub.categoryKey && !streamHub.loading &&
          !streamHub.categoriesLoading) {
        streamHub.liveNowFetchedAt = 0;
        jobs.push(loadStreamHubCategory(streamHub.categoryKey, false));
      }
      Promise.allSettled(jobs);
    }, 120000);
  }

  function motorsportsCell(value, className = '') {
    const cell = document.createElement('td');
    if (className) cell.className = className;
    if (value && typeof value === 'object' && value.type === 'driver') {
      const wrap = el('span', 'motorsports-driver-cell');
      if (value.headshot) {
        const image = el('img', 'motorsports-driver-headshot');
        image.src = value.headshot;
        image.alt = '';
        image.loading = 'lazy';
        image.referrerPolicy = 'no-referrer';
        image.onerror = () => image.remove();
        wrap.append(image);
      }
      const color = el('span', 'motorsports-team-color');
      if (/^[0-9a-f]{6}$/i.test(String(value.teamColour || ''))) color.style.backgroundColor = '#' + value.teamColour;
      wrap.append(color, el('span', 'motorsports-driver-name', value.name || 'Driver'));
      cell.append(wrap);
      return cell;
    }
    if (value && typeof value === 'object' && value.type === 'constructor') {
      const wrap = el('span', 'motorsports-constructor-cell');
      const color = el('span', 'motorsports-team-color');
      if (/^[0-9a-f]{6}$/i.test(String(value.teamColour || ''))) color.style.backgroundColor = '#' + value.teamColour;
      wrap.append(color, el('strong', '', value.name || 'Constructor'));
      cell.append(wrap);
      return cell;
    }
    cell.textContent = value == null || value === '' ? '—' : String(value);
    return cell;
  }

  function motorsportsTable(rows, columns, emptyMessage, maxRows = 10) {
    const wrap = document.createElement('div');
    wrap.className = 'motorsports-table-scroll';
    if (!Array.isArray(rows) || !rows.length) {
      wrap.append(el('div', 'motorsports-empty', emptyMessage));
      return wrap;
    }
    const table = document.createElement('table');
    table.className = 'motorsports-data-table';
    const head = document.createElement('thead');
    const headerRow = document.createElement('tr');
    columns.forEach((column) => {
      const th = document.createElement('th');
      th.textContent = column.label;
      headerRow.append(th);
    });
    head.append(headerRow);
    const body = document.createElement('tbody');
    rows.slice(0, maxRows).forEach((row, index) => {
      const tr = document.createElement('tr');
      columns.forEach((column) => {
        tr.append(motorsportsCell(column.value(row, index), column.className || ''));
      });
      body.append(tr);
    });
    table.append(head, body);
    wrap.append(table);
    return wrap;
  }

  function renderMotorsportsPage() {
    const hub = state.motorsports;
    const data = hub.data;
    if (!els.motorsportsPanel) return;

    if (els.motorsportsStatus) {
      if (hub.loading) {
        els.motorsportsStatus.textContent = 'Loading Formula 1 season data, race calendar and championship…';
      } else if (hub.error) {
        els.motorsportsStatus.textContent = hub.error;
      } else if (data) {
        const openF1Available = !!(data.openF1 && (
          (Array.isArray(data.openF1.meetings) && data.openF1.meetings.length) || data.openF1.nextRace
        ));
        const partial = [
          !openF1Available && data.errors && data.errors.openF1 ? 'OpenF1 timing enrichment is unavailable; Jolpica season data remains available.' : '',
          data.errors && data.errors.schedule,
          data.errors && data.errors.drivers,
          data.errors && data.errors.constructors
        ].filter(Boolean);
        const updated = new Date(data.updatedAt || Date.now()).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
        els.motorsportsStatus.textContent = partial.length
          ? partial.join(' · ')
          : (openF1Available ? 'OpenF1 schedule and timing data updated ' : 'F1 data updated ') + updated + ' · Times shown in your local timezone.';
      }
    }
    if (!data) {
      if (hub.loading && els.motorsportsSummary) {
        els.motorsportsSummary.replaceChildren(el('div', 'motorsports-empty', 'Loading the current Formula 1 season…'));
      } else if (els.motorsportsSummary) {
        els.motorsportsSummary.replaceChildren(el('div', 'motorsports-empty', hub.error || 'Formula 1 data is not available right now.'));
      }
      return;
    }

    const openF1 = data.openF1 || {};
    const openF1Meetings = Array.isArray(openF1.meetings) ? openF1.meetings : [];
    const jolpicaCalendar = Array.isArray(data.calendar) ? data.calendar : [];
    const calendar = jolpicaCalendar.length ? jolpicaCalendar : openF1Meetings.map((meeting) => ({
      id: meeting.meetingKey, name: meeting.name, location: meeting.location,
      country: meeting.country, circuit: meeting.circuit, startDate: meeting.dateStart,
      endDate: meeting.dateEnd, sessions: Array.isArray(meeting.sessions) ? meeting.sessions : [],
      isCancelled: meeting.isCancelled === true
    }));
    const events = Array.isArray(data.events) ? data.events : [];
    const drivers = Array.isArray(data.drivers) ? data.drivers : [];
    const constructors = Array.isArray(data.constructors) ? data.constructors : [];
    const now = Date.now();
    const openF1NextRace = openF1.nextRace || null;
    const nextRace = calendar.find((race) => {
      const start = Date.parse(race.startDate || '');
      const end = Date.parse(race.endDate || '');
      return Number.isFinite(start) && start <= now && Number.isFinite(end) && end >= now;
    }) || calendar.find((race) => {
      const start = Date.parse(race.startDate || '');
      const end = Date.parse(race.endDate || race.startDate || '');
      return !race.isCancelled && Number.isFinite(end) && end >= now &&
        (!Number.isFinite(start) || start >= now || end >= now);
    }) || calendar.filter((race) => !race.isCancelled)
      .sort((a, b) => Date.parse(b.startDate || '') - Date.parse(a.startDate || ''))[0] || null;
    const completedRaces = calendar.filter((race) => {
      const end = Date.parse(race.endDate || '');
      return Number.isFinite(end) && end < now;
    });

    if (els.motorsportsSummary) {
      els.motorsportsSummary.replaceChildren();
      const leader = drivers[0] || null;
      const constructorLeader = constructors[0] || null;
      [
        { label: 'SEASON', value: String(data.season || '—'), detail: 'Formula 1' },
        { label: 'RACE WEEKENDS', value: String(calendar.length || '—'), detail: completedRaces.length + ' completed' },
        ...(leader ? [{ label: 'DRIVER LEADER', value: leader.name, detail: String(leader.points ?? '—') + ' points' }] : []),
        ...(constructorLeader ? [{ label: 'CONSTRUCTOR LEADER', value: constructorLeader.name, detail: String(constructorLeader.points ?? '—') + ' points' }] : [])
      ].forEach((item) => {
        const card = el('article', 'motorsports-stat-card');
        card.append(
          el('div', 'motorsports-stat-label', item.label),
          el('div', 'motorsports-stat-value', item.value),
          el('div', 'motorsports-stat-detail', item.detail)
        );
        els.motorsportsSummary.append(card);
      });
    }

    if (els.motorsportsNextRace) {
      els.motorsportsNextRace.replaceChildren();
      if (!nextRace) {
        els.motorsportsNextRace.append(el('div', 'motorsports-empty', 'The next Grand Prix has not been posted by ESPN yet.'));
      } else {
        const start = motorsportsDate(nextRace.startDate, true);
        const end = motorsportsDate(nextRace.endDate, true);
        const content = el('div', 'motorsports-next-race-card');
        content.append(
          el('div', 'motorsports-next-race-kicker', 'UP NEXT'),
          el('div', 'motorsports-next-race-name', nextRace.name),
          el('div', 'motorsports-next-race-dates', start === end ? start : start + ' – ' + end),
          el('div', 'motorsports-next-race-note', [nextRace.circuit, nextRace.location, nextRace.country].filter(Boolean).join(' · ') || 'Formula 1 race weekend')
        );
        const raceSessions = Array.isArray(nextRace.sessions) ? nextRace.sessions : [];
        const raceSession = raceSessions.find((session) =>
          String(session.type || session.name || '').trim().toLowerCase() === 'race'
        );
        if (raceSession && raceSession.dateStart) {
          content.append(el('div', 'motorsports-race-start', 'RACE START · ' + motorsportsDateTime(raceSession.dateStart)));
        }
        if (raceSessions.length) {
          const schedule = el('div', 'motorsports-session-schedule');
          schedule.append(el('div', 'motorsports-session-schedule-title', 'REMAINING WEEKEND SESSIONS · LOCAL TIME'));
          raceSessions.forEach((session) => {
            const row = el('div', 'motorsports-session-row');
            const chooseDate = el('button', 'motorsports-session-name motorsports-session-select', session.name || session.type || 'Session');
            chooseDate.type = 'button';
            chooseDate.title = 'Show this F1 session date in the top calendar';
            chooseDate.addEventListener('click', () => selectMotorsportsSessionDate(session.dateStart));
            row.append(chooseDate, el('span', 'motorsports-session-time', motorsportsDateTime(session.dateStart)));
            schedule.append(row);
          });
          content.append(schedule);
        }
        els.motorsportsNextRace.append(content);
      }
    }

    const standingsGrid = els.motorsportsStandingsPanel;
    if (standingsGrid) standingsGrid.hidden = false;
    if (els.motorsportsSeasonSelect && String(els.motorsportsSeasonSelect.value) !== String(data.season)) {
      els.motorsportsSeasonSelect.value = String(data.season);
    }
    const standingsMode = hub.standingsMode === 'constructors' ? 'constructors' : 'drivers';
    if (els.motorsportsStandingsMode) {
      els.motorsportsStandingsMode.querySelectorAll('[data-f1-standings]').forEach((button) => {
        const active = button.dataset.f1Standings === standingsMode;
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', String(active));
      });
    }
    if (els.motorsportsDrivers) els.motorsportsDrivers.hidden = standingsMode !== 'drivers';
    if (els.motorsportsConstructors) els.motorsportsConstructors.hidden = standingsMode !== 'constructors';
    const standingsSource = data.providers && data.providers.standings || 'STANDINGS';
    const meta = String(data.season || '') + ' SEASON · ' + standingsSource.toUpperCase();
    const standingsMeta = document.getElementById('motorsportsStandingsMeta');
    if (standingsMeta) standingsMeta.textContent = meta;
    if (els.motorsportsCalendarMeta) els.motorsportsCalendarMeta.textContent = calendar.length + ' RACE WEEKENDS';

    if (els.motorsportsDrivers) {
      els.motorsportsDrivers.replaceChildren(motorsportsTable(
        drivers,
        [
          { label: 'POS', value: (row, index) => row.rank || index + 1, className: 'motorsports-position' },
          { label: 'DRIVER', value: (row) => ({ type: 'driver', name: (row.code ? row.code + ' · ' : '') + row.name, headshot: row.headshot, teamColour: row.teamColour }) },
          { label: 'TEAM', value: (row) => row.team || '—' },
          { label: 'PTS', value: (row) => row.points, className: 'motorsports-points' },
          { label: 'WINS', value: (row) => row.wins },
          { label: 'PODIUMS', value: (row) => row.podiums }
        ],
        data.errors && data.errors.drivers || 'No driver championship data is available for this season.',
        30
      ));
    }

    if (els.motorsportsConstructors) {
      els.motorsportsConstructors.replaceChildren(motorsportsTable(
        constructors,
        [
          { label: 'POS', value: (row, index) => row.rank || index + 1, className: 'motorsports-position' },
          { label: 'CONSTRUCTOR', value: (row) => ({ type: 'constructor', name: row.name, teamColour: row.teamColour }) },
          { label: 'PTS', value: (row) => row.points, className: 'motorsports-points' },
          { label: 'WINS', value: (row) => row.wins },
          { label: 'DRIVERS', value: (row) => (row.drivers || []).join(', ') || '—' }
        ],
        data.errors && data.errors.constructors || 'No constructor championship data is available for this season.',
        30
      ));
    }

    if (els.motorsportsLatestResults) {
      els.motorsportsLatestResults.replaceChildren();
      const latest = data.latestRace || (openF1 && openF1.latestRace) || null;
      if (latest && Array.isArray(latest.results) && latest.results.length) {
        const meetingName = latest.meeting && latest.meeting.name || 'Latest Grand Prix';
        const sessionName = latest.session && latest.session.name || 'Race';
        els.motorsportsLatestResults.append(
          el('div', 'motorsports-results-subheading', meetingName + ' · ' + sessionName)
        );
        els.motorsportsLatestResults.append(motorsportsTable(
          latest.results,
          [
            { label: 'POS', value: (row, index) => row.position || index + 1, className: 'motorsports-position' },
            { label: 'DRIVER', value: (row) => row.name },
            { label: 'TEAM', value: (row) => row.team || '—' },
            { label: 'GRID', value: (row) => row.grid ?? '—' },
            { label: 'TIME / GAP', value: (row) => row.duration || row.gap || row.status || '—' },
            { label: 'PTS', value: (row) => row.points ?? '—' },
            { label: 'FASTEST LAP', value: (row) => row.fastestLapTime || (row.fastestLap ? 'YES' : '—') }
          ],
          'No race results are available for this event.',
          20
        ));
      } else {
        els.motorsportsLatestResults.append(
          el('div', 'motorsports-empty', data.errors && data.errors.latestRace
            ? data.errors.latestRace
            : 'No completed race classification is available yet.')
        );
      }
    }

    if (els.motorsportsCalendar) {
      els.motorsportsCalendar.replaceChildren();
      const sortByWeekend = (a, b) => Date.parse(a.startDate || '') - Date.parse(b.startDate || '');
      const previous = calendar.filter((race) => {
        const end = Date.parse(race.endDate || race.startDate || '');
        return !race.isCancelled && Number.isFinite(end) && end < now;
      }).sort(sortByWeekend).slice(-2).reverse();
      const upcoming = calendar.filter((race) => {
        if (race.isCancelled) return false;
        const end = Date.parse(race.endDate || race.startDate || '');
        const start = Date.parse(race.startDate || '');
        return (Number.isFinite(end) && end >= now) ||
          (!Number.isFinite(end) && Number.isFinite(start) && start >= now);
      }).sort(sortByWeekend).slice(0, 8);
      const visible = [...previous, ...upcoming];
      if (!visible.length) {
        const hasOpenF1CalendarError = !!(openF1.errors && (openF1.errors.meetings || openF1.errors.sessions));
        els.motorsportsCalendar.append(el('div', 'motorsports-empty',
          hasOpenF1CalendarError
            ? 'OpenF1 calendar is temporarily unavailable. Use Refresh F1 Data to try again.'
            : 'No race weekends were returned for this season.'
        ));
      } else {
        const nextMeetingId = String(
          openF1NextRace && openF1NextRace.meeting &&
          (openF1NextRace.meeting.meetingKey || openF1NextRace.meeting.id) || ''
        );
        visible.forEach((race) => {
          const sessions = Array.isArray(race.sessions) ? race.sessions : [];
          const raceSession = sessions.find((session) =>
            String(session.type || session.name || '').trim().toLowerCase() === 'race'
          );
          const end = Date.parse(race.endDate || race.startDate || '');
          const isPast = Number.isFinite(end) && end < now;
          const raceId = String(race.id || race.meetingKey || '');
          const isNext = !isPast && (
            (nextMeetingId && raceId === nextMeetingId) ||
            (!nextMeetingId && upcoming.length &&
              raceId === String(upcoming[0].id || upcoming[0].meetingKey || ''))
          );
          const card = el('article', 'motorsports-calendar-card' +
            (isPast ? ' completed' : (isNext ? ' next' : '')));
          const startDate = motorsportsDate(race.startDate, true);
          const endDate = motorsportsDate(race.endDate || race.startDate, true);
          const dateLabel = startDate === endDate ? startDate : startDate + ' – ' + endDate;
          card.append(
            el('div', 'motorsports-calendar-date', dateLabel),
            el('div', 'motorsports-calendar-name', race.name || 'Formula 1 Grand Prix'),
            el('div', 'motorsports-calendar-location',
              [race.circuit, race.location, race.country].filter(Boolean).join(' · ') ||
              'Circuit details not provided')
          );
          if (raceSession && raceSession.dateStart) {
            card.append(el('div', 'motorsports-calendar-race-time',
              'RACE · ' + motorsportsDateTime(raceSession.dateStart)));
          } else if (race.startDate) {
            card.append(el('div', 'motorsports-calendar-race-time',
              'WEEKEND START · ' + motorsportsDateTime(race.startDate)));
          }
          const stateLabel = race.isCancelled ? 'CANCELLED' :
            (isPast ? 'COMPLETED' : (isNext ? 'NEXT RACE' : 'UPCOMING'));
          card.append(el('div', 'motorsports-calendar-state', stateLabel));
          if (sessions.length) {
            const sessionSummary = el('div', 'motorsports-calendar-sessions');
            sessions.slice(0, 5).forEach((session) => {
              let sessionTime = '';
              const date = new Date(session.dateStart || '');
              if (session.dateStart && Number.isFinite(date.getTime())) {
                sessionTime = ' · ' + new Intl.DateTimeFormat(undefined, {
                  weekday: 'short', hour: 'numeric', minute: '2-digit'
                }).format(date);
              }
              const sessionButton = el('button', 'motorsports-calendar-session-pill',
                (session.name || session.type || 'Session') + sessionTime);
              sessionButton.type = 'button';
              sessionButton.title = 'Select this session date in the top calendar';
              sessionButton.addEventListener('click', () => selectMotorsportsSessionDate(session.dateStart));
              sessionSummary.append(sessionButton);
            });
            card.append(sessionSummary);
          }
          els.motorsportsCalendar.append(card);
        });
      }
    }
  }

  async function loadMotorsportsPage(forceRefresh = false, seasonOverride) {
    const hub = state.motorsports;
    const requestedSeason = Number(seasonOverride || hub.season || new Date().getFullYear());
    if (hub.loading) return;
    if (hub.loaded && !forceRefresh && Number(hub.data && hub.data.season) === requestedSeason) {
      renderMotorsportsPage();
      return;
    }
    hub.loading = true;
    hub.error = '';
    renderMotorsportsPage();
    try {
      const fetchF1 = window.widget && window.widget.fetchMotorsportsF1;
      if (typeof fetchF1 !== 'function') {
        throw new Error('The Motorsports API bridge is outdated in this browser cache. Refresh the page to load the F1 data connector.');
      }
      const result = await fetchF1(forceRefresh, requestedSeason);
      if (!result || !result.ok) throw new Error(result && result.error || 'The F1 data service did not return a usable response.');
      hub.data = result;
      hub.season = requestedSeason;
      hub.loaded = true;
    } catch (error) {
      hub.error = String(error && error.message || error || 'Could not load OpenF1 schedule and Formula 1 data.');
    } finally {
      hub.loading = false;
      renderMotorsportsPage();
    }
  }

  function renderViewControls() {
    if (state.homeView === 'playoffs') state.homeView = 'standings';
    els.homeViewButtons.forEach((button) => {
      const active = button.dataset.homeView === state.homeView;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    // Set both the hidden attribute and an inline important display override.
    // This prevents older cached stylesheets from forcing .streams-panel visible
    // underneath Home even when its hidden attribute is true.
    const setPanelVisible = (panel, visible) => {
      if (!panel) return;
      panel.hidden = !visible;
      if (visible) panel.style.removeProperty('display');
      else panel.style.setProperty('display', 'none', 'important');
    };
    setPanelVisible(els.scoresPanel, state.homeView === 'scores');
    setPanelVisible(els.standingsPanel, state.homeView === 'standings');
    setPanelVisible(els.motorsportsPanel, state.homeView === 'motorsports');
    setPanelVisible(els.playoffPanel, false);
    document.body.classList.toggle('motorsports-active', state.homeView === 'motorsports');
    document.querySelectorAll('.motorsports-sport-link').forEach((button) => button.classList.toggle('active', state.homeView === 'motorsports'));
    document.querySelectorAll('.rail-btn').forEach((button) => {
      button.classList.toggle('active', button.dataset.homeView === state.homeView);
    });
  }

  async function setHomeView(view, categoryKey = '') {
    const normalized = view === 'playoffs' ? 'standings' : view;
    if (!['scores', 'standings', 'motorsports'].includes(normalized)) return;
    const previousView = state.homeView;
    if (normalized !== 'standings') state.standingsPick = '';
    state.homeView = normalized;
    if (normalized !== 'scores') {
      clearTimeout(state.timer);
      state.timer = null;
    }
    if (window.scoresAnalytics) window.scoresAnalytics.track('app_view', { view: normalized });
    renderViewControls();
    paintTabs();
    if (normalized === 'standings') await loadStandingsForView(true);
    if (normalized === 'motorsports') {
      await Promise.all([
        loadMotorsportsPage(false),
        loadStreamHubCategories(false, categoryKey || 'motorsports')
      ]);
      const nextSessionDate = nextMotorsportsSessionDate();
      if (nextSessionDate) {
        state.selectedDate = nextSessionDate;
        cards.clear();
        paintDateBar();
        // The selected league can still be Soccer/NBA/NFL. The Motorsports
        // panel owns F1 schedule rendering; don't repaint the score containers.
      }
      startMotorsportsAutoRefresh();
    } else if (state.motorsports.refreshTimer) {
      window.clearInterval(state.motorsports.refreshTimer);
      state.motorsports.refreshTimer = null;
    }
    renderRightRail();
    if (normalized === 'scores' && previousView !== 'scores' && !document.hidden) {
      void refresh();
    }
  }

  function populateLeagueSelects() {
    for (const [select, leagues] of [
      [els.standingsLeagueSelect, ['NBA', 'NFL', 'MLB', 'SOCCER', 'CBB', 'CFB', 'UFC', 'F1', 'BOXING']],
      [els.playoffLeagueSelect, ['NBA', 'NFL', 'MLB', 'SOCCER', 'CBB', 'CFB', 'UFC']]
    ]) {
      if (!select || select.options.length) continue;
      for (const league of leagues) {
        const option = document.createElement('option');
        option.value = league;
        option.textContent = STANDINGS_LABELS[league];
        select.append(option);
      }
    }
  }

  async function getStandings(league, forceRefresh = false) {
    const competitionId = league === 'SOCCER' ? state.soccerCompetition : '';
    const cacheKey = league === 'SOCCER' ? 'SOCCER:' + competitionId : league;
    const cached = state.standingsCache.get(cacheKey);
    if (!forceRefresh && cached && cached.expiresAt > Date.now()) return { ok: true, standings: cached.value };
    const response = await window.widget.fetchStandings(league, forceRefresh, competitionId || undefined);
    if (response && response.ok && response.standings) {
      state.standingsCache.set(cacheKey, { value: response.standings, expiresAt: Date.now() + 5 * 60 * 1000 });
    }
    return response;
  }

  function teamRecord(row) {
    const wins = row.wins || '—';
    const losses = row.losses || '—';
    return `${wins}-${losses}${row.ties && row.ties !== '0' ? `-${row.ties}` : ''}`;
  }

  function classifyPlayoffRow(row, index, league, groupName) {
    if (league === 'MLB') {
      const clincher = String(row.clincher || '').toLowerCase();
      if (/clinch|x-|y-|z-/.test(clincher)) return { label: 'CLINCHED', kind: 'clinched' };
      const seed = Number(String(row.playoffSeed || row.rank || '').replace(/[^0-9]/g, ''));
      if (seed > 0 && seed <= 6) return { label: 'PLAYOFF', kind: 'playoff' };
      if (index === 0) return { label: 'DIV LEADER', kind: 'playoff' };
      return { label: '', kind: 'outside' };
    }
    const explicitSeed = Number(row.playoffSeed || row.rank || 0);
    const rank = explicitSeed > 0 ? explicitSeed : index + 1;
    if (league === 'NBA') {
      if (rank <= 6) return { label: 'PLAYOFF · TOP 6', kind: 'playoff' };
      if (rank <= 10) return { label: 'PLAY-IN', kind: 'playin' };
      return { label: '', kind: 'outside' };
    }
    if (league === 'NFL') {
      if (/\b(north|south|east|west)\b/i.test(groupName || '')) {
        return index === 0
          ? { label: 'DIV LEADER · PLAYOFF', kind: 'playoff' }
          : { label: '', kind: 'outside' };
      }
      if (rank <= 7) return { label: 'PLAYOFF SEED', kind: 'playoff' };
      return { label: '', kind: 'outside' };
    }
    if (league === 'SOCCER') {
      const r = Number(row.rank || index + 1);
      if (r <= 4) return { label: 'UCL', kind: 'playoff' };
      if (r === 5) return { label: 'UEL', kind: 'playin' };
      if (r >= 18) return { label: 'REL', kind: 'relegation' };
    }
    return { label: '', kind: 'outside' };
  }

  function standingsGroupCard(group, league, compact = false) {
    const card = el('section', compact ? 'standings-group compact-standings-group' : 'standings-group');
    card.append(el('h2', 'standings-group-title', group.name || 'League'));
    const table = el('div', 'standings-table');
    const header = el('div', 'standings-row standings-header');
    header.append(el('span', '', '#'), el('span', '', 'TEAM'), el('span', '', 'W-L'), el('span', '', 'PCT'), el('span', '', 'GB'));
    table.append(header);

    const rows = Array.isArray(group.rows) ? group.rows.slice() : [];

    // NBA: preserve the existing ESPN ranking order.
    // NFL: sort by actual conference playoff seed, not win-loss order.
    const rankOf = (row) => {
      const value = league === 'NFL'
        ? (row && (row.playoffSeed || row.rank))
        : (row && (row.rank || row.playoffSeed));

      const match = String(value ?? '').match(/[0-9]+/);
      const rank = match ? Number(match[0]) : NaN;

      return Number.isFinite(rank) && rank > 0 ? rank : null;
    };

    if (league === 'NBA' || league === 'NFL') {
      rows.sort((a, b) => {
        const rankA = rankOf(a);
        const rankB = rankOf(b);

        if (rankA !== null && rankB !== null) {
          return rankA - rankB;
        }

        // Teams without an available seed go after seeded teams.
        if (rankA !== null) return -1;
        if (rankB !== null) return 1;

        // Do not invent a seed or sort by win-loss record.
        return 0;
      });
    }
    const displayRows = league === 'NBA' ? rows.slice(0, 15) : rows.slice(0, compact ? 5 : 40);
    displayRows.forEach((row, index) => {
      const status = classifyPlayoffRow(row, index, league, group.name);
      const isHighlighted = status.kind && status.kind !== 'outside';
      const line = el('button', 'standings-row' + (isHighlighted ? ` standings-row-${status.kind}` : ''));
      line.type = 'button';
      const displayRank = league === 'NBA' ? index + 1 : league === 'NFL' ? (rankOf(row) ?? '?') : (row.rank || index + 1);
      line.append(el('span', 'standing-rank', String(displayRank)));
      const identity = el('span', 'standing-team');
      if (row.logo) {
        const img = el('img', 'standing-logo');
        img.src = row.logo; img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
        img.addEventListener('error', () => img.remove());
        identity.append(img);
      }
      identity.append(el('span', 'standing-name', row.name || row.abbr || 'Team'));
      if (isHighlighted && status.label) {
        identity.append(el('span', `standing-playoff-pill pill-${status.kind}`, status.label));
      }
      line.append(identity, el('span', 'standing-record', teamRecord(row)), el('span', 'standing-pct', row.pct || '—'), el('span', 'standing-gb', row.gb || '—'));
      if (row.id && league !== 'UFC') line.onclick = () => openTeamCenter(league, row.id, { ...row, league });
      table.append(line);
    });
    card.append(table);
    return card;
  }

  const UFC_FIGHTER_IDENTITY_STORAGE_KEY = 'scores-streams-ufc-identities-v1';
  const ufcFighterIdentityPromises = new Map();
  const ufcFighterIdentityCache = new Map();
  let ufcFighterIdentityStorageLoaded = false;
  let ufcFighterAvatarObserver = null;
  const ufcFighterAvatarTargets = new WeakMap();

  function loadUfcFighterIdentityStorage() {
    if (ufcFighterIdentityStorageLoaded) return;
    ufcFighterIdentityStorageLoaded = true;
    try {
      const saved = JSON.parse(localStorage.getItem(UFC_FIGHTER_IDENTITY_STORAGE_KEY) || '{}');
      if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return;
      for (const [key, value] of Object.entries(saved)) {
        if (!key || !value || typeof value !== 'object') continue;
        const id = String(value.id || '').replace(/[^0-9]/g, '');
        const headshot = String(value.headshot || '').trim();
        if (!id && !headshot) continue;
        ufcFighterIdentityCache.set(key, {
          id,
          name: String(value.name || ''),
          headshot,
          position: String(value.position || 'UFC Fighter')
        });
      }
    } catch (_) {}
  }

  function saveUfcFighterIdentity(normalizedName, identity) {
    if (!normalizedName || !identity || (!identity.id && !identity.headshot)) return;
    ufcFighterIdentityCache.set(normalizedName, identity);
    try {
      const saved = {};
      for (const [key, value] of ufcFighterIdentityCache) {
        saved[key] = {
          id: value.id || '',
          name: value.name || '',
          headshot: value.headshot || '',
          position: value.position || ''
        };
      }
      localStorage.setItem(UFC_FIGHTER_IDENTITY_STORAGE_KEY, JSON.stringify(saved));
    } catch (_) {}
  }

  function normalizeUfcFighterName(value) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
      .replace(/\s+/g, ' ');
  }

  function ufcHeadshotCandidates(id, preferredUrl) {
    const safeId = String(id || '').replace(/[^0-9]/g, '');
    const candidates = [];
    const add = (value) => {
      const url = String(value || '').trim();
      if (/^https:\/\//i.test(url) && !candidates.includes(url)) candidates.push(url);
    };
    add(preferredUrl);
    if (safeId) {
      const imagePath = '/i/headshots/mma/players/full/' + safeId + '.png';
      add('https://a.espncdn.com' + imagePath);
      add('https://a.espncdn.com/combiner/i?img=' + encodeURIComponent(imagePath) + '&w=128&h=128&scale=crop');
    }
    return candidates;
  }

  function defaultUfcHeadshot(id) {
    return ufcHeadshotCandidates(id, '')[0] || '';
  }

  async function resolveUfcRankedIdentity(fighter) {
    if (!fighter) return null;
    loadUfcFighterIdentityStorage();

    const name = String(fighter.name || fighter.fullName || '').trim();
    const normalizedName = normalizeUfcFighterName(name);
    const existingId = String(fighter.id || '').replace(/[^0-9]/g, '');
    const cached = normalizedName ? ufcFighterIdentityCache.get(normalizedName) : null;

    if (existingId) {
      const identity = {
        id: existingId,
        name: name || 'UFC Fighter',
        headshot: String(fighter.headshot || (cached && cached.headshot) || '').trim() ||
          defaultUfcHeadshot(existingId),
        position: fighter.weightClass || fighter.division || (cached && cached.position) || 'UFC Fighter'
      };
      Object.assign(fighter, identity);
      if (normalizedName) saveUfcFighterIdentity(normalizedName, identity);
      return identity;
    }

    if (cached && (cached.id || cached.headshot)) {
      Object.assign(fighter, cached);
      return cached;
    }

    if (!normalizedName || !window.widget || typeof window.widget.searchPlayers !== 'function') return null;

    let pending = ufcFighterIdentityPromises.get(normalizedName);
    if (!pending) {
      pending = (async () => {
        try {
          const response = await window.widget.searchPlayers(name, 'UFC');
          const results = Array.isArray(response && response.results) ? response.results : [];
          const candidates = results.filter((candidate) =>
            candidate &&
            String(candidate.league || '').toUpperCase() === 'UFC' &&
            candidate.id
          );
          const exact = candidates.find((candidate) =>
            normalizeUfcFighterName(candidate.fullName || candidate.name) === normalizedName
          );
          const tokenKey = normalizedName.split(' ').filter(Boolean).sort().join(' ');
          const tokenMatch = candidates.find((candidate) =>
            normalizeUfcFighterName(candidate.fullName || candidate.name)
              .split(' ').filter(Boolean).sort().join(' ') === tokenKey
          );
          const match = exact || tokenMatch;
          if (!match) return null;

          const id = String(match.id).replace(/[^0-9]/g, '');
          if (!id) return null;
          const identity = {
            id,
            name: match.fullName || match.name || name,
            headshot: String(match.headshot || '').trim() || defaultUfcHeadshot(id),
            position: match.position || fighter.weightClass || 'UFC Fighter'
          };
          saveUfcFighterIdentity(normalizedName, identity);
          return identity;
        } catch (_) {
          return null;
        }
      })();
      ufcFighterIdentityPromises.set(normalizedName, pending);
      pending.finally(() => {
        if (ufcFighterIdentityPromises.get(normalizedName) === pending) {
          ufcFighterIdentityPromises.delete(normalizedName);
        }
      });
    }

    const identity = await pending;
    if (identity) Object.assign(fighter, identity);
    return identity;
  }

  function setUfcFighterAvatar(placeholder, fighter, headshotUrl) {
    if (!placeholder || !placeholder.isConnected || !headshotUrl) return;
    const image = el('img', 'standing-logo ufc-fighter-avatar');
    const candidates = ufcHeadshotCandidates(fighter && fighter.id, headshotUrl);
    let candidateIndex = 0;

    image.alt = (fighter && fighter.name || 'UFC fighter') + ' headshot';
    image.loading = 'eager';
    image.decoding = 'async';
    image.referrerPolicy = 'strict-origin-when-cross-origin';
    image.addEventListener('load', () => {
      const nameKey = normalizeUfcFighterName(fighter && (fighter.name || fighter.fullName));
      if (nameKey) {
        saveUfcFighterIdentity(nameKey, {
          id: String(fighter && fighter.id || '').replace(/[^0-9]/g, ''),
          name: String(fighter && (fighter.name || fighter.fullName) || 'UFC Fighter'),
          headshot: candidates[candidateIndex] || image.currentSrc || image.src,
          position: String(fighter && (fighter.weightClass || fighter.division) || 'UFC Fighter')
        });
      }
    }, { once: true });
    image.addEventListener('error', () => {
      candidateIndex += 1;
      if (candidateIndex < candidates.length) {
        image.src = candidates[candidateIndex];
      } else if (image.isConnected) {
        image.replaceWith(placeholder);
      }
    });

    image.src = candidates[candidateIndex];
    placeholder.replaceWith(image);
  }

  function observeUfcFighterAvatar(placeholder, fighter) {
    if (!placeholder || !fighter) return;
    loadUfcFighterIdentityStorage();

    const name = normalizeUfcFighterName(fighter.name || fighter.fullName);
    const cached = name ? ufcFighterIdentityCache.get(name) : null;
    if (cached && !fighter.id) Object.assign(fighter, cached);

    const knownId = String(fighter.id || (cached && cached.id) || '').replace(/[^0-9]/g, '');
    const knownUrl = String(fighter.headshot || (cached && cached.headshot) || '').trim();
    if (knownId || knownUrl) {
      const identity = {
        id: knownId,
        name: fighter.name || fighter.fullName || (cached && cached.name) || 'UFC Fighter',
        headshot: knownUrl || defaultUfcHeadshot(knownId)
      };
      if (name) saveUfcFighterIdentity(name, identity);
      const candidates = ufcHeadshotCandidates(identity.id, identity.headshot);
      if (candidates.length) {
        setUfcFighterAvatar(placeholder, fighter, candidates[0]);
        return;
      }
    }

    const resolve = () => {
      void resolveUfcRankedIdentity(fighter).then((identity) => {
        if (identity && (identity.headshot || identity.id)) {
          const candidates = ufcHeadshotCandidates(identity.id, identity.headshot);
          if (candidates.length) setUfcFighterAvatar(placeholder, fighter, candidates[0]);
        }
      });
    };

    if (typeof IntersectionObserver !== 'function') {
      resolve();
      return;
    }

    if (!ufcFighterAvatarObserver) {
      ufcFighterAvatarObserver = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          ufcFighterAvatarObserver.unobserve(entry.target);
          const target = ufcFighterAvatarTargets.get(entry.target);
          if (target) {
            void resolveUfcRankedIdentity(target.fighter).then((identity) => {
              if (identity && (identity.headshot || identity.id)) {
                const candidates = ufcHeadshotCandidates(identity.id, identity.headshot);
                if (candidates.length) {
                  setUfcFighterAvatar(target.placeholder, target.fighter, candidates[0]);
                }
              }
            });
          }
        }
      }, { rootMargin: '420px 0px' });
    }

    ufcFighterAvatarTargets.set(placeholder, { placeholder, fighter });
    ufcFighterAvatarObserver.observe(placeholder);
  }


  async function openUfcRankedProfile(fighter, row) {
    if (!fighter) return;

    const identity = await resolveUfcRankedIdentity(fighter);
    const id = identity?.id || fighter.id || null;
    const headshot = identity?.headshot || fighter.headshot || defaultUfcHeadshot(id);
    const rowImage = row && row.querySelector('.ufc-fighter-avatar');
    if (rowImage && headshot) rowImage.src = headshot;

    const isChampion = fighter.isChampion === true ||
      fighter.rank === 0 || fighter.rankLabel === 'C';
    const rankDisplay = isChampion
      ? 'Champion'
      : (fighter.rankLabel && fighter.rankLabel !== 'C'
        ? '#' + fighter.rankLabel
        : (Number.isFinite(Number(fighter.rank)) ? '#' + fighter.rank : ''));

    const seedProfile = {
      meta: {
        id: id || '',
        league: 'UFC',
        name: fighter.name || fighter.fullName || identity?.name || 'UFC Fighter',
        team: 'UFC',
        position: fighter.weightClass || fighter.division || '',
        experience: fighter.recordSummary || '',
        headshot
      },
      fighter: {
        record: fighter.recordSummary || '',
        weightClass: fighter.weightClass || fighter.division || '',
        rank: Number.isFinite(Number(fighter.rank)) ? Number(fighter.rank) : null,
        rankDisplay,
        isChampion,
        headshot
      },
      seasonGames: [],
      recentGames: [],
      fightHistory: [],
      labels: [],
      seasonSplits: []
    };

    await openPlayerModal('UFC', id, fighter.name || fighter.fullName || 'UFC Fighter', seedProfile);
  }

  function ufcDivisionGroupCard(group) {
    const card = el('section', 'standings-group ufc-rankings-group');
    const boardLabel = group.boardLabel ? ` · ${group.boardLabel}` : '';
    card.append(el('h2', 'standings-group-title', (group.name || 'Weight Class') + boardLabel));

    const hasRecords = group.hasRecords !== false;
    const table = el(
      'div',
      `standings-table ufc-rankings-table${hasRecords ? '' : ' no-records'}`
    );

    const header = el('div', 'standings-row standings-header ufc-rankings-header');
    header.append(el('span', '', 'RK'), el('span', '', 'FIGHTER'));
    if (hasRecords) header.append(el('span', '', 'RECORD'));
    header.append(el('span', '', 'TREND'));
    table.append(header);

    const rows = Array.isArray(group.rows) ? group.rows : [];
    rows.forEach((fighter, idx) => {
      const isChamp = fighter.isChampion || fighter.rank === 0 || fighter.rankLabel === 'C';
      const line = el(
        'button',
        `standings-row ufc-fighter-row${isChamp ? ' standings-row-clinched ufc-champion-row' : ''}`
      );
      line.type = 'button';

      const rkBadge = el(
        'span',
        `standing-rank ufc-rank-badge${isChamp ? ' is-champ' : ''}`,
        fighter.rankLabel || String(fighter.rank ?? idx + 1)
      );

      const identity = el('span', 'standing-team ufc-fighter-identity');
      const avatar = el(
        'span',
        'ufc-fighter-avatar-fallback',
        playerInitials(fighter.name || fighter.fullName || 'Fighter')
      );
      identity.append(avatar);
      observeUfcFighterAvatar(avatar, fighter);

      const nameWrap = el('span', 'ufc-fighter-name-wrap');
      nameWrap.append(el('span', 'standing-name', fighter.name || fighter.fullName || 'Fighter'));
      if (fighter.nickname) {
        nameWrap.append(el('span', 'ufc-fighter-nickname', fighter.nickname));
      }
      identity.append(nameWrap);

      if (isChamp) {
        identity.append(el('span', 'standing-playoff-pill pill-clinched', 'CHAMPION'));
      }

      line.append(rkBadge, identity);
      if (hasRecords) line.append(el('span', 'standing-record', fighter.recordSummary || '—'));
      line.append(el('span', 'standing-gb', fighter.trend || '—'));

      line.title = `View ${fighter.name || 'fighter'}'s Scores and Streams profile`;
      line.setAttribute('aria-label', `Open fighter profile for ${fighter.name || 'fighter'}`);
      line.onclick = () => openUfcRankedProfile(fighter, line);

      table.append(line);
    });

    card.append(table);
    return card;
  }

  function boxingDivisionCard(division) {
    const card = el('section', 'standings-group boxing-rankings-group');
    const fighters = Array.isArray(division.fighters) ? division.fighters : [];
    card.append(el('h2', 'standings-group-title', division.label || division.name || 'Weight Class'));
    const table = el('div', 'standings-table');
    const header = el('div', 'standings-row standings-header boxing-standings-row');
    header.append(el('span', '', 'RK'), el('span', '', 'FIGHTER'), el('span', 'standing-record', 'RECORD'));
    table.append(header);
    if (!fighters.length) table.append(el('div', 'empty', 'No ranked fighters returned.'));
    fighters.forEach((fighter, index) => {
      const isChamp = !!fighter.title;
      const row = el('div', 'standings-row boxing-standings-row' + (isChamp ? ' standings-row-clinched' : ''));
      row.append(el('span', 'standing-rank', String(fighter.rank ?? index + 1)));
      const identity = el('span', 'standing-team');
      const names = el('span', 'ufc-fighter-name-wrap');
      names.append(el('span', 'standing-name', fighter.name || 'Unknown fighter'));
      const sub = fighter.nextFight ? `NEXT · ${fighter.nextFight}` : (fighter.lastFight ? `LAST · ${fighter.lastFight}` : '');
      if (sub) names.append(el('span', 'boxing-standing-sub', sub));
      identity.append(names);
      if (isChamp) identity.append(el('span', 'standing-playoff-pill pill-clinched', 'CHAMPION'));
      row.append(identity, el('span', 'standing-record', fighter.record || '—'));
      table.append(row);
    });
    card.append(table);
    return card;
  }

  async function renderStandingsPage(league, forceRefresh = false) {


    const soccerCompetitionName = league === 'SOCCER'
      ? (els.soccerCompetitionSelect?.selectedOptions?.[0]?.textContent || 'Soccer')
      : '';
    const title = league === 'SOCCER' ? soccerCompetitionName : (STANDINGS_LABELS[league] || league);
    if (els.standingsTitle) els.standingsTitle.textContent = league === 'UFC'
      ? 'MMA Fighter Rankings'
      : (league === 'BOXING' ? 'Boxing Divisional Rankings' : `${title} Standings`);
    if (els.standingsLeagueSelect) {
      els.standingsLeagueSelect.value = league;
      const soccerOption = Array.from(els.standingsLeagueSelect.options).find(option => option.value === 'SOCCER');
      if (soccerOption) soccerOption.textContent = soccerCompetitionName || STANDINGS_LABELS.SOCCER;
    }

    const standingsSubtitle = document.querySelector('#standingsPanel .hub-subtitle');
    if (standingsSubtitle) {
      standingsSubtitle.textContent = league === 'UFC'
        ? 'UFC media-panel pound-for-pound rankings and Meta divisional rankings.'
        : 'Conference and division rankings, updated from ESPN.';
    }

    if (!els.standingsContent) return;

    if (league === 'BOXING') {
      if (standingsSubtitle) standingsSubtitle.textContent = 'ESPN top 10 fighters per professional weight division. Rankings may change after results.';
      els.standingsContent.replaceChildren(el('div', 'empty', 'Loading boxing divisional rankings from ESPN…'));
      let payload = null;
      try {
        const response = await fetch('/api/boxing/rankings' + (forceRefresh ? '?force=1' : ''), { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } });
        payload = await response.json().catch(() => null);
        if (!response.ok || payload?.ok === false) throw new Error(payload?.error || payload?.message || 'Boxing rankings are temporarily unavailable.');
      } catch (error) {
        els.standingsContent.replaceChildren(el('div', 'empty', String(error?.message || error || 'Boxing rankings are not available right now.')));
        return;
      }
      const divisions = Array.isArray(payload?.divisions) ? payload.divisions : [];
      if (!divisions.length) {
        els.standingsContent.replaceChildren(el('div', 'empty', 'ESPN did not return any boxing divisional rankings.'));
        return;
      }
      if (payload.updatedAt && standingsSubtitle) {
        standingsSubtitle.textContent += ` Updated ${new Date(payload.updatedAt).toLocaleString()}.`;
      }
      els.standingsContent.replaceChildren(...divisions.map(boxingDivisionCard));
      return;
    }

    if (league === 'F1') {
      if (standingsSubtitle) standingsSubtitle.textContent = 'Formula 1 driver and constructor championship standings · OpenF1 / ESPN data.';
      if (!state.motorsports?.loaded || forceRefresh) await loadMotorsportsPage(forceRefresh);
      const f1 = state.motorsports?.data || {};
      const drivers = Array.isArray(f1.drivers) ? f1.drivers : [];
      const constructors = Array.isArray(f1.constructors) ? f1.constructors : [];
      if (!drivers.length && !constructors.length) {
        els.standingsContent.replaceChildren(el('div', 'empty', state.motorsports?.error || 'Formula 1 standings are not available right now.'));
        return;
      }
      const grid = el('div', 'standings-grid');
      const driverCard = el('section', 'standings-group');
      driverCard.append(el('h2', 'standings-group-title', 'Driver Championship'));
      driverCard.append(motorsportsTable(drivers, [
        { label: 'POS', value: (row, index) => row.rank || index + 1 },
        { label: 'DRIVER', value: (row) => row.name },
        { label: 'TEAM', value: (row) => row.team || '—' },
        { label: 'PTS', value: (row) => row.points ?? '—' },
        { label: 'W', value: (row) => row.wins ?? '—' }
      ], f1.errors?.drivers || 'No driver standings returned.', 30));
      const constructorCard = el('section', 'standings-group');
      constructorCard.append(el('h2', 'standings-group-title', 'Constructor Championship'));
      constructorCard.append(motorsportsTable(constructors, [
        { label: 'POS', value: (row, index) => row.rank || index + 1 },
        { label: 'CONSTRUCTOR', value: (row) => row.name },
        { label: 'PTS', value: (row) => row.points ?? '—' },
        { label: 'W', value: (row) => row.wins ?? '—' },
        { label: 'POD', value: (row) => row.podiums ?? row.top5 ?? '—' }
      ], f1.errors?.constructors || 'No constructor standings returned.', 20));
      grid.append(driverCard, constructorCard);
      els.standingsContent.replaceChildren(grid);
      return;
    }

    els.standingsContent.replaceChildren(el('div', 'empty', league === 'UFC' ? 'Loading current UFC Media Panel and Meta rankings…' : 'Loading standings from ESPN…'));
    const result = await getStandings(league, forceRefresh);
    if (!result || !result.ok || !result.standings || !result.standings.groups?.length) {
      els.standingsContent.replaceChildren(el('div', 'empty', result?.error || 'Standings are not available for this competition.'));
      return;
    }

    if (league === 'UFC') {
      const allGroups = result.standings.groups;
      const dates = result.standings.snapshotDates || {};

      if (standingsSubtitle) {
        standingsSubtitle.textContent =
          `Media Panel P4P: ${dates.mediaP4P || '—'} · Meta divisions: ${dates.metaDivisions || '—'} · Source: UFC.com via UFCalendar`;
      }

      const grid = el('div', 'ufc-divisions-grid');

      for (const grp of allGroups) {
        grid.append(ufcDivisionGroupCard(grp));
      }

      els.standingsContent.replaceChildren(grid);
      return;
    }

    const legend = el('div', 'standings-playoff-legend');
    if (league === 'NBA') {
      legend.append(
        el('span', 'legend-item playoff', '● Top 6: Playoff Spot'),
        el('span', 'legend-item playin', '● Seeds 7–10: Play-In Tournament')
      );
    } else if (league === 'NFL') {
      legend.append(el('span', 'legend-item playoff', '● Division Leader / Playoff Position'));
    } else if (league === 'MLB') {
      legend.append(el('span', 'legend-item playoff', '● Division Leader / Playoff Seed'));
    } else if (league === 'SOCCER') {
      legend.append(
        el('span', 'legend-item playoff', '● Top 4: Champions League (UCL)'),
        el('span', 'legend-item playin', '● 5th: Europa League (UEL)'),
        el('span', 'legend-item relegation', '● 18th–20th: Relegation')
      );
    }

    const cards = result.standings.groups.map((group) => standingsGroupCard(group, league));
    if (legend.childElementCount) {
      els.standingsContent.replaceChildren(legend, ...cards);
    } else {
      els.standingsContent.replaceChildren(...cards);
    }
  }

  async function loadStandingsForView(forceRefresh = false) {
    const league = selectedStandingsLeague();
    if (state.homeView === 'standings' || state.homeView === 'playoffs') {
      await renderStandingsPage(league, forceRefresh);
    }
    renderRightRail();
  }

  async function openLiveCatalogTest() {
    const testGame = {
      id: 'live-catalog-test',
      testCatalog: true,
      eventId: 'live-catalog-test',
      league: 'NBA',
      state: 'in',
      date: new Date().toISOString(),
      name: 'Sports Streams Live Catalog Test',
      away: {
        id: '',
        abbr: 'LIVE',
        name: 'Live Catalog',
        fullName: 'Live Catalog',
        score: 0
      },
      home: {
        id: '',
        abbr: 'TEST',
        name: 'Sports Streams',
        fullName: 'Sports Streams',
        score: 0
      }
    };

    stopWatchPlayback();
    state.activeGame = testGame;
    state.activeStatsTeam = '';

    els.statsDrawer.classList.remove('fighter-game', 'no-shot-chart');
    els.statsDrawer.hidden = false;
    els.statsDrawer.setAttribute('aria-hidden', 'false');

    document.body.classList.add('game-detail-open');

    if (els.statsHero) {
      els.statsHero.replaceChildren(
        el('div', 'empty', 'SPORTS STREAMS · LIVE CATALOG TEST')
      );
    }

    if (els.statsTeamTabs) els.statsTeamTabs.hidden = true;
    if (els.shotChartTabBtn) els.shotChartTabBtn.hidden = true;

    const probabilityTab = els.detailTabs.find((btn) => btn.dataset.view === 'prob');
    if (probabilityTab) probabilityTab.hidden = true;

    if (els.pbpLiveDot) els.pbpLiveDot.hidden = true;

    setDetailView('watch');
    syncSearchBarVisibility();

    await loadWatchLive();
  }
  function f1RaceForGame(game) {
    const data = state.motorsports?.data || {};
    const open = data.openF1 || {};
    const meetings = Array.isArray(open.meetings) ? open.meetings : [];
    const calendar = meetings.length ? meetings.map((meeting) => ({
      name: meeting.name, circuit: meeting.circuit, location: meeting.location,
      country: meeting.country, startDate: meeting.dateStart, endDate: meeting.dateEnd,
      sessions: Array.isArray(meeting.sessions) ? meeting.sessions : []
    })) : (Array.isArray(data.calendar) ? data.calendar : []);
    const dateValue = game?.date || game?.startTime || game?.startDate || state.selectedDate;
    const date = new Date(dateValue || '');
    const day = Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : '';
    const race = calendar.find((item) => {
      const start = String(item.startDate || '').slice(0, 10);
      const end = String(item.endDate || item.startDate || '').slice(0, 10);
      return day && start && day >= start && day <= end;
    });
    if (race) return race;
    return calendar.find((item) => {
      const end = Date.parse(item.endDate || item.startDate || '');
      return Number.isFinite(end) && end >= Date.now();
    }) || null;
  }

  function isF1RaceGame(game) {
    return String(game?.league || '').toUpperCase() === 'F1' ||
      /formula\\s*1|\\bf1\\b/i.test(String(game?.boutClass || game?.sport || ''));
  }

  function renderFeaturedGame() {
    if (!els.featuredGame) return;
    if (state.homeView === 'motorsports') {
      els.featuredGame.replaceChildren();
      els.featuredGame.hidden = true;
      return;
    }
    const pinnedKey = String(state.settings.pinnedGameKey || '');
    const games = gamesForTab();
    // A pinned card must still respect Home's favorite-only filter.
    const pinnedGame = pinnedKey
      ? games.find((item) => gameSettingsKey(item) === pinnedKey)
      : null;
    const rankedSortActive = state.tab === 'CBB' &&
      ['ranked', 'conference-ranked'].includes(state.cbbScheduleSort);
    const bestRankedGame = rankedSortActive
      ? games.find((item) => cbbGameRankInfo(item).rankedCount > 0)
      : null;
    const game = pinnedGame || bestRankedGame ||
      games.find((item) => item.state === 'in') ||
      games.find((item) => item.state === 'pre') || games[0];
    if (!game) { els.featuredGame.hidden = true; return; }
    const isPinned = gameSettingsKey(game) === pinnedKey && !!pinnedKey;
    els.featuredGame.classList.toggle('is-pinned', isPinned);
    els.featuredGame.hidden = false;
    els.featuredGame.replaceChildren();
    const heading = el('div', 'featured-heading');
    if (isF1RaceGame(game)) {
      const race = f1RaceForGame(game);
      const eventName = [game.eventName, game.event?.name, game.competition?.name, game.name, game.title]
        .find((value) => value && !/^(formula\\s*1|f1)$/i.test(String(value).trim()));
      const raceName = String(race?.name || eventName || 'Formula 1 Grand Prix');
      const live = game.state === 'in';
      heading.append(el('span', 'featured-live-dot' + (isPinned ? ' featured-pinned-dot' : '')), el('span', '', isPinned ? 'PINNED RACE' : live ? 'LIVE NOW' : 'UPCOMING RACE'), el('span', 'featured-meta', 'FORMULA 1'));
      if (isPinned) {
        const unpin = el('button', 'featured-unpin', 'UNPIN');
        unpin.type = 'button';
        unpin.onclick = (event) => { event.stopPropagation(); updateSettings({ pinnedGameKey: '' }); };
        heading.append(unpin);
      }
      const raceInfo = el('div', 'f1-featured-race');
      raceInfo.append(el('strong', 'f1-featured-race-name', raceName));
      const detail = [race?.circuit, race?.location, race?.country].filter(Boolean).join(' · ');
      if (detail) raceInfo.append(el('span', 'f1-featured-race-detail', detail));
      const raceSession = (race?.sessions || []).find((session) => /race/i.test(String(session.type || session.name || '')));
      const statusText = raceSession?.dateStart
        ? new Date(raceSession.dateStart).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
        : displayGameStatus(game, new Date()).text;
      raceInfo.append(el('span', 'f1-featured-race-status', live ? 'LIVE' : statusText));
      const actions = el('div', 'featured-actions');
      const open = el('button', 'featured-open', 'OPEN RACE');
      open.type = 'button';
      open.onclick = () => openStatsDrawer(game);
      actions.append(open);
      const recapEligible = isRecentRecapGame(game);
      const watch = el('button', 'featured-watch', recapEligible ? 'WATCH RECAP' : 'WATCH LIVE');
      watch.type = 'button';
      watch.dataset.gameKey = gameSettingsKey(game);
      watch.disabled = !live && !gameHasPlayByPlay(game) && !recapEligible;
      watch.onclick = () => openWatchForGame(game);
      actions.append(watch);
      els.featuredGame.append(heading, raceInfo, actions);
      return;
    }
    const headingText = isPinned
      ? (game.state === 'in' ? 'PINNED · LIVE NOW' : 'PINNED GAME')
      : (game.state === 'in' ? 'LIVE NOW' : game.state === 'pre' ? 'UPCOMING MATCHUP' : 'FEATURED RESULT');
    heading.append(el('span', 'featured-live-dot' + (isPinned ? ' featured-pinned-dot' : '')), el('span', '', headingText));
    if (game.boutClass) heading.append(el('span', 'featured-meta', game.boutClass));
    if (isPinned) {
      const unpin = el('button', 'featured-unpin', 'UNPIN');
      unpin.type = 'button';
      unpin.title = 'Remove this game from the featured slot';
      unpin.addEventListener('click', (event) => {
        event.stopPropagation();
        updateSettings({ pinnedGameKey: '' });
      });
      heading.append(unpin);
    }
    const matchup = el('div', 'featured-matchup');
    const makeSide = (team) => {
      const side = el('div', 'featured-side');
      if (team.logo) {
        const img = el('img', 'featured-logo'); img.src = team.logo; img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer'; img.addEventListener('error', () => img.remove()); side.append(img);
      }
      side.append(el('strong', 'featured-name', team.name || team.abbr));
      const featuredRank = game.league === 'CFB' ? cfbRankForTeam(team)
        : game.league === 'CBB' ? cbbRankForTeam(team) : null;
      if (featuredRank) {
        const rankBadge = el('span', 'featured-rank', '#' + featuredRank);
        rankBadge.title = game.league === 'CFB' ? 'College Football Top 25 rank #' + featuredRank : 'AP Top 25 rank #' + featuredRank;
        side.append(rankBadge);
      }
      if (team.record) side.append(el('span', 'featured-record', team.record));
      if (game.state !== 'pre' && game.league !== 'UFC') side.append(el('span', 'featured-score', String(team.score)));
      if (game.league === 'UFC' && game.state === 'post') side.append(el('span', 'featured-score', team.winner ? 'WIN' : 'LOSS'));
      if (game.league === 'UFC' && team.id) {
        side.style.cursor = 'pointer';
        side.title = `View ${team.fullName || team.name}'s UFC fighter profile`;
        side.onclick = () => openPlayerModal('UFC', team.id, team.fullName || team.name);
      }
      return side;
    };
    matchup.append(makeSide(game.away));
    const middle = el('div', 'featured-versus');
    middle.append(el('span', 'featured-vs', 'VS'), el('span', 'featured-status', displayGameStatus(game, new Date()).text));
    matchup.append(middle, makeSide(game.home));
    const actions = el('div', 'featured-actions');
    const open = el('button', 'featured-open', game.league === 'UFC' ? 'Open Fight' : 'Open Match'); open.type = 'button'; open.onclick = () => openStatsDrawer(game);
    actions.append(open);
    if ((game.league === 'UFC' && game.state !== 'post') ||
        (game.league !== 'UFC' && game.state === 'in') ||
        isRecentRecapGame(game)) {
      const recapEligible = isRecentRecapGame(game);
      const watch = el('button', 'featured-watch', recapEligible ? 'WATCH RECAP' : 'WATCH LIVE');
      watch.type = 'button';
      applyGameWatchAvailability(watch, game);
      watch.disabled = false;
      watch.setAttribute('aria-disabled', 'false');
      watch.title = recapEligible ? 'Watch this completed game recap' : 'Watch this game live';
      watch.onclick = () => openWatchForGame(game);
      actions.append(watch);
    }
    els.featuredGame.append(heading, matchup, actions);
  }

  function rightRailGame() {
    if (state.homeView !== 'scores') return null;

    let scopedGames = [];
    if (state.tab === 'LIVE' || state.tab === 'FAV') {
      scopedGames = gamesForTab();
    } else {
      const leagueData = state.data[state.tab];
      scopedGames = leagueData && Array.isArray(leagueData.games) ? leagueData.games : [];
    }

    const liveGames = scopedGames.filter((item) => item && item.state === 'in');
    if (!liveGames.length) return null;

    const pinnedKey = String(state.settings.pinnedGameKey || '');
    return (pinnedKey ? liveGames.find((item) => gameSettingsKey(item) === pinnedKey) : null)
      || liveGames.find((item) => item.league !== 'UFC')
      || liveGames[0]
      || null;
  }

  function rightRailHeadshotUrl(player, league) {
    const direct = String(player?.headshot || '').trim();
    if (direct) return direct.startsWith('//') ? `https:${direct}` : direct;
    const id = String(player?.id || '').replace(/[^0-9]/g, '');
    const code = String(league || '').toUpperCase();
    if (!id) return '';
    if (code === 'NBA') return `https://a.espncdn.com/i/headshots/nba/players/full/${id}.png`;
    if (code === 'NFL') return `https://a.espncdn.com/i/headshots/nfl/players/full/${id}.png`;
    if (code === 'MLB') return `https://a.espncdn.com/i/headshots/mlb/players/full/${id}.png`;
    if (code === 'CBB') return `https://a.espncdn.com/i/headshots/mens-college-basketball/players/full/${id}.png`;
    if (code === 'CFB') return `https://a.espncdn.com/i/headshots/college-football/players/full/${id}.png`;
    if (code === 'SOCCER') return `https://a.espncdn.com/i/headshots/soccer/players/full/${id}.png`;
    if (code === 'UFC') return `https://a.espncdn.com/i/headshots/mma/players/full/${id}.png`;
    return '';
  }

  function playerInitials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    return parts.slice(0, 2).map((part) => Array.from(part)[0].toUpperCase()).join('') || '•';
  }

  function buildRightRailPlayerCard(leader, game, metricLabel, teamLabel) {
    const card = el('div', 'right-player-card'); card.setAttribute('title', leader.name);
    const url = rightRailHeadshotUrl(leader, game?.league);
    const initials = el('span', 'right-player-headshot-fallback', playerInitials(leader.name));
    if (url) {
      const img = el('img', 'right-player-headshot'); img.src = url; img.alt = `${leader.name} headshot`;
      img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
      img.addEventListener('error', () => { if (img.isConnected) img.replaceWith(initials); }, { once: true }); card.append(img);
    } else card.append(initials);
    const copy = el('div', 'right-player-copy');
    const fullName = el('strong', 'right-player-fullname', leader.fullName || leader.name); fullName.title = leader.fullName || leader.name;
    const details = [teamLabel || leader.team || '', leader.position || ''].filter(Boolean).join(' · ');
    const metric = `${metricLabel || leader.category || 'LEADER'} · ${leader.displayValue || leader.value || '\u2014'}`;
    copy.append(fullName, el('span', 'right-player-meta', [details, metric].filter(Boolean).join('  |  '))); card.append(copy);
    if (leader.id && game?.league) {
      card.tabIndex = 0; card.setAttribute('role', 'button');
      card.addEventListener('click', () => openPlayerModal(game.league, leader.id, leader.fullName || leader.name));
      card.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openPlayerModal(game.league, leader.id, leader.fullName || leader.name); } });
    }
    return card;
  }

  function renderRightRailPlayers(game, summary) {
    if (!els.rightPlayerDetails) return;
    els.rightPlayerDetails.replaceChildren();
    const heading = els.rightPlayerDetails.previousElementSibling?.querySelector('span');
    if (heading) heading.textContent = game?.league === 'NFL' ? 'Passing & Rushing Leaders' : 'Player Details';
    if (game?.league === 'NFL') {
      let teamSections = 0;
      [game.away, game.home].forEach((team) => {
        const leaders = getFootballTeamLeaders(team, game, summary);
        if (!leaders.length) return;
        const section = el('div', 'right-football-leader-team');
        section.append(el('strong', 'right-football-team-heading', team.abbr || team.name || 'TEAM'));
        leaders.forEach((item) => {
          const leader = { ...item.leader, name: String(item.leader.fullName || item.leader.name || '').trim() };
          if (leader.name) section.append(buildRightRailPlayerCard(leader, game, item.label, team.abbr || team.name));
        });
        if (section.childElementCount > 1) { els.rightPlayerDetails.append(section); teamSections += 1; }
      });
      if (!teamSections) els.rightPlayerDetails.append(el('div', 'right-rail-empty', game.state === 'pre'
        ? 'Passing and rushing leaders will appear when ESPN publishes game statistics.'
        : 'Passing and rushing leaders are not available for this matchup yet.'));
      return;
    }
    const sourceLeaders = Array.isArray(summary?.leaders) ? summary.leaders : [];
    const candidates = sourceLeaders.concat(extractCardLeaders(game));
    const seen = new Set();
    const leaders = [];
    for (const leader of candidates) {
      if (!leader) continue;
      const name = String(leader.fullName || leader.name || '').trim();
      const identity = String(leader.id || `${leader.team || ''}:${name}`).toLowerCase();
      if (!name || seen.has(identity)) continue;
      seen.add(identity);
      leaders.push({ ...leader, name });
      if (leaders.length >= 2) break;
    }

    if (!leaders.length) {
      els.rightPlayerDetails.append(el('div', 'right-rail-empty', game?.state === 'pre'
        ? 'Player leaders will appear when the game begins and ESPN publishes statistics.'
        : 'Player leaders are not available for this matchup yet.'));
      return;
    }

    leaders.forEach((leader) => {
      els.rightPlayerDetails.append(buildRightRailPlayerCard(leader, game, leader.category || 'LEADER'));
    });
  }

  function rightTeamStats(summary, team) {
    if (!summary?.teams || !team) return [];
    const exact = summary.teams[team.abbr || team.abbreviation];
    let record = exact;
    if (!record) {
      record = Object.values(summary.teams).find((entry) =>
        (team.id && String(entry.id) === String(team.id))
        || (entry.abbr && String(entry.abbr).toUpperCase() === String(team.abbr || '').toUpperCase())
      );
    }
    return Array.isArray(record?.teamStats) ? record.teamStats : [];
  }

  function renderRightTeamComparison(game, summary) {
    if (!els.rightTeamComparison) return;
    els.rightTeamComparison.replaceChildren();
    if (!game || game.league === 'UFC') {
      els.rightTeamComparison.append(el('div', 'right-rail-empty', game?.league === 'UFC'
        ? 'UFC is an individual fighter matchup, so team statistics do not apply.'
        : 'Team statistics will appear when a matchup is available.'));
      return;
    }

    const awayStats = rightTeamStats(summary, game.away);
    const homeStats = rightTeamStats(summary, game.home);
    if (!awayStats.length || !homeStats.length) {
      els.rightTeamComparison.append(el('div', 'right-rail-empty', 'Team comparison is waiting for ESPN game totals.'));
      return;
    }

    const teamHead = el('div', 'right-team-comparison-head');
    const awayBadge = createTeamLogoFrame(game.away, game.league, 'right-team-logo', 'right-team-logo-frame');
    const homeBadge = createTeamLogoFrame(game.home, game.league, 'right-team-logo', 'right-team-logo-frame');
    const awayIdentity = el('div', 'right-team-identity');
    awayIdentity.append(awayBadge, el('strong', '', game.away.abbr || game.away.name || 'AWAY'));
    const homeIdentity = el('div', 'right-team-identity home');
    homeIdentity.append(homeBadge, el('strong', '', game.home.abbr || game.home.name || 'HOME'));
    teamHead.append(awayIdentity, el('span', 'right-team-vs', 'VS'), homeIdentity);
    els.rightTeamComparison.append(teamHead);

    const normalizeLabel = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
    const homeLookup = new Map(homeStats.map((stat) => [normalizeLabel(stat.label), stat]));
    const usedLabels = new Set();
    const rows = [];
    for (let index = 0; index < awayStats.length; index += 1) {
      const awayStat = awayStats[index];
      const label = String(awayStat.label || `STAT ${index + 1}`);
      const key = normalizeLabel(label);
      if (usedLabels.has(key)) continue;
      usedLabels.add(key);
      const homeStat = homeLookup.get(key) || homeStats[index];
      if (!homeStat) continue;
      rows.push({ label, away: awayStat.value || '—', home: homeStat.value || '—' });
      if (rows.length >= 6) break;
    }

    if (!rows.length) {
      els.rightTeamComparison.append(el('div', 'right-rail-empty', 'ESPN has not supplied comparable team totals for this game yet.'));
      return;
    }

    const table = el('div', 'right-team-stat-list');
    rows.forEach((row) => {
      const item = el('div', 'right-team-stat-row');
      item.append(
        el('strong', 'right-team-stat-value away', row.away),
        el('span', 'right-team-stat-label', row.label),
        el('strong', 'right-team-stat-value home', row.home)
      );
      table.append(item);
    });
    els.rightTeamComparison.append(table);
  }

  function renderRightRail() {
    if (state.homeView === 'motorsports') {
      const rail = document.querySelector('.right-rail');
      const dashboardLayout = document.querySelector('.dashboard-layout');
      if (rail) rail.hidden = true;
      if (dashboardLayout) dashboardLayout.classList.add('right-rail-hidden');
      if (els.rightPlayerDetails) els.rightPlayerDetails.replaceChildren();
      if (els.rightTeamComparison) els.rightTeamComparison.replaceChildren();
      return;
    }
    const game = rightRailGame();
    const rail = document.querySelector('.right-rail');
    const dashboardLayout = document.querySelector('.dashboard-layout');

    if (rail) rail.hidden = !game;
    if (dashboardLayout) dashboardLayout.classList.toggle('right-rail-hidden', !game);

    if (!game) {
      if (els.rightPlayerDetails) els.rightPlayerDetails.replaceChildren();
      if (els.rightTeamComparison) els.rightTeamComparison.replaceChildren();
      if (els.rightRailStatus) els.rightRailStatus.textContent = '';
      if (els.rightComparisonTitle) els.rightComparisonTitle.textContent = '';
      return;
    }

    const cacheKey = `${game.league}:${game.id}`;
    const summary = state.summaryCache.get(cacheKey) || null;
    if (els.rightRailStatus) els.rightRailStatus.textContent = game.state === 'in' ? 'LIVE' : game.state === 'post' ? 'FINAL' : 'UPCOMING';
    if (els.rightComparisonTitle) els.rightComparisonTitle.textContent = `${game.away.abbr || 'AWAY'} · ${game.home.abbr || 'HOME'}`;
    renderRightRailPlayers(game, summary);
    renderRightTeamComparison(game, summary);

    if (game.league === 'UFC' || summary || state.rightRailRequested.has(cacheKey)) return;
    state.rightRailRequested.add(cacheKey);
    Promise.resolve(window.widget.fetchSummary(game.league, game.eventId || game.id, game.competitionId))
      .then((res) => {
        if (res && res.ok && res.summary) {
          state.summaryCache.set(cacheKey, res.summary);
          const current = rightRailGame();
          if (current && `${current.league}:${current.id}` === cacheKey) renderRightRail();
        }
      })
      .catch(() => {});
  }

  // Keep background summary enrichment bounded. Failed providers are retried
  // after a short cooldown instead of being queried again on every score poll.
  const summaryLeaderPrimeInFlight = new Set();
  const summaryLeaderPrimeRetryAfter = new Map();
  const playByPlayPrimeRetryAfter = new Map();

  function rememberPrimeCooldown(cache, key, durationMs) {
    cache.set(key, Date.now() + durationMs);
    if (cache.size > 256) {
      const now = Date.now();
      for (const [entryKey, expiresAt] of cache) {
        if (expiresAt <= now) cache.delete(entryKey);
        if (cache.size <= 192) break;
      }
    }
  }

  async function primeVisibleCardLeaders() {
    if (document.hidden || state.homeView !== 'scores') return;
    const now = Date.now();
    const visibleGames = gamesForTab().filter((game) => {
      if (!game || game.league === 'UFC') return false;
      const cacheKey = `${game.league}:${game.id}`;
      if (state.summaryCache.has(cacheKey) || summaryLeaderPrimeInFlight.has(cacheKey)) return false;
      if ((summaryLeaderPrimeRetryAfter.get(cacheKey) || 0) > now ||
          (playByPlayPrimeRetryAfter.get(cacheKey) || 0) > now) return false;
      if (game.league === 'NFL') {
        const awayHas = getFootballTeamLeaders(game.away, game).length >= 2;
        const homeHas = getFootballTeamLeaders(game.home, game).length >= 2;
        return !awayHas || !homeHas;
      }
      if (game.league === 'NBA' || game.league === 'CBB') {
        if (game.state === 'pre') return false;
        return !getBasketballTeamLeaders(game.away, game).length || !getBasketballTeamLeaders(game.home, game).length;
      }
      if (game.state !== 'pre' && !extractCardLeaders(game).length) return true;
      return false;
    }).slice(0, 4);

    if (!visibleGames.length) return;

    await Promise.all(visibleGames.map(async (game) => {
      const cacheKey = `${game.league}:${game.id}`;
      summaryLeaderPrimeInFlight.add(cacheKey);
      try {
        const res = await window.widget.fetchSummary(game.league, game.eventId || game.id, game.competitionId);
        if (res && res.ok && res.summary) {
          state.summaryCache.set(cacheKey, res.summary);
          summaryLeaderPrimeRetryAfter.delete(cacheKey);
          const cardView = cards.get(cacheKey);
          if (cardView) {
            updateCard(cardView, game, state.tab === 'LIVE' || state.tab === 'FAV');
          }
        } else {
          rememberPrimeCooldown(summaryLeaderPrimeRetryAfter, cacheKey, 90 * 1000);
        }
      } catch (_) {
        rememberPrimeCooldown(summaryLeaderPrimeRetryAfter, cacheKey, 2 * 60 * 1000);
      } finally {
        summaryLeaderPrimeInFlight.delete(cacheKey);
      }
    }));
  }

  function setMobileSportsDrawer(open) {
    const drawer = document.getElementById('mobileSportsDrawer');
    const backdrop = document.getElementById('mobileSportsBackdrop');
    const trigger = document.getElementById('mobileSportsTab');
    const closeButton = document.getElementById('mobileSportsClose');

    if (!drawer || !backdrop || !trigger) return;

    const shouldOpen = !!open;

    drawer.setAttribute('aria-hidden', String(!shouldOpen));
    trigger.setAttribute('aria-expanded', String(shouldOpen));
    backdrop.hidden = !shouldOpen;

    if (shouldOpen) {
      drawer.hidden = false;
      drawer.removeAttribute('inert');
      void drawer.offsetWidth;
      drawer.classList.add('is-open');

      if (closeButton) closeButton.focus({ preventScroll: true });
    } else {
      drawer.classList.remove('is-open');
      drawer.setAttribute('inert', '');

      if (drawer.contains(document.activeElement)) {
        trigger.focus({ preventScroll: true });
      }

      window.setTimeout(() => {
        if (!drawer.classList.contains('is-open')) {
          drawer.hidden = true;
        }
      }, 300);
    }
  }
  function paintTabs() {
    document.documentElement.dataset.activeSport = String(state.tab || 'LIVE');
    document.documentElement.dataset.homeView = String(state.homeView || 'scores');
    const index = Math.max(0, TABS.indexOf(state.tab));
    if (els.liveFilters) els.liveFilters.hidden = true;
    if (els.soccerCompetitionSelect) {
      els.soccerCompetitionSelect.hidden = true;
      els.soccerCompetitionSelect.value = state.soccerCompetition;
    }
    const showCbbScheduleToolbar = state.homeView === 'scores' && state.tab === 'CBB';
    const showCfbScheduleToolbar = state.homeView === 'scores' && state.tab === 'CFB';
    if (els.cfbScheduleToolbar) els.cfbScheduleToolbar.hidden = !showCfbScheduleToolbar;
    if (!showCfbScheduleToolbar) closeCfbSchedulePicker();
    if (els.cfbScheduleSort) {
      refreshCfbScheduleSortOptions();
      els.cfbScheduleSort.value = state.cfbScheduleSort || 'time';
      updateCfbSchedulePicker();
    }
    if (els.cfbSchedulePicker) {
      els.cfbSchedulePicker.classList.toggle('open', !!(els.cfbScheduleMenu && !els.cfbScheduleMenu.hidden));
    }
    if (els.cbbScheduleToolbar) els.cbbScheduleToolbar.hidden = !showCbbScheduleToolbar;
    if (!showCbbScheduleToolbar) closeCbbSchedulePicker();
    if (els.cbbScheduleSort) {
      refreshCbbScheduleSortOptions();
      els.cbbScheduleSort.value = state.cbbScheduleSort || 'time';
      updateCbbSchedulePicker();
    }
    if (els.cbbSchedulePicker) {
      els.cbbSchedulePicker.classList.toggle('open', !!(els.cbbScheduleMenu && !els.cbbScheduleMenu.hidden));
    }
    if (els.soccerCompetitionPicker) {
      const showingSoccerCompetition = state.homeView === 'scores'
        ? state.tab === 'SOCCER'
        : (state.homeView === 'standings' && selectedStandingsLeague() === 'SOCCER');
      els.soccerCompetitionPicker.hidden = !showingSoccerCompetition;
      updateSoccerCompetitionPicker();
    }
    if (els.segmented) els.segmented.dataset.index = String(index);
    els.tabs.forEach((btn) => {
      const active = btn.dataset.tab === state.tab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('.league-link[data-tab]').forEach((btn) => btn.classList.toggle('active', btn.dataset.tab === state.tab));
    const mobileSportsCurrent = document.getElementById('mobileSportsCurrent');
    if (mobileSportsCurrent) {
      const labels = {
        LIVE: 'Home',
        NBA: 'NBA',
        NFL: 'NFL',
        MLB: 'MLB',
        UFC: 'MMA',
        SOCCER: 'Soccer',
        CBB: 'College Basketball',
        CFB: 'College Football'
      };
      mobileSportsCurrent.textContent = labels[state.tab] || 'Home';
    }
  }

  async function setTab(tab) {
    // Compatibility: old Favorites navigation requests now go to Home.
    if (tab === 'FAV') tab = 'LIVE';
    state.standingsPick = '';
    let returningToScores = false;

    // A league click is navigation back to Scores. Previously setTab only
    // changed the selected league, leaving Motorsports visible underneath.
    if (state.homeView !== 'scores') {
      returningToScores = true;
      state.homeView = 'scores';
      clearTimeout(state.timer);
      state.timer = null;
      renderViewControls();
      renderRightRail();
    }

    let resetHomeDate = false;

    if (tab === 'LIVE') {
      const today = localTodayDate();

      if (
        toEspnDateLocal(state.selectedDate) !==
        toEspnDateLocal(today)
      ) {
        while (state.loading) {
          await sleep(80);
        }

        state.selectedDate = today;
        cards.clear();
        state.fetchedAt = null;

        for (const league of SCORE_LEAGUES) {
          state.data[league] = {
            games: [],
            loaded: false,
            error: null
          };
        }

        clearTimeout(state.timer);
        paintDateBar();

        resetHomeDate = true;
      }
    }

    if (tab === state.tab && !resetHomeDate) return;

    if (window.scoresAnalytics) window.scoresAnalytics.track('sport_view', { sport: tab === 'LIVE' ? 'home' : tab.toLowerCase() });
    state.tab = tab;
    paintTabs();

    els.list.classList.remove('entering');
    els.list.classList.add('leaving');

    await sleep(130);

    els.list.scrollTop = 0;

    renderList();
    renderFeaturedGame();
    renderRightRail();
    primeVisibleCardLeaders();

    els.list.classList.remove('leaving');
    void els.list.offsetWidth;
    els.list.classList.add('entering');

    setTimeout(() => {
      els.list.classList.remove('entering');
    }, 650);

    if (state.homeView === 'standings') {
      await loadStandingsForView();
    }

    const requiredLeagues = state.tab === 'LIVE'
      ? getHomeFavoriteLeagues()
      : SCORE_LEAGUES.includes(state.tab) ? [state.tab] : [];
    const missingActiveData = requiredLeagues.some((league) => !state.data[league].loaded);
    if (resetHomeDate || missingActiveData || returningToScores) {
      await refresh();
    }
    if (state.tab === 'CBB') {
      void ensureCbbConferenceLookup().then(() => {
        if (state.tab === 'CBB' && state.homeView === 'scores') {
          refreshCbbScheduleSortOptions();
          renderList();
          renderFeaturedGame();
        }
      });
    }
    if (state.tab === 'CFB') {
      void ensureCfbConferenceLookup().then(() => {
        if (state.tab === 'CFB' && state.homeView === 'scores') {
          refreshCfbScheduleSortOptions();
          renderList();
          renderFeaturedGame();
        }
      });
    }
  }
  /* ---------------------------------------------------------------- */
  /* Live Polling                                                      */
  /* ---------------------------------------------------------------- */
  async function primeStartedGamePlayByPlay() {
    if (document.hidden || state.homeView !== 'scores') return false;
    const now = Date.now();
    const candidates = allGamesCombined().filter((game) => {
      const start = Date.parse(game.date || '');
      const cacheKey = game.league + ':' + game.id;
      return game.league !== 'UFC' && game.state === 'pre' &&
        Number.isFinite(start) && start <= now && !gameHasPlayByPlay(game) &&
        (playByPlayPrimeRetryAfter.get(cacheKey) || 0) <= now &&
        (summaryLeaderPrimeRetryAfter.get(cacheKey) || 0) <= now &&
        !summaryLeaderPrimeInFlight.has(cacheKey);
    }).slice(0, 4);

    let changed = false;
    await Promise.all(candidates.map(async (game) => {
      const cacheKey = game.league + ':' + game.id;
      rememberPrimeCooldown(playByPlayPrimeRetryAfter, cacheKey, 60 * 1000);
      try {
        const res = await window.widget.fetchSummary(game.league, game.id, game.competitionId);
        if (!res || !res.ok || !res.summary) {
          rememberPrimeCooldown(playByPlayPrimeRetryAfter, cacheKey, 2 * 60 * 1000);
          return;
        }
        state.summaryCache.set(cacheKey, res.summary);
        changed = true;
        const hs = res.summary.headerStatus;
        const hasPbp = gameHasPlayByPlay(game);
        if (hasPbp) {
          playByPlayPrimeRetryAfter.delete(cacheKey);
          game.state = 'in';
          if (hs) {
            game.statusName = hs.statusName || game.statusName;
            game.period = hs.period || game.period;
            game.clock = hs.clock || game.clock;
            if (hs.awayScore !== null && hs.awayScore !== undefined) game.away.score = hs.awayScore;
            if (hs.homeScore !== null && hs.homeScore !== undefined) game.home.score = hs.homeScore;
          }
        }
      } catch (_) {
        rememberPrimeCooldown(playByPlayPrimeRetryAfter, cacheKey, 2 * 60 * 1000);
      }
    }));
    return changed;
  }

  function automaticScoreRefreshDelayMs() {
    const configuredSeconds = Number(state.settings.refreshIntervalSec);
    if (!Number.isFinite(configuredSeconds) || configuredSeconds <= 0) return 0;
    if (document.hidden || state.homeView !== 'scores') return 0;

    const configuredDelay = Math.max(1000, configuredSeconds * 1000);
    const selectedDate = toEspnDateLocal(state.selectedDate);
    const today = toEspnDateLocal(localTodayDate());
    const hasLiveGames = gamesForTab().some((game) =>
      game && game.state === 'in' && !isGameActuallyFinished(game)
    );

    // Completed dates do not need background polling unless a game is still live.
    if (selectedDate < today && !hasLiveGames) return 0;
    // Future schedules change slowly and are already cached for several minutes.
    if (selectedDate > today) return Math.max(configuredDelay, 10 * 60 * 1000);
    // Keep live games responsive, but don't poll idle scoreboards every 15 seconds.
    return hasLiveGames ? configuredDelay : Math.max(configuredDelay, 60 * 1000);
  }

  function schedule() {
    clearTimeout(state.timer);
    state.timer = null;
    const delayMs = automaticScoreRefreshDelayMs();
    if (delayMs > 0) state.timer = setTimeout(refresh, delayMs);
  }

  let postScoreRefreshPromise = null;

  function renderAfterBackgroundGameUpdates() {
    renderHeader();
    renderList();
    renderFeaturedGame();
    renderRightRail();
    primeVisibleCardLeaders();
    // Stream availability is checked only when the user presses WATCH.
    // Background probing every live matchup consumes the shared addon quota.
  }

  async function runPostScoreRefreshTasks() {
    if (postScoreRefreshPromise) return postScoreRefreshPromise;
    const dateAtStart = toEspnDateLocal(state.selectedDate);
    postScoreRefreshPromise = (async () => {
      try {
        // Do not probe every live game automatically. Resolve only on explicit WATCH
        // so opening the scoreboard does not burn the provider's shared request quota.

        // Do not crawl provider Live Now catalogs during ordinary scoreboard
        // refreshes. It can page through dozens of entries for every visitor.
        // The user can still browse provider catalogs from the Streams section.
        if (dateAtStart !== toEspnDateLocal(state.selectedDate)) return;

        // Play-by-play enrichment is also optional and must never delay the
        // first paint of the scores list.
        const backgroundDataChanged = await primeStartedGamePlayByPlay();
        if (dateAtStart !== toEspnDateLocal(state.selectedDate)) return;
        if (backgroundDataChanged) renderAfterBackgroundGameUpdates();

        if (state.activeGame && !els.statsDrawer.hidden) {
          const updatedGame = allGamesCombined().find(
            (game) => game.league === state.activeGame.league && game.id === state.activeGame.id
          );
          if (updatedGame) {
            state.activeGame = updatedGame;
            renderStatsHero(updatedGame);
          }
          if (state.activeGame.state === 'in' && state.activeGame.league !== 'UFC') {
            await loadAndRenderStats(state.activeGame, true);
          }
        }
      } catch (error) {
        console.warn('Background game enrichment failed:', error);
      } finally {
        postScoreRefreshPromise = null;
      }
    })();
    return postScoreRefreshPromise;
  }

  function scoreboardClientCacheKey(league, dateParam) {
    return `${league}:${dateParam}:${league === 'SOCCER' ? state.soccerCompetition : ''}`;
  }

  function mergeScoreboardScoreUpdates(existingGames, result) {
    const updates = new Map(
      (Array.isArray(result.scoreUpdates) ? result.scoreUpdates : [])
        .map((item) => [String(item.id), item])
    );
    const removed = new Set(
      (Array.isArray(result.removedGameIds) ? result.removedGameIds : []).map(String)
    );
    const merged = (Array.isArray(existingGames) ? existingGames : [])
      .filter((game) => !removed.has(String(game.id)))
      .map((game) => {
        const update = updates.get(String(game.id));
        if (!update) return game;
        return {
          ...game,
          state: update.state ?? game.state,
          statusName: update.statusName ?? game.statusName,
          description: update.description ?? game.description,
          shortDetail: update.shortDetail ?? game.shortDetail,
          period: update.period ?? game.period,
          clock: update.clock ?? game.clock,
          home: {
            ...(game.home || {}),
            score: update.homeScore ?? (game.home && game.home.score),
            winner: update.homeWinner ?? (game.home && game.home.winner)
          },
          away: {
            ...(game.away || {}),
            score: update.awayScore ?? (game.away && game.away.score),
            winner: update.awayWinner ?? (game.away && game.away.winner)
          }
        };
      });
    const known = new Set(merged.map((game) => String(game.id)));
    for (const game of Array.isArray(result.newGames) ? result.newGames : []) {
      if (!known.has(String(game.id))) merged.push(game);
    }
    return merged;
  }

  function fetchLeagueScoresCached(league, dateParam) {
    hydratePersistentScoreboardCache();
    const key = scoreboardClientCacheKey(league, dateParam);
    const cached = scoreboardClientCache.get(key);
    const now = Date.now();
    if (cached && cached.promise) {
      return cached.value && cached.value.ok
        ? Promise.resolve({ ...cached.value, stale: cached.expiresAt <= now })
        : cached.promise;
    }
    if (cached && cached.value && cached.expiresAt > now) {
      return Promise.resolve(cached.value);
    }

    const knownGames = cached && cached.value && cached.value.ok &&
      Array.isArray(cached.value.games) ? cached.value.games : [];
    const knownGameIds = knownGames.map((game) => String(game.id)).filter(Boolean);
    const ttlMs = scoreboardClientCacheTtl(dateParam);
    const request = Promise.resolve().then(() => window.widget.fetchLeagueScores(
      league,
      dateParam,
      league === 'SOCCER' ? state.soccerCompetition : undefined,
      knownGameIds
    ));
    const timeout = new Promise((_, reject) => window.setTimeout(
      () => reject(new Error(league + ' scoreboard request timed out after 18 seconds.')),
      18000
    ));
    const promise = Promise.race([request, timeout]).then((response) => {
      let result = response;
      if (result && result.ok && result.scoreUpdatesOnly && knownGames.length) {
        result = { ...result, games: mergeScoreboardScoreUpdates(knownGames, result) };
      } else if (result && !result.ok && cached && cached.value && cached.value.ok) {
        result = { ...cached.value, stale: true };
      }
      if (result && result.ok) {
        const entry = {
          value: result,
          expiresAt: Date.now() + ttlMs,
          staleUntil: Date.now() + SCOREBOARD_PERSISTENT_STALE_MS,
          savedAt: Date.now()
        };
        scoreboardClientCache.set(key, entry);
        persistScoreboardCacheEntry(key, result, ttlMs);
        updateVisibleScoreboardFromBackground(league, dateParam, result);
      } else {
        scoreboardClientCache.set(key, {
          value: result,
          expiresAt: Date.now() + 2000,
          staleUntil: cached && cached.staleUntil || 0
        });
      }
      return result;
    }).catch((error) => {
      if (cached && cached.value && cached.value.ok) {
        const stale = { ...cached.value, stale: true };
        scoreboardClientCache.set(key, {
          value: stale,
          expiresAt: Date.now() + ttlMs,
          staleUntil: cached.staleUntil || Date.now() + SCOREBOARD_PERSISTENT_STALE_MS
        });
        updateVisibleScoreboardFromBackground(league, dateParam, stale);
        return stale;
      }
      scoreboardClientCache.delete(key);
      throw error;
    });

    scoreboardClientCache.set(key, {
      value: cached && cached.value || null,
      promise,
      expiresAt: Date.now() + SCOREBOARD_CLIENT_CACHE_TTL_MS,
      staleUntil: cached && cached.staleUntil || 0
    });

    if (scoreboardClientCache.size > SCOREBOARD_CLIENT_CACHE_MAX) {
      for (const [cacheKey, entry] of scoreboardClientCache) {
        if (entry.expiresAt <= Date.now() && !entry.promise) scoreboardClientCache.delete(cacheKey);
      }
    }

    // If a previously saved schedule exists, paint it immediately and let the
    // network refresh update the visible scoreboard when it finishes.
    if (cached && cached.value && cached.value.ok &&
        cached.staleUntil > now) {
      return Promise.resolve({ ...cached.value, stale: true });
    }
    return promise;
  }
  function prefetchAdjacentScoreDays(dateParam, league) {
    if (!SCORE_LEAGUES.includes(league)) return;
    const year = Number(dateParam.slice(0, 4));
    const month = Number(dateParam.slice(4, 6));
    const day = Number(dateParam.slice(6, 8));
    if (!year || !month || !day) return;
    // Warm only the immediately adjacent dates. Preloading two weeks for every
    // selected league creates needless network and parsing work on page entry.
    for (let offset = -1; offset <= 1; offset++) {
      if (offset === 0) continue;
      const date = new Date(year, month - 1, day + offset, 12, 0, 0, 0);
      const nextDate = toEspnDateLocal(date);
      const key = scoreboardClientCacheKey(league, nextDate);
      const existing = scoreboardClientCache.get(key);
      if (existing && (existing.promise || existing.expiresAt > Date.now())) continue;
      void fetchLeagueScoresCached(league, nextDate).catch(() => {});
    }
  }


  async function refresh() {
    if (document.hidden || state.homeView !== 'scores') {
      clearTimeout(state.timer);
      state.timer = null;
      return;
    }
    const requestId = ++scoreboardRequestSequence;
    const dateParam = toEspnDateLocal(state.selectedDate);
    const tabAtStart = state.tab;
    const leaguesToLoad = tabAtStart === 'LIVE'
      ? getHomeFavoriteLeagues()
      : tabAtStart === 'FAV'
        ? [...new Set((state.settings.favorites || [])
            .map((value) => String(value).split(':')[0].toUpperCase())
            .filter((league) => SCORE_LEAGUES.includes(league)))]
        : SCORE_LEAGUES.includes(tabAtStart) ? [tabAtStart] : SCORE_LEAGUES.slice();
    state.loading = true;
    clearTimeout(state.timer);
    // Paint the loading/empty state immediately; don't leave the mobile Home
    // screen looking like a blank page while one or more providers respond.
    renderHeader();
    renderList();
    if (tabAtStart === 'LIVE' && !leaguesToLoad.length) {
      for (const league of SCORE_LEAGUES) state.data[league] = { games: [], loaded: true, error: null };
      state.fetchedAt = Date.now(); state.loading = false;
      renderHeader(); renderList(); renderFeaturedGame(); renderRightRail(); schedule(); return;
    }

    try {
      // Render each favorite league as soon as its request completes. A slow
      // provider must not hold the entire Home screen hostage while faster
      // leagues already have usable scores.
      const leagueJobs = leaguesToLoad.map(async (league) => {
        try {
          const result = await fetchLeagueScoresCached(league, dateParam);
          if (requestId !== scoreboardRequestSequence ||
              dateParam !== toEspnDateLocal(state.selectedDate)) return;
          state.data[league] = result && result.ok
            ? { games: result.games, loaded: true, error: null }
            : { games: [], loaded: true, error: (result && result.error) || 'Unknown error' };
        } catch (error) {
          if (requestId !== scoreboardRequestSequence ||
              dateParam !== toEspnDateLocal(state.selectedDate)) return;
          state.data[league] = {
            games: [], loaded: true,
            error: String(error && error.message || error || 'Scoreboard request failed.')
          };
        }
        state.fetchedAt = Date.now();
        renderHeader();
        renderList();
        renderFeaturedGame();
      });
      await Promise.allSettled(leagueJobs);
      if (requestId !== scoreboardRequestSequence ||
          dateParam !== toEspnDateLocal(state.selectedDate)) return;

      // Warm only the adjacent days for a single selected league. Home's
      // all-sport view deliberately avoids multiplying background requests.
      if (leaguesToLoad.length === 1 && SCORE_LEAGUES.includes(tabAtStart)) {
        prefetchAdjacentScoreDays(dateParam, leaguesToLoad[0]);
      }
    } catch (err) {
      if (requestId !== scoreboardRequestSequence) return;
      for (const league of leaguesToLoad) {
        state.data[league] = {
          games: [],
          loaded: true,
          error: String((err && err.message) || err)
        };
      }
    } finally {
      if (requestId === scoreboardRequestSequence) {
        state.loading = false;
        renderHeader();
        renderList();
        renderFeaturedGame();
        renderRightRail();
        primeVisibleCardLeaders();
        if (state.homeView === 'standings') loadStandingsForView();

        // Enrichment is deliberately outside the critical scoreboard path.
        if (state.homeView === 'scores' && tabAtStart === state.tab) {
          window.setTimeout(() => {
            if (dateParam === toEspnDateLocal(state.selectedDate)) void runPostScoreRefreshTasks();
          }, 0);
        }
        schedule();
      }
    }
  }

  const soccerCompetitionGameDateCache = new Map();
  let soccerCompetitionIndicatorRequest = 0;

  async function updateSoccerCompetitionGameIndicators() {
    if (!els.soccerCompetitionMenu || els.soccerCompetitionMenu.hidden ||
        !window.widget?.fetchCalendarMonth) return;
    const requestId = ++soccerCompetitionIndicatorRequest;
    const selectedDateKey = toEspnDateLocal(state.selectedDate);
    const year = state.selectedDate.getFullYear();
    const month = state.selectedDate.getMonth() + 1;
    const monthKey = year + '-' + String(month).padStart(2, '0');
    const options = Array.from(els.soccerCompetitionSelect?.options || []);
    const competitionIds = options.map(option => option.value).filter(Boolean);
    const results = await Promise.allSettled(competitionIds.map(async competitionId => {
      const cacheKey = monthKey + ':' + competitionId;
      let dates = soccerCompetitionGameDateCache.get(cacheKey);
      if (!dates) {
        const result = await window.widget.fetchCalendarMonth(year, month, ['SOCCER'], competitionId);
        if (!result || !Array.isArray(result.leagues) || !result.leagues.includes('SOCCER')) {
          throw new Error('Soccer competition calendar unavailable');
        }
        dates = new Set((result.eventTimes || []).map(value => {
          const date = new Date(value);
          return Number.isFinite(date.getTime()) ? toEspnDateLocal(date) : '';
        }).filter(Boolean));
        soccerCompetitionGameDateCache.set(cacheKey, dates);
      }
      return { competitionId, hasGames: dates.has(selectedDateKey) };
    }));
    if (requestId !== soccerCompetitionIndicatorRequest || !els.soccerCompetitionMenu || els.soccerCompetitionMenu.hidden) return;
    const availability = new Map(results.filter(result => result.status === 'fulfilled')
      .map(result => [result.value.competitionId, result.value.hasGames]));
    els.soccerCompetitionMenu.querySelectorAll('[data-soccer-competition]').forEach(item => {
      const hasGames = availability.get(item.dataset.soccerCompetition);
      item.classList.toggle('has-games', hasGames === true);
      item.classList.toggle('no-games', hasGames === false);
      item.querySelector('.soccer-competition-game-dot')?.remove();
      if (hasGames === true) {
        const dot = el('span', 'soccer-competition-game-dot');
        dot.setAttribute('aria-label', 'Games scheduled on selected date');
        item.insertBefore(dot, item.querySelector('.soccer-competition-option-check'));
      }
    });
  }

  function updateSoccerCompetitionPicker() {
    if (!els.soccerCompetitionSelect || !els.soccerCompetitionMenu) return;
    const selected = els.soccerCompetitionSelect.selectedOptions[0];
    if (els.soccerCompetitionLabel) els.soccerCompetitionLabel.textContent = selected ? selected.textContent : 'Premier League';
    els.soccerCompetitionMenu.replaceChildren();
    Array.from(els.soccerCompetitionSelect.options).forEach((option) => {
      const item = el('button', 'soccer-competition-option' + (option.value === state.soccerCompetition ? ' active' : ''));
      item.type = 'button';
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', String(option.value === state.soccerCompetition));
      item.dataset.soccerCompetition = option.value;
      const name = el('span', 'soccer-competition-option-name', option.textContent);
      const check = el('span', 'soccer-competition-option-check', option.value === state.soccerCompetition ? '✓' : '');
      item.append(name, check);
      item.addEventListener('click', async () => {
        closeSoccerCompetitionPicker();
        if (option.value === state.soccerCompetition) return;
        els.soccerCompetitionSelect.value = option.value;
        state.soccerCompetition = option.value;
        updateSoccerCompetitionPicker();
        void updateSoccerCompetitionGameIndicators();
        state.data.SOCCER = { games: [], loaded: false, error: null };
        for (const key of Array.from(state.summaryCache.keys())) {
          if (key.startsWith('SOCCER:')) state.summaryCache.delete(key);
        }
        state.rightRailRequested.clear();
        state.probabilityCache.clear();
        state.fetchedAt = null;
        cards.clear();
        renderList();
        if (state.homeView === 'standings' && selectedStandingsLeague() === 'SOCCER') {
          await renderStandingsPage('SOCCER', false);
        }
        await refresh();
      });
      els.soccerCompetitionMenu.append(item);
    });
  }

  function closeSoccerCompetitionPicker() {
    if (!els.soccerCompetitionMenu || !els.soccerCompetitionTrigger) return;
    els.soccerCompetitionMenu.hidden = true;
    els.soccerCompetitionTrigger.setAttribute('aria-expanded', 'false');
    els.soccerCompetitionPicker?.classList.remove('open');
  }

  if (els.soccerCompetitionSelect && els.soccerCompetitionTrigger) {
    els.soccerCompetitionSelect.value = state.soccerCompetition;
    updateSoccerCompetitionPicker();
    els.soccerCompetitionTrigger.addEventListener('click', () => {
      const opening = els.soccerCompetitionMenu.hidden;
      if (opening) {
        els.soccerCompetitionMenu.hidden = false;
        els.soccerCompetitionTrigger.setAttribute('aria-expanded', 'true');
        els.soccerCompetitionPicker.classList.add('open');
        void updateSoccerCompetitionGameIndicators();
      } else closeSoccerCompetitionPicker();
    });
    document.addEventListener('pointerdown', (event) => {
      if (els.soccerCompetitionPicker && !els.soccerCompetitionPicker.contains(event.target)) closeSoccerCompetitionPicker();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeSoccerCompetitionPicker();
    });
    els.soccerCompetitionMenu.addEventListener('keydown', (event) => {
      if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
      event.preventDefault();
      const options = Array.from(els.soccerCompetitionMenu.querySelectorAll('.soccer-competition-option'));
      const index = options.indexOf(document.activeElement);
      const next = event.key === 'ArrowDown' ? Math.min(options.length - 1, index + 1) : Math.max(0, index - 1);
      options[next]?.focus();
    });
  }

  els.tabs.forEach((btn) => btn.addEventListener('click', () => setTab(btn.dataset.tab)));
  document.querySelectorAll('.league-link[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setTab(btn.dataset.tab);
      if (btn.closest('#mobileSportsDrawer')) setMobileSportsDrawer(false);
    });
  });

  const mobileSportsTab = document.getElementById('mobileSportsTab');
  const mobileSportsClose = document.getElementById('mobileSportsClose');
  const mobileSportsBackdrop = document.getElementById('mobileSportsBackdrop');

  if (mobileSportsTab) {
    mobileSportsTab.addEventListener('click', () => setMobileSportsDrawer(true));
  }

  if (mobileSportsClose) {
    mobileSportsClose.addEventListener('click', () => setMobileSportsDrawer(false));
  }

  if (mobileSportsBackdrop) {
    mobileSportsBackdrop.addEventListener('click', () => setMobileSportsDrawer(false));
  }
  els.homeViewButtons.forEach((btn) => btn.addEventListener('click', () => {
    void setHomeView(btn.dataset.homeView);
    if (btn.closest('#mobileSportsDrawer')) setMobileSportsDrawer(false);
  }));
  if (els.motorsportsRefreshBtn) els.motorsportsRefreshBtn.addEventListener('click', () => {
    state.motorsports.loaded = false;
    void loadMotorsportsPage(true);
  });
  if (els.streamsRefreshBtn) els.streamsRefreshBtn.addEventListener('click', () => {
    state.streamsHub.categoriesLoaded = false;
    state.streamsHub.categoryProgress.clear();
    state.streamsHub.categories = [];
    state.streamsHub.items = [];
    state.streamsHub.liveNowIds = new Set();
    state.streamsHub.liveNowKeys = new Set();
    state.streamsHub.liveNowFetchedAt = 0;
    void loadStreamHubCategories(true, 'motorsports');
  });
  if (els.streamCatalogSearch) els.streamCatalogSearch.addEventListener('input', () => {
    state.streamsHub.search = els.streamCatalogSearch.value || '';
    renderStreamHub();
  });
  if (els.nflRedZoneRefreshBtn) {
    els.nflRedZoneRefreshBtn.addEventListener('click', () => {
      void loadNflRedZoneCatalog(true);
    });
  }
  if (els.motorsportsSeasonSelect) {
    els.motorsportsSeasonSelect.addEventListener('change', () => {
      const year = Number(els.motorsportsSeasonSelect.value);
      if (!Number.isInteger(year)) return;
      state.motorsports.season = year;
      state.motorsports.loaded = false;
      state.motorsports.data = null;
      void loadMotorsportsPage(true, year);
    });
  }
  if (els.motorsportsStandingsMode) {
    els.motorsportsStandingsMode.addEventListener('click', (event) => {
      const button = event.target.closest('[data-f1-standings]');
      if (!button) return;
      state.motorsports.standingsMode = button.dataset.f1Standings === 'constructors' ? 'constructors' : 'drivers';
      renderMotorsportsPage();
    });
  }
  if (els.motorsportsRefreshBtn) {
    els.motorsportsRefreshBtn.addEventListener('click', () => {
      void loadMotorsportsPage(true, state.motorsports.season);
    });
  }
  if (els.streamCatalogMoreBtn) els.streamCatalogMoreBtn.addEventListener('click', () => {
    if (state.streamsHub.categoryKey) {
      void loadStreamHubCategory(state.streamsHub.categoryKey, true);
    }
  });
  if (document.getElementById('railSettings')) document.getElementById('railSettings').addEventListener('click', openSettingsDrawer);
  if (els.standingsLeagueSelect) els.standingsLeagueSelect.addEventListener('change', () => {
    state.standingsPick = els.standingsLeagueSelect.value;
    paintTabs();
    void renderStandingsPage(els.standingsLeagueSelect.value, true);
  });
  // Boxing and Formula 1 have their own pages; opening Standings from them should land on their standings.
  document.addEventListener('scores:standings-sport', (event) => {
    const league = String(event.detail?.league || '').toUpperCase();
    if (STANDINGS_LABELS[league]) state.standingsPick = league;
  });
  els.detailTabs.forEach((btn) => btn.addEventListener('click', async () => {
    const view = btn.dataset.view;
    setDetailView(view);
    if (view === 'watch') await loadWatchLive();
    if (view === 'prob' && state.activeGame) await renderWinProbability(state.activeGame, true);
  }));
  els.minimize.addEventListener('click', () => window.widget.minimize());
  els.close.addEventListener('click', () => window.widget.close());


  window.addEventListener('keydown', async (e) => {
    if (e.key === '/' && (!els.searchWrap || !els.searchWrap.hidden) && document.activeElement !== els.playerSearchInput) {
      e.preventDefault();
      els.playerSearchInput.focus();
    } else if (e.key === 'Escape') {
      if (document.getElementById('mobileSportsDrawer')?.classList.contains('is-open')) {
        setMobileSportsDrawer(false);
      } else if (!els.searchResults.hidden) closeSearchDropdown();
      else if (els.playerModal && !els.playerModal.hidden) closePlayerModal();
      else if (!els.statsDrawer.hidden) closeStatsDrawer();
      else if (document.getElementById('teamCenter') && !document.getElementById('teamCenter').hidden) closeTeamCenter();
      else if (!els.settingsDrawer.hidden) closeSettingsDrawer();
    }
  });

  els.prevDay.addEventListener('click', () => {
    if (document.body.classList.contains('boxing-active') || state.homeView === 'motorsports' || state.tab === 'SOCCER') {
      findNearestEventDate(-1);
    } else {
      void shiftDate(-1);
    }
  });

  els.nextDay.addEventListener('click', () => {
    if (document.body.classList.contains('boxing-active') || state.homeView === 'motorsports' || state.tab === 'SOCCER') {
      findNearestEventDate(1);
    } else {
      void shiftDate(1);
    }
  });

  // Use an in-app calendar instead of the browser's native date picker.
  // Android's native picker is owned by the operating system and cannot be
  // themed consistently with the app's glass UI.
  const customDatePicker = document.getElementById('customDatePicker');
  const customDateGrid = document.getElementById('customDateGrid');
  const customDateMonthLabel = document.getElementById('customDateMonthLabel');
  const customDateSelectedValue = document.getElementById('customDateSelectedValue');
  let customCalendarMonth = new Date(state.selectedDate.getFullYear(), state.selectedDate.getMonth(), 1);
  let customCalendarFocusDate = new Date(state.selectedDate.getFullYear(), state.selectedDate.getMonth(), state.selectedDate.getDate());

  function sameCalendarDay(a, b) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }

  function formatCalendarDate(date) {
    return date.toLocaleDateString([], { weekday: 'short', month: 'long', day: 'numeric', year: 'numeric' });
  }

  function calendarLeaguesForCurrentView() {
    if (SCORE_LEAGUES.includes(state.tab)) return [state.tab];
    if (state.tab === 'FAV') {
      return [...new Set((state.settings.favorites || [])
        .map((value) => String(value).split(':')[0].toUpperCase())
        .filter((league) => SCORE_LEAGUES.includes(league)))];
    }
    return SCORE_LEAGUES.slice();
  }

  async function loadCustomCalendarMonth(force = false) {
    if (!customDatePicker || !window.widget?.fetchCalendarMonth) return;
    const year = customCalendarMonth.getFullYear();
    const month = customCalendarMonth.getMonth() + 1;
    const monthKey = `${year}-${String(month).padStart(2, '0')}:${state.tab}:${state.soccerCompetition}`;
    if (!force && customCalendarLoadedKey === monthKey) return;

    const requestId = ++customCalendarRequestSequence;
    const leagues = calendarLeaguesForCurrentView();
    customCalendarLoadedKey = monthKey;
    customCalendarDateKeys = new Set();
    state.calendarDateKeys = customCalendarDateKeys;
    renderCustomDateCalendar();

    if (!leagues.length) return;
    try {
      const result = await window.widget.fetchCalendarMonth(year, month, leagues, state.soccerCompetition);
      if (requestId !== customCalendarRequestSequence ||
          monthKey !== `${customCalendarMonth.getFullYear()}-${String(customCalendarMonth.getMonth() + 1).padStart(2, '0')}:${state.tab}:${state.soccerCompetition}`) return;
      if (!result || !Array.isArray(result.leagues) || !result.leagues.length) {
        throw new Error('No leagues returned calendar data.');
      }
      customCalendarDateKeys = new Set((Array.isArray(result && result.eventTimes) ? result.eventTimes : [])
        .map((value) => {
          const date = new Date(value);
          if (!Number.isFinite(date.getTime()) ||
              date.getFullYear() !== year || date.getMonth() + 1 !== month) return '';
          return toEspnDateLocal(date);
        }).filter(Boolean));
      state.calendarDateKeys = customCalendarDateKeys;
      renderCustomDateCalendar();
      if (Array.isArray(result.failedLeagues) && result.failedLeagues.length) {
        customCalendarLoadedKey = '';
      }
    } catch (error) {
      // Do not permanently memoize a failed calendar load. Reopening the
      // calendar or changing months will retry the request.
      if (requestId === customCalendarRequestSequence) customCalendarLoadedKey = '';
      console.warn('Calendar game dates could not be loaded:', error);
    }
  }

  function renderCustomDateCalendar() {
    if (!customDatePicker || !customDateGrid) return;
    customDateMonthLabel.textContent = customCalendarMonth.toLocaleDateString([], { month: 'long', year: 'numeric' });
    customDateSelectedValue.textContent = formatCalendarDate(customCalendarFocusDate);
    customDateGrid.replaceChildren();
    const year = customCalendarMonth.getFullYear();
    const month = customCalendarMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const previousMonthDays = new Date(year, month, 0).getDate();
    const today = new Date();
    const totalCells = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;

    for (let index = 0; index < totalCells; index += 1) {
      const dayOffset = index - firstWeekday + 1;
      let date;
      let outside = false;
      if (dayOffset < 1) {
        date = new Date(year, month - 1, previousMonthDays + dayOffset, 12);
        outside = true;
      } else if (dayOffset > daysInMonth) {
        date = new Date(year, month + 1, dayOffset - daysInMonth, 12);
        outside = true;
      } else {
        date = new Date(year, month, dayOffset, 12);
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'custom-date-day';
      button.textContent = String(date.getDate());
      button.setAttribute('aria-label', formatCalendarDate(date));
      button.setAttribute('aria-pressed', String(sameCalendarDay(date, customCalendarFocusDate)));
      if (outside) button.classList.add('outside-month');
      if (sameCalendarDay(date, customCalendarFocusDate)) button.classList.add('selected');
      if (sameCalendarDay(date, today)) button.classList.add('today');
      if (customCalendarDateKeys.has(toEspnDateLocal(date))) {
        button.classList.add('has-games');
        const indicator = document.createElement('span');
        indicator.className = 'custom-date-game-dot';
        indicator.setAttribute('aria-hidden', 'true');
        button.append(indicator);
      }
      button.addEventListener('click', () => {
        customCalendarFocusDate = date;
        customCalendarMonth = new Date(date.getFullYear(), date.getMonth(), 1);
        applyCustomCalendarDate();
      });
      customDateGrid.append(button);
    }
  }

  function openCustomDateCalendar() {
    if (!customDatePicker) return;
    customCalendarFocusDate = new Date(state.selectedDate.getFullYear(), state.selectedDate.getMonth(), state.selectedDate.getDate(), 12);
    customCalendarMonth = new Date(customCalendarFocusDate.getFullYear(), customCalendarFocusDate.getMonth(), 1);
    renderCustomDateCalendar();
    void loadCustomCalendarMonth();
    customDatePicker.hidden = false;
    customDatePicker.setAttribute('aria-hidden', 'false');
    document.body.classList.add('custom-date-picker-open');
    document.getElementById('customDatePrevMonth')?.focus();
  }

  function closeCustomDateCalendar() {
    if (!customDatePicker) return;
    customDatePicker.hidden = true;
    customDatePicker.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('custom-date-picker-open');
    els.dateDisplayBtn?.focus();
  }

  function applyCustomCalendarDate() {
    state.selectedDate = new Date(customCalendarFocusDate.getFullYear(), customCalendarFocusDate.getMonth(), customCalendarFocusDate.getDate(), 12, 0, 0, 0);
    cards.clear();
    for (const league of SCORE_LEAGUES) {
      state.data[league] = { games: [], loaded: false, error: null };
    }
    renderList();
    renderFeaturedGame();
    paintDateBar();
    closeCustomDateCalendar();
    if (!document.body.classList.contains('boxing-active')) void refresh();
  }

  els.dateDisplayBtn.addEventListener('click', openCustomDateCalendar);
  document.getElementById('customDatePrevMonth')?.addEventListener('click', () => {
    customCalendarMonth = new Date(customCalendarMonth.getFullYear(), customCalendarMonth.getMonth() - 1, 1);
    customCalendarLoadedKey = '';
    renderCustomDateCalendar();
    void loadCustomCalendarMonth();
  });
  document.getElementById('customDateNextMonth')?.addEventListener('click', () => {
    customCalendarMonth = new Date(customCalendarMonth.getFullYear(), customCalendarMonth.getMonth() + 1, 1);
    customCalendarLoadedKey = '';
    renderCustomDateCalendar();
    void loadCustomCalendarMonth();
  });
  document.getElementById('customDateToday')?.addEventListener('click', () => {
    customCalendarFocusDate = new Date();
    customCalendarFocusDate.setHours(12, 0, 0, 0);
    customCalendarMonth = new Date(customCalendarFocusDate.getFullYear(), customCalendarFocusDate.getMonth(), 1);
    applyCustomCalendarDate();
  });
  customDatePicker?.querySelectorAll('[data-calendar-close]').forEach((button) => {
    button.addEventListener('click', closeCustomDateCalendar);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && customDatePicker && !customDatePicker.hidden) closeCustomDateCalendar();
  });
  els.dateInput.addEventListener('change', (e) => {
    if (!e.target.value) return;
    const parts = e.target.value.split('-').map(Number);
    if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return;
    state.selectedDate = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0, 0);
    cards.clear();
    for (const league of SCORE_LEAGUES) {
      state.data[league] = { games: [], loaded: false, error: null };
    }
    renderList();
    renderFeaturedGame();
    paintDateBar();
    if (!document.body.classList.contains('boxing-active')) void refresh();
  });

  if (els.cbbScheduleSort) {
    els.cbbScheduleSort.addEventListener('change', () => applyCbbScheduleSort(els.cbbScheduleSort.value));
  }

  if (els.watchSourceSelect) {
    els.watchSourceSelect.addEventListener('change', () => {
      const selected = Number(els.watchSourceSelect.value);
      if (!Number.isInteger(selected)) return;
      const source = watchResolvedStreams[selected];
      if (els.watchSourceResolution) {
        const isPremium = !!(source && (source.premium === true || /premium/i.test((source.name || '') + ' ' + (source.description || ''))));
        els.watchSourceResolution.textContent = source?.resolution && source.resolution !== 'Unknown'
          ? source.resolution
          : (isPremium ? 'PREMIUM' : 'Unknown');
      }
      openWatchPlayerWindow();
    });
  }

  if (els.watchPlayBtn) {
    els.watchPlayBtn.addEventListener('click', () => openWatchPlayerWindow());
  }
  if (els.watchRefreshSourcesBtn) {
    els.watchRefreshSourcesBtn.addEventListener('click', async () => {
      const button = els.watchRefreshSourcesBtn;
      if (!state.activeGame || button.disabled) return;
      button.disabled = true;
      const originalLabel = button.textContent;
      button.textContent = 'REFRESHING…';
      try {
        await loadWatchLive(true);
      } finally {
        button.disabled = false;
        button.textContent = originalLabel || '↻ REFRESH LIST';
      }
    });
  }

  els.closeStatsBtn.addEventListener('click', closeStatsDrawer);
  els.refreshStatsBtn.addEventListener('click', () => {
    if (state.activeGame) loadAndRenderStats(state.activeGame, true);
  });
  if (els.closePlayerBtn) els.closePlayerBtn.addEventListener('click', closePlayerModal);

  buildSettingsDrawerUI();
  const multiViewBtn = document.getElementById('multiViewBtn');
  const multiViewOverlay = document.getElementById('multiViewInApp');
  const multiViewFrame = document.getElementById('multiViewInAppFrame');
  const closeMultiViewOverlay = () => {
    if (!multiViewOverlay) return;
    multiViewOverlay.hidden = true;
    if (multiViewFrame) multiViewFrame.src = 'about:blank';
    document.body.classList.remove('multiview-inapp-open');
  };
  function buildMultiViewChannelSnapshot() {
    const redZoneEntries = (Array.isArray(nflRedZoneState.entries) ? nflRedZoneState.entries : [])
      .filter((entry) => entry && entry.id && entry.catalogId);
    if (!redZoneEntries.length && (nflRedZoneState.loading || !nflRedZoneState.loadedAt)) {
      return [{
        id: 'channel:nfl-redzone',
        title: 'NFL RedZone',
        name: 'NFL RedZone',
        league: 'NFL',
        state: 'in',
        isStreamChannel: true,
        discovering: true,
        description: 'Searching your addon catalogs…',
        catalogCandidates: []
      }];
    }
    return redZoneEntries.map((entry) => {
        const candidates = [entry].concat(
          Array.isArray(entry.alternateEntries) ? entry.alternateEntries : []
        ).filter((candidate) => candidate && candidate.id && candidate.catalogId)
          .map((candidate) => ({
            id: String(candidate.id),
            catalogId: String(candidate.catalogId),
            catalogType: String(candidate.catalogType || 'sport'),
            catalogName: String(candidate.catalogName || 'Sports Streams')
          }));
        return {
          id: 'channel:nfl-redzone',
          title: 'NFL RedZone',
          name: 'NFL RedZone',
          league: 'NFL',
          state: 'in',
          isStreamChannel: true,
          description: 'Live whip-around coverage',
          catalogCandidates: candidates
        };
      })
      .slice(0, 1);
  }

  function publishMultiViewChannelSnapshot() {
    const channels = buildMultiViewChannelSnapshot();
    try {
      localStorage.setItem('scores-and-streams-multiview-channels-v1', JSON.stringify(channels));
    } catch (error) {
      console.warn('[multiview] Could not save live channel list:', error);
    }
    if (multiViewFrame && multiViewFrame.contentWindow) {
      multiViewFrame.contentWindow.postMessage({
        type: 'scores-multiview-set-channels',
        channels
      }, location.origin);
    }
    return channels;
  }

  const openMultiViewOverlay = () => {
    if (!multiViewOverlay || !multiViewFrame) return;
    const compactGames = allGamesCombined()
      .filter((game) => game && game.id && game.away && game.home &&
        ['NBA', 'NFL', 'CBB', 'CFB', 'MLB', 'SOCCER', 'UFC'].includes(String(game.league || '').toUpperCase()) &&
        !isGameActuallyFinished(game))
      .map((game) => ({
        id: String(game.id), league: String(game.league || '').toUpperCase(),
        date: game.date || game.startTime || game.startDate || null,
        state: String(game.state || '').toLowerCase(),
        name: game.name || game.eventName || '', eventName: game.eventName || '',
        statusName: game.statusName || '', shortDetail: game.shortDetail || '',
        away: {
          id: game.away.id || null, abbr: game.away.abbr || game.away.abbreviation || '',
          name: game.away.name || game.away.shortName || '',
          fullName: game.away.fullName || game.away.displayName || game.away.name || '',
          logo: game.away.logo || '',
          score: game.away.score ?? null, record: game.away.record || '',
          rank: game.away.rank ?? null, ranking: game.away.ranking ?? null,
          nationalRank: game.away.nationalRank ?? null, apRank: game.away.apRank ?? null, pollRank: game.away.pollRank ?? null,
          playoffSeed: game.away.playoffSeed ?? null, postseasonSeed: game.away.postseasonSeed ?? null,
          tournamentSeed: game.away.tournamentSeed ?? null, seed: game.away.seed ?? null,
        },
        home: {
          id: game.home.id || null, abbr: game.home.abbr || game.home.abbreviation || '',
          name: game.home.name || game.home.shortName || '',
          fullName: game.home.fullName || game.home.displayName || game.home.name || '',
          logo: game.home.logo || '',
          score: game.home.score ?? null, record: game.home.record || '',
          rank: game.home.rank ?? null, ranking: game.home.ranking ?? null,
          nationalRank: game.home.nationalRank ?? null, apRank: game.home.apRank ?? null, pollRank: game.home.pollRank ?? null,
          playoffSeed: game.home.playoffSeed ?? null, postseasonSeed: game.home.postseasonSeed ?? null,
          tournamentSeed: game.home.tournamentSeed ?? null, seed: game.home.seed ?? null,
        }
      }))
      .sort((a, b) => (a.state === 'in' ? 0 : 1) - (b.state === 'in' ? 0 : 1) ||
        String(a.date || '').localeCompare(String(b.date || '')))
      .slice(0, 240);
    try { localStorage.setItem('scores-and-streams-multiview-games-v1', JSON.stringify(compactGames)); }
    catch (error) { console.warn('[multiview] Could not save schedule snapshot:', error); }
    publishMultiViewChannelSnapshot();
    multiViewOverlay.hidden = false;
    document.body.classList.add('multiview-inapp-open');
    // Re-send the latest channel snapshot once the iframe has finished loading.
    // This covers the case where fast catalog discovery completes before the
    // MultiView page is ready to receive the postMessage.
    multiViewFrame.addEventListener('load', () => {
      publishMultiViewChannelSnapshot();
    }, { once: true });
    multiViewFrame.src = '/multiview.html?v=redzone-picker-20261108-2';

    // RedZone may not have been discovered yet if the user opened MultiView
    // from another sport. Discover it in the background and update the picker
    // once the addon catalog lookup completes.
    void loadNflRedZoneCatalog(false).then(() => {
      publishMultiViewChannelSnapshot();
    }).catch((error) => {
      console.warn('[multiview] Could not discover NFL RedZone:', error);
    });
  };
  if (multiViewBtn) multiViewBtn.addEventListener('click', openMultiViewOverlay);
  const closeMultiViewButton = document.getElementById('closeMultiViewInApp');
  if (closeMultiViewButton) closeMultiViewButton.addEventListener('click', closeMultiViewOverlay);
  window.addEventListener('message', (event) => {
    if (event.origin === location.origin && event.data && event.data.type === 'scores-multiview-close') {
      closeMultiViewOverlay();
    }
  });

  if (els.settingsBtn) els.settingsBtn.addEventListener('click', openSettingsDrawer);
  if (els.themeToggle) {
    els.themeToggle.addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme') || 'dark';
      updateSettings({ theme: current === 'dark' ? 'light' : 'dark' });
    });
  }
  if (els.closeSettingsBtn) els.closeSettingsBtn.addEventListener('click', closeSettingsDrawer);
  // These legacy settings controls are not present in the web page markup.
  // Keep the renderer compatible with both Electron and web layouts.
  if (els.setTheme) els.setTheme.addEventListener('change', (e) => updateSettings({ theme: e.target.value }));
  if (els.setRefresh) els.setRefresh.addEventListener('change', (e) => updateSettings({ refreshIntervalSec: Number(e.target.value) }));
  if (els.setDefaultTab) els.setDefaultTab.addEventListener('change', (e) => updateSettings({ defaultTab: e.target.value }));
  if (els.setPinFavs) els.setPinFavs.addEventListener('change', (e) => updateSettings({ pinFavoritesFirst: e.target.checked }));
  if (els.setShowRecords) els.setShowRecords.addEventListener('change', (e) => updateSettings({ showRecords: e.target.checked }));
  if (els.setShowLeaders) els.setShowLeaders.addEventListener('change', (e) => updateSettings({ showQuickLeaders: e.target.checked }));
  if (els.setCompact) els.setCompact.addEventListener('change', (e) => updateSettings({ compactCards: e.target.checked }));

  if (els.favTeamSearchInput) {
    els.favTeamSearchInput.addEventListener('input', () => renderTeamChips());
  }
  if (els.clearFavTeamSearch) {
    els.clearFavTeamSearch.addEventListener('click', () => {
      if (els.favTeamSearchInput) els.favTeamSearchInput.value = '';
      renderTeamChips();
      els.favTeamSearchInput?.focus();
    });
  }
  if (els.favLeagueFilters) {
    els.favLeagueFilters.addEventListener('click', (event) => {
      const button = event.target.closest('[data-fav-league]');
      if (!button) return;
      state.favLeagueFilter = button.dataset.favLeague;
      renderTeamChips();
    });
  }
  if (els.liveFilters) {
    els.liveFilters.addEventListener('click', (event) => {
      const levelButton = event.target.closest('[data-live-level]');
      const sportButton = event.target.closest('[data-live-sport]');
      if (levelButton) state.liveLevelFilter = levelButton.dataset.liveLevel;
      if (sportButton) state.liveSportFilter = sportButton.dataset.liveSport;
      updateLiveFilterCounts();
      renderList();
    });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clearTimeout(state.timer);
      state.timer = null;
      if (state.motorsports.refreshTimer) {
        window.clearInterval(state.motorsports.refreshTimer);
        state.motorsports.refreshTimer = null;
      }
      return;
    }

    // Refresh once on return, then let the adaptive scheduler take over.
    if (state.homeView === 'scores') {
      void refresh();
    } else if (state.homeView === 'motorsports') {
      void loadMotorsportsPage(true);
      startMotorsportsAutoRefresh();
    }
  });

  window.addEventListener('online', refresh);

/* ============================================================
   Glass Scores PBP Back Button Fix
   ============================================================ */
document.addEventListener(
  'click',
  (event) => {
    const backButton = event.target.closest('#closeStatsBtn');
    if (!backButton) return;
    event.preventDefault();
    event.stopPropagation();
    closeStatsDrawer();
  },
  true
);

  function enableOverlayWindowDragging() {
    if (document.getElementById('glass-overlay-drag-styles')) return;
    const style = document.createElement('style');
    style.id = 'glass-overlay-drag-styles';
    style.textContent = `
      .overlay-header,
      #statsHero,
      .stats-hero,
      .team-center-hero,
      .player-bio-card {
        -webkit-app-region: drag !important;
      }
      .overlay-header button,
      .overlay-header a,
      .overlay-header input,
      .overlay-header select,
      #closeStatsBtn,
      #refreshStatsBtn,
      #closePlayerBtn,
      #closeSettingsBtn,
      .back-btn,
      .icon-btn,
      .detail-tab,
      .stats-tab-btn,
      .mini-tab,
      .player-subtab-btn {
        -webkit-app-region: no-drag !important;
      }
      .stat-table tr, .pregame-season-row, .pbp-row {
        content-visibility: auto;
        contain-intrinsic-size: 0 44px;
      }
    `;
    document.head.appendChild(style);
  }

  function enableLiveQueueStyles() {
    if (document.getElementById('glass-live-queue-styles')) return;

    const style = document.createElement('style');
    style.id = 'glass-live-queue-styles';

    style.textContent = `
      /* ==========================================================
         Dynamic LIVE game queue
         ========================================================== */

      #list {
        position: relative;
      }

      #list .live-queue-heading,
      #list .finished-queue-heading {
        grid-column: 1 / -1;
        width: 100%;
        margin: 8px 0 4px;
        padding: 0 2px;
        font-size: 10px;
        font-weight: 800;
        letter-spacing: .12em;
        text-transform: uppercase;
        opacity: .72;
      }

      #list .finished-queue-heading {
        margin-top: 14px;
        opacity: .5;
      }

      #list .card[data-glass-live-card] {
        will-change: transform;
      }

      #list .live-game-card {
        transition:
          opacity .22s ease,
          filter .22s ease;
      }

      #list .finished-game-card {
        opacity: .86;
      }

      @media (prefers-reduced-motion: reduce) {
        #list .card[data-glass-live-card] {
          animation: none !important;
          transition: none !important;
        }
      }
    `;

    document.head.appendChild(style);
  }
  async function init() {
    enableOverlayWindowDragging();
    enableLiveQueueStyles();
    try {
      const media = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)');
      if (media && typeof media.addEventListener === 'function') {
        media.addEventListener('change', () => {
          if (state.settings.theme === 'system') applyVisualSettings();
        });
      }
      window.addEventListener('glass-theme-sync', (ev) => {
        const nextPref = ev && ev.detail && ev.detail.preference;
        if (['dark', 'light', 'system'].includes(nextPref) && state.settings.theme !== nextPref) {
          state.settings.theme = nextPref;
          if (els.setTheme) els.setTheme.value = nextPref;
          applyVisualSettings();
        }
      });
    } catch (_) {}
    try {
      const s = await window.widget.getState();
      state.pinned = false;
      if (s.settings) state.settings = Object.assign({}, state.settings, s.settings);
      if (window.glassOptions && ['dark', 'light', 'system'].includes(window.glassOptions.theme)) {
        state.settings.theme = window.glassOptions.theme;
      }
    } catch (_) {}

    document.body.classList.remove('game-detail-open');
    state.activeGame = null;
    state.activeStatsTeam = null;
    state.detailView = 'box';
    const configuredDefaultTab = String(state.settings.defaultTab || 'LIVE').toUpperCase();
    state.tab = TABS.includes(configuredDefaultTab) ? configuredDefaultTab : 'LIVE';
    state.settings.defaultTab = state.tab;
    state.selectedDate = localTodayDate();

    for (const panel of [els.statsDrawer, els.settingsDrawer, els.playerModal]) {
      if (panel) {
        panel.hidden = true;
        panel.setAttribute('aria-hidden', 'true');
      }
    }
    if (els.searchResults) els.searchResults.hidden = true;
    if (els.list) els.list.scrollTop = 0;

    applyVisualSettings();
    populateLeagueSelects();
    renderViewControls();
    paintDateBar();
    paintTabs();
    try { paintFullscreen(await window.widget.getFullscreenState()); } catch (_) {}
    renderList();
    renderFeaturedGame();
    renderRightRail();
    if (state.settings.favorites.length) loadFavoriteNextGames();
    // Existing installs that already have favorites should not be interrupted
    // by the new first-run flow. New installs (or users with no picks yet) see it.
    if (state.settings.favoriteSetupComplete !== true && !isFavoriteSetupEmpty()) {
      state.settings.favoriteSetupComplete = true;
      void window.widget.saveSettings({ favoriteSetupComplete: true });
    }
    renderFavoriteLeaguePills();
    const sportsCinemaActive = Boolean(document.getElementById('sportsCinema')) || /^#sports\b/i.test(window.location.hash || '');
    if (state.settings.favoriteSetupComplete !== true && !sportsCinemaActive) openFavoriteOnboarding();
    refresh();
    // Warm shared server schedules without delaying the first visible scoreboard.
    const warmLeagues = state.tab === 'FAV'
      ? [...new Set((state.settings.favorites || []).map((value) => String(value).split(':')[0].toUpperCase()).filter((league) => SCORE_LEAGUES.includes(league)))]
      : state.tab === 'LIVE' ? getHomeFavoriteLeagues()
      : SCORE_LEAGUES.includes(state.tab) ? [state.tab] : SCORE_LEAGUES.slice();
    if (typeof window.widget.warmScoreboardRange === 'function') {
      window.widget.warmScoreboardRange(warmLeagues, state.soccerCompetition, 2, 14)
        .catch((error) => console.warn('Background schedule warm-up failed:', error));
    }
  }

  window.__openStatsDrawer = openStatsDrawer;
  window.__closeStatsDrawer = closeStatsDrawer;
  init();
})();


