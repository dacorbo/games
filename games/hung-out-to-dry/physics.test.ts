import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from './land.ts';
import * as P from './physics.ts';
import { GAP, Trail, falling, nearest } from './line.ts';
import { Ahead } from './predict.ts';
import { hungOutToDry } from './match.ts';
import { lagged } from '../../kit/testing/lag.ts';
import { testMatch } from '../../kit/testing/match.ts';

const DT = 1 / 60, go = (b: P.Body, k: Partial<P.Control>, seconds: number) => { for (let i = 0; i < seconds * 60; i++) if (P.step(b, { ...P.IDLE, ...k }, DT)) return true; return false; };
const sky = () => P.newBody(0, 200, 500, 0);

test('flies straight and level when let go, whatever it was doing', () => {
  const b = sky(); go(b, { x: 1, y: 1 }, 1); go(b, {}, 3);
  assert.ok(Math.abs(b.pitch) < 0.01 && Math.abs(b.w) < 0.001);
  assert.ok(Math.abs(b.v - P.CRUISE) < 1);
});
test('right is right, up is up, and left and right are alike', () => {
  const r = sky(), l = sky(); go(r, { x: 1, y: 0.5 }, 0.5); go(l, { x: -1, y: 0.5 }, 0.5);
  assert.ok(r.x > 1 && r.y > 201 && r.z < 500); assert.ok(Math.abs(r.x + l.x) < 1e-9);
});
test('it never stalls, however long it climbs', () => {
  const b = sky(); b.n = 30; let least = Infinity;
  for (let i = 0; i < 600; i++) { P.step(b, { ...P.IDLE, y: 1 }, DT); least = Math.min(least, b.v); }
  assert.ok(least > 20); assert.ok(b.y < P.CEILING + 60);
});
test('laundry makes it slower and wider', () => {
  const a = sky(), b = sky(); b.n = 20;
  const wide = (q: P.Body) => { go(q, { x: 1 }, 1.5); return q.v / Math.abs(q.w); };
  const ra = wide(a), rb = wide(b);
  assert.ok(b.v < a.v * 0.9); assert.ok(rb > ra * 1.05);
});
test('boost runs out, waits, and comes back', () => {
  const b = sky(); go(b, { boost: true }, 1); assert.ok(b.v > P.CRUISE * 1.4);
  go(b, { boost: true }, P.FUEL); assert.ok(b.dry);
  go(b, {}, P.REFUEL * P.DRY + 0.1); assert.ok(!b.dry && b.fuel > 0);
});
test('a roll goes the way it is steered, and needs a rest', () => {
  const b = sky(); P.step(b, { ...P.IDLE, x: -1, roll: true }, DT);
  assert.ok(P.rolling(b) && P.dodging(b)); assert.equal(b.side, -1);
  go(b, { roll: true }, P.ROLL + 0.1); assert.ok(!P.rolling(b));
});
test('the edge of the world turns everyone back', () => {
  for (const yaw of [0, 1, 2, 3, -1, -2]) { const b = P.newBody(-Math.sin(yaw) * 600, 120, -Math.cos(yaw) * 600, yaw); go(b, {}, 14); assert.ok(Math.hypot(b.x, b.z) < P.EDGE + P.SOFT + 60, `yaw ${yaw}: ${Math.hypot(b.x, b.z)}`); }
});
test('mountains, houses and the bridge are hard, and the sea only pushes', () => {
  const peak = P.newBody(230, 120, 60, 0); assert.ok(go(peak, {}, 6));
  const h = L.houses()[0], b = P.newBody(h.x, h.y + 4, h.z, 0); assert.ok(L.blocked(b.x, b.y, b.z, 1.6));
  assert.ok(go(P.newBody(L.BRIDGE.x, L.BRIDGE.deck, L.BRIDGE.z + 40, 0), {}, 2));
  const sea = P.newBody(0, 30, 560, Math.PI); assert.ok(!go(sea, { y: -1 }, 5)); assert.ok(sea.y >= P.SKIM - 0.01);
  const under = P.newBody(L.BRIDGE.x, 22, L.BRIDGE.z + 60, 0); assert.ok(!go(under, {}, 2.4), 'there is room under the bridge');
});
test('a trail goes where its plane went, and pieces hang from it in order', () => {
  const t = new Trail(), out: number[] = [];
  for (let i = 0; i <= 100; i++) t.push(0, 50, -i, 80);
  t.hang(0, 50, -100, 5, out);
  assert.equal(out.length, 18);
  for (let i = 0; i < 5; i++) { assert.ok(Math.abs(out[5 + i * 3] + 100 - 6 - i * GAP) < 0.01); assert.ok(out[4 + i * 3] < 50); }
  t.reset(); t.hang(1, 2, 3, 2, out); assert.equal(out.length, 9); assert.ok(out.every(Number.isFinite));
});
test('how near two lengths come', () => {
  assert.ok(Math.abs(nearest(-1, 0, 0, 1, 0, 0, 0, 3, -1, 0, 3, 1).d2 - 9) < 1e-9);
  assert.ok(Math.abs(nearest(0, 0, 0, 0, 0, 0, 3, 4, 0, 3, 4, 0).d2 - 25) < 1e-9);
});
test('what comes loose drifts down and rests', () => {
  const l = { id: 1, kind: 0, x: 0, y: 60, z: 560, vx: 4, vz: 0, t: 0 };
  assert.ok(falling(l, 0).y === 60); assert.ok(falling(l, 4).y < 50 && !falling(l, 4).down); assert.ok(falling(l, 30).down);
});
test('every place there is to be is clear of the ground', () => {
  for (const s of [...L.spots(), ...L.doors(), ...L.pegs()]) { assert.ok(s.y > L.surface(s.x, s.z) + 6, JSON.stringify(s)); assert.ok(!L.blocked(s.x, s.y, s.z, 2), JSON.stringify(s)); }
  for (const s of L.spots()) assert.ok(Math.hypot(s.x, s.z) < 400);
  for (const d of L.doors()) assert.ok(!go(P.newBody(d.x, d.y, d.z, d.yaw), {}, 1.5), `nobody crashes on the way in at ${d.x}, ${d.z}`);
});
test('a browser running ahead agrees with the server in the end', () => {
  const t = testMatch(hungOutToDry, 1, { robots: 0 });
  t.until(m => m.phase.is('play'));
  const me = new Ahead(); let n = 0;
  const net = lagged(t, { 1: { view(v: any, own: any) { me.snap(own, v.phase === 'play'); }, tick() { n++; return me.tick({ x: n < 90 ? 0.5 : 0, y: n < 60 ? 0.25 : 0, boost: n > 30 && n < 70, fire: false, roll: n === 100 }, true); } } }, { delay: 0.08, jitter: 0.02 });
  net.run(1);
  const real = t.m.seats.find(1)!.b, gap = () => Math.hypot(me.me!.x - real.x, me.me!.y - real.y, me.me!.z - real.z);
  assert.ok(gap() > 2, 'ahead of the server');
  net.run(3);
  // Just as far ahead as the delay, along the same way.
  assert.ok(gap() < P.CRUISE * 0.3); assert.ok(Math.abs(me.me!.yaw - real.yaw) < 0.002);
});
