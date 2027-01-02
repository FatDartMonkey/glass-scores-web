'use strict';

(() => {
  const U = window.GlassMovieSmartUtils || null;
  if (!U) return;

  const LIB_KEY = 'glass-movie-library-v1';
  const OUTCOMES_KEY = 'gs-source-outcomes-v1';
  const CINEMETA = 'https://v3-cinemeta.strem.io';

  function readLibrary() {
    try {
      const raw = JSON.parse(localStorage.getItem(LIB_KEY) || '{}');
      return raw && typeof raw === 'object' ? raw : {};
    } catch (_) {
      return {};
    }
  }

  function recordOutcome(sourceKey, ok) {
    try {
      const prev = JSON.parse(localStorage.getItem(OUTCOMES_KEY) || '{}');
      const next = U.recordSourceAttempt(prev, sourceKey, ok);
      localStorage.setItem(OUTCOMES_KEY, JSON.stringify(next));
    } catch (_) {}
  }

  function getNetworkInfo() {
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (!conn) return null;
    return {
      effectiveType: conn.effectiveType || '',
      downlink: Number(conn.downlink) || 0,
      saveData: Boolean(conn.saveData)
    };
  }

  function openMovieDirectly(item) {
    if (item && item.id && window.GlassMovies && typeof window.GlassMovies.openItem === 'function') {
      if (window.GlassMovies.openItem(item, false)) return;
    }
    const q = document.getElementById('query');
    if (q && item && item.name) {
      location.hash = '#search';
      setTimeout(() => {
        q.value = item.name;
        q.dispatchEvent(new Event('input', { bubbles: true }));
      }, 150);
    }
  }

  // Upcoming Release Calendar dialog backed by real Cinemeta catalog
  let calDialog = null;
  async function openUpcomingCalendar() {
    if (!calDialog) {
      calDialog = document.createElement('dialog');
      calDialog.id = 'gsUpcomingDialog';
      calDialog.className = 'gs-cal-dialog';
      calDialog.setAttribute('aria-label', 'Upcoming release calendar');
      document.body.appendChild(calDialog);
    }
    calDialog.replaceChildren();
    const head = document.createElement('div');
    head.className = 'gs-cal-head';
    const h2 = document.createElement('h2');
    h2.textContent = 'Upcoming Release Calendar';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'gs-cal-btn';
    closeBtn.textContent = 'Close';
    closeBtn.addEventListener('click', () => calDialog.close());
    head.append(h2, closeBtn);

    const list = document.createElement('div');
    list.className = 'gs-cal-list';
    const loading = document.createElement('p');
    loading.textContent = 'Loading upcoming movies and shows…';
    list.appendChild(loading);
    calDialog.append(head, list);
    if (!calDialog.open) calDialog.showModal();

    try {
      const year = new Date().getFullYear();
      const [mRes, sRes] = await Promise.allSettled([
        fetch(`${CINEMETA}/catalog/movie/year/year=${year}.json`).then((r) => r.json()),
        fetch(`${CINEMETA}/catalog/series/year/year=${year}.json`).then((r) => r.json())
      ]);
      const combined = [];
      if (mRes.status === 'fulfilled' && Array.isArray(mRes.value?.metas)) {
        combined.push(...mRes.value.metas.slice(0, 18).map((x) => ({ ...x, type: 'movie' })));
      }
      if (sRes.status === 'fulfilled' && Array.isArray(sRes.value?.metas)) {
        combined.push(...sRes.value.metas.slice(0, 12).map((x) => ({ ...x, type: 'series' })));
      }
      const items = U.extractUpcomingReleases(combined, year).slice(0, 24);
      list.replaceChildren();
      if (!items.length) {
        const empty = document.createElement('p');
        empty.textContent = 'No upcoming releases returned by the catalog right now.';
        list.appendChild(empty);
        return;
      }
      for (const item of items) {
        const row = document.createElement('div');
        row.className = 'gs-cal-item';
        const img = document.createElement('img');
        if (item.poster) img.src = item.poster;
        img.alt = '';
        img.loading = 'lazy';
        const info = document.createElement('div');
        const st = document.createElement('strong');
        st.textContent = item.name || 'Untitled';
        const meta = document.createElement('span');
        meta.textContent = [item.type === 'series' ? 'TV Series' : 'Movie', Array.isArray(item.genres) ? item.genres.slice(0, 2).join(', ') : ''].filter(Boolean).join(' · ');
        info.append(st, meta);
        const yr = document.createElement('div');
        yr.className = 'gs-cal-year';
        yr.textContent = String(item.releaseInfo || item.year || year);
        row.append(img, info, yr);
        row.addEventListener('click', () => {
          calDialog.close();
          openMovieDirectly(item);
        });
        row.style.cursor = 'pointer';
        list.appendChild(row);
      }
    } catch (_) {
      list.replaceChildren();
      const err = document.createElement('p');
      err.textContent = 'Could not load the release calendar right now.';
      list.appendChild(err);
    }
  }

  // Personalized "Because You Watched" shelf on Home using real watch history
  async function renderBecauseYouWatched() {
    const shelves = document.getElementById('shelves');
    if (!shelves || document.getElementById('gsRecShelf')) return;
    const lib = readLibrary();
    const history = Array.isArray(lib.history) ? lib.history : [];
    if (!history.length) return;
    try {
      const topGenre = (() => {
        for (const h of history) {
          const g = h && h.movie && Array.isArray(h.movie.genres) && h.movie.genres[0];
          if (g) return String(g);
        }
        return '';
      })();
      const url = topGenre
        ? `${CINEMETA}/catalog/movie/top/genre=${encodeURIComponent(topGenre)}.json`
        : `${CINEMETA}/catalog/movie/top.json`;
      const data = await fetch(url).then((r) => r.json());
      const pool = Array.isArray(data?.metas) ? data.metas : [];
      const rec = U.buildRecommendationsFromHistory(history, pool, 12);
      if (!rec.items.length) return;

      const heading = rec.anchor && rec.anchor.name
        ? `Because you watched ${rec.anchor.name}`
        : 'Picked for you';

      let sec = null;
      if (window.GlassMovies && typeof window.GlassMovies.buildShelf === 'function') {
        sec = window.GlassMovies.buildShelf(heading, rec.items);
        if (sec) sec.id = 'gsRecShelf';
      }
      if (!sec) {
        sec = document.createElement('section');
        sec.id = 'gsRecShelf';
        sec.className = 'gs-rec-shelf';
        const h2 = document.createElement('h2');
        h2.textContent = heading;
        const track = document.createElement('div');
        track.className = 'gs-rec-track';
        for (const item of rec.items) {
          const card = document.createElement('button');
          card.type = 'button';
          card.className = 'gs-rec-card';
          const img = document.createElement('img');
          img.className = 'gs-rec-poster';
          if (item.poster) img.src = item.poster;
          img.alt = '';
          img.loading = 'lazy';
          const t = document.createElement('div');
          t.className = 'gs-rec-title';
          t.textContent = item.name || 'Title';
          const m = document.createElement('div');
          m.className = 'gs-rec-meta';
          m.textContent = [item.year || item.releaseInfo || '', item.imdbRating ? `★ ${item.imdbRating}` : ''].filter(Boolean).join(' · ');
          card.append(img, t, m);
          card.addEventListener('click', () => openMovieDirectly(item));
          track.appendChild(card);
        }
        sec.append(h2, track);
      }
      const recentShelf = document.getElementById('recent');
      if (recentShelf && recentShelf.parentElement === shelves) {
        recentShelf.after(sec);
      } else {
        shelves.prepend(sec);
      }
    } catch (_) {}
  }

  // Check followed/watched series for newly aired episodes via live Cinemeta metadata
  async function checkNewEpisodes(btn) {
    const lib = readLibrary();
    const shows = lib.shows && typeof lib.shows === 'object' ? Object.entries(lib.shows) : [];
    if (!shows.length) return;
    let foundCount = 0;
    let sampleTitle = '';
    for (const [id, st] of shows.slice(0, 5)) {
      if (!/^tt\d{5,12}$/.test(id)) continue;
      try {
        const meta = await fetch(`${CINEMETA}/meta/series/${id}.json`).then((r) => r.json());
        const videos = Array.isArray(meta?.meta?.videos) ? meta.meta.videos : [];
        const watched = (st && st.watched) || {};
        const now = Date.now();
        const latestAired = videos.filter((v) => v && v.season > 0 && (!v.released || Date.parse(v.released) <= now)).pop();
        if (latestAired) {
          const k = `s${latestAired.season}e${latestAired.episode}`;
          if (!watched[k]) {
            foundCount += 1;
            if (!sampleTitle) sampleTitle = meta.meta.name || id;
          }
        }
      } catch (_) {}
    }
    if (foundCount > 0 && btn) {
      btn.textContent = `New Episodes (${foundCount})`;
      btn.title = sampleTitle ? `Latest unwatched available in ${sampleTitle}` : 'New episodes available';
      btn.hidden = false;
      btn.onclick = () => {
        location.hash = '#library';
      };
    }
  }

  // Inject Upcoming Calendar button & New Episodes alert pill into Home filter row
  function mountButtons() {
    const actions = document.querySelector('#home .filterRowActions');
    if (!actions || document.getElementById('gsCalendarBtn')) return;
    const calBtn = document.createElement('button');
    calBtn.id = 'gsCalendarBtn';
    calBtn.type = 'button';
    calBtn.className = 'gs-cal-btn';
    calBtn.textContent = 'Upcoming Calendar';
    calBtn.addEventListener('click', () => void openUpcomingCalendar());
    const epBtn = document.createElement('button');
    epBtn.id = 'gsNewEpBtn';
    epBtn.type = 'button';
    epBtn.className = 'gs-ep-alert-btn';
    epBtn.hidden = true;
    actions.prepend(epBtn, calBtn);
    void checkNewEpisodes(epBtn);
  }

  window.addEventListener('DOMContentLoaded', () => {
    mountButtons();
    setTimeout(() => void renderBecauseYouWatched(), 1200);
  });

  window.GlassSmartAutoplay = {
    recordOutcome,
    getNetworkInfo,
    openUpcomingCalendar
  };
})();
