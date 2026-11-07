'use strict';

// Scores & Streams app-owned Custom Receiver; the sender fetches its registered app ID from /api/cast/config.
window.__scoresCastAvailable = false;
window.__onGCastApiAvailable = function(isAvailable) {
  window.__scoresCastAvailable = !!isAvailable;
  if (isAvailable) window.dispatchEvent(new Event('scores-cast-api'));
};
