// How hearses drive and coffins slide. The server runs this for everyone, and each browser runs it ahead of the server
// to hide lag, so it depends on nothing but what it is given.
import * as C from './course.ts';

/** dx: 1 gas, -1 brake, and leaning that way in the air. dy: -1 to the lane behind, 1 to the one in front. f: burn a candle. */
export type Control = { dx: number; dy: number; f: boolean };
export const IDLE: Control = { dx: 0, dy: 0, f: false };
/** run: racing. in: finished. out: not in this race. */
export type Life = 'run' | 'in' | 'out';
export type Car = {
  id: number; x: number; z: number; a: number; vx: number; vz: number; w: number; // a: nose up is positive
  lane: number; to: number; turn: number; // where across the stage, which lane it is heading for, and the wait before another change
  air: number; spin: number; held: boolean; // seconds off the ground, how far it has turned over since, and whether Space was down
  life: Life; ghost: boolean; // ghosts touch nobody
  candles: number; boost: number; draft: number;
  /** Whose coffin is aboard, or 0. */
  coffin: number;
  /** Where it is in the back (-1 against the doors, 1 against the driver), how fast it is moving, and how near the doors are to giving way. */
  b: number; bv: number; slip: number; safe: number;
  load: number; stuck: number; jolt: number; // jolt: a moment when bumps don't count again
};
/** A coffin, known by whoever it belongs to. `by` carries it, or 0 when it is loose. */
export type Coffin = { id: number; by: number; x: number; lane: number; z: number; v: number; vz: number; a: number; t: number };
export type World = { cars: Car[]; coffins: Coffin[] };
export type Bump = 'ram' | 'shove' | 'stomp' | 'log' | 'grave' | 'petals' | 'boost' | 'clean' | 'land' | 'crash' | 'blocked' | 'drop' | 'load' | 'knock' | 'finish' | 'rescue';
export type Hit = { e: Bump; id: number; by?: number; coffin?: number; x: number; lane: number; v?: number };
/** `slide`: how easily coffins slide. */
export type Rules = { slide: number; ram: boolean; catchUp: boolean };

export const TOP = 21, BOOSTED = 27, REVERSE = 9, GRAVITY = 13, PUSH = 12, BRAKE = 20, MUD = 8;
export const LENGTH = 4.6, REACH = 4.5, LOAD = 0.6, SLOW = 3, CANDLES = 3, BURN = 1.1, STRAPPED = 2.5, DRAFT = 15;
/** Nobody but its owner can take a coffin this fresh. */
export const MOURN = 3;
/** Past this the doors start to give. */
export const DANGER = 0.82;
/** Land with the wheels this near to level with the ground, after this long in the air, and it is clean. */
export const CLEAN = 0.24, AIRTIME = 0.4;
/** A lane higher than this can't be changed into. */
export const LEDGE = 0.9;

export const newCar = (id: number, c: C.Course, x: number, lane: number): Car =>
  ({ id, x, z: C.height(c, x, lane), a: C.slope(c, x, lane, 1.5), vx: 0, vz: 0, w: 0, lane, to: lane, turn: 0, air: 0, spin: 0, held: false, life: 'run', ghost: false, candles: 1, boost: 0, draft: 0, coffin: id, b: 0, bv: 0, slip: 0, safe: 0, load: 0, stuck: 0, jolt: 0 });
export const newCoffin = (id: number): Coffin => ({ id, by: id, x: 0, lane: 0, z: 0, v: 0, vz: 0, a: 0, t: 0 });
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const toward = (v: number, to: number, by: number) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));
export const turned = (d: number) => Math.atan2(Math.sin(d), Math.cos(d));
export const speed = (c: Car) => c.vx * Math.cos(c.a) + c.vz * Math.sin(c.a);

export function step(c: C.Course, w: World, control: (id: number) => Control, dt: number, rules: Rules): Hit[] {
  const hits: Hit[] = [], live = w.cars.filter(q => q.life !== 'out'), running = live.filter(q => q.life === 'run');
  const lead = Math.max(0, ...running.filter(q => !q.ghost).map(q => q.x));
  const spots = running.map(q => ({ id: q.id, x: q.x, lane: q.lane, v: q.vx, ghost: q.ghost })); // so the order of cars doesn't matter
  for (const q of live) drive(c, q, q.life === 'in' ? coast(c, q) : control(q.id), spots, lead, dt, rules, hits);
  if (rules.ram) for (let i = 0; i < running.length; i++) for (let j = i + 1; j < running.length; j++) meet(c, running[i], running[j], rules, hits);
  for (const q of live) {
    if (q.coffin && q.slip >= 1) drop(c, w, q, hits);
    if (q.life === 'run' && q.x >= c.length) { Object.assign(q, { life: 'in', slip: 0, boost: 0, draft: 0, load: 0 }); hits.push({ e: 'finish', id: q.id, x: q.x, lane: q.lane }); }
    if (q.life === 'run' && q.stuck > 2.5) rescue(c, q, hits);
  }
  for (const f of w.coffins) if (!f.by) loose(c, f, dt);
  for (const q of running) if (q.life === 'run') collect(w, q, dt, hits);
  return hits;
}
/** Past the line, hearses roll on and pull up by the grave. */
const coast = (c: C.Course, q: Car): Control => ({ dx: q.x < c.length + 18 + q.to * 9 ? (q.vx > 8 ? -1 : 1) : q.vx > 0.6 ? -1 : 0, dy: 0, f: false });

type Place = { id: number; x: number; lane: number; v: number; ghost: boolean };
function drive(c: C.Course, q: Car, k: Control, spots: Place[], lead: number, dt: number, rules: Rules, hits: Hit[]) {
  const hit = (e: Bump, v?: number) => hits.push({ e, id: q.id, x: q.x, lane: q.lane, v });
  for (const f of ['safe', 'jolt', 'turn', 'boost'] as const) q[f] = Math.max(0, q[f] - dt);
  if (k.f && !q.held && q.candles >= 1 && q.boost < 0.3 && q.life === 'run') { q.candles--; q.boost = BURN; hit('boost'); }
  q.held = k.f;
  lanes(c, q, k, dt, hit);

  const behind = q.life === 'run' && !q.ghost && q.vx > 8 && spots.some(o => o.id !== q.id && !o.ghost && o.v > 8 && o.x - q.x > 4 && o.x - q.x < DRAFT && Math.abs(o.lane - q.lane) < 0.5);
  q.draft = toward(q.draft, behind ? 1 : 0, dt * (behind ? 2 : 1));
  let push = 0;
  if (q.air) { fly(c, q, k, dt, rules, hit); push = q.air ? 0 : push; }
  else {
    const th = C.slope(c, q.x, q.lane), cos = Math.cos(th), sin = Math.sin(th), mud = !!under(c, q, 'mud');
    let top = TOP * (1 + 0.1 * q.draft) * (q.coffin ? 1 : 1.06) * (rules.catchUp && q.life === 'run' ? 1 + 0.07 * clamp((lead - q.x - 8) / 90, 0, 1) : 1);
    if (mud && q.boost <= 0) top = MUD;
    if (q.boost > 0) top = Math.max(top, BOOSTED);
    let u = q.vx * cos + q.vz * sin;
    const was = u;
    if (k.dx < -0.3 && u > 0.3) u = Math.max(0, u - (q.life === 'in' ? 9 : BRAKE) * dt);
    else if (k.dx < -0.3) u = Math.max(-REVERSE, u - PUSH * dt);
    else if (u > top) u = Math.max(top, u - (mud ? 22 : 5) * dt);
    else if (k.dx > 0.3 || q.boost > 0) u += (u < 0 ? BRAKE : (q.boost > 0 ? 22 : PUSH) * (1 - 0.9 * (Math.max(0, u) / top) ** 2)) * dt;
    else u = toward(u, 0, 2.5 * dt);
    push = (u - was) / dt + (q.boost > 0 ? 7 : 0); // a burning candle rattles the doors however fast it already is
    u -= GRAVITY * sin * dt * (Math.abs(u) < 0.5 && !k.dx ? 0.4 : 0.55); // hearses are heavy, but not so heavy a hill stops one
    const g0 = q.z, x0 = q.x;
    q.vx = u * cos; q.vz = u * sin;
    q.x = Math.max(4, q.x + q.vx * dt);
    const g1 = C.height(c, q.x, q.lane), up = q.z + (q.vz - GRAVITY * dt) * dt;
    if (g1 - g0 > 0.5 || C.height(c, q.x + Math.sign(u) * 0.3, q.lane) - g0 > 0.6) { q.x = x0; q.vx *= -0.3; q.vz = 0; if (u < -3 || u > 3) hit('blocked', u); }
    else if (g1 < up - 0.015) { q.air = dt; q.spin = 0; q.vz -= GRAVITY * dt; q.z = up; }
    else q.z = g1;
    if (!q.air) {
      const face = C.slope(c, q.x, q.lane, 1.5), d = turned(face - q.a);
      q.w = d * 14; q.a = turned(q.a + d * Math.min(1, dt * 14));
      touch(c, q, rules, hit);
    } else q.w = clamp(q.w * 0.35, -1.2, 1.2);
  }
  // What is in the back only feels what the hearse does to it: pushed, braked, tipped up or tipped down.
  if (q.coffin) {
    const tip = Math.sin(q.a) * GRAVITY * (q.air ? 0.3 : 1.35);
    q.bv += (5 * (clamp(-(push + tip) * 0.066 * rules.slide, -2, 2) - q.b) - 1.7 * q.bv) * dt;
    q.b += q.bv * dt;
    if (q.b > 1) { q.b = 1; q.bv *= -0.45; }
    if (q.b < -1.1) { q.b = -1.1; q.bv *= -0.2; }
    const over = -q.b - DANGER;
    q.slip = q.safe > 0 || q.life === 'in' ? 0 : clamp(q.slip + (over > 0 ? 0.4 + over * 5 : -0.8) * dt, 0, 1);
  } else q.b = q.bv = q.slip = 0;
  if (q.life === 'run') q.stuck = Math.abs(q.vx) < 1 && !q.air && Math.abs(k.dx) > 0.3 ? q.stuck + dt : 0;
}

function lanes(c: C.Course, q: Car, k: Control, dt: number, hit: (e: Bump) => void) {
  if (!k.dy) q.turn = Math.min(q.turn, 0.06);
  else if (!q.air && q.turn <= 0 && q.life === 'run' && Math.abs(q.lane - q.to) < 0.25) {
    const to = clamp(q.to + Math.sign(k.dy), 0, C.LANES - 1);
    if (to !== q.to) {
      q.turn = 0.34;
      if (ledge(c, q.x, q.to, to) || ledge(c, q.x + q.vx * 0.2, q.to, to)) hit('blocked'); else q.to = to;
    }
  }
  if (q.lane !== q.to) q.lane = toward(q.lane, q.to, dt * 4.2);
}
/** Whether the next lane is too far up to get onto here. */
export const ledge = (c: C.Course, x: number, from: number, to: number) => C.height(c, x, to) - C.height(c, x, from) > LEDGE;
const under = (c: C.Course, q: Car, kind?: C.FeatureKind) => c.features.find(f => (!kind || f.kind === kind) && Math.abs(f.lane - q.lane) < 0.5 && q.x > f.x - 0.8 && q.x < f.x + f.len + 0.8);
function touch(c: C.Course, q: Car, rules: Rules, hit: (e: Bump, v?: number) => void) {
  if (q.life !== 'run') return;
  const f = c.features.find(o => o.kind !== 'mud' && Math.abs(o.lane - q.lane) < 0.5 && q.x > o.x - 0.8 && q.x < o.x + o.len + 0.8);
  if (!f) return;
  if (f.kind === 'petals') { if (q.vx > 2 && q.boost < 0.3) { q.boost = 0.75; hit('petals'); } return; }
  if (q.jolt > 0 || Math.abs(q.vx) < 4) return;
  const v = Math.abs(q.vx);
  if (f.kind === 'log') { q.jolt = 0.6; Object.assign(q, { air: 1e-3, spin: 0, vz: q.vz + 3, w: 1.2, vx: q.vx * 0.82 }); rattle(q, 1.1, 0.1 + 0.16 * v / TOP, rules); hit('log', v); }
  else { q.jolt = 1; Object.assign(q, { air: 1e-3, spin: 0, vz: 4.5, w: -0.6, vx: q.vx * 0.3 }); rattle(q, 2, 0.2 + 0.4 * v / TOP, rules); hit('grave', v); }
}

/** In the air a hearse turns the way its driver leans. How it comes down decides everything. */
function fly(c: C.Course, q: Car, k: Control, dt: number, rules: Rules, hit: (e: Bump, v?: number) => void) {
  q.air += dt;
  q.vz -= GRAVITY * dt;
  q.x = Math.max(4, q.x + q.vx * dt); q.z += q.vz * dt;
  const way = Math.atan2(q.vz, Math.max(6, q.vx));
  q.w += (-k.dx * (k.dx > 0 ? 5 : 8) + Math.sin(way - q.a) * 4 - q.w * 1.5) * dt;
  q.w = clamp(q.w, -5.5, 5.5);
  q.a = turned(q.a + q.w * dt); q.spin += q.w * dt;
  const g = C.height(c, q.x, q.lane);
  if (q.z > g) return;
  if (g - q.z > 1.2) { q.x -= q.vx * dt * 1.5; q.vx *= -0.25; q.z += 0.02; hit('blocked', 5); return; } // into the side of something
  const th = C.slope(c, q.x, q.lane), fall = Math.max(0, Math.tan(th) * q.vx - q.vz) * Math.cos(th), off = turned(q.a - C.slope(c, q.x, q.lane, 1.5)), time = q.air, turns = Math.abs(q.spin);
  const u = q.vx * Math.cos(th) + q.vz * Math.sin(th);
  q.air = 0; q.z = g; q.vx = u * Math.cos(th); q.vz = u * Math.sin(th);
  if (time < 0.18 && fall < 4 || q.life !== 'run') { if (Math.abs(off) > 1) q.a = th; return; }
  if (Math.abs(off) > 1.15) {
    Object.assign(q, { a: th, vx: q.vx * 0.3, vz: q.vz * 0.3, w: 0, jolt: 0.6 });
    rattle(q, 2.4, 0.55, rules); hit('crash', fall);
  } else if (Math.abs(off) <= CLEAN && time >= AIRTIME) {
    q.candles = Math.min(CANDLES, q.candles + (turns > 5 ? 2 : 1));
    rattle(q, 0.25, 0, rules); hit('clean', turns > 5 ? 2 : 1);
  } else {
    // Tail first shoots it at the doors. Nose first slams it forward, and it bounces back.
    const hard = fall * (0.5 + Math.min(1, Math.abs(off)));
    q.vx *= 1 - Math.min(0.35, hard * 0.02);
    if (q.coffin && q.safe <= 0) { q.bv += (off > 0 ? -0.32 : 0.28) * hard * rules.slide; q.slip = Math.min(1, q.slip + Math.max(0, hard - 4.5) * 0.06 * rules.slide); }
    hit('land', fall);
  }
}
/** Throws the coffin at the doors. */
function rattle(q: Car, push: number, slip: number, rules: Rules) {
  if (!q.coffin || q.safe > 0 || q.life === 'in') return;
  q.bv -= push * rules.slide;
  q.slip = Math.min(1, q.slip + slip * rules.slide);
}
/** Back on the road, upright and a little further along. */
export function rescue(c: C.Course, q: Car, hits: Hit[] = []) {
  q.x = Math.min(q.x + 6, c.length - 1);
  while (under(c, q)) q.x += 2;
  Object.assign(q, { z: C.height(c, q.x, q.lane), a: C.slope(c, q.x, q.lane, 1.5), vx: 5, vz: 0, w: 0, air: 0, stuck: 0, b: 0, bv: 0, slip: 0, safe: Math.max(q.safe, 1) });
  hits.push({ e: 'rescue', id: q.id, x: q.x, lane: q.lane });
}

/** A knock along the road. `push` is how much speed it gave the hearse, forwards or back. */
function knocked(q: Car, push: number, hard: number, rules: Rules) {
  if (!q.coffin || q.safe > 0) return;
  q.bv = clamp(q.bv - push * 0.24 * rules.slide, -4.5, 4.5);
  q.slip = Math.min(1, q.slip + Math.max(0, hard - 2.5) * 0.07 * rules.slide);
}
/** Two hearses touching: from above, from the lane alongside, or nose to tail. */
function meet(c: C.Course, a: Car, b: Car, rules: Rules, hits: Hit[]) {
  if (a.ghost || b.ghost || Math.abs(a.lane - b.lane) > 0.6) return;
  const dx = b.x - a.x, dz = b.z - a.z, over = LENGTH - Math.abs(dx);
  if (over <= 0 || Math.abs(dz) > 1.7) return;
  const at = { x: (a.x + b.x) / 2, lane: (a.lane + b.lane) / 2 }, top = dz > 0 ? b : a, low = dz > 0 ? a : b;
  if (top.air && Math.abs(dz) > 0.9 && top.vz < low.vz - 1 && low.jolt <= 0) {
    top.vz = 5.5; low.jolt = 0.7; low.vx *= 0.8;
    rattle(low, 1.8, 0.3, rules);
    hits.push({ e: 'stomp', id: low.id, by: top.id, ...at });
    return;
  }
  // Changing lanes into someone shoves them on to the next one, or bounces off if there isn't one.
  const moving = (q: Car, o: Car) => Math.abs(q.to - q.lane) > 0.1 && Math.sign(q.to - q.lane) === Math.sign(o.lane - q.lane);
  const s = moving(a, b) ? a : moving(b, a) ? b : null;
  if (s && Math.abs(dx) < LENGTH * 0.9) {
    const o = s === a ? b : a, dir = Math.sign(s.to - s.lane), to = o.to + dir;
    if (o.jolt <= 0) {
      const free = to >= 0 && to < C.LANES && !ledge(c, o.x, o.to, to);
      if (free) { o.to = to; o.turn = 0.4; } else { s.to = clamp(s.to - dir, 0, C.LANES - 1); s.turn = 0.4; }
      o.jolt = 0.6; s.jolt = Math.max(s.jolt, 0.3);
      rattle(o, 1.1, 0.16, rules); rattle(s, 0.5, 0.05, rules);
      hits.push({ e: 'shove', id: o.id, by: s.id, ...at });
    } else if (o.to === s.to) { s.to = clamp(s.to - dir, 0, C.LANES - 1); s.turn = 0.4; }
    return;
  }
  const n = dx < 0 ? -1 : 1;
  a.x -= n * over * 0.5 * 0.4; b.x += n * over * 0.5 * 0.4;
  if (!a.air) a.z = C.height(c, a.x, a.lane);
  if (!b.air) b.z = C.height(c, b.x, b.lane);
  const closing = (a.vx - b.vx) * n;
  if (closing <= 0) return;
  const j = closing * 0.75 * n, rear = n > 0 ? a : b, front = n > 0 ? b : a;
  a.vx -= j; b.vx += j;
  if (closing < 1.8 || front.jolt > 0) return;
  front.jolt = 0.5;
  knocked(front, Math.abs(j) * 1.15, closing * 1.2, rules); knocked(rear, -Math.abs(j) * 0.7, closing * 0.5, rules);
  hits.push({ e: 'ram', id: front.id, by: rear.id, ...at, v: closing });
}

/** The back doors give way, and the coffin goes its own way down the lane. */
export function drop(c: C.Course, w: World, q: Car, hits: Hit[]) {
  const f = w.coffins.find(o => o.id === q.coffin);
  if (f) {
    const lane = Math.round(q.to), x = Math.max(6, q.x - 2);
    Object.assign(f, { by: 0, x, lane, z: Math.max(q.z + 0.7, C.height(c, x, lane)), v: clamp(q.vx * 0.72, -6, 16), vz: Math.max(2.5, q.vz * 0.5 + 2.5), a: q.a, t: 0 });
    hits.push({ e: 'drop', id: q.id, coffin: f.id, x: q.x, lane: q.lane });
  }
  q.coffin = 0; q.b = q.bv = q.slip = q.load = 0;
}
/** Loose coffins toboggan down steep ground, and stop where it flattens out. */
function loose(c: C.Course, f: Coffin, dt: number) {
  f.t += dt;
  const x0 = f.x, air = f.z > C.height(c, f.x, f.lane) + 0.05;
  if (!air) f.v = toward(f.v - Math.sin(C.slope(c, f.x, f.lane, 1)) * GRAVITY * 1.3 * dt, 0, 3.4 * dt);
  f.v = clamp(f.v, -13, 17);
  f.x = clamp(f.x + f.v * dt, 6, c.length - 4);
  f.vz -= GRAVITY * dt; f.z += f.vz * dt;
  const g = C.height(c, f.x, f.lane);
  if (g - f.z > 0.9 || !air && f.v && C.height(c, f.x + Math.sign(f.v) * 0.3, f.lane) - f.z > 0.6) { f.x = x0; f.v *= -0.3; f.z = Math.max(f.z, C.height(c, x0, f.lane)); return; } // the back of a ramp
  if (f.z <= g) {
    const climb = Math.tan(C.slope(c, f.x, f.lane, 1)) * f.v, fall = climb - f.vz;
    f.z = g; f.vz = fall > 4 ? climb + fall * 0.3 : climb;
    f.a += turned(C.slope(c, f.x, f.lane, 1) - f.a) * Math.min(1, dt * 16);
  } else f.a = turned(f.a - dt * 1.6);
}
/** Whether this hearse could take that coffin: anything, if it has none, or its own in place of someone else's. */
export const wants = (q: Car, f: Coffin) => !f.by && (f.id === q.id || !q.coffin && f.t > MOURN);
/** The coffin a hearse is near enough to load, if it stops. */
export function within(w: World, q: Car): Coffin | undefined {
  let best: Coffin | undefined, d = REACH;
  for (const f of w.coffins) if (wants(q, f) && Math.abs(f.lane - q.lane) < 0.6 && Math.abs(f.z - q.z) < 2) { const n = Math.abs(f.x - q.x); if (n < d) { d = n; best = f; } }
  return best;
}
function collect(w: World, q: Car, dt: number, hits: Hit[]) {
  if (q.ghost || q.air) return;
  const f = within(w, q);
  if (f && Math.abs(q.vx - f.v) < SLOW && Math.abs(q.vx) < SLOW * 1.6) {
    q.load += dt / LOAD;
    if (q.load < 1) return;
    const old = q.coffin && w.coffins.find(o => o.id === q.coffin);
    if (old) Object.assign(old, { by: 0, x: f.x, lane: f.lane, z: f.z, v: 0, vz: 0, a: f.a, t: 0 });
    f.by = q.id; q.coffin = f.id;
    Object.assign(q, { load: 0, b: 0, bv: 0, slip: 0, safe: STRAPPED, boost: Math.max(q.boost, 0.6) });
    hits.push({ e: 'load', id: q.id, coffin: f.id, x: q.x, lane: q.lane });
    return;
  }
  q.load = Math.max(0, q.load - dt * 2);
  // Full hearses can't help shunting a loose one along.
  for (const o of w.coffins) {
    if (o.by || o.t < 0.7 || q.jolt > 0 || wants(q, o) || Math.abs(o.lane - q.lane) > 0.5 || Math.abs(o.z - q.z) > 1.2 || Math.abs(o.x - q.x) > LENGTH / 2 + 0.6) continue;
    const go = q.vx - o.v;
    if (go * Math.sign(o.x - q.x) < 3) continue;
    Object.assign(o, { v: clamp(q.vx * 0.95 + Math.sign(go), -13, 17), vz: 3.2 });
    q.vx *= 0.8; q.jolt = 0.4;
    hits.push({ e: 'knock', id: q.id, coffin: o.id, x: q.x, lane: q.lane });
  }
}
