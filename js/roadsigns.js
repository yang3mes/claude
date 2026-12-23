/* Stop and yield signs from real OpenStreetMap data, fetched around the car through the Overpass API and drawn where
   they actually stand. Only genuine highway=stop / highway=give_way nodes are shown; nothing is ever invented. */
(() => {
  const API = 'https://overpass-api.de/api/interpreter';
  const MINZOOM = 15.5, REACH = 900, RENEW = 450; // metres

  const build = (nodes) => ({ type: 'FeatureCollection', features: nodes.map((n) => ({
    type: 'Feature', properties: { net: n.tags.highway === 'give_way' ? 'YIELD' : 'STOP' },
    geometry: { type: 'Point', coordinates: [n.lon, n.lat] } })) });

  function attach(map) {
    let at = null, busy = false, wait = 0;
    async function check() {
      if (busy || Date.now() < wait || document.hidden || map.getZoom() < MINZOOM - 0.3) return;
      const c = map.getCenter(), here = [c.lng, c.lat];
      if (at && WL.distance(at, here) < RENEW) return;
      // While driving, look a little ahead so a sign is on the map before the car reaches it.
      const mid = WL.engine?.navigating ? WL.offset(here, 400, WL.engine.pos?.heading || 0) : here;
      const dLat = REACH / 111000, dLng = dLat / Math.cos(mid[1] * Math.PI / 180);
      const area = [mid[1] - dLat, mid[0] - dLng, mid[1] + dLat, mid[0] + dLng].map((v) => v.toFixed(4)).join(',');
      busy = true;
      try {
        const ctl = new AbortController(); setTimeout(() => ctl.abort(), 20000); // AbortSignal.timeout needs iOS 16
        const r = await fetch(API, { method: 'POST', signal: ctl.signal, body: new URLSearchParams({
          data: `[out:json][timeout:15];node[highway~"^(stop|give_way)$"](${area});out;` }) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const j = await r.json();
        map.getSource('roadsigns').setData(build(j.elements.filter((n) => n.lat != null && n.tags)));
        at = mid; wait = Date.now() + 8000;
      } catch { wait = Date.now() + 60000; } // signs are a nicety: keep the map as it is and try again later
      busy = false;
    }
    map.on('moveend', check);
    setInterval(check, 3000);
  }

  WL.roadsigns = { attach, build, EMPTY: { type: 'FeatureCollection', features: [] }, MINZOOM };
})();
