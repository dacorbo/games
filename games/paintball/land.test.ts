import test from 'node:test';
import assert from 'node:assert/strict';
import { bake } from './bake.ts';
import { countryOf, vistaOf } from './land.ts';
import { buildLevel, faults, type Level } from './level.ts';
import { PLACES, type Surroundings } from './surroundings.ts';
import { read, write } from './editor/text.ts';

const bare = (surroundings: Surroundings | undefined, w = 126, d = 110): Level => ({ name: 't', w, d, surroundings, pieces: [{ piece: 'hill-zone', x: 0, z: 0 }] });
const run = <T>(g: Generator<number, T>): T => { for (;;) { const r = g.next(); if (r.done) return r.value; } };

for (const id of Object.keys(PLACES) as Surroundings[]) for (const [w, d] of [[126, 110], [128, 112], [40, 60], [200, 90]]) test(`${id} keeps off a map of ${w} by ${d}, and meets it level`, () => {
  const world = buildLevel(bare(id, w, d)), c = countryOf(world)!, v = run(vistaOf(world));
  for (let x = -w / 2; x <= w / 2; x++) for (const s of [-1, 1]) assert.equal(c.block(x, s * (d / 2 + 0.5), 1), 0);
  for (let z = -d / 2; z <= d / 2; z++) for (const s of [-1, 1]) assert.equal(c.block(s * (w / 2 + 0.5), z, 1), 0);
  for (const p of v.parts) for (let i = 0; i < p.pos.length; i += 3) {
    assert.ok(Number.isFinite(p.pos[i + 1]));
    assert.ok(Math.abs(p.pos[i]) >= w / 2 - 0.01 || Math.abs(p.pos[i + 2]) >= d / 2 - 0.01, `${p.pos.slice(i, i + 3)} is on the map`);
  }
  const triangles = v.parts.reduce((n, p) => n + p.idx.length / 3, 0);
  assert.ok(triangles < 700_000, `${triangles} triangles`);
});
test('a level without surroundings has the flat meadow', () => {
  const w = buildLevel(bare(undefined));
  assert.equal(countryOf(w), null);
  assert.equal(run(bake(w)).vista.parts.length, 0);
});
test('surroundings change nothing that is played on', () => {
  const [a, b] = [undefined, 'alpine' as const].map(s => buildLevel(bare(s)));
  assert.deepEqual(a.terrain, b.terrain); assert.deepEqual(a.boxes.filter(q => !q.deco), b.boxes.filter(q => !q.deco));
});
test('a creek that leaves the map runs on beyond it', () => {
  const l = bare('valley'); l.pieces.push({ piece: 'creek', x: 0, z: 0, set: { course: [[-63, 0], [63, 0]] } });
  const c = countryOf(buildLevel(l))!;
  for (const x of [63.5, 70, 100]) for (const s of [-1, 1]) { let low = 9; for (let z = -20; z <= 20; z++) low = Math.min(low, c.height(s * x, z)); assert.ok(low < -0.6, `${s * x}: ${low}`); }
});
test('they are written, read back and checked', () => {
  assert.deepEqual(read(write(bare('coast'))).level, bare('coast'));
  assert.match(faults({ ...bare('valley'), surroundings: 'moon' as Surroundings }).join(), /no surroundings called moon/);
  assert.ok(buildLevel({ ...bare('valley'), surroundings: 'moon' as Surroundings }));
});
