// Pure simulation of one hole. It knows nothing about players, turns, or drawing.
import type { Area, Level, Part, Point, Shape, Zone } from './level.ts';

export const BALL = 0.22, CUP = 0.4, RAIL = 0.12, BAR = 0.17, GOPHER = 0.42, GOODY = 0.4, HOLE = 0.42;
export const MAX_SPEED = 17, FRICTION = 4.5, SINK_SPEED = 8, BIG = 1.6;
const DRAG = 0.35, BOUNCE = 0.82, KICK = 8, MAX_ROLL = 12, REACH = 2.6;

export type Ball = {
  id: number; x: number; y: number; vx: number; vy: number; r: number; mass: number;
  moving: boolean; magnet: boolean;
  /** Passes through other balls until it is clear of them all. */
  ghost: boolean;
  /** Came to rest somewhere it would otherwise slide off. */
  parked: boolean;
  rolled: number; still: number; markX: number; markY: number;
};
export const newBall = (id: number, [x, y]: Point): Ball =>
  ({ id, x, y, vx: 0, vy: 0, r: BALL, mass: 1, moving: false, magnet: false, ghost: true, parked: false, rolled: 0, still: 0, markX: x, markY: y });
export type Hit =
  | { e: 'rail' | 'bump' | 'knock'; x: number; y: number; v: number }
  | { e: 'sink'; id: number; x: number; y: number }
  | { e: 'splash' | 'lost'; id: number; x: number; y: number }
  | { e: 'rest'; id: number; x: number; y: number }
  | { e: 'burrow'; id: number; x: number; y: number; toX: number; toY: number }
  | { e: 'goody'; id: number; part: number };
type Seg = { ax: number; ay: number; bx: number; by: number };
/** A moving capsule. `w` is spin about (ox, oy); (vx, vy) is drift. */
export type Bar = Seg & { r: number; ox: number; oy: number; w: number; vx: number; vy: number };
export type Course = {
  level: Level; green: Shape[]; blocks: Shape[]; zones: readonly Zone[]; parts: readonly Part[];
  rails: Seg[]; min: Point; max: Point;
  near: (x: number, y: number) => readonly Seg[];
  floor: (x: number, y: number) => boolean;
  zoneAt: (x: number, y: number) => Zone | undefined;
};

export function inside(s: Shape, x: number, y: number) {
  let yes = false;
  for (let i = 0, j = s.length - 1; i < s.length; j = i++) {
    const [ax, ay] = s[i], [bx, by] = s[j];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) yes = !yes;
  }
  return yes;
}
const isShape = (a: Area): a is Shape => typeof a[0][0] === 'number';
const flat = (areas: readonly Area[] = []): Shape[] => areas.flatMap(a => {
  return (isShape(a) ? [a] : [...a]).map(s => {
    // One winding for everything, so overlapping pieces fill as one.
    const area = s.reduce((sum, p, i) => { const q = s[(i + 1) % s.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0);
    return area < 0 ? [...s].reverse() : s;
  });
});

const cache = new WeakMap<Level, Course>();
/** Works out the rails and everything else the simulation needs. */
export function compile(level: Level): Course {
  const made = cache.get(level);
  if (made) return made;
  const green = flat(level.green), blocks = flat(level.blocks), shapes = [...green, ...blocks];
  const floor = (x: number, y: number) => green.some(s => inside(s, x, y)) && !blocks.some(s => inside(s, x, y));
  const edges = shapes.flatMap(s => s.map((p, i): Seg => { const q = s[(i + 1) % s.length]; return { ax: p[0], ay: p[1], bx: q[0], by: q[1] }; }));
  // Cut every edge where it meets another, then keep the bits with floor on exactly one side.
  const rails: Seg[] = [], seen = new Set<string>();
  for (const e of edges) {
    const dx = e.bx - e.ax, dy = e.by - e.ay, len = Math.hypot(dx, dy);
    if (len < 1e-9) continue;
    const cuts = [0, 1];
    for (const o of edges) {
      if (o === e) continue;
      const ox = o.bx - o.ax, oy = o.by - o.ay, det = dx * oy - dy * ox;
      if (Math.abs(det) > 1e-9) {
        const u = ((o.ax - e.ax) * oy - (o.ay - e.ay) * ox) / det, v = ((o.ax - e.ax) * dy - (o.ay - e.ay) * dx) / det;
        if (u > 0 && u < 1 && v >= -1e-9 && v <= 1 + 1e-9) cuts.push(u);
      } else if (Math.abs((o.ax - e.ax) * dy - (o.ay - e.ay) * dx) / len < 1e-6)
        for (const [px, py] of [[o.ax, o.ay], [o.bx, o.by]]) { const u = ((px - e.ax) * dx + (py - e.ay) * dy) / len ** 2; if (u > 0 && u < 1) cuts.push(u); }
    }
    cuts.sort((a, b) => a - b);
    for (let i = 1; i < cuts.length; i++) {
      const u = cuts[i - 1], v = cuts[i];
      if ((v - u) * len < 1e-6) continue;
      const mx = e.ax + dx * (u + v) / 2, my = e.ay + dy * (u + v) / 2, nx = -dy / len * 0.002, ny = dx / len * 0.002;
      if (floor(mx + nx, my + ny) === floor(mx - nx, my - ny)) continue;
      const s = { ax: e.ax + dx * u, ay: e.ay + dy * u, bx: e.ax + dx * v, by: e.ay + dy * v };
      const key = [[s.ax, s.ay], [s.bx, s.by]].map(p => p.map(n => n.toFixed(3)).join()).sort().join();
      if (!seen.has(key)) { seen.add(key); rails.push(s); }
    }
  }
  const xs = green.flatMap(s => s.map(p => p[0])), ys = green.flatMap(s => s.map(p => p[1]));
  const min: Point = [Math.min(...xs), Math.min(...ys)], max: Point = [Math.max(...xs), Math.max(...ys)];
  const W = Math.ceil(max[0] - min[0]) + 1, cells = new Map<number, Seg[]>();
  for (const s of rails) {
    const far = BALL * BIG + RAIL + 0.1;
    for (let cx = Math.floor(Math.min(s.ax, s.bx) - far - min[0]); cx <= Math.max(s.ax, s.bx) + far - min[0]; cx++)
      for (let cy = Math.floor(Math.min(s.ay, s.by) - far - min[1]); cy <= Math.max(s.ay, s.by) + far - min[1]; cy++) {
        if (cx < 0 || cy < 0 || cx >= W) continue;
        const k = cy * W + cx;
        cells.get(k)?.push(s) ?? cells.set(k, [s]);
      }
  }
  const none: Seg[] = [], zones = level.zones ?? [];
  const course: Course = {
    level, green, blocks, rails, min, max, floor, zones, parts: level.parts ?? [],
    near: (x, y) => cells.get(Math.floor(y - min[1]) * W + Math.floor(x - min[0])) ?? none,
    zoneAt: (x, y) => zones.findLast(z => inside(z.area, x, y)), // later zones lie on top
  };
  cache.set(level, course);
  return course;
}

export const gopherUp = (p: Extract<Part, { kind: 'gopher' }>, t: number) => {
  const c = p.up + p.down, u = (((t - p.phase) % c) + c) % c;
  return u >= p.down;
};
/** Where a moving part's bars are at time `t`. */
export function bars(p: Part, t: number): Bar[] {
  if (p.kind === 'spinner') {
    const w = 2 * Math.PI / p.period, [x, y] = p.at;
    return Array.from({ length: p.arms }, (_, i) => {
      const a = w * t + i * 2 * Math.PI / p.arms;
      return { ax: x, ay: y, bx: x + Math.cos(a) * p.len, by: y + Math.sin(a) * p.len, r: BAR, ox: x, oy: y, w, vx: 0, vy: 0 };
    });
  }
  if (p.kind === 'mover') {
    const a = 2 * Math.PI * (t / p.period + p.phase), u = (1 - Math.cos(a)) / 2, du = Math.sin(a) * Math.PI / p.period;
    const dx = p.to[0] - p.from[0], dy = p.to[1] - p.from[1], x = p.from[0] + dx * u, y = p.from[1] + dy * u;
    return [{ ax: x - p.half[0], ay: y - p.half[1], bx: x + p.half[0], by: y + p.half[1], r: BAR, ox: x, oy: y, w: 0, vx: dx * du, vy: dy * du }];
  }
  if (p.kind === 'gopher' && gopherUp(p, t)) return [{ ax: p.at[0], ay: p.at[1], bx: p.at[0], by: p.at[1], r: GOPHER, ox: 0, oy: 0, w: 0, vx: 0, vy: 0 }];
  return [];
}

export function shoot(b: Ball, angle: number, power: number) {
  b.vx = Math.cos(angle) * power * MAX_SPEED; b.vy = Math.sin(angle) * power * MAX_SPEED;
  wake(b);
}
function wake(b: Ball) {
  if (!b.moving) b.rolled = 0;
  b.moving = true; b.parked = false; b.still = 0; b.markX = b.x; b.markY = b.y;
}
export function rest(b: Ball) { b.vx = b.vy = 0; b.moving = false; b.parked = true; }

/** Pushes the ball out of a capsule and bounces it. Returns how hard it hit, or -1 for a miss. */
function collide(b: Ball, s: Seg, r: number, bounce: number, vx = 0, vy = 0, kick = 0) {
  const dx = s.bx - s.ax, dy = s.by - s.ay, l2 = dx * dx + dy * dy;
  const u = l2 ? Math.max(0, Math.min(1, ((b.x - s.ax) * dx + (b.y - s.ay) * dy) / l2)) : 0;
  let nx = b.x - s.ax - dx * u, ny = b.y - s.ay - dy * u, d = Math.hypot(nx, ny);
  if (d >= r + b.r) return -1;
  if (d < 1e-6) { nx = 0; ny = -1; d = 0; } else { nx /= d; ny /= d; }
  b.x += nx * (r + b.r - d); b.y += ny * (r + b.r - d);
  const v = (b.vx - vx) * nx + (b.vy - vy) * ny;
  if (v >= 0) return 0;
  const push = Math.max(-v * (1 + bounce), -v + kick);
  b.vx += nx * push; b.vy += ny * push;
  return -v;
}

/** One tick of the whole hole. `taken` lists goodies that aren't there right now. */
export function step(c: Course, balls: Ball[], t: number, dt: number, taken: ReadonlySet<number>, knocks: boolean): Hit[] {
  const hits: Hit[] = [], gone = new Set<Ball>();
  const fastest = balls.reduce((m, b) => Math.max(m, Math.hypot(b.vx, b.vy)), 0);
  const n = Math.max(1, Math.min(6, Math.ceil(fastest * dt / 0.1))), h = dt / n;
  for (let k = 1; k <= n; k++) {
    const solid = c.parts.flatMap(p => bars(p, t + h * k));
    for (const b of balls) if (!gone.has(b)) {
      const out = advance(c, b, solid, taken, h, hits);
      if (out) gone.add(b);
    }
    if (knocks) pairs(balls.filter(b => !gone.has(b)), hits);
  }
  for (const b of balls) {
    if (gone.has(b) || !b.moving) continue;
    b.rolled += dt; b.still += dt;
    // A ball that jitters in place, or never settles, is called at rest.
    if (Math.hypot(b.x - b.markX, b.y - b.markY) > 0.15) { b.markX = b.x; b.markY = b.y; b.still = 0; }
    const z = c.zoneAt(b.x, b.y), steep = !!z && (z.kind === 'boost' || (z.kind === 'slope' && z.power > FRICTION));
    if ((b.vx === 0 && b.vy === 0 && !steep) || b.still > 0.8 || b.rolled > MAX_ROLL) { rest(b); hits.push({ e: 'rest', id: b.id, x: b.x, y: b.y }); }
  }
  return hits;
}

function advance(c: Course, b: Ball, solid: Bar[], taken: ReadonlySet<number>, h: number, hits: Hit[]): boolean {
  if (b.moving) {
    const z = c.zoneAt(b.x, b.y);
    if (z && (z.kind === 'slope' || z.kind === 'boost')) {
      const l = Math.hypot(...z.dir) || 1;
      b.vx += z.dir[0] / l * z.power * h; b.vy += z.dir[1] / l * z.power * h;
    }
    const [cx, cy] = c.level.cup, dx = cx - b.x, dy = cy - b.y, d = Math.hypot(dx, dy);
    const v0 = Math.hypot(b.vx, b.vy);
    if (b.magnet && d < REACH && d > 0.01) { b.vx += dx / d * 26 * h; b.vy += dy / d * 26 * h; b.vx *= 1 - 2 * h; b.vy *= 1 - 2 * h; }
    else if (d < CUP + 0.2 && d > 0.01 && v0 < SINK_SPEED) { b.vx += dx / d * 9 * h; b.vy += dy / d * 9 * h; } // the lip
    const v = Math.hypot(b.vx, b.vy), f = z?.kind === 'sand' ? 17 : z?.kind === 'ice' ? 0.9 : FRICTION, drag = z?.kind === 'ice' ? 0.05 : DRAG;
    const keep = v ? Math.max(0, v - (f + drag * v) * h) / v : 0, limit = Math.min(1, 1.5 * MAX_SPEED / (v || 1));
    b.vx *= keep * limit; b.vy *= keep * limit;
    b.x += b.vx * h; b.y += b.vy * h;
    for (const s of c.near(b.x, b.y)) { const hit = collide(b, s, RAIL, BOUNCE); if (hit > 1) hits.push({ e: 'rail', x: b.x, y: b.y, v: hit }); }
    for (const p of c.parts) if (p.kind === 'bumper') {
      const hit = collide(b, { ax: p.at[0], ay: p.at[1], bx: p.at[0], by: p.at[1] }, p.r, 1, 0, 0, KICK);
      if (hit > 0) hits.push({ e: 'bump', x: p.at[0], y: p.at[1], v: hit });
    }
  }
  for (const s of solid) {
    if (Math.hypot(b.x - (s.ax + s.bx) / 2, b.y - (s.ay + s.by) / 2) > Math.hypot(s.bx - s.ax, s.by - s.ay) / 2 + s.r + b.r) continue;
    const hit = collide(b, s, s.r, 0.7, s.vx - s.w * (b.y - s.oy), s.vy + s.w * (b.x - s.ox));
    if (hit < 0) continue;
    if (!b.moving) wake(b);
    if (hit > 1) hits.push({ e: 'rail', x: b.x, y: b.y, v: hit });
    for (const r of c.near(b.x, b.y)) collide(b, r, RAIL, BOUNCE);
  }
  if (!b.moving) return false;
  const at = { id: b.id, x: b.x, y: b.y };
  if (Math.hypot(b.x - c.level.cup[0], b.y - c.level.cup[1]) < CUP && Math.hypot(b.vx, b.vy) < SINK_SPEED) { hits.push({ e: 'sink', ...at }); return true; }
  // Squeezed off the map by something moving: a free drop.
  if (!c.floor(b.x, b.y)) { hits.push({ e: 'lost', ...at }); return true; }
  if (c.zoneAt(b.x, b.y)?.kind === 'water') { hits.push({ e: 'splash', ...at }); return true; }
  c.parts.forEach((p, i) => {
    if (p.kind === 'burrow' && Math.hypot(b.x - p.from[0], b.y - p.from[1]) < HOLE) {
      const v = Math.max(4, Math.hypot(b.vx, b.vy)), l = p.face ? Math.hypot(...p.face) : Math.hypot(b.vx, b.vy) || 1;
      const [fx, fy] = p.face ?? [b.vx, b.vy];
      hits.push({ e: 'burrow', id: b.id, x: p.from[0], y: p.from[1], toX: p.to[0], toY: p.to[1] });
      [b.x, b.y] = p.to; b.vx = fx / l * v; b.vy = fy / l * v; b.ghost = true;
    } else if (p.kind === 'goody' && !taken.has(i) && Math.hypot(b.x - p.at[0], b.y - p.at[1]) < GOODY + b.r
      && !hits.some(q => q.e === 'goody' && q.part === i)) hits.push({ e: 'goody', id: b.id, part: i });
  });
  return false;
}

function pairs(balls: Ball[], hits: Hit[]) {
  const touching = new Set<Ball>();
  for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
    const a = balls[i], b = balls[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), gap = a.r + b.r - d;
    if (gap <= 0) continue;
    if (a.ghost || b.ghost) { touching.add(a); touching.add(b); continue; }
    const nx = d ? dx / d : 1, ny = d ? dy / d : 0, m = a.mass + b.mass;
    a.x -= nx * gap * b.mass / m; a.y -= ny * gap * b.mass / m;
    b.x += nx * gap * a.mass / m; b.y += ny * gap * a.mass / m;
    const v = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (v <= 0.05) continue;
    const p = 1.92 * v / m;
    a.vx -= nx * p * b.mass; a.vy -= ny * p * b.mass; b.vx += nx * p * a.mass; b.vy += ny * p * a.mass;
    for (const q of [a, b]) if (!q.moving) wake(q);
    if (v > 0.5) hits.push({ e: 'knock', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, v });
  }
  for (const b of balls) if (b.ghost && !touching.has(b)) b.ghost = false;
}
