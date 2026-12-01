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
import { Predictor } from './predict.ts';
import { SPECTATOR } from '../../shared/protocol.ts';
import { testMatch } from '../../kit/testing/match.ts';
import type { World } from './world.ts';

mock.method(performance, 'now', () => 0);
const seeded = (s: number) => () => (s = s * 16807 % 2147483647) / 2147483647;
const yard = () => { const k = new Kit({ name: 't', w: 100, d: 56 }); k.zone(0, 0, 20, 6, 6); k.base(0, -40, 0, 'e'); k.base(1, 40, 0, 'w'); k.stand(0, -10, -15); k.stand(1, 10, 15); k.pad(0, 0); return k.done(); };
function setup(n = 2, change: Partial<G.Settings> = {}, w: World = yard(), seed = 5) {
  const t = testMatch({ ...paintball, start: ctx => new PaintballMatch({ ...ctx, settings: ctx.settings as G.Settings }, w, seeded(seed)) }, n, { map: 0, mode: G.TEAM_BATTLE, robots: 0, ...change }), { m } = t;
  while (m.phase.is('ready')) t.tick();
  const seq = new Map<number, number>();
  const go = (ks: Record<number, Partial<K.Control>> = {}, ticks = 1) => { for (let i = 0; i < ticks; i++) {
    for (const p of m.players) if (!p.away && p.id > 0) { const s = (seq.get(p.id) ?? 0) + 1; seq.set(p.id, s); m.input(p.id, { a: 'run', k: [K.pack(s, K.tidy({ ...K.IDLE, yaw: p.yaw, b: K.holding(p.marker.gun), ...ks[p.id] }))] }); }
    t.tick();
  } };
  const put = (id: number, x: number, z: number, y = 0) => { const p = m.find(id)!; p.body = P.newBody(x, y, z, p.team); p.body.ground = true; p.trail = []; p.shield = 0; return p; };
  const side = (s: number, i = 0) => m.players.filter(p => p.team === s)[i];
  const c = m.copter!;
  const land = () => { c.left = 1; go(); assert.equal(c.state, 'ready'); };
  /** Puts someone in it and, if `y` is given, up there. */
  const fly = (p: { id: number }, y?: number) => { if (c.state === 'coming') land(); put(p.id, c.body.x + 2, c.body.z); go({ [p.id]: { b: K.ACT } }, G.COPTER_BOARD); go(); const q = m.find(p.id)!; assert.ok(q.body.fly); if (y) { q.body.y = y; q.body.ground = false; } return q; };
  const did = () => m.view().events.flatMap(e => e.e === 'copter' ? [e.did] : []);
  return { ...t, m, c, go, put, side, land, fly, did, red: side(0), blue: side(1), seq };
}
const shoot = (from: P.Body, x: number, y: number, z: number): Partial<K.Control> => { const d = Math.hypot(x - from.x, z - from.z), f = Math.hypot(d, y - P.eyeOf(from)) / G.BALL_SPEED; return { b: K.FIRE, yaw: Math.atan2(from.x - x, from.z - z), pitch: Math.atan2(y - P.eyeOf(from) + G.BALL_GRAVITY * f * f / 2, d) }; };

test('it lands after thirty seconds, on teams, if the host has it and the map has a pad', () => {
  const { c, go, did, m } = setup();
  assert.equal(c.state, 'coming');
  go({}, G.COPTER_FIRST - 3); assert.equal(c.state, 'coming');
  go({}, 3); assert.equal(c.state, 'ready'); assert.ok(did().includes('land'));
  assert.deepEqual(m.view().copter, { state: 'ready', p: [0, 0, 0], yaw: 0, hull: G.HULL, fuel: 1 });
  for (const s of [{ mode: G.FREE_FOR_ALL }, { mode: G.KING_HILL }, { copter: 0 }]) { const q = setup(2, s); assert.equal(q.m.copter, null); assert.equal(q.m.view().copter, undefined); }
  const k = new Kit({ name: 't', w: 64, d: 56 }); k.zone(0, 0, 20, 6, 6); k.base(0, -20, 0, 'e'); k.base(1, 20, 0, 'w');
  assert.equal(setup(2, {}, k.done()).m.copter, null);
});

test('holding the button beside it for long enough gets in, once, and ends a shield', () => {
  const { c, go, put, land, red, blue, m } = setup();
  put(red.id, 2, 0); go({ [red.id]: { b: K.ACT } }, 120); assert.ok(!red.body.fly, 'it isn’t there yet');
  land();
  put(red.id, 6, 0); go({ [red.id]: { b: K.ACT } }, 120); assert.ok(!red.body.fly, 'too far');
  put(red.id, 2, 0); red.shield = 500;
  go({ [red.id]: { b: K.ACT } }, G.COPTER_BOARD - 10);
  assert.equal(red.shield, 0); assert.ok(m.viewFor(red.id).board! > 0.8 && !red.body.fly);
  go(); assert.equal(m.viewFor(red.id).board, undefined, 'let go');
  put(blue.id, -2, 0);
  go({ [red.id]: { b: K.ACT }, [blue.id]: { b: K.ACT } }, G.COPTER_BOARD + 200);
  assert.equal([red, blue].filter(p => p.body.fly).length, 1);
  assert.equal(c.state, 'flown', 'still held, it doesn’t get out again');
  assert.equal(c.by, [red, blue].find(p => p.body.fly)!.id);
  assert.equal(m.viewFor(SPECTATOR).me, undefined);
});

test('you keep the gun you came with, and nothing else', () => {
  for (const gun of [G.STANDARD, G.SNIPER] as const) {
    const { m, go, put, land, red, blue } = setup();
    land(); put(red.id, 2, 0); put(blue.id, 40, 20); red.marker = P.newMarker(gun); red.marker.ammo = 3; red.grenades = red.sentries = 1;
    go({ [red.id]: { b: K.ACT | K.holding(gun) } }, G.COPTER_BOARD); go();
    assert.deepEqual([red.body.fly, red.marker.gun, red.marker.ammo], [true, gun, 3]);
    go({ [red.id]: { b: K.holding(1 - gun as G.Gun) } }); assert.equal(red.marker.gun, gun);
    assert.equal(m.viewFor(red.id).pick, undefined);
    for (const i of [G.GRENADE, G.SENTRY] as const) go({ [red.id]: { b: K.USE | K.holding(i) } }, 3);
    assert.deepEqual([red.grenades, red.sentries, m.nades.length, m.sentries.length], [1, 1, 0, 0]);
    const was = red.marker.ammo; go({ [red.id]: { b: K.FIRE | K.holding(gun) } }); assert.equal(red.marker.ammo, was - 1);
    assert.equal(m.view().events.find(e => e.e === 'shot')?.gun, gun);
  }
});

test('it goes where it is steered, no higher than it may, and through nothing', () => {
  const { go, fly, red } = setup(), b = () => red.body;
  fly(red);
  go({ [red.id]: { b: K.JUMP } }, 600);
  assert.ok(b().y >= G.CEILING && b().y < G.CEILING + 0.5, String(b().y));
  go({ [red.id]: { fwd: 1, yaw: 0 } }, 60); assert.ok(Math.abs(Math.hypot(b().vx, b().vz) - G.FLY) < 0.01);
  go({ [red.id]: { fwd: 1, yaw: 0 } }, 600); assert.ok(b().z > -28 && b().z < -26);
  go({ [red.id]: { b: K.CROUCH } }, 400); assert.ok(b().y < 0.1 && b().ground);
  const k = new Kit({ name: 't', w: 64, d: 56 }); k.zone(0, 0, 20, 6, 6); k.box(6, 10, 1, '#fff', 0, 0, -8);
  const w = k.done(), q: P.Body = { ...P.newBody(0, 5, 0, 0), fly: true, fuel: 2000 };
  for (let i = 0; i < 300; i++) P.step(w, q, { ...K.IDLE, fwd: 1 });
  assert.ok(q.z > -7.5 + G.COPTER_HALF - 0.01 && q.z < -6, String(q.z));
});

test('fuel burns off the pad and fills on it, and out of it you come down and out', () => {
  const { c, go, fly, red, did } = setup();
  fly(red, 10); did();
  const was = red.body.fuel; go({}, 60); assert.equal(red.body.fuel, was - 60);
  red.body.fuel = 30; go({}, 31); assert.equal(red.body.fuel, 0); assert.ok(did().includes('dry'));
  red.body.x = 8; go({ [red.id]: { b: K.JUMP } }, 240);
  assert.ok(!red.body.fly && red.alive && c.state === 'down' && !c.free, c.state);
  go({}, G.COPTER_DOWN + 1); assert.equal(c.state, 'coming');
  go({}, G.COPTER_AGAIN + 1); assert.deepEqual([c.state, c.body.x, c.body.fuel], ['ready', 0, G.FUEL]);
  fly(red); red.body.fuel = 100; go({}, 10); assert.equal(red.body.fuel, 150);
});

test('splatting whoever flies it drops it, and the other side can take it where it lands', () => {
  const { c, go, put, fly, red, blue, did, m } = setup();
  fly(red, 4); red.body.x = 8; go({}, 10);
  put(blue.id, 20, 0, 0); did();
  const b = blue.body; go({ [blue.id]: shoot(b, 8, red.body.y + 1.4, 0) }); go({}, 40);
  assert.ok(!red.alive && blue.splats === 1 && blue.streak === 1, `${red.alive}`);
  assert.deepEqual([c.state === 'falling' || c.state === 'down', c.by], [true, 0]);
  go({}, 120); assert.equal(c.state, 'down'); assert.ok(c.body.ground && c.free && Math.abs(c.body.x - 8) < 1.5);
  put(blue.id, c.body.x, c.body.z + 2); go({ [blue.id]: { b: K.ACT } }, G.COPTER_BOARD); assert.ok(blue.body.fly);
  assert.ok(did().includes('take') && m.view().copter!.by === blue.id);
});

test('from below paint hits the hull, and enough of it brings it down', () => {
  const { c, go, put, fly, red, blue, did } = setup();
  fly(red, 12); put(blue.id, 1.5, 0); go({}, 10);
  let n = 0;
  while (c.hull > 0 && n++ < 400) { Object.assign(red.body, { x: 0, y: 12, z: 0, vx: 0, vy: 0, vz: 0 }); go({ [blue.id]: { ...shoot(blue.body, 0, 12, 0), pitch: 1.43 } }); if (!blue.marker.ammo) { blue.marker = P.newMarker(); } }
  assert.equal(c.hull, 0); assert.ok(red.alive); assert.equal(red.body.fuel, P.BROKEN); assert.ok(did().includes('broken'));
  red.body.x = 0; go({ [red.id]: { b: K.JUMP } }, 260);
  assert.ok(red.alive && !red.body.fly && c.state === 'down' && !c.free);
});

test('the more it is hit, the worse it flies', () => {
  const fall: number[] = [], lost: number[] = [], spread: number[] = [];
  for (const hits of [0, 3, 6, 7]) {
    const { c, go, fly, red } = setup();
    fly(red, 8); if (hits) c.hurt(hits, red);
    assert.equal(red.body.harm, hits / (G.HULL - G.HULL_WILD));
    let off = 0, up = 0;
    go({ [red.id]: { fwd: 1, yaw: 0 } }, 30); fall.push(Math.hypot(red.body.vx, red.body.vz));
    red.body.x = red.body.z = 0; red.body.y = 8; red.body.vx = red.body.vz = 0;
    for (let i = 0; i < 180; i++) { go({ [red.id]: {} }); off = Math.max(off, Math.hypot(red.body.x, red.body.z)); up = Math.max(up, Math.abs(red.body.y - 8)); }
    lost.push(off + up); spread.push(P.looseOf(red.body, G.STANDARD, false));
    assert.ok(red.body.fly && c.state === 'flown', 'it can still be flown');
  }
  for (let i = 1; i < 4; i++) { assert.ok(fall[i] < fall[i - 1], `answers slower: ${fall}`); assert.ok(lost[i] > lost[i - 1], `strays further: ${lost}`); assert.ok(spread[i] > spread[i - 1], `${spread}`); }
  assert.ok(lost[0] < 0.1 && lost[3] > 2, String(lost));
});

test('past a point it flies out of control until it crashes, and whoever is in it can bail out', () => {
  const ride = (k: Partial<K.Control>) => {
    const { c, go, fly, red, did } = setup(); fly(red, 12); did(); c.hurt(G.HULL - G.HULL_WILD, red);
    assert.ok(P.isWild(red.body) && did().includes('wild'));
    let n = 0, far = 0; while (red.body.fly && n++ < 1200) { go({ [red.id]: k }); far = Math.max(far, Math.hypot(red.body.vx, red.body.vz)); }
    assert.ok(far > 6 && n > 60 && n < 900, `${far} ${n}`); assert.ok(red.alive && !red.body.fly);
    assert.deepEqual([c.state, c.hull, c.free], ['down', 0, false]);
    go({}, G.COPTER_DOWN + G.COPTER_AGAIN + 2); assert.deepEqual([c.state, c.hull, c.body.harm], ['ready', G.HULL, 0]);
  };
  ride({}); ride({ b: K.JUMP }); ride({ fwd: 1 });
  const { c, go, fly, red } = setup(); fly(red, 12); c.hurt(8, red); go({}, 20); go({ [red.id]: { b: K.ACT } }, G.COPTER_OUT);
  assert.ok(!red.body.fly && red.alive && c.state === 'falling'); go({}, 400); assert.equal(c.hull, 0);
});

test('damage is guessed exactly too, and stays with it when someone else takes it', () => {
  for (const hits of [5, 8]) {
    const { m, c, go, fly, red } = setup(); fly(red, 14); c.hurt(hits, red);
    const at = { ...red.body };
    for (let i = 0; i < 120; i++) { const k = K.tidy({ ...K.IDLE, fwd: 1, yaw: i / 30, b: K.holding(red.marker.gun) }); go({ [red.id]: k }); P.step(m.world, at, k); }
    assert.ok(red.body.fly); assert.deepEqual(at, red.body);
  }
  const { c, go, put, fly, red, blue } = setup(); fly(red); c.hurt(5, red);
  go({ [red.id]: { b: K.ACT } }, G.COPTER_OUT); go({}, 5); put(blue.id, c.body.x - 2, c.body.z); go({ [blue.id]: { b: K.ACT } }, G.COPTER_BOARD);
  assert.ok(blue.body.fly); assert.deepEqual([c.hull, blue.body.harm], [5, G.harmOf(5)]);
});

test('its own side’s paint does it no harm, and neither does any while nobody flies it', () => {
  const { c, go, put, fly, side, land } = setup(4), pilot = side(0), mate = side(0, 1);
  land(); c.hurt(5, undefined); assert.equal(c.hull, G.HULL);
  fly(pilot, 6); put(mate.id, 6, 0); go({}, 10);
  for (let i = 0; i < 60; i++) { pilot.body.y = 6; go({ [mate.id]: shoot(mate.body, 0, 6.4, 0) }); }
  assert.equal(c.hull, G.HULL); assert.ok(pilot.alive);
});

test('splats from the air score, but add nothing to the streak', () => {
  const { m, go, put, fly, red, blue } = setup();
  fly(red, 4); put(blue.id, 8, 0); go({}, 10); red.streak = 2; blue.shield = 0;
  for (let i = 0; i < 80 && blue.alive; i++) { red.body.y = 4; red.body.vy = 0; go({ [red.id]: shoot(red.body, 8, 1, 0) }); }
  assert.ok(!blue.alive); assert.deepEqual([red.splats, red.streak, red.grenades, m.tally[red.team]], [1, 2, 0, 1]);
});

test('neither it nor its paint goes near the other side’s base', () => {
  const { m, go, put, fly, red, blue } = setup(), w = m.world;
  fly(red, 6); const base = w.bases.find(q => q.side !== 0)!;
  go({ [red.id]: { fwd: 1, yaw: -Math.PI / 2 } }, 400);
  assert.ok(red.body.x < base.x0 - G.COPTER_KEEP + 0.3 && red.body.x > base.x0 - G.COPTER_KEEP - 1.5, `${red.body.x}`);
  put(blue.id, base.x0 - 5, 0); go({}, 10); blue.shield = 0;
  for (let i = 0; i < 100; i++) { red.body.y = 6; go({ [red.id]: { ...shoot(red.body, blue.body.x, 1, 0) } }); }
  assert.ok(blue.alive);
  const own = w.bases.find(q => q.side === 0)!;
  red.body.x = own.x0 + 1; red.body.y = 12; go({ [red.id]: { b: K.JUMP } }, 5); assert.ok(Math.abs(red.body.x - own.x0 - 1) < 0.5, 'its own is no bar');
});

test('it holds no hill and carries no flag', () => {
  const h = setup(2, { mode: G.CAPTURE_HILL });
  h.fly(h.red); h.red.body.x = 0; h.red.body.z = 20; h.go({}, 60);
  assert.deepEqual([h.m.hill.state, h.red.held], ['empty', 0]);
  const f = setup(2, { mode: G.CAPTURE_FLAG });
  f.land(); f.put(f.red.id, 10, 15); f.go(); assert.equal(f.m.flags!.held(f.red)?.team, 1);
  f.put(f.red.id, 2, 0); f.go({ [f.red.id]: { b: K.ACT } }, G.COPTER_BOARD);
  assert.ok(f.red.body.fly); assert.equal(f.m.flags!.list[1].state, 'dropped');
  f.red.body.x = 10; f.red.body.z = 15; f.go({}, 10); assert.equal(f.m.flags!.held(f.red), undefined);
});

test('getting out, leaving and being removed all leave it behind', () => {
  for (const how of ['out', 'leave', 'remove'] as const) {
    const { c, m, go, fly, side, leave, remove } = setup(4), p = side(0);
    fly(p, 8);
    if (how === 'out') go({ [p.id]: { b: K.ACT } }, G.COPTER_OUT); else if (how === 'leave') leave(p.id); else remove(p.id);
    assert.deepEqual([c.by, c.state, p.body.fly], [0, 'falling', false], how);
    go({}, 240); assert.equal(c.state, 'ready', 'back on its pad');
    if (how === 'out') assert.ok(p.alive && p.body.y < 0.6 && m.find(p.id) === p);
  }
});

test('flying is guessed exactly, as running is', () => {
  const { m, go, fly, red, seq } = setup();
  fly(red); const pr = new Predictor(); pr.snap(m.world, m.viewFor(red.id), true);
  const at = { ...pr.me! };
  for (let i = 0; i < 300; i++) { const k = K.tidy({ ...K.IDLE, b: i < 200 ? K.JUMP : K.CROUCH, fwd: 1, side: i % 90 < 45 ? 0.4 : -1, yaw: i / 40 }); go({ [red.id]: k }); P.step(m.world, at, k); }
  const { x, y, z, vx, vy, vz, fuel, ground } = red.body;
  assert.deepEqual([at.x, at.y, at.z, at.vx, at.vy, at.vz, at.fuel, at.ground], [x, y, z, vx, vy, vz, fuel, ground]); assert.ok(seq.get(red.id)! > 300);
});

test('a level needs one pad, fair and in the open', () => {
  const { level } = MAPS[0], rest = level.pieces.filter(p => p.piece !== 'helipad'), p = level.pieces.find(q => q.piece === 'helipad')!;
  // Somewhere that can't be got to saves sending a walker round.
  const of = (pieces: typeof level.pieces) => judge({ ...level, pieces: [...pieces, { piece: 'room', x: 0, z: -30, y: -9 }] }).filter(q => q.check === 'pad').map(q => q.text).join();
  assert.equal(of([...rest, p]), '');
  assert.match(of(rest), /0 helipads/); assert.match(of([...rest, p, p]), /2 helipads/);
  assert.match(of([...rest, { ...p, x: 0, z: 0 }]), /open sky|15 m of the hill/);
  assert.match(of([...rest, { ...p, x: 46, z: 30 }]), /of a base/);
});

test('robots go for it, and shoot down whoever flies it', async () => {
  for (let i = 0; i < MAPS.length; i++) {
    const w = worldOf(i);
    while (!guideOf(w, 200)) await new Promise(f => setTimeout(f, 11));
    const { m, c, go, fly, red } = setup(1, { robots: 7, minutes: 3, skill: 2, map: i }, w, 4), me = red ?? m.players[0];
    let near = 0, hits = 0, splat = 0;
    for (let t = 0; t < 50 * 60; t++) { go(); if (m.players.some(p => p.id < 0 && p.alive && Math.hypot(p.body.x - c.pad.x, p.body.z - c.pad.z) < 8)) near++; }
    assert.ok(near > 60, `${w.name}: ${near} ticks near it`);
    for (let n = 0; n < 4 && !splat; n++) {
      while (!me.alive) go();
      if (c.state !== 'ready') { c.left = 1; c.state = 'coming'; c.hull = G.HULL; go(); go(); }
      for (let a = 0; a < 5 && !me.body.fly; a++) { while (!me.alive) go(); const q = me.body; Object.assign(q, { x: c.body.x + 2, y: c.body.y, z: c.body.z }); me.hold = 0; go({ [me.id]: { b: K.ACT } }, G.COPTER_BOARD); go(); }
      for (let t = 0; t < 1500 && me.body.fly; t++) { go({ [me.id]: { b: me.body.y < 6 ? K.JUMP : 0, fwd: 0.4, yaw: t / 60 } }); if (t % 2) hits += m.view().events.filter(e => e.e === 'clang').length; }
      if (!me.alive) splat++;
    }
    assert.ok(hits + splat > 0, `${w.name}: nobody hit it`); void fly;
  }
});
