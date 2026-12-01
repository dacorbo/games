// What a robot is about between fights, where it goes to do it, and the sums a person does by eye: which way a spot looks out, and how hard to lob a grenade.
// Who a robot is decides what it likes doing; the moment decides what it does now, so one keeps rushing and another keeps to the roofs, but not always.
import * as G from './rules.ts';
import { cast, inZone, lieAt, sees, segment, type World } from './world.ts';
import { newBody, type Body } from './physics.ts';
import { nodeAt, type Guide } from './nav.ts';
import { placeFor } from './gear.ts';
import { clamp } from '../../kit/math.ts';
import type { Mood, Temper } from './temper.ts';

type Spot = { x: number; y: number; z: number };

/** Ways of playing. push: straight at where the other side should be. flank: there, the long way round. hold: a liked spot, watching. mate: with a teammate. roam: wherever. hill: on it. watch: somewhere that looks onto it. raid: after the other side's flag. guard: near their own. */
export type Kind = 'push' | 'flank' | 'hold' | 'mate' | 'roam' | 'hill' | 'watch' | 'raid' | 'guard';
export const KINDS: readonly Kind[] = ['push', 'flank', 'hold', 'mate', 'roam', 'hill', 'watch', 'raid', 'guard'];

export type Moment = {
  teams: boolean; hill: boolean; flags?: boolean; sniper: boolean; sentry: boolean;
  /** How ready they are to push, from daring(). */
  dare: number;
  /** A teammate is alive to go with. */
  mate: boolean;
  /** What they were about when splatted twice in one place lately. */
  burnt: Kind | null;
  /** How many teammates are about each already. */
  taken: Partial<Record<Kind, number>>;
};
/** How much they would like each way of playing just now. */
export function weigh(t: Temper, mood: Mood, n: Moment): Record<Kind, number> {
  const w: Record<Kind, number> = {
    push: (0.15 + 1.8 * t.bold * (1.2 - t.patient)) * (0.5 + n.dare),
    flank: 0.08 + 1.5 * t.sly * t.sly,
    hold: 0.05 + 0.7 * t.patient * (0.2 + Math.max(t.high, t.under)) + (n.sniper ? 1.2 : 0) + (n.sentry ? 1 : 0),
    mate: n.teams && n.mate ? 1.0 * t.company * t.company : 0,
    roam: 0.25,
    hill: n.hill ? 1.6 + t.bold : 0,
    watch: n.hill ? 0.1 + 1.8 * t.patient * (t.range + t.high) / 2 + (n.sniper ? 0.8 : 0) : 0,
    raid: n.flags ? 1.8 + 1.4 * t.bold : 0,
    guard: n.flags ? 0.4 + 1.5 * t.patient + (n.sniper ? 0.6 : 0) + (n.sentry ? 1.5 : 0) : 0,
  };
  if (n.hill) { w.push *= 0.4; w.flank *= 0.4; w.hold = 0; w.mate *= 0.5; w.roam = 0; }
  if (n.flags) { w.push *= 0.3; w.flank *= 0.5; w.hold *= 0.2; w.mate *= 0.8; w.roam = 0; }
  if (n.sniper) { w.push *= 0.3; w.flank *= 0.5; w.mate *= 0.5; }
  // On a streak the bold push harder and the careful sit tighter. Just splatted, the bold go back for more and the rest keep their heads down.
  const bold = t.bold > t.patient;
  if (bold) { w.push *= 1 + mood.hot + mood.sore; w.flank *= 1 + 0.5 * mood.sore; }
  else { w.hold *= 1 + mood.hot + mood.sore; w.watch *= 1 + mood.hot; w.mate *= 1 + mood.sore; }
  // Twice splatted doing the same thing in the same place: something else, and if anything the long way round.
  if (n.burnt) { w[n.burnt] *= 0.2; w.flank *= 1.5; }
  // Teammates don't all do one thing.
  for (const k of KINDS) w[k] /= 1 + 0.8 * (n.taken[k] ?? 0);
  return w;
}
/** One of them, the liked ones much more often, so a robot has a way of playing that shows. */
export function choose(w: Record<Kind, number>, rnd: () => number): Kind {
  let sum = 0;
  for (const k of KINDS) sum += w[k] ** 1.5;
  let u = rnd() * sum;
  for (const k of KINDS) if ((u -= w[k] ** 1.5) < 0) return k;
  return 'roam';
}

/** The way a spot looks out best, from an eye there: far open ground, and rather `prefer` that way if given. Takes a dozen looks, so only on arriving. */
export function outlook(w: World, x: number, y: number, z: number, prefer: number | null, reach = 30): number {
  let best = prefer ?? 0, top = -Infinity;
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6, hit = cast(w, x, y, z, -Math.sin(a), 0, -Math.cos(a), reach), far = hit ? hit.dist : reach;
    const s = far + (prefer === null ? 0 : reach * 0.6 * Math.cos(a - prefer));
    if (s > top) { top = s; best = a; }
  }
  return best;
}

/** Grenades leave the hand a little above where one looks. */
const RAISE = 0.15;
/** Where to look to lob a grenade `d` metres off and `dy` up, low or high, or null if it won't reach. */
export function lob(d: number, dy: number, high = false): number | null {
  const v = G.TOSS, a = G.NADE_GRAVITY * d * d / (2 * v * v), q = d * d - 4 * a * (a + dy);
  if (d < 0.5 || q < 0) return null;
  const up = Math.atan((d + (high ? 1 : -1) * Math.sqrt(q)) / (2 * a)) - RAISE;
  return up > 1.35 ? null : up;
}
/** Whether a lob that way clears everything until it comes down `d` metres off. */
export function clears(w: World, x: number, y: number, z: number, yaw: number, pitch: number, d: number): boolean {
  const th = pitch + RAISE, h = Math.cos(th) * G.TOSS, vy = Math.sin(th) * G.TOSS, sx = -Math.sin(yaw), sz = -Math.cos(yaw), end = d / h;
  let px = x, py = y, pz = z;
  for (let i = 1; i <= 5; i++) {
    const t = end * 0.92 * i / 5, nx = x + sx * h * t, ny = y + vy * t - G.NADE_GRAVITY * t * t / 2, nz = z + sz * h * t;
    if (segment(w, px, py, pz, nx, ny, nz)) return false;
    px = nx; py = ny; pz = nz;
  }
  return true;
}

/** How much of a map is high ground, which suits the Sniper, from 0.3 to 1. */
export const open = (g: Guide) => clamp(3 * g.up.length / Math.max(1, g.ground.length), 0.3, 1);
/** Roughly where a side comes in. */
export function camp(w: World, side: number): Spot {
  const l = w.spawns.filter(s => s.side === side);
  return l.length ? { x: l.reduce((a, s) => a + s.x, 0) / l.length, y: 0, z: l.reduce((a, s) => a + s.z, 0) / l.length } : { x: 0, y: 0, z: 0 };
}
/** A spot to hold of the kind they like, up high or down below or on the ground, a fair way off (with the Sniper, the nearest good one, as the walk there is no place for it) and facing where the other side should be, and not near any of `avoid`. A handful of tries, so no looking. */
export function perch(g: Guide, b: Body, front: Spot, t: Temper, sniper: boolean, avoid: Spot[], rnd: () => number): number {
  const n = g.nav, lists = [g.up, g.under, g.ground], like = [0.15 + 1.5 * t.high + (sniper ? 2 : 0), sniper ? 0 : 0.1 + 1.5 * t.under, 0.5].map((v, i) => lists[i].length ? v : 0);
  let u = rnd() * like.reduce((a, v) => a + v, 0), k = 2;
  for (let i = 0; i < 3; i++) if ((u -= like[i]) < 0) { k = i; break; }
  const l = lists[k];
  let best = l[0], top = -Infinity;
  for (let i = 0; i < 6; i++) {
    const j = l[Math.floor(rnd() * l.length)], x = n.x[j], z = n.z[j];
    let s = -0.3 * Math.abs(Math.hypot(x - b.x, z - b.z) - (sniper ? 8 : 18)) - 0.5 * Math.abs(Math.hypot(x - front.x, z - front.z) - (sniper ? 28 : 16));
    for (const a of avoid) if (Math.hypot(x - a.x, z - a.z) < 7) s -= 10;
    if (s > top) { top = s; best = j; }
  }
  return best;
}
/** Places to stand round the hill, and those of them a sentry could be put down at facing it, worked out the first time they are wanted. */
const rings = new WeakMap<Guide, { all: number[]; sentry: { i: number; x: number; z: number }[] | null }>();
/** Somewhere off the hill that looks onto it. With a sentry to put down, where `may` allows one, nearer, maybe at its very edge, and not so far below that it can't tilt up to it. -1 if none turns up. */
export function overlook(g: Guide, may: ((x: number, z: number) => boolean) | null, rnd: () => number): number {
  const n = g.nav, w = n.world, z = w.zone, far = (i: number) => Math.hypot(n.x[i] - z.x, n.z[i] - z.z), into = (i: number) => Math.atan2(n.x[i] - z.x, n.z[i] - z.z);
  const looks = (i: number) => sees(w, n.x[i], n.y[i] + 1.5, n.z[i], z.x, z.y + 1, z.z), stand = (i: number) => placeFor(w, { ...newBody(n.x[i], n.y[i], n.z[i]), ground: true }, into(i));
  let r = rings.get(g);
  if (!r) rings.set(g, r = { all: [...g.ground, ...g.up].filter(i => far(i) > 3 && far(i) < 20 && !inZone(z, n.x[i], n.y[i], n.z[i])), sentry: null });
  if (!may) {
    const l = r.all.filter(i => far(i) > 6);
    for (let i = 0; i < 12 && l.length; i++) { const k = l[Math.floor(rnd() * l.length)]; if (looks(k)) return k; }
    return -1;
  }
  // Few places on some maps will do for a sentry, so they are all found once.
  r.sentry ??= r.all.filter(i => far(i) > 4.5 && far(i) < 13 && Math.abs(n.y[i] - z.y) < 0.5 * far(i) && looks(i)).flatMap(i => { const at = stand(i); return at ? [{ i, x: at.x, z: at.z }] : []; });
  const l = r.sentry.filter(s => may(s.x, s.z));
  return l.length ? l[Math.floor(rnd() * l.length)].i : -1;
}
/** A place off to one side of the way from here to there, to go round by. -1 if it's too near to bother or there is nowhere. */
export function flank(g: Guide, b: Body, to: Spot, side: number, rnd: () => number): number {
  const dx = to.x - b.x, dz = to.z - b.z, d = Math.hypot(dx, dz), w = g.nav.world;
  if (d < 12) return -1;
  for (const s of [side, -side]) {
    const k = (0.35 + rnd() * 0.25) * s, x = clamp(b.x + dx / 2 - dz * k, -w.w / 2 + 2, w.w / 2 - 2), z = clamp(b.z + dz / 2 + dx * k, -w.d / 2 + 2, w.d / 2 - 2), i = nodeAt(g.nav, x, b.y - lieAt(w, b.x, b.z) + lieAt(w, x, z), z, 3);
    if (i >= 0 && g.good[i]) return i;
  }
  return -1;
}
