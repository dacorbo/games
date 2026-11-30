import test from 'node:test';
import assert from 'node:assert/strict';
import { heldOf } from './input.ts';

test('letting go of one of two keys that do the same leaves it held', () => {
  const keys = new Set(['KeyC', 'ShiftLeft', 'KeyW', 'ArrowUp']);
  keys.delete('ShiftLeft'); keys.delete('KeyW');
  assert.deepEqual([...heldOf(keys)].sort(), ['crouch', 'u']);
});
test('Ctrl does nothing, as Ctrl and W closes the tab', () => { assert.ok(!heldOf(['ControlLeft', 'ControlRight']).has('crouch')); });
