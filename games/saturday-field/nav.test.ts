import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from './nav.ts';
import * as P from './physics.ts';
import { Kit, win } from './kit.ts';
import { MAPS, worldOf } from './maps/index.ts';
import { testYard } from './maps/test-yard.ts';
import { MAP_NAMES } from './rules.ts';
import type { World } from './world.ts';

const make = (f: (k: Kit) => void): World => { const k = new Kit({ name: 't', w: 24, d: 24 }); k.zone(0, 0, 0, 2, 2); k.spawn(0, -10, -10); f(k); return k.done(); };

test('everything in the test yard can be walked to and left again', () => {
  const r = N.check(testYard());
  assert.deepEqual(N.problems(r), []);
  assert.equal(r.fraction, 1);
  assert.deepEqual([...new Set(r.areas.map(a => a.level))].sort(), ['ground', 'under', 'up']);
});

test('it notices a platform nobody can reach, a pit nobody can leave, a bad ladder and bad spawns', () => {
  const find = (f: (k: Kit) => void) => N.problems(N.check(make(f))).join('\n');
  assert.equal(find(() => {}), '');
  assert.match(find(k => k.box(3, 2, 3, '#fff', 4, 0, 4)), /unreachable: \(4\.\d, 2\.00/);
  assert.equal(find(k => k.off(3, 2, 3, '#fff', 4, 0, 4)), '');
  assert.match(find(k => k.dig(2, 2, 6, 6, -2)), /trap: \(4\.\d, -2\.00/);
  assert.match(find(k => { k.box(3, 1.1, 3, '#fff', -4, 0, 4); k.dig(0, 2, 4, 6, -3); k.roof(1, 2, 4, 6); }), /trap/);
  assert.match(find(k => { k.box(4, 4, 4, '#fff', 4, 0, 4); k.ladder(2, 4, 0, 4, 'w'); k.box(1, 1, 4, '#fff', 1.4, 3, 4); }), /ladder 0/);
  assert.match(find(k => k.spawn(1, 5, 5, 0, 3)), /in the air/);
  assert.match(find(k => { k.box(2, 2, 2, '#fff', 5, 0, 5); k.spawn(1, 5, 5); }), /inside something/);
  assert.match(find(k => k.house(4, 4, 7, 7, { n: [win()], s: [win()], inner: false })), /unreachable/);
});

test('jumps and crouching count, up to their limits', () => {
  const lost = (f: (k: Kit) => void) => N.check(make(f)).unreachable.length;
  assert.equal(lost(k => k.box(3, 1.1, 3, '#fff', 4, 0, 4)), 0);
  assert.equal(lost(k => k.box(3, 1.2, 3, '#fff', 4, 0, 4)), 1);
  for (const [gap, n] of [[1.25, 0], [1.1, 1]]) assert.equal(lost(k => { k.dig(-1, -12, 12, 12, -1); k.dig(-2, -12, -1, 12, -0.5); k.off(1, 3, 24, '#fff', 2, -1 + gap, 0); }), n);
});

test('a walker gets anywhere in the yard with real physics, up stairs and ladders and through crawl spaces', () => {
  const w = testYard(), nav = N.buildNav(w), walker = new N.Walker(nav), s = w.spawns[0], b = P.newBody(s.x, s.y, s.z);
  const spots: [number, number, number][] = [[-12.5, 6, 0], [2, 4.3, 7.5], [14, 4.3, 7.5], [8, 4.3, 16], [28, 3.3, 24], [-25, 6, 8], [-25, 3, 22], [-21, -3, -14], [22, -3, -20], [-2, 0, -18], [-8, -3, -10], [10, -1, 23], [-14, 3, 22], [16, 0, 1], [-28, 6, -4]];
  let seed = 11;
  const rnd = (n: number) => (seed = seed * 16807 % 2147483647) % n, up = [...nav.x.keys()].filter(i => !nav.off[i] && (nav.y[i] > 2 || nav.y[i] < -1 || nav.low[i]));
  const nodes = [...spots.map(p => N.nodeAt(nav, ...p)), ...Array.from({ length: 80 }, () => up[rnd(up.length)])];
  for (const [i, to] of nodes.entries()) {
    const name = `${i}: ${nav.x[to]}, ${nav.y[to]}, ${nav.z[to]}`;
    if (i < spots.length) assert.ok(Math.abs(nav.y[to] - spots[i][1]) < 0.3, name);
    assert.ok(walker.goTo(b, to), `no way to ${name}`);
    for (let t = 0; t < 3600 && !walker.arrived; t++) P.step(w, b, walker.control(b));
    assert.ok(walker.arrived, `stuck at ${b.x}, ${b.y}, ${b.z} going to ${name}`);
  }
});

test('a walker can look elsewhere on the way', () => {
  const w = testYard(), nav = N.buildNav(w), walker = new N.Walker(nav), s = w.spawns[0], b = P.newBody(s.x, s.y, s.z);
  assert.ok(walker.go(b, 8, 4.3, 16));
  for (let t = 0; t < 3600 && !walker.arrived; t++) { const k = walker.control(b, t / 50); P.step(w, b, k); }
  assert.ok(walker.arrived);
});

test('every map is listed in order, and is built once', () => {
  assert.deepEqual(MAPS.map(m => m.name), MAP_NAMES);
  MAPS.forEach((m, i) => { assert.equal(worldOf(i).name, m.name); assert.equal(worldOf(i), worldOf(i)); });
});
