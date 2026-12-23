/* Five hand-tuned vector cartography palettes over OpenFreeMap (OpenMapTiles schema).
   Every palette yields the same layer ids, so a theme change only repaints: no reload, no flash. */
(() => {
  const PALETTES = {
    daylight: {
      land: '#EDF0F1', urban: '#E6EAEC', civic: '#E2E5EC', park: '#C4E3BE', wood: '#B3D8AF', sand: '#F1E8C9', ice: '#FAFDFF',
      water: '#9CCDEB', waterLine: '#86BFE2', building: '#D6DCDF', buildingLine: '#C3CBCF', apron: '#D9DEE3',
      minor: '#FFFFFF', minorCase: '#CBD2D6', mid: '#FFFFFF', midCase: '#B7C0C5', major: '#FFE28A', majorCase: '#D9A93A', motorway: '#FFC247', motorwayCase: '#C2811B',
      path: '#B79E86', rail: '#A2ABB1', border: '#8B7FA3',
      text: '#2C363B', halo: '#FFFFFF', road: '#3C474D', waterText: '#2F6E97', poi: '#5B6A72',
      dots: { food: '#D96A1D', shop: '#3F78C9', fuel: '#6B3FC4', health: '#CF3040', transit: '#1C7FA6', other: '#64757E' },
      shield: ['#FFFFFF', '#2C363B'], sky: '#A9D2EE', horizon: '#E9F2F7'
    },
    midnight: {
      land: '#000000', urban: '#040505', civic: '#07090A', park: '#04100A', wood: '#040D08', sand: '#0C0B07', ice: '#0B0E10',
      water: '#07131B', waterLine: '#0C202C', building: '#0D1012', buildingLine: '#1A1F22', apron: '#0C0F11',
      minor: '#1B2023', minorCase: '#000000', mid: '#262C30', midCase: '#000000', major: '#333B40', majorCase: '#000000', motorway: '#454F55', motorwayCase: '#000000',
      path: '#23201C', rail: '#24292C', border: '#3A3346',
      text: '#97A3A9', halo: '#000000', road: '#8C989E', waterText: '#3F6C84', poi: '#6D787E',
      dots: { food: '#80512B', shop: '#38577E', fuel: '#5C4692', health: '#84333C', transit: '#2C6175', other: '#48535A' },
      shield: ['#14181A', '#97A3A9'], sky: '#000000', horizon: '#0A1114'
    },
    atlas: {
      land: '#F4EAD0', urban: '#EBDDBB', civic: '#EADBC0', park: '#D3D9A9', wood: '#C1CE98', sand: '#EFDFAE', ice: '#F9F6EC',
      water: '#A9C9C4', waterLine: '#7FA9A5', building: '#DDCAA3', buildingLine: '#C4AD81', apron: '#DED2B8',
      minor: '#FFFAEC', minorCase: '#BFA97F', mid: '#FBDD84', midCase: '#A17C3B', major: '#E9A253', majorCase: '#8B5223', motorway: '#C8462F', motorwayCase: '#6F1E12',
      path: '#A98C63', rail: '#5E4D3A', border: '#9A5B78',
      text: '#33261A', halo: '#F8F0DC', road: '#4B3825', waterText: '#33656B', poi: '#6F5638',
      dots: { food: '#A6522A', shop: '#41696F', fuel: '#6E3B57', health: '#9C2B24', transit: '#355D7A', other: '#806743' },
      shield: ['#FFFAEC', '#8E2F1F'], sky: '#C9DAD2', horizon: '#F6EED9'
    },
    night: {
      land: '#020803', urban: '#030B05', civic: '#041007', park: '#04140A', wood: '#041209', sand: '#0A0F04', ice: '#0A170C',
      water: '#000301', waterLine: '#0F3A17', building: '#07180B', buildingLine: '#14491F', apron: '#07160A',
      minor: '#124019', minorCase: '#020803', mid: '#1B5C26', midCase: '#020803', major: '#288237', majorCase: '#031006', motorway: '#3DB04C', motorwayCase: '#031006',
      path: '#10351A', rail: '#1C4A24', border: '#5E4710',
      text: '#6FD166', halo: '#020803', road: '#62BF5B', waterText: '#2F7F3A', poi: '#3F8F45',
      dots: { food: '#3F8F45', shop: '#3F8F45', fuel: '#B8801A', health: '#B8801A', transit: '#3F8F45', other: '#2C6B33' },
      shield: ['#062A0D', '#86F07A'], sky: '#010401', horizon: '#0A2A10'
    },
    y2k: {
      land: '#2A323D', urban: '#2F3844', civic: '#343D4C', park: '#2C4A40', wood: '#294439', sand: '#4A463B', ice: '#4A5564',
      water: '#17324F', waterLine: '#214668', building: '#3A4553', buildingLine: '#4A586A', apron: '#384250',
      minor: '#55616F', minorCase: '#1F262F', mid: '#6C7A8A', midCase: '#1F262F', major: '#8E9DAE', majorCase: '#1B222A', motorway: '#E0A33A', motorwayCase: '#5C3D0C',
      path: '#4D5560', rail: '#465261', border: '#8078A8',
      text: '#E8EEF5', halo: '#1C232C', road: '#F0F4F8', waterText: '#7DB4E3', poi: '#AEBBCB',
      dots: { food: '#F08A3C', shop: '#4FA3F0', fuel: '#A77BEE', health: '#EE5B66', transit: '#45BFD6', other: '#8B99A9' },
      shield: ['#1F5FA8', '#FFFFFF'], sky: '#3E5C7E', horizon: '#5A6B7E'
    }
  };

  const W = (...stops) => ['interpolate', ['exponential', 1.45], ['zoom'], ...stops];
  const cls = (...c) => ['match', ['get', 'class'], c, true, false];
  const NAME = ['coalesce', ['get', 'name:latin'], ['get', 'name']];
  const surface = ['all', ['==', ['geometry-type'], 'LineString'], ['!=', ['get', 'brunnel'], 'tunnel']];
  const tunnel = ['all', ['==', ['geometry-type'], 'LineString'], ['==', ['get', 'brunnel'], 'tunnel']];

  const isRamp = ['==', ['get', 'ramp'], 1], notRamp = ['!=', ['get', 'ramp'], 1];
  /* id, filter, width stops, casing width added, minzoom, palette key. Ramps are one lane, so they are narrower than their highway. */
  const ROADS = [
    ['service', cls('service', 'track'), [13, 0.4, 16, 3, 20, 14], 1.4, 13.5, 'minor'],
    ['minor', cls('minor', 'busway', 'raceway'), [11.5, 0.4, 14, 3, 17, 11, 20, 44], 1.8, 11.5, 'minor'],
    ['mid', ['all', cls('secondary', 'tertiary'), notRamp], [8, 0.5, 12, 2.2, 14, 5.5, 17, 16, 20, 60], 2, 8, 'mid'],
    ['major', ['all', cls('primary', 'trunk'), notRamp], [5, 0.5, 10, 2, 13, 5.5, 17, 20, 20, 72], 2.4, 5, 'major'],
    ['mid-r', ['all', cls('secondary', 'tertiary'), isRamp], [12, 1.2, 14, 3.4, 17, 10, 20, 38], 2, 11, 'mid'],
    ['major-r', ['all', cls('primary', 'trunk'), isRamp], [10, 1, 13, 3, 17, 11.5, 20, 42], 2.2, 10, 'major'],
    ['motorway-r', ['all', cls('motorway'), isRamp], [9, 1, 13, 3.6, 17, 13, 20, 46], 2.4, 9, 'motorway'],
    ['motorway', ['all', cls('motorway'), notRamp], [4, 0.6, 9, 2.4, 13, 6.5, 17, 24, 20, 86], 2.6, 4, 'motorway']
  ];
  const widen = (stops, add) => stops.map((v, i) => (i % 2 ? +(v + (stops[i - 1] < 9 ? add * 0.4 : add)).toFixed(2) : v));

  /* Fades, bridges and lane markings mix road kinds in one layer, so their width is looked up per feature at each zoom stop. */
  const ZOOMS = [13, 14, 16, 17, 20];
  const widthAt = (stops, z) => {
    let i = 0;
    while (i < stops.length - 4 && stops[i + 2] < z) i += 2;
    const [z0, a, z1, b] = stops.slice(i, i + 4), t = WL.clamp((1.45 ** (z - z0) - 1) / (1.45 ** (z1 - z0) - 1), 0, 1);
    return +(a + (b - a) * t).toFixed(2);
  };
  const byKind = (kind, value) => ['match', kind, ...ROADS.slice(1).flatMap((r) => [r[0], value(r)]), value(ROADS[0])];
  const roadWidth = (kind, z, add = 0) => byKind(kind, (r) => +(widthAt(r[2], z) + (add ? r[3] + add - 1 : 0)).toFixed(2)); // add = 1 gives the casing width
  const tileKind = ['concat', ['match', ['get', 'class'], 'motorway', 'motorway', ['primary', 'trunk'], 'major', ['secondary', 'tertiary'], 'mid', ['minor', 'busway', 'raceway'], 'minor', 'service'],
    ['case', ['all', isRamp, cls('motorway', 'primary', 'trunk', 'secondary', 'tertiary')], '-r', '']];
  function buildLayers(p, o) {
    const L = [], font = [o.font];
    const fill = (id, sl, color, filter, extra = {}) => L.push({ id, type: 'fill', source: 'osm', 'source-layer': sl, ...(filter && { filter }), paint: { 'fill-color': color, ...extra } });
    const line = (id, sl, color, width, filter, extra = {}, layout = {}, minzoom = 0) => L.push({ id, type: 'line', source: 'osm', 'source-layer': sl, minzoom,
      ...(filter && { filter }), layout: { 'line-cap': 'round', 'line-join': 'round', ...layout }, paint: { 'line-color': color, 'line-width': width, ...extra } });
    const label = (id, sl, field, color, size, filter, layout = {}, minzoom = 0, paint = {}) => L.push({ id, type: 'symbol', source: 'osm', 'source-layer': sl, minzoom,
      ...(filter && { filter }), layout: { 'text-field': field, 'text-font': font, 'text-size': size, 'text-max-width': 8, ...layout },
      paint: { 'text-color': color, 'text-halo-color': p.halo, 'text-halo-width': 1.6, ...paint } });

    L.push({ id: 'land', type: 'background', paint: { 'background-color': p.land } });
    fill('urban', 'landuse', p.urban, cls('residential', 'suburb', 'neighbourhood', 'commercial', 'industrial', 'retail'));
    fill('civic', 'landuse', p.civic, cls('school', 'university', 'college', 'hospital', 'military', 'railway'));
    fill('sand', 'landcover', p.sand, cls('sand'));
    fill('grass', 'landcover', p.park, cls('grass', 'farmland', 'wetland'), { 'fill-opacity': 0.7 });
    fill('wood', 'landcover', p.wood, cls('wood'), { 'fill-opacity': 0.8 });
    fill('ice', 'landcover', p.ice, cls('ice'));
    fill('park', 'park', p.park, null, { 'fill-opacity': 0.75 });
    fill('greens', 'landuse', p.park, cls('cemetery', 'pitch', 'stadium', 'playground', 'zoo'));
    fill('water', 'water', p.water, ['!=', ['get', 'brunnel'], 'tunnel'], { 'fill-outline-color': p.waterLine });
    line('waterway', 'waterway', p.waterLine, W(9, 0.5, 14, 2, 18, 8), ['!=', ['get', 'brunnel'], 'tunnel']);
    fill('apron', 'aeroway', p.apron, ['==', ['geometry-type'], 'Polygon']);
    line('runway', 'aeroway', p.apron, W(10, 1, 14, 12, 18, 60), ['==', ['geometry-type'], 'LineString'], {}, { 'line-cap': 'butt' });
    fill('building', 'building', p.building, null, { 'fill-outline-color': p.buildingLine, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 13.5, 0, 14.5, 1] });

    line('path', 'transportation', p.path, W(14, 0.6, 18, 2.4), ['all', cls('path', 'pedestrian'), ['==', ['geometry-type'], 'LineString']], { 'line-dasharray': [2, 1.6] }, { 'line-cap': 'butt' }, 14);
    // While biking, bike paths stand out from footpaths.
    line('cycleway', 'transportation', WL.mix(p.park, WL.luminance(p.land) < 0.1 ? '#3FBF6A' : '#0F8A43', 0.8), W(12, 1, 15, 3, 18, 7), ['==', ['get', 'subclass'], 'cycleway'], {}, { visibility: o.bike ? 'visible' : 'none' }, 12);
    line('ferry', 'transportation', p.waterText, 1.1, cls('ferry'), { 'line-dasharray': [4, 3], 'line-opacity': 0.6 }, { 'line-cap': 'butt' }, 8);
    for (const [id, f, stops, , mz, key] of ROADS) line(`tunnel-${id}`, 'transportation', p[key], W(...stops), ['all', f, tunnel], { 'line-opacity': 0.4 }, { 'line-cap': 'butt' }, mz);
    line('rail', 'transportation', p.rail, W(11, 0.5, 15, 1.4, 19, 4), ['all', cls('rail', 'transit'), surface], {}, { 'line-cap': 'butt' }, 11);
    line('rail-ties', 'transportation', p.rail, W(14, 3, 19, 11), ['all', cls('rail', 'transit'), surface], { 'line-dasharray': [0.18, 2.2] }, { 'line-cap': 'butt' }, 14.5);
    /* Roads are drawn in levels: the ground, then bridges from the lowest to the highest. Each level has its own
       casing, colour fades (fades.js) and lane markings (lanes.js), so whatever is on top really covers what is below. */
    const get = (k) => ['get', k], t = get('t');
    const fade = (level, casing) => {
      const sfx = casing ? 'Case' : '', add = casing ? 1 : 0;
      const pick = (prop) => ['match', get(prop), 'motorway', p[`motorway${sfx}`], 'major', p[`major${sfx}`], 'mid', p[`mid${sfx}`], p[`minor${sfx}`]];
      L.push({ id: `fade${sfx}-${level}`, type: 'line', source: 'fades', minzoom: WL.fades.MINZOOM, filter: ['all', ['==', get('b'), level], ['!', ['has', 'm']]],
        layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': t },
        paint: { 'line-color': ['interpolate', ['linear'], t, 0, ['interpolate', ['linear'], get('u'), 0, pick('a'), 1, pick('c')], 1, byKind(get('o'), (r) => p[`${r[5]}${sfx}`])],
          'line-width': W(...ZOOMS.flatMap((z) => [z, ['+', ['*', ['-', 1, t], roadWidth(get('s'), z, add)], ['*', t, roadWidth(get('o'), z, add)]]])),
          'line-opacity': ['interpolate', ['linear'], ['zoom'], WL.fades.MINZOOM, 0, WL.fades.MINZOOM + 0.4, 1] } });
    };
    const light = (key) => WL.luminance(p[key]) > 0.8;
    const white = (key) => (light(key) ? WL.mix(p[key], '#3C474D', 0.42) : WL.mix(p[key], '#FFFFFF', WL.luminance(p.land) < 0.1 ? 0.45 : 0.8));
    const yellow = (key) => WL.mix(p[key], WL.luminance(p.land) < 0.1 ? '#C99A2E' : '#B87400', 0.75);
    const marks = (level) => {
      for (const dash of [0, 1]) L.push({ id: `mark-${dash ? 'dash' : 'line'}-${level}`, type: 'line', source: 'lanes', minzoom: WL.lanes.MINZOOM,
        filter: ['all', ['==', get('b'), level], ['==', get('dash'), dash]], layout: { 'line-cap': 'butt', 'line-join': 'round', visibility: o.lanes ? 'visible' : 'none' },
        paint: { 'line-color': ['case', ['==', get('mid'), 1], byKind(get('k'), (r) => yellow(r[5])), byKind(get('k'), (r) => white(r[5]))],
          'line-width': W(15.5, 0.5, 17, 1.1, 20, 4.5), 'line-offset': W(...ZOOMS.slice(1).flatMap((z) => [z, ['*', get('f'), roadWidth(get('k'), z)]])),
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 15.5, 0, 16.2, 0.95], ...(dash && { 'line-dasharray': [6, 8] }) } });
    };
    for (const [id, f, stops, add, mz, key] of ROADS) line(`case-${id}`, 'transportation', p[`${key}Case`], W(...widen(stops, add)), ['all', f, surface], {}, {}, mz);
    fade(0, true);
    for (const [id, f, stops, , mz, key] of ROADS) {
      if (id === 'motorway') fade(0); // main lanes go over the ramps that join them
      line(`road-${id}`, 'transportation', p[key], W(...stops), ['all', f, surface], {}, {}, mz);
    }
    marks(0);
    const lvl = ['max', 1, ['min', 3, ['coalesce', get('layer'), 1]]], rank = ['match', tileKind, 'motorway', 5, 'motorway-r', 4, 'major', 3, 'mid', 2, 'minor', 1, 0];
    for (const level of [1, 2, 3]) {
      const f = ['all', ['==', ['geometry-type'], 'LineString'], ['==', get('brunnel'), 'bridge'], ['==', lvl, level],
        cls('motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'busway', 'service')];
      const wide = (extra) => W(...ZOOMS.flatMap((z) => [z, roadWidth(tileKind, z, 1 + extra * (z / 17) ** 6)]));
      line(`bridge-shadow-${level}`, 'transportation', '#000000', wide(9), f, { 'line-blur': W(13, 3, 17, 8, 20, 18), 'line-opacity': ['interpolate', ['linear'], ['zoom'], 13.5, 0, 14.5, 0.3] }, { 'line-cap': 'butt' }, 13.5);
      line(`bridge-case-${level}`, 'transportation', byKind(tileKind, (r) => p[`${r[5]}Case`]), wide(1.2), f, {}, { 'line-cap': 'butt', 'line-sort-key': rank }, 13);
      line(`bridge-road-${level}`, 'transportation', byKind(tileKind, (r) => p[r[5]]), W(...ZOOMS.flatMap((z) => [z, roadWidth(tileKind, z)])), f, {}, { 'line-sort-key': rank }, 13);
      fade(level);
      L.push({ id: `merge-${level}`, type: 'line', source: 'fades', minzoom: WL.fades.MINZOOM, filter: ['all', ['has', 'm'], ['==', get('b'), level]], layout: { 'line-cap': 'butt', 'line-join': 'round' },
        paint: { 'line-color': byKind(get('o'), (r) => p[r[5]]), 'line-width': W(...ZOOMS.flatMap((z) => [z, roadWidth(get('o'), z)])) } });
      marks(level);
    }    line('border', 'boundary', p.border, W(2, 0.6, 10, 2), ['all', ['<=', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]], { 'line-dasharray': [4, 2], 'line-opacity': 0.7 }, { 'line-cap': 'butt' });

    L.push({ id: 'building-3d', type: 'fill-extrusion', source: 'osm', 'source-layer': 'building', minzoom: 15,
      filter: ['!=', ['get', 'hide_3d'], true],
      layout: { visibility: o.buildings ? 'visible' : 'none' },
      paint: { 'fill-extrusion-color': p.building, 'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 4],
        'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-opacity': 0.42, 'fill-extrusion-vertical-gradient': true } });

    label('water-name', 'water_name', NAME, p.waterText, W(4, 11, 14, 15), null, { 'text-letter-spacing': 0.08 });
    label('road-name', 'transportation_name', NAME, p.road, W(12, 11, 15, 13, 19, 18), ['!', cls('path', 'rail', 'transit', 'ferry')],
      { 'symbol-placement': 'line', 'text-rotation-alignment': 'map', 'text-padding': 4, 'symbol-spacing': 320 }, 12.5, { 'text-halo-width': 2 });
    const symbol = (id, image, filter, layout, minzoom) => L.push({ id, type: 'symbol', source: 'osm', 'source-layer': 'transportation_name', minzoom, filter,
      layout: { 'icon-image': image, 'icon-rotation-alignment': 'viewport', 'icon-pitch-alignment': 'viewport', 'icon-padding': 6, ...layout }, paint: { 'icon-opacity': WL.luminance(p.land) < 0.1 ? 0.8 : 1 } });
    symbol('road-shield', ['concat', 'sign|', ['coalesce', get('route_1_network'), get('network'), ''], '|', ['coalesce', get('route_1_ref'), get('ref')]],
      ['all', cls('motorway', 'trunk', 'primary', 'secondary', 'tertiary'), ['has', 'ref'], ['!=', get('subclass'), 'junction'], ['<=', get('ref_length'), 6]],
      { 'symbol-placement': 'line', 'symbol-spacing': 360 }, 7.5);
    symbol('road-exit', ['concat', 'sign|EXIT|', get('ref')], ['all', ['has', 'ref'], ['==', get('subclass'), 'junction'], ['==', get('class'), 'motorway'], ['<=', get('ref_length'), 6]], { 'icon-offset': [0, -22] }, 14);
    L.push({ id: 'road-signs', type: 'symbol', source: 'roadsigns', minzoom: WL.roadsigns.MINZOOM,
      layout: { 'icon-image': ['concat', 'sign|', get('net'), '|'], 'icon-size': W(15.5, 0.42, 18, 0.78, 20, 1.05),
        'icon-allow-overlap': false, 'icon-rotation-alignment': 'viewport', 'icon-pitch-alignment': 'viewport', 'icon-padding': 2 },
      paint: { 'icon-opacity': ['interpolate', ['linear'], ['zoom'], 15.2, 0, 16, 1] } });
    const dots = ['match', ['get', 'class'],
      ['restaurant', 'fast_food', 'cafe', 'bar', 'beer', 'ice_cream', 'bakery'], p.dots.food, ['shop', 'grocery', 'clothing_store', 'alcohol_shop'], p.dots.shop,
      ['fuel', 'car', 'parking'], p.dots.fuel, ['hospital', 'pharmacy', 'doctors', 'dentist'], p.dots.health, ['railway', 'bus', 'ferry_terminal', 'airport'], p.dots.transit, p.dots.other];
    const poiFilter = ['all', ['has', 'name'], ['!', ['match', ['get', 'subclass'], ['bus_stop', 'tram_stop', 'bicycle_rental', 'bicycle_parking', 'subway_entrance'], true, false]], ['!=', ['get', 'class'], 'bus'], ['<=', ['get', 'rank'], ['step', ['zoom'], 6, 16, 14, 17, 30, 18, 200]]];
    const vis = o.poi ? 'visible' : 'none';
    label('poi', 'poi', NAME, p.poi, 11.5, poiFilter, { visibility: vis, 'icon-image': 'dot', 'icon-size': 1, 'text-offset': [0, 0.75], 'text-anchor': 'top', 'text-padding': 12, 'text-optional': false }, 15, { 'icon-color': dots, 'icon-halo-color': p.halo, 'icon-halo-width': 1.5 });
    label('place-small', 'place', NAME, p.text, W(9, 11, 14, 15), cls('village', 'hamlet', 'suburb', 'neighbourhood', 'quarter'), { 'text-padding': 10 }, 10.5, { 'text-opacity': 0.8 });
    label('place-town', 'place', NAME, p.text, W(6, 11, 13, 19), cls('town'), {}, 7);
    label('place-city', 'place', NAME, p.text, W(3, 11, 8, 17, 13, 26), cls('city'), { 'text-max-width': 7 }, 3);
    label('place-state', 'place', NAME, p.text, W(4, 11, 7, 15), cls('state', 'province'), { 'text-transform': 'uppercase', 'text-letter-spacing': 0.15 }, 4, { 'text-opacity': 0.55 });
    label('place-country', 'place', NAME, p.text, W(1, 11, 6, 21), cls('country'), { 'text-letter-spacing': 0.06 });
    // Soften the hard edges and round off the sharp acute wedges where roads fork or cross. Scaled with zoom so the
    // map stays crisp when zoomed out and only smooths the intersections you actually look at up close.
    const edge = ['interpolate', ['linear'], ['zoom'], 14, 0.15, 16, 0.5, 18, 0.9, 20, 1.1];
    for (const l of L) if (l.type === 'line' && /^(road-|case-|fade|merge-|bridge-road|bridge-case)/.test(l.id)) l.paint = { ...l.paint, 'line-blur': edge };
    return L;
  }

  function buildStyle(id, o) {
    const p = PALETTES[id];
    return {
      version: 8,
      ...(o.glyphs && { glyphs: o.glyphs }),
      sources: { osm: { type: 'vector', url: 'https://tiles.openfreemap.org/planet',
        attribution: '<a href="https://openfreemap.org">OpenFreeMap</a> © OpenMapTiles · Data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' },
        fades: { type: 'geojson', data: WL.fades.EMPTY, tolerance: 0.1 },
        lanes: { type: 'geojson', data: WL.lanes.EMPTY, tolerance: 0.2, attribution: '' },
        roadsigns: { type: 'geojson', data: WL.roadsigns.EMPTY, tolerance: 0, attribution: '' } },
      sky: sky(id),
      layers: buildLayers(p, o)
    };
  }
  const sky = (id) => { const p = PALETTES[id]; return { 'sky-color': p.sky, 'horizon-color': p.horizon, 'fog-color': p.horizon, 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.86, 'atmosphere-blend': 0 }; };

  WL.mapStyle = { PALETTES, buildLayers, buildStyle, sky };
})();
