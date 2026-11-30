// Drives for bots, and for anyone whose connection has dropped.
import * as P from './physics.ts';
import * as T from './track.ts';
import { clamp, turn } from '../../kit/math.ts';
import { RIDES } from './rides.ts';

/** `skill` 0 to 1: how much of the gas they dare to use, how well they cut corners and how often they drift. */
export function drive(t: T.Track, c: P.Car, cars: readonly P.Car[], time: number, skill = 0.8): P.Control {
  const r = RIDES[c.ride], v = P.speed(c), at = t.locate(c.x, c.y, c.s), look = 7 + v * 0.45, quiet = Math.sin(time * 0.7 + c.id * 2.1);
  // Lean towards the inside of the bend, wander a little, then swerve for whatever is in the way.
  let room = at.half - r.w / 2 - 0.5, want = clamp(t.bendAt(at.s + look) * 90, -1, 1) * room * 0.6 * skill + quiet * (1.4 - skill) * 1.2;
  for (const p of t.placed) {
    const ds = t.gap(p.s, c.s), f = p.f;
    if (ds < 1 || ds > 45) continue;
    if (f.k === 'pad' && skill > 0.5 && Math.abs(p.x - at.x) < ds * 0.2 + 1) want = p.x;
    else if (f.k === 'mend' && c.cond < 45) want = p.x;
  }
  for (const p of t.placed) {
    const ds = t.gap(p.s, c.s), f = p.f;
    if (f.k === 'block' || f.k === 'mover' || f.k === 'slick') {
      if (ds < -1 || ds > 30 + v * 0.4) continue;
      const x = f.k === 'mover' ? T.moverX(p, time + ds / Math.max(8, v)) : p.x, gap = f.r + r.w / 2 + 0.7;
      if (Math.abs(want - x) < gap) want = want === x ? x + gap : x + Math.sign(want - x) * gap;
      if (Math.abs(want) > room) want = x - Math.sign(want) * gap;
    } else if (f.k === 'mend' && c.cond < 45 && ds < 0 && ds > -f.len) want = p.x;
  }
  for (const o of cars) {
    const ds = t.gap(o.s, c.s), gap = (r.w + RIDES[o.ride].w) / 2 + 0.6;
    if (o.id === c.id || o.life !== 'run' || ds < 1 || ds > 9 || P.speed(o) > v + 0.5) continue;
    const ox = t.locate(o.x, o.y, o.s).x;
    if (Math.abs(want - ox) < gap) want = ox + (ox > 0 ? -gap : gap);
  }
  const p = t.point(c.s + look, clamp(want, -room, room)), going = v > 4 ? Math.atan2(c.vx, c.vy) : c.h;
  const err = turn(Math.atan2(p.x - c.x, p.y - c.y) - (c.h * 0.6 + (c.h + turn(going - c.h)) * 0.4));
  let sharp = 0;
  for (let d = 4; d < 8 + v * 0.9; d += 4) sharp = Math.max(sharp, Math.abs(t.bendAt(c.s + d)));
  const able = (r.turn * 0.92 * (0.78 + 0.22 * skill)) / Math.max(sharp, 1e-3), here = t.bendAt(c.s + v * 0.35), x = Math.round(clamp(err * 3.4, -1, 1) * 10) / 10;
  const stuck = c.stuck > 1.1 && c.stuck < 2 && v < 3;
  const hold = c.drift ? Math.abs(here) > 0.009 && here * c.drift > 0 && Math.abs(at.x) < at.half + 1 && c.charge < 1 + skill * 1.4 : skill > 0.55 && Math.abs(here) > 0.016 && v > 17 && x * here > 0 && Math.abs(x) > 0.4;
  if (stuck) return { x: -x, y: -1, d: false };
  return { x: c.drift ? clamp(x * 1.4, -1, 1) : x, y: v > able * 1.18 && !c.drift ? -1 : v > able * (c.drift ? 1.2 : 1) || (skill < 0.95 && v > r.top * (0.9 + skill * 0.1)) ? 0 : 1, d: hold };
}
