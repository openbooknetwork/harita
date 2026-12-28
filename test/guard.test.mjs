// The work the cleaning saves, held against the work it stands for: a zone cut polygon by polygon against one call for
// the whole of it, and the guard that names the pairs to check against the check itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as turf from '@turf/turf';
import * as ts from 'topojson-server';
import { groups, inOrder, landClip, trimmer, mayOverlap, overlapOver, coverage } from '../src/coverage.mjs';
import { cutLand, zoneRules, cleanZones } from '../src/clean.mjs';

const intersect = (a, b) => turf.intersect(turf.featureCollection([a, b])), difference = (a, b) => turf.difference(turf.featureCollection([a, b]));
const km2 = f => f ? turf.area(f) / 1e6 : 0, many = polys => turf.multiPolygon(polys);
const box = (w, s, e, n) => [[w, s], [e, s], [e, n], [w, n], [w, s]];
// chance with a seed, so a failure comes back
const chance = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
// a ring round a point, no two radii alike; snapped to a coarse grid, rings touch and share edges
function blob(rnd, x, y, r, n, snap) {
  const ring = [];
  for (let i = 0; i < n; i++) {
    const t = i / n * 2 * Math.PI, d = r * (0.4 + 0.6 * rnd()), p = [x + d * Math.cos(t), y + d * Math.sin(t)].map(v => snap ? Math.round(v * snap) / snap : v);
    if (String(p) !== String(ring.at(-1)) && String(p) !== String(ring[0])) ring.push(p);
  }
  return ring.length < 3 ? null : [...ring, ring[0]];
}
const blobs = (rnd, count, r, snap) => Array.from({ length: count }, () => {
  const x = rnd() * 10, y = rnd() * 10, size = r * (0.3 + rnd()), outer = blob(rnd, x, y, size, 5 + Math.floor(rnd() * 20), snap), hole = rnd() < 0.4 && blob(rnd, x, y, size * 0.35, 6, snap);
  return outer && (hole ? [outer, hole] : [outer]);
}).filter(Boolean);

test('zones cut polygon by polygon are the zones one call gives, with the memory cold and warm', () => {
  const rnd = chance(11);
  let split = 0;
  for (const snap of [0, 4]) for (let i = 0; i < 30; i++) {
    const other = many(turf.union(turf.featureCollection([many(blobs(rnd, 4, 3, snap)), many([[box(20, 0, 21, 1)]])])).geometry.coordinates);
    // two stages of one zone: the second has lost a polygon and gained another. Some polygons overlap, as drawn ones may
    const bar = [box(0.2, 5 + rnd(), 9.8, 6.3)], polys = [...blobs(rnd, 7, 1.6, snap), bar], stages = [polys, [...polys.slice(1), [box(4.1, 4.2, 4.9, 5.3)]], polys].map(many);
    const clip = landClip(intersect), trim = trimmer(difference);
    for (const stage of stages) {
      const cut = clip(stage, other), whole = intersect(stage, other);
      assert.deepEqual(cut, whole, `the land clip, case ${i} snapped to ${snap}`);
      const once = trim(stage, other), first = difference(stage, other);
      assert.deepEqual(once, first, `the trimming, case ${i} snapped to ${snap}`);
      // a second cutter meets polygons the library has made, and parts the bar in two
      const next = many([[box(3.3, 0.1, 5.7, 9.9)]]);
      if (once) assert.deepEqual(trim(once, next), difference(first, next), `the second trimming, case ${i} snapped to ${snap}`);
      if (groups(stage.geometry.coordinates).length > 1) split++;
    }
  }
  assert.ok(split > 100, `the cases split into groups: ${split}`);
});

test('a long land edge keeps its ends, so a crossing far from them keeps its last digit', () => {
  // The coast runs on past the box of each small polygon. Cut there, it would get a new end, rounded, and lean over.
  const rnd = chance(5);
  for (let i = 0; i < 150; i++) {
    const land = many([[[[0.1 * rnd(), 1 + rnd()], [9 + rnd(), 2 + rnd()], [11, 12], [-1, 11], [0.1 * rnd() - 1, 1 + rnd()]].map((p, k, r) => p)].map(r => [...r, r[0]])]);
    const zone = many([1, 3, 5, 7].map(x => [blob(rnd, x + rnd(), 2, 0.9, 9)]));
    assert.deepEqual(landClip(intersect)(zone, land), intersect(zone, land), `case ${i}`);
  }
});

test('a polygon is remembered with the land it was cut to', () => {
  const clip = landClip(intersect), zone = many([[box(0, 0, 1, 1)], [box(3, 0, 4, 1)]]), wide = many([[box(-1, -1, 5, 2)]]), low = many([[box(-1, -1, 5, 0.5)]]);
  let calls = 0;
  const counted = landClip((a, b) => { calls++; return intersect(a, b); });
  counted(zone, wide); counted(zone, wide);
  assert.equal(calls, 2, 'one call for each polygon, and none the second time');
  for (const land of [wide, low, wide]) assert.deepEqual(clip(zone, land), intersect(zone, land));
});

test('where the library throws on a part, or two polygons start at one point, the whole zone is cut in one call', () => {
  const zone = many([[box(0, 0, 1, 1)], [box(3, 0, 4, 1)]]), land = many([[box(-1, -1, 5, 0.5)]]);
  const only = cut => (a, b) => { if (a !== zone) throw new Error('no part'); return cut(a, b); };
  assert.deepEqual(landClip(only(intersect))(zone, land), intersect(zone, land));
  assert.deepEqual(trimmer(only(difference))(zone, land), difference(zone, land));
  const low = [box(0, 0, 1, 1)], same = [box(0, 0, 2, 2)], above = [box(0, 5, 2, 7)];
  assert.equal(inOrder([[low], [same]], [many([low, same])]), null, 'no order between equal starts');
  assert.deepEqual(inOrder([[above], [low]], [many([low, above])]), [low, above], 'one above the other, both as drawn');
  assert.equal(inOrder([[above], [low]], [many([[[[0, 0], [1, 0.5], [1, 1], [0, 0]]]])]), null, 'nor where one was rounded: it may have stood to the left');
  // a piece the library cut off stands before its parent, whatever it starts at
  const off = [box(5, 0, 6, 1)], parent = [box(1, 0, 2, 1)], between = [box(3, 0, 4, 1)];
  assert.deepEqual(inOrder([[between], [off, parent]], []), [off, parent, between]);
});

test('polygons that touch, overlap or lie in one another are one group, and one in a hole is its own', () => {
  const ring = [box(0, 0, 10, 10), box(2, 2, 8, 8)];
  const count = polys => groups(polys).length;
  assert.equal(count([ring, [box(3, 3, 4, 4)]]), 2, 'an island in the lake');
  assert.equal(count([[box(0, 0, 10, 10)], [box(3, 3, 4, 4)]]), 1, 'one inside');
  assert.equal(count([[box(3, 3, 4, 4)], [box(0, 0, 10, 10)]]), 1, 'one inside, the other way');
  assert.equal(count([[box(0, 0, 1, 1)], [box(1, 1, 2, 2)]]), 1, 'a shared corner');
  assert.equal(count([[box(0, 0, 1, 1)], [box(1.1, 0, 2, 1)]]), 2, 'near and apart');
});

// --- the guard ---
const suspects = (a, b) => { const topo = ts.topology({ zones: { type: 'FeatureCollection', features: [a, b].map((polys, id) => ({ ...many(polys), id })) } }); return mayOverlap(topo.arcs, topo.objects.zones.geometries)(0, 1); };
test('the guard names every pair with a fault put in on purpose, and no sound pair', () => {
  // two neighbours along a border of many points, and an island of the second off the first
  const border = Array.from({ length: 41 }, (_, k) => [5 + Math.sin(k) / 4, k / 4]);
  const west = [[[[0, 0], ...border, [0, 10], [0, 0]]]], east = [[[[10, 0], [10, 10], ...border.toReversed(), [10, 0]]], [[[-3, 1], [-2, 1], [-2, 2], [-3, 1]]]];
  const zone = change => { const z = structuredClone(west); change(z); return z; };
  assert.equal(suspects(west, east), false, 'two neighbours');
  assert.equal(suspects(zone(z => z.push([box(20, 0, 21, 1)])), east), false, 'and a piece elsewhere');
  const faults = {
    'a zone moved': z => { for (const p of z[0][0]) p[0] += 0.001; },
    'a stretch of border moved': z => { for (let k = 12; k < 18; k++) z[0][0][k][0] += 0.01; },
    'one point over the border': z => { z[0][0][20][0] += 0.01; },
    'points lost': z => { z[0][0].splice(9, 8); },
    'a piece wholly inside': z => { z.push([box(7, 4, 8, 5)]); },
    'a zone laid over the other': z => { z.push([box(4, -1, 11, 11)]); },
    'the same polygon in both': z => { z.push(structuredClone(east[1])); },
  };
  for (const [what, change] of Object.entries(faults)) {
    const z = zone(change);
    assert.ok(km2(intersect(many(z), many(east))) > 0, `${what}: the two overlap`);
    assert.equal(suspects(z, east), true, what);
    assert.equal(suspects(east, z), true, `${what}, the other way`);
  }
  // one zone in the other's lake is sound; over the edge of the lake it is not
  const lake = [[box(0, 0, 10, 10), box(2, 2, 8, 8)]];
  assert.equal(suspects(lake, [[box(3, 3, 4, 4)]]), false);
  assert.equal(suspects(lake, [[box(7, 3, 9, 4)]]), true);
  // Only a count at the crossings shows this one. The hole of the first zone lies over its own outer ring, and the tallest
  // edge of each ring lies where the zone covers nothing. The second zone holds all of it and crosses nothing.
  const cut = [[[[0, 2], [0, 0], [1, 0], [1, 2], [0, 2]], [[0.5, -0.1], [-1, -0.1], [-1, 3], [0.5, 3], [0.5, -0.1]]]], round = [[box(-5, -5, 5, 5)]];
  assert.ok(km2(intersect(many(cut), many(round))) > 12000, 'half of the first zone lies in the second');
  assert.equal(suspects(cut, round), true, 'a hole over its own outer ring');
  // the same lake filled exactly, and with a flat border alone between the two
  assert.equal(suspects(lake, [[box(2, 2, 8, 8)]]), false);
  assert.equal(suspects([[box(0, 0, 1, 1)]], [[box(0, 1, 1, 2)]]), false);
  assert.equal(suspects([[box(0, 0, 4, 1)]], [[box(1, 0, 2, 1)]]), true, 'a piece between two flat borders');
  // the overlap is smaller than half of any edge, so no middle of an edge lies in it
  assert.equal(suspects([[box(0, 0, 10, 10)]], [[[[20, 0], [20, 10], [9.9, 4], [20, 0]]]]), true, 'the tip of a spike');
});

test('the guard names the zones on the two sides of an arc that crosses itself, and flat arcs', () => {
  // one border between two zones, drawn as arcs by hand: it makes a loop, so each zone lies on both sides of it
  const loop = [[0, 0], [2, 2], [2, 3], [1, 3], [1, 2], [3, 0]], west = [[3, 0], [3, -5], [0, -5], [0, 0]], east = [[3, 0], [9, 0], [9, 9], [0, 9], [0, 0]];
  const zones = [{ id: 'a', type: 'Polygon', arcs: [[0, 1]] }, { id: 'b', type: 'Polygon', arcs: [[0, 2]] }];
  const whole = lines => turf.polygon([lines.reduce((all, l) => [...all, ...(all.length ? l.slice(1) : l)], [])]);
  assert.ok(km2(intersect(whole([loop, west]), whole([loop, east]))) > 0, 'the loop lies in both');
  assert.equal(mayOverlap([loop, west, east], zones)('a', 'b'), true);
  const plain = [[0, 0], [1, 1], [2, 1], [3, 0]];
  assert.equal(mayOverlap([plain, west, east], zones)('a', 'b'), false, 'the same border without the loop');
  // From a flat arc the zones are counted to the north. Only the flat arcs of two boxes are given, since the upright
  // sides would name the pair too.
  const floor = [[0, 0], [1, 0], [3, 0]], low = [[3, 1], [0, 1]], high = [[3, 2], [0, 2]];
  assert.equal(mayOverlap([floor, low, high], zones)('a', 'b'), true);
  assert.equal(mayOverlap([floor, low, [[3, -2], [0, -2]]], zones)('a', 'b'), false, 'one above the floor, one below');
});

test('the overlap of two zones is added up from their polygons, each two once', () => {
  let calls = 0;
  const counted = (a, b) => { calls++; return intersect(a, b); };
  const a = many([[box(0, 0, 1, 1)], [box(3, 0, 4, 1)]]), b = many([[box(0.9, 0.2, 3.1, 0.8)]]), sum = km2(intersect(a, b));
  assert.equal(overlapOver(sum * 1.001, counted)(a, b), false);
  assert.equal(overlapOver(sum * 0.999, counted)(a, b), true);
  const over = overlapOver(1e9, counted);
  calls = 0; over(a, b); over(a, b);
  assert.equal(calls, 2, 'nothing is cut twice');
  assert.equal(overlapOver(1e9, () => { throw new Error('no'); })(a, b), true, 'where the library throws, the check runs');
});

test('with no rounding there are no arcs to judge by, and the guard clears no pair', () => {
  const zones = [{ id: 'a', family: 'a' }, { id: 'b', family: 'b' }].map((z, i) => ({ ...z, geometry: turf.polygon([box(i, 0, i + 2, 1)]).geometry, clip: turf.polygon([box(-1, -1, 5, 2)]) }));
  const run = smoothing => coverage({ zones, prio: f => f === 'a' ? 0 : 1, together: () => true, smoothing, fail: assert.fail, where: 'x', intersect, difference }).suspect;
  assert.equal(run(0), null);
  assert.equal(run(4)('a', 'b'), false);
});

// --- the check behind the guard, in a story ---
// One zone lies in a bay of the other. Its own border has many points and keeps its place. The bay has three, so the
// rounding cuts its corner off and fills the head of the bay: the two overlap, though nothing trimmed them.
// lift is how far above the head of the bay the inner zone starts.
const bay = (depth, lift = 0.02) => { const tip = [2.5, 47 + depth + lift + 0.3]; return {
  outer: { type: 'Polygon', coordinates: [[[1, 47], [5, 47], [5, 48.5], [3, 47 + depth], [1, 48.5], [1, 47]]] },
  inner: { type: 'Polygon', coordinates: [[tip, ...Array.from({ length: 40 }, (_, k) => [3 + (k - 19) / 40, 47 + depth + lift + Math.abs(k - 19) / 40 * 0.6]), [3.5, 48.6], [2.5, 48.6], tip]] },
}; };
function clean({ outer, inner }, { priority = 1, smoothing = 4 } = {}) {
  const M = { extent: [-1, 45, 7, 50], countries: ['France'], land: ['France'], smoothing, families: { a: { priority: 0 }, b: { priority } } };
  const zones = { inner: { id: 'inner', family: 'a', geometry: inner }, outer: { id: 'outer', family: 'b', geometry: outer } }, fail = (where, line) => { throw new Error(`${where}: ${line}`); };
  cutLand(M, zones, () => {});
  const rules = zoneRules(zones, M, [{ harita: { zones: ['inner', 'outer'] } }], () => 'key', 'code'), found = [];
  const { shapes } = coverage({ ...rules, zones: rules.ordered.map(z => ({ ...z, clip: cutLand(M, {}, () => {}).land })), fail, where: 'x', intersect, difference });
  cleanZones(rules, { where: 'x', log: () => {}, fail, clash: line => found.push(line) });
  return { found, overlap: km2(intersect(shapes.inner, shapes.outer)) };
}
test('two zones the rounding laid over each other are told, trimmed or not, with the area of the whole check', () => {
  for (const how of [{}, { priority: 0 }]) {
    const { found, overlap } = clean(bay(0.5), how);
    assert.ok(overlap > 1, `the bay fills up: ${overlap} km2`);
    assert.deepEqual(found, [`x: zones "inner" and "outer" overlap by ${overlap.toFixed(1)} km2`], how.priority === 0 ? 'of equal priority' : 'trimmed apart');
  }
});

// A pair the guard names is told from 1 km2 on, as the whole check tells it. The two overlaps lie close on both sides of
// that, so a threshold that lets a small one go untold fails here.
test('a small overlap is told from 1 km2 on, trimmed or not', () => {
  for (const how of [{}, { priority: 0 }]) {
    const over = clean(bay(0.5, 0.2385), how), under = clean(bay(0.5, 0.2415), how);
    assert.ok(over.overlap > 1 && over.overlap < 2, `between 1 and 2 km2: ${over.overlap}`);
    assert.deepEqual(over.found, [`x: zones "inner" and "outer" overlap by ${over.overlap.toFixed(1)} km2`]);
    assert.ok(under.overlap > 0.5 && under.overlap < 1, `between 0.5 and 1 km2: ${under.overlap}`);
    assert.deepEqual(under.found, []);
  }
});
