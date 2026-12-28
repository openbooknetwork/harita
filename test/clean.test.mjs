// The key of a story's cleaned zones covers the code that shapes them and nothing else: src/clean.mjs holds that code,
// and these tests hold the border round it.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { builtinModules } from 'module';
import { fileURLToPath } from 'url';
import { GEOMETRY_CODE, HASHED_FILES, HASHED_LIBRARIES, geometryCode, libraryVersion } from '../src/clean.mjs';
import { NOW } from '../src/engine.mjs';
import { zoneOverlaps } from '../src/overlaps.mjs';
import { decode } from '../src/zonefile.mjs';

const PKG = fileURLToPath(new URL('../', import.meta.url)), SRC = path.join(PKG, 'src'), EXAMPLE = path.join(PKG, 'example');
const sha = text => crypto.createHash('sha256').update(text).digest('hex');
const made = [];
const temp = name => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), name)); made.push(dir); return dir; };
after(() => { for (const dir of made) fs.rmSync(dir, { recursive: true, force: true }); });
const copyOfSrc = () => { const dir = temp('harita-src-'); fs.cpSync(SRC, dir, { recursive: true }); return dir; };
const change = (dir, file, from, to) => { const p = path.join(dir, file), text = fs.readFileSync(p, 'utf8'); assert.ok(text.includes(from), `${file} holds ${from}`); fs.writeFileSync(p, text.replace(from, to)); };
const write = (root, file, text) => { fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); fs.writeFileSync(path.join(root, file), text); };

// every file and library a source names in quotes: import, import(), require, require.resolve and new URL
const named = text => [...text.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire(?:\.resolve)?\(\s*|\.resolve\(\s*|new URL\(\s*)(['"`])(.+?)\1/g)].map(m => m[2]);
// A name that is built, as in require(name) or readFileSync(path.join(dir, f)), is in no quotes, and the test above
// cannot read where it leads. So every call that can load or read a file is counted, by its name, in each hashed
// file: a new one fails here, to be read by a person before the count is raised. What this cannot see: a reader
// under another name, such as one handed in as an argument. The stored shapes below are the guard behind it.
const READERS = /\b(import|require|resolve|createRequire|URL|readFileSync|readFile|readdirSync|openSync|createReadStream|fetch)\s*\(/g;
const READS = {
  // require: the libraries' package.json, by a name of HASHED_LIBRARIES. resolve: turf, turf's cutters and their
  // libraries, twice in packageOf. createRequire: this file's, turf's, each cutter's and each polyclip-ts copy's.
  // readFileSync: a library's package.json, and the hashed files of geometryCode's folder.
  'clean.mjs': { require: 1, resolve: 3, createRequire: 4, readFileSync: 2 },
  'coverage.mjs': {},
  // the atlas of world-atlas by its scale, and lakes-10m.json
  'world.mjs': { createRequire: 1, resolve: 1, readFileSync: 2, URL: 1 },
};
test('the hashed files import no file of harita outside the hashed list, and no library but the geometry libraries', () => {
  const code = HASHED_FILES.filter(f => f.endsWith('.mjs'));
  assert.deepEqual(code, Object.keys(READS), 'each hashed file of code has its readers counted in READS');
  let own = 0;
  for (const f of code) {
    const text = fs.readFileSync(path.join(SRC, f), 'utf8');
    for (const name of named(text)) {
      if (name.startsWith('.')) { own++; assert.equal(path.dirname(name), '.', `${f} reads ${name}, a file in another folder`); assert.ok(HASHED_FILES.includes(path.basename(name)), `${f} reads ${name}, which the key of the cleaned zones does not hash: move what it takes from there into a hashed file`); }
      else assert.ok(builtinModules.includes(name.replace(/^node:/, '')) || HASHED_LIBRARIES.some(l => name === l || name.startsWith(l + '/')), `${f} reads ${name}, which the key of the cleaned zones does not hash`);
    }
    const reads = {};
    for (const [, reader] of text.replace(/^\s*\/\/.*$/gm, '').matchAll(READERS)) reads[reader] = (reads[reader] ?? 0) + 1;
    assert.deepEqual(reads, READS[f], `${f} loads or reads a file in a new place: see that what it reads is hashed, then count it in READS`);
  }
  // the test reads what it should: clean.mjs names coverage.mjs and world.mjs, and world.mjs the lakes
  assert.equal(own, 3, 'the files of harita that the hashed files name');
});

test('the code of the cleaned zones follows the hashed files alone', () => {
  const dir = copyOfSrc();
  assert.equal(geometryCode(dir), GEOMETRY_CODE, 'a copy of src/ has the code of src/');
  change(dir, 'engine.mjs', '// The map engine as kitap loads it', '// The map engine, as kitap loads it');
  change(dir, 'util.mjs', 'boxesMeet = (a, b) => a[0] <= b[2]', 'boxesMeet = (a, b) => a[0] < b[2]');
  change(dir, 'countries.mjs', 'is not a country name in Natural Earth', 'is no country name of Natural Earth');
  change(dir, 'pack.mjs', '1e-4, 1e-4', '1e-5, 1e-5');
  assert.equal(geometryCode(dir), GEOMETRY_CODE, 'an edit outside the hashed files leaves the code as it was');
  for (const [f, from, to] of [['clean.mjs', '>= 1)', '>= 2)'], ['coverage.mjs', 'Chaikin', 'chaikin'], ['world.mjs', 'Natural Earth', 'Natural earth'], ['lakes-10m.json', '{', '{ ']]) {
    const one = copyOfSrc();
    change(one, f, from, to);
    assert.notEqual(geometryCode(one), GEOMETRY_CODE, `a changed character in ${f} changes the code`);
  }
});

// The lists as they stand, stored: a file or a library that leaves the key is a decision, and fails here until this
// list says so too. polyclip-ts does the cutting, with its two libraries, and none of the three is imported by name.
test('the key holds the hashed files and libraries of the stored list, and every library polyclip-ts cuts with', () => {
  assert.deepEqual(HASHED_FILES, ['clean.mjs', 'coverage.mjs', 'world.mjs', 'lakes-10m.json'], 'the files the key hashes');
  assert.deepEqual(HASHED_LIBRARIES, ['@turf/turf', 'world-atlas', 'topojson-server', 'topojson-client', 'polyclip-ts', 'bignumber.js', 'splaytree-ts'], 'the libraries whose versions the key holds');
  const needs = Object.keys(JSON.parse(fs.readFileSync(path.join(PKG, 'package-lock.json'), 'utf8')).packages['node_modules/polyclip-ts'].dependencies);
  assert.ok(needs.length, 'package-lock.json names the libraries of polyclip-ts');
  for (const name of needs) assert.ok(HASHED_LIBRARIES.includes(name), `polyclip-ts cuts with ${name}, whose version the key does not hold`);
});

test('the versions in the code are the ones installed', () => {
  // the lockfile is a second reading of the install: npm ci, which the tests run after, installs what it names
  const lock = JSON.parse(fs.readFileSync(path.join(PKG, 'package-lock.json'), 'utf8')).packages;
  for (const name of HASHED_LIBRARIES) {
    const copies = Object.keys(lock).filter(k => k === `node_modules/${name}` || k.endsWith(`/node_modules/${name}`));
    assert.match(libraryVersion(name), /^\d+\.\d+\.\d+\S*( \d+\.\d+\.\d+\S*)*$/, `the version of ${name}, or of each copy that cuts`);
    assert.ok(copies.length, `${name} is in package-lock.json`);
    if (copies.length === 1) assert.equal(libraryVersion(name), lock[copies[0]].version, `the version read for ${name} is the one package-lock.json installs`);
    else for (const v of libraryVersion(name).split(' ')) assert.ok(copies.some(k => lock[k].version === v), `the version ${v} read for ${name} is one package-lock.json installs`);
  }
});

// A second story for the stored pair, with what the example lacks: a land of two countries, a zone clipped to two
// countries it names, and two families on one page, whose drawn shapes overlap, so the one of lower priority is trimmed.
const TWO_LANDS = 'two-lands';
function twoLands(root) {
  const dir = `content/${TWO_LANDS}`, box = (w, s, e, n) => ({ type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] });
  const zone = (family, geometry, clip) => JSON.stringify({ type: 'Feature', properties: { family, name: { en: family }, ...(clip ? { clip } : {}) }, geometry });
  write(root, `${dir}/story.yaml`, ['id: two-lands', 'title: { en: Two lands }', 'summary: { en: A story of two lands. }', 'languages: [en]', 'default_language: en',
    'extent: [-2, 42, 4, 44]', 'land: [France, Spain]', 'countries: [France, Spain, Andorra]',
    'families:', '  north: { priority: 0, color: "#2f6a9f" }', '  south: { priority: 1, color: "#9f4a2f" }', 'smoothing: 4', ''].join('\n'));
  write(root, `${dir}/pages/010-both/page.yaml`, ['date: { en: "1000" }', 'title: { en: Both }', 'bbox: [-2, 42, 4, 44]', 'zones: [north, south]', ''].join('\n'));
  write(root, `${dir}/pages/010-both/text/en.md`, 'Two realms meet in the mountains.\n');
  write(root, `${dir}/pages/010-both/zones/north.geojson`, zone('north', box(-1.5, 42.6, 3.5, 43.6)));
  write(root, `${dir}/pages/010-both/zones/south.geojson`, zone('south', box(-0.5, 42.1, 2.5, 43.1), ['Spain', 'Andorra']));
}

// cutLand runs the engine's faults after the countries are cut and before the land is joined: the join of a name that
// is not among the countries throws, and the story's writer would read that in place of the fault
test('a land name outside the countries is told as the fault it is, before the land is joined', t => {
  const root = temp('harita-'), cache = temp('harita-cache-');
  twoLands(root);
  const file = path.join(root, `content/${TWO_LANDS}/story.yaml`);
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('land: [France, Spain]', 'land: [France, Portugal]'));
  assert.deepEqual(zoneOverlaps({ root, story: TWO_LANDS, cache }), [`content/${TWO_LANDS}: land "Portugal" is not in countries`], 'the fault of the land name, and no error of the join');
});

// The zones of two stories, cleaned from an empty cache by the code of PAIR.code: for each the sha256 of
// JSON.stringify({ shapes, lines }) as the cache file gives them, and the key of that file. harita 0.20.2 made every
// value below but the code, before the cleaning moved to clean.mjs.
const PAIR = {
  code: 'b404a59b55e2a63cd46b113a3b11166ee4449a9c194a389cf429eac0d01ef313',
  'settlement-of-iceland': { shapes: '31d2340a46f91cfdf420259977c95fd4fbfd62fc593707c146c041037d5a9e14', key: '2af599158ce719f40d530b02e500b409829ba8e5b2a4225029091e7dc3ff751f' },
  [TWO_LANDS]: { shapes: 'bf675ab9a3c4eba0cc3fe6a56c0e4bfdcd0f11819d30bc249588035a549e6e22', key: 'c5eeab108cd163882a26acaa91cc81c690c8e5003caa9ca432fe5f935e085592' },
};
const STORIES = Object.keys(PAIR).filter(k => k !== 'code');
let once = null;
const cleaned = () => once ??= (() => {
  const root = temp('harita-'), cache = temp('harita-cache-');
  fs.cpSync(EXAMPLE, root, { recursive: true });
  twoLands(root);
  return Object.fromEntries(STORIES.map(story => {
    assert.deepEqual(zoneOverlaps({ root, story, cache }), [], `the zones of ${story} are clean`);
    const { key, shapes, lines } = decode(fs.readFileSync(path.join(cache, 'stories', story, 'zones.topo.json'), 'utf8'));
    return [story, { key, shapes: sha(JSON.stringify({ shapes, lines })) }];
  }));
})();
test('the cleaned zones of the stored stories are the ones stored for the code that made them', () => {
  const now = cleaned();
  assert.equal(GEOMETRY_CODE, PAIR.code, `the code of the cleaned zones changed, a hashed file or a library: look at the zones of ${STORIES.join(' and ')}, then store the code ${GEOMETRY_CODE} and the shapes ${STORIES.map(s => `${s} ${now[s].shapes}`).join(', ')}`);
  for (const s of STORIES) assert.equal(now[s].shapes, PAIR[s].shapes, `${s}: the shapes changed and the key did not: a build would serve the old shapes from its cache`);
});

// The bridge in engine.mjs: while it lives, the zones that 0.20.2 saved are read. A change to a hashed file or library
// ends it and fails this test. Then clean the stories of a book again and compare: where every shape is the same, NOW may
// move on, else remove the test with WAS and NOW, and the keys of PAIR.
test('the code is the one the bridge from 0.20.2 names, and the stored stories keep the keys 0.20.2 gave them', () => {
  assert.equal(GEOMETRY_CODE, NOW, 'a hashed file or library changed, so the bridge from 0.20.2 has ended: prove that no shape changed and move NOW on, or remove WAS and NOW from engine.mjs, and this test');
  for (const s of STORIES) assert.equal(cleaned()[s].key, PAIR[s].key, `${s}: the key is not the one 0.20.2 made, so a book's saved zones are not read: the bridge in engine.mjs, or the order of the key's fields in zoneRules`);
});
