'use strict';

// Run on the viewer's computer, alongside Discord. No bot, tokens or dependencies.
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const APP_ID = '1588277149826293864';
const HOST = '127.0.0.1';
const PORT = 37653;
const TTL = 75000; // Allow a minute for background browser timer throttling.

function ipcPaths() {
  const names = Array.from({ length: 10 }, (_, i) => 'discord-ipc-' + i);
  if (process.platform === 'win32') return names.map(n => '\\\\.\\pipe\\' + n);
  const { XDG_RUNTIME_DIR, TMPDIR, TMP, TEMP } = process.env;
  const dirs = new Set([XDG_RUNTIME_DIR, TMPDIR, TMP, TEMP, '/tmp'].filter(Boolean));
  return [...dirs].flatMap(dir => names.map(n => path.join(dir, n)));
}

function frame(op, payload) {
  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(JSON.stringify(payload));
  const header = Buffer.alloc(8);
  header.writeUInt32LE(op);
  header.writeUInt32LE(data.length, 4);
  return Buffer.concat([header, data]);
}

function discord(paths = ipcPaths()) {
  let socket, pending, displayed;
  let input = Buffer.alloc(0);

  function disconnect() {
    if (socket) socket.destroy();
    socket = displayed = null;
    input = Buffer.alloc(0);
    pending?.reject(new Error('Discord connection closed'));
  }

  function read(chunk) {
    input = Buffer.concat([input, chunk]);
    while (input.length >= 8) {
      const op = input.readUInt32LE();
      const length = input.readUInt32LE(4);
      if (length > 1024 * 1024 || op === 2) return disconnect();
      if (input.length < length + 8) return;
      const body = input.subarray(8, length + 8);
      input = input.subarray(8 + length);
      if (op === 3) socket.write(frame(4, body));
      if (op !== 1 || !pending) continue;
      let msg;
      try { msg = JSON.parse(body); } catch { return disconnect(); }
      if (msg.evt === 'ERROR') return disconnect();
      if (pending.nonce ? msg.nonce === pending.nonce : msg.evt === 'READY') pending.resolve();
    }
  }

  // Exactly one handshake or command is outstanding at any time.
  function request(op, payload) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(disconnect, 3000);
      function finish(callback) {
        return value => {
          clearTimeout(timer);
          pending = null;
          callback(value);
        };
      }
      pending = { nonce: payload.nonce, resolve: finish(resolve), reject: finish(reject) };
      socket.write(frame(op, payload));
    });
  }

  async function connect() {
    for (const file of paths) {
      const s = net.createConnection(file);
      socket = s;
      s.on('error', () => s.destroy());
      s.on('close', () => { if (s === socket) disconnect(); });
      s.on('data', bytes => { if (s === socket) read(bytes); });
      try {
        await request(0, { v: 1, client_id: APP_ID });
        return;
      } catch { disconnect(); }
    }
    throw new Error('Open Discord desktop to share your game.');
  }

  async function update(active) {
    if (!active && !socket) return;
    if (active && displayed === active && socket && !socket.destroyed) return;
    if (!socket || socket.destroyed) {
      if (!active) return disconnect();
      await connect();
    }
    const activity = active ? {
      type: 3,
      details: active.title,
      status_display_type: 2,
      timestamps: { start: active.start }
    } : null;
    await request(1, { cmd: 'SET_ACTIVITY', nonce: randomUUID(), args: { pid: process.pid, activity } });
    displayed = active;
    if (!active) disconnect();
  }

  return { update, disconnect };
}

function validTitle(value) {
  return typeof value === 'string' && value.trim().length >= 2 && Buffer.byteLength(value) <= 128 &&
    !/[\p{C}<>/\\?=@#%]|www\.|\b\w+\.\w{2,}\b|\b(?:token|bearer|password|secret|api[_-]?key)\b/iu.test(value);
}

function createBridge(origin, rpc = discord(), port = PORT, now = Date.now) {
  const tabs = new Map();
  let order = 0;
  let queue = Promise.resolve();
  function latest() {
    let winner = null;
    for (const { activity } of tabs.values()) {
      if (activity && (!winner || activity.order > winner.order)) winner = activity;
    }
    return winner;
  }
  function sync() {
    queue = queue.catch(() => {}).then(() => rpc.update(latest()));
    return queue;
  }
  function expire() {
    let changed = false;
    for (const [id, entry] of tabs) {
      if (now() - entry.time < TTL) continue;
      tabs.delete(id);
      if (entry.activity) changed = true;
    }
    if (changed) return sync();
  }

  const server = http.createServer({ requestTimeout: 5000, maxHeaderSize: 8192 }, async (req, res) => {
    function end(status) { res.writeHead(status); res.end(); }
    if (req.headers.host !== HOST + ':' + server.address().port ||
        req.headers.origin !== origin || req.url !== '/presence') return end(403);
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'POST');
      res.setHeader('Access-Control-Max-Age', '600');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.setHeader('Access-Control-Allow-Private-Network', 'true');
      return end(204);
    }
    if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json') return end(400);
    let data;
    try {
      let body = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 1024) return end(413);
      }
      data = JSON.parse(body);
    } catch { return end(400); }
    if (!data || Object.keys(data).some(k => !['id', 'seq', 'title'].includes(k)) ||
        typeof data.id !== 'string' || !/^[a-f0-9-]{36}$/.test(data.id) ||
        !Number.isSafeInteger(data.seq) || data.seq < 1 ||
        !(data.title === null || validTitle(data.title))) return end(400);

    const old = tabs.get(data.id);
    if (old && data.seq <= old.seq) return end(204);
    if (!old && tabs.size >= 128) return end(429);
    const activity = data.title === null ? null : old?.activity?.title === data.title
      ? old.activity : { title: data.title, start: Math.floor(now() / 1000), order: ++order };
    tabs.set(data.id, { activity, seq: data.seq, time: now() });
    try {
      await sync();
      end(activity && latest() !== activity ? 202 : 204);
    } catch { end(503); }
  });
  const timer = setInterval(() => Promise.resolve(expire()).catch(() => {}), 5000);
  timer.unref();
  server.on('close', () => { clearInterval(timer); rpc.disconnect(); });
  return { server, expire, start: () => server.listen(port, HOST) };
}

function site(input) {
  const url = new URL(input);
  if (url.origin !== input.replace(/\/$/, '') ||
      !(url.protocol === 'https:' || (url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname)))) {
    throw new Error('Use the exact site origin.');
  }
  return url.origin;
}

if (require.main === module) {
  let origin;
  try { origin = site(process.argv[2]); } catch {
    console.error('Copy the command shown under Discord in the Glass Scores player.');
    process.exit(1);
  }
  const bridge = createBridge(origin);
  bridge.server.on('error', err => {
    console.error(err.code === 'EADDRINUSE' ? 'Another helper may already be running.' : err.message);
    process.exitCode = 1;
  });
  bridge.start().once('listening', () => {
    console.log('Glass Scores Discord helper ready for ' + origin);
    console.log('Enable sharing in the player. Press Ctrl+C to quit.');
  });
}
module.exports = { createBridge, discord, frame, site };
