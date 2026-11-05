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
