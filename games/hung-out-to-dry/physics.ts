// How a plane flies. Browsers run their own ahead of the server, so it must come out the same on both: no luck, no clock, and nothing
// that isn't in a Body, a Control or the land.
import { blocked, ground, surface } from './land.ts';
import { clamp, toward, turn } from '../../kit/math.ts';

/** `x` is right, and `y` up. */
export type Control = { x: number; y: number; boost: boolean; fire: boolean; roll: boolean };
export const IDLE: Control = { x: 0, y: 0, boost: false, fire: false, roll: false };
/** `w` is how fast it turns, `fuel` how much boost is left, `roll` counts down a barrel roll and the rest after it, `side` is which way it goes, and `n` is how much laundry it drags. */
export type Body = { x: number; y: number; z: number; yaw: number; pitch: number; w: number; v: number; fuel: number; dry: boolean; roll: number; side: number; n: number };

// ---- flight feel ----
export const CRUISE = 46, BOOST = 1.62, PICKUP = 34, EASE = 22;
/** Radians a second of turn, and how quickly the stick gets there and lets go. */
export const TURN = 1.32, TURN_IN = 7.5, TURN_OUT = 5.5;
export const PITCH = 0.92, PITCH_IN = 3.1, LEVEL = 2.0;
/** What diving gains and climbing costs. */
export const DIVE = 0.26;
/** What each piece of laundry costs in speed and in turning. */
export const HEAVY = 0.011, WIDE = 0.017;
/** Seconds of boost, and to fill it again. Run dry, it waits until DRY of it is back. */
export const FUEL = 2.8, REFUEL = 6, DRY = 0.25;
export const ROLL = 0.62, ROLL_REST = 1.5, SLIP = 17;
/** Pins pass a plane by for this much of a roll. */
export const DODGE = 0.55;
/** How near the ground the plane's middle may come, and how steep a bump it slides along instead of crashing. */
export const CLEAR = 1.5, SCRAPE = 0.5, SKIM = 2.4;
/** The world's edge starts turning planes round here, and has its way by EDGE + SOFT. */
export const EDGE = 640, SOFT = 110, CEILING = 330;
export const SPAN = 9;

export const newBody = (x: number, y: number, z: number, yaw: number): Body => ({ x, y, z, yaw, pitch: 0, w: 0, v: CRUISE, fuel: 1, dry: false, roll: 0, side: 1, n: 0 });
export const rolling = (b: Pick<Body, 'roll'>) => b.roll > ROLL_REST - ROLL;
export const dodging = (b: Pick<Body, 'roll'>) => b.roll > ROLL_REST - DODGE;
/** How far over it leans: the turn it is in, and the roll. */
export const lean = (b: Pick<Body, 'w' | 'roll' | 'side'>) => {
  const f = rolling(b) ? 1 - (b.roll - (ROLL_REST - ROLL)) / ROLL : 0;
  return b.w / TURN * 0.95 - b.side * f * f * (3 - 2 * f) * Math.PI * 2;
};
export const boosting = (b: Pick<Body, 'dry' | 'fuel'>, k: Control) => k.boost && !b.dry && b.fuel > 0;

/** One tick, in place. True if it crashed. */
export function step(b: Body, k: Control, dt: number): boolean {
  // Over the edge and over the top, the controls are eased out of the player's hands.
  const far = Math.hypot(b.x, b.z), edge = clamp((far - EDGE) / SOFT, 0, 1), high = clamp((b.y - CEILING) / 40, 0, 1);
  let x = k.x, y = k.y;
  if (edge) x += (clamp(-turn(Math.atan2(b.x, b.z) - b.yaw) * 2, -1, 1) - x) * edge;
  if (high) y += (-0.5 - y) * high;
  if (b.roll > 0) b.roll = Math.max(0, b.roll - dt);
  else if (k.roll) { b.roll = ROLL_REST; b.side = k.x < -0.1 ? -1 : k.x > 0.1 ? 1 : b.side; }
  const on = boosting(b, k);
  if (on) { b.fuel = Math.max(0, b.fuel - dt / FUEL); if (!b.fuel) b.dry = true; }
  else { b.fuel = Math.min(1, b.fuel + dt / REFUEL); if (b.fuel >= DRY) b.dry = false; }
  const w = -x * TURN / (1 + b.n * WIDE);
  b.w += (w - b.w) * (1 - Math.exp(-dt * (Math.abs(x) > 0.05 ? TURN_IN : TURN_OUT)));
  b.yaw = turn(b.yaw + b.w * dt);
  // Eases into a climb or dive, and levels out when let go.
  b.pitch += (y * PITCH - b.pitch) * (1 - Math.exp(-dt * (Math.abs(y) > 0.05 ? PITCH_IN : LEVEL)));
  const top = CRUISE / (1 + b.n * HEAVY) * (on ? BOOST : 1) * (1 - DIVE * Math.sin(b.pitch));
  b.v = toward(b.v, top, (top > b.v ? PICKUP : EASE) * dt);
  const c = Math.cos(b.pitch), sx = -Math.sin(b.yaw), sz = -Math.cos(b.yaw), slip = rolling(b) ? b.side * SLIP : 0;
  b.x += (sx * c * b.v - sz * slip) * dt; b.z += (sz * c * b.v + sx * slip) * dt; b.y += Math.sin(b.pitch) * b.v * dt;
  if (b.y > 45 + 60 && b.y > ground(b.x, b.z) + 20) return false;
  if (blocked(b.x, b.y, b.z, 1.6)) return true;
  // The sea is kind: it only pushes up.
  const g = ground(b.x, b.z);
  if (g < 0.2 && b.y < SKIM) { b.y = SKIM; b.pitch = Math.max(b.pitch, 0.06); return false; }
  if (b.y >= g + CLEAR) return false;
  const rise = (ground(b.x + sx * 5, b.z + sz * 5) - g) / 5;
  if (Math.atan(rise) - b.pitch > SCRAPE || g + CLEAR - b.y > 4) return true;
  b.y = Math.max(g, 0) + CLEAR; b.pitch = Math.max(b.pitch, Math.atan(rise) + 0.04); b.v = Math.max(CRUISE * 0.6, b.v - 30 * dt);
  return false;
}
/** How far above what is under it. */
export const height = (b: { x: number; y: number; z: number }) => b.y - surface(b.x, b.z);
