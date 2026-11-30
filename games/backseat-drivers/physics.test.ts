import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from './physics.ts';
import * as T from './track.ts';
import { Inbox, Predictor } from './predict.ts';

// A long straight up, a half circle to the right, and back.
const R = 60, pts: [number, number][] = [];
for (let y = 0; y <= 400; y += 40) pts.push([0, y]);
for (let a = 30; a < 180; a += 30) pts.push([R - R * Math.cos(a * Math.PI / 180), 400 + R * Math.sin(a * Math.PI / 180)]);
for (let y = 400; y >= 0; y -= 40) pts.push([2 * R, y]);
for (let a = 30; a < 180; a += 30) pts.push([R + R * Math.cos(a * Math.PI / 180), -R * Math.sin(a * Math.PI / 180)]);
const road = T.build(T.defineTrack({ name: '', tip: '', theme: 'farm', pts, shortcuts: [], pads: [], landmarks: [] }));
const car = (x = 0, y = 40, v = 0, id = 0): P.Car => ({ ...P.newCar(id, x, y, 0), v });
const run = (cars: P.Car[], s: number, k: Partial<P.Control> | ((t: number) => Partial<P.Control>) = {}, hazards: P.Hazard[] = []) => {
  const hits: P.Hit[] = [];
  for (let t = 0; t < s - 1e-9; t += 1 / 60) hits.push(...P.step(road, cars, id => (id ? P.IDLE : { ...P.IDLE, ...(typeof k === 'function' ? k(t) : k) }), hazards, 1 / 60));
  return hits;
};

test('gas speeds up to a limit, brakes stop, and brakes held reverse', () => {
  const c = car(); run([c], 5, { dy: -1 });
  assert.ok(c.v > P.TOP - 1 && c.v <= P.TOP, `${c.v}`); assert.ok(Math.abs(c.x) < 0.1);
  run([c], 1.1, { dy: 1 }); assert.ok(c.v < 1);
  run([c], 2, { dy: 1 }); assert.ok(c.v < -4);
});
test('steering right turns right', () => { const c = car(-3, 40, 15); run([c], 0.4, { dx: 1, dy: -1 }); assert.ok(c.m > 0.15 && c.x > -3); });
test('grass is slow and the hedge stops you leaving', () => {
  const c = car(7, 40, 20); run([c], 1, { dy: -1 }); assert.ok(c.v < 13);
  const d = car(4, 40, 24); d.m = 1.2; const hits = run([d], 1.5, { dy: -1 });
  assert.ok(hits.some(h => h.e === 'wall')); assert.ok(d.x < T.HALF + T.SHOULDER + 0.1);
});
test('a drift turns tighter, fills the nitro, and ends in a turbo', () => {
  const turn = (f: boolean) => { const c = car(-4, 40, 22); c.nitro = 0; run([c], 0.5, { dx: 1, dy: -1, f }); return c; };
  assert.ok(turn(true).m > turn(false).m * 1.1); assert.ok(turn(true).nitro > 0.1);
  const wide: T.Road = { ...road, strips: [{ ...road.strips[0], half: 70 }] };
  for (const [hold, n] of [[0.3, 0], [0.9, 1], [1.6, 2]]) {
    const c = car(-4, 40, 22), hits: P.Hit[] = [];
    for (let i = 0; i < (hold + 0.1) * 60; i++) hits.push(...P.step(wide, [c], () => ({ dx: i < 6 ? 0.4 : -0.9, dy: -1, f: i / 60 < hold }), [], 1 / 60));
    assert.equal(hits.find(h => h.e === 'turbo')?.n ?? 0, n);
  }
});
test('close behind someone is faster, and a car on its own gets nothing', () => {
  const a = car(0, 40, 24), b = car(0, 48, 24, 1);
  P.step(road, [a, b], () => ({ dx: 0, dy: -1, f: false }), [], 1 / 60); assert.ok(a.draft && !b.draft);
  b.x = 4; P.step(road, [a, b], () => P.IDLE, [], 1 / 60); assert.ok(!a.draft);
});
test('each hazard does its own thing', () => {
  const into = (kind: P.HazardKind) => { const c = car(0, 40, 22), hits = run([c], 1, { dy: -1 }, [{ id: 7, kind, x: 0.3, y: 55 }]); return { c, hits: hits.filter(h => h.e === kind), v: c.v }; };
  assert.equal(into('oil').hits[0].n, 7); assert.ok(into('cow').v < 15); assert.equal(into('cones').hits.length, 1);
  assert.ok(into('mud').hits.length >= 1);
  const b = into('bales'); assert.ok(b.c.y < 55 - P.SIZE.bales + 0.1);
});
test('the anchor slows and turns hard, and startles whoever runs into it', () => {
  const c = car(-3, 40, 25); c.anchor = 0.8; run([c], 0.7, { dy: -1, dx: 0.6 }); assert.ok(c.v < 13);
  const a = car(0, 40, 25), b = car(0, 45, 10, 1); b.anchor = 0.8;
  const hits: P.Hit[] = []; for (let i = 0; i < 30; i++) hits.push(...P.step(road, [a, b], () => ({ dx: 0, dy: -1, f: false }), [], 1 / 60));
  assert.ok(hits.some(h => h.e === 'yank' && h.id === 0 && h.by === 1)); assert.ok(a.stun > 0 || a.v < 20);
});
test('cars flung off a crest come down again', () => {
  const hump = T.build(T.defineTrack({ ...road.def, pts: pts.map(([x, y]) => [x, y, x === 0 && y === 160 ? 8 : 0]) }));
  const c = car(0, 90, 30); let up = 0;
  for (let i = 0; i < 240; i++) { P.step(hump, [c], () => ({ dx: 0, dy: -1, f: false }), [], 1 / 60); up = Math.max(up, c.z - T.locate(hump, c.x, c.y)!.z); }
  assert.ok(up > 0.2 && up < 5, `${up}`); assert.ok(c.z - T.locate(hump, c.x, c.y)!.z < 0.2, `${c.z}`);
});

test('a browser with only the road it can see drives exactly like the server', () => {
  for (const LAG of [4, 9, 16]) {
    const c = car(0, 40, 0), inbox = new Inbox(), p = new Predictor(), up: { at: number; m: ReturnType<Predictor['tick']>['run'] }[] = [], down: { at: number; run: () => void }[] = [];
    const far = { ...car(0, 95, 10, 1) };
    let worst = 0;
    for (let i = 0; i < 900; i++) {
      for (const d of down.filter(d => d.at === i)) d.run();
      const near = p.cars[0];
      if (near) { const k = { dx: Math.round(Math.sin(i / 23) * 40) / 100, dy: i % 200 < 160 ? -1 : 0, f: i % 90 > 60 }, w = T.locate(road, near.x, near.y)!; if (Math.abs(w.side) > 3) k.dx = -Math.sign(w.side) * 0.5; up.push({ at: i + LAG, m: p.tick(view.road, k, [], true).run }); }
      for (const u of up.filter(u => u.at === i)) { const { seq, ...k } = u.m; inbox.push(seq, k); }
      if (i > 5) P.step(road, [c], () => inbox.next(), [], 1 / 60);
      if (i % 2 === 0) { const me = { ...c }, ack = inbox.ack, piece = T.partial(road.length, road.strips[0].pts.length, T.glimpse(road, c.x, c.y, c.m, 34), []); down.push({ at: i + LAG, run: () => { view.road = piece; const was = p.cars[0]; p.snap(piece, [me], [], 0, ack, true); if (i > 120 && was) worst = Math.max(worst, Math.hypot(was.x - p.cars[0].x, was.y - p.cars[0].y)); } }); }
    }
    assert.ok(worst < 0.4, `jumped ${worst} with a lag of ${LAG} ticks`); assert.ok(c.y !== 40 && far);
  }
});
const view: { road: T.Road } = { road: T.partial(1, 1, [], []) };
