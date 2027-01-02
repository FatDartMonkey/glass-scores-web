'use strict';

// Pure discovery, genre, franchise, sorting, filtering, and similarity helpers
// for Movies & Shows. Shared by public/movies.js and Node unit tests.
(function () {
  const MOVIE_GENRES = [
    'Action', 'Adventure', 'Animation', 'Biography', 'Comedy', 'Crime',
    'Documentary', 'Drama', 'Family', 'Fantasy', 'History', 'Horror',
    'Mystery', 'Romance', 'Sci-Fi', 'Sport', 'Thriller', 'War', 'Western'
  ];

  const SERIES_EXTRA_GENRES = ['Reality-TV', 'Talk-Show', 'Game-Show'];

  function getGenres(typeFilter = 'all') {
    if (typeFilter === 'series') return [...MOVIE_GENRES, ...SERIES_EXTRA_GENRES];
    return [...MOVIE_GENRES];
  }

  const RECENT_YEARS = ['2026', '2025', '2024', '2023', '2022', '2021', '2020', '2019', '2018', '2017', '2016', '2015', '2010', '2000', '1990'];

  const DECADES = [
    { id: 'all', label: 'All eras' },
    { id: '2020s', label: '2020s' },
    { id: '2010s', label: '2010s' },
    { id: '2000s', label: '2000s' },
    { id: '1990s', label: '1990s' },
    { id: '1980s', label: '1980s' },
    { id: 'classic', label: 'Pre-1980' }
  ];

  const SORT_OPTIONS = [
    { id: 'popular', label: 'Most popular' },
    { id: 'newest', label: 'Newest first' },
    { id: 'oldest', label: 'Oldest first' },
    { id: 'rating', label: 'Highest rated' },
    { id: 'title', label: 'Title A–Z' },
    { id: 'runtime', label: 'Shortest runtime' }
  ];

  const FEED_OPTIONS = [
    { id: 'top', label: 'Popular' },
    { id: 'imdbRating', label: 'Top rated' },
    { id: 'year:2026', label: 'New in 2026' },
    { id: 'year:2025', label: '2025' }
  ];

  // Curated canonical IMDb IDs verified directly against Cinemeta metadata.
  // Entries default to 'movie'; prefix with 'series:' for TV series.
  const FRANCHISES = [
    {
      id: 'star-wars',
      name: 'Star Wars',
      tagline: 'A galaxy far, far away',
      type: 'all',
      tint: '#23324a',
      entries: [
        'tt0076759', 'tt0080684', 'tt0086190',
        'tt0120915', 'tt0121765', 'tt0121766',
        'tt1185834', 'series:tt0458290', 'series:tt2930604',
        'tt2488496', 'tt3748528', 'tt2527336', 'tt3778644', 'tt2527338',
        'series:tt8111088', 'series:tt12708542', 'series:tt13668894', 'series:tt8466564',
        'series:tt9253284', 'series:tt13622776', 'series:tt12262202', 'series:tt20600980',
        'tt30825738'
      ]
    },
    {
      id: 'marvel',
      name: 'Marvel / Avengers',
      tagline: 'Infinity & Multiverse sagas',
      type: 'all',
      tint: '#4b2528',
      entries: [
        'tt0371746', 'tt0800080', 'tt1228705', 'tt0800369', 'tt0458339', 'tt0848228',
        'tt1300854', 'tt1981115', 'tt1843866', 'tt2015381', 'tt2395427', 'tt0478970',
        'tt3498820', 'tt1211837', 'tt3896198', 'tt3501632', 'tt1825683', 'tt4154756',
        'tt5095030', 'tt4154664', 'tt4154796',
        'series:tt9140560', 'series:tt9208876', 'series:tt9140554', 'tt3480822', 'tt9376612',
        'tt9032400', 'series:tt10160804', 'series:tt10234724', 'tt9419884', 'tt10648342',
        'tt9114286', 'tt10954600', 'tt6791350', 'tt10676048',
        'tt2250912', 'tt6320628', 'tt10872600', 'tt6263850',
        'tt14513804', 'series:tt18923754', 'tt20969586', 'tt10676052'
      ]
    },
    {
      id: 'spider-man',
      name: 'Spider-Man',
      tagline: 'Live-action & Spider-Verse',
      type: 'all',
      tint: '#4c222d',
      entries: [
        'series:tt0112175', 'tt0145487', 'tt0316654', 'tt0413300',
        'series:tt0976192', 'tt0948470', 'tt1872181', 'tt2250912',
        'tt4633694', 'tt6320628', 'tt10872600', 'tt9362722',
        'series:tt16027074', 'tt22084616'
      ]
    },
    {
      id: 'batman',
      name: 'Batman',
      tagline: 'Gotham City chronicles',
      type: 'all',
      tint: '#262b38',
      entries: [
        'tt0060153', 'tt0096895', 'tt0103776', 'series:tt0103359', 'tt0106364',
        'tt0112462', 'tt0118688', 'series:tt0147746',
        'tt0372784', 'tt0468569', 'tt1345836',
        'tt4116284', 'tt1877830', 'series:tt15435876', 'tt19850008'
      ]
    },
    {
      id: 'harry-potter',
      name: 'Harry Potter',
      tagline: 'Wizarding World saga',
      type: 'movie',
      tint: '#3d3020',
      entries: [
        'tt0241527', 'tt0295297', 'tt0304141', 'tt0330373',
        'tt0373889', 'tt0417741', 'tt0926084', 'tt1201607',
        'tt3183660', 'tt4123430', 'tt4123432'
      ]
    },
    {
      id: 'lotr',
      name: 'Lord of the Rings',
      tagline: 'Middle-earth adventures',
      type: 'all',
      tint: '#2a3a2d',
      entries: [
        'tt0120737', 'tt0167261', 'tt0167260',
        'tt0903624', 'tt1170358', 'tt2310332',
        'series:tt7631058', 'tt14824600', 'tt32328070'
      ]
    },
    {
      id: 'john-wick',
      name: 'John Wick',
      tagline: 'High Table action saga',
      type: 'all',
      tint: '#2f293b',
      entries: [
        'tt2911666', 'tt4425200', 'tt6146586',
        'series:tt6486762', 'tt10366206', 'tt7181546'
      ]
    },
    {
      id: 'dune',
      name: 'Dune',
      tagline: 'Arrakis sci-fi epic',
      type: 'all',
      tint: '#4a3520',
      entries: [
        'tt0087182', 'series:tt0142032', 'series:tt0287839',
        'tt1160419', 'tt15239678', 'series:tt10466872', 'tt31378509'
      ]
    },
    {
      id: 'mission-impossible',
      name: 'Mission: Impossible',
      tagline: 'IMF espionage thrillers',
      type: 'movie',
      tint: '#273444',
      entries: [
        'tt0117060', 'tt0120755', 'tt0317919', 'tt1229238',
        'tt2381249', 'tt4912910', 'tt9603212', 'tt9603208'
      ]
    },
    {
      id: 'fast-furious',
      name: 'Fast & Furious',
      tagline: 'Street racing & heists',
      type: 'movie',
      tint: '#3f2e22',
      entries: [
        'tt0232500', 'tt0322259', 'tt0463985', 'tt1013752',
        'tt1596343', 'tt1905041', 'tt2820852', 'tt4630562',
        'tt6806448', 'tt5433138', 'tt5433140'
      ]
    },
    {
      id: 'jurassic',
      name: 'Jurassic',
      tagline: 'Dinosaurs unleashed',
      type: 'all',
      tint: '#233b2e',
      entries: [
        'tt0107290', 'tt0119567', 'tt0163025',
        'tt0369610', 'tt4881806', 'series:tt10436228',
        'tt8041270', 'series:tt29899148', 'tt31036941'
      ]
    },
    {
      id: 'james-bond',
      name: 'James Bond',
      tagline: '007 spy classics',
      type: 'movie',
      tint: '#2c313c',
      entries: [
        'tt0055928', 'tt0057076', 'tt0058150', 'tt0059800', 'tt0062512',
        'tt0064757', 'tt0066995', 'tt0070328', 'tt0071807', 'tt0076752',
        'tt0079574', 'tt0082398', 'tt0086034', 'tt0090264', 'tt0093428',
        'tt0097742', 'tt0113189', 'tt0120347', 'tt0143145', 'tt0246460',
        'tt0381061', 'tt0830515', 'tt1074638', 'tt2379713', 'tt2382320'
      ]
    },
    {
      id: 'matrix',
      name: 'The Matrix',
      tagline: 'Enter the simulation',
      type: 'movie',
      tint: '#1f362b',
      entries: ['tt0133093', 'tt0234215', 'tt0242653', 'tt0328832', 'tt10838180']
    },
    {
      id: 'x-men',
      name: 'X-Men',
      tagline: 'Mutants & Wolverine',
      type: 'all',
      tint: '#333447',
      entries: [
        'series:tt0103584', 'tt0120903', 'tt0290334', 'tt0376994', 'tt0458525',
        'tt1270798', 'tt1430132', 'tt1877832', 'tt1431045', 'tt3385516',
        'tt3315342', 'tt5463162', 'tt6565702', 'tt4682266',
        'series:tt16026746', 'tt6263850'
      ]
    },
    {
      id: 'pirates',
      name: 'Pirates of the Caribbean',
      tagline: 'High-seas fantasy',
      type: 'movie',
      tint: '#253940',
      entries: ['tt0325980', 'tt0383574', 'tt0449088', 'tt1298650', 'tt1790809']
    },
    {
      id: 'indiana-jones',
      name: 'Indiana Jones',
      tagline: 'Classic globe-trotting adventure',
      type: 'movie',
      tint: '#423322',
      entries: ['tt0082971', 'tt0087469', 'tt0097576', 'tt0367882', 'tt1462764']
    },
    {
      id: 'alien',
      name: 'Alien',
      tagline: 'Sci-fi survival horror',
      type: 'movie',
      tint: '#1f2e2d',
      entries: ['tt0078748', 'tt0090605', 'tt0103644', 'tt0118583', 'tt1446714', 'tt2316204', 'tt18412256']
    },
    {
      id: 'planet-apes',
      name: 'Planet of the Apes',
      tagline: 'Rise, dawn & kingdom',
      type: 'movie',
      tint: '#2f3829',
      entries: [
        'tt0063442', 'tt0065462', 'tt0067065', 'tt0068408', 'tt0069768',
        'tt0133152', 'tt1318514', 'tt2103281', 'tt3450958', 'tt11389872'
      ]
    },
    {
      id: 'hunger-games',
      name: 'The Hunger Games',
      tagline: 'Panem rebellion saga',
      type: 'movie',
      tint: '#442b23',
      entries: ['tt1392170', 'tt1951264', 'tt1951265', 'tt1951266', 'tt10545296', 'tt32558705']
    },
    {
      id: 'rocky',
      name: 'Rocky & Creed',
      tagline: 'Championship boxing drama',
      type: 'movie',
      tint: '#3c2b2b',
      entries: [
        'tt0075148', 'tt0079817', 'tt0084602', 'tt0089927', 'tt0100507',
        'tt0479143', 'tt3076658', 'tt6343314', 'tt11145118'
      ]
    },
    {
      id: 'godfather',
      name: 'The Godfather',
      tagline: 'Corleone crime trilogy',
      type: 'movie',
      tint: '#302424',
      entries: ['tt0068646', 'tt0071562', 'tt0099674']
    },
    {
      id: 'toy-story',
      name: 'Toy Story',
      tagline: 'Pixar classic adventures',
      type: 'movie',
      tint: '#273a52',
      entries: ['tt0114709', 'tt0120363', 'tt0435761', 'tt1979376', 'tt10298810', 'tt29355505']
    },
    {
      id: 'shrek',
      name: 'Shrek',
      tagline: 'Far Far Away comedy',
      type: 'movie',
      tint: '#2d3f26',
      entries: ['tt0126029', 'tt0298148', 'tt0413267', 'tt0892791', 'tt0448694', 'tt3915174', 'tt6113186']
    },
    {
      id: 'mad-max',
      name: 'Mad Max',
      tagline: 'Wasteland road epics',
      type: 'movie',
      tint: '#4c2e1f',
      entries: ['tt0079501', 'tt0082694', 'tt0089530', 'tt1392190', 'tt12037194']
    },
    {
      id: 'blade-runner',
      name: 'Blade Runner',
      tagline: 'Neo-noir cyberpunk',
      type: 'all',
      tint: '#253145',
      entries: ['tt0083658', 'tt1856101', 'series:tt9359796', 'series:tt18224594']
    },
    {
      id: 'back-to-future',
      name: 'Back to the Future',
      tagline: 'Time-travel trilogy',
      type: 'movie',
      tint: '#25354c',
      entries: ['tt0088763', 'tt0096874', 'tt0099088']
    },
    {
      id: 'scream',
      name: 'Scream',
      tagline: 'Meta slasher mystery',
      type: 'movie',
      tint: '#382531',
      entries: ['tt0117571', 'tt0120082', 'tt0134084', 'tt1262416', 'tt11245972', 'tt17663992', 'tt27047903']
    },
    {
      id: 'conjuring',
      name: 'The Conjuring',
      tagline: 'Paranormal universe',
      type: 'movie',
      tint: '#2e2629',
      entries: [
        'tt1457767', 'tt3322940', 'tt3065204', 'tt5140878', 'tt5814060',
        'tt4913966', 'tt8350360', 'tt7069210', 'tt10160976', 'tt22898462'
      ]
    },
    {
      id: 'bourne',
      name: 'Jason Bourne',
      tagline: 'Covert espionage thrillers',
      type: 'movie',
      tint: '#24313d',
      entries: ['tt0258463', 'tt0372183', 'tt0440963', 'tt1194173', 'tt4196776']
    },
    {
      id: 'transformers',
      name: 'Transformers',
      tagline: 'Autobots vs Decepticons',
      type: 'movie',
      tint: '#2b3248',
      entries: [
        'tt0092106', 'tt0418279', 'tt1055369', 'tt1399103', 'tt2109248',
        'tt3371366', 'tt4701182', 'tt5090568', 'tt8864596'
      ]
    },
    {
      id: 'studio-ghibli',
      name: 'Studio Ghibli',
      tagline: 'Hand-drawn animated classics',
      type: 'movie',
      tint: '#263a35',
      entries: [
        'tt0087544', 'tt0092067', 'tt0096283', 'tt0095327', 'tt0097814',
        'tt0104652', 'tt0119698', 'tt0245429', 'tt0347149', 'tt0876563',
        'tt1568921', 'tt2013293', 'tt6587046'
      ]
    },
    {
      id: 'pixar',
      name: 'Pixar Classics',
      tagline: 'Iconic animated features',
      type: 'movie',
      tint: '#26364d',
      entries: [
        'tt0114709', 'tt0120623', 'tt0198781', 'tt0266543', 'tt0317705',
        'tt0317219', 'tt0382932', 'tt0910970', 'tt1049413', 'tt2096673',
        'tt2380307', 'tt2948372', 'tt12801262', 'tt15789038', 'tt22022452'
      ]
    },
    {
      id: 'dc-universe',
      name: 'DC Universe',
      tagline: 'Superman, Wonder Woman & more',
      type: 'all',
      tint: '#25314a',
      entries: [
        'tt0770828', 'tt2975590', 'tt0451279', 'tt1477834', 'tt0448115',
        'tt7126948', 'tt12361974', 'tt6334354', 'series:tt13146488', 'tt6443346',
        'tt0439572', 'tt10151854', 'tt9362930', 'tt9663764', 'tt5950044'
      ]
    },
    {
      id: 'terminator',
      name: 'Terminator',
      tagline: 'Rise of the machines',
      type: 'movie',
      tint: '#2b2c36',
      entries: ['tt0088247', 'tt0103064', 'tt0181852', 'tt0438488', 'tt1340138', 'tt6450804']
    },
    {
      id: 'predator',
      name: 'Predator',
      tagline: 'The ultimate hunt',
      type: 'movie',
      tint: '#263327',
      entries: ['tt0093773', 'tt0100403', 'tt1424381', 'tt3829266', 'tt11866324', 'tt31227572']
    },
    {
      id: 'avatar',
      name: 'Avatar',
      tagline: 'Journey to Pandora',
      type: 'movie',
      tint: '#1e3a46',
      entries: ['tt0499549', 'tt1630029', 'tt1757678']
    },
    {
      id: 'die-hard',
      name: 'Die Hard',
      tagline: 'John McClane action saga',
      type: 'movie',
      tint: '#3c2c27',
      entries: ['tt0095016', 'tt0099423', 'tt0112864', 'tt0337978', 'tt1606378']
    },
    {
      id: 'men-in-black',
      name: 'Men in Black',
      tagline: 'Protecting Earth from scum',
      type: 'movie',
      tint: '#252936',
      entries: ['tt0119654', 'tt0120912', 'tt1409024', 'tt2283336']
    },
    {
      id: 'rambo',
      name: 'Rambo',
      tagline: 'First Blood action classics',
      type: 'movie',
      tint: '#362e23',
      entries: ['tt0083944', 'tt0089880', 'tt0095956', 'tt0462499', 'tt1206885']
    },
    {
      id: 'monsterverse',
      name: 'Godzilla & Kong',
      tagline: 'Titans collide',
      type: 'all',
      tint: '#27343e',
      entries: ['tt0831387', 'tt3731562', 'tt3741700', 'tt5034838', 'series:tt17220216', 'tt14539740']
    },
    {
      id: 'halloween',
      name: 'Halloween',
      tagline: 'Haddonfield slasher saga',
      type: 'movie',
      tint: '#3d2820',
      entries: [
        'tt0077651', 'tt0082495', 'tt0085636', 'tt0095271', 'tt0097474', 'tt0113253',
        'tt0120694', 'tt0220506', 'tt0373883', 'tt1311067',
        'tt1502407', 'tt10665338', 'tt10665342'
      ]
    },
    {
      id: 'evil-dead',
      name: 'Evil Dead',
      tagline: 'Groovy cult horror',
      type: 'all',
      tint: '#3c2121',
      entries: ['tt0083907', 'tt0092991', 'tt0106308', 'tt1288558', 'series:tt4189022', 'tt13345606']
    }
  ];

  function parseFranchiseEntry(entry) {
    const raw = String(entry || '').trim();
    if (raw.startsWith('series:')) return { type: 'series', id: raw.slice(7) };
    if (raw.startsWith('movie:')) return { type: 'movie', id: raw.slice(6) };
    return { type: 'movie', id: raw };
  }

  function franchiseEntries(franchise, typeFilter = 'all') {
    if (!franchise || !Array.isArray(franchise.entries)) return [];
    return franchise.entries
      .map(parseFranchiseEntry)
      .filter(e => /^tt\d{5,12}$/.test(e.id) && (typeFilter === 'all' || e.type === typeFilter));
  }

  const franchiseIdSets = new Map(
    FRANCHISES.map(f => [f.id, new Set(franchiseEntries(f).map(e => e.id))])
  );

  function getFranchiseIdSet(franchise) {
    if (!franchise) return null;
    if (franchiseIdSets.has(franchise.id)) return franchiseIdSets.get(franchise.id);
    if (Array.isArray(franchise.entries) && franchise.entries.length) {
      return new Set(franchiseEntries(franchise).map(e => e.id));
    }
    return null;
  }

  function franchiseProgress(franchise, watchedMovies = {}, episodeState = {}) {
    const entries = franchiseEntries(franchise);
    const total = entries.length;
    if (!total) return { watched: 0, total: 0, percent: 0 };
    let watched = 0;
    for (const entry of entries) {
      if (entry.type === 'series') {
        const st = episodeState && episodeState[entry.id];
        if (st && st.watched && Object.keys(st.watched).length > 0) watched++;
      } else if (watchedMovies && watchedMovies[entry.id]) {
        watched++;
      }
    }
    return { watched, total, percent: Math.round((watched / total) * 100) };
  }

  function parseYear(yearStr) {
    const m = String(yearStr || '').match(/\b(19\d{2}|20\d{2})\b/);
    return m ? Number(m[1]) : 0;
  }

  function parseRating(ratingStr) {
    const s = String(ratingStr || '').trim();
    if (!s || s === 'N/A') return 0;
    const n = parseFloat(s);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  function parseRuntimeMinutes(runtimeStr) {
    const s = String(runtimeStr || '').trim().toLowerCase();
    if (!s) return 0;
    let total = 0;
    const h = s.match(/(\d+)\s*h/);
    const m = s.match(/(\d+)\s*m(?:in)?/);
    if (h) total += Number(h[1]) * 60;
    if (m) total += Number(m[1]);
    if (!total) {
      const bare = s.match(/^(\d+)$/);
      if (bare) total = Number(bare[1]);
    }
    return total;
  }

  function effectiveRating(item, rtLookup) {
    if (rtLookup && item?.id) {
      const rt = typeof rtLookup.get === 'function' ? rtLookup.get(item.id) : rtLookup[item.id];
      if (rt && Number.isInteger(rt.rt)) return rt.rt / 10;
    }
    return parseRating(item?.rating);
  }

  function matchesDecade(year, decade) {
    if (!decade || decade === 'all') return true;
    if (!year) return false;
    if (decade === '2020s') return year >= 2020 && year <= 2029;
    if (decade === '2010s') return year >= 2010 && year <= 2019;
    if (decade === '2000s') return year >= 2000 && year <= 2009;
    if (decade === '1990s') return year >= 1990 && year <= 1999;
    if (decade === '1980s') return year >= 1980 && year <= 1989;
    if (decade === 'classic') return year < 1980;
    if (/^\d{4}$/.test(decade)) return year === Number(decade);
    return true;
  }

  function dedupeItems(items) {
    const seen = new Set();
    const out = [];
    for (const item of Array.isArray(items) ? items : []) {
      if (!item || !item.id || seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
    }
    return out;
  }

  function filterFranchiseResults(items, franchise) {
    if (!franchise) return dedupeItems(items);
    const idSet = getFranchiseIdSet(franchise);
    if (!idSet) return [];
    return dedupeItems(items).filter(item => {
      if (!idSet.has(item.id)) return false;
      if (franchise.type && franchise.type !== 'all' && item.type !== franchise.type) return false;
      return true;
    });
  }

  function findFranchiseForItem(item) {
    if (!item?.id) return null;
    for (const f of FRANCHISES) {
      if (f.type && f.type !== 'all' && item.type !== f.type) continue;
      const idSet = franchiseIdSets.get(f.id);
      if (idSet && idSet.has(item.id)) return f;
    }
    return null;
  }

  const FRANCHISE_ALIASES = {
    'star-wars': ['star wars', 'skywalker', 'mandalorian'],
    'marvel': ['marvel', 'mcu', 'avengers', 'marvel cinematic universe'],
    'spider-man': ['spider man', 'spiderman', 'spider verse', 'spiderverse'],
    'batman': ['batman', 'dark knight', 'the dark knight', 'gotham'],
    'harry-potter': ['harry potter', 'wizarding world', 'fantastic beasts', 'hogwarts'],
    'lotr': ['lord of the rings', 'the lord of the rings', 'lotr', 'hobbit', 'the hobbit', 'middle earth'],
    'john-wick': ['john wick', 'ballerina'],
    'dune': ['dune'],
    'mission-impossible': ['mission impossible', 'mi'],
    'fast-furious': ['fast and furious', 'fast furious', 'the fast and the furious', 'hobbs and shaw', 'tokyo drift'],
    'jurassic': ['jurassic', 'jurassic park', 'jurassic world'],
    'james-bond': ['james bond', '007', 'bond'],
    'matrix': ['matrix', 'the matrix'],
    'x-men': ['x men', 'xmen', 'wolverine', 'deadpool'],
    'pirates': ['pirates of the caribbean', 'pirates'],
    'indiana-jones': ['indiana jones', 'indy'],
    'alien': ['alien', 'aliens'],
    'planet-apes': ['planet of the apes'],
    'hunger-games': ['hunger games', 'the hunger games'],
    'rocky': ['rocky', 'creed'],
    'godfather': ['godfather', 'the godfather'],
    'toy-story': ['toy story'],
    'shrek': ['shrek', 'puss in boots'],
    'mad-max': ['mad max', 'furiosa'],
    'blade-runner': ['blade runner'],
    'back-to-future': ['back to the future', 'bttf'],
    'scream': ['scream'],
    'conjuring': ['conjuring', 'the conjuring', 'annabelle', 'the nun'],
    'bourne': ['bourne', 'jason bourne'],
    'transformers': ['transformers'],
    'studio-ghibli': ['studio ghibli', 'ghibli', 'miyazaki'],
    'pixar': ['pixar', 'pixar classics'],
    'dc-universe': ['dc', 'dcu', 'dceu', 'dc universe', 'justice league'],
    'terminator': ['terminator', 'the terminator'],
    'predator': ['predator'],
    'avatar': ['avatar'],
    'die-hard': ['die hard'],
    'men-in-black': ['men in black', 'mib'],
    'rambo': ['rambo', 'first blood'],
    'monsterverse': ['monsterverse', 'godzilla', 'kong', 'godzilla and kong'],
    'halloween': ['halloween', 'michael myers'],
    'evil-dead': ['evil dead', 'army of darkness']
  };

  function normalizeFranchiseQuery(value) {
    return String(value || '')
      .toLowerCase()
      .replace(/&/g, ' and ')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function findMatchingFranchises(query) {
    const q = normalizeFranchiseQuery(query);
    if (!q || q.length < 2) return [];
    const scored = [];
    for (const f of FRANCHISES) {
      const candidates = [
        normalizeFranchiseQuery(f.name),
        normalizeFranchiseQuery(f.id),
        ...(FRANCHISE_ALIASES[f.id] || []).map(normalizeFranchiseQuery)
      ].filter(Boolean);
      let best = 0;
      for (const c of candidates) {
        if (c === q) {
          best = Math.max(best, 100);
        } else if (q.length >= 3 && c.startsWith(q)) {
          best = Math.max(best, 80);
        } else if (q.length >= 4 && c.includes(q)) {
          best = Math.max(best, 60);
        } else if (q.length >= 4 && c.length >= 4 && q.startsWith(c + ' ')) {
          best = Math.max(best, 55);
        }
      }
      if (best > 0) scored.push({ franchise: f, score: best });
    }
    scored.sort((a, b) => b.score - a.score || b.franchise.entries.length - a.franchise.entries.length);
    return scored.map(x => x.franchise);
  }

  function filterItems(items, opts = {}) {
    const type = opts.type || 'all';
    const genre = opts.genre && opts.genre !== 'all' ? String(opts.genre).toLowerCase() : '';
    const minRating = Number(opts.minRating) || 0;
    const decade = opts.decade || 'all';
    const query = String(opts.query || '').trim().toLowerCase();
    const rtLookup = opts.rtLookup || null;
    const excludeSet = opts.excludeIds instanceof Set ? opts.excludeIds : null;

    return dedupeItems(items).filter(item => {
      if (excludeSet && excludeSet.has(item.id)) return false;
      if (type !== 'all' && (item.type || 'movie') !== type) return false;
      if (genre) {
        const genres = Array.isArray(item.genres) ? item.genres : [];
        if (!genres.some(g => String(g || '').toLowerCase() === genre)) return false;
      }
      if (decade !== 'all' && !matchesDecade(parseYear(item.year), decade)) return false;
      if (minRating > 0 && effectiveRating(item, rtLookup) < minRating) return false;
      if (query) {
        const hay = [item.name, item.year, ...(item.genres || [])].join(' ').toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }

  function sortItems(items, mode = 'popular', rtLookup = null) {
    const list = dedupeItems(items);
    if (mode === 'popular') return list;
    const copy = [...list];
    if (mode === 'newest') {
      copy.sort((a, b) => (parseYear(b.year) - parseYear(a.year)) || (effectiveRating(b, rtLookup) - effectiveRating(a, rtLookup)));
    } else if (mode === 'oldest') {
      copy.sort((a, b) => {
        const ay = parseYear(a.year) || 9999;
        const by = parseYear(b.year) || 9999;
        return (ay - by) || String(a.name || '').localeCompare(String(b.name || ''));
      });
    } else if (mode === 'rating') {
      copy.sort((a, b) => (effectiveRating(b, rtLookup) - effectiveRating(a, rtLookup)) || (parseYear(b.year) - parseYear(a.year)));
    } else if (mode === 'title') {
      copy.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
    } else if (mode === 'runtime') {
      copy.sort((a, b) => {
        const ar = parseRuntimeMinutes(a.runtime) || 9999;
        const br = parseRuntimeMinutes(b.runtime) || 9999;
        return (ar - br) || (effectiveRating(b, rtLookup) - effectiveRating(a, rtLookup));
      });
    }
    return copy;
  }

  function computeSimilar(target, pool, limit = 10) {
    if (!target || !target.id) return [];
    const targetGenres = new Set((target.genres || []).map(g => String(g || '').toLowerCase()));
    const targetYear = parseYear(target.year);
    const scored = [];
    for (const item of dedupeItems(pool)) {
      if (item.id === target.id) continue;
      let score = 0;
      const itemGenres = (item.genres || []).map(g => String(g || '').toLowerCase());
      let overlap = 0;
      for (const g of itemGenres) {
        if (targetGenres.has(g)) overlap++;
      }
      if (!overlap && targetGenres.size > 0) continue;
      score += overlap * 3;
      if ((item.type || 'movie') === (target.type || 'movie')) score += 2;
      const y = parseYear(item.year);
      if (targetYear && y) {
        const diff = Math.abs(targetYear - y);
        if (diff <= 5) score += 2;
        else if (diff <= 15) score += 1;
      }
      const r = parseRating(item.rating);
      if (r >= 7.5) score += 1.5;
      else if (r >= 6.5) score += 0.75;
      scored.push({ item, score });
    }
    scored.sort((a, b) => b.score - a.score || parseRating(b.item.rating) - parseRating(a.item.rating));
    return scored.slice(0, limit).map(s => s.item);
  }

  function pickSurprise(pool, opts = {}) {
    const excludeIds = opts.excludeIds instanceof Set ? opts.excludeIds : new Set();
    const minRating = Number(opts.minRating) || 0;
    const rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
    const clean = dedupeItems(pool);
    if (!clean.length) return null;
    const preferred = clean.filter(item => !excludeIds.has(item.id) && (minRating <= 0 || parseRating(item.rating) >= minRating));
    const fallback = clean.filter(item => !excludeIds.has(item.id));
    const bucket = preferred.length ? preferred : (fallback.length ? fallback : clean);
    const idx = Math.floor(Math.max(0, Math.min(0.999999, rng())) * bucket.length);
    return bucket[idx] || null;
  }

  function buildDiscoverHash(state = {}) {
    const params = new URLSearchParams();
    if (state.mode && state.mode !== 'genre') params.set('mode', state.mode);
    if (state.mode === 'franchise' && state.franchise) params.set('franchise', state.franchise);
    else if (state.mode === 'year' && state.year) params.set('year', state.year);
    else if (state.genre && state.genre !== 'All') params.set('genre', state.genre);
    if (state.feed && state.feed !== 'top' && state.mode !== 'franchise' && state.mode !== 'year') params.set('feed', state.feed);
    if (state.sort && state.sort !== 'popular') params.set('sort', state.sort);
    if (state.minRating && Number(state.minRating) > 0) params.set('minRating', String(state.minRating));
    if (state.decade && state.decade !== 'all' && state.mode !== 'year') params.set('decade', state.decade);
    const qs = params.toString();
    return '#discover' + (qs ? '?' + qs : '');
  }

  function parseDiscoverHash(hash) {
    const raw = String(hash || '');
    const qIndex = raw.indexOf('?');
    const params = new URLSearchParams(qIndex >= 0 ? raw.slice(qIndex + 1) : '');
    const modeRaw = params.get('mode') || (params.get('franchise') ? 'franchise' : params.get('year') ? 'year' : 'genre');
    const mode = ['genre', 'franchise', 'year'].includes(modeRaw) ? modeRaw : 'genre';
    return {
      mode,
      genre: params.get('genre') || 'All',
      franchise: params.get('franchise') || FRANCHISES[0].id,
      year: params.get('year') || '2026',
      feed: params.get('feed') || 'top',
      sort: params.get('sort') || (mode === 'franchise' ? 'oldest' : 'popular'),
      minRating: Number(params.get('minRating')) || 0,
      decade: params.get('decade') || 'all'
    };
  }

  const api = {
    MOVIE_GENRES,
    SERIES_EXTRA_GENRES,
    RECENT_YEARS,
    DECADES,
    SORT_OPTIONS,
    FEED_OPTIONS,
    FRANCHISES,
    getGenres,
    parseYear,
    parseRating,
    parseRuntimeMinutes,
    effectiveRating,
    matchesDecade,
    dedupeItems,
    parseFranchiseEntry,
    franchiseEntries,
    franchiseProgress,
    filterFranchiseResults,
    findFranchiseForItem,
    findMatchingFranchises,
    filterItems,
    sortItems,
    computeSimilar,
    pickSurprise,
    buildDiscoverHash,
    parseDiscoverHash
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.MovieDiscover = api;
})();
