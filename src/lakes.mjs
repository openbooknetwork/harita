// A page with lakes: false shows the lakes as land, for a country drawn as a flag. The lakes are cut out in the files
// the key of the saved zones hashes, so this fills them again after that, and no saved zone goes stale.
import * as turf from '@turf/turf';
import { lakeFeatures } from './world.mjs';

const polygons = g => g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
const boxOf = ring => turf.bbox(turf.lineString(ring));
const same = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 0.001);
const within = (a, b) => a[0] >= b[0] && a[1] >= b[1] && a[2] <= b[2] && a[3] <= b[3];
let boxes = null; // one per polygon: a lake of two parts is two holes
const lakeBoxes = () => boxes ??= lakeFeatures().flatMap(l => polygons(l.f.geometry).map(p => boxOf(p[0])));

// The lakes a shape surrounds: holes as [polygon, ring], islands as the polygons inside them, and the holes' boxes.
// A lake a border crosses is no hole, so it stays water.
export function lakeRings(geometry, lakes = lakeBoxes()) {
  const polys = polygons(geometry), holes = [], found = [];
  polys.forEach((p, i) => p.forEach((ring, r) => {
    if (!r) return;
    const box = boxOf(ring);
    if (lakes.some(l => same(l, box))) { holes.push([i, r]); found.push(box); }
  }));
  const inside = p => { const box = boxOf(p[0]); return holes.some(([i, r], n) => within(box, found[n]) && turf.booleanPointInPolygon(p[0][0], turf.polygon([polys[i][r]]))); };
  return { holes, islands: polys.flatMap((p, i) => inside(p) ? [i] : []), boxes: found };
}
export function dropRings(geometry, { holes, islands }) {
  const gone = new Set(holes.map(h => h.join()));
  const polys = polygons(geometry).map((p, i) => p.filter((_, r) => !gone.has(`${i},${r}`))).filter((_, i) => !islands.includes(i));
  return polys.length === 1 ? { type: 'Polygon', coordinates: polys[0] } : { type: 'MultiPolygon', coordinates: polys };
}

// What the bundle gains for its pages with lakes: false. Land and zones fill only the lakes a country fills too: over
// one that lies across a border the land is still water.
export function filledLakes({ countries, land, shapes, zones }) {
  const boxes = [], filled = [];
  for (const f of countries) {
    const found = lakeRings(f.geometry);
    if (!found.holes.length) continue;
    boxes.push(...found.boxes);
    filled.push({ ...f, geometry: dropRings(f.geometry, found) });
  }
  const { holes, islands } = lakeRings(land.geometry, boxes), extra = {};
  for (const id of zones) {
    const found = shapes[id] && lakeRings(shapes[id].geometry, boxes);
    if (found?.holes.length) extra[id] = { ...shapes[id], geometry: dropRings(shapes[id].geometry, found) };
  }
  return { countries: filled, land: { holes, islands }, zones: extra };
}
