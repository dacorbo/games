import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from './course.ts';
import * as G from './rules.ts';
import { steer } from './bot.ts';
import { PeckingMatch } from './match.ts';
import { COLORS } from '../../shared/protocol.ts';
import { Music } from '../../shared/server/music.ts';

function setup(n: number, change: Partial<G.Settings> = {}) {
  const people = COLORS.slice(0, n).map((_, i) => ({ id: i + 1, name: 'p' + i, color: i, connected: true }));
  const m = new PeckingMatch({ players: () => people, settings: { ...G.defaults(), course: 0, ...change }, music: new Music() });
  const run = (s: number) => { for (let i = 0; i < Math.ceil(s * 60 - 1e-6); i++) m.tick(); };
  const until = (phase: G.Phase, s = 200) => { for (let i = 0; i < 60 * s && m.phase !== phase; i++) m.tick(); assert.equal(m.phase, phase); };
  const p = (id: number) => m.players.find(q => q.id === id)!;
  /** Puts these over the line one after another. */
  const land = (...ids: number[]) => { for (const id of ids) { Object.assign(p(id).bird, { y: m.course.length - 0.01, z: 0, vy: 9, stun: 0, safe: 9, peckSafe: 9 }); m.tick(); m.tick(); m.tick(); } };
  /** One lap, finishing in this order. */
  const lap = (...ids: number[]) => { until('race'); land(...ids); };
  const line = (y = 100, len = 12): [number, number][] => Array.from({ length: len }, (_, i) => [m.course.middle(y) - 4 + i * 0.6, y]);
  const place = (id: number, brush = 'mud', pts: unknown = line(), forLap = m.lap) => { run(0.2); m.input(id, { a: 'place', lap: forLap, brush, pts }); };
  const leave = (id: number) => { people.find(q => q.id === id)!.connected = false; m.leave(id); };
  const back = (id: number) => { const q = people.find(q => q.id === id)!; q.connected = true; m.join(id, q.color); };
  const gone = (id: number) => { leave(id); people.splice(people.findIndex(q => q.id === id), 1); m.remove(id); };
  return { m, people, run, until, land, lap, line, place, leave, back, gone, p };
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
  assert.deepEqual(m.players.map(p => p.score), [3, 1, 0]);
  assert.equal(m.editor, 3); until('edit');
  until('grid'); lap(2, 1, 3); until('edit');
  until('grid'); assert.equal(m.lap, 3);
  lap(3, 2, 1); until('over');
  assert.deepEqual(m.players.map(p => p.score), [4, 6, 6]);
  run(G.OVER + 0.1); assert.equal(m.result, 'p1 and p2 share the top perch!');
});
test('tied on points, whoever did worse in the latest lap is last', () => {
  const { m, until, lap } = setup(3);
  lap(1, 2, 3); until('edit'); until('grid');
  lap(3, 2, 1); until('card');
  assert.deepEqual(m.players.map(p => p.score), [3, 2, 3]);
  until('edit'); until('grid');
  lap(2, 1, 3); until('card');
  assert.deepEqual(m.players.map(p => p.score), [4, 5, 3]);
  // 4, 5, 3 → make 1 and 3 level, with 1 behind in this lap.
  m.players[2].score = 4; m.players[0].place = 3; m.players[2].place = 2;
  assert.equal(m.lastPlace()!.id, 1);
});
test('the editor is the bottom of the standings, not whoever lost one lap', () => {
  const { m, until, lap } = setup(3);
  lap(1, 2, 3); until('edit'); until('grid');
  lap(2, 3, 1); until('card');
  assert.equal(m.editor, 3);
});
test('once someone is down the rest get a short clock, and whoever misses it scores nothing', () => {
  const { m, until, lap, run, p } = setup(3);
  lap(1); assert.ok(m.rush && m.left <= G.RUSH);
  for (const id of [2, 3]) Object.assign(p(id).bird, { y: 20, best: 20 + id });
  for (let i = 0; i < 60 * 13 && m.phase === 'race'; i++) { for (const id of [2, 3]) p(id).bird.y = 20 + id; m.tick(); }
  assert.equal(m.phase, 'card');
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
  const { m, until, lap, line, run } = setup(2);
  lap(1, 2); until('edit'); const before = JSON.stringify(m.course.strokes);
  const odd: unknown[] = [null, 0, 'x', [], {}, { a: 'place' }, { a: 'place', lap: 1, brush: 'hedge', pts: 'no' }, { a: 'place', lap: 1, brush: '__proto__', pts: line() }, { a: 'place', lap: 1, brush: 'mud', pts: [[{}, {}], [[], []]] },
    { a: 'draft', brush: 'mud', pts: [[1, NaN]], x: 0, y: 0 }, { a: 'draft', brush: 'mud', pts: Array(99).fill([1, 1]), x: 0, y: 0 }, { a: 'draft', brush: 'mud', pts: [], x: 0, y: '9' }, { a: 'run', seq: 'x', dx: 1e9 }, { a: 'undo', lap: 1 }, { a: 'done', lap: 1 }, { a: 'undo' }, { a: 'done' }];
  for (const d of odd) { run(0.2); for (const id of [1, 2, 99]) m.input(id, d); }
  assert.equal(JSON.stringify(m.course.strokes), before); assert.equal(m.phase, 'edit');
  JSON.stringify(m.view());
});
test('a hedge that would close the hill is refused and costs nothing', () => {
  const { m, until, lap, place } = setup(2, { strokes: 3 });
  lap(1, 2); until('edit');
  const y = 165, x0 = m.course.middle(y) - m.course.half(y);
  const half = (from: number): [number, number][] => Array.from({ length: 16 }, (_, i) => [x0 + from + i * 0.6, y]);
  place(2, 'hedge', half(0)); place(2, 'hedge', half(8.8));
  assert.equal(m.used, 1); assert.ok(C.route(m.course).ok);
  assert.ok(m.view().events.some(e => e.e === 'refused'));
});
test('undo takes back this edit\'s strokes and no one else\'s', () => {
  const { m, until, lap, place, run } = setup(2, { strokes: 3 });
  lap(1, 2); until('edit'); const n = m.course.strokes.length;
  place(2); place(2, 'rake'); run(0.1);
  m.input(2, { a: 'undo', lap: 1 }); assert.equal(m.course.strokes.length, n + 1);
  for (let i = 0; i < 5; i++) m.input(2, { a: 'undo', lap: 1 });
  assert.equal(m.course.strokes.length, n); assert.equal(m.used, 0);
});
test('an idle editor runs out of time and the farmer draws instead', () => {
  const { m, until, lap, run } = setup(3, { time: 15 });
  lap(1, 2, 3); until('edit'); const before = JSON.stringify(m.course.strokes);
  run(14.9); assert.equal(m.editor, 3);
  run(0.3); assert.equal(m.editor, 0); assert.notEqual(JSON.stringify(m.course.strokes), before);
  assert.ok(m.view().events.some(e => e.e === 'drew' && e.by === 0));
  until('grid', 6); assert.ok(C.route(m.course).ok);
});
test('an editor who drops out gets a moment to come back, then the farmer takes over', () => {
  const { m, until, lap, run, leave, back, place } = setup(3);
  lap(1, 2, 3); until('edit');
  leave(3); run(3); back(3); run(1); assert.equal(m.editor, 3);
  place(3); assert.equal(m.used, 1);
  m.input(3, { a: 'undo', lap: 1 });
  leave(3); run(G.GRACE + 0.1); assert.equal(m.editor, 0);
  until('grid', 6);
});
test('an editor who leaves for good hands over at once, and one gone before editing is skipped', () => {
  const one = setup(3); one.lap(1, 2, 3); one.until('edit'); one.gone(3); one.m.tick(); assert.equal(one.m.editor, 0); one.until('grid', 6);
  const two = setup(3); two.lap(1, 2, 3); two.until('card'); two.gone(3); two.until('edit'); assert.equal(two.m.editor, 2);
  const three = setup(2); three.lap(1, 2); three.until('card'); three.leave(1); three.leave(2); three.until('edit'); three.until('grid', 12);
});
test('leaving mid-race does not hold everyone up, and coming back gives the chicken back', () => {
  const { m, until, land, leave, back, run, p } = setup(3);
  until('race'); run(1); leave(2); assert.ok(p(2).bird.ghost);
  const y = p(2).bird.y; run(1); assert.ok(p(2).bird.y > y);
  back(2); assert.ok(!p(2).bird.ghost && p(2).bird.life === 'run'); assert.ok(m.view().strokes);
  leave(2); land(1, 3); m.tick(); assert.equal(m.phase, 'card');
  assert.equal(p(2).gain, 0);
});
test('removing players at any moment never breaks the match', () => {
  for (const phase of ['grid', 'race', 'card', 'edit'] as const) for (const who of [1, 2, 3]) {
    const { m, until, lap, gone, run } = setup(3, { laps: 3 });
    if (phase === 'card' || phase === 'edit') lap(1, 2, 3);
    until(phase); gone(who); run(1); JSON.stringify(m.view());
    for (let i = 0; i < 60 * 500 && !m.result; i++) m.tick();
    assert.ok(m.result, `${phase} ${who}`);
  }
});
test('late joiners wait for the next lap, start level with last place, and are not handed the pencil', () => {
  const { m, people, until, lap, land, p } = setup(3);
  lap(1, 2, 3); until('edit'); until('race');
  people.push({ id: 9, name: 'late', color: 7, connected: true }); m.join(9, 7);
  assert.equal(p(9).bird.life, 'out'); assert.equal(p(9).score, 0);
  land(1, 2, 3); until('card'); assert.equal(m.editor, 3);
  assert.ok(m.view().strokes);
  until('edit'); until('grid'); assert.equal(p(9).bird.life, 'run');
});
test('nobody starts inside anybody, and the bottom of the standings starts a little ahead', () => {
  const { m, until, lap } = setup(8);
  lap(1, 2, 3, 4, 5, 6, 7, 8); until('edit'); until('grid');
  for (const a of m.players) for (const b of m.players) if (a !== b) assert.ok(Math.hypot(a.bird.x - b.bird.x, a.bird.y - b.bird.y) > 1);
  const by = m.standings(); assert.ok(by[7].bird.y > by[0].bird.y); assert.ok(by[7].bird.y <= C.START);
});
test('the hill is sent only when it changes or someone needs it', () => {
  const { m, run, until, lap, place, back, leave } = setup(2);
  assert.ok(m.view().strokes); run(0.1); assert.ok(!m.view().strokes);
  lap(1, 2); until('edit'); m.view(); place(2); assert.ok(m.view().strokes); assert.ok(!m.view().strokes);
  leave(1); back(1); assert.ok(m.view().strokes);
});
test('alone, the player edits their own hill and the result is their best lap', () => {
  const { m, until, lap, place, run } = setup(1, { laps: 3 });
  lap(1); until('edit'); assert.equal(m.editor, 1); place(1); assert.equal(m.used, 1);
  m.input(1, { a: 'done', lap: 1 }); until('grid', 4);
  lap(1); until('edit'); until('grid'); lap(1); until('over'); run(G.OVER + 0.1);
  assert.match(m.result!, /^Best lap [\d.]+ sec$/);
});
test('eight simulated players play a whole match on every course, editing as they go', () => {
  for (const course of [0, 1, 2, 3]) {
    const { m } = setup(8, { course, laps: 3, strokes: 3, time: 15 });
    let seq = 0;
    while (!m.result && m.time < 400) {
      seq++;
      if (m.phase === 'race') for (const p of m.players) m.input(p.id, { a: 'run', seq, ...steer(m.course, m.route, p.bird, 0.4 + p.id * 0.07), ...(seq % 90 < 12 && p.id === seq % 8 ? { dx: 1 } : {}) });
      if (m.phase === 'edit' && seq % 30 === 0) { const y = 30 + (seq * 37) % 230; m.input(m.editor, { a: 'place', lap: m.lap, brush: ['hedge', 'mud', 'log', 'gale', 'ice'][(seq / 30) % 5], pts: Array.from({ length: 14 }, (_, i) => [m.course.middle(y) - 4 + i * 0.6, y]) }); }
      m.tick();
      if (seq % 2) assert.ok(JSON.stringify(m.view()).length < 60_000);
    }
    assert.ok(m.result);
    assert.ok(m.players.every(p => p.best !== null), `${course}`);
  }
});
