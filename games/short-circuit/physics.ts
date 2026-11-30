// Everything that moves a car. The server and every browser run this same code.
import * as T from './track.ts';

/** `slide` and `push` are the drift and boost keys being held. */
export type Control = { st: number; gas: number; slide: boolean; push: boolean };
export const IDLE: Control = { st: 0, gas: 0, slide: false, push: false };
export type Car = {
  id: number; x: number; y: number; z: number;
  /** Which way it points, and how far round the wheels are turned. */
  a: number; steer: number;
  vx: number; vy: number; vz: number;
  /** Where it is on the track, and how far it has driven in all. Negative before the line. */
  s: number; d: number; prog: number;
  charge: number; coil: number;
  /** Which way it is sliding, or 0. */
  drift: number;
  boost: boolean; draft: boolean; pad: boolean;
  /** Seconds left of a zip strip's shove, of being safe from thieves, and of time spent getting nowhere. */
  zip: number; safe: number; stuck: number;
  air: boolean;
  /** Seconds it took to finish, or 0. Finished cars are ghosts. */
  done: number; out: boolean;
};
export type Bump = 'thud' | 'steal' | 'bump' | 'zip' | 'land' | 'jump' | 'plug' | 'dead' | 'rescue';
export type Hit = { e: Bump; id: number; by?: number; x: number; y: number; n?: number };
/** `drain` scales how fast batteries empty. `dark`: the lights are off, when thieves take double. */
export type Rules = { drain: number; bump: boolean; catchUp: boolean; dark: boolean };

export const TOP = 18, BOOST = 23.5, ZIP = 25, LIMP = 8.5, GRAVITY = 26, SIZE = 1.25, TALL = 1.5;
/** A full battery lasts 50 seconds of driving, or 11 of boosting. */
export const DRAIN = 0.02, BOOST_DRAIN = 0.07, CHARGE = 0.32, COIL_USE = 0.5, COIL_GAIN = 0.42;
export const RESCUE = 3;
/** How hard a bump must be to steal, and how long the victim is safe afterwards. */
export const STEAL_AT = 1.8, SAFE = 1.6;
export const steals = (closing: number, dark: boolean) => Math.min(0.16, 0.05 + closing * 0.008) * (dark ? 2 : 1);

export const newCar = (id: number, t: T.Track, s: number, d: number): Car => {
  const p = t.at(s), { x, y } = t.spot(s, d);
  return { id, x, y, z: t.ground(s, d), a: p.a, steer: 0, vx: 0, vy: 0, vz: 0, s: T.mod(s, t.len), d, prog: T.gap(s, 0, t.len), charge: 1, coil: 0.25, drift: 0, boost: false, draft: false, pad: false, zip: 0, safe: 0, stuck: 0, air: false, done: 0, out: false };
};
const toward = (v: number, to: number, by: number) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));

export function step(t: T.Track, cars: Car[], control: (id: number) => Control, time: number, dt: number, rules: Rules): Hit[] {
  const hits: Hit[] = [], live = cars.filter(c => !c.out), racing = live.filter(c => !c.done), lead = Math.max(...racing.map(c => c.prog));
  const hit = (e: Bump, c: Car, more: Partial<Hit> = {}) => hits.push({ e, id: c.id, x: c.x, y: c.y, ...more });
  for (const c of live) drive(t, c, control(c.id), racing, time, dt, rules, lead, hit);
  if (rules.bump) for (let i = 0; i < racing.length; i++) for (let j = i + 1; j < racing.length; j++) collide(racing[i], racing[j], rules, hit);
  // Walls last, so nobody is ever shoved through one.
  for (const c of live) walls(t, c, time, dt, hit);
  return hits;
}

function drive(t: T.Track, c: Car, k: Control, racing: Car[], time: number, dt: number, rules: Rules, lead: number, hit: (e: Bump, c: Car, m?: Partial<Hit>) => void) {
  c.zip = Math.max(0, c.zip - dt); c.safe = Math.max(0, c.safe - dt);
  c.steer = toward(c.steer, k.st, dt * (k.st * c.steer < 0 || !k.st ? 11 : 6.5));
  let fx = Math.sin(c.a), fy = Math.cos(c.a), v = c.vx * fx + c.vy * fy, side = c.vx * fy - c.vy * fx;
  const floor = !c.air, rug = floor && t.zone('rug', c.s, c.d), wet = floor && t.zone('wet', c.s, c.d), wasPad = c.pad;
  c.pad = floor && !c.done && t.zone('pad', c.s, c.d);
  if (c.pad && !wasPad && c.charge < 0.98) hit('plug', c);
  if (floor && t.zone('zip', c.s, c.d)) { if (c.zip < 0.5) hit('zip', c); c.zip = 0.9; }
  c.draft = !c.done && v > 10 && racing.some(o => {
    if (o === c) return false;
    const x = o.x - c.x, y = o.y - c.y, ahead = x * fx + y * fy;
    return ahead > 2.4 && ahead < 12 && Math.abs(x * fy - y * fx) < 1.7 && o.vx * fx + o.vy * fy > 9 && Math.abs(o.z - c.z) < TALL;
  });
  // Batteries.
  const live = c.charge > 0;
  c.boost = k.push && live && c.coil > (c.boost ? 0 : 0.06) && k.gas > 0;
  if (c.boost) c.coil = Math.max(0, c.coil - COIL_USE * dt);
  let use = !c.done ? (k.gas > 0 ? DRAIN * (c.draft ? 0.5 : 1) : 0.003) + (c.boost ? BOOST_DRAIN : 0) : 0;
  if (Math.abs(v) < 1 && !k.gas) use = 0;
  c.charge = Math.max(0, Math.min(1, c.charge - use * rules.drain * dt + (c.pad ? CHARGE * dt : 0)));
  if (live && !c.charge) hit('dead', c);
  // Motor.
  let top = !live ? LIMP : c.boost ? BOOST : TOP;
  if (live) {
    if (c.draft) { top *= 1.07; c.coil = Math.min(1, c.coil + 0.12 * dt); }
    if (rules.catchUp && !c.done) top *= 1 + Math.min(0.07, Math.max(0, lead - c.prog) / t.len * 0.2);
  }
  if (c.pad) top = Math.min(top, TOP * 0.66);
  if (rug) top *= 0.62;
  if (c.zip) top = Math.max(top, ZIP * (c.pad || rug ? 0.75 : 1));
  if (floor) {
    if (k.gas > 0 || c.zip) v = v < top ? Math.min(top, v + (c.zip ? 48 : c.boost ? 28 : 18) * (1 - 0.6 * Math.max(0, v) / top) * dt) : v - (v - top) * (rug || c.pad ? 3.6 : 1.9) * dt;
    else if (k.gas < 0) v = v > 0 ? Math.max(0, v - 34 * dt) : Math.max(-7, v - 14 * dt);
    else v = toward(v * Math.exp(-0.55 * dt), 0, 1.2 * dt);
  }
  // Steering. Held at speed, drift lets the tail out: a tighter line, and the coil winds up.
  const fast = Math.abs(v), dir = v < -0.5 ? -1 : 1;
  if (c.drift && (!k.slide || fast < 8)) c.drift = 0;
  if (!c.drift && k.slide && floor && v > 11 && Math.abs(k.st) > 0.3) c.drift = Math.sign(k.st);
  let yaw = c.steer * 2.5 * Math.min(1, fast / 6) * (1 - 0.2 * Math.min(1, fast / BOOST)) * dir;
  if (c.drift) yaw = c.drift * (1.6 + 1.0 * c.steer * c.drift) * Math.min(1, fast / 10);
  if (wet) yaw *= 0.75;
  if (!floor) yaw *= 0.45;
  c.a = T.turn(c.a + yaw * dt);
  // The velocity follows the nose as fast as the wheels grip.
  c.vx = fx * v + fy * side; c.vy = fy * v - fx * side;
  fx = Math.sin(c.a); fy = Math.cos(c.a);
  v = c.vx * fx + c.vy * fy; side = c.vx * fy - c.vy * fx;
  if (floor) {
    const before = Math.hypot(v, side);
    side *= Math.exp(-(wet ? 0.9 : c.drift ? 5 : 12) * dt);
    const after = Math.hypot(v, side), keep = before - (before - after) * (c.drift ? 0.18 : 0.45);
    if (after > 0.1) { v *= keep / after; side *= keep / after; }
    if (c.drift) c.coil = Math.min(1, c.coil + COIL_GAIN * Math.min(1, Math.abs(side) / 5) * dt);
  }
  c.vx = fx * v + fy * side; c.vy = fy * v - fx * side;
  c.x += c.vx * dt; c.y += c.vy * dt;
  move(t, c);
  // Ground and air.
  const g = t.ground(c.s, c.d), was = c.air;
  c.vz -= GRAVITY * dt;
  const z = c.z + c.vz * dt;
  if (z <= g || (!was && c.z - g < 0.22)) {
    const rise = (g - c.z) / dt;
    if (was) { if (c.vz < -4) hit('land', c); c.vz = 0; }
    else c.vz = g - c.z > 0.5 ? 0 : Math.max(-9, Math.min(11, rise));
    c.z = g; c.air = false;
  } else {
    if (!was && c.vz > 2.5) hit('jump', c);
    c.z = z; c.air = true; c.drift = 0;
  }
  // Wedged somewhere with the motor on: set back on the road.
  c.stuck = !c.done && k.gas && Math.hypot(c.vx, c.vy) < 1.5 ? c.stuck + dt : 0;
  if (c.stuck > RESCUE) {
    c.stuck = 0;
    // The middle, unless something is standing there.
    const p = t.at(c.s), room = (d: number) => Math.min(...t.def.blocks.map(b => (Math.abs(T.gap(c.s, b.s, t.len)) < b.r + 4 ? Math.abs(d - T.blockD(b, time)) : 99)), 99);
    const d = [0, -3, 3].reduce((x, y) => (room(y) > room(x) ? y : x)), q = t.spot(c.s, d);
    Object.assign(c, { x: q.x, y: q.y, a: p.a, vx: 0, vy: 0, vz: 0, z: t.ground(c.s, d), drift: 0, air: false });
    move(t, c); hit('rescue', c);
  }
}
/** Works out where on the track it has got to. */
function move(t: T.Track, c: Car) {
  const { s, d } = t.locate(c.x, c.y, c.s);
  c.prog += T.gap(s, c.s, t.len); c.s = s; c.d = d;
}

function walls(t: T.Track, c: Car, time: number, dt: number, hit: (e: Bump, c: Car, m?: Partial<Hit>) => void) {
  for (const b of t.def.blocks) {
    if (Math.abs(T.gap(c.s, b.s, t.len)) > 8 || c.done) continue;
    const q = t.spot(b.s, T.blockD(b, time)), x = c.x - q.x, y = c.y - q.y, d = Math.hypot(x, y) || 0.01, r = b.r + SIZE * 0.85;
    if (d >= r || c.z > t.at(b.s).z + b.r * 1.5) continue;
    const nx = x / d, ny = y / d, vn = c.vx * nx + c.vy * ny;
    c.x = q.x + nx * r; c.y = q.y + ny * r;
    if (vn < 0) { c.vx -= nx * vn * 1.35; c.vy -= ny * vn * 1.35; if (vn < -5) { c.drift = 0; hit('thud', c); } }
    move(t, c);
  }
  const p = t.at(c.s), lim = p.half - 1;
  if (Math.abs(c.d) <= lim) return;
  const out = Math.sign(c.d), nx = Math.cos(p.a) * out, ny = -Math.sin(p.a) * out, vn = c.vx * nx + c.vy * ny;
  c.x = p.x + nx * lim; c.y = p.y + ny * lim; c.d = out * lim;
  if (vn <= 0) return;
  const rub = 1 - Math.min(0.28, vn * 0.014), bounce = vn * 1.3;
  c.vx = (c.vx - nx * bounce) * rub; c.vy = (c.vy - ny * bounce) * rub;
  if (vn > 7) c.drift = 0;
  if (vn > 4.5) hit('thud', c);
  // The kerb turns the nose along the road, or back up it if that is nearer.
  const off = T.turn(p.a - c.a), along = Math.abs(off) < Math.PI / 2 ? off : T.turn(off + Math.PI);
  c.a = T.turn(c.a + along * Math.min(1, dt * 5));
}

function collide(a: Car, b: Car, rules: Rules, hit: (e: Bump, c: Car, m?: Partial<Hit>) => void) {
  const x = b.x - a.x, y = b.y - a.y, d = Math.hypot(x, y);
  if (d >= SIZE * 2 || Math.abs(a.z - b.z) > TALL) return;
  const nx = d ? x / d : 1, ny = d ? y / d : 0, over = (SIZE * 2 - d) / 2;
  a.x -= nx * over; a.y -= ny * over; b.x += nx * over; b.y += ny * over;
  const into = a.vx * nx + a.vy * ny, from = b.vx * nx + b.vy * ny, closing = into - from;
  if (closing <= 0) return;
  const push = closing * 0.75;
  a.vx -= nx * push; a.vy -= ny * push; b.vx += nx * push; b.vy += ny * push;
  if (closing < STEAL_AT) return;
  // Whoever drove into the other is the thief.
  const [thief, mark] = into > -from ? [a, b] : [b, a], n = Math.min(mark.charge, 1 - thief.charge, steals(closing, rules.dark));
  if (mark.safe > 0 || n <= 0.005) { if (closing > 4) hit('bump', mark, { by: thief.id }); return; }
  mark.charge -= n; thief.charge += n; mark.safe = SAFE; thief.safe = Math.max(thief.safe, 0.5);
  hit('steal', mark, { by: thief.id, n });
  if (!mark.charge) hit('dead', mark);
}
