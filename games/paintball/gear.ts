// What a streak of splats earns: grenades and sentries. The server runs these, and browsers draw what it says.
import * as G from './rules.ts';
import type * as K from './protocol.ts';
import * as P from './physics.ts';
import { baseAt, cast, crosses, overlaps, sees, segment, type World } from './world.ts';
import { TICK } from '../../shared/protocol.ts';
import { angle as spin, clamp } from '../../kit/math.ts';

/** `t` is ticks until it goes off. */
export type Nade = { id: number; by: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number };
/** `yaw` is which way it was put down, and `aim` and `pitch` where it points now. */
export type Sentry = { id: number; by: number; x: number; y: number; z: number; yaw: number; aim: number; pitch: number; cool: number; /** Ticks until it goes. */ left: number };

/** A grenade leaving a player's hand, a little above where they look. */
export function toss(b: P.Body, k: K.Control, id: number, by: number): Nade {
  const pitch = Math.min(1.5, k.pitch + 0.15), c = Math.cos(pitch) * G.TOSS;
  return { id, by, x: b.x, y: P.eyeOf(b), z: b.z, vx: b.vx - Math.sin(k.yaw) * c, vy: Math.sin(pitch) * G.TOSS, vz: b.vz - Math.cos(k.yaw) * c, t: G.FUSE };
}
/** Flies and bounces for a tick. True once it goes off. */
export function stepNade(w: World, n: Nade): boolean {
  n.vy -= G.NADE_GRAVITY * TICK;
  const x = n.x + n.vx * TICK, y = n.y + n.vy * TICK, z = n.z + n.vz * TICK, hit = segment(w, n.x, n.y, n.z, x, y, z);
  const edge = crosses(w, n.x, n.y, n.z, x - n.x, y - n.y, z - n.z);
  // Off the edge of a base it just drops.
  if (edge <= 1 && (!hit || edge * Math.hypot(x - n.x, y - n.y, z - n.z) < hit.dist)) { n.vx *= -0.3; n.vz *= -0.3; n.vy = Math.min(n.vy, 0); }
  else if (!hit) { n.x = x; n.y = y; n.z = z; }
  else {
    // Just off what it hit, so that it starts the next tick outside.
    n.x = hit.x + hit.nx * 0.02; n.y = hit.y + hit.ny * 0.02; n.z = hit.z + hit.nz * 0.02;
    const into = n.vx * hit.nx + n.vy * hit.ny + n.vz * hit.nz, keep = hit.ny > 0.5 ? 0.75 : 0.9;
    n.vx = (n.vx - 1.4 * into * hit.nx) * keep; n.vy = (n.vy - 1.4 * into * hit.ny) * keep; n.vz = (n.vz - 1.4 * into * hit.nz) * keep;
  }
  return --n.t <= 0;
}
/** Whether a blast reaches someone: near enough, and not behind something. */
export function blasts(w: World, n: { x: number; y: number; z: number }, p: P.Target): boolean {
  const h = P.heightOf(p), y = clamp(n.y, p.y, p.y + h), d = Math.hypot(p.x - n.x, y - n.y, p.z - n.z);
  return d < G.BLAST && [0.3, 0.9].some(k => sees(w, n.x, n.y + 0.1, n.z, p.x, p.y + h * k, p.z));
}
/** Where a blast leaves paint. */
export function* sprayed(w: World, n: { x: number; y: number; z: number }) {
  for (let i = 0; i < 14; i++) {
    const up = 1 - (i + 0.5) / 7, r = Math.sqrt(1 - up * up), a = i * 2.4, hit = cast(w, n.x, n.y + 0.1, n.z, Math.cos(a) * r, up, Math.sin(a) * r, G.BLAST);
    if (hit) yield hit;
  }
}

const HALF = 0.35;
export const SENTRY_EYE = 0.85;
/** Where a sentry put down now would stand, or null if there is no room or floor for it. */
export function placeFor(w: World, b: P.Body, yaw: number): { x: number; y: number; z: number } | null {
  if (!b.ground) return null;
  const x = b.x - Math.sin(yaw) * 1.2, z = b.z - Math.cos(yaw) * 1.2, eye = P.eyeOf(b);
  if (Math.abs(x) > w.w / 2 - G.EDGE || Math.abs(z) > w.d / 2 - G.EDGE || !sees(w, b.x, eye, b.z, x, eye, z)) return null;
  const floor = cast(w, x, eye, z, 0, -1, 0, eye - b.y + 1);
  if (baseAt(w, x, b.y, z) || baseAt(w, b.x, b.y, b.z)) return null;
  if (!floor || Math.abs(floor.y - b.y) > 0.8) return null;
  const y = floor.y + 0.02;
  // Its feet may overhang a small step, but not be inside one.
  return overlaps(w, x - HALF, y + 0.2, z - HALF, x + HALF, y + 1.1, z + HALF) ? null : { x, y: floor.y, z };
}
/** What keeps a sentry from being put down there: one of that side's own, given as `mine`, or a base of the other side. Height doesn't count. */
export function crowded(w: World, side: number, x: number, z: number, mine: Iterable<{ x: number; z: number }>): 'sentry' | 'base' | null {
  for (const s of mine) if (Math.hypot(s.x - x, s.z - z) < G.SENTRY_GAP) return 'sentry';
  return w.bases.some(q => q.side !== side && Math.hypot(Math.max(q.x0 - x, 0, x - q.x1), Math.max(q.z0 - z, 0, z - q.z1)) < G.SENTRY_BASE) ? 'base' : null;
}
/** Turns a sentry to the nearest of these it can see in its arc. True if it fires now. */
export function stepSentry(w: World, s: Sentry, foes: Iterable<P.Body>): boolean {
  if (s.cool > 0) s.cool--;
  const y = s.y + SENTRY_EYE, sy = Math.sin(s.yaw), cy = Math.cos(s.yaw);
  let best: P.Body | null = null, near = G.SENTRY_RANGE;
  for (const f of foes) {
    const dx = f.x - s.x, dz = f.z - s.z, d = Math.hypot(dx, f.y + 0.9 - y, dz), flat = Math.hypot(dx, dz);
    if (d >= near || -dx * sy - dz * cy < Math.cos(G.SENTRY_ARC) * flat || Math.abs(Math.atan2(f.y + 0.9 - y, flat)) > 0.6) continue;
    if (sees(w, s.x, y, s.z, f.x, f.y + P.heightOf(f) * 0.6, f.z)) { near = d; best = f; }
  }
  let yaw = s.yaw, pitch = 0;
  if (best) {
    // Leads them, and allows for the drop and for being tested against where they were.
    const t = near / G.BALL_SPEED, lead = t - 0.1, dx = best.x + best.vx * lead - s.x, dz = best.z + best.vz * lead - s.z;
    yaw = Math.atan2(-dx, -dz);
    pitch = Math.atan2(best.y + P.heightOf(best) * 0.6 - y + G.BALL_GRAVITY * t * t / 2, Math.hypot(dx, dz));
  }
  // It never points outside its arc.
  yaw = s.yaw + clamp(spin(yaw - s.yaw), -G.SENTRY_ARC, G.SENTRY_ARC);
  const by = spin(yaw - s.aim), tilt = pitch - s.pitch, max = G.SENTRY_TURN * TICK;
  s.aim = spin(s.aim + clamp(by, -max, max)); s.pitch += clamp(tilt, -max, max);
  if (!best || s.cool || Math.abs(by) > 0.05 || Math.abs(tilt) > 0.05) return false;
  s.cool = G.SENTRY_FIRE;
  return true;
}
