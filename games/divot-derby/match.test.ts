import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from './rules.ts';
import * as P from './physics.ts';
import type { Part } from './level.ts';
import { levels } from './levels/index.ts';
import { DerbyMatch } from './match.ts';
import { COLORS } from '../../shared/protocol.ts';
import { Music } from '../../shared/server/music.ts';

function setup(n: number, change: Partial<G.Settings> = {}) {
  const people = COLORS.slice(0, n).map((_, i) => ({ id: i + 1, name: 'p' + i, color: i, connected: true }));
  const m = new DerbyMatch({ players: () => people, settings: { ...G.defaults(), ...change }, music: new Music() });
  const run = (s: number) => { for (let i = 0; i < Math.ceil(s * 60 - 1e-6); i++) m.tick(); };
  const until = (phase: G.Phase) => { for (let i = 0; i < 60 * 400 && m.phase !== phase; i++) m.tick(); assert.equal(m.phase, phase); };
  const [a, b, c] = m.players;
  const hit = (p: typeof a, angle: number, power: number) => m.input(p.id, { a: 'shot', hole: m.hole, strokes: p.strokes, angle, power });
  /** Drops a ball beside the cup and taps it in. */
  const sink = (p: typeof a) => { const [x, y] = m.course.level.cup; Object.assign(p.ball, { x: x - 0.8, y, moving: false, ghost: true }); hit(p, 0, 0.18); run(1); assert.equal(p.life, 'in'); };
  until('play');
  return { m, people, run, until, hit, sink, a, b, c };
}

test('courses have the holes asked for, without repeats', () => {
  const holes = (course: number, order = 0) => G.holesFor({ ...G.defaults(), course, order });
  assert.deepEqual(holes(3), [0, 1, 2]);
  assert.deepEqual(holes(G.SINGLE + 4), [4]);
  assert.equal(new Set(holes(0, 1)).size, levels.length);
  assert.equal(new Set(holes(6, 1)).size, 6);
});

test('a shot counts once, only at rest, and only with sane numbers', () => {
  const { m, run, hit, a } = setup(2);
  for (const bad of [null, 5, {}, { a: 'shot' }, { a: 'taunt', n: 99 }, { a: 'taunt', n: '__proto__' }, { a: 'shot', hole: 0, strokes: 0, angle: NaN, power: 1 }, { a: 'shot', hole: 0, strokes: 0, angle: 0, power: '1' }, { a: 'shot', hole: 1, strokes: 0, angle: 0, power: 1 }]) m.input(a.id, bad);
  assert.equal(a.strokes, 0);
  hit(a, Math.PI, 99);
  assert.ok(Math.hypot(a.ball.vx, a.ball.vy) <= P.MAX_SPEED + 1e-9);
  m.input(a.id, { a: 'shot', hole: 0, strokes: 0, angle: 0, power: 1 });
  hit(a, 0, 1);
  assert.equal(a.strokes, 1);
  run(12);
  assert.ok(!a.ball.moving);
});

test('nobody can be knocked off the tee, but later balls collide', () => {
  const { m, run, hit, a, b } = setup(2);
  hit(a, 0, 0.3); run(4);
  assert.deepEqual([b.ball.x, b.ball.y], [...m.course.level.tee]);
  hit(b, 0, 0.2); run(4);
  const was = a.ball.x;
  hit(b, 0, 0.7); run(0.8);
  assert.ok(a.ball.x > was + 0.5);
  assert.ok(b.ball.x < a.ball.x);
});
test('bumping can be turned off', () => {
  const { run, hit, a, b } = setup(2, { knocks: 0 });
  hit(a, 0, 0.3); run(4); const was = a.ball.x;
  hit(b, 0, 0.7); run(1);
  assert.equal(a.ball.x, was);
});

test('water costs a stroke and puts the ball back where it was hit from', () => {
  const { m, run, hit, a } = setup(1, { course: G.SINGLE + levels.findIndex(l => l.name === 'Moat Point') });
  Object.assign(a.ball, { x: 7.5, y: 2 }); hit(a, 0, 0.5); run(0.6);
  assert.deepEqual([a.ball.x, a.ball.y, a.ball.moving], [7.5, 2, false]);
  assert.equal(a.strokes, 2);
  assert.ok(m.view().events.some(e => e.e === 'splash'));
});

test('strokes add up over the holes and the lowest total wins', () => {
  const { m, until, sink, a, b } = setup(2, { course: 3 });
  for (let h = 0; h < 3; h++) {
    sink(a);
    b.strokes = 3; sink(b);
    until(h < 2 ? 'card' : 'over');
    assert.equal(a.scores.length, h + 1);
    if (h < 2) until('play');
  }
  assert.deepEqual([m.totalOf(a), m.totalOf(b)], [3, 12]);
  for (let i = 0; i < 400; i++) m.tick();
  assert.equal(m.result, 'p0 wins!');
});
test('playing for speed scores the finishing place, and ties are shared', () => {
  const { m, until, sink, a, b, c } = setup(3, { course: 3, scoring: 1 });
  b.strokes = 5; sink(b); sink(a); c.life = 'failed'; until('card');
  assert.deepEqual([a.scores, b.scores, c.scores], [[2], [1], [3]]);
  until('play'); sink(a); sink(b); sink(c); until('card');
  until('play'); c.life = 'failed'; a.life = 'failed'; b.life = 'failed'; until('over');
  for (let i = 0; i < 400; i++) m.tick();
  assert.equal(m.result, 'p0 and p1 tie!');
});

test('the stroke limit ends a hole, and time running out does too', () => {
  const { run, until, hit, a, b } = setup(2, { limit: 6, time: 45 });
  a.strokes = 5; hit(a, 0, 0.1); run(3);
  assert.equal(a.life, 'failed');
  until('card');
  assert.deepEqual([a.scores, b.scores], [[7], [7]]);
});
test('the last one left gets a short clock, and leaving does not hold everyone up', () => {
  const { m, people, run, sink, a } = setup(3);
  sink(a); assert.equal(m.rush, false);
  people[2].connected = false; run(0.1);
  assert.ok(m.rush && m.left <= G.RUSH);
  people[1].connected = false; run(1.5);
  assert.equal(m.phase, 'card');
});
test('someone who arrives late plays on, and pays the worst score for holes they missed', () => {
  const { m, people, until, sink, a, b } = setup(2);
  sink(a); b.strokes = 4; sink(b); until('card');
  people.push({ id: 9, name: 'late', color: 5, connected: true }); m.join(9, 5);
  const late = m.players[2];
  assert.equal(late.life, 'out'); assert.equal(m.totalOf(late), 5);
  until('play'); assert.equal(late.life, 'play');
  sink(late); assert.equal(late.strokes, 1);
  m.remove(b.id); m.tick();
  assert.ok(Number.isFinite(m.totalOf(late)));
});
test('goodies: one effect for one shot, and gone until it comes back', () => {
  const hole = levels.findIndex(l => l.parts?.some(p => p.kind === 'goody')), { m, run, hit, a, b } = setup(2, { course: G.SINGLE + hole });
  const i = m.course.parts.findIndex(p => p.kind === 'goody'), part = m.course.parts[i] as Extract<Part, { kind: 'goody' }>;
  Object.assign(a.ball, { x: part.at[0] - 0.8, y: part.at[1], ghost: false }); hit(a, 0, 0.2); run(0.5);
  assert.ok(m.view().taken.includes(i));
  assert.ok(a.perk || b.dizzy);
  a.perk = 'big'; run(3); hit(a, 0, 0.2);
  assert.equal(a.perk, null); assert.ok(a.ball.mass > 1);
  run(4); assert.equal(a.ball.mass, 1);
  run(G.GOODY_BACK); assert.ok(!m.view().taken.includes(i));
});
