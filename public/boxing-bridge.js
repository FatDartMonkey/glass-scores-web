'use strict';

(() => {
  if (window.__glassScoresBoxingBridge) return;
  window.__glassScoresBoxingBridge = true;

  const nativeFetch = window.fetch.bind(window);

  function jsonResponse(payload, status = 200) {
    return new Response(JSON.stringify(payload), {
      status,
      headers: { 'Content-Type': 'application/json; charset=utf-8' }
    });
  }

  function parseQuery(url) {
    const query = {};
    for (const [key, value] of url.searchParams.entries()) query[key] = value;
    return query;
  }

  function route(url) {
    const path = url.pathname.replace(/^\/+/, '');
    if (!path.startsWith('api/boxing')) return null;

    if (path === 'api/boxing/status') return ['boxing:status', []];
    if (path === 'api/boxing/dashboard') return ['boxing:dashboard', [url.searchParams.get('force') === '1']];
    if (path === 'api/boxing/upcoming') return ['boxing:upcoming', [url.searchParams.get('days') || 14, url.searchParams.get('force') === '1']];
    if (path === 'api/boxing/results/today') return ['boxing:results', ['today']];
    if (path === 'api/boxing/results/yesterday') return ['boxing:results', ['yesterday']];
    if (path === 'api/boxing/rankings') return ['boxing:rankings', [parseQuery(url)]];
    if (path === 'api/boxing/profiles') return ['boxing:profiles', [(url.searchParams.get('names') || '').split('|').filter(Boolean)]];
    if (path === 'api/boxing/fighters') return ['boxing:fighters:search', [url.searchParams.get('q') || '', url.searchParams.get('per_page') || 20]];

    const fighter = path.match(/^api\/boxing\/fighters\/(fi_[A-Za-z0-9_-]+)(?:\/(bouts|next))?$/);
    if (fighter) {
      if (fighter[2] === 'bouts') return ['boxing:fighter:bouts', [fighter[1]]];
      if (fighter[2] === 'next') return ['boxing:fighter:next', [fighter[1]]];
      return ['boxing:fighter', [fighter[1]]];
    }

    const bout = path.match(/^api\/boxing\/bouts\/((?:bt_|fx_)[A-Za-z0-9_-]+)$/);
    if (bout) return ['boxing:bout', [bout[1]]];
    return null;
  }

  window.fetch = async function(input, init) {
    const requestUrl = new URL(
      typeof input === 'string' ? input : input?.url || '',
      window.location.href
    );
    const mapped = route(requestUrl);
    if (!mapped) return nativeFetch(input, init);

    try {
      const response = await nativeFetch('/api/call', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify({ method: mapped[0], args: mapped[1] })
      });
      const payload = await response.json().catch(() => ({ ok: false, error: 'Invalid server response.' }));
      return jsonResponse(payload, response.status);
    } catch (error) {
      return jsonResponse({ ok: false, error: String(error?.message || error || 'Boxing request failed.') }, 502);
    }
  };
})();
