// The same promises, kept by every game. What they are is in kit/testing/contract.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { games } from '../../games/server.ts';
import * as K from '../../kit/testing/contract.ts';

const players = (v: any) => v.players, ack = (own: any) => own?.ack ?? 0;
/** Wanders, changing direction now and then. */
const way = (seq: number, id: number) => [1, 0, -1, 1, 0, 1, -1][(Math.floor(seq / 20) + id) % 7];
const PROFILES: Record<string, Omit<K.Profile, 'game'>> = {
  'boom-party': {
    play: 'play', roster: players, ack, colors: true,
    inputs: (_v, _o, id, seq) => [{ seq, dx: way(seq, id), dy: way(seq, id + 2), a: seq % 90 === 9, f: seq % 50 === 9, aim: seq / 10 }],
  },
  'divot-derby': {
    play: 'play', roster: players, colors: true,
    inputs: (v, _o, id, seq) => [{ a: 'shot', hole: v?.hole ?? 0, strokes: v?.players.find((p: any) => p.id === id)?.strokes ?? 0, angle: seq / 7, power: 0.3 }, { a: 'taunt', n: seq % 4 }],
  },
  'sealed-bid': {
    play: 'talk', roster: players, colors: true,
    inputs: (v, own, id) => [{ a: 'claim', lot: v?.lot ?? 0, kind: own?.item?.kind ?? 'cloth' }, { a: 'bid', lot: v?.lot ?? 0, n: 5 * id }, { a: 'ready', lot: v?.lot ?? 0 }, { a: 'here' }],
    watching: own => assert.equal(own, null),
  },
  'off-beat': {
    play: 'play', roster: v => v.fighters, robots: { bots: 7 }, colors: true,
    inputs: (v, _o, id, seq) => [{ a: ['step', 'strike', 'block'][seq % 3], d: (seq + id) % 4, t: v?.clock ?? 0 }, { a: 'pass', b: v?.next ?? 0 }],
    watching: own => assert.equal(own, null),
  },
  'switchboard': {
    play: 'play', roster: () => [],
    inputs: (_v, own, _id, seq) => [
      { a: 'plug', on: 'house', id: own?.houses?.[seq % 3]?.house ?? 0, cord: seq % 4 }, { a: 'plug', on: 'call', id: own?.calls?.[0]?.id ?? 1, cord: seq % 3 },
      { a: 'pull', on: 'house', id: own?.houses?.[seq % 3]?.house ?? 0 }, { a: 'pull', on: 'call', id: own?.calls?.[0]?.id ?? 1 },
    ],
    watching: own => assert.deepEqual(own, { calls: [], scraps: [], houses: [], notes: [] }),
  },
  'stool-pigeon': {
    play: 'play', roster: players, ack, colors: true,
    inputs: (v, _o, id, seq) => [
      { a: 'move', seq, dx: way(seq, id), dy: way(seq, id + 2), act: seq % 120 > 60, wipe: seq % 200 > 180 }, { a: 'eye', id: v?.players?.[(seq + id) % 4]?.id ?? 0 }, { a: 'sing', id: 1 },
      { a: 'dirty' }, { a: 'call', n: seq % 4 }, { a: 'talk', text: 'It was the gray one' },
    ],
    watching: own => assert.deepEqual(own, { ack: 0, role: 'watching', found: null, dirty: null }),
  },
  'pecking-order': {
    play: 'race', roster: players, ack, colors: true,
    inputs: (v, _o, id, seq) => [
      { a: 'run', seq, dx: way(seq, id), dy: -1, f: seq % 60 < 9 }, { a: 'draft', brush: 'log', pts: [[1, 40], [3, 40]], x: 1, y: 40 }, { a: 'place', lap: v?.lap ?? 1, brush: 'log', pts: [[-3, 60], [3, 60]] },
      { a: 'undo', lap: v?.lap ?? 1 }, { a: 'done', lap: v?.lap ?? 1 }, { a: 'cluck' },
    ],
  },
  'night-shift': {
    play: 'play', roster: v => [v.guard, ...(v.thieves ?? [])].filter(Boolean), ack, colors: true,
    inputs: (_v, _o, id, seq) => [{ seq, dx: way(seq, id), dy: way(seq, id + 3), a: seq % 70 > 50, b: seq % 110 === 5, c: seq % 300 === 5, aim: seq / 20 }],
    watching: own => { assert.equal(own.role, 'spectator'); assert.ok(!('me' in own)); },
  },
  'dead-weight': {
    play: 'play', roster: v => [...v.tally, ...v.world.movers.map(({ id }: any) => ({ id }))], ack, colors: true,
    inputs: (_v, _o, id, seq) => [{ seq, dx: way(seq, id), dy: way(seq, id + 2), g: Math.floor(seq / 40) }],
  },
  'repo-derby': {
    play: 'race', roster: players, ack, robots: { bots: 8 }, colors: true,
    inputs: (_v, _o, id, seq) => [{ a: 'drive', seq, dx: way(seq, id), dy: -1, f: seq % 40 === 3, j: seq % 90 > 60 }],
  },
  'short-circuit': {
    play: 'race', roster: players, ack, robots: { fill: 8 }, colors: true,
    inputs: (_v, _o, id, seq) => [{ a: 'run', seq, st: way(seq, id) / 2, gas: 1, slide: seq % 80 > 50, push: seq % 90 > 70 }, { a: 'honk' }],
  },
  'dust-to-dust': {
    play: 'race', roster: players, ack, robots: { fill: 8 }, colors: true,
    inputs: (_v, _o, id, seq) => [{ a: 'run', seq, dx: 1, dy: way(seq, id), f: seq % 200 === 9 }, { a: 'horn' }],
  },
  'hand-me-downs': {
    play: 'race', roster: v => v.racers, ack, robots: { fill: 8 }, colors: true,
    inputs: (v, _o, id, seq) => [{ a: 'run', seq, x: way(seq, id) / 2, y: 1, d: seq % 80 > 50 }, { a: 'honk' }, ...['look', 'pick'].map(a => ({ a, lap: v?.lap ?? 1, slot: v?.garage.findIndex((g: any) => !g.by) ?? 1 }))],
  },
  'chess-club': {
    play: 'play', roster: v => [...v.seats, ...v.standing], robots: { robots: 3 },
    inputs: (v, own, _id, seq) => [
      { a: 'move', board: (own?.seat ?? 0) >> 1, ply: v?.boards?.[(own?.seat ?? 0) >> 1]?.ply ?? 0, move: { from: 48 + (seq % 8), to: 40 + (seq % 8) }, n: seq }, { a: 'sit', seat: seq % 4 },
      { a: 'call', call: seq % 4 }, { a: 'draw' }, ...(seq % 60 === 59 ? [{ a: 'ready' }] : []),
    ],
    watching: own => assert.equal(own, null),
  },
  'saturday-field': {
    play: 'play', roster: players, ack, robots: { robots: 7 }, colors: true,
    inputs: (_v, _o, id, seq) => [{ a: 'run', k: [[seq, seq % 30 ? 0 : 1, way(seq, id) * 100, 100, seq * 100, 0]] }],
    watching: own => assert.deepEqual(own, { ack: 0 }),
  },
  'last-cage-up': {
    play: 'play', roster: players, ack, robots: { fill: 8 }, colors: true,
    inputs: (_v, _o, id, seq) => [{ seq, dx: way(seq, id), dy: way(seq, id + 2), ram: seq % 50 === 3, dump: seq % 70 === 3, dyn: seq % 200 === 3 }],
    watching: own => { assert.deepEqual([own.role, own.ack, own.body, own.sticks, own.lit, own.noise, own.cells, own.events], ['spectator', 0, null, 0, [], [], [], []]); },
  },
};
/** Known to be broken. Un-todo each when it is mended. */
const TODO: Record<string, string[]> = {
  robotIds: ['hand-me-downs', 'repo-derby'], // numbered from 100 and from 1000
  colorsDiffer: ['short-circuit'], // with eight in it, the robot whose color a newcomer has is given color -1
};
/** Garbage that gets through today. */
const KNOWN: Record<string, RegExp> = {
  'hand-me-downs': /"slot"|view\.look/, // `look` and `pick` take any slot that reads like a number, and throw on what can't be read
};

const CHECKS: [keyof typeof K, string][] = [
  ['joinsMidMatch', 'takes people who turn up at any point'], ['leavesAndRejoins', 'takes back people who drop out, reload or open another tab'],
  ['removes', 'carries on without people who leave for good'], ['allLeave', 'survives an empty room'], ['everyoneReplaced', 'survives everyone being replaced'],
  ['viewsAreSound', 'sends only sound views, whatever the settings'], ['spectatorsSee', 'shows spectators everything but secrets'],
  ['robotIds', 'never numbers a robot like a person'], ['colorsDiffer', 'dresses nobody the same'], ['hearsThroughLag', 'hears every input through lag'],
];
test('every game has a profile', () => assert.deepEqual(Object.keys(PROFILES).sort(), games.map(g => g.info.id).sort()));
for (const game of games) {
  const id = game.info.id, p: K.Profile = { game, ...PROFILES[id] };
  for (const [name, what] of CHECKS) {
    if (name === 'colorsDiffer' && !p.colors) continue;
    test(`${id} ${what}`, { todo: TODO[name]?.includes(id) }, () => { (K[name] as (p: K.Profile) => unknown)(p); });
  }
  for (const part of ['raw', 'fields'] as const) test(`${id} survives garbage (${part})`, async t => {
    const { tries, wrong } = K.survivesGarbage(p, part), known = (w: string) => !!KNOWN[id]?.test(w);
    assert.ok(tries > 100);
    if (KNOWN[id]) await t.test('even what is known to be mishandled', { todo: true }, () => assert.deepEqual(wrong.filter(known), []));
    assert.deepEqual(wrong.filter(w => !known(w)), []);
  });
}
