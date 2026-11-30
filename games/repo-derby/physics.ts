// How trucks drive, hook and tow. The server runs this for everyone, and each browser runs it ahead of the server to hide
// lag, so it depends on nothing but what it is given.
import * as T from './track.ts';

/** dx steers right, -1 to 1. dy: -1 gas, 1 brake. `f` fires the hook and `j` drifts. */
export type Control = { dx: number; dy: number; f: boolean; j: boolean };
export const IDLE: Control = { dx: 0, dy: 0, f: false, j: false };
export type Truck = {
  id: number; on: boolean; ghost: number; // trucks not `on` aren't in the world; ghosts touch nobody
  x: number; y: number; z: number; vx: number; vy: number; vz: number; air: boolean;
  /** Which way it points, and how fast that is changing. */
  a: number; w: number;
  s: number; off: number;
  /** Which way it is drifting (1 is right), the gas that has built up, and how long the last of it still burns. */
  drift: number; gas: number; burn: number;
  stun: number; safe: number; stuck: number;
  /** Seconds until the hook lands, seconds left of prising the wreck off someone, and until it can be fired again. */
  hook: number; tug: number; cool: number; held: boolean;
  laps: number;
  /** Metres towed of the lap under way, and in all. */
  tow: number; hauled: number;
};
export type Wreck = {
  x: number; y: number; z: number; vx: number; vy: number; vz: number; a: number; s: number; off: number;
  /** Who has it (0 is nobody), how long their rope is, and how long it can't be taken from them. */
  by: number; rope: number; grip: number;
  /** Seconds it has been lying loose. */
  loose: number;
};
export type World = { t: number; trucks: Truck[]; wreck: Wreck };
export type Keep = 'quarters' | 'all' | 'none';
export type Rules = { haul: number; swing: number; grip: number; keep: Keep; catchUp: boolean };
export type Bump = 'fire' | 'miss' | 'line' | 'snap' | 'hook' | 'steal' | 'lap' | 'loose' | 'wham' | 'bump' | 'scrape' | 'post' | 'magnet' | 'burn' | 'strip' | 'land' | 'drop' | 'rescue';
export type Hit = { e: Bump; id: number; by?: number; x: number; y: number };

export const TOP = 22, REVERSE = 8, GRAVITY = 20;
/** How far the hook reaches, how far to either side of straight ahead, how long it flies, and the wait after a miss. */
export const REACH = 9.5, CONE = 0.7, FLIGHT = 0.16, MISSED = 1.2;
/** A loose wreck this close can be hooked whichever way you face. */
export const BESIDE = 6;
/** How long whoever just lost the wreck has to wait. */
export const ROBBED = 4;
/** How long a line has to hold to prise the wreck off someone, and how much further than REACH it stretches before it snaps. */
export const TUG = 0.9, STRETCH = 1.2;
/** A thief's getaway: the burn that comes with a steal. */
export const GETAWAY = 1.2;
export const ROPE = 4.3, LONG = 1.1, R = 1.05, WR = 1.35, HITCH = 2, NOSE = 2.2;
/** A lap is won in quarters. */
export const QUARTERS = 4;
export const BURN = 1.5, DRIFT_TIME = 1.5, RESCUE = 1.6, LOOSE = 5;
/** A truck this far behind a truck or the wreck is in its draft. */
export const DRAFT = { from: 2.5, to: 13, wide: 1.8 };
const WHAM = 5.5;

export const newTruck = (id: number): Truck => ({ id, on: true, ghost: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, air: false, a: 0, w: 0, s: 0, off: 0, drift: 0, gas: 0, burn: 0, stun: 0, safe: 0, stuck: 0, hook: 0, tug: 0, cool: 0, held: false, laps: 0, tow: 0, hauled: 0 });
export const newWreck = (): Wreck => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, a: 0, s: 0, off: 0, by: 0, rope: ROPE, grip: 0, loose: 0 });
/** Puts something on the road, pointing the way it runs. */
export function put(c: T.Track, o: Truck | Wreck, s: number, off: number) {
  s = T.wrap(c, s);
  Object.assign(o, { ...T.spot(c, s, off), s, off, z: T.height(c, s), vx: 0, vy: 0, vz: 0, a: T.heading(c, s) });
}
export const putTruck = (c: T.Track, b: Truck, s: number, off: number) => { put(c, b, s, off); Object.assign(b, { w: 0, drift: 0, gas: 0, burn: 0, stun: 0, hook: 0, tug: 0, stuck: 0, air: false }); };
export const speed = (o: { vx: number; vy: number }) => Math.hypot(o.vx, o.vy);
const toward = (v: number, to: number, by: number) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const quarter = (c: T.Track) => c.length / QUARTERS;
/** What is kept of a lap when the wreck is lost. */
export const kept = (c: T.Track, tow: number, keep: Keep) => (keep === 'all' ? tow : keep === 'none' ? 0 : Math.floor(tow / quarter(c) + 1e-9) * quarter(c));
/** Why this truck can't take the wreck right now, or 'yes'. */
export function reach(b: Truck, w: Wreck, slack = 1): 'yes' | 'far' | 'aim' | 'grip' {
  const dx = w.x - b.x, dy = w.y - b.y, d = Math.hypot(dx, dy);
  if (d > REACH * slack || Math.abs(w.z - b.z) > 4) return 'far';
  if (!w.by && d < BESIDE) return 'yes';
  if (d > 3 && Math.abs(angle(Math.atan2(dy, dx) - b.a)) > CONE * slack) return 'aim';
  return w.by && w.grip > 0 ? 'grip' : 'yes';
}
export const drafting = (b: Truck, w: World): boolean => {
  if (speed(b) < 12) return false;
  const c = Math.cos(b.a), s = Math.sin(b.a);
  return [...w.trucks.filter(o => o.on && o.id !== b.id), ...(w.wreck.by && w.wreck.by !== b.id ? [w.wreck] : [])].some(o => {
    const dx = o.x - b.x, dy = o.y - b.y, f = dx * c + dy * s;
    return f > DRAFT.from && f < DRAFT.to && Math.abs(dx * s - dy * c) < DRAFT.wide && o.vx * c + o.vy * s > 8;
  });
};
/** How much faster than usual someone chases: more the further they have to go. */
export const chase = (c: T.Track, b: Truck, w: Wreck) => { const d = T.wrap(c, w.s - b.s); return 0.12 * clamp((d - 25) / 110, 0, 1) * clamp((c.length - d) / 40, 0, 1); };

export function step(c: T.Track, w: World, control: (id: number) => Control, dt: number, rules: Rules): Hit[] {
  const hits: Hit[] = [], on = w.trucks.filter(b => b.on), least = Math.min(...on.map(b => b.laps));
  w.t += dt;
  const draft = new Set(on.filter(b => drafting(b, w)).map(b => b.id)); // worked out first, so the order of trucks doesn't matter
  for (const b of on) drive(c, w, b, control(b.id), draft.has(b.id), least, dt, rules, hits);
  for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) meet(on[i], on[j], hits);
  haul(c, w, dt, rules, hits);
  for (const b of on) if (b.id !== w.wreck.by && !b.ghost) swipe(w, b, hits);
  for (const b of on) solids(c, w, b, rules, dt, hits);
  wreckSolids(c, w, rules, hits);
  for (const b of on) fire(c, w, b, control(b.id), rules, dt, hits);
  for (const b of on) score(c, w, b, rules, hits);
  return hits;
}

function drive(c: T.Track, w: World, b: Truck, held: Control, draft: boolean, least: number, dt: number, rules: Rules, hits: Hit[]) {
  const k = b.stun > 0 ? IDLE : held, hit = (e: Bump) => hits.push({ e, id: b.id, x: b.x, y: b.y }), towing = w.wreck.by === b.id;
  for (const n of ['ghost', 'stun', 'safe', 'burn'] as const) b[n] = Math.max(0, b[n] - dt);
  const cos = Math.cos(b.a), sin = Math.sin(b.a);
  let f = b.vx * cos + b.vy * sin, l = b.vx * sin - b.vy * cos;
  const rough = Math.abs(b.off) > c.half, under = (ps: T.Patch[]) => !b.air && ps.some(p => (p.x - b.x) ** 2 + (p.y - b.y) ** 2 < p.r * p.r);
  const oil = under(c.oil), mud = under(c.mud), air = b.air;

  // A drift starts while turning at speed, and letting go burns whatever it built up.
  if (!b.drift && k.j && Math.abs(k.dx) > 0.3 && f > 11 && !air) b.drift = Math.sign(k.dx);
  else if (b.drift && (!k.j || f < 7 || b.stun > 0)) {
    if (!k.j && b.gas > 0.2) { b.burn = Math.max(b.burn, b.gas * BURN); hit('burn'); }
    b.drift = 0; b.gas = 0;
  }
  if (b.drift && !air) b.gas = Math.min(1, b.gas + dt / DRIFT_TIME * (0.6 + 0.4 * clamp(Math.abs(l) / 5, 0, 1)));
  if (!air) for (const p of c.strips) if (b.burn < 0.7 && Math.abs(T.gap(c, p.s, b.s)) < T.STRIP.long / 2 + 1 && Math.abs(b.off - p.off) < T.STRIP.wide + 0.8) { b.burn = 0.8; hit('strip'); }

  const slope = T.slope(c, b.s) * (cos * T.along(c, b.s).tx + sin * T.along(c, b.s).ty);
  let top = TOP * (1 - 0.9 * slope);
  if (towing) top *= rules.haul * (rules.catchUp ? 1 - 0.025 * Math.min(3, b.laps - least) : 1);
  else if (rules.catchUp) top *= 1 + chase(c, b, w.wreck);
  if (draft) top *= 1.06;
  if (b.burn > 0) top *= towing ? 1.16 : 1.26;
  if (mud) top *= 0.5; else if (rough) top *= b.burn > 0 ? 0.85 : 0.68;
  if (b.drift) top *= 0.97;
  if (!air) {
    if (k.dy < 0) f = f > top ? toward(f, top, (rough || mud ? 22 : 7) * dt) : toward(f, top, (b.burn > 0 ? 24 : 4 + 13 * (1 - clamp(f / top, 0, 1))) * (towing ? 0.85 : 1) * (oil ? 0.35 : 1) * dt);
    else if (k.dy > 0) f = f > 0 ? toward(f, 0, (oil ? 8 : 28) * dt) : toward(f, -REVERSE, 11 * dt);
    else f = toward(f, 0, (rough || mud ? 12 : 5) * dt);
  }
  // Steering. Nobody can turn on the spot, and it stiffens up with speed.
  const grip = clamp(f / 7, -1, 1), want = b.drift ? b.drift * (1.5 + 0.75 * k.dx * b.drift) * (oil ? 0.7 : 1) : k.dx * 2 * grip * (1 - 0.44 * clamp(f / TOP, 0, 1)) * (oil ? 0.55 : 1);
  b.w = toward(b.w, air ? want * 0.35 : want, (b.drift ? 13 : 16) * dt);
  b.a = angle(b.a - b.w * dt);
  if (!air) {
    // Tyres pull the sliding sideways back into going forward.
    const was = Math.hypot(f, l), g = oil ? 0.7 : b.stun > 0 ? 1.6 : b.drift ? 3.6 : 9;
    l *= Math.exp(-g * dt);
    if (Math.abs(f) > 3) f = Math.sign(f) * (Math.abs(f) + (Math.sqrt(Math.max(0, was * was - l * l)) - Math.abs(f)) * 0.8);
  }
  // Nobody has to hold it dead straight by hand.
  if (!k.dx && !b.drift && f > 6 && !air && b.stun <= 0) { const d = angle(T.heading(c, b.s) - b.a); if (Math.abs(d) < 0.5) b.a = angle(b.a + clamp(d, -1, 1) * 1.6 * dt); }
  // What turning the truck does to its own velocity is left to the tyres, so the old axes are used here and the next tick slides.
  b.vx = f * cos + l * sin; b.vy = f * sin - l * cos;
  b.x += b.vx * dt; b.y += b.vy * dt;
  const p = T.locate(c, b.x, b.y, b.s), low = T.floor(c, { s: b.s, off: b.off }), next = T.floor(c, p);
  ground(b, low, next, dt, () => hit('land'));
  b.s = p.s; b.off = p.off;
  b.stuck = k.dy && Math.abs(f) < 1.2 && b.stun <= 0 ? b.stuck + dt : 0;
  if (b.stuck > RESCUE) { const free = !c.posts.some(q => Math.abs(T.gap(c, q.s, b.s)) < 4 && Math.abs(q.off) < 2); putTruck(c, b, b.s, free ? 0 : 3); b.ghost = 1.2; hit('rescue'); }
}
/** Keeps something on the ground, or lets it fly off a crest or the lip of a ramp. */
function ground(o: { z: number; vz: number; air?: boolean }, low: number, next: number, dt: number, land: () => void) {
  const vz = o.vz - GRAVITY * dt, z = o.z + vz * dt;
  const flying = o.z > low + 0.06 || z > next + 0.05;
  if (flying && z > next) { o.z = z; o.vz = vz; if ('air' in o) o.air = o.z > next + 0.12; return; }
  if (o.vz < -3 && o.z > low + 0.1) land();
  // A ramp's lip is a drop, and a step up is a bump; neither is a speed to fly off at.
  o.vz = clamp((next - low) / dt, -8, 8);
  o.z = next;
  if ('air' in o) o.air = false;
}

const ends = (b: Truck) => [LONG, -LONG].map(d => ({ x: b.x + Math.cos(b.a) * d, y: b.y + Math.sin(b.a) * d }));
function meet(a: Truck, b: Truck, hits: Hit[]) {
  if (a.ghost || b.ghost || Math.abs(a.z - b.z) > 1.4 || (a.x - b.x) ** 2 + (a.y - b.y) ** 2 > 25) return;
  let deep = 0, nx = 0, ny = 0;
  for (const p of ends(a)) for (const q of ends(b)) {
    const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
    if (R * 2 - d > deep) { deep = R * 2 - d; nx = d ? dx / d : 1; ny = d ? dy / d : 0; }
  }
  if (!deep) return;
  const v = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  a.x -= nx * deep / 2; a.y -= ny * deep / 2; b.x += nx * deep / 2; b.y += ny * deep / 2;
  if (v <= 0) return;
  const push = v * 0.62;
  a.vx -= nx * push; a.vy -= ny * push; b.vx += nx * push; b.vy += ny * push;
  if (v > 4) hits.push({ e: 'bump', id: b.id, by: a.id, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
}

/** The wreck on its rope, or sliding to a stop without one. */
function haul(c: T.Track, w: World, dt: number, rules: Rules, hits: Hit[]) {
  const o = w.wreck, b = w.trucks.find(q => q.id === o.by && q.on);
  if (o.by && !b) { o.by = 0; o.loose = 0; }
  o.grip = Math.max(0, o.grip - dt);
  const cos = Math.cos(o.a), sin = Math.sin(o.a);
  let f = o.vx * cos + o.vy * sin, l = o.vx * sin - o.vy * cos;
  if (b) {
    const under = c.oil.some(p => (p.x - o.x) ** 2 + (p.y - o.y) ** 2 < p.r * p.r);
    f *= Math.exp(-0.5 * dt); l *= Math.exp(-(under ? 0.1 : rules.swing) * dt); o.loose = 0;
  } else { o.loose += dt; f = toward(f, 0, 7 * dt); l = toward(l, 0, 9 * dt); }
  o.vx = f * cos + l * sin; o.vy = f * sin - l * cos;
  o.x += o.vx * dt; o.y += o.vy * dt;
  if (b) {
    const hx = b.x - Math.cos(b.a) * HITCH, hy = b.y - Math.sin(b.a) * HITCH, dx = o.x - hx, dy = o.y - hy, d = Math.hypot(dx, dy) || 1e-6, nx = dx / d, ny = dy / d;
    // Winched in at first, right past whoever took it.
    o.rope = toward(o.rope, ROPE, 16 * dt);
    if (d > o.rope) {
      const v = (o.vx - b.vx) * nx + (o.vy - b.vy) * ny, over = d - o.rope;
      o.x -= nx * over; o.y -= ny * over;
      if (v > 0) { o.vx -= nx * v; o.vy -= ny * v; const pull = Math.min(v, 1.2) * 0.1; b.vx += nx * pull; b.vy += ny * pull; }
      if (over > 0.2) { const in_ = Math.min(over / dt, 16); const now = (o.vx - b.vx) * -nx + (o.vy - b.vy) * -ny; if (now < in_ * 0.25) { o.vx -= nx * (in_ * 0.25 - now); o.vy -= ny * (in_ * 0.25 - now); } }
    }
    if (d > 1.2) o.a = angle(o.a + clamp(angle(Math.atan2(-ny, -nx) - o.a), -6 * dt, 6 * dt));
  }
  const p = T.locate(c, o.x, o.y, o.s), low = T.floor(c, o), next = T.floor(c, p);
  const fell = o.z > next + 3;
  ground(o, low, next, dt, () => { if (!o.by && fell || o.loose > 0 && o.vz < -6) hits.push({ e: 'drop', id: 0, x: o.x, y: o.y }); });
  o.s = p.s; o.off = p.off;
}
/** Parts the wreck from whoever has it. */
export function unhook(c: T.Track, w: World, rules: Rules, hits?: Hit[]) {
  const b = w.trucks.find(q => q.id === w.wreck.by);
  if (b) { b.tow = kept(c, b.tow, rules.keep); b.cool = Math.max(b.cool, 1); hits?.push({ e: 'loose', id: b.id, x: w.wreck.x, y: w.wreck.y }); }
  Object.assign(w.wreck, { by: 0, loose: 0, grip: 0 });
}

/** The wreck against a truck that isn't towing it. A swing sends it flying; anything gentler is a shove. */
function swipe(w: World, b: Truck, hits: Hit[]) {
  const o = w.wreck, owner = w.trucks.find(q => q.id === o.by);
  if (Math.abs(o.z - b.z) > 1.5 || (o.x - b.x) ** 2 + (o.y - b.y) ** 2 > 36) return;
  for (const p of ends(b)) for (const d of [0.9, -0.9]) {
    const wx = o.x + Math.cos(o.a) * d, wy = o.y + Math.sin(o.a) * d, dx = p.x - wx, dy = p.y - wy, n = Math.hypot(dx, dy) || 1e-6, deep = WR * 0.8 + R - n;
    if (deep <= 0) continue;
    const nx = dx / n, ny = dy / n, v = (o.vx - b.vx) * nx + (o.vy - b.vy) * ny, swung = owner ? (o.vx - owner.vx) * nx + (o.vy - owner.vy) * ny : 0;
    b.x += nx * deep * 0.65; b.y += ny * deep * 0.65; o.x -= nx * deep * 0.35; o.y -= ny * deep * 0.35;
    if (v <= 0) continue;
    if (v > WHAM && swung > WHAM * 0.7 && b.safe <= 0) {
      b.vx = b.vx * 0.5 + nx * (v + 5); b.vy = b.vy * 0.5 + ny * (v + 5);
      Object.assign(b, { stun: 0.85, safe: 2, drift: 0, gas: 0, hook: 0, tug: 0 });
      o.vx -= nx * v * 0.7; o.vy -= ny * v * 0.7;
      hits.push({ e: 'wham', id: b.id, by: owner!.id, x: p.x, y: p.y });
      return;
    }
    b.vx += nx * v * 0.55; b.vy += ny * v * 0.55; o.vx -= nx * v * 0.55; o.vy -= ny * v * 0.55;
    if (v > 4) hits.push({ e: 'bump', id: b.id, by: o.by, x: p.x, y: p.y });
  }
}

/** Posts, magnets and the rail, for a truck. */
function solids(c: T.Track, w: World, b: Truck, rules: Rules, dt: number, hits: Hit[]) {
  const here = T.height(c, b.s);
  for (const q of c.posts) {
    if (b.ghost || b.z > here + 1.5 || (q.x - b.x) ** 2 + (q.y - b.y) ** 2 > 16) continue;
    for (const p of ends(b)) {
      const dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy) || 1e-6, deep = R + q.r - d;
      if (deep <= 0) continue;
      const nx = dx / d, ny = dy / d, v = -(b.vx * nx + b.vy * ny);
      b.x += nx * deep; b.y += ny * deep;
      if (v > 0) { b.vx += nx * v * 1.25; b.vy += ny * v * 1.25; }
      if (v > 5) { hits.push({ e: 'post', id: b.id, x: q.x, y: q.y }); b.drift = 0; b.gas = 0; }
    }
  }
  for (const m of c.magnets) {
    if (Math.abs(T.gap(c, m.s, b.s)) > 4 || b.ghost || b.safe > 0) continue;
    const q = T.spot(c, m.s, T.magnetAt(m, w.t));
    if (Math.hypot(b.x - q.x, b.y - q.y) > T.MAGNET + R + 0.3) continue;
    const d = Math.hypot(b.x - q.x, b.y - q.y) || 1, nx = (b.x - q.x) / d, ny = (b.y - q.y) / d;
    Object.assign(b, { stun: 0.6, safe: 1.6, vx: b.vx * 0.4 + nx * 8, vy: b.vy * 0.4 + ny * 8, drift: 0, gas: 0, hook: 0, tug: 0 });
    hits.push({ e: 'magnet', id: b.id, x: q.x, y: q.y });
    if (w.wreck.by === b.id) unhook(c, w, rules, hits);
  }
  const edge = c.half + T.SHOULDER - R - 0.1;
  if (Math.abs(b.off) > edge) {
    const { tx, ty } = T.along(c, b.s), side = Math.sign(b.off), v = (b.vx * ty - b.vy * tx) * side;
    Object.assign(b, T.spot(c, b.s, side * edge)); b.off = side * edge;
    if (v > 0) { b.vx -= ty * side * v * 1.15; b.vy += tx * side * v * 1.15; if (v > 5) { b.vx *= 0.8; b.vy *= 0.8; hits.push({ e: 'scrape', id: b.id, x: b.x, y: b.y }); } }
    // The rail turns a nose along it, whichever way it was going.
    const along = T.heading(c, b.s), to = Math.cos(b.a - along) >= 0 ? along : along + Math.PI;
    b.a = angle(b.a + clamp(angle(to - b.a), -2.2 * dt, 2.2 * dt));
  }
}
function wreckSolids(c: T.Track, w: World, rules: Rules, hits: Hit[]) {
  const o = w.wreck;
  if (o.z < T.height(c, o.s) + 1.5) for (const q of c.posts) {
    const dx = o.x - q.x, dy = o.y - q.y, d = Math.hypot(dx, dy) || 1e-6, deep = WR + q.r - d;
    if (deep <= 0) continue;
    const nx = dx / d, ny = dy / d, v = -(o.vx * nx + o.vy * ny);
    o.x += nx * deep; o.y += ny * deep;
    if (v > 0) { o.vx += nx * v * 1.4; o.vy += ny * v * 1.4; }
    // Catching a post squarely snaps the rope.
    if (v > 9 && o.by) { hits.push({ e: 'post', id: o.by, x: q.x, y: q.y }); unhook(c, w, rules, hits); }
  }
  for (const m of c.magnets) {
    if (!o.by || Math.abs(T.gap(c, m.s, o.s)) > 4) continue;
    const q = T.spot(c, m.s, T.magnetAt(m, w.t));
    if (Math.hypot(o.x - q.x, o.y - q.y) > T.MAGNET + WR) continue;
    hits.push({ e: 'magnet', id: o.by, x: q.x, y: q.y }); unhook(c, w, rules, hits);
    o.vx *= 0.3; o.vy *= 0.3;
  }
  const edge = c.half + T.SHOULDER - WR;
  if (Math.abs(o.off) > edge) {
    const { tx, ty } = T.along(c, o.s), side = Math.sign(o.off), v = (o.vx * ty - o.vy * tx) * side;
    Object.assign(o, T.spot(c, o.s, side * edge)); o.off = side * edge;
    if (v > 0) { o.vx -= ty * side * v * 1.3; o.vy += tx * side * v * 1.3; if (v > 6) hits.push({ e: 'scrape', id: o.by, x: o.x, y: o.y }); }
  }
}

function fire(c: T.Track, w: World, b: Truck, k: Control, rules: Rules, dt: number, hits: Hit[]) {
  const o = w.wreck;
  b.cool = Math.max(0, b.cool - dt);
  if (k.f && !b.held && o.by !== b.id && !b.hook && !b.tug && !b.cool && b.stun <= 0) { b.hook = FLIGHT; hits.push({ e: 'fire', id: b.id, x: b.x, y: b.y }); }
  b.held = k.f;
  const lost = (e: 'miss' | 'snap') => { b.tug = 0; b.cool = MISSED; hits.push({ e, id: b.id, x: o.x, y: o.y }); };
  if (b.tug) {
    // The line has to hold. Outrunning it, or swinging the wreck out of line, snaps it.
    if (o.by === b.id) b.tug = 0;
    else if (reach(b, o, STRETCH) !== 'yes') lost('snap');
    else { b.tug = o.by ? Math.max(0, b.tug - dt) : 0; if (!b.tug) take(c, b, w, rules, hits); }
    return;
  }
  if (!b.hook) return;
  b.hook = Math.max(0, b.hook - dt);
  if (b.hook || o.by === b.id) return;
  // In flight it gets a little more room than is shown, so what looked like a hit is one.
  if (reach(b, o, 1.12) !== 'yes' || o.z > T.height(c, o.s) + 4) return lost('miss');
  if (!o.by) return take(c, b, w, rules, hits);
  b.tug = TUG;
  hits.push({ e: 'line', id: b.id, by: o.by, x: o.x, y: o.y });
}
/** How long a thief is safe. A bigger pack has to wait longer, or nobody would get anywhere. */
export const gripFor = (grip: number, trucks: number) => grip * (1 + 0.1 * Math.max(0, Math.min(8, trucks) - 3));
function take(c: T.Track, b: Truck, w: World, rules: Rules, hits: Hit[]) {
  const o = w.wreck, from = w.trucks.find(q => q.id === o.by);
  if (from) { from.tow = kept(c, from.tow, rules.keep); from.cool = ROBBED; from.hook = from.tug = 0; b.burn = Math.max(b.burn, GETAWAY); }
  // Anyone else's line comes off.
  for (const q of w.trucks) if (q !== b && q.tug) { q.tug = 0; q.cool = Math.max(q.cool, MISSED); hits.push({ e: 'snap', id: q.id, x: o.x, y: o.y }); }
  b.hook = b.tug = 0;
  o.by = b.id; o.grip = from ? gripFor(rules.grip, w.trucks.filter(q => q.on).length) : Math.min(1.5, rules.grip); o.loose = 0;
  o.rope = Math.max(ROPE, Math.hypot(o.x - b.x + Math.cos(b.a) * HITCH, o.y - b.y + Math.sin(b.a) * HITCH));
  hits.push({ e: from ? 'steal' : 'hook', id: b.id, by: from?.id, x: o.x, y: o.y });
}
/** Whoever has the wreck gets a lap once they have hauled it that far, wherever they picked it up. */
function score(c: T.Track, w: World, b: Truck, rules: Rules, hits: Hit[]) {
  const s = T.locate(c, b.x, b.y, b.s);
  if (w.wreck.by === b.id) {
    const { tx, ty } = T.along(c, s.s), went = (b.vx * tx + b.vy * ty) / 60;
    b.hauled += Math.max(0, went);
    b.tow = Math.max(kept(c, b.tow, rules.keep), b.tow + went);
    if (b.tow >= c.length) { b.tow -= c.length; b.laps++; hits.push({ e: 'lap', id: b.id, x: b.x, y: b.y }); }
  }
  b.s = s.s; b.off = s.off;
}

/** Where to set down a wreck nobody has picked up, so that nobody has much further to go for it than anyone else. */
export function dropSpot(c: T.Track, trucks: readonly Truck[]) {
  const on = trucks.filter(b => b.on);
  let best = 0, least = Infinity;
  for (let i = 0; i < 48; i++) {
    const s = (i / 48) * c.length;
    if (c.magnets.some(m => Math.abs(T.gap(c, m.s, s)) < 12) || c.posts.some(p => Math.abs(T.gap(c, p.s, s)) < 6)) continue;
    const far = on.map(b => T.wrap(c, s - b.s)), cost = Math.max(...far) + (Math.min(...far) < 45 ? 1000 : 0);
    if (cost < least) { least = cost; best = s; }
  }
  return best;
}
export function airlift(c: T.Track, w: World) {
  put(c, w.wreck, dropSpot(c, w.trucks), 0);
  Object.assign(w.wreck, { by: 0, grip: 0, loose: 0, rope: ROPE });
  w.wreck.z += 14;
}
