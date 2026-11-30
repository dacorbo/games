import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from './course.ts';
import * as P from './physics.ts';
import { landing } from './bot.ts';
import { Predictor, type Ran } from './predict.ts';

const RULES: P.Rules = { slide: 1, ram: true, catchUp: false };
const road = (more: Partial<C.CourseDef> = {}) => C.build(C.defineCourse({ name: '', tip: '', theme: 'autumn', length: 900, ground: [[0, 0], [900, 0]], routes: [], ramps: [], features: [], ...more }));
function setup(c: C.Course, ...starts: [x: number, lane: number, v?: number][]) {
  const w: P.World = { cars: starts.map(([x, lane, v = 0], i) => ({ ...P.newCar(i + 1, c, x, lane), vx: v })), coffins: starts.map((_, i) => P.newCoffin(i + 1)) };
  const hits: P.Hit[] = [];
  const run = (s: number, k: (id: number, t: number) => Partial<P.Control> = () => ({}), rules = RULES) => { for (let i = 0; i < Math.round(s * 60); i++) hits.push(...P.step(c, w, id => ({ ...P.IDLE, ...k(id, i / 60) }), 1 / 60, rules)); };
  return { w, hits, run, car: w.cars[0], got: (e: P.Bump) => hits.filter(h => h.e === e).length };
}
const gas = () => ({ dx: 1 });

test('gas, brake and reverse', () => {
  const { run, car } = setup(road(), [100, 1]);
  run(8, gas); assert.ok(car.vx > 19 && car.vx <= P.TOP + 0.01);
  run(1.5, () => ({ dx: -1 })); assert.ok(car.vx <= 0);
  run(2, () => ({ dx: -1 })); assert.ok(car.vx < -6 && car.vx >= -P.REVERSE - 0.01);
});
test('setting off smoothly on the flat never loses a coffin', () => { const { run, got } = setup(road(), [40, 1]); run(10, gas); assert.equal(got('drop'), 0); });
test('accelerating and climbing slide it to the doors, braking slides it to the driver', () => {
  const a = setup(road(), [40, 1]); a.run(0.8, gas); assert.ok(a.car.b < -0.4);
  const b = setup(road(), [40, 1, 20]); b.run(0.6, () => ({ dx: -1 })); assert.ok(b.car.b > 0.4);
  const hill = setup(road({ ground: [[0, 0], [60, 0], [140, 34], [900, 34]] }), [62, 1, 12]); hill.run(1.6, gas);
  const flat = setup(road(), [62, 1, 12]); flat.run(1.6, gas);
  assert.ok(hill.car.b < flat.car.b - 0.3);
});
test('a candle up a steep hill loses the coffin, easing off keeps it', () => {
  const c = road({ ground: [[0, 0], [60, 0], [160, 42], [900, 42]] });
  const fast = setup(c, [58, 1, 18]); fast.run(3, (_, t) => ({ dx: 1, f: t > 0.3 })); assert.equal(fast.got('drop'), 1);
  const easy = setup(c, [58, 1, 18]); easy.run(3, () => ({ dx: easy.car.b < -0.5 ? 0 : 1 })); assert.equal(easy.got('drop'), 0);
});
test('a candle is used up, and only one at a time', () => {
  const { run, car, got } = setup(road(), [40, 1, 15]);
  run(0.5, () => ({ dx: 1, f: true })); assert.equal(got('boost'), 1); assert.equal(car.candles, 0); assert.ok(car.vx > P.TOP);
  run(2, (_, t) => ({ dx: 1, f: t % 0.2 < 0.1 })); assert.equal(got('boost'), 1);
});
test('lanes change one at a time, on the ground, and stop at the edges', () => {
  const { run, car } = setup(road(), [40, 1, 10]);
  run(0.1, () => ({ dy: -1 })); run(0.5); assert.equal(car.lane, 0);
  run(1, () => ({ dy: -1 })); assert.equal(car.lane, 0);
  run(2, () => ({ dy: 1 })); assert.equal(car.lane, 3);
  Object.assign(car, { air: 0.1, z: 5, vz: 2 }); run(0.2, () => ({ dy: -1 })); assert.equal(car.to, 3);
});
test('a lane too far up can be dropped out of but not climbed into', () => {
  const c = road({ ground: [[0, 0], [60, 5], [300, 5], [900, 5]], routes: [{ name: '', look: 'cut', lanes: [2, 3], line: [[60, 5], [80, 0], [280, 0], [300, 5]] }] });
  const up = setup(c, [120, 2, 10]); up.run(0.5, () => ({ dy: -1 })); assert.equal(up.car.lane, 2); assert.ok(up.got('blocked'));
  const down = setup(c, [120, 1, 10]); down.run(0.1, () => ({ dy: 1 })); down.run(2); assert.equal(down.car.lane, 2); assert.ok(down.car.z < 0.5);
});
test('landing level is clean and earns a candle, landing on the nose is not', () => {
  const c = road({ ramps: [[80, [1], 2.2]] });
  const good = setup(c, [60, 1, 19]); good.car.candles = 0;
  good.run(4, () => { const l = good.car.air ? landing(c, good.car) : null, d = l ? P.turned(l.a - good.car.a - good.car.w * Math.min(0.3, l.t)) : 0; return { dx: !l ? 1 : Math.abs(d) < 0.05 ? 0 : d > 0 ? -1 : 1 }; });
  assert.equal(good.got('clean'), 1); assert.equal(good.car.candles, 1); assert.equal(good.got('drop'), 0);
  const bad = setup(c, [60, 1, 19]); bad.run(4, gas); assert.equal(bad.got('clean'), 0); assert.ok(bad.got('land') + bad.got('crash'));
});
test('the back of a ramp is a wall', () => { const { run, car } = setup(road({ ramps: [[80, [1]]] }), [96, 1]); run(6, () => ({ dx: -1 })); assert.ok(car.x > 88); });
test('mud slows, petals throw forward, logs and graves jolt', () => {
  const mud = setup(road({ features: [['mud', 60, [1], 30]] }), [50, 1, 18]); mud.run(1.6, gas); assert.ok(mud.car.vx < P.MUD + 2);
  const petals = setup(road({ features: [['petals', 60, [1], 5]] }), [50, 1, 18]); petals.run(1, gas); assert.ok(petals.car.vx > P.TOP);
  for (const kind of ['log', 'grave'] as const) { const q = setup(road({ features: [[kind, 60, [1], 2]] }), [50, 1, 18]); q.run(1, gas); assert.equal(q.got(kind), 1); assert.ok(q.car.vx < 18); const miss = setup(road({ features: [[kind, 60, [1], 2]] }), [50, 2, 18]); miss.run(1, gas); assert.equal(miss.got(kind), 0); }
});
test('following in someone\'s lane is faster', () => {
  const { run, car } = setup(road(), [50, 1, 20], [58, 1, 20]); run(2, gas); assert.equal(car.draft, 1); assert.ok(car.vx > P.TOP);
  const other = setup(road(), [50, 1, 20], [58, 2, 20]); other.run(2, gas); assert.equal(other.car.draft, 0);
});
test('a hard ram from behind throws the coffin out of the one in front, not the rammer', () => {
  const { run, w, got } = setup(road(), [50, 1, 24], [56, 1, 6]);
  w.cars[1].slip = 0.5; run(1); assert.ok(got('ram')); assert.equal(w.cars[1].coffin, 0); assert.equal(w.cars[0].coffin, 1);
  const off = setup(road(), [50, 1, 24], [56, 1, 6]); off.run(1, () => ({}), { ...RULES, ram: false }); assert.equal(off.got('ram'), 0);
});
test('changing lanes into someone shoves them over, or bounces off at the edge', () => {
  const mid = setup(road(), [50, 1, 10], [51, 2, 10]); mid.run(0.1, id => (id === 1 ? { dy: 1 } : {})); mid.run(1); assert.deepEqual(mid.w.cars.map(q => q.lane), [2, 3]); assert.equal(mid.got('shove'), 1);
  const edge = setup(road(), [50, 2, 10], [51, 3, 10]); edge.run(0.1, id => (id === 1 ? { dy: 1 } : {})); edge.run(1); assert.deepEqual(edge.w.cars.map(q => q.lane), [2, 3]);
});
test('a dropped coffin slides down the road, and stopping beside it loads it, strapped in', () => {
  const c = road(), { run, w, car, got, hits } = setup(c, [50, 1, 18]);
  P.drop(c, w, car, hits); assert.equal(w.coffins[0].by, 0);
  run(5); assert.ok(w.coffins[0].x > 60);
  car.x = w.coffins[0].x - 2; car.vx = 12; run(0.1); assert.equal(got('load'), 0);
  car.vx = 0; car.x = w.coffins[0].x - 2; run(0.8); assert.equal(got('load'), 1); assert.equal(car.coffin, 1); assert.ok(car.safe > 0);
});
test('coffins toboggan down hills and settle at the bottom', () => {
  const c = road({ ground: [[0, 30], [60, 30], [120, 0], [900, 0]] }), { run, w, car, hits } = setup(c, [70, 1]);
  P.drop(c, w, car, hits); car.x = 400; run(12); assert.ok(w.coffins[0].x > 110); assert.equal(w.coffins[0].v, 0);
});
test('a coffin on the far side of a hill rolls back, and can be backed up to', () => {
  const c = road({ ground: [[0, 0], [60, 0], [140, 34], [900, 34]] }), { run, w, car, hits } = setup(c, [110, 1, 12]);
  P.drop(c, w, car, hits); Object.assign(w.coffins[0], { v: 0 }); run(2, gas); run(16, () => { const d = w.coffins[0].x - car.x; return { dx: Math.abs(d) < 3 ? (car.vx < -1 ? 1 : 0) : d < 0 ? -1 : 1 }; });
  assert.ok(w.coffins[0].x < 100); assert.equal(car.coffin, 1);
});
test('someone else\'s coffin is theirs alone at first, then anyone empty may take it, and full hearses may not', () => {
  const c = road(), { run, w, hits } = setup(c, [50, 1], [300, 1], [51, 3]);
  P.drop(c, w, w.cars[1], hits); Object.assign(w.coffins[1], { x: 51, z: 0, v: 0, vz: 0 });
  w.cars[0].coffin = 0; w.coffins[0].by = 99;
  run(2); assert.equal(w.cars[0].coffin, 0);
  run(2.5); assert.equal(w.cars[0].coffin, 2);
  const full = setup(c, [50, 1], [300, 1]); P.drop(c, full.w, full.w.cars[1], full.hits); Object.assign(full.w.coffins[1], { x: 51, z: 0, v: 0, vz: 0, t: 9 }); full.run(2); assert.equal(full.w.cars[0].coffin, 1); assert.equal(full.w.coffins[1].by, 0);
});
test('with the wrong coffin aboard, stopping at your own swaps them', () => {
  const { run, w } = setup(road(), [50, 1], [300, 1]);
  w.cars[0].coffin = 2; w.coffins[1].by = 1; w.cars[1].coffin = 0; Object.assign(w.coffins[0], { by: 0, x: 51, lane: 1, t: 9 });
  run(1); assert.equal(w.cars[0].coffin, 1); assert.equal(w.coffins[1].by, 0); assert.ok(Math.abs(w.coffins[1].x - 51) < 1);
});
test('the order of hearses never changes what happens, apart from who bumps whom', () => {
  const c = road({ ground: [[0, 0], [80, 0], [100, 6], [120, 0], [900, 0]] }), go = (flip: boolean) => { const s = setup(c, [50, 1, 12], [60, 2, 14]); if (flip) s.w.cars.reverse(); s.run(4, gas); return [...s.w.cars].sort((a, b) => a.id - b.id); };
  assert.deepEqual(go(false), go(true));
});
test('prediction: a coffin only comes out when the server says so, and starts from where its hearse is drawn', () => {
  const c = road(), me = new Predictor(1), car = { ...P.newCar(1, c, 100, 1), ...P.IDLE, vx: 20, b: -1.1, slip: 1 }, box = P.newCoffin(1);
  const see = (q: Ran, f: P.Coffin, ack: number) => me.snap(c, [q], [f], ack, RULES);
  see(car, box, 0); me.send(P.IDLE); me.tick(c, P.IDLE, RULES);
  assert.equal(me.loose(me.coffins[0]), false); assert.equal(me.shown(me.cars[0]).coffin, 1);
  const w: P.World = { cars: [{ ...car }], coffins: [{ ...box }] }; P.step(c, w, () => P.IDLE, 1 / 60, RULES);
  for (let i = 0; i < 18; i++) { me.send(P.IDLE); me.tick(c, P.IDLE, RULES); }
  me.off.set(1, { x: -1.5, z: 0, a: 0, lane: 0 });
  see({ ...w.cars[0], ...P.IDLE }, w.coffins[0], 1);
  const q = me.cars[0], f = me.coffins[0]; assert.ok(me.loose(f)); assert.equal(me.shown(q).coffin, 0);
  assert.ok(Math.abs(f.x + me.boxOff.get(1)!.x - (q.x + me.off.get(1)!.x - 2)) < 1e-6);
});
test('prediction: with lag and no surprises, the browser and the server agree', () => {
  const c = road({ ground: [[0, 0], [80, 0], [100, 7], [125, 0], [900, 0]], ramps: [[200, [1]]], features: [['petals', 150, [1], 5]] });
  const server: P.World = { cars: [P.newCar(1, c, 40, 1)], coffins: [P.newCoffin(1)] }, me = new Predictor(1), mail: { at: number; k: P.Control & { seq: number } }[] = [], views: { at: number; cars: Ran[]; coffins: P.Coffin[]; ack: number }[] = [];
  let ack = 0, k: P.Control = P.IDLE, worst = 0;
  me.snap(c, server.cars.map(q => ({ ...q, ...P.IDLE })), server.coffins, 0, RULES);
  const past = new Map<number, number>();
  for (let t = 0; t < 900; t++) {
    const want = { dx: t % 200 < 170 ? 1 : -1, dy: 0, f: t % 150 < 5 }, sent = me.send(want);
    me.tick(c, want, RULES); past.set(sent.seq, me.cars[0].x); mail.push({ at: t + 9, k: sent });
    while (mail[0]?.at <= t) { const m = mail.shift()!; k = m.k; ack = m.k.seq; P.step(c, server, () => k, 1 / 60, RULES); views.push({ at: t + 9, cars: structuredClone(server.cars).map(q => ({ ...q, ...k })), coffins: structuredClone(server.coffins), ack }); }
    while (views[0]?.at <= t) { const v = views.shift()!; worst = Math.max(worst, Math.abs(v.cars[0].x - past.get(v.ack)!)); me.snap(c, v.cars, v.coffins, v.ack, RULES); }
  }
  assert.ok(worst < 1e-6, `${worst}`);
});
