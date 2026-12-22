/* Live traffic along the route, from TomTom, with the driver's own key. A clear road changes nothing: only slow (yellow)
   and heavy (red) stretches are drawn. Each slowdown's delay is built into the route's times, so the arrival time and
   the moment the driver is through it always agree. The simulator can place a clearly labelled demo slowdown instead. */
(() => {
  const E = WL.engine, S = WL.settings, KEY = 'wayline.trafficKey', EVERY = 180000, GROUP = 400;
  let checkedAt = 0, warned = '', told = new Set();

  /* The key stays on this device: it is not part of settings, profiles or exported theme packs. */
  const key = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
  function setKey(k) {
    try { if (k) localStorage.setItem(KEY, k); else localStorage.removeItem(KEY); } catch { WL.toast('This browser blocked storage, so the key was not saved.', 'bad'); return; }
    warned = '';
    if (E.route) check(E.route, true);
  }

  async function fetchJams(r, from) {
    const pts = r.line.slice(from, r.line.total), step = Math.ceil(pts.length / 4000);
    const support = pts.filter((_, i) => i % step === 0 || i === pts.length - 1).map(([lng, lat]) => ({ latitude: +lat.toFixed(6), longitude: +lng.toFixed(6) }));
    const at = (p) => `${p.latitude},${p.longitude}`, ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 15000);
    try {
      const res = await fetch(`https://api.tomtom.com/routing/1/calculateRoute/${at(support[0])}:${at(support[support.length - 1])}/json?key=${encodeURIComponent(key())}&traffic=true&sectionType=traffic&travelMode=car`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ supportingPoints: support }), signal: ctl.signal });
      if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
      const found = (await res.json()).routes?.[0];
      return found ? place(found, r, from) : [];
    } finally { clearTimeout(timer); }
  }
  /** TomTom reports slowdowns by its own point numbers: find the same places on our line. */
  function place(found, r, from) {
    const pts = found.legs.flatMap((l) => l.points).map((p) => [p.longitude, p.latitude]);
    // Follow both lines together. Where theirs leaves ours (another airport loop, say), wait until it comes back.
    const at = new Array(pts.length).fill(null);
    let last = from, gone = 0;
    for (let i = 0; i < pts.length; i++) {
      if (i) gone += WL.distance(pts[i - 1], pts[i]);
      const hit = r.line.snap(pts[i], Math.max(from, last - 30), last + gone * 1.4 + 200);
      if (hit.d < 30) { at[i] = last = Math.max(last, hit.s); gone = 0; }
    }
    const span = (i0, i1) => { // the part of a section that lies on our route
      let a = Math.max(0, i0), b = Math.min(pts.length - 1, i1);
      while (a < b && at[a] == null) a++;
      while (b > a && at[b] == null) b--;
      let all = 0, shared = 0;
      for (let i = i0 + 1; i <= i1 && i < pts.length; i++) { const d = WL.distance(pts[i - 1], pts[i]); all += d; if (at[i] != null && at[i - 1] != null) shared += d; }
      return a < b && shared > all * 0.5 ? [at[a], at[b], shared / all] : null;
    };
    const jams = [];
    for (const x of found.sections || []) {
      if (x.sectionType !== 'TRAFFIC') continue;
      const closed = x.simpleCategory === 'ROAD_CLOSURE', delay = x.delayInSeconds || 0;
      if (!closed && delay < 20) continue;
      const on = span(x.startPointIndex, x.endPointIndex);
      if (!on || on[1] - on[0] < 20) continue;
      jams.push({ s0: on[0], s1: on[1], delay: delay * on[2], closed, level: closed || x.magnitudeOfDelay === 3 ? 'heavy' : 'slow' });
    }
    // Overlapping reports can count the same delay twice; the route total is the reliable figure.
    const sum = jams.reduce((n, j) => n + j.delay, 0), total = found.summary?.trafficDelayInSeconds;
    if (total != null && sum > total) for (const j of jams) j.delay *= total / sum;
    return jams;
  }

  /** Put slowdowns on a route and work their delay into its times and speeds. */
  function apply(r, jams, demo = false) {
    const { cum } = r.line, n = cum.length - 1;
    r.clean ||= { time: r.time, dur: r.dur, speeds: r.speeds };
    r.jams = jams.sort((a, b) => a.s0 - b.s0); r.demoTraffic = demo;
    if (!jams.length) { r.time = r.clean.time; r.dur = r.clean.dur; r.speeds = r.clean.speeds; } else {
      const extra = (s) => jams.reduce((t, j) => t + j.delay * WL.clamp((s - j.s0) / (j.s1 - j.s0), 0, 1), 0);
      r.time = r.clean.time.map((t, i) => t + extra(cum[i]));
      r.dur = r.clean.dur + extra(r.line.total);
      r.speeds = r.clean.speeds.map((v, i) => { const base = r.clean.time[i + 1] - r.clean.time[i], now = r.time[i + 1] - r.time[i]; return now > 0 ? Math.max(1.2, v * base / now) : v; });
    }
    r.slow = [];
    for (const j of r.jams) { // neighbouring stretches are one slowdown to the driver
      const g = r.slow[r.slow.length - 1];
      if (g && j.s0 - g.s1 < GROUP) { g.s1 = Math.max(g.s1, j.s1); g.delay += j.delay; g.closed ||= j.closed; if (j.level === 'heavy') g.level = 'heavy'; } else r.slow.push({ ...j });
    }
    E.emit('traffic', r);
  }

  const wanted = (r) => r && r.mode === 'car' && S.get('nav.traffic') && key();
  async function check(r, force = false) {
    if (!wanted(r) || r.demoTraffic || r.trafficBusy || (r.jams && !force)) return;
    r.trafficBusy = true; if (r === E.route) checkedAt = Date.now();
    try {
      const jams = await fetchJams(r, E.state === 'nav' && r === E.route ? E.s : 0);
      if (E.routes?.includes(r) && !r.demoTraffic) apply(r, jams);
    } catch (e) {
      const why = e.status === 403 || e.status === 401 ? 'TomTom did not accept your traffic key. Check it in Studio, Map.' : e.status === 429 ? 'Your TomTom plan has no traffic checks left right now.' : 'Live traffic is not available right now.';
      if (warned !== why) { warned = why; WL.toast(why, 'bad'); }
    } finally { r.trafficBusy = false; }
  }

  /* ---------- simulator ---------- */
  let demoOn = false;
  function demo(on = !demoOn) {
    demoOn = on;
    const r = E.route;
    if (!r) return;
    if (!on) { apply(r, []); return; }
    const left = r.line.total - E.s, a = E.s + Math.min(250, left * 0.1), b = a + Math.min(700, left * 0.25), c = b + Math.min(900, left * 0.3);
    const took = (x, y) => E.timeAt({ line: r.line, time: (r.clean || r).time }, y) - E.timeAt({ line: r.line, time: (r.clean || r).time }, x);
    apply(r, [{ s0: a, s1: b, delay: took(a, b), level: 'slow' }, { s0: b, s1: c, delay: took(b, c) * 3, level: 'heavy' }], true);
  }

  /** The slowdown the driver is in, or the next one within about 5 miles; null on a clear road. */
  function next(r, s, now) {
    const j = r.slow?.find((x) => x.s1 > s + 5);
    if (!j || j.s0 - s > 8000) return null;
    const here = E.timeAt(r, s), sec = Math.max(0, E.timeAt(r, j.s1) - here), inside = j.s0 <= s;
    const level = r.jams.find((x) => (inside ? x.s0 <= s && x.s1 > s : x.s0 >= j.s0))?.level || j.level; // the colour the driver sees first
    return { jam: j, inside, level, closed: !!j.closed, ahead: Math.max(0, j.s0 - s), delay: j.delay, sec, clearAt: now + sec * 1000, demo: !!r.demoTraffic };
  }
  /** Wording shared by the strip on screen and the CarPlay alert. */
  function words(t) {
    const what = `${t.demo ? 'Demo: ' : ''}${t.closed ? 'road closed' : t.level === 'heavy' ? 'heavy traffic' : 'slow traffic'}`, name = what[0].toUpperCase() + what.slice(1);
    if (t.closed) return { title: t.inside ? name : `${name} in ${WL.fmt.distText(t.ahead)}`, detail: 'Follow local signs' };
    return { title: t.inside ? name : `${name} in ${WL.fmt.distText(t.ahead)}`,
      detail: t.inside ? `Ends for you in ${WL.fmt.durationText(t.sec)}, at ${WL.fmt.clock(t.clearAt)}` : `+${WL.fmt.durationText(t.delay)}. You are through it at ${WL.fmt.clock(t.clearAt)}` };
  }

  /* Say each slowdown once, when it is near. A refreshed report of the same one is recognised by where it ends. */
  function announce() {
    const t = E.progress()?.traffic, r = E.route;
    if (!t || t.ahead > 2500) return;
    const [lng, lat] = r.line.at(t.jam.s1), id = `${lng.toFixed(2)},${lat.toFixed(2)}`;
    if (told.has(id)) return;
    told.add(id);
    const min = Math.max(1, Math.round(t.delay / 60));
    E.emit('alert', { event: null, text: t.closed ? 'The road ahead is reported closed.' : `${t.level === 'heavy' ? 'Heavy' : 'Slow'} traffic ${t.inside ? 'here' : 'ahead'}. Expect a delay of about ${min} minute${min === 1 ? '' : 's'}.` });
    WL.bridge.post('traffic', words(t));
  }

  E.on('route', () => { if (demoOn && E.state === 'nav' && E.source === 'sim' && !E.route.demoTraffic) demo(true); else for (const r of E.routes || []) check(r); });
  E.on('state', (s) => { if (s !== 'nav') { demoOn = false; told = new Set(); } });
  setInterval(() => {
    if (E.state !== 'nav') return;
    announce();
    if (E.source === 'gps' && Date.now() - checkedAt > EVERY) check(E.route, true);
  }, 1000);
  S.on((path) => {
    if (path !== 'nav.traffic' || !E.route) return;
    if (S.get('nav.traffic')) check(E.route, true); else for (const r of E.routes) if (r.jams && !r.demoTraffic) { apply(r, []); r.jams = null; }
  });

  WL.traffic = { key, setKey, next, words, demo, get demoOn() { return demoOn; }, get ready() { return !!key(); } };
})();
