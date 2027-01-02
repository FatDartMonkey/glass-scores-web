'use strict';

(() => {
  const U = window.GlassMovieSmartUtils || null;
  if (!U) return;
  const isMiniEmbed = new URLSearchParams(location.search).get('mini') === '1';
  if (isMiniEmbed) return;

  const PREFS_KEY = 'gs-av-prefs-v1';
  const stage = document.querySelector('.video-stage');
  const headerControls = document.querySelector('#playerHeader .controls');
  const video = document.getElementById('playerVideo');
  if (!stage || !headerControls || !video) return;

  let prefs = loadPrefs();
  let audioCtx = null;
  let delayNode = null;
  let audioGraphReady = false;
  let audioDelayBlocked = false;

  function loadPrefs() {
    try {
      return U.normalizeAVPrefs(JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'));
    } catch (_) {
      return U.normalizeAVPrefs({});
    }
  }

  function savePrefs() {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (_) {}
  }

  // Apply subtitle cue styling dynamically
  let styleEl = document.getElementById('gsSubCustomStyle');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'gsSubCustomStyle';
    document.head.appendChild(styleEl);
  }

  function applySubtitleStyles() {
    const fontMap = {
      sans: '"Segoe UI", system-ui, -apple-system, sans-serif',
      serif: 'Georgia, "Times New Roman", serif',
      mono: '"SF Mono", Consolas, monospace'
    };
    const sizeMap = { sm: '0.9em', md: '1.08em', lg: '1.3em', xl: '1.55em' };
    const bg = `rgba(0, 0, 0, ${prefs.subtitleBgOpacity.toFixed(2)})`;
    styleEl.textContent = `
      #playerVideo::cue {
        font-family: ${fontMap[prefs.subtitleFont] || fontMap.sans};
        font-size: ${sizeMap[prefs.subtitleSize] || sizeMap.md};
        color: ${prefs.subtitleColor};
        background: ${bg};
        text-shadow: 0 2px 6px rgba(0, 0, 0, 0.9);
      }
    `;
    try {
      const tracks = video.textTracks || [];
      for (let i = 0; i < tracks.length; i += 1) {
        const cues = tracks[i].cues || [];
        for (let j = 0; j < cues.length; j += 1) {
          const cue = cues[j];
          if ('line' in cue) {
            if (prefs.subtitlePosition === 'top') cue.line = 12;
            else if (prefs.subtitlePosition === 'higher') cue.line = 78;
            else cue.line = 'auto';
          }
        }
      }
    } catch (_) {}
  }

  let lastAppliedOffset = 0;
  function applySubtitleOffset(nextOffset) {
    const delta = nextOffset - lastAppliedOffset;
    if (!delta) return;
    lastAppliedOffset = nextOffset;
    try {
      const tracks = video.textTracks || [];
      for (let i = 0; i < tracks.length; i += 1) {
        const cues = tracks[i].cues || [];
        for (let j = 0; j < cues.length; j += 1) {
          const c = cues[j];
          c.startTime = Math.max(0, c.startTime + delta);
          c.endTime = Math.max(c.startTime + 0.1, c.endTime + delta);
        }
      }
    } catch (_) {}
  }

  function applyAudioDelay(ms) {
    if (audioDelayBlocked) return false;
    if (!ms && !audioGraphReady) return true;
    try {
      if (!audioGraphReady) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) { audioDelayBlocked = true; return false; }
        audioCtx = new Ctx();
        const source = audioCtx.createMediaElementSource(video);
        delayNode = audioCtx.createDelay(1.0);
        source.connect(delayNode);
        delayNode.connect(audioCtx.destination);
        audioGraphReady = true;
      }
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      delayNode.delayTime.value = Math.max(0, Math.min(1, ms / 1000));
      return true;
    } catch (_) {
      audioDelayBlocked = true;
      return false;
    }
  }

  // Header A/V toggle button
  const btn = document.createElement('button');
  btn.id = 'gsAvPrefsBtn';
  btn.type = 'button';
  btn.className = 'nav-pill-btn';
  btn.title = 'Audio & Subtitle Preferences';
  btn.setAttribute('aria-label', 'Audio and subtitle preferences');
  btn.setAttribute('aria-pressed', 'false');
  btn.textContent = 'A/V';
  const techBtn = document.getElementById('techInfoBtn');
  if (techBtn) headerControls.insertBefore(btn, techBtn);
  else headerControls.appendChild(btn);

  const panel = document.createElement('aside');
  panel.id = 'gsAvPrefsPanel';
  panel.className = 'gs-av-panel';
  panel.setAttribute('aria-label', 'Audio and subtitle settings');
  panel.hidden = true;

  function renderPanel() {
    panel.replaceChildren();
    const head = document.createElement('div');
    head.className = 'gs-av-head';
    const title = document.createElement('strong');
    title.textContent = 'Audio & Subtitles';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'gs-av-close';
    closeBtn.setAttribute('aria-label', 'Close');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => {
      panel.hidden = true;
      btn.setAttribute('aria-pressed', 'false');
    });
    head.append(title, closeBtn);
    panel.appendChild(head);

    const makeSelect = (label, options, value, onChange) => {
      const row = document.createElement('label');
      row.className = 'gs-av-row';
      const span = document.createElement('span');
      span.textContent = label;
      const sel = document.createElement('select');
      for (const [val, text] of options) {
        const opt = document.createElement('option');
        opt.value = String(val);
        opt.textContent = text;
        sel.appendChild(opt);
      }
      sel.value = String(value);
      sel.addEventListener('change', () => onChange(sel.value));
      row.append(span, sel);
      panel.appendChild(row);
    };

    makeSelect('Preferred audio', [
      ['eng', 'English'], ['spa', 'Spanish'], ['fre', 'French'], ['jpn', 'Japanese'], ['kor', 'Korean'], ['ger', 'German']
    ], prefs.audioLang, (v) => { prefs.audioLang = v; savePrefs(); });

    makeSelect('Preferred subtitles', [
      ['eng', 'English'], ['spa', 'Spanish'], ['fre', 'French'], ['jpn', 'Japanese'], ['kor', 'Korean'], ['ger', 'German']
    ], prefs.subtitleLang, (v) => { prefs.subtitleLang = v; savePrefs(); });

    makeSelect('Subtitle font', [
      ['sans', 'Sans-serif'], ['serif', 'Serif'], ['mono', 'Monospace']
    ], prefs.subtitleFont, (v) => { prefs.subtitleFont = v; savePrefs(); applySubtitleStyles(); });

    makeSelect('Subtitle size', [
      ['sm', 'Small'], ['md', 'Medium'], ['lg', 'Large'], ['xl', 'Extra large']
    ], prefs.subtitleSize, (v) => { prefs.subtitleSize = v; savePrefs(); applySubtitleStyles(); });

    makeSelect('Text color', [
      ['#ffffff', 'White'], ['#ffe066', 'Yellow'], ['#7cd6ff', 'Cyan']
    ], prefs.subtitleColor, (v) => { prefs.subtitleColor = v; savePrefs(); applySubtitleStyles(); });

    makeSelect('Background box', [
      ['0', 'None'], ['0.45', 'Soft (45%)'], ['0.65', 'Medium (65%)'], ['0.85', 'Solid (85%)']
    ], prefs.subtitleBgOpacity, (v) => { prefs.subtitleBgOpacity = Number(v); savePrefs(); applySubtitleStyles(); });

    makeSelect('Position', [
      ['bottom', 'Bottom'], ['higher', 'Higher'], ['top', 'Top']
    ], prefs.subtitlePosition, (v) => { prefs.subtitlePosition = v; savePrefs(); applySubtitleStyles(); });

    // Subtitle sync offset stepper
    const syncRow = document.createElement('div');
    syncRow.className = 'gs-av-row';
    const syncLbl = document.createElement('span');
    syncLbl.textContent = 'Subtitle sync';
    const syncCtrl = document.createElement('div');
    syncCtrl.className = 'gs-av-stepper';
    const minus = document.createElement('button'); minus.type = 'button'; minus.textContent = '−';
    const read = document.createElement('span'); read.textContent = `${prefs.subtitleOffsetSec >= 0 ? '+' : ''}${prefs.subtitleOffsetSec.toFixed(2)}s`;
    const plus = document.createElement('button'); plus.type = 'button'; plus.textContent = '+';
    minus.addEventListener('click', () => {
      prefs.subtitleOffsetSec = Math.max(-15, Math.round((prefs.subtitleOffsetSec - 0.25) * 4) / 4);
      read.textContent = `${prefs.subtitleOffsetSec >= 0 ? '+' : ''}${prefs.subtitleOffsetSec.toFixed(2)}s`;
      savePrefs();
      applySubtitleOffset(prefs.subtitleOffsetSec);
    });
    plus.addEventListener('click', () => {
      prefs.subtitleOffsetSec = Math.min(15, Math.round((prefs.subtitleOffsetSec + 0.25) * 4) / 4);
      read.textContent = `${prefs.subtitleOffsetSec >= 0 ? '+' : ''}${prefs.subtitleOffsetSec.toFixed(2)}s`;
      savePrefs();
      applySubtitleOffset(prefs.subtitleOffsetSec);
    });
    syncCtrl.append(minus, read, plus);
    syncRow.append(syncLbl, syncCtrl);
    panel.appendChild(syncRow);

    // Audio delay slider
    const delayRow = document.createElement('label');
    delayRow.className = 'gs-av-row';
    const delayLbl = document.createElement('span');
    delayLbl.textContent = `Audio delay (${prefs.audioDelayMs}ms)`;
    const delaySlider = document.createElement('input');
    delaySlider.type = 'range';
    delaySlider.min = '0';
    delaySlider.max = '500';
    delaySlider.step = '25';
    delaySlider.value = String(prefs.audioDelayMs);
    const delayNote = document.createElement('p');
    delayNote.className = 'gs-av-note';
    delayNote.hidden = !audioDelayBlocked;
    delayNote.textContent = 'Audio delay requires CORS headers on this stream and is unavailable for this source.';
    delaySlider.addEventListener('input', () => {
      prefs.audioDelayMs = Number(delaySlider.value) || 0;
      delayLbl.textContent = `Audio delay (${prefs.audioDelayMs}ms)`;
      savePrefs();
      const ok = applyAudioDelay(prefs.audioDelayMs);
      delayNote.hidden = ok;
    });
    delayRow.append(delayLbl, delaySlider);
    panel.appendChild(delayRow);
    panel.appendChild(delayNote);

    // Autoplay next episode toggle
    const autoRow = document.createElement('label');
    autoRow.className = 'gs-av-row';
    const autoLbl = document.createElement('span');
    autoLbl.textContent = 'Autoplay next episode';
    const autoChk = document.createElement('input');
    autoChk.type = 'checkbox';
    autoChk.checked = prefs.autoNextEpisode;
    autoChk.addEventListener('change', () => {
      prefs.autoNextEpisode = autoChk.checked;
      savePrefs();
    });
    autoRow.append(autoLbl, autoChk);
    panel.appendChild(autoRow);
  }

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const opening = panel.hidden;
    panel.hidden = !opening;
    btn.setAttribute('aria-pressed', String(opening));
    if (opening) renderPanel();
  });

  stage.appendChild(panel);
  applySubtitleStyles();
  video.addEventListener('loadedmetadata', () => {
    lastAppliedOffset = 0;
    applySubtitleStyles();
    if (prefs.subtitleOffsetSec) applySubtitleOffset(prefs.subtitleOffsetSec);
  });

  window.GlassAVPrefs = {
    get: () => ({ ...prefs }),
    applySubtitleStyles
  };
})();
