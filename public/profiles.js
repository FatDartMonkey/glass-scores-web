'use strict';

(() => {
  const U = window.GlassProfileUtils || null;
  if (!U) return;

  const STORE_KEY = 'gs-profiles-store-v1';
  const LIB_KEY = 'glass-movie-library-v1';
  const FAV_KEY = 'scores-and-streams-favorites-v1';
  const PREFS_KEY = 'glass-preferences-v1';

  let dialog = null;
  let pickedAvatar = 'sky';

  function readStore() {
    try {
      return U.normalizeStore(JSON.parse(localStorage.getItem(STORE_KEY) || '{}'));
    } catch (_) {
      return U.createDefaultStore();
    }
  }

  function writeStore(store) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (_) {}
  }

  function snapshotCurrentData() {
    const read = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
    return { lib: read(LIB_KEY), fav: read(FAV_KEY), prefs: read(PREFS_KEY) };
  }

  function applySnapshot(snap) {
    if (!snap) return;
    try {
      if (snap.lib != null) localStorage.setItem(LIB_KEY, snap.lib);
      else localStorage.removeItem(LIB_KEY);
      if (snap.fav != null) localStorage.setItem(FAV_KEY, snap.fav);
      else localStorage.removeItem(FAV_KEY);
      if (snap.prefs != null) localStorage.setItem(PREFS_KEY, snap.prefs);
    } catch (_) {}
    window.dispatchEvent(new Event('glass-library-updated'));
    window.dispatchEvent(new Event('glass-preferences-updated'));
  }

  function switchProfile(targetId) {
    const store = readStore();
    if (store.activeProfileId === targetId) return;
    store.dataByProfile[store.activeProfileId] = snapshotCurrentData();
    store.activeProfileId = targetId;
    writeStore(store);
    applySnapshot(store.dataByProfile[targetId] || { lib: '{}', fav: '[]', prefs: null });
    render();
  }

  function removeFromContinueWatching(movieId) {
    try {
      const lib = JSON.parse(localStorage.getItem(LIB_KEY) || '{}');
      if (Array.isArray(lib.history)) {
        lib.history = lib.history.filter((h) => String(h?.movie?.id || h?.id) !== String(movieId));
        localStorage.setItem(LIB_KEY, JSON.stringify(lib));
        window.dispatchEvent(new Event('glass-library-updated'));
      }
    } catch (_) {}
    render();
  }

  function render() {
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.id = 'gsProfileDialog';
      dialog.className = 'gs-profile-dialog';
      dialog.setAttribute('aria-label', 'Profiles and privacy');
      document.body.appendChild(dialog);
    }
    const store = readStore();
    dialog.replaceChildren();

    const head = document.createElement('div');
    head.className = 'gs-prof-head';
    const h2 = document.createElement('h2');
    h2.textContent = 'Profiles';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'gs-prof-btn';
    closeBtn.textContent = 'Done';
    closeBtn.addEventListener('click', () => dialog.close());
    head.append(h2, closeBtn);
    dialog.appendChild(head);

    const grid = document.createElement('div');
    grid.className = 'gs-prof-grid';
    for (const p of store.profiles) {
      const preset = U.getAvatarPreset(p.avatar);
      const card = document.createElement('div');
      card.className = 'gs-prof-card' + (p.id === store.activeProfileId ? ' is-active' : '');
      card.tabIndex = 0;
      card.addEventListener('click', () => switchProfile(p.id));
      const av = document.createElement('div');
      av.className = 'gs-prof-avatar av-' + preset.id;
      av.textContent = preset.emoji;
      const nm = document.createElement('span');
      nm.className = 'gs-prof-name';
      nm.textContent = p.name;
      card.append(av, nm);
      if (!p.isGuest) {
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'gs-prof-del';
        del.title = 'Delete profile';
        del.textContent = '×';
        del.addEventListener('click', (e) => {
          e.stopPropagation();
          writeStore(U.removeProfile(readStore(), p.id));
          render();
        });
        card.appendChild(del);
      }
      grid.appendChild(card);
    }
    dialog.appendChild(grid);

    // Create new profile form
    const form = document.createElement('form');
    form.className = 'gs-prof-form';
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.placeholder = 'New profile name (e.g. Alex, Living Room)';
    inp.maxLength = 28;
    const avRow = document.createElement('div');
    avRow.className = 'gs-prof-avatars-row';
    for (const preset of U.AVATAR_PRESETS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'gs-prof-av-pick av-' + preset.id + (pickedAvatar === preset.id ? ' is-selected' : '');
      b.textContent = preset.emoji;
      b.title = preset.label;
      b.addEventListener('click', () => {
        pickedAvatar = preset.id;
        avRow.querySelectorAll('.gs-prof-av-pick').forEach((n) => n.classList.remove('is-selected'));
        b.classList.add('is-selected');
      });
      avRow.appendChild(b);
    }
    const addBtn = document.createElement('button');
    addBtn.type = 'submit';
    addBtn.className = 'gs-prof-btn is-primary';
    addBtn.textContent = 'Create profile';
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!inp.value.trim()) return;
      try {
        const res = U.createProfile(readStore(), { name: inp.value, avatar: pickedAvatar });
        writeStore(res.store);
        inp.value = '';
        render();
      } catch (_) {}
    });
    form.append(inp, avRow, addBtn);
    dialog.appendChild(form);

    // Private viewing mode
    const priv = document.createElement('label');
    priv.className = 'gs-prof-toggle';
    const privTxt = document.createElement('span');
    privTxt.textContent = 'Private viewing mode (pause history)';
    const privChk = document.createElement('input');
    privChk.type = 'checkbox';
    privChk.checked = store.privateMode;
    privChk.addEventListener('change', () => {
      const next = readStore();
      next.privateMode = privChk.checked;
      writeStore(next);
    });
    priv.append(privTxt, privChk);
    dialog.appendChild(priv);

    // Continue Watching quick remove list
    try {
      const lib = JSON.parse(localStorage.getItem(LIB_KEY) || '{}');
      const hist = Array.isArray(lib.history) ? lib.history.slice(0, 6) : [];
      if (hist.length) {
        const hWrap = document.createElement('div');
        hWrap.className = 'gs-prof-history';
        const ht = document.createElement('strong');
        ht.style.fontSize = '12px';
        ht.style.color = '#a4afc4';
        ht.textContent = 'CONTINUE WATCHING';
        hWrap.appendChild(ht);
        for (const h of hist) {
          const m = h && (h.movie || h);
          if (!m || !m.id) continue;
          const row = document.createElement('div');
          row.className = 'gs-prof-hist-row';
          const lbl = document.createElement('span');
          lbl.textContent = m.name || m.title || m.id;
          const rm = document.createElement('button');
          rm.type = 'button';
          rm.className = 'gs-prof-btn';
          rm.textContent = 'Remove';
          rm.addEventListener('click', () => removeFromContinueWatching(m.id));
          row.append(lbl, rm);
          hWrap.appendChild(row);
        }
        dialog.appendChild(hWrap);
      }
    } catch (_) {}

    const note = document.createElement('p');
    note.className = 'gs-prof-note';
    note.textContent = 'Profiles keep separate watch histories, lists, favorite teams, and preferences on this device. Use Options → Library Backup (JSON) to move data between devices; automatic cloud sync requires connecting a backend database (such as Firebase Firestore or Cloudflare D1).';
    dialog.appendChild(note);
  }

  function open() {
    render();
    if (!dialog.open) dialog.showModal();
  }

  window.GlassProfiles = {
    open,
    getActiveProfile: () => {
      const s = readStore();
      return s.profiles.find((p) => p.id === s.activeProfileId) || s.profiles[0];
    },
    isPrivateMode: () => readStore().privateMode === true,
    switchProfile
  };
})();
