/* CarPlay. Two parts:
   1. A head-unit view inside the web app (Studio → Map, or index.html?carplay=1).
   2. The bridge used by the iOS app in /ios, where Apple's CPMapTemplate draws the cards and this page draws the map. */
(() => {
  const S = WL.settings, E = WL.engine, svc = WL.services, q = new URLSearchParams(location.search);
  const handler = window.webkit?.messageHandlers?.wayline;
  const B = {
    native: !!handler, car: !!handler && q.has('car'), companion: false, onCarplay: null,
    post(type, data = {}) { handler?.postMessage({ type, ...data }); },

    carplay(on) {
      const b = document.body.classList;
      b.toggle('carplay', on);
      // A real head unit fills its screen; on a larger window we draw the unit at true size.
      const [w, h] = S.get('carplay.size').split('x').map(Number);
      const framed = on && !B.car && window.innerWidth >= 700 && !(q.has('carplay') && window.innerWidth <= w && window.innerHeight <= h);
      b.toggle('framed', framed);
      WL.$('#r-carexit').hidden = !(on && !framed && !B.car); // phone car mode: a clear way back out
      document.body.style.setProperty('--cw', `${w}px`); document.body.style.setProperty('--ch', `${h}px`);
      document.body.style.setProperty('--car', h / w); // keeps the screen shape when the window is smaller than the unit
      WL.ui.layout();
      B.onCarplay?.();
    },

    /** Phone "car mode": the head-unit layout, kept on so the app reopens in it. */
    carMode(on) { S.set('nav.carMode', !!on); B.carplay(!!on); }
  };
  WL.$('#bezel-exit').onclick = () => B.carplay(false);
  WL.$('#r-carexit').onclick = () => B.carMode(false);

  /* ---------- state sent to Swift ---------- */
  const describe = (st) => (st ? { type: st.type, modifier: st.modifier || 'straight', instruction: [svc.verb(st), svc.roadLabel(st)].filter(Boolean).join(' onto ').replace(/onto Toward/, 'toward'), road: svc.roadLabel(st) } : null);
  let last = 0;
  function sendProgress(force) {
    if (!B.native || E.state !== 'nav' || (!force && Date.now() - last < 900)) return;
    last = Date.now();
    const p = E.progress();
    B.post('progress', { traffic: p.traffic?.level || '', step: E.next, toTurn: p.toTurn, left: p.left, seconds: p.sec, turnSeconds: E.pos?.speed > 1 ? p.toTurn / E.pos.speed : p.toTurn / 10,
      rerouting: E.rerouting, imperial: S.units() === 'mph' });
  }
  if (B.native) {
    E.on('state', (state) => B.post('state', { state, dest: E.dest, error: E.error, source: E.source, mode: S.get('nav.mode') }));
    E.on('route', () => {
      if (!E.route) return;
      const routes = E.routes.map((r) => ({ via: r.via, meters: r.dist, seconds: r.dur }));
      B.post('route', { state: E.state, dest: E.dest, routes, selected: E.sel, steps: E.route.steps.map(describe), imperial: S.units() === 'mph' });
    });
    E.on('traffic', () => sendProgress(true));
    E.on('step', () => sendProgress(true));
    E.on('progress', () => sendProgress(false));
    E.on('alert', (a) => { if (a.event) B.post('alert', { event: a.event, text: a.text || '' }); });
  }

  let pending = false;
  E.on('state', (s) => { if (pending && s === 'preview' && E.route) { pending = false; setTimeout(() => { WL.audio.unlock(); E.start('gps'); }); } });

  /* ---------- calls from Swift ---------- */
  const place = (p) => ({ lng: +p.lng, lat: +p.lat, name: String(p.name || 'Destination'), sub: String(p.sub || '') });
  window.WaylineNative = {
    /** CLLocation values; heading/speed are negative when unknown. */
    fix(f) {
      E.onGps({ coords: { longitude: f.lng, latitude: f.lat, accuracy: f.acc, speed: f.speed >= 0 ? f.speed : null, heading: f.heading >= 0 ? f.heading : null } });
    },
    access(status) { E.onAccess(status); },
    async search(text, id) {
      let items = [];
      try { items = await svc.search(text, E.gps ? [E.gps.lng, E.gps.lat] : null); } catch { /* empty list */ }
      B.post('results', { id, items });
    },
    async nearby(kind, id) {
      let items = [];
      try { if (E.gps) items = await svc.nearby(kind, [E.gps.lng, E.gps.lat]); } catch { /* empty list */ }
      B.post('results', { id, items });
    },
    saved() { const p = S.places(); B.post('saved', { home: p.home || null, work: p.work || null, recents: p.recents || [] }); },
    plan(p) { const d = place(p); S.addRecent(d); E.origin = null; E.plan(d); },
    /** Without a mode, only reports the current one. */
    mode(m) { if (m) E.setMode(m === 'bike' ? 'bike' : 'car'); B.post('state', { state: E.state, dest: E.dest, source: E.source, mode: S.get('nav.mode') }); },
    select(i) { if (E.routes?.[i]) E.select(i); },
    start() { WL.audio.unlock(); E.start('gps'); }, simulate() { WL.audio.unlock(); E.start('sim'); },
    end() { WL.audio.silence(); E.cancel(); },
    mute(on) { S.set('nav.muted', !!on); if (on) WL.audio.silence(); },
    overview() { if (E.route) WL.view.overview(E.route, E.s, WL.ui.inset()); },
    recenter() { WL.view.setMode('follow'); },
    toggleView() { WL.view.setView(WL.view.cam.view === '3d' ? '2d' : '3d'); },
    zoom(d) { WL.view.setMode('free'); WL.map.easeTo({ zoom: WL.map.getZoom() + d, duration: 250 }); },
    pan(x, y) { WL.view.setMode('free'); WL.map.panBy([x, y], { duration: 200 }); },
    /** While the car screen guides, the phone stays quiet so the driver hears one voice. */
    companion(on) { B.companion = !!on; if (on) WL.audio.silence(); },
    /** Continue a trip handed over from the phone; waits for the first location fix if needed. */
    startTo(p) { pending = true; E.origin = null; E.plan(place(p)); }
  };

  S.on((path) => { if (path === 'carplay.size' && document.body.classList.contains('carplay')) B.carplay(true); });
  WL.bridge = B;
})();
