import assert from 'node:assert/strict';
import { test } from 'node:test';

const kept = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } } });
let n = 0;
/** The module as a page that has just loaded has it. */
const fresh = async () => await import(`../client/voices.ts?${n++}`) as typeof import('../client/voices.ts');

test('each person keeps their own level, across reloads, whatever they are called', async () => {
  kept.clear();
  let v = await fresh();
  v.setVoiceLevel('Ann', 0); v.setVoiceLevel('__proto__', 80);
  v = await fresh();
  assert.deepEqual(['Ann', '__proto__', 'Bea', 'constructor'].map(v.voiceLevel), [0, 80, 50, 50]);
  v.setVoiceLevel('Ann', 50);
  assert.equal(kept.get('volume:voices'), '[["__proto__",80]]');
});
test('bad levels are ignored', async () => {
  for (const bad of ['{', 'null', '{}', '[3,["Ann"],["Ann",900],["Ann",-1],["Ann","9"]]']) {
    kept.set('volume:voices', bad);
    assert.equal((await fresh()).voiceLevel('Ann'), 50);
  }
});
test('only so many people are remembered, and the oldest goes first', async () => {
  kept.clear();
  const v = await fresh();
  for (let i = 0; i <= 100; i++) v.setVoiceLevel(`p${i}`, 10);
  assert.deepEqual([v.voiceLevel('p0'), v.voiceLevel('p1'), v.voiceLevel('p100')], [50, 10, 10]);
});
