// Zones as one coverage. The drawn shapes are trimmed by family priority first, so neighbours share an exact
// edge. TopoJSON then splits every boundary into arcs between nodes, the points where three or more zones meet
// or two part ways. Each arc is rounded once, with its nodes pinned, and the zones are rebuilt from the rounded
// arcs: neighbours keep one common edge whatever the number of zones at a junction. This is topology preserving
// generalisation, the method of TopoJSON, mapshaper and GEOS coverage simplification, applied to corner rounding.
//
// The clipping library is exact and slow, and the stages of a zone differ in a few polygons of many. So zones are
// trimmed and cut to land polygon by polygon, and a result is remembered by the content of what went in. Care is taken
// below that a zone comes out as one call for the whole of it gives it, digits and order too: the tests hold it, and
// the 30 stories of the history book came out byte for byte the same. The memory lives inside one call for one story.
import crypto from 'crypto';
import * as turf from '@turf/turf';
import * as ts from 'topojson-server';
import * as tc from 'topojson-client';

const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

// Chaikin corner cutting, the same cuts as turf.polygonSmooth. An open arc keeps its two end points.
export function chaikin(points, iterations, closed) {
  let p = points;
  for (let k = 0; k < iterations; k++) {
    const out = [];
    if (closed) {
      for (let i = 0; i < p.length - 1; i++) out.push(lerp(p[i], p[i + 1], 0.25), lerp(p[i], p[i + 1], 0.75));
      out.push(out[0]);
    } else {
      if (p.length < 3) return p;
      out.push(p[0]);
      for (let i = 0; i < p.length - 1; i++) {
        if (i > 0) out.push(lerp(p[i], p[i + 1], 0.25));
        if (i < p.length - 2) out.push(lerp(p[i], p[i + 1], 0.75));
      }
      out.push(p[p.length - 1]);
    }
    p = out;
  }
  return p;
}

const polygons = f => !f ? [] : f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
const rings = f => polygons(f).flat();
const round = c => [Math.round(c[0] * 1e9) / 1e9, Math.round(c[1] * 1e9) / 1e9];
const key = c => c[0] + ',' + c[1];

// The clip cut to the box around a shape plus a margin, so the land intersection only walks the coast nearby.
// The margin keeps the cut edges clear of the shape, so the intersection comes out the same.
function near(clip, [w, s, e, n], margin = 0.1) {
  const g = turf.bboxClip(clip, [w - margin, s - margin, e + margin, n + margin]).geometry;
  const polys = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).filter(p => p[0]?.length >= 4).map(p => p.filter(r => r.length >= 4));
  return polys.length ? turf.multiPolygon(polys) : null;
}

// Where one zone's vertex lies on another zone's edge, the edge gets that vertex too, so both boundaries
// carry the same points and TopoJSON sees one shared arc. Trimming leaves such points on the trimmed side only.
export function node(features) {
  // The same answer as a walk over every candidate point for every edge, found through a grid of the points:
  // an edge reads only the cells its box touches. The points an edge takes are sorted by their place on the edge,
  // then by the order the walk would have met them in, so the result is the walk's own.
  const all = features.map(f => ({ f, bbox: turf.bbox(f), points: rings(f).flat() }));
  const CELL = 0.02, cellOf = v => Math.floor(v / CELL);
  const grid = new Map();
  all.forEach((o, zi) => o.points.forEach((p, pi) => {
    const k = cellOf(p[0]) + ',' + cellOf(p[1]);
    let cell = grid.get(k); if (!cell) grid.set(k, cell = []);
    cell.push([zi, pi, p]);
  }));
  all.forEach((target, ti) => {
    const [w, s, e, n] = target.bbox;
    const near = all.map(o => o !== target && o.bbox[0] <= e && o.bbox[2] >= w && o.bbox[1] <= n && o.bbox[3] >= s);
    if (!near.some((x, i) => x && all[i].points.length)) return;
    for (const ring of rings(target.f)) {
      for (let i = ring.length - 2; i >= 0; i--) {
        const a = ring[i], b = ring[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], len2 = dx * dx + dy * dy;
        if (!len2) continue;
        const x0 = Math.min(a[0], b[0]) - 1e-9, x1 = Math.max(a[0], b[0]) + 1e-9, y0 = Math.min(a[1], b[1]) - 1e-9, y1 = Math.max(a[1], b[1]) + 1e-9;
        const inside = [];
        for (let cx = cellOf(x0); cx <= cellOf(x1); cx++) for (let cy = cellOf(y0); cy <= cellOf(y1); cy++) {
          const cell = grid.get(cx + ',' + cy);
          if (!cell) continue;
          for (const [zi, pi, p] of cell) {
            if (!near[zi]) continue;
            if (p[0] < x0 || p[0] > x1 || p[1] < y0 || p[1] > y1) continue;
            const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
            if (t <= 1e-9 || t >= 1 - 1e-9) continue;
            const cross = Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / Math.sqrt(len2);
            if (cross < 1e-8) inside.push([t, p, zi, pi]);
          }
        }
        if (!inside.length) continue;
        inside.sort((x, y) => x[0] - y[0] || x[2] - y[2] || x[3] - y[3]);
        const seen = new Set(), add = [];
        for (const [, p] of inside) { const k = key(p); if (!seen.has(k)) { seen.add(k); add.push(p); } }
        ring.splice(i + 1, 0, ...add);
      }
    }
  });
}

// --- boxes and edges ---
export const boxesMeet = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
const edgeBox = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
const joinedBox = boxes => boxes.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
const boxes = new WeakMap(); // no polygon is changed once it has a box: the shapes share them
function boxOf(polygon) {
  let box = boxes.get(polygon);
  if (!box) {
    box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, y] of polygon[0]) { if (x < box[0]) box[0] = x; if (y < box[1]) box[1] = y; if (x > box[2]) box[2] = x; if (y > box[3]) box[3] = y; }
    boxes.set(polygon, box);
  }
  return box;
}

// Edges by size and place, to find those whose boxes meet. An edge of a coast is a thousandth of a drawn one, so each
// size has a grid of its own, with cells as large as its edges, and an edge stands in four cells at most.
class EdgeIndex {
  sizes = new Map();
  cells([w, s, e, n], size, visit) { for (let i = Math.floor(w / size); i <= Math.floor(e / size); i++) for (let j = Math.floor(s / size); j <= Math.floor(n / size); j++) visit(i * 1e7 + j); }
  sizeOf([w, s, e, n]) { let size = 0.002; while (size < e - w || size < n - s) size *= 2; return size; }
  add(edge) {
    const size = this.sizeOf(edge.box);
    let grid = this.sizes.get(size); if (!grid) this.sizes.set(size, grid = new Map());
    this.cells(edge.box, size, k => { const cell = grid.get(k); if (cell) cell.push(edge); else grid.set(k, [edge]); });
  }
  // The edges as long as this one or longer whose boxes meet its box, some more than once. Asked for every edge, it
  // gives each pair at least once.
  meeting(edge, visit) {
    const own = this.sizeOf(edge.box);
    for (const [size, grid] of this.sizes) if (size >= own) this.cells(edge.box, size, k => { for (const q of grid.get(k) ?? []) if (q !== edge && boxesMeet(q.box, edge.box)) visit(q); });
  }
}

// --- the guard: which zones may overlap once their borders are rounded ---
// the answer of mayOverlap, made out here so that it does not keep every edge in memory
const lookup = (named, zones) => (a, b) => named[zones.get(a) * zones.size + zones.get(b)] === 1;
// Each arc is rounded alone, so where two borders run close, one may be moved over the other. This names every two
// zones that could overlap by it, and the exact check then runs on those alone. It never says how much two overlap.
// Two outlines overlap in one of two ways. Either their arcs cross or run over each other. Or an arc has both zones on
// one of its sides: the zones on each side are counted from one edge of the arc, and also at each place where the arc
// is crossed, since the count may change there. A crossing counts for the zones of both arcs, and an arc that crosses
// itself for the zones on its two sides. Returns (a, b) => whether the zones with these ids may overlap.
export function mayOverlap(arcs, geometries) {
  const zones = new Map(geometries.map((g, i) => [g.id, i])), n = geometries.length, named = new Uint8Array(n * n);
  const name = (as, bs) => { for (const a of as) for (const b of bs) named[a * n + b] = named[b * n + a] = 1; };
  const users = arcs.map(() => []); // for each arc, the rings it is a part of, and whether it runs forward in them
  geometries.forEach((g, zone) => { for (const lines of g.type === 'Polygon' ? [g.arcs] : g.arcs) {
    const polygon = { zone };
    lines.forEach((line, r) => { const ring = { polygon, hole: r > 0 }; for (const i of line) users[i < 0 ? ~i : i].push({ ring, turn: i < 0 ? -1 : 1 }); });
  } });
  const zonesOf = users.map(list => [...new Set(list.map(u => u.ring.polygon.zone))]);

  const index = new EdgeIndex(), edges = arcs.map((arc, i) => arc.slice(1).map((b, k) => ({ a: arc[k], b, arc: i, k, box: edgeBox(arc[k], b) })));
  const all = edges.flat();
  for (const e of all) index.add(e);
  const same = (p, q) => p[0] === q[0] && p[1] === q[1];
  // on which side of the line a-b the point c lies; 0 where the numbers cannot tell
  const side = (a, b, c) => { const l = (a[0] - c[0]) * (b[1] - c[1]), r = (a[1] - c[1]) * (b[0] - c[0]); return Math.abs(l - r) <= 1e-15 * (Math.abs(l) + Math.abs(r)) ? 0 : l - r; };
  const isEnd = (e, p) => (e.k === 0 && same(e.a, p)) || (e.k === edges[e.arc].length - 1 && same(e.b, p));
  const clash = (e, q) => {
    const s1 = side(e.a, e.b, q.a), s2 = side(e.a, e.b, q.b), s3 = side(q.a, q.b, e.a), s4 = side(q.a, q.b, e.b);
    const at = same(e.a, q.a) || same(e.a, q.b) ? e.a : same(e.b, q.a) || same(e.b, q.b) ? e.b : null;
    if (!at) return s1 * s2 <= 0 && s3 * s4 <= 0;
    // two edges with one point in common: neighbours in an arc, or two arcs that end there, unless one lies on the other
    const u = at === e.a ? e.b : e.a, v = same(q.a, at) ? q.b : q.a;
    if (!s1 && !s2 && !s3 && !s4 && (u[0] - at[0]) * (v[0] - at[0]) + (u[1] - at[1]) * (v[1] - at[1]) > 0) return true;
    return !(isEnd(e, at) && isEnd(q, at)) && !(e.arc === q.arc && Math.abs(e.k - q.k) === 1);
  };
  const looks = edges.map(() => new Set()); // the edges of each arc to count the zones at
  for (const e of all) index.meeting(e, q => {
    if (!clash(e, q)) return;
    name(zonesOf[e.arc], zonesOf[q.arc]);
    for (const x of [e, q]) for (const k of [x.k - 1, x.k, x.k + 1]) if (edges[x.arc][k]) looks[x.arc].add(edges[x.arc][k]);
  });

  // The zones on both sides of an edge, from a ray that starts in its middle: east, or north for a flat edge. A zone
  // covers a point as the clipping library counts it: the outer ring winds round it, and no hole does.
  const ROW = 0.05, rows = new Map();
  for (const e of all) for (let j = Math.floor(e.box[1] / ROW); j <= Math.floor(e.box[3] / ROW); j++) { const row = rows.get(j); if (row) row.push(e); else rows.set(j, [e]); }
  const count = e => {
    const x = e.a[1] === e.b[1] ? 1 : 0, y = 1 - x, mid = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2], winds = new Map();
    const cross = q => { for (const { ring, turn } of users[q.arc]) winds.set(ring, (winds.get(ring) ?? 0) + (q.b[y] > q.a[y] ? turn : -turn)); };
    const covering = () => {
      const inside = new Set(), holes = new Set();
      for (const [ring, k] of winds) if (k) (ring.hole ? holes : inside).add(ring.polygon);
      const found = [...new Set([...inside].filter(p => !holes.has(p)).map(p => p.zone))];
      name(found, found);
    };
    for (const q of x ? all : rows.get(Math.floor(mid[1] / ROW))) {
      if (q === e || q.box[x + 2] < mid[x] || (q.a[y] > mid[y]) === (q.b[y] > mid[y])) continue;
      if (q.a[x] + (mid[y] - q.a[y]) / (q.b[y] - q.a[y]) * (q.b[x] - q.a[x]) > mid[x]) cross(q);
    }
    covering(); cross(e); covering();
  };
  edges.forEach((list, i) => {
    const height = e => e.box[3] - e.box[1], tallest = list.reduce((a, b) => height(b) > height(a) ? b : a);
    for (const e of looks[i].add(tallest)) if (e === tallest || height(e)) count(e);
  });
  return lookup(named, zones);
}

// --- a zone cut polygon by polygon ---
// A ring for work inside a box: of a run of points that all lie beyond one side of the box, the two ends stay and the
// rest goes. Every edge that comes near the box stays as it was. To cut the ring at the box would give such an edge a
// new, rounded end, and a crossing in the box another last digit. null where the ring does not come near the box.
function lightRing(ring, [w, s, e, n]) {
  const count = ring.length - 1, beyond = ([x, y]) => (x < w ? 1 : 0) | (x > e ? 2 : 0) | (y < s ? 4 : 0) | (y > n ? 8 : 0);
  let start = 0; while (start < count && beyond(ring[start])) start++;
  const at = i => ring[(start + i) % count], out = [];
  const add = p => { const last = out[out.length - 1]; if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p); };
  for (let i = 0; i < count; i++) {
    add(at(i));
    let sides = beyond(at(i)), end = i;
    while (sides && end + 1 < count && sides & beyond(at(end + 1))) sides &= beyond(at(++end));
    if (end > i) add(at(i = end));
  }
  if (out.length > 1 && key(out[0]) === key(out[out.length - 1])) out.pop();
  return out.length < 3 ? null : [...out, out[0]];
}
// a polygon for work inside a box, or null: without its outer ring a hole would count as land
function lightPolygon([outer, ...holes], box) {
  const ring = lightRing(outer, box);
  return ring && [ring, ...holes.map(h => lightRing(h, box)).filter(Boolean)];
}

// what a group of polygons meets of a larger shape: its polygons near the group, made light
function around(polys, shape) {
  const box = joinedBox(polys.map(boxOf));
  return shape.filter(p => boxesMeet(boxOf(p), box)).map(p => lightPolygon(p, box)).filter(Boolean);
}

const inRing = ([x, y], ring) => { let inside = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i], b = ring[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside; } return inside; };
// The polygons of a zone in groups that go through the library together: two that touch or overlap come out joined, or
// with other points, so the boxes of their edges are compared, and one that lies inside another counts too.
export function groups(polys) {
  const group = polys.map((_, i) => i), find = i => { while (group[i] !== i) i = group[i] = group[group[i]]; return i; };
  const mates = polys.map((p, i) => polys.map((_, j) => j).filter(j => j !== i && boxesMeet(boxOf(p), boxOf(polys[j]))));
  const index = new EdgeIndex(), list = [];
  mates.forEach((js, i) => { for (const ring of js.length ? polys[i] : []) for (let k = 0; k < ring.length - 1; k++) {
    const edge = { box: edgeBox(ring[k], ring[k + 1]), i };
    if (js.some(j => boxesMeet(edge.box, boxOf(polys[j])))) { index.add(edge); list.push(edge); }
  } });
  for (const e of list) index.meeting(e, q => { group[find(q.i)] = find(e.i); });
  const inside = (i, j) => { const p = polys[i][0][0]; return inRing(p, polys[j][0]) && !polys[j].slice(1).some(h => inRing(p, h)); };
  mates.forEach((js, i) => { for (const j of js) if (find(i) !== find(j) && inside(i, j)) group[find(i)] = find(j); });
  return Object.values(Object.groupBy(polys, (_, i) => find(i)));
}

// The results of several calls in the order one call gives them. The library walks from the left, then from below, and
// a polygon starts at the point where the walk met it. A piece that the walk cut off stands before the polygon it was
// cut from, so each polygon takes the lowest start from its own place on. The library compares the places before it
// rounds them, so two starts of equal x, from two calls, tell the order only where neither x was rounded: the start is a
// point of the features that went in, drawn, or lies on an upright edge of theirs. Else the order is open: null.
export function inOrder(results, drawn) {
  const less = (a, b) => a[0] - b[0] || a[1] - b[1], all = [];
  results.forEach((polys, from) => {
    const part = []; let low = null;
    for (const polygon of polys.toReversed()) { const start = polygon[0][0]; if (!low || less(start, low) < 0) low = start; part.unshift({ polygon, from, low }); }
    all.push(...part);
  });
  all.sort((a, b) => less(a.low, b.low));
  // a sliver that rounding closed starts with one point twice, and may lie on a drawn point without being it
  const same = (p, q) => p[0] === q[0] && p[1] === q[1], closed = p => results.some(polys => polys.some(([r]) => same(r[0], p) && same(r[1], p)));
  const exact = p => !closed(p) && drawn.some(f => rings(f).some(r => r.some((q, i) => q[0] === p[0] && (q[1] === p[1] || (i && r[i - 1][0] === p[0])))));
  const open = (a, b) => a.from !== b.from && a.low[0] === b.low[0] && (a.low[1] === b.low[1] || !exact(a.low) || !exact(b.low));
  return all.some((a, i) => i && open(all[i - 1], a)) ? null : all.map(a => a.polygon);
}

const featureOf = polys => !polys.length ? null : polys.length === 1 ? turf.polygon(polys[0]) : turf.multiPolygon(polys);
const contentOf = polys => crypto.createHash('sha256').update(JSON.stringify(polys)).digest('base64');

// (zone, land) => the zone cut to the land as intersect(zone, land) gives it, group by group, each remembered by the
// content of its polygons and of the land near them. Where the order is open, or the library throws on a part, the
// whole zone goes through in one call.
export function landClip(intersect) {
  const memory = new Map();
  return (zone, land) => {
    const results = [];
    try {
      for (const polys of groups(polygons(zone))) {
        const by = around(polys, polygons(land));
        if (!by.length) continue;
        const id = contentOf(polys) + contentOf(by);
        if (!memory.has(id)) memory.set(id, polygons(intersect(turf.multiPolygon(polys), turf.multiPolygon(by))));
        results.push(memory.get(id));
      }
    } catch { return intersect(zone, land); }
    const out = inOrder(results, [zone, land]);
    return out ? featureOf(out) : intersect(zone, land);
  };
}

// (zone, cutter) => the zone without the cutter, as difference(zone, cutter) gives it, group by group and remembered as
// above. A group that no polygon of the cutter comes near still goes through, with FAR, which cuts nothing: the library
// also sets its order and its needless points right, and the points it rounded itself may have become needless. Once
// a group has come out as it went in, it is settled, and stays as it is.
const FAR = [[[[998, 998], [999, 998], [999, 999], [998, 998]]]];
export function trimmer(difference) {
  const memory = new Map(), settled = new WeakMap();
  return (zone, cutter) => {
    const results = [];
    try {
      for (const polys of groups(polygons(zone))) {
        const by = around(polys, polygons(cutter));
        const known = !by.length && settled.get(polys[0]);
        if (known && known.length === polys.length && polys.every((p, i) => p === known[i])) { results.push(known); continue; }
        const id = contentOf(polys) + contentOf(by);
        if (!memory.has(id)) memory.set(id, polygons(difference(turf.multiPolygon(polys), turf.multiPolygon(by.length ? by : FAR))));
        const cut = memory.get(id);
        if (!by.length && contentOf(cut) === contentOf(polys)) settled.set(cut[0], cut);
        results.push(cut);
      }
    } catch { return difference(zone, cutter); }
    const out = inOrder(results, [zone, cutter]);
    return out ? featureOf(out) : difference(zone, cutter);
  };
}

// (a, b) => whether two cleaned zones overlap by more than limit km2, from their polygons two by two, each two once. It
// adds up the pieces the whole overlap is made of. Where it cannot tell, it says yes.
export function overlapOver(limit, intersect) {
  const memory = new WeakMap();
  const overlap = (p, q) => {
    if (!memory.has(p)) memory.set(p, new Map());
    const known = memory.get(p);
    if (!known.has(q)) {
      const a = boxOf(p), b = boxOf(q), both = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])], [x, y] = [p, q].map(o => lightPolygon(o, both));
      const piece = x && y && intersect(turf.polygon(x), turf.polygon(y));
      known.set(q, piece ? turf.area(piece) / 1e6 : 0);
    }
    return known.get(q);
  };
  return (a, b) => {
    let sum = 0;
    try { for (const p of polygons(a)) for (const q of polygons(b)) if (boxesMeet(boxOf(p), boxOf(q)) && (sum += overlap(p, q)) > limit) return true; } catch { return true; }
    return false;
  };
}

// zones: [{ id, family, geometry, clip }] in priority order (highest first). Returns { shapes: { id: Feature }, suspect },
// suspect(a, b) being whether two zones that were trimmed apart may overlap again.
export function coverage({ zones, prio, together, smoothing, fail, where, intersect, difference }) {
  // 1. trim the drawn shapes, so zones of different families that share a page share an edge instead of overlapping
  const trimmed = {}, trim = trimmer(difference);
  for (const z of zones) {
    let g = turf.feature(z.geometry);
    for (const h of zones) {
      if (h.family === z.family || prio(h.family) >= prio(z.family) || !together(z.id, h.id)) continue;
      const cut = trim(g, trimmed[h.id]);
      if (!cut) fail(where, `zone "${z.id}": fully covered by "${h.id}"`);
      g = cut;
    }
    trimmed[z.id] = g;
  }
  let out = trimmed, suspect = null; // with no rounding there are no arcs to judge by, and every pair is checked
  if (smoothing) {
    // 2. one coverage: snap away float noise, give shared edges the same points, split into arcs
    const features = zones.map(z => {
      const f = trimmed[z.id];
      const coordinates = f.geometry.type === 'Polygon' ? f.geometry.coordinates.map(r => r.map(round)) : f.geometry.coordinates.map(p => p.map(r => r.map(round)));
      return { type: 'Feature', id: z.id, properties: {}, geometry: { type: f.geometry.type, coordinates } };
    });
    node(features);
    const topo = ts.topology({ zones: { type: 'FeatureCollection', features } });
    // 3. a node is an arc end that some other arc ends at too; a ring without nodes is one closed arc
    const ends = new Map();
    for (const arc of topo.arcs) for (const c of [arc[0], arc[arc.length - 1]]) ends.set(key(c), (ends.get(key(c)) ?? 0) + 1);
    topo.arcs = topo.arcs.map(arc => {
      const closed = key(arc[0]) === key(arc[arc.length - 1]) && ends.get(key(arc[0])) === 2;
      return chaikin(arc, smoothing, closed);
    });
    suspect = mayOverlap(topo.arcs, topo.objects.zones.geometries);
    // 4. the zones again, from the rounded arcs
    out = {};
    for (const f of tc.feature(topo, topo.objects.zones).features) out[f.id] = turf.feature(f.geometry);
  }
  // 5. cut to land last, so coasts keep their detail
  const shapes = {}, clip = landClip(intersect);
  for (const z of zones) {
    const land = out[z.id] && near(z.clip, turf.bbox(out[z.id]));
    const g = land && clip(out[z.id], land);
    if (!g) fail(where, `zone "${z.id}": nothing left after the land clip`);
    shapes[z.id] = g;
  }
  return { shapes, suspect };
}
