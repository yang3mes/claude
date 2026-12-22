/* Boot and the single animation loop. */
(async () => {
  const S = WL.settings, E = WL.engine, V = WL.view, UI = WL.ui, app = WL.$('#app');

  if (!window.maplibregl) {
    WL.$('#map').innerHTML = '<p style="padding:90px 24px;font-size:18px">The map engine could not be downloaded. Check your connection, then reload this page.</p>';
    return;
  }
  WL.applyTheme();
  WL.typography.applyType();
  WL.studio.build();
  UI.layout();
  if (WL.bridge.car) { app.classList.add('native-car'); document.body.classList.add('carplay'); }
  else if (new URLSearchParams(location.search).has('carplay')) WL.bridge.carplay(true);
  else if (S.get('nav.carMode')) WL.bridge.carplay(true); // reopen in the big-button car layout

  let start = { center: [-122.4194, 37.7793], zoom: 12 };
  try { const last = JSON.parse(localStorage.getItem('wayline.last')); if (last?.length === 2 && last.every(Number.isFinite)) start = { center: last, zoom: 14 }; } catch { /* first run */ }

  try { await V.init(start); }
  catch (e) {
    WL.$('#map').innerHTML = '<p style="padding:90px 24px;font-size:18px">This browser could not start WebGL, which the map needs. Turn on hardware acceleration or try another browser.</p>';
    console.error(e);
    return;
  }

  const restyleSoon = (() => { let q = false; return () => { if (q) return; q = true; requestAnimationFrame(() => { q = false; V.restyle(); }); }; })();
  S.on(async (path) => {
    const all = path === '*', is = (p) => all || path === p || path.startsWith(`${p}.`);
    WL.studio.refresh(path);
    if (is('theme') || is('map.style')) { WL.applyTheme(); }
    if (is('puck')) V.stylePuck();
    if (is('type')) await WL.typography.ready();
    if (is('theme') || is('map') || path === 'type.font' || path === 'type.asset' || path === 'nav.mode' || all) restyleSoon();
    if (is('theme') || is('nav') || all) UI.refresh();
    if (is('type')) UI.remeasure();
  });
  UI.refresh();
  V.on('ready', () => { if (E.routes) V.drawRoutes(E.routes, E.sel); });
  WL.$('#rail').hidden = false;
  E.startGps();
  WL.bridge.post('ready');

  /* One loop drives everything, so the vehicle, camera and driven line always agree. */
  let last = performance.now(), slow = 0;
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    E.tick(dt);
    const p = E.pos;
    if (p) {
      V.setPuck(p.lng, p.lat, p.heading);
      const nav = E.state === 'nav', st = nav ? E.route.steps[E.next] : null;
      V.follow(dt, p, { nav, inset: UI.inset(), toTurn: st ? st.s - E.s : Infinity, mult: nav && E.source === 'sim' ? E.sim.mult : 1 });
      slow += dt;
      if (nav && slow > 0.12) { slow = 0; V.drawProgress(E.s, st); }
    } else if (WL.studio.open) {
      const c = WL.map.getContainer(), i = UI.inset(); // no location yet: show the vehicle in the visible part of the map
      const at = WL.map.unproject([(c.clientWidth + i.left - i.right) / 2, (c.clientHeight + i.top - i.bottom) / 2]);
      V.setPuck(at.lng, at.lat, 0);
    } else if (E.state === 'idle') V.hidePuck();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
