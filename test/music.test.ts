import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../shared/music.ts';
import * as G from '../shared/game.ts';
import { Room, type Player } from '../server/room.ts';

const MODES: M.Mode[] = ['lobby', 'countdown', 'battle', 'duel', 'hurry', 'champ', 'draw'];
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

function game(n: number) {
  let t = 0;
  const room = new Room('TEST', () => t), ps: Player[] = [], heard: (M.Cue | undefined)[] = [];
  for (let i = 0; i < n; i++) ps.push(room.join('p' + i, 't' + i, () => {}) as Player);
  const tick = (s: number) => { for (let i = 0; i < s * 60; i++) { t += G.TICK; room.tick(); } };
  return { room, ps, tick, playing: () => M.cueAt(room.music, t)?.mode, now: () => t };
}
test('music follows the game and picks up tempo without restarting the song', () => {
  const { room, ps, tick, playing } = game(3);
  tick(1);
  assert.equal(playing(), 'lobby');
  room.start(ps[0]); tick(1);
  assert.equal(playing(), 'countdown');
  tick(2.3);
  assert.equal(playing(), 'battle');
  const battle = room.music.at(-1)!;
  ps[0].life = 'ghost'; tick(2);
  const duel = room.music.at(-1)!;
  assert.equal(playing(), 'duel');
  assert.equal(duel.seed, battle.seed);
  assert.equal(duel.from % M.BAR, 0);
  assert.ok(Math.abs(battle.start + duel.from * M.stepLen('battle') - duel.start) < 1e-9);
  room.left = 29; tick(2);
  assert.equal(playing(), 'hurry');
  ps[1].life = 'ghost'; tick(1.4);
  assert.equal(playing(), 'champ');
  tick(4.1);
  assert.equal(playing(), 'lobby');
  assert.ok(room.music.length <= 3);
});
test('a tempo change waiting for its bar line is dropped when the game ends first', () => {
  const { room, ps, tick, playing } = game(2);
  room.start(ps[0]); tick(3.3);
  room.left = 0.01; tick(0.4);
  assert.equal(playing(), 'draw');
  assert.deepEqual(room.music.slice(-2).map(c => c.mode), ['draw', 'lobby']);
  tick(4.1);
  assert.equal(playing(), 'lobby');
});
test('the winner gets a fanfare, then lobby music', () => {
  const { room, ps, tick, playing } = game(2);
  room.start(ps[0]); tick(3.3);
  ps[1].life = 'ghost'; tick(1.4);
  assert.equal(playing(), 'champ');
  tick(4.1);
  assert.equal(playing(), 'lobby');
});
