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

The production web app is deployed on Cloudflare Pages from the GitHub `main` branch. The `public/` directory contains the static app shell. Pages Functions run the API and stream/casting backend; the deployed app does not need the Render Node service.

Keep these Cloudflare Pages settings aligned with `wrangler.jsonc`:

- Framework preset: None
- Build command: blank
- Build output directory: `public`
- Root directory: blank
- Production branch: `main`

Configure production secrets and variables as documented in [CLOUDFLARE-MIGRATION.md](CLOUDFLARE-MIGRATION.md). Never commit `.env`, stream-addon manifest URLs, passwords, or API keys.

## Current conversion boundary

The browser renderer uses the same `window.widget` API wrapper, but all web API operations now execute inside Cloudflare Pages Functions. ESPN, boxing, soccer, UFC rankings, stream catalog and game-stream resolution run server-side so provider credentials and the addon manifest remain private.

The cast relay uses encrypted stateless tokens. HLS playlists are rewritten by Cloudflare and relay requests no longer depend on in-memory Render sessions or sticky routing. Streams that do not require provider headers continue to cast directly to their provider URL.

The HLS.js browser library is served through a Cloudflare Function and cached at the edge. The PWA service worker continues to cache the app shell; API data and live streams remain outside its offline cache.

Render can remain running for local fallback or rollback while the Cloudflare deployment is verified. It is no longer an upstream dependency of the Pages API.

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
