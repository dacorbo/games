// How everything drives. The server runs this for everyone, and each browser runs it ahead of the server to hide lag,
// so it depends on nothing but what it is given.
import * as T from './track.ts';
import { RIDES, type Ride } from './rides.ts';

/** x: steering, -1 to 1. y: 1 gas, -1 brake and reverse. d: drift. */
export type Control = { x: number; y: number; d: boolean };
export const IDLE: Control = { x: 0, y: 0, d: false };
export type Car = {
  id: number; ride: number; cond: number;
  /** in: over the line and rolling on, touching nobody. */
  life: 'run' | 'in'; ghost: boolean;
  x: number; y: number; h: number; vx: number; vy: number; z: number; vz: number;
  steer: number; drift: number; charge: number; boost: number; draft: number;
  stun: number; safe: number; slick: number; mend: number;
  /** Along the road, and metres covered since the start line. */
  s: number; prog: number; best: number; stuck: number;
};
export type Bump = 'wall' | 'bump' | 'block' | 'mover' | 'pad' | 'ramp' | 'land' | 'slick' | 'mend' | 'drift' | 'boost' | 'wreck' | 'finish' | 'rescue';
/** `n` is how hard, or how big. */
export type Hit = { e: Bump; id: number; by?: number; x: number; y: number; n: number };

export const GRAVITY = 17, DRAFT = 0.09, BOOST = 1.26, PAD_BOOST = 0.8, RESCUE = 3;
/** How long a drift has to be held for each size of boost, and how long each lasts. */
export const TIERS = [0.6, 1.3, 2.2], LASTS = [0.55, 1, 1.55];
export const tier = (charge: number) => TIERS.filter(t => charge >= t).length;
/** What a ride in this state can still do, 1 when perfect. */
export const spirit = (cond: number) => 1 - 0.15 * (1 - cond / 100) ** 1.25;
export const speed = (c: Car) => Math.hypot(c.vx, c.vy);

export function newCar(t: T.Track, id: number, ride: number, cond: number, s: number, x: number): Car {
  const p = T.point(t, s, x);
  return { id, ride, cond, life: 'run', ghost: false, x: p.x, y: p.y, h: p.h, vx: 0, vy: 0, z: 0, vz: 0, steer: 0, drift: 0, charge: 0, boost: 0, draft: 0, stun: 0, safe: 0, slick: 0, mend: 0, s: T.mod(s, t.length), prog: s, best: s, stuck: 0 };
}
const toward = (v: number, to: number, by: number) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function step(t: T.Track, cars: Car[], control: (id: number) => Control, time: number, dt: number): Hit[] {
  const hits: Hit[] = [], spots = cars.map(c => ({ ...c })); // so the order of cars doesn't matter
  for (const c of cars) if (c.life === 'in') coast(t, c, dt); else move(t, c, control(c.id), spots, time, dt, hits);
  for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) meet(cars[i], cars[j], hits);
  for (const c of cars) {
    const at = T.locate(t, c.x, c.y, c.s);
    fence(t, c, at, hits);
    c.prog += T.ahead(t, at.s, c.s); c.s = at.s;
    if (c.life !== 'run') continue;
    if (c.prog >= t.length) { Object.assign(c, { life: 'in', drift: 0, charge: 0 }); hits.push(hit(c, 'finish')); continue; }
    if (c.prog > c.best + 1) { c.best = c.prog; c.stuck = 0; } else if (control(c.id).y || c.prog < c.best - 4) c.stuck += dt;
    if (c.stuck > RESCUE) rescue(t, c, hits);
  }
  return hits;
}
const hit = (c: Car, e: Bump, n = 0, by?: number): Hit => ({ e, id: c.id, x: c.x, y: c.y, n, ...(by === undefined ? {} : { by }) });

function coast(t: T.Track, c: Car, dt: number) {
  const p = T.point(t, c.s + 10, c.id % 2 ? 2.5 : -2.5), v = toward(speed(c), 9, 9 * dt), want = Math.atan2(p.x - c.x, p.y - c.y);
  c.h += T.turn(want - c.h) * Math.min(1, dt * 4);
  c.vx = Math.sin(c.h) * v; c.vy = Math.cos(c.h) * v; c.x += c.vx * dt; c.y += c.vy * dt;
  c.vz -= GRAVITY * dt; c.z = Math.max(0, c.z + c.vz * dt); if (!c.z) c.vz = 0;
  c.boost = Math.max(0, c.boost - dt); c.draft = 0; c.steer = toward(c.steer, 0, dt * 4);
}

function move(t: T.Track, c: Car, held: Control, spots: readonly Car[], time: number, dt: number, hits: Hit[]) {
  const r = RIDES[c.ride], k = c.stun > 0 ? IDLE : held, at = T.locate(t, c.x, c.y, c.s), air = c.z > 0, was = c.slick;
  c.stun = Math.max(0, c.stun - dt); c.safe = Math.max(0, c.safe - dt); c.slick = Math.max(0, c.slick - dt); c.boost = Math.max(0, c.boost - dt);
  let mending = false;
  for (const p of t.placed) {
    const f = p.f, ds = T.ahead(t, at.s, p.s), dx = at.x - p.x;
    if (ds < -8 || ds > 60 || air) continue;
    if (f.k === 'pad') { if (Math.abs(ds) < T.PAD.l && Math.abs(dx) < T.PAD.w + r.w * 0.3 && c.boost < PAD_BOOST - 0.2) { c.boost = PAD_BOOST; hits.push(hit(c, 'pad')); } }
    else if (f.k === 'ramp') { const v = c.vx * Math.sin(p.h) + c.vy * Math.cos(p.h); if (Math.abs(ds) < T.RAMP / 2 && Math.abs(dx) < f.w / 2 + 0.4 && v > 8) { c.vz = 3 + v * 0.17; c.z = 1e-3; c.drift = c.charge = 0; hits.push(hit(c, 'ramp')); } }
    else if (f.k === 'slick') { if (!r.dry && ds * ds + dx * dx < f.r * f.r) { c.slick = 0.35; if (was <= 0) hits.push(hit(c, 'slick')); } }
    else if (f.k === 'mend' && ds >= 0 && ds <= f.len && Math.abs(dx) < T.MEND) mending = true;
  }
  if (mending && c.cond < 100) { if (c.mend <= 0) hits.push(hit(c, 'mend')); c.mend = 0.5; c.cond = Math.min(100, c.cond + 30 * dt); } else c.mend = Math.max(0, c.mend - dt);

  let f = c.vx * Math.sin(c.h) + c.vy * Math.cos(c.h), l = c.vx * Math.cos(c.h) - c.vy * Math.sin(c.h);
  // Steering. A drift turns in harder, slides wide, and charges for as long as it is held.
  c.steer = toward(c.steer, k.x, (k.x * c.steer < 0 || !k.x ? 9 : 6) * dt);
  if (!c.drift && k.d && Math.abs(k.x) > 0.3 && f > 11 && !air && c.slick <= 0) { c.drift = Math.sign(k.x); c.charge = 0; hits.push(hit(c, 'drift')); }
  else if (c.drift && (!k.d || f < 8 || c.stun > 0)) {
    const n = k.d || c.stun > 0 ? 0 : tier(c.charge);
    c.drift = c.charge = 0;
    if (n) { c.boost = Math.max(c.boost, LASTS[n - 1]); hits.push(hit(c, 'boost', n)); }
  }
  const into = c.steer * c.drift;
  if (c.drift && !air) c.charge += dt * r.drift * (0.85 + 0.25 * into);
  const wobble = r.wobble ? r.wobble * Math.sin(time * 2.3) * Math.min(1, f / 15) : 0;
  const bite = clamp(f / 7, -0.6, 1) * (1.22 - 0.3 * clamp(f / 28, 0, 1.2)) * (air ? 0.35 : c.slick > 0 ? 0.7 : 1);
  c.h += (c.drift ? c.drift * (0.78 + 0.6 * into) : c.steer + wobble) * r.turn * bite * dt;
  if (c.stun > 0 && !air) c.h += (c.id % 2 ? 1 : -1) * c.stun * 5 * dt;

  // Pace.
  const grass = !air && Math.abs(at.x) > at.half + 0.4, sx = Math.sin(c.h), sy = Math.cos(c.h);
  const grade = (T.height(t, c.x + sx * 2, c.y + sy * 2) - T.height(t, c.x - sx * 2, c.y - sy * 2)) / 4;
  let tow = 0;
  for (const o of spots) {
    if (o.id === c.id || o.life === 'in' || o.ghost || c.ghost || f < 12) continue;
    const dx = o.x - c.x, dy = o.y - c.y, fwd = dx * sx + dy * sy, side = Math.abs(dx * sy - dy * sx), big = RIDES[o.ride].wake;
    if (fwd > 1.5 && fwd < 15 * big && side < 1.5 * Math.sqrt(big)) tow = Math.max(tow, big);
  }
  c.draft = toward(c.draft, tow, (tow > c.draft ? 1.6 : 1.1) * dt);
  const shape = spirit(c.cond), boosting = c.boost > 0;
  let top = r.top * shape * (1 + DRAFT * c.draft) * (1 - 0.7 * clamp(grade, -0.2, 0.2));
  if (!c.drift) top *= 1 - 0.07 * Math.abs(c.steer);
  if (grass) top *= boosting ? Math.max(r.grass, 0.85) : r.grass;
  if (boosting) top *= BOOST;
  if (c.stun > 0) top *= 0.3;
  if (!air) {
    if (k.y > 0) f = f < top ? Math.min(top, f + (boosting ? 26 : Math.max(3, r.go * (0.5 + 0.5 * shape) * (1.12 - f / top))) * dt) : Math.max(top, f - (grass ? 16 : 7) * dt);
    else if (k.y < 0) f = f > 0.5 ? Math.max(0, f - 30 * dt) : Math.max(-7, f - 10 * dt);
    else f = toward(f, 0, 6 * dt);
    if (c.stun > 0 && f > top) f = Math.max(top, f - 18 * dt);
    f -= grade * 3 * dt;
  }
  // Sideways speed turns back into forward speed as the tyres find their grip.
  const grip = air ? 0.4 : c.slick > 0 ? 0.8 : c.stun > 0 ? 2 : c.drift ? Math.min(3.2, r.grip) : r.grip;
  const whole = f * f + l * l;
  l *= Math.exp(-grip * dt);
  if (f > 0 && !air) f += (Math.sqrt(Math.max(0, whole - l * l)) - f) * (c.drift ? 0.97 : 0.8);
  c.vx = sx * f + Math.cos(c.h) * l; c.vy = sy * f - Math.sin(c.h) * l;
  c.x += c.vx * dt; c.y += c.vy * dt;
  if (c.z > 0) { c.vz -= GRAVITY * dt; c.z += c.vz * dt; if (c.z <= 0) { hits.push(hit(c, 'land', -c.vz)); c.z = c.vz = 0; } }

  // Things in the road.
  for (const p of t.placed) {
    if ((p.f.k !== 'block' && p.f.k !== 'mover') || c.z > 0.9 || Math.abs(T.ahead(t, c.s, p.s)) > 14) continue;
    const o = p.f.k === 'mover' ? T.point(t, p.s, T.moverX(p, time)) : { x: p.wx, y: p.wy };
    for (const [bx, by, br] of discs(c, r)) {
      const dx = bx - o.x, dy = by - o.y, d = Math.hypot(dx, dy) || 1e-6, gap = p.f.r + br;
      if (d >= gap) continue;
      const nx = dx / d, ny = dy / d, vn = c.vx * nx + c.vy * ny;
      c.x += nx * (gap - d); c.y += ny * (gap - d);
      if (vn >= 0) continue;
      c.vx -= nx * vn * (1 + r.bounce * 0.6); c.vy -= ny * vn * (1 + r.bounce * 0.6);
      if (c.safe <= 0 && vn < -4) { hits.push(hit(c, p.f.k, -vn)); knock(c, r, (p.f.k === 'mover' ? 4 : 2) - vn * 0.65, hits); }
    }
  }
}
/** A long thing is two discs: one over the front wheels, one over the back. */
function discs(c: Car, r: Ride): [number, number, number][] {
  const o = Math.max(0, (r.l - r.w) / 2), a = r.w / 2;
  return [[c.x + Math.sin(c.h) * o, c.y + Math.cos(c.h) * o, a], [c.x - Math.sin(c.h) * o, c.y - Math.cos(c.h) * o, a]];
}
/** Damage, which the ride keeps long after whoever did it has handed it on. */
function knock(c: Car, r: Ride, by: number, hits: Hit[]) {
  const had = c.cond;
  c.safe = 0.35;
  c.cond = Math.max(0, c.cond - by * r.soft);
  if (had > 0 && c.cond <= 0) { c.stun = 0.9; c.drift = c.charge = 0; hits.push(hit(c, 'wreck')); }
}
function fence(t: T.Track, c: Car, at: T.Spot, hits: Hit[]) {
  const r = RIDES[c.ride];
  let out = 0;
  for (const [bx, by, br] of discs(c, r)) { const p = T.locate(t, bx, by, at.s), o = Math.abs(p.x) + br - p.wall; if (o > Math.abs(out)) out = o * Math.sign(p.x); }
  if (!out) return;
  const nx = -Math.cos(at.h) * Math.sign(out), ny = Math.sin(at.h) * Math.sign(out), vn = c.vx * nx + c.vy * ny;
  c.x += nx * Math.abs(out); c.y += ny * Math.abs(out);
  if (vn >= 0) return;
  const keep = vn < -4 ? 0.9 : 0.995;
  c.vx = (c.vx - nx * vn * (1 + r.bounce * 0.5)) * keep; c.vy = (c.vy - ny * vn * (1 + r.bounce * 0.5)) * keep;
  // The nose comes round along the fence, so a scrape isn't the end of the lap.
  const rel = T.turn(c.h - at.h);
  if (Math.abs(rel) < 1.3 && c.life === 'run') c.h = at.h + rel * 0.94;
  if (vn < -6 && c.safe <= 0 && c.life === 'run') { hits.push(hit(c, 'wall', -vn)); if (c.drift && vn < -9) c.drift = c.charge = 0; knock(c, r, (-vn - 4) * 0.85, hits); }
}
function meet(a: Car, b: Car, hits: Hit[]) {
  if (a.ghost || b.ghost || a.life === 'in' || b.life === 'in' || Math.abs(a.z - b.z) > 1.4) return;
  const ra = RIDES[a.ride], rb = RIDES[b.ride];
  if (Math.hypot(a.x - b.x, a.y - b.y) > (ra.l + rb.l) / 2 + 0.5) return;
  let over = 0, nx = 0, ny = 0;
  for (const p of discs(a, ra)) for (const q of discs(b, rb)) {
    const dx = q[0] - p[0], dy = q[1] - p[1], d = Math.hypot(dx, dy) || 1e-6, o = p[2] + q[2] - d;
    if (o > over) { over = o; nx = dx / d; ny = dy / d; }
  }
  if (!over) return;
  const ka = rb.mass / (ra.mass + rb.mass), kb = 1 - ka, closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  a.x -= nx * over * ka; a.y -= ny * over * ka; b.x += nx * over * kb; b.y += ny * over * kb;
  if (closing <= 0) return;
  const j = closing * (1.15 + Math.max(ra.bounce, rb.bounce) * 0.5) + (closing > 1.5 ? 0.8 : 0);
  a.vx -= nx * j * ka; a.vy -= ny * j * ka; b.vx += nx * j * kb; b.vy += ny * j * kb;
  if (closing < 3.5 || (a.safe > 0 && b.safe > 0)) return;
  hits.push({ e: 'bump', id: a.id, by: b.id, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, n: closing });
  if (a.safe <= 0) knock(a, ra, (closing - 2) * 1.25 * ka, hits);
  if (b.safe <= 0) knock(b, rb, (closing - 2) * 1.25 * kb, hits);
}
/** Back onto the road, pointing the right way. */
function rescue(t: T.Track, c: Car, hits: Hit[]) {
  const s = c.s + 2, p = T.point(t, s);
  Object.assign(c, { x: p.x, y: p.y, h: p.h, vx: Math.sin(p.h) * 6, vy: Math.cos(p.h) * 6, z: 0, vz: 0, s: T.mod(s, t.length), prog: c.prog + 2, stuck: 0, stun: 0, safe: 1, drift: 0, charge: 0, steer: 0 });
  c.best = c.prog;
  hits.push(hit(c, 'rescue'));
}
