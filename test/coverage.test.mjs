// The shared points of touching zones, found through a grid, against a plain walk over every point for every edge.
import test from 'node:test';
import assert from 'node:assert/strict';
import { node } from '../src/coverage.mjs';

const key = p => p[0] + ',' + p[1];
const ringsOf = f => f.geometry.type === 'Polygon' ? f.geometry.coordinates : f.geometry.coordinates.flat();

// every point of another zone that lies inside an edge, in its order along the edge: the rule, with no shortcut
function walk(features) {
  const points = features.map(f => ringsOf(f).flat());
  features.forEach((f, me) => {
    for (const ring of ringsOf(f)) for (let i = ring.length - 2; i >= 0; i--) {
      const a = ring[i], b = ring[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], len2 = dx * dx + dy * dy, inside = new Map();
      if (!len2) continue;
      points.forEach((ps, other) => { if (other !== me) for (const p of ps) {
        const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2, off = Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / Math.sqrt(len2);
        if (t > 1e-9 && t < 1 - 1e-9 && off < 1e-8 && !inside.has(key(p))) inside.set(key(p), [t, p]);
      } });
      ring.splice(i + 1, 0, ...[...inside.values()].sort((x, y) => x[0] - y[0]).map(x => x[1]));
    }
  });
}

const box = (w, s, e, n, step) => {
  const ring = [];
  const side = (x0, y0, x1, y1) => { const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / step)); for (let k = 0; k < n; k++) ring.push([x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n]); };
  side(w, s, e, s); side(e, s, e, n); side(e, n, w, n); side(w, n, w, s);
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]]] } };
};

test('touching zones get each other\'s points, as a walk over every point finds them', () => {
  // neighbours with edges of other lengths, a slanted border, points below zero and one zone of two parts
  const slant = { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0.5], [2, 1], [0, 1], [0, 0]]] } };
  const under = { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[0, 0], [2, 1], [2, 0], [0, 0]]] } };
  const parts = { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: [box(-2, 0, 0, 1, 0.25).geometry.coordinates, box(2, 0, 3, 1, 0.1).geometry.coordinates] } };
  const set = [slant, under, parts, box(-2, -1, 3, 0, 0.5), box(0, 1, 2, 1.4, 0.03)];
  const a = structuredClone(set), b = structuredClone(set);
  node(a); walk(b);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, set);
});
