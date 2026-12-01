import { test } from 'node:test';
import assert from 'node:assert/strict';
import { read } from '../server/messages.ts';

const say = (m: unknown) => read(JSON.stringify(m));
test('names, codes and tokens are tidied, and anything else in their place counts as none', () => {
  assert.deepEqual(say({ t: 'join', name: ' A\u0007nn​  ', code: 'ab1', token: 'x'.repeat(99), back: true, more: 1 }), { t: 'join', name: 'Ann', code: 'AB1', token: 'x'.repeat(64), back: true });
  for (const v of [undefined, null, 1, true, [], {}, { toString: 1 }]) assert.deepEqual(say({ t: 'join', name: v, code: v, token: v, back: v }), { t: 'join', name: '', code: '', token: '', back: v === true });
  assert.deepEqual(say({ t: 'watch', code: ['ABC'] }), { t: 'watch', code: '' });
});
test('what only the room or a game can judge arrives as it was', () => {
  for (const v of [null, 1, 'x', [1], { a: { b: 1 } }]) {
    assert.deepEqual(say({ t: 'input', data: v }), { t: 'input', data: v });
    assert.deepEqual(say({ t: 'pick', game: v, settings: v }), { t: 'pick', game: v, settings: v });
    assert.deepEqual(say({ t: 'set', key: v, value: v }), { t: 'set', key: v, value: v });
    assert.deepEqual(say({ t: 'host', id: v }), { t: 'host', id: v });
  }
  for (const t of ['start', 'reset', 'setup', 'leave', 'pick', 'set', 'host', 'input']) assert.equal(say({ t })?.t, t);
});
test('calls are read, and what sets them up is not too long', () => {
  assert.deepEqual(say({ t: 'call', on: 1, muted: true }), { t: 'call', on: false, muted: true });
  const s = { t: 'signal', to: 2, call: 1, mine: 3, data: 'x' };
  assert.deepEqual(say(s), s);
  for (const bad of [{ to: '2' }, { call: null }, { mine: 0.5 }, { data: {} }, { data: 'x'.repeat(12_001) }]) assert.equal(say({ ...s, ...bad }), null);
});
test('anything that is not a message is nothing', () => {
  for (const m of [null, 1, 'x', true, [], {}, [{ t: 'start' }], { t: 1 }, { t: ['start'] }, { t: 'nope' }, { t: '__proto__' }, { t: 'constructor' }, { t: 'sync' }, { t: 'sync', at: '1' }, { t: 'sync', at: null }]) assert.equal(say(m), null, JSON.stringify(m));
  for (const s of ['', '{', 'undefined', '{"t":"sync","at":1e999}', '[[[[']) assert.equal(read(s), null, s);
  assert.deepEqual(say({ t: 'sync', at: -1.5 }), { t: 'sync', at: -1.5 });
});
