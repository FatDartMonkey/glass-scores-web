'use strict';

const CACHE_NAME = 'scores-and-streams-shell-v130';
const SHELL_ASSETS = [
  '/', '/index.html', '/styles.css', '/sports-home.css', '/sports-hub-utils.js', '/sports-home.js', '/nuvio-theme.css', '/light-theme.css', '/renderer.js', '/format.js', '/web-api.js', '/pwa.js', '/roster-fix.css',
  '/sport-match-layout.css', '/pwa-install.css', '/boxing.css', '/boxing.js', '/boxing-bridge.js', '/manifest.webmanifest',
  '/icons/icon-180.png', '/icons/icon-192.png', '/icons/icon-512.png', '/multiview.html', '/multiview.css', '/multiview.js', '/stream-player.html', '/stream-player.js', '/stream-recovery.js', '/mini-player.css', '/mini-player.js', '/game-night.css', '/game-night-utils.js', '/game-night.js',
  '/sports-advanced-utils.js', '/live-stats-overlay.css', '/live-stats-overlay.js', '/clutch-mode.css', '/clutch-mode.js',
  '/movie-smart-utils.js', '/player-prefs-overlay.css', '/player-prefs-overlay.js', '/movie-enhancements.css', '/movie-enhancements.js',
  '/profile-utils.js', '/tv-mode.css', '/tv-mode.js', '/profiles.css', '/profiles.js', '/watch-party.css', '/watch-party.js',
  '/audio-language.js', '/movie-discover.js', '/subtitles.js', '/library-backup.js', '/cinema-controls.js', '/preferences.js', '/preferences.css', '/web-stream-player.js', '/cast-bootstrap.js', '/vendor/hls.min.js'
];
const NETWORK_FIRST_ASSETS = new Set(SHELL_ASSETS.filter((asset) => !asset.includes('/icons/') && !asset.includes('/vendor/')));
self.addEventListener('install',(event)=>{event.waitUntil(caches.open(CACHE_NAME).then((cache)=>Promise.allSettled(SHELL_ASSETS.map((asset)=>cache.add(asset)))).then(()=>self.skipWaiting()));});
self.addEventListener('activate',(event)=>{event.waitUntil(caches.keys().then((keys)=>Promise.all(keys.filter((key)=>key!==CACHE_NAME).map((key)=>caches.delete(key)))).then(()=>self.clients.claim()));});
self.addEventListener('message',(event)=>{if(event.data&&event.data.type==='SKIP_WAITING')self.skipWaiting();});
self.addEventListener('fetch',(event)=>{const request=event.request;if(request.method!=='GET')return;const url=new URL(request.url);if(url.origin!==location.origin)return;if(NETWORK_FIRST_ASSETS.has(url.pathname)){event.respondWith(fetch(request).then((response)=>{const copy=response.clone();caches.open(CACHE_NAME).then((cache)=>cache.put(request,copy)).catch(()=>{});return response;}).catch(()=>caches.match(request)));}});
