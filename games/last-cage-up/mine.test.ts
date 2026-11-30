import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from './rules.ts';
import * as M from './mine.ts';

test('mines: the same from the same seed, open to reach, and with ore for everyone', () => {
  for (let seed = 0; seed < 160; seed++) {
    const n = 1 + seed % 8, trips = 3 + seed % 3, m = M.generate(seed * 7919, n, trips), { W, H, cells } = m;
    assert.equal(m.stops.length, trips);
    assert.ok(m.stops.every((s, i) => s < H - 8 && (!i || s > m.stops[i - 1] + 10)));
    if (seed % 8 === 7) assert.deepEqual(M.generate(seed * 7919, n, trips).cells, cells);
    for (let i = 0; i < cells.length; i++) {
      const x = i % W, y = Math.floor(i / W), v = cells[i];
      assert.ok(M.matOf(v) <= M.HARD + 1 && M.oreOf(v) <= 4);
      if (v === M.AIR || M.matOf(v) === M.WALL) assert.equal(M.oreOf(v), 0);
      if (x < 1 || x >= W - 1 || y >= H - 1) assert.equal(v, M.WALL);
    }
    // Everything that isn't lining can be reached by digging, from any start.
    const seen = new Uint8Array(W * H), todo = [(M.SKY - 1) * W + m.starts[0]];
    seen[todo[0]] = 1;
    while (todo.length) { const i = todo.pop()!; for (const j of [i + 1, i - 1, i + W, i - W]) if (j >= 0 && j < seen.length && !seen[j] && M.matOf(cells[j]) !== M.WALL) { seen[j] = 1; todo.push(j); } }
    for (let i = 0; i < cells.length; i++) if (M.matOf(cells[i]) !== M.WALL) assert.equal(seen[i], 1, `sealed off at ${i % W},${Math.floor(i / W)}`);
    for (const s of m.stops) for (let x = m.cx - M.ROOM; x <= m.cx + M.ROOM; x++) for (let y = s - M.TALL; y < s; y++) assert.equal(cells[y * W + x], M.AIR);
    for (const s of m.starts) {
      assert.ok(s > 3 && s < W - 3 && Math.abs(s - m.cx) > M.SHAFT);
      let near = 0;
      for (let y = M.SKY; y < M.SKY + 9; y++) for (let x = s - 6; x <= s + 6; x++) near += +(M.oreOf(cells[y * W + x] ?? 0) > 0);
      assert.ok(near >= 2, `start ${s} has ${near}`);
    }
    assert.equal(new Set(m.starts).size, n);
    assert.equal(m.chips.length, G.CHIPS);
    for (const [x, y] of m.chips) assert.ok(x > 2 && x < W - 3 && y > m.stops[trips - 2] && y < H - 2 && !M.built(m, x, y));
    let gold = 0, shallow = 0;
    cells.forEach((v, i) => { if (M.oreOf(v) === 3) { gold++; shallow += +(i / W < m.stops[0] + 2); } });
    assert.ok(gold >= 4 && shallow < gold);
  }
});
test('between neighbouring claims there is a rich vein to fight over', () => {
  for (let seed = 1; seed < 40; seed++) {
    const m = M.generate(seed * 31, 4);
    for (const [a, b] of [[0, 1], [2, 3]]) {
      const mid = Math.round((m.starts[a] + m.starts[b]) / 2);
      let worth = 0;
      for (let y = M.SKY + 8; y < M.SKY + 20; y++) for (let x = mid - 4; x <= mid + 4; x++) worth += G.VALUE[M.oreOf(m.cells[y * m.W + x])];
      assert.ok(worth >= 12, `seed ${seed}: ${worth}`);
    }
  }
});
test('maps survive packing', () => {
  const m = M.generate(5, 4);
  assert.deepEqual(M.unpack(M.pack(m.cells), m.cells.length), m.cells);
});
