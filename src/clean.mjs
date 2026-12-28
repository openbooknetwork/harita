// The cleaned zones of a story, and everything that shapes them: the land and the countries a zone is clipped to, the
// rules of which zones trim each other and in what order, the cleaning itself, and the key the build saves them under.
// The key holds a hash of this file, of the files it imports and of the geometry libraries, so an edit here makes
// every story's saved shapes stale, and an edit anywhere else in harita does not. Hence the border: this file,
// coverage.mjs and world.mjs import no other file of harita's, and what is made here for the zones stays here until it
// is used. That holds two things. Each zone's clip is kept in this file from cutLand to cleanZones. The rules come
// from zoneRules as one frozen object, and cleanZones takes that object and no other. It does not hold what they are
// made from: the zone objects and the story's map fields, M, are the engine's, and are read here three times, in
// cutLand, in zoneRules and in cleanZones. An engine that changed a zone's clip names, family or geometry, or M's land
// or families, between those calls would have shapes saved under a key made from other values. Nothing in the code
// stops that. The stored shapes of test/clean.test.mjs are the guard, with the tests of the border.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import * as turf from '@turf/turf';
import { coverage, boxesMeet, overlapOver } from './coverage.mjs';
import { world, withoutLakes, marginBox } from './world.mjs';

const require = createRequire(import.meta.url);
export const km2 = f => turf.area(f) / 1e6;
const intersect = (a, b) => turf.intersect(turf.featureCollection([a, b]));
const difference = (a, b) => turf.difference(turf.featureCollection([a, b]));

// the files of src/ and the libraries the cleaned zones come from
export const HASHED_FILES = ['clean.mjs', 'coverage.mjs', 'world.mjs', 'lakes-10m.json'];
// polyclip-ts does the cutting under turf's intersect, difference and union, with the numbers of bignumber.js and the
// trees of splaytree-ts. A lockfile may move any of the three with turf's version as it was, so each is in the key.
export const HASHED_LIBRARIES = ['@turf/turf', 'world-atlas', 'topojson-server', 'topojson-client', 'polyclip-ts', 'bignumber.js', 'splaytree-ts'];
// The package.json of a library as find resolves it. polyclip-ts does not export its own, so it is looked for by path:
// the folders above the library's entry file, up to the one whose package.json has the name. No such folder is an
// error and stops the load: a key made with a version that was not read would be a wrong key.
function packageOf(find, name) {
  const entry = find.resolve(name);
  for (let dir = path.dirname(entry), up; ; dir = up) {
    const file = path.join(dir, 'package.json');
    if (fs.existsSync(file)) { const { name: found, version } = JSON.parse(fs.readFileSync(file, 'utf8')); if (found === name && typeof version === 'string') return { file, version }; }
    if ((up = path.dirname(dir)) === dir) throw new Error(`cannot find ${name}'s package.json above ${entry}`);
  }
}
// The copies that cut are the ones turf's own packages load, not one harita could resolve itself: @turf/turf loads
// @turf/intersect, @turf/difference and @turf/union, and each of those asks for polyclip-ts on its own. An install
// may give them different copies, so the versions of all three are read, and of each copy's two libraries: the
// distinct ones, sorted, one as a rule.
export function libraryVersion(name) {
  if (!['polyclip-ts', 'bignumber.js', 'splaytree-ts'].includes(name)) return require(name + '/package.json').version;
  const turfs = createRequire(require.resolve('@turf/turf'));
  const cutters = ['@turf/intersect', '@turf/difference', '@turf/union'].map(t => packageOf(createRequire(turfs.resolve(t)), 'polyclip-ts'));
  const found = name === 'polyclip-ts' ? cutters : [...new Set(cutters.map(c => c.file))].map(file => packageOf(createRequire(file), name));
  return [...new Set(found.map(f => f.version))].sort().join(' ');
}
// the code the cleaned zones come from, as one hash: the hashed files as dir holds them, and the libraries' versions
export const geometryCode = dir => crypto.createHash('sha256').update(HASHED_FILES.map(f => fs.readFileSync(path.join(dir, f), 'utf8')).concat(HASHED_LIBRARIES.map(libraryVersion)).join('\n')).digest('hex');
// part of each story's zone cache key
export const GEOMETRY_CODE = geometryCode(path.dirname(fileURLToPath(import.meta.url)));

// The countries of a story as the map draws them, its land, and what each zone is clipped to: the land, or the
// countries its clip names. The clips stay here, for cleanZones. check(countries) holds the caller's faults, before
// the land is joined: the union of a name that is missing would throw first.
const clipOf = new WeakMap();
export function cutLand(M, zones, check) {
  // borders are cut to the extent plus a margin, so a country with a long coastline elsewhere stays out of the bundle
  const clipBox = marginBox(M.extent);
  // bboxClip leaves an empty polygon for every piece outside the box, which the geometry library refuses
  const clip = f => { const g = turf.bboxClip(f, clipBox).geometry, polys = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).filter(p => p.length && p[0].length >= 4); return polys.length === 1 ? turf.polygon(polys[0]).geometry : turf.multiPolygon(polys).geometry; };
  // the large lakes are cut out after the clip, so the map draws them as water and the zones' land clip leaves them out
  const countries = world().filter(f => M.countries.includes(f.properties.name))
    .map(f => ({ type: 'Feature', id: f.id, properties: { name: f.properties.name }, geometry: withoutLakes(clip(f)) }));
  check(countries);
  const landParts = M.land.map(n => countries.find(f => f.properties.name === n));
  const land = landParts.length > 1 ? turf.union(turf.featureCollection(landParts)) : landParts[0];
  // each zone is clipped to the land, or to the countries its clip names
  for (const z of Object.values(zones)) {
    const parts = (z.clipNames ?? []).map(n => countries.find(f => f.properties.name === n));
    clipOf.set(z, !parts.length ? land : parts.length > 1 ? turf.union(turf.featureCollection(parts)) : parts[0]);
  }
  return { countries, land };
}

// What the cleaned zones of a story follow from: zones only trim and overlap check against zones that share a page
// with them, so a 1915 beachhead never cuts a hole in a 1919 occupation zone. code is the hash of the cleaning code
// that the key holds. The rules come back as one object, which cleanZones takes as it was made here and no other.
const rulesMade = new WeakSet();
export function zoneRules(zones, M, pages, hash, code) {
  const pageZones = pages.map(pg => pg.harita.zones);
  const pairs = new Set(pageZones.flatMap(zs => zs.flatMap(a => zs.map(b => a + ' ' + b))));
  const together = (a, b) => pairs.has(a + ' ' + b);
  const prio = f => M.families[f].priority;
  const ordered = Object.values(zones).sort((a, b) => prio(a.family) - prio(b.family));
  // the cleaned shapes follow from these inputs alone, so a build that leaves them as they were reads the cache
  const zoneKey = hash({ code, extent: M.extent, land: M.land, smoothing: M.smoothing, pages: pageZones,
    prio: Object.fromEntries(Object.keys(M.families).map(f => [f, prio(f)])), zones: ordered.map(z => [z.id, z.family, z.clipNames, z.geometry]) });
  const rules = Object.freeze({ together, prio, ordered: Object.freeze(ordered), smoothing: M.smoothing, zoneKey });
  rulesMade.add(rules);
  return rules;
}

// Zones as drawn into the shapes the map shows: trimmed, rounded, clipped to land, checked for overlaps between
// families that share a page. Returns { id: Feature } and the lines it logged.
// rules is what zoneRules returned, and cutLand has run for these zones. clash(line) takes each overlap in place of
// fail, so a check lists them all.
export function cleanZones(rules, { where, log, fail, clash = null }) {
  if (!rulesMade.has(rules)) throw new Error('cleanZones takes the rules as zoneRules made them');
  const { ordered, prio, together, smoothing } = rules;
  for (const z of ordered) { if (!clipOf.has(z)) throw new Error(`zone "${z.id}" has no clip: cutLand comes before cleanZones`); z.clip = clipOf.get(z); }
  const { shapes, suspect } = coverage({ zones: ordered, prio, together, smoothing, fail, where, intersect, difference });
  const lines = [], say = l => { lines.push(l); log(l); };
  const box = Object.fromEntries(ordered.map(z => [z.id, turf.bbox(shapes[z.id])]));
  // Two zones of different priority were trimmed apart, and only the rounding can lay one over the other again. The check
  // costs more than all the cleaning, so such a pair gets it where the guard of coverage.mjs suspects it and its
  // polygons, one by one, come to half the limit: the sum differs from the whole overlap in its last digits alone.
  const overHalf = overlapOver(0.5, intersect);
  const apart = (z, h) => suspect && prio(z.family) !== prio(h.family) && !(suspect(z.id, h.id) && overHalf(shapes[z.id], shapes[h.id]));
  for (const z of ordered) {
    for (const h of ordered) {
      if (h.family === z.family || h.id <= z.id || !together(z.id, h.id) || !boxesMeet(box[z.id], box[h.id]) || apart(z, h)) continue;
      const o = intersect(shapes[z.id], shapes[h.id]);
      if (o && km2(o) > 1) { const line = `zones "${z.id}" and "${h.id}" overlap by ${km2(o).toFixed(1)} km2`; clash ? clash(`${where}: ${line}`) : fail(where, line); }
    }
    // pieces under 1 km2 are clip noise and go; small islands remain and are listed so a sliver stands out
    if (shapes[z.id].geometry.type === 'MultiPolygon') {
      const kept = shapes[z.id].geometry.coordinates.filter(c => km2(turf.polygon(c)) >= 1);
      shapes[z.id] = kept.length === 1 ? turf.polygon(kept[0]) : turf.multiPolygon(kept);
      const small = kept.map(c => km2(turf.polygon(c))).filter(a => a < 50).map(a => a.toFixed(0));
      if (small.length) say(`  zone ${z.id}: small pieces of ${small.join(', ')} km2, islands or slivers`);
    }
    say(`  zone ${z.id}: ${Math.round(km2(shapes[z.id])).toLocaleString('en')} km2`);
  }
  return { shapes, lines };
}
