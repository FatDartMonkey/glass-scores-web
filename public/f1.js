'use strict';
(() => {
  const PANEL_ID='f1StrictMatchPanel', NAV_SELECTOR='.motorsports-sport-link';
  const state={loaded:false,loading:false,error:'',data:null,date:'',selected:null};
  const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
  const initials=name=>String(name||'').trim().split(/\s+/).filter(Boolean).slice(0,2).map(p=>p[0]).join('').toUpperCase()||'F1';
  function mount(){let p=document.getElementById(PANEL_ID);if(p)return p;const main=document.getElementById('dashboardMain');if(!main)return null;p=el('section','sport-match-panel');p.id=PANEL_ID;p.hidden=true;p.innerHTML='<div class="sport-match-shell"><section class="featured-game" hidden></section><div class="list"></div></div>';main.append(p);return p;}
  function renameNav(){document.querySelectorAll(NAV_SELECTOR).forEach(b=>{const label=b.querySelector('span:last-child');if(label)label.textContent='Formula 1';b.title='Formula 1 schedule, race cards and live streams';});}
  async function load(force=false){if(state.loading)return;state.loading=true;state.error='';render();try{if(!window.widget||typeof window.widget.fetchMotorsportsF1!=='function')throw Error('Formula 1 data service is unavailable. Reload the page to reconnect.');const r=await window.widget.fetchMotorsportsF1(force);if(!r?.ok)throw Error(r?.error||'Formula 1 data could not be loaded.');state.data=r;state.loaded=true;}catch(e){state.error=String(e?.message||e||'Could not load Formula 1 data.');}finally{state.loading=false;render();}}
  function calendar(){const d=state.data||{},open=d.openF1||{},meetings=Array.isArray(open.meetings)?open.meetings:[];if(meetings.length)return meetings.map(m=>({id:m.meetingKey||m.id,name:m.name||'Formula 1 Grand Prix',location:m.location,country:m.country,circuit:m.circuit,startDate:m.dateStart,endDate:m.dateEnd,sessions:Array.isArray(m.sessions)?m.sessions:[],isCancelled:m.isCancelled===true}));return Array.isArray(d.calendar)?d.calendar:[];}
  function raceSession(r){return(r.sessions||[]).find(s=>/^(race|gp)$/i.test(String(s.type||s.name||'').trim()))||(r.sessions||[]).find(s=>/race/i.test(String(s.name||s.type||'')))||null;}
  function dateKey(value){const raw=String(value||'').trim();if(/^\d{4}-\d{2}-\d{2}$/.test(raw))return raw;const d=new Date(raw);if(!Number.isFinite(d.getTime()))return'';return[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');}
  function selectedDate(){return document.getElementById('dateInput')?.value||state.date||'';}
  function timeText(value){const d=new Date(value||'');return Number.isFinite(d.getTime())?d.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):'TIME TBA';}
  function drivers(){return(Array.isArray(state.data?.drivers)?state.data.drivers:[]).slice().sort((a,b)=>(Number(a.rank)||999)-(Number(b.rank)||999)||(Number(b.points)||0)-(Number(a.points)||0));}
  function driverImage(d){return d?.headshot||d?.image||d?.imageUrl||d?.photo||d?.avatar||'';}
  function isLive(r){const s=raceSession(r);if(!s?.dateStart)return false;const start=Date.parse(s.dateStart),end=Date.parse(s.dateEnd||''),now=Date.now();if(Number.isFinite(end))return now>=start&&now<=end;return Number.isFinite(start)&&now>=start&&now<=start+3*60*60*1000;}
  function raceTime(r){const s=raceSession(r);return s?.dateStart?timeText(s.dateStart):timeText(r.startDate);}
  function selectedDrivers(){return drivers().slice(0,2);}
  function driverPerson(d){return{name:d?.name||d?.fullName||d?.driverName||'Driver',record:d?.team||d?.constructor||'F1 Driver',headshot:driverImage(d)};}
  function teamRow(p){const row=el('div','team');const star=el('button','star-btn','☆');star.type='button';star.disabled=true;star.setAttribute('aria-hidden','true');const frame=el('span','team-logo-frame card-team-logo-frame');if(p.headshot&&/^https?:\/\//i.test(p.headshot)){const img=el('img','logo');img.src=p.headshot;img.alt='';img.loading='lazy';img.onerror=()=>{img.remove();frame.append(el('span','team-logo-fallback',initials(p.name)));};frame.append(img);}else frame.append(el('span','team-logo-fallback',initials(p.name)));row.append(star,frame,el('span','abbr',p.name),el('span','record',p.record||''),el('span','score',''));return row;}
  async function watchRace(r,b){b.disabled=true;b.textContent='CHECKING…';const ds=selectedDrivers(),game={id:String(r.id||r.name),eventId:String(r.id||''),league:'F1',sport:'motorsports',state:'in',date:raceSession(r)?.dateStart||r.startDate,name:r.name,away:{abbr:ds[0]?initials(ds[0].name):'F1',name:ds[0]?.name||'Driver 1'},home:{abbr:ds[1]?initials(ds[1].name):'F1',name:ds[1]?.name||'Driver 2'}};try{if(window.widget&&typeof window.widget.resolveLiveStream==='function'){const res=await window.widget.resolveLiveStream(game);if(!res?.ok||!Array.isArray(res.streams)||!res.streams.length)throw Error(res?.message||'No compatible Formula 1 live stream was found.');const opened=await window.widget.openStreamWindow({title:r.name||'Formula 1',gameId:game.id,league:'F1',streams:res.streams,selectedIndex:0});if(!opened?.ok)throw Error(opened?.message||'The stream player could not be opened.');}else{const response=await fetch('/api/stream/resolve',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({game})});const p=await response.json();if(!response.ok||!p?.ok)throw Error(p?.message||p?.error||'No Formula 1 stream found.');const url=p.streamUrl||p.url||p.playbackUrl;if(!url)throw Error('No Formula 1 stream URL returned.');window.open(url,'_blank','noopener,noreferrer');}b.textContent='WATCH LIVE';}catch(e){b.textContent='NO STREAM';b.title=String(e?.message||e);}finally{b.disabled=false;}}
  function openDetails(r){state.selected=r;let overlay=document.getElementById('f1StrictDetail');if(!overlay){overlay=el('div','sport-match-detail');overlay.id='f1StrictDetail';overlay.hidden=true;const panel=el('div','sport-match-detail-panel'),head=el('div','sport-match-detail-head'),title=el('strong'),close=el('button','sport-match-detail-close','×'),body=el('div','sport-match-detail-body');close.type='button';head.append(title,close);panel.append(head,body);overlay.append(panel);document.body.append(overlay);close.onclick=()=>overlay.hidden=true;overlay.onclick=e=>{if(e.target===overlay)overlay.hidden=true;};}overlay.querySelector('strong').textContent=r.name||'Formula 1 Grand Prix';const body=overlay.querySelector('.sport-match-detail-body');body.replaceChildren();const grid=el('div','sport-match-detail-grid');[['RACE WEEKEND',r.name],['DATE',r.startDate?new Date(r.startDate).toLocaleDateString():'TBA'],['RACE START',raceSession(r)?.dateStart?timeText(raceSession(r).dateStart):'TBA'],['CIRCUIT',r.circuit||'TBA'],['LOCATION',[r.location,r.country].filter(Boolean).join(', ')||'TBA'],['SESSIONS',(r.sessions||[]).map(s=>s.name||s.type).filter(Boolean).join(', ')||'Not listed']].forEach(([a,b])=>{const x=el('div','sport-match-detail-item');x.append(el('span','',a),el('strong','',b||'TBA'));grid.append(x);});body.append(grid);overlay.hidden=false;}
  function featured(r){const live=isLive(r);const root=el('section','featured-game'),heading=el('div','featured-heading');heading.append(el('span','featured-live-dot'),document.createTextNode(live?'LIVE NOW':'UPCOMING RACE'),el('span','featured-meta','FORMULA 1'));const matchup=el('div','featured-matchup f1-featured-race');matchup.append(el('strong','f1-featured-race-name',r.name||'Formula 1 Grand Prix'));matchup.append(el('div','f1-featured-race-status',live?'LIVE':raceTime(r)));const actions=el('div','featured-actions'),open=el('button','featured-open','OPEN RACE');open.type='button';open.onclick=()=>openDetails(r);const watch=el('button','featured-watch',live?'▶ WATCH LIVE':'WATCH');watch.type='button';watch.disabled=!live;watch.onclick=()=>watchRace(r,watch);actions.append(open,watch);root.append(heading,matchup,actions);return root;}
  function card(r){const live=isLive(r),root=el('article','card'),top=el('div','card-top'),dot=el('span','dot');if(live)dot.classList.add('live');const status=el('span','status',live?'LIVE':raceTime(r)),open=el('button','stats-pill-hint open-match-pill','OPEN RACE');open.type='button';open.onclick=()=>openDetails(r);const tag=el('span','tag','FORMULA 1'),watch=el('button','game-watch-btn',live?'WATCH LIVE':'WATCH');watch.type='button';watch.disabled=!live;watch.onclick=()=>watchRace(r,watch);top.append(dot,status,open,tag,watch);root.append(top,el('div','f1-race-card-name',r.name||'Formula 1 Grand Prix'));root.onclick=e=>{if(!e.target.closest('button'))openDetails(r);};return root;}
  function filteredRaces(){const date=selectedDate(),q=(document.getElementById('playerSearchInput')?.value||'').trim().toLowerCase();return calendar().filter(r=>{if(r.isCancelled)return false;const start=dateKey(r.startDate||r.endDate),end=dateKey(r.endDate||r.startDate);const within=!date||!start||date>=start&&date<=end;if(!within)return false;return !q||[r.name,r.location,r.country,r.circuit,...(r.sessions||[]).map(s=>s.name||s.type)].filter(Boolean).join(' ').toLowerCase().includes(q);}).sort((a,b)=>Date.parse(a.startDate||0)-Date.parse(b.startDate||0));}
  function filterCards(){const q=(document.getElementById('playerSearchInput')?.value||'').trim().toLowerCase(),panel=document.getElementById(PANEL_ID);if(!panel)return;panel.querySelectorAll('.card').forEach(c=>c.hidden=!!q&&!c.textContent.toLowerCase().includes(q));const f=panel.querySelector('.featured-game');if(f)f.hidden=!!q&&!f.textContent.toLowerCase().includes(q);}
  function render(){const panel=mount(),shell=panel?.querySelector('.sport-match-shell');if(!shell)return;renameNav();const featuredSlot=shell.querySelector('.featured-game'),list=shell.querySelector('.list');if(state.loading){featuredSlot.hidden=true;list.replaceChildren(el('div','empty','Loading Formula 1 race matchups…'));return;}if(state.error){featuredSlot.hidden=true;list.replaceChildren(el('div','empty',state.error));return;}state.date=selectedDate();const races=filteredRaces(),lead=races.find(isLive)||races[0];featuredSlot.replaceWith(lead?featured(lead):el('section','featured-game'));const nextFeature=shell.querySelector('.featured-game');nextFeature.hidden=!lead;const rest=races.filter(r=>r!==lead);list.replaceChildren(...rest.map(card));if(!lead)list.append(el('div','empty','No Formula 1 race weekend is scheduled for this date.'));filterCards();}
  async function setSharedDate(direction){
    const input=document.getElementById('dateInput');
    if(!input||state.dateNavBusy)return;
    state.dateNavBusy=true;
    const buttons=['prevDay','nextDay'].map(id=>document.getElementById(id)).filter(Boolean);
    buttons.forEach(button=>{button.disabled=true;button.setAttribute('aria-busy','true');});
    try{
      if(!state.loaded&&!state.loading)await load();
      if(!state.loaded)return;
      const current=input.value||selectedDate();
      const raceDates=[...new Set(calendar().filter(r=>!r.isCancelled).map(r=>{
        const session=raceSession(r);
        return dateKey(session?.dateStart||r.startDate||r.endDate);
      }).filter(Boolean))].sort();
      const target=direction>0
        ?raceDates.find(date=>date>current)
        :raceDates.slice().reverse().find(date=>date<current);
      if(!target)return;
      input.value=target;
      input.dispatchEvent(new Event('change',{bubbles:true}));
    }finally{
      state.dateNavBusy=false;
      buttons.forEach(button=>{button.disabled=false;button.removeAttribute('aria-busy');});
    }
  }
  function bind(){const input=document.getElementById('dateInput'),search=document.getElementById('playerSearchInput');input?.addEventListener('change',()=>{state.date=input.value;render();});search?.addEventListener('input',filterCards);for(const [id,delta] of [['prevDay',-1],['nextDay',1]])document.getElementById(id)?.addEventListener('click',e=>{if(!document.body.classList.contains('f1-active'))return;e.preventDefault();e.stopImmediatePropagation();void setSharedDate(delta);},true);document.addEventListener('click',e=>{const nav=e.target.closest(NAV_SELECTOR);if(nav){e.preventDefault();e.stopPropagation();show();return;}if(document.body.classList.contains('f1-active')&&e.target.closest('[data-home-view="standings"]'))document.dispatchEvent(new CustomEvent('scores:standings-sport',{detail:{league:'F1'}}));if(document.body.classList.contains('f1-active')&&e.target.closest('.league-link,.main-view-tab,.rail-btn')&&!e.target.closest(NAV_SELECTOR))hide();},true);}
  function show(){const panel=mount();if(!panel)return;document.querySelectorAll('.dashboard-main>.home-view-panel').forEach(p=>{if(p!==panel)p.hidden=true;});document.querySelector('.main-view-tabs')?.style.setProperty('display','none','important');panel.hidden=false;document.body.classList.add('f1-active');renameNav();state.date=selectedDate();if(!state.loaded)load();else render();}
  function hide(){
    const panel=document.getElementById(PANEL_ID);
    if(panel)panel.hidden=true;
    document.body.classList.remove('f1-active');
    const tabs=document.querySelector('.main-view-tabs');
    if(tabs)tabs.style.removeProperty('display');
    // The strict F1 view temporarily hides every normal dashboard panel.
    // Restore Scores before the normal league click handler runs. The main
    // renderer can then switch to Standings or another view in the same event.
    const scores=document.getElementById('scoresPanel');
    if(scores){scores.hidden=false;scores.style.removeProperty('display');}
    const standings=document.getElementById('standingsPanel');
    if(standings){standings.hidden=true;standings.style.setProperty('display','none','important');}
    const motorsports=document.getElementById('motorsportsPanel');
    if(motorsports){motorsports.hidden=true;motorsports.style.setProperty('display','none','important');}
    const playoffs=document.getElementById('playoffPanel');
    if(playoffs){playoffs.hidden=true;playoffs.style.setProperty('display','none','important');}
    document.body.classList.remove('motorsports-active');
  }
  function boot(){mount();renameNav();bind();}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();