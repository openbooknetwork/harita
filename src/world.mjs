// Natural Earth countries at 1:10m, the borders and land every story and the zone comparison draw on. This file is
// the one reader of the countries atlas: the engine, its commands and a book's scripts take the countries from here.
import fs from 'fs';
import { createRequire } from 'module';
import * as turf from '@turf/turf';
import * as tc from 'topojson-client';

const require = createRequire(import.meta.url);
// Natural Earth countries, parsed on first use so that importing the package stays cheap
// scale 10m for the maps, 50m where a coast a kilometre off does not matter, such as comparing zones
const atlases = {}, worldFeatures = {};
// Natural Earth draws the cosmodrome Kazakhstan leases to Russia as a country of its own, a hole in Kazakhstan.
// It joins the country around it, so a story's land and borders show the steppe whole.
const PART_OF = { Baikonur: 'Kazakhstan' };
// A countries topology with each name of partOf joined to its host: the part leaves the list, and the host's arcs
// become the two merged, so the border between them is in no shape and in no mesh. It is pure, and the one place
// that joins: a reader that opens the raw file sees the part as a country and must then know of every join.
// A table that would lose ground without a word is refused: a part's ground goes to its host and to no one else, so
// the host must stand in the atlas and be no part itself. A part the atlas lacks is fine, as at 1:50m.
export function join(topology, partOf) {
  const all = topology.objects.countries.geometries, names = new Set(all.map(g => g.properties.name));
  for (const [part, host] of Object.entries(partOf)) {
    if (part === host) throw new Error(`join: "${part}" is given as its own host`);
    if (Object.hasOwn(partOf, host))
      throw new Error(`join: "${part}" joins "${host}", which itself joins "${partOf[host]}": name one host for both`);
    if (names.has(part) && !names.has(host))
      throw new Error(`join: "${part}" joins "${host}", which is not in the atlas`);
  }
  const geometries = all.filter(g => !Object.hasOwn(partOf, g.properties.name)).map(g => {
    const hosted = p => Object.hasOwn(partOf, p.properties.name) && partOf[p.properties.name] === g.properties.name;
    const parts = all.filter(hosted);
    // mergeArcs gives the arcs alone, so the joined shape keeps its host's id and properties
    return parts.length ? { ...tc.mergeArcs(topology, [g, ...parts]), id: g.id, properties: g.properties } : g;
  });
  return { ...topology, objects: { ...topology.objects, countries: { ...topology.objects.countries, geometries } } };
}
// The joined atlas as a topology, for what features cannot give: the border two countries share, with topojson's mesh.
export const atlas = (scale = '10m') =>
  atlases[scale] ??= join(JSON.parse(fs.readFileSync(require.resolve(`world-atlas/countries-${scale}.json`))), PART_OF);
export const world = (scale = '10m') => worldFeatures[scale] ??= atlas(scale).objects.countries.geometries.map(g => {
  const f = tc.feature(atlas(scale), g);
  return { ...f, geometry: f.geometry && unwrap(f.geometry) };
});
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
const MARGIN = 5;
export const marginBox = ([w, s, e, n]) =>
  [Math.max(-180, w - MARGIN), Math.max(-90, s - MARGIN), Math.min(180, e + MARGIN), Math.min(90, n + MARGIN)];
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
    if (!f.geometry || !meets(turf.bbox(f), wide)) continue;
    const name = f.properties.name, inside = ground(f, [w, s, e, n]), around = inside === null ? ground(f, wide) : null;
    if (inside !== null) within.push({ name, km2: inside }); else if (around !== null) near.push({ name, km2: around });
  }
  const byName = (a, b) => a.name < b.name ? -1 : 1;
  return { within: within.sort(byName), near: near.sort(byName) };
}
// Natural Earth draws the lakes inside a country as its land, the Caspian alone as water. withoutLakes cuts the large
// lakes out of a piece of land, so the map shows them as water as it does the sea, a zone clipped to land leaves them
// out, and so does the zone comparison. A whole country at 1:10m takes seconds to cut, so the callers cut the piece
// they keep, a country clipped to the story's extent or to a zone's box. src/lakes-10m.json holds the lakes, written
// by scripts/lakes.mjs: the natural lakes of 100 km2 and more, from Natural Earth.
let lakes = null;
export const lakeFeatures = () => {
  if (!lakes) {
    const t = JSON.parse(fs.readFileSync(new URL('./lakes-10m.json', import.meta.url)));
    lakes = tc.feature(t, t.objects.lakes).features.map(f => ({ f, box: turf.bbox(f) }));
  }
  return lakes;
};
const meets = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
// each polygon is cut by the lakes that meet its own box, so an island far from any lake costs nothing
export function withoutLakes(geometry) {
  if (!geometry?.coordinates.length) return geometry;
  const out = [];
  for (const p of geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates) {
    const box = turf.bbox(turf.polygon(p));
    const near = lakeFeatures().filter(l => meets(l.box, box)).flatMap(l => l.f.geometry.type === 'Polygon' ? [l.f.geometry.coordinates] : l.f.geometry.coordinates);
    if (!near.length) { out.push(p); continue; }
    const cut = turf.difference(turf.featureCollection([turf.polygon(p), turf.multiPolygon(near)]));
    if (cut) out.push(...(cut.geometry.type === 'Polygon' ? [cut.geometry.coordinates] : cut.geometry.coordinates));
  }
  return !out.length ? null : out.length === 1 ? { type: 'Polygon', coordinates: out[0] } : { type: 'MultiPolygon', coordinates: out };
}
// Russia has a ring that jumps from 180 to -180 and back, which a planar clip reads as edges across the whole map.
// The ring runs on past 180 instead, with a copy a turn to the west for the part beyond the antimeridian.
const unwrapRing = ring => {
  let shift = 0;
  const out = [];
  for (const [x, y] of ring) {
    const step = x + shift - (out.at(-1)?.[0] ?? x + shift);
    if (Math.abs(step) > 180) shift -= Math.sign(step) * 360;
    out.push([x + shift, y]);
  }
  return shift === 0 ? out : ring;   // a ring round the pole does not close when unwrapped, so it stays as it is
};
export function unwrap(geometry) {
  const polys = [];
  for (const p of geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates) {
    const rings = p.map(unwrapRing), xs = rings[0].map(c => c[0]);
    polys.push(rings);
    const east = xs.reduce((a, b) => Math.max(a, b)), west = xs.reduce((a, b) => Math.min(a, b));
    if (east > 180) polys.push(rings.map(r => r.map(([x, y]) => [x - 360, y])));
    if (west < -180) polys.push(rings.map(r => r.map(([x, y]) => [x + 360, y])));
  }
  return polys.length === 1 ? { type: 'Polygon', coordinates: polys[0] } : { type: 'MultiPolygon', coordinates: polys };
}
