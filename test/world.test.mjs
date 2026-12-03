// The base map's land: Natural Earth countries with the large lakes cut out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as turf from '@turf/turf';
import { world, withoutLakes } from '../src/world.mjs';

test('withoutLakes cuts the large lakes out of the land, the small ones stay land', () => {
  const clipped = name => turf.bboxClip(world().find(f => f.properties.name === name), [135.5, 34.8, 136.6, 35.7]).geometry;
  const japan = withoutLakes(clipped('Japan'));
  assert.ok(!turf.booleanPointInPolygon([136.08, 35.25], japan), 'Lake Biwa is water');
  assert.ok(turf.booleanPointInPolygon([135.77, 35.01], japan), 'Kyoto is land');
  // a piece of land with no lake near it comes back as it was
  const sicily = turf.bboxClip(world().find(f => f.properties.name === 'Italy'), [12.3, 37.8, 12.6, 38.1]).geometry;
  assert.deepEqual(withoutLakes(sicily), sicily);
});
