// Ships, planes, rockets and troops of the 20th century as seen from above, for the units of a battle plan. A shape is
// drawn one unit long with its nose or bow at y = 0.5. `parts` are its pieces, each an outline and the holes in it.
// `span` is its full width, `scale` its length beside the largest of its kind, so a destroyer draws smaller than a
// battleship in the same width and depth. `count` is how many a unit shows unless it says.
const mirror = half => [...half, ...half.filter(([x]) => x > 0).reverse().map(([x, y]) => [-x, y])];
const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const disc = (x, y, r) => [...Array(20)].map((_, k) => [x + r * Math.cos(k * Math.PI / 10), y + r * Math.sin(k * Math.PI / 10)]);
// a round gun turret at y with its barrels towards the bow (1) or the stern (-1), as one outline
const turret = (y, r, len, dir) => [...[...Array(17)].map((_, k) => { const a = Math.PI * (0.66 + 1.68 * k / 16); return [r * Math.cos(a), y + dir * r * Math.sin(a)]; }), [r * 0.48, y + dir * len], [-r * 0.48, y + dir * len]];
// an engine on the front edge of a wing, between x - w and x + w, from the edge at y0 out to y1
const engine = (x, w, y0, y1) => [[x - w, y0], [x - w * 0.8, y1], [x + w * 0.8, y1], [x + w, y0]];

const fighter = mirror([[0, 0.5], [0.05, 0.45], [0.065, 0.2], [0.42, 0.14], [0.52, 0.09], [0.54, 0.04], [0.48, 0], [0.07, -0.06], [0.04, -0.34], [0.17, -0.37], [0.19, -0.42], [0.16, -0.45], [0.03, -0.45], [0, -0.5]]);
// cranked wings and wheels that do not fold away
const dive = mirror([[0, 0.5], [0.055, 0.44], [0.07, 0.19], [0.17, 0.13], [0.17, 0.25], [0.25, 0.25], [0.25, 0.11], [0.62, 0.2], [0.68, 0.15], [0.67, 0.06], [0.26, -0.05], [0.07, -0.02], [0.045, -0.34], [0.24, -0.35], [0.24, -0.46], [0.03, -0.46], [0, -0.5]]);
const heavy = mirror([[0, 0.5], [0.05, 0.47], [0.065, 0.4], [0.065, 0.2], ...engine(0.24, 0.045, 0.18, 0.3), ...engine(0.46, 0.045, 0.15, 0.27), [0.74, 0.1], [0.77, 0.05], [0.74, 0.02], [0.065, -0.05], [0.04, -0.38], [0.22, -0.37], [0.22, -0.32], [0.27, -0.32], [0.27, -0.5], [0.22, -0.5], [0.22, -0.46], [0, -0.47]]);
const transport = mirror([[0, 0.5], [0.05, 0.485], [0.085, 0.43], [0.09, 0.2], ...engine(0.24, 0.055, 0.17, 0.32), [0.68, 0], [0.7, -0.04], [0.66, -0.06], [0.09, -0.06], [0.05, -0.36], [0.26, -0.42], [0.26, -0.47], [0.03, -0.47], [0, -0.5]]);
const v1 = mirror([[0, 0.5], [0.05, 0.42], [0.07, 0.3], [0.07, 0.08], [0.36, 0.08], [0.36, -0.1], [0.07, -0.1], [0.05, -0.27], [0.17, -0.27], [0.17, -0.37], [0.045, -0.37], [0.045, -0.5], [0, -0.5]]);
const v2 = mirror([[0, 0.5], [0.045, 0.36], [0.085, 0.2], [0.1, 0.02], [0.095, -0.14], [0.075, -0.24], [0.2, -0.38], [0.2, -0.5], [0.08, -0.44], [0, -0.44]]);
const hull = (w, bow, stern) => mirror([[0, 0.5], [w * 0.22, 0.5 - bow * 0.3], [w * 0.4, 0.5 - bow * 0.7], [w * 0.5, 0.5 - bow], [w * 0.5, -0.5 + stern], [w * 0.34, -0.48], [0, -0.5]]);
const deck = [[-0.09, 0.48], [0.07, 0.48], [0.1, 0.4], [0.1, 0.2], [0.13, 0.17], [0.13, -0.12], [0.1, -0.16], [0.1, -0.48], [-0.1, -0.48], [-0.12, -0.3], [-0.12, 0.34]];
const canopy = [...[...Array(21)].map((_, k) => [0.46 * Math.cos(Math.PI * k / 20), 0.06 + 0.44 * Math.sin(Math.PI * k / 20)]),
  ...[0, 1, 2, 3].flatMap(i => [...Array(6)].map((_, k) => { const a = Math.PI * (k + 1) / 6; return [-0.46 + 0.23 * i + 0.115 * (1 - Math.cos(a)), 0.06 + 0.07 * Math.sin(a)]; })).slice(0, -1)];
const line = (x0, y0, x1, y1, t) => [[x0 - t, y0], [x0 + t, y0], [x1 + t, y1], [x1 - t, y1]];

export const SILHOUETTES = {
  fighter: { parts: [[fighter]], span: 1.08, scale: 0.7, count: 3, wedge: true },
  'dive-bomber': { parts: [[dive]], span: 1.36, scale: 0.78, count: 3, wedge: true },
  'heavy-bomber': { parts: [[heavy]], span: 1.54, scale: 1, count: 3, wedge: true },
  'transport-plane': { parts: [[transport]], span: 1.4, scale: 0.95, count: 3, wedge: true },
  // a flat deck with a bridge at its edge, two lifts and the line down its middle
  carrier: { parts: [[deck, box(0.075, -0.07, 0.115, 0.1), box(-0.045, 0.24, 0.045, 0.32), box(-0.045, -0.34, 0.045, -0.26), ...[0.38, 0.13, 0.01, -0.11, -0.23].map(y => box(-0.009, y, 0.009, y + 0.07))]], span: 0.25, scale: 1, count: 1 },
  battleship: { parts: [[hull(0.2, 0.32, 0.12), turret(0.23, 0.05, 0.12, 1), turret(0.08, 0.05, 0.085, 1), box(-0.045, -0.13, 0.045, 0), turret(-0.24, 0.05, 0.13, -1)]], span: 0.2, scale: 0.95, count: 1 },
  cruiser: { parts: [[hull(0.14, 0.32, 0.12), turret(0.2, 0.034, 0.1, 1), box(-0.03, 0.02, 0.03, 0.12), disc(0, -0.07, 0.028), turret(-0.22, 0.034, 0.1, -1)]], span: 0.14, scale: 0.75, count: 1 },
  destroyer: { parts: [[hull(0.13, 0.4, 0.08), disc(0, 0.09, 0.03), disc(0, -0.03, 0.03), box(-0.03, -0.27, 0.03, -0.17)]], span: 0.13, scale: 0.52, count: 3 },
  // a blunt bow, two holds, the bridge amidships and two holds
  merchant: { parts: [[hull(0.22, 0.16, 0.08), box(-0.06, 0.2, 0.06, 0.32), box(-0.06, 0.06, 0.06, 0.16), disc(0, -0.05, 0.035), box(-0.06, -0.26, 0.06, -0.14), box(-0.06, -0.41, 0.06, -0.3)]], span: 0.22, scale: 0.65, count: 3 },
  // an open box with its ramp down
  'landing-craft': { parts: [[box(-0.19, -0.5, 0.19, 0.28), box(-0.12, -0.24, 0.12, 0.23)], [[[-0.17, 0.32], [0.17, 0.32], [0.2, 0.5], [-0.2, 0.5]]]], span: 0.4, scale: 0.38, count: 4 },
  v1: { parts: [[v1]], span: 0.72, scale: 0.8, count: 1 },
  v2: { parts: [[v2]], span: 0.4, scale: 1, count: 1 },
  // stands upright on the map whatever way the unit faces, or it would hang upside down
  paratroops: { parts: [[canopy], [line(-0.4, 0.04, -0.05, -0.24, 0.03)], [line(0.4, 0.04, 0.05, -0.24, 0.03)], [disc(0, -0.25, 0.065)], [mirror([[0.09, -0.33], [0.05, -0.5]])]], span: 0.92, scale: 0.9, count: 3, upright: true },
  // rockets on a rack, all pointing at the target
  'rocket-launcher': { parts: [[box(-0.3, -0.5, 0.3, -0.24)], ...[-0.23, -0.077, 0.077, 0.23].map(x => [[[x - 0.045, -0.2], [x + 0.045, -0.2], [x + 0.045, 0.34], [x, 0.5], [x - 0.045, 0.34]]])], span: 0.6, scale: 0.9, count: 3 },
};

const STEP = 0.4; // how far a plane flies behind the one ahead of it in a wedge, in lengths
export const silhouetteDepth = u => { const s = SILHOUETTES[u.type], n = Math.ceil((u.count ?? s.count) / (u.rows ?? 1)); return u.width / n / Math.max(s.span, 0.5) * (s.wedge ? 1 + STEP * (n - 1) / 2 : u.rows ?? 1); };
// a unit's pieces in metres, x along its front and y towards the enemy: planes in a wedge, the rest in rows
export function silhouette(u, W, D) {
  const s = SILHOUETTES[u.type], n = u.count ?? s.count, rows = s.wedge ? 1 : u.rows ?? 1, cols = Math.ceil(n / rows), back = s.wedge ? STEP * (cols - 1) / 2 : 0;
  const full = Math.min(D / rows / (1 + back) * 0.95, W / cols * 0.92 / s.span), L = full * s.scale;
  return [...Array(n)].flatMap((_, i) => {
    const row = Math.floor(i / cols), inRow = Math.min(cols, n - row * cols), off = i % cols - (inRow - 1) / 2;
    const x = off * W / cols, y = s.wedge ? (back / 2 - Math.abs(off) * STEP) * L : (rows - 1) / 2 * D / rows - row * D / rows;
    return s.parts.map(rings => rings.map(r => r.map(([a, b]) => [x + a * L, y + b * L])));
  });
}
