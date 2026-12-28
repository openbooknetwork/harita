// The zones of a story as the bundle holds them. This runs after the cleaned zones are saved and shapes none of them,
// so it is no part of their key: see clean.mjs.
import * as ts from 'topojson-server';
import * as tc from 'topojson-client';
import * as tsi from 'topojson-simplify';

// The cleaned zones as one TopoJSON topology for the map, so an edge that several zones share is stored once.
// Each arc keeps the detail of the closest view any of its zones opens at, zooms[id], one zoom level deeper:
// Visvalingam's method drops a point whose triangle with its neighbours covers under half a square pixel there.
// The triangle's area is scaled by the latitude as Web Mercator scales it. Coordinates go to 0.0001 degrees.
export function packZones(shapes, zooms) {
  const features = Object.entries(shapes).map(([id, f]) => ({ type: 'Feature', id, properties: {}, geometry: f.geometry }));
  if (!features.length) return { type: 'Topology', objects: { zones: { type: 'GeometryCollection', geometries: [] } }, arcs: [] };
  const screenArea = t => tsi.planarTriangleArea(t) / Math.cos(t[1][1] * Math.PI / 180);
  const topo = tsi.presimplify(ts.topology({ zones: { type: 'FeatureCollection', features } }), screenArea);
  const zoom = topo.arcs.map(() => 0);
  const mark = (arcs, z) => { for (const a of arcs) if (Array.isArray(a)) mark(a, z); else { const i = a < 0 ? ~a : a; zoom[i] = Math.max(zoom[i], z); } };
  for (const g of topo.objects.zones.geometries) mark(g.arcs, zooms[g.id] ?? 0);
  const minWeight = z => (360 / (512 * 2 ** (z + 1))) ** 2 / 2;
  topo.arcs = topo.arcs.map((arc, i) => arc.filter(p => p[2] >= minWeight(zoom[i])).map(p => [p[0], p[1]]));
  // a ring left without area goes
  const kept = tsi.filter(topo, tsi.filterWeight(topo));
  const [x0, y0] = tc.bbox(kept);
  return tc.quantize(kept, { scale: [1e-4, 1e-4], translate: [x0, y0] });
}
