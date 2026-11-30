// How chickens run. The server runs this for everyone, and each browser runs it ahead of the server to hide lag,
// so it depends on nothing but what it is given.
import * as C from './course.ts';

export type Control = { dx: number; dy: number; f: boolean };
export const IDLE: Control = { dx: 0, dy: 0, f: false };
/** run: racing. in: finished. out: not in this lap. */
export type Life = 'run' | 'in' | 'out';
export type Bird = {
  id: number; x: number; y: number; z: number; vx: number; vy: number; vz: number;
  life: Life; ghost: boolean; // ghosts touch nobody
  held: boolean; glide: number; stun: number; safe: number; peckSafe: number;
  best: number; stuck: number; // furthest down so far, and seconds since it last moved on
};
export type Bump = 'flap' | 'land' | 'ramp' | 'trip' | 'bale' | 'thud' | 'peck' | 'squash' | 'bump' | 'finish' | 'rescue';
export type Hit = { e: Bump; id: number; by?: number; x: number; y: number };
/** `pass`: builders run through their own work on the lap it was made for. */
export type Rules = { lap: number; pass: boolean; bump: boolean; catchUp: boolean };

export const STEEP = 6, SLOW = 8; // top speed on the flat, and what the steepest slope adds
export const R = C.RADIUS, GRAVITY = 15, FLAP = 5.4, GLIDE = 0.6, RAMP = 8.4;
/** Above this you clear a hedge, which takes a ramp. */
export const CLEAR = 1.5;
export const RESCUE = 3.5;

export const newBird = (id: number, x: number, y: number): Bird =>
  ({ id, x, y, z: 0, vx: 0, vy: 0, vz: 0, life: 'run', ghost: false, held: false, glide: 0, stun: 0, safe: 0, peckSafe: 0, best: y, stuck: 0 });

const toward = (v: number, to: number, by: number) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));

export function step(c: C.Course, birds: Bird[], control: (id: number) => Control, t: number, dt: number, rules: Rules): Hit[] {
  const hits: Hit[] = [], running = birds.filter(b => b.life === 'run');
  const lead = Math.min(c.length, Math.max(0, ...birds.filter(b => b.life !== 'out' && !b.ghost).map(b => b.y)));
  const spots = running.map(b => ({ id: b.id, x: b.x, y: b.y, ghost: b.ghost })); // so the order of birds doesn't matter
  for (const b of birds) if (b.life === 'in') coast(c, b, dt);
  for (const b of running) move(c, b, control(b.id), spots, lead, t, dt, rules, hits);
  if (rules.bump) for (let i = 0; i < running.length; i++) for (let j = i + 1; j < running.length; j++) meet(running[i], running[j], hits);
  for (const b of running) {
    if (solids(c, b, rules)) hits.push({ e: 'thud', id: b.id, x: b.x, y: b.y });
    if (b.y >= c.length) { b.life = 'in'; b.y = Math.max(b.y, c.length); hits.push({ e: 'finish', id: b.id, x: b.x, y: b.y }); }
  }
  return hits;
}

function coast(c: C.Course, b: Bird, dt: number) {
  b.vx = toward(b.vx, 0, 12 * dt); b.vy = toward(b.vy, 0, 8 * dt);
  b.x += b.vx * dt; b.y = Math.min(c.length + C.RUNOUT - 1, b.y + b.vy * dt);
  b.vz -= GRAVITY * dt; b.z = Math.max(0, b.z + b.vz * dt);
  if (!b.z) b.vz = 0;
}

function move(c: C.Course, b: Bird, held: Control, spots: { id: number; x: number; y: number; ghost: boolean }[], lead: number, t: number, dt: number, rules: Rules, hits: Hit[]) {
  const k = b.stun > 0 ? IDLE : held, f = held.f;
  const hit = (e: Bump) => hits.push({ e, id: b.id, x: b.x, y: b.y });
  b.stun = Math.max(0, b.stun - dt); b.safe = Math.max(0, b.safe - dt); b.peckSafe = Math.max(0, b.peckSafe - dt);
  const air = b.z > 0;
  let mud = false, ice = false, ramp = false, log = false, gx = 0, gy = 0;
  for (const s of c.strokes) {
    if (s.kind === 'hedge' || b.y < s.box.y0 || b.y > s.box.y1 || b.x < s.box.x0 || b.x > s.box.x1) continue;
    const n = C.nearest(s.pts, b.x, b.y);
    if (n.d > C.WIDTH[s.kind] + (s.kind === 'log' ? 0.2 : 0)) continue;
    if (s.kind === 'gale') { gx = n.ux; gy = n.uy; } // the newest wins, so gales never add up
    else if (s.kind === 'ramp') ramp = true;
    else if (passes(b, s, rules)) continue;
    else if (s.kind === 'mud') mud = true;
    else if (s.kind === 'ice') ice = true;
    else log = true;
  }
  mud &&= !air; ice &&= !air && !mud;

  // Downhill speed finds its own level: the slope, what is underfoot, and who is ahead.
  const tuck = k.dy < 0, brake = k.dy > 0;
  const drafting = !b.ghost && spots.some(o => o.id !== b.id && !o.ghost && o.y - b.y > 1 && o.y - b.y < 7 && Math.abs(o.x - b.x) < 1);
  let v = (SLOW + STEEP * c.grade(b.y)) * (tuck ? 1.13 : 1) * (drafting ? 1.08 : 1) * (rules.catchUp ? 1 + 0.07 * Math.min(1, Math.max(0, lead - b.y) / 40) : 1);
  if (mud) v *= 0.45; else if (ice) v *= 1.06; else if (air) v *= 0.96;
  if (b.stun > 0) v *= 0.45;
  if (brake) v = air ? v * 0.6 : -2.4;
  v += gy * 6;
  if (!brake) v = Math.max(v, 2); // whatever is stacked up here, a chicken still gets down the hill
  b.vy = toward(b.vy, v, (v > b.vy ? (ice ? 6 : air ? 6 : 11) : mud ? 24 : ice ? 2.5 : air ? 2 : brake ? 18 : 7) * dt);
  const side = k.dx * (tuck ? 5 : mud ? 5.6 : 7.8);
  b.vx = toward(b.vx, side + gx * 5, (ice ? 9 : air ? 18 : b.stun > 0 ? 14 : 46) * dt);

  if (f && !b.held && !air && b.stun <= 0) { b.vz = FLAP; b.z = 1e-3; b.glide = GLIDE; hit('flap'); }
  b.held = f;
  if (ramp && b.z <= 0.05 && b.vy > 3) { b.vz = RAMP; b.z = 1e-3; b.glide = GLIDE; hit('ramp'); }
  if (b.z > 0) {
    const gliding = f && b.vz < 0 && b.glide > 0;
    if (gliding) { b.glide -= dt; b.vz = Math.max(b.vz, -2); }
    b.vz -= (gliding ? 4 : GRAVITY) * dt;
    b.z += b.vz * dt;
    if (b.z <= 0) { b.z = 0; b.vz = 0; hit('land'); }
  }
  b.x += b.vx * dt; b.y = Math.max(C.START - 6, b.y + b.vy * dt);

  if (b.safe <= 0 && b.z < 0.45 && log) { Object.assign(b, { stun: 0.55, safe: 1.3, vy: b.vy * 0.35 }); hit('trip'); }
  if (b.safe <= 0 && b.z < 1.1) for (const s of c.bales) {
    const x = C.baleX(s, t);
    if (Math.hypot(b.x - x, b.y - s.y) > s.r + R) continue;
    Object.assign(b, { stun: 0.6, safe: 1.5, vy: b.vy * 0.3, vx: b.x < x ? -7 : 7 }); hit('bale');
    break;
  }
  if (b.y > b.best + 0.5) { b.best = b.y; b.stuck = 0; } else b.stuck += dt;
}
const passes = (b: Bird, s: C.Stroke, rules: Rules) => rules.pass && s.by === b.id && s.lap === rules.lap;

/** Pushes a bird out of anything solid. True if it ran into something hard. */
function solids(c: C.Course, b: Bird, rules: Rules): boolean {
  let hard = false;
  const out = (px: number, py: number, d: number, gap: number) => {
    const nx = d > 1e-6 ? (b.x - px) / d : 0, ny = d > 1e-6 ? (b.y - py) / d : -1, vn = b.vx * nx + b.vy * ny;
    b.x += nx * (gap - d); b.y += ny * (gap - d);
    if (vn < 0) { b.vx -= vn * nx; b.vy -= vn * ny; hard ||= vn < -5; }
  };
  if (b.z < CLEAR) for (let pass = 0; pass < 2; pass++) {
    for (const s of c.strokes) {
      if (s.kind !== 'hedge' || b.y < s.box.y0 || b.y > s.box.y1 || b.x < s.box.x0 || b.x > s.box.x1 || passes(b, s, rules)) continue;
      const n = C.nearest(s.pts, b.x, b.y), gap = C.WIDTH.hedge + R;
      if (n.d < gap) out(n.x, n.y, n.d, gap);
    }
    for (const s of c.rocks) {
      if (Math.abs(b.y - s.y) > s.r + R) continue;
      const d = Math.hypot(b.x - s.x, b.y - s.y);
      if (d < s.r + R) out(s.x, s.y, d, s.r + R);
    }
  }
  const m = c.middle(b.y), h = c.half(b.y) - R;
  if (Math.abs(b.x - m) > h) { const s = Math.sign(b.x - m); hard ||= b.vx * s > 7; b.x = m + s * h; if (b.vx * s > 0) b.vx = 0; }
  return hard;
}

/** Two chickens touching: land on one to squash it, run up behind one to peck it, or just barge. */
function meet(a: Bird, b: Bird, hits: Hit[]) {
  if (a.ghost || b.ghost) return;
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-6, dz = b.z - a.z;
  if (d >= R * 2 || Math.abs(dz) > 0.8) return;
  const top = dz > 0 ? b : a, low = dz > 0 ? a : b, at = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  if (Math.abs(dz) > 0.3 && top.vz < low.vz && low.peckSafe <= 0) {
    Object.assign(top, { vz: 5.8, glide: GLIDE });
    Object.assign(low, { stun: 0.5, peckSafe: 2, vy: low.vy * 0.5, vz: Math.min(0, low.vz) });
    hits.push({ e: 'squash', id: low.id, by: top.id, ...at });
    return;
  }
  if (Math.abs(dz) > 0.6) return;
  const nx = dx / d, ny = dy / d, over = R * 2 - d, closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  a.x -= nx * over / 2; a.y -= ny * over / 2; b.x += nx * over / 2; b.y += ny * over / 2;
  if (closing <= 0) return;
  const back = ny > 0 ? a : b, front = ny > 0 ? b : a;
  if (Math.abs(ny) > 0.7 && closing > 0.4 && front.peckSafe <= 0) {
    // The pecked one stumbles aside, leaving the way open.
    const way = Math.abs(front.x - back.x) > 0.05 ? Math.sign(front.x - back.x) : front.id % 2 ? 1 : -1;
    Object.assign(front, { stun: 0.45, peckSafe: 2.2, vy: front.vy * 0.75, vx: way * 6 });
    back.vy += 0.8;
    hits.push({ e: 'peck', id: front.id, by: back.id, ...at });
    return;
  }
  const push = closing * 0.7 + (Math.abs(nx) > 0.7 ? 1.4 : 0);
  a.vx -= nx * push; a.vy -= ny * push * 0.6; b.vx += nx * push; b.vy += ny * push * 0.6;
  if (closing > 2) hits.push({ e: 'bump', id: b.id, by: a.id, ...at });
}

/** Moves a stuck bird onto an open bit of hill, a little further down so it can't happen forever. */
export function rescue(r: C.Route, b: Bird): boolean {
  if (b.life !== 'run' || b.stuck < RESCUE) return false;
  const y = Math.max(b.best, b.y) + 1, x = C.openAt(r, b.x, y);
  if (x === null) return false;
  Object.assign(b, { x, y, z: 0, vx: 0, vy: 3, vz: 0, best: y, stuck: 0, stun: 0, safe: 1.2, peckSafe: 1.5 });
  return true;
}
