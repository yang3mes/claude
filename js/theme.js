/* Turns settings into CSS variables and loads fonts, including uploaded ones. */
(() => {
  const S = WL.settings, F = WL.FONTS, root = document.documentElement;
  const contrast = (a, b) => { const x = WL.luminance(a), y = WL.luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

  function applyTheme() {
    const t = S.get('theme'), set = (k, v) => root.style.setProperty(k, v);
    set('--panel', WL.hexRgb(t.panel).join(' '));
    set('--panel-a', t.opacity);
    set('--panel-solid', t.panel);
    set('--text', t.text);
    set('--text-rgb', WL.hexRgb(t.text).join(' '));
    set('--accent', t.accent);
    set('--on-accent', WL.onColor(t.accent));
    set('--banner', t.banner);
    set('--banner-rgb', WL.hexRgb(t.banner).join(' '));
    // Keep the chosen text colour on the banner when it is readable there; otherwise fall back to black or white.
    set('--on-banner', contrast(t.text, t.banner) >= 4.5 ? t.text : WL.onColor(t.banner));
    set('--route', t.route);
    root.dataset.finish = t.finish;
    root.style.colorScheme = WL.luminance(t.panel) > 0.4 ? 'light' : 'dark';
    WL.$('meta[name=theme-color]').content = WL.mapStyle.PALETTES[S.get('map.style')].land;
  }

  const loaded = new Map(); // asset id → css family
  function family(t = S.get('type')) {
    return t.font === 'custom' && loaded.has(t.asset) ? loaded.get(t.asset) : (F[t.font] || F.highway).family;
  }
  async function loadCustom(id) {
    if (loaded.has(id)) return true;
    const rec = await S.assets.get(id);
    if (!rec) return false;
    const name = `Wayline-${id}`;
    try {
      const face = await new FontFace(name, await rec.blob.arrayBuffer()).load(); // the scripted form of @font-face
      document.fonts.add(face);
      loaded.set(id, name);
      return true;
    } catch { return false; }
  }
  async function applyType() {
    const t = S.get('type');
    if (t.font === 'custom' && !(await loadCustom(t.asset))) WL.toast('The uploaded font could not be loaded. Showing Highway Sign instead.', 'bad');
    const custom = t.font === 'custom' && loaded.has(t.asset), f = custom ? { fallback: 'sans-serif', weight: 400, k: 1 } : F[t.font] || F.highway;
    root.style.setProperty('--hud-font', `"${family(t)}", ${f.fallback}`);
    root.style.setProperty('--hud-weight', f.weight);
    root.style.setProperty('--hud-k', (f.k * t.scale).toFixed(3));
    root.style.setProperty('--hud-ls', `${t.spacing}em`);
  }
  /** MapLibre reads the weight of locally drawn labels from the first name in the stack, so that name carries only the weight. */
  function mapFont() {
    const t = S.get('type'), w = t.font === 'custom' ? 400 : (F[t.font] || F.highway).weight;
    return `${w >= 800 ? 'Label extra bold' : w >= 600 ? 'Label semibold' : 'Label regular'},${family(t)}`;
  }
  /** Canvas-drawn map labels need the face ready before the first glyph is rasterised. */
  async function ready() {
    await applyType();
    const wait = document.fonts.load(`${root.style.getPropertyValue('--hud-weight')} 24px "${family()}"`).catch(() => {});
    await Promise.race([wait, new Promise((r) => setTimeout(r, 2500))]);
  }

  WL.typography = { family, mapFont, applyType, loadCustom, ready };
  WL.applyTheme = applyTheme;
})();
