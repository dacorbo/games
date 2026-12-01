import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from './rules.ts';
import * as K from './protocol.ts';
import * as P from './physics.ts';
import { Kit } from './kit.ts';
import type { World } from './world.ts';
import { testYard } from './maps/test-yard.ts';

const make = (f: (k: Kit) => void): World => { const k = new Kit({ name: 't', w: 20, d: 20 }); k.zone(0, 0, 0, 2, 2); f(k); return k.done(); };
const E = -Math.PI / 2; // looking east
const run = (w: World, b: P.Body, n: number, k: Partial<K.Control> = {}, each?: () => void) => { const c = K.tidy({ ...K.IDLE, ...k }); for (let i = 0; i < n; i++) { P.step(w, b, c); each?.(); } return b; };
const close = (a: number, b: number, e = 1e-3) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);

test('runs at 6 m/s, crouches at 2, and no faster diagonally', () => {
  const w = make(() => {}), b = P.newBody(-9, 0, 0);
  run(w, b, 30, { fwd: 1, yaw: E }); close(b.vx, 6, 0.01); close(b.z, 0);
  run(w, b, 30, { fwd: 1, side: 1, yaw: E }); close(Math.hypot(b.vx, b.vz), 6, 0.01); assert.ok(b.vz > 4);
  run(w, b, 30, { fwd: 1, yaw: Math.PI / 2, b: K.CROUCH }); close(b.vx, -2, 0.01); assert.ok(b.crouch);
});

test('a jump clears 1.15 m but not much more, and steps are climbed without one', () => {
  for (const [h, jump, over] of [[1.15, true, true], [1.25, true, false], [0.55, false, true], [0.6, false, false]] as const) {
    const w = make(k => k.box(4, h, 4, '#fff', 5, 0, 0)), b = P.newBody(0, 0, 0);
    run(w, b, 80, { fwd: 1, yaw: E, b: jump ? K.JUMP : 0 }, () => { if (b.x > 4 && !over) assert.fail(`got onto ${h}`); });
    if (over) assert.ok(b.x > 3.5, `stopped at ${b.x} by ${h}`);
  }
});

test('stairs go up and down without leaving the floor', () => {
  const w = make(k => { k.stairs(0, 0, 0, 2, 6, 'e'); k.box(4, 3, 4, '#fff', 5.3, 0, 0); }), b = P.newBody(-3, 0, 0);
  run(w, b, 5); run(w, b, 75, { fwd: 1, yaw: E }, () => assert.ok(b.ground)); close(b.y, 3);
  run(w, b, 75, { fwd: 1, yaw: -E }, () => assert.ok(b.ground)); close(b.y, 0);
});

test('nobody stands up under something low', () => {
  const w = make(k => k.box(4, 1, 4, '#fff', 4, 1.3, 0)), b = P.newBody(0, 0, 0);
  run(w, b, 60, { fwd: 1, yaw: E }); close(b.x, 1.7);
  run(w, b, 60, { fwd: 1, yaw: E, b: K.CROUCH }); assert.ok(b.x > 3);
  run(w, b, 10); assert.ok(b.crouch && b.ground);
  run(w, b, 90, { fwd: 1, yaw: E }); assert.ok(!b.crouch && b.x > 6);
});

test('walls, trench walls and the edge of the world hold', () => {
  const w = make(k => k.dig(-2, -5, 2, 5, -3)), b = P.newBody(0, -3, 0);
  run(w, b, 120, { fwd: 1, yaw: E, b: K.JUMP }); close(b.x, 1.7); assert.ok(b.y < 0);
  const c = P.newBody(5, 0, 5);
  run(w, c, 300, { fwd: 1, yaw: E, b: K.JUMP }); close(c.x, 10 - G.EDGE);
});

test('a ladder is climbed by walking at it, held on to, and climbed down', () => {
  const w = make(k => { k.box(4, 4, 4, '#fff', 4, 0, 0); k.ladder(2, 0, 0, 4, 'w'); }), b = P.newBody(0, 0, 0);
  run(w, b, 50, { fwd: 1, yaw: E }); assert.ok(b.climb && b.y > 1 && b.y < 3);
  const y = b.y; run(w, b, 30); close(b.y, y);
  run(w, b, 10, { b: K.CROUCH }); assert.ok(b.y < y - 0.4);
  for (let i = 0; i < 120 && b.x < 2.5; i++) run(w, b, 1, { fwd: 1, yaw: E });
  assert.ok(b.x > 2.3); close(b.y, 4);
  run(w, b, 5, { fwd: 0 }); run(w, b, 70, { fwd: -1, yaw: E }); assert.ok(b.y < 4);
});

test('water slows, and going off things falls', () => {
  const w = make(k => { k.dig(-10, -10, 10, 10, -1); k.water(-10, -10, 10, 10, -0.6); k.box(2, 3, 2, '#fff', -8, -1, 0); }), b = P.newBody(-8, 2, 0);
  run(w, b, 90, { fwd: 1, yaw: E }); close(b.y, -1); assert.ok(b.wade); close(b.vx, G.RUN * G.WADE, 0.01);
});

test('a body inside something is put somewhere clear', () => {
  const w = make(k => k.box(4, 4, 4, '#fff', 0, 0, 0)), b = P.newBody(0.5, 1, 0);
  run(w, b, 2); assert.ok(P.fits(w, b.x, b.y, b.z)); assert.ok(Math.hypot(b.x, b.z) < 6);
});

test('replaying from a JSON copy gives exactly the same, and is cheap', () => {
  const w = testYard(), at = w.spawns[0], a = P.newBody(at.x, at.y, at.z);
  let seed = 3, k: K.Control = K.IDLE, b: P.Body | null = null;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, t = performance.now();
  for (let i = 0; i < 20000; i++) {
    if (i % 20 === 0) k = K.tidy({ b: Math.floor(rnd() * 4), side: rnd() * 2 - 1, fwd: 1, yaw: rnd() * 6.28, pitch: rnd() - 0.5 });
    if (i % 1000 === 0) b = JSON.parse(JSON.stringify(a));
    P.step(w, a, k); P.step(w, b!, k);
    assert.deepEqual({ ...b }, { ...a });
    assert.ok(P.fits(w, a.x, a.y, a.z, P.heightOf(a)), `inside something at ${a.x}, ${a.y}, ${a.z}`);
  }
  assert.ok(performance.now() - t < 4000);
});

test('controls survive packing, and nonsense is refused', () => {
  const k = K.tidy({ b: K.FIRE | K.JUMP, side: 0.123, fwd: -5, yaw: 9.87654, pitch: 8 });
  assert.deepEqual(K.unpack(JSON.parse(JSON.stringify(K.pack(7, k)))), { seq: 7, k });
  for (const bad of [null, [], [1, 2, 3, 4, 5], [0, 0, 0, 0, 0, 0], [1, K.BUTTONS + 1, 0, 0, 0, 0], [1, 0, 101, 0, 0, 0], [1, 0, 0, 0, NaN, 0], [1, 0, 0, 0, 0, '0']]) assert.equal(K.unpack(bad), null);
});

const stood: P.Body = { ...P.newBody(0, 0, 0), ground: true }, steady = P.newMarker();
test('the standard gun fires 6 a second, empties after 20 and reloads by itself', () => {
  const m = P.newMarker(), k = { ...K.IDLE, b: K.FIRE }, at: number[] = [];
  for (let i = 0; i < 340; i++) if (P.trigger(m, k, stood)) at.push(i);
  assert.equal(at[1] - at[0], 10);
  assert.equal(at[20] - at[19], G.RELOAD_TICKS);
  const n = P.newMarker(); P.trigger(n, k, stood);
  for (let i = 0; i < G.RELOAD_TICKS + 1; i++) P.trigger(n, { ...k, b: K.RELOAD }, stood);
  assert.equal(n.ammo, G.HOPPER);
});

test('balls drop, hit walls and players swept, and run out', () => {
  const w = make(k => k.box(0.1, 4, 8, '#fff', 8, 0, 0)), k = K.tidy({ ...K.IDLE, yaw: E }), me = P.newBody(-8, 0, 0), ball = P.fire(me, steady, k, 1, 5);
  assert.deepEqual(P.fire(me, steady, k, 1, 5), ball);
  let n = 0, hit: ReturnType<typeof P.stepBall> = null;
  while (!hit) { hit = P.stepBall(w, ball); n++; }
  assert.ok(hit !== 'gone' && hit.on === null && hit.nx === -1 && hit.y < 1.65);
  close(n, 16 / 45 * 60, 1.5);
  const b = P.fire(me, steady, k, 1, 5); let who: ReturnType<typeof P.stepBall> = null;
  while (!who) who = P.stepBall(w, b, [{ id: 4, x: 2, y: 0, z: 0, crouch: false }]);
  assert.ok(who !== 'gone' && who.on === 4 && who.x < 2);
  const c = P.fire(me, steady, k, 1, 5); let over: ReturnType<typeof P.stepBall> = null;
  while (!over) over = P.stepBall(w, c, [{ id: 4, x: 2, y: 0, z: 0, crouch: true }]);
  assert.ok(over !== 'gone' && over.on === null); // over a crouched head
  const up = P.fire(me, steady, K.tidy({ ...k, pitch: 1.5 }), 1, 5); let last: ReturnType<typeof P.stepBall> = null, ticks = 0;
  while (!last) { last = P.stepBall(w, up); ticks++; }
  assert.equal(last, 'gone'); assert.equal(ticks, G.BALL_TICKS);
});

test('how they stand decides how far paint strays, and it settles in about 0.3 seconds', () => {
  const L = G.LOOSE, loose = (b: Partial<P.Body>, zoom = false, gun: G.Gun = G.STANDARD) => P.looseOf({ ...stood, ...b }, gun, zoom), run = { vx: 6 }, creep = { vx: 2, crouch: true };
  assert.deepEqual([{ crouch: true }, {}, creep, run, { ground: false }, { climb: true }].map(b => loose(b)), [L.low, L.stand, L.creep, L.run, L.air, L.air]);
  assert.ok(loose({}, true) < loose({}) && loose({}, true) > loose({ crouch: true }));
  assert.equal(loose({ ground: false }, true), L.air);
  assert.deepEqual([loose({}, true, G.SNIPER), loose({}, false, G.SNIPER), loose(run, false, G.SNIPER)], [0, L.stand, L.run]);
  const m = P.newMarker(); P.trigger(m, K.IDLE, { ...stood, ...run }); assert.equal(m.loose, L.run);
  P.trigger(m, K.IDLE, stood); assert.ok(m.loose > 0.027);
  for (let i = 0; i < 18; i++) P.trigger(m, K.IDLE, stood);
  assert.ok(m.loose < L.stand * 1.1);
  const s = P.newMarker(G.SNIPER), zoom = { ...K.IDLE, b: K.ZOOM | K.holding(G.SNIPER) };
  for (let i = 0; i < 30; i++) P.trigger(s, zoom, stood);
  assert.equal(P.spreadOf(s), 0);
  P.trigger(s, K.IDLE, stood); assert.equal(P.spreadOf(s), L.stand);
  s.reload = 9; P.trigger(s, zoom, stood); assert.equal(s.loose, L.stand);
});
test('a long burst heats the barrel, and a second cools it', () => {
  const m = P.newMarker(), k = { ...K.IDLE, b: K.FIRE }, at: number[] = [];
  for (let i = 0; i < 160; i++) if (P.trigger(m, k, stood)) at.push(P.spreadOf(m) - G.LOOSE.stand);
  for (const [n, want] of [[1, 0], [4, 0], [8, 0.01], [12, 0.02], [16, 0.03]]) close(at[n - 1], want, 1e-9);
  assert.equal(m.heat, G.HOT);
  for (let i = 0; i < G.COOL_AFTER - 10; i++) P.trigger(m, K.IDLE, stood);
  for (let i = 0; i < 70; i++) P.trigger(m, K.IDLE, stood);
  assert.equal(m.heat, 0);
  const s = P.newMarker(G.SNIPER); P.trigger(s, { ...K.IDLE, b: K.FIRE | K.holding(G.SNIPER) }, stood); assert.equal(s.heat, 0);
});
