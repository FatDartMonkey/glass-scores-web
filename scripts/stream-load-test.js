'use strict';
const { createProviderQueue } = require('../lib/provider-queue');
function percentile(values,ratio){
  if(!values.length)return 0;
  const sorted=values.slice().sort((a,b)=>a-b);
  return sorted[Math.min(sorted.length-1,Math.ceil(sorted.length*ratio)-1)];
}
async function runScenario({users,uniqueGames,instances=4,delayMs=8,failEvery=0}){
  const heapStart=process.memoryUsage().heapUsed,cache=new Map(),locks=new Map();
  let upstreamCalls=0,cacheHits=0,failures=0;
  const queues=Array.from({length:instances},()=>createProviderQueue({concurrency:4,maxQueued:Math.max(100,users)}));
  async function resolve(instance,gameId,clientId){
    const key='game:'+gameId;
    if(cache.has(key)){cacheHits++;return cache.get(key);}
    while(locks.has(key)){await locks.get(key);if(cache.has(key)){cacheHits++;return cache.get(key);}}
    let release;locks.set(key,new Promise(resolve=>{release=resolve;}));
    try{
      return await queues[instance].run(async()=>{
        upstreamCalls++;await new Promise(resolve=>setTimeout(resolve,delayMs));
        if(failEvery&&upstreamCalls%failEvery===0)throw new Error('simulated provider failure');
        const result={ok:true,gameId,simulated:true};cache.set(key,result);return result;
      },{clientId,priority:5});
    }catch(error){failures++;throw error;}
    finally{locks.delete(key);release();}
  }
  const timings=[],started=Date.now();
  await Promise.all(Array.from({length:users},async(_,i)=>{
    const game=uniqueGames===1?'shared':String(i%uniqueGames),t0=Date.now();
    try{await resolve(i%instances,game,'client-'+i);}catch(_){}
    timings.push(Date.now()-t0);
  }));
  const elapsed=Date.now()-started,stats=queues.map(q=>q.getStats());queues.forEach(q=>q.close());
  return {
    users,uniqueGames,instances,elapsedMs:elapsed,
    requestsPerSecond:Number((users/Math.max(.001,elapsed/1000)).toFixed(1)),
    averageMs:Number((timings.reduce((s,n)=>s+n,0)/Math.max(1,timings.length)).toFixed(1)),
    p50Ms:percentile(timings,.5),p95Ms:percentile(timings,.95),p99Ms:percentile(timings,.99),
    upstreamProviderCalls:upstreamCalls,cacheHits,
    cacheHitRatePercent:Number((cacheHits/Math.max(1,users)*100).toFixed(1)),
    failures,heapDeltaBytes:process.memoryUsage().heapUsed-heapStart,
    maxQueuedObserved:Math.max(0,...stats.map(x=>x.queued))
  };
}
async function main(){
  const results=[];
  for(const users of [1,25,100,300,500]){
    results.push(await runScenario({users,uniqueGames:1}));
    results.push(await runScenario({users,uniqueGames:users}));
  }
  results.push(await runScenario({users:300,uniqueGames:300,failEvery:10}));
  console.log(JSON.stringify({
    mode:'SIMULATED_PROVIDER_ONLY',
    disclaimer:'Mock coordinator metrics only; not production throughput, provider quota, HLS bandwidth, or hosting capacity.',
    results
  },null,2));
}
if(require.main===module)main().catch(error=>{console.error(error);process.exitCode=1;});
module.exports={runScenario};
