'use strict';

(() => {
  const GRID_ID = 'streamCatalogGrid';
  const CARD_MARK = 'data-f1-card-consistent';
  const isF1Text = (value) => /\bformula\s*1\b|\bf1\b|fia\s+formula\s+one/i.test(String(value || ''));

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }
  function initials(value) {
    const parts = String(value || '').trim().split(/\s+/).filter(Boolean);
    return (parts.slice(0, 2).map((part) => part[0]).join('') || 'F1').toUpperCase();
  }
  function makeSide(abbr, label) {
    const row = el('div', 'team');
    const star = el('button', 'star-btn', '☆'); star.type = 'button'; star.hidden = true;
    const frame = el('span', 'team-logo-frame card-team-logo-frame'); frame.append(el('span', 'team-logo-fallback', initials(abbr)));
    row.append(star, frame, el('span', 'abbr', abbr), el('span', 'record', label), el('span', 'score', ''));
    return row;
  }

  function transform(card) {
    if (!card || card.getAttribute(CARD_MARK) === '1') return;
    const title = card.querySelector('.stream-catalog-title')?.textContent?.trim() || '';
    const description = card.querySelector('.stream-catalog-description')?.textContent?.trim() || '';
    const badges = [...card.querySelectorAll('.stream-catalog-badge')].map((node) => node.textContent || '').join(' ');
    const identity = `${title} ${description} ${badges}`;
    if (!isF1Text(identity)) {
      card.hidden = true;
      card.setAttribute('data-f1-nonf1', '1');
      return;
    }
    card.hidden = false;

    const originalExpand = card.querySelector('.stream-catalog-open-btn');
    const sourcePanel = card.querySelector('.stream-catalog-sources');
    const replacement = el('article', 'card f1-stream-match-card');
    replacement.setAttribute(CARD_MARK, '1');
    replacement.title = description || title || 'Formula 1 Live';

    const top = el('div', 'card-top');
    top.append(el('span', 'dot live'), el('span', 'status', 'LIVE NOW'));
    const openBtn = el('button', 'stats-pill-hint open-match-pill', 'OPEN EVENT');
    openBtn.type = 'button'; openBtn.title = 'Inspect Formula 1 stream sources';
    openBtn.addEventListener('click', (event) => { event.stopPropagation(); originalExpand?.click(); });
    top.append(openBtn, el('span', 'tag', 'F1'));

    const watchBtn = el('button', 'game-watch-btn', 'WATCH');
    watchBtn.type = 'button'; watchBtn.title = 'Open the first compatible Formula 1 stream';
    watchBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      originalExpand?.click();
      window.setTimeout(() => replacement.querySelector('.stream-source-option')?.click(), 700);
    });
    top.append(watchBtn);

    const away = makeSide('F1', 'FORMULA 1');
    const home = makeSide('RACE', title || 'Formula 1 Live');
    away.title = 'Formula 1'; home.title = title;

    const leaders = el('div', 'card-leaders'); leaders.classList.add('team-leader-layout');
    const statusPanel = el('div', 'card-leader-side away'); statusPanel.append(el('span', 'card-leader-heading', 'STREAM STATUS'));
    const statusStats = el('div', 'card-leader-stats'); const statusChip = el('div', 'leader-chip'); const statusCopy = el('span', 'leader-copy');
    statusCopy.append(el('span', 'leader-label', 'SOURCE'), el('span', 'leader-name', 'SPORTS STREAMS'));
    statusChip.append(statusCopy, el('strong', 'leader-number', 'LIVE')); statusStats.append(statusChip); statusPanel.append(statusStats);

    const eventPanel = el('div', 'card-leader-side home'); eventPanel.append(el('span', 'card-leader-heading', 'EVENT'));
    const eventStats = el('div', 'card-leader-stats'); const eventChip = el('div', 'leader-chip'); const eventCopy = el('span', 'leader-copy');
    eventCopy.append(el('span', 'leader-label', 'LIVE FEED'), el('span', 'leader-name', title || 'Formula 1 Live'));
    eventChip.append(eventCopy, el('strong', 'leader-number', 'F1')); eventStats.append(eventChip); eventPanel.append(eventStats);
    leaders.append(statusPanel, eventPanel);

    replacement.append(top, away, home, leaders);
    if (sourcePanel) replacement.append(sourcePanel);
    if (originalExpand) { originalExpand.hidden = true; replacement.append(originalExpand); }
    replacement.addEventListener('click', (event) => {
      if (event.target.closest('button') || event.target.closest('.stream-catalog-sources')) return;
      originalExpand?.click();
    });
    card.replaceWith(replacement);
  }

  function scan() {
    const grid = document.getElementById(GRID_ID);
    if (!grid) return;
    grid.querySelectorAll('.stream-catalog-card:not([' + CARD_MARK + '])').forEach(transform);
  }
  function install() {
    if (typeof MutationObserver === 'function') new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
    scan();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install, { once: true }); else install();
})();
