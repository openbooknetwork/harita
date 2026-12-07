// The main page's globe, beside the list of stories. kitap's main page adds this script and MapLibre once the page has
// loaded, and hands it a box and each story's place: the middle of the story's map. The globe turns to the story in
// hand and drops one pin on it. It has no tiles: the land is one outline of the world, in the theme's colours.
(() => {
  const home = window.KITAP_HOME, box = home?.mount;
  if (!box || !window.maplibregl || !home.config?.land) return;
  const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  // MapLibre's own stylesheet is not on the page: these are the rules a map with one marker needs
  const style = document.createElement('style');
  style.textContent = `.place .maplibregl-canvas-container,.place .maplibregl-canvas{position:absolute;inset:0;outline:none}
.place{position:relative;cursor:grab;box-shadow:0 0 0 1px var(--rule)}.place:active{cursor:grabbing}
.place .maplibregl-marker{position:absolute;top:0;left:0;will-change:transform;pointer-events:none}
.place .pin{display:block;width:1.714rem;height:2.286rem;color:var(--accent);filter:drop-shadow(0 1px 2px rgba(0,0,0,.35))}
.place .pin.drop{animation:pin-drop .32s cubic-bezier(.3,0,.6,1)}
@keyframes pin-drop{from{transform:translateY(-3.5rem);opacity:0}}
@media (prefers-reduced-motion:reduce){.place .pin.drop{animation:none}}`;
  document.head.appendChild(style);

  // The zoom at which the globe fills the box. MapLibre holds the map's scale at the centre as on a flat map, so the
  // globe's radius in pixels is 512 * 2^zoom / (2 pi cos(latitude)). Its camera stands 1.5 box heights from the
  // point in the middle and sees the globe in perspective: a radius of 0.688 of the box reaches the box's edge.
  const zoomAt = lat => Math.log2(Math.max(box.clientWidth, 120) * 0.688 * 2 * Math.PI * Math.cos(lat * Math.PI / 180) / 512);
  const START = [20, 30];
  let map;
  try {
    map = new maplibregl.Map({
      container: box, attributionControl: false, minZoom: -2, maxZoom: 4, center: START, zoom: zoomAt(START[1]),
      style: { version: 8, projection: { type: 'globe' }, sources: {}, layers: [{ id: 'sea', type: 'background', paint: { 'background-color': css('--sea') } }] },
      // the reader may turn it by hand; the page scrolls under the wheel, and the keys belong to the list
      scrollZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, dragRotate: false, touchPitch: false, touchZoomRotate: false,
    });
  } catch (err) { box.hidden = true; return; } // no WebGL: the cover and the summary stand without the globe
  map.on('error', e => console.error(e.error ?? e));

  const pinEl = document.createElement('div');
  pinEl.innerHTML = '<svg class="pin" viewBox="0 0 24 32" aria-hidden="true"><path d="M12 31C12 31 2 18.5 2 11.5a10 10 0 0 1 20 0C22 18.5 12 31 12 31z" fill="currentColor" stroke="#fff" stroke-width="1.5"/><circle cx="12" cy="11.5" r="3.6" fill="#fff"/></svg>';
  const pin = new maplibregl.Marker({ element: pinEl, anchor: 'bottom' });
  let wanted = null, ready = false, turn = 0;

  const paint = () => {
    if (!ready) return;
    map.setPaintProperty('sea', 'background-color', css('--sea'));
    map.setPaintProperty('land', 'fill-color', css('--paper-2'));
    map.setPaintProperty('coast', 'line-color', css('--border') || css('--rule'));
  };
  // the turn, then the pin: a newer story in hand stops the pin of an older one
  function go(first) {
    if (!ready || !wanted) return;
    const [lon, lat] = wanted, id = ++turn, at = Math.max(-70, Math.min(70, lat));
    const drop = () => {
      if (id !== turn) return;
      pin.setLngLat([lon, lat]).addTo(map);
      const svg = pinEl.firstChild; svg.classList.remove('drop'); void svg.getBoundingClientRect(); svg.classList.add('drop');
    };
    pin.remove();
    if (first || still.matches) { map.jumpTo({ center: [lon, at], zoom: zoomAt(at) }); drop(); return; }
    map.once('moveend', drop);
    map.easeTo({ center: [lon, at], zoom: zoomAt(at), duration: 900, essential: true });
  }
  home.view({ show(place) { const first = !wanted; wanted = place?.center ?? null; if (!wanted) { turn++; pin.remove(); return; } go(first); } });

  Promise.all([new Promise(done => map.on('load', done)), fetch(home.config.land).then(r => r.json())]).then(([, world]) => {
    // An outline that steps over the date line and back, as round Chukotka and Fiji, would fill a strip right round
    // the globe: such a ring is laid out in one piece, past 180 degrees. Antarctica's, which goes once round, stays.
    const whole = ring => {
      let off = 0; const out = [ring[0]];
      for (let i = 1; i < ring.length; i++) {
        const d = ring[i][0] + off - out[i - 1][0];
        if (d > 180) off -= 360; else if (d < -180) off += 360;
        out.push([ring[i][0] + off, ring[i][1]]);
      }
      return off ? ring : out;
    };
    const land = topojson.feature(world, world.objects.land);
    for (const f of land.features ?? [land]) {
      const g = f.geometry;
      g.coordinates = g.type === 'MultiPolygon' ? g.coordinates.map(poly => poly.map(whole)) : g.coordinates.map(whole);
    }
    map.addSource('land', { type: 'geojson', data: land });
    map.addLayer({ id: 'land', type: 'fill', source: 'land', paint: { 'fill-color': css('--paper-2'), 'fill-antialias': false } });
    // The coast is a source of lines. An outline of the land's own polygons would also draw the edges where the map
    // cuts them into tiles. The outline's own seams are left out: where it runs along the date line, and where it
    // steps from one side of the date line to the other, which would draw a ring round the globe.
    const seam = (a, b) => Math.abs(a[0] - b[0]) > 180 || (Math.abs(a[0]) > 179.9 && Math.abs(b[0]) > 179.9), lines = [];
    for (const line of topojson.mesh(world, world.objects.land).coordinates) {
      let run = [line[0]];
      for (let i = 1; i < line.length; i++) {
        if (seam(line[i - 1], line[i])) { if (run.length > 1) lines.push(run); run = []; }
        run.push(line[i]);
      }
      if (run.length > 1) lines.push(run);
    }
    map.addSource('coast', { type: 'geojson', data: { type: 'MultiLineString', coordinates: lines } });
    map.addLayer({ id: 'coast', type: 'line', source: 'coast', paint: { 'line-color': css('--border') || css('--rule'), 'line-width': 0.7 } });
    ready = true; paint(); go(true);
  }).catch(err => console.error(err));

  // the theme and the mode change the page's colours, and the box changes size with the window
  new MutationObserver(paint).observe(document.documentElement, { attributes: true });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paint);
  new ResizeObserver(() => { map.resize(); const c = map.getCenter(); map.jumpTo({ zoom: zoomAt(c.lat) }); }).observe(box);
})();
