import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from './course.ts';
import * as G from './rules.ts';
import { steer } from './bot.ts';
import { peckingOrder } from './match.ts';
import { testMatch } from '../../kit/testing/match.ts';

function setup(n: number, change: Partial<G.Settings> = {}) {
  const t = testMatch(peckingOrder, n, { course: 0, ...change }), { m, input } = t;
  const run = (s: number) => t.tick(Math.ceil(s * 60 - 1e-6));
  const until = (phase: G.Phase, s = 200) => assert.ok(t.until(m => m.phase.is(phase), s), `${phase}, not ${m.phase.name}`);
  const p = (id: number) => m.players.find(id)!;
  /** Puts these over the line one after another. */
  const land = (...ids: number[]) => { for (const id of ids) { Object.assign(p(id).bird, { y: m.course.length - 0.01, z: 0, vy: 9, stun: 0, safe: 9, peckSafe: 9 }); t.tick(3); } };
  /** One lap, finishing in this order. */
  const lap = (...ids: number[]) => { until('race'); land(...ids); };
  const line = (y = 100, len = 12): [number, number][] => Array.from({ length: len }, (_, i) => [m.course.middle(y) - 4 + i * 0.6, y]);
  const place = (id: number, brush = 'mud', pts: unknown = line(), forLap = m.lap) => { run(0.2); input(id, { a: 'place', lap: forLap, brush, pts }); };
  return { ...t, run, until, land, lap, line, place, p };
}

test('points: last place never scores, and the last lap counts double', () => {
  for (let n = 1; n <= 8; n++) {
    const all = Array.from({ length: n }, (_, i) => G.points(i + 1, n, false));
    assert.equal(all[n - 1], 0); assert.deepEqual(all, [...all].sort((a, b) => b - a));
    assert.deepEqual(Array.from({ length: n }, (_, i) => G.points(i + 1, n, true)), all.map(v => v * 2));
  }
});
test('a match is so many laps, with last place editing between them, and the best total wins', () => {
  const { m, run, until, lap } = setup(3, { laps: 3 });
  lap(1, 2, 3); until('card');
  assert.deepEqual(m.players.list.map(p => p.score), [3, 1, 0]);
  assert.equal(m.editor, 3); until('edit');
  until('grid'); lap(2, 1, 3); until('edit');
  until('grid'); assert.equal(m.lap, 3);
  lap(3, 2, 1); until('over');
  assert.deepEqual(m.players.list.map(p => p.score), [4, 6, 6]);
  run(G.OVER + 0.1); assert.equal(m.result, 'p2 and p3 share the top perch!');
});
test('tied on points, whoever did worse in the latest lap is last', () => {
  const { m, until, lap } = setup(3);
  lap(1, 2, 3); until('edit'); until('grid');
  lap(3, 2, 1); until('card');
  assert.deepEqual(m.players.list.map(p => p.score), [3, 2, 3]);
  until('edit'); until('grid');
  lap(2, 1, 3); until('card');
  assert.deepEqual(m.players.list.map(p => p.score), [4, 5, 3]);
  // 4, 5, 3 → make 1 and 3 level, with 1 behind in this lap.
  m.players.list[2].score = 4; m.players.list[0].place = 3; m.players.list[2].place = 2;
  assert.equal(m.lastPlace()!.id, 1);
});
test('the editor is the bottom of the standings, not whoever lost one lap', () => {
  const { m, until, lap } = setup(3);
  lap(1, 2, 3); until('edit'); until('grid');
  lap(2, 3, 1); until('card');
  assert.equal(m.editor, 3);
});
test('once someone is down the rest get a short clock, and whoever misses it scores nothing', () => {
  const { m, until, lap, run, p, tick } = setup(3);
  lap(1); assert.ok(m.rush && m.phase.left <= G.RUSH);
  for (const id of [2, 3]) Object.assign(p(id).bird, { y: 20, best: 20 + id });
  for (let i = 0; i < 60 * 13 && m.phase.is('race'); i++) { for (const id of [2, 3]) p(id).bird.y = 20 + id; tick(); }
  assert.equal(m.phase.name, 'card');
  assert.deepEqual([p(2).gain, p(3).gain, p(2).time], [0, 0, null]);
  assert.ok(p(3).place < p(2).place);
  run(0); until('edit');
});
test('only the editor can draw, only while editing, and only as many strokes as allowed', () => {
  const { m, until, lap, place } = setup(3, { strokes: 2 });
  lap(1, 2, 3); until('card'); const n = m.course.strokes.length;
  place(3); assert.equal(m.course.strokes.length, n);
  until('edit'); place(1); place(2); assert.equal(m.course.strokes.length, n);
  place(3, 'mud', undefined, m.lap + 1); assert.equal(m.course.strokes.length, n);
  place(3, 'mud'); place(3, 'ice'); place(3, 'log'); assert.equal(m.course.strokes.length, n + 2); assert.equal(m.used, 2);
  assert.deepEqual(m.course.strokes.slice(-2).map(s => [s.kind, s.by, s.lap]), [['mud', 3, 2], ['ice', 3, 2]]);
});
test('bad input of any kind changes nothing and never throws', () => {
  const { m, until, lap, line, run, input, view } = setup(2);
  lap(1, 2); until('edit'); const before = JSON.stringify(m.course.strokes);
  const odd: unknown[] = [null, 0, 'x', [], {}, { a: 'place' }, { a: 'place', lap: 1, brush: 'hedge', pts: 'no' }, { a: 'place', lap: 1, brush: '__proto__', pts: line() }, { a: 'place', lap: 1, brush: 'mud', pts: [[{}, {}], [[], []]] },
    { a: 'draft', brush: 'mud', pts: [[1, NaN]], x: 0, y: 0 }, { a: 'draft', brush: 'mud', pts: Array(99).fill([1, 1]), x: 0, y: 0 }, { a: 'draft', brush: 'mud', pts: [], x: 0, y: '9' }, { a: 'run', seq: 'x', dx: 1e9 }, { a: 'undo', lap: 1 }, { a: 'done', lap: 1 }, { a: 'undo' }, { a: 'done' }];
  for (const d of odd) { run(0.2); for (const id of [1, 2, 99]) input(id, d); }
  assert.equal(JSON.stringify(m.course.strokes), before); assert.equal(m.phase.name, 'edit');
  JSON.stringify(view());
});
test('a hedge that would close the hill is refused and costs nothing', () => {
  const { m, until, lap, place, view } = setup(2, { strokes: 3 });
  lap(1, 2); until('edit');
  const y = 165, x0 = m.course.middle(y) - m.course.half(y);
  const half = (from: number): [number, number][] => Array.from({ length: 16 }, (_, i) => [x0 + from + i * 0.6, y]);
  place(2, 'hedge', half(0)); place(2, 'hedge', half(8.8));
  assert.equal(m.used, 1); assert.ok(C.route(m.course).ok);
  assert.ok(view().events.some((e: G.GameEvent) => e.e === 'refused'));
});
test('undo takes back this edit\'s strokes and no one else\'s', () => {
  const { m, until, lap, place, run, input } = setup(2, { strokes: 3 });
  lap(1, 2); until('edit'); const n = m.course.strokes.length;
  place(2); place(2, 'rake'); run(0.1);
  input(2, { a: 'undo', lap: 1 }); assert.equal(m.course.strokes.length, n + 1);
  for (let i = 0; i < 5; i++) input(2, { a: 'undo', lap: 1 });
  assert.equal(m.course.strokes.length, n); assert.equal(m.used, 0);
});
test('an idle editor runs out of time and the farmer draws instead', () => {
  const { m, until, lap, run, view } = setup(3, { time: 15 });
  lap(1, 2, 3); until('edit'); const before = JSON.stringify(m.course.strokes);
  run(14.9); assert.equal(m.editor, 3);
  run(0.3); assert.equal(m.editor, 0); assert.notEqual(JSON.stringify(m.course.strokes), before);
  assert.ok(view().events.some((e: G.GameEvent) => e.e === 'drew' && e.by === 0));
  until('grid', 6); assert.ok(C.route(m.course).ok);
});
test('an editor who drops out gets a moment to come back, then the farmer takes over', () => {
  const { m, until, lap, run, leave, join, place, input } = setup(3);
  lap(1, 2, 3); until('edit');
  leave(3); run(3); join(3); run(1); assert.equal(m.editor, 3);
  place(3); assert.equal(m.used, 1);
  input(3, { a: 'undo', lap: 1 });
  leave(3); run(G.GRACE + 0.1); assert.equal(m.editor, 0);
  until('grid', 6);
});
test('an editor who leaves for good hands over at once, and one gone before editing is skipped', () => {
  const one = setup(3); one.lap(1, 2, 3); one.until('edit'); one.remove(3); one.tick(); assert.equal(one.m.editor, 0); one.until('grid', 6);
  const two = setup(3); two.lap(1, 2, 3); two.until('card'); two.remove(3); two.until('edit'); assert.equal(two.m.editor, 2);
  const three = setup(2); three.lap(1, 2); three.until('card'); three.leave(1); three.leave(2); three.until('edit'); three.until('grid', 12);
});
test('leaving mid-race does not hold everyone up, and coming back gives the chicken back', () => {
  const { m, until, land, leave, join, run, p, view, tick } = setup(3);
  until('race'); run(1); leave(2); assert.ok(p(2).bird.ghost);
  const y = p(2).bird.y; run(1); assert.ok(p(2).bird.y > y);
  join(2); assert.ok(!p(2).bird.ghost && p(2).bird.life === 'run'); assert.ok(view().strokes);
  leave(2); land(1, 3); tick(); assert.equal(m.phase.name, 'card');
  assert.equal(p(2).gain, 0);
});
test('removing players at any moment never breaks the match', () => {
  for (const phase of ['grid', 'race', 'card', 'edit'] as const) for (const who of [1, 2, 3]) {
    const { m, until, lap, remove, run, view, tick } = setup(3, { laps: 3 });
    if (phase === 'card' || phase === 'edit') lap(1, 2, 3);
    until(phase); remove(who); run(1); JSON.stringify(view());
    for (let i = 0; i < 60 * 500 && !m.result; i++) tick();
    assert.ok(m.result, `${phase} ${who}`);
  }
});
test('late joiners wait for the next lap, start level with last place, and are not handed the pencil', () => {
  const { m, until, lap, land, p, view, join } = setup(3);
  lap(1, 2, 3); until('edit'); until('race');
  join(9, 7);
  assert.equal(p(9).bird.life, 'out'); assert.equal(p(9).score, 0);
  land(1, 2, 3); until('card'); assert.equal(m.editor, 3);
  assert.ok(view().strokes);
  until('edit'); until('grid'); assert.equal(p(9).bird.life, 'run');
});
test('nobody starts inside anybody, and the bottom of the standings starts a little ahead', () => {
  const { m, until, lap } = setup(8);
  lap(1, 2, 3, 4, 5, 6, 7, 8); until('edit'); until('grid');
  for (const a of m.players.list) for (const b of m.players.list) if (a !== b) assert.ok(Math.hypot(a.bird.x - b.bird.x, a.bird.y - b.bird.y) > 1);
  const by = m.standings(); assert.ok(by[7].bird.y > by[0].bird.y); assert.ok(by[7].bird.y <= C.START);
});
test('the hill is sent only when it changes or someone needs it', () => {
  const { run, until, lap, place, join, leave, view } = setup(2);
  assert.ok(view().strokes); run(0.1); assert.ok(!view().strokes);
  lap(1, 2); until('edit'); view(); place(2); assert.ok(view().strokes); assert.ok(!view().strokes);
  leave(1); join(1); assert.ok(view().strokes);
});
test('alone, the player edits their own hill and the result is their best lap', () => {
  const { m, until, lap, place, run, input } = setup(1, { laps: 3 });
  lap(1); until('edit'); assert.equal(m.editor, 1); place(1); assert.equal(m.used, 1);
  input(1, { a: 'done', lap: 1 }); until('grid', 4);
  lap(1); until('edit'); until('grid'); lap(1); until('over'); run(G.OVER + 0.1);
  assert.match(m.result!, /^Best lap [\d.]+ sec$/);
});
test('eight simulated players play a whole match on every course, editing as they go', () => {
  for (const course of [0, 1, 2, 3]) {
    const { m, input, view, tick } = setup(8, { course, laps: 3, strokes: 3, time: 15 });
    let seq = 0;
    while (!m.result && m.time < 400) {
      seq++;
      if (m.phase.is('race')) for (const p of m.players.list) input(p.id, { a: 'run', seq, ...steer(m.course, m.route, p.bird, 0.4 + p.id * 0.07), ...(seq % 90 < 12 && p.id === seq % 8 ? { dx: 1 } : {}) });
      if (m.phase.is('edit') && seq % 30 === 0) { const y = 30 + (seq * 37) % 230; input(m.editor, { a: 'place', lap: m.lap, brush: ['hedge', 'mud', 'log', 'gale', 'ice'][(seq / 30) % 5], pts: Array.from({ length: 14 }, (_, i) => [m.course.middle(y) - 4 + i * 0.6, y]) }); }
      tick();
      if (seq % 2) assert.ok(JSON.stringify(view()).length < 60_000);
    }
    assert.ok(m.result);
    assert.ok(m.players.list.every(p => p.best !== null), `${course}`);
  }
});
