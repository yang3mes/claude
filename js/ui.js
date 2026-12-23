/* On-screen interface: search, route sheet, turn banner, trip bar, simulator bar, map buttons. */
(() => {
  const { $, $$, esc, setText, setHtml, fmt, ICONS } = WL, E = WL.engine, V = WL.view, S = WL.settings, svc = WL.services;
  const app = $('#app');
  const DEMO = { from: { lng: -122.39399, lat: 37.79533, name: 'Ferry Building', sub: 'San Francisco' }, to: { lng: -122.47535, lat: 37.80755, name: 'Golden Gate Bridge', sub: 'San Francisco' } };
  const cls = (c, on) => app.classList.toggle(c, !!on);

  /* ---------- static icons ---------- */
  const put = (id, icon) => { $(id).innerHTML = icon; };
  put('#search-back', ICONS.back); put('#search-icon', ICONS.search); put('#search-mic', ICONS.mic); put('#search-clear', ICONS.close);
  put('#r-studio', ICONS.studio); put('#r-overview', ICONS.route); put('#r-north', ICONS.north); put('#r-in', ICONS.plus); put('#r-out', ICONS.minus);
  put('#r-locate', ICONS.locate); put('#r-carexit', ICONS.close); put('#studio-close', ICONS.close); put('#recenter', `${ICONS.locate}Recenter`);

  /* ================= search ================= */
  const input = $('#search-input'), box = $('#search'), results = $('#results');
  let list = [], sel = -1, ctl = null, picking = false;
  const near = () => (E.pos ? [E.pos.lng, E.pos.lat] : WL.map ? WL.map.getCenter().toArray() : null);

  function openSearch(on) {
    box.classList.toggle('open', on);
    if (on) { if (!input.value) showSaved(); } else { input.blur(); setPicking(false); }
  }
  function setPicking(on) {
    picking = on;
    cls('picking', on);
    input.placeholder = on ? 'Starting point, or tap the map' : 'Where to?';
    if (on) { input.value = ''; showSaved(); box.classList.add('open'); }
    $('#search-clear').hidden = !input.value;
  }
  const row = (p, icon, i, end = '') => `<button class="row" role="option" data-i="${i}">${icon}<span class="r-main"><b>${esc(p.name)}</b><small>${esc(p.sub || '')}</small></span><span class="r-end">${esc(end)}</span></button>`;

  function showSaved() {
    const p = S.places(), items = [];
    if (picking) items.push({ act: 'me', name: 'My location', sub: E.gps ? 'Follow live GPS' : E.gpsError || 'Waiting for a GPS signal', icon: ICONS.locate });
    if (p.home) items.push({ ...p.home, label: 'Home', icon: ICONS.home });
    if (p.work) items.push({ ...p.work, label: 'Work', icon: ICONS.work });
    for (const r of p.recents || []) items.push({ ...r, icon: ICONS.clock });
    if (!picking) items.push({ act: 'demo', name: 'Take a demo drive', sub: 'Simulated trip across San Francisco', icon: ICONS.car });
    list = items; sel = -1;
    setHtml(results, items.map((x, i) => row(x.label ? { name: x.label, sub: x.name } : x, x.icon, i)).join(''));
  }
  function showResults(items, empty) {
    list = items; sel = -1;
    const n = near();
    setHtml(results, items.length ? items.map((x, i) => row(x, ICONS.pin, i, n ? fmt.distText(WL.distance(n, [x.lng, x.lat])) : '')).join('') : `<p class="note">${esc(empty)}</p>`);
  }
  const auto = WL.debounce(async () => {
    const q = input.value.trim();
    if (q.length < 2) return;
    ctl?.abort(); ctl = new AbortController();
    const mine = ctl;
    try {
      const r = await svc.search(q, near(), mine.signal);
      if (mine === ctl && input.value.trim() === q) showResults(r, `Nothing found for “${q}”. Press Enter to search more widely.`);
    } catch { if (mine === ctl && !mine.signal.aborted) showResults([], 'Search is not responding. Press Enter to try again.'); }
  }, 260);

  input.addEventListener('focus', () => openSearch(true));
  input.addEventListener('input', () => {
    $('#search-clear').hidden = !input.value;
    if (input.value.trim().length < 2) { ctl?.abort(); showSaved(); } else auto();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { input.value = ''; openSearch(false); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      sel = WL.clamp(sel + (e.key === 'ArrowDown' ? 1 : -1), 0, list.length - 1);
      $$('.row', results).forEach((r, i) => { r.classList.toggle('sel', i === sel); if (i === sel) r.scrollIntoView({ block: 'nearest' }); });
    }
  });
  $('#search-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (sel >= 0) { choose(list[sel]); return; }
    const q = input.value.trim();
    if (!q) return;
    ctl?.abort(); ctl = null;
    setHtml(results, '<p class="note">Searching…</p>');
    try { showResults(await svc.searchFull(q, near()), `Nothing found for “${q}”. Check the spelling or add a city.`); }
    catch { showResults([], 'Search is not responding. Check your connection and try again.'); }
  });
  results.addEventListener('click', (e) => { const b = e.target.closest('.row'); if (b) choose(list[+b.dataset.i]); });
  $('#search-clear').onclick = () => { input.value = ''; $('#search-clear').hidden = true; showSaved(); input.focus(); };
  $('#search-back').onclick = () => { input.value = ''; $('#search-clear').hidden = true; openSearch(false); };

  $('#chips').innerHTML = [['fuel', 'Gas'], ['charge', 'Charging'], ['food', 'Food'], ['coffee', 'Coffee'], ['parking', 'Parking']]
    .map(([k, l]) => `<button class="chip" data-k="${k}">${ICONS[k]}${l}</button>`).join('');
  $('#chips').addEventListener('click', async (e) => {
    const b = e.target.closest('.chip');
    if (!b) return;
    setHtml(results, '<p class="note">Looking nearby…</p>');
    try { showResults(await svc.nearby(b.dataset.k, near()), `No ${b.textContent.toLowerCase()} found within 15 km.`); }
    catch { showResults([], 'Search is not responding. Check your connection and try again.'); }
  });

  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (Rec) {
    const mic = $('#search-mic'); mic.hidden = false;
    mic.onclick = () => {
      const r = new Rec(); r.lang = navigator.language; r.interimResults = false;
      input.placeholder = 'Listening…';
      r.onresult = (ev) => { input.value = ev.results[0][0].transcript; $('#search-clear').hidden = false; openSearch(true); $('#search-form').requestSubmit(); };
      r.onerror = (ev) => { if (ev.error !== 'aborted') WL.toast(ev.error === 'not-allowed' ? (WL.bridge.native ? 'Allow the microphone for Wayline in Settings.' : 'The microphone is blocked for this site.') : 'I did not catch that. Try again.', 'bad'); };
      r.onend = () => { input.placeholder = picking ? 'Starting point, or tap the map' : 'Where to?'; };
      try { r.start(); } catch { WL.toast('Voice search is not available right now.', 'bad'); }
    };
  }

  function choose(p) {
    if (!p) return;
    const wasPicking = picking;
    input.value = ''; $('#search-clear').hidden = true; openSearch(false);
    if (p.act === 'demo') { E.origin = DEMO.from; E.plan(DEMO.to); return; }
    if (p.act === 'me') { E.startGps(true); E.setOrigin(null); return; }
    const place = { lng: p.lng, lat: p.lat, name: p.name, sub: p.sub || '' };
    if (wasPicking) { E.setOrigin(place); return; }
    S.addRecent(place);
    E.plan(place);
  }
  async function pick(p) {
    if (E.state === 'nav') return;
    if (box.classList.contains('open') && !picking) { openSearch(false); return; }
    const asOrigin = picking, quick = { lng: p[0], lat: p[1], name: 'Dropped pin', sub: `${p[1].toFixed(5)}, ${p[0].toFixed(5)}` };
    openSearch(false);
    if (asOrigin) E.setOrigin(quick); else E.plan(quick);
    const named = await svc.reverse(p); // name arrives a moment later; the route does not wait for it
    if (asOrigin && E.origin === quick) E.origin = named; else if (!asOrigin && E.dest === quick) E.dest = named; else return;
    if (E.state === 'preview') renderSheet();
  }

  /* ================= route sheet ================= */
  const sheet = $('#sheet');
  const lag = (r) => { const s = (r.jams || []).reduce((t, j) => t + j.delay, 0); return s >= 60 ? s : 0; };
  function renderSheet() {
    if (E.state === 'arrived') return renderArrived();
    if (E.state !== 'preview' || !E.dest) return;
    const d = E.dest, noStart = !E.origin && !E.gps;
    const from = E.origin ? E.origin.name : E.gps ? 'My location' : 'Choose a starting point';
    let mid = '';
    if (noStart) mid = `<p>${esc(E.gpsError || 'Waiting for your location.')} Choose a starting point to see the route now.</p>`;
    else if (E.loading) mid = '<div class="wait" role="status" aria-label="Finding routes"></div>';
    else if (E.error) mid = `<p>${esc(E.error)}</p>`;
    else if (E.routes) {
      const best = Math.min(...E.routes.map((r) => r.dur));
      mid = E.routes.map((r, i) => `<button class="opt${i === E.sel ? ' on' : ''}" data-r="${i}" aria-pressed="${i === E.sel}"><b>${fmt.durationText(r.dur)}</b><span>${r.via ? `via ${WL.signs.inline(r.via)}` : ''}</span><i>${r.dur - best > 45 ? `+${fmt.durationText(r.dur - best)} · ` : ''}${fmt.distText(r.dist)}</i>${lag(r) ? `<div class="lagrow"><em class="lag ${r.slow.some((j) => j.level === 'heavy') ? 'heavy' : ''}">Includes ${fmt.durationText(lag(r))} of traffic</em></div>` : ''}</button>`).join('');
    }
    if (E.route) mid += `<button class="from stop" data-a="stop"><span>${E.via ? `Stop at <b>${esc(E.via.name)}</b>` : E.mode === 'bike' ? 'Food or coffee on the way' : 'Gas, food or charging on the way'}</span><em>${E.via ? 'Remove' : 'Add stop'}</em></button>`;
    const ready = !!E.route, bike = S.get('nav.mode') === 'bike';
    const modes = `<div class="seg modes" role="group" aria-label="Travel mode">${[['car', 'Drive'], ['bike', 'Bike']].map(([m, l]) => `<button data-m="${m}" class="${(m === 'bike') === bike ? 'on' : ''}" aria-pressed="${(m === 'bike') === bike}">${ICONS[m]}${l}</button>`).join('')}</div>`;
    if (E.gpsFix && !E.origin) mid += `<div class="btns">${E.gps ? `<p>${esc(E.gpsError)}</p>` : ''}<button class="btn" data-a="gps">${esc(E.gpsFix)}</button></div>`;
    sheet.innerHTML = `<div class="sh-head"><div><h2>${esc(d.name)}</h2><p>${esc(d.sub)}</p></div><button class="icon-btn" data-a="close" aria-label="Close route">${ICONS.close}</button></div>${modes}
      <button class="from" data-a="from"><span>From <b>${esc(from)}</b></span><em>${noStart ? 'Choose' : 'Change'}</em></button>${mid}
      ${E.error ? '<div class="btns"><button class="btn main" data-a="retry">Try again</button></div>' : `${ready && !E.gps ? `<p>Start needs your live location. ${esc(E.gpsError)}</p>` : ''}<div class="btns go"><button class="btn${E.gps ? ' main' : ''}" data-a="start" ${ready && E.gps ? '' : 'disabled'}>Start</button><button class="btn${E.gps ? '' : ' main'}" data-a="sim" ${ready ? '' : 'disabled'}>${ICONS.play}Simulate</button></div>`}
      <div class="btns"><button class="btn small" data-a="home">${ICONS.home}Set as Home</button><button class="btn small" data-a="work">${ICONS.work}Set as Work</button></div>`;
  }
  function renderArrived() {
    if (sheet.querySelector('.arrived-check')) return; // play the arrival flourish once, not on every tick
    const t = E.trip, avg = t.sec ? t.dist / t.sec : 0;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const piece = () => { const dx = (Math.random() * 2 - 1) * 150, rot = (Math.random() * 2 - 1) * 400, col = ['#ffcf33', 'var(--accent)', 'var(--route)', '#ff5a5f', '#36c5f0'][Math.floor(Math.random() * 5)]; return `<i style="--dx:${dx.toFixed(0)}px;--rot:${rot}deg;--dur:${(0.9 + Math.random() * 0.6).toFixed(2)}s;animation-delay:${(Math.random() * 0.18).toFixed(2)}s;background:${col}"></i>`; };
    sheet.innerHTML = `<div class="arrived-top">${calm ? '' : `<div class="confetti" aria-hidden="true">${Array.from({ length: 20 }, piece).join('')}</div>`}
      <div class="arrived-check"><svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="23"/><path d="M15 27l7.5 7.5L38 18"/></svg></div></div>
      <div class="sh-head center"><div><h2>You made it!</h2><p>${esc(E.dest?.name || '')}</p></div></div>
      <div class="stats arrived"><div><b>${fmt.durationText(t.sec)}</b><span>${E.mode === 'bike' ? 'ride time' : 'drive time'}</span></div><div><b>${fmt.distText(t.dist)}</b><span>distance</span></div><div><b>${fmt.speed(avg)} ${fmt.speedUnit()}</b><span>avg speed</span></div></div>
      <div class="btns"><button class="btn main" data-a="close">Done</button>${t.source === 'sim' ? '<button class="btn" data-a="again">Drive again</button>' : ''}</div>`;
  }
  sheet.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.dataset.r) { E.select(+b.dataset.r); return; }
    if (b.dataset.m) { if (b.dataset.m !== S.get('nav.mode')) E.setMode(b.dataset.m); return; }
    switch (b.dataset.a) {
      case 'close': E.cancel(); break;
      case 'from': setPicking(true); if (!matchMedia('(pointer: coarse)').matches) input.focus(); break;
      case 'stop': if (E.via) E.addStop(null); else WL.extras.openStops(); break;
      case 'gps': E.startGps(true); break;
      case 'retry': E.plan(E.dest); break;
      case 'start': E.start('gps'); break;
      case 'sim': E.start('sim'); break;
      case 'again': E.plan(E.dest); break;
      case 'home': case 'work': S.setPlace(b.dataset.a, E.dest); WL.toast(`${E.dest.name} is now ${b.dataset.a === 'home' ? 'Home' : 'Work'}`); break;
    }
  });

  /* ================= turn banner, trip, speed ================= */
  const banner = $('#banner'), steps = $('#steps');
  const bDist = $('#b-dist b'), bUnit = $('#b-dist i'), speedEl = $('#v-speed'), limitEl = $('#limit'), roadEl = $('#road'), barEl = $('.t-bar i');
  const SAMPLE = {
    step: { type: 'turn', modifier: 'right', name: 'Main Street', lanes: [{ indications: ['left'], valid: false }, { indications: ['straight'], valid: false }, { indications: ['right'], valid: true }], s: 152.4 },
    then: { type: 'turn', modifier: 'left', name: 'Harbor Avenue', s: 280 }, toTurn: 152.4, left: 13200, sec: 1140, frac: 0.35
  };
  let sampling = false, iconKey = '', shownSec = null;

  function renderHud() {
    const nav = E.state === 'nav', p = nav ? E.progress() : sampling ? { ...SAMPLE, eta: Date.now() + 1140000 } : null;
    if (p) {
      const busy = nav && (E.rerouting || E.off), st = p.step;
      banner.classList.toggle('busy', busy);
      if (busy) {
        if (iconKey !== 'busy') { iconKey = 'busy'; $('#b-icon').innerHTML = '<svg class="mv" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="7"><path d="M53 32a21 21 0 1 1-8-16.500"/><path d="M50 5v15H35z" fill="currentColor" stroke="none"/></svg>'; }
        setText(bDist, E.rerouting ? 'Rerouting' : 'Off route'); setText(bUnit, ''); setText($('#b-verb'), ''); setHtml($('#b-road'), 'Finding a new way');
      } else if (st) {
        const key = `${st.type}|${st.modifier}|${st.exitAngle}|${st.s}`;
        if (key !== iconKey) { iconKey = key; $('#b-icon').innerHTML = WL.maneuverIcon(st); }
        const [v, u] = fmt.dist(p.toTurn);
        setText(bDist, p.toTurn < 12 ? 'Now' : v); setText(bUnit, p.toTurn < 12 ? '' : u);
        const road = svc.roadLabel(st);
        setText($('#b-verb'), road || /arrive|stop/.test(st.type) ? svc.verb(st) : ''); setHtml($('#b-road'), st.type === 'arrive' && nav ? esc(E.dest?.name) : st.type === 'stop' ? esc(E.via?.name) : WL.signs.road(st) || esc(road || svc.verb(st)));
      }
      const lanes = !busy && st?.lanes?.length > 1 && st.lanes.length < 9 && st.lanes.some((l) => !l.valid) && p.toTurn < 800 ? st.lanes.map(WL.laneIcon).join('') : '';
      setHtml($('#b-lanes'), lanes); $('#b-lanes').hidden = !lanes;
      const then = !busy && p.then && p.then.s - st.s < 260 && p.toTurn < 1200 ? `Then <span>${WL.maneuverIcon(p.then)}</span><div>${p.then.type === 'arrive' ? 'arrive' : WL.signs.road(p.then) || esc(svc.verb(p.then))}</div>` : '';
      setHtml($('#b-then'), then); $('#b-then').hidden = !then;
      const tr = !busy && p.traffic, words = tr ? WL.traffic.words(tr) : null, strip = $('#b-traffic');
      strip.hidden = !tr;
      if (tr) { strip.classList.toggle('heavy', tr.level === 'heavy'); setText(strip.firstElementChild, words.title); setText(strip.lastElementChild, words.detail); }
      // Ease the remaining time so a traffic refresh or reroute settles smoothly instead of snapping minutes at once.
      if (!nav) shownSec = null;
      if (shownSec == null || Math.abs(shownSec - p.sec) > 1800) shownSec = p.sec;
      else shownSec += (p.sec - shownSec) * 0.12;
      setText($('#t-eta'), fmt.clock(p.eta + (shownSec - p.sec) * 1000));
      const dur = fmt.duration(shownSec);
      setText($('#t-time'), dur.length > 1 ? `${dur[0][0]}:${dur[1][0].padStart(2, '0')}` : dur[0][0]); setText($('#t-time-u'), dur.length > 1 ? 'hr' : 'min');
      const [dv, du] = fmt.dist(p.left);
      setText($('#t-dist'), dv); setText($('#t-dist-u'), du);
      barEl.style.transform = `scaleX(${p.frac.toFixed(4)})`;
    }
    const v = nav ? E.pos?.speed || 0 : sampling ? 14 : E.gps?.speed || 0;
    setText(speedEl, fmt.speed(v)); setText($('#v-unit'), fmt.speedUnit());
    const l = nav || !sampling ? E.limit : { kmh: S.units() === 'mph' ? 56.3 : 50, est: false };
    limitEl.hidden = !l;
    if (l) { setText($('b', limitEl), fmt.limit(l.kmh)); limitEl.classList.toggle('est', l.est); }
    cls('over', nav && E.over);
    const road = nav || E.state === 'idle' ? E.road : '';
    roadEl.hidden = !road || V.cam.mode === 'overview';
    setHtml(roadEl, WL.signs.inline(road));
  }
  function renderSteps() {
    if (steps.hidden || !E.route) return;
    steps.innerHTML = (E.state === 'nav' ? `<div class="st-chips"><button class="chip" data-a="stop">${E.via ? ICONS.close : ICONS.plus}${E.via ? 'Remove stop' : 'Add stop'}</button><button class="chip" data-a="share">${ICONS.upload}Share arrival</button></div>` : '') + E.route.steps.map((st, i) => (i < E.next && E.state === 'nav' ? '' : `<div class="row${i === E.next ? ' now' : ''}"><span class="s-ic">${WL.maneuverIcon(st)}</span><span class="r-main"><b>${st.type === 'stop' ? esc(E.via?.name || 'Stop') : WL.signs.road(st) || esc(svc.verb(st))}</b><small>${esc(svc.verb(st))}</small></span><span class="r-end">${fmt.distText(st.s - (E.state === 'nav' ? E.s : 0))}</span></div>`)).join('');
  }
  $('#banner-main').onclick = () => {
    if (E.state !== 'nav') return;
    steps.hidden = !steps.hidden;
    $('#banner-main').setAttribute('aria-expanded', String(!steps.hidden));
    renderSteps();
  };
  steps.addEventListener('click', (e) => {
    const a = e.target.closest('.chip')?.dataset.a;
    if (a === 'share') WL.extras.share();
    if (a === 'stop') { if (E.via) { E.addStop(null); closeSteps(); } else WL.extras.openStops(); }
  });
  const closeSteps = () => { steps.hidden = true; $('#banner-main').setAttribute('aria-expanded', 'false'); };

  /* ================= map buttons ================= */
  $('#r-studio').onclick = () => WL.studio.toggle();
  $('#studio-close').onclick = () => WL.studio.toggle(false);
  $('#r-mute').onclick = () => { S.set('nav.muted', !S.get('nav.muted')); if (S.get('nav.muted')) WL.audio.silence(); };
  $('#r-view').onclick = () => V.setView(V.cam.view === '3d' ? '2d' : '3d');
  $('#r-overview').onclick = () => { if (!E.route) return; if (V.cam.mode === 'overview' && E.state === 'nav') V.setMode('follow'); else V.overview(E.route, E.state === 'nav' ? E.s : 0, inset()); };
  $('#r-north').onclick = () => { if (V.cam.mode === 'follow') V.setView('2d'); else WL.map.easeTo({ bearing: 0, duration: 400 }); };
  $('#r-in').onclick = () => V.zoomBy(1);
  $('#r-out').onclick = () => V.zoomBy(-1);
  $('#recenter').onclick = () => V.setMode('follow');
  $('#r-locate').onclick = () => {
    if (!E.gps || E.gpsFix) E.startGps(true);
    if (E.pos) V.setMode('follow'); else WL.toast(E.gpsError || 'Looking for your location');
  };
  function renderRail() {
    const muted = S.get('nav.muted'), nav = E.state === 'nav';
    setHtml($('#r-mute'), muted ? ICONS.mute : ICONS.sound); $('#r-mute').setAttribute('aria-pressed', String(muted));
    $('#r-mute').setAttribute('aria-label', muted ? 'Unmute guidance' : 'Mute guidance');
    setText($('#r-view'), V.cam.view === '3d' ? '2D' : '3D');
    $('#r-overview').setAttribute('aria-pressed', String(V.cam.mode === 'overview'));
    $('#recenter').hidden = !(nav && V.cam.mode !== 'follow');
    $('#r-locate').hidden = nav;
  }

  /* ================= simulator bar ================= */
  $('#sim-play').onclick = () => E.sim.toggle();
  $('#sim-speed').onclick = (e) => { const x = e.target.dataset.x; if (x) E.sim.setMult(+x); };
  $('#sim-fast').onclick = () => E.sim.setSpeeding(!E.sim.speeding);
  $('#sim-miss').onclick = () => E.sim.missTurn();
  $('#sim-jam').onclick = () => { WL.traffic.demo(); renderSim(); };
  function renderSim() {
    setHtml($('#sim-play'), E.sim.playing ? ICONS.pause : ICONS.play);
    $('#sim-play').setAttribute('aria-label', E.sim.playing ? 'Pause simulation' : 'Resume simulation');
    $$('#sim-speed button').forEach((b) => { const on = +b.dataset.x === E.sim.mult; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    $('#sim-fast').setAttribute('aria-pressed', String(E.sim.speeding));
    $('#sim-miss').disabled = E.sim.hold;
    $('#sim-jam').setAttribute('aria-pressed', String(WL.traffic.demoOn));
    $('#sim-fast').hidden = $('#sim-jam').hidden = E.mode === 'bike';
  }
  $('#t-end').onclick = () => { WL.audio.silence(); E.cancel(); };

  /* ================= layout ================= */
  function layout() {
    const w = app.clientWidth, h = app.clientHeight;
    app.style.setProperty('--ah', `${h}px`);
    cls('wide', w >= 760 || (w > h && w >= 560)); cls('short', h < 540);
    measure();
  }
  function measure() {
    const open = app.classList.contains('studio-open'), wide = app.classList.contains('wide');
    app.style.setProperty('--bh', `${$('#col-bottom').offsetHeight}px`);
    app.style.setProperty('--sw', open && wide ? `${$('#studio').offsetWidth}px` : '0px');
  }
  /** Screen area covered by panels, so the camera centres on what is actually visible. */
  function inset() {
    const wide = app.classList.contains('wide'), open = app.classList.contains('studio-open');
    if (app.classList.contains('native-car')) return { top: 0, bottom: 0, left: Math.round(app.clientWidth * 0.32), right: 0 };
    const top = $('#col-top').offsetHeight + 12, bottom = $('#col-bottom').offsetHeight + 12;
    if (wide) return { top: 0, bottom: 0, left: E.state === 'idle' && !app.classList.contains('show-hud') ? 0 : $('#col-top').offsetWidth + 20, right: open ? $('#studio').offsetWidth : 0 };
    return { top, bottom: open ? $('#studio').offsetHeight : bottom, left: 0, right: 0 };
  }
  let insetCache = { top: 0, bottom: 0, left: 0, right: 0 };
  const remeasure = () => { measure(); insetCache = inset(); };
  new ResizeObserver(() => { layout(); insetCache = inset(); }).observe(app);
  const ro = new ResizeObserver(remeasure);
  ro.observe($('#col-top')); ro.observe($('#col-bottom'));

  function sample(on) { sampling = on; cls('show-hud', on || E.state === 'nav'); iconKey = ''; renderHud(); remeasure(); }

  /* ================= wiring ================= */
  let wake = null;
  async function wakeLock(on) {
    try {
      if (on && !wake && navigator.wakeLock) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); }
      if (!on && wake) await wake.release();
    } catch { /* denied on low battery: navigation still works */ }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && E.state === 'nav') wakeLock(true); });

  E.on('state', (s) => {
    for (const x of ['idle', 'preview', 'nav', 'arrived']) cls(`s-${x}`, x === s);
    cls('sim', E.source === 'sim'); cls('show-hud', s === 'nav' || sampling);
    if (s !== 'nav') closeSteps();
    if (s === 'nav') { const credit = $('.maplibregl-ctrl-attrib'); credit?.classList.remove('maplibregl-compact-show'); credit?.removeAttribute('open'); } // fold the map credit into its button
    if (s === 'nav') { openSearch(false); V.cam.view === '3d' || V.setView('3d'); V.setMode('follow'); }
    if (s === 'idle') { V.setPlaces(null, null); if (E.pos) V.setMode('follow'); else V.hidePuck(); }
    else V.setPlaces(s === 'preview' ? E.origin : null, E.dest);
    if (s === 'preview' && !E.route) { V.setMode('free'); if (!E.loading) WL.map.easeTo({ center: [E.dest.lng, E.dest.lat], pitch: 0, bearing: 0, duration: 600 }); if (!E.pos) V.hidePuck(); }
    wakeLock(s === 'nav');
    iconKey = ''; renderSheet(); renderHud(); renderRail(); renderSim(); remeasure();
  });
  E.on('route', () => {
    V.drawRoutes(E.routes, E.sel);
    if (E.state === 'preview' && E.route) { renderSheet(); remeasure(); V.overview(E.route, 0, inset()); }
    renderSteps();
  });
  E.on('step', renderSteps);
  let stepT = 0;
  E.on('progress', () => { renderHud(); if (!steps.hidden && Date.now() - stepT > 1000) { stepT = Date.now(); renderSteps(); } });
  E.on('sim', renderSim);
  E.on('traffic', (r) => { if (r === E.route) V.drawTraffic(E.state === 'nav' ? E.s : 0); if (E.state === 'preview') renderSheet(); renderHud(); });
  E.on('alert', (a) => {
    WL.audio.alert(a);
    if (a.event === 'warn' || a.event === 'now') { banner.classList.remove('hot'); void banner.offsetWidth; banner.classList.add('hot'); }
  });
  E.on('gps', () => { cls('has-gps', !!E.gps); if (E.gps && E.state === 'idle' && V.cam.mode === 'free' && !E.gps.seen) { E.gps.seen = true; V.setMode('follow'); } renderSheet(); if (picking) showSaved(); renderHud(); });
  E.on('fix', (f) => { V.setAccuracy(f); if (E.state !== 'nav') renderHud(); });
  V.on('mode', renderRail);
  V.on('bearing', (b) => { const el = $('#r-north'); el.hidden = Math.abs(WL.angleDiff(0, b)) < 1; el.firstChild.style.transform = `rotate(${-b}deg)`; });
  V.on('pick', pick);
  V.on('alt', (i) => { if (E.state === 'preview') E.select(i); });

  function applyUnits() {
    const us = S.units() === 'mph';
    cls('us', us); cls('eu', !us); setHtml($('.l-cap'), 'SPEED<br>LIMIT');
    renderHud(); renderSheet(); renderSteps();
  }

  WL.ui = { layout, inset: () => insetCache, remeasure, sample, closeSteps, applyUnits, renderRail, renderHud, choose, DEMO, setPicking,
    refresh() { renderRail(); applyUnits(); app.style.setProperty('--on-route', WL.onColor(S.get('theme.route'))); } };
})();
