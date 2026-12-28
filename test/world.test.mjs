// The base map's land: Natural Earth countries, joined into one atlas, with the large lakes cut out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import * as turf from '@turf/turf';
import * as tc from 'topojson-client';
import { world, withoutLakes, unwrap, join, atlas, countryNames, joinedNames, noCountry, clipFault, countriesIn,
  marginBox } from '../src/countries.mjs';

test('withoutLakes cuts the large lakes out of the land, the small ones stay land', () => {
  const clipped = name => turf.bboxClip(world().find(f => f.properties.name === name), [135.5, 34.8, 136.6, 35.7]).geometry;
  const japan = withoutLakes(clipped('Japan'));
  assert.ok(!turf.booleanPointInPolygon([136.08, 35.25], japan), 'Lake Biwa is water');
  assert.ok(turf.booleanPointInPolygon([135.77, 35.01], japan), 'Kyoto is land');
  // a piece of land with no lake near it comes back as it was
  const sicily = turf.bboxClip(world().find(f => f.properties.name === 'Italy'), [12.3, 37.8, 12.6, 38.1]).geometry;
  assert.deepEqual(withoutLakes(sicily), sicily);
});

// --- the one atlas: Natural Earth joined, and what a name that is no country is told ---
const require = createRequire(import.meta.url);
const raw = scale => JSON.parse(fs.readFileSync(require.resolve(`world-atlas/countries-${scale}.json`)));
const named = (topology, name) => topology.objects.countries.geometries.find(g => g.properties.name === name);
// the border two countries share, as topojson's mesh gives it
const border = (topology, a, b) => tc.mesh(topology, topology.objects.countries,
  (x, y) => x !== y && [x.properties.name, y.properties.name].sort().join() === [a, b].sort().join()).coordinates;

test('world gives each country as the raw atlas holds it, and a host as the merge of its parts', () => {
  for (const scale of ['10m', '50m']) {
    const w = raw(scale), all = w.objects.countries.geometries, got = world(scale);
    // the construction before the atlas was joined as a topology: features of the raw file, the host by tc.merge
    const reference = all.filter(g => g.properties.name !== 'Baikonur').map(g => {
      const parts = g.properties.name === 'Kazakhstan' ? all.filter(p => p.properties.name === 'Baikonur') : [];
      const geometry = parts.length && tc.merge(w, [g, ...parts]);
      const host = () => ({ type: 'Feature', id: g.id, properties: g.properties, geometry });
      const f = parts.length ? host() : tc.feature(w, g);
      return { ...f, geometry: f.geometry && unwrap(f.geometry) };
    });
    assert.equal(got.length, reference.length, scale);
    for (const [i, f] of reference.entries()) assert.deepEqual(got[i], f, `${scale} ${f.properties.name}`);
  }
  // the 50m atlas holds no cosmodrome, so the join is shown at 10m alone
  assert.ok(named(raw('10m'), 'Baikonur') && !named(raw('50m'), 'Baikonur'));
  const kazakhstan = world().find(f => f.properties.name === 'Kazakhstan');
  assert.ok(turf.booleanPointInPolygon([63.4, 46.0], kazakhstan), 'the cosmodrome is ground of Kazakhstan');
  assert.equal(kazakhstan.id, named(raw('10m'), 'Kazakhstan').id);
});

test('the atlas holds no joined name and no border between a part and its host', () => {
  const w = raw('10m'), a = atlas();
  assert.ok(!named(a, 'Baikonur') && !countryNames().includes('Baikonur'));
  const rawNames = w.objects.countries.geometries.map(g => g.properties.name);
  assert.deepEqual(countryNames(), rawNames.filter(n => n !== 'Baikonur').sort());
  assert.ok(border(w, 'Baikonur', 'Kazakhstan').length, 'the raw atlas draws the border');
  // no border of the joined atlas lies at the cosmodrome, and the border with a neighbour is as it was
  const inner = tc.mesh(a, a.objects.countries, (x, y) => x !== y);
  assert.ok(!inner.coordinates.flat().some(([x, y]) => x > 62.5 && x < 64.5 && y > 45.2 && y < 46.6));
  assert.deepEqual(border(a, 'Kazakhstan', 'Russia'), border(w, 'Kazakhstan', 'Russia'));
});

test('join takes any table: a made-up second join gives the same kind of atlas', () => {
  const w = raw('10m'), before = w.objects.countries.geometries.length;
  // an enclave, as the cosmodrome is, and two neighbours of one host
  const j = join(w, { Baikonur: 'Kazakhstan', Lesotho: 'South Africa', Portugal: 'Spain', Andorra: 'Spain' });
  assert.equal(j.objects.countries.geometries.length, before - 4);
  for (const gone of ['Baikonur', 'Lesotho', 'Portugal', 'Andorra']) assert.ok(!named(j, gone) && named(w, gone), gone);
  const hosts = { 'South Africa': ['Lesotho'], Spain: ['Portugal', 'Andorra'], Kazakhstan: ['Baikonur'] };
  for (const [host, parts] of Object.entries(hosts)) {
    const g = named(j, host), was = named(w, host), geometry = tc.merge(w, [was, ...parts.map(p => named(w, p))]);
    assert.deepEqual(tc.feature(j, g), { type: 'Feature', id: was.id, properties: was.properties, geometry });
  }
  const feature = name => tc.feature(j, named(j, name));
  assert.ok(turf.booleanPointInPolygon([28.2, -29.6], feature('South Africa')), 'Maseru is ground of the host');
  for (const point of [[-8.0, 39.5], [1.55, 42.55]]) assert.ok(turf.booleanPointInPolygon(point, feature('Spain')));
  assert.ok(border(w, 'Portugal', 'Spain').length && border(w, 'Lesotho', 'South Africa').length);
  const inner = tc.mesh(j, j.objects.countries, (x, y) => x !== y).coordinates.flat();
  assert.ok(!inner.some(([x, y]) => x > 27.2 && x < 29.3 && y > -30.5 && y < -28.7), 'no border round Lesotho');
  assert.ok(!inner.some(([x, y]) => x > -8.5 && x < -7.5 && y > 38.5 && y < 41), 'none between Portugal and Spain');
  // the host's border with a neighbour grows by the part's border with it: the same points, in runs joined anew
  const points = lines => [...new Set(lines.flat().map(String))].sort();
  const both = [...border(w, 'France', 'Spain'), ...border(w, 'Andorra', 'France')];
  assert.deepEqual(points(border(j, 'France', 'Spain')), points(both));
  // every other country is the raw atlas's own geometry, and the raw atlas is left as it was
  for (const g of j.objects.countries.geometries) {
    if (!hosts[g.properties.name]) assert.equal(g, named(w, g.properties.name));
  }
  assert.equal(w.objects.countries.geometries.length, before);
  // a table that would lose ground is refused: a host the atlas lacks, a host that is a part, a name its own host
  assert.throws(() => join(w, { Lesotho: 'Atlantis' }), /"Lesotho" joins "Atlantis", which is not in the atlas/);
  const chain = { Andorra: 'Spain', Spain: 'France' };
  assert.throws(() => join(w, chain), /"Andorra" joins "Spain", which itself joins "France"/);
  assert.throws(() => join(w, { Spain: 'Spain' }), /"Spain" is given as its own host/);
  // a part the atlas lacks is fine, as the cosmodrome at 1:50m
  assert.equal(join(w, { Atlantis: 'Spain' }).objects.countries.geometries.length, before);
  assert.equal(named(join(w, { Atlantis: 'Spain' }), 'Spain'), named(w, 'Spain'));
});

test('a name that is no country is told what to write', () => {
  assert.equal(noCountry('Kazakhstan'), null);
  assert.equal(noCountry('Baikonur'), '"Baikonur" is no country of the map: its ground is part of "Kazakhstan". '
    + 'Write "Kazakhstan", or leave the name out where "Kazakhstan" stands already');
  assert.equal(noCountry('Persia'), '"Persia" is not a country name in Natural Earth');
  assert.deepEqual(joinedNames(), { Baikonur: 'Kazakhstan' });
  assert.equal(clipFault(['Kazakhstan'], ['Russia', 'Kazakhstan']), null);
  assert.equal(clipFault(undefined, ['Russia']), null);
  assert.equal(clipFault(['Chad'], ['Russia'], 'content/x/story.yaml'),
    'clip country "Chad" is not in the countries of content/x/story.yaml');
  const refused = n => `clip country "${n}" is not in the story's countries`;
  assert.equal(clipFault(['Russia', 'Greenland'], ['Russia']), refused('Greenland'));
  assert.equal(clipFault(['Baikonur'], ['Kazakhstan']), `${refused('Baikonur')}: ${noCountry('Baikonur')}`);
  assert.equal(clipFault(['Persia'], ['Iran']), `${refused('Persia')}: ${noCountry('Persia')}`);
});

test('the countries of a box are those with ground in it, then those in the margin the build draws', () => {
  const { within, near } = countriesIn([62, 45, 64, 47]);
  assert.deepEqual(within.map(c => c.name), ['Kazakhstan']);
  const whole = turf.area(turf.bboxPolygon([62, 45, 64, 47])) / 1e6;
  assert.ok(Math.abs(within[0].km2 - whole) < 1, 'the box is all ground, the cosmodrome too');
  assert.deepEqual(near.map(c => c.name), ['Russia', 'Tajikistan', 'Turkmenistan', 'Uzbekistan']);
  assert.deepEqual(marginBox([-178, -88, 178, 88]), [-180, -90, 180, 90]);
  // the atlas draws the Vatican as a polygon of no area: it has ground in a box round Rome, of 0 km2
  const rome = countriesIn([12.3, 41.8, 12.6, 42.0]);
  assert.deepEqual(rome.within.map(c => c.name), ['Italy', 'Vatican']);
  assert.equal(rome.within[1].km2, 0);
  // and in the margin of a box that lies beside it
  const beside = countriesIn([13, 41.8, 13.2, 42.0]).near;
  assert.deepEqual(beside.find(c => c.name === 'Vatican'), { name: 'Vatican', km2: 0 });
  // a country wholly outside the box and its margin is in neither list
  for (const list of [rome.within, rome.near]) assert.ok(!list.some(c => c.name === 'Iceland' || c.name === 'Greece'));
});

test('only world.mjs opens the countries atlas', () => {
  // the file's name as any scale writes it; world.mjs builds it as countries-${scale}.json
  const reads = f => /world-atlas\/countries/.test(fs.readFileSync(f, 'utf8'));
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const files = dir => fs.readdirSync(path.join(root, dir), { recursive: true })
    .filter(f => /\.(mjs|js|cjs)$/.test(f)).map(f => path.join(root, dir, f));
  const found = ['src', 'bin', 'scripts'].flatMap(files).filter(reads);
  assert.deepEqual(found.map(f => path.basename(f)), ['world.mjs']);
});
