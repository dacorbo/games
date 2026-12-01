// How players and paintballs move. The server and browsers both run this, one 60 Hz tick per control, and it only looks at the world.
import * as G from './rules.ts';
import * as K from './protocol.ts';
import { TICK } from '../../shared/protocol.ts';
import { crosses, groundAt, ladderAt, overlaps, segment, slide, wadeDepth, type World } from './world.ts';

/** x, y, z is the middle of the feet. Plain numbers, so JSON carries it exactly and `{ ...body }` copies it. */
export type Body = { x: number; y: number; z: number; vx: number; vy: number; vz: number; crouch: boolean; ground: boolean; climb: boolean; wade: boolean; /** Whose bases they may go into, or -1 for any. */ side: number };
/** The gun they came in with: ticks until it can fire again, and until its hopper is full. `loose` is how far it may stray for how they stand, `heat` how hot its barrel is, and `warm` the ticks until that starts to cool. */
export type Marker = { gun: G.Gun; ammo: number; cool: number; reload: number; loose: number; heat: number; warm: number };
export const newBody = (x: number, y: number, z: number, side = G.SOLO): Body => ({ x, y, z, vx: 0, vy: 0, vz: 0, crouch: false, ground: false, climb: false, wade: false, side });
export const newMarker = (gun: G.Gun = G.STANDARD): Marker => ({ gun, ammo: G.GUNS[gun].hopper, cool: 0, reload: 0, loose: G.LOOSE.stand, heat: 0, warm: 0 });
/** Whether something is a gun, rather than thrown or placed. */
export const isGun = (i: G.Item): i is G.Gun => i <= G.SNIPER;
export const heightOf = (b: { crouch: boolean }) => (b.crouch ? G.LOW : G.TALL);
export const eyeOf = (b: { y: number; crouch: boolean }) => b.y + (b.crouch ? G.EYE_LOW : G.EYE);
const R = G.HALF;
export const fits = (w: World, x: number, y: number, z: number, h = G.TALL) => !overlaps(w, x - R, y, z - R, x + R, y + h, z + R);

const move = (w: World, b: Body, axis: 0 | 1 | 2, d: number, h: number) => {
  const got = slide(w, axis, d, b.x - R, b.y, b.z - R, b.x + R, b.y + h, b.z + R);
  return axis === 1 || b.side < 0 ? got : kept(w, b, axis, got, h);
};
/** How far of that they get before the other side's base, which is solid to them. */
function kept(w: World, b: Body, axis: 0 | 2, d: number, h: number) {
  for (const q of w.bases) {
    if (q.side === b.side || b.y >= q.y1 || b.y + h <= q.y0) continue;
    const [at, lo, hi, off, l, r] = axis === 0 ? [b.x, q.x0, q.x1, b.z, q.z0, q.z1] : [b.z, q.z0, q.z1, b.x, q.x0, q.x1];
    if (off + R <= l + 1e-6 || off - R >= r - 1e-6) continue;
    if (d > 0) { const gap = lo - at - R; if (gap >= -1e-6 && gap < d) d = Math.max(0, gap); }
    else if (d < 0) { const gap = hi - at + R; if (gap <= 1e-6 && gap > d) d = Math.min(0, gap); }
  }
  return d;
}
/** Slides along x or z, up a step if one is in the way. */
function walk(w: World, b: Body, axis: 0 | 2, d: number, h: number, step: boolean) {
  const got = move(w, b, axis, d, h), key = axis === 0 ? 'x' : 'z', was = b[key];
  b[key] += got;
  if (got === d) return;
  if (step) {
    const x = b.x, y = b.y, z = b.z, up = move(w, b, 1, G.STEP_UP, h);
    b[key] = was; b.y += up;
    const far = move(w, b, axis, d, h);
    if (up > 0.01 && Math.abs(far) > Math.abs(got) + 1e-9) {
      b[key] += far;
      const down = move(w, b, 1, -up, h);
      b.y += down;
      // Only onto something: never over nothing, which is for jumping.
      if (b.y > y + 1e-4 && down > -up - 1e-9) { b.vy = Math.min(0, b.vy); if (far !== d) b[axis === 0 ? 'vx' : 'vz'] = 0; return; }
    }
    b.x = x; b.y = y; b.z = z;
  }
  b[axis === 0 ? 'vx' : 'vz'] = 0;
}

/** Moves a player one tick. Yaw decides where forward is, and nothing depends on other players. */
export function step(w: World, b: Body, k: K.Control): void {
  const crouch = !!(k.b & K.CROUCH);
  if (crouch) b.crouch = true;
  else if (b.crouch && fits(w, b.x, b.y, b.z)) b.crouch = false;
  const h = heightOf(b);
  if (!fits(w, b.x, b.y, b.z, h)) unstick(w, b);

  let { side, fwd } = k;
  const len = Math.sqrt(side * side + fwd * fwd);
  if (len > 1) { side /= len; fwd /= len; }
  const s = Math.sin(k.yaw), c = Math.cos(k.yaw), dx = c * side - s * fwd, dz = -s * side - c * fwd;
  b.wade = wadeDepth(w, b.x, b.y, b.z) > 0.1;
  const speed = (b.crouch ? b.ground ? G.CROUCH : G.TUCK : G.RUN) * (b.wade ? G.WADE : 1), wx = dx * speed, wz = dz * speed;
  if (b.ground || b.climb || len) {
    const a = (b.ground || b.climb ? G.GROUND_ACCEL : G.AIR_ACCEL) * TICK, ex = wx - b.vx, ez = wz - b.vz, e = Math.sqrt(ex * ex + ez * ez);
    if (e <= a) { b.vx = wx; b.vz = wz; } else { b.vx += ex / e * a; b.vz += ez / e * a; }
  }

  const l = ladderAt(w, b.x, b.y, b.z, R), into = l ? -(dx * l.nx + dz * l.nz) : 0, was = b.ground;
  let jumped = false;
  b.climb = false;
  if (l && into > 0.3) { b.climb = true; b.vy = G.CLIMB; }
  else if (l && !was && (into > -0.3 || crouch)) {
    b.climb = true;
    if (k.b & K.JUMP) { b.climb = false; b.vx = l.nx * 4; b.vz = l.nz * 4; b.vy = G.JUMP * 0.6; }
    else b.vy = crouch ? -G.CLIMB : 0;
  } else if (was && k.b & K.JUMP) { b.vy = G.JUMP; jumped = true; }
  if (!b.climb) b.vy = Math.max(-G.FALL, b.vy - G.GRAVITY * TICK);

  const steps = was && !jumped || b.climb;
  walk(w, b, 0, b.vx * TICK, h, steps);
  walk(w, b, 2, b.vz * TICK, h, steps);
  const ex = w.w / 2 - G.EDGE, ez = w.d / 2 - G.EDGE;
  if (Math.abs(b.x) > ex) { b.x = Math.sign(b.x) * ex; b.vx = 0; }
  if (Math.abs(b.z) > ez) { b.z = Math.sign(b.z) * ez; b.vz = 0; }

  const dy = b.vy * TICK, got = move(w, b, 1, dy, h);
  b.y += got;
  b.ground = dy < 0 && got !== dy;
  if (got !== dy) b.vy = 0;
  if (was && !jumped && !b.ground && !b.climb) {
    // Keep to the floor going down stairs.
    const reach = -G.STEP_UP - 0.01, d = move(w, b, 1, reach, h);
    if (d !== reach) { b.y += d; b.vy = 0; b.ground = true; }
  }
  if (b.ground) b.climb = false;
  if (b.y < -30) { b.y = groundAt(w, b.x, b.z); b.vy = 0; }
}

/** Puts a body that is inside something in the nearest clear place, preferring straight up a little. */
export function unstick(w: World, b: Body): void {
  const h = heightOf(b);
  const at = (x: number, y: number, z: number) => {
    if (Math.abs(x) > w.w / 2 - G.EDGE || Math.abs(z) > w.d / 2 - G.EDGE || !fits(w, x, y, z, h)) return false;
    if (b.side >= 0 && w.bases.some(q => q.side !== b.side && x + R > q.x0 && x - R < q.x1 && z + R > q.z0 && z - R < q.z1 && y < q.y1 && y + h > q.y0)) return false;
    b.x = x; b.y = y; b.z = z; b.vy = 0;
    return true;
  };
  for (let r = 0; r <= 4; r += r < 0.5 ? 0.1 : 0.5) for (let up = 0; up <= 1; up += 0.25) for (const [i, j] of r ? WAYS : [[0, 0]]) if (at(b.x + i * r, b.y + up, b.z + j * r)) return;
  for (let y = 0; y < 30; y += 0.5) if (at(b.x, Math.max(b.y, groundAt(w, b.x, b.z)) + y, b.z)) return;
}
const WAYS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/** How far a ball may stray once they have held this for a while. */
export function looseOf(b: Body, gun: G.Gun, zoom: boolean): number {
  const L = G.LOOSE;
  if (!b.ground || b.climb) return L.air;
  const still = Math.hypot(b.vx, b.vz) < G.STILL;
  if (gun === G.SNIPER && still) return zoom ? 0 : L.stand;
  return (still ? b.crouch ? L.low : L.stand : b.crouch ? L.creep : L.run) * (zoom ? G.ZOOM_STEADY : 1);
}
/** How far a ball fired now may stray. */
export const spreadOf = (m: Marker) => m.loose + Math.max(0, m.heat - G.WARM) * G.HEAT_LOOSE;
/** Runs the marker for one tick. True if a ball leaves it now, and then `fire` makes the ball. Call after step(). */
export function trigger(m: Marker, k: K.Control, b: Body): boolean {
  const to = looseOf(b, m.gun, !!(k.b & K.ZOOM) && !m.reload && isGun(K.itemOf(k)));
  m.loose = m.loose - to < 0.0005 ? to : m.loose + (to - m.loose) * G.STEADY;
  if (m.warm > 0) m.warm--;
  else m.heat = Math.max(0, m.heat - G.COOL);
  if (m.cool > 0) m.cool--;
  const item = K.itemOf(k);
  const g = G.GUNS[m.gun];
  if (m.reload > 0 && --m.reload === 0) { m.ammo = g.hopper; m.heat = 0; }
  if (!m.reload && m.ammo < g.hopper && (m.ammo === 0 || k.b & K.RELOAD)) m.reload = g.reload;
  if (!(k.b & K.FIRE) || !isGun(item) || m.cool || m.reload || !m.ammo) return false;
  m.cool = g.fire;
  if (m.gun === G.STANDARD) { m.heat = Math.min(G.HOT, m.heat + 1); m.warm = G.COOL_AFTER; }
  if (--m.ammo === 0) m.reload = g.reload;
  return true;
}

/** `t` is ticks left to fly, and `g` how hard it is pulled down. */
export type Ball = { g: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number };
/** A ball from a player's eye. Where in its spread it goes depends only on who fired it and on which control, so the browser guesses it exactly. */
export function fire(b: Body, m: Marker, k: K.Control, id: number, seq: number): Ball {
  return shot(b.x, eyeOf(b), b.z, k.yaw, k.pitch, id, seq, m.gun, spreadOf(m));
}
/** A ball from anywhere, spread by `id` and `seq`. */
export function shot(x: number, y: number, z: number, yaw0: number, pitch0: number, id: number, seq: number, gun: G.Gun, spread = 0): Ball {
  const { speed, gravity, life } = G.GUNS[gun];
  const n = Math.imul(Math.imul(id + 77, 0x9e3779b1) ^ seq, 0x85ebca6b), m = Math.imul(n ^ n >>> 15, 0xc2b2ae35), r = (m ^ m >>> 13) >>> 0;
  const yaw = yaw0 + ((r & 0xffff) / 0xffff - 0.5) * 2 * spread, pitch = pitch0 + ((r >>> 16) / 0xffff - 0.5) * 2 * spread, c = Math.cos(pitch) * speed;
  return { x, y, z, vx: -Math.sin(yaw) * c, vy: Math.sin(pitch) * speed, vz: -Math.cos(yaw) * c, t: life, g: gravity };
}
export type Target = { id: number; x: number; y: number; z: number; crouch: boolean };
/** `on` is who it hit, or null for the world. `box` as in world.ts Hit. For a player the normal faces back along the flight. */
export type Impact = { x: number; y: number; z: number; nx: number; ny: number; nz: number; on: number | null; box: number };
/** Flies a ball one tick. 'gone' once its time is up or it meets the edge of a base. Pass only targets it may hit, so never whoever fired it. */
export function stepBall(w: World, b: Ball, targets: Iterable<Target> = []): Impact | 'gone' | null {
  const ox = b.x, oy = b.y, oz = b.z;
  b.vy -= b.g * TICK;
  b.x += b.vx * TICK; b.y += b.vy * TICK; b.z += b.vz * TICK;
  const dx = b.x - ox, dy = b.y - oy, dz = b.z - oz, l = Math.sqrt(dx * dx + dy * dy + dz * dz), hit = segment(w, ox, oy, oz, b.x, b.y, b.z);
  const edge = crosses(w, ox, oy, oz, dx, dy, dz), wall = hit ? hit.dist / l : 1, popped = edge < wall || edge === 1 && !hit;
  let best = popped ? edge : wall, on: number | null = null;
  for (const t of targets) {
    const f = meets(ox, oy, oz, dx, dy, dz, t);
    if (f !== null && (f < best || on === null && !hit && !popped && f <= best)) { best = f; on = t.id; }
  }
  if (on !== null) { b.x = ox + dx * best; b.y = oy + dy * best; b.z = oz + dz * best; return { x: b.x, y: b.y, z: b.z, nx: -dx / l, ny: -dy / l, nz: -dz / l, on, box: -1 }; }
  if (popped) { b.x = ox + dx * edge; b.y = oy + dy * edge; b.z = oz + dz * edge; return 'gone'; }
  if (hit) { b.x = hit.x; b.y = hit.y; b.z = hit.z; return { x: hit.x, y: hit.y, z: hit.z, nx: hit.nx, ny: hit.ny, nz: hit.nz, on: null, box: hit.box }; }
  return --b.t <= 0 ? 'gone' : null;
}
/** How far along the way, 0 to 1, it meets a player's box. */
function meets(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, t: Target): number | null {
  const r = R + G.BALL_R, h = heightOf(t);
  let a = 0, e = 1;
  for (const [o, d, lo, hi] of [[ox, dx, t.x - r, t.x + r], [oy, dy, t.y - G.BALL_R, t.y + h + G.BALL_R], [oz, dz, t.z - r, t.z + r]]) {
    if (Math.abs(d) < 1e-12) { if (o < lo || o > hi) return null; continue; }
    const p = (lo - o) / d, q = (hi - o) / d;
    a = Math.max(a, Math.min(p, q)); e = Math.min(e, Math.max(p, q));
    if (a > e) return null;
  }
  return a;
}
