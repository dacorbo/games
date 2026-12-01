import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { buildLevel, type Level } from '../level.ts';
import { MAPS } from '../maps/index.ts';
import { History, add, blank, duplicate, move, remove, reorder, select, setField, setY, settle, tidy, turn, valueOf, type Doc } from './doc.ts';
import { build, place, shapeOf } from './shape.ts';
import { read, write } from './text.ts';

const dir = new URL('../levels/', import.meta.url);
const files = readdirSync(dir).filter(f => f.endsWith('.json'));

for (const f of files) test(`${f} reads and writes back byte for byte`, () => {
  const text = readFileSync(new URL(f, dir), 'utf8'), r = read(text);
  assert.deepEqual(r.wrong, undefined);
  assert.equal(write(r.level!), text);
});

test('what is wrong with a file is said in words, never thrown', () => {
  for (const t of ['', '{', '[]', '{"name":"x"}', '{"name":"x","w":10,"d":10,"pieces":[{"piece":3}]}', 'null', '{"name":"x","w":10,"d":10,"pieces":[],"colour":1}', '{"name":"x","w":10,"d":10,"pieces":[],"palette":{"skyy":"#fff"}}']) {
    const r = read(t);
    assert.ok(r.wrong?.length && r.wrong.every(w => typeof w === 'string' && w.length > 5), t);
  }
  assert.match(read('{\n"name": "x",\n"w": 10\n"d": 4}').wrong![0], /line 4/);
  assert.equal(read(write(blank())).level?.name, 'New level');
});

test('a piece is written with only what differs from its own', () => {
  assert.deepEqual(tidy({ piece: 'crate', x: 1.0000000001, z: 2, turn: 4, y: undefined, set: { s: 1.4 } }), { piece: 'crate', x: 1, z: 2 });
  assert.equal(JSON.stringify(tidy({ set: { s: 2 }, turn: 1, y: 3, z: 2, x: 1, piece: 'crate' })), '{"piece":"crate","x":1,"z":2,"y":3,"turn":1,"set":{"s":2}}');
  assert.deepEqual(tidy({ piece: 'crate', x: 0, z: 0, turn: -1 }), { piece: 'crate', x: 0, z: 0, turn: 3 });
});

const doc = (): Doc => ({ level: blank('T', 40, 40), sel: [] });
test('steps change a new level and leave the old one be', () => {
  const a = doc(), b = add(a, { piece: 'crate', x: 2, z: 3 });
  assert.equal(a.level.pieces.length, 1);
  assert.deepEqual(b.sel, [1]);
  const c = setField(b, [1], 's', 2), e = setField(c, [1], 's', 1.4);
  assert.deepEqual(c.level.pieces[1].set, { s: 2 });
  assert.equal(e.level.pieces[1].set, undefined);
  assert.equal(valueOf(e.level.pieces[1], 's'), 1.4);
  assert.equal(c.level.pieces[0], b.level.pieces[0]); // untouched pieces are shared
  assert.deepEqual(move(b, [1], 0.1, 0.2).level.pieces[1], { piece: 'crate', x: 2.1, z: 3.2 });
  assert.equal(setY(setY(b, [1], 3), [1], undefined).level.pieces[1].y, undefined);
  assert.deepEqual(turn(b, [1]).level.pieces[1].turn, 1);
  assert.deepEqual(remove(b, [0]).level.pieces, [{ piece: 'crate', x: 2, z: 3 }]);
  const d2 = duplicate(b, [1], 1, 0);
  assert.deepEqual([d2.level.pieces[2], d2.sel], [{ piece: 'crate', x: 3, z: 3 }, [2]]);
  assert.deepEqual(settle(b, { soil: '#123456' }).level.soil, '#123456');
  assert.ok(!('soil' in settle(settle(b, { soil: '#123456' }), { soil: undefined }).level));
  assert.deepEqual(select(b, [5, 1, 1, 0]).sel, [0, 1]);
});

test('turning several turns them about their middle', () => {
  const b = add(doc(), { piece: 'crate', x: 0, z: 0 }, { piece: 'crate', x: 4, z: 0 }), t = turn(b, [1, 2]);
  assert.deepEqual(t.level.pieces.slice(1).map(p => [p.x, p.z, p.turn]), [[2, -2, 1], [2, 2, 1]]);
  assert.deepEqual(turn(turn(turn(t, [1, 2]), [1, 2]), [1, 2]).level.pieces, b.level.pieces);
});

test('reordering keeps the selection on the same pieces', () => {
  const b = select(add(doc(), { piece: 'crate', x: 1, z: 0 }, { piece: 'barrel', x: 2, z: 0 }), [2]), r = reorder(b, 2, 0);
  assert.deepEqual(r.level.pieces.map(p => p.piece), ['barrel', 'hill-zone', 'crate']);
  assert.deepEqual(r.sel, [0]);
});

test('undo takes a drag back at once, and other steps one at a time', () => {
  const h = new History(doc());
  h.apply(d => add(d, { piece: 'crate', x: 0, z: 0 }));
  for (let i = 0; i < 10; i++) h.apply(d => move(d, [1], 1, 0), 'drag');
  h.seal();
  h.apply(d => move(d, [1], 0, 1), 'drag');
  assert.deepEqual([h.now.level.pieces[1].x, h.now.level.pieces[1].z], [10, 1]);
  h.undo(); assert.equal(h.now.level.pieces[1].z, 0); assert.equal(h.now.level.pieces[1].x, 10);
  h.undo(); assert.equal(h.now.level.pieces[1].x, 0);
  h.undo(); assert.equal(h.now.level.pieces.length, 1);
  assert.ok(!h.canUndo);
  h.redo(); h.redo(); assert.equal(h.now.level.pieces[1].x, 10);
  h.apply(d => select(d, [0])); // only the selection: no step
  h.undo(); assert.equal(h.now.level.pieces[1].x, 0);
  h.apply(d => remove(d, [1])); assert.ok(!h.canRedo);
  // What changes nothing is no step.
  h.apply(d => add(d, { piece: 'crate', x: 0, z: 0, set: { s: 2 } }));
  const was = h.now;
  h.seal(); h.apply(d => setField(d, [1], 's', 2)); h.apply(d => move(d, [1], 0, 0)); h.apply(d => settle(d, { name: 'T' }));
  assert.equal(h.now, was);
});

test('the editor builds the shipped levels as the game does', () => {
  for (const { name, level } of MAPS) {
    const b = build(level), w = buildLevel(level);
    assert.deepEqual(b.errors, [], name);
    assert.ok(b.ys.every(Number.isFinite), name);
    assert.equal(b.world!.boxes.length, w.boxes.length, name);
    assert.deepEqual([...b.world!.terrain.h], [...w.terrain.h], name);
  }
});

test('a level that fails is built as far as it goes', () => {
  const l: Level = { name: 'T', w: 40, d: 40, pieces: [{ piece: 'crate', x: 0, z: 0 }, { piece: 'nothing', x: 1, z: 1 }] };
  const b = build(l);
  assert.ok(b.world);
  assert.ok(Number.isNaN(b.ys[1]));
  assert.ok(build({ ...l, w: 41 }).errors.length);
});

test('shapes cover what a piece makes, and turn with it', () => {
  const s = shapeOf('cottage');
  assert.ok(s.box[2] - s.box[0] >= 7 && s.box[3] - s.box[1] >= 6 && s.y1 > 3);
  const t = shapeOf('tunnel', { l: 20 });
  assert.ok(t.box[2] - t.box[0] >= 20 && t.y0 <= -3);
  assert.ok(shapeOf('roof-opening').rects.length);
  assert.ok(shapeOf('team-spawn').points.length === 1);
  assert.deepEqual(place([0, 0, 4, 2], { x: 10, z: 10, turn: 1 }), [8, 10, 10, 14]);
});
