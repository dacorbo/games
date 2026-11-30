// A simulated player, for tests.
import * as C from './course.ts';
import type { Bird, Control } from './physics.ts';

/** Runs the open route, hopping logs. `skill` 0 to 1 is how far it looks ahead and how often it tucks. */
export function steer(c: C.Course, r: C.Route, b: Bird, skill = 1): Control {
  let row = Math.max(Math.round(C.START / C.CELL), Math.min(r.rows - 1, Math.round(b.y / C.CELL)));
  const nearestX = C.openAt(r, b.x, b.y);
  if (nearestX === null) return { dx: 0, dy: 0, f: false };
  let k = Math.round((nearestX - r.x0) / C.CELL);
  const clear = (x: number, y: number) => { const i = Math.round(y / C.CELL) * r.cols + Math.round((x - r.x0) / C.CELL); return r.open[i] === 1; };
  let aim = nearestX;
  for (let n = 0; n < 4 + skill * 10 && row < r.rows - 1; n++) {
    let best = -1, d = Infinity;
    for (const j of [k, k - 1, k + 1]) if (j >= 0 && j < r.cols && r.open[(row + 1) * r.cols + j] && r.far[(row + 1) * r.cols + j] < d) { d = r.far[(row + 1) * r.cols + j]; best = j; }
    if (best >= 0) { row++; k = best; }
    else {
      const i = row * r.cols + k, go = r.far[i - 1] < r.far[i + 1] ? -1 : 1;
      if (!Number.isFinite(r.far[i + go])) break;
      k += go;
    }
    // Aim as far along as can be reached in a straight line.
    const x = r.x0 + k * C.CELL, y = row * C.CELL, steps = Math.ceil(Math.hypot(x - b.x, y - b.y) / C.CELL);
    let see = true;
    for (let s = 1; s < steps; s++) see &&= clear(b.x + (x - b.x) * s / steps, b.y + (y - b.y) * s / steps);
    if (see || n < 3) aim = x; else break;
  }
  const off = aim - b.x, log = c.strokes.some(s => s.kind === 'log' && C.nearest(s.pts, b.x, b.y + b.vy * 0.18).d < 1);
  if (b.stuck > 0.9) return { dx: Math.abs(off) > 0.2 ? Math.sign(off) : 0, dy: b.stuck % 1.2 < 0.7 ? 1 : 0, f: false };
  return { dx: Math.abs(off) > 0.25 ? Math.sign(off) : 0, dy: Math.abs(off) < 1 && skill > 0.3 ? -1 : 0, f: log && skill > 0.5 };
}
