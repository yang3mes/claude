/* Route signs drawn after the real ones: Interstate, US Route and state routes. One drawing serves the map and the
   direction boxes. Network names follow the map tiles: "US:I", "US:US", "US:MA"…; "EXIT" is an exit tab. */
(() => {
  const K = 4; // canvas pixels per unit; signs are 24 units high
  const STATES = 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ');
  const FULL = { CO: 'COLORADO', TX: 'TEXAS', RI: 'R.I.', FL: 'FLORIDA' };
  /* States whose sign is not the standard white circle on black. */
  const SHAPE = { MA: 'square', CT: 'square', ME: 'square', IL: 'square', IN: 'square', GA: 'square', TX: 'named', RI: 'named', FL: 'named', CA: 'spade', NC: 'diamond', MI: 'diamond', PA: 'keystone', NY: 'crest', VA: 'crest', CO: 'flag', NM: 'zia', UT: 'beehive' };
  const FONT = (px) => `800 ${px}px Overpass, "Highway Gothic", "Arial Narrow", sans-serif`; // Overpass is the open version of Highway Gothic, the US road sign lettering

  const PATHS = {
    interstate: 'M3.2 2.2C6 3.4 9.4 3 12 1.2c2.600 1.800 6 2.200 8.800 1 1.700 2.600 2.500 5.500 2.500 8.300 0 6-4.300 10-11.300 12.500C5 20.500.7 16.500.7 10.500c0-2.800.8-5.700 2.500-8.300z',
    route: 'M5.600 1 8 2.200c1.400.7 2.700.5 4-.7 1.300 1.200 2.600 1.400 4 .7L18.400 1l4.200 4.300c-1.300 1.700-1.500 3.300-.8 5.200.9 2.300 1.400 3.700 1.200 5.700-.3 3-2.600 4.700-6 5.200-2.300.3-3.800.7-5 1.900-1.200-1.200-2.700-1.600-5-1.900-3.400-.5-5.700-2.200-6-5.200-.2-2 .3-3.400 1.200-5.700.7-1.900.5-3.500-.8-5.200z',
    spade: 'M12 .8c1.700 2.600 4.600 4.300 7.200 6 2.500 1.700 4 4.200 4 7.200 0 3-1.800 6-4 9.200H4.800C2.600 20 .8 17 .8 14c0-3 1.500-5.500 4-7.200 2.600-1.700 5.500-3.400 7.200-6z',
    crest: 'M2.500 2.500C6 3.500 9 3 12 1c3 2 6 2.500 9.500 1.500.8 2.500.3 4.500-.3 6.500-.7 2.500 1 4 1 7 0 4-5.200 5-10.200 7.200C7 21 1.800 20 1.800 16c0-3 1.700-4.500 1-7-.6-2-1.100-4-.3-6.500z',
    keystone: 'M4 1h16l-.6 3.600h3L19.800 23H4.200L1.600 4.600h3z'
  };

  /** Draws into a canvas. Returns it with its size in units, or null for an empty number. */
  const cache = new Map();
  function draw(network, ref) {
    const key = `${network}:${ref}`;
    if (cache.has(key)) return cache.get(key);
    const text = String(ref).trim().slice(0, 8);
    if (!text && network !== 'STOP' && network !== 'YIELD') return null;
    const st = network.startsWith('US:') ? network.slice(3).split(':')[0] : '';
    const kind = network === 'STOP' ? 'stop' : network === 'YIELD' ? 'yield' : network === 'EXIT' ? 'exit'
      : st === 'I' || network === 'us-interstate' ? 'interstate' : st === 'US' || network === 'us-highway' ? 'route'
      : STATES.includes(st) ? SHAPE[st] || 'circle' : network === 'us-state' ? 'circle' : 'plate';
    const probe = document.createElement('canvas').getContext('2d');
    const width = (px) => { probe.font = FONT(px * 10); return probe.measureText(text).width / 10; };
    const long = text.length > 2;
    let W = 24, size = long ? 11.5 : 13.5;
    if (/exit|plate/.test(kind)) { size = 11; W = Math.max(18, width(size) + (kind === 'exit' ? 29 : 9)); }
    else if (kind === 'diamond') { W = 26; size = long ? 8.500 : 11; }
    else if (long) W = Math.max(28, Math.min(34, width(size) * 0.88 + (kind === 'square' || kind === 'named' ? 6 : 9)));
    const c = document.createElement('canvas'), pad = 1.5;
    c.width = Math.ceil((W + pad * 2) * K); c.height = Math.ceil((24 + pad * 2) * K);
    const g = c.getContext('2d');
    g.scale(K, K); g.translate(pad, pad);
    g.lineJoin = 'round'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    // Wide versions stretch the outline sideways, exactly as the real three-digit signs do.
    const shape = (name) => { const p = new Path2D(); p.addPath(new Path2D(PATHS[name]), new DOMMatrix([W / 24, 0, 0, 1, 0, 0])); return p; };
    const box = (x, y, w, h, r) => { const p = new Path2D(); p.roundRect(x, y, w, h, r); return p; };
    const fill = (p, col) => { g.fillStyle = col; g.fill(p); };
    const ring = (p, col, w) => { g.strokeStyle = col; g.lineWidth = w; g.stroke(p); };
    const write = (t, x, y, px, col, max = W - 5) => { g.font = FONT(px); g.fillStyle = col; g.fillText(t, x, y, max); };
    const mid = (px, at = 12) => at + px * 0.35;
    const BLACK = '#111', WHITE = '#fff';
    if (kind === 'interstate') {
      const p = shape('interstate');
      ring(p, WHITE, 2.6); fill(p, '#0B3D91');
      g.save(); g.clip(p); g.fillStyle = '#C1121F'; g.fillRect(-2, 0, W + 4, 6.300); g.fillStyle = WHITE; g.fillRect(-2, 6.300, W + 4, 0.9); g.restore();
      write('INTERSTATE', W / 2, 5.700, 3.300, WHITE, W * 0.62);
      write(text, W / 2, 18.300, long ? 10.800 : size, WHITE, W - 8.500);
    } else if (kind === 'route') {
      fill(box(0, 0, W, 24, 2.200), BLACK); g.save(); g.translate(W * 0.03, 0.75); g.scale(0.94, 0.94); fill(shape('route'), WHITE); g.restore();
      write(text, W / 2, mid(size, 12.300), size, BLACK, W - 6);
    } else if (kind === 'circle') {
      fill(box(0, 0, W, 24, 2.200), BLACK);
      g.fillStyle = WHITE; g.beginPath(); g.ellipse(W / 2, 12, W / 2 - 1.200, 10.800, 0, 0, Math.PI * 2); g.fill();
      write(text, W / 2, mid(size), size, BLACK, W - 6.500);
    } else if (kind === 'square' || kind === 'named') {
      fill(box(0, 0, W, 24, 2.400), WHITE); ring(box(1, 1, W - 2, 22, 1.800), BLACK, 1.200);
      if (kind === 'named') { write(text, W / 2, 15.300, size * 0.94, BLACK); write(FULL[st], W / 2, 21, 4.600, BLACK, W - 6); }
      else write(text, W / 2, mid(size), size + 0.5, BLACK);
    } else if (kind === 'spade') {
      const p = shape('spade');
      ring(p, WHITE, 2.400); fill(p, '#00693E');
      write('CALIFORNIA', W / 2, 9.600, 3.300, WHITE, W * 0.58); write(text, W / 2, 20.600, size * 0.96, WHITE, W - 6);
    } else if (kind === 'diamond') {
      fill(box(0, 0, W, 24, 2.200), BLACK);
      const p = new Path2D(`M${W / 2} .8L${W - 0.8} 12 ${W / 2} 23.200 .8 12z`); fill(p, WHITE);
      if (st === 'MI') write('M', W / 2, 7.600, 5, BLACK);
      write(text, W / 2, mid(size, st === 'MI' ? 13.200 : 12), size, BLACK, W - 8);
    } else if (kind === 'keystone' || kind === 'crest') {
      fill(box(0, 0, W, 24, 2.200), BLACK); g.save(); g.translate(W * 0.03, 0.75); g.scale(0.94, 0.94); fill(shape(kind), WHITE); g.restore();
      write(text, W / 2, mid(size, 12.500), size * 0.94, BLACK, W - 7);
    } else if (kind === 'flag') {
      fill(box(0, 0, W, 24, 2.200), WHITE); ring(box(0.7, 0.7, W - 1.400, 22.600, 1.700), BLACK, 1);
      g.fillStyle = '#0B3D91'; g.fillRect(1.200, 1.200, W - 2.400, 2.600); g.fillRect(1.200, 6.600, W - 2.400, 2.600);
      g.strokeStyle = '#C1121F'; g.lineWidth = 1.700; g.beginPath(); g.arc(W / 2, 5.200, 2.700, 0.6, Math.PI * 2 - 0.6); g.stroke();
      g.fillStyle = '#F6B800'; g.beginPath(); g.arc(W / 2, 5.200, 1.600, 0, 7); g.fill();
      write(text, W / 2, 20.600, size * 0.88, BLACK);
    } else if (kind === 'exit') {
      fill(box(0, 3, W, 18, 2.600), '#006B3C'); ring(box(0.9, 3.900, W - 1.800, 16.200, 1.900), WHITE, 0.9);
      g.textAlign = 'left'; write('EXIT', 4, 14.700, 7, WHITE, 16); write(text, 22, 16.200, 11, WHITE, W - 25);
    } else if (kind === 'zia') {
      fill(box(0, 0, W, 24, 2.200), WHITE); ring(box(1, 1, W - 2, 22, 1.600), BLACK, 1.100);
      const cx = W / 2, cy = 9.6, RED = '#C8102E';
      g.strokeStyle = RED; g.lineWidth = 1.1; g.lineCap = 'butt';
      const bar = (dir) => { for (const k of [-1.5, -0.5, 0.5, 1.5]) {
        let x0, y0, x1, y1;
        if (dir === 'N') { x0 = x1 = cx + k * 1.3; y0 = cy - 4.6; y1 = cy - 7.6; }
        if (dir === 'S') { x0 = x1 = cx + k * 1.3; y0 = cy + 4.6; y1 = cy + 7.6; }
        if (dir === 'W') { y0 = y1 = cy + k * 1.3; x0 = cx - 4.6; x1 = cx - 7.6; }
        if (dir === 'E') { y0 = y1 = cy + k * 1.3; x0 = cx + 4.6; x1 = cx + 7.6; }
        g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
      } };
      ['N', 'S', 'E', 'W'].forEach(bar);
      g.beginPath(); g.ellipse(cx, cy, 4, 4, 0, 0, 7); g.lineWidth = 1.6; g.strokeStyle = RED; g.stroke();
      write(text, cx, cy + size * 0.33, size * 0.78, BLACK, 7);
    } else if (kind === 'beehive') {
      fill(box(0, 0, W, 24, 2.200), WHITE); ring(box(1, 1, W - 2, 22, 1.600), BLACK, 1.100);
      const cx = W / 2, GOLD = '#B8860B';
      g.fillStyle = GOLD;
      for (const [y, hw, h] of [[2.8, 3.1, 1.7], [4.6, 4.5, 1.7], [6.4, 5.4, 1.9], [8.4, 5.8, 2.1]]) { const p = new Path2D(); p.roundRect(cx - hw, y, hw * 2, h, 0.8); g.fill(p); }
      const e = new Path2D(); e.roundRect(cx - 1, 8.8, 2, 2.7, [1, 1, 0, 0]); g.fillStyle = '#5a3a06'; g.fill(e);
      write(text, cx, 20.4, size * 0.82, BLACK, W - 5);
    } else if (kind === 'stop') {
      const cut = 7; // regular octagon inside the 24-unit box
      const p = new Path2D(`M${cut} .8H${W - cut}L${W - 0.8} ${cut}V${24 - cut}L${W - cut} 23.200H${cut}L.8 ${24 - cut}V${cut}z`);
      ring(p, WHITE, 2); fill(p, '#C8102E');
      write('STOP', W / 2, 15, 7.4, WHITE, W - 4);
    } else if (kind === 'yield') {
      const p = new Path2D(`M1 2.5H${W - 1}L${W / 2} 22.8z`); // downward triangle
      ring(p, '#C8102E', 3); fill(p, WHITE);
      write('YIELD', W / 2, 11.5, 4.6, '#C8102E', W - 9);
    } else {
      fill(box(0, 3, W, 18, 3), WHITE); ring(box(0.8, 3.800, W - 1.600, 16.400, 2.400), '#2C363B', 1.200);
      write(text, W / 2, 16.500, size, '#2C363B');
    }
    const out = { canvas: c, w: c.width / K, h: c.height / K };
    cache.set(key, out);
    return out;
  }

  /** The map asks for a missing image called "sign|network|number". */
  function attach(map) {
    map.on('styleimagemissing', ({ id }) => {
      if (!id.startsWith('sign|') || map.hasImage(id)) return;
      const [, network, ref] = id.split('|'), s = draw(network, ref);
      if (s) map.addImage(id, s.canvas.getContext('2d').getImageData(0, 0, s.canvas.width, s.canvas.height), { pixelRatio: K });
      else map.addImage(id, { width: 1, height: 1, data: new Uint8Array(4) });
    });
  }

  /* ---------- signs in the direction boxes ---------- */
  const WORD = { N: 'North', S: 'South', E: 'East', W: 'West' };
  const REF = new RegExp(`\\b(I|US|SR|${STATES.join('|')})[ -](\\d{1,4}[A-Z]?)\\b(?:[ ]+(North|South|East|West|[NSEW])\\b)?`, 'g');
  const DATA = new Map();
  function html(network, ref, dir = '') {
    const s = draw(network, ref), key = `${network}:${ref}`;
    if (!s) return '';
    if (!DATA.has(key)) DATA.set(key, s.canvas.toDataURL());
    const say = network === 'EXIT' ? `Exit ${ref}` : network === 'STOP' ? 'Stop sign' : network === 'YIELD' ? 'Yield sign'
      : `${network === 'US:I' ? 'Interstate' : network === 'US:US' ? 'US Route' : 'Route'} ${ref}`;
    const cls = network === 'EXIT' ? 'sgn exit' : 'sgn';
    return `<span class="${cls}"><img src="${DATA.get(key)}" alt="${WL.esc(say)}" style="width:${(s.w / s.h).toFixed(3)}em">${dir ? `<em>${dir}</em>` : ''}</span>`;
  }
  /** All route numbers in a text: "US 101 North, I 80" → [{network, ref, dir}]. */
  function find(text) {
    const out = [];
    for (const [, net, ref, dir] of String(text || '').matchAll(REF)) {
      const network = net === 'SR' ? 'us-state' : `US:${net}`, had = out.find((x) => x.network === network && x.ref === ref);
      if (had) had.dir ||= WORD[dir] || dir || ''; else out.push({ network, ref, dir: WORD[dir] || dir || '' });
    }
    return out;
  }
  /** Rich road line for a step: signs first, then the street or town names. */
  function road(st) {
    if (!st || st.type === 'arrive') return '';
    const [refs, places] = splitDest(st.dest), named = !!st.name && !find(st.name).length;
    let signs = find(st.ref || (find(st.name).length ? st.name : ''));
    if (!signs.length) signs = find(refs || st.dest);
    else for (const s of signs) s.dir ||= find(refs).find((x) => x.ref === s.ref)?.dir || '';
    const text = named ? st.name : places || (signs.length ? '' : st.name || refs);
    const exitNo = String(st.exits || '').split(';')[0].trim();
    const tab = exitNo && /ramp|fork/.test(st.type) ? html('EXIT', exitNo) : '';
    if (!signs.length) return tab + (text ? WL.esc(st.name ? text : `Toward ${text}`) : '');
    return tab + signs.slice(0, 2).map((s) => html(s.network, s.ref, s.dir)).join('') + (text ? ` <span>${WL.esc(text)}</span>` : '');
  }
  /** OSRM destinations look like "US 101 North, I 80: San Francisco, San Jose". */
  function splitDest(d) {
    if (!d) return ['', ''];
    const i = d.indexOf(':');
    if (i < 0) return find(d).length ? [d, d.split(',').filter((x) => !find(x).length).slice(0, 2).join(', ').trim()] : ['', d.split(',').slice(0, 2).join(', ').trim()];
    return [d.slice(0, i), d.slice(i + 1).split(',').slice(0, 2).join(', ').trim()];
  }
  /** Plain names with any route numbers replaced by signs. */
  function inline(text) {
    let out = '', at = 0;
    for (const m of String(text || '').matchAll(REF)) {
      out += WL.esc(text.slice(at, m.index)) + html(m[1] === 'SR' ? 'us-state' : `US:${m[1]}`, m[2], WORD[m[3]] || m[3] || ''); at = m.index + m[0].length;
    }
    return out + WL.esc(String(text || '').slice(at));
  }

  WL.signs = { draw, attach, road, inline, find, splitDest };
})();
