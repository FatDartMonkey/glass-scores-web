'use strict';

(() => {
  const PANEL_ID = 'boxingDatabasePanel';
  const NAV_ATTR = 'data-boxing-nav';
  const STYLE_ID = 'glass-boxing-system-inline-style';
  const state = { loaded: false, loading: false, error: '', events: [], fights: [], selectedFight: null, selectedDate: '', profiles: {}, panelSnapshot: null, mainTabsDisplay: null };
  const esc = (value) => String(value ?? '').replace(/[&<>\"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', "'": '&#39;' }[char]));

  function injectStyles() {
    let style = document.getElementById(STYLE_ID);
    if (!style) {
      style = document.createElement('style');
      style.id = STYLE_ID;
      document.head.append(style);
    }
    style.textContent = `
      #${PANEL_ID}{padding:0 22px 42px;overflow:auto;height:100%;box-sizing:border-box}.boxing-shell{max-width:1500px;margin:0 auto}
      .boxing-hero{display:flex;align-items:flex-end;justify-content:space-between;gap:18px;padding:24px 0 18px;position:relative;z-index:1;background:transparent}
      .boxing-kicker{font-size:11px;letter-spacing:.16em;font-weight:800;opacity:.66;text-transform:uppercase}.boxing-title{font-size:32px;line-height:1.05;font-weight:900;margin:5px 0 7px}.boxing-subtitle{max-width:820px;opacity:.72;font-size:13px;line-height:1.5}
      .boxing-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.boxing-btn{border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.055);color:inherit;border-radius:10px;min-height:38px;padding:0 13px;font-weight:800;cursor:pointer}.boxing-btn.primary{background:rgba(70,140,255,.18);border-color:rgba(90,155,255,.38)}
      .boxing-status{min-height:20px;font-size:12px;opacity:.7;margin:2px 0 14px}.boxing-day{margin:24px 0 10px;padding:10px 12px;display:flex;align-items:baseline;gap:9px;border-left:3px solid rgba(90,155,255,.72);border-radius:0 9px 9px 0;background:rgba(90,155,255,.075)}.boxing-day-title{font-size:15px;font-weight:900}.boxing-day-meta{font-size:10px;opacity:.5;text-transform:uppercase;letter-spacing:.1em}
      .boxing-card-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,245px),1fr));align-content:start;align-items:stretch;gap:10px}.boxing-card .team{min-width:0}.boxing-card .team .abbr{font-size:13px;font-weight:850;white-space:normal;overflow-wrap:anywhere;line-height:1.2}.boxing-card .team .team-logo-frame{width:24px;height:24px;display:grid;place-items:center;border-radius:50%;background:rgba(90,155,255,.16);font-size:9px;font-weight:900}.boxing-card .team .team-logo-fallback{display:block}.boxing-card .boxing-fight-extra{font-size:9px;line-height:1.35}.boxing-card{position:relative}.boxing-fight-extra{display:flex;flex-wrap:wrap;gap:6px;padding:9px 12px 12px;border-top:1px solid rgba(255,255,255,.055)}.boxing-pill{font-size:9px;font-weight:900;letter-spacing:.06em;padding:5px 7px;border-radius:7px;background:rgba(255,255,255,.045);border:1px solid rgba(255,255,255,.06);text-transform:uppercase}.boxing-pill.title{background:rgba(250,190,70,.10);color:#f2c56b;border-color:rgba(250,190,70,.18)}
      .boxing-detail{position:fixed;inset:0;z-index:80;background:rgba(0,0,0,.55);display:grid;place-items:center;padding:18px}.boxing-detail[hidden]{display:none}.boxing-detail-panel{width:min(720px,100%);max-height:min(760px,90vh);overflow:auto;border:1px solid rgba(255,255,255,.1);background:var(--panel-bg,#11151d);border-radius:18px;box-shadow:0 25px 80px rgba(0,0,0,.4)}.boxing-detail-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 18px;border-bottom:1px solid rgba(255,255,255,.07)}.boxing-detail-title{font-weight:900}.boxing-detail-close{border:0;background:transparent;color:inherit;font-size:20px;cursor:pointer}.boxing-detail-body{padding:18px}.boxing-detail-matchup{display:grid;grid-template-columns:1fr auto 1fr;gap:14px;align-items:center;text-align:center}.boxing-detail-fighter{font-size:22px;font-weight:900}.boxing-detail-vs{font-size:10px;letter-spacing:.16em;opacity:.5;font-weight:900}.boxing-detail-meta{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;margin-top:18px}.boxing-detail-meta-card{padding:12px;border-radius:11px;background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.06)}.boxing-detail-meta-label{font-size:9px;letter-spacing:.1em;opacity:.5;font-weight:900}.boxing-detail-meta-value{display:block;margin-top:4px;font-weight:800}
      .boxing-empty{padding:20px;text-align:center;opacity:.58;font-size:12px;border:1px dashed rgba(255,255,255,.1);border-radius:12px}.boxing-error{padding:14px;border-radius:12px;background:rgba(220,70,70,.09);border:1px solid rgba(220,90,90,.18);font-size:12px}.boxing-error strong{display:block;margin-bottom:4px}.boxing-nav-link{display:flex!important;align-items:center;gap:9px;width:100%;text-align:left}.boxing-nav-link .league-mark{width:20px;text-align:center}
      @media(max-width:700px){#${PANEL_ID}{padding:0 12px 28px}.boxing-hero{align-items:flex-start;flex-direction:column}.boxing-title{font-size:26px}.boxing-detail-matchup{grid-template-columns:1fr}.boxing-detail-vs{order:2}.boxing-detail-meta{grid-template-columns:1fr}}

      #${PANEL_ID} .boxing-featured{position:relative;display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:22px;min-height:205px;padding:22px 26px;margin:4px 0 12px;border:1px solid var(--card-border,rgba(255,255,255,.12));border-radius:18px;background:linear-gradient(145deg,rgba(255,255,255,.075),rgba(255,255,255,.025))}
      #${PANEL_ID} .boxing-featured-label{position:absolute;left:20px;top:18px;font-size:11px;font-weight:900;letter-spacing:.12em}
      #${PANEL_ID} .boxing-featured-label:before{content:'';display:inline-block;width:8px;height:8px;border-radius:50%;background:#f05a72;margin-right:7px}
      #${PANEL_ID} .boxing-featured-class{position:absolute;right:20px;top:18px;font-size:11px;font-weight:850;opacity:.72;text-transform:capitalize}
      #${PANEL_ID} .boxing-featured-side{display:flex;align-items:center;justify-content:center;gap:14px;min-width:0;padding-top:24px}
      #${PANEL_ID} .boxing-featured-side.right{flex-direction:row-reverse;text-align:right}
      #${PANEL_ID} .boxing-featured-avatar{width:76px;height:76px;flex:0 0 76px;display:grid;place-items:center;overflow:hidden;border-radius:50%;background:linear-gradient(145deg,rgba(105,150,220,.32),rgba(255,255,255,.07));border:1px solid rgba(255,255,255,.16);font-size:18px;font-weight:900}
      #${PANEL_ID} .boxing-featured-avatar img,#${PANEL_ID} .boxing-fighter-avatar img{width:100%;height:100%;object-fit:cover;display:block}
      #${PANEL_ID} .boxing-featured-copy{min-width:0}.boxing-featured-name{font-size:15px;font-weight:900;line-height:1.25;overflow-wrap:anywhere}.boxing-featured-record{font-size:11px;opacity:.66;margin-top:5px;font-variant-numeric:tabular-nums}
      #${PANEL_ID} .boxing-featured-center{display:flex;flex-direction:column;align-items:center;gap:12px;min-width:155px;padding-top:24px;text-align:center}
      #${PANEL_ID} .boxing-featured-vs{font-size:10px;font-weight:900;opacity:.5;letter-spacing:.14em}.boxing-featured-time{padding:7px 12px;border-radius:999px;background:rgba(45,190,120,.16);color:#7ce3ae;font-size:11px;font-weight:900;white-space:nowrap}
      #${PANEL_ID} .boxing-featured-actions{display:flex;justify-content:center;gap:8px;flex-wrap:wrap}
      #${PANEL_ID} .boxing-featured-actions button,#${PANEL_ID} .boxing-card-watch{min-height:33px;padding:0 12px;border-radius:9px;font-size:10px;font-weight:900;cursor:pointer;color:inherit;border:1px solid rgba(255,255,255,.17);background:rgba(255,255,255,.07)}
      #${PANEL_ID} .boxing-featured-actions .watch,#${PANEL_ID} .boxing-card-watch{background:rgba(35,175,105,.18);border-color:rgba(45,205,125,.48);color:#a4f2c8}
      #${PANEL_ID} .boxing-card-list{grid-template-columns:repeat(5,minmax(0,1fr));gap:10px}
      #${PANEL_ID} .boxing-card{padding:10px 12px 9px;min-width:0}
      #${PANEL_ID} .boxing-card .boxing-card-subrow{display:flex;align-items:center;justify-content:space-between;gap:6px;margin:4px 0 8px}
      #${PANEL_ID} .boxing-card .boxing-card-weight{min-width:0;font-size:9px;font-weight:900;opacity:.62;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      #${PANEL_ID} .boxing-card .boxing-card-watch{min-height:27px;padding:0 9px;font-size:9px;flex:0 0 auto}
      #${PANEL_ID} .boxing-card .fighter-row{display:grid;grid-template-columns:4px 24px minmax(0,1fr) auto!important;gap:7px!important;align-items:center;min-height:34px!important;height:34px!important;padding:2px 0}
      #${PANEL_ID} .boxing-card .fighter-row .corner{width:3px;height:19px;border-radius:4px;background:#e05b68}
      #${PANEL_ID} .boxing-card .fighter-row.corner-blue .corner{background:#5798ef}
      #${PANEL_ID} .boxing-card .fighter-row .team-logo-frame{width:24px!important;height:24px!important;min-width:24px!important;min-height:24px!important;max-width:24px!important;max-height:24px!important;flex:0 0 24px!important;border-radius:50%!important;overflow:hidden}
      #${PANEL_ID} .boxing-card .fighter-row .abbr{font-size:11px!important;font-weight:850;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      #${PANEL_ID} .boxing-card .fighter-row .record{display:block!important;font-size:9px;font-weight:800;white-space:nowrap;opacity:.72;font-variant-numeric:tabular-nums}
      #${PANEL_ID} .boxing-card .boxing-fight-extra{display:none}
      @media(max-width:1450px){#${PANEL_ID} .boxing-card-list{grid-template-columns:repeat(4,minmax(0,1fr))}}
      @media(max-width:1120px){#${PANEL_ID} .boxing-card-list{grid-template-columns:repeat(3,minmax(0,1fr))}}
      @media(max-width:820px){#${PANEL_ID} .boxing-card-list{grid-template-columns:repeat(2,minmax(0,1fr))}#${PANEL_ID} .boxing-featured{gap:10px;padding:18px 14px}#${PANEL_ID} .boxing-featured-avatar{width:58px;height:58px;flex-basis:58px}}
      @media(max-width:560px){#${PANEL_ID} .boxing-featured{grid-template-columns:1fr;gap:8px;padding:48px 14px 16px}#${PANEL_ID} .boxing-featured-side,#${PANEL_ID} .boxing-featured-side.right{justify-content:flex-start;flex-direction:row;text-align:left;padding-top:4px}#${PANEL_ID} .boxing-featured-side.right{flex-direction:row-reverse;text-align:right}#${PANEL_ID} .boxing-featured-center{padding:0;min-width:0;grid-row:3}#${PANEL_ID} .boxing-card-list{grid-template-columns:repeat(2,minmax(0,1fr))}#${PANEL_ID} .boxing-card{padding:8px 7px}#${PANEL_ID} .boxing-card .fighter-row{grid-template-columns:3px 20px minmax(0,1fr) auto!important;gap:4px!important}#${PANEL_ID} .boxing-card .fighter-row .team-logo-frame{width:20px!important;height:20px!important;min-width:20px!important;min-height:20px!important;max-width:20px!important;max-height:20px!important;flex-basis:20px!important}#${PANEL_ID} .boxing-card .fighter-row .abbr{font-size:10px!important}#${PANEL_ID} .boxing-card .fighter-row .record{font-size:8px}}

      #${PANEL_ID} .boxing-profile-card{display:flex;flex-direction:column;align-items:center;gap:8px;min-width:0;padding:14px;border:1px solid rgba(255,255,255,.09);border-radius:14px;background:rgba(255,255,255,.035)}
      #${PANEL_ID} .boxing-profile-card .boxing-featured-avatar{width:92px;height:92px;flex-basis:92px}
      #${PANEL_ID} .boxing-profile-card .boxing-detail-fighter{text-align:center;font-size:16px;line-height:1.25}
      #${PANEL_ID} .boxing-profile-record{font-size:12px;font-weight:900;color:#9ce8bb;font-variant-numeric:tabular-nums}
      #${PANEL_ID} .boxing-profile-facts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));width:100%;gap:6px}
      #${PANEL_ID} .boxing-profile-fact{display:flex;flex-direction:column;gap:3px;padding:7px;border-radius:8px;background:rgba(255,255,255,.035);min-width:0}
      #${PANEL_ID} .boxing-profile-fact span{font-size:8px;letter-spacing:.08em;opacity:.55;font-weight:900}
      #${PANEL_ID} .boxing-profile-fact strong{font-size:10px;overflow-wrap:anywhere}
      #${PANEL_ID} .boxing-profile-card a{font-size:10px;font-weight:900;color:#8ebcff;text-decoration:none}
      #${PANEL_ID} .boxing-profile-description{font-size:10px;line-height:1.4;opacity:.65;text-align:left;margin:0}
      @media(max-width:700px){#${PANEL_ID} .boxing-detail-matchup{grid-template-columns:1fr}#${PANEL_ID} .boxing-profile-card .boxing-featured-avatar{width:76px;height:76px;flex-basis:76px}}

      /* Main-card hierarchy, readable event times and cleaner undercard cards. */
      #${PANEL_ID} .boxing-bout-section{margin:19px 0 0;min-width:0}
      #${PANEL_ID} .boxing-bout-section-heading{display:flex;align-items:center;gap:9px;margin:0 0 10px;padding:0 2px;color:var(--text,#f4f6fb);font-size:11px;font-weight:950;letter-spacing:.13em;text-transform:uppercase}
      #${PANEL_ID} .boxing-bout-section-count{display:grid;place-items:center;min-width:21px;height:21px;padding:0 5px;border:1px solid rgba(150,170,205,.16);border-radius:7px;background:rgba(255,255,255,.045);font-size:9px;letter-spacing:0;color:var(--muted,#aab4c5)}
      #${PANEL_ID} .boxing-card-list{display:grid!important;grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr))!important;gap:10px;align-items:stretch}
      #${PANEL_ID} .boxing-card{display:flex;flex-direction:column;min-height:0;padding:12px 13px 11px;border:1px solid var(--card-border,rgba(255,255,255,.1));border-radius:14px;background:linear-gradient(145deg,rgba(255,255,255,.055),rgba(255,255,255,.022));box-shadow:0 7px 20px rgba(0,0,0,.11);transition:transform .16s ease,border-color .16s ease,background .16s ease}
      #${PANEL_ID} .boxing-card:hover{transform:translateY(-2px);border-color:rgba(140,170,225,.34);background:linear-gradient(145deg,rgba(255,255,255,.075),rgba(255,255,255,.03))}
      #${PANEL_ID} .boxing-card .card-top{display:flex;align-items:center;gap:6px;min-height:28px;margin-bottom:8px;flex-wrap:wrap}
      #${PANEL_ID} .boxing-card .boxing-fight-time{display:inline-flex;align-items:center;min-height:25px;padding:0 8px;border:1px solid rgba(105,155,245,.2);border-radius:8px;background:rgba(85,135,230,.09);color:#b8d0ff;font-size:9px;font-weight:900;letter-spacing:.035em;white-space:nowrap}
      #${PANEL_ID} .boxing-card-role{display:inline-flex;align-items:center;min-height:23px;padding:0 7px;border:1px solid rgba(255,255,255,.08);border-radius:7px;background:rgba(255,255,255,.04);color:var(--muted,#aab4c5);font-size:8px;font-weight:950;letter-spacing:.07em;white-space:nowrap}
      #${PANEL_ID} .boxing-card-role.title{border-color:rgba(242,190,85,.28);background:rgba(242,190,85,.1);color:#f1ca79}
      #${PANEL_ID} .boxing-card .open-match-pill{display:inline-flex;align-items:center;justify-content:center;margin-left:auto;min-height:25px;padding:0 9px;border-radius:8px;font-size:8px;white-space:nowrap}
      #${PANEL_ID} .boxing-card .boxing-card-subrow{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:1px 0 7px}
      #${PANEL_ID} .boxing-card .boxing-card-weight{min-width:0;overflow:hidden;color:var(--muted,#aab4c5);font-size:9px;font-weight:900;letter-spacing:.07em;text-overflow:ellipsis;text-transform:uppercase;white-space:nowrap}
      #${PANEL_ID} .boxing-card .boxing-card-watch{min-height:25px;padding:0 9px;border-radius:8px;font-size:8px;white-space:nowrap}
      #${PANEL_ID} .boxing-card .fighter-row{min-height:37px!important;height:37px!important;padding:3px 0!important}
      #${PANEL_ID} .boxing-card .fighter-row .abbr{font-size:11px!important}
      #${PANEL_ID} .boxing-card .boxing-fight-extra{display:flex!important;gap:5px;padding:9px 0 0;margin-top:7px;border-top:1px solid rgba(255,255,255,.065)}
      #${PANEL_ID} .boxing-card .boxing-pill{max-width:100%;font-size:8px;line-height:1.25;padding:5px 7px;border-radius:7px;overflow-wrap:anywhere}
      #${PANEL_ID} .boxing-card .boxing-pill.title{background:rgba(242,190,85,.11);border-color:rgba(242,190,85,.24);color:#f1ca79}
      #${PANEL_ID} .boxing-featured{margin:8px 0 14px!important;border-color:rgba(239,190,92,.25)!important;background:linear-gradient(140deg,rgba(105,78,30,.16),rgba(255,255,255,.025))!important}
      #${PANEL_ID} .boxing-featured-label{color:#f0cb82}
      #${PANEL_ID} .boxing-featured-time{max-width:100%;white-space:normal;text-align:center;line-height:1.35}
      #${PANEL_ID} .boxing-empty-day{margin-top:12px}
      #${PANEL_ID} .boxing-schedule-note{margin:17px 2px 5px;color:var(--muted,#aab4c5);font-size:9px;line-height:1.5;opacity:.62}
      #${PANEL_ID} .boxing-other-bouts .boxing-card{background:rgba(255,255,255,.018)}
      #${PANEL_ID} .boxing-featured-bouts{margin-top:16px}
      #${PANEL_ID} .boxing-undercard{padding-top:2px}
      body.theme-light #${PANEL_ID} .boxing-card-role{background:rgba(0,0,0,.035);border-color:rgba(0,0,0,.08);color:#596273}
      body.theme-light #${PANEL_ID} .boxing-card-role.title{background:rgba(180,125,20,.1);border-color:rgba(180,125,20,.2);color:#88600e}
      body.theme-light #${PANEL_ID} .boxing-card .boxing-fight-time{background:rgba(70,120,220,.07);border-color:rgba(70,120,220,.18);color:#395d9c}

      @media(max-width:820px){
        #${PANEL_ID} .boxing-card-list{grid-template-columns:repeat(2,minmax(0,1fr))!important}
      }
      @media(max-width:560px){
        #${PANEL_ID} .boxing-card-list{grid-template-columns:1fr!important}
        #${PANEL_ID} .boxing-bout-section-heading{font-size:10px}
        #${PANEL_ID} .boxing-card{padding:10px 11px}
        #${PANEL_ID} .boxing-featured-time{font-size:10px}
      }

    `;
  }

  function createNavLink() {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'league-link boxing-nav-link'; button.setAttribute(NAV_ATTR, 'true'); button.title = 'Upcoming boxing cards from ESPN'; button.innerHTML = '<span class="league-mark">🥊</span><span>Boxing</span>'; return button;
  }
  function mountNav() {
    [document.querySelector('.league-sidebar'), document.getElementById('mobileSportsDrawer')].forEach((sidebar) => { if (!sidebar || sidebar.querySelector(`[${NAV_ATTR}]`)) return; const motorsports = sidebar.querySelector('.motorsports-sport-link'); const button = createNavLink(); if (motorsports && motorsports.parentNode === sidebar) motorsports.after(button); else sidebar.append(button); });
  }
  function mountPanel() { if (document.getElementById(PANEL_ID)) return document.getElementById(PANEL_ID); const main = document.getElementById('dashboardMain'); if (!main) return null; const panel = document.createElement('section'); panel.id = PANEL_ID; panel.className = 'home-view-panel'; panel.hidden = true; panel.innerHTML = '<div class="boxing-shell"></div>'; main.append(panel); return panel; }
  function panel() { return document.getElementById(PANEL_ID); } function root() { return panel()?.querySelector('.boxing-shell') || null; }
  function hideBoxing() { const p = panel(); if (p) p.hidden = true; if (Array.isArray(state.panelSnapshot)) { state.panelSnapshot.forEach((entry) => { if (!entry.element || !entry.element.isConnected) return; entry.element.hidden = entry.hidden; if (entry.display) entry.element.style.setProperty('display', entry.display); else entry.element.style.removeProperty('display'); }); } state.panelSnapshot = null; const mainTabs = document.querySelector('.main-view-tabs'); if (mainTabs) { if (state.mainTabsDisplay) mainTabs.style.setProperty('display', state.mainTabsDisplay); else mainTabs.style.removeProperty('display'); } state.mainTabsDisplay = null; document.body.classList.remove('boxing-active'); document.querySelectorAll(`[${NAV_ATTR}]`).forEach((button) => button.classList.remove('active')); }
  async function showBoxing() { const p = panel(); if (!p) return; if (!Array.isArray(state.panelSnapshot)) { state.panelSnapshot = Array.from(document.querySelectorAll('.dashboard-main > .home-view-panel')).map((element) => ({ element, hidden: element.hidden, display: element.style.getPropertyValue('display') })); const mainTabs = document.querySelector('.main-view-tabs'); state.mainTabsDisplay = mainTabs ? mainTabs.style.getPropertyValue('display') : ''; } document.querySelectorAll('.dashboard-main > .home-view-panel').forEach((other) => { if (other !== p) { other.hidden = true; other.style.setProperty('display', 'none', 'important'); } }); const mainTabs = document.querySelector('.main-view-tabs'); if (mainTabs) mainTabs.style.setProperty('display', 'none'); p.hidden = false; p.style.removeProperty('display'); document.body.classList.add('boxing-active'); document.querySelectorAll(`[${NAV_ATTR}]`).forEach((button) => button.classList.add('active')); if (!state.loaded) await load(); else render(); }
  function bindNavigation() { document.addEventListener('click', (event) => { const boxingButton = event.target.closest(`[${NAV_ATTR}]`); if (boxingButton) { event.preventDefault(); event.stopPropagation(); showBoxing(); return; } if (document.body.classList.contains('boxing-active') && event.target.closest('[data-home-view="standings"]')) document.dispatchEvent(new CustomEvent('scores:standings-sport', { detail: { league: 'BOXING' } })); if (state.loaded || panel()) { const leavesBoxing = event.target.closest('.league-link, .main-view-tab, .motorsports-sport-link, .rail-btn'); if (leavesBoxing && !event.target.closest(`[${NAV_ATTR}]`)) hideBoxing(); } }, true); }
  function normalizeDate(value) { const raw = String(value || '').trim(); const match = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (match) return `${match[1]}-${String(match[2]).padStart(2, '0')}-${String(match[3]).padStart(2, '0')}`; const parsed = new Date(raw); if (!raw || !Number.isFinite(parsed.getTime())) return ''; return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`; }
  function syncSelectedDate(value) { const next = normalizeDate(value); if (!next || next === state.selectedDate) return; state.selectedDate = next; if (state.loaded && !state.loading && panel() && !panel().hidden) { render(); loadProfilesForDate(next).then(render).catch((error) => console.warn('Boxing profile refresh failed:', error)); } }
  function fmtDate(value) { const d = new Date(`${value}T12:00:00`); return Number.isFinite(d.getTime()) ? new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(d) : value || 'Date TBA'; }
  function shortDate(value) { const d = new Date(`${value}T12:00:00`); return Number.isFinite(d.getTime()) ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(d) : value || 'TBA'; }

  async function getJson(url) { const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } }); const payload = await response.json().catch(() => null); if (!response.ok || payload?.ok === false) throw new Error(payload?.error || payload?.message || 'ESPN boxing data is temporarily unavailable.'); return payload; }
  function profileKey(value) { return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  function attachProfile(fighter, fallbackName, fight = {}) {
    const base = fighter || { name: fallbackName, fullName: fallbackName };
    const key = profileKey(base.fullName || base.name || fallbackName);
    const external = state.profiles[key] && !state.profiles[key].unavailable ? state.profiles[key] : null;
    // A local profile is always constructed from the verified schedule record.
    // It deliberately does not invent a boxer record, age, stance, or statistics.
    const localProfile = {
      name: base.fullName || base.name || fallbackName,
      division: fight.weightClass || '',
      event: fight.eventName || '',
      eventDate: fight.date || '',
      rounds: fight.rounds || '',
      location: fight.location || fight.venue || '',
      broadcast: fight.broadcast || '',
      record: base.record || '',
      source: 'Scores and Streams fight-card data',
      stats: {}
    };
    const profile = external ? { ...localProfile, ...external } : localProfile;
    return {
      ...(external || {}),
      ...base,
      name: external?.name || base.name || fallbackName,
      fullName: external?.name || base.fullName || base.name || fallbackName,
      headshot: base.headshot || external?.headshot || '',
      record: base.record || external?.record || '',
      profile
    };
  }
  async function loadProfilesForDate(date) {
    const selected = state.fights.filter((fight) => normalizeDate(fight.date) === date);
    const names = [...new Set(selected.flatMap((fight) => [fight.away?.fullName || fight.away?.name || fight.fighterA, fight.home?.fullName || fight.home?.name || fight.fighterB]).filter(Boolean))];
    const missing = names.filter((name) => !state.profiles[profileKey(name)]);
    if (missing.length) {
      try {
        const payload = await getJson('/api/boxing/profiles?names=' + encodeURIComponent(missing.join('|')));
        Object.assign(state.profiles, payload.profiles || {});
      } catch (error) { console.warn('Boxer profiles could not be loaded:', error); }
    }
    state.fights = state.fights.map((fight) => normalizeDate(fight.date) === date ? {
      ...fight, away: attachProfile(fight.away, fight.fighterA, fight), home: attachProfile(fight.home, fight.fighterB, fight)
    } : fight);
  }
  async function load(force = false) {
    if (state.loading) return;
    state.loading = true; state.error = ''; renderLoading();
    try {
      const direct = await getJson(`/api/boxing/upcoming?days=180${force ? '&force=1' : ''}`);
      state.fights = (Array.isArray(direct.data) ? direct.data : []).map((fight) => ({ ...fight, date: normalizeDate(fight.date) }))
        .filter((fight) => fight.date)
        .sort((a, b) => a.date.localeCompare(b.date) || String(a.eventName || '').localeCompare(String(b.eventName || '')) || String(a.fighterA || '').localeCompare(String(b.fighterA || '')));
      const grouped = new Map();
      state.fights.forEach((fight) => {
        const eventName = String(fight.eventName || 'Boxing card').trim();
        const venue = String(fight.venue || fight.location || '').trim();
        const broadcast = String(fight.broadcast || '').trim();
        const key = [fight.date || 'date-tba', eventName, venue, broadcast].join('|');
        if (!grouped.has(key)) grouped.set(key, { date: fight.date, eventName, venue, broadcast, fights: [] });
        grouped.get(key).fights.push(fight);
      });
      state.events = [...grouped.values()].sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || String(a.eventName || '').localeCompare(String(b.eventName || '')));
      const selectedDate = normalizeDate(state.selectedDate || document.getElementById('dateInput')?.value);
      state.loaded = true;
      // Keep the fight schedule responsive. Boxer biographies/headshots hydrate
      // after the cards render, rather than holding the entire page for lookups.
      if (selectedDate) {
        loadProfilesForDate(selectedDate).then(() => {
          if (normalizeDate(state.selectedDate || document.getElementById('dateInput')?.value) === selectedDate) render();
        }).catch((error) => console.warn('Boxing profile enrichment failed:', error));
      }
    } catch (error) { state.error = String(error?.message || error || 'Could not load ESPN boxing schedule.'); }
    finally { state.loading = false; render(); }
  }
  function renderLoading() { const r = root(); if (r) r.innerHTML = '<div class="boxing-card"><div class="boxing-empty">Loading upcoming boxing cards from ESPN…</div></div>'; }

  async function loadRankings(force = false) {
    if (state.rankingsLoading) return;
    if (state.rankings && !force) { render(); return; }
    state.rankingsLoading = true;
    state.rankingsError = '';
    render();
    try {
      const payload = await getJson('/api/boxing/rankings' + (force ? '?force=1' : ''));
      if (!Array.isArray(payload.divisions) || !payload.divisions.length) throw new Error('ESPN did not return any divisional rankings.');
      state.rankings = payload;
    } catch (error) { state.rankingsError = String(error?.message || error || 'Could not load ESPN divisional rankings.'); }
    finally { state.rankingsLoading = false; render(); }
  }

  function renderRankingsView(container) {
    const toolbar = document.createElement('div'); toolbar.className = 'boxing-rankings-toolbar';
    const note = document.createElement('span'); note.className = 'boxing-rankings-note';
    const updated = state.rankings?.updatedAt ? new Date(state.rankings.updatedAt).toLocaleString() : '';
    note.textContent = state.rankingsLoading ? 'Loading ESPN divisional rankings…' : (state.rankings ? 'ESPN top 10 · Updated ' + updated + ' · Rankings may change after results' : 'ESPN divisional rankings');
    const refresh = document.createElement('button'); refresh.type = 'button'; refresh.className = 'boxing-btn';
    refresh.textContent = state.rankingsLoading ? 'LOADING…' : '↻ REFRESH RANKINGS'; refresh.disabled = state.rankingsLoading;
    refresh.addEventListener('click', () => loadRankings(true)); toolbar.append(note, refresh); container.append(toolbar);
    if (state.rankingsLoading && !state.rankings) { const loading = document.createElement('div'); loading.className = 'boxing-rankings-empty'; loading.textContent = 'Loading ESPN weight-class rankings…'; container.append(loading); return; }
    if (state.rankingsError && !state.rankings) { const error = document.createElement('div'); error.className = 'boxing-error'; const strong = document.createElement('strong'); strong.textContent = 'ESPN rankings unavailable'; error.append(strong, document.createTextNode(state.rankingsError)); container.append(error); return; }
    const divisions = Array.isArray(state.rankings?.divisions) ? state.rankings.divisions : [];
    if (!divisions.length) { const empty = document.createElement('div'); empty.className = 'boxing-rankings-empty'; empty.textContent = 'No divisional rankings were returned by ESPN.'; container.append(empty); return; }
    const grid = document.createElement('div'); grid.className = 'boxing-rankings-grid';
    divisions.forEach((division) => {
      const card = document.createElement('section'); card.className = 'boxing-division-card';
      const heading = document.createElement('div'); heading.className = 'boxing-division-heading';
      const name = document.createElement('strong'); name.textContent = division.label || division.name || 'Weight Class';
      const count = document.createElement('span'); count.textContent = (division.fighters || []).length + ' RANKED'; heading.append(name, count);
      const table = document.createElement('table'); table.className = 'boxing-rank-table';
      const thead = document.createElement('thead'); const headRow = document.createElement('tr');
      ['#', 'FIGHTER', 'RECORD', 'RECENT / NEXT'].forEach((label) => { const th = document.createElement('th'); th.textContent = label; headRow.append(th); });
      thead.append(headRow); const tbody = document.createElement('tbody');
      (Array.isArray(division.fighters) ? division.fighters : []).forEach((fighter) => {
        const tr = document.createElement('tr');
        const pos = document.createElement('td'); pos.className = 'boxing-rank-pos'; pos.textContent = String(fighter.rank || '—');
        const fighterCell = document.createElement('td'); fighterCell.className = 'boxing-rank-name';
        const fighterName = document.createElement('span'); fighterName.textContent = fighter.name || 'Unknown fighter'; fighterCell.append(fighterName);
        if (fighter.title) { const badge = document.createElement('span'); badge.className = 'boxing-rank-title'; badge.textContent = 'CHAMPION'; fighterCell.append(badge); }
        const record = document.createElement('td'); record.className = 'boxing-rank-record'; record.textContent = fighter.record || '—';
        const details = document.createElement('td');
        if (fighter.lastFight) { const last = document.createElement('span'); last.className = 'boxing-rank-detail'; last.textContent = 'LAST · ' + fighter.lastFight; details.append(last); }
        if (fighter.nextFight) { const next = document.createElement('span'); next.className = 'boxing-rank-detail'; next.textContent = 'NEXT · ' + fighter.nextFight; details.append(next); }
        tr.append(pos, fighterCell, record, details); tbody.append(tr);
      });
      table.append(thead, tbody); card.append(heading, table); grid.append(card);
    });
    container.append(grid);
  }

  function initials(name) { return String(name || '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'BX'; }

  function fighterRecord(fighter) { return String(fighter?.record || fighter?.records || fighter?.fightRecord || fighter?.profile?.record || fighter?.stats?.record || '').trim(); }
  function fighterImage(fighter) { return String(fighter?.headshot || fighter?.image || fighter?.imageUrl || fighter?.photo || fighter?.profileImage || fighter?.profile?.headshot || fighter?.athlete?.headshot || '').trim(); }
  function fighterAbbreviation(fighter) { const name = String(fighter?.fullName || fighter?.name || fighter?.abbr || 'Fighter').trim(); const parts = name.split(/\s+/).filter(Boolean); return parts.length > 1 ? parts[0][0] + '. ' + parts.slice(1).join(' ') : name; }
  function makeAvatar(fighter, className) {
    const frame = document.createElement('span'); frame.className = className;
    const imageUrl = fighterImage(fighter);
    if (imageUrl) { const img = document.createElement('img'); img.src = imageUrl; img.alt = fighter?.name || fighter?.fullName || 'Boxer'; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer'; img.onerror = () => { img.remove(); frame.textContent = initials(fighter?.name || fighter?.fullName); }; frame.append(img); }
    else frame.textContent = initials(fighter?.name || fighter?.fullName);
    return frame;
  }
  function featuredMatchup(fight) {
    const banner = document.createElement('section'); banner.className = 'boxing-featured';
    const label = document.createElement('div'); label.className = 'boxing-featured-label'; label.textContent = fight.cardRole === 'main_event' ? 'MAIN EVENT' : (isChampionshipFight(fight) ? 'CHAMPIONSHIP BOUT' : 'FEATURED BOUT');
    const weight = document.createElement('div'); weight.className = 'boxing-featured-class'; weight.textContent = [fight.title, fight.weightClass].filter(Boolean).join(' · ') || 'WEIGHT CLASS TBA';
    const leftFighter = fight.away || { name: fight.fighterA, fullName: fight.fighterA };
    const rightFighter = fight.home || { name: fight.fighterB, fullName: fight.fighterB };
    const side = (fighter, right) => { const wrap = document.createElement('div'); wrap.className = 'boxing-featured-side' + (right ? ' right' : ''); wrap.append(makeAvatar(fighter, 'boxing-featured-avatar')); const copy = document.createElement('div'); copy.className = 'boxing-featured-copy'; const name = document.createElement('div'); name.className = 'boxing-featured-name'; name.textContent = fighter?.fullName || fighter?.name || 'Fighter'; const record = document.createElement('div'); record.className = 'boxing-featured-record'; record.textContent = fighterRecord(fighter) || 'Record not listed'; copy.append(name, record); wrap.append(copy); return wrap; };
    const center = document.createElement('div'); center.className = 'boxing-featured-center';
    const vs = document.createElement('div'); vs.className = 'boxing-featured-vs'; vs.textContent = 'VS';
    const when = document.createElement('div'); when.className = 'boxing-featured-time'; when.textContent = shortDate(fight.date) + ' · ' + (fightTimeCaption(fight) ? fightTimeCaption(fight) + ' ' : '') + fightTimeLabel(fight);
    const actions = document.createElement('div'); actions.className = 'boxing-featured-actions';
    const open = document.createElement('button'); open.type = 'button'; open.textContent = 'OPEN FIGHT ↗'; open.addEventListener('click', () => openFightDetail(fight));
    const watch = document.createElement('button'); watch.type = 'button'; watch.className = 'watch'; watch.textContent = '▶ WATCH LIVE'; watch.addEventListener('click', () => { if (fight.watchUrl) window.open(fight.watchUrl, '_blank', 'noopener'); else openFightDetail(fight); });
    actions.append(open, watch); center.append(vs, when, actions);
    banner.append(label, weight, side(leftFighter, false), center, side(rightFighter, true));
    return banner;
  }

  function fightTimeLabel(fight) {
    const value = fight.ringWalkTime || fight.startTime || fight.time ||
      fight.eventTime || fight.scheduledTime || fight.start_time || '';
    if (!value) return fight.startTimeLabel || 'TIME TBA';
    const date = new Date(value);
    if (/^\d{4}-\d{2}-\d{2}T/.test(String(value)) && Number.isFinite(date.getTime())) {
      return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date);
    }
    return fight.startTimeLabel || String(value).trim();
  }

  function fightTimeCaption(fight) {
    const type = String(fight.startTimeType || '').toLowerCase();
    if (type === 'ring_walks') return 'EST. RING WALKS';
    if (type === 'main_event') return 'MAIN EVENT';
    if (type === 'card_start') return 'CARD START';
    if (type === 'broadcast_start') return 'BROADCAST';
    if (type === 'event_start') return 'EVENT START';
    if (type === 'the_odds_api_match') return 'MATCH START';
    if (!fight.startTime && !fight.startTimeLabel && !fight.ringWalkTime) return '';
    return 'SCHEDULED START';
  }

  function isChampionshipFight(fight) {
    return !!(fight && (fight.titleFight || fight.title));
  }

  function fightPriority(fight) {
    const role = String(fight?.cardRole || '').toLowerCase();
    if (isChampionshipFight(fight) && role === 'main_event') return 0;
    if (isChampionshipFight(fight)) return 1;
    if (role === 'main_event') return 2;
    if (role === 'co_main_event') return 3;
    return 4;
  }

  function fightRoleLabel(fight) {
    if (isChampionshipFight(fight)) return 'TITLE FIGHT';
    const role = String(fight?.cardRole || '').toLowerCase();
    if (role === 'main_event') return 'MAIN EVENT';
    if (role === 'co_main_event') return 'CO-MAIN';
    if (role === 'prelims') return 'PRELIMS';
    if (role === 'undercard' || role === 'prelims') return 'UNDERCARD';
    return 'SCHEDULED BOUT';
  }

  function isUndercardFight(fight) {
    const role = String(fight?.cardRole || '').toLowerCase();
    return role === 'undercard' || role === 'prelims';
  }

  function renderFightCardSection(container, headingText, fights, className) {
    if (!fights.length) return;
    const section = document.createElement('section');
    section.className = 'boxing-bout-section ' + (className || '');
    const heading = document.createElement('div');
    heading.className = 'boxing-bout-section-heading';
    heading.textContent = headingText;
    const count = document.createElement('span');
    count.className = 'boxing-bout-section-count';
    count.textContent = String(fights.length);
    heading.append(count);
    const grid = document.createElement('div');
    grid.className = 'boxing-card-list';
    fights.forEach(fight => grid.append(createCard(fight)));
    section.append(heading, grid);
    container.append(section);
  }

  function createCard(fight) {
    const card = document.createElement('article');
    card.className = 'card boxing-card';
    const top = document.createElement('div');
    top.className = 'card-top';
    const time = document.createElement('span');
    time.className = 'status boxing-fight-time';
    time.textContent = fightTimeCaption(fight) && fightTimeLabel(fight) !== 'TIME TBA' ? fightTimeCaption(fight) + ' · ' + fightTimeLabel(fight) : fightTimeLabel(fight);
    time.title = fightTimeCaption(fight);
    const role = document.createElement('span');
    role.className = 'boxing-card-role' + (isChampionshipFight(fight) ? ' title' : '');
    role.textContent = fightRoleLabel(fight);
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'stats-pill-hint open-match-pill';
    open.textContent = 'OPEN FIGHT';
    open.title = 'Open fight details';
    top.append(time, role, open);

    function fighterRow(fighter, corner) {
      const row = document.createElement('div');
      row.className = 'team fighter-row corner-' + corner;

      const marker = document.createElement('span');
      marker.className = 'corner';
      marker.setAttribute('aria-hidden', 'true');

      // Keep the avatar and name inside one flex item. Shared score-card CSS
      // positions direct .team children, so do not make the avatar a sibling
      // of the name in the outer .team row.
      const main = document.createElement('div');
      main.className = 'fighter-main';

      const frame = makeAvatar(fighter, 'team-logo-frame card-team-logo-frame');
      const copy = document.createElement('div');
      copy.className = 'fighter-copy';

      const abbr = document.createElement('span');
      abbr.className = 'abbr';
      abbr.textContent = fighterAbbreviation(fighter);
      copy.append(abbr);

      const record = document.createElement('span');
      record.className = 'record';
      record.textContent = fighterRecord(fighter);

      main.append(frame, copy);
      row.append(marker, main, record);
      return row;
    }

    const away = fighterRow(fight.away || { name: fight.fighterA, fullName: fight.fighterA }, 'red');
    const home = fighterRow(fight.home || { name: fight.fighterB, fullName: fight.fighterB }, 'blue');
    const leaders = document.createElement('div');
    leaders.className = 'card-leaders';
    const detail = document.createElement('div');
    detail.className = 'boxing-fight-extra';
    if (fight.titleFight || fight.title) {
      const pill = document.createElement('span');
      pill.className = 'boxing-pill title';
      pill.textContent = fight.title || 'TITLE FIGHT';
      detail.append(pill);
    }
    if (fight.weightClass) {
      const pill = document.createElement('span');
      pill.className = 'boxing-pill';
      pill.textContent = fight.weightClass;
      detail.append(pill);
    }
    if (fight.rounds) {
      const pill = document.createElement('span');
      pill.className = 'boxing-pill';
      pill.textContent = `${fight.rounds} ROUNDS`;
      detail.append(pill);
    }
    if (fight.broadcast) {
      const pill = document.createElement('span');
      pill.className = 'boxing-pill';
      pill.textContent = fight.broadcast;
      detail.append(pill);
    }
    const eventInfo = document.createElement('span');
    eventInfo.className = 'boxing-pill';
    eventInfo.textContent = `${fight.eventName || 'Boxing Card'} · ${shortDate(fight.date)}`;
    detail.append(eventInfo);
    const subrow = document.createElement('div'); subrow.className = 'boxing-card-subrow';
    const weightClass = document.createElement('span'); weightClass.className = 'boxing-card-weight'; weightClass.textContent = fight.weightClass || 'BOXING';
    const watch = document.createElement('button'); watch.type = 'button'; watch.className = 'boxing-card-watch'; watch.textContent = '▶ WATCH';
    watch.addEventListener('click', (event) => { event.stopPropagation(); if (fight.watchUrl) window.open(fight.watchUrl, '_blank', 'noopener'); else openFightDetail(fight); });
    subrow.append(weightClass, watch);
    card.append(top, subrow, away, home, leaders, detail);
    const openDetails = () => openFightDetail(fight);
    open.addEventListener('click', (event) => { event.stopPropagation(); openDetails(); });
    card.addEventListener('click', openDetails);
    return card;
  }

  function openFightDetail(fight) {
    state.selectedFight = fight;
    // For fighters outside the first visible batch, resolve a profile only
    // when the user opens that bout. This keeps the 29-fight schedule light.
    if (!fight.profileLookupRequested) {
      const missingNames = [
        { name: fight.away?.fullName || fight.away?.name || fight.fighterA, fighter: fight.away },
        { name: fight.home?.fullName || fight.home?.name || fight.fighterB, fighter: fight.home }
      ].filter((entry) => {
        if (!entry.name) return false;
        const profile = state.profiles[profileKey(entry.name)];
        if (!profile) return true;
        const trustedImageSources = ['TheSportsDB', 'Salita Promotions', 'World Boxing Association'];
        return !profile.headshot && !trustedImageSources.includes(profile.source);
      }).map((entry) => entry.name);
      if (missingNames.length) {
        fight.profileLookupRequested = true;
        getJson('/api/boxing/profiles?names=' + encodeURIComponent(missingNames.join('|'))).then((payload) => {
          Object.assign(state.profiles, payload.profiles || {});
          fight.away = attachProfile(fight.away, fight.fighterA, fight);
          fight.home = attachProfile(fight.home, fight.fighterB, fight);
          if (state.selectedFight === fight) openFightDetail(fight);
          render();
        }).catch((error) => {
          console.warn('On-demand boxer profile lookup failed:', error);
        });
      }
    }
    let overlay = document.getElementById('boxingFightDetail');
    if (!overlay) {
      overlay = document.createElement('div'); overlay.id = 'boxingFightDetail'; overlay.className = 'boxing-detail';
      overlay.innerHTML = '<div class="boxing-detail-panel" role="dialog" aria-modal="true"><div class="boxing-detail-head"><strong class="boxing-detail-title"></strong><button class="boxing-detail-close" type="button" aria-label="Close">×</button></div><div class="boxing-detail-body"></div></div>';
      document.body.append(overlay);
      overlay.addEventListener('click', (event) => { if (event.target === overlay) closeFightDetail(); });
      overlay.querySelector('.boxing-detail-close').addEventListener('click', closeFightDetail);
    }
    const title = overlay.querySelector('.boxing-detail-title'); const body = overlay.querySelector('.boxing-detail-body');
    title.textContent = fight.eventName || 'Boxing Fight'; body.replaceChildren();
    const matchup = document.createElement('div'); matchup.className = 'boxing-detail-matchup';
    [fight.away || { name: fight.fighterA }, fight.home || { name: fight.fighterB }].forEach((fighter, index) => {
      const profileCard = document.createElement('section'); profileCard.className = 'boxing-profile-card';
      const image = makeAvatar(fighter, 'boxing-featured-avatar'); profileCard.append(image);
      const name = document.createElement('strong'); name.className = 'boxing-detail-fighter'; name.textContent = fighter.fullName || fighter.name || 'Boxer'; profileCard.append(name);
      const record = document.createElement('span'); record.className = 'boxing-profile-record'; record.textContent = fighterRecord(fighter) || 'Record unavailable'; profileCard.append(record);
      const profile = fighter.profile || {};
      const facts = [['NATIONALITY', profile.nationality], ['AGE', profile.age], ['HEIGHT', profile.height], ['WEIGHT', profile.weight], ['REACH', profile.reach], ['STANCE', profile.stance], ['DIVISION', profile.division]];
      const factGrid = document.createElement('div'); factGrid.className = 'boxing-profile-facts';
      facts.filter(([, value]) => value).forEach(([label, value]) => { const fact = document.createElement('div'); fact.className = 'boxing-profile-fact'; const caption = document.createElement('span'); caption.textContent = label; const valueNode = document.createElement('strong'); valueNode.textContent = String(value); fact.append(caption, valueNode); factGrid.append(fact); });
      if (factGrid.childElementCount) profileCard.append(factGrid);
      const statEntries = Object.entries(profile.stats || {}).filter(([, value]) => ['string', 'number'].includes(typeof value) && String(value).trim()).slice(0, 8);
      if (statEntries.length) {
        const statsGrid = document.createElement('div'); statsGrid.className = 'boxing-profile-facts';
        statEntries.forEach(([key, value]) => { const fact = document.createElement('div'); fact.className = 'boxing-profile-fact'; const caption = document.createElement('span'); caption.textContent = key.replace(/([A-Z])/g, ' $1').replace(/[_-]/g, ' ').toUpperCase(); const valueNode = document.createElement('strong'); valueNode.textContent = String(value); fact.append(caption, valueNode); statsGrid.append(fact); });
        profileCard.append(statsGrid);
      }
      if (profile.profileUrl) { const link = document.createElement('a'); link.href = profile.profileUrl; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = 'VIEW BOXER PROFILE ↗'; profileCard.append(link); }
      if (profile.description) { const description = document.createElement('p'); description.className = 'boxing-profile-description'; description.textContent = profile.description; profileCard.append(description); }
      matchup.append(profileCard);
      if (index === 0) { const vs = document.createElement('div'); vs.className = 'boxing-detail-vs'; vs.textContent = 'VS'; matchup.append(vs); }
    });
    body.append(matchup);
    const meta = document.createElement('div'); meta.className = 'boxing-detail-meta';
    const profileSource = [...new Set([fight.away?.profile?.source, fight.home?.profile?.source].filter(Boolean))].join(' + ');
    [['DATE', fmtDate(fight.date)], ['SCHEDULED TIME', fightTimeCaption(fight) ? fightTimeCaption(fight) + ' · ' + fightTimeLabel(fight) : fightTimeLabel(fight)], ['BROADCAST START', fight.broadcastStartTimeLabel || 'Not listed'], ['CARD', fight.eventName || '—'], ['LOCATION', fight.location || fight.venue || '—'], ['BROADCAST', fight.broadcast || 'Not listed by ESPN'], ['WEIGHT CLASS', fight.weightClass || 'Not listed'], ['ROUNDS', fight.rounds ? String(fight.rounds) : 'Not listed'], ['TITLE', fight.title || (fight.titleFight ? 'Title fight' : 'Non-title bout')], ['TIME SOURCE', fight.scheduleTimeSource || 'ESPN schedule data'], ['PROFILE DATA', profileSource || 'Scheduled bout information']].forEach(([label, value]) => { const item = document.createElement('div'); item.className = 'boxing-detail-meta-card'; const l = document.createElement('span'); l.className = 'boxing-detail-meta-label'; l.textContent = label; const v = document.createElement('strong'); v.className = 'boxing-detail-meta-value'; v.textContent = value; item.append(l, v); meta.append(item); });
    body.append(meta);
    if (fight.scheduleSourceUrl && /^https:\/\/box\.live\/fights\/[a-z0-9-]+\/?$/i.test(fight.scheduleSourceUrl)) {
      const sourceLink = document.createElement('a');
      sourceLink.className = 'boxing-detail-source-link';
      sourceLink.href = fight.scheduleSourceUrl;
      sourceLink.target = '_blank';
      sourceLink.rel = 'noopener noreferrer';
      sourceLink.textContent = 'VIEW BOX.LIVE FIGHT DETAILS ↗';
      body.append(sourceLink);
    }
    overlay.hidden = false;
  }
  function closeFightDetail() { const overlay = document.getElementById('boxingFightDetail'); if (overlay) overlay.hidden = true; state.selectedFight = null; }

  function render() {
    const r = root();
    if (!r) return;
    if (state.error) {
      r.innerHTML = `<div class="boxing-error"><strong>Boxing schedule unavailable</strong>${esc(state.error)}</div>`;
      return;
    }
    const activeDate = normalizeDate(state.selectedDate || document.getElementById('dateInput')?.value);
    const fights = (Array.isArray(state.fights) ? state.fights : [])
      .filter((fight) => normalizeDate(fight.date) === activeDate)
      .slice()
      .sort((a, b) => {
        const priorityDifference = fightPriority(a) - fightPriority(b);
        if (priorityDifference) return priorityDifference;
        const timeValue = (fight) => {
          const raw = fight.ringWalkTime || fight.startTime || fight.cardStartTime ||
            fight.time || fight.eventTime || fight.scheduledTime || fight.start_time || '';
          if (!raw) return Number.POSITIVE_INFINITY;
          const parsed = Date.parse(raw);
          if (Number.isFinite(parsed)) return parsed;
          const clock = String(raw).match(/\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)\b/i);
          if (!clock) return Number.POSITIVE_INFINITY;
          let hour = Number(clock[1]) % 12;
          if (/p/i.test(clock[3])) hour += 12;
          return hour * 60 + Number(clock[2] || 0);
        };
        return timeValue(a) - timeValue(b) ||
          String(a.eventName || '').localeCompare(String(b.eventName || '')) ||
          String(a.fighterA || '').localeCompare(String(b.fighterA || ''));
      });
    r.replaceChildren();
    const header = document.createElement('header');
    header.className = 'boxing-page-header';
    const heading = document.createElement('div');
    heading.className = 'boxing-page-heading';
    const kicker = document.createElement('div');
    kicker.className = 'boxing-kicker';
    kicker.textContent = 'FIGHT SCHEDULE';
    const title = document.createElement('h1');
    title.className = 'boxing-title';
    title.textContent = 'Boxing';
    const subtitle = document.createElement('p');
    subtitle.className = 'boxing-subtitle';
    subtitle.textContent = state.activeView === 'rankings' ? 'ESPN top 10 fighters across the professional weight divisions.' : 'Championship bouts first, followed by the undercard. Confirmed event times are shown in your local timezone.';
    heading.append(kicker, title, subtitle);
    const count = document.createElement('div');
    count.className = 'boxing-count';
    count.textContent = `${fights.length} ${fights.length === 1 ? 'FIGHT' : 'FIGHTS'}`;
    if (state.activeView === 'rankings') count.textContent = (state.rankings?.divisions || []).length + ' DIVISIONS';
    header.append(heading, count);
    r.append(header);
    const tabs = document.createElement('div'); tabs.className = 'boxing-view-tabs';
    [['schedule', 'Fight Schedule'], ['rankings', 'Divisional Rankings']].forEach(([view, label]) => {
      const button = document.createElement('button'); button.type = 'button';
      button.className = 'boxing-view-tab' + (state.activeView === view ? ' active' : '');
      button.textContent = label; button.setAttribute('aria-pressed', String(state.activeView === view));
      button.addEventListener('click', () => { state.activeView = view; render(); if (view === 'rankings') loadRankings(); });
      tabs.append(button);
    });
    r.append(tabs);
    if (state.activeView === 'rankings') { renderRankingsView(r); return; }
    if (!fights.length) {
      const empty = document.createElement('div');
      empty.className = 'boxing-empty boxing-empty-day';
      const emptyTitle = document.createElement('strong');
      emptyTitle.textContent = 'No fights scheduled';
      const emptyCopy = document.createElement('span');
      emptyCopy.textContent = activeDate
        ? `There are no listed boxing bouts on ${fmtDate(activeDate)}. Choose another date using the calendar above.`
        : 'Choose a date using the calendar above.';
      empty.append(emptyTitle, emptyCopy);
      r.append(empty);
      return;
    }
    const featured = fights[0];
    r.append(featuredMatchup(featured));
    const additionalFeatured = fights.filter(fight => fight !== featured && fightPriority(fight) <= 3);
    const undercards = fights.filter(fight => fight !== featured && isUndercardFight(fight));
    const otherBouts = fights.filter(fight => fight !== featured && fightPriority(fight) > 3 && !isUndercardFight(fight));
    renderFightCardSection(r, 'OTHER TITLE & FEATURED BOUTS', additionalFeatured, 'boxing-featured-bouts');
    renderFightCardSection(r, 'UNDERCARD', undercards, 'boxing-undercard');
    renderFightCardSection(r, 'OTHER SCHEDULED BOUTS', otherBouts, 'boxing-other-bouts');
    const timingNote = document.createElement('p');
    timingNote.className = 'boxing-schedule-note';
    timingNote.textContent = 'FightNews timing is used when available and converted to your device’s local timezone. Card and broadcast starts are not guaranteed individual ring-walk times.';
    r.append(timingNote);
  }

  // The shared score-date arrows request Boxing's next/previous scheduled fight date.
  document.addEventListener('scores:boxing-date-navigation', async (event) => {
    const direction = Number(event.detail?.direction);
    const resolve = typeof event.detail?.resolve === 'function' ? event.detail.resolve : () => {};
    if (direction !== -1 && direction !== 1) { resolve({ moved: false }); return; }
    try {
      if (!state.loaded && !state.loading) await load();
      const dates = [...new Set((Array.isArray(state.fights) ? state.fights : [])
        .map((fight) => normalizeDate(fight.date)).filter(Boolean))].sort();
      const current = normalizeDate(state.selectedDate || document.getElementById('dateInput')?.value);
      const target = direction > 0 ? dates.find((date) => date > current)
        : dates.slice().reverse().find((date) => date < current);
      if (!target) { resolve({ moved: false }); return; }
      const dateInput = document.getElementById('dateInput');
      if (!dateInput) { resolve({ moved: false }); return; }
      dateInput.value = target;
      dateInput.dispatchEvent(new Event('change', { bubbles: true }));
      resolve({ moved: true, date: target });
    } catch (error) {
      console.error('Boxing date navigation failed:', error);
      resolve({ moved: false, error: String(error?.message || error) });
    }
  });

  const localNow = new Date();
  state.selectedDate = normalizeDate(document.getElementById('dateInput')?.value) || `${localNow.getFullYear()}-${String(localNow.getMonth() + 1).padStart(2, '0')}-${String(localNow.getDate()).padStart(2, '0')}`;
  document.addEventListener('scores:selected-date-change', (event) => syncSelectedDate(event.detail?.date));
  const dateInput = document.getElementById('dateInput');
  if (dateInput) dateInput.addEventListener('change', () => syncSelectedDate(dateInput.value));
  injectStyles(); mountNav(); mountPanel(); bindNavigation();
})();
