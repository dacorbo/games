import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from './math.ts';
import { list, mmss, nth, plural } from './format.ts';

test('loops and angles go the short way', () => {
  assert.equal(M.mod(-1, 5), 4);
  assert.equal(M.gap(1, 99, 100), 2);
  assert.equal(M.gap(99, 1, 100), -2);
  for (let a = -20; a < 20; a += 0.37) { assert.ok(Math.abs(M.turn(a) - M.angle(a)) < 1e-12); assert.ok(Math.abs(Math.sin(M.turn(a)) - Math.sin(a)) < 1e-12); }
});
test('toward never overshoots', () => {
  assert.equal(M.toward(0, 5, 2), 2); assert.equal(M.toward(4, 5, 2), 5); assert.equal(M.toward(6, 5, 0.5), 5.5); assert.equal(M.toward(5, 5, 2), 5);
});
test('tidy leaves the original and everything that isn’t a number alone', () => {
  const o = { x: 1.23456, on: true, who: 'a', at: [0.12345], none: null };
  assert.deepEqual(M.tidy(o), { ...o, x: 1.235 });
  assert.equal(o.x, 1.23456);
  assert.equal(M.round(1.23456, 1e4), 1.2346);
});
test('a shuffle is the one every game had, and repeats for a seed', () => {
  const was = <A>(a: A[], random: () => number) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  for (let s = 0; s < 50; s++) assert.deepEqual(M.shuffle([1, 2, 3, 4, 5, 6, 7], M.seeded(s)), was([1, 2, 3, 4, 5, 6, 7], M.seeded(s)));
  const one = [1, 2]; M.shuffle(one, () => 0); assert.deepEqual(one, [1, 2]);
});
test('words for numbers', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 10, 11, 12, 13, 20, 21, 22, 23, 101, 111, 112].map(nth), ['', '1st', '2nd', '3rd', '4th', '10th', '11th', '12th', '13th', '20th', '21st', '22nd', '23rd', '101st', '111th', '112th']);
  assert.deepEqual([mmss(59.2), mmss(60), mmss(125.9, Math.floor), mmss(-3), mmss(0.01)], ['1:00', '1:00', '2:05', '0:00', '0:01']);
  assert.deepEqual([plural(1, 'lap'), plural(0, 'lap'), plural(2, 'catch', 'catches')], ['1 lap', '0 laps', '2 catches']);
  assert.deepEqual([list([]), list(['A']), list(['A', 'B']), list(['A', 'B', 'C'])], ['', 'A', 'A and B', 'A, B and C']);
});
