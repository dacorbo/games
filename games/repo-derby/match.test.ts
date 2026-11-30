import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from './rules.ts';
import * as P from './physics.ts';
import * as T from './track.ts';
import { repoDerby } from './match.ts';
import { tracks } from './tracks/index.ts';
import { TICK, allowed } from '../../shared/protocol.ts';
import { Room } from '../../shared/server/room.ts';
import { isRobot } from '../../kit/robots.ts';
import { testMatch } from '../../kit/testing/match.ts';

function setup(n: number, change: Partial<G.Settings> = {}) {
  const t = testMatch(repoDerby, n, { track: 0, bots: 0, ...change }), { m } = t;
  const p = (id: number) => m.players.find(id)!;
  const go = () => { t.run(G.GRID + 0.1); assert.equal(m.phase.name, 'race'); };
  const give = (id: number) => { Object.assign(m.world.wreck, { by: id, grip: 0, rope: P.ROPE }); const b = p(id).truck; Object.assign(m.world.wreck, { x: b.x - Math.cos(b.a) * 6, y: b.y - Math.sin(b.a) * 6, vx: 0, vy: 0, s: b.s }); };
  return { ...t, go, p, give };
}

test('nobody moves until the countdown ends', () => {
  const { m, p, run, go, input } = setup(2), x = p(1).truck.x;
  input(1, { a: 'drive', seq: 1, dx: 0, dy: -1, f: false, j: false });
  run(2); assert.equal(p(1).truck.x, x);
  go();
});
test('everyone starts on the road, behind the line, apart, and facing the wreck', () => {
  for (let n = 1; n <= 8; n++) for (let track = 0; track < tracks.length; track++) {
    const { m } = setup(n, { track });
    m.players.list.forEach(({ truck: b }, i) => {
      assert.ok(Math.abs(b.off) < m.track.half - 1 && m.track.gap(b.s, 0) < -2);
      for (const o of m.players.list.slice(0, i)) assert.ok(Math.hypot(b.x - o.truck.x, b.y - o.truck.y) > 2.4);
    });
  }
});
test('robots fill the seats asked for, without sharing a color, name or id with anyone', () => {
  for (let n = 1; n <= 8; n++) for (const bots of G.SETTINGS.bots.options.map(o => o[0])) {
    const { m } = setup(n, { bots });
    assert.equal(m.players.list.length, Math.max(n, bots));
    for (const k of ['id', 'color'] as const) assert.equal(new Set(m.players.list.map(p => p[k])).size, m.players.list.length);
    assert.equal(new Set(m.players.robots.map(p => p.name)).size, m.players.robots.length);
    assert.equal(m.players.robots.length, m.players.list.filter(p => p.bot).length); assert.ok(m.players.robots.every(p => isRobot(p.id)));
  }
});
test('a robot gives up its seat, and its color, to a newcomer', () => {
  const { m, go, give, join, p } = setup(1, { bots: 4 });
  go();
  const bot = m.players.robots[0];
  give(bot.id); join(9, bot.color);
  assert.equal(m.players.list.length, 4); assert.ok(!m.players.list.includes(bot));
  assert.equal(m.world.wreck.by, 0, 'it leaves the wreck behind'); assert.ok(p(9).truck.on);
});
test('robots with nobody to make room for stay put', () => {
  const { m, go, join } = setup(3, { bots: 8 });
  go(); join(9, 7);
  assert.equal(m.players.list.length, 8); assert.equal(new Set(m.players.list.map(p => p.color)).size, 8);
});
test('first to haul enough laps wins', () => {
  const { m, go, give, p, run, input } = setup(2, { laps: 2 });
  go(); give(2);
  p(2).truck.laps = 1; p(2).truck.tow = m.track.length - 0.2; p(2).truck.vx = Math.cos(p(2).truck.a) * 20; p(2).truck.vy = Math.sin(p(2).truck.a) * 20;
  input(2, { a: 'drive', seq: 1, dx: 0, dy: -1, f: false, j: false });
  run(0.3);
  assert.equal(p(2).truck.laps, 2); assert.equal(m.phase.name, 'over'); assert.equal(m.result, null);
  run(G.OVER + 0.1); assert.equal(m.result, 'p2 gets the wreck!');
});
test('when time runs out, whoever is hauling may finish, until they lose it or take too long', () => {
  const start = () => { const s = setup(2, { time: 3 }); s.go(); s.give(1); s.run(2); s.give(1); s.m.phase.left = 0.01; s.run(0.1); return s; };
  const held = start(); assert.equal(held.m.phase.name, 'race'); assert.ok(held.m.last);
  held.run(G.LAST_HAUL + 0.1); assert.equal(held.m.phase.name, 'over');
  const lost = start(); lost.m.world.wreck.by = 0; lost.run(0.05); assert.equal(lost.m.phase.name, 'over');
  const robbed = start(); robbed.give(2); robbed.run(0.05); assert.equal(robbed.m.phase.name, 'over');
  const loose = setup(2); loose.go(); loose.m.phase.left = 0.01; loose.run(0.1); assert.equal(loose.m.phase.name, 'over', 'nobody was hauling');
});
test('standings go by laps, then progress kept, then everything hauled; only a dead heat is a tie', () => {
  const { m, p, go, run } = setup(3);
  go();
  Object.assign(p(1).truck, { laps: 1, tow: 100, hauled: 900 }); Object.assign(p(2).truck, { laps: 1, tow: 100, hauled: 950 }); Object.assign(p(3).truck, { laps: 0, tow: 400, hauled: 2000 });
  assert.deepEqual(m.standings().map(q => q.id), [2, 1, 3]);
  p(1).truck.hauled = 950; m.phase.left = 0.01; run(G.OVER + 0.2);
  assert.equal(m.result, 'p1 and p2 split the scrap!');
});
test('alone without robots, it is a time trial', () => {
  const { m, p, go, run } = setup(1);
  go(); m.world.t = 83; p(1).truck.laps = 2; run(G.OVER + 0.2);
  assert.equal(m.result, '2 laps in 1:23');
});
test('leaving drops the wreck, and coming back puts you behind it, unable to touch anyone for a moment', () => {
  const { m, p, go, give, leave, run, join, remove } = setup(3);
  go(); run(1); give(1); p(1).truck.tow = m.track.length * 0.6; leave(1);
  assert.equal(m.world.wreck.by, 0); assert.equal(p(1).truck.on, false); assert.equal(p(1).truck.tow, m.track.length * 0.5);
  join(1);
  assert.ok(p(1).truck.on && p(1).truck.ghost > 1); assert.ok(Math.abs(m.track.gap(m.world.wreck.s, p(1).truck.s) - 60) < 2);
  p(1).truck.laps = 1; leave(1); join(1); assert.equal(p(1).truck.laps, 1);
  leave(1); remove(1); assert.equal(m.players.list.length, 2); assert.equal(m.world.trucks.length, 2);
});
test('a wreck nobody goes for is moved somewhere fair', () => {
  const { m, run, go, p } = setup(2);
  go(); P.put(m.track, m.world.wreck, 300, 0); m.world.wreck.loose = 0;
  run(P.LOOSE + 0.5);
  assert.ok(Math.abs(m.track.gap(m.world.wreck.s, 300)) > 5);
  for (const q of [1, 2]) { const d = m.track.wrap(m.world.wreck.s - p(q).truck.s); assert.ok(d >= 44 && d < 110, `${d}`); }
  run(2); assert.ok(Math.abs(m.world.wreck.z - m.track.height(m.world.wreck.s)) < 0.1, 'it lands');
  // Someone bearing down on it stops that.
  P.put(m.track, m.world.wreck, 300, 0); P.putTruck(m.track, p(1).truck, 270, 0); m.world.wreck.loose = P.LOOSE - 0.1; run(0.5);
  assert.ok(Math.abs(m.track.gap(m.world.wreck.s, 300)) < 1);
});
test('garbage is ignored', () => {
  const { m, go, run, p, input } = setup(2);
  go();
  for (const d of [null, 5, 'x', [], {}, { a: 'drive' }, { a: 'drive', seq: 'x' }, { a: 'drive', seq: 1e300 }, { a: 'drive', seq: 1, dx: NaN, dy: {}, f: 1, j: 'y' }, { a: 'drive', seq: 2, dx: 1e9, dy: -Infinity }, { a: '__proto__' }]) { input(1, d); input(77, d); }
  run(1);
  assert.ok([p(1).truck.x, p(1).truck.y, p(1).truck.a].every(Number.isFinite)); assert.ok(P.speed(p(1).truck) < 1);
});
test('views are small, and events go out once', () => {
  const { m, go, run, view } = setup(1, { bots: 8 });
  go(); run(20);
  const v = view(); assert.ok(JSON.stringify({ ...v, events: [] }).length < 6500, `${JSON.stringify(v).length}`);
  assert.deepEqual(view().events, []);
});
test('every setting plays through to a result', () => {
  for (const [key, s] of Object.entries(G.SETTINGS)) for (const [v] of s.options) {
    const { m, run } = setup(1, { bots: 3, [key]: v });
    assert.ok(allowed(G.SETTINGS, key, v));
    run(G.GRID + 8); m.phase.left = Math.min(m.phase.left, 0.01); run(G.LAST_HAUL + G.OVER + 1);
    assert.ok(m.result, `${key} ${v}`);
  }
});
test('robots haul laps on every track', () => {
  for (let track = 0; track < tracks.length; track++) {
    const { m, run, remove } = setup(1, { track, bots: 4, laps: 5, time: 8 });
    remove(1);
    run(G.GRID + 400);
    const hauled = m.players.list.reduce((n, p) => n + p.truck.hauled, 0);
    assert.ok(hauled > m.track.length * 4, `${tracks[track].name}: ${hauled / m.track.length} laps`);
    assert.ok(m.players.list.reduce((n, p) => n + p.steals, 0) > 5);
  }
});
test('a room can play it', () => {
  const room = new Room('ABC', [repoDerby]), got: any[] = [], p = room.join('Ann', 't', s => got.push(JSON.parse(s)));
  assert.ok(typeof p !== 'string');
  room.pick(p, 'repo-derby'); room.start(p);
  for (let i = 0; i < 60; i++) room.tick();
  const view = got.findLast(m => m.t === 'view');
  assert.equal(view.view.phase, 'grid'); assert.equal(view.own.ack, 0); assert.equal(view.view.trucks.length, 4); assert.ok(TICK > 0);
});
