import test from 'node:test';
import assert from 'node:assert/strict';
import { Kit, cut, type KitOptions } from './kit.ts';
import { cast, groundAt, inZone, overlaps, sees, slide, type World } from './world.ts';
import { testYard } from './maps/test-yard.ts';

const make = (f: (k: Kit) => void, o: Partial<KitOptions> = {}): World => { const k = new Kit({ name: 't', w: 20, d: 20, ...o }); k.zone(0, 0, 0, 2, 2); f(k); return k.done(); };
let seed = 9;
const rnd = (a: number, b: number) => { seed = seed * 16807 % 2147483647; return a + seed / 2147483647 * (b - a); };

test('a ray gives the point, the face and the distance', () => {
  const w = make(k => { k.box(2, 2, 2, '#fff', 5, 0, 0); k.deco(1, 3, 3, '#fff', 2, 0, 0); k.barrier(0.2, 3, 3, 3, 0, 0); });
  const h = cast(w, 0, 1, 0.3, 1, 0, 0, 50)!;
  assert.ok(Math.abs(h.x - 4) < 1e-9 && Math.abs(h.dist - 4) < 1e-9);
  assert.deepEqual([h.nx, h.ny, h.nz], [-1, 0, 0]);
  assert.equal(w.boxes[h.box].x0, 4);
  assert.equal(cast(w, 0, 1, 0.3, 1, 0, 0, 3.9), null);
  assert.equal(sees(w, 0, 1, 0, 3.9, 1, 0), true); // through decoration and an unseen barrier
  assert.equal(sees(w, 0, 1, 0, 6.5, 1, 0), false);
  assert.equal(overlaps(w, 2.95, 0.5, 0, 3.05, 1, 0.1), true); // which still stops players
  const down = cast(w, 5, 9, 0, 0, -1, 0, 50)!;
  assert.deepEqual([down.y, down.ny], [2, 1]);
});

test('trench walls, floors and the meadow outside stop a ray', () => {
  const w = make(k => k.dig(-2, -5, 2, 5, -3));
  const wall = cast(w, 0.5, -1, 0.5, 1, 0, 0, 50)!;
  assert.deepEqual([wall.x, wall.nx, wall.box], [2, -1, -1]);
  assert.equal(cast(w, 0.5, -1, 0.5, 0, -1, 0, 50)!.y, -3);
  const s = Math.SQRT1_2, out = cast(w, 8, 5, 0, s, -s, 0, 50)!;
  assert.ok(Math.abs(out.x - 13) < 1e-9 && Math.abs(out.y) < 1e-9);
  assert.equal(groundAt(w, 0.5, 0.5), -3);
  assert.equal(overlaps(w, 1.9, -1, 0, 2.1, 0.5, 1), true);
  assert.equal(slide(w, 0, 5, 0, -2.9, 0, 0.6, -1, 0.6), 1.4);
});

test('rays and overlaps agree with checking every box and column', () => {
  const w = testYard(), all = [...w.boxes.filter(b => !b.deco && !b.see)];
  for (let i = 0; i < w.w * w.d; i++) { const x = i % w.w - w.w / 2, z = Math.floor(i / w.w) - w.d / 2; all.push({ x0: x, x1: x + 1, z0: z, z1: z + 1, y0: -99, y1: w.terrain.h[i], c: '' }); }
  const solid = [...all, ...w.boxes.filter(b => !b.deco && b.see)];
  for (let n = 0; n < 1500; n++) {
    const o = [rnd(-29, 29), rnd(-3, 9), rnd(-27, 27)], p = [rnd(-29, 29), rnd(-3, 9), rnd(-27, 27)], l = Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]), d = p.map((v, i) => (v - o[i]) / l);
    let best = l;
    for (const b of all) {
      let a = 0, e = Infinity;
      for (const [i, lo, hi] of [[0, b.x0, b.x1], [1, b.y0, b.y1], [2, b.z0, b.z1]]) { const s = (lo - o[i]) / d[i], t = (hi - o[i]) / d[i]; a = Math.max(a, Math.min(s, t)); e = Math.min(e, Math.max(s, t)); }
      if (a < e && a < best) best = a;
    }
    const h = cast(w, o[0], o[1], o[2], d[0], d[1], d[2], l);
    assert.ok(Math.abs((h?.dist ?? l) - best) < 1e-6, `${o} to ${p}: ${h?.dist} but ${best}`);
    const r = rnd(0.1, 2), q = [o[0] - r, o[1], o[2] - r, o[0] + r, o[1] + r, o[2] + r];
    assert.equal(overlaps(w, q[0], q[1], q[2], q[3], q[4], q[5]), solid.some(b => q[0] < b.x1 && q[3] > b.x0 && q[1] < b.y1 && q[4] > b.y0 && q[2] < b.z1 && q[5] > b.z0));
  }
});

test('roofs cover what is dug, seamlessly, and follow bends', () => {
  const w = make(k => k.path([[-9, -6], [0, -6], [0, 9]], { w: 2, ends: [0, 1] }));
  assert.equal(groundAt(w, -4, -6), -3);
  assert.equal(groundAt(w, 0.5, -2), -3);
  for (const [x, z] of [[-4, -6], [0.9, -6.9], [0.5, 0]]) {
    assert.equal(cast(w, x, 5, z, 0, -1, 0, 20)!.y, 0);
    assert.ok(Math.abs(cast(w, x, -2, z, 0, 1, 0, 20)!.y + 0.35) < 1e-9);
  }
  assert.ok(groundAt(w, 0.5, 8.5) > -1); // the way out
  assert.equal(cast(w, 0.5, 5, 8.5, 0, -1, 0, 20)!.y, groundAt(w, 0.5, 8.5));
});

test('floors are cut round their holes, and a zone has a height', () => {
  const area = (r: number[][]) => r.reduce((s, [a, b, c, d]) => s + (c - a) * (d - b), 0);
  assert.equal(area(cut([0, 0, 10, 10], [[2, 2, 4, 5], [8, 8, 12, 12]])), 100 - 6 - 4);
  const z = { x: 0, y: 3, z: 0, w: 4, d: 4, h: 2.5 };
  assert.deepEqual([inZone(z, 1, 3, 1), inZone(z, 3, 3, 1), inZone(z, 1, 0, 1), inZone(z, 1, 4.1, 1)], [true, false, false, true]);
});
