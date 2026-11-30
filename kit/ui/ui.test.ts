import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keyed, same } from './dom.ts';
import { Countdown, Meter } from './parts.ts';

test('a keyed piece is drawn only when its data differs, whatever it is made of', () => {
  const when = keyed(), drawn: string[] = [], put = (name: string, v: unknown) => when(name, v, () => drawn.push(name));
  put('a', [1, { x: 2 }]); put('a', [1, { x: 2 }]); put('b', [1]); put('a', [1, { x: 3 }]);
  assert.deepEqual(drawn, ['a', 'b', 'a']);
  put('m', new Map([[1, 'x']])); put('m', new Map([[1, 'y']])); put('s', new Set([1])); put('s', new Set([2]));
  assert.equal(drawn.length, 7);
  assert.equal(same({ a: 1, run: () => 1 }), same({ a: 1, run: () => 2 }));
  put('u', undefined); put('u', undefined); assert.equal(drawn.length, 8);
});
test('a mutated object still counts as changed', () => {
  const when = keyed(), o = { n: 1 };
  let n = 0;
  when('o', o, () => n++); o.n = 2; when('o', o, () => n++);
  assert.equal(n, 2);
});
test('a meter stays within its ends, and a countdown says nothing early or late', () => {
  const now = (v: number) => (Meter({ value: v, label: 'Battery' }).props as any)['aria-valuenow'];
  assert.deepEqual([now(-1), now(0.456), now(9), now(NaN)], [0, 46, 100, 0]);
  const says = (left: number, go = '') => (Countdown({ left, go }) as any)?.key;
  assert.deepEqual([says(3.1), says(2.9), says(0.1), says(0), says(0, 'Go!')], [undefined, '3', '1', undefined, 'Go!']);
});
