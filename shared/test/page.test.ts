// The parts of the page that need no page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stale } from '../client/fresh.ts';
import { asNow, replay, replaying } from '../client/replay.ts';
import { Flash, Floats, Particles, Shake } from '../../kit/canvas/fx.ts';

test('old news is shown quietly, and the newest of it aloud', () => {
  const heard: number[] = [], shown: number[] = [];
  replay([...Array(300).keys()], n => { shown.push(n); if (!replaying()) heard.push(n); });
  assert.equal(shown.length, 300); assert.deepEqual(heard, [297, 298, 299]);
  assert.ok(!replaying());
  assert.throws(() => replay([1, 2, 3, 4], () => { throw new Error('a game broke'); })); assert.ok(!replaying(), 'a broken game must not stay silent');
});
test('what old news puts off is as quiet when it happens', () => {
  const due: (() => void)[] = [], quiet: boolean[] = [];
  replay([1, 2, 3, 4], () => due.push(asNow(() => quiet.push(replaying()))));
  for (const run of due) run();
  assert.deepEqual(quiet, [true, false, false, false]);
});
test('old news makes no sparks, words or shaking', () => {
  const bits = new Particles(), words = new Floats(), flash = new Flash(), shake = new Shake();
  replay([1, 2, 3, 4], n => { if (n > 1) return; bits.burst({ x: 0, y: 0 }, 5, ['#fff']); words.add('Ouch', 0, 0); flash.say('GO!'); shake.hit(1); });
  assert.deepEqual([bits.bits.length, words.list.length, flash.on(), shake.left], [0, 0, false, 0]);
});
test('an updated server is noticed, and the page reloads itself only in the lobby and once for each build', () => {
  const at = (theirs: string, screen: string, tried: string | null = '') => stale('old', theirs, screen, tried);
  assert.deepEqual([at('old', 'lobby'), at('', 'lobby'), stale('', 'new', 'lobby', '')], ['', '', '']);
  assert.deepEqual([at('new', 'lobby'), at('new', 'game'), at('new', 'waiting')], ['reload', 'say', 'say']);
  assert.deepEqual([at('new', 'lobby', 'new'), at('newer', 'lobby', 'new')], ['say', 'reload']);
  assert.equal(at('new', 'lobby', null), 'say', 'nowhere to remember having tried');
});
