'use strict';

(() => {
  const PANEL_ID = 'boxingDatabasePanel';
  const NAV_ATTR = 'data-boxing-nav';
  const state = { loaded:false, loading:false, error:'', upcoming:[], results:[], date:'', selected:null };

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const initials = (name) => String(name || '').trim().split(/\s+/).filter(Boolean).slice(0,2).map((p) => p[0]).join('').toUpperCase() || 'BX';
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  function ensureStyles(){
    if(document.getElementById('boxing-strict-layout-style')) return;
    const s=document.createElement('style'); s.id='boxing-strict-layout-style'; s.textContent=`
      #${PANEL_ID}{display:none!important}
      body.boxing-active #${PANEL_ID}{display:block!important}
      body.boxing-active .main-view-tabs{display:none!important}
    `; document.head.appendChild(s);
  }
  function mountPanel(){
    let panel=document.getElementById(PANEL_ID); if(panel) return panel;
    const main=document.getElementById('dashboardMain'); if(!main) return null;
    panel=el('section','sport-match-panel'); panel.id=PANEL_ID; panel.hidden=true;
    panel.innerHTML='<div class="sport-match-shell"></div>'; main.append(panel); return panel;
  }
  function mountNav(){
    for(const sidebar of [document.querySelector('.league-sidebar'),document.getElementById('mobileSportsDrawer')]){
      if(!sidebar || sidebar.querySelector(`[${NAV_ATTR}]`)) continue;
      const b=el('button','league-link'); b.type='button'; b.dataset.boxingNav='true'; b.setAttribute(NAV_ATTR,'true');
      b.innerHTML='<span class="league-mark">🥊</span><span>Boxing</span>';
      const motor=sidebar.querySelector('.motorsports-sport-link'); if(motor) motor.after(b); else sidebar.append(b);
    }
  }
  async function api(method,args=[]){
    const r=await fetch('/api/call',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({method,args})});
    const p=await r.json().catch(()=>null); if(!r.ok||p?.ok===false) throw new Error(p?.error||p?.message||'Boxing data request failed.'); return p;
  }
  async function load(force=false){
    if(state.loading)return; state.loading=true; state.error=''; render();
    try{
      const [u,r]=await Promise.all([api('boxing:upcoming',[30]),api('boxing:results',[14])]);
      state.upcoming=Array.isArray(u?.data)?u.data:[]; state.results=Array.isArray(r?.data)?r.data:[]; state.loaded=true;
      if(force) state.date='';
    }catch(e){state.error=String(e?.message||e||'Could not load boxing data.');}
    finally{state.loading=false;render();}
  }
  function dates(){
    const values=[...state.upcoming,...state.results].map((f)=>f.date).filter(Boolean);
    return [...new Set(values)].sort();
  }
  function dateLabel(value,long=false){const d=new Date(`${value}T12:00:00`);if(!Number.isFinite(d.getTime()))return 'Date TBA';return new Intl.DateTimeFormat(undefined,long?{weekday:'long',month:'long',day:'numeric',year:'numeric'}:{weekday:'short',month:'short',day:'numeric'}).format(d);}
  function timeLabel(value){const d=new Date(value||'');return Number.isFinite(d.getTime())?new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'}).format(d):'TBA';}
  function startMs(f){const d=new Date(f?.startTimeUtc||`${f?.date||''}T12:00:00`);return Number.isFinite(d.getTime())?d.getTime():0;}
  function live(f){if(f?.live)return true;const t=startMs(f);return !!t&&!f.finished&&Date.now()>=t&&Date.now()-t<5*60*60*1000;}
  function filtered(){const q=String(document.getElementById('boxingStrictSearch')?.value||'').trim().toLowerCase();const list=[...state.upcoming,...state.results].filter((f)=>!state.date||f.date===state.date);if(!q)return list;return list.filter((f)=>[f.fighterA,f.fighterB,f.eventName,f.weightClass,f.title].filter(Boolean).join(' ').toLowerCase().includes(q));}
  function imageNode(person,cls){
    const name=person?.name||''; const url=person?.headshot||'';
    if(url && /^https?:\/\//i.test(url)){const img=el('img',cls);img.src=url;img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';img.onerror=()=>{if(img.isConnected)img.replaceWith(el('span',`${cls} sport-match-person-fallback`,initials(name)));};return img;}
    return el('span',`${cls} sport-match-person-fallback`,initials(name));
  }
  function person(name,record='',headshot=''){return {name,record,headshot};}
  function makeAction(fight,watchEnabled){
    const row=el('div','sport-match-actions');
    const open=el('button','sport-match-btn','OPEN FIGHT ↗');open.type='button';open.onclick=(e)=>{e.stopPropagation();openDetails(fight);};row.append(open);
    const watch=el('button','sport-match-btn watch',live(fight)?'WATCH LIVE':'WATCH');watch.type='button';watch.disabled=!watchEnabled;watch.title=watchEnabled?'Watch the live boxing stream':'Available when this fight is live';watch.onclick=(e)=>{e.stopPropagation();if(watchEnabled)watchFight(fight,watch);};row.append(watch);return row;
  }
  async function watchFight(fight,button){
    button.disabled=true;button.textContent='CHECKING…';
    try{const r=await fetch('/api/stream/resolve',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({game:{...fight,sport:'boxing',league:'Boxing',state:'in'}})});const p=await r.json().catch(()=>null);if(!r.ok||!p?.ok)throw new Error(p?.message||p?.error||'No compatible live stream was found.');const url=p.streamUrl||p.url||p.playbackUrl;if(!url)throw new Error('No compatible live stream was returned.');window.open(url,'_blank','noopener,noreferrer');}
    catch(e){button.disabled=false;button.textContent='NO STREAM';button.title=String(e?.message||e);return;} button.disabled=false;button.textContent='WATCH LIVE';
  }
  function featured(fight){
    const card=el('article','sport-match-featured');
    const top=el('div','sport-match-featured-top');const kicker=el('div','sport-match-kicker');kicker.append(el('span','sport-match-kicker-dot'),el('span','',live(fight)?'LIVE NOW':'UPCOMING MATCHUP'));top.append(kicker,el('span','sport-match-featured-meta',fight.weightClass||'Boxing'));card.append(top);
    const matchup=el('div','sport-match-featured-matchup');
    const left=el('div','sport-match-person');left.append(imageNode(person(fight.fighterA,fight.fighterARecord,fight.fighterAHeadshot),'sport-match-person-icon'),el('span','sport-match-person-name',fight.fighterA),el('span','sport-match-person-record',fight.fighterARecord||''));
    const center=el('div','sport-match-center');center.append(el('span','sport-match-vs','VS'),el('span',`sport-match-time-pill${live(fight)?' live':''}`,live(fight)?'LIVE':` ${timeLabel(fight.startTimeUtc)}`));
    const right=el('div','sport-match-person');right.append(imageNode(person(fight.fighterB,fight.fighterBRecord,fight.fighterBHeadshot),'sport-match-person-icon'),el('span','sport-match-person-name',fight.fighterB),el('span','sport-match-person-record',fight.fighterBRecord||''));
    matchup.append(left,center,right);card.append(matchup,makeAction(fight,live(fight)));return card;
  }
  function detailCard(fight){
    const card=el('article','sport-match-card');
    const top=el('div','sport-match-card-top');top.append(el('div','sport-match-card-time',timeLabel(fight.startTimeUtc)),(()=>{const b=el('button','sport-match-btn sport-match-card-open','OPEN FIGHT ↗');b.type='button';b.onclick=()=>openDetails(fight);return b;})(),el('div','sport-match-card-meta',fight.weightClass||'BOXING'));card.append(top);
    const players=el('div','sport-match-player-list');
    for(const [idx,f] of [[0,person(fight.fighterA,fight.fighterARecord,fight.fighterAHeadshot)],[1,person(fight.fighterB,fight.fighterBRecord,fight.fighterBHeadshot)]]){const row=el('div','sport-match-player-row');row.append(el('span','sport-match-star','☆'),imageNode(f,'sport-match-row-icon'),el('span','sport-match-row-name',f.name),el('span','sport-match-row-record',f.record||''));players.append(row);}
    card.append(players);const watch=el('button','sport-match-btn watch sport-match-card-watch',live(fight)?'WATCH':'WATCH');watch.type='button';watch.disabled=!live(fight);watch.onclick=()=>{if(live(fight))watchFight(fight,watch);};card.append(watch);return card;
  }
  function openDetails(fight){
    state.selected=fight;let overlay=document.getElementById('boxingStrictDetail');
    if(!overlay){overlay=el('div','sport-match-detail');overlay.id='boxingStrictDetail';overlay.hidden=true;const panel=el('div','sport-match-detail-panel');const head=el('div','sport-match-detail-head');const title=el('strong');const close=el('button','sport-match-detail-close','×');close.type='button';head.append(title,close);const body=el('div','sport-match-detail-body');panel.append(head,body);overlay.append(panel);document.body.append(overlay);close.onclick=()=>overlay.hidden=true;overlay.onclick=(e)=>{if(e.target===overlay)overlay.hidden=true;};}
    overlay.querySelector('strong').textContent=fight.eventName||'Boxing Fight';const body=overlay.querySelector('.sport-match-detail-body');body.replaceChildren();
    const matchup=el('div','sport-match-featured-matchup');for(const p of [person(fight.fighterA,fight.fighterARecord,fight.fighterAHeadshot),person(fight.fighterB,fight.fighterBRecord,fight.fighterBHeadshot)]){const box=el('div','sport-match-person');box.append(imageNode(p,'sport-match-person-icon'),el('span','sport-match-person-name',p.name),el('span','sport-match-person-record',p.record||''));matchup.append(box);if(matchup.childElementCount===1)matchup.append(el('div','sport-match-center','VS'));}body.append(matchup);
    const grid=el('div','sport-match-detail-grid');[['DATE',dateLabel(fight.date,true)],['TIME',timeLabel(fight.startTimeUtc)],['WEIGHT CLASS',fight.weightClass||'Not listed'],['ROUNDS',fight.rounds?`${fight.rounds} ROUNDS`:'Not listed'],['VENUE',fight.venue||'TBA'],['LOCATION',fight.location||'TBA'],['BROADCAST',fight.broadcast||'Not listed'],['RESULT',fight.finished?(fight.winner?`${fight.winner}${fight.method?' · '+fight.method:''}`:'Final'): 'Upcoming']].forEach(([a,b])=>{const x=el('div','sport-match-detail-item');x.append(el('span','',a),el('strong','',b));grid.append(x);});body.append(grid,makeAction(fight,live(fight)));overlay.hidden=false;
  }
  function render(){
    const panel=mountPanel();const root=panel?.querySelector('.sport-match-shell');if(!root)return;ensureStyles();
    if(state.loading){root.replaceChildren(el('div','sport-match-empty','Loading boxing matchups…'));return;}if(state.error){root.replaceChildren(el('div','sport-match-empty',state.error));return;}
    const keys=dates();if(!state.date){const future=keys.find((d)=>new Date(`${d}T23:59:59`).getTime()>=Date.now());state.date=future||keys[0]||'';}if(!keys.includes(state.date)&&keys.length)state.date=keys[0];
    root.replaceChildren();
    const search=el('div','sport-match-search');const searchBox=el('div','sport-match-search-box');searchBox.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>';const input=el('input');input.id='boxingStrictSearch';input.placeholder='Search players, teams, or games';input.value='';searchBox.append(input);search.append(searchBox);root.append(search);
    const datebar=el('div','sport-match-datebar');const idx=keys.indexOf(state.date);const prev=el('button','','‹');const label=el('div','sport-match-date-label',state.date?dateLabel(state.date,true):'No scheduled fights');const next=el('button','','›');prev.disabled=idx<=0;next.disabled=idx<0||idx>=keys.length-1;prev.onclick=()=>{if(idx>0){state.date=keys[idx-1];render();}};next.onclick=()=>{if(idx>=0&&idx<keys.length-1){state.date=keys[idx+1];render();}};datebar.append(prev,label,next);root.append(datebar);
    const list=filtered();const upcoming=list.filter((f)=>!f.finished).sort((a,b)=>startMs(a)-startMs(b));const results=list.filter((f)=>f.finished).sort((a,b)=>startMs(b)-startMs(a));const featuredFight=upcoming.find((f)=>live(f))||upcoming[0]||results[0];if(featuredFight)root.append(featured(featuredFight));
    const others=upcoming.filter((f)=>f!==featuredFight);if(others.length){root.append(el('div','sport-match-section-label','Upcoming matchups'));others.forEach((f)=>root.append(detailCard(f)));}if(results.length){root.append(el('div','sport-match-section-label','Results'));results.forEach((f)=>root.append(detailCard(f)));}if(!featuredFight&&!results.length)root.append(el('div','sport-match-empty','No boxing matchups are available for this date.'));root.append(el('div','sport-match-source','Boxerbook · free open boxing data · no API key required'));
    input.addEventListener('input',()=>{const q=input.value.toLowerCase().trim();root.querySelectorAll('.sport-match-card').forEach((card)=>{card.hidden=!!q&&!card.textContent.toLowerCase().includes(q);});});
  }
  function show(){const panel=mountPanel();if(!panel)return;document.querySelectorAll('.dashboard-main>.home-view-panel').forEach((p)=>{if(p!==panel)p.hidden=true;});document.querySelector('.main-view-tabs')?.style.setProperty('display','none','important');panel.hidden=false;document.body.classList.add('boxing-active');document.querySelectorAll(`[${NAV_ATTR}]`).forEach((b)=>b.classList.add('active'));if(!state.loaded)load();else render();}
  function hide(){const p=document.getElementById(PANEL_ID);if(p)p.hidden=true;document.body.classList.remove('boxing-active');document.querySelectorAll(`[${NAV_ATTR}]`).forEach((b)=>b.classList.remove('active'));}
  function bind(){document.addEventListener('click',(e)=>{const b=e.target.closest(`[${NAV_ATTR}]`);if(b){e.preventDefault();e.stopPropagation();show();return;}if(e.target.closest('.league-link,.main-view-tab,.motorsports-sport-link,.rail-btn')&&!e.target.closest(`[${NAV_ATTR}]`))hide();},true);}
  function boot(){ensureStyles();mountNav();mountPanel();bind();}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
