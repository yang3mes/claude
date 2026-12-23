/* Settings, presets, saved profiles, theme packs.
   Settings live in localStorage; uploaded files (too large for it) live in IndexedDB. */
(() => {
  const KEY = 'wayline.settings', KEY_PROFILES = 'wayline.profiles', KEY_PLACES = 'wayline.places';

  /* Each preset owns colours, panel finish and map palette. */
  const PRESETS = {
    daylight: { name: 'Daylight Crisp', map: 'daylight', glow: 0,
      theme: { finish: 'matte', panel: '#FFFFFF', opacity: 0.97, text: '#101619', accent: '#0A6B4B', banner: '#0A6B4B', route: '#1C6BF2', casing: '#0C3A94' },
      puck: { color: '#1C6BF2', haloColor: '#1C6BF2' } },
    midnight: { name: 'Midnight OLED', map: 'midnight', glow: 0.75,
      theme: { finish: 'matte', panel: '#000000', opacity: 0.94, text: '#EDF1F2', accent: '#2BE0C4', banner: '#000000', route: '#2BE0C4', casing: '#07453C' },
      puck: { color: '#EDF1F2', haloColor: '#2BE0C4' } },
    atlas: { name: 'Retro Paper Atlas', map: 'atlas', glow: 0,
      theme: { finish: 'paper', panel: '#F8EFD8', opacity: 1, text: '#33261A', accent: '#8E2F1F', banner: '#23495A', route: '#23495A', casing: '#F8EFD8' },
      puck: { color: '#8E2F1F', haloColor: '#8E2F1F' } },
    night: { name: 'Tactical Night Vision', map: 'night', glow: 0.5,
      theme: { finish: 'phosphor', panel: '#041006', opacity: 0.92, text: '#86F07A', accent: '#FFB020', banner: '#041006', route: '#FFB020', casing: '#4A3000' },
      puck: { color: '#FFB020', haloColor: '#86F07A' } },
    y2k: { name: 'Y2K / Classic CarPlay', map: 'y2k', glow: 0.25,
      theme: { finish: 'gloss', panel: '#1D2530', opacity: 0.95, text: '#FFFFFF', accent: '#2F9BFF', banner: '#1F5FA8', route: '#38A6FF', casing: '#0A3A70' },
      puck: { color: '#38A6FF', haloColor: '#8FD0FF' } }
  };

  const FONTS = {
    highway: { name: 'Highway Sign', family: 'Barlow Condensed', fallback: '"Arial Narrow", sans-serif', weight: 600, k: 1.08 },
    geometric: { name: 'Geometric Sans', family: 'Jost', fallback: '"Century Gothic", Futura, sans-serif', weight: 600, k: 0.98 },
    mono: { name: 'Technical Mono', family: 'JetBrains Mono', fallback: 'Consolas, monospace', weight: 600, k: 0.84 },
    digital: { name: 'Retro Digital', family: 'VT323', fallback: '"Courier New", monospace', weight: 400, k: 1.22 },
    editorial: { name: 'Bold Editorial', family: 'Bitter', fallback: 'Rockwell, Georgia, serif', weight: 800, k: 0.88 }
  };

  const EVENTS = {
    start: 'Route started', warn: 'Turn warning', now: 'Turn now',
    over: 'Over speed limit', reroute: 'Rerouting', arrive: 'Arrived'
  };
  const PACKS = { chime: 'Clean Chime', bit: 'Retro 8-Bit', cockpit: 'Tactical Cockpit', click: 'Subtle Click' };

  const DEFAULTS = {
    preset: 'daylight',
    theme: { ...PRESETS.daylight.theme },
    map: { style: 'daylight', buildings: !WL.lite, poi: true, lanes: true, hudLabels: true, glow: 0, routeWidth: 1 },
    puck: { id: 'chevron', asset: '', scale: 1, rotation: 0, shadow: 0.45, halo: true, haloSpeed: 1, ...PRESETS.daylight.puck },
    type: { font: 'highway', asset: '', scale: 1, spacing: 0 },
    audio: {
      master: 0.8, sfx: true, pack: 'chime', tolerance: 5,
      events: Object.fromEntries(Object.keys(EVENTS).map((e) => [e, { src: 'pack', asset: '', vol: 1 }])),
      voice: { on: true, uri: '', pitch: 1, rate: 1, vol: 1 }
    },
    nav: { mode: 'car', traffic: true, units: 'auto', estimate: true, autoZoom: true, autoNight: false, muted: false, carMode: false, avoid: 'none', announceRegion: true },
    carplay: { size: '800x480' }
  };
  /* What belongs to a look (profiles and packs); units and head-unit size are personal. */
  const LOOK = ['preset', 'theme', 'map', 'puck', 'type', 'audio'];

  const RANGE = {
    'theme.opacity': [0.3, 1], 'map.glow': [0, 1], 'map.routeWidth': [0.5, 2],
    'puck.scale': [0.5, 2.5], 'puck.rotation': [-180, 180], 'puck.shadow': [0, 1], 'puck.haloSpeed': [0.3, 3],
    'type.scale': [0.75, 1.5], 'type.spacing': [-0.05, 0.2],
    'audio.master': [0, 1], 'audio.tolerance': [0, 20], 'audio.voice.pitch': [0, 2], 'audio.voice.rate': [0.5, 2], 'audio.voice.vol': [0, 1]
  };
  const ENUM = {
    preset: [...Object.keys(PRESETS), 'custom'], 'map.style': Object.keys(PRESETS),
    'theme.finish': ['matte', 'glass', 'paper', 'phosphor', 'gloss'],
    'puck.id': ['chevron', 'triangle', 'sedan', 'offroad', 'reticle', 'dot', 'custom'],
    'type.font': [...Object.keys(FONTS), 'custom'], 'audio.pack': Object.keys(PACKS),
    'nav.mode': ['car', 'bike'], 'nav.units': ['auto', 'mph', 'kmh'], 'nav.avoid': ['none', 'tolls', 'highways'], 'carplay.size': ['800x480', '1280x720', '1920x720']
  };

  const clone = (o) => JSON.parse(JSON.stringify(o));

  /** Rebuild `input` in the shape of the defaults. Anything unknown, mistyped or out of range is dropped,
      so a damaged save or a hand-edited theme pack can never break the HUD. */
  function sanitize(input, def, path = '') {
    if (def && typeof def === 'object') {
      const out = {};
      for (const k of Object.keys(def)) out[k] = sanitize(input?.[k], def[k], path ? `${path}.${k}` : k);
      return out;
    }
    if (typeof input !== typeof def) return def;
    if (typeof def === 'number') {
      if (!Number.isFinite(input)) return def;
      const r = RANGE[path] || (path.endsWith('.vol') ? [0, 1] : null);
      return r ? WL.clamp(input, r[0], r[1]) : input;
    }
    if (typeof def === 'string') {
      if (/^#/.test(def)) return /^#[0-9a-f]{6}$/i.test(input) ? input : def;
      if (ENUM[path] && !ENUM[path].includes(input)) return def;
      if (/^audio\.events\.\w+\.src$/.test(path) && !['pack', 'custom', 'off', ...Object.keys(PACKS)].includes(input)) return def;
      return input.slice(0, 300);
    }
    return input;
  }

  const readJson = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
  const writeJson = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { WL.toast('Storage is full or blocked. This change will not be remembered.', 'bad'); } };

  /* ---------- uploaded files ---------- */
  const mem = new Map();
  let dbp;
  const db = () => dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open('wayline', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('assets', { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  const tx = async (mode, fn) => {
    const d = await db();
    return new Promise((res, rej) => {
      const t = d.transaction('assets', mode), q = fn(t.objectStore('assets'));
      t.oncomplete = () => res(q.result);
      t.onerror = t.onabort = () => rej(t.error);
    });
  };
  const assets = {
    async put(kind, name, blob) {
      const rec = { id: `${kind}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, kind, name, blob };
      mem.set(rec.id, rec);
      try { await tx('readwrite', (s) => s.put(rec)); }
      catch { WL.toast('This browser blocked file storage. The upload lasts until you close the tab.', 'bad'); }
      return rec;
    },
    async get(id) {
      if (!id) return null;
      if (mem.has(id)) return mem.get(id);
      try { const rec = await tx('readonly', (s) => s.get(id)); if (rec) mem.set(id, rec); return rec || null; } catch { return null; }
    },
    /** Delete uploads no longer used by the live settings or any profile. */
    async prune() {
      const used = JSON.stringify([data, profiles]);
      try {
        for (const id of await tx('readonly', (s) => s.getAllKeys())) {
          if (!used.includes(id)) { mem.delete(id); await tx('readwrite', (s) => s.delete(id)); }
        }
      } catch { /* storage unavailable: nothing to prune */ }
    }
  };
  const blobToDataUrl = (b) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
  const dataUrlToBlob = (u) => {
    const m = /^data:([\w.+/-]*)[^,]*;base64,([A-Za-z0-9+/=]+)$/.exec(u);
    if (!m) throw new Error('bad asset');
    return new Blob([Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0))], { type: m[1] });
  };

  /* ---------- store ---------- */
  let data = sanitize(readJson(KEY, {}), DEFAULTS);
  let profiles = readJson(KEY_PROFILES, []);
  if (!Array.isArray(profiles)) profiles = [];
  let places = readJson(KEY_PLACES, {});
  const listeners = [];
  let dirty = false;
  const flush = () => { if (dirty) { dirty = false; writeJson(KEY, data); } };
  const flushSoon = WL.debounce(flush, 150); // sliders fire many times a second
  const save = () => { dirty = true; flushSoon(); };
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  const emit = (path) => { for (const fn of listeners) fn(path); };

  const get = (path) => path.split('.').reduce((o, k) => o?.[k], data);
  function set(path, value) {
    const keys = path.split('.'), last = keys.pop();
    const obj = keys.reduce((o, k) => o[k], data);
    if (obj[last] === value) return;
    obj[last] = value;
    save(); emit(path);
  }
  function replace(look) {
    const next = clone(data);
    for (const k of LOOK) if (look[k] !== undefined) next[k] = look[k];
    data = sanitize(next, DEFAULTS);
    save(); emit('*');
  }
  function applyPreset(id) {
    const p = PRESETS[id];
    replace({ preset: id, theme: { ...p.theme }, map: { ...data.map, style: p.map, glow: p.glow }, puck: { ...data.puck, ...p.puck } });
  }
  const look = () => clone(Object.fromEntries(LOOK.map((k) => [k, data[k]])));
  const assetIds = (l) => [l.puck?.asset, l.type?.asset, ...Object.values(l.audio?.events || {}).map((e) => e?.asset)].filter((x) => typeof x === 'string' && x);

  function saveProfile(name) {
    name = name.trim().slice(0, 40);
    profiles = profiles.filter((p) => p.name !== name);
    profiles.unshift({ name, look: look() });
    writeJson(KEY_PROFILES, profiles);
  }
  function deleteProfile(name) {
    profiles = profiles.filter((p) => p.name !== name);
    writeJson(KEY_PROFILES, profiles);
    assets.prune();
  }

  async function exportPack(name, l = look()) {
    const files = {};
    for (const id of new Set(assetIds(l))) {
      const rec = await assets.get(id);
      if (rec) files[id] = { kind: rec.kind, name: rec.name, data: await blobToDataUrl(rec.blob) };
    }
    return JSON.stringify({ app: 'wayline', type: 'theme-pack', version: 1, name, look: l, files }, null, 1);
  }
  async function importPack(text) {
    let pack;
    try { pack = JSON.parse(text); } catch { throw new Error('That file is not valid JSON.'); }
    if (pack?.app !== 'wayline' || pack.type !== 'theme-pack' || typeof pack.look !== 'object' || !pack.look) {
      throw new Error('That JSON file is not a Wayline theme pack.');
    }
    const l = Object.fromEntries(LOOK.map((k) => [k, sanitize(pack.look[k], DEFAULTS[k], k)]));
    const ids = {};
    for (const [id, f] of Object.entries(pack.files || {})) {
      if (!['image', 'font', 'sound'].includes(f?.kind)) continue;
      try { ids[id] = (await assets.put(f.kind, String(f.name).slice(0, 80), dataUrlToBlob(f.data))).id; } catch { /* skip a damaged file */ }
    }
    l.puck.asset = ids[l.puck.asset] || '';
    if (l.puck.id === 'custom' && !l.puck.asset) l.puck.id = 'chevron';
    l.type.asset = ids[l.type.asset] || '';
    if (l.type.font === 'custom' && !l.type.asset) l.type.font = 'highway';
    for (const e of Object.values(l.audio.events)) {
      e.asset = ids[e.asset] || '';
      if (e.src === 'custom' && !e.asset) e.src = 'pack';
    }
    replace(l);
    const name = String(pack.name || 'Imported pack').slice(0, 40);
    saveProfile(name);
    return name;
  }

  /* Another view of the app (e.g. the CarPlay screen) changed the look: follow it live. */
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) { data = sanitize(readJson(KEY, {}), DEFAULTS); emit('*'); }
    if (e.key === KEY_PLACES) places = readJson(KEY_PLACES, {});
    if (e.key === KEY_PROFILES) { profiles = readJson(KEY_PROFILES, []); emit('profiles'); }
  });

  const autoUnits = /^(en-(US|GB|LR)|my)/i.test(navigator.language || '') ? 'mph' : 'kmh';
  WL.settings = {
    get, set, on: (fn) => listeners.push(fn), applyPreset, look, replace,
    units: () => (data.nav.units === 'auto' ? autoUnits : data.nav.units),
    reset() { data = clone(DEFAULTS); save(); emit('*'); assets.prune(); },
    profiles: () => profiles, saveProfile, deleteProfile,
    loadProfile(name) { const p = profiles.find((x) => x.name === name); if (p) replace(clone(p.look)); },
    exportPack, importPack, assets,
    places: () => places,
    setPlace(k, v) { places = { ...places, [k]: v }; writeJson(KEY_PLACES, places); },
    addRecent(p) {
      const list = (places.recents || []).filter((r) => WL.distance([r.lng, r.lat], [p.lng, p.lat]) > 40);
      WL.settings.setPlace('recents', [p, ...list].slice(0, 6));
    }
  };
  Object.assign(WL, { PRESETS, FONTS, EVENTS, PACKS });
})();
