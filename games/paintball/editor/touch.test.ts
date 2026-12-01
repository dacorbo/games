import assert from 'node:assert/strict';
import test from 'node:test';
import { Fingers } from './touch.ts';

test('two fingers move and spread; one alone does neither', () => {
  const f = new Fingers();
  f.down(1, [0, 0]);
  assert.equal(f.move(1, [10, 0]), null);
  f.down(2, [110, 0]);
  assert.deepEqual(f.move(2, [210, 0]), { dx: 50, dy: 0, by: 2, at: [110, 0] });
  assert.equal(f.move(9, [0, 0]), null);
});
test('a finger left from a pinch stays part of it until all are lifted', () => {
  const f = new Fingers();
  f.down(1, [0, 0]); f.down(2, [50, 0]); f.up(2);
  assert.equal(f.pinched, true);
  assert.equal(f.move(1, [5, 5]), null);
  f.up(1); f.down(3, [0, 0]);
  assert.equal(f.pinched, false);
});
