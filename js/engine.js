/* Navigation engine: position source (GPS or simulator) → route matching → alerts, rerouting, arrival. */
(() => {
  const svc = WL.services, S = WL.settings, ev = new WL.Emitter();

  /* Alert thresholds, metres. */
  const WARN = 500 * WL.FT;                              // 500 ft
  const nowAt = (v) => WL.clamp(v * 2.5, 100 * WL.FT, 90); // 100 ft in town, about 2.5 s ahead at speed
  const FAR = 1600;                                      // spoken heads-up on long stretches
  const ARRIVE = 25, OFF_NEAR = 30, OFF_FAR = 90, OFF_TIME = 2.5;

  const E = {
    state: 'idle',           // idle | preview | nav | arrived
    source: 'gps',           // gps | sim
    mode: 'car',             // car | bike, fixed when a route is planned
    gps: null, gpsError: '', gpsFix: '', // latest real fix
    pos: null,               // smoothed position the map shows {lng,lat,heading,speed}
    origin: null, dest: null, via: null, // chosen places; origin null = live location
    routes: null, sel: 0, route: null, loading: false, error: '',
    s: 0, next: 0, off: false, rerouting: false, limit: null, over: false, road: '',
    trip: null
  };
  let token = 0, offT = 0, flags = {}, lastReroute = 0, overAt = 0, uiT = 0, watchId = null, limitIdx = 0;

  const xy = (p) => [p.lng, p.lat];
  const setState = (s) => { E.state = s; ev.emit('state', s); };
  const say = (event, text) => ev.emit('alert', { event, text });

  /* ================= position: real GPS ================= */
  function onGps(p) {
    const c = p.coords, prev = E.gps, now = Date.now();
    const fix = { lng: c.longitude, lat: c.latitude, acc: c.accuracy || 10, speed: c.speed ?? null, heading: c.heading, t: now };
    if (prev) {
      const d = WL.distance(xy(prev), xy(fix)), dt = Math.max(0.2, (now - prev.t) / 1000);
      if (fix.speed == null) fix.speed = d > Math.min(fix.acc, 20) * 0.5 ? Math.min(d / dt, 70) : 0;
      if (fix.heading == null || Number.isNaN(fix.heading) || fix.speed < 1) fix.heading = d > Math.max(6, fix.acc * 0.4) ? WL.bearing(xy(prev), xy(fix)) : prev.heading;
    }
    fix.speed ??= 0;
    if (fix.heading == null || Number.isNaN(fix.heading)) fix.heading = 0;
    const first = !prev;
    E.gps = fix; if (!WL.bridge?.native) E.gpsError = E.gpsFix = '';
    try { localStorage.setItem('wayline.last', JSON.stringify([+fix.lng.toFixed(4), +fix.lat.toFixed(4)])); } catch { /* optional */ }
    if (first) ev.emit('gps');
    if (E.source === 'gps') {
      if (!E.pos) E.pos = { lng: fix.lng, lat: fix.lat, heading: fix.heading, speed: fix.speed };
      if (E.state === 'nav') process(fix, prev ? Math.min(3, (now - prev.t) / 1000) : 1);
      else freeDrive(fix);
      ev.emit('fix', fix);
    }
    if (first && E.state === 'preview' && !E.routes && !E.loading) plan(E.dest);
  }
  /** asked: the driver pressed a location button, so iOS may show its permission prompt or open Settings. */
  function startGps(asked = false) {
    if (WL.bridge?.native) { if (asked === true) WL.bridge.post('locate'); return; }
    if (watchId != null) return;
    if (!navigator.geolocation) { E.gpsError = 'This browser has no location support.'; ev.emit('gps'); return; }
    watchId = navigator.geolocation.watchPosition(onGps, (e) => {
      E.gpsError = e.code === 1 ? (window.isSecureContext ? 'Location is blocked for this site.' : 'Location needs HTTPS or localhost.')
        : 'Your location is not available right now.';
      E.gpsFix = e.code === 1 ? 'Try location again' : '';
      if (e.code === 1) { navigator.geolocation.clearWatch(watchId); watchId = null; }
      ev.emit('gps');
    }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
  }

  /** Location permission reported by the iOS app: asking | off | restricted | approximate | on. */
  function onAccess(status) {
    [E.gpsError, E.gpsFix] = {
      asking: ['Wayline needs your location to guide you.', 'Allow location'],
      off: ['Location is off for Wayline.', 'Open Settings'],
      restricted: ['Location is restricted on this device.', ''],
      approximate: ['Precise Location is off, so turns cannot be timed.', 'Use precise location']
    }[status] || ['', ''];
    ev.emit('gps');
  }

  /* Without a route: look up the current road's name and limit every ~200 m. */
  let lookAt = null, lookT = 0;
  async function freeDrive(fix) {
    if (fix.speed < 2 || Date.now() - lookT < 8000 || (lookAt && WL.distance(lookAt, xy(fix)) < 200)) { checkSpeed(fix.speed); return; }
    lookAt = xy(fix); lookT = Date.now();
    try {
      const r = await svc.roadAt(lookAt);
      if (E.state === 'nav') return;
      E.road = r?.name || ''; setLimit(r);
    } catch { setLimit(null); }
    ev.emit('progress');
  }

  /* ================= planning ================= */
  const originPoint = () => (E.origin ? xy(E.origin) : E.gps ? xy(E.gps) : null);

  async function plan(dest) {
    const tok = ++token;
    if (dest !== E.dest) E.via = null;
    E.mode = S.get('nav.mode');
    E.dest = dest; E.routes = null; E.route = null; E.error = ''; E.sel = 0; E.loading = false;
    if (E.source === 'sim') { E.source = 'gps'; sim.path = null; E.pos = E.gps ? { ...E.gps } : null; }
    const from = originPoint();
    if (from) E.loading = true;
    setState('preview');
    if (!from) return;
    try {
      const routes = await svc.route(E.via ? [from, xy(E.via), xy(dest)] : [from, xy(dest)], { alternatives: !E.via, mode: E.mode, avoid: S.get('nav.avoid') });
      if (tok !== token) return;
      if (routes.avoidFailed) WL.toast(routes.avoidFailed === 'tolls' ? 'No toll-free route here — showing the usual one.' : 'No route here that avoids highways — showing the usual one.');
      E.routes = routes; E.loading = false;
      select(0);
    } catch (e) {
      if (tok !== token) return;
      E.loading = false; E.error = e.message;
      ev.emit('state', E.state);
    }
  }
  function select(i) {
    E.sel = i; E.route = E.routes[i];
    loadLimits(E.route);
    ev.emit('route'); ev.emit('state', E.state);
  }
  async function loadLimits(r) {
    if (r.mode === 'bike' || r.limits || r.limitsLoading) return; // road speed limits are meant for cars
    r.limitsLoading = true;
    try { r.limits = await svc.speedLimits(r.line); limitIdx = 0; ev.emit('limits', r); } catch { r.limits = null; }
    r.limitsLoading = false;
  }
  function cancel() {
    token++; Object.assign(E, { routes: null, route: null, dest: null, via: null, origin: null, error: '', loading: false, off: false, rerouting: false, limit: null, over: false, road: '', trip: null });
    sim.playing = false; sim.path = null;
    if (E.source === 'sim') { E.source = 'gps'; E.pos = E.gps ? { ...E.gps } : null; }
    setState('idle'); ev.emit('route');
  }

  /* ================= driving ================= */
  function start(source) {
    if (!E.route) return;
    token++;
    E.source = source; E.s = 0; E.next = 0; offT = 0; flags = {}; limitIdx = 0; lastReroute = 0;
    Object.assign(E, { off: false, rerouting: false, limit: null, over: false, road: E.route.depart?.name || '' });
    E.trip = { t0: Date.now(), dist: 0, sec: 0, source };
    E.routes = [E.route]; E.sel = 0;
    if (source === 'sim') { sim.set(E.route, 0); sim.playing = true; sim.clock = 0; }
    else { startGps(); if (E.gps) E.pos = { ...E.gps }; }
    setState('nav'); ev.emit('route');
    const d = E.route.depart;
    say('start', `Starting route to ${E.dest?.name || 'your destination'}.${d ? ` Head ${svc.compass(d.bearing)}${d.name ? ` on ${svc.aloud(d.name)}` : ''}.` : ''}`);
    if (source === 'gps' && E.gps) process(E.gps, 0);
    ev.emit('progress');
  }

  /** Match a fix to the route and fire everything that depends on progress. */
  function process(fix, dt, knownS) {
    const r = E.route;
    if (!r) return;
    let hit;
    if (knownS !== undefined) hit = { d: 0, s: knownS };
    else {
      hit = r.line.snap(xy(fix), E.s - 60, E.s + Math.max(250, fix.speed * 8));
      if (hit.d > OFF_NEAR) { const g = r.line.snap(xy(fix)); if (g.d < 15) hit = g; } // rejoined elsewhere
    }
    const limit = Math.max(OFF_NEAR, Math.min(fix.acc * 1.5, 75));
    if (hit.d > limit) {
      offT += dt;
      E.off = true;
      if (offT > OFF_TIME || hit.d > OFF_FAR) reroute(fix);
      checkSpeed(fix.speed);
      return;
    }
    offT = 0; E.off = false;
    if (E.trip) E.trip.dist += Math.max(0, hit.s - E.s);
    E.s = hit.s;

    while (E.next < r.steps.length - 1 && r.steps[E.next].s <= E.s + 0.5) { if (r.steps[E.next].type === 'stop') E.via = null; E.next++; ev.emit('step'); onNewStep(r, fix.speed); }
    const st = r.steps[E.next], left = r.line.total - E.s;
    if (st) {
      const d = st.s - E.s, f = (flags[E.next] ||= {});
      if (st.type !== 'arrive' || r.steps.length === 1 || d > ARRIVE) {
        if (!f.now && d <= nowAt(fix.speed) && st.type !== 'arrive') { f.now = f.warn = f.far = true; say('now', `${cap(svc.spoken(st))}.`); }
        else if (!f.warn && d <= WARN) { f.warn = f.far = true; say('warn', `In ${WL.fmt.distSpoken(d)}, ${svc.spoken(st)}${then(r)}.`); }
        else if (!f.far && d <= FAR && d > FAR * 0.8) { f.far = true; ev.emit('alert', { event: null, text: `In ${WL.fmt.distSpoken(d)}, ${svc.spoken(st)}.` }); }
      }
    }
    // Road name and limit under the car
    let road = '';
    for (const x of r.roads) { if (x.s > E.s + 3) break; road = x.name; }
    E.road = road;
    if (r.limits?.length) {
      if (limitIdx >= r.limits.length || r.limits[limitIdx].s > E.s) limitIdx = 0;
      while (limitIdx < r.limits.length - 1 && r.limits[limitIdx + 1].s <= E.s) limitIdx++;
      setLimit(r.limits[limitIdx]);
    }
    checkSpeed(fix.speed);
    if (left < (E.source === 'sim' ? 2 : ARRIVE)) arrive();
  }
  const cap = (t) => t[0].toUpperCase() + t.slice(1);
  function then(r) {
    const a = r.steps[E.next], b = r.steps[E.next + 1];
    return b && b.type !== 'arrive' && b.s - a.s < 150 ? `, then ${svc.spoken(b)}` : '';
  }
  function onNewStep(r, speed) {
    const st = r.steps[E.next], d = st.s - E.s;
    if (d > 6500 && speed > 1) ev.emit('alert', { event: null, text: `Continue for ${WL.fmt.distSpoken(d)}.` });
  }

  function setLimit(l) {
    if (l?.kmh) E.limit = { kmh: l.kmh, est: false };
    else { const t = l && S.get('nav.estimate') ? svc.typical(l.cls) : 0; E.limit = t ? { kmh: t, est: true } : null; }
  }
  /** Only posted limits trigger the alert; a guess must not nag the driver. */
  function checkSpeed(v) {
    const l = E.limit, shown = WL.fmt.speed(v);
    const over = !!l && !l.est && shown > WL.fmt.limit(l.kmh) + S.get('audio.tolerance');
    const now = Date.now();
    if (over && (!E.over || now - overAt > 60000)) { overAt = now; say('over', `The limit here is ${WL.fmt.limit(l.kmh)}.`); }
    E.over = over || (E.over && !!l && !l.est && shown > WL.fmt.limit(l.kmh));
  }

  async function reroute(fix, quiet = false) {
    if (E.rerouting || (!quiet && Date.now() - lastReroute < 5000)) return;
    E.rerouting = true; lastReroute = Date.now();
    const tok = token;
    if (!quiet) say('reroute', 'Rerouting.');
    ev.emit('progress');
    try {
      const [r] = await svc.route([xy(E.pos || fix), ...(E.via ? [xy(E.via)] : []), xy(E.dest)], { bearing: E.pos?.heading ?? fix.heading, mode: E.mode, avoid: S.get('nav.avoid') });
      if (tok !== token || E.state !== 'nav') return;
      Object.assign(E, { route: r, routes: [r], sel: 0, next: 0, off: false }); offT = 0; flags = {}; limitIdx = 0;
      const at = E.source === 'sim' ? sim.point() : xy(E.gps || fix);
      E.s = r.line.snap(at, 0, 1500).s;
      if (E.source === 'sim') sim.set(r, E.s, true);
      loadLimits(r);
      ev.emit('route'); ev.emit('step');
    } catch (e) {
      if (tok === token) { WL.toast(e.message, 'bad'); lastReroute = Date.now() + 3000; }
    } finally { if (tok === token) { E.rerouting = false; ev.emit('progress'); } }
  }

  /** Add (or with null, remove) one stop on the way, before or during the drive. */
  function addStop(p) {
    if (!E.dest) return;
    E.via = p;
    if (E.state === 'nav') { say(null, p ? `Adding ${p.name}.` : 'Stop removed.'); reroute(E.pos || E.gps, true); } else plan(E.dest);
  }

  function arrive() {
    sim.playing = false; E.over = false;
    const st = E.route.steps[E.route.steps.length - 1];
    E.trip.sec = E.source === 'sim' ? sim.clock : (Date.now() - E.trip.t0) / 1000;
    E.lastRoute = E.route;
    setState('arrived');
    const side = /left|right/.exec(st?.modifier || '')?.[0];
    say('arrive', `You have arrived at ${E.dest?.name || 'your destination'}.${side ? ` It is on the ${side}.` : ''}`);
  }

  /* ================= simulator ================= */
  const ACC = 1.9, DEC = 2.3;
  const sim = {
    path: null, s: 0, v: 0, playing: false, mult: 1, speeding: false, hold: false, clock: 0,
    set(route, s, keepSpeed = false) {
      sim.path = route.vlim ? route : profile(route); sim.s = s; if (!keepSpeed) sim.v = 0; sim.hold = false;
    },
    point: () => sim.path.line.at(sim.s),
    toggle() { sim.playing = !sim.playing; ev.emit('sim'); },
    setMult(m) { sim.mult = m; ev.emit('sim'); },
    setSpeeding(on) { sim.speeding = on; ev.emit('sim'); },
    step(dt) {
      const p = sim.path;
      if (!p || !sim.playing || sim.hold) { if (!sim.playing) sim.v = Math.max(0, sim.v - 8 * dt); return; }
      dt *= sim.mult; sim.clock += dt;
      const i = p.line.indexAt(sim.s);
      let want = p.speeds[i];
      if (sim.speeding) want = Math.max(want * 1.3, E.limit ? E.limit.kmh / 3.6 + 6.5 : 0);
      // Brake in time for the next slow point (corner, roundabout, destination).
      want = Math.min(want, Math.sqrt(p.vlim[i + 1] ** 2 + 2 * DEC * (p.line.cum[i + 1] - sim.s)));
      sim.v += WL.clamp(want - sim.v, -5 * dt, ACC * dt);
      sim.v = Math.max(sim.v, 1.2);
      sim.s = Math.min(p.line.total, sim.s + sim.v * dt);
    },
    /** Drive past the next turn on real roads so the reroute logic has something to react to. */
    async missTurn() {
      const st = E.route?.steps[E.next];
      if (E.state !== 'nav' || E.source !== 'sim' || E.off || E.rerouting || sim.hold) return;
      if (!st || st.type === 'arrive') { WL.toast('No more turns to miss on this route.'); return; }
      sim.hold = true; ev.emit('sim');
      const tok = token, route = E.route, m = st.loc;
      const turn = WL.angleDiff(st.before, st.after);
      const tries = [[0, 600], [turn > 0 ? -75 : 75, 500], [turn > 0 ? -25 : 25, 900]];
      for (const [off, dist] of tries) {
        try {
          const [r] = await svc.route([m, WL.offset(m, dist, st.before + off)], { bearing: st.before, mode: E.mode });
          if (tok !== token || E.route !== route) { sim.hold = false; return; }
          const probe = r.line.at(Math.min(140, r.line.total));
          if (r.line.total < 120 || route.line.snap(probe).d < 45) continue;
          const head = route.line.slice(0, st.s), n = head.length - 1;
          const line = new WL.Line([...head, ...r.line.pts.slice(1)]);
          const speeds = new Float32Array(line.pts.length);
          for (let i = 0; i < speeds.length; i++) speeds[i] = i < n ? route.speeds[i] || 10 : r.speeds[Math.min(i - n, r.speeds.length - 1)] || 10;
          sim.set({ line, speeds, steps: [], detour: true }, Math.min(sim.s, st.s), true);
          WL.toast('Ignoring the next turn');
          ev.emit('sim');
          return;
        } catch { /* try the next way out */ }
      }
      sim.hold = false; ev.emit('sim');
      WL.toast('There is no other road to take at this turn.');
    }
  };

  /** Speed ceiling at every vertex, from turn type and road curvature, propagated backwards for braking. */
  function profile(route) {
    const { line } = route, n = line.pts.length, v = new Float32Array(n).fill(60);
    for (let i = 1; i < n - 1; i++) {
      const a = Math.abs(WL.angleDiff(WL.bearing(line.pts[i - 1], line.pts[i]), WL.bearing(line.pts[i], line.pts[i + 1])));
      if (a > 25) v[i] = a > 100 ? 3 : a > 60 ? 5.5 : a > 40 ? 8 : 12;
    }
    for (const st of route.steps) {
      const a = Math.abs(WL.angleDiff(st.before, st.after)), i = line.indexAt(st.s);
      const cap = /roundabout|rotary/.test(st.type) ? 7 : a > 120 ? 3 : a > 60 ? 5.5 : a > 35 ? 9 : 60;
      v[i] = Math.min(v[i], cap);
    }
    if (!route.detour) v[n - 1] = 1.2;
    for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * DEC * (line.cum[i + 1] - line.cum[i])));
    route.vlim = v;
    return route;
  }

  /* ================= frame loop ================= */
  function tick(dt) {
    if (E.state === 'nav' && E.source === 'sim') {
      sim.step(dt);
      const on = sim.path === E.route, [lng, lat] = sim.point();
      E.pos = { lng, lat, heading: sim.path.line.headingAt(sim.s), speed: sim.v };
      process({ ...E.pos, acc: 5 }, sim.playing ? dt * sim.mult : 0, on ? sim.s : undefined);
      if (!on && sim.s >= sim.path.line.total - 1 && !E.rerouting && E.off) reroute(E.pos);
    } else if (E.source === 'gps' && E.gps) glide(dt);
    uiT += dt;
    if (uiT > 0.1) { uiT = 0; if (E.state === 'nav') ev.emit('progress'); }
  }
  /** Fixes arrive about once a second: predict ahead and ease towards the prediction for steady motion. */
  function glide(dt) {
    const g = E.gps, p = (E.pos ||= { ...g }), age = Math.min(2, (Date.now() - g.t) / 1000), ahead = g.speed > 0.8 ? g.speed * age : 0;
    let target = xy(g), head = g.heading;
    if (E.state === 'nav' && E.route && !E.off) {
      const s = Math.min(E.route.line.total, E.s + ahead);
      target = E.route.line.at(s);
      if (g.speed > 1.5) head = E.route.line.headingAt(s); // the road is steadier than the compass
    } else if (ahead) target = WL.offset(target, ahead, head);
    const k = WL.distance(xy(p), target) > 300 ? 1 : WL.damp(4, dt);
    p.lng = WL.lerp(p.lng, target[0], k); p.lat = WL.lerp(p.lat, target[1], k);
    p.heading = WL.norm360(p.heading + WL.angleDiff(p.heading, head) * WL.damp(5, dt));
    p.speed = WL.lerp(p.speed, g.speed, WL.damp(3, dt));
  }

  /* ================= read-outs ================= */
  const timeAt = (r, s) => { const i = r.line.indexAt(s), a = r.line.cum[i], b = r.line.cum[i + 1]; return WL.lerp(r.time[i], r.time[i + 1], b > a ? (s - a) / (b - a) : 0); };
  function progress() {
    const r = E.route;
    if (!r) return null;
    const st = r.steps[E.next], sec = Math.max(0, r.dur - timeAt(r, E.s));
    // During a fast-forwarded drive the clock runs with the simulation, so the arrival time stays believable.
    const now = Date.now() + (E.source === 'sim' && E.trip ? Math.max(0, sim.clock * 1000 - (Date.now() - E.trip.t0)) : 0);
    return { traffic: WL.traffic.next(r, E.s, now), step: st, then: r.steps[E.next + 1], toTurn: st ? Math.max(0, st.s - E.s) : 0, left: Math.max(0, r.line.total - E.s), sec, eta: now + sec * 1000, frac: r.line.total ? E.s / r.line.total : 0 };
  }

  Object.assign(E, {
    on: (e, f) => ev.on(e, f), emit: (e, d) => ev.emit(e, d), timeAt, startGps, onGps, onAccess, addStop, plan, select, cancel, start, tick, progress, sim,
    setOrigin(p) { E.origin = p; if (E.dest) plan(E.dest); else ev.emit('state', E.state); }
  });
  E.setMode = (m) => { S.set('nav.mode', m); if (E.state === 'preview') plan(E.dest); };
  Object.defineProperty(E, 'navigating', { get: () => E.state === 'nav' });
  WL.engine = E;
})();
