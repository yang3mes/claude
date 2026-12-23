/* Customization Studio. Every control is bound to one settings path; changing it updates the live HUD at once. */
(() => {
  const { $, $$, esc, ICONS } = WL, S = WL.settings, app = $('#app');
  const body = $('#studio-body'), tabs = $('#studio-tabs');
  const bound = []; // [path prefix, refresh]
  const bind = (path, fn) => { bound.push([path, fn]); fn(); };
  const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  let uid = 0;

  /* ---------- controls ---------- */
  function slider(path, label, min, max, step, show) {
    const id = `c${++uid}`, c = el(`<div class="ctl"><label for="${id}">${label}</label><input type="range" id="${id}" min="${min}" max="${max}" step="${step}"><output for="${id}"></output></div>`);
    const i = $('input', c), o = $('output', c);
    i.oninput = () => S.set(path, +i.value);
    bind(path, () => { const v = S.get(path); i.value = v; o.textContent = show(v); i.style.setProperty('--fill', `${(v - min) / (max - min) * 100}%`); });
    return c;
  }
  function color(path, label) {
    const c = el(`<div class="ctl"><span class="lab">${label}</span><output></output><span class="swatch"><input type="color" aria-label="${label}"></span></div>`), i = $('input', c), o = $('output', c);
    o.style.width = 'auto';
    i.oninput = () => { S.set(path, i.value.toUpperCase()); if (path.startsWith('theme')) S.set('preset', 'custom'); };
    bind(path, () => { i.value = S.get(path).toLowerCase(); o.textContent = S.get(path).toUpperCase(); });
    return c;
  }
  function toggle(path, label, done) {
    const c = el(`<div class="ctl"><span class="lab">${label}</span><button class="switch" role="switch" aria-label="${label}"></button></div>`), b = $('button', c);
    b.onclick = () => { S.set(path, !S.get(path)); done?.(); };
    bind(path, () => b.setAttribute('aria-checked', String(S.get(path))));
    return c;
  }
  function segmented(path, options, label, after) {
    const c = el(`<div class="seg wrap" role="group" aria-label="${label}">${Object.entries(options).map(([k, v]) => `<button data-k="${k}">${v}</button>`).join('')}</div>`);
    c.onclick = (e) => { const k = e.target.dataset.k; if (k) { S.set(path, k); after?.(k); } };
    bind(path, () => $$('button', c).forEach((b) => { const on = b.dataset.k === S.get(path); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }));
    return c;
  }
  const h = (t, hint) => { const f = document.createDocumentFragment(); f.append(el(`<h3>${t}</h3>`)); if (hint) f.append(el(`<p class="hint">${hint}</p>`)); return f; };
  function pickFile(accept, fn) {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = accept;
    i.onchange = () => { if (i.files[0]) fn(i.files[0]); };
    i.click();
  }
  const pct = (v) => `${Math.round(v * 100)}%`;

  /* ---------- Theme ---------- */
  function mini(id) {
    const p = WL.mapStyle.PALETTES[id], t = WL.PRESETS[id].theme;
    return `<svg class="mini" viewBox="0 0 100 74" aria-hidden="true"><path fill="${p.land}" d="M0 0h100v74H0z"/><path fill="${p.water}" d="M0 48Q24 40 38 74H0z"/><path fill="${p.park}" d="M66 24h34v22H70z"/>
      <g fill="none" stroke-linecap="square"><path d="M0 34 100 60M22 0v74" stroke="${p.midCase}" stroke-width="6"/><path d="M0 34 100 60M22 0v74" stroke="${p.mid}" stroke-width="4"/><path d="M78 0 58 74" stroke="${p.motorwayCase}" stroke-width="9"/><path d="M78 0 58 74" stroke="${p.motorway}" stroke-width="6"/>
      <path d="M46 74V46L68 52 72 22" stroke="${t.casing}" stroke-width="8" stroke-linejoin="round"/><path d="M46 74V46L68 52 72 22" stroke="${t.route}" stroke-width="5" stroke-linejoin="round"/></g>
      <path fill="${t.banner}" d="M5 5h58v15H5z"/><path fill="${WL.onColor(t.banner)}" d="M14 8l5 6h-3v4h-4v-4H9zM24 9h26v3H24zM24 14h16v2H24z"/></svg>`;
  }
  function themeTab(r) {
    r.append(h('Presets'));
    const cards = el(`<div class="cards">${Object.entries(WL.PRESETS).map(([k, p]) => `<button class="card" data-k="${k}">${mini(k)}${p.name}</button>`).join('')}</div>`);
    cards.onclick = (e) => { const b = e.target.closest('.card'); if (b) S.applyPreset(b.dataset.k); };
    bind('preset', () => $$('.card', cards).forEach((b) => { const on = b.dataset.k === S.get('preset'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }));
    r.append(cards, toggle('nav.autoNight', 'Midnight colors after sunset'), h('Colors'));
    r.append(color('theme.route', 'Route line'), color('theme.casing', 'Route border'), color('theme.banner', 'Turn banner'), color('theme.panel', 'Panel background'),
      slider('theme.opacity', 'Panel opacity', 0.3, 1, 0.01, pct), color('theme.accent', 'Accent'), color('theme.text', 'Primary text'));
    r.append(h('Panel finish'), segmented('theme.finish', { matte: 'Matte', glass: 'Frosted', gloss: 'Glossy', paper: 'Paper', phosphor: 'Phosphor' }, 'Panel finish'));
  }

  /* ---------- Vehicle ---------- */
  function vehicleTab(r) {
    r.append(h('Arrow or vehicle'));
    const cards = el(`<div class="cards">${Object.entries(WL.VEHICLES).map(([k, v]) => `<button class="card" data-k="${k}"><span class="veh">${v.svg}</span>${v.name}</button>`).join('')}<button class="card" data-k="custom"><span class="veh"></span><span class="cap">Upload image</span></button></div>`);
    const slot = $('[data-k=custom] .veh', cards), cap = $('[data-k=custom] .cap', cards);
    let url = '';
    const upload = () => pickFile('.png,.svg,.gif,image/png,image/svg+xml,image/gif', async (f) => {
      if (!/\.(png|svg|gif)$/i.test(f.name) || f.size > 8e6) { WL.toast('Choose a PNG, SVG or GIF under 8 MB.', 'bad'); return; }
      const test = new Image(), u = URL.createObjectURL(f);
      test.src = u;
      try { await test.decode(); } catch { WL.toast('That image could not be read.', 'bad'); return; } finally { URL.revokeObjectURL(u); }
      const type = f.type || (/svg$/i.test(f.name) ? 'image/svg+xml' : '');
      const rec = await S.assets.put('image', f.name, new Blob([f], { type }));
      S.set('puck.asset', rec.id); S.set('puck.id', 'custom'); S.assets.prune();
    });
    cards.onclick = (e) => {
      const k = e.target.closest('.card')?.dataset.k;
      if (!k) return;
      if (k === 'custom' && (!S.get('puck.asset') || S.get('puck.id') === 'custom')) upload(); else S.set('puck.id', k);
    };
    bind('puck', async () => {
      cards.style.setProperty('--puck', S.get('puck.color'));
      $$('.card', cards).forEach((b) => { const on = b.dataset.k === S.get('puck.id'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
      const id = S.get('puck.asset');
      if (slot.dataset.id === id) return;
      slot.dataset.id = id;
      const rec = await S.assets.get(id);
      if (url) URL.revokeObjectURL(url);
      url = rec ? URL.createObjectURL(rec.blob) : '';
      if (rec) { const i = new Image(); i.src = url; i.alt = ''; slot.replaceChildren(i); } else slot.innerHTML = ICONS.upload;
      cap.textContent = rec ? 'Your image (tap again to replace)' : 'Upload PNG, SVG or GIF';
    });
    r.append(cards, h('Fit'), color('puck.color', 'Vehicle color'), slider('puck.scale', 'Size', 0.5, 2.5, 0.05, pct), slider('puck.rotation', 'Rotation offset', -180, 180, 1, (v) => `${v}°`), slider('puck.shadow', 'Drop shadow', 0, 1, 0.05, pct));
    r.append(h('Halo'), toggle('puck.halo', 'Pulsing ring'), color('puck.haloColor', 'Ring color'), slider('puck.haloSpeed', 'Pulse speed', 0.3, 3, 0.1, (v) => `${v.toFixed(1)}×`));
  }

  /* ---------- Sound ---------- */
  function soundTab(r) {
    r.append(h('Soundboard', 'Tap a pad to hear what plays for that event.'));
    const board = el(`<div class="board">${Object.entries(WL.EVENTS).map(([k, v]) => `<button class="pad" data-k="${k}">${v}<small></small></button>`).join('')}</div>`);
    board.onclick = async (e) => {
      const p = e.target.closest('.pad');
      if (!p) return;
      WL.audio.unlock();
      p.classList.add('hit'); setTimeout(() => p.classList.remove('hit'), 130);
      if (S.get(`audio.events.${p.dataset.k}.src`) === 'off') { WL.toast('This event is silent.'); return; }
      await WL.audio.play(p.dataset.k);
    };
    bind('audio', () => $$('.pad', board).forEach(async (p) => {
      const e = S.get(`audio.events.${p.dataset.k}`), rec = e.src === 'custom' ? await S.assets.get(e.asset) : null;
      $('small', p).textContent = e.src === 'off' ? 'Silent' : rec ? rec.name : WL.PACKS[e.src] || WL.PACKS[S.get('audio.pack')];
    }));
    r.append(board, h('Sound pack'), segmented('audio.pack', WL.PACKS, 'Sound pack', () => WL.audio.play('warn')));
    r.append(slider('audio.master', 'Master volume', 0, 1, 0.01, pct), toggle('audio.sfx', 'Alert sounds'));

    r.append(h('Each event', 'Follow the pack, mix in another one, or upload an MP3, WAV or OGG.'));
    for (const [k, name] of Object.entries(WL.EVENTS)) {
      const base = `audio.events.${k}`;
      const c = el(`<div class="evt"><div><b>${name}</b><select aria-label="Sound for ${name}"><option value="pack">Current pack</option>${Object.entries(WL.PACKS).map(([p, n]) => `<option value="${p}">${n}</option>`).join('')}<option value="custom">My file</option><option value="off">Silent</option></select><button class="icon-btn" data-a="up" aria-label="Upload a sound for ${name}">${ICONS.upload}</button></div>
        <div><button class="icon-btn" data-a="play" aria-label="Play ${name}">${ICONS.play}</button><input type="range" min="0" max="1" step="0.01" aria-label="Volume for ${name}"><output></output></div></div>`);
      const sel = $('select', c), vol = $('input', c), out = $('output', c);
      const upload = () => pickFile('.mp3,.wav,.ogg,audio/mpeg,audio/wav,audio/ogg', async (f) => {
        if (!/\.(mp3|wav|ogg)$/i.test(f.name) || f.size > 15e6) { WL.toast('Choose an MP3, WAV or OGG under 15 MB.', 'bad'); return; }
        try { await WL.audio.check(f); } catch { WL.toast('This device cannot play that audio file.', 'bad'); return; }
        const rec = await S.assets.put('sound', f.name, new Blob([f], { type: f.type }));
        S.set(`${base}.asset`, rec.id); S.set(`${base}.src`, 'custom'); S.assets.prune(); WL.audio.play(k);
      });
      sel.onchange = () => {
        if (sel.value === 'custom' && !S.get(`${base}.asset`)) { sel.value = S.get(`${base}.src`); upload(); return; }
        S.set(`${base}.src`, sel.value); WL.audio.play(k);
      };
      $('[data-a=up]', c).onclick = upload;
      $('[data-a=play]', c).onclick = () => WL.audio.play(k);
      vol.oninput = () => S.set(`${base}.vol`, +vol.value);
      vol.onchange = () => WL.audio.play(k);
      bind(base, () => { const e = S.get(base); sel.value = e.src; vol.value = e.vol; out.textContent = pct(e.vol); vol.style.setProperty('--fill', pct(e.vol)); });
      r.append(c);
    }
    r.append(slider('audio.tolerance', 'Speed alert margin', 0, 20, 1, (v) => `+${v}`));

    r.append(h('Spoken directions'));
    if (!WL.bridge.native && !window.speechSynthesis) { r.append(el('<p class="hint">This device has no speech engine, so directions are shown but not spoken.</p>')); return; }
    r.append(toggle('audio.voice.on', 'Voice guidance'));
    const c = el('<div class="ctl"><label for="voice-sel">Voice</label><select id="voice-sel" style="flex:1.6"></select></div>'), sel = $('select', c);
    const fill = () => {
      const lang = (navigator.language || 'en').slice(0, 2);
      const vs = WL.audio.voices().slice().sort((a, b) => (/^en/i.test(b.lang) - /^en/i.test(a.lang)) || (b.lang.startsWith(lang) - a.lang.startsWith(lang)) || a.name.localeCompare(b.name));
      sel.innerHTML = `<option value="">Automatic</option>${vs.map((v) => `<option value="${esc(v.voiceURI)}">${esc(v.name)} (${esc(v.lang)})</option>`).join('')}`;
      sel.value = S.get('audio.voice.uri');
      if (sel.selectedIndex < 0) sel.value = '';
    };
    sel.onchange = () => { S.set('audio.voice.uri', sel.value); test(); };
    const tip = el('<p class="hint" style="margin:8px 0"></p>');
    const advise = () => {
      tip.textContent = WL.bridge.native ? 'Wayline speaks with the most natural English voice installed on this iPhone. For a far better one (free): open the iPhone Settings app → Accessibility → Spoken Content → Voices → English, and download a voice marked “Enhanced” or “Premium”. Wayline picks it up automatically.'
        : WL.audio.natural() ? '' : 'This browser only has basic voices. Open Wayline in Microsoft Edge to get natural ones.';
      tip.hidden = !tip.textContent;
    };
    if (WL.bridge.native) { c.hidden = true; advise(); }
    else { speechSynthesis.addEventListener?.('voiceschanged', () => { fill(); advise(); }); bind('audio.voice.uri', fill); advise(); }
    const test = () => { WL.audio.unlock(); if (!S.get('audio.voice.on')) { WL.toast('Voice guidance is off.'); return; } WL.audio.speak('In 500 feet, turn right onto Main Street.'); };
    const t = el(`<div class="btns"><button class="btn small">${ICONS.play}Test voice</button></div>`);
    t.firstElementChild.onclick = test;
    r.append(c, tip, slider('audio.voice.pitch', 'Pitch', 0, 2, 0.05, (v) => v.toFixed(2)), slider('audio.voice.rate', 'Speed', 0.5, 2, 0.05, (v) => `${v.toFixed(2)}×`), slider('audio.voice.vol', 'Voice volume', 0, 1, 0.01, pct), t);
  }

  /* ---------- Type ---------- */
  function typeTab(r) {
    r.append(h('HUD font', 'Used for the speed, street names, arrival time and turn banner.'));
    const cards = el(`<div class="cards" style="grid-template-columns:repeat(auto-fill,minmax(140px,1fr))">${Object.entries(WL.FONTS).map(([k, f]) => `<button class="card font" data-k="${k}"><b style='font-family:"${f.family}",${f.fallback};font-weight:${f.weight};font-size:${30 * f.k}px'>45 Main St</b>${f.name}</button>`).join('')}<button class="card font" data-k="custom"><b></b><span></span></button></div>`);
    const mine = $('[data-k=custom]', cards);
    const upload = () => pickFile('.ttf,.otf,.woff2,font/ttf,font/otf,font/woff2', async (f) => {
      if (!/\.(ttf|otf|woff2)$/i.test(f.name) || f.size > 12e6) { WL.toast('Choose a TTF, OTF or WOFF2 under 12 MB.', 'bad'); return; }
      const rec = await S.assets.put('font', f.name, new Blob([f], { type: f.type }));
      if (!(await WL.typography.loadCustom(rec.id))) { WL.toast('That font file could not be read.', 'bad'); S.assets.prune(); return; }
      S.set('type.asset', rec.id); S.set('type.font', 'custom'); S.assets.prune();
    });
    cards.onclick = (e) => {
      const k = e.target.closest('.card')?.dataset.k;
      if (!k) return;
      if (k === 'custom' && (!S.get('type.asset') || S.get('type.font') === 'custom')) upload(); else S.set('type.font', k);
    };
    bind('type', async () => {
      $$('.card', cards).forEach((b) => { const on = b.dataset.k === S.get('type.font'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
      const id = S.get('type.asset'), rec = await S.assets.get(id), ok = rec && await WL.typography.loadCustom(id);
      $('b', mine).textContent = ok ? '45 Main St' : ''; if (!ok) $('b', mine).innerHTML = ICONS.upload;
      $('b', mine).style.fontFamily = ok ? `"Wayline-${id}"` : '';
      $('span', mine).textContent = ok ? `${rec.name} (tap again to replace)` : 'Upload TTF, OTF or WOFF2';
    });
    r.append(cards, slider('type.scale', 'HUD size', 0.75, 1.5, 0.01, pct), slider('type.spacing', 'Letter spacing', -0.05, 0.2, 0.005, (v) => `${(v * 100).toFixed(1)}%`), toggle('map.hudLabels', 'Use this font for map labels'));
  }

  /* ---------- Map & display ---------- */
  function mapTab(r) {
    r.append(h('Map style', 'Mix any map with any panel colors.'), segmented('map.style', { daylight: 'Daylight', midnight: 'Midnight', atlas: 'Atlas', night: 'Night vision', y2k: 'Y2K' }, 'Map style', () => S.set('preset', 'custom')));
    r.append(h('Detail'), slider('map.routeWidth', 'Route width', 0.5, 2, 0.05, pct), slider('map.glow', 'Route glow', 0, 1, 0.05, pct), toggle('map.buildings', '3D buildings'), toggle('map.poi', 'Shops and places'), toggle('map.lanes', 'Lane markings'), toggle('nav.autoZoom', 'Zoom with speed'));
    r.append(h('Travel mode', 'Bike uses bike routes and riding times, and highlights bike paths.'), segmented('nav.mode', { car: 'Drive', bike: 'Bike' }, 'Travel mode', (m) => WL.engine.setMode(m)));
    r.append(h('Live traffic', 'Slow stretches turn yellow and heavy ones red. This needs your own key from TomTom, who then receive your route. Without a key, no traffic is shown.'), toggle('nav.traffic', 'Show live traffic'));
    const k = el('<form class="keyrow"><input class="text" type="password" autocomplete="off" spellcheck="false" maxlength="80" aria-label="TomTom key"><button class="btn main small"></button></form>'), field = $('input', k);
    const state = () => { const on = WL.traffic.ready; field.value = ''; field.placeholder = on ? 'Key saved on this device' : 'TomTom key'; $('button', k).textContent = on ? 'Remove' : 'Save'; };
    field.oninput = () => { if (field.value.trim()) $('button', k).textContent = 'Save'; else $('button', k).textContent = WL.traffic.ready ? 'Remove' : 'Save'; };
    k.onsubmit = (e) => {
      e.preventDefault();
      const v = field.value.trim();
      if (!v && !WL.traffic.ready) { field.focus(); return; }
      WL.traffic.setKey(v); state(); WL.toast(v ? 'Traffic key saved' : 'Traffic key removed');
    };
    state(); r.append(k, el('<p class="hint" style="margin-top:8px"><a href="https://developer.tomtom.com" target="_blank" rel="noopener">Get a key from TomTom</a></p>'));
    r.append(h('Units and limits'), segmented('nav.units', { auto: 'Automatic', mph: 'Miles', kmh: 'Kilometers' }, 'Units'), toggle('nav.estimate', 'Show estimated limits where none is posted'));
    r.append(h('Preferred route', 'Used for every new route you plan.'), segmented('nav.avoid', { none: 'Fastest', tolls: 'Avoid tolls', highways: 'Avoid highways' }, 'Preferred route'));
    r.append(h('Along the way'), toggle('nav.announceRegion', 'Say “Welcome to…” at state and country lines'));
    r.append(h('Car mode', 'A big-button layout for a mounted phone. The app reopens in it until you tap the exit button on the map.'), toggle('nav.carMode', 'Start in car mode', () => WL.bridge.carplay(S.get('nav.carMode'))));
    r.append(h('CarPlay display', 'Shows the driving layout at real head-unit sizes. Drag, search and drive it like the car screen.'));
    r.append(segmented('carplay.size', { '800x480': '800 × 480', '1280x720': '1280 × 720', '1920x720': '1920 × 720' }, 'Head-unit size'));
    const b = el(`<div class="btns"><button class="btn small">${ICONS.car}<span></span></button></div>`);
    const paint = () => { $('span', b).textContent = document.body.classList.contains('carplay') ? 'Exit CarPlay display' : 'Open CarPlay display'; };
    b.firstElementChild.onclick = () => { WL.bridge.carplay(!document.body.classList.contains('carplay')); };
    WL.bridge.onCarplay = paint; paint();
    r.append(b);
  }

  /* ---------- Profiles ---------- */
  function profileTab(r) {
    r.append(h('Save this setup', 'Keeps the theme, vehicle, sounds, voice and font together.'));
    const f = el('<form style="display:flex;gap:8px"><input class="text" maxlength="40" placeholder="Name, e.g. Night drives" aria-label="Profile name" required><button class="btn main small" style="flex:none">Save</button></form>');
    f.onsubmit = (e) => { e.preventDefault(); const n = $('input', f).value.trim(); if (!n) return; S.saveProfile(n); f.reset(); list(); WL.toast(`Saved “${n}”`); };
    const box = el('<div></div>');
    const safe = (n) => (n.replace(/[^\w -]+/g, '').trim() || 'theme').replace(/\s+/g, '-').toLowerCase();
    const send = async (name, look) => { WL.download(`${safe(name)}.wayline.json`, await S.exportPack(name, look)); };
    function list() {
      box.innerHTML = S.profiles().map((p, i) => `<div class="prof" data-i="${i}"><button data-a="load">${esc(p.name)}</button><button class="icon-btn" data-a="out" aria-label="Export ${esc(p.name)}">${ICONS.download}</button><button class="icon-btn" data-a="del" aria-label="Delete ${esc(p.name)}">${ICONS.trash}</button></div>`).join('') || '<p class="hint" style="margin:0">Nothing saved yet.</p>';
    }
    let armed = '';
    box.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const p = S.profiles()[+b.parentElement.dataset.i], a = b.dataset.a;
      if (a === 'load') { S.loadProfile(p.name); WL.toast(`Switched to “${p.name}”`); }
      if (a === 'out') send(p.name, p.look);
      if (a === 'del') { if (armed !== p.name) { armed = p.name; WL.toast(`Tap delete again to remove “${p.name}”`); setTimeout(() => { armed = ''; }, 3500); } else { armed = ''; S.deleteProfile(p.name); list(); } }
    };
    bind('profiles', list);
    const io = el(`<div class="btns"><button class="btn small" data-a="out">${ICONS.download}Export current</button><button class="btn small" data-a="in">${ICONS.upload}Import pack</button></div>`);
    io.onclick = (e) => {
      const a = e.target.closest('button')?.dataset.a;
      if (a === 'out') send('Wayline setup');
      if (a === 'in') pickFile('.json,application/json', async (file) => {
        try { const n = await S.importPack(await file.text()); list(); WL.toast(`Imported “${n}”`); } catch (err) { WL.toast(err.message, 'bad'); }
      });
    };
    r.append(f, h('Saved profiles'), box, h('Theme packs', 'A single .json file with your uploaded image, font and sounds inside.'), io);
    const reset = el('<div class="btns"><button class="btn small danger">Reset everything to default</button></div>');
    let sure = false;
    reset.firstElementChild.onclick = () => { if (!sure) { sure = true; WL.toast('Tap again to reset. Saved profiles are kept.'); setTimeout(() => { sure = false; }, 3500); } else { sure = false; S.reset(); } };
    r.append(h('Start over'), reset);
  }

  /* ---------- shell ---------- */
  const TABS = { theme: ['Theme', themeTab], vehicle: ['Vehicle', vehicleTab], sound: ['Sound', soundTab], type: ['Type', typeTab], map: ['Map', mapTab], profiles: ['Profiles', profileTab] };
  function show(k) {
    $$('button', tabs).forEach((b) => { const on = b.dataset.k === k; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
    $$('[role=tabpanel]', body).forEach((p) => { p.hidden = p.dataset.k !== k; });
    body.scrollTop = 0;
  }
  function build() {
    for (const [k, [name, fn]] of Object.entries(TABS)) {
      tabs.append(el(`<button role="tab" data-k="${k}">${name}</button>`));
      const p = el(`<div role="tabpanel" data-k="${k}" aria-label="${name}"></div>`);
      fn(p); body.append(p);
    }
    tabs.onclick = (e) => { if (e.target.dataset.k) show(e.target.dataset.k); };
    tabs.onkeydown = (e) => {
      const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key], all = $$('button', tabs);
      if (!d) return;
      const n = all[(all.indexOf(document.activeElement) + d + all.length) % all.length];
      n.focus(); show(n.dataset.k);
    };
    show('theme');
  }
  function toggle_(on = !app.classList.contains('studio-open')) {
    app.classList.toggle('studio-open', on);
    $('#studio').inert = !on;
    $('#r-studio').setAttribute('aria-expanded', String(on));
    WL.ui.sample(on && WL.engine.state !== 'nav');
    if (!on && document.activeElement?.closest?.('#studio')) $('#r-studio').focus();
  }
  function refresh(path) {
    for (const [p, fn] of bound) if (path === '*' || path === p || path.startsWith(`${p}.`) || p.startsWith(`${path}.`)) fn();
  }
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && app.classList.contains('studio-open')) toggle_(false); });

  WL.studio = { build, toggle: toggle_, refresh, show, get open() { return app.classList.contains('studio-open'); } };
})();
