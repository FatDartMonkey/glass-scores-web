'use strict';

function normalizeTeamSearchText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function editDistance(a, b, ceiling = 2) {
  if (a === b) return 0;
  if (!a || !b || Math.abs(a.length - b.length) > ceiling) return ceiling + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    let rowMin = cur[0];
    for (let j = 1; j <= b.length; j += 1) {
      cur[j] = Math.min(
        cur[j - 1] + 1,
        prev[j] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
      rowMin = Math.min(rowMin, cur[j]);
    }
    if (rowMin > ceiling) return ceiling + 1;
    prev = cur;
  }
  return prev[b.length];
}

function extractEspnTeams(json, league) {
  const rows = [];
  const pushRows = (value) => {
    if (!Array.isArray(value)) return;
    for (const entry of value) rows.push(entry && entry.team ? entry.team : entry);
  };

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
    const logos = Array.isArray(team.logos) ? team.logos : [];
    const normalizeLogo = (value) => {
      if (value && typeof value === 'object') value = value.href || value.url || value.src || '';
      let url = String(value || '').trim();
      if (url.startsWith('//')) url = 'https:' + url;
      else if (/^http:\/\//i.test(url)) url = url.replace(/^http:\/\//i, 'https://');
      else if (url.startsWith('/')) url = 'https://a.espncdn.com' + url;
      return /^https:\/\//i.test(url) ? url : '';
    };
    const logoCandidates = [];
    for (const candidate of [team.logo, team.logoDark, team.logoLight, ...logos]) {
      const normalized = normalizeLogo(candidate);
      if (normalized && !logoCandidates.includes(normalized)) logoCandidates.push(normalized);
    }
    const abbrSlug = String(team.abbreviation || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const numericId = String(team.id).replace(/[^0-9]/g, '');
    if (league === 'NBA' && abbrSlug) {
      for (const candidate of [
        `https://a.espncdn.com/i/teamlogos/nba/500/${abbrSlug}.png`,
        `https://a.espncdn.com/i/teamlogos/nba/500/scoreboard/${abbrSlug}.png`
      ]) if (!logoCandidates.includes(candidate)) logoCandidates.push(candidate);
    } else if (league === 'NFL' && abbrSlug) {
      for (const candidate of [
        `https://a.espncdn.com/i/teamlogos/nfl/500/scoreboard/${abbrSlug}.png`,
        `https://a.espncdn.com/i/teamlogos/nfl/500/${abbrSlug}.png`
      ]) if (!logoCandidates.includes(candidate)) logoCandidates.push(candidate);
    } else if ((league === 'CBB' || league === 'CFB') && numericId) {
      const candidate = `https://a.espncdn.com/i/teamlogos/ncaa/500/${numericId}.png`;
      if (!logoCandidates.includes(candidate)) logoCandidates.push(candidate);
    }
    const logo = logoCandidates[0] || '';
    return {
      id,
      league,
      name: team.displayName || team.fullName || team.name || team.shortDisplayName || team.abbreviation || 'Team',
      fullName: team.displayName || team.fullName || team.name || team.shortDisplayName || '',
      shortName: team.shortDisplayName || team.name || '',
      location: team.location || '',
      nickname: team.name || team.nickname || '',
      abbr: team.abbreviation || '',
      logo,
      logoCandidates,
      color: team.color ? '#' + String(team.color).replace(/^#/, '') : '#3b82f6'
    };
  }).filter(Boolean);
}

function teamAliases(team) {
  return [team && team.name, team && team.fullName, team && team.shortName,
    team && team.location, team && team.nickname, team && team.abbr]
    .map(normalizeTeamSearchText).filter(Boolean);
}

function tokenMatches(queryToken, aliasToken) {
  if (!queryToken || !aliasToken) return false;
  if (queryToken === aliasToken) return true;
  if (aliasToken.length >= 4 && queryToken.length >= 4 &&
      (aliasToken.startsWith(queryToken) || queryToken.startsWith(aliasToken))) return true;
  const shortest = Math.min(queryToken.length, aliasToken.length);
  if (shortest >= 6 && editDistance(queryToken, aliasToken, 2) <= 2) return true;
  if (shortest >= 4 && editDistance(queryToken, aliasToken, 1) <= 1) return true;
  return false;
}

function scoreTeamMatch(query, team) {
  const q = normalizeTeamSearchText(query);
  if (!q) return 0;
  const qTokens = q.split(' ').filter(Boolean);
  let best = 0;
  for (const alias of teamAliases(team)) {
    if (!alias) continue;
    if (q === alias) best = Math.max(best, 120 + alias.length);
    else if (q.includes(alias)) best = Math.max(best, 95 + alias.length);

    const aliasTokens = alias.split(' ').filter((token) => token.length > 1);
    const matched = aliasTokens.filter((token) => qTokens.some((qt) => tokenMatches(qt, token))).length;
    if (matched) {
      const coverage = matched / Math.max(1, aliasTokens.length);
      best = Math.max(best, 25 + matched * 18 + Math.round(coverage * 12));
    }
  }
  return best;
}

function splitMatchupQuery(query) {
  const text = String(query || '').trim();
  const parts = text.split(/\s+(?:vs?\.?|versus|at)\s+|\s*@\s*/i)
    .map((part) => part.trim())
    .filter(Boolean);
  return parts.length > 1 ? parts.slice(0, 2) : [text];
}

function gameIncludesTeam(game, team) {
  if (!game || !team) return false;
  const id = String(team.id || '');
  return !!id && [game.home && game.home.id, game.away && game.away.id]
    .some((candidate) => String(candidate || '') === id);
}

module.exports = {
  normalizeTeamSearchText,
  editDistance,
  extractEspnTeams,
  scoreTeamMatch,
  splitMatchupQuery,
  gameIncludesTeam
};
