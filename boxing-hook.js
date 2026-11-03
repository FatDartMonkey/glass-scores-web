'use strict';

// Boxing uses the RapidAPI Boxing Data API. The browser only talks to our
// /api/call transport so provider details remain centralized server-side.
const apiCore = require('./web-api-core');
const boxingApi = require('./boxing-api');

const boxingMethods = {
  'boxing:status': async () => boxingApi.getStatus(),
  'boxing:dashboard': async (forceRefresh = false) => boxingApi.getDashboard(forceRefresh === true),
  'boxing:upcoming': async (days = 30) => boxingApi.getUpcoming(days),
  'boxing:results': async (days = 14) => boxingApi.getResults(days)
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
