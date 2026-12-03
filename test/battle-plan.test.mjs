// Water in a battle plan is ground, not a side: its features say so, and the map then fades no unit when it is pointed at.
import { test } from 'node:test';
import assert from 'node:assert/strict';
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
