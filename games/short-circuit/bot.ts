// Drives the bots, anyone whose connection dropped, and cars that have finished.
import * as P from './physics.ts';
import * as T from './track.ts';

/** `skill` 0 to 1. `dark`: the lights are off and this one can't see far. `quirk` keeps bots from lining up. */
export function steer(t: T.Track, c: P.Car, cars: readonly P.Car[], time: number, skill: number, dark: boolean, quirk = 0, sw = false): P.Control {
  const v = Math.hypot(c.vx, c.vy), look = 3.5 + v * 0.3, here = t.at(c.s), ahead = t.at(c.s + look);
  // Cut to the inside of whatever bend is coming.
  let want = Math.max(-1, Math.min(1, t.at(c.s + look + 4).bend * 14)) * (here.half - 2.6) * (0.35 + skill * 0.6) + quirk * 1.3;
  const reach = look + 16, coming = (s: number, len = 0) => T.mod(s + len - c.s, t.len) < reach + len;
  const low = c.charge < (c.pad ? 0.7 : 0.4) - quirk * 0.06;
  for (const z of t.def.zones) {
    if (!coming(z.s, z.len)) continue;
    if (z.kind === 'pad' && low) want = z.d;
    else if (z.kind === 'zip' && !low && skill > 0.2 && T.mod(z.s + z.len - c.s, t.len) < reach) want = z.d;
    else if ((z.kind === 'rug' || z.kind === 'wet') && Math.abs(want - z.d) < z.w / 2 + 1) {
      const over = t.def.ramps.some(r => T.mod(z.s - r.s, t.len) < 14 && Math.abs(r.d - z.d) < 2);
      if (!over) want = z.d + (z.d > 0 ? -1 : 1) * (z.w / 2 + 1.4);
    }
  }
  if (sw && !dark) for (const w of t.def.switches) if (coming(w.s)) want = w.d;
  for (const b of t.def.blocks) {
    const away = T.mod(b.s - c.s + 2, t.len), d = T.blockD(b, time + away / Math.max(8, v));
    if (away < reach && Math.abs(want - d) < b.r + 1.7) want = d + ((want >= d ? 1 : -1) * (Math.abs(d) > 2 ? -Math.sign(d) * (want >= d ? 1 : -1) : 1)) * (b.r + 1.9);
  }
  for (const o of cars) {
    const gap = T.gap(o.s, c.s, t.len);
    if (o.id === c.id || o.out || o.done || gap < 1 || gap > 9 || Math.abs(o.d - want) > 2.4) continue;
    // A thief goes for the bumper; everyone else goes round.
    if (c.charge < 0.6 && o.charge > 0.1 && o.safe <= 0 && skill > 0.3) want = o.d;
    else want = o.d + (o.d > 0 ? -2.7 : 2.7);
  }
  const lim = here.half - 1.5, wob = (dark ? 0.9 : 0.35) * (1 - skill * 0.6) * Math.sin(time * 2.1 + quirk * 9);
  want = Math.max(-lim, Math.min(lim, want + wob));
  const p = t.spot(c.s + look, want), off = T.turn(Math.atan2(p.x - c.x, p.y - c.y) - c.a), st = Math.max(-1, Math.min(1, off * 3.4));
  // Back off a wall it is nose first into.
  if (Math.abs(T.turn(here.a - c.a)) > 1.9 && v < 4) return { st: Math.sign(off), gas: 1, slide: false, push: false };
  if (c.stuck > 0.8 && c.stuck < 2) return { st: -st, gas: -1, slide: false, push: false };
  const bend = Math.max(Math.abs(ahead.bend), Math.abs(t.at(c.s + look * 1.8).bend)), slide = skill > 0.4 && v > 12 && Math.abs(off) > (c.drift ? 0.12 : 0.3) && bend > 0.04;
  const slow = (dark ? 14 : 18) + skill * 6, over = v > slow * Math.min(1.5, 1 / (0.55 + bend * 5)) + 5 || (Math.abs(off) > 0.75 && v > 13 && !slide);
  return { st: Math.round(st * 8) / 8, gas: over ? (Math.abs(off) > 0.9 ? -1 : 0) : 1, slide, push: !over && bend < 0.06 && Math.abs(off) < 0.3 && c.coil > (c.boost ? 0 : 0.45) && c.charge > 0.3 };
}
