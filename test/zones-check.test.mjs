// harita zones --check: the zones of one story held as the build holds them, with nothing cut and no page needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { check } from './_kitap.mjs';
import { zoneFaults } from '../src/storyzones.mjs';
import { zoneOverlaps } from '../src/overlaps.mjs';
import { noCountry } from '../src/countries.mjs';

const EXAMPLE = fileURLToPath(new URL('../example/', import.meta.url));
const ID = 'settlement-of-iceland', STORY = `content/${ID}`;
const quiet = () => {};
function copy() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'harita-zones-'));
  fs.cpSync(EXAMPLE, root, { recursive: true });
  return root;
}
const write = (root, file, text) => {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), text);
};
const edit = (root, file, from, to) =>
  write(root, file, fs.readFileSync(path.join(root, file), 'utf8').replace(from, to));
const zone = (props, type = 'Feature') => JSON.stringify({
  type, properties: { family: 'settled', name: 'A zone', ...props },
  geometry: { type: 'Polygon', coordinates: [[[-22, 64], [-21, 64], [-21, 65], [-22, 65], [-22, 64]]] } });

test('the example has no fault, and neither has a story with no page yet', () => {
  const root = copy();
  assert.deepEqual(zoneFaults({ root, story: ID }), []);
  fs.rmSync(path.join(root, STORY, 'pages'), { recursive: true });
  write(root, `${STORY}/shared/zones/coast.geojson`, zone({ clip: ['Iceland'] }));
  assert.deepEqual(zoneFaults({ root, story: ID }), []);
  // the book's check refuses such a story, which is why the zones have a check of their own
  assert.deepEqual(check({ root, story: ID, log: quiet }), [`${STORY}: no pages`]);
  assert.throws(() => zoneFaults({ root, story: 'no-such-story' }), /"no-such-story" is not a story folder/);
});

test('a bad story gives the zones check the lines the book\'s check gives', () => {
  const root = copy();
  write(root, `${STORY}/shared/zones/010-cosmodrome.geojson`, zone({ clip: ['Baikonur'] }));
  write(root, `${STORY}/shared/zones/nobody.geojson`, zone({ family: 'norse' }));
  write(root, `${STORY}/shared/zones/broken.geojson`, zone({}, 'Shape'));
  write(root, `${STORY}/shared/zones/cut.geojson`, '{ "type": ');
  write(root, `${STORY}/pages/010-landnam/zones/southwest-copy.geojson`, zone({ id: 'southwest' }));
  write(root, `${STORY}/shared/zones.yaml`, ['lost: { zone: nowhere }', 'far: { zone: island, clip: [Greenland] }',
    'odd: { zone: island, family: norse }', 'steppe: { zone: island, clip: [Iceland, Baikonur] }',
    'loop: { zone: loop2 }', 'loop2: { zone: loop }', 'fine: { zone: island, clip: [Iceland] }'].join('\n') + '\n');
  const lines = zoneFaults({ root, story: ID });
  assert.deepEqual(lines, check({ root, story: ID, log: quiet }));
  assert.equal(lines.length, 11, lines.join('\n'));
  const told = `clip country "Baikonur" is not in the story's countries: ${noCountry('Baikonur')}`;
  assert.ok(lines.includes(`${STORY}/shared/zones/010-cosmodrome.geojson: ${told}`), lines.join('\n'));
  const entry = n => `${STORY}/shared/zones.yaml: clip country "${n}" is not in the countries of ${STORY}/story.yaml`;
  assert.ok(lines.includes(`${entry('Baikonur')}: ${noCountry('Baikonur')}`));
  assert.ok(lines.includes(entry('Greenland')));
  assert.ok(lines.includes(`${STORY}/shared/zones/nobody.geojson: unknown family "norse"`));
  assert.ok(lines.includes(`${STORY}/shared/zones.yaml: unknown zone "nowhere"`));
});

test('a zone of the book that a page or an include names is read, its clip too', () => {
  const root = copy(), shared = id => `content/shared/zones/${id}/zone.geojson`;
  write(root, shared('steppe-1900'), zone({ clip: ['Baikonur'] }));
  write(root, shared('north-900'), zone({ clip: ['Greenland'] }));
  write(root, shared('idle-900'), zone({ clip: ['Baikonur'] }));
  edit(root, `${STORY}/pages/020-althing/page.yaml`, 'zones: [island]', 'zones: [island, steppe-1900, nowhere]');
  write(root, `${STORY}/pages/040-althing-battle/include.yaml`, 'battle: althing-1012\nzones: [north-900]\n');
  const lines = zoneFaults({ root, story: ID }), list = `the countries of ${STORY}/story.yaml`;
  assert.deepEqual(lines, check({ root, story: ID, log: quiet }));
  // the zone no one names is not read, and a zone no file gives is told at the page
  assert.deepEqual(lines, [`${shared('north-900')}: clip country "Greenland" is not in ${list}`,
    `${shared('steppe-1900')}: clip country "Baikonur" is not in ${list}: ${noCountry('Baikonur')}`,
    `${STORY}/pages/020-althing/page.yaml: unknown zone "nowhere"`]);
});

test('a name of story.yaml the map lacks is told what to write, by the check as by the build', () => {
  const root = copy();
  edit(root, `${STORY}/story.yaml`, 'countries: [Iceland]', 'countries: [Iceland, Baikonur, Thule]');
  edit(root, `${STORY}/story.yaml`, 'land: [Iceland]', 'land: [Iceland, Baikonur, Greenland]');
  const lines = zoneFaults({ root, story: ID });
  assert.deepEqual(lines, [`${STORY}: country ${noCountry('Baikonur')}`,
    `${STORY}: country "Thule" is not a country name in Natural Earth`,
    `${STORY}: land "Greenland" is not in countries`]);
  // the build stops on the first of them, in the same words
  assert.deepEqual(zoneOverlaps({ root, story: ID, cache: path.join(root, '.cache', 'kitap') }), [lines[0]]);
  // with the zones kept from a clean check too: the names are no part of the zones' key
  const cache = path.join(root, '.cache', 'warm');
  edit(root, `${STORY}/story.yaml`, 'countries: [Iceland, Baikonur, Thule]', 'countries: [Iceland]');
  edit(root, `${STORY}/story.yaml`, 'land: [Iceland, Baikonur, Greenland]', 'land: [Iceland]');
  assert.deepEqual(zoneOverlaps({ root, story: ID, cache }), []);
  assert.ok(fs.existsSync(path.join(cache, 'stories', ID, 'zones.topo.json')), 'the clean check kept the zones');
  edit(root, `${STORY}/story.yaml`, 'countries: [Iceland]', 'countries: [Iceland, Baikonur]');
  assert.deepEqual(zoneOverlaps({ root, story: ID, cache }), [`${STORY}: country ${noCountry('Baikonur')}`]);
  edit(root, `${STORY}/story.yaml`, 'countries: [Iceland, Baikonur]', 'countries: [Iceland]');
  edit(root, `${STORY}/story.yaml`, 'names: { Iceland:', 'names: { Greenland:');
  assert.deepEqual(zoneOverlaps({ root, story: ID, cache }), [`${STORY}: labels name "Greenland" is not in countries`]);
  edit(root, `${STORY}/story.yaml`, 'names: { Greenland:', 'names: { Iceland:');
  edit(root, `${STORY}/story.yaml`, 'land: [Iceland]', 'land: [Iceland, Baikonur, Greenland]');
  edit(root, `${STORY}/story.yaml`, 'names: { Iceland:', 'names: { Baikonur:');
  const told = noCountry('Baikonur');
  assert.deepEqual(zoneFaults({ root, story: ID }), [`${STORY}: land "Baikonur" is not in countries: ${told}`,
    `${STORY}: land "Greenland" is not in countries`, `${STORY}: labels name "Baikonur" is not in countries: ${told}`]);
  // a story.yaml that does not read is the one line
  write(root, `${STORY}/story.yaml`, 'title: [');
  assert.equal(zoneFaults({ root, story: ID }).length, 1);
});
