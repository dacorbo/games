import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from './rules.ts';
import * as N from './nav.ts';
import * as P from './physics.ts';
import { Kit } from './kit.ts';
import { buildLevel, faults, type Level } from './level.ts';
import { MAPS, worldOf } from './maps/index.ts';
import { groundAt, overlaps, sees } from './world.ts';

const bare = (...pieces: Level['pieces']): Level => ({ name: 't', w: 40, d: 40, pieces: [{ piece: 'hill-zone', x: 15, z: 15 }, ...pieces] });

MAPS.forEach(({ name, level }, i) => {
  const w = worldOf(i), nav = N.buildNav(w), at = (p: { x: number; y: number; z: number }) => N.nodeAt(nav, p.x, p.y, p.z), hill = at(w.zone);

  test(`${name}: it is written as a level should be`, () => assert.deepEqual(faults(level), []));
  test(`${name}: everywhere can be walked to and left again`, () => { const r = N.check(w, { nav }); assert.deepEqual(N.problems(r), []); assert.equal(r.fraction, 1); });

  test(`${name}: both sides have eight spawns on the ground, out of sight of each other`, () => {
    for (const side of [0, 1]) assert.ok(w.spawns.filter(s => s.side === side).length >= 8);
    for (const s of w.spawns) { assert.ok(groundAt(w, s.x, s.z) === 0 && s.y === 0); assert.equal(w.spawns.filter(t => Math.hypot(t.x - s.x, t.z - s.z) < 2).length, 1); }
    for (const a of w.spawns) for (const b of w.spawns) if (a.side !== b.side) for (const h of [0.5, G.EYE_LOW, G.EYE]) assert.ok(!sees(w, a.x, a.y + G.EYE, a.z, b.x, b.y + h, b.z), `${a.x}, ${a.z} sees ${b.x}, ${b.z}`);
  });

  test(`${name}: both sides have as far to go to the hill`, () => {
    const far = (s: { x: number; y: number; z: number }) => { const p = N.path(nav, at(s), hill); assert.ok(p, `no way from ${s.x}, ${s.z}`); let d = 0, q = s; for (const t of p) { d += Math.hypot(t.x - q.x, t.y - q.y, t.z - q.z); q = t; } return d; };
    const [a, b] = [0, 1].map(side => w.spawns.filter(s => s.side === side).map(far).sort((p, q) => p - q)), mean = (l: number[]) => l.reduce((p, q) => p + q) / l.length;
    assert.ok(Math.abs(mean(a) - mean(b)) < 3, `${mean(a)} and ${mean(b)}`);
    assert.ok(Math.abs(a[0] - b[0]) < 5 && Math.abs(a.at(-1)! - b.at(-1)!) < 8, `${a} and ${b}`);
    assert.ok(Math.max(...a, ...b) < 110 && Math.min(...a, ...b) > 25);
  });

  test(`${name}: it has an underground and somewhere high, and a walker gets all over it with real physics`, () => {
    const { areas } = N.check(w, { nav });
    for (const level of ['under', 'up']) assert.ok(areas.filter(a => a.level === level).length >= 6, level);
    // Room to stand, not on the rim of something.
    const roomy = (n: number) => [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]].every(([i, j]) => P.fits(w, nav.x[n] + i, nav.y[n], nav.z[n] + j) && overlaps(w, nav.x[n] + i - 0.1, nav.y[n] - 0.1, nav.z[n] + j - 0.1, nav.x[n] + i + 0.1, nav.y[n] + 0.05, nav.z[n] + j + 0.1));
    // One place in each 8 m of each storey, by whichever is nearest its middle.
    const spots = new Map<string, number>();
    for (let n = 0; n < nav.x.length; n++) if (!nav.off[n] && !nav.low[n] && roomy(n)) { const k = `${Math.floor(nav.x[n] / 8)} ${Math.floor(nav.y[n] / 3 + 0.5)} ${Math.floor(nav.z[n] / 8)}`, d = (j: number) => Math.hypot((nav.x[j] % 8 + 8) % 8 - 4, (nav.z[j] % 8 + 8) % 8 - 4), was = spots.get(k); if (was === undefined || d(n) < d(was)) spots.set(k, n); }
    const s = w.spawns[0], b = P.newBody(s.x, s.y, s.z), walker = new N.Walker(nav);
    for (const n of spots.values()) {
      const to = `${nav.x[n]}, ${nav.y[n]}, ${nav.z[n]}`;
      assert.ok(walker.goTo(b, n), `no way to ${to}`);
      for (let t = 0; t < 60 * 100 && !walker.arrived; t++) P.step(w, b, walker.control(b));
      assert.ok(walker.arrived, `stuck at ${b.x}, ${b.y}, ${b.z} going to ${to}`);
    }
  });
});

test('faults in a level are found', () => {
  assert.deepEqual(faults(bare()), []);
  assert.match(faults(bare({ piece: 'spaceship', x: 0, z: 0 })).join(), /no piece called spaceship/);
  assert.match(faults(bare({ piece: 'crate', x: 0, z: 0, set: { colour: 1 } })).join(), /has no colour/);
  assert.match(faults(bare({ piece: 'crate', x: 0, z: 0, set: { s: 99 } })).join(), /can't have s 99/);
  assert.match(faults(bare({ piece: 'room', x: 0.5, z: 0 })).join(), /whole metres/);
  assert.match(faults(bare({ piece: 'crate', x: 30, z: 0 })).join(), /off the map/);
  assert.match(faults({ ...bare(), pieces: [] }).join(), /0 hills/);
});

test('what order the pieces are listed in does not matter to what is dug', () => {
  const l = [{ piece: 'tunnel', x: 0, z: 0 }, { piece: 'ramp', x: 7, z: 0, turn: 3 }, { piece: 'roof-opening', x: -4, z: 0 }, { piece: 'pond', x: 0, z: 14 }];
  const [a, b] = [l, [...l].reverse()].map(p => buildLevel(bare(...p)));
  assert.deepEqual(a.terrain.h, b.terrain.h); assert.deepEqual(a.terrain.cap, b.terrain.cap);
  assert.equal(a.boxes.filter(q => q.y1 === 0).length, b.boxes.filter(q => q.y1 === 0).length);
});

test('a piece turned a quarter four times is itself again, and half round it is mirrored', () => {
  const make = (piece: string, turn: number) => buildLevel(bare({ piece, x: 0, z: 0, turn }));
  for (const piece of ['castle-turret', 'mill', 'house-with-cellar', 'ramp', 'spawn-base']) {
    const [a, b] = [0, 2].map(t => make(piece, t)), key = (s: number) => (q: { x0: number; x1: number; y0: number; z0: number; z1: number }) => [s > 0 ? q.x0 : -q.x1, q.y0, s > 0 ? q.z0 : -q.z1].map(v => v.toFixed(5).replace('-0.00000', '0.00000')).join();
    assert.deepEqual(a.ladders.map(key(1)).sort(), b.ladders.map(key(-1)).sort());
    assert.deepEqual([...a.terrain.h], [...b.terrain.h].reverse(), piece);
    assert.equal(a.boxes.length, b.boxes.length);
  }
  const k = new Kit({ name: 't', w: 20, d: 20 });
  for (let t = 0; t < 4; t++) k.placed(0, 0, 0, t, () => k.spawn(0, 0, -5, 0));
  assert.deepEqual(k.spawns.map(s => [s.x, s.z, Math.round(-Math.sin(s.yaw)) + 0, Math.round(-Math.cos(s.yaw)) + 0]), [[0, -5, 0, -1], [5, 0, 1, 0], [0, 5, 0, 1], [-5, 0, -1, 0]]);
});

test('a tunnel under a creek keeps the bed over it, with headroom', () => {
  const w = buildLevel(bare({ piece: 'creek', x: 0, z: 0 }, { piece: 'tunnel', x: 0, z: 0, turn: 1, set: { depth: 4, l: 20 } }));
  const bed = w.boxes.filter(b => !b.deco && b.x0 < 0.5 && b.x1 > 0.5 && b.z0 < 0.5 && b.z1 > 0.5 && b.y1 < -0.3);
  assert.ok(Math.max(...bed.map(b => b.y1)) === -1.3 && Math.min(...bed.map(b => b.y0)) > -4 + G.TALL);
});
