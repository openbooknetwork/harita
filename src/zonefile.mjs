// The files a story's cleaned zones are kept in, .cache/kitap/stories/<story>/: `zones-<key>.topo.json` for each state
// of the inputs, so two checks at once of a story in two states keep each other's work, and `zones.topo.json`, a copy
// of the state used last, for the tools that read it. A file is TopoJSON: an edge that several zones share stands once,
// as an arc. No number is rounded, and the shapes come back byte for byte. Nothing here shapes a zone, so this file is
// no part of the zones' key: see clean.mjs.
//
// Up to 0.20.3 each zone stood in full, in `zones-<key>.json` and `zones.json`. Such a file is still read, and taken
// over in the new form, so no story is cleaned again for the change.
//
// All the shapes of a story as one string come near the longest one V8 holds, 536,870,888 characters: the largest story
// had 467 million. So the text is made, compared and written in pieces, never as one string of every zone in full.
import fs from 'fs';
import path from 'path';
import * as ts from 'topojson-server';

const FORMAT = 1, S = JSON.stringify;

// --- the form: arcs, and for each ring the place where it started ---
// The points of a ring from its arcs, ~i being arc i from its end to its start. Zones share their points: a reader
// that changes one in place would change it in every zone.
function joined(arcs, line) {
  const ring = [];
  for (const i of line) {
    const arc = arcs[i < 0 ? ~i : i], n = arc.length;
    for (let k = ring.length ? 1 : 0; k < n; k++) ring.push(arc[i < 0 ? n - 1 - k : k]);
  }
  return ring;
}
// topojson turns a ring so that it starts where arcs meet; this turns it back to start at its point number start
const turned = (ring, start) => start ? ring.slice(start, -1).concat(ring.slice(0, start + 1)) : ring;
// The start that turns `ring` into `drawn`, or -1 where none does. The whole ring is compared, since a ring may pass
// its first point twice.
function startOf(ring, drawn) {
  const n = drawn.length - 1, same = (a, b) => a[0] === b[0] && a[1] === b[1];
  if (ring.length !== drawn.length) return -1;
  for (let s = 0; s < n; s++) {
    let k = 0;
    while (k <= n && same(ring[(s + k) % n], drawn[k])) k++;
    if (k > n) return s;
  }
  return -1;
}
const isArea = g => g?.type === 'Polygon' || g?.type === 'MultiPolygon';
const polygons = (type, parts) => type === 'Polygon' ? [parts] : parts;
// a zone's feature from its entry in the file. An entry with no type holds the feature in full.
function featureOf({ type, arcs: lines, starts, feature }, arcs) {
  if (!type) return feature;
  const parts = polygons(type, lines).map((rings, p) => rings.map((line, r) => turned(joined(arcs, line), polygons(type, starts)[p][r])));
  return { ...feature, geometry: { type, coordinates: type === 'Polygon' ? parts[0] : parts } };
}

// The text of a file for { key, shapes, lines }, as a list of pieces to write one after the other. Each zone is read
// back from the very text that is written and compared with the one that came in. One that differs, or that topojson
// cannot take, is written in full: a case nobody thought of costs space, and never a wrong shape.
export function encode({ key, shapes, lines }) {
  const zones = Object.entries(shapes), areas = zones.filter(([, f]) => isArea(f?.geometry));
  let texts = [], cut = new Map();
  try {
    const topo = ts.topology({ zones: { type: 'GeometryCollection', geometries: areas.map(([, f]) => ({ type: f.geometry.type, coordinates: f.geometry.coordinates })) } });
    texts = topo.arcs.map(arc => S(arc));
    cut = new Map(areas.map(([id], i) => [id, topo.objects.zones.geometries[i].arcs]));
  } catch { /* every zone in full */ }
  const arcs = texts.map(text => JSON.parse(text));
  const inArcs = (id, feature) => {
    try {
      const { type, coordinates } = feature.geometry, outline = cut.get(id), drawn = polygons(type, coordinates);
      const found = polygons(type, outline).map((rings, p) => rings.map((line, r) => startOf(joined(arcs, line), drawn[p][r])));
      const text = S({ type, id, arcs: outline, starts: type === 'Polygon' ? found[0] : found, feature: { ...feature, geometry: null } });
      return S(featureOf(JSON.parse(text), arcs)) === S(feature) ? text : null;
    } catch { return null; }
  };
  const pieces = [`{"type":"Topology","format":${FORMAT},"key":${S(key)},"lines":${S(lines)},"arcs":[`];
  texts.forEach((text, i) => pieces.push(i ? ',' + text : text));
  pieces.push('],"objects":{"zones":{"type":"GeometryCollection","geometries":[');
  zones.forEach(([id, feature], i) => pieces.push((i ? ',' : '') + ((cut.has(id) && inArcs(id, feature)) || S({ type: null, id, feature }))));
  pieces.push(']}}}');
  return pieces;
}

// { key, shapes, lines } from the text of a file. A text of another form throws.
export function decode(text) {
  const { format, key, lines, arcs, objects } = JSON.parse(text);
  if (format !== FORMAT) throw new Error(`zones in the format ${format}, where harita reads ${FORMAT}`);
  return { key, shapes: Object.fromEntries(objects.zones.geometries.map(z => [z.id, featureOf(z, arcs)])), lines };
}

// --- the files of a story ---
const ZONE_STATES = 8, ARCS = '.topo.json', FULL = '.json';
const stateFile = (folder, key, form) => path.join(folder, `zones-${String(key).slice(0, 20)}${form}`);
const timeOf = file => fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? -Infinity;
// a file that is missing, damaged, of another form or of another key counts as none
function read(file, key, parse) {
  try { const found = parse(fs.readFileSync(file, 'utf8')); return found?.key === key && found.shapes && found.lines ? found : null; } catch { return null; }
}
// written whole under another name and renamed into place, so a build beside this one reads all of it or none
function write(folder, zones) {
  const file = stateFile(folder, zones.key, ARCS), tmp = `${file}.${process.pid}`;
  fs.mkdirSync(folder, { recursive: true });
  try {
    const out = fs.openSync(tmp, 'w');
    try {
      let part = '';
      for (const piece of encode(zones)) { part += piece; if (part.length > 1e6) { fs.writeFileSync(out, part); part = ''; } }
      fs.writeFileSync(out, part);
    } finally { fs.closeSync(out); }
    fs.renameSync(tmp, file);
  } catch (err) { fs.rmSync(tmp, { force: true }); throw err; }
}

// The zones saved under a key, or null where there are none and the story is to be cleaned. An older harita knows the
// old form alone and may have run since, so where both forms hold the key the newer file is read.
export function readZones(folder, key) {
  const file = stateFile(folder, key, ARCS), old = stateFile(folder, key, FULL);
  const inArcs = () => { const zones = read(file, key, decode); if (zones) use(folder, key, ARCS); return zones; };
  const inFull = () => { const zones = read(old, key, JSON.parse); if (zones) use(folder, key, takenOver(folder, zones) ? ARCS : FULL); return zones; };
  // An old file that stands alone when the times are read may be gone when it is opened, taken over by another process.
  // The new one is in place by then, so it is looked for once more, which costs less than a cleaning.
  return timeOf(old) > timeOf(file) ? inFull() ?? inArcs() : inArcs() ?? inFull();
}
// Writes the zones of an old file in the new form. They are in hand already, so where the write fails the run goes on,
// the old files stay, and the next run tries again.
function takenOver(folder, zones) {
  try { write(folder, zones); return true; } catch (err) { console.warn(`warning: ${stateFile(folder, zones.key, FULL)} is read as it is, since its new form could not be written: ${err.message}`); return false; }
}
export function saveZones(folder, zones) { write(folder, zones); use(folder, zones.key, ARCS); }

// Marks a state as the one used last: a copy of its file, in the form it is in. Once a copy in the new form stands,
// the story's files in the old form go, whatever their state: they are large, and only an older harita
// reads them. Then the states used longest ago go. Another process may take a file away at any
// moment: the cache is then only a little colder, so nothing here stops a build.
function use(folder, key, form) {
  const file = stateFile(folder, key, form), last = path.join(folder, `zones${form}`), old = path.join(folder, `zones${FULL}`), tmp = `${last}.${process.pid}`, now = new Date();
  try {
    fs.copyFileSync(file, tmp);
    for (const f of [tmp, file]) fs.utimesSync(f, now, now);
    // Where zones.json stands it is the one used last, whatever the times say: harita removes it here, so an older one
    // wrote it since. Both go before the new copy comes, so a stop in between leaves no earlier state to be read.
    if (form === ARCS && fs.existsSync(old)) for (const f of [last, old]) fs.rmSync(f, { force: true });
    fs.renameSync(tmp, last);
  } catch { forgetOthers(folder, key, tmp); return; }
  if (form === FULL) return;
  try {
    const states = fs.readdirSync(folder).filter(f => /^zones-\w+(\.topo)?\.json$/.test(f)).map(f => path.join(folder, f)), kept = states.filter(f => f.endsWith(ARCS));
    kept.sort((a, b) => timeOf(b) - timeOf(a)).splice(0, ZONE_STATES);
    for (const f of [...states.filter(f => !f.endsWith(ARCS)), ...kept]) fs.rmSync(f, { force: true });
  } catch { /* as above */ }
}
// The copy could not be made: a copy of another state would be read as the one used last, so it goes, and the tools
// that read it say there is none. One that cannot be removed is told, since they would take it for this one.
function forgetOthers(folder, key, tmp) {
  try { fs.rmSync(tmp, { force: true }); } catch { /* no reader looks for it */ }
  for (const f of [ARCS, FULL].map(form => path.join(folder, `zones${form}`))) {
    if (!fs.existsSync(f) || keyIn(f) === key) continue;
    try { fs.rmSync(f); } catch (err) { console.warn(`warning: ${f} holds the zones of an earlier build and could not be replaced or removed: ${err.message}. Remove it: the tools that read it take it for this build`); }
  }
}
// the key a file of either form opens with, read from its first bytes
function keyIn(file) {
  try {
    const head = Buffer.alloc(200), from = fs.openSync(file, 'r');
    try { return head.toString('utf8', 0, fs.readSync(from, head)).match(/^\{(?:"type":"Topology","format":\d+,)?"key":"(\w+)"/)?.[1]; } finally { fs.closeSync(from); }
  } catch { return undefined; }
}
