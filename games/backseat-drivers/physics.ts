// How cars drive. The server runs this for everyone, and a driver's browser runs it ahead of the server to hide lag,
// so it must cope with a road, and rivals, that are mostly missing.
import { locate, wrap, type Road } from './track.ts';

/** dx steers, dy is gas (-1) or brake (1), f is the drift key. */
export type Control = { dx: number; dy: number; f: boolean };
export const IDLE: Control = { dx: 0, dy: 0, f: false };
export type Car = {
  id: number; x: number; y: number; z: number; vz: number;
  /** Which way it is going, 0 north and growing clockwise; how fast; and where the wheel is. */
  m: number; v: number; st: number;
  kx: number; ky: number; // being shoved
  slip: number; stun: number; safe: number; ghost: number; boost: number; anchor: number;
  drift: number; charge: number; nitro: number; draft: boolean;
  /** Extra top speed for whoever is behind. */
  wind: number;
};
export type HazardKind = 'oil' | 'cow' | 'mud' | 'cones' | 'bales';
export type Hazard = { id: number; kind: HazardKind; x: number; y: number };
export type Bump = 'drift' | 'turbo' | 'oil' | 'cow' | 'mud' | 'cones' | 'bales' | 'pad' | 'wall' | 'bump' | 'land' | 'yank';
export type Hit = { e: Bump; id: number; x: number; y: number; by?: number; n?: number };

export const TOP = 25, FAST = 33, R = 1.15, GRAVITY = 13;
export const SIZE: Record<HazardKind, number> = { oil: 1.7, cow: 1, mud: 2, cones: 1.1, bales: 3 };
/** The fastest a car can take a bend this sharp (1 over its radius) without drifting. */
export const cornering = (k: number) => 1.8 / (Math.abs(k) + 0.038);
/** Seconds of drifting for a little turbo, and for a big one. */
export const TURBO = [0.6, 1.3] as const;
/** Bottles of nitro it holds, and how much drifting and drafting put in each second. */
export const BOTTLES = 2, FROM_DRIFT = 0.3, FROM_DRAFT = 0.12;
export const DRAFT_MIN = 2.5, DRAFT_MAX = 15;

export const newCar = (id: number, x = 0, y = 0, m = 0, z = 0): Car =>
  ({ id, x, y, z, vz: 0, m, v: 0, st: 0, kx: 0, ky: 0, slip: 0, stun: 0, safe: 0, ghost: 0, boost: 0, anchor: 0, drift: 0, charge: 0, nitro: 1, draft: false, wind: 0 });

const toward = (v: number, to: number, by: number) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** One tick for these cars. Cars with no control given are carried along as they were going. */
export function step(r: Road, cars: Car[], control: (id: number) => Control | null, hazards: readonly Hazard[], dt: number): Hit[] {
  const hits: Hit[] = [], was = cars.map(c => ({ id: c.id, x: c.x, y: c.y, v: c.v, ghost: c.ghost, anchor: c.anchor }));
  for (const c of cars) { const k = control(c.id); if (k) drive(r, c, k, was, hazards, dt, hits); else { c.x += Math.sin(c.m) * c.v * dt; c.y += Math.cos(c.m) * c.v * dt; } }
  for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) meet(cars[i], cars[j], hits);
  for (const c of cars) if (control(c.id)) fence(r, c, hazards, hits);
  return hits;
}

function drive(r: Road, c: Car, held: Control, others: readonly Pick<Car, 'id' | 'x' | 'y' | 'v' | 'ghost' | 'anchor'>[], hazards: readonly Hazard[], dt: number, hits: Hit[]) {
  const k = c.stun > 0 ? IDLE : held, hit = (e: Bump, n?: number) => hits.push({ e, id: c.id, x: c.x, y: c.y, ...(n === undefined ? {} : { n }) });
  for (const t of ['slip', 'stun', 'safe', 'ghost', 'boost'] as const) c[t] = Math.max(0, c[t] - dt);
  const w = locate(r, c.x, c.y), ground = w?.z ?? c.z, air = c.z > ground + 0.12, off = !!w && w.off > 0.4 && !air;
  c.st = toward(c.st, k.dx, (k.dx * c.st < 0 ? 14 : 8) * dt);

  // Drifting. Let go once it has built up and the turbo kicks in; every drift also puts nitro in the bottle.
  if (!c.drift && k.f && Math.abs(k.dx) > 0.3 && c.v > 10 && !air && !off && c.slip <= 0 && c.anchor <= 0) { c.drift = Math.sign(k.dx); c.charge = 0; hit('drift'); }
  if (c.drift) {
    if (!k.f || c.v < 8 || off || c.slip > 0) {
      const n = off || c.slip > 0 ? 0 : c.charge > TURBO[1] ? 2 : c.charge > TURBO[0] ? 1 : 0;
      if (n) { c.boost = Math.max(c.boost, n === 2 ? 1.1 : 0.55); hit('turbo', n); }
      c.drift = 0; c.charge = 0;
    } else if (!air) { c.charge += dt; c.nitro = Math.min(BOTTLES, c.nitro + FROM_DRIFT * dt); }
  }

  c.draft = !c.ghost && c.v > 12 && others.some(o => {
    if (o.id === c.id || o.ghost || o.v < 8) return false;
    const dx = o.x - c.x, dy = o.y - c.y, ahead = dx * Math.sin(c.m) + dy * Math.cos(c.m), side = dx * Math.cos(c.m) - dy * Math.sin(c.m);
    return ahead > DRAFT_MIN && ahead < DRAFT_MAX && Math.abs(side) < 1.9;
  });
  if (c.draft) c.nitro = Math.min(BOTTLES, c.nitro + FROM_DRAFT * dt);

  const mud = !air && hazards.some(h => h.kind === 'mud' && Math.hypot(h.x - c.x, h.y - c.y) < SIZE.mud + 0.4);
  if (mud && c.safe <= 0) { c.safe = 0.8; hit('mud'); }
  let top = (TOP + (c.draft ? 3 : 0)) * (1 + c.wind) * (c.drift ? 0.95 : 1 - 0.1 * Math.abs(c.st)) - (w ? clamp(w.slope * 14, -4, 4) * (w.tx * Math.sin(c.m) + w.ty * Math.cos(c.m)) : 0);
  if (c.boost > 0) top = FAST;
  if (off) top = c.boost > 0 ? 19 : 11;
  if (mud) top = Math.min(top, 10);
  if (c.stun > 0) top = 7;
  if (c.anchor > 0) top = Math.min(top, 11);
  const gas = k.dy < 0 || c.stun > 0 || c.boost > 0, brake = k.dy > 0 && c.boost <= 0;
  if (air) c.v = toward(c.v, top, c.v > top ? 2 * dt : 3 * dt);
  else if (c.anchor > 0 && c.v > top) c.v = Math.max(top, c.v - 34 * dt);
  else if (brake) c.v = Math.max(-6, c.v - (c.v > 0 ? 27 : 9) * dt);
  else if (gas) c.v = c.v > top ? Math.max(top, c.v - (off || mud ? 24 : 8) * dt) : Math.min(top, c.v + (c.boost > 0 ? 24 : clamp((top - c.v) * 1.5 + 1.5, 0, 12)) * dt);
  else c.v = toward(c.v, 0, (off ? 14 : 6) * dt);
  const going = Math.abs(c.v);
  let turn = c.drift ? c.drift * (0.95 + 0.55 * c.st * c.drift) : c.st * Math.min(1, going / 7) * (1.5 - 0.65 * clamp((going - 8) / 17, 0, 1)) * (c.v < 0 ? -1 : 1);
  if (c.anchor > 0) { c.anchor -= dt; turn *= 1.75; if (c.anchor <= 0 && Math.abs(c.st) > 0.4) { c.boost = Math.max(c.boost, 0.7); hit('turbo', 1); } }
  if (c.slip > 0) turn *= 0.12; else if (air) turn *= 0.4; else if (off) turn *= 0.8;
  c.m = wrap(c.m + turn * dt);
  c.x += (Math.sin(c.m) * c.v + c.kx) * dt; c.y += (Math.cos(c.m) * c.v + c.ky) * dt;
  const fade = Math.exp(-4.5 * dt); c.kx *= fade; c.ky *= fade;

  // Over a crest at speed the road drops away faster than the car falls.
  const now = locate(r, c.x, c.y)?.z ?? ground, old = c.z;
  const fall = c.vz - GRAVITY * dt, z = old + fall * dt;
  if (z > now) { c.z = z; c.vz = fall; }
  else { if (air && fall < -5) hit('land'); c.z = now; c.vz = air ? 0 : clamp((now - old) / dt, -9, 9); }

  if (c.z > now + 0.7) return;
  for (const p of r.pads) if (Math.hypot(p.x - c.x, p.y - c.y) < 2.2 && c.boost < 0.5) { c.boost = 0.8; hit('pad'); }
  if (c.safe > 0 || c.ghost > 0) return;
  for (const h of hazards) {
    if (h.kind === 'mud' || h.kind === 'bales' || Math.hypot(h.x - c.x, h.y - c.y) > SIZE[h.kind] + (h.kind === 'oil' ? 0.5 : R)) continue;
    c.drift = 0; c.charge = 0; c.safe = 1.6;
    if (h.kind === 'oil') { c.slip = 0.75; c.v *= 0.85; }
    else if (h.kind === 'cow') { const s = Math.sign((c.x - h.x) * Math.cos(c.m) - (c.y - h.y) * Math.sin(c.m)) || 1; c.stun = 0.5; c.v *= 0.35; c.kx = Math.cos(c.m) * s * 7; c.ky = -Math.sin(c.m) * s * 7; }
    else { c.v *= 0.6; c.stun = 0.15; }
    hit(h.kind, h.id);
    break;
  }
}

/** Keeps a car between the hedges, and out of anything solid. */
function fence(r: Road, c: Car, hazards: readonly Hazard[], hits: Hit[]) {
  for (const h of hazards) if (h.kind === 'bales') {
    const dx = c.x - h.x, dy = c.y - h.y, d = Math.hypot(dx, dy) || 1, over = SIZE.bales + R - d;
    if (over <= 0) continue;
    const into = -(Math.sin(c.m) * dx + Math.cos(c.m) * dy) / d * Math.sign(c.v || 1);
    c.x += dx / d * over; c.y += dy / d * over;
    if (into > 0.2 && Math.abs(c.v) > 2) { if (c.v > 6) hits.push({ e: 'bales', id: c.id, x: c.x, y: c.y }); c.v *= 1 - into; c.boost = 0; c.drift = 0; }
  }
  const w = locate(r, c.x, c.y);
  if (!w) return;
  const st = r.strips[w.strip], over = w.off - st.shoulder + R * 0.6;
  // A piece of road that just ends is the edge of what we know, not a wall.
  if (over <= 0 || (w.f === 0 || w.f === 1) && !st.pts[w.f ? w.i + 2 : w.i - 1] && !(st.loop && st.pts.every(Boolean)) && Math.abs(w.side) < w.d * 0.9) return;
  const nx = (c.x - w.cx) / (w.d || 1), ny = (c.y - w.cy) / (w.d || 1);
  c.x -= nx * over; c.y -= ny * over;
  const kn = c.kx * nx + c.ky * ny;
  if (kn > 0) { c.kx -= kn * nx * 1.3; c.ky -= kn * ny * 1.3; }
  const sign = c.v < 0 ? -1 : 1, into = (Math.sin(c.m) * nx + Math.cos(c.m) * ny) * sign;
  if (into <= 0.02) return;
  if (into * Math.abs(c.v) > 7) hits.push({ e: 'wall', id: c.id, x: c.x, y: c.y });
  // Scrapes along it, turned most of the way back towards the road.
  const along = Math.sin(c.m) * -ny + Math.cos(c.m) * nx >= 0 ? 1 : -1, want = Math.atan2(-ny * along - nx * 0.12, nx * along - ny * 0.12);
  if (sign > 0) c.m = wrap(c.m + wrap(want - c.m) * (into > 0.85 ? 0.1 : 0.45));
  c.v *= 1 - Math.min(0.75, into * into * 0.9); c.drift = 0; c.charge = 0;
}

function meet(a: Car, b: Car, hits: Hit[]) {
  if (a.ghost > 0 || b.ghost > 0 || Math.abs(a.z - b.z) > 1.4) return;
  // Cars are longer than they are wide, so each is two circles.
  const ends = (c: Car) => [-0.9, 0.9].map(e => [c.x + Math.sin(c.m) * e, c.y + Math.cos(c.m) * e] as const);
  let dx = 0, dy = 0, d = 9;
  for (const [ax, ay] of ends(a)) for (const [bx, by] of ends(b)) { const n = Math.hypot(bx - ax, by - ay); if (n < d) { d = n; dx = bx - ax; dy = by - ay; } }
  const over = R * 2 - d;
  if (over <= 0) return;
  const nx = dx / (d || 1), ny = dy / (d || 1);
  a.x -= nx * over / 2; a.y -= ny * over / 2; b.x += nx * over / 2; b.y += ny * over / 2;
  const closing = (Math.sin(a.m) * a.v + a.kx - Math.sin(b.m) * b.v - b.kx) * nx + (Math.cos(a.m) * a.v + a.ky - Math.cos(b.m) * b.v - b.ky) * ny;
  if (closing <= 0) return;
  const push = Math.min(7, closing * 0.55 + 0.8), back = (Math.sin(a.m) * nx + Math.cos(a.m) * ny) > 0.7 ? a : (Math.sin(b.m) * nx + Math.cos(b.m) * ny) < -0.7 ? b : null;
  if (back) { // run into the back of someone
    const front = back === a ? b : a;
    back.v -= closing * 0.45; front.v = Math.min(FAST, front.v + closing * 0.3);
    if (front.anchor > 0 && back.safe <= 0) { back.stun = 0.5; back.safe = 1.6; back.v *= 0.5; back.drift = 0; hits.push({ e: 'yank', id: back.id, by: front.id, x: back.x, y: back.y }); }
  }
  a.kx -= nx * push; a.ky -= ny * push; b.kx += nx * push; b.ky += ny * push;
  if (closing > 2) hits.push({ e: 'bump', id: b.id, by: a.id, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
}
