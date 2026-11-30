// Everything that moves a miner. Pure, so the browser can run it ahead of the server.
import * as G from './rules.ts';
import { AIR, CAGE, DIRT, HARD, ROCK, RUBBLE, WALL, matOf, oreOf, type Ground } from './mine.ts';
import { TICK } from '../../shared/protocol.ts';

export const HW = 0.7, HH = 0.8;
export const WALK = 9, CLIMB = 7.5, HOP = 11, GRAVITY = 32, DROP = 22, SWIM = 6;
export const CART = 20;
export const RAM = 19, RAM_TIME = 0.17, RAM_COOL = 1.3, RAM_REST = 5, DUMP_EVERY = 0.16, DUMP_ABOARD = 0.3;
/** Seconds to dig a cell. */
export const DIG: Record<number, number> = { [DIRT]: 0.115, [ROCK]: 0.34, [HARD]: 0.75, [RUBBLE]: 0.1 };
/** And longer for the ore in it. */
export const DIG_ORE = [0, 0.3, 0.45, 0.8, 0.25, 0];
export const digTime = (v: number) => (DIG[matOf(v)] ?? 1) + DIG_ORE[oreOf(v)];
/** How far arms reach for a wall to hold: across a tunnel two wide. */
const REACH = 0.65, ABOVE = 0.6, BELOW = 0.06, LIP = 0.3, EPS = 1e-4, NUDGE = 7 * TICK;

export type Body = {
  x: number; y: number; vx: number; vy: number; face: number; // the middle of a box 2HW by 2HH
  cart: number[]; // ore kinds, the last one on top
  dig: number[]; // cell, progress, cell, progress...
  fall: number; ram: number; rx: number; ry: number; cool: number; stun: number; safe: number; dump: number;
  turn: number; // which way they were going when they took a side passage, until they let go of either key
  held: boolean; grip: boolean; ground: boolean; ride: boolean;
};
export type Control = { dx: number; dy: number; ram: boolean; dump: boolean };
export const IDLE: Control = { dx: 0, dy: 0, ram: false, dump: false };
/** What around a miner isn't the mine: the water, the cage floor, and whether riders may still dump. */
export type Env = { water: number; cx: number; floor: number; dump: boolean };
export type Hit = { e: 'dug'; i: number; v: number; kept: boolean } | { e: 'land'; drop: number } | { e: 'ram' } | { e: 'dump'; kind: number };

export const newBody = (x: number, y: number): Body => ({ x, y, vx: 0, vy: 0, face: 1, cart: [], dig: [], fall: 0, ram: 0, rx: 0, ry: 0, cool: 0, stun: 0, safe: 0, dump: 0, turn: 0, held: false, grip: false, ground: false, ride: false });
export const copy = (b: Body): Body => ({ ...b, cart: [...b.cart], dig: [...b.dig] });
export const load = (b: Body) => { let w = 0; for (const k of b.cart) w += G.WEIGHT[k]; return w; };
/** Which piece to throw out first: the one worth least for its weight, from the top. */
export function worst(cart: readonly number[]) { let at = cart.length - 1; for (let i = at; i >= 0; i--) if (G.VALUE[cart[i]] / G.WEIGHT[cart[i]] < G.VALUE[cart[at]] / G.WEIGHT[cart[at]]) at = i; return at; }
/** Full is half speed. */
export const pace = (w: number) => 1 - 0.5 * Math.min(1, w / CART);
export const cellAt = (g: Ground, x: number, y: number) => (x < 0 || y < 0 || x >= g.W || y >= g.H ? WALL : g.cells[y * g.W + x]);
const solid = (g: Ground, x: number, y: number) => matOf(cellAt(g, x, y)) !== AIR;
/** Whether any of these cells is solid. */
function any(g: Ground, x0: number, y0: number, x1: number, y1: number) {
  for (let y = Math.floor(y0); y <= y1; y++) for (let x = Math.floor(x0); x <= x1; x++) if (solid(g, x, y)) return true;
  return false;
}
export const hits = (g: Ground, x: number, y: number) => any(g, x - HW + EPS, y - HH + EPS, x + HW - EPS, y + HH - EPS);
const toward = (v: number, to: number, by: number) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));
/** The two columns and two rows a body is in, by the first of each. */
export const lane = (b: { x: number; y: number }): [number, number] => [Math.round(b.x - 1), Math.round(b.y - 1)];

function shift(g: Ground, b: Body, dx: number, dy: number): boolean {
  if (!dx && !dy) return false;
  if (hits(g, b.x, b.y)) { // caught in a fall of rock: wriggle wherever there is less of it
    const nx = b.x + dx, ny = b.y + dy;
    if (nx < 1 + HW || nx > g.W - 1 - HW || ny < HH || ny > g.H - 1 - HH || walled(g, nx, ny)) return true;
    b.x = nx; b.y = ny;
    return false;
  }
  if (!hits(g, b.x + dx, b.y + dy)) { b.x += dx; b.y += dy; return false; }
  if (dx > 0) b.x = Math.max(b.x, Math.floor(b.x + dx + HW - EPS) - HW);
  else if (dx < 0) b.x = Math.min(b.x, Math.floor(b.x + dx - HW + EPS) + 1 + HW);
  else if (dy > 0) b.y = Math.max(b.y, Math.floor(b.y + dy + HH - EPS) - HH);
  else b.y = Math.min(b.y, Math.floor(b.y + dy - HH + EPS) + 1 + HH);
  return true;
}
function walled(g: Ground, x: number, y: number) {
  for (let j = Math.floor(y - HH + EPS); j <= y + HH - EPS; j++) for (let i = Math.floor(x - HW + EPS); i <= x + HW - EPS; i++) if (matOf(cellAt(g, i, j)) === WALL) return true;
  return false;
}
/** What they would dig next going this way, as cells. Two abreast, so they always fit. */
function face(g: Ground, b: Body, dx: number, dy: number): { cells: number[]; c: number; r: number } {
  let [c, r] = lane(b);
  const wall = (x: number, y: number) => matOf(cellAt(g, x, y)) === WALL;
  if (dx && !dy) { const f = dx > 0 ? c + 2 : c - 1; if (wall(f, r) || wall(f, r + 1)) { const o = b.y - 1 > r ? r + 1 : r - 1; if (!wall(f, o) && !wall(f, o + 1)) r = o; } }
  if (dy && !dx) { const f = dy > 0 ? r + 2 : r - 1; if (wall(c, f) || wall(c + 1, f)) { const o = b.x - 1 > c ? c + 1 : c - 1; if (!wall(o, f) && !wall(o + 1, f)) c = o; } }
  const cells: number[] = [], fx = dx > 0 ? c + 2 : c - 1, fy = dy > 0 ? r + 2 : r - 1;
  const add = (x: number, y: number) => { const m = matOf(cellAt(g, x, y)); if (m !== AIR && m !== WALL) cells.push(y * g.W + x); };
  if (dx) { add(fx, r); add(fx, r + 1); }
  if (dy) { add(c, fy); add(c + 1, fy); }
  if (dx && dy) add(fx, fy);
  // Anything that came down on top of them goes too.
  for (let y = Math.floor(b.y - HH + EPS); y <= b.y + HH - EPS; y++) for (let x = Math.floor(b.x - HW + EPS); x <= b.x + HW - EPS; x++) if (solid(g, x, y) && !cells.includes(y * g.W + x)) add(x, y);
  return { cells, c, r };
}

/** How far up or down a shaft an open passage on the side they're holding towards takes precedence over digging one, and which row it starts at. */
const AHEAD = 10;
function passage(g: Ground, b: Body, dx: number, dy: number): number {
  const [c, r] = lane(b), fx = dx > 0 ? c + 2 : c - 1;
  for (let k = 0, y = r; k <= AHEAD; k++, y += dy) {
    if (solid(g, c, y) || solid(g, c + 1, y) || solid(g, c, y + 1) || solid(g, c + 1, y + 1)) return -1;
    if (!solid(g, fx, y) && !solid(g, fx, y + 1) && solid(g, fx, y + 2) && (!solid(g, c, y + 2) || !solid(g, c + 1, y + 2))) return y;
  }
  return -1;
}
/** A ram that lands throws whoever did it back, and takes a lot out of them. */
export function bounce(b: Body) { b.ram = 0; b.cool = RAM_REST; b.vx = -b.rx * 4; b.vy = Math.min(0, -b.ry * 4); }
/** One TICK for one miner. Digs straight into `g`. */
export function step(g: Ground, b: Body, k: Control, env: Env): Hit[] {
  const out: Hit[] = [], dt = TICK;
  b.cool = Math.max(0, b.cool - dt); b.stun = Math.max(0, b.stun - dt); b.safe = Math.max(0, b.safe - dt); b.dump = Math.max(0, b.dump - dt);
  const free = b.stun === 0, dx = free ? Math.sign(k.dx) : 0, w = load(b), f = pace(w);
  if (k.dump && free && !b.dump && b.cart.length && (!b.ride || env.dump)) { b.dump = b.ride ? DUMP_ABOARD : DUMP_EVERY; out.push({ e: 'dump', kind: b.cart.splice(worst(b.cart), 1)[0] }); }
  let dy = free ? Math.sign(k.dy) : 0;
  if (dx) b.face = dx;
  if (b.ride) {
    b.dig = []; b.ram = b.fall = b.vy = 0; b.grip = false; b.ground = true;
    b.vx = toward(b.vx, dx * WALK * f, 90 * dt);
    b.x = Math.max(env.cx + 0.5 - CAGE + HW, Math.min(env.cx + 0.5 + CAGE - HW, b.x + b.vx * dt)); b.y = env.floor - HH;
    b.held = k.ram;
    return out;
  }
  if (k.ram && !b.held && !b.cool && free) {
    const n = dx || dy ? Math.hypot(dx, dy) : 1;
    b.ram = RAM_TIME; b.cool = RAM_COOL; b.rx = dx || dy ? dx / n : b.face; b.ry = dy / n;
    out.push({ e: 'ram' });
  }
  b.held = k.ram;
  if (!free) b.ram = 0;

  // Digging. Progress is kept only for what they are still digging.
  const wet = b.y + 0.3 > env.water, stuck = hits(g, b.x, b.y), was = b.dig;
  // Holding both, an open side passage comes before digging.
  const both = dx && dy && !b.ram && !stuck && !wet, [c0, r0] = lane(b), fx = dx > 0 ? c0 + 2 : c0 - 1;
  if (!both || b.turn !== dy || (solid(g, fx, r0) && solid(g, fx, r0 + 1))) b.turn = 0;
  const mouth = both && !b.turn ? passage(g, b, dx, dy) : -1, lip = mouth + 2 - HH;
  if (mouth >= 0 && Math.abs(b.y - lip) <= Math.abs(b.vy * dt) + 0.15) { if (b.y > lip) b.y -= Math.min(b.y - lip, 0.15); b.vy = 0; b.fall = 0; b.turn = dy; }
  if (b.turn) dy = 0;
  const front = (dx || dy) && !b.ram ? face(g, b, mouth >= 0 && !b.turn ? 0 : dx, dy) : null;
  let slow = 0;
  b.dig = [];
  if (front) for (const i of front.cells) {
    const v = g.cells[i], t = digTime(v), rate = (1 - 0.3 * Math.min(1, w / CART)) * (dx && dy ? 0.75 : 1) * (wet ? 0.6 : 1);
    let p = 0;
    for (let q = 0; q < was.length; q += 2) if (was[q] === i) p = was[q + 1];
    p += dt * rate / t;
    if (p < 1 - 1e-9) { b.dig.push(i, p); slow = Math.max(slow, t); continue; }
    g.cells[i] = AIR;
    const kind = oreOf(v), kept = kind > 0 && load(b) + G.WEIGHT[kind] <= CART;
    if (kept) b.cart.push(kind);
    out.push({ e: 'dug', i, v, kept });
  }

  // What there is to hold on to.
  const bottom = b.y + HH, top = b.y - HH, y0 = dy < 0 ? top - ABOVE : top + 0.1;
  const side = (y1: number) => any(g, b.x - HW - REACH, y0, b.x - HW - EPS, y1) || any(g, b.x + HW, y0, b.x + HW + REACH, y1);
  b.ground = any(g, b.x - HW + EPS, bottom + 0.02, b.x + HW - EPS, bottom + 0.05);
  const hold = free && side(dy >= 0 ? bottom + BELOW : any(g, b.x - HW + EPS, bottom + 0.02, b.x + HW - EPS, bottom + LIP) ? bottom - 0.05 : bottom + LIP);
  b.grip = hold && dy <= 0 && !b.ram;

  const fast = WALK * f, cap = slow ? Math.min(fast, 8 * f + 1) : fast;
  if (b.ram) { b.ram = Math.max(0, b.ram - dt); b.vx = b.rx * RAM * f; b.vy = b.ry * RAM * f; if (!b.ram) { b.vx *= 0.4; b.vy *= 0.4; } }
  else {
    b.vx = toward(b.vx, dx * cap * (wet ? 0.7 : 1), (free ? 110 : 18) * dt);
    if (wet) b.vy = toward(b.vy, dy ? dy * SWIM * f : -2.5, 50 * dt);
    else if (stuck) b.vy = dy * 3;
    else if (dy > 0 && front?.cells.length) b.vy = toward(b.vy, 8, 160 * dt);
    else if (b.grip && b.vy >= -CLIMB * f - 0.01) b.vy = toward(b.vy, dy < 0 ? -CLIMB * f : 0, (b.vy > 0 ? 80 : 120) * dt);
    else if (b.ground && b.vy >= 0 && dy < 0) b.vy = -HOP * (0.6 + 0.4 * f);
    else b.vy = Math.min(DROP, dy > 0 ? Math.max(b.vy, 5) + GRAVITY * dt : b.vy + GRAVITY * dt);
  }
  // Slide into line with the tunnel ahead rather than catch on its corners.
  if (front && !stuck) {
    if (dx && !dy && hits(g, b.x + dx * 0.3, b.y)) { const lo = front.r + HH, hi = front.r + 2 - HH, to = Math.max(lo, Math.min(hi, b.y)); if (to !== b.y) { shift(g, b, 0, Math.max(-NUDGE, Math.min(NUDGE, to - b.y))); if (to < b.y) b.vy = Math.min(0, b.vy); } }
    if (dy && !dx && hits(g, b.x, b.y + dy * 0.3)) { const lo = front.c + HW, hi = front.c + 2 - HW, to = Math.max(lo, Math.min(hi, b.x)); if (to !== b.x) shift(g, b, Math.max(-NUDGE, Math.min(NUDGE, to - b.x)), 0); }
  }
  if (shift(g, b, b.vx * dt, 0)) b.vx = 0;
  const y = b.y, down = b.vy > 0;
  if (shift(g, b, 0, b.vy * dt)) { if (down && b.fall > 1) out.push({ e: 'land', drop: b.fall }); b.fall = 0; b.vy = 0; }
  else if (wet || (b.grip && b.vy < 8) || b.vy <= 0 || front?.cells.length) b.fall = 0;
  else b.fall += Math.max(0, b.y - y);
  return out;
}
