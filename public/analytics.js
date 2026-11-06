'use strict';

(() => {
  const OPT_OUT_KEY = 'scores-and-streams-analytics-opt-out';
  const ALLOWED_EVENTS = new Set([
    'sport_view', 'app_view', 'game_open', 'stream_open',
    'stream_player_open', 'stream_playback_started', 'search_submit'
  ]);
  const ALLOWED_PARAMS = new Set(['sport', 'view', 'query_length_bucket']);
  let measurementId = '';
  let initialized = false;
  let queued = [];

  function doNotTrack() {
    return String(navigator.doNotTrack || window.doNotTrack || '').toLowerCase() === '1';
  }
  function optedOut() {
    try { return localStorage.getItem(OPT_OUT_KEY) === 'true' || doNotTrack(); }
    catch (_) { return doNotTrack(); }
  }
  function status() {
    return { configured: !!measurementId, enabled: !!measurementId && initialized && !optedOut(), doNotTrack: doNotTrack() };
  }
  function notify() {
    window.dispatchEvent(new CustomEvent('scores-analytics-ready', { detail: status() }));
  }
  function clean(params) {
    const safe = {};
    if (!params || typeof params !== 'object') return safe;
    for (const [key, raw] of Object.entries(params)) {
      if (!ALLOWED_PARAMS.has(key) || raw == null) continue;
      const value = String(raw).trim().toLowerCase();
      if (value && value.length <= 32 && /^[a-z0-9_-]+$/.test(value)) safe[key] = value;
    }
    return safe;
  }
  function pageView() {
    if (!initialized || optedOut()) return;
    const path = location.pathname || '/';
    let referrer = '';
    try { referrer = document.referrer ? new URL(document.referrer).origin : ''; } catch (_) {}
    window.gtag('event', 'page_view', {
      page_title: path.endsWith('/stream-player.html') ? 'Stream player' : 'Scores and Streams',
      page_location: location.origin + path,
      page_path: path,
      page_referrer: referrer
    });
  }
  function initialize() {
    if (!measurementId || optedOut()) { notify(); return false; }
    window.dataLayer = window.dataLayer || [];
    if (typeof window.gtag !== 'function') window.gtag = function gtag() { window.dataLayer.push(arguments); };
    window['ga-disable-' + measurementId] = false;
    if (!initialized) {
      window.gtag('js', new Date());
      window.gtag('config', measurementId, {
        send_page_view: false,
        allow_google_signals: false,
        allow_ad_personalization_signals: false
      });
      const script = document.createElement('script');
      script.async = true;
      script.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(measurementId);
      script.referrerPolicy = 'strict-origin-when-cross-origin';
      script.onerror = () => console.warn('[analytics] Google Analytics could not be loaded.');
      document.head.appendChild(script);
      initialized = true;
      pageView();
      for (const event of queued.splice(0)) window.gtag('event', event.name, event.params);
    } else {
      pageView();
    }
    notify();
    return true;
  }
  function track(name, params = {}) {
    if (!ALLOWED_EVENTS.has(name) || optedOut()) return;
    const event = { name, params: clean(params) };
    if (!initialized || !measurementId) {
      if (queued.length < 30) queued.push(event);
      return;
    }
    window.gtag('event', event.name, event.params);
  }
  function setEnabled(enabled) {
    if (doNotTrack()) { notify(); return false; }
    if (!enabled) {
      try { localStorage.setItem(OPT_OUT_KEY, 'true'); } catch (_) {}
      queued = [];
      if (measurementId) window['ga-disable-' + measurementId] = true;
      notify();
      return true;
    }
    try { localStorage.removeItem(OPT_OUT_KEY); } catch (_) {}
    if (!measurementId) { notify(); return false; }
    initialize();
    return true;
  }
  window.scoresAnalytics = { track, getStatus: status, setEnabled };

  async function configure() {
    try {
      const response = await fetch('/api/analytics/config', { credentials: 'same-origin', cache: 'no-store' });
      if (!response.ok) throw new Error('Analytics configuration request failed.');
      const config = await response.json();
      measurementId = /^G-[A-Z0-9]+$/i.test(String(config.measurementId || '')) ? String(config.measurementId) : '';
      if (measurementId && !optedOut()) initialize();
      else notify();
    } catch (error) {
      console.warn('[analytics] Could not read analytics configuration:', error);
      notify();
    }
  }
  void configure();
})();
