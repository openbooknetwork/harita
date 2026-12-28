// The strings build kitap i18n asks for, ctx.strings: the engine registers every string it registers in a build, in
// the same order, and cuts no border, joins no land, cleans no zone and writes no file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { buildPages, i18n } from './_kitap.mjs';

const EXAMPLE = fileURLToPath(new URL('../example/', import.meta.url));
const STORY = 'content/settlement-of-iceland', BATTLE = 'content/shared/battles/althing-1012', SHARED = 'content/shared/zones/island-930';
const LANGS = ['tr', 'de'];
const quiet = () => {};
const tmp = name => fs.mkdtempSync(path.join(os.tmpdir(), `harita-${name}-`));
const read = (root, f) => fs.readFileSync(path.join(root, f), 'utf8');
const edit = (root, f, from, to) => { assert.ok(read(root, f).includes(from), `${f} holds ${from}`); fs.writeFileSync(path.join(root, f), read(root, f).replace(from, to)); };
// every file below a folder with its bytes, but the folders a test names
const tree = (root, skip = []) => Object.fromEntries(fs.readdirSync(root, { recursive: true }).map(f => f.split(path.sep).join('/')).sort()
  .filter(f => !skip.some(s => f === s || f.startsWith(s + '/')) && fs.statSync(path.join(root, f)).isFile()).map(f => [f, read(root, f)]));

// The example in three languages, with each kind of string the engine holds: a country's label, written in story.yaml
// or left to the catalogue, a zone of the story, a zone of the book in its own folder, a battle's folder, an emblem's
// name, markers and routes.
function book({ labels = 'labels: { countries: true, names: { Iceland: { en: Ísland } } }' } = {}) {
  const root = tmp('strings'), island = `${STORY}/pages/020-althing/zones/island.geojson`;
  fs.cpSync(EXAMPLE, root, { recursive: true });
  edit(root, `${STORY}/story.yaml`, 'labels: { countries: true, names: { Iceland: { en: Ísland } } }', labels);
  edit(root, 'plugins/emblems/ring.mjs', 'properties: { color }', "properties: { color, family: 'settled', id: 'ring', name: 'The Althing' }");
  fs.mkdirSync(path.join(root, SHARED), { recursive: true });
  fs.writeFileSync(path.join(root, SHARED, 'zone.geojson'), JSON.stringify({ ...JSON.parse(read(root, island)), properties: { family: 'settlers', name: 'The settled island', clip: ['Iceland'] } }));
  fs.rmSync(path.join(root, island));
  for (const page of ['020-althing', '030-kristnitaka']) edit(root, `${STORY}/pages/${page}/page.yaml`, 'zones: [island]', 'zones: [island-930]');
  edit(root, `${STORY}/story.yaml`, 'color_dark: "#6fa3d6" }', 'color_dark: "#6fa3d6", aliases: [settlers] }');
  edit(root, `${STORY}/story.yaml`, 'languages: [en]', `languages: [en, ${LANGS.join(', ')}]`);
  edit(root, 'site.yaml', 'languages: [en]', `languages: [en, ${LANGS.join(', ')}]`);
  for (const dir of [path.join(root, STORY, 'pages'), path.join(root, BATTLE, 'pages')])
    for (const f of fs.readdirSync(dir, { recursive: true })) if (f.endsWith('en.md')) for (const l of LANGS) fs.copyFileSync(path.join(dir, f), path.join(dir, f.replace(/en\.md$/, `${l}.md`)));
  return root;
}
const strings = (root, opts = {}) => buildPages({ root, log: quiet, localAssets: true, strings: true, ...opts });
const whole = (root, opts = {}) => buildPages({ root, log: quiet, localAssets: true, out: tmp('out'), cache: tmp('cache'), ...opts });
const keysOf = r => r.i18n.stories['settlement-of-iceland'].entries.map(e => e.key);

test('a strings build gives the catalogues of a build, key by key and in order, in every language', () => {
  for (const labels of [undefined, 'labels: { countries: true }']) {
    const root = book(labels && { labels }), a = strings(root), b = whole(root);
    assert.deepEqual(a.i18n, b.i18n);
    // deepEqual holds two objects equal whatever the order of their keys, and a catalogue is written in that order
    assert.equal(JSON.stringify(a.i18n), JSON.stringify(b.i18n));
    const keys = keysOf(a), at = k => { assert.ok(keys.includes(k), `${k} is a key`); return keys.indexOf(k); };
    assert.ok(keys.some(k => k.startsWith('emblems.')) && keys.some(k => k.startsWith('zones.')) && keys.some(k => k.startsWith('markers.')), 'the page\'s strings');
    assert.ok(at('labels.Iceland') > Math.max(...keys.map((k, i) => /^(emblems|zones|markers|routes)\./.test(k) ? i : 0)) && at('labels.Iceland') < at('story.title'), 'the label comes after the reading and before the story\'s title');
    assert.equal(a.i18n.stories['settlement-of-iceland'].entries.find(e => e.key === 'labels.Iceland').shared, !labels ? false : true, 'a label of the atlas may be left out of a catalogue, one written in story.yaml may not');
    assert.deepEqual(Object.values(a.i18n.folders).map(f => f.kind).sort(), ['battle', 'zone']);
    // the files kitap i18n writes from each, in each language
    const one = book(labels && { labels }), two = book(labels && { labels });
    for (const lang of LANGS) {
      const lines = [[], []];
      i18n({ root: one, lang, log: l => lines[0].push(l) });
      i18n({ root: two, lang, log: l => lines[1].push(l), strings: false });
      assert.deepEqual(lines[0], lines[1]);
      for (const f of [`${STORY}/i18n/${lang}.yaml`, `${BATTLE}/i18n/${lang}.yaml`, `${SHARED}/i18n/${lang}.yaml`, `i18n/${lang}.yaml`]) assert.ok(read(one, f).length, `${f} is written`);
    }
    assert.deepEqual(tree(one, ['dist', '.cache']), tree(two, ['dist', '.cache']));
    // a label left to the atlas is in no catalogue until a translator adds it, and one of story.yaml is a key to fill
    assert.equal(/^labels\.Iceland: ""$/m.test(read(one, `${STORY}/i18n/tr.yaml`)), !labels);
  }
});

test('a strings build writes no file: no cleaned zones, no card, no zone comparison, nothing in dist/', () => {
  const root = book(), before = tree(root), cache = tmp('cache'), out = tmp('out');
  strings(root);
  strings(root, { story: 'settlement-of-iceland' });
  assert.deepEqual(tree(root), before);
  assert.ok(!fs.existsSync(path.join(root, '.cache')) && !fs.existsSync(path.join(root, 'dist')));
  strings(root, { cache, out });
  assert.deepEqual([fs.readdirSync(cache, { recursive: true }), fs.readdirSync(out, { recursive: true })], [[], []]);
  // a build writes each of them there
  buildPages({ root, log: quiet, localAssets: true, cache, out });
  const files = fs.readdirSync(cache, { recursive: true }).map(f => f.split(path.sep).join('/'));
  for (const f of [/^stories\/settlement-of-iceland\/zones-\w+\.topo\.json$/, /^stories\/settlement-of-iceland\/zones\.topo\.json$/, /^stories\/settlement-of-iceland\/card\.json$/, /^zones\.html$/]) assert.ok(files.some(x => f.test(x)), `a build writes ${f}`);
  assert.ok(fs.existsSync(path.join(out, 'settlement-of-iceland/index.html')));
});

// The clip of the borders is the first step of the map's geometry and the cleaning of the zones its last, with the
// union of the land and the topology between them. Each stops a build on a fault only it can find, so a strings
// build that passes such a story has run neither.
test('a strings build cuts no border and cleans no zone: a fault only they find does not stop it', () => {
  // a country that lies outside the extent is found by the clip
  const far = book();
  edit(far, `${STORY}/story.yaml`, 'countries: [Iceland]', 'countries: [Iceland, Japan]');
  assert.throws(() => whole(far), /country "Japan" lies outside the extent/);
  assert.ok(keysOf(strings(far)).includes('labels.Japan'));
  // two zones of one priority that share ground on a page are found by the cleaning
  const over = book(), [x, y] = [-18.5, 64.9], box = (w, s, e, n) => [[w, s], [e, s], [e, n], [w, n], [w, s]];
  edit(over, `${STORY}/story.yaml`, 'families:\n', 'families:\n  held: { priority: 0, color: "#c62828" }\n');
  fs.mkdirSync(path.join(over, STORY, 'shared/zones'), { recursive: true });
  for (const [id, family, ring] of [['west', 'settled', box(x - 0.6, y - 0.25, x + 0.2, y + 0.25)], ['east', 'held', box(x - 0.2, y - 0.25, x + 0.6, y + 0.25)]])
    fs.writeFileSync(path.join(over, STORY, 'shared/zones', id + '.geojson'), JSON.stringify({ type: 'Feature', properties: { id, family, name: id }, geometry: { type: 'Polygon', coordinates: [ring] } }));
  edit(over, `${STORY}/pages/030-kristnitaka/page.yaml`, 'zones: [island-930]', 'zones: [west, east]');
  assert.throws(() => whole(over), /overlap by/);
  const keys = keysOf(strings(over));
  assert.ok(keys.includes('zones.west.name') && keys.includes('zones.east.name'));
  assert.ok(i18n({ root: over, lang: 'tr', story: 'settlement-of-iceland', log: quiet }).length, 'and kitap i18n writes its catalogues');
});

test('a fault of a string or of a name still stops a strings build', () => {
  const stops = (from, to, pattern) => { const root = book(); edit(root, `${STORY}/story.yaml`, from, to); assert.throws(() => strings(root), pattern); assert.throws(() => whole(root), pattern); };
  stops('names: { Iceland: { en: Ísland } }', 'names: { Iceland: { tr: İzlanda } }', /labels\.Iceland: no "en" text/);
  stops('title: { en: The Settlement of Iceland }', 'title: { tr: İzlanda }', /story\.title: no "en" text/);
  stops('countries: [Iceland]', 'countries: [Iceland, Atlantis]', /Atlantis/);
  stops('names: { Iceland: { en: Ísland } }', 'names: { Norway: { en: Noreg } }', /Norway/);
});
