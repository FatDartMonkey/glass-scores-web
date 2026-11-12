# Cloudflare-native deployment

Scores and Streams now runs its web backend through Cloudflare Pages Functions. The Pages static asset system serves the entire `public/` app shell; the API Function runs the sports-data handlers, stream catalog resolver, game-stream resolver, authentication and secure casting relay. No API request is forwarded to Render.

## Cloudflare Pages project

The repository is connected to the `main` branch. Keep the Pages project settings aligned with `wrangler.jsonc`:

- Framework preset: None
- Build command: blank (the app is already built static HTML/CSS/JS)
- Build output directory: `public`
- Root directory: blank
- Production branch: `main`

The Wrangler configuration enables the Node.js compatibility runtime needed by the shared existing server-side modules and makes Cloudflare secrets available to their `process.env` lookups.

## Required secrets and variables

In Cloudflare Dashboard → Workers & Pages → `glass-scores-web` → Settings → Variables and Secrets, add the following under **Production** (and Preview too only if preview deployments should have working API features). Copy the secret values from the existing Render environment without pasting them into GitHub or chat.

Required secrets:

- `SPORTS_ADDON_MANIFEST_URL` — the private Sports Streams addon manifest URL previously configured on Render.
- `CAST_RELAY_SECRET` — a newly generated random secret of at least 32 characters. This encrypts relay tokens and protects provider URLs and request headers.
- `GLASS_SCORES_SESSION_SECRET` — a separate newly generated random secret of at least 32 characters. This signs access-session cookies.
- `GLASS_SCORES_ACCESS_PASSWORD` — required only when password protection is enabled; keep the existing value and make sure it is at least 16 characters.
- `UFCAL_API_KEY` — required for the UFCalendar UFC ranking endpoint.
- `API_FOOTBALL_KEY` — required for soccer match center events, lineups and statistics.
- `THE_ODDS_API_KEY` — optional; used by the boxing event-time integration.

Optional plain-text variable:

- `REQUIRE_ACCESS_PASSWORD` — set to `true` to require the password, or `false` to leave the app public. Match the existing Render setting.
- `GA_MEASUREMENT_ID` — optional Google Analytics measurement ID.

Optional tuning variables (defaults are safe to start with):

- `STREAM_PROVIDER_INTERVAL_MS`
- `STREAM_PROVIDER_CONCURRENCY`
- `STREAM_PROVIDER_QUEUE_MAX`
- `STREAM_SHARE_PLAYABLE_URLS` — keep `false`; do not share provider URLs across users unless the provider confirms they are not session-, IP-, or device-bound.
- `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` — optional existing shared provider cooldown/lock coordination. These are not required for Cloudflare hosting; carry them over only if you want to retain that existing distributed coordination.

Do not commit secrets to this repository.

## Cloudflare implementation notes

- `functions/api/[[path]].js` is now the API implementation. It does not call the old Render origin.
- `streamResolver.js` accepts the manifest URL from `SPORTS_ADDON_MANIFEST_URL` without writing it to local disk.
- Casting relay source/session/resource data is sealed into AES-GCM encrypted bearer tokens. Relay URLs are stateless, so playback does not depend on a Render process, sticky sessions, or an in-memory session map.
- Only streams that require provider headers use the relay. Sources that do not require headers continue to cast directly to their provider URL.
- HLS playlists are rewritten at the edge; media segments flow from the provider through Cloudflare to the receiver. They no longer traverse Render.
- Safe read-only sports and catalog responses use Cloudflare's edge cache with endpoint-specific short TTLs. Live score responses are cached for 12 seconds; stable data is cached longer. Personalized stream-resolution results are not placed in the shared edge cache.
- Browser league/date scoreboard reads are microtask-batched through `POST /api/scores/batch` (up to 20 entries per Worker invocation, with bounded upstream concurrency). Each league/date result retains its own edge-cache key and TTL; concurrent misses in one isolate are single-flighted.
- The web wrapper disables the old rolling `scores:warm-range` call. Pages Function memory is temporary and isolate-local, so a 17-day warm-up per visitor did not create a durable shared schedule cache. Schedules are cached on demand at the edge instead.
- The local Node server remains available for development and fallback testing, but the deployed Pages app no longer depends on it.

## Verification after Pages deploys

Check these from the deployed Pages hostname:

1. `GET /api/health` must return `service: "scores-and-streams-cloudflare"` and `hosting: "Cloudflare Pages Functions"`.
2. `GET /api/auth/session` must report the expected password-protection setting.
3. `GET /api/analytics/config` must return the configured analytics state.
4. `GET /api/stream/diagnostics` must show `relay.mode: "stateless-encrypted-tokens"` and `sessionAffinityRequired: false`.
5. Test scores, standings, team search, soccer match center, boxing schedule/rankings, stream catalogs, normal playback, Chromecast and AirPlay.
6. In browser DevTools → Network, confirm all app/API requests use the Pages hostname and there are no requests to `scores-and-streams.onrender.com`.

Keep Render running until the tests above pass. The old Render URL remains a separate public origin; this code change does not delete or redirect it.


## Caching and capacity notes

The Workers Cache API used by the Pages Function is a per-data-center cache; entries do not automatically replicate between Cloudflare data centers. The current move removes Render as the app/API/casting origin, but does not itself prove a 300–500 concurrent-user capacity target. Provider queue/circuit state and the resolver's in-memory caches are isolate-local unless the optional shared Upstash Redis bindings are configured. A later Cloudflare-native global coordination layer (for example Durable Objects) should be load-tested before advertising that capacity. Cloudflare's Durable Object classes are deployed as a separate Worker and then bound to a Pages project, rather than defined directly inside the Pages Function deployment.
