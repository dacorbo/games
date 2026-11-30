import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../music.ts';
import { TRACKS } from '../songs.ts';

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
test('written songs have complete parts, and their tunes start on a chord note more often than not', () => {
  for (const t of TRACKS) for (const p of t.parts) {
    assert.equal(p.chords.length, 8, t.name);
    assert.equal(p.lead.length, 8, t.name);
    for (const bar of p.lead) assert.match(bar, /^[0-9a-z._]{16}$/, t.name);
    for (const s of [p.bass, p.comp, p.kick, p.snare, p.hat]) assert.match(s, /^[Xx.]{16}$/, t.name);
    const downbeats = p.lead.flatMap((bar, i) => (/[._]/.test(bar[0]) ? [] : [[0, 2, 4, 6].includes((parseInt(bar[0], 36) - p.chords[i] + 14) % 7)]));
    assert.ok(downbeats.filter(Boolean).length > downbeats.length / 2, t.name);
  }
});
test('a song keeps its place and key through every change of tempo', () => {
  for (let seed = 0; seed < M.SONGS; seed++) {
    const c: M.Cue = { mode: 'battle', seed, start: 0, from: 0 };
    const { start, from } = M.nextBar(c, 10);
    assert.ok(Math.abs(start - from * M.stepLen(c)) < 1e-9);
    const duel: M.Cue = { mode: 'duel', seed, start, from };
    assert.ok(M.stepLen(duel) < M.stepLen(c));
    assert.equal(M.chordTone(duel, start, 0), M.chordTone(c, start + 1e-6, 0));
  }
});
