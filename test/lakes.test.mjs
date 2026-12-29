// A page with lakes: false: the lakes a country surrounds are land again, in the borders, the land and the zones.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as turf from '@turf/turf';
import { cutLand } from '../src/clean.mjs';
import { lakeRings, dropRings, filledLakes } from '../src/lakes.mjs';
import { PageMap } from '../src/schema.mjs';

const LAKES = { Tuz: [33.4, 38.8], Van: [42.9, 38.6], Beyşehir: [31.5, 37.75], Eğirdir: [30.87, 38.05] };
const at = (p, geometry) => turf.booleanPointInPolygon(p, geometry);
const cut = (names, extent) => cutLand({ extent, countries: names, land: names }, {}, () => {});

test('the four large lakes of Turkey are filled in the country, the land and a zone', () => {
  const { countries, land } = cut(['Turkey'], [25, 35.6, 45, 42.6]);
  const got = filledLakes({ countries, land, shapes: { turkey: turf.feature(land.geometry) }, zones: ['turkey'] });
  for (const [name, p] of Object.entries(LAKES)) {
    assert.ok(!at(p, land.geometry), `${name} is water`);
    for (const g of [got.countries[0].geometry, dropRings(land.geometry, got.land), got.zones.turkey.geometry]) assert.ok(at(p, g), `${name} is filled`);
  }
});

test('a hole that is no lake stays, and the islands of a filled lake go', () => {
  const box = (w, s, e, n) => turf.bboxPolygon([w, s, e, n]).geometry.coordinates[0];
  const g = { type: 'MultiPolygon', coordinates: [[box(0, 0, 10, 10), box(1, 1, 3, 3), box(5, 5, 8, 8)], [box(6, 6, 7, 7)], [box(1.5, 1.5, 2, 2)]] };
  const found = lakeRings(g, [[5, 5, 8, 8]]);
  assert.deepEqual([found.holes, found.islands], [[[0, 2]], [1]]);
  assert.deepEqual(dropRings(g, found).coordinates, [[box(0, 0, 10, 10), box(1, 1, 3, 3)], [box(1.5, 1.5, 2, 2)]]);
});

test('a lake across the border of two countries stays water in the land and in a zone', () => {
  const { countries, land } = cut(['Albania', 'Macedonia', 'Greece'], [19, 39, 24, 43]), ohrid = [20.72, 41.03];
  assert.ok(lakeRings(land.geometry).boxes.some(b => at(ohrid, turf.bboxPolygon(b))), 'Ohrid is a hole of the joined land');
  const got = filledLakes({ countries, land, shapes: { all: turf.feature(land.geometry) }, zones: ['all'] });
  assert.ok(!at(ohrid, dropRings(land.geometry, got.land)));
  assert.ok(!got.zones.all || !at(ohrid, got.zones.all.geometry));
});

test('lakes takes false alone', () => {
  const page = { bbox: [25, 35, 45, 43] };
  assert.equal(PageMap.parse({ ...page, lakes: false }).lakes, false);
  assert.equal(PageMap.parse(page).lakes, undefined);
  assert.match(PageMap.safeParse({ ...page, lakes: true }).error.issues[0].message, /write false or leave it out/);
});
