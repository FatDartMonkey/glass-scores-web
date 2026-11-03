'use strict';
const BASE_URL='https://boxing-data-api.p.rapidapi.com/v2';
const RAPIDAPI_HOST='boxing-data-api.p.rapidapi.com';
const CACHE_TTL_MS=10*60*1000;
const cache=new Map(),inFlight=new Map();
class BoxingApiError extends Error{constructor(message,status=502,code='boxing_provider_error'){super(message);this.name='BoxingApiError';this.status=status;this.code=code;}}
function first(...v){return v.find(x=>x!==undefined&&x!==null&&String(x).trim()!=='');}
function str(v){if(v===undefined||v===null)return'';if(typeof v==='string'||typeof v==='number')return String(v).trim();return String(first(v.full_name,v.fullName,v.name,v.display_name,v.label,'')).trim();}
function dateOnly(v){const raw=str(v);if(!raw)return'';const m=raw.match(/(\d{4}-\d{2}-\d{2})/);if(m)return m[1];const d=new Date(raw);return Number.isFinite(d.getTime())?d.toISOString().slice(0,10):'';}
function timestamp(v){const d=new Date(v||'');return Number.isFinite(d.getTime())?d.getTime():0;}
function initials(v){return str(v).split(/\s+/).filter(Boolean).slice(0,2).map(p=>p[0]).join('').toUpperCase()||'BX';}
function image(v){return str(first(v?.headshot_url,v?.image_url,v?.photo_url,v?.image,v?.photo,v?.avatar,v?.picture));}
function record(v){const w=first(v?.wins,v?.record?.wins),l=first(v?.losses,v?.record?.losses),d=first(v?.draws,v?.record?.draws);if(w!==undefined&&l!==undefined)return[w,l,d??0].join('-');return str(first(v?.record,v?.record_summary,v?.pro_record,v?.record_display));}
function list(v){return Array.isArray(v)?v:[];}
function normalizeFight(item,mode='upcoming'){
 if(!item||typeof item!=='object')return null;
 const fighters=item.fighters||{},a=first(fighters.fighter_1,fighters.fighter1,item.fighter_1,item.fighter1),b=first(fighters.fighter_2,fighters.fighter2,item.fighter_2,item.fighter2);
 const aName=str(a),bName=str(b);if(!aName||!bName)return null;
 const event=item.event&&typeof item.event==='object'?item.event:{},results=item.results&&typeof item.results==='object'?item.results:{};
 const rawDate=first(item.date,item.date_time,item.datetime,item.start_time),date=dateOnly(rawDate);if(!date)return null;
 const status=str(item.status).toUpperCase(),finished=status==='FINISHED'||status==='COMPLETED'||!!first(results.outcome,results.method)||a?.winner===true||b?.winner===true,live=status==='LIVE'||status==='IN_PROGRESS';
 const winner=a?.winner===true?aName:b?.winner===true?bName:'',division=item.division&&typeof item.division==='object'?item.division:{};
 const broadcasters=first(event.broadcasters,item.broadcasters,item.broadcast);
 const broadcast=Array.isArray(broadcasters)?broadcasters.map(v=>typeof v==='object'?Object.values(v).flat().join(', '):str(v)).filter(Boolean).join(' · '):str(broadcasters);
 const location=str(first(event.location,item.location)),id=str(item.id)||[date,aName,bName].join('-').toLowerCase().replace(/[^a-z0-9-]+/g,'-');
 const outcome=str(first(results.outcome,results.method)),round=first(results.round,item.result_round),scores=list(item.scores).map(str).filter(Boolean),aRecord=record(a),bRecord=record(b);
 return{id,eventId:str(first(event.id,item.event_id))||id,date,startTimeUtc:rawDate||date,eventName:str(first(event.title,event.name,item.event_title,item.title))||'Boxing Event',venue:str(first(event.venue,item.venue)),location,city:'',country:'',broadcast,titleFight:list(item.titles).length>0,title:list(item.titles).map(t=>str(t.title||t.name)).filter(Boolean).join(', '),weightClass:str(first(division.name,item.division_name,item.weight_class)),rounds:Number(first(item.scheduled_rounds,item.rounds,0))||null,winner,method:outcome,resultRound:Number(round)||null,scores,state:finished?'post':live?'in':'pre',live,finished,source:'Boxing Data API',sourceUrl:item.id?'https://boxing-data.com/fights/'+encodeURIComponent(item.id):'',fighterA:aName,fighterB:bName,fighterARecord:aRecord,fighterBRecord:bRecord,fighterAHeadshot:image(a),fighterBHeadshot:image(b),away:{id:str(a?.fighter_id)||id+'-a',name:aName,fullName:aName,abbr:initials(aName),score:0,record:aRecord,headshot:image(a)},home:{id:str(b?.fighter_id)||id+'-b',name:bName,fullName:bName,abbr:initials(bName),score:0,record:bRecord,headshot:image(b)}};
}
function extractData(p){if(Array.isArray(p?.data))return p.data;if(Array.isArray(p?.data?.data))return p.data.data;if(Array.isArray(p))return p;return[];}
async function providerFetch(path,query={}){
 const apiKey=String(process.env.BOXING_DATA_RAPIDAPI_KEY||'').trim();
 if(!apiKey)throw new BoxingApiError('Boxing Data API is not configured yet. Add BOXING_DATA_RAPIDAPI_KEY to the Render environment variables.',503,'boxing_api_key_missing');
 const url=new URL(BASE_URL+path);for(const[k,v]of Object.entries(query))if(v!==undefined&&v!==null&&v!=='')url.searchParams.set(k,String(v));
 const key=url.toString(),cached=cache.get(key);if(cached&&cached.expiresAt>Date.now())return cached.value;if(inFlight.has(key))return inFlight.get(key);
 const request=(async()=>{let response;try{response=await fetch(url,{headers:{Accept:'application/json','X-RapidAPI-Key':apiKey,'X-RapidAPI-Host':RAPIDAPI_HOST},signal:AbortSignal.timeout(15000)});}catch(e){throw new BoxingApiError('Boxing Data API could not be reached: '+String(e?.message||e),503,'boxing_provider_unreachable');}
 const payload=await response.json().catch(()=>null);if(!response.ok||(payload?.error&&Object.keys(payload.error).length)){const detail=str(payload?.error?.message||payload?.message||payload?.error)||('HTTP '+response.status);throw new BoxingApiError('Boxing Data API request failed: '+detail,response.status||502,'boxing_provider_http_error');}
 cache.set(key,{value:payload,expiresAt:Date.now()+CACHE_TTL_MS});return payload;})();
 inFlight.set(key,request);try{return await request;}finally{inFlight.delete(key);}
}
function dateKey(d){return d.toISOString().slice(0,10);}
async function getUpcoming(days=30){const horizon=Math.min(90,Math.max(1,Number(days)||30));const payload=await providerFetch('/fights/schedule',{days:horizon,page_size:100,page_num:1,date_sort:'ASC'});const data=extractData(payload).map(x=>normalizeFight(x,'upcoming')).filter(Boolean);const unique=[...new Map(data.map(f=>[f.id,f])).values()].sort((a,b)=>timestamp(a.startTimeUtc)-timestamp(b.startTimeUtc));return{ok:true,provider:'Boxing Data API',source:'RapidAPI · Boxing Data API',updatedAt:Date.now(),data:unique};}
async function getResults(days=14){const horizon=Math.min(90,Math.max(1,Number(days)||14)),now=new Date(),from=new Date(now.getTime()-horizon*86400000);const payload=await providerFetch('/fights/',{date_from:dateKey(from),date_to:dateKey(now),date_sort:'DESC',page_size:100,page_num:1});const data=extractData(payload).map(x=>normalizeFight(x,'results')).filter(f=>f&&f.finished);const unique=[...new Map(data.map(f=>[f.id,f])).values()].sort((a,b)=>timestamp(b.startTimeUtc)-timestamp(a.startTimeUtc));return{ok:true,provider:'Boxing Data API',source:'RapidAPI · Boxing Data API',updatedAt:Date.now(),count:unique.length,rawCount:extractData(payload).length,data:unique};}
async function getDashboard(force=false){if(force)cache.clear();const[u,r]=await Promise.all([getUpcoming(30),getResults(14)]);return{ok:true,configured:true,provider:'Boxing Data API',source:'RapidAPI · Boxing Data API',sourceUrl:'https://rapidapi.com/bengroves1993/api/boxing-data-api',updatedAt:Date.now(),upcoming:u.data,results:r.data};}
async function getStatus(){return{ok:true,configured:!!String(process.env.BOXING_DATA_RAPIDAPI_KEY||'').trim(),provider:'Boxing Data API',source:'RapidAPI',cachedEntries:cache.size};}
function clearCache(){cache.clear();}
module.exports={BoxingApiError,isConfigured:()=>!!String(process.env.BOXING_DATA_RAPIDAPI_KEY||'').trim(),getDashboard,getUpcoming,getResults,getStatus,clearCache};
