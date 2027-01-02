'use strict';

(() => {
  const EMOJIS = ['🔥', '😂', '😮', '👏', '❤️', '🏆'];
  let drawer = null;
  let roomId = '';
  let myId = 'u_' + Math.random().toString(36).slice(2, 8);
  let myName = 'Viewer';
  let hostId = '';
  let delaySec = 0;
  let participants = new Map();
  let messages = [];
  let channel = null;

  function activeProfileName() {
    try {
      const p = window.GlassProfiles && window.GlassProfiles.getActiveProfile();
      if (p && p.name) return p.name;
    } catch (_) {}
    return 'Viewer-' + myId.slice(-3).toUpperCase();
  }

  function floatEmoji(emoji) {
    const el = document.createElement('div');
    el.className = 'gs-wp-float-emoji';
    el.textContent = emoji;
    el.style.right = `${60 + Math.round(Math.random() * 200)}px`;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1700);
  }

  function addSystemMsg(text) {
    messages.push({ sys: true, text });
    if (messages.length > 80) messages = messages.slice(-80);
    renderMessages();
  }

  function broadcast(payload) {
    if (!channel) return;
    // Security: never transmit credentials, API keys, or signed playback URLs.
    channel.postMessage({ ...payload, roomId, from: myId, name: myName, at: Date.now() });
  }

  function joinRoom(id, isHost = false) {
    if (channel) { try { channel.close(); } catch (_) {} channel = null; }
    roomId = String(id || '').trim() || ('GS-' + Math.random().toString(36).slice(2, 7).toUpperCase());
    myName = activeProfileName();
    if (isHost || !hostId) hostId = myId;
    participants.clear();
    participants.set(myId, myName);
    messages = [];
    if ('BroadcastChannel' in window) {
      channel = new BroadcastChannel('glass-streams-party-' + roomId);
      channel.onmessage = (event) => {
        const d = event && event.data;
        if (!d || d.from === myId) return;
        if (d.type === 'join') {
          participants.set(d.from, d.name || 'Guest');
          addSystemMsg(`${d.name || 'Guest'} joined the room.`);
          broadcast({ type: 'presence', hostId });
          render();
        } else if (d.type === 'presence') {
          participants.set(d.from, d.name || 'Guest');
          if (d.hostId) hostId = d.hostId;
          render();
        } else if (d.type === 'chat') {
          messages.push({ sys: false, name: d.name || 'Guest', text: String(d.text || '').slice(0, 400) });
          renderMessages();
        } else if (d.type === 'emoji') {
          floatEmoji(String(d.emoji || '🔥'));
        } else if (d.type === 'host-transfer' && d.newHostId) {
          hostId = d.newHostId;
          addSystemMsg(`Host transferred to ${participants.get(hostId) || 'a participant'}.`);
          render();
        } else if (d.type === 'sync') {
          delaySec = Number(d.delaySec) || 0;
          addSystemMsg(`Host synced playback (${d.action || 'update'}${delaySec ? `, ${delaySec}s delay` : ''}).`);
        }
      };
      broadcast({ type: 'join' });
    }
    addSystemMsg(`Room ${roomId} ready. Each viewer uses their own authorized source.`);
    render();
  }

  function inviteLink() {
    const u = new URL(location.href);
    u.searchParams.set('party', roomId);
    return u.toString();
  }

  function renderMessages() {
    if (!drawer) return;
    const box = drawer.querySelector('#gsWpMsgs');
    if (!box) return;
    box.replaceChildren();
    for (const m of messages) {
      const div = document.createElement('div');
      div.className = 'gs-wp-msg' + (m.sys ? ' is-sys' : '');
      if (m.sys) {
        div.textContent = m.text;
      } else {
        const b = document.createElement('b');
        b.textContent = m.name;
        div.append(b, document.createTextNode(m.text));
      }
      box.appendChild(div);
    }
    box.scrollTop = box.scrollHeight;
  }

  function render() {
    if (!drawer) {
      drawer = document.createElement('aside');
      drawer.id = 'gsWatchPartyDrawer';
      drawer.className = 'gs-wp-drawer';
      drawer.setAttribute('aria-label', 'Watch Party');
      drawer.hidden = true;
      document.body.appendChild(drawer);
    }
    drawer.replaceChildren();

    const head = document.createElement('div');
    head.className = 'gs-wp-head';
    const title = document.createElement('strong');
    title.textContent = roomId ? `Watch Party · ${roomId}` : 'Watch Party';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'gs-wp-btn';
    closeBtn.textContent = 'Close';
    closeBtn.addEventListener('click', () => { drawer.hidden = true; });
    head.append(title, closeBtn);
    drawer.appendChild(head);

    const ctrl = document.createElement('div');
    ctrl.className = 'gs-wp-section';
    if (!roomId) {
      const createBtn = document.createElement('button');
      createBtn.type = 'button';
      createBtn.className = 'gs-wp-btn is-primary';
      createBtn.textContent = 'Start private room';
      createBtn.addEventListener('click', () => joinRoom('', true));

      const joinRow = document.createElement('div');
      joinRow.className = 'gs-wp-row';
      const codeInp = document.createElement('input');
      codeInp.type = 'text';
      codeInp.className = 'gs-wp-input';
      codeInp.placeholder = 'Enter room code (e.g. GS-AB12C)';
      const joinBtn = document.createElement('button');
      joinBtn.type = 'button';
      joinBtn.className = 'gs-wp-btn';
      joinBtn.textContent = 'Join';
      joinBtn.addEventListener('click', () => {
        if (codeInp.value.trim()) joinRoom(codeInp.value.trim().toUpperCase(), false);
      });
      joinRow.append(codeInp, joinBtn);
      ctrl.append(createBtn, joinRow);
    } else {
      const linkRow = document.createElement('div');
      linkRow.className = 'gs-wp-row';
      const linkInp = document.createElement('input');
      linkInp.type = 'text';
      linkInp.readOnly = true;
      linkInp.className = 'gs-wp-input';
      linkInp.value = inviteLink();
      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'gs-wp-btn';
      copyBtn.textContent = 'Copy';
      copyBtn.addEventListener('click', () => {
        navigator.clipboard?.writeText(inviteLink()).catch(() => {});
        copyBtn.textContent = 'Copied';
        setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1400);
      });
      linkRow.append(linkInp, copyBtn);

      const syncRow = document.createElement('div');
      syncRow.className = 'gs-wp-row';
      const isHost = hostId === myId;
      const syncBtn = document.createElement('button');
      syncBtn.type = 'button';
      syncBtn.className = 'gs-wp-btn';
      syncBtn.textContent = isHost ? 'Sync play/pause' : 'Request sync';
      syncBtn.addEventListener('click', () => {
        broadcast({ type: 'sync', action: isHost ? 'resync' : 'ping', delaySec });
        addSystemMsg(`Sent sync signal${delaySec ? ` (${delaySec}s sports delay)` : ''}.`);
      });
      const delaySel = document.createElement('select');
      delaySel.className = 'gs-wp-input';
      for (const s of [0, 10, 20, 30, 60]) {
        const o = document.createElement('option');
        o.value = String(s);
        o.textContent = s === 0 ? 'Delay: 0s' : `Delay: ${s}s`;
        delaySel.appendChild(o);
      }
      delaySel.value = String(delaySec);
      delaySel.addEventListener('change', () => { delaySec = Number(delaySel.value) || 0; });
      syncRow.append(syncBtn, delaySel);

      const plist = document.createElement('div');
      plist.textContent = `Viewers (${participants.size}): ${[...participants.values()].join(', ')}${isHost ? ' (Host)' : ''}`;
      ctrl.append(linkRow, syncRow, plist);
    }

    const note = document.createElement('p');
    note.className = 'gs-wp-note';
    note.textContent = 'Local tab/window sync uses BroadcastChannel. Never shares credentials or signed URLs. Multi-device real-time parties require connecting a WebSocket relay server.';
    ctrl.appendChild(note);
    drawer.appendChild(ctrl);

    const msgs = document.createElement('div');
    msgs.id = 'gsWpMsgs';
    msgs.className = 'gs-wp-messages';
    drawer.appendChild(msgs);

    const reacts = document.createElement('div');
    reacts.className = 'gs-wp-reactions';
    for (const em of EMOJIS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'gs-wp-react-btn';
      b.textContent = em;
      b.addEventListener('click', () => {
        floatEmoji(em);
        broadcast({ type: 'emoji', emoji: em });
      });
      reacts.appendChild(b);
    }
    drawer.appendChild(reacts);

    const chat = document.createElement('form');
    chat.className = 'gs-wp-chat-form';
    const cinp = document.createElement('input');
    cinp.type = 'text';
    cinp.className = 'gs-wp-input';
    cinp.placeholder = 'Say something…';
    const send = document.createElement('button');
    send.type = 'submit';
    send.className = 'gs-wp-btn is-primary';
    send.textContent = 'Send';
    chat.addEventListener('submit', (e) => {
      e.preventDefault();
      const txt = cinp.value.trim();
      if (!txt) return;
      cinp.value = '';
      messages.push({ sys: false, name: myName || activeProfileName(), text: txt });
      renderMessages();
      broadcast({ type: 'chat', text: txt });
    });
    chat.append(cinp, send);
    drawer.appendChild(chat);
    renderMessages();
  }

  function open() {
    render();
    drawer.hidden = false;
  }

  window.addEventListener('DOMContentLoaded', () => {
    const param = new URLSearchParams(location.search).get('party');
    if (param) {
      open();
      joinRoom(param, false);
    }
  });

  window.GlassWatchParty = { open, joinRoom };
})();
