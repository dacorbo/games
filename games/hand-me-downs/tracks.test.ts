import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from './physics.ts';
import * as T from './track.ts';
import { mod } from '../../kit/math.ts';
import { drive } from './bot.ts';
import { RIDES } from './rides.ts';
import { tracks } from './tracks/index.ts';

for (const def of tracks) test(`${def.name} is a sound loop that everything can drive`, () => {
  const t = new T.Track(def);
  assert.ok(t.length > 800 && t.length < 1300, `${t.length} long`);
  for (let i = 0; i < t.n; i++) {
    assert.ok(Math.abs(t.bend[i]) * (t.wall[i] + 2) < 1, `corner at ${(i / t.n).toFixed(2)} is tighter than its fence`);
    const j = (i + 1) % t.n, grade = Math.abs(t.height(t.X[j], t.Y[j]) - t.height(t.X[i], t.Y[i])) / t.step;
    assert.ok(grade < 0.2, `too steep at ${(i / t.n).toFixed(2)}`);
    for (let k = 0; k < t.n; k += 3) { const d = mod(i - k, t.n) * t.step; if (d > 80 && d < t.length - 80) assert.ok(Math.hypot(t.X[i] - t.X[k], t.Y[i] - t.Y[k]) > t.wall[i] + t.wall[k] + 6); }
  }
  for (const p of t.placed) {
    const half = t.half[Math.floor(p.s / t.step)];
    assert.ok(Math.abs(p.x) < half, 'on the road');
    // Anything solid leaves a way past for the widest ride.
    if (p.f.k === 'block') assert.ok(half + Math.abs(p.x) - p.f.r > 4);
    if (p.f.k === 'mover') assert.ok(p.f.reach > 3 && p.f.reach < half);
    assert.ok(p.s > 25 && p.s < t.length - 25, 'clear of the grid');
  }
  RIDES.forEach((r, ride) => {
    const c = P.newCar(t, 1, ride, 100, -5, 2);
    let n = 0;
    while (c.life === 'run' && n++ < 60 * 80) P.step(t, [c], () => drive(t, c, [c], n / 60, 0.8), n / 60, 1 / 60);
    assert.equal(c.life, 'in', `${r.name} got ${Math.round(c.prog)} of ${Math.round(t.length)}`);
    assert.ok(n / 60 > 25 && n / 60 < 70, `${r.name} took ${n / 60}`);
  });
});
test('a spot on the road and a place in the world agree, all the way round', () => {
  const t = new T.Track(tracks[0]);
  for (let s = 0; s < t.length; s += 7.3) for (const x of [-4, 0, 3]) {
    const p = t.point(s, x), at = t.locate(p.x, p.y, s);
    assert.ok(Math.abs(t.gap(at.s, s)) < 0.6, `${at.s} ${s}`); assert.ok(Math.abs(at.x - x) < 0.25, `${at.x} ${x}`);
  }
  assert.ok(Math.abs(t.gap(2, t.length - 3) - 5) < 1e-9);
});
