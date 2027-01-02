'use strict';

// Transport, per-title bookmarks and player settings. The player supplies the
// active local or remote clock so this panel never has to infer Cast state.
window.attachCinemaControls = function (api) {
  const el = id => document.getElementById(id);
  const v = el('playerVideo'), panel = el('cinemaPanel'), body = el('panelBody');
  const gear = el('cinemaGear'), seek = el('videoSeek');
  if (!v || !panel || !gear) return;
  const format = api.format;
  const prefKey = 'gs-cinema-settings-v1';
  const prefs = { skip:10, look:'Standard', fit:'Fit', subs:'Standard', autoplay:true, keys:true, ends:true };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem(prefKey))); } catch {}
  let rate = 1, timer = 0, deadline = 0, toastTimer = 0, mode = 'Standard', boost = 1;
  let graph, lastTitle, page = 'Settings', customTrack, captionURL;
  let subOffset = 0, rawSubtitleText = '', activeSubLabel = '', activeSubId = '';
  let onlineSubs = [], onlineSubsKey = '', onlineSubsLoading = false, onlineSubsError = '', showAllSubLangs = false;
  let autoSubAttemptedKey = '';
  const subApi = window.GlassSubtitles;
  const paths = {
    Quality:'M3 5h18v13H3zM7 14v-4m5 4V8m5 6v-3',
    Speed:'M3 18a10 10 0 1 1 18 0M12 14l5-5M5 18h14',
    'Skip length':'M5 8a9 9 0 1 1-1 8M5 3v5h5M12 9v4l3 2',
    Bookmarks:'M6 3h12v18l-6-4-6 4z',
    'Sleep timer':'M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12z',
    'Subtitle appearance':'M3 5h18v14H3zM6 11h3m3 0h6M6 15h7m3 0h2',
    Looks:'M16 9a5 5 0 1 1-10 0 5 5 0 1 1 10 0m-2 6a5 5 0 1 1-10 0 5 5 0 1 1 10 0m6 0a5 5 0 1 1-10 0 5 5 0 1 1 10 0',
    'Video fit':'M3 5h18v14H3zM6 8l4 4m-4-1V8h3m9 8-4-4m4 1v3h-3',
    Sound:'M3 10v4m4-8v12m5-15v18m5-15v12m4-8v4',
    'Volume boost':'M3 9h4l5-4v14l-5-4H3zM15 9q3 3 0 6m3-9q6 6 0 12',
    more:'m9 5 7 7-7 7'
  };
  function icon(name) {
    const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns,'svg');
    const p = document.createElementNS(ns,'path');
    svg.setAttribute('viewBox','0 0 24 24'); svg.setAttribute('class','ico');
    svg.setAttribute('aria-hidden','true'); p.setAttribute('d',paths[name] || paths.more);
    svg.append(p); return svg;
  }
  function toast(message) {
    const n = el('cinemaToast');
    clearTimeout(toastTimer); n.textContent = message; n.hidden = false;
    toastTimer = setTimeout(() => { n.hidden = true; },3000);
  }
  function apply() {
    const looks = {Standard:'none', Cinema:'contrast(1.1) saturate(.9)', Bright:'brightness(1.2)', Vivid:'contrast(1.08) saturate(1.35)'};
    v.style.filter = looks[prefs.look] || 'none';
    v.style.objectFit = ({ Fit:'contain', Zoom:'cover', Stretch:'fill', Original:'scale-down' })[prefs.fit] || 'contain';
    v.style.setProperty('--caption-color',prefs.subs === 'Yellow' ? '#ffea72' : '#fff');
    v.style.setProperty('--caption-bg',prefs.subs === 'Clear' ? '#0002' : '#000b');
    v.style.setProperty('--caption-size',prefs.subs === 'Large' ? 'clamp(21px,3vw,58px)' : 'clamp(16px,2.2vw,42px)');
    for (const id of ['jumpBack','jumpAhead']) {
      const button = el(id);
      button.querySelector('text').textContent = prefs.skip;
      button.title = (id === 'jumpBack' ? 'Back ' : 'Forward ') + prefs.skip + ' seconds';
      button.setAttribute('aria-label',button.title);
    }
    try { localStorage.setItem(prefKey,JSON.stringify(prefs)); } catch {}
  }
  function draw() {
    const {time,duration,canSeek,tv,quality} = api.state();
    const valid = Number.isFinite(duration) && duration > 0;
    const fraction = Math.min(100,Math.max(0,Number(seek.value)/10));
    seek.style.setProperty('--played',fraction + '%');
    seek.setAttribute('aria-valuetext', valid ? format(time) + ' of ' + format(duration) : 'Live');
    el('jumpBack').disabled = el('jumpAhead').disabled = !canSeek;
    const eta = el('endsAt');
    const target = valid && prefs.ends ? new Date(Date.now()+Math.max(0,duration-time)*1000/(tv ? 1 : v.playbackRate || 1)) : null;
    const end = target ? 'Ends at ' + target.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}) : '';
    if (eta.textContent !== end) eta.textContent = end;
    const badge = el('qualityBadge');
    const value = /2160|4k|uhd/i.test(quality) ? '4K' : /1080|720|1440/.test(quality) ? 'HD' : '';
    if (badge.textContent !== value) badge.textContent = value;
    badge.hidden = !value;
  }
  function jumpTo(t) {
    const s = api.state();
    if (!s.canSeek) return;
    api.seek(Math.max(0,Math.min(t,s.duration)));
    api.reveal();
  }
  function jump(dir) { jumpTo(api.state().time + dir * prefs.skip); }
  el('jumpBack').onclick = () => jump(-1);
  el('jumpAhead').onclick = () => jump(1);
  const hover = el('hoverTime');
  function preview(f) {
    const s = api.state();
    if (!s.canSeek) return;
    f = Math.max(0,Math.min(1,f));
    hover.hidden = false;
    hover.textContent = format(f*s.duration);
    hover.style.left = 'clamp(32px,' + (100*f) + '%,calc(100% - 32px))';
  }
  seek.addEventListener('pointermove',e=>{
    const r = seek.getBoundingClientRect();
    preview((e.clientX-r.left)/r.width);
  });
  seek.addEventListener('input',()=>{ preview(seek.value/1000); draw(); });
  for (const e of ['change','pointerleave','blur','pointercancel']) seek.addEventListener(e,()=>{ hover.hidden = true; });
  function marksKey() { return 'gs-marks:' + api.state().title; }
  function marks() {
    try { const list = JSON.parse(localStorage.getItem(marksKey())); return Array.isArray(list) ? list.filter(Number.isFinite) : []; }
    catch { return []; }
  }
  function saveMarks(list) {
    try { localStorage.setItem(marksKey(),JSON.stringify(list.sort((a,b)=>a-b))); render('Bookmarks'); }
    catch { note('Your browser blocked saving bookmarks.'); }
  }
  function note(text) {
    const n = document.createElement('p'); n.textContent = text; body.append(n);
  }
  function option(label,fn,chosen,disabled = false) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label; b.onclick = fn; b.disabled = disabled;
    if (typeof chosen === 'boolean') b.setAttribute('aria-pressed',String(chosen));
    body.append(b); return b;
  }
  function tile(label,value,action,disabled=false) {
    const b = option('',action,undefined,disabled);
    const name = document.createElement('span'), val = document.createElement('strong');
    b.className = 'tile'; name.textContent = label; val.textContent = value;
    b.append(name,val,icon(label));
  }
  function choose(labels,current,fn) {
    for (const label of labels) option(String(label),()=>{fn(label);render('Settings');},label===current);
  }
  function toggle(label,key) {
    option(label + (prefs[key] ? ' · On' : ' · Off'),()=>{prefs[key]=!prefs[key];apply();draw();render(page);},prefs[key]);
  }
  function close() { panel.close(); }
  function launch(fn) { close(); fn(); }
  function setTimer(minutes) {
    clearTimeout(timer); deadline = minutes ? Date.now() + minutes*60000 : 0;
    if (minutes) timer = setTimeout(()=>{ deadline=0; api.pause(); toast('Sleep timer finished'); if (panel.open) render('Settings'); },minutes*60000);
  }
  function audioAllowed() {
    return !api.state().tv && !!window.AudioContext && v.getAttribute('src')?.startsWith('/api/movies/play/');
  }
  // Never reroute audio by default. Effects are opt-in on same-origin movies.
  async function effect(sound,level) {
    if (!audioAllowed()) return;
    try {
      if (!graph && sound === 'Standard' && level === 1) return render('Settings');
      if (!graph) {
        const ctx = new AudioContext();
        await ctx.resume();
        if (ctx.state !== 'running') throw Error();
        const eq = ctx.createBiquadFilter(), gain = ctx.createGain(), limiter = ctx.createDynamicsCompressor();
        eq.type = 'peaking'; eq.frequency.value = 2200; eq.Q.value = .8;
        eq.connect(gain); gain.connect(limiter); limiter.connect(ctx.destination);
        const src = ctx.createMediaElementSource(v);
        src.connect(eq);
        graph = {ctx,eq,gain,limiter};
      }
      await graph.ctx.resume();
      graph.eq.gain.value = sound === 'Dialogue' ? 5 : 0;
      graph.gain.gain.value = level;
      graph.limiter.threshold.value = sound === 'Night' ? -28 : -2;
      graph.limiter.ratio.value = sound === 'Night' ? 5 : 12;
      mode = sound; boost = level; render('Settings');
    } catch { note('Audio effects are unavailable on this device.'); }
  }
  function captions() {
    return Array.from(v.textTracks || []).filter(t => t.kind === 'subtitles' || t.kind === 'captions');
  }
  function selectCaption(track) {
    for (const t of captions()) t.mode = t === track ? 'showing' : 'disabled';
    el('cinemaCC').setAttribute('aria-pressed',String(!!track));
  }
  function applySubtitleText(raw, label, offsetSec = 0, id = '') {
    let vtt;
    if (subApi) vtt = subApi.toWebVTT(raw, offsetSec);
    else {
      const cleaned = String(raw || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
      vtt = /^WEBVTT\b/.test(cleaned) ? cleaned : 'WEBVTT\n\n' + cleaned.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
      if (!vtt.includes('-->')) throw Error('Invalid subtitle format');
    }
    rawSubtitleText = raw;
    activeSubLabel = label;
    activeSubId = id;
    subOffset = Math.round((Number(offsetSec) || 0) * 10) / 10;
    if (customTrack) customTrack.remove();
    if (captionURL) URL.revokeObjectURL(captionURL);
    captionURL = URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }));
    const tr = customTrack = document.createElement('track');
    tr.kind = 'subtitles';
    tr.label = label;
    tr.src = captionURL;
    tr.onload = () => { if (panel.open && page === 'Subtitles') render('Subtitles'); };
    tr.onerror = () => { tr.remove(); note('This subtitle file could not be read.'); };
    v.append(tr);
    selectCaption(tr.track);
  }
  function timeoutSignal(ms) {
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      return AbortSignal.timeout(ms);
    }
    const ctrl = new AbortController();
    setTimeout(() => ctrl.abort(), ms);
    return ctrl.signal;
  }
  async function loadOnlineSubtitle(sub, silent = false) {
    if (!sub?.url) return false;
    try {
      if (!silent) toast('Loading subtitles…');
      const res = await fetch(sub.url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: timeoutSignal(15000) });
      if (!res.ok) throw Error('HTTP ' + res.status);
      const raw = await res.text();
      applySubtitleText(raw, sub.label || 'English', 0, sub.id);
      if (!silent) toast('Subtitles: ' + (sub.label || 'Loaded'));
      return true;
    } catch {
      if (!silent) note('Could not download this subtitle track.');
      return false;
    }
  }
  async function fetchOnlineSubtitles(force = false) {
    const state = api.state();
    if (!subApi || !state.movie || !state.imdbId) return [];
    const url = subApi.subtitlesURL(state.imdbId, state.mediaType || 'movie', state.season, state.episode);
    if (!url) return [];
    if (!force && onlineSubsKey === url && (onlineSubs.length || onlineSubsLoading)) return onlineSubs;
    onlineSubsKey = url;
    onlineSubsLoading = true;
    onlineSubsError = '';
    if (panel.open && page === 'Subtitles') render('Subtitles');
    try {
      const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: timeoutSignal(15000) });
      if (!res.ok) throw Error('HTTP ' + res.status);
      const data = await res.json();
      onlineSubs = subApi.rankSubtitles(data?.subtitles || [], state.sourceHint || '', false);
      return onlineSubs;
    } catch {
      onlineSubsError = 'Could not load online subtitles right now.';
      return [];
    } finally {
      onlineSubsLoading = false;
      if (panel.open && page === 'Subtitles') render('Subtitles');
    }
  }
  el('captionFile').addEventListener('change', async event => {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file) return;
    if (file.size > 4000000) return note('Choose a subtitle file under 4 MB.');
    try {
      const raw = await file.text();
      applySubtitleText(raw, file.name, 0, 'local:' + file.name);
    } catch { note('Choose an SRT or WebVTT file with timed captions.'); }
  });
  function render(name) {
    const state = api.state();
    const live = !state.canSeek, tv = !!state.tv;
    page = name;
    el('panelTitle').textContent = page;
    el('panelBack').hidden = page === 'Settings';
    body.replaceChildren();
    body.classList.toggle('overview', page === 'Settings');
    const settings = {
      Looks:['look',['Standard','Cinema','Bright','Vivid']],
      'Video fit':['fit',['Fit','Zoom','Stretch','Original']],
      'Subtitle appearance':['subs',['Standard','Large','Yellow','Clear']]
    };
    if (page === 'Settings') {
      tile('Quality',state.quality || 'Auto',()=>launch(api.sources));
      tile('Speed',rate===1?'Normal':rate+'×',()=>render('Speed'),tv||live);
      tile('Skip length',prefs.skip+' s',()=>render('Skip length'),live);
      tile('Bookmarks',String(marks().length),()=>render('Bookmarks'),live);
      tile('Sleep timer',deadline ? Math.max(1,Math.ceil((deadline-Date.now())/60000))+' min' : 'Off',()=>render('Sleep timer'));
      tile('Subtitle appearance',prefs.subs,()=>render('Subtitle appearance'),tv);
      tile('Looks',prefs.look,()=>render('Looks'),tv);
      tile('Video fit',prefs.fit,()=>render('Video fit'),tv);
      tile('Sound',mode,()=>render('Sound'),tv);
      tile('Volume boost',boost===1?'Off':Math.round(boost*100)+'%',()=>render('Volume boost'),!audioAllowed());
      for (const name of ['Playback','Controls']) {
        const b = option(name,()=>render(name)); b.className='wide'; b.append(icon('more'));
      }
    } else if (settings[page]) {
      const [key,values] = settings[page];
      choose(values,prefs[key],value=>{ prefs[key]=value; apply(); });
    } else if (page === 'Speed') {
      choose([.5,.75,1,1.25,1.5,1.75,2].map(r=>r+'×'),rate+'×',r=>{rate=parseFloat(r); v.playbackRate=rate;draw();});
    } else if (page === 'Skip length') {
      choose([5,10,15,30,60].map(n=>n+' s'),prefs.skip+' s',value=>{prefs.skip=parseInt(value,10);apply();});
    } else if (page === 'Bookmarks') {
      const list = marks(), here = Math.floor(state.time);
      option('Add bookmark at '+format(here),()=>saveMarks([...list,here]),undefined,list.includes(here));
      if (!list.length) note('Your bookmarks for this title are saved on this device.');
      for (const time of list) {
        const line = document.createElement('div'); line.className='mark-line';
        const go = option(format(time),()=>launch(()=>jumpTo(time)));
        const remove = option('Remove',()=>saveMarks(list.filter(t=>t!==time)));
        remove.setAttribute('aria-label','Remove bookmark at '+format(time));
        line.append(go,remove); body.append(line);
      }
    } else if (page === 'Sleep timer') {
      const left=deadline?Math.ceil((deadline-Date.now())/60000):0;
      if (left) note('Playback will pause in '+left+' min.');
      choose(['Off','15 min','30 min','45 min','60 min','90 min','120 min'],left?left+' min':'Off',n=>setTimer(parseInt(n,10)||0));
    } else if (page === 'Sound') {
      if (state.movie) option('Choose audio track',()=>launch(api.audio));
      if (audioAllowed()) for (const label of ['Standard','Dialogue','Night']) option(label,()=>effect(label,boost),mode===label);
      else note('Sound profiles are available on locally playing shared movies.');
    } else if (page === 'Volume boost') {
      for (const value of [1,1.15,1.25,1.5,2]) option(value === 1?'Off':Math.round(value*100)+'%',()=>effect(mode,value),boost===value);
    } else if (page === 'Playback') {
      toggle('Show finish time','ends');
      toggle('Autoplay next episode','autoplay');
      if (state.movie) option('Audio tracks',()=>launch(api.audio));
      option('Change source',()=>launch(api.sources));
      if (!tv) option('Subtitles',()=>render('Subtitles'));
    } else if (page === 'Controls') {
      toggle('Arrow key skipping','keys');
      option('Skip length · '+prefs.skip+' s',()=>render('Skip length'));
      note('Space   Play or pause\n←  →   Skip backward or forward\nF   Fullscreen\nM   Mute\nS   Sources\nA   Audio tracks\nC   Subtitles\nG   Settings\nEsc   Close panel');
    } else if (page === 'Subtitles') {
      if (tv) note('Subtitles overlay is only shown on this device.');
      else {
        const tracks = captions();
        option('Off', () => launch(() => selectCaption(null)), !tracks.some(t => t.mode === 'showing'));
        tracks.forEach((t, i) => option(t.label || t.language || 'Track ' + (i + 1), () => launch(() => selectCaption(t)), t.mode === 'showing'));
        if (rawSubtitleText) {
          note('Timing offset: ' + (subOffset > 0 ? '+' : '') + subOffset.toFixed(1) + 's');
          const row = document.createElement('div');
          row.className = 'mark-line';
          for (const [lbl, delta] of [['-0.5s', -0.5], ['-0.1s', -0.1], ['Reset', null], ['+0.1s', 0.1], ['+0.5s', 0.5]]) {
            const b = document.createElement('button');
            b.type = 'button';
            b.textContent = lbl;
            b.onclick = () => {
              const next = delta === null ? 0 : Math.max(-15, Math.min(15, subOffset + delta));
              applySubtitleText(rawSubtitleText, activeSubLabel, next, activeSubId);
              render('Subtitles');
            };
            row.append(b);
          }
          body.append(row);
        }
        if (state.movie && state.imdbId && subApi) {
          const engList = onlineSubs.filter(s => subApi.isEnglishSub(s));
          const displayList = showAllSubLangs ? onlineSubs.slice(0, 20) : engList.slice(0, 12);
          if (onlineSubsLoading) note('Searching OpenSubtitles…');
          else if (onlineSubsError) note(onlineSubsError);
          else if (displayList.length) {
            note('Online subtitles (OpenSubtitles):');
            for (const sub of displayList) {
              option(sub.label, () => launch(() => void loadOnlineSubtitle(sub)), activeSubId === sub.id);
            }
            if (onlineSubs.length > engList.length) {
              option(showAllSubLangs ? 'Show English only' : 'Show all languages (' + onlineSubs.length + ')', () => {
                showAllSubLangs = !showAllSubLangs;
                render('Subtitles');
              });
            }
          } else {
            option('Search online subtitles', () => void fetchOnlineSubtitles(true));
          }
        }
        option('Open SRT or VTT file…', () => el('captionFile').click());
        option('Subtitle appearance', () => render('Subtitle appearance'));
      }
    }
    body.scrollTop = 0;
    if (panel.open) (body.querySelector('button:not(:disabled)') || el('panelClose')).focus({preventScroll:true});
  }
  function show(name) {
    if (panel.open) return close();
    api.hold();
    render(name);
    if (name === 'Subtitles' && !api.state().tv && api.state().imdbId) {
      void fetchOnlineSubtitles(false);
    }
    panel.showModal();
    gear.setAttribute('aria-expanded','true');
  }
  gear.onclick = ()=>show('Settings');
  el('cinemaCC').onclick = ()=>show('Subtitles');
  el('panelClose').onclick = close;
  el('panelBack').onclick = ()=>render('Settings');
  panel.addEventListener('click',e=>{
    if (e.target !== panel) return;
    const r=panel.getBoundingClientRect();
    if (e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) close();
  });
  panel.addEventListener('close',()=>{gear.setAttribute('aria-expanded','false');api.reveal();});
  document.addEventListener('keydown',event=>{
    if (event.ctrlKey || event.metaKey || event.altKey || document.querySelector('dialog[open]') ||
        /INPUT|SELECT|TEXTAREA/.test(event.target.tagName)) return;
    const key = event.key.toLowerCase();
    if (key==='g' || key==='c') {
      event.preventDefault();show(key==='g'?'Settings':'Subtitles');
    } else if (prefs.keys && (key==='arrowleft'||key==='arrowright')) {
      event.preventDefault();jump(key==='arrowleft'?-1:1);
    }
  });
  v.addEventListener('loadedmetadata',()=>{
    v.playbackRate = rate;
    if (graph?.ctx.state === 'suspended') graph.ctx.resume().catch(()=>{});
    draw();
  });
  for (const type of ['play','timeupdate','durationchange','ratechange','seeked']) v.addEventListener(type,draw);
  window.setInterval(()=>{ if (!document.hidden) draw(); },1000);
  apply(); draw();
  return {
    toast, allowNext:()=>prefs.autoplay,
    change() {
      const state = api.state();
      document.body.classList.toggle('movie-view',!!state.movie);
      if (panel.open) close();
      if (lastTitle && lastTitle !== state.title) {
        el('cinemaCC').setAttribute('aria-pressed', 'false');
        if (customTrack) { customTrack.remove(); customTrack = null; }
        if (captionURL) { URL.revokeObjectURL(captionURL); captionURL = null; }
        rawSubtitleText = ''; activeSubLabel = ''; activeSubId = ''; subOffset = 0;
        onlineSubs = []; onlineSubsKey = ''; onlineSubsError = ''; showAllSubLangs = false;
      }
      lastTitle = state.title;
      draw();
      if (state.autoSubtitles && state.movie && state.imdbId && !state.tv && subApi) {
        const key = state.imdbId + ':' + (state.season ?? '') + ':' + (state.episode ?? '');
        if (autoSubAttemptedKey !== key) {
          autoSubAttemptedKey = key;
          void fetchOnlineSubtitles(false).then(list => {
            const eng = list.find(s => subApi.isEnglishSub(s));
            if (eng && !rawSubtitleText && api.state().title === lastTitle) {
              void loadOnlineSubtitle(eng, true);
            }
          });
        }
      }
    }
  };
};
