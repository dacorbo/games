import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from './physics.ts';
import * as T from './track.ts';
import { REACH } from './rules.ts';
import { steer } from './bot.ts';
import { tracks } from './tracks/index.ts';

for (const def of tracks) {
  const t = new T.Track(def);
  test(`${def.name}: fits the room and no bend is too tight`, () => {
    t.pts.forEach((p, i) => {
      for (const d of [-p.half - 1, p.half + 1]) { const q = t.point(i * t.step, d); assert.ok(q.x > 0.8 && q.x < T.W - 0.8 && q.y > 0.8 && q.y < T.H - 0.8, `off the floor at ${(i * t.step).toFixed(0)}`); }
      assert.ok(1 / Math.abs(p.bend) > p.half + 1.4, `too tight at ${(i * t.step).toFixed(0)}`);
    });
    assert.ok(t.length > 280 && t.length < 450);
  });
  test(`${def.name}: roads only cross with clear height between them`, () => {
    for (let i = 0; i < t.n; i++) for (let j = 0; j < t.n; j++) {
      const p = t.pts[i], q = t.pts[j];
      if (Math.abs(t.gap(i * t.step, j * t.step)) < 40 || Math.hypot(p.x - q.x, p.y - q.y) > p.half + q.half + 0.8) continue;
      assert.ok(Math.abs(p.z - q.z) >= 4 && Math.max(p.z, q.z) >= T.DECK, `${(i * t.step).toFixed(0)} meets ${(j * t.step).toFixed(0)}`);
    }
    t.pts.forEach((p, i) => assert.ok(Math.abs(p.z - t.pts[(i + 1) % t.n].z) / t.step < 0.5, `too steep at ${(i * t.step).toFixed(0)}`));
  });
  test(`${def.name}: nothing solid is on the road, and nobody starts on anything`, () => {
    for (const p of def.props) if (p.kind !== 'mat') {
      const c = Math.cos(p.turn ?? 0), s = Math.sin(p.turn ?? 0);
      for (const q of t.pts) if (q.z < T.DECK) { const x = q.x - p.x, y = q.y - p.y, u = Math.max(0, Math.abs(x * c - y * s) - p.w / 2), v = Math.max(0, Math.abs(x * s + y * c) - p.h / 2); assert.ok(Math.hypot(u, v) > q.half + 0.5, `${p.kind} at ${p.x}, ${p.y}`); }
    }
    for (const o of def.overs) for (const i of [-1, 1]) for (const j of [-1, 1]) { const x = o.x + i * (o.w / 2 - 0.6), y = o.y + j * (o.h / 2 - 0.6); for (const q of t.pts) if (q.z < T.DECK) assert.ok(Math.hypot(q.x - x, q.y - y) > q.half + 0.4, `${o.kind} leg at ${x}, ${y}`); }
    for (const z of [...def.zones, ...def.ramps]) assert.ok(z.s + z.len < t.length - 22 && Math.abs(z.d) + z.w / 2 <= t.at(z.s).half + 0.1 && z.s > 2, `${z.s}`);
    for (const b of def.blocks) { assert.ok(b.s > 6 && b.s < t.length - 24); assert.ok(Math.abs(b.d) + (b.swing ?? 0) + b.r < t.at(b.s).half); }
  });
  test(`${def.name}: has pads, a switch a car can touch, and a way past everything`, () => {
    assert.ok(def.zones.filter(z => z.kind === 'pad').length >= 2 && def.switches.length >= 1 && def.lamps.length);
    for (const w of def.switches) assert.ok(Math.abs(w.d) - (t.at(w.s).half - 1) < REACH - 0.6 && Math.abs(w.d) < t.at(w.s).half);
    // Every pad can be bypassed: there is room beside it.
    for (const z of def.zones) if (z.kind === 'pad') assert.ok(Math.max(t.at(z.s).half - (z.d + z.w / 2), z.d - z.w / 2 + t.at(z.s).half) > 3);
  });
  for (const skill of [0.1, 0.55, 1]) test(`${def.name}: a bot of skill ${skill} drives it cleanly without going flat`, () => {
    const c = P.newCar(1, t, -4, 0); let time = 0, flat = 0, rescues = 0;
    while (c.prog < t.length * 5 && time < 200) { time += 1 / 60; for (const h of P.step(t, [c], () => steer(t, c, [c], time, skill, false), time, 1 / 60, { drain: 1, bump: true, catchUp: false, dark: false })) if (h.e === 'rescue') rescues++; if (!c.charge) flat++; }
    assert.ok(c.prog >= t.length * 5 && time / 5 < 30, `${time}`); assert.equal(flat, 0); assert.ok(rescues <= 1);
  });
}
test('four rooms, each with its own name and look', () => {
  assert.equal(new Set(tracks.map(t => t.name)).size, tracks.length); assert.equal(new Set(tracks.map(t => t.room)).size, 4);
});
