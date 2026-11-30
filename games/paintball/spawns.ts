// Where to come in: out of sight, not on top of anyone, and not so far off that there is nobody to find.
import { eyeOf } from './physics.ts';
import { sees, type Place, type World } from './world.ts';

export type Other = { x: number; y: number; z: number; crouch: boolean };
/** Something that happened there `ago` seconds back. */
export type Past = { x: number; y: number; z: number; ago: number };
export type Around = { enemies: readonly Other[]; friends: readonly Other[]; outs: readonly Past[]; used: readonly Past[] };
/** Metres to the nearest enemy that make a good start. */
export const NEAR = 18, FAR = 26;
/** Seconds that outs and spawns are remembered. */
export const MEMORY = 6;

const dist = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
/** Whether any of someone standing at a spawn shows. */
export const exposed = (w: World, s: Place, o: Other) => [1.65, 0.9, 0.2].some(h => sees(w, o.x, eyeOf(o), o.z, s.x, s.y + h, s.z));

export function rate(w: World, s: Place, a: Around): number {
  let score = 0, near = Infinity;
  for (const e of a.enemies) {
    const d = dist(s, e);
    near = Math.min(near, d);
    if (exposed(w, s, e)) score -= 60 + 40 * Math.max(0, 1 - d / 40);
  }
  if (near < NEAR) score -= (NEAR - near) * 4;
  else if (near < Infinity) score -= Math.max(0, near - FAR) * 1.2;
  for (const f of a.friends) if (dist(s, f) < 1.5) score -= 30;
  for (const p of a.outs) score -= 25 * Math.max(0, 1 - p.ago / MEMORY) * Math.max(0, 1 - dist(s, p) / 10);
  for (const p of a.used) if (dist(s, p) < 1) score -= 15 * Math.max(0, 1 - p.ago / MEMORY);
  return score;
}
/** A side comes in at its own spawns. `side` -1 is scattered over the map, or on a map without places for that uses any spawn. */
export function pickSpawn(w: World, side: number, a: Around, rnd: () => number = Math.random): Place {
  const own: Place[] = side < 0 ? w.scattered : w.spawns.filter(s => s.side === side), list = own.length ? own : w.spawns;
  let best = list[0], top = -Infinity;
  for (const s of list) {
    const r = rate(w, s, a) + rnd() * 6;
    if (r > top) { top = r; best = s; }
  }
  return best;
}
