// Water in a battle plan is ground, not a side: its features say so, and the map then fades no unit when it is pointed at.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UNIT_TYPES } from '../src/schema.mjs';
import { SILHOUETTES } from '../src/emblems/silhouettes.mjs';
import battlePlan from '../src/emblems/battle-plan.mjs';

test('water is terrain, units are not', () => {
  const out = battlePlan({
    water: [{ path: [[12.0, 41.0], [12.01, 41.0]], name: 'The river' }],
    units: [{ side: 'neutral', type: 'infantry', at: [12.005, 41.002], facing: 180, width: 200, depth: 60, name: 'The legion' }],
  });
  const feats = out.fc?.features ?? out.features;
  const water = feats.filter(f => f.properties.id === 'the-river'), units = feats.filter(f => f.properties.id === 'the-legion');
  assert.ok(water.length && water.every(f => f.properties.terrain === true));
  assert.ok(units.length && units.every(f => !f.properties.terrain));
});

test('the rings of a blast are true to scale, and the sign stands on top', () => {
  const at = [132.45, 34.39], { features } = battlePlan({ blasts: [{ at, rings: [{ radius: 3000, name: 'Far' }, { radius: 1000, name: 'Near' }], name: 'Centre' }] });
  const metres = ([lon, lat]) => Math.hypot((lon - at[0]) * 111320 * Math.cos(at[1] * Math.PI / 180), (lat - at[1]) * 110540);
  for (const [id, r] of [['near', 1000], ['far', 3000]]) {
    const band = features.find(f => f.properties.id === id);
    for (const p of band.geometry.coordinates[0]) assert.ok(Math.abs(metres(p) - r) < 3, `${id}: ${metres(p)}`);
    assert.equal(features.find(f => f.properties.id === id && f.properties.tag).properties.tag.metres, r);
  }
  assert.equal(features.at(-1).properties.id, 'centre');
});

test('every silhouette is a unit type and draws inside its width and depth', () => {
  for (const type of Object.keys(SILHOUETTES)) for (const count of [undefined, 1, 5]) {
    const at = [0, 0], u = { side: 'neutral', type, at, width: 2000, depth: 1000, ...(count ? { count } : {}) };
    const points = battlePlan({ units: [u] }).features.flatMap(f => f.geometry.coordinates.flat());
    assert.ok(points.length && UNIT_TYPES.includes(type), type);
    for (const [lon, lat] of points) {
      assert.ok(Number.isFinite(lon) && Number.isFinite(lat), `${type} ${count}`);
      assert.ok(Math.abs(lon * 111320) <= 1003 && Math.abs(lat * 110540) <= 503, `${type} ${count}: ${lon * 111320}, ${lat * 110540}`);
    }
  }
});
