'use strict';

// Google Cast Default Media Receiver; no developer registration is required.
window.__scoresCastAvailable = false;
window.__onGCastApiAvailable = function(isAvailable) {
  window.__scoresCastAvailable = !!isAvailable;
  if (isAvailable) window.dispatchEvent(new Event('scores-cast-api'));
};
