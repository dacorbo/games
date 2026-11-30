import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../music.ts';

const MODES: M.Mode[] = ['lobby', 'stroll', 'countdown', 'battle', 'duel', 'hurry', 'champ', 'draw'];
test('every seed gives playable notes, and joining late gives the same notes', () => {
  for (let seed = 0; seed < 60; seed++) for (const mode of MODES) {
    const c = { mode, seed: seed * 7919, start: 0, from: 0 };
    for (let k = 0; k < M.SECTION * 5; k += 1) for (const n of M.notes(c, k))
      assert.ok(n.n >= 24 && n.n <= 115 && n.d > 0 && n.g > 0 && n.g <= 1, JSON.stringify([c, k, n]));
  }
  const c: M.Cue = { mode: 'battle', seed: 5, start: 0, from: 0 };
  const first = Array.from({ length: 600 }, (_, k) => JSON.stringify(M.notes(c, k)));
  for (let s = 100; s < 200; s++) M.notes({ ...c, seed: s }, 0); // push the song out of the cache
  for (const k of [599, 130, 3]) assert.equal(JSON.stringify(M.notes(c, k)), first[k]);
});
