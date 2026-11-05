# Glass Scores — Web App Foundation

This is a separate web/PWA build. It does not replace or modify the Windows Electron app.

## Local run

1. Install Node.js 20 or newer.
2. Open this folder in a terminal.
3. Run `npm install`.
4. Run `npm start`.
5. Visit `http://localhost:3000`.

The app shell can be tested on localhost. A deployed installable app must be served over HTTPS.

## Hosting configuration

Deploy this folder as a Node.js web service with the start command `npm start`.

Set these environment variables in the hosting provider's private environment settings:

- `PORT` — normally provided automatically by the host.
- `GLASS_SCORES_DATA_DIR` — a writable persistent directory, if the host provides one.
- `SPORTS_ADDON_MANIFEST_URL` — optional private Sports Streams manifest URL. Store it as a secret; never commit it or place it in the public folder.
- `UFCAL_API_KEY` — server-only key for current UFC rankings. Create a free key at https://www.ufcalendar.com/account/api. The free tier documents 1,000 requests/month with no card. The server caches both boards for 12 hours; never commit the real key.

The public directory contains only browser assets. The Electron main process, preload bridge, and web API core are not served as static files.

## Current conversion boundary

The original renderer is retained and receives a browser implementation of its `window.widget` API. ESPN data operations are dispatched to the server-side API core. The stream resolver runs server-side so its provider configuration is not sent to the browser.

The browser player opens as a separate page on desktop and a full-page player on smaller mobile devices. Actual playback still depends on the provider's HLS source, CORS policy, and any required request headers. Test the specific provider streams on both iOS Safari and Android Chrome before treating mobile Watch as production-ready.

## Important

- Do not upload `.env`, `server-data/`, or any personalized stream configuration.
- Do not publish the private Electron `main.js` or `preload.js` from the desktop app as public web assets.
- The service worker caches the app shell only. `/api/` data and live streams are deliberately not cached.

## Developer checks

Run these before pushing changes:

- `npm run check` — syntax-checks every project JavaScript file outside `node_modules` and Git metadata.
- `npm test` — runs the dependency-free Node.js unit tests.

The server uses bounded TTL/LRU caches for high-cardinality ESPN and player data, including in-flight request deduplication, so long-running processes retain recent data without unbounded cache growth.


## Sports Streams scaling configuration

Stream discovery is distinct from video delivery. Discovery results can be briefly shared across users/instances; cast relay source IDs, playback sessions, signed per-user media URLs, cookies, and headers remain isolated per playback session and are never stored in the shared discovery cache.

- `STREAM_PROVIDER_INTERVAL_MS` controls minimum spacing between addon metadata requests in one process (default 1800ms).
- `STREAM_PROVIDER_QUEUE_MAX` caps queued addon metadata requests per process (default 300). Overload fails fast instead of accumulating an unbounded queue.
- `STREAM_SHARED_LOCK_LEASE_MS`, `STREAM_SHARED_LOCK_WAIT_MS`, and `STREAM_SHARED_LOCK_POLL_MS` control optional distributed per-game request coordination.
- When `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are configured, a short Redis lease coordinates identical game resolutions across server instances. Without Redis, in-process single-flight and cache behavior remains active.
- `GET /api/stream/diagnostics` reports process-local queue/cache/provider counters. It is protected by the app's existing access-password middleware and does not return stream URLs or secrets.

This does not prove a 300–500 user capacity target. It addresses duplicate discovery work and bounded overload only; media relay bandwidth, provider terms/rate limits, and hosting limits still require load tests on the actual deployment.


**Playable URL sharing safety:** Cross-instance cache storage of successful stream URLs is disabled by default. Set `STREAM_SHARE_PLAYABLE_URLS=true` only after confirming with the stream provider that resolved URLs, tokens, cookies, and required headers are not bound to individual users, devices, IP addresses, or sessions. Otherwise, only negative resolution outcomes are shared; each app instance resolves its own playable URL.


## Provider queue and multi-instance playback

The addon metadata queue is bounded per process and schedules in-progress game lookups ahead of catalog browsing. Equal-priority work is rotated by client identifier. With Upstash configured, a shared provider-slot lease and cooldown coordinate addon metadata requests across instances; without Upstash, the process-local queue and provider cooldown remain active.

Successful playable URLs are not cached across users by default. Stream endpoint payloads are scoped to the requester and retained only while a matching request is in flight. Set `STREAM_SHARE_PLAYABLE_URLS=true` only after confirming that provider URLs, tokens, cookies and required headers are not user/device/IP/session-bound.

The cast relay applies backpressure using `STREAM_RELAY_MAX_CONCURRENT` (default 500). Its source and playback-session registry remains process-local, so horizontal deployments require sticky/session-affine routing for playlist and segment requests. The protected diagnostics endpoint reports `relay.sessionAffinityRequired=true`. Cross-instance casting is not ready until relay sessions are externalized.

Run `npm run stream:load` for mock-only simulations at 1, 25, 100, 300 and 500 virtual users. These results do not measure real provider quotas, media bandwidth or hosting capacity.
