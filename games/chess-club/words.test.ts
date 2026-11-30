import { test } from 'node:test';
import assert from 'node:assert/strict';
import { endText, fate, teamName } from './words.ts';

const NAMES = ['Ana', 'You', 'Robot', 'Di', 'Robot', 'Robot', 'Robot', 'Robot'], name = (n: number) => NAMES[n] ?? '';
test('a table nobody won has words for it, in either game, for players and watchers', () => {
  for (const duo of [false, true]) for (const short of [false, true]) for (const seat of [-1, 1, 4]) for (const why of ['gone', 'agreed', 'stalemate', 'time'] as const)
    for (const s of endText({ winner: -1, why, board: 0 }, 0, duo, seat, name, short)) assert.ok(s && !/undefined|team/.test(s), s);
  assert.deepEqual(endText({ winner: -1, why: 'gone', board: 0 }, 0, true, -1, name), ['Nobody wins', 'Everyone left']);
  assert.deepEqual(endText({ winner: -1, why: 'time', board: 0 }, 0, false, 1, name), ['It’s a draw', 'Out of time, but nothing left to mate with']);
  assert.equal(teamName(0, -1, name).length > 0, true);
  for (const duo of [false, true]) assert.equal(fate({ winner: -1, why: 'gone', board: 0 }, 1, duo), 'draw');
});
test('whoever won is named, and where', () => {
  assert.deepEqual(endText({ winner: 0, why: 'mate', board: 0 }, 0, true, 1, name), ['Ana and Di win', 'Checkmate on your board']);
  assert.deepEqual(endText({ winner: 1, why: 'mate', board: 1 }, 0, true, 1, name), ['You and a robot win', 'Checkmate on your partner’s board']);
  assert.deepEqual(endText({ winner: 1, why: 'time', board: 3 }, 1, true, 1, name), ['Blue team wins', 'Won on time on board 2']);
  assert.deepEqual(endText({ winner: 0, why: 'resign', board: 0 }, 0, false, 1, name), ['Ana wins', 'By resignation']);
  assert.deepEqual(endText({ winner: 1, why: 'mate', board: 0 }, 0, false, 1, name, true), ['You win', 'Checkmate']);
  assert.deepEqual([0, 1, 2, 3].map(s => fate({ winner: 0, why: 'mate', board: 0 }, s, true)), ['won', 'lost', 'lost', 'won']);
});
