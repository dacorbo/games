// Drives a hearse nobody is sitting in.
import * as C from './course.ts';
import * as P from './physics.ts';

/** Where and how steeply a hearse in the air comes down, if nothing changes. */
export function landing(c: C.Course, q: P.Car): { x: number; z: number; a: number; t: number } | null {
  let x = q.x, z = q.z, vz = q.vz;
  for (let t = 0; t < 3; t += 1 / 30) {
    vz -= P.GRAVITY / 30; x += q.vx / 30; z += vz / 30;
    const g = C.height(c, x, q.to);
    if (z <= g) return { x, z: g, a: C.slope(c, x, q.to, 1.5), t };
  }
  return null;
}
const hash = (n: number) => { const v = Math.sin(n * 91.7 + 2.3) * 4375.5; return v - Math.floor(v); };

/** `skill` 0 to 1: how well it lands, looks ahead and looks after the coffin. `t` only varies its whims. */
export function steer(c: C.Course, w: P.World, q: P.Car, skill: number, t: number): P.Control {
  const still = { dx: 0, dy: 0, f: false };
  if (q.air) {
    const l = landing(c, q), off = l ? P.turned(l.a + (hash(q.id + Math.floor(q.x / 40)) - 0.5) * (1 - skill) * 0.9 - q.a - q.w * Math.min(0.3, l.t) * 0.8) : 0;
    return { ...still, dx: Math.abs(off) < 0.1 ? 0 : off > 0 ? -1 : 1 };
  }
  const find = q.coffin === q.id ? undefined : target(c, w, q);
  if (find) {
    const d = find.x - q.x, dy = Math.sign(find.lane - q.to);
    if (Math.abs(d) < 3.4 && !dy) return { ...still, dx: q.vx - find.v > 1 ? -1 : q.vx - find.v < -1 ? 1 : 0 };
    if (d < 0) return { ...still, dx: q.vx > -Math.min(7, 2 + -d * 0.6) ? -1 : 1, dy: Math.abs(q.vx) < 9 ? dy : 0 };
    if (d < 26) { const want = Math.sqrt(2 * 12 * Math.max(0, d - 2.4)) + find.v; return { ...still, dx: q.vx > want ? -1 : q.vx < Math.max(3, want - 1) ? 1 : 0, dy: d < 18 ? dy : 0 }; }
  }
  // Lanes are scored by what is in them, and only left for something better.
  const look = 10 + q.vx * (0.5 + skill * 0.7), score = (lane: number) => {
    let s = -Math.abs(lane - q.to) * 1.5 - Math.abs(lane - 1.5 - (hash(q.id) - 0.5) * 3) * 0.4;
    for (const f of c.features) if (f.lane === lane && f.x + f.len > q.x && f.x < q.x + look) s += { petals: 4 * skill, mud: -5, log: -5, grave: -9 }[f.kind];
    for (const r of c.ramps) if (r.lane === lane && r.x > q.x && r.x < q.x + look) s += skill > 0.4 ? 3 : -1;
    for (const o of w.cars) if (o.id !== q.id && o.life === 'run' && !o.ghost && Math.abs(o.to - lane) < 0.6) {
      const d = o.x - q.x;
      if (d > -5 && d < 9 + Math.max(0, q.vx - o.vx) * 1.5) s -= d < 5 ? 3 : q.vx > o.vx + 0.5 ? 4 : 0;
    }
    for (const f of w.coffins) if (!f.by && f.lane === lane && f.x > q.x && f.x < q.x + look) s -= 3;
    for (let d = 0; d < 16 && s > -30; d += 3) if (!open(c, q.x + d, q.to, lane)) s -= 30;
    return s;
  };
  let best = q.to;
  for (let l = 0; l < C.LANES; l++) if (score(l) > score(best) + 1.2) best = l;
  // Ease off when it slides back, most of all uphill.
  const worry = (q.b < -0.7 - 0.25 * (1 - skill) && q.bv < 0.4) || q.slip > 0.75 - skill * 0.45;
  const up = C.slope(c, q.x + 4, q.to, 4), dull = hash(Math.floor(t * 1.5) + q.id * 13) > 0.7 + skill * 0.3;
  const f = q.candles >= 1 && up < 0.02 && q.b > -0.3 && q.boost <= 0 && hash(Math.floor(t * 2) + q.id) < 0.2 + skill * 0.4;
  return { dx: q.coffin && worry || dull ? 0 : 1, dy: Math.sign(best - q.to), f };
}
/** Whether a hearse here could get from one lane to the other, without anything too high to climb. */
function open(c: C.Course, x: number, from: number, to: number) {
  for (let l = from; l !== to; l += Math.sign(to - from)) if (P.ledge(c, x, l, l + Math.sign(to - from))) return false;
  return true;
}
/** Its own coffin if it is anywhere near, or else whoever's is next. */
function target(c: C.Course, w: P.World, q: P.Car): P.Coffin | undefined {
  const all = w.coffins.filter(f => !f.by && f.x - q.x > -45 && f.x - q.x < 60 && f.t < 14 && (open(c, q.x, q.to, f.lane) || open(c, f.x, q.to, f.lane)) && (f.id === q.id || !q.coffin && f.t > P.MOURN - 1));
  return all.find(f => f.id === q.id) ?? all.sort((a, b) => Math.abs(a.x - q.x) - Math.abs(b.x - q.x))[0];
}
