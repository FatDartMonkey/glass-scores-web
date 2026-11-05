'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { acquireSharedLock, waitForSharedResult } = require('../lib/shared-lock');
test('shared lock uses NX lease and token-checked release', async () => {
  const store=new Map();
  const command=async args=>{
    if(args[0]==='SET'){if(store.has(args[1]))return null;store.set(args[1],args[2]);return 'OK';}
    if(args[0]==='EVAL'){if(store.get(args[4])===args[5])store.delete(args[4]);return 1;}
    return null;
  };
  const lock=await acquireSharedLock({command,key:'game-a',waitMs:0});
  assert.ok(lock);await lock.release();assert.equal(store.size,0);
});
test('two instances cannot acquire one active lock', async () => {
  const store=new Map();
  const command=async args=>{
    if(args[0]==='SET'){if(store.has(args[1]))return null;store.set(args[1],args[2]);return 'OK';}
    return null;
  };
  const a=await acquireSharedLock({command,key:'game-a',waitMs:0});
  const b=await acquireSharedLock({command,key:'game-a',waitMs:0});
  assert.ok(a);assert.equal(b,null);
});
test('waiter sees a shared cached result', async () => {
  const item={ok:true};
  const result=await waitForSharedResult({
    command:async()=>JSON.stringify({result:item,expiresAt:Date.now()+1000}),
    storageKey:'cache',waitMs:0
  });
  assert.equal(result.status,'result');assert.deepEqual(result.result,item);
});
test('waiter distinguishes lock release from Redis outage', async () => {
  const released=await waitForSharedResult({command:async()=>null,storageKey:'cache',lockKey:'lock',waitMs:0});
  const unavailable=await waitForSharedResult({command:async()=>undefined,storageKey:'cache',lockKey:'lock',waitMs:0});
  assert.equal(released.status,'released');assert.equal(unavailable.status,'unavailable');
});
