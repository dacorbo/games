import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from './nav.ts';
import * as P from './physics.ts';
import { groundAt, sees } from './world.ts';
import { fortPaintball } from './maps/fort-paintball.ts';

const w = fortPaintball(), n = N.buildNav(w), at = (x: number, y: number, z: number) => N.nodeAt(n, x, y, z), hill = at(w.zone.x, w.zone.y, w.zone.z);
const PLACES: [name: string, x: number, y: number, z: number][] = [['the west tunnel', -21, -3, -4], ['the east tunnel', 21, -3, 4], ['the west cellar', -12, -3, -12], ['the east cellar', 12, -3, 12], ['the guard room', 22, -3, 7], ['the dungeon', 0, -3, -2.5], ['a cell', 4.2, -3, 6], ['the south wall', 0, 4.3, 17.2], ['the north wall', 0, 4.3, -17.2], ['a turret', 20.4, 7.2, 17.2], ['the other turrets', -20.4, 7.2, 17.2]];
const far = (s: { x: number; y: number; z: number }) => {
  const p = N.path(n, at(s.x, s.y, s.z), hill);
  assert.ok(p, `no way to the hill from ${s.x}, ${s.z}`);
  let d = 0, l = s;
  for (const q of p) { d += Math.hypot(q.x - l.x, q.y - l.y, q.z - l.z); l = q; }
  return d;
};

test('Fort Paintball: everywhere can be reached and left', () => {
  const r = N.check(w, { nav: n });
  assert.deepEqual(N.problems(r), []);
  assert.equal(r.fraction, 1);
});

test('Fort Paintball: both sides have eight spawns above ground, about as far from the hill, and out of sight of each other', () => {
  const [red, blue] = [0, 1].map(s => w.spawns.filter(q => q.side === s));
  assert.deepEqual([red.length, blue.length], [8, 8]);
  for (const s of w.spawns) assert.ok(s.y >= 0 && groundAt(w, s.x, s.z) >= 0);
  const [a, b] = [red, blue].map(l => l.map(far).sort((p, q) => p - q)), mean = (l: number[]) => l.reduce((p, q) => p + q) / l.length;
  assert.ok(Math.abs(mean(a) - mean(b)) < 1, `${mean(a)} and ${mean(b)}`);
  assert.ok(Math.abs(a[0] - b[0]) < 1 + 2, `${a[0]} and ${b[0]}`);
  for (const p of red) for (const q of blue) for (const h of [P.eyeOf({ y: 0, crouch: false }), 1]) assert.ok(!sees(w, p.x, p.y + 1.65, p.z, q.x, q.y + h, q.z) && !sees(w, q.x, q.y + 1.65, q.z, p.x, p.y + h, p.z), `${p.x}, ${p.z} sees ${q.x}, ${q.z}`);
});

test('Fort Paintball: every spawn and the hill can get to every place, and back', () => {
  const ends = [hill, ...w.spawns.map(s => at(s.x, s.y, s.z))];
  for (const [name, x, y, z] of PLACES) {
    const i = at(x, y, z);
    assert.ok(i >= 0 && Math.abs(n.y[i] - y) < 0.3, `${name} isn't there`);
    const to = N.flood(n, [i], { back: true }), from = N.flood(n, [i]);
    for (const e of ends) assert.ok(to[e] && from[e], `${name} is cut off`);
  }
});

test('Fort Paintball: a walker gets through it all with real physics', () => {
  const b = P.newBody(w.spawns[0].x, w.spawns[0].y, w.spawns[0].z), k = new N.Walker(n);
  for (const [name, x, y, z] of [...PLACES, ['the hill', w.zone.x, w.zone.y, w.zone.z]] as const) {
    assert.ok(k.go(b, x, y, z), name);
    for (let t = 0; t < 60 * 90 && !k.arrived; t++) P.step(w, b, k.control(b));
    assert.ok(k.arrived, `stuck at ${b.x}, ${b.y}, ${b.z} on the way to ${name}`);
  }
});
