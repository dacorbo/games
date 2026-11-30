import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from './rules.ts';
import { steer } from './bot.ts';
import { ShortCircuitMatch } from './match.ts';
import { tracks } from './tracks/index.ts';
import { COLORS } from '../../shared/protocol.ts';
import { Music } from '../../shared/server/music.ts';

function setup(n: number, change: Partial<G.Settings> = {}) {
  const people = COLORS.slice(0, n).map((_, i) => ({ id: i + 1, name: 'p' + i, color: i, connected: true }));
  const m = new ShortCircuitMatch({ players: () => people, settings: { ...G.defaults(), track: 0, fill: 0, laps: 4, ...change }, music: new Music() });
  const run = (s: number) => { for (let i = 0; i < Math.ceil(s * 60 - 1e-6); i++) m.tick(); };
  const until = (phase: G.Phase, s = 400) => { for (let i = 0; i < 60 * s && m.phase !== phase; i++) m.tick(); assert.equal(m.phase, phase); };
  const p = (id: number) => m.racers.find(q => q.id === id)!;
  /** Puts these home one after another. */
  const land = (...ids: number[]) => { for (const id of ids) { const c = p(id).car; c.prog = m.track.len * m.settings.laps + 0.1; m.tick(); } };
  const onSwitch = (id: number) => { const w = m.track.def.switches[0], q = m.track.spot(w.s, w.d), c = p(id).car; Object.assign(c, { x: q.x, y: q.y, s: w.s, d: w.d, vx: 0, vy: 0, z: 0 }); };
  const events = () => m.view().events.map(e => e.e);
  return { m, people, run, until, p, land, onSwitch, events };
}

test('first home wins, and whoever is still out is ranked by how far they got', () => {
  const { m, until, land, run, p } = setup(3);
  until('race'); p(3).car.prog = 200; land(2); assert.ok(m.rush && m.left <= G.RUSH);
  run(G.RUSH + 0.1); assert.equal(m.phase, 'over');
  assert.deepEqual(m.order().map(r => r.id), [2, 3, 1]); assert.deepEqual([p(2).place, p(3).place, p(1).place], [1, 2, 3]);
  run(G.OVER + 0.1); assert.equal(m.result, 'p1 wins!');
});
test('the race ends as soon as every person is home, bots or not', () => {
  const { m, until, land } = setup(2, { fill: 6 });
  assert.equal(m.racers.length, 6); until('race'); land(1); assert.equal(m.phase, 'race'); land(2); assert.equal(m.phase, 'over');
  assert.equal(new Set(m.racers.map(r => r.color)).size, 6);
});
test('laps count only forwards and all the way round', () => {
  const { m, until, p, run } = setup(1, { fill: 0 });
  until('race'); p(1).car.prog = m.track.len + 1; m.tick(); assert.equal(p(1).laps, 1);
  p(1).car.prog = m.track.len - 5; run(0.1); p(1).car.prog = m.track.len + 1; m.tick(); assert.equal(p(1).laps, 1);
});
test('anyone but the leader can put the lights out, then the switch rests', () => {
  const { m, until, run, p, onSwitch, events } = setup(3);
  until('race'); p(1).car.prog = 90; run(G.FIRST + 0.1); events();
  onSwitch(1); m.tick(); assert.equal(m.lights.off, 0); assert.ok(events().includes('dud'));
  onSwitch(2); m.tick(); assert.ok(m.lights.off > G.DARK - 0.1); assert.equal(m.lights.by, 2); assert.ok(events().includes('lights'));
  for (const id of [1, 2]) { p(id).car.x = 60; p(id).car.y = 9; p(id).car.s = 16; }
  run(G.DARK + 0.1); assert.equal(m.lights.off, 0); assert.ok(events().includes('back') && m.lights.rest > 0);
  onSwitch(3); m.tick(); assert.equal(m.lights.off, 0);
  p(3).car.x = 60; p(3).car.y = 9; p(3).car.s = 16; run(G.REST[1] + 0.2); onSwitch(3); m.tick(); assert.equal(m.lights.by, 3);
});
test('no switch works early in a race, or with switches off', () => {
  const a = setup(2); a.until('race'); a.p(1).car.prog = 90; a.onSwitch(2); a.m.tick(); assert.equal(a.m.lights.off, 0);
  const b = setup(2, { lights: 0 }); b.until('race'); b.p(1).car.prog = 90; b.run(G.FIRST + 1); b.onSwitch(2); b.m.tick(); assert.equal(b.m.lights.off, 0);
});
test('sitting on a switch doesn\'t flip it again and again', () => {
  const { m, until, run, p, onSwitch } = setup(2, { lights: 2 });
  until('race'); p(1).car.prog = 90; run(G.FIRST + 0.1); onSwitch(2); let flips = 0, was = 0;
  for (let i = 0; i < 60 * 24; i++) { m.tick(); if (m.lights.off && !was) flips++; was = m.lights.off; }
  assert.equal(flips, 1);
});
test('alone with no bots it is a time trial, and the lights still work', () => {
  const { m, until, run, land, onSwitch } = setup(1);
  until('race'); run(G.FIRST + 0.1); onSwitch(1); m.tick(); assert.ok(m.lights.off);
  m.racers[0].best = 14.2; land(1); run(G.OVER + 0.1); assert.match(m.result!, /^Best lap [\d.]+ sec$/);
});
test('a house tour is every room once, points add up, and last place starts at the front', () => {
  const { m, until, land, run } = setup(3, { track: -2 });
  assert.equal(m.races, tracks.length);
  for (let i = 0; i < tracks.length; i++) {
    until('race'); assert.equal(m.index, i); land(1, 2, 3);
    if (i < tracks.length - 1) { until('grid'); const front = m.racers.reduce((a, b) => (b.car.prog > a.car.prog ? b : a)); assert.equal(front.id, 3); }
  }
  assert.deepEqual(m.racers.map(r => r.score), [0, 1, 2].map(i => G.POINTS[i] * tracks.length));
  run(G.OVER + 0.1); assert.equal(m.result, 'p0 wins!');
});
test('nobody starts inside anybody or over the line', () => {
  for (const track of tracks.keys()) {
    const { m } = setup(8, { track });
    for (const a of m.racers) { assert.ok(a.car.prog < -2); for (const b of m.racers) if (a !== b) assert.ok(Math.hypot(a.car.x - b.car.x, a.car.y - b.car.y) > 2.6); }
  }
});
test('a bot drives for someone who drops, and hands back when they return', () => {
  const { m, people, until, run, p } = setup(2);
  until('race'); people[0].connected = false; m.leave(1); run(4); assert.ok(p(1).car.prog > 20);
  people[0].connected = true; m.join(1, 0); m.tick(); assert.equal(p(1).control.gas, 0);
});
test('a latecomer takes over a bot, or waits if there are none', () => {
  const a = setup(2, { fill: 4 }); a.until('race'); a.run(3); const prog = a.m.racers.filter(r => r.id < 0).map(r => r.car.prog);
  a.people.push({ id: 9, name: 'late', color: a.m.racers.find(r => r.id < 0)!.color, connected: true }); a.m.join(9, a.people[2].color);
  assert.ok(prog.includes(a.p(9).car.prog)); assert.equal(a.m.racers.length, 4); assert.equal(a.p(9).car.id, 9); assert.equal(new Set(a.m.racers.map(r => r.color)).size, 4);
  const b = setup(2, { track: -2 }); b.until('race'); b.people.push({ id: 9, name: 'late', color: 5, connected: true }); b.m.join(9, 5);
  assert.ok(b.p(9).car.out); b.land(1, 2); b.until('grid'); assert.ok(!b.p(9).car.out);
});
test('people leaving for good, at any point, never jams a match', () => {
  for (const phase of ['grid', 'race', 'card', 'over'] as const) for (const left of [1, 2]) {
    const { m, people, until, land, run } = setup(2, { track: -2, fill: left === 1 ? 0 : 4 });
    if (phase === 'card') { until('race'); land(1, 2); }
    if (phase === 'over') for (let i = 0; i < 4; i++) { until('race'); land(1, 2); }
    until(phase);
    for (const id of left === 1 ? [1] : [1, 2]) { people.find(q => q.id === id)!.connected = false; m.leave(id); run(0.5); people.splice(people.findIndex(q => q.id === id), 1); m.remove(id); }
    for (let i = 0; i < 60 * 1600 && !m.result; i++) m.tick();
    assert.ok(m.result, phase);
  }
});
test('nonsense from a browser is ignored', () => {
  const { m, until, p } = setup(1);
  until('race');
  for (const bad of [null, 5, 'x', [], { a: 'run' }, { a: 'run', seq: 1, st: NaN, gas: Infinity }, { a: 'run', seq: 2, st: 99, gas: 'x', slide: 1, push: {} }, { a: 'run', seq: -1 }, { a: 'nope' }]) m.input(1, bad);
  for (let i = 0; i < 30; i++) m.tick();
  assert.ok([p(1).car.x, p(1).car.y, p(1).car.charge].every(Number.isFinite)); assert.deepEqual([p(1).control.st, p(1).control.gas], [0, 0]);
});
test('control keys never overwrite what a car is doing in what browsers are sent', () => {
  const { m, until, p } = setup(1);
  until('race'); p(1).car.drift = -1; const c = m.view().cars[0]; assert.equal(c.drift, -1); assert.equal(typeof c.slide, 'boolean');
});
for (const track of tracks.keys()) test(`eight people race ${tracks[track].name} to the end`, () => {
  const { m, people } = setup(8, { track, laps: 4 });
  let seq = 0;
  while (!m.result && m.time < 300) {
    seq++;
    for (const q of people) { const r = m.racers.find(x => x.id === q.id)!; m.input(q.id, { a: 'run', seq, ...steer(m.track, r.car, m.racers.map(x => x.car), m.t, 0.3 + q.id * 0.08, m.lights.off > 0, (q.id % 5) / 4 - 0.5, q.id % 3 === 0) }); }
    m.tick();
    if (seq % 2) assert.ok(JSON.stringify(m.view()).length < 12_000);
  }
  assert.ok(m.result); assert.ok(m.racers.filter(r => r.car.done).length >= 4); assert.ok(m.time < 180, `${m.time}`);
});
