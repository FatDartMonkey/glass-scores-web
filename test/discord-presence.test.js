'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const net = require('node:net');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const { createBridge, discord, frame, site } = require('../public/glass-scores-discord.cjs');
const origin = 'https://scores.example';

test('the helper accepts only an exact site origin and validated game titles', async t => {
  for (const invalid of ['null', '*', 'http://evil.example', origin + '/watch', origin + '?session=123']) {
    assert.throws(() => site(invalid));
  }
  assert.equal(site('http://localhost:3000/'), 'http://localhost:3000');
  let now = 100000;
  const shown = [];
  const rpc = { update: v => shown.push(v), disconnect() {} };
  const bridge = createBridge(origin, rpc, 0, () => now);
  const server = bridge.start();
  t.after(() => server.close());
  await once(server, 'listening');
  const endpoint = 'http://127.0.0.1:' + server.address().port + '/presence';
  async function post(data, from = origin, type = 'application/json') {
    const res = await fetch(endpoint, { method: 'POST', headers: { Origin: from,
      'Content-Type': type }, body: JSON.stringify(data) });
    return res.status;
  }
  const a = { id: randomUUID(), seq: 1, title: 'SAC vs LAL · NBA' };
  const b = { id: randomUUID(), seq: 1, title: 'Texas A&M vs USC' };
  const pre = await fetch(endpoint, { method: 'OPTIONS', headers: { Origin: origin } });
  assert.equal(pre.headers.get('access-control-allow-origin'), origin);
  assert.equal(await post(a, origin + '.invalid'), 403);
  assert.equal(await post(a, origin, 'text/plain'), 400);
  assert.equal(await post({ ...a, url: 'https://invalid.example' }), 400);
  for (const title of ['https://private.example/key', 'token abc', 'x'.repeat(129), 'hi\nthere']) {
    assert.equal(await post({ ...a, title }), 400);
  }
  assert.equal(shown.length, 0);
  assert.equal(await post(a), 204);
  now += 10000;
  assert.equal(await post(b), 204);
  assert.equal(await post({ ...a, seq: 2 }), 202);
  assert.equal(shown.at(-1).title, b.title);
  await post({ ...b, seq: 2, title: null });
  assert.equal(shown.at(-1).start, 100);
  await post(b); // a delayed update must not resurrect a closed player
  assert.equal(shown.at(-1).title, a.title);
  now += 76000;
  await bridge.expire();
  assert.equal(shown.at(-1), null);
});

test('Discord IPC handshake, fragmented messages, ping, deduplication and clearing', async t => {
  // A loopback mock exercises the byte stream without requiring a Discord installation.
  const messages = [];
  const mock = net.createServer(socket => {
    let bytes = Buffer.alloc(0);
    socket.on('data', chunk => {
      bytes = Buffer.concat([bytes, chunk]);
      while (bytes.length >= 8 && bytes.length >= 8 + bytes.readUInt32LE(4)) {
        const size = 8 + bytes.readUInt32LE(4);
        const op = bytes.readUInt32LE(0);
        const msg = JSON.parse(bytes.subarray(8, size));
        bytes = bytes.subarray(size);
        messages.push({ op, msg });
        if (op === 0) {
          const reply = Buffer.concat([frame(1, { evt: 'READY' }), frame(3, { ping: true })]);
          socket.write(reply.subarray(0, 4));
          setImmediate(() => socket.write(reply.subarray(4)));
        } else if (op === 1) socket.write(frame(1, { nonce: msg.nonce }));
      }
    });
  });
  mock.listen(0, '127.0.0.1');
  await once(mock, 'listening');
  const rpc = discord([{ host: '127.0.0.1', port: mock.address().port }]);
  t.after(() => { rpc.disconnect(); mock.close(); });
  const game = { title: 'Kings vs Lakers', start: 100 };
  await rpc.update(game);
  await rpc.update(game);
  await rpc.update(null);
  assert.deepEqual(messages.map(m => m.op), [0, 4, 1, 1]);
  assert.equal(messages[0].msg.client_id, '1588277149826293864');
  assert.equal(messages[2].msg.cmd, 'SET_ACTIVITY');
  assert.deepEqual(messages[2].msg.args.activity, {
    type: 3, details: game.title, status_display_type: 2, timestamps: { start: 100 }
  });
  assert.equal(messages[3].msg.args.activity, null);
});

function player(multi = false) {
  const elements = {};
  const listeners = {};
  const node = () => ({ style: {}, setAttribute() {}, before() {}, querySelector: node,
    querySelectorAll: () => [], append() {} });
  const get = id => elements[id] ??= node();
  const label = get('gameTitle');
  label.textContent = 'SAC vs LAL · NBA';
  const videos = [get('playerVideo')];
  videos[0].tagName = 'VIDEO';
  videos[0].volume = 1;
  videos[0].closest = () => ({ querySelector: () => label });
  if (multi) get('playerGrid').querySelectorAll = () => videos;
  const requests = [];
  const addEventListener = (name, cb) => { listeners[name] = cb; };
  const context = {
    window: { isSecureContext: true, addEventListener },
    document: { addEventListener, body: node(), createElement: node,
      getElementById: id => id === 'playerGrid' && !multi ? null : get(id) },
    localStorage: { getItem: () => null, setItem() {} },
    crypto: { randomUUID }, location: { origin }, navigator: { userAgent: 'Desktop' },
    setInterval() {}, clearInterval() {}, setTimeout, clearTimeout, TextEncoder, AbortSignal,
    MutationObserver: class { observe() {} },
    fetch: async (url, opts) => {
      requests.push({ url, opts, data: JSON.parse(opts.body) });
      return { status: 204, ok: true };
    }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/discord-presence.js'), 'utf8'), context);
  return { get, label, requests, videos, toggle: () => get('discordToggle').onclick(),
    fire: (event, target = videos[0]) => listeners[event]({ target }) };
}

test('opt-in requires playback, sends minimal data and clears on pause, opt-out and close', () => {
  const p = player();
  p.fire('playing');
  assert.equal(p.requests.length, 0);
  p.toggle();
  const req = p.requests[0];
  assert.equal(req.url, 'http://127.0.0.1:37653/presence');
  assert.deepEqual(Object.keys(req.data).sort(), ['id', 'seq', 'title']);
  assert.equal(req.opts.referrerPolicy, 'no-referrer');
  p.fire('waiting');
  p.fire('playing');
  assert.equal(p.requests.length, 1);
  p.fire('pause');
  p.fire('playing');
  p.toggle();
  p.toggle();
  p.fire('pagehide');
  assert.deepEqual(p.requests.map(x => x.data.title), [p.label.textContent, null, p.label.textContent,
    null, p.label.textContent, null]);
  assert.equal(p.requests.at(-1).opts.keepalive, true);
});

test('MultiView follows audio, falls back when muted and excludes unsafe titles', () => {
  const p = player(true);
  p.toggle();
  assert.equal(p.requests.length, 0);
  p.videos[0].muted = true;
  p.fire('playing');
  const other = { ...p.videos[0], muted: false,
    closest: () => ({ querySelector: () => ({ textContent: 'Rams vs Raiders' }) }) };
  p.videos.push(other);
  p.fire('playing', other);
  other.muted = true;
  p.fire('volumechange', other);
  p.label.textContent = 'https://example.invalid/playlist?token=private';
  p.fire('volumechange');
  assert.deepEqual(p.requests.map(x => x.data.title), ['SAC vs LAL · NBA', 'Rams vs Raiders', 'SAC vs LAL · NBA', null]);
});
