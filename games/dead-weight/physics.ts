// Movers, ropes and one rigid load. The server and every browser run this same code, so a
// browser can act on its player's keys right away and settle any difference later.
import type { Level, Part, Point } from './level.ts';
import { LOADS, type Load } from './loads.ts';

export const MOVER = 0.34, POST = 0.4, BAR = 0.22, ROPE = 1.9, REACH = 1.3;
export const RUN = 5, HAUL = 3.5, FORCE = 34, HEELS = 1.3, GRIP_ICE = 0.3, SHOVE = 0.35, BELT = 1.6;
export const FREE_BUMP = 0.7, STUN = 1.2;
const STEPS = 3, ROUNDS = 6, SLOP = 0.01, WALL_RUB = 0.2, HAZARD_PUSH = 160, BUMP_GAP = 0.4, TUG_MEMORY = 0.5;

export type Mover = {
  id: number; x: number; y: number; vx: number; vy: number;
  /** Which way the player is steering, each -1 to 1. */
  dx: number; dy: number;
  /** Where the rope is tied on the load, in the load's own frame. */
  hold: Point | null;
  /** Seconds until they can move again. */
  stun: number;
  /** Under the load, which passes over them until they are clear of it. */
  flat: boolean;
  /** Disconnected: nothing touches them. */
  away: boolean;
  /** Rope tension now, 0 to about 1. */
  strain: number;
};
export type World = {
  t: number;
  load: { x: number; y: number; a: number; vx: number; vy: number; w: number; sx: number; sy: number; svx: number; svy: number; calm: number };
  movers: Mover[];
};
/** What one tick did. Browsers predicting ahead ignore it. */
export type Event =
  | { e: 'bump'; x: number; y: number; v: number; nx: number; ny: number }
  | { e: 'grab' | 'drop' | 'miss' | 'flat' | 'knock'; id: number };
/** Rope impulse on the load this tick, per mover. */
export type Pull = { id: number; x: number; y: number };

export type Course = {
  level: Level; load: Load; W: number; H: number;
  tile: (x: number, y: number) => string; solid: (cx: number, cy: number) => boolean;
  posts: Point[]; corners: Point[]; spots: Point[]; start: Point; parts: readonly Part[];
  /** The load's outline about its center of mass, and where that was in loads.ts. */
  shape: Point[]; center: Point; samples: Point[]; mass: number; inertia: number; radius: number;
};

/** Centers an outline, and measures how hard it is to turn. */
export function measure(shape: readonly Point[]) {
  let area = 0, cx = 0, cy = 0, i2 = 0;
  shape.forEach(([ax, ay], i) => {
    const [bx, by] = shape[(i + 1) % shape.length], c = ax * by - ay * bx;
    area += c / 2; cx += (ax + bx) * c / 6; cy += (ay + by) * c / 6;
    i2 += c * (ax * ax + ax * bx + bx * bx + ay * ay + ay * by + by * by) / 12;
  });
  cx /= area; cy /= area;
  const pts = shape.map(([x, y]): Point => [x - cx, y - cy]);
  return { shape: area < 0 ? pts.reverse() : pts, gyration: i2 / area - cx * cx - cy * cy, center: [cx, cy] as Point };
}
const compiled = new Map<Level, Course>();
export function compile(level: Level): Course {
  const known = compiled.get(level);
  if (known) return known;
  const H = level.map.length, W = level.map[0].length, load: Load = LOADS[level.load];
  const at = (cx: number, cy: number) => level.map[cy]?.[cx] ?? '#', solid = (cx: number, cy: number) => at(cx, cy) === '#';
  const posts: Point[] = [], corners: Point[] = [], spots: Point[] = [], starts: Point[] = [];
  for (let y = 0; y <= H; y++) for (let x = 0; x <= W; x++) {
    const c = at(x, y), mid: Point = [x + 0.5, y + 0.5];
    if (c === 'o') posts.push(mid);
    if (c === 's') spots.push(mid);
    if (c === 'L') starts.push(mid);
    const n = +solid(x, y) + +solid(x - 1, y) + +solid(x, y - 1) + +solid(x - 1, y - 1);
    if (n === 1) corners.push([x, y]);
  }
  const { shape, gyration, center } = measure(load.shape);
  // Friction acts at points spread over the base, so a load half on ice turns.
  const samples: Point[] = [[0, 0], ...shape.flatMap((p, i): Point[] => {
    const q = shape[(i + 1) % shape.length];
    return [[p[0] * 0.75, p[1] * 0.75], [(p[0] + q[0]) * 0.325, (p[1] + q[1]) * 0.325]];
  })];
  const c: Course = {
    level, load, W, H, tile: (x, y) => at(Math.floor(x), Math.floor(y)), solid, posts, corners, spots, shape, center, samples,
    start: [starts.reduce((n, p) => n + p[0], 0) / starts.length, starts.reduce((n, p) => n + p[1], 0) / starts.length],
    parts: level.parts ?? [], mass: load.mass, inertia: load.mass * gyration, radius: Math.max(...shape.map(p => Math.hypot(...p))),
  };
  compiled.set(level, c);
  return c;
}

export const newMover = (c: Course, id: number, n: number): Mover => {
  const [x, y] = c.spots[n % c.spots.length];
  return { id, x, y, vx: 0, vy: 0, dx: 0, dy: 0, hold: null, stun: 0, flat: false, away: false, strain: 0 };
};
export const newWorld = (c: Course): World => ({
  t: 0, movers: [],
  load: { x: c.start[0], y: c.start[1], a: (c.level.turn ?? 0) * Math.PI / 2, vx: 0, vy: 0, w: 0, sx: 0, sy: 0, svx: 0, svy: 0, calm: 0 },
});
export const copy = (w: World): World => ({ t: w.t, load: { ...w.load }, movers: w.movers.map(m => ({ ...m })) });

type Frame = { x: number; y: number; a: number };
export const toWorld = (l: Frame, [x, y]: Point): Point => { const c = Math.cos(l.a), s = Math.sin(l.a); return [l.x + x * c - y * s, l.y + x * s + y * c]; };
export const toLocal = (l: Frame, x: number, y: number): Point => { const c = Math.cos(l.a), s = Math.sin(l.a), dx = x - l.x, dy = y - l.y; return [dx * c + dy * s, dy * c - dx * s]; };
export const outline = (c: Course, l: Frame) => c.shape.map(p => toWorld(l, p));

/** The closest point of an outline, how far outside it the given point is, and the way out. */
export function nearest(shape: readonly Point[], x: number, y: number) {
  let best = Infinity, qx = 0, qy = 0, nx = 0, ny = 0, inside = false;
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
    const [ax, ay] = shape[j], [bx, by] = shape[i], ex = bx - ax, ey = by - ay;
    const u = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey)));
    const px = ax + ex * u, py = ay + ey * u, d = Math.hypot(x - px, y - py);
    if (d < best) { const l = Math.hypot(ex, ey); best = d; qx = px; qy = py; nx = ey / l; ny = -ex / l; }
    if ((ay > y) !== (by > y) && x < ax + (y - ay) / ey * ex) inside = !inside;
  }
  if (!inside && best > 1e-9) { nx = (x - qx) / best; ny = (y - qy) / best; }
  return { d: inside ? -best : best, qx, qy, nx, ny };
}

/** Where a part is at a moment. Both kinds are a thick line, which for a cart has no length. */
export function pose(p: Part, t: number) {
  if (p.kind === 'cart') {
    const k = 2 * Math.PI / p.period, f = (1 - Math.cos(k * t + 2 * Math.PI * p.phase)) / 2, v = k * Math.sin(k * t + 2 * Math.PI * p.phase) / 2;
    const dx = p.to[0] - p.from[0], dy = p.to[1] - p.from[1];
    return { x: p.from[0] + dx * f, y: p.from[1] + dy * f, vx: dx * v, vy: dy * v, ex: 0, ey: 0, w: 0, r: p.r };
  }
  const w = 2 * Math.PI / p.period;
  return { x: p.at[0], y: p.at[1], vx: 0, vy: 0, ex: Math.cos(w * t) * p.len, ey: Math.sin(w * t) * p.len, w, r: BAR };
}

/** Ties on to the nearest bit of the load, or lets go. */
export function grab(c: Course, w: World, m: Mover): Event {
  if (m.hold) { m.hold = null; return { e: 'drop', id: m.id }; }
  const [x, y] = toLocal(w.load, m.x, m.y), n = nearest(c.shape, x, y);
  if (m.stun > 0 || m.away || n.d > REACH) return { e: 'miss', id: m.id };
  m.hold = [n.qx, n.qy];
  return { e: 'grab', id: m.id };
}

/** All of it resting in the drop-off. */
export function parked(c: Course, l: World['load']) {
  return Math.hypot(l.vx, l.vy) < 0.6 && Math.abs(l.w) < 0.6 && outline(c, l).every(p => c.tile(...p) === 'D');
}

type Contact = { rx: number; ry: number; nx: number; ny: number; pen: number; vx: number; vy: number; m: Mover | null; max: number; target: number; j: number; jt: number };
type Tie = { m: Mover; rx: number; ry: number; ux: number; uy: number; bias: number; gamma: number; j: number };

export function step(c: Course, w: World, dt: number) {
  const events: Event[] = [], pulls = new Map<number, Pull>(), l = w.load, h = dt / STEPS;
  const crew = w.movers.filter(m => !m.away);
  // A bigger crew is stronger, but not so much that a pair has no hope.
  const might = FORCE * Math.max(1, crew.length) ** -0.5;
  for (const m of w.movers) m.strain = 0;
  l.calm = Math.max(0, l.calm - dt);
  for (let k = 0; k < STEPS; k++) {
    w.t += h;
    drive(c, w, crew, might, h);
    const contacts = touch(c, w, crew), ties = tie(w, crew, h);
    let worst = 0, hit: Contact | null = null;
    for (const q of contacts) {
      const vn = (l.vx - l.w * q.ry - q.vx) * q.nx + (l.vy + l.w * q.rx - q.vy) * q.ny;
      if (q.m) continue;
      if (vn < -FREE_BUMP) q.target = -vn * c.load.bounce;
      if (-vn > worst) { worst = -vn; hit = q; }
    }
    if (hit && worst > FREE_BUMP && l.calm === 0) {
      l.calm = BUMP_GAP;
      events.push({ e: 'bump', x: l.x + hit.rx, y: l.y + hit.ry, v: worst, nx: hit.nx, ny: hit.ny });
    }
    for (let i = 0; i < ROUNDS; i++) { for (const q of ties) haul(c, w, q); for (const q of contacts) press(c, w, q); }
    for (const q of ties) {
      q.m.strain += -q.j / h / FORCE / STEPS;
      const p = pulls.get(q.m.id) ?? { id: q.m.id, x: 0, y: 0 };
      p.x -= q.j * q.ux; p.y -= q.j * q.uy;
      pulls.set(q.m.id, p);
    }
    l.x += l.vx * h; l.y += l.vy * h; l.a += l.w * h;
    for (const m of crew) { m.x += m.vx * h; m.y += m.vy * h; }
    for (const q of contacts) settle(c, w, q);
    for (const m of crew) bound(c, w, m, crew, events);
  }
  return { events, pulls: [...pulls.values()] };
}

const belt = (t: string): Point => (t === '>' ? [BELT, 0] : t === '<' ? [-BELT, 0] : t === '^' ? [0, -BELT] : t === 'v' ? [0, BELT] : [0, 0]);

function drive(c: Course, w: World, crew: Mover[], might: number, h: number) {
  const l = w.load;
  for (const m of crew) {
    m.stun = Math.max(0, m.stun - h);
    const t = c.tile(m.x, m.y), [bx, by] = belt(t), n = Math.hypot(m.dx, m.dy), on = n > 0 && m.stun === 0;
    const speed = (m.hold ? HAUL : RUN) * (t === ',' ? 0.6 : 1) / Math.max(1, n);
    const dx = (on ? m.dx * speed : 0) + bx - m.vx, dy = (on ? m.dy * speed : 0) + by - m.vy, d = Math.hypot(dx, dy);
    const force = (m.stun > 0 ? FORCE * 0.25 : m.hold ? might * (on ? 1 : HEELS) : FORCE) * (t === '~' ? GRIP_ICE : 1), f = d > 0 ? Math.min(1, force * h / d) : 0;
    m.vx += dx * f; m.vy += dy * f;
  }
  const cos = Math.cos(l.a), sin = Math.sin(l.a), share = 1 / c.samples.length;
  for (const [x, y] of c.samples) {
    const rx = x * cos - y * sin, ry = x * sin + y * cos, t = c.tile(l.x + rx, l.y + ry), [bx, by] = belt(t);
    const vx = l.vx - l.w * ry - bx, vy = l.vy + l.w * rx - by, v = Math.hypot(vx, vy);
    if (v < 1e-9) continue;
    const f = -Math.min(v, c.load.drag * (t === '~' ? 0.06 : t === ',' ? 2 : 1) * h) / v * share;
    l.vx += vx * f; l.vy += vy * f;
    l.w += (rx * vy - ry * vx) * f * c.mass / c.inertia;
  }
  const fade = Math.exp(-0.25 * h);
  l.vx *= fade; l.vy *= fade; l.w *= Math.exp(-0.9 * h);
  if (c.load.slosh) {
    // Water is a weight on a spring: it lags, then shoves.
    const s = c.load.slosh, ax = -13 * l.sx - 0.9 * (l.svx - l.vx), ay = -13 * l.sy - 0.9 * (l.svy - l.vy);
    l.svx += ax * h; l.svy += ay * h;
    l.vx -= ax * s * h; l.vy -= ay * s * h;
    l.sx += (l.svx - l.vx) * h; l.sy += (l.svy - l.vy) * h;
  }
}

function touch(c: Course, w: World, crew: Mover[]): Contact[] {
  const l = w.load, out: Contact[] = [];
  const add = (x: number, y: number, nx: number, ny: number, pen: number, more: Partial<Contact> = {}) =>
    out.push({ rx: x - l.x, ry: y - l.y, nx, ny, pen, vx: 0, vy: 0, m: null, max: Infinity, target: 0, j: 0, jt: 0, ...more });
  const pts = outline(c, l), near = (x: number, y: number, r: number) => Math.hypot(x - l.x, y - l.y) < c.radius + r;
  // The load's corners in walls.
  for (const [x, y] of pts) {
    const cx = Math.floor(x), cy = Math.floor(y);
    if (!c.solid(cx, cy)) continue;
    let pen = Infinity, nx = 0, ny = 0;
    for (const [d, ax, ay] of [[x - cx, -1, 0], [cx + 1 - x, 1, 0], [y - cy, 0, -1], [cy + 1 - y, 0, 1]])
      if (d < pen && !c.solid(cx + ax, cy + ay)) { pen = d; nx = ax; ny = ay; }
    if (pen < Infinity) add(x, y, nx, ny, pen);
  }
  // Walls' corners in the load.
  for (const [x, y] of c.corners) if (near(x, y, 0)) {
    const n = nearest(pts, x, y);
    if (n.d < 0) add(n.qx, n.qy, -n.nx, -n.ny, -n.d);
  }
  const round = (x: number, y: number, r: number, more?: Partial<Contact>) => {
    if (!near(x, y, r)) return;
    const n = nearest(pts, x, y);
    if (n.d < r) add(n.qx, n.qy, -n.nx, -n.ny, r - n.d, more);
  };
  for (const [x, y] of c.posts) round(x, y, POST);
  for (const p of c.parts) {
    const s = pose(p, w.t), n = Math.ceil(Math.hypot(s.ex, s.ey) / 0.2);
    // Parts push only so hard, so a load pinned against a wall lets them by.
    for (let i = -n; i <= n; i++) {
      const ox = n ? s.ex * i / n : 0, oy = n ? s.ey * i / n : 0;
      round(s.x + ox, s.y + oy, s.r, { vx: s.vx - s.w * oy, vy: s.vy + s.w * ox, max: HAZARD_PUSH / 60 / STEPS / (n ? 2 : 1) });
    }
  }
  for (const m of crew) if (!m.flat) round(m.x, m.y, MOVER, { m, max: FORCE * 1.3 / 60 / STEPS }); // nobody can hold back a load with their body
  return out;
}

function tie(w: World, crew: Mover[], h: number): Tie[] {
  const out: Tie[] = [], l = w.load;
  for (const m of crew) {
    if (!m.hold) continue;
    const [px, py] = toWorld(l, m.hold), dx = m.x - px, dy = m.y - py, d = Math.hypot(dx, dy);
    if (d < 0.05) continue;
    const over = d - ROPE;
    // Slack ropes do nothing until they run out; taut ones give like a stiff spring.
    const k = 900, b = 45, gamma = over > 0 ? 1 / (h * (b + h * k)) : 0;
    out.push({ m, rx: px - l.x, ry: py - l.y, ux: dx / d, uy: dy / d, bias: over > 0 ? over * h * k * gamma : over / h, gamma, j: 0 });
  }
  return out;
}
function haul(c: Course, w: World, q: Tie) {
  const l = w.load, { m, rx, ry, ux, uy } = q, rn = rx * uy - ry * ux;
  const v = (m.vx - l.vx + l.w * ry) * ux + (m.vy - l.vy - l.w * rx) * uy;
  const was = q.j;
  q.j = Math.min(0, was - (v + q.bias + q.gamma * was) / (1 + 1 / c.mass + rn * rn / c.inertia + q.gamma));
  const j = q.j - was;
  m.vx += ux * j; m.vy += uy * j;
  l.vx -= ux * j / c.mass; l.vy -= uy * j / c.mass; l.w -= rn * j / c.inertia;
}
function press(c: Course, w: World, q: Contact) {
  const l = w.load, { rx, ry, nx, ny, m } = q, rn = rx * ny - ry * nx, im = m ? SHOVE / c.mass : 1 / c.mass, ii = m ? SHOVE / c.inertia : 1 / c.inertia;
  const push = (x: number, y: number) => {
    l.vx += x * im; l.vy += y * im; l.w += (rx * y - ry * x) * ii;
    if (m) { m.vx -= x; m.vy -= y; }
  };
  const vn = (l.vx - l.w * ry - (m ? m.vx : q.vx)) * nx + (l.vy + l.w * rx - (m ? m.vy : q.vy)) * ny;
  const was = q.j;
  q.j = Math.max(0, Math.min(q.max, was + (q.target - vn) / (im + rn * rn * ii + (m ? 1 : 0))));
  push(nx * (q.j - was), ny * (q.j - was));
  if (m) return;
  const tx = -ny, ty = nx, rt = rx * ty - ry * tx, vt = (l.vx - l.w * ry - q.vx) * tx + (l.vy + l.w * rx - q.vy) * ty;
  const wast = q.jt, lim = q.j * WALL_RUB;
  q.jt = Math.max(-lim, Math.min(lim, wast - vt / (im + rt * rt * ii)));
  push(tx * (q.jt - wast), ty * (q.jt - wast));
}
/** Eases the load out of whatever it sank into, without adding speed. */
function settle(c: Course, w: World, q: Contact) {
  if (q.m || q.pen < SLOP) return;
  const l = w.load, rn = q.rx * q.ny - q.ry * q.nx, j = Math.min(q.max === Infinity ? 0.05 : 0.01, (q.pen - SLOP) * 0.25) / (1 / c.mass + rn * rn / c.inertia);
  l.x += q.nx * j / c.mass; l.y += q.ny * j / c.mass; l.a += rn * j / c.inertia;
}

/** Keeps one mover out of walls, posts, parts, each other and the load. */
function bound(c: Course, w: World, m: Mover, crew: Mover[], events: Event[]) {
  const out = (x: number, y: number, r: number, vx = 0, vy = 0) => {
    const dx = m.x - x, dy = m.y - y, d = Math.hypot(dx, dy);
    if (d >= r || d < 1e-9) return false;
    const nx = dx / d, ny = dy / d, vn = (m.vx - vx) * nx + (m.vy - vy) * ny;
    m.x = x + nx * r; m.y = y + ny * r;
    if (vn < 0) { m.vx -= vn * nx; m.vy -= vn * ny; }
    return true;
  };
  const walls = () => {
    const cx = Math.floor(m.x), cy = Math.floor(m.y);
    for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++)
      if (c.solid(x, y)) {
        const qx = Math.max(x, Math.min(x + 1, m.x)), qy = Math.max(y, Math.min(y + 1, m.y));
        if (qx === m.x && qy === m.y) { // a middle that got into a wall leaves by the nearest open side
          let best = Infinity, ox = 0, oy = 0;
          for (const [d, ax, ay] of [[m.x - x, -1, 0], [x + 1 - m.x, 1, 0], [m.y - y, 0, -1], [y + 1 - m.y, 0, 1]])
            if (d < best && !c.solid(x + ax, y + ay)) { best = d; ox = ax; oy = ay; }
          if (best < Infinity) { m.x += ox * (best + MOVER); m.y += oy * (best + MOVER); }
        } else out(qx, qy, MOVER);
      }
    for (const [x, y] of c.posts) out(x, y, MOVER + POST);
  };
  for (const o of crew) if (o !== m && !o.flat && !m.flat) {
    const dx = m.x - o.x, dy = m.y - o.y, d = Math.hypot(dx, dy), lap = MOVER * 2 - d;
    if (lap <= 0) continue;
    const ux = d > 1e-9 ? dx / d : m.id > o.id ? 1 : -1, uy = d > 1e-9 ? dy / d : 0;
    m.x += ux * lap / 2; m.y += uy * lap / 2; o.x -= ux * lap / 2; o.y -= uy * lap / 2;
  }
  for (const p of c.parts) {
    const s = pose(p, w.t), e2 = s.ex * s.ex + s.ey * s.ey, u = e2 ? Math.max(-1, Math.min(1, ((m.x - s.x) * s.ex + (m.y - s.y) * s.ey) / e2)) : 0;
    const ox = s.ex * u, oy = s.ey * u, vx = s.vx - s.w * oy, vy = s.vy + s.w * ox;
    if (m.flat || !out(s.x + ox, s.y + oy, s.r + MOVER, vx, vy)) continue;
    if (m.stun === 0 && Math.hypot(vx, vy) > 1.2) { m.stun = STUN; m.hold = null; events.push({ e: 'knock', id: m.id }); }
  }
  walls();
  const l = w.load, [x, y] = toLocal(l, m.x, m.y), n = nearest(c.shape, x, y);
  if (m.flat) { if (n.d > MOVER) m.flat = false; return; }
  if (n.d >= MOVER) return;
  const [nx, ny] = toWorld({ x: 0, y: 0, a: l.a }, [n.nx, n.ny]);
  m.x += nx * (MOVER - n.d); m.y += ny * (MOVER - n.d);
  const vn = (m.vx - l.vx + l.w * (m.y - l.y)) * nx + (m.vy - l.vy - l.w * (m.x - l.x)) * ny;
  if (vn < 0) { m.vx -= vn * nx; m.vy -= vn * ny; }
  walls();
  const [x2, y2] = toLocal(l, m.x, m.y);
  // Nowhere left to go: squashed between the load and something solid.
  if (nearest(c.shape, x2, y2).d < MOVER * 0.35) { m.flat = true; m.stun = STUN; m.hold = null; events.push({ e: 'flat', id: m.id }); }
}

/** Remembers which way each mover has lately been pulling the load. */
export function remember(tug: Map<number, [number, number]>, pulls: readonly Pull[], dt: number) {
  for (const t of tug.values()) { const f = Math.exp(-dt / TUG_MEMORY); t[0] *= f; t[1] *= f; }
  for (const p of pulls) { const t = tug.get(p.id) ?? [0, 0]; tug.set(p.id, [t[0] + p.x, t[1] + p.y]); }
}
/** How to share the blame for a bump: by how hard each was pulling that way. The shares add up to 1, or there are none. */
export function blame(tug: Map<number, [number, number]>, nx: number, ny: number): Map<number, number> {
  const shares = [...tug].map(([id, [x, y]]) => [id, Math.max(0, -x * nx - y * ny)] as [number, number]).filter(s => s[1] > 0.05);
  const sum = shares.reduce((n, s) => n + s[1], 0);
  return new Map(shares.map(([id, s]) => [id, s / sum]));
}
