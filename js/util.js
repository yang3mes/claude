/* Wayline – shared helpers: geometry, formatting, DOM, events.
   Classic scripts (not modules) so index.html also works straight from disk. */
window.WL = {};
(() => {
  /* iOS 15 has no rounded rectangles on canvas; the route signs need them. */
  if (!Path2D.prototype.roundRect) {
    Path2D.prototype.roundRect = function (x, y, w, h, r) {
      this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r);
      this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath();
    };
  }
  /** Older phones (iOS 15 and earlier): draw fewer pixels, and leave 3D buildings off until asked for. */
  WL.lite = !CSS.supports('color', 'color-mix(in srgb, red, blue)');
  const R = 6371008.8, RAD = Math.PI / 180;

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const norm360 = (a) => ((a % 360) + 360) % 360;
  /** Signed smallest rotation from a to b, in degrees (-180..180]. */
  const angleDiff = (a, b) => { const d = norm360(b - a); return d > 180 ? d - 360 : d; };
  /** Frame-rate independent smoothing factor. */
  const damp = (rate, dt) => 1 - Math.exp(-rate * dt);

  function distance(a, b) {
    const dLat = (b[1] - a[1]) * RAD, dLng = (b[0] - a[0]) * RAD;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function bearing(a, b) {
    const p1 = a[1] * RAD, p2 = b[1] * RAD, dl = (b[0] - a[0]) * RAD;
    return norm360(Math.atan2(Math.sin(dl) * Math.cos(p2),
      Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl)) / RAD);
  }
  function offset(p, dist, brg) {
    const d = dist / R, b = brg * RAD, la = p[1] * RAD, lo = p[0] * RAD;
    const la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(b));
    const lo2 = lo + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
    return [lo2 / RAD, la2 / RAD];
  }

  function decodePolyline(str, precision = 6) {
    const f = 10 ** precision, out = [];
    let i = 0, lat = 0, lng = 0;
    const next = () => {
      let b, shift = 0, res = 0;
      do { b = str.charCodeAt(i++) - 63; res |= (b & 31) << shift; shift += 5; } while (b >= 32);
      return res & 1 ? ~(res >> 1) : res >> 1;
    };
    while (i < str.length) { lat += next(); lng += next(); out.push([lng / f, lat / f]); }
    return out;
  }

  /** Polyline with cumulative distances, O(log n) lookups and windowed snapping. */
  class Line {
    constructor(pts) {
      this.pts = pts;
      this.cum = new Float64Array(pts.length);
      for (let i = 1; i < pts.length; i++) this.cum[i] = this.cum[i - 1] + distance(pts[i - 1], pts[i]);
      this.total = this.cum[pts.length - 1] || 0;
    }
    /** Index of the segment containing distance s. */
    indexAt(s) {
      let lo = 0, hi = this.pts.length - 2;
      while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.cum[m] <= s) lo = m; else hi = m - 1; }
      return Math.max(0, lo);
    }
    at(s) {
      s = clamp(s, 0, this.total);
      const i = this.indexAt(s), a = this.pts[i], b = this.pts[i + 1] || a;
      const len = this.cum[i + 1] - this.cum[i];
      const t = len > 0 ? (s - this.cum[i]) / len : 0;
      return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
    }
    /** Heading averaged across a short window so corners rotate instead of snapping. */
    headingAt(s, w = 7) {
      const a = this.at(s - w), b = this.at(s + w);
      return distance(a, b) > 0.3 ? bearing(a, b) : bearing(this.at(this.total - 15), this.at(this.total));
    }
    slice(s0, s1) {
      s0 = clamp(s0, 0, this.total); s1 = clamp(s1, 0, this.total);
      const out = [this.at(s0)];
      for (let i = this.indexAt(s0) + 1; i < this.pts.length && this.cum[i] < s1; i++) {
        if (this.cum[i] > s0) out.push(this.pts[i]);
      }
      out.push(this.at(s1));
      return out;
    }
    /** Nearest point on the line, optionally limited to the window [s0, s1]. */
    snap(p, s0 = 0, s1 = Infinity) {
      const kx = Math.cos(p[1] * RAD) * R * RAD, ky = R * RAD;
      const i0 = this.indexAt(Math.max(0, s0)), i1 = s1 >= this.total ? this.pts.length - 2 : this.indexAt(s1);
      let best = { d: Infinity, s: 0 };
      for (let i = i0; i <= i1; i++) {
        const a = this.pts[i], b = this.pts[i + 1];
        const ax = (a[0] - p[0]) * kx, ay = (a[1] - p[1]) * ky, bx = (b[0] - p[0]) * kx, by = (b[1] - p[1]) * ky;
        const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
        const t = l2 ? clamp(-(ax * dx + ay * dy) / l2, 0, 1) : 0;
        const d = Math.hypot(ax + dx * t, ay + dy * t);
        if (d < best.d) best = { d, s: this.cum[i] + t * (this.cum[i + 1] - this.cum[i]) };
      }
      return best;
    }
    bounds(s0 = 0) {
      let w = 180, s = 90, e = -180, n = -90;
      for (let i = this.indexAt(s0); i < this.pts.length; i++) {
        const [x, y] = this.pts[i];
        w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y);
      }
      return [[w, s], [e, n]];
    }
  }

  /** Replace sharp corners with a curve starting up to r metres before them, the way a car takes a turn. */
  function roundCorners(pts, r) {
    const out = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]], la = distance(a, b), lc = distance(b, c);
      if (la < 0.5 || lc < 0.5 || Math.abs(angleDiff(bearing(a, b), bearing(b, c))) < 8) { out.push(b); continue; }
      const ta = Math.min(r, la / 2) / la, tc = Math.min(r, lc / 2) / lc;
      const p = [lerp(b[0], a[0], ta), lerp(b[1], a[1], ta)], q = [lerp(b[0], c[0], tc), lerp(b[1], c[1], tc)];
      for (let k = 0; k <= 8; k++) { const t = k / 8, u = 1 - t; out.push([u * u * p[0] + 2 * u * t * b[0] + t * t * q[0], u * u * p[1] + 2 * u * t * b[1] + t * t * q[1]]); }
    }
    out.push(pts[pts.length - 1]);
    return out;
  }

  /* ---------- formatting ---------- */
  const MI = 1609.344, FT = 0.3048;
  const imperial = () => WL.settings.units() === 'mph';
  const fmt = {
    /** Returns [value, unit]. */
    dist(m) {
      m = Math.max(0, m);
      if (imperial()) {
        const ft = m / FT;
        if (ft < 1000) return [String(ft < 100 ? Math.round(ft / 10) * 10 : Math.round(ft / 50) * 50), 'ft'];
        const mi = m / MI;
        return [mi < 10 ? mi.toFixed(1) : String(Math.round(mi)), 'mi'];
      }
      if (m < 950) return [String(m < 100 ? Math.round(m / 10) * 10 : Math.round(m / 50) * 50), 'm'];
      return [m < 10000 ? (m / 1000).toFixed(1) : String(Math.round(m / 1000)), 'km'];
    },
    distText(m) { return fmt.dist(m).join(' '); },
    distSpoken(m) {
      if (imperial()) {
        const ft = m / FT;
        if (ft < 1000) return `${Math.max(50, Math.round(ft / 50) * 50)} feet`;
        const mi = m / MI;
        if (mi < 0.35) return 'a quarter mile';
        if (mi < 0.65) return 'half a mile';
        if (mi < 0.9) return 'three quarters of a mile';
        if (mi < 1.2) return '1 mile';
        return `${mi < 10 ? +mi.toFixed(1) : Math.round(mi)} miles`;
      }
      if (m < 950) return `${Math.max(50, Math.round(m / 50) * 50)} meters`;
      const km = m < 10000 ? +(m / 1000).toFixed(1) : Math.round(m / 1000);
      return `${km} kilometer${km === 1 ? '' : 's'}`;
    },
    speed(ms) { return Math.max(0, Math.round(imperial() ? ms * 2.236936 : ms * 3.6)); },
    speedUnit() { return imperial() ? 'mph' : 'km/h'; },
    /** Posted limits are stored in km/h; signs come in steps of 5 or 10. */
    limit(kmh) { return imperial() ? Math.round(kmh / 1.609344 / 5) * 5 : Math.round(kmh); },
    /** Returns [[value, unit], ...] */
    duration(sec) {
      const min = Math.max(0, Math.round(sec / 60));
      if (min < 1) return [['<1', 'min']];
      if (min < 60) return [[String(min), 'min']];
      return [[String(Math.floor(min / 60)), 'hr'], [String(min % 60), 'min']];
    },
    durationText(sec) { return fmt.duration(sec).map((p) => p.join(' ')).join(' '); },
    clock(ms) {
      return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    }
  };

  /* ---------- colour ---------- */
  const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const luminance = (h) => {
    const [r, g, b] = hexRgb(h).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  /** Black or white, whichever reads better on the given colour. */
  const onColor = (h) => { const l = luminance(h); return (l + 0.05) / 0.053 > 1.05 / (l + 0.05) ? '#0B0D0E' : '#FFFFFF'; };
  const mix = (a, b, t) => {
    const x = hexRgb(a), y = hexRgb(b);
    return '#' + x.map((v, i) => Math.round(lerp(v, y[i], t)).toString(16).padStart(2, '0')).join('');
  };

  /* ---------- DOM ---------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /** Write text only when it changed: the HUD runs at 10 Hz and must not cause layout for nothing. */
  const setText = (el, t) => { t = String(t); if (el._t !== t) { el._t = t; el.textContent = t; } };
  const setHtml = (el, t) => { if (el._h !== t) { el._h = t; el.innerHTML = t; } };
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  class Emitter {
    constructor() { this.map = {}; }
    on(ev, fn) { (this.map[ev] ||= []).push(fn); return this; }
    emit(ev, data) { for (const fn of this.map[ev] || []) fn(data); }
  }

  let toastTimer;
  function toast(msg, kind = '') {
    const el = $('#toast');
    el.textContent = msg;
    el.className = `show ${kind}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.className = ''; }, 3800);
  }

  function download(name, text) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  Object.assign(WL, { clamp, lerp, norm360, angleDiff, damp, distance, bearing, offset, decodePolyline, Line, roundCorners,
    fmt, luminance, onColor, mix, hexRgb, $, $$, esc, setText, setHtml, debounce, Emitter, toast, download, MI, FT });
})();
