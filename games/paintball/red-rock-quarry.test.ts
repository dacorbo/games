import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from './nav.ts';
import * as P from './physics.ts';
import * as G from './rules.ts';
import { redRockQuarry } from './maps/red-rock-quarry.ts';
import { groundAt, sees } from './world.ts';

const w = redRockQuarry(), nav = N.buildNav(w), hill: [number, number, number] = [w.zone.x, w.zone.y, w.zone.z];
/** Places that must all be within reach. */
const PLACES: Record<string, [number, number, number]> = {
  'north shaft': [-20, -3, -12], 'south shaft': [-20, -3, 12], 'main shaft': [-14, -3, -3], 'ore room': [-25, -3, 0], 'north gallery': [-25, -3, -8], 'south gallery': [-25, -3, 8], 'middle gallery': [-8, -3, 0], cavern: [3.5, -4, -1], 'east gallery': [9, -3, -2], 'lift room': [15, -3, -3],
  'mesa tunnels': [3.4, 0, -3.4], 'mesa top': [8, 5.6, 5], 'high bridge': [14.5, 5.6, -8], 'east rock': [22, 5.6, -13], 'west rock': [-27, 4, 7], 'southeast block': [14, 2.8, 15], 'southeast ledge': [21, 2.8, 17], 'south spire': [26, 4, 10], 'southwest rock': [-28, 3, 21], 'northwest rock': [-27, 4.5, -19], 'north rock': [9, 3.6, -22], 'south rock': [-9, 3.4, 22], lookout: [29, 4.8, -23], 'hut roof': [-13, 3, 14], hut: [15, 0, 24],
};
const spawns = w.spawns.map(s => ({ ...s, at: N.nodeAt(nav, s.x, s.y, s.z) }));
const far = (from: number, to: number) => { const p = N.path(nav, from, to); assert.ok(p, 'no way'); let l = 0, q = { x: nav.x[from], z: nav.z[from] }; for (const t of p) { l += Math.hypot(t.x - q.x, t.z - q.z); q = t; } return l; };

test('everything can be walked to and left again', () => assert.deepEqual(N.problems(N.check(w, { nav })), []));

test('each side has at least eight spawns out in the open air, and none sees one of the other side', () => {
  for (const side of [0, 1]) assert.ok(w.spawns.filter(s => s.side === side).length >= 8);
  for (const s of w.spawns) { assert.ok(groundAt(w, s.x, s.z) === 0 && s.y === 0); assert.equal(w.spawns.filter(t => Math.hypot(t.x - s.x, t.z - s.z) < 2).length, 1); }
  for (const a of w.spawns) for (const b of w.spawns) if (a.side < b.side) for (const h of [0.5, G.EYE_LOW, G.EYE]) assert.ok(!sees(w, a.x, a.y + G.EYE, a.z, b.x, b.y + h, b.z), `${a.x}, ${a.z} sees ${b.x}, ${b.z}`);
});

test('both sides have as far to go to the hill', () => {
  const [a, b] = [0, 1].map(side => spawns.filter(s => s.side === side).map(s => far(s.at, N.nodeAt(nav, ...hill))).sort((p, q) => p - q));
  const mean = (l: number[]) => l.reduce((p, q) => p + q) / l.length;
  assert.ok(Math.abs(mean(a) - mean(b)) < 2, `${mean(a)} and ${mean(b)}`);
  assert.ok(Math.abs(a[0] - b[0]) < 4 && Math.abs(a.at(-1)! - b.at(-1)!) < 8, `${a} and ${b}`);
  assert.ok(Math.max(...a, ...b) < 65 && Math.min(...a, ...b) > 25);
});

test('there is a way from every spawn to the hill and to every place underground and above, and back', () => {
  for (const [name, p] of Object.entries(PLACES)) {
    const at = N.nodeAt(nav, ...p);
    assert.ok(at >= 0 && Math.abs(nav.y[at] - p[1]) < 0.3 && !nav.low[at], name);
    for (const s of spawns) assert.ok(N.path(nav, s.at, at), `${name} from ${s.x}, ${s.z}`);
    assert.ok(N.path(nav, at, N.nodeAt(nav, ...hill)), `the hill from ${name}`);
  }
  for (const s of spawns) assert.ok(N.path(nav, s.at, N.nodeAt(nav, ...hill)));
});

test('a body gets to all of them with real physics', () => {
  const walker = new N.Walker(nav), s = w.spawns[0], b = P.newBody(s.x, s.y, s.z);
  for (const [name, p] of [...Object.entries(PLACES), ...w.spawns.map((q, i): [string, [number, number, number]] => [`spawn ${i}`, [q.x, q.y, q.z]]), ['hill', hill] as const]) {
    assert.ok(walker.go(b, ...p as [number, number, number]), name);
    for (let t = 0; t < 4800 && !walker.arrived; t++) P.step(w, b, walker.control(b));
    assert.ok(walker.arrived, `stuck at ${b.x}, ${b.y}, ${b.z} going to ${name}`);
  }
});
