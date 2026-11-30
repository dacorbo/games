import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from './rules.ts';
import * as P from './physics.ts';
import { drive } from './bot.ts';
import { handMeDowns, stock, type HandMeDownsMatch } from './match.ts';
import { RIDES } from './rides.ts';
import { isRobot } from '../../kit/robots.ts';
import { testMatch } from '../../kit/testing/match.ts';

function setup(n: number, change: Partial<G.Settings> = {}, seed = 1) {
  const t = testMatch(handMeDowns, n, { track: 0, fill: 0, ...change }, { seed }), { m } = t;
  const until = (phase: G.Phase, s = 200) => assert.ok(t.until(m => m.phase.is(phase), s), phase);
  const r = (id: number) => m.racers.find(id)!, car = (id: number) => m.cars.find(c => c.id === id)!;
  /** One lap, coming in in this order. */
  const lap = (...ids: number[]) => { until('race'); for (const id of ids) { Object.assign(car(id), { prog: m.track.length + 1 }); t.tick(); } };
  const pick = (id: number, slot: number) => t.input(id, { a: 'pick', lap: m.lap, slot });
  return { ...t, until, r, car, lap, pick };
}

test('points: one for each driver beaten, and nothing for last', () => {
  for (let n = 2; n <= 8; n++) {
    const all = Array.from({ length: n }, (_, i) => G.points(i + 1, n));
    assert.equal(all[0], n); assert.equal(all[n - 1], 0); assert.deepEqual(all, [...all].sort((a, b) => b - a));
    // Being first one lap and last the next never beats being average at both.
    if (n > 2) assert.ok((all[0] + all[n - 1]) / 2 < all.reduce((a, b) => a + b) / n);
  }
});
test('the garage holds a different ride for everyone, from something good to something dreadful', () => {
  for (let n = 2; n <= 8; n++) for (let i = 0; i < 20; i++) { const g = stock(n); assert.equal(new Set(g).size, n); assert.ok(g.some(r => r < 2) && g.some(r => r >= RIDES.length - 2)); }
});
test('last place picks first, the winner gets what is left, and damage stays with the ride', () => {
  const { m, input, until, r, car, lap, pick } = setup(3, { mend: 15 });
  until('race');
  const [one, two, three] = [r(1).slot, r(2).slot, r(3).slot];
  car(1).cond = 40; car(3).cond = 95;
  lap(1, 2, 3); until('card');
  assert.deepEqual([r(1).score, r(2).score, r(3).score], [3, 2, 0]);
  until('pick');
  assert.deepEqual(m.turns, [3, 2, 1]);
  assert.equal(m.garage[one].cond, 55); assert.equal(m.garage[three].cond, 100); assert.ok(m.garage.every(g => !g.by));
  pick(2, two); assert.deepEqual(m.turns, [3, 2, 1], 'not their turn');
  pick(3, 99); pick(3, -1); input(3, { a: 'pick', lap: 7, slot: two }); assert.equal(m.turns[0], 3);
  pick(3, two); pick(2, two); assert.deepEqual(m.turns, [2, 1], 'already taken');
  pick(2, three); assert.deepEqual(m.turns, [1]);
  until('grid');
  assert.deepEqual([r(1).slot, r(2).slot, r(3).slot], [one, three, two]);
  assert.equal(car(1).cond, 55); assert.equal(m.lap, 2);
  assert.ok(car(3).prog > car(2).prog && car(2).prog > car(1).prog, 'last place starts at the front');
});
test('someone who dithers gets what they were looking at', () => {
  const { m, input, until, run, r, lap } = setup(2, { pick: 5 });
  lap(1, 2); until('pick');
  const free = m.look === 0 ? 1 : 0;
  input(2, { a: 'look', lap: m.lap, slot: free }); assert.equal(m.look, free);
  input(1, { a: 'look', lap: m.lap, slot: 1 - free }); assert.equal(m.look, free);
  run(5.1); assert.equal(r(2).slot, free);
});
test('parking earns neither points nor first pick', () => {
  const { m, until, r, car, lap } = setup(4);
  until('race'); car(4).prog = -5; car(3).prog = m.track.length * 0.9;
  lap(1, 2); m.phase.left = 0.01; until('card');
  assert.deepEqual([r(1).gain, r(2).gain, r(3).gain, r(4).gain], [4, 3, 2, 0]);
  until('pick'); assert.deepEqual(m.turns, [3, 2, 1, 4]);
});
test('finishing starts a hurry, and a lap never waits long for robots alone', () => {
  const { m, run, lap } = setup(2);
  lap(1); run(0.1); assert.ok(m.rush && m.phase.left <= G.RUSH && m.phase.is('race'));
  run(G.RUSH); assert.equal(m.phase.name, 'card');
  const solo = setup(1); solo.until('race'); solo.lap(1); solo.run(4.2); assert.equal(solo.m.phase.name, 'card');
});
test('a match is so many laps and the most points wins; ties share', () => {
  const { m, until, run, lap } = setup(3, { laps: 3 });
  lap(1, 2, 3); lap(2, 1, 3); lap(3, 1, 2); until('over');
  assert.deepEqual(m.standings().map(r => r.score), [7, 5, 3]);
  run(G.OVER + 0.1); assert.equal(m.result, 'p1 gets to keep the keys!');
  const t = setup(2, { laps: 3 }); t.lap(1, 2); t.lap(2, 1); t.lap(1, 2); t.until('over'); t.run(7); assert.equal(t.m.result, 'p1 gets to keep the keys!');
  const d = setup(3, { laps: 3 }); d.lap(1, 2, 3); d.lap(2, 1, 3); d.lap(3, 2, 1); d.until('over'); d.r(1).score = d.r(2).score; d.run(7); assert.equal(d.m.result, 'p1 and p2 share the keys!');
});
test('robots fill the road, and alone there are always some', () => {
  assert.equal(setup(1).m.racers.list.length, G.ALONE); assert.equal(setup(2).m.racers.list.length, 2); assert.equal(setup(3, { fill: 6 }).m.racers.list.length, 6); assert.equal(setup(8, { fill: 4 }).m.racers.list.length, 8);
  const m = setup(2, { fill: 8 }).m; assert.equal(new Set(m.racers.list.map(r => r.color)).size, 8); assert.equal(new Set(m.racers.list.map(r => r.name)).size, 8); assert.equal(new Set(m.racers.list.map(r => r.slot)).size, 8);
});
test('a newcomer takes over a robot at the next garage, or brings another ride', () => {
  const a = setup(2, { fill: 4 });
  a.until('race'); a.join(5); assert.ok(!a.r(5));
  a.m.racers.robots[0].score = 4; a.lap(1, 2, ...a.m.racers.robots.map(r => r.id)); a.until('pick');
  assert.equal(a.m.racers.list.length, 4); assert.ok(a.r(5) && !isRobot(a.r(5).id)); assert.ok(a.m.turns.includes(5));
  assert.equal(new Set(a.m.racers.list.map(r => r.color)).size, 4);
  a.until('race'); assert.ok(a.car(5));
  const b = setup(2); b.until('race'); b.join(3); b.lap(1, 2); b.until('grid');
  assert.equal(b.m.garage.length, 3); assert.ok(b.car(3)); assert.equal(b.r(3).score, 0);
});
test('a robot drives for anyone who drops out, they come straight back, and the match survives anyone leaving at any time', () => {
  const a = setup(2); a.until('race'); a.leave(2); a.run(3); assert.ok(a.car(2).prog > 10); a.join(2); a.input(2, { a: 'run', seq: 1, x: 0, y: -1, d: false }); a.run(0.1); assert.equal(a.r(2).control.y, -1);
  for (const phase of ['grid', 'race', 'card', 'pick'] as const) for (const id of [1, 2, 3]) {
    const s = setup(3, { laps: 3 });
    if (phase !== 'grid') { s.until('race'); if (phase !== 'race') { s.lap(1, 2, 3); s.until(phase); } }
    s.remove(id);
    const rest = [1, 2, 3].filter(i => i !== id);
    if (phase === 'card' || phase === 'pick') { s.until('grid'); assert.equal(s.m.garage.length, phase === 'card' ? 2 : 3); }
    s.lap(...rest); s.until('card'); s.until('race'); assert.equal(s.m.cars.length, 2);
  }
});
test('the tour visits a new track each lap', () => {
  const { m, lap, until } = setup(2, { track: G.TOUR, laps: 5 }), seen = new Set<number>();
  for (let i = 0; i < 4; i++) { seen.add(m.index); lap(1, 2); until('grid'); }
  assert.equal(seen.size, 4);
});
test('nonsense from a browser changes nothing', () => {
  const { m, input, until, run, car } = setup(2);
  until('race');
  for (const bad of [null, 1, 'x', [], {}, { a: 'run' }, { a: 'run', seq: 1, x: NaN, y: 9, d: 'yes' }, { a: 'run', seq: 2, x: 1e9, y: {}, d: 1 }, { a: 'pick', lap: 1, slot: '__proto__' }, { a: 'look', slot: {} }]) input(1, bad);
  input(77, { a: 'honk' }); run(0.5);
  assert.ok(Number.isFinite(car(1).x) && Number.isFinite(car(1).h));
  input(1, { a: 'honk' }); input(1, { a: 'honk' }); assert.equal(m.view().events.filter(e => e.e === 'honk').length, 1);
  assert.doesNotThrow(() => JSON.stringify(m.view()));
});

/** Plays whole matches against three even robots. `plan` may overrule how player 1 drives. Returns their average score, and everyone else's. */
function season(plan: (m: HandMeDownsMatch, c: P.Car, k: P.Control) => P.Control, games = 3) {
  let mine = 0, rest = 0;
  for (let g = 0; g < games; g++) {
    const { m, input, tick } = setup(1, { fill: 4, laps: 5, track: g % 4 }, g + 11);
    for (const r of m.racers.list) r.skill = 0.74;
    for (let seq = 1; !m.phase.is('over') && seq < 60 * 900; seq++) {
      const c = m.cars.find(q => q.id === 1)!;
      if (m.phase.is('race')) input(1, { a: 'run', seq, ...(c.life === 'run' ? plan(m, c, drive(m.track, c, m.cars, m.t, 0.74)) : P.IDLE) });
      else if (m.phase.is('pick') && m.turns[0] === 1) input(1, { a: 'pick', lap: m.lap, slot: m.look });
      tick();
    }
    for (const r of m.racers.list) if (r.id === 1) mine += r.score; else rest += r.score / 3;
  }
  return [mine / games, rest / games];
}
test('coming last on purpose, every lap or every other, and wrecking every ride all lose to just racing', { timeout: 300_000 }, () => {
  const left = (m: HandMeDownsMatch, c: P.Car) => m.track.length - c.prog, others = (m: HandMeDownsMatch) => m.racers.list.some(r => r.id !== 1 && r.finished === null);
  const wait = (m: HandMeDownsMatch, c: P.Car, k: P.Control) => (left(m, c) < 80 && others(m) ? { ...k, y: P.speed(c) > 2 ? -1 : 0 } : k);
  const [race] = season((_, __, k) => k);
  const [last] = season((m, c, k) => (m.lap < 5 ? wait(m, c, k) : k));
  const [turns] = season((m, c, k) => (m.lap % 2 && m.lap < 5 ? wait(m, c, k) : k));
  const [wreck] = season((m, c, k) => (m.lap < 5 && left(m, c) < 320 && c.cond > 10 ? { x: Math.floor(m.t) % 2 ? 1 : -1, y: 1, d: false } : k));
  for (const [name, s] of [['last', last], ['every other', turns], ['wrecking', wreck]] as const) assert.ok(s < race * 0.9, `${name} scored ${s} against ${race}`);
});
test('a newcomer never shares a color with the last driver, who left for good', () => {
  const { m, people, until, join, lap, remove } = setup(1, { laps: 3 });
  for (const b of m.racers.robots) m.racers.drop(b);
  until('race'); join(2, 1); remove(1); // their seat stays, and the room gives their color away
  join(3, 0); lap(1); until('pick'); until('grid');
  assert.deepEqual(people.map(p => p.id), [2, 3]);
  assert.equal(m.racers.find(3)!.color, 0);
  const worn = m.view().racers.map(r => r.color);
  assert.equal(new Set(worn).size, worn.length, worn.join());
});
