import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from './course.ts';
import * as G from './rules.ts';
import * as P from './physics.ts';
import { courses } from './courses/index.ts';
import { DustMatch } from './match.ts';
import { COLORS } from '../../shared/protocol.ts';
import { Music } from '../../shared/server/music.ts';

function setup(n: number, change: Partial<G.Settings> = {}) {
  const people = COLORS.slice(0, n).map((_, i) => ({ id: i + 1, name: 'p' + i, color: i, connected: true }));
  const m = new DustMatch({ players: () => people, settings: { ...G.defaults(), course: 0, races: 2, fill: 0, ...change }, music: new Music() });
  const run = (s: number) => { for (let i = 0; i < Math.ceil(s * 60 - 1e-6); i++) m.tick(); };
  const until = (phase: G.Phase, s = 300) => { for (let i = 0; i < 60 * s && m.phase !== phase; i++) m.tick(); assert.equal(m.phase, phase); };
  const p = (id: number) => m.players.find(q => q.id === id)!;
  /** Puts these over the line one after another. */
  const land = (...ids: number[]) => { for (const id of ids) { Object.assign(p(id).car, { x: m.course.length - 0.01, lane: 0, to: 0, air: 0, z: C.height(m.course, m.course.length, 0), vx: 9, vz: 0, jolt: 9 }); m.tick(); m.tick(); } };
  const lose = (id: number, x = p(id).car.x) => { const f = m.world.coffins.find(q => q.id === p(id).car.coffin)!; P.drop(m.course, m.world, p(id).car, []); Object.assign(f, { x, v: 0, vz: 0, z: C.height(m.course, x, f.lane) }); return f; };
  const leave = (id: number) => { people.find(q => q.id === id)!.connected = false; m.leave(id); };
  const back = (id: number) => { const q = people.find(q => q.id === id)!; q.connected = true; m.join(id, q.color); };
  const gone = (id: number) => { leave(id); people.splice(people.findIndex(q => q.id === id), 1); m.remove(id); };
  const balanced = () => { const held = m.world.cars.map(c => c.coffin).filter(Boolean); assert.equal(new Set(held).size, held.length); for (const f of m.world.coffins) assert.equal(m.world.cars.filter(c => c.coffin === f.id).length, f.by ? 1 : 0, `coffin ${f.id}`); for (const c of m.world.cars) if (c.coffin) assert.equal(m.world.coffins.find(f => f.id === c.coffin)?.by, c.id); };
  return { m, people, run, until, land, lose, leave, back, gone, p, balanced };
}

test('points: the right coffin beats a better place, the wrong one is worth less, and none is worth half', () => {
  for (let place = 1; place <= 8; place++) {
    assert.ok(G.points(place, 'own') > G.points(place, 'wrong') && G.points(place, 'wrong') > G.points(place, 'none') && G.points(place, 'none') >= G.points(place, 'late'));
    if (place > 1) for (const c of ['own', 'wrong', 'none'] as const) assert.ok(G.points(place, c) <= G.points(place - 1, c));
  }
  assert.ok(G.points(4, 'own') > G.points(1, 'none')); assert.equal(G.points(1, 'late'), 1);
});
test('a match is so many funerals on different roads, and the best total wins', () => {
  const { m, until, land, run, p } = setup(3, { races: 2 });
  const first = m.index; until('race'); land(1, 2, 3); until('card');
  assert.deepEqual([1, 2, 3].map(id => p(id).score), [16, 14, 12]);
  until('grid'); assert.notEqual(m.index, first);
  until('race'); land(2, 1, 3); until('over'); run(G.OVER + 0.1);
  assert.equal(m.result, 'p0 and p1 go into business together!');
});
test('what is in the back at the line decides what it is worth', () => {
  const { m, until, land, lose, p, run } = setup(4);
  until('race'); run(1);
  lose(1); const f = lose(2); p(1).car.coffin = 2; f.by = 1; lose(3);
  land(1, 2, 4); for (const q of [3]) p(q).car.x = 50;
  m.left = 0.01; m.tick(); assert.equal(m.phase, 'card');
  assert.deepEqual([1, 2, 3, 4].map(id => p(id).cargo), ['wrong', 'none', 'late', 'own']);
  assert.deepEqual([1, 2, 3, 4].map(id => p(id).gain), [12, 4, 1, 12]);
});
test('once someone arrives the rest get a short clock', () => {
  const { m, until, land } = setup(3); until('race'); land(1); assert.ok(m.rush && m.left <= G.RUSH);
  until('card', G.RUSH + 1);
});
test('from the second funeral, whoever has least starts in front', () => {
  const { until, land, p } = setup(8); until('race'); land(1, 2, 3, 4, 5, 6, 7, 8); until('card'); until('grid');
  assert.ok(p(8).car.x > p(1).car.x);
});
test('nobody starts inside anybody, and everybody has a coffin with a name of its own', () => {
  const { m, balanced } = setup(8);
  for (const a of m.world.cars) for (const b of m.world.cars) if (a !== b) assert.ok(a.lane !== b.lane || Math.abs(a.x - b.x) > P.LENGTH);
  assert.equal(new Set(m.players.map(p => p.deceased)).size, 8); balanced();
});
test('the sexton carries an abandoned coffin on ahead of its owner', () => {
  const { m, until, lose, p, run, balanced } = setup(2); until('race'); run(1);
  const f = lose(1, 60); Object.assign(p(1).car, { x: 400, lane: 1, to: 1, z: C.height(m.course, 400, 1) });
  run(G.SEXTON - 0.5); assert.ok(f.x < 100);
  run(1); assert.ok(f.x > p(1).car.x + 30); assert.ok(m.view().events.some(e => e.e === 'sexton')); balanced();
});
test('a coffin nobody came back for goes to whoever is last and empty, and none is left over the line', () => {
  const { m, until, lose, land, p, run } = setup(3); until('race'); run(1);
  const f = lose(1, 60); land(1); assert.equal(p(1).car.life, 'in');
  lose(2, 500); p(2).car.x = 300; p(2).car.z = C.height(m.course, 300, p(2).car.lane);
  run(G.SEXTON); assert.ok(f.x > 300 && f.x < m.course.length);
});
test('hired drivers fill the field, step aside for people, and take colors nobody has', () => {
  const { m, people, until, land } = setup(1, { fill: 4 });
  assert.equal(m.players.length, 4); assert.equal(new Set(m.players.map(p => p.color)).size, 4);
  until('race'); people.push({ id: 9, name: 'late', color: 1, connected: true }); m.join(9, 1);
  assert.equal(m.players.find(p => p.id === 9)!.car.life, 'out');
  land(1); until('card'); until('grid');
  assert.equal(m.players.length, 4); assert.equal(m.world.cars.length, 4); assert.equal(new Set(m.players.map(p => p.color)).size, 4);
  assert.equal(setup(8, { fill: 8 }).m.players.length, 8);
});
test('alone, there is a race against hired drivers, and they do not hold it up', () => {
  const { m, until, land } = setup(1, { fill: 6, races: 1 });
  until('race'); land(1); until('over', 8); for (let i = 0; i < 600 && !m.result; i++) m.tick(); assert.ok(m.result);
});
test('leaving mid-race does not hold everyone up, and coming back gives the hearse back', () => {
  const { m, until, land, leave, back, run, p } = setup(3); until('race'); run(1);
  leave(2); assert.ok(p(2).car.ghost); run(1); back(2); assert.ok(!p(2).car.ghost && p(2).car.life === 'run');
  leave(2); land(1, 3); until('card', 2); assert.equal(p(2).gain, 1);
});
test('someone who goes for good takes their own coffin and leaves anybody else\'s', () => {
  const one = setup(3); one.until('race'); one.run(1); one.gone(1); assert.ok(!one.m.world.coffins.some(f => f.id === 1)); one.balanced();
  const two = setup(3); two.until('race'); two.run(1); const f = two.lose(2); two.lose(1); two.p(1).car.coffin = 2; f.by = 1; two.gone(1);
  assert.equal(two.m.world.coffins.find(q => q.id === 2)!.by, 0); assert.ok(!two.m.world.coffins.some(q => q.id === 1)); two.balanced();
});
test('people coming and going at any moment never break the match', () => {
  for (const phase of ['grid', 'race', 'card'] as const) for (const fill of [0, 4]) {
    const { m, until, gone, leave, back, run, people, land } = setup(3, { fill });
    if (phase === 'card') { until('race'); land(1, 2, 3); }
    until(phase); gone(2); leave(1); run(1); back(1); people.push({ id: 7, name: 'x', color: 5, connected: true }); m.join(7, 5); run(1); gone(3); JSON.stringify(m.view());
    for (let i = 0; i < 60 * 900 && !m.result; i++) m.tick();
    assert.ok(m.result, phase);
  }
});
test('bad input of any kind changes nothing and never throws', () => {
  const { m, until, run } = setup(2); until('race');
  for (const d of [null, 0, 'x', [], {}, { a: 'run' }, { a: 'run', seq: 'x', dx: 1e9 }, { a: 'run', seq: 1, dx: NaN, dy: {}, f: 'yes' }, { a: 'run', seq: 2, dx: 99, dy: -7, f: 1 }, { a: 'nope' }, { a: 'horn', id: 4 }]) for (const id of [1, 2, 99, -1]) m.input(id, d);
  const x = m.players.map(p => p.car.x); run(0.5);
  assert.deepEqual(m.players.map(p => p.car.x), x);
});
test('horns are rationed', () => { const { m } = setup(1); for (let i = 0; i < 50; i++) m.input(1, { a: 'horn' }); assert.equal(m.view().events.filter(e => e.e === 'horn').length, 1); });
test('whole matches of hired drivers play out on every course, with every coffin accounted for', () => {
  for (let course = 0; course < courses.length; course++) for (const skill of [0, 2]) {
    const { m, balanced, p } = setup(1, { course, races: 1, fill: 8, skill, straps: 0 });
    for (let i = 0; i < 60 * 250 && !m.result; i++) { m.input(1, { a: 'run', seq: i + 1, dx: 1, dy: i % 90 < 6 ? (i % 180 < 90 ? 1 : -1) : 0, f: i % 400 < 5 }); m.tick(); if (i % 20 === 0) balanced(); if (i % 2 === 0) assert.ok(JSON.stringify(m.view()).length < 12_000); }
    assert.ok(m.result); assert.ok(p(1).place); assert.ok(m.players.filter(q => q.cargo === 'own').length >= 3);
  }
});
