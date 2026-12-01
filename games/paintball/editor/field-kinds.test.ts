import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLevel, type Level } from '../level.ts';
import { pieceOf } from '../pieces/index.ts';
import { fitGap, fitOpening, freeSpot, insertPoint, kindOf, movePoint, openingTrouble, pointRule, railOf, removePoint, reshape, toLocal, toMap, wallOf, type Pt } from './field-kinds.ts';

const creek = pointRule('creek', true), free = pointRule('other', false);
const line: Pt[] = [[-10, 2], [-4, -2], [4, 2], [10, 0]];

test('points move on whole metres for a piece that digs, and the creek’s stay west to east', () => {
  assert.deepEqual(movePoint(line, 1, [-3.4, -1.6], creek)[1], [-3, -2]);
  assert.deepEqual(movePoint(line, 1, [20, 5], creek)[1], [4, 5]);
  assert.deepEqual(movePoint(line, 1, [-20, 5], creek)[1], [-10, 5]);
  assert.deepEqual(movePoint(line, 0, [-30, 0], creek)[0], [-30, 0]);
  assert.deepEqual(movePoint(line, 1, [20.04, 5], free)[1], [20, 5]);
  assert.equal(movePoint(line, 1, [NaN, 0], creek), line);
  assert.equal(movePoint(line, 1, [-4, -2], creek), line);
});

test('points go in halfway, or past the end, and never out of order', () => {
  assert.deepEqual(insertPoint(line, 1, creek), [[-10, 2], [-4, -2], [0, 0], [4, 2], [10, 0]]);
  assert.deepEqual(insertPoint(line, 3, creek).at(-1), [13, -1]);
  assert.deepEqual(insertPoint(line, 0, creek, [-20, 7])[1], [-10, 7]);
  assert.deepEqual(insertPoint([[0, 0], [1, 0]], 0, creek)[1], [1, 0]);
  assert.deepEqual(insertPoint([[0, 0], [0, 3]], 1, creek).at(-1), [1, 5]);
  assert.equal(insertPoint(line, 9, creek), line);
});

test('points come out down to what the piece needs and no further', () => {
  assert.deepEqual(removePoint(line, 0, creek), line.slice(1));
  const two = line.slice(0, 2);
  assert.equal(removePoint(two, 0, creek), two);
  assert.equal(removePoint(line, -1, creek), line);
});

test('the creek’s points are in its own frame, turned with it', () => {
  for (const turn of [0, 1, 2, 3]) {
    const p = { piece: 'creek', x: 5, z: -3, turn };
    assert.deepEqual(toLocal(p, ...toMap(p, [4, 2])), [4, 2]);
  }
  assert.deepEqual(toMap({ piece: 'creek', x: 5, z: -3, turn: 1 }, [4, 2]), [3, 1]);
});

test('a creek edited this way still builds', () => {
  let c = insertPoint(line, 2, creek); c = movePoint(c, 3, [5, 9], creek); c = removePoint(c, 0, creek);
  const level: Level = { name: 't', w: 60, d: 60, pieces: [{ piece: 'hill-zone', x: 0, z: 20 }, { piece: 'creek', x: 0, z: 0, set: { course: c } }] };
  assert.ok(buildLevel(level));
});

test('openings fit inside their wall, between floor and top', () => {
  const v = { w: 9, d: 8, storeys: 2, roof: 'gable', n: [[-2, 1.5, 1.1, 2.2]] }, n = wallOf('tall-house', 'n', v)!, e = wallOf('tall-house', 'e', v)!;
  assert.deepEqual([n.l, n.h, n.half], [9, 3, 4.05]);
  assert.deepEqual([e.l, e.half], [7.2, 3.55]);
  assert.deepEqual(fitOpening([5, 1.5, 1.1, 2.2], n), [3.3, 1.5, 1.1, 2.2]);
  assert.deepEqual(fitOpening([0, 20, -1, 9], n), [0, 8.1, 0, 3]);
  assert.deepEqual(fitOpening([0, 0, 2.9, 2.95], n), [0, 0.3, 2.7, 3]);
  assert.deepEqual(fitOpening([7, 2, 0, 2.3], null), [7, 2, 0, 2.3]);
  assert.deepEqual(wallOf('tall-house', 'upN', v)?.derived, [[-2, 1.5, 1.1, 2.2]]);
  assert.equal(wallOf('tall-house', 'upN', { ...v, storeys: 1 })?.note, 'Only used with two storeys or more.');
  assert.equal(wallOf('flat-roof-house', 'n', { ...v, roof: 'flat', storeys: 1 })?.h, 2.7);
  assert.deepEqual(wallOf('castle-wall', 'holes', { l: 17.7 }), { l: 17.7, h: 4, half: 8.85, outside: 's' });
  assert.equal(wallOf('cottage', 'walls', v), null);
});

test('door and window are the usual shapes, and new ones go where there is room', () => {
  const n = wallOf('wall', 'holes', { l: 6, h: 2 })!;
  assert.equal(kindOf([0, 1.7, 0, 2.3]), 'door');
  assert.deepEqual(reshape([1, 1.5, 1.1, 2.2], 'door', n), [1, 1.7, 0, 2]);
  assert.deepEqual(reshape([1, 1.7, 0, 2.3], 'window', n), [1, 1.5, 1.1, 2]);
  assert.equal(freeSpot([], 1.5, n), 0);
  assert.equal(freeSpot([[0, 1.5, 0, 2]], 1.5, n), 1.8);
  assert.equal(freeSpot([[0, 6, 0, 2]], 1.5, n), null);
  assert.equal(freeSpot([[-1.4, 1.7, 0, 2.3], [1.4, 1.5, 1.1, 2.2]], 1.7, n), null);
  assert.equal(freeSpot([[0, 2, 0, 2]], 1.5, null), 2.05);
  assert.deepEqual(openingTrouble([[0, 2, 0, 2], [1, 2, 0, 2], [2.9, 1, 0, 2]], n), ['1 and 2 overlap.', '3 doesn’t fit the wall.']);
});

test('gaps lie on their side of the railing', () => {
  const r = railOf('railing-round', { w: 5, d: 4 })!;
  assert.deepEqual(fitGap(['s', 3, 1.6], r), ['s', 1.7, 1.6]);
  assert.deepEqual(fitGap(['e', 0, 9], r), ['e', 0, 3.68]);
  assert.deepEqual(fitGap(['w', 1, 0], null), ['w', 1, 0.2]);
  assert.equal(railOf('cottage', { storeys: 1, roof: 'gable', w: 7, d: 6 })?.note, 'Only a flat roof has a railing.');
});

test('every piece with these fields is one the editors know the size of', () => {
  for (const id of ['cottage', 'tall-house', 'flat-roof-house', 'roofless-house', 'wall', 'castle-wall', 'railing-round', 'treehouse', 'creek']) {
    const q = pieceOf(id), v = Object.fromEntries(Object.entries(q.fields).map(([k, f]) => [k, f.is]));
    for (const [k, f] of Object.entries(q.fields)) {
      if (f.kind === 'openings') assert.ok(wallOf(id, k, v), `${id} ${k}`);
      if (f.kind === 'gaps') assert.ok(railOf(id, v), `${id} ${k}`);
    }
  }
});
