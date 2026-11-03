'use strict';

(() => {
  const PANEL_ID = 'boxingDatabasePanel';
  const NAV_ATTR = 'data-boxing-nav';
  const state = { loaded: false, loading: false, error: '', upcoming: [], results: [], selected: null, date: '' };

  const el = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; };
  const esc = (value) => String(value ?? '').replace(/[&<>\"']/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '\"':'&quot;', "'":'&#39;' }[c]));
  const initials = (name) => String(name || '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase() || 'BX';

  function installStyles() {
    if (document.getElementById('boxing-match-card-style')) return;
    const style = document.createElement('style');
    style.id = 'boxing-match-card-style';
    style.textContent = `
      #${PANEL_ID}{padding:0 20px 42px;overflow:auto;height:100%;box-sizing:border-box}.boxing-match-shell{max-width:1500px;margin:0 auto}
      .boxing-page-head{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:20px 0 14px}.boxing-page-title{font-size:28px;font-weight:950;margin:0}.boxing-page-subtitle{font-size:12px;opacity:.6;margin-top:4px}.boxing-refresh{border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.06);color:inherit;border-radius:10px;padding:10px 14px;font-weight:850;cursor:pointer}.boxing-refresh:hover{background:rgba(255,255,255,.1)}
      .boxing-datebar{display:flex;align-items:center;justify-content:center;gap:12px;margin:0 0 16px}.boxing-datebar button{width:42px;height:42px;border-radius:10px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.05);color:inherit;font-size:20px;cursor:pointer}.boxing-date-label{min-width:190px;text-align:center;font-weight:900;font-size:15px}
      .boxing-featured{margin:0 0 14px}.boxing-section-label{font-size:11px;letter-spacing:.13em;font-weight:900;opacity:.55;text-transform:uppercase;margin:18px 0 8px}.boxing-card-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
      .boxing-match-card{min-width:0}.boxing-match-card .team-logo-fallback{font-size:12px}.boxing-match-card .card-leader-stats{min-height:0}.boxing-fighter-stat{display:flex;flex-direction:column;gap:3px}.boxing-fighter-stat .leader-label{font-size:9px}.boxing-fighter-stat .leader-name{font-size:12px}.boxing-fight-meta{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}.boxing-meta-pill{font-size:9px;font-weight:850;letter-spacing:.05em;text-transform:uppercase;border-radius:7px;padding:5px 7px;background:rgba(255,255,255,.045);border:1px solid rgba(255,255,255,.06)}.boxing-meta-pill.title{background:rgba(250,190,70,.1);border-color:rgba(250,190,70,.18);color:#f2c56b}
      .boxing-action-row{display:flex;justify-content:center;gap:8px;margin-top:11px}.boxing-action-row button{border-radius:9px;min-height:38px;padding:0 16px;font-weight:900;letter-spacing:.05em;cursor:pointer}.boxing-open-btn{border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.08);color:inherit}.boxing-watch-btn{border:1px solid rgba(70,150,255,.5);background:rgba(55,130,255,.18);color:inherit}.boxing-watch-btn:hover{background:rgba(55,130,255,.28)}.boxing-watch-btn[disabled]{opacity:.45;cursor:default}
      .boxing-status-live{color:#ff6b78}.boxing-status-final{color:#aeb4c0}.boxing-status-upcoming{color:#79c89a}.boxing-error,.boxing-empty{padding:18px;border-radius:12px;border:1px dashed rgba(255,255,255,.12);text-align:center;opacity:.7}.boxing-error{border-style:solid;background:rgba(220,70,70,.08);text-align:left;opacity:1}.boxing-error strong{display:block;margin-bottom:4px}.boxing-source{font-size:10px;opacity:.45;margin-top:14px;text-align:center}.boxing-source a{color:inherit}
      .boxing-detail{position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.7);display:grid;place-items:center;padding:16px}.boxing-detail[hidden]{display:none}.boxing-detail-panel{width:min(760px,100%);max-height:90vh;overflow:auto;background:var(--panel-bg,#11151d);border:1px solid rgba(255,255,255,.12);border-radius:16px;box-shadow:0 25px 80px rgba(0,0,0,.45)}.boxing-detail-head{display:flex;justify-content:space-between;align-items:center;padding:15px 18px;border-bottom:1px solid rgba(255,255,255,.08)}.boxing-detail-close{border:0;background:transparent;color:inherit;font-size:22px;cursor:pointer}.boxing-detail-body{padding:18px}.boxing-detail-matchup{display:grid;grid-template-columns:1fr auto 1fr;gap:15px;align-items:center;text-align:center}.boxing-detail-name{font-size:22px;font-weight:950}.boxing-detail-vs{font-size:10px;font-weight:900;opacity:.45}.boxing-detail-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:18px}.boxing-detail-item{padding:11px;border-radius:9px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.06)}.boxing-detail-item span{display:block;font-size:9px;letter-spacing:.08em;opacity:.5;font-weight:900}.boxing-detail-item strong{display:block;margin-top:3px;font-size:12px}.boxing-result-line{margin-top:14px;padding:12px;border-radius:10px;background:rgba(255,255,255,.04);text-align:center;font-weight:850}
      @media(max-width:900px){.boxing-card-grid{grid-template-columns:1fr}}@media(max-width:650px){#${PANEL_ID}{padding:0 12px 28px}.boxing-page-head{align-items:flex-start}.boxing-page-title{font-size:25px}.boxing-date-label{min-width:145px}.boxing-detail-matchup{grid-template-columns:1fr}.boxing-detail-vs{order:2}.boxing-detail-grid{grid-template-columns:1fr}}
    `;
    document.head.append(style);
  }

  function createNavLink() { const button = el('button', 'league-link boxing-nav-link'); button.type = 'button'; button.setAttribute(NAV_ATTR, 'true'); button.innerHTML = '<span class="league-mark">🥊</span><span>Boxing</span>'; return button; }
  function mountNav() {
    [document.querySelector('.league-sidebar'), document.getElementById('mobileSportsDrawer')].forEach((sidebar) => {
      if (!sidebar || sidebar.querySelector(`[${NAV_ATTR}]`)) return;
      const motorsports = sidebar.querySelector('.motorsports-sport-link'); const button = createNavLink();
      if (motorsports && motorsports.parentNode === sidebar) motorsports.after(button); else sidebar.append(button);
    });
  }
  function mountPanel() { let p = document.getElementById(PANEL_ID); if (p) return p; const main = document.getElementById('dashboardMain'); if (!main) return null; p = el('section'); p.id = PANEL_ID; p.className = 'home-view-panel'; p.hidden = true; p.innerHTML = '<div class="boxing-match-shell"></div>'; main.append(p); return p; }
  const root = () => document.querySelector(`#${PANEL_ID} .boxing-match-shell`);
  function hide() { const p = document.getElementById(PANEL_ID); if (p) p.hidden = true; document.body.classList.remove('boxing-active'); document.querySelectorAll(`[${NAV_ATTR}]`).forEach((b) => b.classList.remove('active')); }
  async function show() { const p = mountPanel(); if (!p) return; document.querySelectorAll('.dashboard-main > .home-view-panel').forEach((other) => { if (other !== p) other.hidden = true; }); const tabs = document.querySelector('.main-view-tabs'); if (tabs) tabs.style.display = 'none'; p.hidden = false; document.body.classList.add('boxing-active'); document.querySelectorAll(`[${NAV_ATTR}]`).forEach((b) => b.classList.add('active')); if (!state.loaded) await load(); else render(); }

  function bindNavigation() {
    document.addEventListener('click', (event) => {
      const boxing = event.target.closest(`[${NAV_ATTR}]`);
      if (boxing) { event.preventDefault(); event.stopPropagation(); show(); return; }
      if (state.loaded && event.target.closest('.league-link, .main-view-tab, .motorsports-sport-link, .rail-btn') && !event.target.closest(`[${NAV_ATTR}]`)) hide();
    }, true);
  }

  async function api(method, args = []) {
    const response = await fetch('/api/call', { method:'POST', credentials:'same-origin', headers:{'Content-Type':'application/json',Accept:'application/json'}, body:JSON.stringify({ method, args }) });
    const payload = await response.json().catch(() => null);
    if (!response.ok || payload?.ok === false) throw new Error(payload?.error || payload?.message || 'Boxing data request failed.');
    return payload;
  }

  async function load(force = false) {
    if (state.loading) return;
    state.loading = true; state.error = ''; render();
    try {
      const [upcoming, results] = await Promise.all([api('boxing:upcoming', [30]), api('boxing:results', [14])]);
      state.upcoming = Array.isArray(upcoming?.data) ? upcoming.data : [];
      state.results = Array.isArray(results?.data) ? results.data : [];
      state.loaded = true;
      if (force) state.date = '';
    } catch (error) { state.error = String(error?.message || error || 'Could not load boxing data.'); }
    finally { state.loading = false; render(); }
  }

  function localDateKey(value) { const d = new Date(value || ''); if (!Number.isFinite(d.getTime())) return ''; return new Intl.DateTimeFormat(undefined,{year:'numeric',month:'2-digit',day:'2-digit'}).format(d); }
  function displayDate(value) { const d = new Date(value || `${value}T12:00:00`); if (!Number.isFinite(d.getTime())) return value || 'Date TBA'; return new Intl.DateTimeFormat(undefined,{weekday:'short',month:'short',day:'numeric'}).format(d); }
  function displayDateLong(value) { const d = new Date(value || `${value}T12:00:00`); if (!Number.isFinite(d.getTime())) return value || 'Date TBA'; return new Intl.DateTimeFormat(undefined,{weekday:'long',month:'long',day:'numeric',year:'numeric'}).format(d); }
  function displayTime(value) { const d = new Date(value || ''); if (!Number.isFinite(d.getTime())) return ''; return new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'}).format(d); }
  function fightStart(fight) { const d = new Date(fight.startTimeUtc || `${fight.date}T12:00:00`); return Number.isFinite(d.getTime()) ? d : null; }
  function isLive(fight) { if (fight.live) return true; const d = fightStart(fight); if (!d || fight.finished) return false; const age = Date.now() - d.getTime(); return age >= 0 && age <= 5 * 60 * 60 * 1000; }
  function statusFor(fight) { if (fight.finished) return 'FINAL'; if (isLive(fight)) return 'LIVE NOW'; return 'UPCOMING MATCHUP'; }

  function teamRow(fighter, record = '') {
    const row = el('div','team'); const star = el('button','star-btn','☆'); star.type='button'; star.hidden=true;
    const frame = el('span','team-logo-frame card-team-logo-frame'); frame.append(el('span','team-logo-fallback',initials(fighter?.name)));
    row.append(star,frame,el('span','abbr',String(fighter?.abbr || initials(fighter?.name)).slice(0,10)),el('span','record',record),el('span','score',''));
    return row;
  }

  function actionButtons(fight, compact = false) {
    const wrap = el('div','boxing-action-row');
    const open = el('button','boxing-open-btn','OPEN MATCH ↗'); open.type='button'; open.addEventListener('click',(e)=>{e.stopPropagation();openDetails(fight);}); wrap.append(open);
    if (isLive(fight)) { const watch = el('button','boxing-watch-btn','WATCH NOW'); watch.type='button'; watch.addEventListener('click',(e)=>{e.stopPropagation();watchFight(fight,watch);}); wrap.append(watch); }
    return wrap;
  }

  async function watchFight(fight, button) {
    button.disabled = true; button.textContent = 'CHECKING…';
    try {
      const response = await fetch('/api/stream/resolve',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({game:{...fight,sport:'boxing',league:'Boxing',state:'in'}})});
      const payload = await response.json().catch(()=>null);
      if (!response.ok || !payload?.ok) throw new Error(payload?.message || payload?.error || 'No compatible live stream was found.');
      const url = payload.streamUrl || payload.url || payload.playbackUrl;
      if (!url) throw new Error('No compatible live stream was returned.');
      window.open(url,'_blank','noopener,noreferrer');
    } catch (error) { button.textContent = 'NO STREAM'; button.title = String(error?.message || error); }
    finally { window.setTimeout(()=>{button.disabled=false;if(button.textContent==='CHECKING…')button.textContent='WATCH NOW';},2500); }
  }

  function createMatchCard(fight, featured = false) {
    const card = el('article', `card boxing-match-card${featured ? ' boxing-featured-card' : ''}`);
    const top = el('div','card-top');
    const dot = el('span', `dot ${isLive(fight) ? 'live' : fight.finished ? 'break' : 'break'}`);
    const status = el('span', `status ${isLive(fight) ? 'boxing-status-live' : fight.finished ? 'boxing-status-final' : 'boxing-status-upcoming'}`, statusFor(fight));
    const tag = el('span','tag','BOXING');
    top.append(dot,status,tag);
    const time = fight.startTimeUtc ? displayTime(fight.startTimeUtc) : '';
    if (time && !fight.finished) top.append(el('span','stats-pill-hint',time));
    card.append(top);
    const away = teamRow(fight.away); const home = teamRow(fight.home);
    const center = el('div','matchup-time'); center.append(el('span','matchup-vs','VS'));
    if (!fight.finished) center.append(el('span','matchup-time-pill',time || displayDate(fight.date)));
    card.append(away,center,home);

    const leaders = el('div','card-leaders');
    const left = el('div','card-leader-side away'); left.append(el('span','card-leader-heading',fight.finished && fight.winner ? 'RESULT' : 'FIGHTER'));
    const leftStats = el('div','card-leader-stats'); const lc = el('div','leader-chip'); const lcopy=el('span','leader-copy'); lcopy.append(el('span','leader-label','SIDE A'),el('span','leader-name',fight.fighterA)); lc.append(lcopy,el('strong','leader-number',fight.finished && fight.winner === fight.fighterA ? 'W' : '')); leftStats.append(lc); left.append(leftStats);
    const right = el('div','card-leader-side home'); right.append(el('span','card-leader-heading',fight.finished && fight.winner ? 'RESULT' : 'FIGHTER'));
    const rightStats = el('div','card-leader-stats'); const rc = el('div','leader-chip'); const rcopy=el('span','leader-copy'); rcopy.append(el('span','leader-label','SIDE B'),el('span','leader-name',fight.fighterB)); rc.append(rcopy,el('strong','leader-number',fight.finished && fight.winner === fight.fighterB ? 'W' : '')); rightStats.append(rc); right.append(rightStats);
    leaders.append(left,right); card.append(leaders);

    const meta = el('div','boxing-fight-meta');
    if (fight.titleFight) meta.append(el('span','boxing-meta-pill title',fight.title || 'TITLE FIGHT'));
    if (fight.weightClass) meta.append(el('span','boxing-meta-pill',fight.weightClass));
    if (fight.rounds) meta.append(el('span','boxing-meta-pill',`${fight.rounds} ROUNDS`));
    if (fight.finished && (fight.method || fight.resultRound)) meta.append(el('span','boxing-meta-pill',`${fight.method || 'RESULT'}${fight.resultRound ? ` ${fight.resultRound}` : ''}`));
    if (fight.location) meta.append(el('span','boxing-meta-pill',fight.location));
    if (fight.broadcast) meta.append(el('span','boxing-meta-pill',fight.broadcast));
    if (meta.childElementCount) card.append(meta);
    card.append(actionButtons(fight));
    card.addEventListener('click',(event)=>{if(event.target.closest('button'))return;openDetails(fight);});
    return card;
  }

  function openDetails(fight) {
    state.selected = fight;
    let overlay = document.getElementById('boxingMatchDetail');
    if (!overlay) {
      overlay = el('div','boxing-detail'); overlay.id='boxingMatchDetail'; overlay.hidden=true;
      const panel=el('div','boxing-detail-panel'); const head=el('div','boxing-detail-head'); const title=el('strong'); title.className='boxing-detail-title'; const close=el('button','boxing-detail-close','×'); close.type='button'; head.append(title,close); const body=el('div','boxing-detail-body'); panel.append(head,body); overlay.append(panel); document.body.append(overlay); close.addEventListener('click',()=>overlay.hidden=true); overlay.addEventListener('click',(e)=>{if(e.target===overlay)overlay.hidden=true;});
    }
    const body=overlay.querySelector('.boxing-detail-body'); overlay.querySelector('.boxing-detail-title').textContent=fight.eventName || 'Boxing Match'; body.replaceChildren();
    const matchup=el('div','boxing-detail-matchup'); matchup.append(el('div','boxing-detail-name',fight.fighterA),el('div','boxing-detail-vs','VS'),el('div','boxing-detail-name',fight.fighterB)); body.append(matchup);
    if (fight.finished) body.append(el('div','boxing-result-line',fight.winner ? `${fight.winner} won${fight.method ? ` · ${fight.method}` : ''}${fight.resultRound ? ` · Round ${fight.resultRound}` : ''}` : 'Result recorded'));
    const grid=el('div','boxing-detail-grid'); [['DATE',displayDateLong(fight.date)],['TIME',fight.startTimeUtc ? displayTime(fight.startTimeUtc) : 'TBA'],['VENUE',fight.venue || 'TBA'],['LOCATION',fight.location || 'TBA'],['WEIGHT CLASS',fight.weightClass || 'Not listed'],['ROUNDS',fight.rounds ? String(fight.rounds) : 'Not listed'],['TITLE',fight.title || (fight.titleFight ? 'Title fight' : 'Non-title bout')],['BROADCAST',fight.broadcast || 'Not listed']].forEach(([label,value])=>{const item=el('div','boxing-detail-item');item.append(el('span','',label),el('strong','',value));grid.append(item);}); body.append(grid); body.append(actionButtons(fight)); overlay.hidden=false;
  }

  function dateKeys() {
    const values = [...state.upcoming.map((f)=>f.date), ...state.results.map((f)=>f.date)].filter(Boolean);
    return [...new Set(values)].sort();
  }
  function render() {
    const r=root(); if(!r)return; installStyles();
    if(state.loading){r.innerHTML='<div class="boxing-empty">Loading boxing matchups…</div>';return;}
    if(state.error){r.innerHTML=`<div class="boxing-error"><strong>Boxing data unavailable</strong>${esc(state.error)}</div>`;return;}
    const keys=dateKeys(); if(!state.date || !keys.includes(state.date)) state.date=keys[0] || '';
    const upcoming=state.upcoming.filter((f)=>!state.date || f.date===state.date); const results=state.results.filter((f)=>!state.date || f.date===state.date);
    r.replaceChildren();
    const head=el('div','boxing-page-head'); const copy=el('div'); copy.append(el('h1','boxing-page-title','Boxing'),el('div','boxing-page-subtitle','Matchups, results, live fights and streams — using the same card system as NBA and NFL.')); const refresh=el('button','boxing-refresh','REFRESH'); refresh.type='button'; refresh.addEventListener('click',()=>load(true)); head.append(copy,refresh); r.append(head);
    const datebar=el('div','boxing-datebar'); const prev=el('button','','‹'); const label=el('div','boxing-date-label',state.date ? displayDateLong(state.date) : 'No scheduled fights'); const next=el('button','','›'); prev.type=next.type='button'; const index=keys.indexOf(state.date); prev.disabled=index<=0; next.disabled=index<0||index>=keys.length-1; prev.addEventListener('click',()=>{if(index>0){state.date=keys[index-1];render();}}); next.addEventListener('click',()=>{if(index>=0&&index<keys.length-1){state.date=keys[index+1];render();}}); datebar.append(prev,label,next); r.append(datebar);
    if(!upcoming.length && !results.length){r.append(el('div','boxing-empty','No boxing matchups or results are available for this date.'));return;}
    const live=upcoming.filter(isLive); if(live.length){r.append(el('div','boxing-section-label','Live now')); const grid=el('div','boxing-card-grid'); live.forEach((f)=>grid.append(createMatchCard(f,true))); r.append(grid);}
    const future=upcoming.filter((f)=>!isLive(f)); if(future.length){r.append(el('div','boxing-section-label','Upcoming matchups')); const grid=el('div','boxing-card-grid'); future.forEach((f)=>grid.append(createMatchCard(f))); r.append(grid);}
    if(results.length){r.append(el('div','boxing-section-label','Results')); const grid=el('div','boxing-card-grid'); results.forEach((f)=>grid.append(createMatchCard(f))); r.append(grid);}
    r.append(el('div','boxing-source','Data: Boxerbook open boxing API · no API key required · data is refreshed server-side.'));
  }

  function boot(){ installStyles(); mountNav(); mountPanel(); bindNavigation(); }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
