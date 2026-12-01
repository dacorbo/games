// What every song sounds like, note for note, as it was before games brought their own. Two browsers on different versions must not drift apart.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as M from '../music.ts';
import '../../games/off-beat/music.ts';
import '../../games/repo-derby/music.ts';
import '../../games/hung-out-to-dry/music.ts';

// Paintball's are recordings, which have no notes.
const GOLDEN: Record<Exclude<M.Mode, 'skirmish' | 'skirmishEnd'>, string> = {
  lobby: '1de4c38c0debf683',
  stroll: 'd58a71fd390c237f',
  countdown: 'a0738a2a19ad582e',
  battle: 'e1eb9f913973270e',
  duel: '38a5ca0c971c1e4b',
  hurry: 'a73bde67f01add9a',
  brawl: '43e1db842a687d5d',
  win: '6fb58cfbc0b5ee24',
  champ: '7086aee25f3df488',
  draw: 'c1c5d5ccbe4f8dd0',
  lineup: '77cd05f20ea62f6f',
  derby: 'adeb887a2d674097',
  showdown: '9d3a34364240adf4',
  trophy: '144c2439f3886373',
  deadlock: 'f700dc8a77cd657d',
  taxi: '0327545c9a02c37b',
  breeze: '629ac52dd5ace7a0',
  gale: 'b6c95f7192216b9c',
  homeward: '6dbafe491f2247ed',
  becalmed: '8b2a7e00093f17e4',
};
const seeds = [...Array(24).keys(), 7919, 104_729, 123_456_789, 2 ** 31 - 2];
for (const [mode, hash] of Object.entries(GOLDEN) as [M.Mode, string][]) test(`${mode} sounds as it always has`, () => {
  const h = createHash('sha256'), add = (x: unknown) => h.update(JSON.stringify(x));
  for (const seed of seeds) for (const from of [0, 5 * M.BAR, 7 * M.SECTION + 3]) {
    const c: M.Cue = { mode, seed, start: 12.34, from };
    add([M.stepLen(c), M.nextBar(c, 10), M.nextBar(c, 31.7)]);
    for (let k = 0; k < (from === 0 ? M.SECTION * 9 : M.SECTION + 7); k++) add(M.notes(c, k));
    for (let k = 0; k < 40; k++) add([M.stepTime(c, k), M.chordTone(c, 11 + k * 1.7, k % 8)]);
  }
  assert.equal(h.digest('hex').slice(0, 16), hash);
});
