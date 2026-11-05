'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createProviderQueue } = require('../lib/provider-queue');
test('queue respects configured concurrency', async () => {
  const q=createProviderQueue({concurrency:2,maxQueued:20}); let active=0,peak=0;
  const jobs=Array.from({length:12},(_,i)=>q.run(async()=>{
    active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,5));active--;return i;
  }));
  const values=await Promise.all(jobs);
  assert.equal(values.length,12);assert.equal(peak,2);assert.equal(q.getStats().active,0);
});
test('queue rejects excess work with backpressure', async () => {
  const q=createProviderQueue({concurrency:1,maxQueued:1});
  let release;const gate=new Promise(r=>{release=r;});
  const first=q.run(()=>gate),second=q.run(()=>2);
  await assert.rejects(q.run(()=>3),{code:'PROVIDER_QUEUE_FULL'});
  release(1);assert.equal(await first,1);assert.equal(await second,2);
});
test('live work gets priority', async () => {
  const q=createProviderQueue({concurrency:1,maxQueued:10});
  let release;const gate=new Promise(r=>{release=r;});const order=[];
  const first=q.run(async()=>{await gate;order.push('first');});
  const low=q.run(async()=>order.push('low'),{priority:0});
  const live=q.run(async()=>order.push('live'),{priority:10});
  release();await Promise.all([first,low,live]);assert.deepEqual(order,['first','live','low']);
});
test('equal-priority client jobs rotate fairly', async () => {
  const q=createProviderQueue({concurrency:1,maxQueued:10});
  let release;const gate=new Promise(r=>{release=r;});const order=[];
  const first=q.run(async()=>{await gate;order.push('a1');},{clientId:'a'});
  const a2=q.run(async()=>order.push('a2'),{clientId:'a'});
  const b1=q.run(async()=>order.push('b1'),{clientId:'b'});
  release();await Promise.all([first,a2,b1]);assert.deepEqual(order,['a1','b1','a2']);
});
test('failed jobs do not stall later work', async () => {
  const q=createProviderQueue({concurrency:1,maxQueued:5});
  await assert.rejects(q.run(async()=>{throw new Error('upstream');}),/upstream/);
  assert.equal(await q.run(async()=>42),42);
});

test('queue allows parallel requests while maintaining global start spacing', async () => {
  const q = createProviderQueue({ concurrency: 3, minIntervalMs: 25, maxQueued: 20 });
  let active = 0;
  let peak = 0;
  const starts = [];
  const jobs = Array.from({ length: 6 }, () => q.run(async () => {
    starts.push(Date.now());
    active += 1;
    peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, 100));
    active -= 1;
  }));
  await Promise.all(jobs);
  assert.ok(peak > 1, 'more than one provider request should overlap');
  assert.ok(peak <= 3, 'configured concurrency must be respected');
  for (let i = 1; i < starts.length; i += 1) {
    assert.ok(starts[i] - starts[i - 1] >= 20, 'global request spacing should be maintained');
  }
  q.close();
});
