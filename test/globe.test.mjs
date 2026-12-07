// The main page's globe: what the engine hands kitap for it. The globe itself runs in a browser, on MapLibre.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import engine from '../src/index.mjs';

test('the globe gets the middle of each story\'s map, MapLibre among the libraries, and the outline of the land in dist/vendor/', () => {
  assert.deepEqual(engine.home.place({ extent: [-10, 29.5, 34, 47] }), { center: [12, 38.25] });
  assert.equal(engine.home.place({}), null, 'a story with no extent has no pin');
  const shipped = engine.client.libraries.map(([name]) => name);
  for (const name of engine.home.libraries) assert.ok(shipped.includes(name), `${name} is one of the libraries the build copies`);
  assert.ok(fs.readFileSync(engine.home.script, 'utf8').includes('KITAP_HOME'));
  const vendor = fs.mkdtempSync(path.join(os.tmpdir(), 'harita-vendor-')), land = engine.home.config().land;
  engine.vendor(vendor);
  assert.match(land, /^vendor\/world-atlas@\d+\.\d+\.\d+\/land-110m\.json$/, 'the folder names the version, so a browser keeps the file');
  const world = JSON.parse(fs.readFileSync(path.join(vendor, land.slice('vendor/'.length)), 'utf8'));
  assert.ok(world.objects.land, 'the file the globe fetches holds the land');
});
