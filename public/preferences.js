(() => {
  const key = 'glass-preferences-v1';
  const libKey = 'glass-movie-library-v1';
  const prefs = window.glassOptions = {
    start: 'ask',
    theme: 'dark',
    resume: true,
    rotate: true,
    streamMode: 'best',
    allow4kOnPc: true,
    autoSubtitles: false,
    gameNight: { enabled: true, leadMinutes: 15, autoOpenMini: false },
    sports: { spoilerFree: false, scoreboardDelaySeconds: 0, clutchAlerts: true, clutchAutoSwitch: false }
  };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem(key))); } catch {}
  if (!['dark', 'light', 'system'].includes(prefs.theme)) prefs.theme = 'dark';
  if (!['best', 'hdr', 'mp4', 'fast'].includes(prefs.streamMode)) prefs.streamMode = 'best';
  if (typeof prefs.allow4kOnPc !== 'boolean') prefs.allow4kOnPc = true;
  if (typeof prefs.autoSubtitles !== 'boolean') prefs.autoSubtitles = false;
  if (!prefs.gameNight || typeof prefs.gameNight !== 'object') {
    prefs.gameNight = { enabled: true, leadMinutes: 15, autoOpenMini: false };
  }
  if (![5, 10, 15, 30].includes(Number(prefs.gameNight.leadMinutes))) prefs.gameNight.leadMinutes = 15;
  if (!prefs.sports || typeof prefs.sports !== 'object') {
    prefs.sports = { spoilerFree: false, scoreboardDelaySeconds: 0, clutchAlerts: true, clutchAutoSwitch: false };
  }
  if (![0, 15, 30, 60, 120].includes(Number(prefs.sports.scoreboardDelaySeconds))) prefs.sports.scoreboardDelaySeconds = 0;

  function resolveTheme(pref = prefs.theme) {
    if (pref === 'light' || pref === 'dark') return pref;
    try {
      return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  }

  function applyTheme(pref = prefs.theme, emit = true) {
    const preference = ['dark', 'light', 'system'].includes(pref) ? pref : 'dark';
    const resolved = resolveTheme(preference);
    document.documentElement.setAttribute('data-theme', resolved);
    document.documentElement.setAttribute('data-theme-preference', preference);
    if (document.body) {
      document.body.setAttribute('data-theme', resolved);
      document.body.classList.toggle('theme-light', resolved === 'light');
      document.body.classList.toggle('theme-dark', resolved === 'dark');
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', resolved === 'light' ? '#f4f6fa' : '#090a0e');
    if (emit) window.dispatchEvent(new CustomEvent('glass-theme-sync', { detail: { preference, resolved } }));
  }

  applyTheme(prefs.theme, false);
  window.addEventListener('DOMContentLoaded', () => applyTheme(prefs.theme, false));
  try {
    const mql = window.matchMedia('(prefers-color-scheme: light)');
    const onSys = () => { if (prefs.theme === 'system') applyTheme('system', true); };
    if (mql.addEventListener) mql.addEventListener('change', onSys);
  } catch {}
  window.addEventListener('glass-theme-changed', (e) => {
    const nextPref = e && e.detail && e.detail.preference;
    if (['dark', 'light', 'system'].includes(nextPref) && prefs.theme !== nextPref) {
      prefs.theme = nextPref;
      save();
    }
  });
  window.addEventListener('storage', (e) => {
    if (e.key === key && e.newValue) {
      try {
        const parsed = JSON.parse(e.newValue);
        if (parsed && ['dark', 'light', 'system'].includes(parsed.theme)) {
          prefs.theme = parsed.theme;
          applyTheme(prefs.theme, true);
        }
      } catch {}
    }
  });

  function save() {
    try {
      localStorage.setItem(key, JSON.stringify(prefs));
      localStorage.setItem('glass-streams-prefs-v1', JSON.stringify(prefs));
    } catch {}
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
    const actionsSlot = root ? header.querySelector('.sc-header-actions') : null;
    const tools = document.createElement('div');
    tools.className = 'gs-tools';
    const multi = document.getElementById('sportMulti');
    if (multi && !actionsSlot) tools.append(multi);
    const open = document.createElement('button');
    open.type = 'button';
    open.id = 'gsOpen';
    open.title = 'Options';
    open.setAttribute('aria-label', 'Options');
    open.setAttribute('aria-haspopup', 'dialog');
    open.innerHTML = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 7h4m5 0h9M3 17h10m5 0h3"/><circle cx="9" cy="7" r="2.5"/><circle cx="15" cy="17" r="2.5"/></svg><span>Options</span>';
    if (actionsSlot) {
      actionsSlot.append(open);
    } else {
      tools.append(open);
      header.append(tools);
    }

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
          <label>Color theme<select id="gsTheme">
            <option value="dark">Dark</option>
            <option value="light">Light</option>
            <option value="system">Use device setting</option>
          </select></label>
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
        <div class="gs-section">
          <div class="gs-section-title">Game Night Mode</div>
          <label>Favorite team game alerts<input type="checkbox" id="gsGnEnabled"></label>
          <label>Alert before start<select id="gsGnLead">
            <option value="5">5 minutes</option>
            <option value="10">10 minutes</option>
            <option value="15">15 minutes</option>
            <option value="30">30 minutes</option>
          </select></label>
          <label>Auto-open in mini player<input type="checkbox" id="gsGnAutoOpen"></label>
        </div>
        <div class="gs-section">
          <div class="gs-section-title">Sports Experience</div>
          <label>Spoiler-free mode (hide scores)<input type="checkbox" id="gsSpoilerFree"></label>
          <label>Scoreboard delay<select id="gsScoreDelay">
            <option value="0">Live (0s)</option>
            <option value="15">15 seconds</option>
            <option value="30">30 seconds</option>
            <option value="60">60 seconds</option>
            <option value="120">2 minutes</option>
          </select></label>
          <label>Clutch Mode close-game alerts<input type="checkbox" id="gsClutchAlerts"></label>
          <label>Auto-switch to critical clutch games<input type="checkbox" id="gsClutchAuto"></label>
        </div>
        <div class="gs-section">
          <div class="gs-section-title">Mode &amp; Social</div>
          <div class="gs-btn-row">
            <button type="button" id="gsOpenProfiles" class="gs-compact">Profiles</button>
            <button type="button" id="gsOpenWatchParty" class="gs-compact">Watch Party</button>
            <button type="button" id="gsToggleTvMode" class="gs-compact">TV Mode: ${window.GlassTvMode?.isEnabled?.() ? 'On' : 'Off'}</button>
          </div>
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

      const themeSel = panel.querySelector('#gsTheme');
      if (themeSel) {
        themeSel.value = prefs.theme || 'dark';
        themeSel.onchange = () => {
          prefs.theme = themeSel.value;
          save();
          applyTheme(prefs.theme, true);
        };
      }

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

      const gnEnabled = panel.querySelector('#gsGnEnabled');
      const gnLead = panel.querySelector('#gsGnLead');
      const gnAuto = panel.querySelector('#gsGnAutoOpen');
      if (gnEnabled) {
        gnEnabled.checked = prefs.gameNight.enabled !== false;
        gnEnabled.onchange = () => {
          prefs.gameNight.enabled = gnEnabled.checked;
          save();
          window.dispatchEvent(new Event('glass-preferences-updated'));
        };
      }
      if (gnLead) {
        gnLead.value = String(prefs.gameNight.leadMinutes || 15);
        gnLead.onchange = () => {
          prefs.gameNight.leadMinutes = Number(gnLead.value) || 15;
          save();
          window.dispatchEvent(new Event('glass-preferences-updated'));
        };
      }
      if (gnAuto) {
        gnAuto.checked = Boolean(prefs.gameNight.autoOpenMini);
        gnAuto.onchange = () => {
          prefs.gameNight.autoOpenMini = gnAuto.checked;
          save();
          window.dispatchEvent(new Event('glass-preferences-updated'));
        };
      }

      const spFree = panel.querySelector('#gsSpoilerFree');
      const spDelay = panel.querySelector('#gsScoreDelay');
      const clAlerts = panel.querySelector('#gsClutchAlerts');
      const clAuto = panel.querySelector('#gsClutchAuto');
      if (spFree) {
        spFree.checked = Boolean(prefs.sports.spoilerFree);
        spFree.onchange = () => { prefs.sports.spoilerFree = spFree.checked; save(); window.dispatchEvent(new Event('glass-preferences-updated')); };
      }
      if (spDelay) {
        spDelay.value = String(prefs.sports.scoreboardDelaySeconds || 0);
        spDelay.onchange = () => { prefs.sports.scoreboardDelaySeconds = Number(spDelay.value) || 0; save(); window.dispatchEvent(new Event('glass-preferences-updated')); };
      }
      if (clAlerts) {
        clAlerts.checked = prefs.sports.clutchAlerts !== false;
        clAlerts.onchange = () => { prefs.sports.clutchAlerts = clAlerts.checked; save(); window.dispatchEvent(new Event('glass-preferences-updated')); };
      }
      if (clAuto) {
        clAuto.checked = Boolean(prefs.sports.clutchAutoSwitch);
        clAuto.onchange = () => { prefs.sports.clutchAutoSwitch = clAuto.checked; save(); window.dispatchEvent(new Event('glass-preferences-updated')); };
      }

      const openProfilesBtn = panel.querySelector('#gsOpenProfiles');
      if (openProfilesBtn) {
        openProfilesBtn.onclick = () => { panel.close(); window.GlassProfiles?.open?.(); };
      }
      const openPartyBtn = panel.querySelector('#gsOpenWatchParty');
      if (openPartyBtn) {
        openPartyBtn.onclick = () => { panel.close(); window.GlassWatchParty?.open?.(); };
      }
      const toggleTvBtn = panel.querySelector('#gsToggleTvMode');
      if (toggleTvBtn) {
        toggleTvBtn.onclick = () => {
          panel.close();
          window.GlassTvMode?.toggle?.();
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
