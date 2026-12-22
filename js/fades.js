/* Road colour fades. Map tiles give each road class one flat colour, so a highway ramp or a road that changes
   class would switch colour in one step. This finds those places in the loaded tiles and lays short graded
   strips over them. mapstyle.js draws the strips, so they follow the theme like any other road. */
(() => {
  const KEY = { minor: 'minor', busway: 'minor', raceway: 'minor', secondary: 'mid', tertiary: 'mid', primary: 'major', trunk: 'major', motorway: 'motorway', service: 'service' };
  const RANK = { service: -1, minor: 0, mid: 1, major: 2, motorway: 3 };
  const FILTER = ['all', ['==', ['geometry-type'], 'LineString'], ['!=', ['get', 'brunnel'], 'tunnel'], ['match', ['get', 'class'], Object.keys(KEY), true, false], ['match', ['get', 'service'], ['parking_aisle', 'driveway', 'alley', 'drive-through'], false, true]];
  const MINZOOM = 14;
  const EMPTY = { type: 'FeatureCollection', features: [] };

  /** features: LineStrings with class/ramp. Self-contained, because it also runs inside a worker. */
  function compute(features, lat0, KEY, RANK) {
    const LENGTH = 110, STEPS = 28, RAD = Math.PI / 180, scale = 1;
    const KX = 111320 * Math.cos(lat0 * RAD), KY = 110574, TOL = 1.5 * scale, CELL = 30 * scale, FADE = LENGTH * scale;
    const lines = [], segs = new Map();
    const cell = (x, y) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`;
    for (const f of features) {
      const g = f.geometry, k = KEY[f.properties.class];
      if (!k) continue;
      for (const c of g.type === 'MultiLineString' ? g.coordinates : [g.coordinates]) {
        const p = [], b = f.properties.b;
        for (const [lng, lat] of c) { const q = [lng * KX, lat * KY, b], o = p[p.length - 1]; if (!o || Math.hypot(q[0] - o[0], q[1] - o[1]) > 0.05) p.push(q); }
        if (p.length > 1) lines.push({ k, ramp: !!f.properties.ramp, p });
      }
    }
    lines.forEach((l, li) => {
      for (let i = 0; i < l.p.length - 1; i++) {
        const [x1, y1] = l.p[i], [x2, y2] = l.p[i + 1], n = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / (CELL / 2)) || 1;
        let prev = '';
        for (let j = 0; j <= n; j++) {
          const c = cell(x1 + ((x2 - x1) * j) / n, y1 + ((y2 - y1) * j) / n);
          if (c !== prev) { prev = c; const a = segs.get(c); if (a) a.push(li, i); else segs.set(c, [li, i]); }
        }
      }
    });

    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const turn = (a, b) => Math.abs(((((b - a) % 360) + 540) % 360) - 180);
    const angle = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]) / RAD;
    /** Direction of travel when leaving vertex i along the line (sign +1 or -1). */
    function leave(l, i, sign, from = l.p[i]) {
      let j = i;
      while (l.p[j + sign] && dist(from, l.p[j]) < 6 * scale) j += sign;
      return angle(from, l.p[j]);
    }
    /** Lines touching a point: at = 'start' | 'end' | 'mid'. */
    function touching(pt) {
      const best = new Map(), cx = Math.floor(pt[0] / CELL), cy = Math.floor(pt[1] / CELL);
      for (let a = cx - 1; a <= cx + 1; a++) for (let b = cy - 1; b <= cy + 1; b++) {
        const list = segs.get(`${a},${b}`);
        if (list) for (let n = 0; n < list.length; n += 2) {
          const l = lines[list[n]], i = list[n + 1], [x1, y1] = l.p[i], dx = l.p[i + 1][0] - x1, dy = l.p[i + 1][1] - y1;
          const t = Math.max(0, Math.min(1, ((pt[0] - x1) * dx + (pt[1] - y1) * dy) / (dx * dx + dy * dy)));
          const d = Math.hypot(pt[0] - x1 - t * dx, pt[1] - y1 - t * dy);
          if (d <= TOL && !(best.get(l)?.d <= d)) best.set(l, { l, i, d });
        }
      }
      return [...best.values()].map((h) => ({ ...h, at: dist(pt, h.l.p[0]) <= TOL ? 'start' : dist(pt, h.l.p[h.l.p.length - 1]) <= TOL ? 'end' : 'mid' }));
    }
    /** Ways to carry on from a touching line: [first vertex, direction, heading]. */
    function exits(h, pt) {
      const n = h.l.p.length - 1;
      if (h.at === 'start') return [[1, 1, leave(h.l, 0, 1)]];
      if (h.at === 'end') return [[n - 1, -1, leave(h.l, n, -1)]];
      return [[h.i + 1, 1, leave(h.l, h.i + 1, 1, pt)], [h.i, -1, leave(h.l, h.i, -1, pt)]];
    }

    /** Follow a road away from the junction. Ramps that split or join on the way give one path per branch. */
    function walk(line, atEnd, max = FADE * 2, from = null) {
      const out = [], n = line.p.length - 1;
      const go = (l, i, sign, path, len, seen) => {
        if (out.length >= 6) return;
        path = path.slice(); seen = new Set(seen).add(l);
        for (; l.p[i]; i += sign) {
          const from = path[path.length - 1], to = l.p[i], d = dist(from, to), last = !l.p[i + sign];
          if (d > 0.05) { path.push(to); len += d; }
          if (len >= max) { out.push({ path, len, dead: false }); return; }
          if (!last && !line.ramp) continue;
          const head = path.length > 1 ? angle(path[path.length - 2], path[path.length - 1]) : 0;
          const next = [];
          for (const h of touching(to)) {
            if (seen.has(h.l) || h.l.k !== line.k || h.l.ramp !== line.ramp || (!last && h.at === 'mid')) continue;
            for (const [j, sg, dir] of exits(h, to)) { const a = turn(head, dir); if (a < (line.ramp ? 80 : 50)) next.push([a, h.l, j, sg]); }
          }
          next.sort((a, b) => a[0] - b[0]);
          for (const [, nl, j, sg] of line.ramp ? next : next.slice(0, 1)) go(nl, j, sg, path, len, seen);
          if (last) { if (!next.length) out.push({ path, len, dead: true }); return; }
        }
      };
      if (from) go(line, from.i, from.sign, [from.pt], 0, new Set());
      else go(line, atEnd ? n - 1 : 1, atEnd ? -1 : 1, [line.p[atEnd ? n : 0]], 0, new Set());
      return out;
    }

    const strips = [], marks = [];
    function lay(line, atEnd, a, c, u, wide) {
      for (const w of walk(line, atEnd)) {
        // A short piece between two junctions shares its length between both fades.
        const size = w.dead ? Math.min(FADE, w.len / 2) : FADE;
        if (size < 4 * scale) continue;
        const cut = [w.path[0]];
        const bounds = [], pieces = [];
        for (let s = 1; s <= STEPS; s++) bounds.push((size * s) / STEPS);
        let len = 0, b = 0;
        for (let i = 1; i < w.path.length && b < STEPS; i++) {
          const p = w.path[i - 1], q = w.path[i], d = dist(p, q);
          while (b < STEPS && bounds[b] <= len + d) {
            const t = (bounds[b] - len) / d, m = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
            cut.push(m); pieces.push(Object.assign(cut.slice(), { b: q[2] || 0 })); cut.length = 0; cut.push(m); b++;
          }
          if (dist(cut[cut.length - 1], q) > 0.01) cut.push(q);
          len += d;
        }
        if (!pieces.length) continue;
        // Neighbouring tiles overlap, so the same junction can turn up twice.
        const end = pieces[pieces.length - 1].slice(-1)[0];
        if (strips.some((s) => s.k === line.k && dist(s.start, w.path[0]) < 3 * scale && dist(s.end, end) < 6 * scale)) continue;
        const strip = { k: line.k, o: line.k + (line.ramp ? '-r' : ''), s: wide || line.k + (line.ramp ? '-r' : ''), a, c, u, start: w.path[0], end, pieces };
        strips.push(strip);
        if (!line.ramp) pieces.forEach((pc, i) => marks.push({ pt: pc[0], strip, t: ease((i + 0.5) / STEPS) }));
      }
    }
    const ease = (t) => t * t * (3 - 2 * t);
    const ends = [];
    for (const l of lines) for (const atEnd of [false, true]) {
      const n = l.p.length - 1, pt = l.p[atEnd ? n : 0], hits = touching(pt).filter((h) => h.l !== l);
      if (!hits.some((h) => h.l.k !== l.k)) continue;
      ends.push({ l, atEnd, pt, hits, out: leave(l, atEnd ? n : 0, atEnd ? -1 : 1) });
    }

    // 1. A road that simply changes class: the smaller road starts in the bigger road's colour.
    const straight = (e, same) => {
      let top = null;
      for (const h of e.hits) {
        if (h.l.ramp || (h.l.k === e.l.k) !== same) continue;
        for (const [, , dir] of exits(h, e.pt)) if (turn(e.out + 180, dir) < 50 && (same || h.at !== 'mid') && (!top || RANK[h.l.k] > RANK[top])) top = h.l.k;
      }
      return top;
    };
    for (const e of ends) {
      if (e.l.ramp || e.l.k === 'service' || straight(e, true)) continue;
      const k = straight(e, false);
      e.joined = !!k;
      if (k && RANK[k] > RANK[e.l.k]) lay(e.l, e.atEnd, k, k, 0, k);
    }
    // 2. A ramp (or a highway end) that lands on another road starts in that road's colour at that spot.
    for (const e of ends) {
      if (!(e.l.ramp || (e.l.k === 'motorway' && !e.joined)) || e.hits.some((h) => h.l.k === e.l.k && h.at === 'mid')) continue;
      if (!e.l.ramp && straight(e, true)) continue;
      const other = e.hits.filter((h) => h.l.k !== e.l.k && h.l.k !== 'service'), through = other.filter((h) => !h.l.ramp);
      const k = (through.length ? through : other).map((h) => h.l.k).sort((a, b) => RANK[b] - RANK[a])[0];
      if (!k) continue;
      const m = marks.filter((x) => x.strip.k === k && dist(x.pt, e.pt) < (FADE / STEPS) * 1.5).sort((a, b) => dist(a.pt, e.pt) - dist(b.pt, e.pt))[0];
      if (m) lay(e.l, e.atEnd, m.strip.a, k, m.t); else lay(e.l, e.atEnd, k, k, 0);
    }

    // 3. A ramp that runs into a service road (rest area, weigh station): the small road tapers down from the ramp.
    for (const e of ends) {
      if (e.l.k !== 'service' || e.hits.some((h) => h.l.k !== 'service' && !h.l.ramp)) continue;
      const h = e.hits.find((x) => x.l.ramp && x.at !== 'mid' && turn(e.out + 180, exits(x, e.pt)[0][2]) < 75);
      if (h) lay(e.l, e.atEnd, h.l.k, h.l.k, 0, `${h.l.k}-r`);
    }

    const out = [];
    for (const s of strips) s.pieces.forEach((pc, i) => out.push({ type: 'Feature',
      properties: { o: s.o, s: s.s, b: pc.b, a: s.a, c: s.c, u: +s.u.toFixed(3), t: +ease((i + 0.5) / STEPS).toFixed(4) },
      geometry: { type: 'LineString', coordinates: pc.map(([x, y]) => [+(x / KX).toFixed(7), +(y / KY).toFixed(7)]) } }));
    // 4. Two bridge roads that merge or split overlap for a while; without this, the border of one cuts across the other.
    const HALF = { motorway: 6.2, major: 5.2, mid: 4.2 }, half = (l) => (l.ramp ? 3.4 : HALF[l.k]), done = [];
    const apart = (pt, path) => {
      let best = Infinity;
      for (let i = 1; i < path.length; i++) {
        const [x1, y1] = path[i - 1], dx = path[i][0] - x1, dy = path[i][1] - y1, t = Math.max(0, Math.min(1, ((pt[0] - x1) * dx + (pt[1] - y1) * dy) / (dx * dx + dy * dy || 1)));
        best = Math.min(best, Math.hypot(pt[0] - x1 - t * dx, pt[1] - y1 - t * dy));
      }
      return best;
    };
    for (const l of lines) for (const atEnd of [false, true]) {
      if (!HALF[l.k]) continue;
      const pt = l.p[atEnd ? l.p.length - 1 : 0], out0 = leave(l, atEnd ? l.p.length - 1 : 0, atEnd ? -1 : 1);
      for (const h of touching(pt)) {
        if (h.l === l || h.l.k !== l.k) continue;
        for (const [i, sign, dir] of exits(h, pt)) {
          const a0 = turn(out0, dir);
          if (a0 > 40) continue;
          const A = walk(l, atEnd, 420)[0]?.path, B = walk(h.l, false, 420, { i, sign, pt })[0]?.path;
          if (!A || !B || A.length < 2 || B.length < 2 || ![...A, ...B].some((q) => q[2])) continue;
          const reach = half(l) + half(h.l) + 1, a = [A[0]];
          let far = 0;
          for (let j = 1; j < A.length; j++) {
            const d = dist(A[j - 1], A[j]), n = Math.ceil(d / 6);
            let split = false;
            for (let m = 1; m <= n; m++) {
              const q = [A[j - 1][0] + ((A[j][0] - A[j - 1][0]) * m) / n, A[j - 1][1] + ((A[j][1] - A[j - 1][1]) * m) / n, A[j][2]];
              if (apart(q, B) > reach) { split = true; break; }
              a.push(q); far += d / n;
            }
            if (split) break;
          }
          if (far < 12 || apart(a[Math.floor(a.length / 2)], B) < 0.6) continue; // the second case is one road seen in two tiles
          const b = [B[0]];
          for (let j = 1, len = 0; j < B.length && len < far; j++) {
            const d = dist(B[j - 1], B[j]), t = Math.min(1, (far - len) / d);
            b.push([B[j - 1][0] + (B[j][0] - B[j - 1][0]) * t, B[j - 1][1] + (B[j][1] - B[j - 1][1]) * t, B[j][2]]); len += d;
          }
          const level = Math.max(...[...a, ...b].map((q) => q[2] || 0));
          if (!level) continue;
          for (const [road, pts] of [[l, a], [h.l, b]]) {
            const last = pts[pts.length - 1], o = road.k + (road.ramp ? '-r' : '');
            if (done.some((x) => x.o === o && dist(x.p, pts[0]) < 3 && dist(x.q, last) < 10)) continue;
            done.push({ o, p: pts[0], q: last });
            out.push({ type: 'Feature', properties: { m: 1, o, b: level }, geometry: { type: 'LineString', coordinates: pts.map(([x, y]) => [+(x / KX).toFixed(7), +(y / KY).toFixed(7)]) } });
          }
        }
      }
    }
    return { type: 'FeatureCollection', features: out };
  }

  /** The search takes up to 50 ms in a dense city, so it runs in a worker and never holds up a frame. */
  function solver(done) {
    const direct = (job) => setTimeout(() => done(compute(job.features, job.lat, KEY, RANK)));
    let worker = null;
    try {
      const code = `const compute=${compute.toString()};onmessage=(e)=>postMessage(compute(e.data.features,e.data.lat,e.data.KEY,e.data.RANK));`;
      worker = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
    } catch { return direct; }
    let job = null;
    worker.onmessage = (e) => { job = null; done(e.data); };
    worker.onerror = () => { worker.terminate(); worker = null; if (job) direct(job); };
    return (j) => { if (!worker) { direct(j); return; } job = j; worker.postMessage({ ...j, KEY, RANK }); };
  }

  /** Recompute when tiles arrive or the view moves on; one search at a time, at most four a second. */
  function attach(map) {
    let timer = 0, shown = '', area = '', busy = false, again = false;
    const show = (fc) => {
      const key = JSON.stringify(fc);
      if (key !== shown) { shown = key; map.getSource('fades').setData(fc); }
    };
    const solve = solver((fc) => { busy = false; show(fc); if (again) { again = false; soon(); } });
    const run = () => {
      timer = 0;
      if (map.getZoom() < MINZOOM) return; // the layers are hidden down there
      if (busy) { again = true; return; }
      busy = true;
      const features = map.querySourceFeatures('osm', { sourceLayer: 'transportation', filter: FILTER })
        .map((f) => ({ geometry: { type: f.geometry.type, coordinates: f.geometry.coordinates }, properties: { class: f.properties.class, ramp: f.properties.ramp, b: f.properties.brunnel === 'bridge' ? Math.max(1, Math.min(3, f.properties.layer || 1)) : 0 } }));
      solve({ features, lat: Math.round(map.getCenter().lat * 10) / 10 });
    };
    const soon = () => { timer ||= setTimeout(run, 250); };
    map.on('sourcedata', (e) => { if (e.sourceId === 'osm' && e.tile) soon(); });
    map.on('move', () => {
      const c = map.getCenter(), now = `${Math.min(14, Math.floor(map.getZoom()))},${Math.round(c.lng * 200)},${Math.round(c.lat * 200)}`;
      if (now !== area) { area = now; soon(); }
    });
    map.on('idle', soon);
    soon();
  }

  WL.fades = { attach, EMPTY, MINZOOM };
})();
