import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import * as G from './rules.ts';
import * as K from './protocol.ts';
import * as P from './physics.ts';
import { Kit } from './kit.ts';
import { judge } from './judge.ts';
import { guideOf } from './nav.ts';
import { PaintballMatch, paintball } from './match.ts';
import { MAPS, worldOf } from './maps/index.ts';
import { testMatch } from '../../kit/testing/match.ts';
import type { World } from './world.ts';

mock.method(performance, 'now', () => 0);
const seeded = (s: number) => () => (s = s * 16807 % 2147483647) / 2147483647;
const yard = () => { const k = new Kit({ name: 't', w: 64, d: 56 }); k.zone(0, 0, 20, 6, 6); k.base(0, -20, 0, 'e'); k.base(1, 20, 0, 'w'); k.stand(0, -10, -15); k.stand(1, 10, 15); k.box(4, 3, 4, '#fff', 0, 0, -20); return k.done(); };
function setup(n = 2, change: Partial<G.Settings> = {}, w: World = yard(), seed = 5) {
  const t = testMatch({ ...paintball, start: ctx => new PaintballMatch({ ...ctx, settings: ctx.settings as G.Settings }, w, seeded(seed)) }, n, { map: 0, mode: G.CAPTURE_FLAG, robots: 0, ...change }), { m } = t;
  while (m.phase.is('ready')) t.tick();
  const go = (n = 1) => { for (let i = 0; i < n; i++) t.tick(); };
  const put = (p: { id: number }, x: number, z: number, y = 0) => { const q = m.find(p.id)!; q.body = P.newBody(x, y, z, q.team); q.body.ground = true; q.trail = []; q.shield = 0; go(); return q; };
  const side = (s: number, i = 0) => m.players.filter(p => p.team === s)[i];
  const did = () => m.view().events.flatMap(e => e.e === 'flag' ? [`${e.did} ${e.of} ${e.by}`] : []);
  const [red, blue] = [side(0), side(1)], [rf, bf] = m.flags!.list;
  m.view();
  return { ...t, m, go, put, side, did, red, blue, rf, bf, splat: (a: { id: number }, b: { id: number }) => { const p = m.find(a.id)!, q = m.find(b.id)!; put(p, q.body.x - 3, q.body.z); t.input(p.id, { a: 'run', k: [K.pack(p.inbox.ack + 1, K.tidy({ ...K.IDLE, b: K.FIRE, yaw: -Math.PI / 2 }))] }); go(14); assert.ok(!q.alive); } };
}

test('a flag taken to your own stand scores, and goes back to its own', () => {
  const { m, go, put, did, red, bf } = setup();
  put(red, 10, 15);
  assert.deepEqual([bf.state, bf.by, m.tally], ['carried', red.id, [0, 0]]);
  assert.deepEqual(did(), [`take 1 ${red.id}`]);
  put(red, 0, 0); assert.deepEqual([bf.x, bf.z], [0, 0]);
  put(red, -10, -15);
  assert.deepEqual([bf.state, bf.x, bf.z, m.tally, red.caps], ['home', 10, 15, [1, 0], 1]);
  assert.deepEqual(did(), [`score 1 ${red.id}`]);
  go(60); assert.deepEqual(m.tally, [1, 0]);
  const v = m.view();
  assert.deepEqual([v.teams, v.flags![1], v.players.find(p => p.id === red.id)!.score], [[1, 0], { state: 'home', p: [10, 0, 15] }, 1]);
});

test('it does not count while your own flag is away', () => {
  const { m, put, red, blue } = setup();
  put(red, 10, 15); put(blue, -10, -15);
  put(red, -10, -15); put(blue, 10, 15);
  assert.deepEqual(m.tally, [0, 0]);
  put(blue, 0, 10); m.flags!.drop(blue); put(blue, 0, 0);
  put(red, 0, 10); assert.equal(m.flags!.list[0].state, 'home');
  put(red, -10, -15); assert.deepEqual(m.tally, [1, 0]);
});

test('a splatted carrier drops it, and either side may touch it there', () => {
  const { go, put, did, side, red, blue, bf, splat, m } = setup(4), mate = side(0, 1);
  put(red, 10, 15); put(red, 0, 5); did();
  splat(blue, red);
  // Whoever splatted them is out of reach of it.
  assert.deepEqual([bf.state, bf.x, bf.z, did()], ['dropped', 0, 5, [`drop 1 ${red.id}`]]);
  assert.ok(m.view().flags![1].left! < 20 && m.tally[1] === 0);
  put(mate, 0, 5.5); assert.equal(bf.by, mate.id);
  m.flags!.drop(mate); put(mate, -20, 0);
  put(blue, 0, 5); assert.deepEqual([bf.state, bf.x], ['home', 10]);
  go(); assert.equal(blue.caps, 0);
});

test('a dropped flag goes home by itself', () => {
  const { go, put, did, m, red, bf } = setup();
  put(red, 10, 15); put(red, 0, 5); m.flags!.drop(red); put(red, 0, -10); did();
  go(G.FLAG_HOME - 2); assert.equal(bf.state, 'dropped');
  go(); assert.equal(bf.state, 'home'); assert.deepEqual(did(), ['home 1 0']);
});

test('it falls to whatever is below', () => {
  const { put, m, red, bf } = setup();
  put(red, 10, 15); put(red, 0, -20, 4); m.flags!.drop(red);
  assert.ok(Math.abs(bf.y - 3) < 1e-6, String(bf.y));
});

test('a base is no place for one, taking one ends a shield, and those who leave let go', () => {
  const { put, m, leave, remove, join, red, side, bf, blue, rf } = setup(4);
  red.shield = 100; red.body = P.newBody(10, 0, 15, 0); m.tick();
  assert.deepEqual([bf.by, red.shield], [red.id, 0]);
  put(red, -14, 2); put(red, -18, 2);
  assert.deepEqual([bf.state, bf.x, bf.z], ['dropped', -14, 2]);
  const mate = side(0, 1);
  put(mate, -14, 2); assert.equal(bf.by, mate.id);
  leave(mate.id); assert.equal(bf.state, 'dropped');
  join(mate.id); m.tick(); assert.equal(bf.by, mate.id);
  remove(mate.id); assert.equal(bf.state, 'dropped');
  put(blue, -10, -15); assert.equal(rf.by, blue.id);
  remove(blue.id); assert.equal(rf.state, 'dropped');
});

test('a fifth of the score to win is how many captures win', () => {
  const { m, put, red } = setup(2, { goal: 10 });
  for (let i = 0; i < 2; i++) { assert.ok(m.phase.is('play')); put(red, 10, 15); put(red, -10, -15); }
  assert.ok(m.phase.is('over')); assert.deepEqual(m.view().won, ['Red']);
});

test('a level needs a fair stand for each side', () => {
  const { level } = MAPS[0], of = (pieces: typeof level.pieces) => {
    // Nothing else of a level matters here, and a walker all over it is slow.
    return judge({ ...level, pieces: [...pieces, { piece: 'room', x: 0, z: -30, y: -9 }] }).filter(p => p.check === 'flags').map(p => p.text).join();
  };
  const rest = level.pieces.filter(p => p.piece !== 'flag-stand'), [r, b] = level.pieces.filter(p => p.piece === 'flag-stand');
  assert.match(of([...rest, r]), /blue side has 0 flag stands/);
  assert.match(of([...rest, r, { ...b, x: 0, z: 14 }]), /must be within/);
  assert.match(of([...rest, r, { ...b, x: 46, z: 44 }]), /6 m of a base/);
});

test('robots go for the flag on every map, and bring some home', async () => {
  let taken = 0, caps = 0;
  for (let i = 0; i < MAPS.length; i++) {
    const w = worldOf(i);
    while (!guideOf(w, 200)) await new Promise(f => setTimeout(f, 11));
    let here = 0;
    for (const seed of [3, 4]) {
      const { m } = setup(1, { robots: 7, minutes: 3 }, w, seed);
      for (let t = 0; t < 180 * 60 && !m.phase.is('over'); t++) { m.tick(); if (t % 2) here += m.view().events.filter(e => e.e === 'flag' && e.did === 'take').length; }
      caps += m.tally[0] + m.tally[1];
    }
    assert.ok(here, `${w.name}: nobody took one`);
    taken += here;
  }
  assert.ok(caps >= 2, `${caps} of ${taken} came home`);
});
