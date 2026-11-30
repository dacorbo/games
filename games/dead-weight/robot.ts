// A simulated crew. Tests use it to show that every level can be delivered.
import * as P from './physics.ts';
import type { Point } from './level.ts';

type Spot = { x: number; y: number; a: number };
const GRID = 0.5, TURNS = 16;

/** Does the load fit here, with some room around it? Scale grows its outline. */
export function fits(c: P.Course, s: Spot, gap = 0.12) {
  const grown = c.shape.map(([x, y]): Point => { const r = Math.hypot(x, y); return [x * (1 + gap / r), y * (1 + gap / r)]; }).map(p => P.toWorld(s, p));
  for (let i = 0; i < grown.length; i++) {
    const a = grown[i], b = grown[(i + 1) % grown.length], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.2);
    for (let k = 0; k < n; k++) if (c.solid(Math.floor(a[0] + (b[0] - a[0]) * k / n), Math.floor(a[1] + (b[1] - a[1]) * k / n))) return false;
  }
  for (const [x, y] of c.posts) if (P.nearest(grown, x, y).d < P.POST) return false;
  return true;
}

/** Where the load should pass on its way to the drop-off, or nothing if there is no way. */
export function plan(c: P.Course, from: Spot): Spot[] | null {
  const key = (x: number, y: number, a: number) => (y * 400 + x) * TURNS + a;
  const cell = (s: Spot): [number, number, number] => [Math.round(s.x / GRID), Math.round(s.y / GRID), ((Math.round(s.a / (2 * Math.PI) * TURNS) % TURNS) + TURNS) % TURNS];
  const spot = ([x, y, a]: number[]): Spot => ({ x: x * GRID, y: y * GRID, a: a / TURNS * 2 * Math.PI });
  const free = new Map<number, number>();
  const price = (n: number[]) => { // 0 when blocked; tight places cost more
    const k = key(n[0], n[1], n[2]);
    let v = free.get(k);
    if (v === undefined) { const s = spot(n); v = !fits(c, s, 0.06) ? 0 : fits(c, s, 0.35) ? (fits(c, s, 0.7) ? 1 : 1.6) : 3.5; free.set(k, v); }
    return v;
  };
  const goal = (s: Spot) => P.outline(c, s).every(p => c.tile(...p) === 'D');
  const first = cell(from);
  const dist = new Map<number, number>([[key(...first), 0]]), back = new Map<number, [number, number, number]>();
  const buckets: [number, number, number][][] = [[first]]; // by cost in tenths
  for (let b = 0; b < buckets.length; b++) for (const n of buckets[b] ?? []) {
    const d = dist.get(key(...n))!;
    if (Math.floor(d * 10) !== b) continue;
    if (goal(spot(n))) {
      const path: Spot[] = [];
      let p: [number, number, number] | undefined = n;
      while (p) { path.unshift(spot(p)); p = key(...p) === key(...first) ? undefined : back.get(key(...p)); }
      // Unwind the angles so that neighbors are close.
      for (let i = 0, a = from.a; i < path.length; i++) { while (path[i].a - a > Math.PI) path[i].a -= 2 * Math.PI; while (path[i].a - a < -Math.PI) path[i].a += 2 * Math.PI; a = path[i].a; }
      return path;
    }
    for (const [dx, dy, da] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [1, 1, 0], [1, -1, 0], [-1, 1, 0], [-1, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const m: [number, number, number] = [n[0] + dx, n[1] + dy, (n[2] + da + TURNS) % TURNS], w = price(m);
      if (!w) continue;
      const e = d + w * (da ? 0.7 : Math.hypot(dx, dy)), k = key(...m);
      if (e >= (dist.get(k) ?? Infinity) - 1e-9) continue;
      dist.set(k, e); back.set(k, n);
      (buckets[Math.floor(e * 10)] ??= []).push(m);
    }
  }
  return null;
}

/** Steers a crew along a plan. */
export class Crew {
  path: Spot[];
  at = 0;
  private since = 0;
  private tries = 0;
  readonly c: P.Course;
  constructor(c: P.Course, w: P.World) { this.c = c; this.path = plan(c, w.load) ?? []; }

  /** Sets every mover's direction, and returns those that should press grab. */
  think(w: P.World): number[] {
    const { c } = this, l = w.load, presses: number[] = [];
    if (!this.path.length) return presses;
    const off = (s: Spot) => Math.hypot(s.x - l.x, s.y - l.y) + Math.abs(s.a - l.a) * 0.6;
    while (this.at < this.path.length - 1 && off(this.path[this.at]) < 0.65) { this.at++; this.since = w.t; }
    const held = this.hold(w);
    if (held) this.since = w.t;
    // Tangled up: everyone lets go and thinks again.
    if (w.t - this.since > 8) {
      this.path = plan(c, l) ?? this.path; this.at = 0; this.since = w.t; this.tries++;
      return w.movers.filter(m => m.hold).map(m => m.id);
    }
    const s = held ?? this.path[this.at], last = this.at === this.path.length - 1;
    // Push harder the further behind, and cancel the speed that is already there.
    const ex = s.x - l.x, ey = s.y - l.y, d = Math.hypot(ex, ey), speed = Math.min(last ? 1.1 : 1.7, d * 1.8 + 0.2);
    const want = { x: (d ? ex / d * speed : 0) - l.vx, y: (d ? ey / d * speed : 0) - l.vy, w: Math.max(-1.1, Math.min(1.1, (s.a - l.a) * 2.5)) - l.w };
    const pts = P.outline(c, l), reach = P.ROPE;
    const score = (p: Point, ux: number, uy: number) => {
      const rx = p[0] - l.x, ry = p[1] - l.y, rn = rx * uy - ry * ux;
      const dv = 1.2 / c.mass, dw = 1.2 * rn / c.inertia, k = c.inertia / c.mass; // what a short pull there would do
      const left = (want.x - ux * dv) ** 2 + (want.y - uy * dv) ** 2 + (want.w - dw) ** 2 * k;
      return want.x ** 2 + want.y ** 2 + want.w ** 2 * k - left;
    };
    const carts = c.parts.flatMap(p => [0, 0.4, 0.8].map(s => P.pose(p, w.t + s))), safe = (x: number, y: number) => carts.every(q => {
      const e2 = q.ex * q.ex + q.ey * q.ey, u = e2 ? Math.max(-1, Math.min(1, ((x - q.x) * q.ex + (y - q.y) * q.ey) / e2)) : 0;
      return Math.hypot(x - q.x - q.ex * u, y - q.y - q.ey * u) > q.r + P.MOVER + 0.1;
    });
    const open = (x: number, y: number) => !c.solid(Math.floor(x), Math.floor(y)) && c.posts.every(p => Math.hypot(p[0] - x, p[1] - y) > P.POST + P.MOVER);
    const ok = (x: number, y: number) => [[P.MOVER, 0], [-P.MOVER, 0], [0, P.MOVER], [0, -P.MOVER]].every(([a, b]) => open(x + a, y + b));
    const apart = (x: number, y: number) => (x - l.x) ** 2 + (y - l.y) ** 2 > (c.radius + P.MOVER) ** 2 || P.nearest(pts, x, y).d > P.MOVER * 0.9;
    const clear = (x: number, y: number) => apart(x, y) && ok(x, y) && safe(x, y);
    const taken: Point[] = [];
    // Too many robots get in each other's way, so the rest stand by.
    for (const m of w.movers) m.dx = m.dy = 0;
    const team = w.movers.filter(m => !m.away).slice(0, 3), turn = this.tries % Math.max(1, team.length);
    for (const m of [...team.slice(turn), ...team.slice(0, turn)]) {
      if (m.stun > 0) continue;
      // The best place to be, and where the rope would be tied.
      let best = 0.02, go: { x: number; y: number; p: Point } | null = null;
      const consider = (p: Point, stay: number) => {
        for (let k = 0; k < 16; k++) {
          const ux = Math.cos(k * Math.PI / 8), uy = Math.sin(k * Math.PI / 8), x = p[0] + ux * reach, y = p[1] + uy * reach;
          const v = score(p, ux, uy) * stay - Math.hypot(x - m.x, y - m.y) * 0.012;
          if (v <= best || taken.some(q => Math.hypot(q[0] - x, q[1] - y) < 1)) continue;
          if (clear(x, y) && clear(p[0] + ux * reach * 0.6, p[1] + uy * reach * 0.6)) { best = v; go = { x: p[0] + ux * (reach + 0.5), y: p[1] + uy * (reach + 0.5), p }; }
        }
      };
      const mine = m.hold ? P.toWorld(l, m.hold) : null;
      if (mine) consider(mine, 1.5);
      if (!go) for (let i = 0; i < pts.length; i++) { const q = pts[(i + 1) % pts.length]; consider(pts[i], 0.8); consider([(pts[i][0] + q[0]) / 2, (pts[i][1] + q[1]) / 2], 0.8); }
      if (!go) continue;
      const g: { x: number; y: number; p: Point } = go;
      taken.push([g.x, g.y]);
      const same = mine && Math.hypot(mine[0] - g.p[0], mine[1] - g.p[1]) < 0.35;
      if (m.hold && !same) { presses.push(m.id); continue; }
      if (!m.hold) {
        const n = P.nearest(pts, m.x, m.y);
        if (n.d < P.REACH && Math.hypot(n.qx - g.p[0], n.qy - g.p[1]) < 0.3) { presses.push(m.id); continue; }
        const o = P.nearest(pts, g.p[0] + (g.p[0] - l.x) * 0.01, g.p[1] + (g.p[1] - l.y) * 0.01);
        this.walk(w, m, g.p[0] + o.nx * 0.6, g.p[1] + o.ny * 0.6, clear);
      } else this.walk(w, m, g.x, g.y, clear);
    }
    return presses;
  }
  /** A spot to wait at while something is about to drive across the way ahead. */
  private hold(w: P.World): Spot | null {
    const { c } = this, l = w.load, next = this.path.slice(this.at, this.at + 9);
    for (const p of c.parts) {
      if (p.kind !== 'cart') continue;
      const lane = (x: number, y: number) => {
        const dx = p.to[0] - p.from[0], dy = p.to[1] - p.from[1], u = Math.max(0, Math.min(1, ((x - p.from[0]) * dx + (y - p.from[1]) * dy) / (dx * dx + dy * dy)));
        return Math.hypot(x - p.from[0] - dx * u, y - p.from[1] - dy * u);
      };
      const room = p.r + 1;
      if (lane(l.x, l.y) < room + 0.6) continue; // already crossing, so keep going
      const cross = next.find(s => lane(s.x, s.y) < room);
      if (!cross) continue;
      for (let s = 0; s < 3.5; s += 0.25) {
        const q = P.pose(p, w.t + s);
        if (Math.hypot(q.x - cross.x, q.y - cross.y) < p.r + 2) return { x: l.x, y: l.y, a: l.a };
      }
    }
    return null;
  }
  private walk(w: P.World, m: P.Mover, x: number, y: number, clear: (x: number, y: number) => boolean) {
    // A short search over half squares, so movers go round the load and corners.
    if (Math.hypot(x - m.x, y - m.y) < 0.12) return;
    const S = 0.35, key = (i: number, j: number) => i * 1000 + j;
    const seen = new Map<number, [number, number]>([[0, [0, 0]]]), queue: [number, number][] = [[0, 0]];
    let best: [number, number] = [0, 0], near = Infinity;
    for (let n = 0; n < queue.length && n < 450; n++) {
      const [i, j] = queue[n], d = Math.hypot(m.x + i * S - x, m.y + j * S - y);
      if (d < near) { near = d; best = [i, j]; }
      if (d < S * 0.75) break;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const k = key(i + a, j + b);
        if (seen.has(k) || Math.abs(i + a) > 40 || Math.abs(j + b) > 40 || !clear(m.x + (i + a) * S, m.y + (j + b) * S)) continue;
        seen.set(k, [i, j]); queue.push([i + a, j + b]);
      }
    }
    let [i, j] = best, pi = i, pj = j;
    while (i || j) { pi = i; pj = j; [i, j] = seen.get(key(i, j))!; }
    const ax = pi || pj ? pi * S : x - m.x, ay = pi || pj ? pj * S : y - m.y, l = Math.hypot(ax, ay);
    if (l) { m.dx = Math.abs(ax / l) > 0.38 ? Math.sign(ax) : 0; m.dy = Math.abs(ay / l) > 0.38 ? Math.sign(ay) : 0; }
  }
}
