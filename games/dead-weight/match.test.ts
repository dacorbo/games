import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from './rules.ts';
import * as P from './physics.ts';
import { levels } from './levels/index.ts';
import { HaulMatch, deadWeight } from './match.ts';
import { COLORS, TICK, type Person } from '../../shared/protocol.ts';
import { Music } from '../../shared/server/music.ts';
import { Room, type Player } from '../../shared/server/room.ts';

function setup(n: number, change: Partial<G.Settings> = {}) {
  const people: Person[] = COLORS.slice(0, n).map((_, i) => ({ id: i + 1, name: 'p' + i, color: i, connected: true }));
  const m = new HaulMatch({ players: () => people, settings: { ...G.defaults(), ...change }, music: new Music() }, [0, 1, 2]);
  const run = (s: number) => { for (let i = 0; i < Math.round(s * 60); i++) m.tick(); };
  const until = (phase: G.Phase) => { for (let i = 0; i < 60 * 400 && m.phase !== phase; i++) m.tick(); assert.equal(m.phase, phase); };
  let seq = 0;
  const press = (id: number, dx = 0, dy = 0, g = 0) => m.input(id, { seq: ++seq, dx, dy, g });
  /** Puts the load down in the middle of the drop-off. */
  const deliver = () => {
    until('play');
    const c = m.course;
    for (let y = 0; y < c.H; y += 0.5) for (let x = 0; x < c.W; x += 0.5) for (let a = 0; a < 4; a++) {
      const l = { ...P.newWorld(c).load, x, y, a: a * Math.PI / 2 };
      if (P.parked(c, l)) { m.world.load = l; run(0.7); assert.equal(m.log.at(-1)!.outcome, 'delivered'); return; }
    }
    assert.fail('no room in the drop-off');
  };
  const smash = () => {
    until('play');
    for (let i = 0; i < 400 && m.phase === 'play'; i++) { Object.assign(m.world.load, { ...P.newWorld(m.course).load, x: 2, vx: -5, calm: 0 }); m.tick(); }
    assert.equal(m.log.at(-1)!.outcome, 'ruined');
  };
  return { m, people, run, until, press, deliver, smash, mover: (id: number) => m.world.movers.find(q => q.id === id)! };
}

test('jobs are drawn at random, from easier to harder', () => {
  const build = (jobs: number, random?: () => number) => G.jobsFor({ ...G.defaults(), jobs }, random);
  for (let i = 0; i < 200; i++) {
    for (const n of [3, 5, 10]) {
      const j = build(n);
      assert.ok(j.length === n && j.every((v, k) => Math.floor(k * levels.length / n) <= v && v < Math.floor((k + 1) * levels.length / n)), String(j));
    }
    const all = build(0);
    assert.deepEqual([...all].sort((a, b) => a - b), levels.map((_, k) => k));
    assert.ok(all.every((v, k) => Math.abs(v - k) < 4), 'nothing strays far from its place');
  }
  for (const n of [3, 5, 10, 0]) assert.notDeepEqual(build(n, () => 0), build(n, () => 0.99));
});
test('nothing moves until the job starts, and untrusted inputs are ignored', () => {
  const { m, press, run, until, mover } = setup(2);
  const x = mover(1).x;
  press(1, 1); run(1);
  assert.equal(mover(1).x, x);
  until('play');
  for (const bad of [null, 3, 'x', [], {}, { seq: 1e99, dx: 0, dy: 0, g: 0 }, { seq: 900, dx: 2, dy: 0, g: 0 }, { seq: 900, dx: '1', dy: 0, g: 0 }, { seq: 900, dx: NaN, dy: 0, g: 0 }, { seq: 900, dx: 1, dy: 0, g: 1.5 }, { seq: 900, dx: 1, dy: 0 }]) m.input(1, bad);
  m.input(99, { seq: 1, dx: 1, dy: 0, g: 0 });
  run(0.2);
  assert.ok(mover(1).x - x < 1);
  assert.ok(m.players[0].seq < 900);
});
test('flooding inputs is no faster, and a quiet browser stops walking', () => {
  const { m, until, run, mover } = setup(2);
  until('play');
  const x = mover(1).x;
  for (let i = 1; i < 500; i++) m.input(1, { seq: i, dx: 1, dy: 0, g: 0 });
  run(0.2);
  assert.ok(mover(1).x - x <= P.RUN * 0.2 + 1e-6);
  run(2);
  assert.ok(mover(1).dx === 0 && Math.abs(mover(1).vx) < 0.01);
});
test('a press of grab counts once, even when its input is dropped', () => {
  const { m, until, mover } = setup(2);
  until('play');
  const l = m.world.load, q = mover(1);
  Object.assign(q, { x: l.x - 1.8, y: l.y });
  m.input(1, { seq: 1, dx: 0, dy: 0, g: 1 }); m.tick();
  assert.ok(q.hold);
  m.input(1, { seq: 1, dx: 0, dy: 0, g: 2 }); m.input(1, { seq: 2, dx: 0, dy: 0, g: 1 }); m.tick();
  assert.ok(q.hold);
  m.input(1, { seq: 9, dx: 0, dy: 0, g: 2 }); m.tick();
  assert.equal(q.hold, null);
  assert.deepEqual(m.viewFor(1), { ack: 9, g: 2 });
});
test('delivering every job wins, with stars and a headline', () => {
  const { m, deliver, run, until } = setup(2);
  deliver(); assert.equal(m.phase, 'card'); assert.equal(m.log[0].stars, 3);
  run(G.CARD + 0.1); assert.equal(m.job, 1); assert.equal(m.hp, 100);
  deliver(); run(G.CARD + 0.1); deliver();
  until('over'); assert.ok(m.won); assert.equal(m.result, null);
  run(G.OVER + 0.1);
  assert.equal(m.result, 'Delivered! 9 of 9 stars');
});
test('passing through the drop-off too fast, or only partly in, is no delivery', () => {
  const { m, until } = setup(2);
  until('play');
  for (let i = 0; i < 120; i++) { Object.assign(m.world.load, { x: 19, y: 13, vx: 2, vy: 0 }); m.tick(); }
  assert.equal(m.phase, 'play');
});
test('a smashed load uses a second chance and starts the same job afresh', () => {
  const { m, smash, run } = setup(2);
  smash();
  assert.equal(m.phase, 'card');
  run(G.CARD + 0.1);
  assert.deepEqual([m.job, m.attempt, m.retries, m.hp, m.phase], [0, 2, 1, 100, 'intro']);
  assert.ok(m.world.movers.every(q => !q.hold));
});
test('without second chances the whole crew loses', () => {
  const a = setup(2, { retries: 0 });
  a.smash(); assert.equal(a.m.phase, 'over'); a.run(G.OVER + 0.1);
  assert.equal(a.m.result, 'Smashed. You’re all fired!');
  const b = setup(2, { retries: 0, time: 75 });
  b.until('play'); assert.equal(Math.round(b.m.left), levels[0].time * 0.75);
  b.until('over'); assert.equal(b.m.log[0].outcome, 'late');
  b.run(G.OVER + 0.1);
  assert.equal(b.m.result, 'Too late. You’re all fired!');
});
test('endless second chances never run out', () => {
  const { m, smash, run } = setup(2, { retries: G.FOREVER });
  for (let i = 0; i < 4; i++) { smash(); run(G.CARD + 0.1); }
  assert.equal(m.phase, 'intro'); assert.equal(m.retries, G.FOREVER);
});
test('packing changes what a bump costs, and gentle ones are free', () => {
  const c = P.compile(levels[0]), cost = (packing: number, v: number) => G.damageOf(c, { ...G.defaults(), packing }, v);
  assert.equal(cost(100, P.FREE_BUMP), 0);
  assert.equal(cost(200, 2), cost(100, 2) * 2);
  assert.ok(cost(100, 3) > cost(100, 2) * 1.5 && cost(100, 3) < 30);
});
test('score is seconds plus damage, against par', () => {
  assert.equal(G.scoreOf(30.4, 7), 37);
  assert.deepEqual([30, 45, 46].map(s => G.starsOf(s, 30)), [3, 2, 1]);
});
test('damage and pulling are put down to whoever did it', () => {
  const { m, until, press, mover } = setup(2);
  until('play');
  const l = m.world.load;
  Object.assign(mover(1), { x: l.x - 1.8, y: l.y });
  press(1, -1, 0, 1);
  for (let i = 0; i < 30; i++) { press(1, -1, 0, 1); m.tick(); }
  Object.assign(l, { x: 2.6, vx: -4 }); Object.assign(mover(1), { x: 1.5, y: l.y + 2 });
  for (let i = 0; i < 240 && m.hp === 100; i++) { press(1, -1, 0, 1); m.tick(); }
  assert.ok(m.hp < 100);
  const [a, b] = m.view().tally;
  assert.ok(a.pull > 0 && a.harm > 0 && b.pull === 0 && b.harm === 0);
  assert.ok(Math.abs(a.harm - (100 - m.hp)) < 0.01);
});
test('awards name the top of each, share ties, and skip what nobody did', () => {
  const t = (id: number, pull: number, harm: number, flat = 0): G.Tally => ({ id, color: 0, pull, harm, flat });
  assert.deepEqual(G.awards([t(1, 10, 0), t(2, 30, 5)]).map(a => [a.title, a.ids]), [['Pulled hardest', [2]], ['Most damage', [2]]]);
  assert.deepEqual(G.awards([t(1, 10, 5, 1), t(2, 10, 1)]).map(a => a.ids), [[1, 2], [1], [1]]);
  assert.deepEqual(G.awards([t(1, 0, 0)]), []);
  assert.deepEqual(G.awards([]), []);
});
test('a seventh player watches until someone leaves for good', () => {
  const { m, people, until } = setup(6);
  until('play');
  for (const id of [7, 8]) { people.push({ id, name: 'late', color: id - 1, connected: true }); m.join(id, id - 1); }
  assert.equal(m.world.movers.length, 6);
  m.input(7, { seq: 1, dx: 1, dy: 0, g: 1 }); m.tick();
  m.leave(3); m.tick();
  assert.equal(m.world.movers.length, 6); // they may be back
  m.remove(3);
  assert.deepEqual(m.world.movers.map(q => q.id).sort(), [1, 2, 4, 5, 6, 7]);
  m.leave(8); m.remove(8); m.leave(1); m.remove(1);
  assert.equal(m.world.movers.length, 5);
});
test('someone who drops out lets go, is in nobody’s way, and comes back with their place', () => {
  const { m, people, until, run, mover } = setup(3);
  until('play');
  Object.assign(mover(2), { x: m.world.load.x - 1.8, y: m.world.load.y });
  m.input(2, { seq: 5, dx: 0, dy: 0, g: 1 }); m.tick();
  assert.ok(mover(2).hold);
  people[1].connected = false; m.leave(2);
  assert.equal(mover(2).hold, null);
  const x = mover(2).x;
  m.world.load.x = x; run(1); // dragged right over them
  assert.equal(mover(2).x, x);
  people[1].connected = true; m.join(2, 1);
  assert.equal(m.world.movers.length, 3);
  assert.ok(mover(2).flat && !mover(2).away);
  m.input(2, { seq: 1, dx: 0, dy: 1, g: 0 }); m.tick(); // a fresh screen counts from the start
  assert.deepEqual(m.viewFor(2), { ack: 1, g: 0 });
  for (let i = 2; i < 120; i++) { m.input(2, { seq: i, dx: 0, dy: 1, g: 0 }); m.tick(); }
  assert.equal(mover(2).flat, false);
});
test('the clock waits while everyone is gone, and one left behind can play on', () => {
  const { m, until, run } = setup(2);
  until('play');
  m.leave(1); run(1);
  const left = m.left;
  m.leave(2); run(5);
  assert.equal(m.left, left);
  m.join(2, 1); run(1);
  assert.ok(m.left < left);
  m.remove(1);
  assert.equal(m.world.movers.length, 1);
});
test('late joiners start clear of each other and the load', () => {
  const { m, people, until } = setup(2);
  until('play');
  for (let id = 3; id < 7; id++) { people.push({ id, name: 'l', color: id, connected: true }); m.join(id, id - 1); }
  const qs = m.world.movers;
  for (const a of qs) { assert.ok(P.nearest(P.outline(m.course, m.world.load), a.x, a.y).d >= P.MOVER); for (const b of qs) assert.ok(a === b || Math.hypot(a.x - b.x, a.y - b.y) > P.MOVER * 2 - 0.01); }
});
test('a room plays it through: one to six can start, then result and rematch', () => {
  const room = new Room('TST', [deadWeight]), ps: Player[] = [], add = () => ps.push(room.join('p', 't' + ps.length, () => {}) as Player);
  add(); room.pick(ps[0], 'dead-weight'); room.start(ps[0]); assert.equal(room.phase, 'match'); room.toSetup(ps[0]);
  add(); room.configure(ps[0], 'retries', 0); room.start(ps[0]); assert.equal(room.phase, 'match');
  const m = room.match as HaulMatch;
  for (let i = 0; i < 60 * 200 && room.phase === 'match'; i++) room.tick();
  assert.equal(room.phase, 'ended'); assert.match(m.result!, /fired/);
  room.start(ps[0]); assert.equal(room.phase, 'match'); assert.notEqual(room.match, m);
  room.toSetup(ps[0]);
  while (ps.length < 7) add();
  room.start(ps[0]); assert.equal(room.phase, 'setup'); // seven is too many
  room.leave(ps[6], true); room.tick(); room.start(ps[0]); assert.equal(room.phase, 'match');
  assert.equal((room.match as HaulMatch).world.movers.length, 6);
});
test('a browser that runs ahead on its own keys lands close to the server', () => {
  const { m, until } = setup(2);
  until('play');
  const DELAY = 4; // ticks each way, 130 ms there and back
  const c = m.course, up: [number, G.Input][] = [], down: [number, G.View, G.Own][] = [];
  Object.assign(m.world.movers[0], { x: m.world.load.x + 1.7, y: m.world.load.y });
  Object.assign(m.world.movers[1], { x: m.world.load.x - 0.3, y: m.world.load.y + 1.5 });
  let sim: P.World = P.copy(m.world), pending: G.Input[] = [], applied = 0, worst = 0, seq = 0, sum = 0, n = 0;
  const act = (i: G.Input) => { const me = sim.movers[0]; me.dx = i.dx; me.dy = i.dy; if (i.g !== applied) P.grab(c, sim, me); applied = i.g; P.step(c, sim, TICK); };
  for (let k = 0; k < 360; k++) {
    const i: G.Input = { seq: ++seq, dx: k > 10 ? 1 : 0, dy: k > 100 ? 1 : 0, g: k > 5 ? 1 : 0 };
    up.push([k + DELAY, i]); pending.push(i); act(i);
    while (up[0]?.[0] <= k) m.input(1, up.shift()![1]);
    m.input(2, { seq: k + 1, dx: k > 30 && k % 90 < 60 ? 1 : 0, dy: k > 60 ? 1 : 0, g: k > 5 ? 1 : 0 });
    m.tick();
    if (k % 2) down.push([k + DELAY, structuredClone(m.view()), m.viewFor(1)]);
    while (down[0]?.[0] <= k) {
      const [, v, own] = down.shift()!, was = sim.load;
      sim = P.copy(v.world); applied = own.g; pending = pending.filter(q => q.seq > own.ack);
      for (const q of pending) act(q);
      const e = Math.hypot(sim.load.x - was.x, sim.load.y - was.y);
      worst = Math.max(worst, e); sum += e; n++;
    }
  }
  assert.ok(m.world.load.x > 8, 'it moved');
  assert.ok(worst < 0.25 && sum / n < 0.03, `worst ${worst}, mean ${sum / n}`);
});
