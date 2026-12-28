// The names of the atlas's countries, the listing of the countries of a box, and what a name that is no country is
// told. None of it shapes a zone, so it lives outside world.mjs, which the key of the cleaned zones hashes: a reworded
// line here leaves every saved zone good. The atlas itself comes along, so one import gives a script all of it.
import * as turf from '@turf/turf';
import { atlas, world, marginBox, PART_OF } from './world.mjs';
import { boxesMeet } from './util.mjs';

// the names world.mjs gave before the split, and no other: what it exports for this file alone stays inside
export { join, atlas, world, marginBox, lakeFeatures, withoutLakes, unwrap } from './world.mjs';
// every name a story may write in countries, land and a zone's clip, sorted
export const countryNames = (scale = '10m') =>
  atlas(scale).objects.countries.geometries.map(g => g.properties.name).sort();
// each joined name with its host, for a tool that tells a writer where a name went
export const joinedNames = () => ({ ...PART_OF });
// null for a country of the map, else one line that says what to write in the name's place. A joined name is told its
// host: its ground is on the map, so "not in Natural Earth" would send the writer to look for a spelling.
let known = null;
export function noCountry(name) {
  if ((known ??= new Set(countryNames())).has(name)) return null;
  if (!Object.hasOwn(PART_OF, name)) return `"${name}" is not a country name in Natural Earth`;
  const host = PART_OF[name];
  return `"${name}" is no country of the map: its ground is part of "${host}". `
    + `Write "${host}", or leave the name out where "${host}" stands already`;
}
// The fault of a zone's clip, or null: the first name that is not among the story's countries. It is refused and
// never rewritten: a clip by a joined name read as its host would cut the zone to a country many times the size.
// storyFile names the story in the line, for a clip written in a file that is not the story's own.
export function clipFault(names, countries, storyFile = null) {
  const n = (names ?? []).find(n => !countries.includes(n));
  const hint = n === undefined ? null : noCountry(n);
  const list = storyFile ? `the countries of ${storyFile}` : "the story's countries";
  return n === undefined ? null : `clip country "${n}" is not in ${list}${hint ? `: ${hint}` : ''}`;
}
// The countries of a box [w, s, e, n], each with its ground there in km2: `within` has ground in the box, `near`
// only in the margin round it, where the build still draws a country a story lists and beyond which it refuses it.
export function countriesIn([w, s, e, n]) {
  const wide = marginBox([w, s, e, n]);
  // The ground of a country inside a box, cut as the build cuts it, or null where the clip leaves no polygon: bboxClip
  // leaves empty pieces. 0 is ground too: the atlas draws the Vatican as a polygon of no area, and it is still listed.
  const ground = (f, box) => {
    const g = turf.bboxClip(f, box).geometry;
    const polys = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).filter(p => p.length && p[0].length >= 4);
    return polys.length ? turf.area(turf.multiPolygon(polys)) / 1e6 : null;
  };
  const within = [], near = [];
  for (const f of world()) {
    if (!f.geometry || !boxesMeet(turf.bbox(f), wide)) continue;
    const name = f.properties.name, inside = ground(f, [w, s, e, n]), around = inside === null ? ground(f, wide) : null;
    if (inside !== null) within.push({ name, km2: inside }); else if (around !== null) near.push({ name, km2: around });
  }
  const byName = (a, b) => a.name < b.name ? -1 : 1;
  return { within: within.sort(byName), near: near.sort(byName) };
}
