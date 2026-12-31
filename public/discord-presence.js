'use strict';

// Only read the visible matchup. Never inspect the stream URL, session or add-on payload.
(() => {
  const byId = id => document.getElementById(id);
  const grid = byId('playerGrid');
  const anchor = byId(grid ? 'stopAllBtn' : 'multiViewOverlayBtn');
  if (!anchor || !window.isSecureContext || !crypto.randomUUID ||
      /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) return;

  const key = 'glass-scores-discord-enabled-v1';
  const endpoint = 'http://127.0.0.1:37653/presence';
  const id = crypto.randomUUID();
  const playing = new WeakSet();
  const buffering = new WeakMap();
  let enabled = false;
  let leaving = false;
  let last = null;
  let seq = 0;
  let heartbeat;
  try { enabled = localStorage.getItem(key) === 'yes'; } catch {}

  function currentGame() {
    const videos = grid ? [...grid.querySelectorAll('video')] : [byId('playerVideo')];
    const active = videos.filter(v => v && playing.has(v) && !v.paused && !v.ended && !v.error);
    const video = active.find(v => !v.muted && v.volume > 0) || active[0];
    if (!video) return null;
    const label = grid ? video.closest('.mv-tile')?.querySelector('.mv-tile-title strong') : byId('gameTitle');
    const title = (label?.textContent || '').trim().replace(/\s+@\s+/g, ' vs ').replace(/\s+/g, ' ');
    if (title.length < 2 || new TextEncoder().encode(title).length > 128 ||
        /^(?:Live game|Connecting to stream…|Sports Streams|Live Channel)$/i.test(title) ||
        /[\p{C}<>/\\?=@#%]|www\.|\b\w+\.\w{2,}\b|\b(?:token|bearer|password|secret|api[_-]?key)\b/iu.test(title)) return null;
    return title;
  }

  const button = document.createElement('button');
  button.type = 'button';
  button.className = grid ? 'mv-quiet' : 'video-control-button';
  button.setAttribute('aria-haspopup', 'dialog');
  button.style.cssText = 'width:auto;flex:0 0 auto;padding:0 10px;border-radius:10px;font-size:12px;font-weight:700';
  anchor.before(button);

  const panel = document.createElement('dialog');
  panel.setAttribute('aria-labelledby', 'discordHeading');
  panel.style.cssText = 'box-sizing:border-box;width:min(420px,94vw);max-height:90vh;overflow:auto;margin:auto;padding:22px;border:1px solid #394055;border-radius:16px;background:#151a25;color:#f4f6ff;font:14px/1.5 system-ui;box-shadow:0 16px 70px #000b;user-select:text';
  // All dynamic values, including the game title, are assigned with textContent.
  panel.innerHTML = `
    <strong id="discordHeading">Discord Rich Presence</strong>
    <p id="discordInfo"></p>
    <p id="discordState" role="status"></p>
    <details id="discordHelp">
      <summary>Set up the desktop helper</summary>
      <ol>
        <li>Open Discord desktop and enable activity sharing.</li>
        <li>Install Node.js 20 or newer and <a id="discordDownload" href="/glass-scores-discord.cjs" download="glass-scores-discord.cjs">download the helper</a>.</li>
        <li>In the download folder, run this command and keep the terminal open.</li>
      </ol>
      <code id="discordCommand"></code>
      <p>Allow local network access if your browser asks. The helper accepts only this site. Press Ctrl+C in the terminal to stop it.</p>
    </details>
    <footer><button type="button" id="discordClose">Close</button><button type="button" id="discordToggle"></button></footer>`;
  document.body.append(panel);
  byId('discordHeading').style.fontSize = '19px';
  byId('discordInfo').textContent = 'Show the game title and elapsed time on your Discord profile while watching. This choice applies to all Glass Scores players in this browser. MultiView follows the audible game, or the first playing game when muted.';
  byId('discordState').style.cssText = 'padding:12px;background:#242c42;border-radius:10px;overflow-wrap:anywhere';
  byId('discordDownload').style.color = '#acbbff';
  byId('discordCommand').style.cssText = 'display:block;overflow-wrap:anywhere;background:#0e121c;color:#e5ecff;padding:10px;user-select:all';
  byId('discordCommand').textContent = 'node glass-scores-discord.cjs ' + location.origin;
  byId('discordHelp').style.cursor = 'pointer';
  byId('discordHelp').open = !enabled;
  panel.querySelector('footer').style.cssText = 'margin-top:20px;display:flex;justify-content:flex-end;gap:8px';
  for (const b of panel.querySelectorAll('button')) {
    b.style.cssText = 'border:1px solid #47516b;border-radius:9px;padding:9px 14px;color:white;font:600 14px system-ui;background:#293244;cursor:pointer';
  }
  byId('discordToggle').style.background = '#4752c4';
  byId('discordClose').onclick = () => panel.close();
  button.onclick = () => panel.showModal();

  function status(message, sharing = false) {
    button.textContent = sharing ? 'Sharing' : enabled && last ? 'Discord…' : 'Discord';
    button.style.background = sharing ? '#4752c4' : '#222a3b';
    button.title = 'Discord Rich Presence — ' + message;
    button.setAttribute('aria-label', button.title);
    byId('discordState').textContent = message;
    byId('discordToggle').textContent = enabled ? 'Turn off' : 'Share games';
  }

  async function sync(force = false) {
    const title = enabled && !leaving ? currentGame() : null;
    if (!last && !title) {
      status(enabled ? 'Ready. Start a game to share it.' : 'Sharing is off.');
      return;
    }
    if (!force && title === last) return;
    const changed = title !== last;
    last = title;
    if (changed) status(title ? 'Connecting to Discord…' : 'Stopping sharing…');
    const revision = ++seq;
    try {
      const response = await fetch(endpoint, {
        method: 'POST', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, seq: revision, title }),
        signal: AbortSignal.timeout(6000), keepalive: !title
      });
      if (seq !== revision) return;
      if (!title && response.ok) status(enabled ? 'Waiting for playback.' : 'Sharing is off.');
      else if (response.status === 204) status('Sharing ' + title, true);
      else if (response.status === 202) status('Another Glass Scores player is sharing.');
      else if (response.status === 503) status('Open Discord desktop. The helper will retry.');
      else status('The helper rejected this update. Check your setup.');
    } catch {
      if (seq !== revision) return;
      status(title ? 'Start the desktop helper and allow local access. Retrying automatically.' : 'Helper unreachable. The last game will expire automatically.');
      byId('discordHelp').open = true;
    }
  }

  function configure(value) {
    enabled = value;
    clearInterval(heartbeat);
    if (enabled && !leaving) heartbeat = setInterval(() => sync(true), 15000);
    sync();
  }
  byId('discordToggle').onclick = () => {
    const next = !enabled;
    try { localStorage.setItem(key, next ? 'yes' : 'no'); } catch {}
    configure(next);
  };
  window.addEventListener('storage', e => {
    if (e.key === key || e.key === null) configure(e.newValue === 'yes');
  });
  window.addEventListener('pagehide', () => { leaving = true; configure(enabled); });
  window.addEventListener('pageshow', e => {
    if (!e.persisted) return;
    leaving = false;
    try { enabled = localStorage.getItem(key) === 'yes'; } catch {}
    configure(enabled);
  });

  for (const type of ['playing', 'pause', 'ended', 'emptied', 'error', 'waiting', 'volumechange']) {
    document.addEventListener(type, e => {
      const v = e.target;
      if (v.tagName !== 'VIDEO') return;
      if (type !== 'volumechange') clearTimeout(buffering.get(v));
      // A brief HLS buffer should not reset the elapsed time or churn Discord updates.
      if (type === 'waiting' && playing.has(v)) {
        buffering.set(v, setTimeout(() => {
          playing.delete(v);
          if (enabled) sync();
        }, 10000));
        return;
      }
      if (type === 'playing') playing.add(v);
      else if (type !== 'volumechange') playing.delete(v);
      if (enabled) sync();
    }, true);
  }
  if (grid) new MutationObserver(() => { if (enabled) sync(); }).observe(grid, { childList: true });
  configure(enabled);
})();
