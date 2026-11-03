'use strict';

(() => {
  const MARK = 'data-f1-match-standardized';
  function standardize() {
    document.querySelectorAll('.f1-stream-match-card:not([' + MARK + '])').forEach((card) => {
      card.setAttribute(MARK, '1');
      card.querySelectorAll('.open-match-pill').forEach((button) => { button.textContent = 'OPEN MATCH'; button.title = 'Open Formula 1 match details'; });
      card.querySelectorAll('.game-watch-btn').forEach((button) => { button.textContent = 'WATCH NOW'; button.title = 'Watch the live Formula 1 stream'; });
      const tag = card.querySelector('.tag'); if (tag) tag.textContent = 'F1';
      const status = card.querySelector('.status'); if (status) status.textContent = 'LIVE NOW';
      const leaders = card.querySelectorAll('.card-leader-side');
      if (leaders[0]) { const h = leaders[0].querySelector('.card-leader-heading'); if (h) h.textContent = 'FORMULA 1'; }
      if (leaders[1]) { const h = leaders[1].querySelector('.card-leader-heading'); if (h) h.textContent = 'LIVE EVENT'; }
    });
  }
  const boot = () => {
    standardize();
    if (typeof MutationObserver === 'function') new MutationObserver(standardize).observe(document.documentElement, { childList: true, subtree: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();
})();
