// Where light reaches. Everything that can block it is a circle or a straight edge.
import type { Prop } from './track.ts';

export type Edge = { x: number; y: number; r: number } | { x: number; y: number; x2: number; y2: number };
export type Pt = { x: number; y: number };

export function edges(p: Prop): Edge[] {
  if (p.kind === 'mat') return [];
  if (p.kind === 'ball' || p.kind === 'mug' || p.kind === 'plant' || p.kind === 'yarn' || p.kind === 'plate' || p.kind === 'bear') return [{ x: p.x, y: p.y, r: Math.min(p.w, p.h) * 0.46 }];
  const c = Math.cos(p.turn ?? 0), s = Math.sin(p.turn ?? 0), at = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const a = i * p.w * 0.48, b = j * p.h * 0.48; return { x: p.x + a * c + b * s, y: p.y - a * s + b * c }; });
  return at.map((q, i) => ({ ...q, x2: at[(i + 1) % 4].x, y2: at[(i + 1) % 4].y }));
}
/** How far a ray from `o` gets, at most `far`. `dx, dy` is one long. */
export function cast(o: Pt, dx: number, dy: number, far: number, list: readonly Edge[]): number {
  let best = far;
  for (const e of list) {
    const x = e.x - o.x, y = e.y - o.y;
    if ('r' in e) {
      const along = x * dx + y * dy, off = x * x + y * y - along * along, r2 = e.r * e.r;
      if (off >= r2 || x * x + y * y < r2) continue; // missed, or the light is inside it
      const t = along - Math.sqrt(r2 - off);
      if (t > 0 && t < best) best = t;
    } else {
      const ex = e.x2 - e.x, ey = e.y2 - e.y, den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = (x * ey - y * ex) / den, u = (x * dy - y * dx) / den;
      if (t > 0 && t < best && u >= 0 && u <= 1) best = t;
    }
  }
  return best;
}
/** The outline of what a light sees, from bearing `a` either side by `spread`. Light soaks a little way into what stops it, so things in the way can be seen. */
export function reach(o: Pt, a: number, spread: number, far: number, list: readonly Edge[], rays: number, soak = 0.9): Pt[] {
  const near = list.filter(e => 'x2' in e || Math.hypot(e.x - o.x, e.y - o.y) < far + e.r), out: Pt[] = [];
  for (let i = 0; i <= rays; i++) {
    const b = a + spread * ((i / rays) * 2 - 1), dx = Math.sin(b), dy = Math.cos(b), t = Math.min(far, cast(o, dx, dy, far, near) + soak);
    out.push({ x: o.x + dx * t, y: o.y + dy * t });
  }
  return out;
}
