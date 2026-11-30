import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../../shared/music.ts';
import { TICK } from '../../shared/protocol.ts';
import { Room, type Player } from '../../shared/server/room.ts';
import { boomParty, type BoomMatch } from './match.ts';

function game(n: number) {
  let t = 0;
  const room = new Room('TST', [boomParty], () => t), ps: Player[] = [];
  for (let i = 0; i < n; i++) ps.push(room.join('p' + i, 't' + i, () => {}) as Player);
  room.pick(ps[0], 'boom-party');
  const tick = (s: number) => { for (let i = 0; i < s * 60; i++) { t += TICK; room.tick(); } };
  return { room, ps, tick, playing: () => room.music.playing()?.mode, match: () => room.match as BoomMatch };
}
test('music follows the game and picks up tempo without restarting the song', () => {
  const { room, ps, tick, playing, match } = game(3);
  tick(1);
  assert.equal(playing(), 'lobby');
  room.start(ps[0]); tick(1);
  assert.equal(playing(), 'countdown');
  tick(2.3);
  assert.equal(playing(), 'battle');
  const battle = room.music.cues.at(-1)!;
  match().players.list[0].life = 'ghost'; tick(2);
  const duel = room.music.cues.at(-1)!;
  assert.equal(playing(), 'duel');
  assert.equal(duel.seed, battle.seed);
  assert.equal(duel.from % M.BAR, 0);
  assert.ok(Math.abs(battle.start + duel.from * M.stepLen(battle) - duel.start) < 1e-9);
  match().phase.left = 29; tick(2);
  assert.equal(playing(), 'hurry');
  match().players.list[1].life = 'ghost'; tick(1.4);
  assert.equal(playing(), 'champ');
  tick(4.1);
  assert.equal(playing(), 'lobby');
  assert.ok(room.music.cues.length <= 3);
});
test('a tempo change waiting for its bar line is dropped when the game ends first', () => {
  const { room, ps, tick, playing, match } = game(2);
  room.start(ps[0]); tick(3.3);
  match().phase.left = 0.01; tick(0.4);
  assert.equal(playing(), 'draw');
  assert.deepEqual(room.music.cues.slice(-2).map(c => c.mode), ['draw', 'lobby']);
  tick(4.1);
  assert.equal(playing(), 'lobby');
});
test('the winner gets a fanfare, then lobby music', () => {
  const { room, ps, tick, playing, match } = game(2);
  room.start(ps[0]); tick(3.3);
  match().players.list[1].life = 'ghost'; tick(1.4);
  assert.equal(playing(), 'champ');
  tick(4.1);
  assert.equal(playing(), 'lobby');
});
test('back-to-back matches never play the same song', () => {
  const { room, ps, tick } = game(2);
  const heard: number[] = [];
  for (let i = 0; i < 30; i++) {
    room.start(ps[0]);
    heard.push(M.songOf(room.music.cues.at(-1)!.seed));
    room.toSetup(ps[0]); tick(0.5);
  }
  heard.forEach((s, i) => assert.notEqual(s, heard[i - 1]));
});
