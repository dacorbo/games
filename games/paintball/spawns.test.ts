import test from 'node:test';
import assert from 'node:assert/strict';
import { Kit } from './kit.ts';
import { exposed, pickSpawn, type Around } from './spawns.ts';
import { MAPS, worldOf } from './maps/index.ts';
import type { World } from './world.ts';

const make = (f: (k: Kit) => void): World => { const k = new Kit({ name: 't', w: 64, d: 56 }); k.zone(0, 0, 0, 2, 2); f(k); return k.done(); };
const none: Around = { enemies: [], friends: [], outs: [], used: [] };
const at = (x: number, z: number) => ({ x, y: 0, z, crouch: false });
const tries = (w: World, side: number, a: Around) => Array.from({ length: 60 }, () => pickSpawn(w, side, a));

test('nobody comes in where an enemy can see, or on top of one behind a wall', () => {
  const w = make(k => { k.box(40, 4, 1, '#fff', 0, 0, 0); k.spawn(0, -10, 10); k.spawn(0, 10, 10); k.spawn(0, 0, -20); k.spawn(0, 0, -2); });
  const enemy = at(0, 3);
  assert.deepEqual(w.spawns.map(s => exposed(w, s, enemy)), [true, true, false, false]);
  for (const s of tries(w, 0, { ...none, enemies: [enemy] })) assert.equal(s.z, -20);
});

test('sides are kept on teams, and anywhere will do alone', () => {
  const w = make(k => { k.spawn(0, -20, 0); k.spawn(1, 20, 0); });
  for (const side of [0, 1]) for (const s of tries(w, side, { ...none, enemies: [at(side ? 20 : -20, 0)] })) assert.equal(s.side, side);
  assert.equal(new Set(tries(w, -1, none)).size, 2);
});

test('recent trouble, teammates and the last one used are avoided, until forgotten', () => {
  const w = make(k => { k.spawn(0, -20, 0); k.spawn(0, 20, 0); });
  const near = { x: -20, y: 0, z: 1 };
  const other = (a: Partial<Around>) => tries(w, 0, { ...none, ...a }).every(s => s.x === 20);
  assert.ok(other({ outs: [{ ...near, ago: 0 }, { ...near, ago: 1 }] }));
  assert.ok(other({ friends: [at(-20, 0.5)] }));
  assert.ok(other({ used: [{ x: -20, y: 0, z: 0, ago: 0.1 }] }));
  assert.ok(!other({ outs: [{ ...near, ago: 6 }] }));
});

test('not further off than it needs to be', () => {
  const w = make(k => { k.box(1, 4, 40, '#fff', -20, 0, 0); k.spawn(0, -30, 0); k.spawn(0, 8, 24); k.box(8, 4, 1, '#fff', 8, 0, 20); });
  for (const s of tries(w, -1, { ...none, enemies: [at(8, 2)] })) assert.equal(s.x, 8);
});

test('every map has enough spawns, and one is always found', () => {
  MAPS.forEach((_, i) => {
    const w = worldOf(i);
    for (const side of [0, 1]) assert.ok(w.spawns.filter(s => s.side === side).length >= 8, w.name);
    assert.ok(pickSpawn(w, -1, { ...none, enemies: w.spawns.map(s => ({ ...s, crouch: false })) }));
  });
});
