import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Keys } from './keys.ts';
import { busy } from './guard.ts';
import { numberIn, oneOf, preference } from './store.ts';

test('a tap shorter than a tick counts once, and a stale one not at all', () => {
  const k = new Keys();
  k.press('a', 1); k.release('a');
  k.read(1.01); assert.ok(k.on(['a']) && k.hit(['a']) && !k.down(['a']));
  k.read(1.02); assert.ok(!k.on(['a']));
  k.press('a', 2); k.release('a');
  k.read(3); assert.ok(!k.on(['a']), 'pressed long before anyone asked');
});

test('a held key is on every time but pressed only once, and two keys can do one thing', () => {
  const k = new Keys();
  assert.ok(k.press('a', 1)); assert.ok(!k.press('a', 1), 'already down');
  k.read(1); assert.ok(k.hit(['a', 'b']));
  k.read(1.1); assert.ok(k.on(['a', 'b']) && !k.hit(['a', 'b']));
  k.press('b', 1.1); k.release('a');
  k.read(1.2); assert.ok(k.down(['a', 'b']) && k.hit(['a', 'b']));
});

test('opposite keys cancel, what is held beats what was tapped, and leaving lets go of everything', () => {
  const k = new Keys();
  k.press('l', 1); k.press('r', 1);
  k.read(1); assert.equal(k.axis(['l'], ['r']), 0);
  k.release('l'); k.read(1); assert.equal(k.axis(['l'], ['r']), 1);
  k.press('l', 1); k.release('l'); k.read(1); assert.equal(k.axis(['l'], ['r']), 1);
  k.clear(); k.read(1); assert.equal(k.axis(['l'], ['r']), 0);
  k.press('l', 1); k.release('l'); k.read(1); assert.equal(k.axis(['l'], ['r']), -1);
});

test('keys belong to fields, dialogs and, unless asked, buttons', () => {
  const on = (...tags: string[]) => ({ closest: (s: string) => s.split(',').some(t => tags.includes(t)) || null }) as unknown as EventTarget;
  for (const t of ['input', 'select', 'textarea', 'dialog']) assert.ok(busy(on(t)) && busy(on(t), true), t);
  assert.ok(busy(on('button')) && !busy(on('button'), true));
  assert.ok(!busy(on('div')) && !busy(null) && !busy({} as EventTarget));
});

test('preferences survive bad data, old formats and nowhere to keep them', () => {
  const kept = new Map<string, string>(), g = globalThis as any, real = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const give = (value: unknown) => Object.defineProperty(g, 'localStorage', { configurable: true, value });
  try {
    give({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } });
    const n = preference('n', 5, numberIn(0, 10)), w = preference('w', 'turn', oneOf('turn', 'point'));
    assert.equal(n.get(), 5);
    n.set(7.5); assert.equal(n.get(), 7.5);
    for (const [bad, is] of [['99', 10], ['{', 5], ['null', 5], ['"x"', 5], ['1e999', 5]] as const) { kept.set('n', bad); assert.equal(n.get(), is, bad); }
    kept.set('w', 'point'); assert.equal(w.get(), 'point', 'stored before it was JSON');
    w.set('turn'); assert.equal(kept.get('w'), '"turn"'); assert.equal(w.get(), 'turn');
    const no = () => { throw new Error('private'); };
    give({ getItem: no, setItem: no });
    assert.equal(n.get(), 5);
    n.set(3); assert.equal(n.get(), 3);
  } finally { if (real) Object.defineProperty(g, 'localStorage', real); else delete g.localStorage; }
});
