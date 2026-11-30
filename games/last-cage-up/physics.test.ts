import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from './mine.ts';
import * as P from './physics.ts';
import { TICK } from '../../shared/protocol.ts';

const ENV: P.Env = { water: 1e9, cx: 100, floor: 0, dump: false };
const PLAIN = Array.from({ length: 24 }, () => '#'.repeat(30));
/** '.' air, 'W' wall, 'R' rock, 'r' rubble, anything else dirt. */
function ground(rows: string[]): M.Ground {
  const W = rows[0].length, cells = new Uint8Array(W * rows.length);
  rows.forEach((r, y) => [...r].forEach((c, x) => { cells[y * W + x] = c === '.' ? M.AIR : c === 'W' ? M.WALL : c === 'R' ? M.ROCK : c === 'r' ? M.RUBBLE : M.DIRT; }));
  return { W, H: rows.length, cells };
}
const carve = (g: M.Ground, x0: number, y0: number, x1: number, y1: number) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g.cells[y * g.W + x] = M.AIR; };
const go = (g: M.Ground, b: P.Body, k: Partial<P.Control>, s: number) => { const out: P.Hit[] = []; for (let i = 0; i < s / TICK - 1e-9; i++) { out.push(...P.step(g, b, { ...P.IDLE, ...k }, ENV)); assert.ok(!P.hits(g, b.x, b.y), `inside rock at ${b.x},${b.y}`); } return out; };

test('holding into dirt digs a tunnel two high at 5 to 6 cells a second', () => {
  for (const dx of [1, -1]) {
    const g = ground(PLAIN); carve(g, 14, 10, 15, 11);
    const b = P.newBody(15, 12 - P.HH);
    go(g, b, { dx }, 0.5);
    const x = b.x;
    go(g, b, { dx }, 1);
    const v = Math.abs(b.x - x);
    assert.ok(v >= 5 && v <= 6.3, `${v} cells a second`);
    let dug = 0, columns = 0;
    for (let i = 0; i < g.W; i++) { let n = 0; for (let y = 0; y < g.H; y++) n += +(g.cells[y * g.W + i] === M.AIR); dug += n; columns += +(n > 0); }
    assert.equal(dug, columns * 2);
  }
});
test('digging down and up is as quick, and a full cart moves at half speed', () => {
  for (const dy of [1, -1]) {
    const g = ground(PLAIN); carve(g, 14, 11, 15, 12);
    const b = P.newBody(15, 13 - P.HH);
    go(g, b, { dy }, 0.5);
    const y = b.y;
    go(g, b, { dy }, 0.9);
    assert.ok(Math.abs(b.y - y) / 0.9 > 4.5 && Math.abs(b.y - y) / 0.9 < 6.3, `${dy}: ${Math.abs(b.y - y) / 0.9}`);
  }
  const far = (cart: number[]) => { const g = ground(PLAIN); carve(g, 1, 10, 28, 11); const b = P.newBody(3, 12 - P.HH); b.cart = cart; go(g, b, { dx: 1 }, 1); return b.x - 3; };
  assert.ok(Math.abs(far([3, 3, 3, 3, 3]) / far([]) - 0.5) < 0.05);
});
test('wherever they start and whichever way they push, they keep moving', () => {
  for (let k = 0; k < 400; k++) {
    const g = ground(PLAIN), fx = 12 + (k * 0.377) % 1.6, fy = 10 + (k * 0.631) % 1.4;
    carve(g, 12, 10, 14, 12);
    const b = P.newBody(Math.max(12.7, Math.min(14.3, fx + 0.7)), Math.max(10.8, Math.min(12.2, fy + 0.8)));
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]], [dx, dy] = dirs[k % 8], x = b.x, y = b.y;
    go(g, b, { dx, dy }, 1.1);
    if (dx) assert.ok((b.x - x) * dx > 2, `${dx},${dy} from ${x},${y} got to ${b.x},${b.y}`);
    if (dy) assert.ok((b.y - y) * dy > 2, `${dx},${dy} from ${x},${y} got to ${b.x},${b.y}`);
    // Then round a corner.
    const [ex, ey] = dirs[(k >> 3) % 8], x2 = b.x, y2 = b.y;
    go(g, b, { dx: ex, dy: ey }, 1.1);
    assert.ok(Math.hypot(b.x - x2, b.y - y2) > 1.5, `turned ${ex},${ey}`);
  }
});
test('climbing a tunnel two wide is easy from anywhere in it, and letting go grips', () => {
  for (const x of [10.7, 11, 11.3]) {
    const g = ground(PLAIN); carve(g, 10, 2, 11, 21);
    const b = P.newBody(x, 22 - P.HH);
    go(g, b, { dy: -1 }, 1);
    assert.ok(b.y < 15.5, `climbed to ${b.y}`);
    go(g, b, {}, 0.3);
    const y = b.y;
    go(g, b, {}, 2);
    assert.ok(Math.abs(b.y - y) < 0.01 && b.grip);
    go(g, b, { dy: 1 }, 0.5);
    assert.ok(b.y > y + 3);
  }
});
test('up over a lip, and across a gap two wide', () => {
  const g = ground(PLAIN); carve(g, 10, 8, 20, 11); carve(g, 10, 12, 11, 18);
  const b = P.newBody(11, 19 - P.HH);
  go(g, b, { dy: -1 }, 1.1); go(g, b, { dx: 1 }, 0.5);
  assert.ok(b.x > 13 && b.y > 10.9 && b.y < 11.3, `${b.x},${b.y}`);
  go(g, b, { dx: -1 }, 0.5); go(g, b, {}, 0.5);
  const h = ground(PLAIN); carve(h, 3, 10, 26, 11); carve(h, 12, 12, 13, 20);
  const c = P.newBody(6, 12 - P.HH);
  go(h, c, { dx: 1 }, 1.2);
  assert.ok(c.x > 15 && Math.abs(c.y - 11.2) < 0.01, `${c.x},${c.y}`);
});
test('they stand on floors without hovering, and never leave the map or dig walls', () => {
  const g = ground(PLAIN.map((r, y) => (y < 2 || y > 21 ? 'W'.repeat(30) : 'W' + r.slice(2) + 'W'))); carve(g, 10, 10, 15, 13);
  const b = P.newBody(12, 11); go(g, b, {}, 1); go(g, b, { dy: -1 }, 0.1); go(g, b, {}, 1);
  assert.ok(b.grip || Math.abs(b.y - 13.2) < 0.01);
  const walls = g.cells.filter(v => v === M.WALL).length;
  for (const [dx, dy] of [[1, 0], [0, -1], [-1, -1], [-1, 1], [1, 1]]) go(g, b, { dx, dy }, 8);
  assert.equal(g.cells.filter(v => v === M.WALL).length, walls);
});
test('ore goes in the cart until it is full, then is left lying', () => {
  const g = ground(PLAIN); carve(g, 10, 10, 11, 11);
  for (let x = 12; x < 16; x++) g.cells[10 * 30 + x] = M.DIRT + 3 * 8;
  const b = P.newBody(11, 11.2); b.cart = [3, 3, 3];
  const dug = go(g, b, { dx: 1 }, 6).filter(h => h.e === 'dug' && M.oreOf(h.v) === 3);
  assert.deepEqual(dug.map(h => h.e === 'dug' && h.kept), [true, true, false, false]);
  assert.equal(P.load(b), 20);
});
test('boxed in by rubble, any direction gets out', () => {
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const g = ground(Array.from({ length: 24 }, () => 'r'.repeat(30)));
    const b = P.newBody(15, 12); // even with rubble on top of them
    for (let i = 0; i < 90; i++) P.step(g, b, { ...P.IDLE, dx, dy }, ENV);
    assert.ok((b.x - 15) * dx + (b.y - 12) * dy > 3, `${dx},${dy}: ${b.x},${b.y}`);
  }
});
test('falls report how far, and gripping on the way breaks them', () => {
  const g = ground(PLAIN); carve(g, 5, 1, 20, 21);
  const b = P.newBody(12, 2);
  const land = go(g, b, {}, 2).find(h => h.e === 'land');
  assert.ok(land?.e === 'land' && land.drop > 16);
  const h = ground(PLAIN); carve(h, 10, 1, 11, 21);
  const c = P.newBody(11, 2); go(h, c, { dy: 1 }, 0.6); go(h, c, {}, 0.5);
  assert.equal(c.fall, 0);
});
test('a ram needs a fresh press and a rest', () => {
  const g = ground(PLAIN); carve(g, 2, 10, 27, 11);
  const b = P.newBody(5, 11.2);
  assert.equal(go(g, b, { ram: true }, 3).filter(h => h.e === 'ram').length, 1);
  go(g, b, {}, 0.1);
  assert.equal(go(g, b, { ram: true, dx: -1 }, 0.2).filter(h => h.e === 'ram').length, 1);
});
test('riders stay in the cage, and water floats people up', () => {
  const g = ground(PLAIN), env = { water: 1e9, cx: 15, floor: 12, dump: false }, b = P.newBody(15, 11);
  b.ride = true; b.cart = [1, 2];
  for (let i = 0; i < 200; i++) P.step(g, b, { dx: 1, dy: -1, ram: true, dump: true }, env);
  assert.ok(b.x <= 15.5 + M.CAGE - P.HW + 1e-9 && b.y === 12 - P.HH && b.cart.length === 2);
  P.step(g, b, { ...P.IDLE, dump: true }, { ...env, dump: true });
  assert.deepEqual(b.cart, [2]); // the cheapest goes first
  for (let i = 0; i < 12; i++) P.step(g, b, { ...P.IDLE, dump: true }, { ...env, dump: true });
  assert.equal(b.cart.length, 1);
  for (let i = 0; i < 12; i++) P.step(g, b, { ...P.IDLE, dump: true }, { ...env, dump: true });
  assert.equal(b.cart.length, 0);
  carve(g, 5, 2, 20, 20);
  const c = P.newBody(12, 18);
  for (let i = 0; i < 120; i++) P.step(g, c, P.IDLE, { ...ENV, water: 4 });
  assert.ok(c.y < 15);
});
test('in a shaft, holding up or down and a side takes the next open passage rather than digging', () => {
  for (const dx of [1, -1]) for (const dy of [1, -1]) for (let k = 0; k < 12; k++) {
    const g = ground(Array.from({ length: 60 }, () => '#'.repeat(30))); carve(g, 14, 2, 15, 57); if (dx > 0) carve(g, 16, 30, 26, 31); else carve(g, 3, 30, 13, 31);
    const b = P.newBody(14.7 + k * 0.05, dy > 0 ? 22 + k * 0.5 : 32.5 + k * 0.3);
    const dug = go(g, b, { dx, dy }, 0.95).filter(h => h.e === 'dug');
    assert.ok((b.x - 15) * dx > 1 && Math.abs(b.y - 31) < 0.5, `${dx},${dy} got to ${b.x},${b.y}`);
    assert.equal(dug.length, 0);
  }
  const g = ground(PLAIN); carve(g, 14, 10, 15, 11); const b = P.newBody(15, 11.2); go(g, b, { dx: 1, dy: 1 }, 1);
  assert.ok(b.x > 17 && b.y > 13);
});
test('the worst piece for its weight is thrown out first', () => {
  for (const [cart, i] of [[[3, 1, 2], 1], [[4, 3, 2, 2], 3], [[5, 3], 1], [[4, 5], 1], [[1, 1, 3], 1]] as const) assert.equal(P.worst(cart), i);
});
