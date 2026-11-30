import test from 'node:test';
import assert from 'node:assert/strict';
import { angle, seeded, turn } from '../math.ts';
import { Ahead } from './ahead.ts';
import { Predictor } from './predictor.ts';
import { Smooth } from './smooth.ts';

// A toy world, so what is compared is the bookkeeping. One body is ours, the other goes by what was last heard of it.
type K = { dx: number; dy: number };
type Car = { id: number; x: number; y: number; z: number; a: number; out: boolean };
const drive = (cars: Car[], k: K) => { for (const c of cars) { const g = c.id === 1 ? k : { dx: 0.3, dy: -0.2 }; c.a += g.dx * 0.3; c.x += Math.sin(c.a) * g.dy; c.y += Math.cos(c.a) * g.dy; c.z = Math.max(0, c.z + g.dx * 0.1); } };
const AHEAD = 45;

// As Short Circuit, Hand-Me-Downs and Repo Derby had it, but for how an angle wraps and what counts as a jump.
class Was {
  cars: Car[] = []; seq = 0;
  off = new Map<number, { x: number; y: number; z: number; a: number }>();
  pending: (K & { seq: number })[] = [];
  wrap: (o: number, w: number, c: number) => number; deep: boolean;
  constructor(wrap: (o: number, w: number, c: number) => number, deep: boolean) { this.wrap = wrap; this.deep = deep; }
  snap(cars: readonly Car[], ack: number, going: boolean) {
    const was = new Map(this.cars.map(c => [c.id, c]));
    this.cars = cars.map(c => ({ ...c }));
    this.pending = this.pending.filter(p => p.seq > ack);
    if (going) for (const p of this.pending) drive(this.cars, p);
    for (const c of this.cars) {
      const w = was.get(c.id), o = this.off.get(c.id) ?? { x: 0, y: 0, z: 0, a: 0 };
      if (!w || w.out || c.out) { this.off.delete(c.id); continue; }
      const n = { x: o.x + w.x - c.x, y: o.y + w.y - c.y, z: o.z + w.z - c.z, a: this.wrap(o.a, w.a, c.a) };
      this.off.set(c.id, (this.deep ? Math.hypot(n.x, n.y, n.z) : Math.hypot(n.x, n.y)) > 6 ? { x: 0, y: 0, z: 0, a: 0 } : n);
    }
  }
  tick(k: K) { if (this.pending.length >= AHEAD) return false; drive(this.cars, k); return true; }
  send(k: K) { const p = { ...k, seq: ++this.seq }; this.pending.push(p); if (this.pending.length > AHEAD) this.pending.shift(); return p; }
  fade(dt: number) { const k = Math.exp(-dt * 11); for (const o of this.off.values()) { o.x *= k; o.y *= k; o.z *= k; o.a *= k; } }
}
const kinds = {
  'Short Circuit': { deep: false, angle: (o: number, w: number, c: number) => turn(o + w - c), option: undefined },
  'Hand-Me-Downs': { deep: false, angle: (o: number, w: number, c: number) => o + angle(w - c), option: (o: number, w: number, c: number) => o + angle(w - c) },
  'Repo Derby': { deep: true, angle: (o: number, w: number, c: number) => angle(o + w - c), option: (o: number, w: number, c: number) => angle(o + w - c) },
};
for (const [name, kind] of Object.entries(kinds)) test(`predicting and smoothing come out as they did in ${name}`, () => {
  let held = 0, jumps = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const r = seeded(seed), was = new Was(kind.angle, kind.deep), now = new Predictor<K>();
    const smooth = { axes: ['x', 'y', 'z', 'a'] as const, angles: ['a'] as const, angle: kind.option, jump: 6, across: kind.deep ? (['x', 'y', 'z'] as const) : (['x', 'y'] as const), rate: 11 };
    const off = new Smooth(smooth);
    const both = new Ahead({ step(cars: Car[], k: K) { drive(cars, k); return [1]; }, smooth, shown: c => !c.out });
    const server: Car[] = [1, 2].map(id => ({ id, x: id, y: 0, z: 0, a: 0, out: false }));
    let cars: Car[] = [], ack = 0;
    const lag = Math.floor(r() * 60), log: K[] = [];
    for (let t = 0; t < 400; t++) {
      const k = { dx: Math.floor(r() * 3) - 1, dy: r() }, sent = was.send(k);
      assert.deepEqual(now.send(k), sent);
      const also = both.send(k);
      assert.deepEqual(also, sent);
      log.push(k);
      const moved = was.tick(sent);
      assert.equal(!now.full, moved);
      if (moved) drive(cars, sent); else held++;
      assert.equal(both.run(also).length, +moved);
      if (t % 2 === 0 && t >= lag) {
        while (ack <= t - lag) drive(server, r() < 0.02 ? { dx: 0, dy: 0 } : log[ack++] ?? { dx: 0, dy: 0 });
        if (r() < 0.03) server[1].out = !server[1].out;
        if (r() < 0.02) { server[0].x += 9; jumps++; }
        const going = r() > 0.05, seen = server.filter(c => c.id === 1 || t % 90 > 10);
        was.snap(seen, ack, going);
        const before = cars;
        cars = seen.map(c => ({ ...c }));
        now.snap(ack, going ? p => drive(cars, p) : null);
        off.shiftAll(before, cars, c => !c.out);
        both.snap(seen, t, ack, going);
      }
      was.fade(1 / 60); off.fade(1 / 60); both.off.fade(1 / 60);
      assert.deepEqual(both.bodies, cars);
      for (const c of cars) assert.deepEqual(both.off.get(c.id), off.get(c.id));
      assert.deepEqual(cars, was.cars); assert.deepEqual(now.pending, was.pending);
      for (const c of cars) assert.deepEqual({ ...off.get(c.id) }, was.off.get(c.id) ?? { x: 0, y: 0, z: 0, a: 0 });
    }
  }
  assert.ok(held > 20 && jumps > 20);
});

test('Saturday Field: a control too many is kept but not run, and the correction alone decides a jump', () => {
  const p = new Predictor<{ n: number }>(), ran: number[] = [];
  for (let n = 1; n <= 60; n++) { const late = p.full; p.send({ n }); if (!late) ran.push(n); }
  assert.equal(ran.length, AHEAD);
  assert.deepEqual([p.pending.length, p.pending[0].seq, p.seq], [AHEAD, 16, 60]);
  const s = new Smooth({ axes: ['x', 'y', 'z'], far: (_, m) => Math.hypot(m.x, m.y, m.z) > 3, rate: 12 }), o = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < 3; i++) s.shift(1, { ...o, x: 2 }, o);
  assert.equal(s.get(1).x, 6);
  s.shift(1, { ...o, z: 3.1 }, o);
  assert.deepEqual({ ...s.get(1) }, o);
});
test('Last Cage Up: nothing is sent once it is too far behind', () => {
  const p = new Predictor<{ dx: number }>();
  let sent = 0;
  for (let i = 0; i < 80; i++) if (!p.full) { p.send({ dx: 1 }); sent++; }
  assert.deepEqual([sent, p.seq, p.pending.length], [AHEAD, AHEAD, AHEAD]);
});
test('the games that guess without end keep a longer list, and number what they don’t keep', () => {
  const p = new Predictor<{ dx: number }>(120);
  p.send({ dx: 1 }, false);
  for (let i = 0; i < 130; i++) p.send({ dx: i });
  assert.deepEqual([p.seq, p.pending.length, p.pending[0].seq], [131, 120, 12]);
  const ran: number[] = [];
  p.snap(129, k => ran.push(k.seq));
  assert.deepEqual(ran, [130, 131]);
  p.clear(); p.snap(0, () => assert.fail());
});
test('Dead Weight: a load may jump by turning too far', () => {
  const s = new Smooth({ axes: ['x', 'y', 'a'], far: o => Math.hypot(o.x, o.y) > 1.5 || Math.abs(o.a) > 2, rate: 11 });
  s.shift(0, { x: 1, y: 0, a: 1.5 }, { x: 0, y: 0, a: 0 });
  assert.deepEqual({ ...s.get(0) }, { x: 1, y: 0, a: 1.5 });
  s.shift(0, { x: 0, y: 0, a: 0.6 }, { x: 0, y: 0, a: 0 });
  assert.deepEqual({ ...s.get(0) }, { x: 0, y: 0, a: 0 });
});
test('anything can start from where something else was drawn, and the resting offset can’t be spoiled', () => {
  const s = new Smooth({ axes: ['x', 'z', 'a', 'lane'], angles: ['a'], jump: 7, rate: 11 }), at = { x: 0, z: 0, a: 0, lane: 0 };
  s.shift(1, { x: 1, z: 0.5, a: 3, lane: 1 }, { ...at, a: -3 });
  assert.ok(Math.abs(s.get(1).a - (6 - Math.PI * 2)) < 1e-12);
  assert.equal(s.get(1).lane, 1);
  s.shift(1, { ...at, lane: 50 }, at);
  assert.equal(s.get(1).lane, 51); // only where it is counts
  s.shift(1, null, at);
  assert.ok(!s.has(1));
  assert.throws(() => { (s.get(9) as { x: number }).x = 1; });
});
