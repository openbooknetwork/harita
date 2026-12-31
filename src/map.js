// The map engine's client: everything inside the stage. kitap's shell mounts it with a host that carries the bundle,
// the stage's elements, the current page and language, and the shell's helpers. The map's own bundle sits under
// B.harita and a page's map fields under page.harita; here H and M(page) read them. The borders, the land, the zone
// outlines and the labels are the story's base part, which arrives after the page has loaded: host.part('base')
// says when, and nothing reads them before the map is ready.
window.KITAP_ENGINE = function (host) {
const { B, el, L, T, css, colorVar, esc, $, pref, savePref, reduced, canHover, phone } = host;
const H = B.harita, ICONS = B.icons;
// the overview shows the whole extent with nothing on it
const OVERVIEW = { id: null, zones: [], routes: [], markers: [], battle: null, emblem: null, emblemNames: {}, bbox: H.extent, camera: null };
const M = p => p.id == null ? OVERVIEW : p.harita;
const here = () => M(host.here());
const lang = () => host.lang();
const legend = el.legend, story = el.story, extra = el.extra;
const fitPadding = host.padding;
// a route takes the colour of the family that travels it, else the theme's route colour
const routeVar = id => H.routes[id].color ? colorVar(H.routes[id].color) : '--route';
// the routes of one colour on a page are the legs of one march, numbered in the order the page lists them. The last
// has the full colour, the ones before it a lightness nearer the middle, where a colour keeps the most strength, the
// earlier the more: shade is that share of LEG_SHADE. A route without arrows marks a front or a border and keeps the
// full colour.
const LEG_SHADE = 0.18;
// a group the page lists in a list of its own, such as the columns of one army, is one leg
const legOf = (page, id) => { const g = page.groups?.findIndex(ids => ids.includes(id)) ?? -1; return g < 0 ? id : 'group ' + g; };
function routeLegs(page){
  const marches = {}, legs = {};
  for (const id of page.routes) {
    legs[id] = { shade: 0, n: null }; if (!H.routes[id].arrows) continue;
    const m = marches[routeVar(id)] ??= new Map(), leg = legOf(page, id); m.set(leg, [...(m.get(leg) ?? []), id]);
  }
  for (const m of Object.values(marches)) { const steps = [...m.values()]; if (steps.length > 1) steps.forEach((ids, i) => { for (const id of ids) legs[id] = { shade: (steps.length - 1 - i) / (steps.length - 1), n: i + 1 }; }); }
  return legs;
}
// #rrggbb to OKLCH and back: a leg keeps its hue and as much of its chroma as sRGB holds at its new lightness
const toLinear = c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
const toGamma = c => c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
function oklch(hex){
  const [r, g, b] = [1, 3, 5].map(i => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, bb = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  return [L, Math.hypot(a, bb), Math.atan2(bb, a)];
}
function srgb(L, C, h){
  const a = C * Math.cos(h), bb = C * Math.sin(h), l = (L + 0.3963377774 * a + 0.2158037573 * bb) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * bb) ** 3, s = (L - 0.0894841775 * a - 1.2914855480 * bb) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
}
function lighten(hex, dL){
  const [L, C, h] = oklch(hex), L2 = Math.min(0.92, Math.max(0.2, L + dL));
  let rgb = srgb(L2, C, h);
  for (let c = C; rgb.some(v => v < -0.001 || v > 1.001) && c > 0.001; c *= 0.92) rgb = srgb(L2, c, h);
  return '#' + rgb.map(v => Math.round(toGamma(Math.min(1, Math.max(0, v))) * 255).toString(16).padStart(2, '0')).join('');
}
// a route's colour on a page: a light colour darker, a dark one lighter
function legColor(id, leg){
  const c = css(routeVar(id)); if (!leg.shade) return c;
  return lighten(c, LEG_SHADE * leg.shade * (oklch(c)[0] > 0.55 ? -1 : 1));
}
// A 16 px tile in the family colour, drawn so it repeats without seams: hatch, cross or dots.
function patternImage(kind, color){
  const s = 16, c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d');
  g.strokeStyle = g.fillStyle = color; g.lineWidth = 2;
  const line = (x0, y0, x1, y1) => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  if (kind === 'hatch' || kind === 'cross') { line(0, s, s, 0); line(0, s / 2, s / 2, 0); line(s / 2, s, s, s / 2); }
  if (kind === 'cross') { line(0, 0, s, s); line(s / 2, 0, s, s / 2); line(0, s / 2, s / 2, s); }
  if (kind === 'dots') for (const [x, y] of [[s / 4, s / 4], [3 * s / 4, 3 * s / 4]]) { g.beginPath(); g.arc(x, y, 2, 0, 7); g.fill(); }
  return g.getImageData(0, 0, s, s);
}
const patternCss = family => {
  const c = `var(${colorVar(family)})`, p = B.families[family]?.pattern, hatch = a => `repeating-linear-gradient(${a}deg, ${c} 0 1.5px, transparent 1.5px 5px)`;
  const img = p === 'hatch' ? hatch(45) : p === 'cross' ? `${hatch(45)}, ${hatch(-45)}` : p === 'dots' ? `radial-gradient(${c} 1.2px, transparent 1.5px) 0 0 / 5px 5px` : 'none';
  return `background:${img}, color-mix(in srgb, ${c} ${Math.min(100, Math.round(55 * fillScale(family)))}%, transparent);border-color:${c}`;
};
const DUR = reduced ? 0 : 1400;

// ---------- shared helpers ----------
// the borders and the zone outlines come with the base part, see baseReady
let countries = null, ZONE_SHAPES = null;
function baseReady(){
  countries = topojson.feature(H.topo, H.topo.objects.countries);
  ZONE_SHAPES = Object.fromEntries(H.zoneShapes.objects.zones.geometries.map(g => [g.id, g]));
}
// the theme's land tints, picked per country by the tint index the build assigned
const landFill = () => { const tints = [...Array(8)].map((_, i) => css(`--land-${i}`).trim()); return ['match', ['get', 'tint'], ...tints.flatMap((c, i) => [i, c]), tints[0]]; };
// zone outlines come from one topology, decoded the first time a page shows the zone; a zone smaller than a pixel
// on every page that shows it has no outline in it
const ZONE_FEATURES = new Map();
function zoneFeature(id){
  const shape = ML.filled && ZONE_SHAPES[id + '~filled'] ? id + '~filled' : id;
  if (!ZONE_FEATURES.has(shape)) {
    const g = ZONE_SHAPES[shape], family = H.zones[id].family, pattern = B.families[family]?.pattern ? { pattern: true } : {};
    ZONE_FEATURES.set(shape, g ? { type:'Feature', properties:{ id, family, ...pattern }, geometry: topojson.feature(H.zoneShapes, g).geometry } : null);
  }
  return ZONE_FEATURES.get(shape);
}
// the borders and the land with their lakes filled, for a page with lakes: false; made once, when a page first asks
let DRY = null;
function dryLand(){
  if (DRY) return DRY;
  // by name, since a few countries have no id
  const filled = Object.fromEntries(topojson.feature(H.topo, H.topo.objects.filled).features.map(f => [f.properties.name, f]));
  const g = H.land.geometry, polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates, { holes, islands } = H.landLakes, gone = new Set(holes.map(h => h.join()));
  const coordinates = polys.map((p, i) => p.filter((_, r) => !gone.has(`${i},${r}`))).filter((_, i) => !islands.includes(i));
  return DRY = { countries: { ...countries, features: countries.features.map(f => filled[f.properties.name] ?? f) }, land: { ...H.land, geometry: { type:'MultiPolygon', coordinates } } };
}
// returns whether the lakes changed, and with them the shapes of the zones
function fillLakes(on){
  if (on === !!ML.filled) return false;
  ML.filled = on;
  const from = on ? dryLand() : { countries, land: H.land };
  for (const s of ['countries', 'land']) ML.map.getSource(s).setData(from[s]);
  return true;
}
const routeFeature = (id, coords) => ({ type:'Feature', properties:{ id }, geometry:{ type:'LineString', coordinates: coords } });
const sliceRoute = (coords, t) => t <= 0 ? [] : turf.lineSliceAlong(turf.lineString(coords), 0, t * turf.length(turf.lineString(coords))).geometry.coordinates;
function markerEl(m, battle){
  const el = document.createElement('div'); el.className = battle ? 'mk battle' : 'mk'; el.style.setProperty('--c', `var(${colorVar(m.color)})`);
  const im = m.image ? B.images[m.image] : null;
  const photo = im ? `<img class="ph" src="${esc(im.thumb)}" alt="${esc(L(im.caption))}" tabindex="0" data-img="${esc(m.image)}"><span class="ic badge">${ICONS[m.icon]}</span>` : `<span class="ic">${ICONS[m.icon]}</span>`;
  el.innerHTML = `<span class="wrap">${photo}</span><b>${esc(L(m.label))}</b><small>${esc(L(m.note))}</small>`;
  return el;
}
// ---------- battles ----------
const sideColor = c => !c ? 'var(--rule)' : c.startsWith('#') ? c : `var(--z-${c})`;
function battleCard(b){
  const el = document.createElement('div'); el.className = 'bc';
  const fields = s => `<dl>
    ${s.commanders.length ? `<dt>${esc(T().commanders)}</dt><dd><ul>${s.commanders.map(c => `<li>${esc(L(c))}</li>`).join('')}</ul></dd>` : ''}
    ${s.strength ? `<dt>${esc(T().strength)}</dt><dd>${esc(L(s.strength))}</dd>` : ''}
    ${s.casualties ? `<dt>${esc(T().casualties)}</dt><dd>${esc(L(s.casualties))}</dd>` : ''}</dl>`;
  const told = s => s.commanders.length || s.strength || s.casualties ? fields(s) : '';
  // once a side names its forces every side stands as a camp, under a head: stacked on a phone, an enemy without one
  // would read as one more ally
  const camps = b.sides.some(s => s.forces);
  const force = f => `<div class="force" style="--c:${sideColor(f.color)}"><h6>${esc(L(f.name))}</h6>${told(f)}</div>`;
  const camp = s => s.forces
    ? `<div class="side camp"><div class="head"><h5>${esc(L(s.name))}</h5>${told(s)}</div>${s.forces.map(force).join('')}</div>`
    : `<div class="side camp lone" style="--c:${sideColor(s.color)}"><div class="head"><h5>${esc(L(s.name))}</h5></div>${told(s) && `<div class="force">${told(s)}</div>`}</div>`;
  const side = s => camps ? camp(s) : `<div class="side" style="--c:${sideColor(s.color)}"><h5>${esc(L(s.name))}</h5>${fields(s)}</div>`;
  const pics = b.images.map(id => B.images[id]);
  // the caption sits outside the fixed height slide, else it spills under the arrows
  const pic = i => `<img src="${esc(pics[i].src)}" alt="${esc(L(pics[i].caption))}" data-img="${esc(b.images[i])}">`;
  const cap = i => esc(L(pics[i].caption));
  el.innerHTML = `<header><span class="ic">${ICONS.swords}</span><div><h4>${esc(L(b.name))}</h4><small>${esc(L(b.date))}</small></div></header>
    ${pics.length ? `<figure class="pic"><div class="slide">${pic(0)}</div><figcaption>${cap(0)}</figcaption>${pics.length > 1 ? `<div class="nav"><button type="button" data-dir="-1" aria-label="${esc(T().previous_image)}">${ICONS['chevron-left']}</button><span class="n">1 / ${pics.length}</span><button type="button" data-dir="1" aria-label="${esc(T().next_image)}">${ICONS['chevron-right']}</button></div>` : ''}</figure>` : ''}
    ${b.result ? `<div class="result"><b>${esc(T().result)}</b><span>${esc(L(b.result))}</span></div>` : ''}
    <div class="sides${camps || b.sides.length > 3 ? ' camps' : ''}">${b.sides.map(side).join('')}</div>
    ${b.source ? `<footer><a href="${esc(b.source)}" target="_blank" rel="noopener">${esc(T().source)} ${ICONS['external-link']}</a></footer>` : ''}`;
  if (pics.length > 1) { // little arrows step through the images without closing the card
    let i = 0;
    el.querySelectorAll('.nav button').forEach(btn => btn.onclick = e => { e.stopPropagation(); i = (i + Number(btn.dataset.dir) + pics.length) % pics.length; el.querySelector('.slide').innerHTML = pic(i); el.querySelector('figcaption').innerHTML = cap(i); el.querySelector('.n').textContent = `${i + 1} / ${pics.length}`; });
  }
  return el;
}
// A phone shows a battle's card at the top of the text, under the page's title, and a tap on the battle scrolls
// there. A kitap without that box, or a wider screen, shows the card on the map.
const cardInText = () => phone.matches && !!extra && !!host.showText;
function renderTextCard(page){ extra?.replaceChildren(...(page.battle ? [battleCard(H.battles[page.battle])] : [])); }
let battlePopup = null;
const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize);
// a map with room for the card beside the page's frame docks it at its end edge, a narrow one shows it above the battle
const cardBeside = () => $('map').getBoundingClientRect().width >= 700;
// the docked card: 28.5rem wide, at most half the map
const dockWidth = () => Math.min(28.5 * rem(), $('map').clientWidth / 2 - 1.429 * rem());
// the page's frame leaves the docked card its room until the reader shuts the card on this page
const cardDocked = page => !!page.battle && !cardInText() && cardBeside() && !ML.cardShut;
function openBattle(id){
  const m = ML.map; if (!m) return;
  closeBattle();
  if (cardBeside()) return dockBattle(id);
  const at = H.battles[id].lnglat;
  const popup = new maplibregl.Popup({ offset: 30, maxWidth: 'none', focusAfterOpen: false, anchor: 'bottom', closeOnClick: false }).setLngLat(at).setDOMContent(battleCard(H.battles[id])).addTo(m);
  battlePopup = popup;
  // on a map narrower than the card, the card takes the map's width, else its start is cut off
  popup.getElement().querySelector('.maplibregl-popup-content').style.maxWidth = `${$('map').clientWidth - 24}px`;
  // the card's own × closes it; that counts as the reader closing it, so the map slides back
  popup.on('close', () => { if (battlePopup !== popup) return; battlePopup = null; restoreNudge(); });
  // the map slides only if the card runs past its edge
  const place = () => {
    if (battlePopup !== popup) return;
    const r = popup.getElement().getBoundingClientRect(), s = $('map').getBoundingClientRect(), pad = 12;
    let dx = 0, dy = 0;
    if (r.top < s.top + pad) dy = r.top - (s.top + pad); else if (r.bottom > s.bottom - pad) dy = r.bottom - (s.bottom - pad);
    if (r.left < s.left + pad) dx = r.left - (s.left + pad); else if (r.right > s.right - pad) dx = r.right - (s.right - pad);
    if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
    // phones remember where the map was, to slide back when the reader closes the card
    if (matchMedia('(max-width:900px)').matches) ML.beforeNudge = m.getCenter();
    m.panBy([dx, dy], { duration: reduced ? 0 : 400 });
  };
  // the slide waits for the page's camera to land, so the two moves do not fight
  requestAnimationFrame(() => { if (m.isMoving()) m.once('moveend', place); else place(); });
}
// The docked card stands under the map tools and clears the credits at the bottom. The page's camera already left it
// room, except after the reader shut it and opens it again from the battle's marker.
function dockBattle(id){
  const dock = document.createElement('div'), top = el.tools.getBoundingClientRect().bottom - el.map.getBoundingClientRect().top + 0.571 * rem();
  dock.className = 'bc-dock'; dock.setAttribute('role', 'dialog'); dock.setAttribute('aria-label', L(H.battles[id].name));
  Object.assign(dock.style, { top: top + 'px', width: dockWidth() + 'px', maxHeight: `calc(100% - ${top}px - 3.2rem)` });
  const x = document.createElement('button'); x.type = 'button'; x.className = 'bc-close'; x.setAttribute('aria-label', T().close); x.textContent = '×';
  x.onclick = shutBattle;
  dock.append(battleCard(H.battles[id]), x);
  el.map.appendChild(dock);
  battlePopup = { docked: true, remove: () => dock.remove() };
  if (ML.cardShut) { ML.cardShut = false; camera(here(), reduced ? 0 : 600); }
}
// the reader shut the docked card: the page's frame takes the whole map again
function shutBattle(){ ML.cardShut = true; closeBattle(); camera(here(), reduced ? 0 : 600); }
// restore: the reader closed the card, so undo the slide; a page change or a new card closes without it
function closeBattle(restore = false){
  const p = battlePopup; if (!p) return;
  if (p.docked && restore) return shutBattle();
  battlePopup = null; p.remove();
  if (restore) restoreNudge(); else ML.beforeNudge = null;
}
function restoreNudge(){
  const c = ML.beforeNudge; ML.beforeNudge = null;
  if (c && ML.map) ML.map.easeTo({ center: c, duration: reduced ? 0 : 400 });
}

// ---------- terrain ----------
// The build cut elevation tiles for the story's extent at low zoom and for each page's area at the zooms it opens
// at. The map asks only for those; a refused tile makes it draw the parent tile instead.
const hasTile = (z, x, y) => (H.terrain.ranges[z] ?? []).some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
if (window.maplibregl) maplibregl.addProtocol('dem', async (params, abort) => {
  const [z, x, y] = params.url.slice('dem://'.length).split('/').map(Number);
  if (!hasTile(z, x, y)) throw new Error('no elevation tile');
  const res = await fetch(H.terrain.tiles.replace('{z}', z).replace('{x}', x).replace('{y}', y), { signal: abort.signal });
  if (!res.ok) throw new Error(`elevation tile ${z}/${x}/${y}: HTTP ${res.status}`);
  return { data: await res.arrayBuffer() };
});
const hexRgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const rgba = (hex, a) => `rgba(${hexRgb(hex).join(',')},${a})`;
// relief in the theme's colours: on light paper the shadows take the ink and lit slopes the paper, on dark paper
// the shadows go black and lit slopes take a little of the light ink
function hillPaint(){
  const paper = css('--paper'), ink = css('--ink'), [r, g, b] = hexRgb(paper), dark = 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
  return { 'hillshade-exaggeration': 0.7, 'hillshade-shadow-color': dark ? 'rgba(0,0,0,0.6)' : rgba(ink, 0.5),
    'hillshade-highlight-color': dark ? rgba(ink, 0.12) : rgba(paper, 0.55), 'hillshade-accent-color': dark ? 'rgba(0,0,0,0.3)' : rgba(ink, 0.2) };
}

// ---------- country labels ----------
// HTML over the map, so the browser shapes every script: Arabic joins right to left, Devanagari and Bengali form their
// conjuncts, Thai stacks its marks. MapLibre's own labels leave Indic scripts out. Larger countries win a collision.
const LB = { layer:null, items:[], size:0 };
const LABEL_PAD = 12; // clear pixels around each label
// the font size: 9 px at zoom 3.5, 12 px at 6, 16 px at 9
const labelSize = z => z < 6 ? 9 + (Math.max(z, 3.5) - 3.5) * 1.2 : 12 + (Math.min(z, 9) - 6) * 4 / 3;
function labelsInit(){
  LB.layer = document.createElement('div'); LB.layer.className = 'labels'; LB.layer.setAttribute('aria-hidden', 'true');
  ML.map.getCanvas().after(LB.layer); // under the markers, which MapLibre adds after the canvas
  ML.map.on('render', placeLabels);
  document.fonts?.addEventListener('loadingdone', measureLabels);
  renderLabels();
}
// a name in a script with capitals takes spaced capitals, the atlas lettering; map.css sizes the other scripts
const IDEOGRAPHS = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}]/u;
function renderLabels(){
  const l = lang();
  LB.items = [...H.labels].sort((a, b) => a.properties.rank - b.properties.rank).map(f => {
    const d = document.createElement('div'), text = f.properties[l];
    d.textContent = text; d.dir = 'auto'; d.className = text.toLocaleUpperCase(l) !== text.toLocaleLowerCase(l) ? 'caps' : IDEOGRAPHS.test(text) ? 'ideo' : '';
    return { d, at: f.geometry.coordinates, w: 0, h: 0 };
  });
  LB.layer.replaceChildren(...LB.items.map(it => it.d));
  measureLabels();
}
// each name's box per pixel of font size, so a frame places the names without reading the layout
function measureLabels(){
  if (!LB.items.length) return;
  LB.size = labelSize(ML.map.getZoom()); LB.layer.style.fontSize = LB.size + 'px';
  const range = document.createRange();
  for (const it of LB.items) { range.selectNodeContents(it.d); const r = range.getBoundingClientRect(); it.w = r.width / LB.size; it.h = r.height / LB.size; }
  placeLabels();
}
// biggest country first, a name shows when it fits inside the map and clear of the names placed before it
function placeLabels(){
  const m = ML.map, size = labelSize(m.getZoom()), { clientWidth: width, clientHeight: height } = m.getContainer(), taken = [];
  if (size !== LB.size) { LB.size = size; LB.layer.style.fontSize = size + 'px'; }
  for (const it of LB.items) {
    const p = m.project(it.at), w = it.w * size / 2, h = it.h * size / 2;
    const box = [p.x - w - LABEL_PAD, p.y - h - LABEL_PAD, p.x + w + LABEL_PAD, p.y + h + LABEL_PAD];
    const on = p.x >= w && p.y >= h && p.x + w <= width && p.y + h <= height && !taken.some(t => box[0] < t[2] && t[0] < box[2] && box[1] < t[3] && t[1] < box[3]);
    if (on) taken.push(box);
    it.d.classList.toggle('off', !on);
    it.d.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)`;
  }
}

// ---------- map ----------
const ML = { map:null, ready:false, markers:{}, legs:{}, anim:{}, drawn:{}, routeColor:{}, camera:0, zonesIn:new Set(), zoneHide:{}, cardShut:false };
function mapInit(){
  if (!window.maplibregl) { $('map').innerHTML = `<div class="fail">${esc(T().map_failed_cdn)}</div>`; return; }
  const [w, s, e, n] = H.extent;
  let m;
  try {
    m = new maplibregl.Map({
      container:'map', attributionControl:false, canvasContextAttributes:{ antialias:true }, // smooths the emblem's edges, see below
      style:{ version:8, sources:{}, layers:[{ id:'bg', type:'background', paint:{ 'background-color': css('--sea') } }] },
      bounds:[[w, s], [e, n]], minZoom:3.5, maxZoom:H.maxZoom ?? 11, dragRotate:false, touchPitch:false, keyboard:false // arrow keys step pages, never pan
    });
    m.touchZoomRotate.disableRotation(); // turning and tilting are for the 3D view, see freeCamera
  } catch (err) { // no WebGL: keep the text and navigation working without the map
    $('map').innerHTML = `<div class="fail">${esc(T().map_failed_webgl)}</div>`; return;
  }
  ML.map = m;
  CO.layer = document.createElement('div'); CO.layer.className = 'callouts';
  CO.layer.innerHTML = '<svg aria-hidden="true"></svg>'; el.map.appendChild(CO.layer); CO.svg = CO.layer.firstChild;
  // the markers have moved by the time a frame renders, so the lines follow them
  m.on('render', placeCallouts);
  m.on('resize', calloutMode);
  // a story wider than the map at zoom 3.5, such as one from Greenland to the Caspian, zooms out until its extent fits
  const fitExtent = () => m.setMinZoom(Math.min(3.5, (m.cameraForBounds([[w, s], [e, n]], { padding: fitPadding() })?.zoom ?? 3.5) - 0.2));
  fitExtent(); m.on('resize', fitExtent);
  m.on('movestart', e => { if (e.originalEvent) ML.beforeNudge = null; });
  m.on('error', e => { if (!e.sourceId?.startsWith('dem')) console.error(e.error ?? e); }); // a refused elevation tile is expected
  // pointing at a zone or a route highlights it; on touch screens a tap does, and a tap on empty map clears it
  let pending = null;
  m.on('mousemove', e => { if (!canHover.matches || !ML.ready) return; const first = !pending; pending = e; if (first) requestAnimationFrame(() => { const ev = pending; pending = null; const h = !onOverlay(ev) && hitAt(ev.point); h ? setHighlight(h.kind, h.id, ev.point) : clearHighlight(); }); });
  m.on('mouseout', () => { if (canHover.matches) clearHighlight(); });
  m.on('click', e => { if (ML.ready && !onOverlay(e) && CL.tap) { CL.tap = null; placeClashes(true); } });
  m.on('click', e => { if (canHover.matches || !ML.ready || onOverlay(e)) return; const h = hitAt(e.point); h ? setHighlight(h.kind, h.id, null) : clearHighlight(); });
  // the map's layers wait for the map and for the base part, whichever comes last
  Promise.all([new Promise(done => m.on('load', done)), host.part('base')]).then(() => {
    baseReady();
    m.setPaintProperty('bg', 'background-color', css('--sea')); // the theme may have changed while the map loaded
    m.addSource('countries', { type:'geojson', data: countries });
    m.addSource('land', { type:'geojson', data: H.land });
    m.addLayer({ id:'land', type:'fill', source:'countries', paint:{ 'fill-color': landFill() } });
    // one source shades the relief, another lifts the 3D terrain; MapLibre draws both better when they are separate
    const dem = { type:'raster-dem', tiles:['dem://{z}/{x}/{y}'], tileSize:256, encoding:'terrarium', maxzoom: H.terrain.maxzoom };
    m.addSource('dem', dem); m.addSource('dem-3d', dem);
    m.addLayer({ id:'hill', type:'hillshade', source:'dem', paint: hillPaint() });
    for (const f in B.families) if (B.families[f].pattern) m.addImage('pat-' + f, patternImage(B.families[f].pattern, css(colorVar(f))));
    // One source holds the zones on the map and one the routes, each feature styled by its properties, so MapLibre
    // keeps a few layers rather than three for every zone and route of the story. A zone's opacities and a route's
    // highlight live in the feature's state, which changes without cutting the tiles again; see fade.
    const empty = { type:'FeatureCollection', features: [] }, round = { 'line-cap':'round', 'line-join':'round' };
    m.addSource('zones', { type:'geojson', data: empty, promoteId: 'id' });
    m.addLayer({ id:'z', type:'fill', source:'zones', paint:{ 'fill-color': zoneColor(), 'fill-opacity': state('f', 0) } });
    m.addLayer({ id:'zp', type:'fill', source:'zones', filter: ['has', 'pattern'], paint:{ 'fill-pattern': ['concat', 'pat-', ['get', 'family']], 'fill-opacity': state('p', 0) } });
    m.addLayer({ id:'zl', type:'line', source:'zones', paint:{ 'line-color': zoneColor(), 'line-width': state('w', 1), 'line-opacity': state('l', 0) } });
    m.addLayer({ id:'borders', type:'line', source:'countries', paint:{ 'line-color': css('--border'), 'line-width':0.8, 'line-dasharray':[2, 2] } });
    m.addLayer({ id:'land-outline', type:'line', source:'land', paint:{ 'line-color': css('--ink'), 'line-width':1.2 } });
    // line-offset and the arrows' offset both count to the right of travel
    m.addSource('routes', { type:'geojson', data: empty, promoteId: 'id' });
    const hl = (on, off) => ['case', ['boolean', ['feature-state', 'hl'], false], on, off], offset = ['get', 'offset'];
    m.addLayer({ id:'rc', type:'line', source:'routes', layout: round, paint:{ 'line-color': css('--paper'), 'line-width': hl(8, 5), 'line-offset': offset } });
    const line = { 'line-color': ['get', 'color'], 'line-width': hl(4.5, 2.5), 'line-offset': offset };
    m.addLayer({ id:'r', type:'line', source:'routes', filter: ['!', ['get', 'dashed']], layout: round, paint: line });
    m.addLayer({ id:'r-dash', type:'line', source:'routes', filter: ['get', 'dashed'], layout: round, paint:{ ...line, 'line-dasharray':[2, 1.5] } });
    // the arrows' offset is an array, which a feature's properties cannot give: one case per offset the story uses
    const offsets = [...new Set(Object.values(H.routes).map(r => r.offset ?? 0))];
    m.addLayer({ id:'ra', type:'symbol', source:'routes', filter: ['has', 'arrow'],
      layout:{ 'symbol-placement':'line', 'symbol-spacing':70, 'icon-image': ['get', 'arrow'], 'icon-rotation-alignment':'map', 'icon-allow-overlap':true, 'icon-ignore-placement':true, 'icon-keep-upright':false,
        'icon-offset': ['match', offset, ...offsets.flatMap(o => [o, ['literal', [0, o]]]), ['literal', [0, 0]]] } });
    m.addSource('emblem', { type:'geojson', data: empty });
    // the GPU smooths the emblem's edges, since MapLibre's edge pass draws covered shapes' edges over the shapes on top
    m.addLayer({ id:'emblem', type:'fill', source:'emblem', paint:{ 'fill-color': emblemFill(), 'fill-opacity': emblemOpacity(null), 'fill-antialias': false } });
    m.addLayer({ id:'emblem-hl', type:'line', source:'emblem', filter: emblemOutline(null), paint:{ 'line-color': css('--ink'), 'line-width': 2 } });
    if (H.labels) labelsInit();
    leadersInit();
    const fronts = Object.keys(H.battles).filter(id => H.battles[id].front);
    m.addSource('fronts', { type:'geojson', data:{ type:'FeatureCollection', features: fronts.map(id => routeFeature(id, H.battles[id].front)) }, promoteId: 'id' });
    m.addLayer({ id:'bf', type:'line', source:'fronts', layout: round, paint:{ 'line-color': css('--accent'), 'line-width':3, 'line-dasharray':[1, 2], 'line-opacity': state('o', 0) } });
    ML.ready = true; mapApply(here(), true);
  });
}
// a chevron pointing along +x, the way a line symbol is turned to follow its line; drawn in the colour over a paper
// coloured outline, at twice the resolution for sharp screens, one image per colour
function arrowFor(color){ const n = 'arrow' + color; if (!ML.map.hasImage(n)) ML.map.addImage(n, arrowImage(color), { pixelRatio: 2 }); return n; }
function arrowImage(color){
  const s = 2, w = 16 * s, c = document.createElement('canvas'); c.width = w; c.height = w;
  const g = c.getContext('2d'); g.lineCap = 'round'; g.lineJoin = 'round';
  const chevron = () => { g.beginPath(); g.moveTo(5 * s, 3.5 * s); g.lineTo(11 * s, 8 * s); g.lineTo(5 * s, 12.5 * s); g.stroke(); };
  g.strokeStyle = css('--paper'); g.lineWidth = 5.5 * s; chevron();
  g.strokeStyle = color; g.lineWidth = 2.6 * s; chevron();
  return g.getImageData(0, 0, w, w);
}
function mapTheme(){
  const m = ML.map; if (!m || !ML.ready) return;
  m.setPaintProperty('bg', 'background-color', css('--sea'));
  m.setPaintProperty('land', 'fill-color', landFill());
  for (const [k, v] of Object.entries(hillPaint())) m.setPaintProperty('hill', k, v);
  m.setPaintProperty('borders', 'line-color', css('--border'));
  m.setPaintProperty('land-outline', 'line-color', css('--ink'));
  m.setPaintProperty('z', 'fill-color', zoneColor()); m.setPaintProperty('zl', 'line-color', zoneColor());
  for (const f in B.families) if (B.families[f].pattern) m.updateImage('pat-' + f, patternImage(B.families[f].pattern, css(colorVar(f))));
  m.setPaintProperty('rc', 'line-color', css('--paper'));
  routeColors(here());
  m.setPaintProperty('bf', 'line-color', css('--accent'));
  m.setPaintProperty('emblem', 'fill-color', emblemFill()); m.setPaintProperty('emblem-hl', 'line-color', css('--ink'));
}
// an emblem feature takes its family's colour in the current theme, else its own colour
function emblemFill(){
  const fallback = ['coalesce', ['get', 'color'], css('--accent')], fams = Object.keys(B.families);
  const own = fams.length ? ['match', ['get', 'family'], ...fams.flatMap(f => [f, css(colorVar(f))]), fallback] : fallback;
  // land in a battle plan takes its country's tint, and an arrow's casing the paper colour
  return ['case', ['has', 'tint'], landFill(), ['has', 'casing'], css('--paper'), own];
}
// a highlighted emblem feature keeps its colour and gains an outline, the rest of the emblem fades; a "hit" feature
// is never drawn, it only widens the area the reader can point at, such as the gaps in a row of ships. An arrow's
// casing is opaque, so it hides the arrow under it
const emblemOpacity = id => { const shown = ['case', ['has', 'casing'], 1, ['coalesce', ['get', 'opacity'], 0.92]];
  return ['case', ['to-boolean', ['get', 'hit']], 0, ['has', 'tint'], 1, id == null ? shown : ['case', ['==', ['get', 'id'], id], shown, ['min', shown, 0.3]]]; };
const emblemOutline = id => ['all', ['==', ['get', 'id'], id ?? ''], ['!', ['to-boolean', ['get', 'hit']]], ['!', ['has', 'casing']]];
// pointing at water outlines it and fades nothing: water is ground, not a side
function emblemLook(id){
  const terrain = id != null && (here().emblem?.features ?? []).some(f => f.properties.id === id && f.properties.terrain);
  ML.map.setPaintProperty('emblem', 'fill-opacity', emblemOpacity(terrain ? null : id));
  ML.map.setFilter('emblem-hl', emblemOutline(id));
}
// zone looks: off the page, on it, highlighted, or faded behind a highlighted neighbour
const ZONE_LOOK = { off: [0, 0, 0, 1], base: [0.38, 0.7, 0.9, 1], on: [0.62, 0.95, 1, 2.5], dim: [0.16, 0.3, 0.4, 1] };
// a family's opacity scales its fill in every look, against the base fill of 0.38
const fillScale = family => (B.families[family]?.opacity ?? ZONE_LOOK.base[0]) / ZONE_LOOK.base[0];
// a value from the feature's state, else the default
const state = (key, fallback) => ['coalesce', ['feature-state', key], fallback];
// a zone takes its family's colour in the current theme
function zoneColor(){
  const fams = Object.keys(B.families);
  return fams.length ? ['match', ['get', 'family'], ...fams.flatMap(f => [f, css(colorVar(f))]), css('--accent')] : css('--accent');
}
// The fader eases a feature's state from where it stands to a target, frame by frame, as MapLibre's transitions ease
// a layer's paint; MapLibre has no transition for a feature's state. FD.at holds each feature's last state.
const FD = { run: new Map(), at: new Map(), frame: 0 };
const fadeNow = (f, now) => { const t = f.ms ? Math.min(1, (now - f.t0) / f.ms) : 1, v = {}; for (const k in f.to) v[k] = f.from[k] + (f.to[k] - f.from[k]) * t; return v; };
function fade(source, id, to, ms){
  const key = source + '\n' + id, now = performance.now(), running = FD.run.get(key);
  const was = running ? fadeNow(running, now) : FD.at.get(key) ?? {}, from = {};
  for (const k in to) from[k] = was[k] ?? to[k];
  FD.run.set(key, { source, id, from, to, t0: now, ms });
  if (!ms) return fadeFrame();
  FD.frame ||= requestAnimationFrame(fadeFrame);
}
function fadeFrame(){
  FD.frame = 0; const now = performance.now();
  for (const [key, f] of FD.run) {
    const v = fadeNow(f, now); FD.at.set(key, v); ML.map.setFeatureState({ source: f.source, id: f.id }, v);
    if (now - f.t0 >= f.ms) FD.run.delete(key);
  }
  if (FD.run.size) FD.frame ||= requestAnimationFrame(fadeFrame);
}
function zonePaint(id, look, ms){
  const [base, pattern, line, width] = ZONE_LOOK[look];
  fade('zones', id, { f: Math.min(1, base * fillScale(H.zones[id].family)), p: pattern, l: line, w: width }, ms);
}
// the zones source holds the zones on the map, in the story's order
const flushZones = () => ML.map.getSource('zones').setData({ type:'FeatureCollection', features: Object.keys(H.zones).filter(id => ML.zonesIn.has(id)).map(zoneFeature).filter(Boolean) });
// a zone joins the map when a page shows it and leaves once it has faded out, so MapLibre cuts tiles only for the
// zones on the page; returns whether the zones source must change
function zoneShow(id, on){
  const shown = ML.zonesIn.has(id);
  if (on) {
    clearTimeout(ML.zoneHide[id]); delete ML.zoneHide[id];
    if (!shown) { ML.zonesIn.add(id); zonePaint(id, 'off', 0); }
    zonePaint(id, 'base', 600);
    return !shown;
  }
  if (shown && !(id in ML.zoneHide)) {
    zonePaint(id, 'off', 600);
    ML.zoneHide[id] = setTimeout(() => {
      delete ML.zoneHide[id]; ML.zonesIn.delete(id);
      ML.zoneFrame ||= requestAnimationFrame(() => { ML.zoneFrame = 0; flushZones(); }); // zones that fade together leave together
    }, 600);
  }
  return false;
}
// the routes source holds the page's routes as far as each has drawn, in its colour on the page
function flushRoutes(){
  const features = [];
  for (const id of here().routes) {
    const coords = ML.drawn[id]; if (coords.length < 2) continue;
    const r = H.routes[id], color = ML.routeColor[id], arrow = r.arrows ? { arrow: arrowFor(color) } : {};
    features.push({ type:'Feature', geometry:{ type:'LineString', coordinates: coords }, properties:{ id, color, offset: r.offset ?? 0, dashed: r.style === 'dashed', ...arrow } });
  }
  ML.map.getSource('routes').setData({ type:'FeatureCollection', features });
}
// many routes draw at once: they change the source once a frame
const drawRoutes = () => { ML.routeFrame ||= requestAnimationFrame(() => { ML.routeFrame = 0; flushRoutes(); }); };
function routeWidth(id, on){ ML.map.setFeatureState({ source: 'routes', id }, { hl: on }); }
// point: where to show the name beside the pointer; null pins it at the top of the map; label false shows none
function setHighlight(kind, id, point, label = true){
  const m = ML.map; if (!m || !ML.ready) return;
  const page = here(), k = kind + ':' + id;
  if (ML.hl !== k) {
    ML.hl = k;
    for (const z of page.zones) zonePaint(z, kind === 'zone' ? (z === id ? 'on' : 'dim') : 'base', 150);
    for (const r of page.routes) routeWidth(r, kind === 'route' && r === id);
    emblemLook(kind === 'unit' ? id : null);
    legend.querySelectorAll('.lg').forEach(b => b.setAttribute('aria-pressed', b.dataset.hl === k));
  }
  const lab = $('hl-label');
  lab.hidden = !label; if (!label) return;
  lab.textContent = L(kind === 'zone' ? H.zones[id].name : kind === 'route' ? H.routes[id].name : page.emblemNames[id]);
  lab.classList.toggle('pinned', !point);
  if (point) { lab.style.left = (point.x + 14) + 'px'; lab.style.top = (point.y + 14) + 'px'; } else { lab.style.left = ''; lab.style.top = ''; clearOfTally(lab); }
}
function clearHighlight(){
  if (!ML.hl || !ML.map) return;
  ML.hl = null; $('hl-label').hidden = true;
  const page = here();
  for (const z of page.zones) zonePaint(z, 'base', 150);
  for (const r of page.routes) routeWidth(r, false);
  emblemLook(null);
  legend.querySelectorAll('.lg').forEach(b => b.setAttribute('aria-pressed', 'false'));
}
// what lies under a point: a named emblem feature first, since it is drawn on top, then a route within a few pixels,
// since lines are thin, then the smallest zone containing the point, the most specific one; the query counts each
// route's line-offset
function hitAt(pt){
  const m = ML.map, page = here(), routes = page.routes.length ? ['r', 'r-dash'] : [];
  if (Object.keys(page.emblemNames).length) {
    const unit = m.queryRenderedFeatures([[pt.x - 3, pt.y - 3], [pt.x + 3, pt.y + 3]], { layers: ['emblem'] }).find(f => page.emblemNames[f.properties.id]);
    if (unit) return { kind: 'unit', id: unit.properties.id };
  }
  // the box grows a pixel at a time, so of two routes drawn side by side the nearer one wins
  for (let r = 0; r <= 6 && routes.length; r++) {
    const route = m.queryRenderedFeatures(r ? [[pt.x - r, pt.y - r], [pt.x + r, pt.y + r]] : [pt.x, pt.y], { layers: routes })[0];
    if (route) return { kind: 'route', id: route.properties.id };
  }
  // a zone still fading out of the last page is not under the point
  const zones = page.zones.length ? m.queryRenderedFeatures([pt.x, pt.y], { layers: ['z'] }).map(f => f.properties.id).filter(id => page.zones.includes(id)) : [];
  zones.sort((a, b) => H.zones[a].area - H.zones[b].area);
  return zones.length ? { kind: 'zone', id: zones[0] } : null;
}
const onOverlay = e => e.originalEvent?.target?.closest?.('.maplibregl-marker, .maplibregl-popup');
// The map is flat and north up until the reader picks 3D. In 3D a page tilts over the terrain with its own camera,
// else the story's. The terrain goes once the map has laid flat, so the flight down stays smooth.
let view = pref('view', ['2d', '3d'], '2d');
function camera(page, duration){
  const m = ML.map, c = view === '3d' ? page.camera ?? H.camera : null, token = ++ML.camera;
  if (c) m.setTerrain({ source:'dem-3d', exaggeration: c.exaggeration });
  else if (m.getTerrain()) m.once('moveend', () => { if (ML.camera === token) m.setTerrain(null); });
  const bearing = c ? c.bearing : 0, pitch = c ? c.pitch : 0;
  // a battle's pages may zoom closer than the story: the closer limit of the two pages holds during the flight
  const top = page.maxZoom ?? H.maxZoom ?? 11;
  m.setMaxZoom(Math.max(m.getMaxZoom(), top));
  const cam = m.cameraForBounds([[page.bbox[0], page.bbox[1]], [page.bbox[2], page.bbox[3]]], { padding: framePadding(page), bearing, pitch, maxZoom: top });
  m.flyTo({ center: cam.center, zoom: cam.zoom, bearing, pitch, duration });
  // the callouts show once the flight lands, rather than reshuffle on the way
  if (m.isMoving()) { CO.flying = true; m.once('moveend', () => { if (ML.camera === token) { CO.flying = false; placeCallouts(); } }); }
  if (!m.isMoving()) m.setMaxZoom(top); else m.once('moveend', () => { if (ML.camera === token) m.setMaxZoom(top); });
  freeCamera(!!c);
}
// in 3D the reader may turn and tilt: right drag or Ctrl drag with a mouse, two fingers on a touch screen
function freeCamera(on){
  const m = ML.map;
  for (const h of [m.dragRotate, m.touchPitch]) on ? h.enable() : h.disable();
  on ? m.touchZoomRotate.enableRotation() : m.touchZoomRotate.disableRotation();
}
function renderView(){
  for (const b of $('view').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.view === view);
}
// the page's routes and their arrows in their shades
function routeColors(page){
  const legs = routeLegs(page);
  for (const id of page.routes) {
    const c = ML.routeColor[id] = legColor(id, legs[id]);
    ML.legs[id]?.getElement().style.setProperty('--rc', c);
  }
  drawRoutes();
}
// the leg numbers, each at the start of its leg, or a little along it where a marker or another number sits on the
// start, a thirtieth of the page's width away; a number shows once its leg has drawn that far
const LEG_AT = [0, 0.04, 0.08, 0.12, 0.16, 0.2, 0.25, 0.3];
function legMarkers(page){
  for (const id in ML.legs) { ML.legs[id].remove(); delete ML.legs[id]; }
  const legs = routeLegs(page), [w, , e] = page.bbox ?? H.extent, clear = (e - w) / 30;
  const taken = [...page.markers.map(m => H.markers[m].lnglat), ...(page.battle ? [H.battles[page.battle].lnglat] : [])];
  const far = p => taken.every(q => Math.hypot((p[0] - q[0]) * Math.cos(p[1] * Math.PI / 180), p[1] - q[1]) > clear);
  for (const id of page.routes) if (legs[id].n) {
    const line = turf.lineString(H.routes[id].coordinates), len = turf.length(line);
    const spots = LEG_AT.map(t => turf.along(line, len * t).geometry.coordinates), at = spots.find(far) ?? spots[0];
    const el = document.createElement('div'); el.className = 'legno'; el.textContent = legs[id].n;
    ML.legs[id] = new maplibregl.Marker({ element: el }).setLngLat(at).addTo(ML.map); ML.legs[id].at = LEG_AT[spots.indexOf(at)]; taken.push(at);
  }
}
function mapApply(page, first){
  const m = ML.map; if (!m || !ML.ready) return;
  ML.cardShut = false;
  camera(page, first ? 0 : DUR);
  renderView();
  ML.hl = null; $('hl-label').hidden = true;
  let zonesChanged = fillLakes(page.lakes === false);
  for (const id in H.zones) zonesChanged = zoneShow(id, page.zones.includes(id)) || zonesChanged;
  if (zonesChanged) flushZones();
  m.removeFeatureState({ source: 'routes' }); // no route stays highlighted
  const fresh = page.routes.filter(id => !(id in ML.drawn)), freshLegs = [...new Set(fresh.map(id => legOf(page, id)))];
  legMarkers(page);
  for (const id in H.routes) {
    const on = page.routes.includes(id), coords = H.routes[id].coordinates;
    cancelAnimationFrame(ML.anim[id]);
    if (!on) { delete ML.drawn[id]; continue; }
    if (id in ML.drawn) { ML.drawn[id] = coords; ML.legs[id]?.getElement().classList.add('in'); continue; }
    ML.drawn[id] = [];
    const t0 = performance.now() + (first ? 0 : DUR * 0.6) + freshLegs.indexOf(legOf(page, id)) * DUR, len = DUR || 1;
    const tick = now => { const t = Math.min(1, Math.max(0, (now - t0) / len)); ML.drawn[id] = sliceRoute(coords, t); drawRoutes(); if (ML.legs[id] && t >= ML.legs[id].at) ML.legs[id].getElement().classList.add('in'); if (t < 1) ML.anim[id] = requestAnimationFrame(tick); };
    ML.anim[id] = requestAnimationFrame(tick);
  }
  routeColors(page);
  for (const id in H.battles) if (H.battles[id].front) fade('fronts', id, { o: page.battle === id ? 0.9 : 0 }, 600);
  m.getSource('emblem').setData(page.emblem ?? { type:'FeatureCollection', features: [] }); emblemLook(null);
  mapMarkers(page);
  closeBattle();
  if (page.battle && !cardInText()) { clearTimeout(ML.battleTimer); ML.battleTimer = setTimeout(() => { if (here() === page) openBattle(page.battle); }, first ? 300 : DUR * 0.8); }
}
// a ring of a blast carries its name and its distance from the centre, written where the ring is highest
function emblemTags(page){
  for (const mk of ML.tags ?? []) mk.remove();
  const km = new Intl.NumberFormat(lang(), { style:'unit', unit:'kilometer', maximumFractionDigits: 1 });
  ML.tags = (page.emblem?.features ?? []).filter(f => f.properties.tag).map(f => {
    const { id, tag } = f.properties, el = document.createElement('div'), name = id == null ? null : L(page.emblemNames[id]);
    el.className = 'emblem-tag'; el.dir = 'auto'; el.textContent = [name, km.format(tag.metres / 1000)].filter(Boolean).join(' · ');
    return new maplibregl.Marker({ element: el }).setLngLat(tag.at).addTo(ML.map);
  });
}
function mapMarkers(page, redraw){
  const m = ML.map; if (!m || !ML.ready) return;
  if (redraw) for (const id in ML.markers) { const mk = ML.markers[id]; delete ML.markers[id]; mk.getElement().classList.remove('in'); setTimeout(() => mk.remove(), 650); }
  const wanted = [...page.markers, ...(page.battle ? ['battle:' + page.battle] : [])];
  for (const id in ML.markers) if (!wanted.includes(id)) { const mk = ML.markers[id]; delete ML.markers[id]; mk.getElement().classList.remove('in'); setTimeout(() => mk.remove(), 650); }
  wanted.forEach(id => {
    if (ML.markers[id]) return;
    const isBattle = id.startsWith('battle:');
    const src = isBattle ? H.battles[id.slice(7)] : H.markers[id];
    const data = isBattle ? { icon: 'swords', color: null, image: null, label: src.name, note: src.date } : src;
    const el = markerEl(data, isBattle);
    if (!isBattle) { const wrap = el.querySelector('.wrap'); wrap.onmouseenter = () => pointMarker(id, true); wrap.onmouseleave = () => pointMarker(id, false); }
    // with callouts a tap on the icon opens its name's note; a photo opens the photo
    if (!isBattle) el.querySelector('.wrap').onclick = e => { const it = CO.items.find(i => i.id === id); if (it && !e.target.closest('[data-img]')) tapCallout(it); };
    if (isBattle) el.onclick = e => { e.stopPropagation(); cardInText() ? host.showText(extra) : openBattle(id.slice(7)); }; // the map would otherwise close the popup on the same click
    const mk = new maplibregl.Marker({ element: el, anchor:'top' }).setLngLat(src.lnglat).addTo(m);
    ML.markers[id] = mk; requestAnimationFrame(() => requestAnimationFrame(() => mk.getElement().classList.add('in')));
  });
  emblemTags(page);
  linkPlaces();
  renderCallouts(page);
  renderLeaders(page);
}
// ---------- places: a place the text names and its marker show each other ----------
// The markers the text names take the pointer, the others let it through to the zones and routes under them. A phone
// shows the text or the map, so there the places are plain text.
function linkPlaces(){
  const places = [...story.querySelectorAll('.place')], named = new Set(phone.matches ? [] : places.map(el => el.dataset.marker));
  for (const el of places) phone.matches ? el.removeAttribute('tabindex') : el.tabIndex = 0;
  for (const id in ML.markers) { const el = ML.markers[id].getElement(); el.classList.toggle('named', named.has(id)); el.classList.remove('pop'); }
}
// a marker the reader points at comes forward where another icon covers it
const popMarker = (id, on) => { ML.markers[id]?.getElement().classList.toggle('pop', on); if (on) CL.point = id; else if (CL.point === id) CL.point = null; placeClashes(); };
// pointing at a marker the text names pops it and tints its places in the text
const pointMarker = (id, on) => { popMarker(id, on); for (const el of story.querySelectorAll(`.place[data-marker="${CSS.escape(id)}"]`)) el.classList.toggle('on', on); };


// ---------- clashes: two icons that would stand on each other show one at a time ----------
// Where the icons of two markers of a page overlap on the screen, the one of the higher rank shows, and of equal
// rank the one the page lists first. A battle's swords outrank every marker. The other keeps its place, unseen,
// and the first carries a count of what waits under it. A marker comes forward when the reader points at its name
// in the text, taps a count, or zooms in until the two stand apart, and what it then covers fades behind it. It is
// worked out from the icons' places on the screen, so it holds at every zoom and every size of window.
const CL = { key: '', point: null, tap: null };
const clashRank = id => id.startsWith('battle:') ? Infinity : H.markers[id]?.rank ?? 0;
// which icons show: ids in the order they claim their place, each with its circle. Returns each id's state, '' for
// shown, 'hid' or 'dim', and under each icon that shows the ids that wait or fade behind it
function clashes(order, circle, forward){
  const state = {}, under = {}, placed = [];
  for (const id of order) {
    const c = circle[id], hit = placed.find(p => Math.hypot(p.c.x - c.x, p.c.y - c.y) < (p.c.r + c.r) * 0.85);
    if (!hit) { state[id] = ''; placed.push({ id, c, top: id }); continue; }
    // what the forward marker covers fades and still holds its place, so nothing else shows up under the pointer
    state[id] = hit.top === forward && hit.id === forward ? 'dim' : 'hid';
    (under[hit.top] ??= []).push(id);
    if (state[id] === 'dim') placed.push({ id, c, top: hit.top });
  }
  return { state, under };
}
function placeClashes(force){
  const m = ML.map; if (!m || !ML.ready) return;
  const page = here(), base = [...(page.battle ? ['battle:' + page.battle] : []), ...page.markers].filter(id => ML.markers[id]);
  if (CL.tap && !base.includes(CL.tap)) CL.tap = null;
  const forward = base.includes(CL.point) ? CL.point : CL.tap;
  const key = [m.getZoom().toFixed(2), m.getPitch().toFixed(0), m.getBearing().toFixed(0), el.map.clientWidth, el.map.clientHeight, forward, lang(), base.join()].join('|');
  if (!force && key === CL.key) return;
  CL.key = key;
  base.sort((a, b) => clashRank(b) - clashRank(a)); // a stable sort: page order within a rank
  const circle = {};
  for (const id of base) { const r = ML.markers[id].getElement().querySelector('.wrap').getBoundingClientRect(); circle[id] = { x: r.left + r.width / 2, y: r.top + r.height / 2, r: Math.max(r.width, r.height) / 2 / (ML.markers[id].getElement().classList.contains('pop') ? 1.25 : 1) }; }
  const order = forward ? [forward, ...base.filter(id => id !== forward)] : base;
  const { state, under } = clashes(order, circle, forward);
  for (const id of base) {
    const mk = ML.markers[id].getElement(), wrap = mk.querySelector('.wrap'), n = under[id]?.length ?? 0;
    mk.classList.toggle('hid', state[id] === 'hid'); mk.classList.toggle('dim', state[id] === 'dim');
    let more = wrap.querySelector(':scope > .more');
    if (!n) { more?.remove(); continue; }
    if (!more) {
      more = document.createElement('button'); more.type = 'button'; more.className = 'more'; wrap.appendChild(more);
      // a tap brings the next of the group forward, and after the last the page's own order is back
      more.onclick = e => {
        e.stopPropagation();
        const group = [id, ...more.under].sort((a, b) => base.indexOf(a) - base.indexOf(b)), next = group[(group.indexOf(id) + 1) % group.length];
        CL.tap = next === group[0] ? null : next; placeClashes(true);
      };
    }
    more.under = under[id]; more.textContent = '+' + n; more.setAttribute('aria-label', '+' + n);
  }
}

// ---------- callouts: on an upright phone the markers' names stand in bands above and below the page's area ----------
// A phone held upright has a tall map and most pages a wide area, so the camera keeps a band free above and below the
// area, and each marker's name stands in the nearer band with a line to its icon, as beden's callouts stand beside a
// body. A tap on a name or an icon shows its note; on a battle's name it shows the battle's card.
const CO = { layer: null, svg: null, items: [], open: null, flying: false, on: false };
const SVGNS = 'http://www.w3.org/2000/svg', CO_GAP = 4, CO_EDGE = 8, CO_REACH = 12, CO_LINE = 24;
const calloutsOn = () => phone.matches && el.map.clientHeight > el.map.clientWidth;
const labelled = page => [...page.markers.filter(id => L(H.markers[id]?.label)), ...(page.battle ? ['battle:' + page.battle] : [])];
// the top of the area the names may take: under the map tools, and under the tally where a phone shows it below them
const toolsBottom = () => Math.max(el.tools.getBoundingClientRect().bottom, TL.box && !TL.box.hidden ? TL.box.getBoundingClientRect().bottom : 0) - el.map.getBoundingClientRect().top + CO_EDGE;
// the shell pads its bottom by the height of what covers the map there, such as the peek card, and 24 px
const coveredBottom = () => { const p = fitPadding(); return typeof p === 'number' ? 0 : p.bottom - 24; };
// a band holds up to three rows of names, about four names to a band's row and two bands
function bandHeight(page){
  const n = labelled(page).length; if (!n) return 0;
  const row = parseFloat(getComputedStyle(document.documentElement).fontSize) * 1.45 + CO_GAP;
  return Math.min(3, Math.ceil(n / 4)) * row + CO_LINE;
}
// the frame of a page: the shell's padding, and with callouts the bands above and below, kept within 60% of the map
function framePadding(page){
  const p = fitPadding(), pad = typeof p === 'number' ? { top: p, right: p, bottom: p, left: p } : { ...p };
  // the docked card stands at the end edge: the right, or the left in a language written right to left
  if (cardDocked(page)) pad[document.documentElement.dir === 'rtl' ? 'left' : 'right'] += dockWidth() + 0.714 * rem();
  if (!calloutsOn()) return pad;
  const top = Math.max(pad.top, toolsBottom());
  const band = Math.max(0, Math.min(bandHeight(page), (el.map.clientHeight * 0.6 - top - pad.bottom) / 2));
  return { ...pad, top: top + band, bottom: pad.bottom + band };
}
// Places the names in rows along the top and bottom edges. An anchor above mid takes the top band, else the bottom
// one. In the order of their anchors, each name takes the row that keeps it nearest above or below its anchor,
// preferring rows at the edge, where neither its line crosses a name nearer the area nor its box a line from nearer the
// edge; failing that, any row with room. The rows a band has stop short of reach from its nearest icon. A band out of
// room hands the name nearest the middle to the other band while that one has room, and a name left over hides.
// anchors are { x, y, r, visible } with r the icon's radius, sizes { w, h }. Returns per anchor { x, y, from, to }
// (the name's box and its line) or null.
function bands(anchors, sizes, { width, top, bottom, mid }){
  const out = anchors.map(() => null), shown = anchors.map((a, i) => ({ ...a, i })).filter(a => a.visible);
  const lay = (list, isTop) => {
    if (!list.length) return { placed: [], left: [] };
    const h = Math.max(...list.map(a => sizes[a.i].h));
    const limit = isTop ? Math.min(...list.map(a => a.y - a.r)) - CO_REACH : Math.max(...list.map(a => a.y + a.r)) + CO_REACH;
    const rows = Array.from({ length: Math.max(0, Math.floor(((isTop ? limit - top : bottom - limit) + CO_GAP) / (h + CO_GAP))) }, () => []);
    const placed = [], left = [], hits = (x, o) => x > o.x - CO_GAP && x < o.x + o.w + CO_GAP;
    for (const a of [...list].sort((p, q) => p.x - q.x)) {
      const { w } = sizes[a.i], want = a.x - w / 2; let best = null, fallback = null;
      rows.forEach((row, r) => {
        const after = row.length ? row.at(-1).x + row.at(-1).w + 2 * CO_GAP : CO_EDGE, x = Math.max(after, Math.min(Math.max(CO_EDGE, want), width - CO_EDGE - w));
        if (x + w > width - CO_EDGE) return;
        const lx = Math.min(Math.max(a.x, x + 6), x + w - 6), score = Math.abs(x - want) + r * h;
        const clear = rows.every((o, k) => k === r || o.every(n => k > r ? !hits(lx, n) : !(n.lx > x - CO_GAP && n.lx < x + w + CO_GAP)));
        if (clear && (!best || score < best.score)) best = { r, x, w, lx, score };
        if (!fallback || score < fallback.score) fallback = { r, x, w, lx, score };
      });
      const pick = best ?? fallback; if (!pick) { left.push(a); continue; }
      rows[pick.r].push({ a, ...pick });
    }
    rows.forEach((row, r) => { for (const n of row) placed.push({ a: n.a, x: n.x, lx: n.lx, y: isTop ? top + r * (h + CO_GAP) : bottom - (r + 1) * h - r * CO_GAP, isTop }); });
    return { placed, left };
  };
  const up = shown.filter(a => a.y < mid), down = shown.filter(a => a.y >= mid);
  let t = lay(up, true), b = lay(down, false);
  for (let n = 0; n < shown.length && (t.left.length || b.left.length); n++) {
    const isTop = t.left.length > 0, from = isTop ? up : down, to = isTop ? down : up;
    const a = from.reduce((p, q) => (isTop ? q.y > p.y : q.y < p.y) ? q : p);
    if (lay([...to, a], !isTop).left.length > (isTop ? b : t).left.length) break;
    from.splice(from.indexOf(a), 1); to.push(a); t = lay(up, true); b = lay(down, false);
  }
  for (const { a, x, y, lx, isTop } of [...t.placed, ...b.placed]) {
    const { h } = sizes[a.i];
    out[a.i] = { x, y, from: [lx, isTop ? y + h : y], to: [a.x, isTop ? a.y - a.r : a.y + a.r] };
  }
  return out;
}
// the page's names, rebuilt with its markers; on a wider screen the markers carry their own
function renderCallouts(page){
  CO.items = []; CO.open = null; CO.svg.replaceChildren(); CO.layer.querySelectorAll('.co').forEach(e => e.remove());
  CO.on = calloutsOn(); el.map.classList.toggle('callouts-on', CO.on);
  if (!CO.on) return;
  for (const id of labelled(page)) {
    const mk = ML.markers[id]; if (!mk) continue;
    const battle = id.startsWith('battle:'), src = battle ? H.battles[id.slice(7)] : H.markers[id], note = L(battle ? src.date : src.note);
    const div = document.createElement('div'); div.className = 'co';
    div.innerHTML = `<b>${esc(L(battle ? src.name : src.label))}</b>${note ? `<small>${esc(note)}</small>` : ''}`;
    const line = document.createElementNS(SVGNS, 'line');
    div.style.setProperty('--c', `var(${colorVar(battle ? null : src.color)})`);
    CO.layer.appendChild(div); CO.svg.appendChild(line);
    const it = { id, battle, div, line, icon: mk.getElement().querySelector('.wrap'), note: !!note, size: null };
    div.onclick = e => { e.stopPropagation(); tapCallout(it); };
    CO.items.push(it);
  }
  measureCallouts(); placeCallouts();
}
const measureCallouts = () => { for (const it of CO.items) it.size = { w: it.div.offsetWidth, h: it.div.offsetHeight }; };
function tapCallout(it){
  if (ML.markers[it.id]?.getElement().classList.contains('hid')) { CL.tap = it.id; placeClashes(true); }
  if (it.battle) { if (cardInText()) host.showText(extra); return; }
  if (!it.note) return;
  CO.open = CO.open === it ? null : it;
  for (const i of CO.items) { i.div.classList.toggle('open', CO.open === i); i.line.classList.toggle('on', CO.open === i); }
  measureCallouts(); placeCallouts();
}
function placeCallouts(){
  if (!CO.items.length) return;
  const box = el.map.getBoundingClientRect();
  CO.layer.hidden = CO.flying || !box.width; if (CO.layer.hidden) return;
  const anchors = CO.items.map(it => {
    const r = it.icon.getBoundingClientRect(), x = r.left + r.width / 2 - box.left, y = r.top + r.height / 2 - box.top;
    return { x, y, r: r.height / 2, visible: x >= 0 && x <= box.width && y >= 0 && y <= box.height };
  });
  const top = toolsBottom(), bottom = box.height - coveredBottom() - CO_EDGE;
  bands(anchors, CO.items.map(it => it.size), { width: box.width, top, bottom, mid: (top + bottom) / 2 }).forEach((c, i) => {
    const it = CO.items[i]; it.div.hidden = !c; it.line.style.display = c ? '' : 'none'; if (!c) return;
    it.div.style.transform = `translate(${c.x}px, ${c.y}px)`;
    it.line.setAttribute('x1', c.from[0]); it.line.setAttribute('y1', c.from[1]); it.line.setAttribute('x2', c.to[0]); it.line.setAttribute('y2', c.to[1]);
  });
}
// a phone turned on its side, or a window crossing the phone width, switches between callouts and the markers' own names
function calloutMode(){
  if (!ML.map || !ML.ready || calloutsOn() === CO.on) return;
  renderCallouts(here()); camera(here(), 0);
}

// ---------- leaders: on a wider screen a name that would cover another stands aside, with a line to its icon ----------
// In page order each name keeps its place under its icon when that covers no icon, no name placed before it and none
// of the boxes over the map. Else it takes the nearest clear spot around its icon that lies nearer its own icon than
// any other, so the name reads as that icon's, and a thin line joins the two.
const LD = { svg: null, items: [] };
const LD_GAP = 6, LD_PAD = 3, LD_STEP = 18, LD_STEPS = 8;
const LD_ANGLES = [90, 270, 0, 180, 45, 135, 315, 225].map(a => a * Math.PI / 180); // below, above, right, left, then the diagonals
function leadersInit(){
  LD.svg = document.createElementNS(SVGNS, 'svg'); LD.svg.setAttribute('class', 'leaders'); LD.svg.setAttribute('aria-hidden', 'true');
  ML.map.getCanvas().after(LD.svg); // under the markers, so a line ends under the name's box
  ML.map.on('render', placeLeaders);
  ML.map.on('moveend', () => requestAnimationFrame(() => placeLeaders())); // once the map stops, the names settle in their nearest spots
  document.fonts?.addEventListener('loadingdone', () => placeLeaders()); // a loaded font changes the names' widths
}
function renderLeaders(page){
  if (!LD.svg) return;
  LD.svg.replaceChildren();
  LD.items = [...page.markers, ...(page.battle ? ['battle:' + page.battle] : [])].map(id => ML.markers[id]?.getElement()).filter(Boolean).map(mk => {
    const line = document.createElementNS(SVGNS, 'line'); LD.svg.appendChild(line);
    const note = mk.querySelector(':scope > small');
    return { mk, icon: mk.querySelector('.wrap'), name: mk.querySelector(':scope > b'), note: note?.textContent ? note : null, line, dx: 0, dy: 0 };
  });
  placeLeaders();
}
const overlaps = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
const grow = (r, p) => ({ l: r.l - p, t: r.t - p, r: r.r + p, b: r.b + p });
const moveBox = (r, dx, dy) => ({ l: r.l + dx, t: r.t + dy, r: r.r + dx, b: r.b + dy });
function shiftName(it, dx, dy){
  if (it.dx === dx && it.dy === dy) return;
  it.dx = dx; it.dy = dy; const t = dx || dy ? `translate(${dx}px, ${dy}px)` : '';
  it.name.style.transform = t; if (it.note) it.note.style.transform = t;
}
function placeLeaders(){
  if (!LD.svg) return;
  placeClashes(); // which icons show comes first: a name is placed for an icon the reader sees
  LD.svg.style.display = CO.on ? 'none' : '';
  if (CO.on) { for (const it of LD.items) { shiftName(it, 0, 0); it.mk.classList.remove('ld-short'); } return; } // the callouts carry the names on an upright phone
  const box = ML.map.getContainer().getBoundingClientRect(), W = box.width, Ht = box.height;
  const rel = r => ({ l: r.left - box.left, t: r.top - box.top, r: r.right - box.left, b: r.bottom - box.top });
  const unseen = LD.items.map(it => it.mk.classList.contains('hid'));
  const icons = LD.items.map(it => rel(it.icon.getBoundingClientRect()));
  // the boxes over the map: its tools, the tally and the legend
  const panels = [el.tools, TL.box, legend].filter(p => p && !p.hidden && p.offsetParent).map(p => rel(p.getBoundingClientRect())).filter(r => overlaps(r, { l: 0, t: 0, r: W, b: Ht }));
  const taken = [...panels];
  LD.items.forEach((it, i) => {
    const ic = icons[i], cx = (ic.l + ic.r) / 2, cy = (ic.t + ic.b) / 2, ir = (ic.b - ic.t) / 2;
    if (unseen[i] || ic.r < 0 || ic.l > W || ic.b < 0 || ic.t > Ht) { shiftName(it, 0, 0); it.line.style.display = 'none'; return; }
    // the name's box where it hangs under the icon, read without the shift it has now
    const a = moveBox(rel(it.name.getBoundingClientRect()), -it.dx, -it.dy), n = it.note ? moveBox(rel(it.note.getBoundingClientRect()), -it.dx, -it.dy) : a;
    const reach = (r, o) => Math.hypot(Math.max(o.l - r.r, r.l - o.r, 0), Math.max(o.t - r.b, r.t - o.b, 0));
    const clear = (r, aside) => r.l >= 0 && r.t >= 0 && r.r <= W && r.b <= Ht && !taken.some(t => overlaps(r, t))
      && !icons.some((o, k) => k !== i && !unseen[k] && (overlaps(r, grow(o, LD_PAD)) || aside && reach(r, o) < reach(r, ic)));
    const spot = home => {
      if (clear(home, false)) return [0, 0];
      // while the map moves a name keeps the spot it has while that stays clear, so it does not hop about
      if (ML.map.isMoving() && clear(moveBox(home, it.dx, it.dy), true)) return [it.dx, it.dy];
      const w = home.r - home.l, h = home.b - home.t;
      for (let s = 0; s <= LD_STEPS; s++) for (const ang of LD_ANGLES) {
        const x = cx + Math.cos(ang) * (ir + LD_GAP + w / 2 + s * LD_STEP), y = cy + Math.sin(ang) * (ir + LD_GAP + h / 2 + s * LD_STEP);
        const dx = Math.round(x - w / 2 - home.l), dy = Math.round(y - h / 2 - home.t);
        if (clear(moveBox(home, dx, dy), true)) return [dx, dy];
      }
      return null;
    };
    // a name and its note that find no clear spot try the name alone, and the note hides; failing that the name stays
    let home = { l: Math.min(a.l, n.l), t: Math.min(a.t, n.t), r: Math.max(a.r, n.r), b: Math.max(a.b, n.b) }, pick = spot(home), short = false;
    if (!pick && it.note) { short = true; home = a; pick = spot(a); }
    pick ??= [0, 0];
    it.mk.classList.toggle('ld-short', short);
    shiftName(it, pick[0], pick[1]);
    const at = moveBox(home, pick[0], pick[1]); taken.push(grow(at, LD_PAD));
    const moved = Math.hypot(pick[0], pick[1]) > 2;
    it.line.style.display = moved ? '' : 'none'; if (!moved) return;
    // from the icon's rim to the nearest point of the name's box
    const px = Math.min(Math.max(cx, at.l), at.r), py = Math.min(Math.max(cy, at.t), at.b), d = Math.hypot(px - cx, py - cy) || 1;
    it.line.setAttribute('x1', cx + (px - cx) / d * ir); it.line.setAttribute('y1', cy + (py - cy) / d * ir);
    it.line.setAttribute('x2', px); it.line.setAttribute('y2', py);
  });
}
// the legend's route lines in the shades of the current theme
function legendColors(page){ const legs = routeLegs(page); for (const b of legend.querySelectorAll('[data-hl^="route:"]')) b.style.setProperty('--rc', legColor(b.dataset.hl.slice(6), legs[b.dataset.hl.slice(6)])); }
// ---------- the legend: the page's zones and routes, with the colour of each ----------
function renderLegend(p){
  const legs = routeLegs(p);
  legend.innerHTML = p.zones.map(z => `<button type="button" class="lg" data-hl="zone:${esc(z)}" aria-pressed="false"><i style="${patternCss(H.zones[z].family)}"></i>${esc(L(H.zones[z].name))}</button>`).join('')
    + p.routes.map(r => `<button type="button" class="lg" data-hl="route:${esc(r)}" aria-pressed="false" style="--rc:${legColor(r, legs[r])}"><i class="r ${H.routes[r].style}${H.routes[r].arrows ? ' arrow' : ''}"></i>${legs[r].n ? `<span class="legno">${legs[r].n}</span>` : ''}${esc(L(H.routes[r].name))}</button>`).join('');
  legend.hidden = !legend.innerHTML;
  el.legendButton.hidden = legend.hidden;
}
// the places the text links take the colour of their marker's family
function colourPlaces(){
  for (const e of story.querySelectorAll('.place')) e.style.setProperty('--c', `var(${colorVar(H.markers[e.dataset.marker]?.color)})`);
}
const legendTarget = e => { const b = e.target.closest?.('.lg'); return b && b.dataset.hl.split(':'); };
legend.addEventListener('mouseover', e => { const h = legendTarget(e); if (h && canHover.matches) setHighlight(h[0], h[1], null, false); });
legend.addEventListener('mouseleave', () => { if (canHover.matches) clearHighlight(); });
legend.addEventListener('focusin', e => { const h = legendTarget(e); if (h) setHighlight(h[0], h[1], null, false); });
legend.addEventListener('focusout', e => { if (!legend.contains(e.relatedTarget)) clearHighlight(); });
legend.addEventListener('click', e => { const h = legendTarget(e); if (!h || canHover.matches) return; setHighlight(h[0], h[1], null); document.body.classList.remove('legend-open'); });
// ---------- the tally: the story's figures by the page's date, in a box at the top of the map ----------
// tally-write: test/build.test.mjs runs the lines up to the next mark by themselves
// A figure or a range from low to high, for the page's language: "12–20 million". Compact words are left out where a
// range would share one between ends it does not fit, "150–1 thousand" or "5000-9000万", and for a currency, which
// has no long ones.
function writeFigure([low, high], { currency, digits = 2 }, language){
  const full = currency || low > 0 && low < 1e4 || high > 0 && high < 1e4;
  const f = new Intl.NumberFormat(language, { maximumSignificantDigits: digits, ...(currency ? { style: 'currency', currency } : {}), ...(full ? {} : { notation: 'compact', compactDisplay: 'long' }) });
  return low === high ? f.format(low) : f.formatRange(low, high);
}
// tally-write end
// a story of one figure ships it bare, and its pages one range
const TALLY = H.tally ? H.tally.figures ?? [H.tally] : [];
const tallyOf = page => { const all = H.tally.figures ? page.tally ?? [] : [page.tally]; return TALLY.map((f, k) => all[k] && all[k][1] > 0 ? writeFigure(all[k], f, lang()) : null); };
// The box holds a row per figure, a sign that there is more, and the panel the sign opens: the notes, and on a phone
// the figures the box has no room for. Only the parts that change are written, so a screen reader reads those alone.
const TL = { box: null, year: null, rows: [], items: [], sign: null };
function tallyInit(){
  if (!TALLY.length) return;
  const box = TL.box = document.createElement('div'); box.className = 'tally'; box.hidden = true; box.classList.toggle('several', TALLY.length > 1);
  box.innerHTML = `<div class="tl-rows" aria-live="polite"><div class="tl-year"></div>${TALLY.map(() => '<div class="tl-row" aria-atomic="true"><span class="tl-label"></span> <b class="tl-figure"></b></div>').join('')}</div>`
    + `<button type="button" class="tl-sign" aria-expanded="false" aria-controls="tally-panel"><span class="tl-info">${ICONS.info}</span><span class="tl-more"><span></span>${ICONS['chevron-right']}</span></button>`
    + `<div class="tl-panel" id="tally-panel">${TALLY.map(() => '<div class="tl-item"><span class="tl-label"></span> <b class="tl-figure"></b><small class="tl-note"></small></div>').join('')}</div>`;
  TL.year = box.querySelector('.tl-year'); TL.rows = [...box.querySelectorAll('.tl-row')]; TL.items = [...box.querySelectorAll('.tl-item')];
  const sign = TL.sign = box.querySelector('.tl-sign'), panel = box.querySelector('.tl-panel');
  // a pointer that hovers shows the panel by CSS, the Tab key opens it on its way, a tap or a key press turns it.
  // A narrow window turns it by a click too: some touch screens say that they hover
  sign.addEventListener('focus', () => { if (sign.matches(':focus-visible')) openTally(true); });
  box.addEventListener('focusout', e => { if (e.relatedTarget && !box.contains(e.relatedTarget)) openTally(false); });
  box.addEventListener('click', e => { if (panel.contains(e.target) || !sign.offsetParent || canHover.matches && !phone.matches && e.detail) return; openTally(!box.classList.contains('open')); });
  box.addEventListener('keydown', e => { if (e.key === 'Escape' && box.classList.contains('open')) { openTally(false); e.stopPropagation(); } });
  document.addEventListener('pointerdown', e => { if (!box.contains(e.target)) openTally(false); });
  phone.addEventListener('change', () => renderTally(here()));
  el.map.appendChild(box);
  tallyLang();
}
const setText = (node, text) => { if (node && node.textContent !== text) node.textContent = text; };
function openTally(on){ TL.box.classList.toggle('open', on); TL.sign.setAttribute('aria-expanded', on); }
function tallyLang(){
  if (!TL.box) return;
  TALLY.forEach((f, k) => { for (const n of [TL.rows[k], TL.items[k]]) setText(n.querySelector('.tl-label'), L(f.label)); setText(TL.items[k].querySelector('.tl-note'), L(f.note));
    // the style sheet lays every value of the figure out unseen, so the box is as wide on each page as on its widest
    TL.rows[k].querySelector('.tl-figure').setAttribute('data-values', (f.values ?? []).map(v => writeFigure(v, f, lang())).join('\n')); });
  renderTally(here());
}
// a figure at 0, or one the page does not have, is left out, and a page with none has no box
function renderTally(page){
  if (!TL.box) return;
  const figures = tallyOf(page), first = figures.findIndex(Boolean), more = figures.filter(Boolean).length - 1;
  openTally(false);
  TL.box.hidden = first < 0; if (first < 0) return;
  TL.year.hidden = !page.tallyYear; if (page.tallyYear) setText(TL.year, new Intl.NumberFormat(lang(), { useGrouping: false }).format(page.tallyYear));
  figures.forEach((text, k) => {
    for (const n of [TL.rows[k], TL.items[k]]) { n.hidden = !text; n.classList.toggle('first', k === first); if (text) setText(n.querySelector('.tl-figure'), text); }
    TL.items[k].classList.toggle('noted', !!TALLY[k].note);
  });
  TL.box.classList.toggle('has-more', more > 0);
  TL.box.classList.toggle('has-note', figures.some((text, k) => text && TALLY[k].note));
  const count = more > 0 ? new Intl.NumberFormat(lang(), { signDisplay: 'always' }).format(more) : '';
  setText(TL.sign.querySelector('.tl-more span'), count);
  TL.sign.setAttribute('aria-label', (count && phone.matches ? count + ' ' : '') + T().tally_note);
}
// a name pinned at the top of the map that would cover the tally stands below it
function clearOfTally(lab){
  if (!TL.box || TL.box.hidden) return;
  const a = lab.getBoundingClientRect(), b = TL.box.getBoundingClientRect();
  if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) lab.style.top = (b.bottom - el.map.getBoundingClientRect().top + 6) + 'px';
}
// the 2D/3D switch in the stage's tool strip
function renderViewLabels(){
  el.view.setAttribute('aria-label', T().map_view);
  for (const b of el.view.querySelectorAll('button')) b.textContent = T()['view_' + b.dataset.view];
}
el.view.onclick = e => {
  const b = e.target.closest('button'); if (!b || b.dataset.view === view) return;
  view = b.dataset.view; savePref('view', view);
  clearHighlight(); renderView(); camera(here(), reduced ? 0 : 900);
};
phone.addEventListener('change', () => { linkPlaces(); if (cardInText()) closeBattle(); calloutMode(); });
renderViewLabels();
mapInit();
tallyInit();
return {
  show(page, first) { renderLegend(M(page)); renderTextCard(M(page)); colourPlaces(); renderTally(M(page)); mapApply(M(page), first); },
  lang(l) { renderViewLabels(); renderTextCard(here()); tallyLang(); if (H.labels && ML.ready) renderLabels(); renderLegend(here()); colourPlaces(); mapMarkers(here(), true); if (battlePopup && here().battle) openBattle(here().battle); },
  theme() { mapTheme(); legendColors(here()); },
  // the card opens again, so it docks or stands above the battle as the new width says
  resize() { if (ML.map && ML.ready) { ML.map.resize(); camera(here(), reduced ? 0 : 600); if (battlePopup && here().battle) openBattle(here().battle); } },
  escape() { if (TL.box) openTally(false); closeBattle(true); clearHighlight(); if (CO.open) tapCallout(CO.open); if (CL.tap) { CL.tap = null; placeClashes(true); } },
  point(id, on) { popMarker(id, on); },
  highlight(kind, id) { setHighlight(kind, id, null); },
};
};
