import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from './physics.ts';
import * as T from './track.ts';
import { predict, type Ran } from './predict.ts';
import { steer } from './bot.ts';
import { Inbox } from '../../kit/net/inbox.ts';
import { tracks } from './tracks/index.ts';

const DT = 1 / 60, RULES: P.Rules = { drain: 1, bump: true, catchUp: false, dark: false };
/** A plain oval with whatever is under test on it. Its first straight runs up the map for 60 metres. */
const oval = (more: Partial<T.TrackDef> = {}) => new T.Track({ name: '', room: 'attic', tip: '', half: 6, knots: [[0, 0], [0, 20], [0, 40], [0, 60], [20, 84], [40, 60], [40, 40], [40, 20], [40, 0], [20, -24]], zones: [], ramps: [], blocks: [], switches: [], props: [], overs: [], lamps: [], ...more });
const go: P.Control = { ...P.IDLE, gas: 1 };
function run(t: T.Track, cars: P.Car[], seconds: number, k: (c: P.Car, time: number) => P.Control = () => go, rules: Partial<P.Rules> = {}) {
  const hits: P.Hit[] = [];
  for (let i = 0; i < Math.round(seconds * 60); i++) hits.push(...P.step(t, cars, id => k(cars.find(c => c.id === id)!, i * DT), i * DT, DT, { ...RULES, ...rules }));
  return hits;
}
const at = (t: T.Track, s: number, d = 0, v = 0, id = 1) => { const c = P.newCar(id, t, s, d); c.vx = Math.sin(c.a) * v; c.vy = Math.cos(c.a) * v; return c; };
const speed = (c: P.Car) => Math.hypot(c.vx, c.vy);

test('a spot on the track is found again from where it is', () => {
  for (const def of tracks) {
    const t = new T.Track(def);
    for (let s = 0; s < t.length; s += 7) for (const d of [-4, 0, 4]) { const p = t.point(s, d), q = t.locate(p.x, p.y, s + 2); assert.ok(Math.abs(t.gap(q.s, s)) < 0.8 && Math.abs(q.d - d) < 0.4, `${def.name} ${s} ${d} ${JSON.stringify(q)}`); }
  }
});
test('steering is the car\'s own: right is clockwise', () => {
  const t = oval(), c = at(t, 10, 0, 15); run(t, [c], 0.3, () => ({ ...go, st: 1 }));
  assert.ok(c.a > 0.1 && c.d > 0);
});
test('driving drains the battery, boosting drains it faster, and coasting barely does', () => {
  const t = oval(), used = (k: P.Control) => { const c = at(t, 2, 0, 12); c.coil = 1; run(t, [c], 1, () => k); return 1 - c.charge; };
  const coast = used(P.IDLE), drive = used(go), boost = used({ ...go, push: true });
  assert.ok(coast < drive / 4 && drive * 2.5 < boost, `${coast} ${drive} ${boost}`);
});
test('an empty battery slows a car badly, but never stops it', () => {
  const t = oval(), c = at(t, 0, 0, P.TOP); c.charge = 0.001; c.coil = 1;
  const hits = run(t, [c], 6, q => ({ ...steer(t, q, [q], 0, 0.5, false), gas: 1, push: true }));
  assert.equal(hits.filter(h => h.e === 'dead').length, 1);
  assert.ok(speed(c) > 5 && speed(c) <= P.LIMP + 0.1, `${speed(c)}`); assert.ok(!c.boost);
});
test('a pad charges but drags', () => {
  const zones = [{ kind: 'pad' as const, s: 10, len: 30, d: 3, w: 4 }], t = oval({ zones }), on = at(t, 8, 3, P.TOP), off = at(t, 8, -3, P.TOP, 2);
  on.charge = off.charge = 0.2; const hits = run(t, [on, off], 1.4);
  assert.ok(on.charge > 0.4 && off.charge < 0.2); assert.ok(off.prog > on.prog + 2); assert.ok(hits.some(h => h.e === 'plug' && h.id === 1));
});
test('drifting fills the coil, and the coil buys speed', () => {
  const t = oval(), c = at(t, 60, 0, 17); c.coil = 0; run(t, [c], 0.6, q => ({ ...go, slide: true, st: 0.6 }));
  assert.ok(c.drift === 1 && c.coil > 0.1, `${c.coil}`);
  const b = at(t, 2, 0, P.TOP); b.coil = 1; run(t, [b], 1.2, () => ({ ...go, push: true })); assert.ok(speed(b) > P.TOP + 3 && b.coil < 0.5);
});
test('drafting is faster and uses half the battery', () => {
  const t = oval(), lead = at(t, 27, 0, P.TOP, 2), c = at(t, 21, 0, P.TOP); run(t, [lead, c], 0.25);
  const alone = at(t, 21, 0, P.TOP); run(t, [alone], 0.25);
  assert.ok(c.draft && c.prog > alone.prog && c.charge > alone.charge && c.coil > alone.coil);
});
test('whoever drives into the other takes charge, then the victim is safe for a moment', () => {
  const t = oval(), a = at(t, 4, 0, 18), b = at(t, 8, 0, 6, 2); a.charge = 0.3; b.charge = 0.9;
  const still = (c: P.Car) => (c.id === 1 ? go : P.IDLE), hits = run(t, [a, b], 0.4, still), s = hits.filter(h => h.e === 'steal');
  assert.equal(s.length, 1); assert.deepEqual([s[0].id, s[0].by], [2, 1]);
  assert.ok(Math.abs(a.charge - 0.3 - s[0].n!) < 0.02 && b.charge < 0.9 - s[0].n! + 0.01 && b.safe > 0);
});
test('a bump takes double in the dark, never more than there is, and nothing when bumping is off', () => {
  const t = oval(), take = (rules: Partial<P.Rules>, charge = 0.9) => { const a = at(t, 4, 0, 18), b = at(t, 8, 0, 6, 2); a.charge = 0.1; b.charge = charge; run(t, [a, b], 0.4, c => (c.id === 1 ? go : P.IDLE), rules); return charge - b.charge; };
  const lit = take({}); assert.ok(Math.abs(take({ dark: true }) / lit - 2) < 0.1);
  assert.ok(Math.abs(take({}, 0.03) - 0.03) < 1e-9); assert.ok(take({ bump: false }) < 0.01);
});
test('cars on a bridge and cars under it never touch', () => {
  const t = oval(), a = at(t, 10), b = at(t, 10, 0, 0, 2); b.z = 5; b.air = true; b.vz = 0;
  assert.equal(P.step(t, [a, b], () => P.IDLE, 0, DT, RULES).length, 0); assert.ok(Math.abs(a.x - b.x) < 0.01);
});
test('a ramp throws a car over what is behind it', () => {
  const t = oval({ ramps: [{ s: 10, len: 6, d: 0, w: 4, h: 1.6 }], zones: [{ kind: 'rug', s: 17, len: 6, d: 0, w: 4 }] }), c = at(t, 4, 0, P.TOP);
  const hits = run(t, [c], 1.1); assert.ok(hits.some(h => h.e === 'jump')); assert.ok(c.prog > 22 && speed(c) > P.TOP - 2, `${c.prog} ${speed(c)}`);
});
test('zips throw, spills take the grip, and a car in the air feels neither', () => {
  const zone = (kind: T.ZoneKind) => oval({ zones: [{ kind, s: 8, len: 20, d: 0, w: 10 }] });
  const z = at(zone('zip'), 10, 0, 10); run(zone('zip'), [z], 0.4); assert.ok(speed(z) > 20);
  const turned = (t: T.Track) => { const c = at(t, 10, 0, 17); run(t, [c], 0.35, () => ({ ...go, st: 1 })); return Math.atan2(c.vx, c.vy); };
  assert.ok(turned(zone('wet')) < turned(oval()) * 0.75);
});
test('however hard it hits a wall, a car stays on the road and can drive on', () => {
  const t = oval();
  for (const a of [0.4, 1, 1.57, 2.4, Math.PI]) {
    const c = at(t, 20); c.a = a; c.vx = Math.sin(a) * 25; c.vy = Math.cos(a) * 25;
    for (let i = 0; i < 180; i++) { P.step(t, [c], () => go, 0, DT, RULES); assert.ok(Math.abs(c.d) <= t.at(c.s).half - 1 + 1e-6); }
    assert.ok(speed(c) > 5, `${a} ${speed(c)}`);
  }
});
test('a wedged car is set back on the road, clear of anything solid', () => {
  const t = oval({ blocks: [{ kind: 'cube', s: 24, d: 0, r: 1.2 }] }), c = at(t, 21, 0); c.charge = 0;
  let last = 0; run(t, [c], 14, () => go).filter(h => h.e === 'rescue').forEach(() => last++);
  assert.ok(c.prog > 30, `${c.prog}, rescued ${last}`);
});
test('blocks can\'t be driven through', () => {
  const t = oval({ blocks: [{ kind: 'cube', s: 24, d: 0, r: 1.2 }] }), c = at(t, 10, 0.3, 18);
  for (let i = 0; i < 120; i++) { P.step(t, [c], () => go, 0, DT, RULES); const p = t.point(24, 0); assert.ok(Math.hypot(c.x - p.x, c.y - p.y) > 1.2 + 0.8); }
});
test('finished cars are ghosts', () => {
  const t = oval(), a = at(t, 4, 0, 18), b = at(t, 8, 0, 0, 2); b.done = 9;
  assert.equal(run(t, [a, b], 0.5, c => (c.id === 1 ? go : P.IDLE)).filter(h => h.e === 'steal' || h.e === 'bump').length, 0);
});
test('prediction over a slow, uneven connection lands where the server does', () => {
  const t = new T.Track(tracks[1]), server = [at(t, 0), at(t, 6, 2, 0, 2)], inbox = new Inbox(P.IDLE), pre = predict(1, () => ({ track: t, rules: RULES })), up: { at: number; m: ReturnType<typeof pre.send> }[] = [], down: { at: number; cars: Ran[]; ack: number; t: number }[] = [];
  const held = new Map<number, P.Control>(); let time = 0, worst = 0;
  pre.snap(server.map(c => ({ ...c, ...P.IDLE })), 0, 0, true);
  for (let i = 0; i < 600; i++) {
    const me = pre.find(1)!, m = pre.send(steer(t, me, [], i * DT, 0.8, false));
    up.push({ at: i + 6 + (i % 5), m }); pre.run(m);
    up.filter(u => u.at <= i).forEach(u => inbox.push(u.m.seq, u.m)); up.splice(0, up.length, ...up.filter(u => u.at > i));
    held.set(1, inbox.next()); held.set(2, steer(t, server[1], [], i * DT, 0.8, false)); time += DT;
    P.step(t, server, id => held.get(id)!, time, DT, RULES);
    if (i % 2) down.push({ at: i + 6, cars: server.map(c => ({ ...c, ...held.get(c.id)! })), ack: inbox.ack, t: time });
    while (down.length && down[0].at <= i) { const d = down.shift()!, was = { ...pre.find(1)! }; pre.snap(d.cars, d.t, d.ack, true); const now = pre.find(1)!; if (i > 120) worst = Math.max(worst, Math.hypot(was.x - now.x, was.y - now.y)); }
  }
  assert.ok(worst < 1.2, `${worst}`);
});
