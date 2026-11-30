import test from 'node:test';
import assert from 'node:assert/strict';
import { mod, seeded, turn } from '../math.ts';
import { eased as easedLine, smooth, table } from './curve.ts';
import { Loop, centripetal, eased, evenly, sample, soften, straight, uniform, type Row } from './loop.ts';
import { faster, grid, lapsDone } from './race.ts';

// Random corners round a ring. Each game's own way of making a road, as it was, must come out the same to the last digit.
const ring = (seed: number): Row[] => { const r = seeded(seed), n = 5 + Math.floor(r() * 12); return Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2, d = 40 + r() * 80; return [Math.cos(a) * d, Math.sin(a) * d, r() * 3, 4 + r() * 4]; }); };
function rows(fine: Row[], step: number, strict: boolean) {
  const far = [0];
  for (let i = 0; i < fine.length; i++) { const p = fine[i], q = fine[(i + 1) % fine.length]; far.push(far[i] + Math.hypot(q[0] - p[0], q[1] - p[1])); }
  const len = far.at(-1)!, n = Math.round(len / step), s = len / n, out: number[][] = [];
  for (let i = 0, k = 0; i < n; i++) {
    while (strict ? far[k + 1] < i * s : far[k + 1] <= i * s) k++;
    const f = (i * s - far[k]) / (far[k + 1] - far[k]), p = fine[k], q = fine[(k + 1) % fine.length];
    out.push(p.map((v, j) => v + (q[j] - v) * f));
  }
  return { out, len, n, step: s };
}
const same = (loop: Loop, w: ReturnType<typeof rows>) => {
  assert.deepEqual([loop.length, loop.n, loop.step], [w.len, w.n, w.step]);
  loop.columns.forEach((c, j) => assert.deepEqual([...c], w.out.map(r => r[j])));
};
test('Short Circuit: centripetal, with height and width eased', () => {
  for (let seed = 1; seed < 30; seed++) {
    const K = ring(seed), m = K.length, fine: Row[] = [], knot = (i: number) => K[mod(i, m)];
    for (let i = 0; i < m; i++) {
      const [p0, p1, p2, p3] = [knot(i - 1), knot(i), knot(i + 1), knot(i + 2)], gapOf = (p: Row, q: Row) => Math.sqrt(Math.hypot(q[0] - p[0], q[1] - p[1])), a = gapOf(p0, p1), b = gapOf(p1, p2), c = gapOf(p2, p3);
      for (let k = 0; k < 48; k++) {
        const u = k / 48, axis = (j: 0 | 1) => {
          const m1 = b * ((p1[j] - p0[j]) / a - (p2[j] - p0[j]) / (a + b) + (p2[j] - p1[j]) / b), m2 = b * ((p2[j] - p1[j]) / b - (p3[j] - p1[j]) / (b + c) + (p3[j] - p2[j]) / c), u2 = u * u, u3 = u2 * u;
          return (2 * u3 - 3 * u2 + 1) * p1[j] + (u3 - 2 * u2 + u) * m1 + (3 * u2 - 2 * u3) * p2[j] + (u3 - u2) * m2;
        }, e = u * u * (3 - 2 * u);
        fine.push([axis(0), axis(1), p1[2] + (p2[2] - p1[2]) * e, p1[3] + (p2[3] - p1[3]) * e]);
      }
    }
    const loop = new Loop(sample(K, [centripetal, centripetal, eased, eased]), 1.5), w = rows(fine, 1.5, false), { out: raw, n, step, len } = w;
    same(loop, w);
    const head = raw.map((_, i) => Math.atan2(raw[(i + 1) % n][0] - raw[mod(i - 1, n)][0], raw[(i + 1) % n][1] - raw[mod(i - 1, n)][1]));
    assert.deepEqual([...loop.heading], head);
    assert.deepEqual([...loop.bend], head.map((_, i) => turn(head[(i + 2) % n] - head[mod(i - 2, n)]) / (4 * step)));
    const at = (s: number) => { const f = mod(s, len) / step, i = Math.floor(f) % n, q = (i + 1) % n, t = f - Math.floor(f), mix = (a: number, b: number) => a + (b - a) * t; return { x: mix(raw[i][0], raw[q][0]), y: mix(raw[i][1], raw[q][1]), z: mix(raw[i][2], raw[q][2]), a: head[i] + turn(head[q] - head[i]) * t }; };
    const r = seeded(seed);
    for (let t = 0; t < 60; t++) {
      const s = (r() - 0.3) * len * 2, d = (r() - 0.5) * 10, p = at(s), g = loop.point(s, d);
      assert.deepEqual(g, { x: p.x + Math.cos(p.a) * d, y: p.y - Math.sin(p.a) * d, h: p.a });
      assert.equal(loop.read(loop.columns[2], s), p.z); assert.equal(loop.along(s), p.a);
      for (const near of [undefined, s]) {
        const mid = near === undefined ? 0 : Math.round(near / step), reach = near === undefined ? n / 2 : 4;
        let best = 0, bestD = Infinity;
        for (let i = mid - Math.floor(reach); i <= mid + reach; i++) { const q = raw[mod(i, n)], e = (q[0] - g.x) ** 2 + (q[1] - g.y) ** 2; if (e < bestD) { bestD = e; best = i; } }
        assert.equal(near === undefined ? loop.scan(g.x, g.y) : loop.scan(g.x, g.y, mid, reach), best);
      }
    }
  }
});
test('Hand-Me-Downs: uniform, softened twice', () => {
  const us: number[] = [];
  for (let u = 0; u < 1; u += 0.01) us.push(u);
  for (let seed = 1; seed < 30; seed++) {
    const c = ring(seed).map(p => [p[0], p[1], p[3]]), m = c.length, raw: [number, number, number][] = [];
    for (let i = 0; i < m; i++) {
      const p = [0, 1, 2, 3].map(j => c[mod(i + j - 1, m)]);
      for (let u = 0; u < 1; u += 0.01) {
        const mix = (a: number, b: number, d: number, e: number) => 0.5 * (2 * b + (d - a) * u + (2 * a - 5 * b + 4 * d - e) * u * u + (3 * b - a - 3 * d + e) * u * u * u);
        raw.push([mix(p[0][0], p[1][0], p[2][0], p[3][0]), mix(p[0][1], p[1][1], p[2][1], p[3][1]), p[1][2] + (p[2][2] - p[1][2]) * u]);
      }
    }
    for (let pass = 0; pass < 2; pass++) {
      const w = 26, was = raw.map(p => [p[0], p[1]]), n = raw.length, sum = [0, 0], at = (i: number) => was[mod(i, n)];
      for (let j = -w; j <= w; j++) for (const a of [0, 1]) sum[a] += at(j)[a];
      for (let i = 0; i < n; i++) { for (const a of [0, 1]) { raw[i][a] = sum[a] / (w * 2 + 1); sum[a] += at(i + w + 1)[a] - at(i - w)[a]; } }
    }
    const loop = new Loop(soften(sample(c, [uniform, uniform, straight], us), 26, 2), 2), w = rows(raw, 2, false), { X, Y, n } = loop;
    same(loop, w);
    const r = seeded(seed), d2 = (i: number, x: number, y: number) => (X[i] - x) ** 2 + (Y[i] - y) ** 2;
    for (let t = 0; t < 60; t++) {
      const x = r() * 200 - 100, y = r() * 200 - 100, from = Math.floor(r() * n);
      let i = from;
      for (let best = d2(i, x, y); ;) { const a = (i + 1) % n, b = (i + n - 1) % n, da = d2(a, x, y), db = d2(b, x, y); if (da < best && da <= db) { i = a; best = da; } else if (db < best) { i = b; best = db; } else break; }
      assert.equal(loop.walk(x, y, from), i);
      let g = 0;
      for (let j = 1; j < n; j++) if (d2(j, x, y) < d2(g, x, y)) g = j;
      assert.equal(mod(loop.scan(x, y), n), g);
    }
  }
});
test('Repo Derby: uniform in all three, read by its own rounding', () => {
  for (let seed = 1; seed < 30; seed++) {
    const P = ring(seed).map(p => p.slice(0, 3)), m = P.length, fine: Row[] = [];
    for (let i = 0; i < m; i++) {
      const [a, b, c, d] = [P[(i + m - 1) % m], P[i], P[(i + 1) % m], P[(i + 2) % m]];
      for (let k = 0; k < 48; k++) { const t = k / 48, u = (j: number) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t); fine.push([u(0), u(1), u(2)]); }
    }
    const loop = new Loop(sample(P, [uniform, uniform, uniform], evenly(48)), 1), w = rows(fine, 1, true);
    same(loop, w);
    const r = seeded(seed), { n, step, length: L } = loop;
    for (let t = 0; t < 60; t++) {
      const s = (r() - 0.3) * 2 * L, p = (s - Math.floor(s / L) * L) / step, i = Math.floor(p);
      loop.seek(s, s - Math.floor(s / L) * L);
      assert.deepEqual([loop.i, loop.j, loop.f], [i % n, (i % n + 1) % n, p - i]);
      const x = r() * 200 - 100, y = r() * 200 - 100, d = (k: number) => (loop.X[k] - x) ** 2 + (loop.Y[k] - y) ** 2;
      let at = Math.floor(r() * n);
      const from = at;
      for (let best = d(at), go = 0; go < 60; go++) { const a = (at + n - 1) % n, b = (at + 1) % n, da = d(a), db = d(b); if (da < best && da <= db) { at = a; best = da; } else if (db < best) { at = b; best = db; } else break; }
      assert.equal(loop.walk(x, y, from, 60), at);
    }
  }
});
test('a loop wraps', () => {
  const l = new Loop(sample(ring(3), [uniform, uniform]), 2);
  assert.equal(l.gap(1, l.length - 1), 2); assert.equal(l.gap(l.length - 1, 1), -2);
  assert.equal(l.wrap(-1), l.length - 1);
  assert.ok(Math.abs(l.step - 2) < 0.1);
});
test('grids are as they were', () => {
  for (let n = 1; n <= 8; n++) for (let i = 0; i < n; i++) {
    assert.deepEqual(grid(i, n, { start: -3, row: 4.1, wide: 2, apart: 4, stagger: 1.2 }), { s: -3 - Math.floor(i / 2) * 4.1 - (i % 2) * 1.2, d: i % 2 ? 2 : -2 });
    assert.deepEqual(grid(i, n, { start: -5, row: 8, wide: 2, apart: 6, stagger: 4 }), { s: -5 - i * 4, d: i % 2 ? 3 : -3 });
    const row = Math.floor(i / 4), in4 = Math.min(4, n - row * 4);
    assert.deepEqual(grid(i, n, { start: -5, row: 7, wide: 4, apart: 3.2, center: true }), { s: -5 - row * 7, d: (i % 4 - (in4 - 1) / 2) * 3.2 });
  }
});
test('laps', () => {
  assert.deepEqual([-5, 0, 99, 100, 250].map(p => lapsDone(p, 100)), [0, 0, 0, 1, 2]);
  assert.deepEqual([faster(null, null), faster(3, null), faster(null, 2), faster(3, 2)], [null, 3, 2, 2]);
});
test('courses: a smooth line never overshoots, and an eased one is level at its points', () => {
  const pts: [number, number][] = [[0, 0], [10, 4], [20, 4], [35, -2], [40, 9]], f = smooth(pts), e = easedLine(pts);
  for (const [x, y] of pts) { assert.ok(Math.abs(f(x) - y) < 1e-12); assert.equal(e(x), y); assert.ok(Math.abs(e(x + 1e-4) - e(x)) < 1e-6 || x === 40); }
  for (let x = 10; x <= 20; x += 0.5) assert.ok(Math.abs(f(x) - 4) < 1e-12);
  for (let x = 20; x <= 35; x += 0.5) assert.ok(f(x) <= 4 && f(x) >= -2);
  assert.deepEqual([f(-9), f(99), e(-9), e(99)], [0, 9, 0, 9]);
  assert.equal(f(5), smooth(pts)(5)); // whatever was read before
  assert.equal(easedLine([[0, 1, 5], [2, 1, 9]], 2)(1), 7);
  // Pecking Order's and Dust to Dust's tables, as they were read.
  const n = 90, t = Float64Array.from({ length: n }, (_, i) => f(i * 0.5)), made = table(n, 0.5, f), from = table(400, 0.25, f, -60), T = Float64Array.from({ length: 400 }, (_, i) => f(i * 0.25 - 60));
  for (let y = -5; y < 60; y += 0.13) {
    const p = Math.max(0, Math.min(n - 1.001, y / 0.5)), i = Math.floor(p);
    assert.equal(made.at(y), t[i] + (t[i + 1] - t[i]) * (p - i));
    const v = Math.max(0, Math.min(T.length - 1.001, (y + 60) / 0.25)), k = Math.floor(v);
    assert.equal(from.at(y), T[k] + (T[k + 1] - T[k]) * (v - k));
  }
});
