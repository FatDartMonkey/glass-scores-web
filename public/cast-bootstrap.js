'use strict';

// Replace this with the Application ID generated when /cast-receiver.html
// is registered as a Custom Receiver in the Google Cast SDK Developer Console.
window.SCORES_CAST_RECEIVER_APP_ID = '';
window.__scoresCastAvailable = false;
window.__onGCastApiAvailable = function(isAvailable) {
  window.__scoresCastAvailable = !!isAvailable;
  if (isAvailable) window.dispatchEvent(new Event('scores-cast-api'));
};
