// Whether a level plays properly, as problems a map maker can act on and where they are. The tests judge every map with it, and the editor judges levels as they are drawn, so it runs anywhere and never throws.
import * as G from './rules.ts';
import * as N from './nav.ts';
import * as P from './physics.ts';
import { buildLevel, faults, pieceFaults, type Level } from './level.ts';
import { groundAt, isLarge, lieAt, nearBase, overlaps, sees, type Spawn, type World } from './world.ts';

/** Which check found a problem, in the order they run. */
export type Check = 'written' | 'builds' | 'spawns' | 'sight' | 'reach' | 'trap' | 'ladder' | 'hill' | 'flags' | 'pad' | 'storeys' | 'walker';
export const CHECKS: Check[] = ['written', 'builds', 'spawns', 'sight', 'reach', 'trap', 'ladder', 'hill', 'flags', 'pad', 'storeys', 'walker'];
export type Spot = { x: number; y: number; z: number };
/** One thing wrong, and where on the map when there is somewhere. */
export type Problem = { check: Check; text: string; at?: Spot };
/** What it is checking, and how far through it is, from 0 to 1. */
export type Progress = { doing: Check; done: number };

const SIDE = ['red', 'blue'], m = (v: number) => +v.toFixed(1), xz = (p: Spot) => `${m(p.x)}, ${m(p.z)}`;
const spawn = (s: Spawn) => `the ${SIDE[s.side]} spawn at ${xz(s)}`, spot = (p: Spot): Spot => ({ x: p.x, y: p.y, z: p.z });
const said = (e: unknown) => e instanceof Error ? e.message : String(e);
/** Carries on another's steps, saying how far it has got now and then. */
function* paced<T>(it: Generator<void, T>, doing: Check, done: number): Generator<Progress, T> {
  for (let k = 0; ; k++) { const r = it.next(); if (r.done) return r.value; if (k % 64 === 63) yield { doing, done }; }
}

/** Everything wrong with how a level plays, or an empty list. Slow: most of it is a walker visiting every part of the map. */
export const judge = (l: Level): Problem[] => { const it = judgeSteps(l); for (;;) { const r = it.next(); if (r.done) return r.value; } };
/** Judges a level a little at a time, quick checks first. If it isn't written or built properly, says only that. */
export function* judgeSteps(l: Level): Generator<Progress, Problem[]> {
  const out: Problem[] = [], say = (check: Check, text: string, at?: Spot) => out.push(at ? { check, text, at: spot(at) } : { check, text });
  let doing: Check = 'written';
  try {
    yield { doing, done: 0 };
    // Faults of each piece come first, then those of the whole level.
    const each = l.pieces.flatMap(p => pieceFaults(l, p).map(text => ({ text, at: { x: p.x, y: p.y ?? 0, z: p.z } })));
    for (const f of each) say('written', `${f.text}.`, f.at);
    for (const f of faults(l).slice(each.length)) say('written', `${f}.`);
    if (out.length) return out;

    doing = 'builds';
    let w: World;
    try { w = buildLevel(l); } catch (e) { say('builds', `It can't be built: ${said(e)}.`); return out; }
    yield { doing: 'reach', done: 0.05 };
    let nav: N.Nav;
    try { nav = yield* paced(N.navSteps(w), 'reach', 0.05); } catch (e) { say('reach', `Where feet can go can't be worked out: ${said(e)}.`); return out; }

    doing = 'spawns';
    yield { doing, done: 0.3 };
    const sides = [0, 1].map(side => w.spawns.filter(s => s.side === side));
    for (const [side, list] of sides.entries()) if (list.length < 8) say('spawns', `The ${SIDE[side]} side has ${list.length} spawn${list.length === 1 ? '' : 's'} and needs at least 8.`);
    for (const s of w.spawns) {
      const lie = lieAt(w, s.x, s.z);
      if (s.y !== lie || [-1, 0, 1].some(i => [-1, 0, 1].some(j => (i || j) ? lieAt(w, s.x + i, s.z + j) !== lie : groundAt(w, s.x, s.z) !== lie))) say('spawns', `${cap(spawn(s))} isn't on level ground. Spawns go on the ground, where nothing has been raised or dug.`, s);
      if (w.spawns.some(t => t !== s && Math.hypot(t.x - s.x, t.z - s.z) < 2)) say('spawns', `${cap(spawn(s))} is within 2 m of another. Spread them out.`, s);
    }

    doing = 'sight';
    yield { doing, done: 0.32 };
    const sight = (a: Spawn, b: Spawn) => [0.5, G.EYE_LOW, G.EYE].some(h => sees(w, a.x, a.y + G.EYE, a.z, b.x, b.y + h, b.z));
    for (const a of sides[0]) for (const b of sides[1]) if (sight(a, b) || sight(b, a)) say('sight', `${cap(spawn(a))} and ${spawn(b)} can see each other. Put something between them.`, a);

    doing = 'reach';
    yield { doing, done: 0.35 };
    const r = N.check(w, { nav }), before = out.length;
    // Without spawns everywhere is out of reach, which says nothing new.
    if (!w.spawns.length) r.unreachable = [], r.traps = [], r.ladders = [], r.nodes = r.reached;
    for (const t of r.spawns) { const i = +(/^spawn (\d+)/.exec(t)?.[1] ?? -1); say('spawns', `${cap(t)}.`, w.spawns[i]); }
    const around = (p: N.Patch) => { const up = p.y - lieAt(w, p.x, p.z); return `around ${xz(p)}${up < -1.3 ? ' underground' : up > 1.3 ? ` ${m(up)} m up` : ''}`; };
    for (const p of r.unreachable) say('reach', `${p.n} places to stand ${around(p)} can't be got to from the spawns. Join them on with a ladder, ramp or stairs, or close them off.`, p);
    const small = r.nodes - r.reached - r.unreachable.reduce((t, p) => t + p.n, 0);
    if (small > 0) {
      const reach = N.flood(nav, w.spawns.map(s => N.nodeAt(nav, s.x, s.y, s.z, 0.75)));
      let i = 0; while (i < nav.x.length && (nav.off[i] || reach[i])) i++;
      say('reach', `${small} places to stand, in bits too small to show, can't be got to from the spawns${i < nav.x.length ? `, the first at ${xz({ x: nav.x[i], y: 0, z: nav.z[i] })}` : ''}.`, i < nav.x.length ? { x: nav.x[i], y: nav.y[i], z: nav.z[i] } : undefined);
    }
    for (const p of r.traps) say('trap', `Somewhere ${around(p)} can be jumped or dropped into but never left to get back to a spawn. Give it a way out.`, p);
    for (const i of r.ladders) { const q = w.ladders[i], at = { x: (q.x0 + q.x1) / 2, y: q.y0, z: (q.z0 + q.z1) / 2 }; say('ladder', `The ladder at ${xz(at)} leads nowhere or can't be climbed.`, at); }
    const lost = out.length > before;

    doing = 'hill';
    yield { doing, done: 0.4 };
    const at = (p: Spot) => N.nodeAt(nav, p.x, p.y, p.z), hill = w.zone ? at(w.zone) : -1;
    if (!w.zone || hill < 0) say('hill', 'There is nowhere to stand on the hill.', w.zone ?? undefined);
    else if (sides.every(list => list.length)) {
      const far = sides.map(list => list.map(s => { const p = N.path(nav, at(s), hill); let d = 0, q: Spot = s; for (const t of p ?? []) { d += Math.hypot(t.x - q.x, t.y - q.y, t.z - q.z); q = t; } return { s, d: p ? d : NaN }; }).sort((p, q) => p.d - q.d));
      for (const { s, d } of far.flat()) if (Number.isNaN(d)) say('hill', `There is no way from ${spawn(s)} to the hill.`, s);
      if (far.flat().every(f => !Number.isNaN(f.d))) {
        const [a, b] = far, mean = (l: { d: number }[]) => l.reduce((t, f) => t + f.d, 0) / l.length, ends = (k: number) => [a.at(k)!, b.at(k)!].sort((p, q) => p.d - q.d);
        if (!(Math.abs(mean(a) - mean(b)) < 3)) say('hill', `The red side has ${m(mean(a))} m to go to the hill on average and blue ${m(mean(b))} m. They must be within 3 m of each other.`);
        for (const [k, most, what] of [[0, 5, 'nearest'], [-1, 8, 'farthest']] as const) {
          const [near, farther] = ends(k), [p, q] = k ? [farther, near] : [near, farther];
          if (!(farther.d - near.d < most)) say('hill', `The ${SIDE[p.s.side]} side's ${what} spawn, at ${xz(p.s)}, is ${m(p.d)} m from the hill, and the ${SIDE[q.s.side]} side's is ${m(q.d)} m. They must be within ${most} m of each other.`, p.s);
        }
        for (const { s, d } of far.flat()) {
          const most = isLarge(w) ? 165 : 110;
          if (!(d < most)) say('hill', `${cap(spawn(s))} is ${m(d)} m from the hill, and none may be ${most} m or more.`, s);
          if (!(d > 25)) say('hill', `${cap(spawn(s))} is only ${m(d)} m from the hill, and none may be 25 m or less.`, s);
        }
      }
    }

    /** How far a side has to go to somewhere, on average, or NaN if one of its spawns has no way there. */
    const way = (side: number, to: Spot) => { let sum = 0; for (const s of sides[side]) { const it = N.pathSteps(nav, at(s), at(to), undefined, side); let r = it.next(); while (!r.done) r = it.next(); if (!r.value) return NaN; let q: Spot = s; for (const t of r.value) { sum += Math.hypot(t.x - q.x, t.y - q.y, t.z - q.z); q = t; } } return sum / sides[side].length; };
    doing = 'flags';
    yield { doing, done: 0.43 };
    const stands = [0, 1].map(side => w.stands.filter(s => s.side === side));
    for (const [side, list] of stands.entries()) if (list.length !== 1) say('flags', `The ${SIDE[side]} side has ${list.length} flag stands and needs one.`, list[1]);
    if (stands.every(l => l.length === 1) && sides.every(l => l.length)) {
      for (const [side, [s]] of stands.entries()) {
        const what = `the ${SIDE[side]} flag stand at ${xz(s)}`;
        if (w.bases.some(b => Math.hypot(Math.max(b.x0 - s.x, 0, s.x - b.x1), Math.max(b.z0 - s.z, 0, s.z - b.z1)) < 6)) say('flags', `${cap(what)} is within 6 m of a base. Move it out where it can be fought over.`, s);
        if (!P.fits(w, s.x, s.y, s.z)) say('flags', `${cap(what)} has no room to stand.`, s);
      }
      for (const [whose, most, to] of [['its own', 4, (s: number) => s], ['the other side’s', 5, (s: number) => 1 - s]] as const) {
        const [a, b] = [0, 1].map(side => way(side, stands[to(side)][0]));
        for (const [side, d] of [a, b].entries()) if (Number.isNaN(d)) say('flags', `There is no way for the ${SIDE[side]} side to ${whose} flag stand.`, stands[to(side)][0]);
        if (Math.abs(a - b) >= most) say('flags', `The red side has ${m(a)} m to go to ${whose} flag stand and blue ${m(b)} m. They must be within ${most} m of each other.`);
      }
    }

    doing = 'pad';
    yield { doing, done: 0.44 };
    if (w.pads.length !== 1) say('pad', `There are ${w.pads.length} helipads and there must be one.`, w.pads[1]);
    else if (sides.every(l => l.length)) {
      const p = w.pads[0], what = `The helipad at ${xz(p)}`, H = 2.2;
      if (overlaps(w, p.x - H, p.y + 0.3, p.z - H, p.x + H, p.y + G.CEILING, p.z + H)) say('pad', `${what} needs 4.4 m square of open sky over it.`, p);
      if (nearBase(w, 0, p.x, p.z, G.COPTER_KEEP + 4) || nearBase(w, 1, p.x, p.z, G.COPTER_KEEP + 4)) say('pad', `${what} is within ${G.COPTER_KEEP + 4} m of a base, which it must keep clear of.`, p);
      for (const [q, name] of [[w.zone, 'the hill'], ...w.stands.map(s => [s, 'a flag stand'] as const)] as const) if (q && Math.hypot(q.x - p.x, q.z - p.z) < 15) say('pad', `${what} is within 15 m of ${name}. Put it where going for it costs something.`, p);
      const [a, b] = [0, 1].map(side => way(side, p));
      if (Number.isNaN(a) || Number.isNaN(b)) say('pad', `${what} can't be walked to from both sides.`, p);
      else if (Math.abs(a - b) >= 6) say('pad', `The red side has ${m(a)} m to go to the helipad and blue ${m(b)} m. They must be within 6 m of each other.`, p);
    }

    doing = 'storeys';
    yield { doing, done: 0.45 };
    for (const [level, where] of [['under', 'underground'], ['up', 'high up']]) {
      const n = r.areas.filter(a => a.level === level).length;
      if (n < 6) say('storeys', `Only ${n} of its 8 m squares have somewhere to stand ${where}, and it needs at least 6.`);
    }

    // Not worth sending a walker where the spawns can't get to.
    if (lost || !w.spawns.length) return out;
    doing = 'walker';
    yield { doing, done: 0.5 };
    // Room to stand, not on the rim of something.
    const roomy = (n: number) => [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]].every(([i, j]) => P.fits(w, nav.x[n] + i, nav.y[n], nav.z[n] + j) && overlaps(w, nav.x[n] + i - 0.1, nav.y[n] - 0.1, nav.z[n] + j - 0.1, nav.x[n] + i + 0.1, nav.y[n] + 0.05, nav.z[n] + j + 0.1));
    // One place in each 8 m of each storey, by whichever is nearest its middle.
    const spots = new Map<string, number>();
    for (let n = 0; n < nav.x.length; n++) if (!nav.off[n] && !nav.low[n] && roomy(n)) { const k = `${Math.floor(nav.x[n] / 8)} ${Math.floor(nav.y[n] / 3 + 0.5)} ${Math.floor(nav.z[n] / 8)}`, d = (j: number) => Math.hypot((nav.x[j] % 8 + 8) % 8 - 4, (nav.z[j] % 8 + 8) % 8 - 4), was = spots.get(k); if (was === undefined || d(n) < d(was)) spots.set(k, n); }
    const s = w.spawns[0], b = P.newBody(s.x, s.y, s.z), walker = new N.Walker(nav), all = [...spots.values()];
    for (const [k, n] of all.entries()) {
      yield { doing, done: 0.5 + 0.5 * k / all.length };
      const to = { x: nav.x[n], y: nav.y[n], z: nav.z[n] };
      if (!walker.goTo(b, n)) { say('walker', `A walker at ${xz(b)} finds no way to ${xz(to)}.`, to); Object.assign(b, P.newBody(s.x, s.y, s.z)); continue; }
      for (let t = 0; t < 60 * 100 && !walker.arrived; t++) P.step(w, b, walker.control(b));
      // Starts again from the first spawn, so one place it can't get past doesn't fail everything after it.
      if (!walker.arrived) { say('walker', `A walker got stuck at ${xz(b)} on its way to ${xz(to)}. Something there is hard to get over or through.`, b); Object.assign(b, P.newBody(s.x, s.y, s.z)); }
    }
  } catch (e) { say(doing, `Checking ${doing} went wrong: ${said(e)}.`); }
  return out;
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
