import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from './rules.ts';
import * as P from './physics.ts';
import * as T from './track.ts';
import { DerbyMatch, repoDerby } from './match.ts';
import { tracks } from './tracks/index.ts';
import { COLORS, TICK, allowed, type Person } from '../../shared/protocol.ts';
import { Music } from '../../shared/server/music.ts';
import { Room } from '../../shared/server/room.ts';

function setup(n: number, change: Partial<G.Settings> = {}) {
  const people: Person[] = COLORS.slice(0, n).map((_, i) => ({ id: i + 1, name: 'p' + i, color: i, connected: true }));
  const m = new DerbyMatch({ players: () => people, settings: { ...G.defaults(), track: 0, bots: 0, ...change }, music: new Music() });
  const run = (s: number) => { for (let i = 0; i < Math.round(s * 60); i++) m.tick(); };
  const p = (id: number) => m.players.find(q => q.id === id)!;
  const go = () => { run(G.GRID + 0.1); assert.equal(m.phase, 'race'); };
  const give = (id: number) => { Object.assign(m.world.wreck, { by: id, grip: 0, rope: P.ROPE }); const b = p(id).truck; Object.assign(m.world.wreck, { x: b.x - Math.cos(b.a) * 6, y: b.y - Math.sin(b.a) * 6, vx: 0, vy: 0, s: b.s }); };
  const leave = (id: number) => { people.find(q => q.id === id)!.connected = false; m.leave(id); };
  const back = (id: number) => { const q = people.find(q => q.id === id)!; q.connected = true; m.join(id, q.color); };
  const arrive = (id: number, color: number) => { people.push({ id, name: 'p' + id, color, connected: true }); m.join(id, color); };
  return { m, people, run, go, p, give, leave, back, arrive };
}

test('nobody moves until the countdown ends', () => {
  const { m, p, run, go } = setup(2), x = p(1).truck.x;
  m.input(1, { a: 'drive', seq: 1, dx: 0, dy: -1, f: false, j: false });
  run(2); assert.equal(p(1).truck.x, x);
  go();
});
test('everyone starts on the road, behind the line, apart, and facing the wreck', () => {
  for (let n = 1; n <= 8; n++) for (let track = 0; track < tracks.length; track++) {
    const { m } = setup(n, { track });
    m.players.forEach(({ truck: b }, i) => {
      assert.ok(Math.abs(b.off) < m.track.half - 1 && T.gap(m.track, 0, b.s) < -2);
      for (const o of m.players.slice(0, i)) assert.ok(Math.hypot(b.x - o.truck.x, b.y - o.truck.y) > 2.4);
    });
  }
});
test('robots fill the seats asked for, without sharing a color, name or id with anyone', () => {
  for (let n = 1; n <= 8; n++) for (const bots of G.SETTINGS.bots.options.map(o => o[0])) {
    const { m } = setup(n, { bots });
    assert.equal(m.players.length, Math.max(n, bots));
    for (const k of ['id', 'color'] as const) assert.equal(new Set(m.players.map(p => p[k])).size, m.players.length);
    assert.equal(new Set(m.players.filter(p => p.bot).map(p => p.name)).size, m.players.filter(p => p.bot).length);
  }
});
test('a robot gives up its seat, and its color, to a newcomer', () => {
  const { m, go, arrive, give } = setup(1, { bots: 4 });
  go();
  const bot = m.players.find(p => p.bot)!;
  give(bot.id); arrive(9, bot.color);
  assert.equal(m.players.length, 4); assert.ok(!m.players.includes(bot));
  assert.equal(m.world.wreck.by, 0, 'it leaves the wreck behind'); assert.ok(m.players.find(p => p.id === 9)!.truck.on);
});
test('robots with nobody to make room for stay put', () => {
  const { m, go, arrive } = setup(3, { bots: 8 });
  go(); arrive(9, 7);
  assert.equal(m.players.length, 8); assert.equal(new Set(m.players.map(p => p.color)).size, 8);
});
test('first to haul enough laps wins', () => {
  const { m, go, give, p, run } = setup(2, { laps: 2 });
  go(); give(2);
  p(2).truck.laps = 1; p(2).truck.tow = m.track.length - 0.2; p(2).truck.vx = Math.cos(p(2).truck.a) * 20; p(2).truck.vy = Math.sin(p(2).truck.a) * 20;
  m.input(2, { a: 'drive', seq: 1, dx: 0, dy: -1, f: false, j: false });
  run(0.3);
  assert.equal(p(2).truck.laps, 2); assert.equal(m.phase, 'over'); assert.equal(m.result, null);
  run(G.OVER + 0.1); assert.equal(m.result, 'p1 gets the wreck!');
});
test('when time runs out, whoever is hauling may finish, until they lose it or take too long', () => {
  const start = () => { const s = setup(2, { time: 3 }); s.go(); s.give(1); s.run(2); s.give(1); s.m.left = 0.01; s.run(0.1); return s; };
  const held = start(); assert.equal(held.m.phase, 'race'); assert.ok(held.m.last);
  held.run(G.LAST_HAUL + 0.1); assert.equal(held.m.phase, 'over');
  const lost = start(); lost.m.world.wreck.by = 0; lost.run(0.05); assert.equal(lost.m.phase, 'over');
  const robbed = start(); robbed.give(2); robbed.run(0.05); assert.equal(robbed.m.phase, 'over');
  const loose = setup(2); loose.go(); loose.m.left = 0.01; loose.run(0.1); assert.equal(loose.m.phase, 'over', 'nobody was hauling');
});
test('standings go by laps, then progress kept, then everything hauled; only a dead heat is a tie', () => {
  const { m, p, go, run } = setup(3);
  go();
  Object.assign(p(1).truck, { laps: 1, tow: 100, hauled: 900 }); Object.assign(p(2).truck, { laps: 1, tow: 100, hauled: 950 }); Object.assign(p(3).truck, { laps: 0, tow: 400, hauled: 2000 });
  assert.deepEqual(m.standings().map(q => q.id), [2, 1, 3]);
  p(1).truck.hauled = 950; m.left = 0.01; run(G.OVER + 0.2);
  assert.equal(m.result, 'p0 and p1 split the scrap!');
});
test('alone without robots, it is a time trial', () => {
  const { m, p, go, run } = setup(1);
  go(); m.world.t = 83; p(1).truck.laps = 2; run(G.OVER + 0.2);
  assert.equal(m.result, '2 laps in 1:23');
});
test('leaving drops the wreck, and coming back puts you behind it, unable to touch anyone for a moment', () => {
  const { m, p, go, give, leave, back, run } = setup(3);
  go(); run(1); give(1); p(1).truck.tow = m.track.length * 0.6; leave(1);
  assert.equal(m.world.wreck.by, 0); assert.equal(p(1).truck.on, false); assert.equal(p(1).truck.tow, m.track.length * 0.5);
  back(1);
  assert.ok(p(1).truck.on && p(1).truck.ghost > 1); assert.ok(Math.abs(T.gap(m.track, p(1).truck.s, m.world.wreck.s) - 60) < 2);
  p(1).truck.laps = 1; leave(1); back(1); assert.equal(p(1).truck.laps, 1);
  leave(1); m.remove(1); assert.equal(m.players.length, 2); assert.equal(m.world.trucks.length, 2);
});
test('a wreck nobody goes for is moved somewhere fair', () => {
  const { m, run, go, p } = setup(2);
  go(); P.put(m.track, m.world.wreck, 300, 0); m.world.wreck.loose = 0;
  run(P.LOOSE + 0.5);
  assert.ok(Math.abs(T.gap(m.track, 300, m.world.wreck.s)) > 5);
  for (const q of [1, 2]) { const d = T.wrap(m.track, m.world.wreck.s - p(q).truck.s); assert.ok(d >= 44 && d < 110, `${d}`); }
  run(2); assert.ok(Math.abs(m.world.wreck.z - T.height(m.track, m.world.wreck.s)) < 0.1, 'it lands');
  // Someone bearing down on it stops that.
  P.put(m.track, m.world.wreck, 300, 0); P.putTruck(m.track, p(1).truck, 270, 0); m.world.wreck.loose = P.LOOSE - 0.1; run(0.5);
  assert.ok(Math.abs(T.gap(m.track, 300, m.world.wreck.s)) < 1);
});
test('garbage is ignored', () => {
  const { m, go, run, p } = setup(2);
  go();
  for (const d of [null, 5, 'x', [], {}, { a: 'drive' }, { a: 'drive', seq: 'x' }, { a: 'drive', seq: 1e300 }, { a: 'drive', seq: 1, dx: NaN, dy: {}, f: 1, j: 'y' }, { a: 'drive', seq: 2, dx: 1e9, dy: -Infinity }, { a: '__proto__' }]) { m.input(1, d); m.input(77, d); }
  run(1);
  assert.ok([p(1).truck.x, p(1).truck.y, p(1).truck.a].every(Number.isFinite)); assert.ok(P.speed(p(1).truck) < 1);
});
test('views are small, and events go out once', () => {
  const { m, go, run } = setup(1, { bots: 8 });
  go(); run(20);
  const v = m.view(); assert.ok(JSON.stringify({ ...v, events: [] }).length < 6500, `${JSON.stringify(v).length}`);
  assert.deepEqual(m.view().events, []);
});
test('every setting plays through to a result', () => {
  for (const [key, s] of Object.entries(G.SETTINGS)) for (const [v] of s.options) {
    const { m, run } = setup(1, { bots: 3, [key]: v });
    assert.ok(allowed(G.SETTINGS, key, v));
    run(G.GRID + 8); m.left = Math.min(m.left, 0.01); run(G.LAST_HAUL + G.OVER + 1);
    assert.ok(m.result, `${key} ${v}`);
  }
});
test('robots haul laps on every track', () => {
  for (let track = 0; track < tracks.length; track++) {
    const { m, people, run } = setup(1, { track, bots: 4, laps: 5, time: 8 });
    people[0].connected = false; m.leave(1); m.remove(1);
    run(G.GRID + 400);
    const hauled = m.players.reduce((n, p) => n + p.truck.hauled, 0);
    assert.ok(hauled > m.track.length * 4, `${tracks[track].name}: ${hauled / m.track.length} laps`);
    assert.ok(m.players.reduce((n, p) => n + p.steals, 0) > 5);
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
