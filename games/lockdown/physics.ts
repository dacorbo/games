// How inmates move and swing. Browsers run this ahead of the server, so it must come out the same on both: no luck, no clock, and nothing
// that isn't in a Body, a Control or the prison.
import { H, TOP, W, blocks, type Box, type Spot } from './level.ts';

export type { Spot };
/**
 * `look` and `pitch` are where the camera looks (null faces the way they walk). `slot` is the hotbar slot in hand, 0 to 8.
 * `deal` is a trade or an inventory move asked for this tick, or 0: see `readDeal` in items.ts.
 */
/** `alt` is the other button: right click, which puts on armor. */
export type Control = { dx: number; dy: number; hit: boolean; alt: boolean; jump: boolean; look: number | null; pitch: number; slot: number; deal: number };
/**
 * `face` is the way they look, as an angle from +y toward +x. `swing` counts down through a swing and `rest` until the next can start.
 * `kx` and `ky` are a knock, fading. `dead` is waiting to wake up in the hall. `armed` has the sword in hand.
 * `level` is their best keycard, which says which doors they walk through. `z` is how high a jump has them, and `vz` how fast they go up.
 */
export type Body = Spot & { id: number; face: number; swing: number; rest: number; kx: number; ky: number; dead: boolean; armed: boolean; level: number; z: number; vz: number };
export type Hit = { e: 'swing' | 'strike'; id: number; x: number; y: number };

export const RADIUS = 0.4, SPEED = 5.2;
/** A jump clears beds, couches and tables, but nothing taller. */
export const JUMP = 6.3, GRAVITY = 20;
/** A swing lasts SWING seconds and lands STRIKE into it. */
export const SWING = 0.3, STRIKE = 0.12;
export const restOf = (b: Body) => (b.armed ? 0.5 : 0.36);
export const IDLE: Control = { dx: 0, dy: 0, hit: false, alt: false, jump: false, look: null, pitch: 0, slot: 0, deal: 0 };
export const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);

/** Pushes a round thing of radius r out of every box and back inside the prison. */
export function push(p: Spot, r: number, boxes: readonly Box[]) {
  for (const q of boxes) {
    const cx = Math.max(q.x0, Math.min(p.x, q.x1)), cy = Math.max(q.y0, Math.min(p.y, q.y1)), dx = p.x - cx, dy = p.y - cy, d2 = dx * dx + dy * dy;
    if (d2 >= r * r) continue;
    if (d2 > 1e-9) { const d = Math.sqrt(d2); p.x = cx + dx / d * r; p.y = cy + dy / d * r; continue; }
    // The middle is inside: out the nearest side.
    const l = p.x - q.x0, rt = q.x1 - p.x, t = p.y - q.y0, bt = q.y1 - p.y, m = Math.min(l, rt, t, bt);
    if (m === l) p.x = q.x0 - r; else if (m === rt) p.x = q.x1 + r; else if (m === t) p.y = q.y0 - r; else p.y = q.y1 + r;
  }
  p.x = Math.max(r, Math.min(W - r, p.x)); p.y = Math.max(TOP + r, Math.min(H - r, p.y));
}

/** One tick of every inmate. Moves them in place, and says who started a swing and whose landed. */
export function step(bodies: readonly Body[], control: (id: number) => Control, dt: number): Hit[] {
  const hits: Hit[] = [];
  for (const b of bodies) {
    if (b.dead) continue;
    const k = control(b.id), n = Math.hypot(k.dx, k.dy);
    if (b.swing > 0) {
      const was = b.swing;
      b.swing = Math.max(0, b.swing - dt);
      if (was > SWING - STRIKE && b.swing <= SWING - STRIKE) hits.push({ e: 'strike', id: b.id, x: b.x, y: b.y });
    }
    b.rest = Math.max(0, b.rest - dt);
    if (k.hit && b.rest === 0) { b.swing = SWING; b.rest = restOf(b); hits.push({ e: 'swing', id: b.id, x: b.x, y: b.y }); }
    if (k.look !== null) b.face = k.look; else if (n > 0.1) b.face = Math.atan2(k.dx, k.dy);
    if (k.jump && b.z === 0) b.vz = JUMP;
    if (b.z > 0 || b.vz > 0) { b.vz -= GRAVITY * dt; b.z += b.vz * dt; if (b.z <= 0) { b.z = 0; b.vz = 0; } }
    const go = n > 0 ? SPEED * (b.swing > 0 ? 0.7 : 1) / Math.max(1, n) : 0;
    b.x += (k.dx * go + b.kx) * dt; b.y += (k.dy * go + b.ky) * dt;
    const fade = Math.max(0, 1 - 9 * dt);
    b.kx *= fade; b.ky *= fade;
    if (Math.abs(b.kx) < 0.01) b.kx = 0;
    if (Math.abs(b.ky) < 0.01) b.ky = 0;
    // Doors open for whoever has the keycard. Anything lower than the feet is jumped over.
    const boxes = blocks(b.level);
    push(b, RADIUS, b.z > 0 ? boxes.filter(q => q.h > b.z) : boxes);
  }
  for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {
    const a = bodies[i], c = bodies[j];
    if (a.dead || c.dead) continue;
    const d = apart(a, c);
    if (d >= RADIUS * 2) continue;
    const nx = d ? (c.x - a.x) / d : 1, ny = d ? (c.y - a.y) / d : 0, by = RADIUS - d / 2;
    a.x -= nx * by; a.y -= ny * by; c.x += nx * by; c.y += ny * by;
  }
  return hits;
}
