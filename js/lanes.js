/* Lane markings from real OpenStreetMap lane counts, fetched around the car through the Overpass API.
   A road without a recorded lane count only gets its centre line, never an invented number of lanes. */
(() => {
  const API = 'https://overpass-api.de/api/interpreter';
  const MINZOOM = 15.5, REACH = 1100, RENEW = 550; // metres
  const KEY = { motorway: 'motorway', trunk: 'major', primary: 'major', secondary: 'mid', tertiary: 'mid' };
  const EMPTY = { type: 'FeatureCollection', features: [] };

  function build(ways) {
    const id = (p) => `${p.lon.toFixed(6)},${p.lat.toFixed(6)}`, degree = new Map();
    for (const w of ways) w.geometry.forEach((p, i) => { const k = id(p); degree.set(k, (degree.get(k) || 0) + (i && i < w.geometry.length - 1 ? 2 : 1)); });
    const out = [], clear = overlaps(ways);
    for (const w of ways) {
      const t = w.tags, link = /_link$/.test(t.highway), k = KEY[t.highway.replace('_link', '')];
      if (!k || t.tunnel === 'yes') continue;
      const oneway = /^(yes|-1|1|true)$/.test(t.oneway || '') || (k === 'motorway' && t.oneway !== 'no');
      const n = Math.min(8, Math.round(parseFloat(t.lanes)) || 0), marks = []; // [offset as a share of the road width, dashed, centre]
      if (oneway) {
        for (let i = 1; i < n; i++) marks.push([i / n - 0.5, 1, 0]);
        if (k === 'motorway') marks.push([-0.47, 0, 1], [0.47, 0, 0]);
      } else {
        const both = +t['lanes:both_ways'] || 0, back = +t['lanes:backward'] || Math.floor((n - both) / 2);
        if (n < 2) { if (n !== 1) marks.push([0, 0, 1]); }
        else for (let i = 1; i < n; i++) marks.push([i / n - 0.5, i === back || i === back + both ? 0 : 1, i === back || i === back + both ? 1 : 0]);
      }
      if (!marks.length) continue;
      const b = t.bridge && t.bridge !== 'no' ? Math.max(1, Math.min(3, +t.layer || 1)) : 0;
      for (const coordinates of parts(w.geometry, k === 'motorway' ? null : (p) => degree.get(id(p)) > 2)) {
        for (const [f, dash, mid] of marks) for (const run of clear(w, coordinates, f, Math.abs(f) > 0.46)) {
          out.push({ type: 'Feature', properties: { k: link ? `${k}-r` : k, f: +f.toFixed(3), dash, mid, b }, geometry: { type: 'LineString', coordinates: run } });
        }
      }
    }
    return { type: 'FeatureCollection', features: out };
  }
  /* Where two roads merge, their markings would cross. The bigger road keeps its lane lines, the other one drops its own
     until it is clear, and neither draws an edge line across the shared pavement. Works in metres on a flat local plane. */
  const WIDTH = { motorway: 12.4, major: 10.4, mid: 8.4 };
  function overlaps(ways) {
    const lat = ways[0]?.geometry[0].lat || 0, KX = 111320 * Math.cos(lat * Math.PI / 180), KY = 110574, CELL = 40, grid = new Map();
    const info = new Map(ways.map((w, i) => {
      const t = w.tags, link = /_link$/.test(t.highway), k = KEY[t.highway.replace('_link', '')], width = link ? 6.8 : WIDTH[k] || 8;
      return [w, { i, width, level: t.bridge && t.bridge !== 'no' ? +t.layer || 1 : 0, rank: width * 1000 + (parseFloat(t.lanes) || 0) * 10 - i / ways.length, p: w.geometry.map((q) => [q.lon * KX, q.lat * KY]) }];
    }));
    for (const x of info.values()) for (let j = 1; j < x.p.length; j++) {
      const [x1, y1] = x.p[j - 1], [x2, y2] = x.p[j], n = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 20) || 1;
      let prev = '';
      for (let m = 0; m <= n; m++) {
        const c = `${Math.floor((x1 + ((x2 - x1) * m) / n) / CELL)},${Math.floor((y1 + ((y2 - y1) * m) / n) / CELL)}`;
        if (c !== prev) { prev = c; if (!grid.has(c)) grid.set(c, []); grid.get(c).push([x, j]); }
      }
    }
    const hidden = (me, x, y, edge) => {
      const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
      for (let a = cx - 1; a <= cx + 1; a++) for (let b = cy - 1; b <= cy + 1; b++) for (const [o, j] of grid.get(`${a},${b}`) || []) {
        if (o === me || (!edge && o.rank < me.rank) || Math.abs(o.level - me.level) > 1) continue;
        const [x1, y1] = o.p[j - 1], dx = o.p[j][0] - x1, dy = o.p[j][1] - y1, t = ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1);
        if ((t <= 0 && j === 1) || (t >= 1 && j === o.p.length - 1)) continue; // beyond its end: the road simply continues
        const u = Math.max(0, Math.min(1, t));
        if (Math.hypot(x - x1 - u * dx, y - y1 - u * dy) < o.width / 2 + 0.6) return true;
      }
      return false;
    };
    /** The stretches of one marking that stay visible. */
    return (w, coordinates, f, edge) => {
      const me = info.get(w), runs = [], off = f * me.width;
      let run = [];
      const end = () => { if (run.length > 1) runs.push(run.map(([x, y]) => [x / KX, y / KY])); run = []; };
      for (let j = 1; j < coordinates.length; j++) {
        const x1 = coordinates[j - 1][0] * KX, y1 = coordinates[j - 1][1] * KY, dx = coordinates[j][0] * KX - x1, dy = coordinates[j][1] * KY - y1, d = Math.hypot(dx, dy), n = Math.ceil(d / 6) || 1;
        for (let m = j === 1 ? 0 : 1; m <= n; m++) {
          const x = x1 + (dx * m) / n, y = y1 + (dy * m) / n;
          if (hidden(me, x + (dy / (d || 1)) * off, y - (dx / (d || 1)) * off, edge)) end(); else run.push([x, y]);
        }
      }
      end();
      return runs;
    };
  }

  /** Markings stop short of a junction, as they do on the road. */
  function parts(geometry, junction) {
    const pts = geometry.map((p) => [p.lon, p.lat]);
    if (!junction) return [pts];
    const line = new WL.Line(pts), cuts = [0], out = [];
    geometry.forEach((p, i) => { if (junction(p) && i && i < pts.length - 1) cuts.push(line.cum[i]); });
    cuts.push(line.total);
    const open = [junction(geometry[0]), junction(geometry[geometry.length - 1])];
    for (let i = 1; i < cuts.length; i++) {
      const a = cuts[i - 1] + (i > 1 || open[0] ? 9 : 0), b = cuts[i] - (i < cuts.length - 1 || open[1] ? 9 : 0);
      if (b - a > 6) out.push(line.slice(a, b));
    }
    return out;
  }

  function attach(map) {
    let at = null, busy = false, wait = 0;
    async function check() {
      if (busy || Date.now() < wait || document.hidden || map.getZoom() < MINZOOM - 0.3 || !WL.settings.get('map.lanes')) return;
      const c = map.getCenter(), here = [c.lng, c.lat];
      if (at && WL.distance(at, here) < RENEW) return;
      // While driving, look a little ahead so the markings are there before the car is.
      const mid = WL.engine?.navigating ? WL.offset(here, 450, WL.engine.pos?.heading || 0) : here;
      const dLat = REACH / 111000, dLng = dLat / Math.cos(mid[1] * Math.PI / 180);
      const area = [mid[1] - dLat, mid[0] - dLng, mid[1] + dLat, mid[0] + dLng].map((v) => v.toFixed(4)).join(',');
      busy = true;
      try {
        const ctl = new AbortController(); setTimeout(() => ctl.abort(), 20000); // AbortSignal.timeout needs iOS 16
        const r = await fetch(API, { method: 'POST', signal: ctl.signal, body: new URLSearchParams({
          data: `[out:json][timeout:15];way[highway~"^(motorway|trunk|primary|secondary|tertiary)(_link)?$"](${area});out tags geom;` }) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const j = await r.json();
        map.getSource('lanes').setData(build(j.elements.filter((w) => w.geometry?.length > 1)));
        at = mid; wait = Date.now() + 8000;
      } catch { wait = Date.now() + 60000; } // markings are a nicety: keep the map as it is and try again later
      busy = false;
    }
    map.on('moveend', check);
    setInterval(check, 3000);
  }

  WL.lanes = { attach, build, EMPTY, MINZOOM };
})();
