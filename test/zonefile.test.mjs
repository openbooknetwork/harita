// The files a story's cleaned zones are kept in: src/zonefile.mjs writes them as arcs, and every shape comes back byte
// for byte. A file in the form of 0.20.3, each zone in full, is taken over with no zone cleaned again.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { decode, encode, readZones, saveZones } from '../src/zonefile.mjs';
import { zoneOverlaps } from '../src/overlaps.mjs';

const EXAMPLE = fileURLToPath(new URL('../example/', import.meta.url)), ID = 'settlement-of-iceland';
const S = JSON.stringify, made = [];
const temp = () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harita-zonefile-')); made.push(dir); return dir; };
after(() => { for (const dir of made) fs.rmSync(dir, { recursive: true, force: true }); });

const polygon = (...rings) => ({ type: 'Polygon', coordinates: rings }), multi = (...polygons) => ({ type: 'MultiPolygon', coordinates: polygons });
const box = (w, s, e, n) => [[w, s], [e, s], [e, n], [w, n], [w, s]];
const back = ring => [...ring].reverse();
// the ring that starts at its point number n
const from = (n, ring) => [...ring.slice(n, -1), ...ring.slice(0, n + 1)];
const feature = geometry => ({ type: 'Feature', properties: {}, geometry });
const state = (geometries, key = 'k') => ({ key, shapes: Object.fromEntries(geometries.map((g, i) => [`zone-${i}`, feature(g)])), lines: ['  zone zone-0: 1 km2'] });
const inFull = text => JSON.parse(text).objects.zones.geometries.filter(z => z.type === null).map(z => z.id);
// encodes and decodes, and returns the ids stored in full
function same(value, what) {
  const before = S(value), text = encode(value).join('');
  assert.equal(S(decode(text)), before, `${what}: the zones come back byte for byte`);
  assert.equal(S(value), before, `${what}: the zones handed in are left as they were`);
  return inFull(text);
}

test('zones come back from arcs byte for byte, each ring from the point it started at', () => {
  const west = [[1.1, 1], [4, 0], [4, 4], [0, 4], [1.1, 1]], east = [[4, 0], [8.123456789012345, 0], [8, 4], [4, 4], [4, 0]];
  for (const [what, geometries] of Object.entries({
    'a zone alone': [polygon(west)],
    'an edge two zones share': [polygon(west), polygon(east)],
    'the same edge, from every start': west.slice(0, -1).flatMap((_, i) => east.slice(0, -1).map((_, j) => [polygon(from(i, west)), polygon(from(j, east))])).flat(),
    'one outline twice': [polygon(west), polygon(west)],
    'one outline in two directions and from two starts': [polygon(west), polygon(back(west)), polygon(from(2, west)), polygon(from(1, back(west)))],
    'a hole, and the zone that fills it': [polygon(box(-9, -9, 9, 9), back(box(0, 0, 4, 4)), box(5, 5, 6, 6)), polygon(from(3, box(0, 0, 4, 4)))],
    'a zone of many pieces, with holes': [multi([box(0, 0, 4, 4), back(box(1, 1, 2, 2))], [box(10, 0, 14, 4)]), multi([from(1, box(4, 0, 10, 4))], [box(1, 1, 2, 2)])],
    'a zone inside another that shares a part of its edge': [polygon(box(0, 0, 8, 8)), polygon([[0, 0], [8, 0], [4, 4], [0, 0]])],
    'a ring that passes its start twice': [polygon([[0, 0], [2, 0], [2, 2], [0, 0], [-2, 0], [-2, -2], [0, 0]]), polygon([[2, 0], [5, 0], [5, 2], [2, 2], [2, 0]])],
    'a point given twice in a row': [polygon([[0, 0], [0, 0], [4, 0], [4, 4], [4, 4], [0, 0]]), polygon(east)],
    'a zero with a sign': [polygon([[-0, 0], [1, 0], [1, 1], [-0, 0]]), polygon([[0, 0], [1, 0], [1, -1], [0, 0]])],
    'a multipolygon of no piece': [multi()],
    'no zone': [],
  })) assert.deepEqual(same(state(geometries), what), [], `${what}: no zone needs to be stored in full`);
});

test('the fields of a feature and the order of the zones are kept', () => {
  const g = polygon(box(0, 0, 4, 4));
  const value = { key: 'k', shapes: {
    late: { id: 7, type: 'Feature', bbox: [0, 0, 4, 4], geometry: g, properties: { name: { en: 'Late' }, none: null } }, early: feature(g), 1200: feature(g),
  }, lines: ['é "quoted"', ''] };
  assert.deepEqual(same(value, 'extra fields'), []);
});

// what topojson cannot give back, or cannot take: the comparison finds it, and the zone beside it stays in arcs
test('a zone that would not come back the same is stored in full, and the others as arcs', () => {
  const good = polygon(box(0, 0, 4, 4)), high = h => polygon([[20, 0, h], [21, 0, h], [21, 1, h], [20, 0, h]]);
  assert.deepEqual(same(state([good, high(1), high(2)]), 'one outline at two heights'), ['zone-2']);
  assert.deepEqual(same(state([good, polygon([[30, 0], [31, 0], [31, 1]])]), 'an open ring'), ['zone-1']);
  assert.deepEqual(same(state([good, { ...good, bbox: [0, 0, 4, 4] }]), 'a field inside the geometry'), ['zone-1']);
  assert.deepEqual(same(state([good, { type: 'GeometryCollection', geometries: [good] }]), 'a collection'), ['zone-1']);
  assert.deepEqual(same(state([good, null]), 'no geometry'), ['zone-1']);
  assert.deepEqual(same(state([good, { type: 'Polygon', coordinates: null }]), 'an error of topojson'), ['zone-0', 'zone-1']);
});

test('no piece of the text holds more than one zone or one arc', () => {
  const apart = [...Array(50)].map((_, i) => polygon(box(i * 2, 0, i * 2 + 1, 1)));
  const longest = value => Math.max(...encode(value).map(p => p.length));
  assert.ok(longest(state(apart)) < 200, 'zones as arcs');
  assert.ok(longest(state(apart.map(g => ({ ...g, bbox: [0, 0, 1, 1] })))) < 200, 'zones in full');
});

test('a file of a format this harita does not know is refused', () => {
  const text = encode(state([polygon(box(0, 0, 1, 1))])).join('');
  assert.throws(() => decode(text.replace('"format":1', '"format":2')), /format 2, where harita reads 1/);
  assert.throws(() => decode(S(state([]))), /format undefined/);
});

// --- the files ---
const KEY = 'a'.repeat(64), OTHER = 'b'.repeat(64);
const at = (folder, key, form) => path.join(folder, `zones-${key.slice(0, 20)}${form}`);
const names = folder => fs.readdirSync(folder).sort();
const drawn = (key, size = 1) => state([polygon(box(0, 0, size, size)), polygon(box(size, 0, size + 1, size))], key);
const age = (file, seconds) => { const t = Date.now() / 1000 - seconds; fs.utimesSync(file, t, t); };
// a state as harita 0.20.3 left it
function oldFile(folder, value, seconds = 100) {
  fs.mkdirSync(folder, { recursive: true });
  for (const f of [at(folder, value.key, '.json'), path.join(folder, 'zones.json')]) { fs.writeFileSync(f, S(value)); age(f, seconds); }
}
const NEW = [`zones-${KEY.slice(0, 20)}.topo.json`, 'zones.topo.json'], OLD = [`zones-${KEY.slice(0, 20)}.json`, 'zones.json'];

test('an old file is taken over, and the story\'s old files go, those of its other states too', () => {
  const folder = temp();
  oldFile(folder, drawn(OTHER, 3), 200); oldFile(folder, drawn(KEY));
  fs.writeFileSync(path.join(folder, 'card.json'), '{}');
  assert.equal(S(readZones(folder, KEY)), S(drawn(KEY)));
  assert.deepEqual(names(folder), ['card.json', ...NEW], 'no old file is left, and no temporary one');
  for (const f of NEW) assert.equal(S(decode(fs.readFileSync(path.join(folder, f), 'utf8'))), S(drawn(KEY)), f);
  assert.equal(S(readZones(folder, KEY)), S(drawn(KEY)), 'the new file is read');
  assert.equal(readZones(folder, OTHER), null);
});

test('an old file that is damaged or of another key is no file, and stays', () => {
  const folder = temp();
  oldFile(folder, drawn(KEY));
  fs.writeFileSync(at(folder, KEY, '.json'), S(drawn(KEY)).slice(0, -9));
  assert.equal(readZones(folder, KEY), null);
  fs.writeFileSync(at(folder, KEY, '.json'), S({ ...drawn(KEY), key: KEY.slice(0, 20) + 'c' }));
  assert.equal(readZones(folder, KEY), null);
  assert.deepEqual(names(folder), OLD);
});

const lastKey = (folder, name = 'zones.topo.json') => JSON.parse(fs.readFileSync(path.join(folder, name), 'utf8')).key;
// what is said on the way, and a function of fs that fails for some files
const told = t => { const lines = []; t.mock.method(console, 'warn', line => lines.push(line)); return lines; };
const failing = (t, name, fails) => { const real = fs[name]; return t.mock.method(fs, name, (...args) => { if (fails(...args)) throw new Error('the disk is full'); return real(...args); }).mock; };

test('a takeover that cannot be written gives the zones, deletes no file and says so', t => {
  const folder = temp(), lines = told(t);
  oldFile(folder, drawn(OTHER, 3), 200); oldFile(folder, drawn(KEY));
  const before = names(folder), full = failing(t, 'openSync', (f, how) => how === 'w');
  assert.equal(S(readZones(folder, KEY)), S(drawn(KEY)));
  assert.deepEqual(names(folder), before);
  assert.equal(lines.length, 1); assert.match(lines[0], /new form could not be written: the disk is full/);
  // a state other than the one used last is marked as 0.20.3 marked it, for the tools that read the copy
  assert.equal(S(readZones(folder, OTHER)), S(drawn(OTHER, 3)));
  assert.equal(lastKey(folder, 'zones.json'), OTHER);
  assert.deepEqual(names(folder), before);
  full.restore();
  readZones(folder, KEY);
  assert.deepEqual(names(folder), NEW, 'the next run takes it over');
});

test('where the copy of the state used last fails, no earlier state is left to be read', t => {
  const folder = temp(), lines = told(t);
  saveZones(folder, drawn(OTHER)); fs.writeFileSync(path.join(folder, 'zones.json'), S(drawn(OTHER)));
  const copy = failing(t, 'copyFileSync', () => true);
  saveZones(folder, drawn(KEY));
  assert.deepEqual(names(folder), [KEY, OTHER].map(k => `zones-${k.slice(0, 20)}.topo.json`));
  assert.deepEqual(lines, []);
  copy.restore();
  // the copy is of this very state: it may stay
  saveZones(folder, drawn(KEY));
  failing(t, 'copyFileSync', () => true);
  assert.ok(readZones(folder, KEY));
  assert.equal(lastKey(folder), KEY);
  assert.deepEqual(lines, []);
  // and where the earlier state cannot be removed either, it is told
  failing(t, 'rmSync', f => f.endsWith('zones.topo.json'));
  assert.ok(readZones(folder, OTHER));
  assert.equal(lines.length, 1); assert.match(lines[0], /zones\.topo\.json holds the zones of an earlier build and could not be replaced or removed: the disk is full/);
});

test('the old files go after a cleaning, and after a takeover that stopped halfway, and stay where the write fails', t => {
  const folder = temp();
  oldFile(folder, drawn(OTHER));
  const full = failing(t, 'renameSync', () => true);
  assert.throws(() => saveZones(folder, drawn(KEY)), /the disk is full/, 'zones just cleaned that cannot be saved stop a build');
  assert.deepEqual(names(folder), [`zones-${OTHER.slice(0, 20)}.json`, 'zones.json']);
  full.restore();
  saveZones(folder, drawn(KEY));
  assert.deepEqual(names(folder), NEW);
  // the new file stands, and the process ended before the old ones went
  oldFile(folder, drawn(KEY)); oldFile(folder, drawn(OTHER)); fs.rmSync(path.join(folder, 'zones.topo.json'));
  assert.ok(readZones(folder, KEY));
  assert.deepEqual(names(folder), NEW);
});

// an older harita that ran after this one leaves its own files beside the new ones
test('where both forms hold a key, the newer file is read', () => {
  for (const [oldAge, newAge, size] of [[10, 100, 5], [100, 10, 1]]) {
    const folder = temp();
    saveZones(folder, drawn(KEY, 1)); oldFile(folder, drawn(KEY, 5), oldAge); age(at(folder, KEY, '.topo.json'), newAge);
    assert.equal(S(readZones(folder, KEY)), S(drawn(KEY, size)), `the old file ${oldAge} s old, the new one ${newAge} s`);
    assert.equal(S(decode(fs.readFileSync(path.join(folder, 'zones.topo.json'), 'utf8'))), S(drawn(KEY, size)), 'the copy follows');
    assert.ok(!fs.existsSync(path.join(folder, 'zones.json')), 'no copy in the old form is left to be read');
  }
});

test('a newer file that is damaged gives way to the other form', () => {
  const folder = temp();
  saveZones(folder, drawn(KEY)); oldFile(folder, drawn(KEY), 1);
  fs.writeFileSync(at(folder, KEY, '.json'), '{');
  assert.equal(S(readZones(folder, KEY)), S(drawn(KEY)));
  oldFile(folder, drawn(KEY)); fs.writeFileSync(at(folder, KEY, '.topo.json'), '{');
  assert.equal(S(readZones(folder, KEY)), S(drawn(KEY)));
});

test('zones another process takes over between the two looks are found, not cleaned again', t => {
  const folder = temp(), old = at(folder, KEY, '.json');
  oldFile(folder, drawn(KEY));
  const read = fs.readFileSync;
  let raced = false;
  t.mock.method(fs, 'readFileSync', (file, ...rest) => {
    // the other process runs whole just before this one opens the old file
    if (file === old && !raced) { raced = true; assert.ok(readZones(folder, KEY)); }
    return read(file, ...rest);
  });
  assert.equal(S(readZones(folder, KEY)), S(drawn(KEY)));
  assert.ok(raced && !fs.existsSync(old));
});

test('the eight states used last are kept, and a state that is read counts as used', () => {
  const folder = temp(), key = i => String(i).repeat(64);
  for (let i = 1; i <= 8; i++) { saveZones(folder, drawn(key(i))); age(at(folder, key(i), '.topo.json'), 1000 - i); }
  assert.ok(readZones(folder, key(1)));
  saveZones(folder, drawn(key(9)));
  assert.deepEqual(names(folder), [...[1, 3, 4, 5, 6, 7, 8, 9].map(i => `zones-${key(i).slice(0, 20)}.topo.json`), 'zones.topo.json']);
});

test('a check whose zones cannot be saved lists no overlap', t => {
  const root = temp(), cache = path.join(root, '.cache', 'kitap'), folder = path.join(cache, 'stories', ID), lines = told(t);
  fs.cpSync(EXAMPLE, root, { recursive: true });
  const full = failing(t, 'openSync', (f, how) => how === 'w' && String(f).includes('zones-'));
  assert.deepEqual(zoneOverlaps({ root, story: ID, cache }), [], 'after a cleaning');
  assert.equal(lines.length, 1); assert.match(lines[0], /could not be saved: the disk is full/);
  full.restore();
  assert.deepEqual(zoneOverlaps({ root, story: ID, cache }), []);
  const zones = decode(fs.readFileSync(path.join(folder, 'zones.topo.json'), 'utf8'));
  for (const f of names(folder)) fs.rmSync(path.join(folder, f));
  oldFile(folder, zones);
  failing(t, 'openSync', (f, how) => how === 'w' && String(f).includes('zones-'));
  assert.deepEqual(zoneOverlaps({ root, story: ID, cache }), [], 'after a takeover');
  assert.equal(lines.length, 2);
});

test('a check takes the zones of an older harita over and cleans none, and a damaged file leads to a cleaning', () => {
  const root = temp(), cache = path.join(root, '.cache', 'kitap'), folder = path.join(cache, 'stories', ID);
  fs.cpSync(EXAMPLE, root, { recursive: true });
  const check = () => assert.deepEqual(zoneOverlaps({ root, story: ID, cache }), []);
  const last = () => decode(fs.readFileSync(path.join(folder, 'zones.topo.json'), 'utf8'));
  check();
  const cleaned = last(), files = names(folder);
  // a mark in the lines shows whether the zones come from the old file
  const marked = { ...cleaned, lines: [...cleaned.lines, 'from the old file'] };
  for (const f of files) fs.rmSync(path.join(folder, f));
  oldFile(folder, marked);
  check();
  assert.equal(S(last()), S(marked));
  assert.deepEqual(names(folder), files);
  for (const f of files) fs.writeFileSync(path.join(folder, f), '{"type":"Topology","format":1');
  check();
  assert.equal(S(last()), S(cleaned));
});
