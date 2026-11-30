import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from './physics.ts';
import * as T from './track.ts';
import { turn } from '../../kit/math.ts';
import { drive } from './bot.ts';
import { predict } from './predict.ts';
import { Inbox } from '../../kit/net/inbox.ts';
import { RIDES } from './rides.ts';

const dt = 1 / 60, GO: P.Control = { x: 0, y: 1, d: false };
/** A straight 400 metres long, with nothing on it but what is asked for. */
const strip = (features: T.Feature[] = [], hills: T.TrackDef['hills'] = [], half = 6) => new T.Track({ name: '', tip: '', theme: 'suburb', half, verge: 4, hills, features, path: [[0, 0], [0, 100], [0, 200], [0, 300], [0, 400], [60, 450], [150, 400], [150, 300], [150, 200], [150, 100], [150, 0], [130, -90], [70, -120], [10, -100], [0, -50]] });
const id = (name: string) => RIDES.findIndex(r => r.name.includes(name));
const car = (t: T.Track, ride: string | number, s: number, x = 0, v = 0, n = 1, cond = 100) => { const c = P.newCar(t, n, typeof ride === 'string' ? id(ride) : ride, cond, s, x); c.vx = Math.sin(c.h) * v; c.vy = Math.cos(c.h) * v; return c; };
function run(t: T.Track, cars: P.Car[], s: number, k: P.Control | ((c: number, time: number) => P.Control) = GO) {
  const hits: P.Hit[] = [];
  for (let i = 0; i < Math.round(s * 60); i++) hits.push(...P.step(t, cars, n => (typeof k === 'function' ? k(n, i * dt) : k), i * dt, dt));
  return hits;
}
const frac = (t: T.Track, s: number) => s / t.length;

test('every ride gets up to about its own top speed, and no two drive alike', () => {
  const t = strip();
  for (const r of RIDES) { const c = car(t, r.name, 50, 0, r.top - 4); run(t, [c], 3, n => ({ ...GO, x: 0 })); assert.ok(Math.abs(P.speed(c) - r.top) < 1.6 || r.wobble, `${r.name} ${P.speed(c)}`); }
  const kinds = new Set(RIDES.map(r => [r.top, r.go, r.turn, r.grip, r.mass].join()));
  assert.equal(kinds.size, RIDES.length); assert.ok(RIDES.length >= 8);
});
test('steering turns towards the way you push, and answers quickly', () => {
  const t = strip(), c = car(t, 'Sedan', 100, 0, 22);
  run(t, [c], 0.2, { ...GO, x: 1 });
  assert.ok(c.h > 0.08 && t.locate(c.x, c.y, c.s).x > 0, `${c.h}`);
  const d = car(t, 'Sedan', 100, 0, 22); run(t, [d], 0.2, { ...GO, x: -1 });
  assert.ok(d.h < -0.08);
});
test('brakes stop, then reverse', () => {
  const t = strip(), c = car(t, 'Sedan', 100, 0, 20);
  run(t, [c], 0.8, { x: 0, y: -1, d: false }); assert.ok(P.speed(c) < 3);
  const s = c.prog; run(t, [c], 1, { x: 0, y: -1, d: false }); assert.ok(c.prog < s - 2);
});
test('a drift turns tighter, charges, and pays out on release only if held long enough', () => {
  const t = strip([], [], 50);
  const turned = (d: boolean) => { const c = car(t, 'Sedan', 100, -4, 24); run(t, [c], 0.5, { x: 1, y: 1, d }); return c.h; };
  assert.ok(turned(true) > turned(false) * 1.1);
  const go = (held: number) => { const c = car(t, 'Sedan', 60, 0, 24), hits = run(t, [c], held, (_, s) => ({ x: s < 0.2 ? 1 : -0.75, y: 1, d: true })); hits.push(...run(t, [c], 0.1)); return { c, n: hits.find(h => h.e === 'boost')?.n ?? 0 }; };
  assert.equal(go(0.3).n, 0); assert.equal(go(1).n, 1); assert.ok(go(2.1).n >= 2);
  const b = car(t, 'Sedan', 60, 0, 27.5); b.boost = 1; run(t, [b], 0.7); assert.ok(P.speed(b) > 31);
});
test('a tow pulls you along, and the ice cream truck tows furthest', () => {
  const t = strip(), top = (ahead: string | null, gap: number) => { const c = car(t, 'Sedan', 20, 0, 26), o = ahead ? car(t, ahead, 20 + gap, 0, 26, 2) : car(t, 'Sedan', 300, 0, 0, 2); for (let i = 0; i < 150; i++) { P.step(t, [c, o], n => (n === 1 ? GO : P.IDLE), 0, dt); if (ahead) Object.assign(o, { x: c.x, y: c.y + gap, vx: 0, vy: P.speed(c), s: c.s + gap }); } return P.speed(c); };
  const alone = top(null, 0);
  assert.ok(top('Sedan', 8) > alone * 1.05); assert.ok(top('Ice Cream', 20) > alone * 1.05); assert.ok(top('Sedan', 20) < alone * 1.01);
});
test('grass slows most things, and the mower not at all', () => {
  const t = strip(), on = (ride: string, x: number) => { const c = car(t, ride, 60, x, 24); run(t, [c], 2); return P.speed(c); };
  assert.ok(on('Sedan', 8.4) < on('Sedan', 0) * 0.75); assert.ok(on('Mower', 8.4) > on('Mower', 0));
});
test('uphill is slower than down', () => {
  const t = strip([], [[0, 200, 60, 8]]), up = car(t, 'Sedan', 130, 0, 26), down = car(t, 'Sedan', 215, 0, 26);
  run(t, [up], 1.4); run(t, [down], 1.4);
  assert.ok(P.speed(down) > P.speed(up) + 2);
});
test('pads push, ramps fly over blocks, slicks take your grip unless you are a bathtub', () => {
  const t0 = strip(), pad = strip([{ k: 'pad', at: frac(t0, 100), x: 0 }]), c = car(pad, 'Sofa', 80, 0, 20);
  run(pad, [c], 1.2); assert.ok(P.speed(c) > RIDES[c.ride].top * 1.1);
  const ramp = strip([{ k: 'ramp', at: frac(t0, 100), x: 0, w: 5 }, { k: 'block', at: frac(t0, 108), x: 0, r: 1 }]), d = car(ramp, 'Sedan', 80, 0, 24), hits = run(ramp, [d], 2);
  assert.ok(hits.some(h => h.e === 'ramp') && hits.some(h => h.e === 'land') && !hits.some(h => h.e === 'block'));
  const slick = strip([{ k: 'slick', at: frac(t0, 100), x: 0, r: 5 }]);
  for (const [ride, slips] of [['Sedan', true], ['Bathtub', false]] as const) assert.equal(run(slick, [car(slick, ride, 85, 0, 24)], 1).some(h => h.e === 'slick'), slips);
});
test('the repair lane mends whoever drives along it', () => {
  const t0 = strip(), t = strip([{ k: 'mend', at: frac(t0, 100), x: 3, len: 30 }]), c = car(t, 'Sedan', 90, 3, 20, 1, 30), d = car(t, 'Sedan', 90, -3, 20, 2, 30);
  const hits = run(t, [c, d], 2);
  assert.ok(c.cond > 55 && c.cond < 80, `${c.cond}`); assert.equal(d.cond, 30);
  assert.equal(hits.filter(h => h.e === 'mend').length, 1);
});
test('walls, blocks and movers hurt; a scrape does not; nobody leaves the road for good', () => {
  const t = strip(), c = car(t, 'Sedan', 100, 0, 26); c.h = 0.9; c.vx = 20; c.vy = 16;
  run(t, [c], 1); assert.ok(c.cond < 95 && c.cond > 40, `${c.cond}`); assert.ok(Math.abs(t.locate(c.x, c.y, c.s).x) < 10);
  const g = car(t, 'Sedan', 100, 8.4, 24); run(t, [g], 2, { x: 0.15, y: 1, d: false }); assert.equal(g.cond, 100);
  const b = strip([{ k: 'block', at: frac(t, 130), x: 0, r: 1 }]), d = car(b, 'Sedan', 100, 0, 26); run(b, [d], 2); assert.ok(d.cond < 85);
  const m = strip([{ k: 'mover', at: frac(t, 130), reach: 0.1, period: 4, r: 1 }]), e = car(m, 'Sofa', 100, 0, 26), s = car(m, 'Crisis', 100, 0, 26); run(m, [e], 2); run(m, [s], 2);
  assert.ok(e.cond > s.cond + 15);
});
test('a battered ride is slower but still worth driving, and hitting zero spins it once', () => {
  assert.equal(P.spirit(100), 1); assert.ok(P.spirit(0) > 0.8 && P.spirit(0) < 0.9 && P.spirit(50) < 0.96);
  const t = strip(), c = car(t, 'Sedan', 100, 0, 26, 1, 3); c.h = 0.9; c.vx = 20; c.vy = 16;
  const hits = run(t, [c], 4);
  assert.equal(c.cond, 0); assert.equal(hits.filter(h => h.e === 'wreck').length, 1);
});
test('a crash pushes and hurts the lighter one more, and the order of cars makes no difference', () => {
  const t = strip(), go = (flip: boolean) => { const a = car(t, 'Hearse', 100, 0, 27, 1), b = car(t, 'Cart', 106, 0.2, 8, 2); run(t, flip ? [b, a] : [a, b], 0.6, P.IDLE); return [a, b]; };
  const [a, b] = go(false), [p, q] = go(true);
  assert.ok(100 - b.cond > (100 - a.cond) * 2); assert.ok(b.vy > 14);
  assert.ok(Math.abs(a.y - p.y) < 1e-6 && Math.abs(b.y - q.y) < 1e-6);
});
test('crossing the line finishes once, and finishers touch nobody', () => {
  const t = strip(), c = car(t, 'Sedan', t.length - 10, 0, 26), d = car(t, 'Sedan', t.length - 18, 0, 5, 2);
  c.prog = t.length - 10; d.prog = t.length - 18;
  const hits = run(t, [c, d], 4);
  assert.equal(hits.filter(h => h.e === 'finish').length, 2); assert.ok(!hits.some(h => h.e === 'bump'));
  assert.equal(c.life, 'in');
});
test('driving backwards over the line is no lap, and the stuck are put back', () => {
  const t = strip(), c = car(t, 'Sedan', 20, 0, 0); c.h = Math.PI;
  run(t, [c], 2.5); assert.ok(c.prog < 10 && c.life === 'run');
  const s = car(t, 'Sedan', 100, 9, 0); s.h = Math.PI / 2;
  assert.ok(run(t, [s], 5).some(h => h.e === 'rescue')); assert.ok(Math.abs(turn(s.h)) < 0.3);
});
test('running ahead with a delay lands exactly where the server does', () => {
  const t = strip([{ k: 'pad', at: 0.06, x: 0 }]), mine = predict(1, () => t), server = [car(t, 'Bathtub', 20, 0, 10), car(t, 'Sedan', 30, 1, 10, 2)], box = new Inbox(P.IDLE), wire: { at: number; m: ReturnType<typeof mine.send> }[] = [], back: { at: number; cars: typeof mine.bodies; t: number; ack: number }[] = [];
  let last = P.IDLE, time = 0;
  mine.snap(server.map(c => ({ ...c, k: P.IDLE })), 0, 0, true);
  for (let i = 0; i < 240; i++) {
    const k = { x: Math.sin(i / 20) > 0 ? 0.4 : -0.4, y: 1, d: i % 80 > 50 }, sent = mine.send(k);
    mine.run(sent); wire.push({ at: i + 6, m: sent });
    while (wire[0]?.at <= i) { const { seq, ...c } = wire.shift()!.m; box.push(seq, c); }
    if (i >= 6) { last = box.next(); time += dt; P.step(t, server, n => (n === 1 ? last : GO), time, dt); back.push({ at: i + 6, cars: server.map(c => ({ ...c, k: c.id === 1 ? last : GO })), t: time, ack: box.ack }); }
    while (back[0]?.at <= i) { const b = back.shift()!; mine.snap(b.cars, b.t, b.ack, true); }
    if (i > 30) assert.ok(Math.hypot(mine.off.get(1)!.x, mine.off.get(1)!.y) < 0.3, `corrected at ${i}`);
    mine.off.fade(dt);
  }
  box.push(5, GO); box.push('x', GO); box.push(NaN, GO); // stale and bad ones are ignored
});
test('a full grid of robots all get round', () => {
  const t = strip(), cars = Array.from({ length: 8 }, (_, i) => car(t, i, -5 - i * 4, i % 2 ? 3 : -3, 0, i + 1));
  for (let i = 0; i < 60 * 70 && cars.some(c => c.life === 'run'); i++) { const ks = cars.map(c => drive(t, c, cars, i * dt, 0.75)); P.step(t, cars, n => ks[n - 1], i * dt, dt); }
  assert.ok(cars.every(c => c.life === 'in'));
});
