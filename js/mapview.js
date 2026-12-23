/* Map, navigation camera, vehicle marker and route drawing.
   60 fps rules used here:
   - the camera and vehicle move in one requestAnimationFrame via jumpTo (no overlapping easings)
   - the route is uploaded once, cut in chunks; driven chunks are recoloured with feature-state on the GPU side
   - only the short driven part of the current chunk is re-sent, at ~8 Hz */
(() => {
  const S = WL.settings, CHUNK = 400;
  const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
  const empty = { type: 'FeatureCollection', features: [] };
  const feat = (geometry, properties = {}, id) => ({ type: 'Feature', geometry, properties, ...(id !== undefined && { id }) });
  const lineF = (coordinates, props, id) => feat({ type: 'LineString', coordinates }, props, id);

  let map, puck, puckBody, destMarker, originMarker, drawn = null, chunkNow = -1, doneAt = -1, lastPaint = {}, ready = false;
  const cam = { mode: 'free', view: '3d', lng: 0, lat: 0, zoom: 15, bearing: 0, pitch: 0, blend: 1, zoomAdd: 0, zoomT: 0, nav: false, pad: { top: 0, bottom: 0, left: 0, right: 0 }, held: false };
  const ev = new WL.Emitter();

  /* ---------- fonts on the map ---------- */
  function labelFont() {
    if (!S.get('map.hudLabels')) return { font: 'Noto Sans Regular', glyphs: GLYPHS };
    // Without a glyph server MapLibre draws labels from the page's own fonts.
    return { font: WL.typography.mapFont(), glyphs: undefined };
  }
  const styleOpts = () => ({ ...labelFont(), buildings: S.get('map.buildings'), poi: S.get('map.poi'), lanes: S.get('map.lanes'), bike: S.get('nav.mode') === 'bike' });

  /* ---------- sprites drawn at runtime ---------- */
  function sprite(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); draw(g);
    return g.getImageData(0, 0, w, h);
  }
  function addSprites() {
    // Turn arrowhead: swept back and rounded, in the colours of the route.
    const t = S.get('theme'), arrow = sprite(128, 128, (g) => {
      g.translate(64, 60); g.lineJoin = 'round'; g.lineCap = 'round';
      const p = new Path2D('M0-46C3-46 5.500-44.500 7-41.500L42 20C46 28 38 36 30 32.500L5 22.500Q0 20.500-5 22.500L-30 32.500C-38 36-46 28-42 20L-7-41.500C-5.500-44.500-3-46 0-46Z');
      g.lineWidth = 15; g.strokeStyle = t.casing; g.stroke(p); g.lineWidth = 3; g.fillStyle = g.strokeStyle = WL.onColor(t.route); g.fill(p); g.stroke(p);
    });
    if (map.hasImage('turn-arrow')) map.updateImage('turn-arrow', arrow); else map.addImage('turn-arrow', arrow, { pixelRatio: 2 });    if (!map.hasImage('dot')) {
      // Signed-distance circle so MapLibre can tint it per category.
      const n = 40, d = new Uint8ClampedArray(n * n * 4);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const dist = Math.hypot(x - 19.5, y - 19.5) - 9;
        d[(y * n + x) * 4 + 3] = WL.clamp(191 - dist * 16, 0, 255);
      }
      map.addImage('dot', new ImageData(d, n, n), { sdf: true, pixelRatio: 2 });
    }
  }

  /* ---------- layers owned by navigation ---------- */
  const routeWidth = (k, add = 0) => {
    const m = S.get('map.routeWidth') * k;
    return ['interpolate', ['exponential', 1.35], ['zoom'], 5, 3 * m + add * 0.5, 12, 5 * m + add, 15, 10 * m + add, 18, 24 * m + add * 1.5];
  };
  function navLayers() {
    const t = S.get('theme'), p = WL.mapStyle.PALETTES[S.get('map.style')], glow = S.get('map.glow');
    const done = WL.mix(t.route, p.minorCase, 0.72), round = { 'line-cap': 'round', 'line-join': 'round' };
    const st = (off, on) => ['case', ['boolean', ['feature-state', 'done'], false], on, off];
    return [
      { id: 'acc', type: 'fill', source: 'acc', paint: { 'fill-color': t.accent, 'fill-opacity': 0.12 } },
      { id: 'alt-case', type: 'line', source: 'alts', layout: round, paint: { 'line-color': WL.mix(t.casing, p.land, 0.35), 'line-width': routeWidth(0.85, 3) } },
      { id: 'alt-line', type: 'line', source: 'alts', layout: round, paint: { 'line-color': WL.mix(t.route, p.land, 0.55), 'line-width': routeWidth(0.85) } },
      { id: 'route-glow', type: 'line', source: 'route', layout: round, paint: { 'line-color': t.route, 'line-width': routeWidth(3.2), 'line-blur': routeWidth(2.4), 'line-opacity': st(0.65 * glow, 0) } },
      { id: 'route-case', type: 'line', source: 'route', layout: round, paint: { 'line-color': st(t.casing, done), 'line-width': routeWidth(1, 4) } },
      { id: 'route-line', type: 'line', source: 'route', layout: round, paint: { 'line-color': st(t.route, done), 'line-width': routeWidth(1) } },
      { id: 'traffic-case', type: 'line', source: 'traffic', layout: round, paint: { 'line-color': ['match', ['get', 'level'], 'heavy', '#6E0F0B', '#5E4300'], 'line-width': routeWidth(1, 4) } },
      { id: 'traffic-line', type: 'line', source: 'traffic', layout: round, paint: { 'line-color': ['match', ['get', 'level'], 'heavy', '#E3261B', yellow(t.route)], 'line-width': routeWidth(1) } },
      { id: 'done-line', type: 'line', source: 'done', layout: round, paint: { 'line-color': done, 'line-width': routeWidth(1, 4.5) } },
      { id: 'turn-case', type: 'line', source: 'turn', filter: ['==', ['geometry-type'], 'LineString'], minzoom: 13, layout: { 'line-cap': 'butt', 'line-join': 'round' }, paint: { 'line-color': t.casing, 'line-width': routeWidth(0.62, 3) } },
      { id: 'turn-line', type: 'line', source: 'turn', filter: ['==', ['geometry-type'], 'LineString'], minzoom: 13, layout: { 'line-cap': 'butt', 'line-join': 'round' }, paint: { 'line-color': WL.onColor(t.route), 'line-width': routeWidth(0.62) } },
      { id: 'turn-head', type: 'symbol', source: 'turn', filter: ['==', ['geometry-type'], 'Point'], minzoom: 13,
        layout: { 'icon-image': 'turn-arrow', 'icon-size': routeWidth(0.034), 'icon-rotate': ['get', 'h'], 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-allow-overlap': true }, paint: {} }
    ];
  }
  /** Traffic yellow, made paler when the route line itself is yellow or amber. */
  function yellow(route) {
    const y = '#FFC814', [a, b] = [WL.hexRgb(route), WL.hexRgb(y)];
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 90 ? '#FFF58A' : y;
  }
  function addNavLayers() {
    for (const id of ['acc', 'alts', 'route', 'traffic', 'done', 'turn']) map.addSource(id, { type: 'geojson', data: empty, ...(id === 'route' && { tolerance: 0.2 }) });
    for (const l of navLayers()) { map.addLayer(l, l.id === 'turn-head' ? undefined : 'water-name'); lastPaint[l.id] = l.paint; }
  }

  /** Repaint in place: only properties that actually changed are touched. */
  function restyle() {
    if (!ready) return;
    const id = S.get('map.style'), o = styleOpts();
    if ((map.getStyle().glyphs || undefined) !== o.glyphs) map.setGlyphs(o.glyphs ?? null);
    for (const l of [...WL.mapStyle.buildLayers(WL.mapStyle.PALETTES[id], o), ...navLayers()]) {
      const old = lastPaint[l.id] || {};
      for (const [k, v] of Object.entries(l.paint)) if (JSON.stringify(old[k]) !== JSON.stringify(v)) map.setPaintProperty(l.id, k, v);
      lastPaint[l.id] = l.paint;
      if (l.id === 'turn-head') map.setLayoutProperty(l.id, 'icon-size', l.layout['icon-size']);
      if (l.layout?.['text-font'] && String(map.getLayoutProperty(l.id, 'text-font')) !== o.font) map.setLayoutProperty(l.id, 'text-font', [o.font]);
      if (l.layout?.visibility) {
        const vis = l.layout.visibility;
        if ((map.getLayoutProperty(l.id, 'visibility') || 'visible') !== vis) map.setLayoutProperty(l.id, 'visibility', vis);
      }
    }
    map.setSky(WL.mapStyle.sky(id));
    addSprites();
  }

  /* ---------- vehicle ---------- */
  let puckUrl = '', puckToken = 0;
  async function stylePuck() {
    const p = S.get('puck'), el = puck.getElement(), tok = ++puckToken;
    el.style.setProperty('--puck', p.color);
    el.style.setProperty('--puck-size', `${78 * p.scale}px`);
    el.style.setProperty('--puck-rot', `${p.rotation}deg`);
    el.style.setProperty('--puck-shadow', p.shadow);
    el.style.setProperty('--halo', p.haloColor);
    el.style.setProperty('--halo-rgb', WL.hexRgb(p.haloColor).join(' '));
    el.style.setProperty('--halo-time', `${2.4 / p.haloSpeed}s`);
    el.classList.toggle('no-halo', !p.halo);
    const rec = p.id === 'custom' ? await S.assets.get(p.asset) : null;
    if (tok !== puckToken) return;
    const key = rec ? rec.id : p.id;
    if (puckBody.dataset.key === key) return;
    puckBody.dataset.key = key;
    if (puckUrl) { URL.revokeObjectURL(puckUrl); puckUrl = ''; }
    if (rec) {
      puckUrl = URL.createObjectURL(rec.blob); // <img> never runs scripts inside an uploaded SVG
      const img = new Image(); img.src = puckUrl; img.alt = '';
      puckBody.replaceChildren(img);
    } else puckBody.innerHTML = (WL.VEHICLES[p.id] || WL.VEHICLES.chevron).svg;
  }
  let puckShown = false;
  function setPuck(lng, lat, heading) {
    puck.setLngLat([lng, lat]).setRotation(heading);
    const k = WL.clamp(0.5 + (map.getZoom() - 11) / 8, 0.5, 1); // smaller when zoomed out, so it does not hide the route
    if (Math.abs(k - setPuck.k) > 0.01) { setPuck.k = k; puck.getElement().style.setProperty('--pz', k.toFixed(2)); }
    if (!puckShown) { puck.addTo(map); puckShown = true; }
  }

  setPuck.k = 0;

  function pinEl(cls, html) { const e = document.createElement('div'); e.className = cls; e.innerHTML = html; return e; }

  /* ---------- camera ---------- */
  function setMode(mode) {
    if (cam.mode === mode) return;
    const prev = cam.mode;
    cam.mode = mode; cam.zoomAdd = 0;
    if (mode === 'follow' && prev !== 'follow') {
      const c = map.getCenter();
      Object.assign(cam, { lng: c.lng, lat: c.lat, zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch(), blend: 0 });
      map.stop();
    }
    ev.emit('mode', cam);
  }
  function setView(v) {
    cam.view = v;
    if (cam.mode !== 'follow') {
      if (WL.engine.pos) setMode('follow');
      else map.easeTo({ pitch: v === '3d' ? 60 : 0, bearing: 0, duration: 700 });
    }
    ev.emit('mode', cam);
  }

  function follow(dt, pos, ctx) {
    if (cam.mode !== 'follow' || cam.held) return;
    const threeD = cam.view === '3d', H = map.getContainer().clientHeight, nav = ctx.nav;
    const inset = ctx.inset;
    // Vehicle sits low on the screen in 3D so most of the view is road ahead.
    const usable = H - inset.top - inset.bottom;
    const want = { left: inset.left, right: inset.right, bottom: inset.bottom, top: inset.top + (threeD && nav ? Math.max(0, usable - 2 * Math.max(usable * 0.29, inset.left ? 0 : 205)) : 0) }; // on a phone, clear of the speed and street name
    const kp = WL.damp(6, dt);
    for (const k in want) cam.pad[k] = WL.lerp(cam.pad[k], want[k], kp);

    if (cam.nav !== nav) { cam.nav = nav; cam.zoomAdd = 0; }
    let zoom = nav ? 17.1 : 16;
    if (nav && S.get('nav.autoZoom')) {
      zoom = 17.3 - WL.clamp((pos.speed - 7) / 26, 0, 1) * 2;
      if (ctx.toTurn < 220) zoom += 0.55 * (1 - ctx.toTurn / 220);
      if (!threeD) zoom -= 0.9;
      if (H < 520) zoom -= 0.35;
    }
    zoom = WL.clamp(zoom + cam.zoomAdd, 3, 20);
    const haste = Math.sqrt(ctx.mult || 1);
    cam.blend = Math.min(1, cam.blend + dt / 0.9);
    const e = cam.blend < 1 ? cam.blend * cam.blend * (3 - 2 * cam.blend) : 1;
    if (e < 1) {
      const far = WL.distance([cam.lng, cam.lat], [pos.lng, pos.lat]) > 30000;
      const t = far ? 1 : WL.damp(3 + e * 14, dt);
      cam.lng = WL.lerp(cam.lng, pos.lng, t); cam.lat = WL.lerp(cam.lat, pos.lat, t);
    } else { cam.lng = pos.lng; cam.lat = pos.lat; }
    const kr = WL.damp(3.2 * haste, dt), kz = WL.damp(performance.now() - cam.zoomT < 900 ? 14 : 1.6 * haste, dt), kt = WL.damp(3.4, dt);
    cam.bearing = WL.norm360(cam.bearing + WL.angleDiff(cam.bearing, threeD ? pos.heading : 0) * kr);
    cam.zoom += (zoom - cam.zoom) * kz;
    cam.pitch += ((threeD ? 60 : 0) - cam.pitch) * kt;
    map.jumpTo({ center: [cam.lng, cam.lat], zoom: cam.zoom, bearing: cam.bearing, pitch: cam.pitch, padding: cam.pad });
  }

  function overview(route, s, inset) {
    setMode('overview');
    const pad = { top: inset.top + 50, bottom: inset.bottom + 40, left: inset.left + 40, right: inset.right + 84 }; // clear of the button rail
    const c = map.getContainer();
    if (pad.top + pad.bottom > c.clientHeight - 60) { pad.top = Math.min(pad.top, c.clientHeight * 0.3); pad.bottom = c.clientHeight * 0.3; }
    // Fit in Mercator space directly: cameraForBounds would add the follow camera's padding a second time.
    const [a, b] = route.line.bounds(s).map((p) => maplibregl.MercatorCoordinate.fromLngLat(p));
    const zx = (c.clientWidth - pad.left - pad.right) / Math.max(1e-9, b.x - a.x), zy = (c.clientHeight - pad.top - pad.bottom) / Math.max(1e-9, a.y - b.y);
    const zoom = WL.clamp(Math.log2(Math.min(zx, zy) / 512), 1, 16.5), px = 512 * 2 ** zoom;
    const center = new maplibregl.MercatorCoordinate((a.x + b.x) / 2 + (pad.right - pad.left) / 2 / px, (a.y + b.y) / 2 + (pad.bottom - pad.top) / 2 / px).toLngLat();
    map.easeTo({ center, zoom, bearing: 0, pitch: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 900 });
    cam.pad = { top: 0, bottom: 0, left: 0, right: 0 };
  }

  /* ---------- route drawing ---------- */
  function drawRoutes(routes, sel) {
    if (!ready) return;
    const r = routes?.[sel] || null;
    drawn = r; chunkNow = -1; doneAt = -1; drawTurn.route = null;
    map.getSource('alts').setData({ type: 'FeatureCollection', features: (routes || []).flatMap((a, i) => (i === sel ? [] : [lineF(a.line.pts, { i })])) });
    map.removeFeatureState({ source: 'route' });
    map.getSource('done').setData(empty); map.getSource('turn').setData(empty); drawTraffic(0);
    if (!r) { map.getSource('route').setData(empty); return; }
    const size = Math.max(CHUNK, r.line.total / 600), f = [];
    r.chunk = size;
    for (let i = 0; i * size < r.line.total; i++) f.push(lineF(WL.roundCorners(r.line.slice(i * size, (i + 1) * size), 11), {}, i));
    map.getSource('route').setData({ type: 'FeatureCollection', features: f });
  }
  /** Slow and heavy stretches still ahead, laid over the route line. */
  let jamKey = '';
  function drawTraffic(s) {
    if (!ready) return;
    const jams = (drawn?.jams || []).filter((j) => j.s1 > s + 2);
    jamKey = jams.length;
    map.getSource('traffic').setData(jams.length ? { type: 'FeatureCollection', features: jams.map((j) => lineF(WL.roundCorners(drawn.line.slice(Math.max(j.s0, s), j.s1), 11), { level: j.level })) } : empty);
  }
  function drawProgress(s, step) {
    if (!drawn || !ready) return;
    const c = Math.floor(s / drawn.chunk);
    if (c !== chunkNow) {
      for (let i = 0; i < c; i++) if (i >= chunkNow || chunkNow < 0) map.setFeatureState({ source: 'route', id: i }, { done: true });
      for (let i = c; i <= chunkNow; i++) map.setFeatureState({ source: 'route', id: i }, { done: false });
      chunkNow = c;
    }
    if (Math.abs(s - doneAt) > 0.5) {
      if (jamKey && drawn.jams.some((j) => j.s0 < s && j.s1 > doneAt)) drawTraffic(s);
      doneAt = s; map.getSource('done').setData(lineF(WL.roundCorners(drawn.line.slice(c * drawn.chunk, s), 11), {})); }
    drawTurn(step);
  }
  let turnFor = null;
  function drawTurn(step) {
    const key = step && step.type !== 'arrive' ? step : null;
    if (turnFor === key && drawn === drawTurn.route) return;
    turnFor = key; drawTurn.route = drawn;
    if (!key) { map.getSource('turn').setData(empty); return; }
    const pts = WL.roundCorners(drawn.line.slice(key.s - 36, key.s + 27), 11), n = pts.length - 1;
    let i = n - 1;
    while (i > 0 && WL.distance(pts[i], pts[n]) < 4) i--; // a steady direction, not the last tiny segment
    map.getSource('turn').setData({ type: 'FeatureCollection', features: [lineF(pts, {}), feat({ type: 'Point', coordinates: pts[n] }, { h: WL.bearing(pts[i], pts[n]) })] });
  }
  function setPlaces(origin, dest) {
    if (dest) destMarker.setLngLat([dest.lng, dest.lat]).addTo(map); else destMarker.remove();
    if (origin) originMarker.setLngLat([origin.lng, origin.lat]).addTo(map); else originMarker.remove();
  }
  function setAccuracy(p) {
    if (!ready) return;
    const show = p && p.acc > 12 && p.acc < 2000;
    map.getSource('acc').setData(show ? feat({ type: 'Polygon', coordinates: [Array.from({ length: 49 }, (_, i) => WL.offset([p.lng, p.lat], p.acc, i * 7.5))] }) : empty);
  }

  /* ---------- setup ---------- */
  async function init(start) {
    await WL.typography.ready();
    await document.fonts.load('800 20px Overpass', '0123456789 EXITNRSA').catch(() => {}); // route signs are drawn with it
    map = new maplibregl.Map({
      container: 'map', style: WL.mapStyle.buildStyle(S.get('map.style'), styleOpts()),
      center: start.center, zoom: start.zoom, maxPitch: 70, attributionControl: false,
      fadeDuration: 120, pixelRatio: Math.min(window.devicePixelRatio || 1, WL.lite ? 1.5 : 2), maxTileCacheZoomLevels: WL.lite ? 2 : 4
    });
    WL.map = map;
    WL.signs.attach(map);
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
    map.touchZoomRotate.enableRotation();
    map.keyboard.enable();

    const el = pinEl('puck', '<span class="halo"></span><span class="halo h2"></span><span class="puck-body"></span>');
    puckBody = WL.$('.puck-body', el);
    puck = new maplibregl.Marker({ element: el, rotationAlignment: 'map', pitchAlignment: 'map', subpixelPositioning: true });
    destMarker = new maplibregl.Marker({ element: pinEl('pin dest', '<svg viewBox="0 0 40 52"><path d="M20 50.500C20 50.500 37 32 37 18.500a17 17 0 1 0-34 0C3 32 20 50.500 20 50.500z" class="b"/><path d="M13 27V10.500M13 11.500h14l-3.500 4.500 3.500 4.500H13" class="f"/></svg>'), anchor: 'bottom' });
    originMarker = new maplibregl.Marker({ element: pinEl('pin origin', '') });
    await stylePuck();

    /* Gestures. jumpTo would cancel a drag in progress, so the camera is held while a finger is down. */
    const canvas = map.getCanvasContainer();
    canvas.addEventListener('pointerdown', () => { cam.held = true; });
    const release = () => { cam.held = false; };
    window.addEventListener('pointerup', release); window.addEventListener('pointercancel', release);
    const free = (e) => { if (e.originalEvent) setMode('free'); };
    map.on('dragstart', free); map.on('rotatestart', free); map.on('pitchstart', free);
    /* Zooming while following keeps the vehicle in place: the gesture changes the camera's own zoom instead of the map's,
       which would zoom around the pointer and push the vehicle off centre. */
    canvas.addEventListener('wheel', (e) => {
      if (cam.mode === 'overview') setMode('free');
      if (cam.mode !== 'follow') return;
      e.preventDefault(); e.stopImmediatePropagation();
      nudgeZoom(-e.deltaY * (e.deltaMode ? 0.05 : 0.0025));
    }, { passive: false, capture: true });
    let pinch = 0;
    const spread = (e) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    canvas.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 2) return;
      if (cam.mode !== 'follow') { setMode('free'); return; }
      pinch = spread(e); cam.held = false; e.stopImmediatePropagation();
    }, { passive: true, capture: true });
    canvas.addEventListener('touchmove', (e) => {
      if (!pinch || e.touches.length < 2) return;
      const d = spread(e);
      nudgeZoom(Math.log2(d / pinch)); pinch = d;
      e.preventDefault(); e.stopImmediatePropagation();
    }, { passive: false, capture: true });
    canvas.addEventListener('touchend', (e) => { if (e.touches.length < 2) pinch = 0; }, { passive: true, capture: true });
    map.on('click', (e) => {
      const alt = map.getLayer('alt-line') && map.queryRenderedFeatures([[e.point.x - 6, e.point.y - 6], [e.point.x + 6, e.point.y + 6]], { layers: ['alt-line'] })[0];
      if (alt) ev.emit('alt', alt.properties.i); else ev.emit('pick', [e.lngLat.lng, e.lngLat.lat]);
    });
    map.on('error', (e) => {
      const msg = String(e.error?.message || '');
      if (/fetch|network|load/i.test(msg) && !init.warned) { init.warned = true; WL.toast('Some map tiles could not load. Check the connection.', 'bad'); }
    });
    map.on('render', () => { if (map.getBearing() !== init.b) { init.b = map.getBearing(); ev.emit('bearing', init.b); } });
    map.once('style.load', () => {
      for (const l of map.getStyle().layers) lastPaint[l.id] = l.paint || {};
      addSprites(); addNavLayers(); ready = true; restyle(); WL.fades.attach(map); WL.lanes.attach(map); WL.roadsigns.attach(map); ev.emit('ready');
    });
    new ResizeObserver(() => map.resize()).observe(map.getContainer());
  }

  function nudgeZoom(d) { cam.zoomAdd = WL.clamp(cam.zoomAdd + d, -12, 4); cam.zoomT = performance.now(); }
  function zoomBy(d) {
    if (cam.mode === 'follow') { nudgeZoom(d); return; }
    setMode('free'); map.easeTo({ zoom: map.getZoom() + d, duration: 250 });
  }

  WL.view = { init, cam, on: (e, f) => ev.on(e, f), restyle, stylePuck, setPuck, setMode, setView, follow, overview, drawRoutes, drawProgress, drawTraffic,
    setPlaces, setAccuracy, zoomBy, flyTo: (p, zoom = 15) => { setMode('free'); map.flyTo({ center: p, zoom, pitch: 0, bearing: 0, duration: 1200 }); },
    hidePuck() { if (puckShown) { puck.remove(); puckShown = false; } }, get ready() { return ready; } };
})();
