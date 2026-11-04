'use strict';

// The web server already centralizes authentication, throttling and JSON
// transport through /api/call. This hook adds the ESPN boxing schedule
// operations without exposing any provider credentials to the browser.
const apiCore = require('./web-api-core');
const boxingApi = require('./boxing-api');
const soccerApi = require('./soccer-api');

const boxingMethods = {
  'boxing:status': async () => boxingApi.getStatus(),
  'boxing:dashboard': async (forceRefresh = false) => boxingApi.getDashboard(forceRefresh === true),
  'boxing:upcoming': async (days = 30, forceRefresh = false) => boxingApi.getUpcoming(days, forceRefresh === true),
  'boxing:rankings': async (options = {}) => boxingApi.getRankings(!!(options && (options.force === true || options.force === '1'))),
  'boxing:profiles': async (names = []) => boxingApi.getFighterProfiles(names),
  'soccer:match:fetch': async (game, forceRefresh = false) => ({ ok: true, summary: await soccerApi.getMatchCenter(game, forceRefresh === true) })
};

const originalInvoke = apiCore.invoke;
const originalChannels = Array.isArray(apiCore.channels) ? apiCore.channels.slice() : [];

apiCore.channels = [...new Set(originalChannels.concat(Object.keys(boxingMethods)))];
apiCore.invoke = async (method, args = []) => {
  const handler = boxingMethods[method];
  if (handler) return handler(...(Array.isArray(args) ? args : []));
  return originalInvoke(method, args);
};

module.exports = apiCore;
