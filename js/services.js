/* Online services: OSRM routing, Photon/Nominatim search, Valhalla posted speed limits.
   All are open, key-free community servers; each has a fallback or fails softly. */
(() => {
  const OSRM = ['https://router.project-osrm.org/route/v1/driving/', 'https://routing.openstreetmap.de/routed-car/route/v1/driving/'];
  const BIKE = ['https://routing.openstreetmap.de/routed-bike/route/v1/driving/'];
  const PHOTON = 'https://photon.komoot.io', NOMINATIM = 'https://nominatim.openstreetmap.org', VALHALLA = 'https://valhalla1.openstreetmap.de';

  async function getJson(url, opts = {}, ms = 12000) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
    opts.signal?.addEventListener('abort', () => ctl.abort(), { once: true });
    try {
      const r = await fetch(url, { ...opts, signal: ctl.signal });
      const j = await r.json().catch(() => null);
      if (!r.ok) throw Object.assign(new Error(j?.message || `HTTP ${r.status}`), { code: j?.code });
      return j;
    } finally { clearTimeout(t); }
  }

  /* ---------- routing ---------- */
  const roadName = (s) => s.name || s.ref || '';
  /* Junctions where the driver simply carries on: they update the road name but are not announced. */
  const isPassive = (m) => m.type === 'notification' || /^exit (roundabout|rotary)$/.test(m.type)
    || ((m.type === 'new name' || m.type === 'continue') && /^(straight|slight left|slight right)$/.test(m.modifier || 'straight'));

  function parseRoute(r) {
    const line = new WL.Line(WL.decodePolyline(r.geometry));
    const scale = r.distance ? line.total / r.distance : 1;
    const steps = [], roads = [];
    let s = 0;
    const raw = r.legs.flatMap((l) => l.steps), stops = new Set(r.legs.slice(0, -1).map((l) => l.steps[l.steps.length - 1]));
    raw.forEach((st, i) => {
      const m = st.maneuver, name = roadName(st);
      roads.push({ s, name });
      if (m.type !== 'depart' && !isPassive(m)) {
        const round = /roundabout|rotary/.test(m.type), exit = round ? raw[i + 1] : null;
        const out = exit && /^exit/.test(exit.maneuver.type) ? exit : st;
        steps.push({
          s, type: stops.has(st) ? 'stop' : m.type, modifier: m.modifier, name: roadName(out) || name, ref: st.ref || '', exit: m.exit, exits: st.exits || '',
          dest: st.destinations || '', toward: toward(st.destinations), side: st.driving_side,
          before: m.bearing_before, after: m.bearing_after,
          exitAngle: round ? WL.angleDiff(m.bearing_before, out.maneuver.bearing_after) : undefined,
          loc: m.location, lanes: st.intersections[0]?.lanes || null
        });
      }
      s += st.distance * scale;
    });
    // Lane data can also sit on the last junction before a ramp or fork.
    const ann = r.legs.flatMap((l) => l.annotation?.speed || []);
    const n = line.pts.length - 1, speeds = new Float32Array(n), avg = r.distance / Math.max(1, r.duration);
    for (let i = 0; i < n; i++) speeds[i] = ann[i] > 0.5 ? ann[i] : avg;
    // Cumulative time from segment speeds, scaled to the router's total (which includes turn delays).
    const time = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) time[i + 1] = time[i] + (line.cum[i + 1] - line.cum[i]) / speeds[i];
    const k = time[n] ? r.duration / time[n] : 1;
    for (let i = 0; i <= n; i++) time[i] *= k;
    return { line, steps, roads, speeds, time, dist: line.total, dur: r.duration, limits: null,
      depart: raw[0] ? { name: roadName(raw[0]), bearing: raw[0].maneuver.bearing_after } : null,
      via: longestRoad(raw) };
  }
  /** "US 101 North, US 101: San Francisco" → "US 101 North · San Francisco" */
  function toward(d) {
    const [refs, places] = WL.signs.splitDest(d), r = WL.signs.find(refs)[0];
    return [r ? `${r.network.slice(3) || 'SR'} ${r.ref}${r.dir ? ` ${r.dir}` : ''}` : refs.split(',')[0], places.split(',')[0]].filter(Boolean).join(' · ');
  }
  function longestRoad(raw) {
    const len = {};
    for (const s of raw) { const n = s.ref || s.name; if (n) len[n] = (len[n] || 0) + s.distance; }
    return Object.entries(len).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
  }

  /** points: [[lng,lat],…]. bearing (optional) stops the router from starting with a U-turn. */
  async function route(points, { alternatives = false, bearing = null, mode = 'car', avoid = 'none' } = {}) {
    const coords = points.map((p) => p.map((v) => v.toFixed(6)).join(',')).join(';');
    const exclude = mode === 'car' ? ({ tolls: 'toll', highways: 'motorway' }[avoid] || '') : '';
    const heads = bearing == null ? [''] : [`&bearings=${Math.round(WL.norm360(bearing)) % 360},50${';'.repeat(points.length - 1)}`, ''];
    const attempt = async (exc) => {
      const base = `?overview=full&geometries=polyline6&steps=true&annotations=speed&alternatives=${alternatives ? 3 : false}${exc ? `&exclude=${exc}` : ''}`;
      let err;
      for (const b of heads) for (const host of mode === 'bike' ? BIKE : OSRM) {
        try {
          const j = await getJson(host + coords + base + b);
          const out = j.routes.map(parseRoute).filter((r) => r.line.pts.length > 1);
          for (const r of out) r.mode = mode;
          if (out.length) return out;
        } catch (e) {
          err = e;
          if (e.code === 'NoRoute' || e.code === 'NoSegment') break; // the other host would agree
        }
      }
      throw err || new Error('empty');
    };
    try {
      return await attempt(exclude);
    } catch (err) {
      // If avoiding tolls or highways leaves no route, fall back to a normal one and let the caller say so.
      if (exclude) { try { const out = await attempt(''); out.avoidFailed = avoid; return out; } catch { /* report the first problem below */ } }
      if (err?.code === 'NoRoute') throw new Error(mode === 'bike' ? 'No bike route connects these two places.' : 'No road connects these two places.');
      if (err?.code === 'NoSegment') throw new Error('There is no road near that point.');
      throw new Error(navigator.onLine === false ? 'You are offline. Routing needs a connection.' : 'The routing service did not answer. Try again in a moment.');
    }
  }

  /* ---------- speed limits ---------- */
  const TYPICAL = { // used only for the "EST" sign where OpenStreetMap has no posted limit [mph→km/h, km/h]
    motorway: [105, 120], trunk: [89, 90], primary: [56, 50], secondary: [56, 50], tertiary: [48, 50], unclassified: [40, 50], residential: [40, 50], service_other: [24, 20]
  };
  const typical = (cls) => TYPICAL[cls]?.[WL.settings.units() === 'mph' ? 0 : 1] || 0;

  /** Map-match the route and return [{s, kmh, cls}] breakpoints ordered along it. */
  async function speedLimits(line) {
    const CHUNK = 80000, out = [];
    for (let s0 = 0; s0 < line.total; s0 += CHUNK) {
      const pts = line.slice(s0, Math.min(line.total, s0 + CHUNK));
      const j = await getJson(`${VALHALLA}/trace_attributes`, { method: 'POST', body: JSON.stringify({
        shape: pts.map(([lon, lat]) => ({ lat: +lat.toFixed(6), lon: +lon.toFixed(6) })), costing: 'auto', shape_match: 'map_snap',
        filters: { action: 'include', attributes: ['edge.speed_limit', 'edge.begin_shape_index', 'edge.road_class', 'shape'] }
      }) }, 20000);
      const shape = WL.decodePolyline(j.shape);
      let s = s0;
      for (const e of j.edges || []) {
        const hit = line.snap(shape[e.begin_shape_index], Math.max(s0, s - 30), s + 3000);
        if (hit.d > 40) continue;
        s = Math.max(s, hit.s);
        const kmh = typeof e.speed_limit === 'number' && e.speed_limit < 200 ? e.speed_limit : 0, last = out[out.length - 1];
        if (!last || last.kmh !== kmh || last.cls !== e.road_class) out.push({ s, kmh, cls: e.road_class });
      }
    }
    return out;
  }
  /** Limit and road name for a single point, used when driving without a route. */
  async function roadAt(p) {
    const j = await getJson(`${VALHALLA}/locate`, { method: 'POST', body: JSON.stringify({ locations: [{ lat: p[1], lon: p[0] }], costing: 'auto', verbose: true }) }, 8000);
    const e = j?.[0]?.edges?.[0];
    if (!e || e.distance > 40) return null;
    return { kmh: e.edge_info?.speed_limit < 200 ? e.edge_info.speed_limit || 0 : 0, cls: e.edge?.classification?.classification, name: e.edge_info?.names?.[0] || '' };
  }

  /* ---------- search ---------- */
  function photonPlace(f) {
    const p = f.properties, [lng, lat] = f.geometry.coordinates;
    const street = [p.housenumber, p.street].filter(Boolean).join(' ');
    const name = p.name || street || p.locality || p.city || 'Dropped pin';
    const sub = [p.name ? street : '', p.locality && !p.city ? p.locality : '', p.city, p.state, p.country].filter((x) => x && x !== name);
    return { lng, lat, name, sub: [...new Set(sub)].slice(0, 3).join(', '), kind: p.osm_value };
  }
  const uniq = (list) => list.filter((a, i) => !list.slice(0, i).some((b) => b.name === a.name && WL.distance([a.lng, a.lat], [b.lng, b.lat]) < 150));

  async function search(q, near, signal) {
    const bias = near ? `&lat=${near[1].toFixed(3)}&lon=${near[0].toFixed(3)}&zoom=11` : '';
    const j = await getJson(`${PHOTON}/api?q=${encodeURIComponent(q)}&limit=8&lang=en${bias}`, { signal });
    return uniq(j.features.map(photonPlace));
  }
  /** Full search, run on Enter only: Nominatim's usage policy does not allow autocomplete. */
  async function searchFull(q, near) {
    try { const r = await search(q, near); if (r.length) return r; } catch { /* fall through to Nominatim */ }
    const j = await getJson(`${NOMINATIM}/search?format=jsonv2&limit=8&q=${encodeURIComponent(q)}`);
    return j.map((x) => ({ lng: +x.lon, lat: +x.lat, name: x.name || x.display_name.split(',')[0], sub: x.display_name.split(',').slice(1, 4).join(',').trim(), kind: x.type }));
  }
  const NEARBY = { fuel: 'amenity:fuel', charge: 'amenity:charging_station', food: 'amenity:restaurant', coffee: 'amenity:cafe', parking: 'amenity:parking' };
  async function nearby(kind, p) {
    const j = await getJson(`${PHOTON}/reverse?lat=${p[1].toFixed(5)}&lon=${p[0].toFixed(5)}&osm_tag=${NEARBY[kind]}&radius=15&limit=15&lang=en`);
    return uniq(j.features.map(photonPlace)).sort((a, b) => WL.distance(p, [a.lng, a.lat]) - WL.distance(p, [b.lng, b.lat])).slice(0, 8);
  }
  async function reverse(p) {
    try {
      const j = await getJson(`${PHOTON}/reverse?lat=${p[1].toFixed(6)}&lon=${p[0].toFixed(6)}&limit=1&lang=en`, {}, 6000);
      if (j.features[0]) return { ...photonPlace(j.features[0]), lng: p[0], lat: p[1] };
    } catch { /* use coordinates */ }
    return { lng: p[0], lat: p[1], name: 'Dropped pin', sub: `${p[1].toFixed(5)}, ${p[0].toFixed(5)}` };
  }

  /** State and country at a point, for "Welcome to…" border announcements. */
  async function region(p) {
    const j = await getJson(`${PHOTON}/reverse?lat=${p[1].toFixed(4)}&lon=${p[0].toFixed(4)}&limit=1&lang=en`, {}, 7000);
    const q = j.features?.[0]?.properties || {};
    return { state: q.state || '', country: q.country || '' };
  }

  /* ---------- wording ---------- */
  const ORD = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th'];
  function verb(st) {
    const m = st.modifier || 'straight', side = /left/.test(m) ? 'left' : 'right';
    switch (st.type) {
      case 'arrive': return /left|right/.test(m) ? `Destination on the ${side}` : 'Arrive at destination';
      case 'stop': return 'Your stop';
      case 'roundabout': case 'rotary': return st.exit ? `Take the ${ORD[st.exit] || `${st.exit}th`} exit` : 'Enter the roundabout';
      case 'fork': return m === 'straight' ? 'Keep straight' : `Keep ${side}`;
      case 'merge': return m === 'straight' ? 'Merge' : `Merge ${side}`;
      case 'on ramp': return m === 'straight' ? 'Take the ramp' : `Take the ramp on the ${side}`;
      case 'off ramp': return st.exits ? `Take exit ${st.exits.split(';')[0]}` : m === 'straight' ? 'Take the exit' : `Take the exit on the ${side}`;
      default:
        if (m === 'uturn') return 'Make a U-turn';
        if (m === 'straight') return 'Continue straight';
        if (/slight/.test(m)) return `Bear ${side}`;
        return /sharp/.test(m) ? `Sharp ${side}` : `Turn ${side}`;
    }
  }
  const roadLabel = (st) => (/^(arrive|stop)$/.test(st.type) ? '' : st.name || (st.toward ? `Toward ${st.toward}` : ''));
  /** Write road names the way a person says them, so the voice does not spell out "I 80" or "St". */
  const aloud = (t) => t.replace(/\bI[ -](\d+)/g, 'Interstate $1').replace(/\bUS[ -](\d+)/g, 'U.S. $1').replace(/\b[A-Z]{2}[ -](\d+[A-Z]?)\b/g, 'Route $1')
    .replace(/\bSt\b(?=$|[.,])/g, 'Street').replace(/\bAve\b/g, 'Avenue').replace(/\bRd\b/g, 'Road').replace(/\bBlvd\b/g, 'Boulevard').replace(/\bHwy\b/g, 'Highway').replace(/\bPkwy\b/g, 'Parkway').replace(/\b(North|South|East|West)$/, (m) => m.toLowerCase());
  function spoken(st) {
    if (st.type === 'stop') return 'you will reach your stop';    const v = verb(st).replace(/^Destination on/, 'Your destination is on').replace(/^Arrive at destination/, 'You will arrive at your destination');
    const text = v[0].toLowerCase() + v.slice(1);
    if (st.type === 'arrive') return text;
    if (st.name) return `${text} onto ${aloud(st.name)}`;
    return st.toward ? `${text} toward ${aloud(st.toward.split(' · ')[0])}` : text;
  }
  const COMPASS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
  const compass = (b) => COMPASS[Math.round(WL.norm360(b) / 45) % 8];

  WL.services = { route, speedLimits, roadAt, typical, search, searchFull, nearby, reverse, region, verb, roadLabel, spoken, aloud, compass };
})();
