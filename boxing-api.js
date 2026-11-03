'use strict';

// Boxerbook is the primary boxing data source. It is free, read-only and does
// not require a RapidAPI key. Keep provider access server-side and normalize
// its responses into the app's existing boxing match shape.
const BASE_URL='https://boxerbook.com/v1';
const CACHE_TTL_MS=5*60*1000;
const cache=new Map(),inFlight=new Map();
class BoxingApiError extends Error{constructor(message,status=502,code='boxing_provider_error'){super(message);this.name='BoxingApiError';this.status=status;this.code=code;}}
function first(...v){return v.find(x=>x!==undefined&&x!==null&&String(x).trim()!=='');}
function str(v){if(v===undefined||v===null)return'';if(typeof v==='string'||typeof v==='number')return String(v).trim();return String(first(v.full_name,v.fullName,v.name,v.display_name,v.label,v.title,'' )).trim();}
function dateOnly(v){const raw=str(v);if(!raw)return'';const m=raw.match(/(\d{4}-\d{2}-\d{2})/);if(m)return m[1];const d=new Date(raw);return Number.isFinite(d.getTime())?d.toISOString().slice(0,10):'';}
function timestamp(v){const d=new Date(v||'');return Number.isFinite(d.getTime())?d.getTime():0;}
function initials(v){return str(v).split(/\s+/).filter(Boolean).slice(0,2).map(p=>p[0]).join('').toUpperCase()||'BX';}
function record(v){if(typeof v==='string')return v;const w=first(v?.wins,v?.record?.wins),l=first(v?.losses,v?.record?.losses),d=first(v?.draws,v?.record?.draws);if(w!==undefined&&l!==undefined)return[w,l,d??0].join('-');return str(first(v?.record,v?.record_summary,v?.pro_record,v?.record_display,v?.record_before,v?.record_entering));}
function arr(v){return Array.isArray(v)?v:[];}
function extractArray(payload,keys=[]){
 if(Array.isArray(payload))return payload;
 for(const key of ['data',...keys,'items','results','fights','bouts','cards','events','rankings','boxers','entries']){
  const value=payload?.[key];if(Array.isArray(value))return value;
  if(value&&typeof value==='object'){for(const nested of ['items','results','fights','bouts','cards','events','rankings','boxers','entries'])if(Array.isArray(value[nested]))return value[nested];}
 }
 return [];
}
async function providerFetch(path,query={}){
 const url=new URL(BASE_URL+path);for(const[k,v]of Object.entries(query))if(v!==undefined&&v!==null&&v!=='')url.searchParams.set(k,String(v));
 const key=url.toString(),cached=cache.get(key);if(cached&&cached.expiresAt>Date.now())return cached.value;if(inFlight.has(key))return inFlight.get(key);
 const request=(async()=>{let response;try{response=await fetch(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(15000)});}catch(e){throw new BoxingApiError('Boxerbook could not be reached: '+String(e?.message||e),503,'boxing_provider_unreachable');}
 const payload=await response.json().catch(()=>null);if(!response.ok){const detail=str(first(payload?.detail,payload?.message,payload?.title))||('HTTP '+response.status);const status=response.status;throw new BoxingApiError('Boxerbook request failed: '+detail,status,status===429?'boxing_provider_rate_limited':'boxing_provider_http_error');}
 if(payload?.type&&payload?.title&&payload?.status>=400)throw new BoxingApiError(str(payload.detail||payload.title),payload.status,'boxing_provider_http_error');
 cache.set(key,{value:payload,expiresAt:Date.now()+CACHE_TTL_MS});return payload;})();
 inFlight.set(key,request);try{return await request;}finally{inFlight.delete(key);}
}
function fighterPair(item){
 const fighters=item?.fighters||item?.boxers||item?.contestants||item?.participants||{};
 const a=first(fighters.fighter_1,fighters.fighter1,fighters.boxer_1,fighters.boxer1,fighters.red,fighters.a,fighters.away,fighters.corner_a,fighters.red_corner,item?.a,item?.fighterA,item?.boxerA,item?.red_corner,item?.redCorner,item?.fighter_1,item?.fighter1,item?.boxer_1,item?.boxer1,item?.red,item?.fighter_a,item?.boxer_a,item?.away,item?.side_a);
 const b=first(fighters.fighter_2,fighters.fighter2,fighters.boxer_2,fighters.boxer2,fighters.blue,fighters.b,fighters.home,fighters.corner_b,fighters.blue_corner,item?.b,item?.fighterB,item?.boxerB,item?.blue_corner,item?.blueCorner,item?.fighter_2,item?.fighter2,item?.boxer_2,item?.boxer2,item?.blue,item?.fighter_b,item?.boxer_b,item?.home,item?.side_b);
 return[a,b];
}
function normalizeFight(item,mode='upcoming'){
 if(!item||typeof item!=='object')return null;
 const[a,b]=fighterPair(item),aName=str(a),bName=str(b);if(!aName||!bName)return null;
 const event=item.event&&typeof item.event==='object'?item.event:{};
 const result=item.result&&typeof item.result==='object'?item.result:(item.results&&typeof item.results==='object'?item.results:{});
 const rawDate=first(item.start_time_utc,item.startTimeUtc,item.start_time,item.scheduled_at,item.scheduled_for,item.date_time,item.datetime,item.date_utc,item.scheduled_date,item.date,event.start_time_utc,event.start_time,event.scheduled_at,event.date_time,event.date_utc,event.date,item.event_date);
 const date=dateOnly(rawDate);if(!date)return null;
 const status=str(first(item.status,item.state)).toLowerCase();
 const winnerValue=first(result.winner,item.winner,item.winner_name);
 const winner=typeof winnerValue==='object'?str(winnerValue):str(winnerValue);
 const outcome=str(first(result.method,result.outcome,item.method,item.outcome,item.result_method));
 const finished=!!(winner||outcome||str(item.result_method))||['finished','complete','completed','final','result','official'].includes(status);
 const live=['live','in_progress','in progress'].includes(status);
 const division=str(first(item.division?.name,item.division,item.weight_class,item.weightClass,event.division));
 const broadcasters=first(item.broadcasters,item.broadcast,event.broadcasters,event.broadcast,event.where_to_watch);
 const broadcast=Array.isArray(broadcasters)?broadcasters.map(x=>str(x?.name||x?.title||x)).filter(Boolean).join(' · '):str(broadcasters);
 const location=str(first(item.venue,event.venue,item.location,event.location,item.city));
 const id=str(first(item.id,item.bout_id,item.event_id))||[date,aName,bName].join('-').toLowerCase().replace(/[^a-z0-9-]+/g,'-');
 const aRecord=record(first(a?.record,a?.record_before,a?.record_entering,a?.record_at_bout,a?.record_entering_bout,item.fighter_a_record,item.a_record));
 const bRecord=record(first(b?.record,b?.record_before,b?.record_entering,b?.record_at_bout,b?.record_entering_bout,item.fighter_b_record,item.b_record));
 const aImage=str(first(a?.image,a?.image_url,a?.photo,a?.photo_url,a?.portrait,a?.headshot));
 const bImage=str(first(b?.image,b?.image_url,b?.photo,b?.photo_url,b?.portrait,b?.headshot));
 const sourceUrl=str(first(item.url,item.source_url,event.url))||('https://boxerbook.com/bouts/'+encodeURIComponent(id));
 const rounds=Number(first(item.scheduled_rounds,item.rounds,item.round_count))||null;
 return{id,eventId:str(first(event.id,item.event_id))||id,date,startTimeUtc:rawDate||date,eventName:str(first(event.name,event.title,item.event_name,item.title))||'Boxing Event',venue:str(first(event.venue,item.venue)),location,city:str(first(event.city,item.city)),country:str(first(event.country,item.country)),broadcast,titleFight:!!first(item.title,item.title_fight,item.titles),title:str(first(item.title_name,item.title_fight_name)),weightClass:division,rounds,winner,method:outcome,resultRound:Number(first(result.round,item.result_round,item.round_ended))||null,scores:arr(item.scores).map(str),state:finished?'post':live?'in':'pre',live,finished,source:'Boxerbook',sourceUrl,fighterA:aName,fighterB:bName,fighterARecord:aRecord,fighterBRecord:bRecord,fighterAHeadshot:aImage,fighterBHeadshot:bImage,away:{id:str(a?.id)||id+'-a',name:aName,fullName:aName,abbr:initials(aName),score:0,record:aRecord,headshot:aImage},home:{id:str(b?.id)||id+'-b',name:bName,fullName:bName,abbr:initials(bName),score:0,record:bRecord,headshot:bImage}};
}
function metadata(payload){return{asOf:str(first(payload?.as_of,payload?.updated_at,payload?.updatedAt))||'',attribution:str(payload?.attribution)||'Contains data from Boxerbook (https://boxerbook.com), © QuadroM LLC, licensed under ODbL',sourceUrl:'https://boxerbook.com'};}
async function getUpcoming(days=30){
 const horizon=Math.min(30,Math.max(1,Number(days)||30));
 const payload=await providerFetch('/schedule',{when:'30d',days:horizon,limit:50,offset:0});
 const scheduled=extractArray(payload,['schedule','upcoming']);
 const flattened=scheduled.flatMap(entry=>{const nested=arr(entry?.bouts||entry?.fights||entry?.matchups||entry?.contests);if(!nested.length)return[entry];return nested.map(bout=>({...bout,event:bout.event||entry,event_id:bout.event_id||entry.id,event_name:bout.event_name||entry.name||entry.title,venue:bout.venue||entry.venue,location:bout.location||entry.location,broadcasters:bout.broadcasters||entry.broadcasters,start_time_utc:bout.start_time_utc||bout.startTimeUtc||bout.start_time||entry.start_time_utc||entry.startTimeUtc||entry.start_time,date:bout.date||bout.scheduled_date||entry.date||entry.scheduled_date}));});
 const data=flattened.map(x=>normalizeFight(x,'upcoming')).filter(Boolean);
 const today=new Date().toISOString().slice(0,10);const cutoff=new Date(Date.now()-6*60*60*1000).toISOString().slice(0,10);const unique=[...new Map(data.filter(f=>f.date>=cutoff&&f.date>=today).map(f=>[f.id,f])).values()].sort((a,b)=>timestamp(a.startTimeUtc)-timestamp(b.startTimeUtc));
 return{ok:true,provider:'Boxerbook',...metadata(payload),updatedAt:Date.now(),count:unique.length,rawCount:data.length,data:unique};
}
async function getResults(days=14){
 const horizon=Math.min(14,Math.max(1,Number(days)||14));
 const payload=await providerFetch('/results',{days:horizon,limit:100,offset:0});
 const data=extractArray(payload,['results','bouts']).map(x=>normalizeFight(x,'results')).filter(f=>f&&f.finished);
 const unique=[...new Map(data.map(f=>[f.id,f])).values()].sort((a,b)=>timestamp(b.startTimeUtc)-timestamp(a.startTimeUtc));
 return{ok:true,provider:'Boxerbook',...metadata(payload),updatedAt:Date.now(),count:unique.length,rawCount:extractArray(payload,['results','bouts']).length,data:unique};
}
const DIVISIONS=['hea','bri','cru','lht','sup','mid','swe','wel','sli','lig','sfe','fea','sba','ban','sfy','fly','lfy','min'];
async function getRankings(division='hea',publisher=''){
 const slug=String(division||'hea').toLowerCase().replace(/[^a-z]/g,'').slice(0,8);
 if(!DIVISIONS.includes(slug))throw new BoxingApiError('Unknown boxing weight division.','400','boxing_invalid_division');
 const payload=await providerFetch('/rankings/'+encodeURIComponent(slug),publisher?{publisher:String(publisher).toLowerCase()}: {});
 const data=[],seen=new Set(),visited=new Set();
 const nameOf=value=>str(first(value?.name,value?.full_name,value?.fullName,value?.boxer_name,value?.fighter_name,value?.athlete_name,value?.display_name));
 const add=(entry,boxer,context={})=>{
  const name=nameOf(boxer)||nameOf(entry);if(!name)return;
  const rank=first(entry?.rank,entry?.position,entry?.place,entry?.number,entry?.ranking,context.rank);
  const org=str(first(entry?.publisher?.name,entry?.publisher,entry?.organization?.name,entry?.organization,entry?.body,context.publisher,publisher));
  const key=[org,String(rank??''),name.toLowerCase()].join('|');if(seen.has(key))return;seen.add(key);
  data.push({...entry,boxer,name,rank:rank??(data.length+1),record:record(first(boxer?.record,entry?.record,entry?.pro_record)),country:first(boxer?.country,entry?.country),status:first(entry?.status,entry?.title_status,context.status),division:str(first(entry?.division?.name,entry?.division,context.division,slug)),publisher:org});
 };
 const walk=(node,context={},depth=0)=>{
  if(!node||depth>9)return;
  if(Array.isArray(node)){for(const item of node)walk(item,context,depth+1);return;}
  if(typeof node!=='object')return;
  if(visited.has(node))return;visited.add(node);
  const next={...context,
   division:first(node.division?.name,node.division,node.weight_class,node.weightClass,context.division),
   publisher:first(node.publisher?.name,node.publisher,node.organization?.name,node.organization,node.body,context.publisher),
   rank:first(node.rank,node.position,node.place,node.number,context.rank),
   status:first(node.status,node.title_status,context.status)};
  const champ=node.champion&&typeof node.champion==='object'?node.champion:null;
  if(champ)add({rank:'C',status:'Champion',publisher:next.publisher,division:next.division},champ,next);
  const boxer=node.boxer&&typeof node.boxer==='object'?node.boxer:node.fighter&&typeof node.fighter==='object'?node.fighter:node;
  const directName=nameOf(boxer)||nameOf(node);
  const hasRank=first(node.rank,node.position,node.place,node.number,node.ranking)!==undefined;
  if(directName&&(hasRank||node.boxer||node.fighter||node.boxer_name||node.fighter_name))add(node,boxer,next);
  for(const key of ['data','rankings','entries','boxers','fighters','items','results','divisions','organizations','publishers','contenders','list','ranked_boxers','ranked_fighters']){
   if(node[key]!==undefined)walk(node[key],next,depth+1);
  }
 };
 walk(payload,{division:slug,publisher});
 return{ok:true,provider:'Boxerbook',...metadata(payload),division:slug,publisher:String(publisher||'all').toUpperCase(),count:data.length,data};
}
async function getDashboard(force=false){if(force)cache.clear();const settled=await Promise.allSettled([getUpcoming(30),getResults(14)]);const u=settled[0],r=settled[1];return{ok:true,configured:true,provider:'Boxerbook',source:'Boxerbook · Open boxing data',updatedAt:Date.now(),upcoming:u.status==='fulfilled'?u.value.data:[],results:r.status==='fulfilled'?r.value.data:[],upcomingError:u.status==='rejected'?String(u.reason?.message||u.reason):'',resultsError:r.status==='rejected'?String(r.reason?.message||r.reason):''};}
async function getStatus(){return{ok:true,configured:true,provider:'Boxerbook',source:'Free public API · no key required',cachedEntries:cache.size};}
function clearCache(){cache.clear();}
module.exports={BoxingApiError,isConfigured:()=>true,getDashboard,getUpcoming,getResults,getRankings,getStatus,clearCache};
