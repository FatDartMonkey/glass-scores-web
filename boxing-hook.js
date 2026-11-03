'use strict';

// The web server already centralizes authentication, per-IP throttling and
// JSON transport through /api/call. Extend that bridge without duplicating the
// server or exposing the Boxing API key to the browser.
const apiCore = require('./web-api-core');
const boxingApi = require('./boxing-api');

const boxingMethods = {
  'boxing:status': async () => ({
    ok: true,
    configured: boxingApi.isConfigured(),
    provider: 'Boxing Data API',
    updatedAt: Date.now()
  }),
  'boxing:dashboard': async (forceRefresh = false) => {
    if (forceRefresh === true) boxingApi.clearCache();
    return boxingApi.getDashboard();
  },
  'boxing:upcoming': async (days = 14) => ({
    ok: true,
    ...(await boxingApi.getUpcoming(days))
  }),
  'boxing:results': async (which = 'today') => ({
    ok: true,
    ...(await boxingApi.getResults(which === 'yesterday' ? 'yesterday' : 'today'))
  }),
  'boxing:rankings': async (query = {}) => ({
    ok: true,
    ...(await boxingApi.getRankings(query && typeof query === 'object' ? query : {}))
  }),
  'boxing:fighters:search': async (query, perPage = 20) => ({
    ok: true,
    ...(await boxingApi.searchFighters(query, perPage))
  }),
  'boxing:fighter': async (id) => ({
    ok: true,
    ...(await boxingApi.getFighter(id))
  }),
  'boxing:fighter:bouts': async (id, limit = 100) => ({
    ok: true,
    ...(await boxingApi.getFighterBouts(id, limit))
  }),
  'boxing:fighter:next': async (id) => ({
    ok: true,
    ...(await boxingApi.getFighterNext(id))
  }),
  'boxing:bout': async (id) => ({
    ok: true,
    ...(await boxingApi.getBout(id))
  })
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
