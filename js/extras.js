/* Extras: stops along the route, sharing the arrival time, and automatic night colours. */
(() => {
  const { $, esc, ICONS, fmt } = WL, E = WL.engine, S = WL.settings, svc = WL.services, app = $('#app');

  /* ---------- stops along the route ---------- */
  const box = $('#stops');
  const KINDS = [['fuel', 'Gas'], ['charge', 'Charging'], ['food', 'Food'], ['coffee', 'Coffee']];
  let found = [], asked = 0;
  function open() {
    if (!E.route) return;
    box.innerHTML = `<div class="st-head"><b>Stop along the way</b><button class="icon-btn" data-a="close" aria-label="Close">${ICONS.close}</button></div>
      <div class="st-chips">${KINDS.map(([k, l]) => `<button class="chip" data-k="${k}">${ICONS[k]}${l}</button>`).join('')}</div><div class="st-list"></div>`;
    box.hidden = false; app.classList.add('stops-open'); WL.ui.closeSteps();
  }
  function close() { asked++; box.hidden = true; app.classList.remove('stops-open'); }

  /** Places close to the road ahead, nearest first. */
  async function along(kind) {
    const line = E.route.line, from = E.state === 'nav' ? E.s : 0, span = Math.min(line.total - from, 60000);
    const n = Math.max(1, Math.min(5, Math.ceil(span / 9000)));
    const at = Array.from({ length: n }, (_, i) => line.at(from + (span * (i + 0.5)) / n));
    const lists = await Promise.allSettled(at.map((p) => svc.nearby(kind, p)));
    if (lists.every((l) => l.status === 'rejected')) throw new Error('offline');
    const out = new Map();
    for (const p of lists.flatMap((l) => l.value || [])) {
      const hit = line.snap([p.lng, p.lat], from);
      if (hit.d < 2000 && hit.s > from + 250) out.set(`${p.lng},${p.lat}`, { ...p, ahead: hit.s - from, off: hit.d });
    }
    return [...out.values()].sort((a, b) => a.ahead - b.ahead).slice(0, 8);
  }
  async function look(kind, label) {
    const id = ++asked, list = $('.st-list', box);
    list.innerHTML = '<p class="note">Looking along your route…</p>';
    try {
      const items = await along(kind);
      if (id !== asked) return;
      found = items;
      list.innerHTML = items.map((p, i) => `<button class="row" data-i="${i}"><span class="r-main"><b>${esc(p.name)}</b><small>${esc(p.sub)}</small></span><span class="r-end">in ${fmt.distText(p.ahead)}</span></button>`).join('')
        || `<p class="note">No ${label.toLowerCase()} close to your route.</p>`;
    } catch { if (id === asked) list.innerHTML = '<p class="note">Search is not responding. Try again in a moment.</p>'; }
  }
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.a) close();
    else if (b.dataset.k) look(b.dataset.k, b.textContent);
    else if (b.dataset.i) { const p = found[+b.dataset.i]; close(); E.addStop({ lng: p.lng, lat: p.lat, name: p.name, sub: p.sub }); }
  });
  E.on('state', (s) => { if (s === 'idle' || s === 'arrived') close(); });

  /* ---------- share arrival ---------- */
  async function share() {
    const p = E.progress();
    if (!p) return;
    const text = `I should be at ${E.dest?.name || 'my destination'} around ${fmt.clock(p.eta)}. ${fmt.distText(p.left)} to go.`;
    if (WL.bridge.native) { WL.bridge.post('share', { text }); return; }
    try {
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); WL.toast('Arrival time copied. Paste it into a message.'); }
    } catch (err) { if (err.name !== 'AbortError') WL.toast('Sharing is not available here.', 'bad'); }
  }

  /* ---------- night colours after sunset ---------- */
  const DAY = 'wayline.daylook', RAD = Math.PI / 180;
  /** Height of the sun in degrees (good to about half a degree). */
  function sunHeight(t, lat, lng) {
    const d = t / 86400000 - 10957.5, g = (357.529 + 0.98560028 * d) * RAD;
    const L = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, tilt = 23.439 * RAD;
    const dec = Math.asin(Math.sin(tilt) * Math.sin(L)), ra = Math.atan2(Math.cos(tilt) * Math.sin(L), Math.cos(L));
    const hour = (280.46062 + 360.98564737 * d + lng) * RAD - ra;
    return Math.asin(Math.sin(lat * RAD) * Math.sin(dec) + Math.cos(lat * RAD) * Math.cos(dec) * Math.cos(hour)) / RAD;
  }
  function nightCheck() {
    if (WL.bridge.car || !WL.map) return; // the phone decides; the car screen follows its settings
    const c = E.pos || WL.map.getCenter(), dark = S.get('nav.autoNight') && sunHeight(Date.now(), c.lat, c.lng) < -2;
    let day = null;
    try { day = JSON.parse(localStorage.getItem(DAY)); } catch { /* no saved day look */ }
    if (dark && !day) { localStorage.setItem(DAY, JSON.stringify(S.look())); S.applyPreset('midnight'); }
    else if (!dark && day) { localStorage.removeItem(DAY); S.replace(day); }
  }
  setInterval(nightCheck, 60000);
  E.on('gps', nightCheck);
  S.on((path) => { if (path === 'nav.autoNight') nightCheck(); });

  /* ---------- state & country crossings ---------- */
  let regionAt = null, regionT = 0, curRegion = null, regionBusy = false;
  async function regionCheck() {
    if (regionBusy || !S.get('nav.announceRegion') || E.state !== 'nav') return;
    const p = E.pos;
    if (!p) return;
    const now = Date.now();
    if (regionAt && WL.distance(regionAt, [p.lng, p.lat]) < 1200) return; // moved far enough to bother checking
    if (now - regionT < 15000) return;
    regionBusy = true; regionT = now; regionAt = [p.lng, p.lat];
    try {
      const r = await svc.region([p.lng, p.lat]);
      if (!r.state && !r.country) return;
      const id = `${r.state}|${r.country}`;
      if (curRegion === null) { curRegion = id; return; } // don't greet the state you set off in
      if (id === curRegion) return;
      const [, prevCountry] = curRegion.split('|');
      const place = (r.country && r.country !== prevCountry) ? r.country : r.state;
      curRegion = id;
      if (place) { E.emit('alert', { event: null, text: `Welcome to ${place}.` }); WL.toast(`Welcome to ${place}`); }
    } catch { /* offline or no answer — try again later */ } finally { regionBusy = false; }
  }
  E.on('progress', regionCheck);
  E.on('state', (s) => { if (s !== 'nav') { curRegion = null; regionAt = null; } });

  WL.extras = { openStops: open, share, sunHeight, nightCheck };
})();
