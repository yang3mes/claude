/* All artwork: interface icons, manoeuvre arrows and vehicles. Pure SVG strings. */
(() => {
  const ui = (d) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICONS = {
    search: ui('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/>'),
    close: ui('<path d="M5 5l14 14M19 5 5 19"/>'),
    back: ui('<path d="M15 5l-7 7 7 7"/>'),
    mic: ui('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>'),
    locate: ui('<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>'),
    studio: ui('<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/>'),
    sound: ui('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18.2 6.3a8 8 0 0 1 0 11.4"/>'),
    mute: ui('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'),
    route: ui('<circle cx="6" cy="18.5" r="2.3"/><circle cx="18" cy="5.5" r="2.3"/><path d="M8.3 18.5H15a3.3 3.3 0 0 0 0-6.6H9a3.2 3.2 0 0 1 0-6.4h6.7"/>'),
    north: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5 16.5 12h-9z" fill="#D8332A"/><path d="M12 21.5 7.5 12h9z" fill="currentColor" opacity=".55"/></svg>',
    plus: ui('<path d="M12 5v14M5 12h14"/>'), minus: ui('<path d="M5 12h14"/>'),
    home: ui('<path d="M4 11.2 12 4l8 7.2M6.5 9.5V20h11V9.5"/>'),
    work: ui('<rect x="3.5" y="8" width="17" height="11.5" rx="1.5"/><path d="M9 8V5h6v3M3.5 13h17"/>'),
    clock: ui('<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5.3l3.4 2"/>'),
    pin: ui('<path d="M12 21.5s7-6.3 7-11.6a7 7 0 0 0-14 0c0 5.300 7 11.600 7 11.600z"/><circle cx="12" cy="9.800" r="2.400"/>'),
    fuel: ui('<path d="M5 20.500V5a1.500 1.500 0 0 1 1.500-1.500h6A1.500 1.500 0 0 1 14 5v15.500M3.500 20.500h12M7.500 7.200h4v3.600h-4zM14 12.500h1.700a1.600 1.600 0 0 1 1.600 1.600v2.600a1.600 1.600 0 0 0 3.200 0V9l-3-3"/>'),
    charge: ui('<path d="M13 2.500 5.500 13.500H11l-1 8 8-11.500h-5.700z"/>'),
    food: ui('<path d="M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21v-7M17 14c-2.200 0-3-2-3-5s1.500-6 3-6z"/>'),
    coffee: ui('<path d="M5 9h12v6a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5zM17 10.500h1.200a2.300 2.300 0 0 1 0 4.600H17M9 3v2.500M13 3v2.500"/>'),
    parking: ui('<rect x="4" y="4" width="16" height="16" rx="2.500"/><path d="M9.800 16.500v-9H13a2.700 2.700 0 0 1 0 5.400H9.800"/>'),
    play: '<svg class="ic" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.500v15l12.500-7.500z"/></svg>',
    pause: '<svg class="ic" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6.500 5h4v14h-4zM13.500 5h4v14h-4z"/></svg>',
    bike: ui('<circle cx="5.500" cy="16" r="3.800"/><circle cx="18.500" cy="16" r="3.800"/><path d="M5.500 16 9 8.500h6L18.500 16M9 8.500l3.500 7.500L15 8.500M7.500 6.500h3M15 8.500 14 5.500h2.500"/>'),
    car: ui('<rect x="2.500" y="5" width="19" height="13" rx="2"/><path d="M6.500 5v13M10 14.500l3.800-6 3.700 6"/>'),
    upload: ui('<path d="M12 16V4.500M7 9l5-4.800L17 9M4.500 15.500v4h15v-4"/>'),
    download: ui('<path d="M12 4.500V16M7 11.300l5 4.800 5-4.800M4.500 15.500v4h15v-4"/>'),
    trash: ui('<path d="M4.500 6.500h15M9 6.500V4h6v2.500M6.500 6.500l.8 13.500h9.400l.8-13.500"/>'),
    warn: ui('<path d="M12 4 2.800 19.500h18.400zM12 10v4.500M12 17v.2"/>')
  };

  /* ---------- manoeuvre arrows ---------- */
  const man = (d, box = '0 0 64 64') => `<svg class="mv" viewBox="${box}" fill="none" stroke="currentColor" stroke-width="8" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const head = (x, y, deg, s = 1) => `<path transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${deg}) scale(${s})" d="M0-13 13.500 5h-27z" fill="currentColor" stroke="none"/>`;
  const dir = (deg, r) => [Math.sin(deg * Math.PI / 180) * r, -Math.cos(deg * Math.PI / 180) * r];

  /** Road-sign arrow: a stem from below, bending `deg` clockwise. */
  function bend(deg) {
    if (Math.abs(deg) < 8) return man(`<path d="M32 58V20"/>${head(32, 17, 0)}`);
    const sharp = Math.abs(deg) > 100, slight = Math.abs(deg) < 60;
    const sx = 32 - Math.sign(deg) * (slight ? 8 : 12), cy = slight ? 36 : sharp ? 20 : 27;
    const [ex, ey] = dir(deg, slight ? 19 : sharp ? 24 : 18);
    const [qx, qy] = dir(deg, 8);
    return man(`<path d="M${sx} 58V${cy + 8}Q${sx} ${cy} ${(sx + qx).toFixed(1)} ${(cy + qy).toFixed(1)}L${(sx + ex).toFixed(1)} ${(cy + ey).toFixed(1)}"/>${head(sx + ex, cy + ey, deg)}`);
  }
  const uturn = (left) => man(`<g ${left ? '' : 'transform="matrix(-1 0 0 1 64 0)"'}><path d="M46 58V26a13 13 0 0 0-26 0v14"/>${head(20, 43, 180)}</g>`);
  function fork(right) {
    return man(`<g ${right ? '' : 'transform="matrix(-1 0 0 1 64 0)"'}><path d="M28 40 14 14" opacity=".38"/><path d="M28 58V42Q28 36 32 31L43 18"/>${head(44, 17, 42)}</g>`);
  }
  function merge(right) {
    return man(`<g ${right ? '' : 'transform="matrix(-1 0 0 1 64 0)"'}><path d="M38 58V36" opacity=".38"/><path d="M16 56Q18 42 30 36Q38 32 38 20"/>${head(38, 17, 0)}</g>`);
  }
  function roundabout(deg) {
    const [ax, ay] = dir(deg, 12), [ex, ey] = dir(deg, 23);
    const sweep = WL.norm360(180 - deg), large = sweep > 180 ? 1 : 0;
    return man(`<circle cx="32" cy="30" r="12" opacity=".3" stroke-width="6"/><path stroke-width="7" d="M32 60V42A12 12 0 ${large} 0 ${(32 + ax).toFixed(1)} ${(30 + ay).toFixed(1)}L${(32 + ex).toFixed(1)} ${(30 + ey).toFixed(1)}"/>${head(32 + ex, 30 + ey, deg, 0.8)}`);
  }
  const arrive = man('<path d="M20 58V8" stroke-width="6"/><path d="M20 9h28l-7 10.500L48 30H20z" fill="currentColor" stroke="none"/>');
  const ANGLE = { straight: 0, 'slight right': 42, right: 90, 'sharp right': 138, 'slight left': -42, left: -90, 'sharp left': -138, none: 0 };

  function maneuver(step) {
    const m = step.modifier || 'straight', right = !/left/.test(m);
    if (step.type === 'arrive' || step.type === 'stop') return arrive;
    if (/roundabout|rotary/.test(step.type)) return roundabout(step.exitAngle ?? ANGLE[m] ?? 0);
    if (m === 'uturn') return uturn(step.side !== 'left');
    if (step.type === 'fork') return m === 'straight' ? bend(0) : fork(right);
    if (step.type === 'merge') return merge(!right);
    if (step.type === 'depart') return bend(0);
    return bend(ANGLE[m] ?? 0);
  }
  function lane(l) {
    const dirs = l.indications.map((i) => (i === 'uturn' ? -138 : ANGLE[i] ?? 0));
    const best = dirs.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0);
    return `<span class="lane${l.valid ? ' on' : ''}">${bend(l.valid && dirs.includes(0) && dirs.length > 1 ? 0 : best)}</span>`;
  }

  /* ---------- vehicles (all face north, 64 × 64) ---------- */
  const veh = (d) => `<svg viewBox="0 0 64 64" aria-hidden="true">${d}</svg>`;
  const c = 'var(--puck)';
  const VEHICLES = {
    chevron: { name: 'Navigation Arrow', svg: veh(
      `<path d="M32 5c2.400 0 4.200 1.300 5.300 3.600l18.400 40.200c2.200 4.900-2.500 9.900-7.400 7.900l-14.200-5.700a5.600 5.600 0 0 0-4.200 0l-14.200 5.700c-4.900 2-9.600-3-7.400-7.900L26.700 8.600C27.800 6.300 29.600 5 32 5z" fill="#fff"/>
       <path d="M32 9.200c1 0 1.700.6 2.200 1.600l17.700 39c1 2.200-1 4.300-3.200 3.400l-14.400-5.800a6.200 6.200 0 0 0-4.600 0l-14.400 5.800c-2.200.9-4.200-1.200-3.200-3.400l17.700-39c.5-1 1.200-1.600 2.200-1.600z" fill="${c}"/>
       <path d="M32 9.200c1 0 1.700.6 2.200 1.600l17.700 39c1 2.200-1 4.300-3.200 3.400l-14.400-5.800a6.200 6.200 0 0 0-2.300-.45z" fill="#000" opacity=".13"/>`) },
    triangle: { name: 'Retro Vector', svg: veh(
      `<path d="M32 6 54 56H10z" fill="${c}" fill-opacity=".14" stroke="${c}" stroke-width="3" stroke-linejoin="miter"/>
       <path d="M32 21 44 49H20z" fill="none" stroke="${c}" stroke-width="1.600"/>
       <path d="M32 6v15M54 56 44 49M10 56l10-7" stroke="${c}" stroke-width="1.600"/><circle cx="32" cy="41" r="2.600" fill="${c}"/>`) },
    sedan: { name: 'Luxury Sedan', svg: veh(
      `<path d="M17.500 19.500l-3.300 1.600c-.8.500-.7 2.600.3 2.700l3 .2zM46.500 19.500l3.300 1.600c.8.500.7 2.600-.3 2.700l-3 .2z" fill="${c}"/>
       <path d="M32 2.500c7.500 0 12.300 2.200 13.600 7.200C47 15 47.300 22 47.300 32s-.1 18-1.300 24.200C45 60.400 39 61.500 32 61.500S19 60.400 18 56.200C16.800 50 16.700 42 16.700 32S17 15 18.400 9.700C19.700 4.700 24.500 2.500 32 2.500z" fill="${c}"/>
       <path d="M32 2.500c7.500 0 12.300 2.200 13.600 7.200C47 15 47.300 22 47.300 32s-.1 18-1.300 24.200C45 60.400 39 61.500 32 61.500z" fill="#000" opacity=".12"/>
       <path d="M24.500 6 22.500 17M39.500 6l2 11" stroke="#000" stroke-opacity=".22" stroke-width="1"/>
       <path d="M20.200 23.500C23 19.800 27 18.600 32 18.600s9 1.200 11.800 4.900l-2.600 6.700c-2.700-1.400-6-1.900-9.200-1.900s-6.500.5-9.200 1.900z" fill="#0E1418"/>
       <path d="M22.800 47.700c2.700 1.200 6 1.700 9.200 1.700s6.500-.5 9.200-1.700l1.900 5C40.300 55 36 55.700 32 55.700S23.700 55 20.900 52.700z" fill="#0E1418"/>
       <path d="M19.300 27l2.300 5.300v11.900L19.700 49c-.6-6-.7-15-.4-22zM44.700 27l-2.300 5.300v11.900l1.900 4.800c.6-6 .7-15 .4-22z" fill="#0E1418"/>
       <path d="M25 31.500h14v13H25z" fill="#fff" opacity=".13"/>
       <path d="M20 8.500c1-2.300 3-3.500 5-4l-1 3.500zM44 8.500c-1-2.300-3-3.500-5-4l1 3.500z" fill="#FFF6D8"/>
       <path d="M18.700 56l5.300 2.700-.3 1.500c-2.500-.4-4.500-1.700-5-4.200zM45.300 56 40 58.700l.3 1.500c2.500-.4 4.500-1.700 5-4.200z" fill="#E5271B"/>`) },
    offroad: { name: 'Off-Road Rig', svg: veh(
      `<path d="M9 9h9v13H9zM46 9h9v13h-9zM9 41h9v13H9zM46 41h9v13h-9z" fill="#15181A"/>
       <path d="M9 11.500h9M9 14.500h9M9 17.500h9M46 11.500h9M46 14.500h9M46 17.500h9M9 43.500h9M9 46.500h9M9 49.500h9M46 43.500h9M46 46.500h9M46 49.500h9" stroke="#555D61" stroke-width="1"/>
       <path d="M14 4.500h36v4.200H14z" fill="#2A2F32"/><circle cx="21" cy="6.600" r="1.700" fill="#FFE9A8"/><circle cx="43" cy="6.600" r="1.700" fill="#FFE9A8"/>
       <path d="M17 9h30l2 5v41l-2 3H17l-2-3V14z" fill="${c}"/>
       <path d="M22 11h20v9H22z" fill="#000" opacity=".14"/>
       <path d="M18 22h28l-2 6H20z" fill="#0E1418"/>
       <path d="M19 30h26v23H19z" fill="#000" opacity=".2"/>
       <path d="M19 33.500h26M19 38h26M19 42.500h26M19 47h26M19 51.500h26M22 30v23M42 30v23" stroke="#1A1E20" stroke-width="1.700"/>
       <path d="M23 28.500h18v2.600H23z" fill="#F5F7F2"/>
       <circle cx="32" cy="59" r="4" fill="#15181A" stroke="#555D61"/>`) },
    reticle: { name: 'Cyber Reticle', svg: veh(
      `<g fill="none" stroke="${c}"><circle cx="32" cy="34" r="22" stroke-width="2" stroke-dasharray="26 8.560" stroke-dashoffset="13"/>
       <circle cx="32" cy="34" r="15" stroke-width="1" opacity=".6"/><path d="M32 60v-7M6 34h7M58 34h-7" stroke-width="2.400"/></g>
       <path d="M32 3 38 14H26z" fill="${c}"/><path d="M32 22l8 20-8-4.600L24 42z" fill="${c}"/>`) },
    dot: { name: 'Minimalist Dot', svg: veh(
      `<path d="M32 4l9 13a17 17 0 0 0-18 0z" fill="${c}"/><circle cx="32" cy="34" r="17" fill="#fff"/><circle cx="32" cy="34" r="12.500" fill="${c}"/>`) }
  };

  Object.assign(WL, { ICONS, VEHICLES, maneuverIcon: maneuver, laneIcon: lane });
})();
