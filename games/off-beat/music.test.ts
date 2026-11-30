import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from './rules.ts';
import { BRAWLS } from '../../shared/brawls.ts';
import * as M from '../../shared/music.ts';

const cue = (seed: number): M.Cue => ({ mode: 'brawl', seed, start: 0, from: 0 });
test('every song is complete and playable, start to finish', () => {
  for (const [seed, t] of BRAWLS.entries()) {
    assert.equal(t.order.length, 1 + Math.max(...G.SETTINGS.length.options.map(o => o[0])), t.name);
    for (const p of t.parts) {
      assert.equal(p.chords.length, 8, t.name);
      assert.equal(p.lead.length, 8, t.name);
      for (const bar of p.lead) assert.match(bar, /^[0-9a-z._]{16}$/, t.name);
      for (const s of [p.bass, p.comp, p.kick, p.snare, p.hat]) assert.match(s, /^[Xx.]{16}$/, t.name);
    }
    for (let k = 0; k < M.SECTION * t.order.length; k++) for (const n of M.notes(cue(seed), k)) assert.ok(n.n >= 24 && n.n <= 115 && n.d > 0 && n.g > 0 && n.g <= 1, JSON.stringify([t.name, k, n]));
  }
});
test('the beat you fight to is the beat you hear', () => {
  for (const song of BRAWLS.keys()) for (let b = 0; b < 40; b++) {
    const T = G.timingOf(song, 0, G.defaults());
    assert.ok(Math.abs(G.beatTime(T, b) - M.stepTime(cue(song), b * 4)) < 1e-9);
  }
  for (const [song, t] of BRAWLS.entries()) for (let b = 0; b < G.BEATS * t.order.length; b++) {
    // Every beat that counts is marked by a drum.
    if (G.isLive(G.formAt(song, b, { arena: 1 }), b)) assert.ok(M.notes(cue(song), b * 4).some(n => n.v === 'kick' || n.v === 'snare' || n.v === 'hat'), `${t.name} ${b}`);
  }
});
test('half-time sections have half-time music, and nothing else does', () => {
  for (const [song, t] of BRAWLS.entries()) t.order.forEach((part, i) => assert.equal(part === 3, G.formOf(song, i, { arena: 1 }) === 'break', `${t.name} ${i}`));
});
