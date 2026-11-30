import { test } from 'node:test';
import assert from 'node:assert/strict';
import { games } from '../../games/server.ts';
import type { RoomView, ServerMsg } from '../protocol.ts';
import type { Match, MatchContext, ServerGame } from '../server/match.ts';
import { Room, type Player } from '../server/room.ts';

class Fake implements Match {
  result: string | null = null;
  calls: unknown[] = [];
  ctx: MatchContext;
  constructor(ctx: MatchContext) { this.ctx = ctx; }
  tick() {}
  input(id: number, data: unknown) { this.calls.push(['input', id, data]); }
  join(id: number) { this.calls.push(['join', id]); }
  leave(id: number) { this.calls.push(['leave', id]); }
  remove(id: number) { this.calls.push(['remove', id]); }
  view() { return { v: 1 }; }
}
const fake = (id: string, players: [number, number]): ServerGame => ({
  info: { id, name: id, tagline: '', about: '', players, settings: { size: { label: 'Size', value: 1, options: [[0, 'S'], [1, 'M'], [2, 'L']] } } },
  start: ctx => new Fake(ctx),
});
function setup(n: number) {
  const room = new Room('TST', [fake('one', [1, 8]), fake('duo', [2, 2])]), got: ServerMsg[][] = [];
  const ps = Array.from({ length: n }, (_, i) => { got.push([]); return room.join('p' + i, 't' + i, s => got[i].push(JSON.parse(s))) as Player; });
  const run = (s: number) => { for (let i = 0; i < s * 60; i++) room.tick(); };
  return { room, ps, got, run, match: () => room.match as Fake, seen: (i: number) => (got[i].findLast(m => m.t === 'room') as { room: RoomView }).room };
}

test('every game has its own id and valid defaults', () => {
  assert.equal(new Set(games.map(g => g.info.id)).size, games.length);
  for (const { info } of games) for (const s of Object.values(info.settings)) assert.ok(s.options.some(o => o[0] === s.value), info.id + ' ' + s.label);
});

test('only the host picks, configures, starts, rematches, and ends a match', () => {
  const { room, ps: [a, b], match } = setup(2);
  room.pick(b, 'one'); assert.equal(room.phase, 'pick');
  room.start(a); assert.equal(room.phase, 'pick'); // nothing picked yet
  room.pick(a, 'nope'); assert.equal(room.phase, 'pick');
  room.pick(a, 'one'); assert.equal(room.phase, 'setup');
  room.configure(b, 'size', 2); assert.equal(room.settings.size, 1);
  room.start(b); assert.equal(room.phase, 'setup');
  room.start(a); assert.equal(room.phase, 'match');
  room.toSetup(b); room.pick(a, ''); room.configure(a, 'size', 2);
  assert.equal(room.phase, 'match'); assert.equal(room.settings.size, 1);
  match().result = 'done'; room.tick();
  assert.equal(room.phase, 'ended');
  room.start(b); room.toSetup(b); assert.equal(room.phase, 'ended');
  const old = room.match;
  room.start(a); assert.equal(room.phase, 'match'); assert.notEqual(room.match, old);
  room.toSetup(a); assert.equal(room.phase, 'setup'); assert.equal(room.match, null);
  assert.equal(room.music.cues.at(-1)!.mode, 'lobby');
  room.pick(a, ''); assert.equal(room.phase, 'pick');
});

test('settings take only listed values, and each game keeps its own', () => {
  const { room, ps: [a] } = setup(1);
  room.pick(a, 'one', { size: 2, evil: 1, __proto__: { x: 1 } });
  assert.deepEqual(room.settings, { size: 2 });
  for (const [k, v] of [['size', 9], ['size', '0'], ['__proto__', 1], ['toString', 0], [null, 0]]) room.configure(a, k, v);
  assert.deepEqual(room.settings, { size: 2 });
  room.configure(a, 'size', 0);
  room.pick(a, 'duo', 'junk'); assert.deepEqual(room.settings, { size: 1 });
  room.pick(a, 'one', { size: 2 }); assert.deepEqual(room.settings, { size: 0 });
  room.reset(a); assert.deepEqual(room.settings, { size: 1 });
});

test('a match starts only with a number of players it allows', () => {
  const { room, ps: [a], run } = setup(3);
  room.pick(a, 'duo'); room.start(a); assert.equal(room.phase, 'setup');
  room.leave(room.players[2], true); run(0.1);
  room.start(a); assert.equal(room.phase, 'match');
});

test('a disconnected player returns with their token; the host passes on only once they are gone', () => {
  const { room, ps: [a, b], run, match } = setup(2);
  room.pick(a, 'one'); room.start(a);
  room.leave(a); run(1);
  assert.equal(room.host, a.id);
  assert.equal(room.join('p0', 't0', () => {}), a);
  room.leave(a); run(15.1);
  assert.deepEqual(room.players, [b]);
  assert.equal(room.host, b.id);
  assert.deepEqual(match().calls, [['leave', 1], ['join', 1], ['leave', 1], ['remove', 1]]);
});

test('only the host hands over the role, and only to someone else who is here', () => {
  const { room, ps: [a, b, c], run, seen } = setup(3);
  room.handOver(b, b.id);
  room.leave(c);
  for (const id of [c.id, 99, String(b.id), null, undefined, {}]) room.handOver(a, id);
  assert.equal(room.host, a.id);
  room.handOver(a, b.id); run(0.1);
  assert.equal(seen(0).host, b.id);
  room.pick(a, 'one'); assert.equal(room.phase, 'pick');
  room.pick(b, 'one'); assert.equal(room.phase, 'setup');
  room.handOver(b, a.id); assert.equal(room.host, a.id);
});

test('the host cannot hand over during a match or on its result', () => {
  const { room, ps: [a, b], run, match } = setup(2);
  room.pick(a, 'one'); room.start(a);
  room.handOver(a, b.id); assert.equal(room.host, a.id);
  match().result = 'done'; run(0.1);
  assert.equal(room.phase, 'ended');
  room.handOver(a, b.id); assert.equal(room.host, a.id);
  room.toSetup(a);
  room.handOver(a, b.id); assert.equal(room.host, b.id);
});

test('a room holds eight players, each with their own color', () => {
  const { room, ps } = setup(8);
  assert.equal(new Set(ps.map(p => p.color)).size, 8);
  assert.equal(room.join('x', 'x', () => {}), 'That room is full.');
});

test('everyone hears about the room only when it changes, always before the game it opens', () => {
  const { room, ps: [a], got, run, seen } = setup(2);
  run(1);
  assert.equal(got[1].length, 1);
  assert.deepEqual([seen(1).phase, seen(1).game, seen(1).host], ['pick', '', a.id]);
  assert.ok(!JSON.stringify(got[1]).includes('"t0"')); // tokens stay private
  room.pick(a, 'one'); run(0.1);
  assert.deepEqual([seen(1).phase, seen(1).game], ['setup', 'one']);
  room.start(a); run(0.1);
  const types = got[1].map(m => m.t);
  assert.deepEqual(types.slice(0, 4), ['room', 'room', 'room', 'view']);
});
