(() => {
  const key = 'glass-preferences-v1';
  const libKey = 'glass-movie-library-v1';
  const prefs = window.glassOptions = {
    start: 'ask',
    resume: true,
    rotate: true,
    streamMode: 'best',
    allow4kOnPc: true,
    autoSubtitles: false
  };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem(key))); } catch {}
  if (!['best', 'hdr', 'mp4', 'fast'].includes(prefs.streamMode)) prefs.streamMode = 'best';
  if (typeof prefs.allow4kOnPc !== 'boolean') prefs.allow4kOnPc = true;
  if (typeof prefs.autoSubtitles !== 'boolean') prefs.autoSubtitles = false;
  function save() {
    try { localStorage.setItem(key, JSON.stringify(prefs)); } catch {}
  }

  const root = ['/', '/index', '/index.html'].includes(location.pathname);
  const landing = root && !location.hash && !location.search;
  if (landing && prefs.start === 'movies') {
    location.replace('/movies.html');
    return;
  }

  function readLibrary() {
    try {
      const raw = JSON.parse(localStorage.getItem(libKey) || '{}');
      return raw && typeof raw === 'object' ? raw : {};
    } catch {
      return {};
    }
  }

  function writeLibrary(data) {
    try { localStorage.setItem(libKey, JSON.stringify(data)); } catch {}
    window.dispatchEvent(new Event('glass-library-updated'));
  }

  document.addEventListener('DOMContentLoaded', () => {
    const header = document.querySelector(root ? '#sportsCinema header' : 'body > header');
    if (!header) return;
    const tools = document.createElement('div');
    tools.className = 'gs-tools';
    const multi = document.getElementById('sportMulti');
    if (multi) tools.append(multi);
    const open = document.createElement('button');
    open.type = 'button';
    open.id = 'gsOpen';
    open.title = 'Options';
    open.setAttribute('aria-label', 'Options');
    open.setAttribute('aria-haspopup', 'dialog');
    open.innerHTML = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 7h4m5 0h9M3 17h10m5 0h3"/><circle cx="9" cy="7" r="2.5"/><circle cx="15" cy="17" r="2.5"/></svg><span>Options</span>';
    tools.append(open);
    header.append(tools);

    const panel = document.createElement('dialog');
    panel.id = 'gsPanel';
    panel.setAttribute('aria-labelledby', 'gsTitle');
    document.body.append(panel);
    const brand = '<small>GLASS STREAMS</small>';
    function setup() {
      if (!root) return location.assign('/#setup');
      const drawer = document.getElementById('settingsDrawer');
      if (drawer?.hidden) document.getElementById('settingsBtn')?.click();
      document.getElementById('closeSettingsBtn')?.focus();
    }

    open.onclick = () => {
      panel.oncancel = null;
      const isMobile = Boolean(window.AudioLanguage?.isMobileDevice?.());
      const hasBackup = Boolean(window.LibraryBackup);
      panel.innerHTML = brand + `
        <h2 id="gsTitle">Options</h2>
        <div class="gs-section">
          <div class="gs-section-title">General</div>
          <label>Start page<select id="gsStart">
            <option value="ask">Ask each time</option>
            <option value="movies">Movies</option>
            <option value="sports">Sports</option>
          </select></label>
          <label>Resume movies and shows<input type="checkbox" id="gsResume"></label>
          <label>Rotate featured titles and games<input type="checkbox" id="gsRotate"></label>
        </div>
        <div class="gs-section">
          <div class="gs-section-title">Streams &amp; Subtitles</div>
          <label>Stream priority<select id="gsStreamMode">
            <option value="best">Best compatible (MP4 first)</option>
            <option value="hdr">Prefer HDR / Dolby Vision</option>
            <option value="mp4">Prefer MP4 (TV casting)</option>
            <option value="fast">Smaller &amp; faster (&lt;3 GB)</option>
          </select></label>
          <label class="${isMobile ? 'gs-disabled' : ''}">
            <span>Allow 4K on PC${isMobile ? '<small class="gs-note">Disabled automatically on mobile devices</small>' : ''}</span>
            <input type="checkbox" id="gsAllow4k" ${isMobile ? 'disabled' : ''}>
          </label>
          <label>Auto-load English subtitles<input type="checkbox" id="gsAutoSubs"></label>
        </div>
        ${hasBackup ? `
        <div class="gs-section">
          <div class="gs-section-title">Library Backup</div>
          <p class="gs-note">Export or restore your saved titles, custom lists, watch history, and preferences as JSON.</p>
          <label>Import mode<select id="gsImportMode">
            <option value="merge">Merge with current</option>
            <option value="replace">Replace current</option>
          </select></label>
          <div class="gs-btn-row">
            <button type="button" id="gsExportBtn" class="gs-compact">Export backup (.json)</button>
            <button type="button" id="gsImportBtn" class="gs-compact">Import backup (.json)</button>
          </div>
          <input type="file" id="gsImportFile" class="gs-file-hidden" accept=".json,application/json">
          <p id="gsBackupStatus" class="gs-status" role="status" aria-live="polite" hidden></p>
        </div>` : ''}
        <button type="button" id="gsSetup">Sports setup <span> · Leagues and teams</span></button>
        <button type="button" class="gs-done">Done</button>`;

      const start = panel.querySelector('#gsStart');
      start.value = prefs.start;
      start.onchange = () => { prefs.start = start.value; save(); };

      for (const [id, prop] of [['gsResume','resume'], ['gsRotate','rotate'], ['gsAutoSubs','autoSubtitles']]) {
        const input = panel.querySelector('#' + id);
        if (!input) continue;
        input.checked = Boolean(prefs[prop]);
        input.onchange = () => { prefs[prop] = input.checked; save(); };
      }

      const modeSelect = panel.querySelector('#gsStreamMode');
      modeSelect.value = prefs.streamMode;
      modeSelect.onchange = () => {
        prefs.streamMode = modeSelect.value;
        save();
        window.dispatchEvent(new Event('glass-preferences-updated'));
      };

      const allow4k = panel.querySelector('#gsAllow4k');
      if (allow4k) {
        allow4k.checked = isMobile ? false : prefs.allow4kOnPc !== false;
        allow4k.onchange = () => {
          if (isMobile) return;
          prefs.allow4kOnPc = allow4k.checked;
          save();
          window.dispatchEvent(new Event('glass-preferences-updated'));
        };
      }

      if (hasBackup) {
        const statusEl = panel.querySelector('#gsBackupStatus');
        const setStatus = (msg, isError = false) => {
          statusEl.hidden = !msg;
          statusEl.textContent = msg;
          statusEl.classList.toggle('is-error', Boolean(isError));
        };

        panel.querySelector('#gsExportBtn').onclick = () => {
          try {
            const payload = window.LibraryBackup.buildBackupPayload(readLibrary(), prefs);
            const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            const stamp = new Date().toISOString().slice(0, 10);
            a.href = url;
            a.download = `glass-streams-backup-${stamp}.json`;
            document.body.append(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            setStatus(`Exported ${payload.library.saved.length} saved titles, ${Object.keys(payload.library.watchedMovies).length} watched movies, and ${payload.library.collections.length} custom lists.`);
          } catch (err) {
            setStatus(err?.message || 'Could not export backup.', true);
          }
        };

        const fileInput = panel.querySelector('#gsImportFile');
        panel.querySelector('#gsImportBtn').onclick = () => {
          fileInput.value = '';
          fileInput.click();
        };
        fileInput.onchange = async () => {
          const file = fileInput.files?.[0];
          if (!file) return;
          try {
            const text = await file.text();
            const result = window.LibraryBackup.parseAndValidateBackup(text);
            const importMode = panel.querySelector('#gsImportMode')?.value === 'replace' ? 'replace' : 'merge';
            const nextLib = window.LibraryBackup.mergeLibraries(readLibrary(), result.library, importMode);
            writeLibrary(nextLib);
            if (result.preferences) {
              Object.assign(prefs, result.preferences);
              save();
              start.value = prefs.start;
              panel.querySelector('#gsResume').checked = Boolean(prefs.resume);
              panel.querySelector('#gsRotate').checked = Boolean(prefs.rotate);
              modeSelect.value = prefs.streamMode;
              if (allow4k && !isMobile) allow4k.checked = prefs.allow4kOnPc !== false;
              panel.querySelector('#gsAutoSubs').checked = Boolean(prefs.autoSubtitles);
            }
            const verb = importMode === 'replace' ? 'Replaced library with' : 'Merged';
            setStatus(`${verb} ${result.summary.saved} saved titles, ${result.summary.watchedMovies} watched movies, ${result.summary.shows} shows, and ${result.summary.collections} custom lists.`);
          } catch (err) {
            setStatus(err?.message || 'Could not read backup file.', true);
          }
        };
      }

      panel.querySelector('#gsSetup').onclick = () => { panel.close(); setup(); };
      panel.querySelector('.gs-done').onclick = () => panel.close();
      panel.showModal();
    };

    if (root && location.hash === '#setup') {
      history.replaceState(null, '', '/#sports');
      setup();
    } else if (landing && prefs.start === 'ask') {
      panel.innerHTML = brand + `
        <h2 id="gsTitle">What do you want to watch?</h2>
        <button id="gsMovies"><strong>Movies &amp; shows</strong><span>Browse titles or pick up where you left off</span></button>
        <button id="gsSports"><strong>Sports</strong><span>Follow teams and watch live games</span></button>
        <label>Remember my choice<input type="checkbox" checked></label>`;
      panel.oncancel = event => event.preventDefault();
      function choose(section) {
        if (panel.querySelector('input').checked) { prefs.start = section; save(); }
        if (section === 'movies') return location.replace('/movies.html');
        panel.close();
        setup();
      }
      panel.querySelector('#gsMovies').onclick = () => choose('movies');
      panel.querySelector('#gsSports').onclick = () => choose('sports');
      panel.showModal();
    }
  });
})();
