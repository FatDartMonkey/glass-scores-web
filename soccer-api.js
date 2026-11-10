'use strict';
const BASE='https://v3.football.api-sports.io';
const cache=new Map();
async function get(path,params){
  const key=String(process.env.API_FOOTBALL_KEY || process.env['API-Football-KEY'] || '').trim();
  if(!key) throw new Error('API-Football-KEY is not configured on the server.');
  const url=new URL(BASE+path);
  Object.entries(params||{}).forEach(([k,v])=>{if(v!==undefined&&v!==null&&v!=='')url.searchParams.set(k,String(v));});
  const response=await fetch(url,{headers:{'x-apisports-key':key,'Accept':'application/json'},signal:AbortSignal.timeout(12000)});
  const data=await response.json();
  if(!response.ok||data.errors&&Object.keys(data.errors).length) throw new Error(Object.values(data.errors||{}).filter(Boolean).join('; ')||('API-Football HTTP '+response.status));
  return data.response||[];
}
async function cached(key,ttl,loader){const old=cache.get(key);if(old&&old.until>Date.now())return old.value;const value=await loader();cache.set(key,{value,until:Date.now()+ttl});return value;}
function norm(s){return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');}
function findFixture(list,game){
  const a=norm(game.away.name||game.away.abbr),h=norm(game.home.name||game.home.abbr);let best=null,score=0;
  for(const f of list){const ta=norm(f.teams&&f.teams.away&&f.teams.away.name),th=norm(f.teams&&f.teams.home&&f.teams.home.name);
    const points=(ta===a?100:ta.includes(a)||a.includes(ta)?75:0)+(th===h?100:th.includes(h)||h.includes(th)?75:0);
    const reverse=(ta===h?100:ta.includes(h)||h.includes(ta)?75:0)+(th===a?100:th.includes(a)||a.includes(th)?75:0);
    const value=Math.max(points,reverse);if(value>score){score=value;best=f;}}
  return score>=150?best:null;
}
function kind(ev){const t=String(ev.type||'').toLowerCase(),d=String(ev.detail||'').toLowerCase();if(t==='goal')return d.includes('own goal')?'own-goal':d.includes('missed penalty')?'missed-penalty':d.includes('penalty')?'penalty-goal':'goal';if(t==='card')return d.includes('red')?'red-card':'yellow-card';if(t==='subst')return 'sub';if(t==='var')return 'var';return 'event';}
function makePlayer(p){const x=p.player||{},s=(p.statistics||[])[0]||{},g=s.games||{},go=s.goals||{},sh=s.shots||{},pa=s.passes||{},ta=s.tackles||{},du=s.duels||{},dr=s.dribbles||{},fo=s.fouls||{},ca=s.cards||{};return {id:x.id?String(x.id):'',name:x.name||'Player',fullName:x.name||'Player',headshot:x.id?'https://media.api-sports.io/football/players/'+x.id+'.png':'',stats:[g.minutes??'—',g.rating??'—',go.total??0,go.assists??0,sh.total??0,sh.on??0,pa.key??0,pa.accuracy??'—',ta.total??0,ta.interceptions??0,du.won??0,dr.success??0,fo.committed??0,ca.yellow??0,ca.red??0].map(String),didNotPlay:!g.minutes&&!g.rating,reason:'No match minutes recorded'};}
function normalize(fixture,events,stats,lineups,players,game){
  const apiTeams=fixture.teams||{},abbrs=[game.away.abbr||'AWAY',game.home.abbr||'HOME'],teams={},lineupMap={};
  const sides=[{team:game.away,api:apiTeams.away,goals:fixture.goals&&fixture.goals.away,abbr:abbrs[0]},{team:game.home,api:apiTeams.home,goals:fixture.goals&&fixture.goals.home,abbr:abbrs[1]}];
  for(const side of sides){const id=side.api&&side.api.id;const st=stats.find(x=>String(x.team&&x.team.id)===String(id));const lu=lineups.find(x=>String(x.team&&x.team.id)===String(id));
    const playerTeam=players.find(x=>String(x.team&&x.team.id)===String(id));const rows=(playerTeam&&playerTeam.players||[]).map(makePlayer);
    teams[side.abbr]={id:String(id||side.team.id||''),teamStats:(st&&st.statistics||[]).filter(x=>x.value!==null&&x.value!==undefined).map(x=>({label:x.type,value:String(x.value)})),groups:rows.length?[{name:'PLAYER MATCH STATISTICS',labels:['MIN','RATING','G','A','SH','SOT','KEY PASSES','PASS %','TACKLES','INT','DUELS WON','DRIBBLES','FOULS','YC','RC'],rows:rows}]:[]};
    const convert=x=>({id:x.id?String(x.id):'',name:x.name||'Player',jersey:x.number||'',position:x.pos||'',headshot:x.id?'https://media.api-sports.io/football/players/'+x.id+'.png':''});
    lineupMap[side.abbr]={teamId:String(id||''),formation:lu&&lu.formation||'',starters:(lu&&lu.startXI||[]).map(x=>convert(x.player)),bench:(lu&&lu.substitutes||[]).map(x=>convert(x.player))};
    if(side.goals!==null&&side.goals!==undefined)side.team.score=side.goals;
  }
  const photo=(id)=>id?'https://media.api-sports.io/football/players/'+encodeURIComponent(String(id))+'.png':'';
  const keyEvents=events.map(ev=>{const k=kind(ev),tm=ev.team||{},side=sides.find(x=>String(x.api&&x.api.id)===String(tm.id)),p=ev.player||{},a=ev.assist||{},time=ev.time||{},detail=[ev.detail,ev.comments].filter(Boolean).join(' · ');const playerOn=k==='sub'?(p.name||''):'';const playerOff=k==='sub'?(a.name||''):'';const assistedBy=['goal','penalty-goal','own-goal'].includes(k)&&a.name?[{id:a.id?String(a.id):'',name:a.name,fullName:a.name,role:'Assist',teamAbbr:side?side.abbr:'',headshot:photo(a.id)}]:[];const players=[];if(p.name)players.push({id:p.id?String(p.id):'',name:p.name,fullName:p.name,role:k==='sub'?'IN':k==='goal'||k==='penalty-goal'?'Scorer':'',teamAbbr:side?side.abbr:'',headshot:photo(p.id)});if(k==='sub'&&a.name)players.push({id:a.id?String(a.id):'',name:a.name,fullName:a.name,role:'OUT',teamAbbr:side?side.abbr:'',headshot:photo(a.id)});const text=k==='sub'?(playerOn?'Substitution: '+playerOn+' on'+(playerOff?' for '+playerOff:''):(detail||'Substitution')):detail||ev.type||'Match event';return {kind:k,soccerKind:k,clock:(time.elapsed===null||time.elapsed===undefined?'':String(time.elapsed)+(time.extra?'+'+time.extra:'')+'′'),teamAbbr:side?side.abbr:'',player:p.name||detail||'Match event',shooterName:p.name||'',secondaryPlayer:k==='sub'?playerOff:(a.name||''),playerOn,playerOff,assistedBy,players,text,id:String(time.elapsed||'')+':'+String(p.id||'')+':'+k};});
  const st=fixture.fixture&&fixture.fixture.status||{},short=String(st.short||'').toUpperCase(),live=['1H','HT','2H','ET','BT','P','LIVE'].includes(short),done=['FT','AET','PEN','AWD','WO'].includes(short);
  return {source:'api-football',headerStatus:{state:done?'post':live?'in':'pre',statusName:st.long||short,period:short,clock:st.elapsed!==null&&st.elapsed!==undefined?String(st.elapsed)+'′':'',awayScore:fixture.goals&&fixture.goals.away,homeScore:fixture.goals&&fixture.goals.home},teams:teams,soccer:{keyEvents:keyEvents,lineups:lineupMap},pbp:{plays:keyEvents.map(e=>({id:e.id,clock:e.clock,teamAbbr:e.teamAbbr,shooterName:e.player,text:e.text,type:e.kind,kind:e.kind,soccerKind:e.kind,players:e.players,assistedBy:e.assistedBy,secondaryPlayer:e.secondaryPlayer,playerOn:e.playerOn,playerOff:e.playerOff,substitution:e.kind==='sub'?{on:e.playerOn,off:e.playerOff}:null,scoring:['goal','penalty-goal','own-goal'].includes(e.kind)}))},leaders:[],fixture:{id:fixture.fixture.id,venue:fixture.fixture.venue&&fixture.fixture.venue.name||'',referee:fixture.fixture.referee||'',round:fixture.league&&fixture.league.round||''}};
}
async function getMatchCenter(game,force){
  if(!game||!game.date||!game.away||!game.home)throw new Error('A complete soccer fixture is required.');
  const date=new Date(game.date);if(!Number.isFinite(date.getTime()))throw new Error('Invalid soccer fixture date.');
  const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).format(date),key=day+':'+norm(game.away.name||game.away.abbr)+':'+norm(game.home.name||game.home.abbr);
  if(force){cache.delete('match:'+key);cache.delete('date:'+day);}
  return cached('match:'+key,game.state==='in'?18000:21600000,async()=>{
    const fixtures=await cached('date:'+day,60000,()=>get('/fixtures',{date:day,timezone:'America/Los_Angeles'}));
    const fixture=findFixture(fixtures,game);if(!fixture||!fixture.fixture||!fixture.fixture.id)throw new Error('Could not match this game to an API-Football fixture.');
    const id=fixture.fixture.id;if(force){['events:','stats:','lineups:','players:'].forEach(prefix=>cache.delete(prefix+id));}const live=['1H','HT','2H','ET','BT','P','LIVE'].includes(String(fixture.fixture.status&&fixture.fixture.status.short||'').toUpperCase());
    const ttl=live?60000:86400000;
    const kickoff=Date.parse(fixture.fixture.date||'');const minsToKickoff=Number.isFinite(kickoff)?(kickoff-Date.now())/60000:9999;
    const shouldLoadLineups=live||['FT','AET','PEN'].includes(String(fixture.fixture.status&&fixture.fixture.status.short||'').toUpperCase())||minsToKickoff<=90;
    const finished=['FT','AET','PEN'].includes(String(fixture.fixture.status&&fixture.fixture.status.short||'').toUpperCase());
    const requests=[cached('events:'+id,live?18000:ttl,()=>get('/fixtures/events',{fixture:id})),
      live||finished?cached('stats:'+id,ttl,()=>get('/fixtures/statistics',{fixture:id})):Promise.resolve([]),
      shouldLoadLineups?cached('lineups:'+id,live?300000:ttl,()=>get('/fixtures/lineups',{fixture:id})):Promise.resolve([]),
      live||finished?cached('players:'+id,ttl,()=>get('/fixtures/players',{fixture:id})):Promise.resolve([])];
    const results=await Promise.all(requests);
    return normalize(fixture,results[0],results[1],results[2],results[3],game);
  });
}
module.exports={getMatchCenter};