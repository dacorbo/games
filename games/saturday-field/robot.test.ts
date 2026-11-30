import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from './rules.ts';
import * as K from './protocol.ts';
import { FieldMatch, saturdayField } from './match.ts';
import { plain, SKILLS } from './robot.ts';
import { guideOf } from './nav.ts';
import { MAPS, worldOf } from './maps/index.ts';
import { testYard } from './maps/test-yard.ts';
import { COLORS } from '../../shared/protocol.ts';
import { Music } from '../../shared/server/music.ts';

const yard = testYard();
const seeded = (s: number) => () => (s = s * 16807 % 2147483647) / 2147483647;
/** Outside a real match nothing gives it time to learn the map. */
const learn = async (w: typeof yard) => { while (!guideOf(w, 200)) await new Promise(f => setTimeout(f, 11)); };
const people = (n: number) => COLORS.slice(0, n).map((_, i) => ({ id: i + 1, name: 'p' + (i + 1), color: i, connected: true }));
function setup(n: number, change: Partial<G.Settings> = {}, w = yard, seed = 3) {
  const who = people(n), m = new FieldMatch({ players: () => who, settings: { ...G.defaults(), map: 0, ...change }, music: new Music() }, w, seeded(seed));
  while (m.phase === 'ready') m.tick();
  const go = (t: number) => { for (let i = 0; i < t && m.phase !== 'over'; i++) { m.tick(); if (i % 2) m.view(); } };
  const gone = (id: number) => { who.splice(who.findIndex(p => p.id === id), 1); m.leave(id); m.remove(id); };
  const come = (id: number) => { who.push({ id, name: 'p' + id, color: id - 1, connected: true }); m.join(id, id - 1); };
  const robots = () => m.players.filter(p => p.bot);
  return { m, who, go, gone, come, robots };
}

test('how many robots play', () => {
  const s = G.defaults();
  assert.equal(saturdayField.info.players[0], 1);
  for (const [robots, n, want] of [[-1, 1, 3], [-1, 2, 0], [0, 1, 0], [2, 1, 2], [5, 4, 4], [7, 1, 7], [7, 8, 0]]) {
    assert.equal(G.robotsFor({ ...s, robots }, n), want);
    const t = setup(n, { robots });
    assert.equal(t.robots().length, want);
    const v = t.m.view();
    assert.equal(new Set(v.players.map(p => p.id)).size, n + want);
    for (const p of v.players) { assert.equal(p.id < 0, !!p.bot); assert.ok(p.id > -100); }
    assert.equal(new Set(v.players.map(p => p.color)).size, n + want, 'colours');
    const red = v.players.filter(p => p.team === 0).length; assert.ok(Math.abs(red * 2 - n - want) <= 1, 'balance');
  }
});

test('alone with robots: splat one, be splatted, win, lose and go again', async () => {
  await learn(yard);
  const { m, go } = setup(1, { mode: G.FREE_FOR_ALL, robots: 1, goal: 10 }), me = m.find(1)!, r = m.find(-1)!;
  const duel = () => { me.body = { ...me.body, x: 10, y: 0, z: -20 }; };
  let seq = 0;
  // They are put face to face until each has splatted the other.
  for (let i = 0; i < 6000 && !me.outs; i++) { if (!r.alive || !me.alive) { go(1); continue; } me.shield = r.shield = 0; duel(); go(1); if (i % 400 === 0) { r.body.x = 10; r.body.z = -26; r.body.y = 0; } }
  assert.ok(me.outs && r.splats, 'never splatted by the robot');
  while (!me.alive) go(1);
  for (let i = 0; i < 600 && !me.splats; i++) {
    if (!me.alive || !r.alive) { go(1); continue; }
    me.shield = 100; r.shield = 0; Object.assign(me.body, { x: 10, y: 0, z: -20, vx: 0, vz: 0 }); Object.assign(r.body, { x: 10, y: 0, z: -24, vx: 0, vz: 0 }); r.trail = [];
    m.input(1, { a: 'run', k: [K.pack(++seq, K.tidy({ ...K.IDLE, b: K.FIRE, yaw: 0, pitch: -0.1 }))] }); go(1);
  }
  assert.ok(me.splats, 'never splatted the robot');
  me.splats = 10; go(1); assert.equal(m.phase, 'over'); assert.deepEqual(m.view().won, ['p1']);
  const again = setup(1, { mode: G.FREE_FOR_ALL, robots: 1, goal: 10 }); again.m.find(-1)!.splats = 10; again.go(1);
  assert.deepEqual(again.m.view().won, [again.robots()[0].bot]);
  for (let i = 0; i < 400 && !again.m.result; i++) again.m.tick();
  assert.match(again.m.result!, new RegExp(again.robots()[0].bot));
  assert.equal(setup(1).m.phase, 'play');
});

test('alone with no robots there is nothing to forfeit, and it ends when time is up', () => {
  for (const mode of [0, 1, 2, 3]) {
    const { m } = setup(1, { mode, robots: 0, minutes: 3 });
    for (let i = 0; i < 180 * 60 - 1; i++) m.tick();
    assert.equal(m.phase, 'play'); m.tick(); assert.equal(m.phase, 'over'); assert.equal(m.view().won!.length, 1);
    while (!m.result) m.tick();
  }
});

test('people leaving: on while someone has an opponent, over when nobody is left', () => {
  const a = setup(2, { robots: 2 }); a.gone(1); assert.equal(a.m.phase, 'play'); a.gone(2); assert.equal(a.m.phase, 'over'); a.m.view();
  const b = setup(2, { robots: 0 }); b.gone(1); assert.equal(b.m.phase, 'over');
  const c = setup(1, { robots: 0 }); c.come(2); c.gone(2); assert.equal(c.m.phase, 'play'); c.gone(1); assert.equal(c.m.phase, 'over');
});

test('a late joiner takes a robot’s place when the field is full or the teams would be uneven', () => {
  const a = setup(1, { robots: 7 }); a.m.tally = [4, 2]; a.come(2);
  assert.equal(a.m.players.length, 8); assert.equal(a.robots().length, 6); assert.deepEqual(a.m.tally, [4, 2]);
  assert.equal(a.m.players.filter(p => p.team === 0).length, 4); assert.ok(a.m.find(2)!.alive);
  assert.notEqual(a.m.find(1)!.team, a.m.find(2)!.team);
  const b = setup(1, { robots: 3 }); b.come(2); assert.equal(b.m.players.length, 4);
  const c = setup(1, { robots: 2 }); c.come(2); assert.equal(c.m.players.length, 4); assert.equal(c.robots().length, 2);
  const d = setup(1, { robots: 2, mode: G.FREE_FOR_ALL }); d.come(2); assert.equal(d.robots().length, 2);
  for (let i = 2; i <= 8; i++) if (!a.m.find(i)) a.come(i);
  assert.equal(a.robots().length, 0); assert.equal(new Set(a.m.players.map(p => p.color)).size, 8);
  a.go(60);
});

test('skill makes them quicker and steadier', () => {
  for (const k of ['notice', 'wild'] as const) assert.ok(SKILLS[0][k] > SKILLS[1][k] && SKILLS[1][k] > SKILLS[2][k]);
});

test('three minutes of robots on every map: never stuck, never firing at someone they can’t see, never turning at once', async () => {
  for (const [map] of MAPS.entries()) {
    const w = worldOf(map);
    await learn(w);
    const { m } = setup(1, { map, mode: map % 2 ? G.TEAM_BATTLE : G.FREE_FOR_ALL, robots: 7, minutes: 3 }, w, map + 2), crew = (m as unknown as { crew: { steps(p: unknown): { k: K.Control }[]; robots: Map<number, { foe: number }> } }).crew, steps = crew.steps.bind(crew);
    const yaws = new Map<number, [number, number]>();
    crew.steps = p0 => {
      const p = p0 as FieldMatch['players'][number], s = steps(p), k = s[0].k, was = yaws.get(p.id);
      if (m.phase === 'play' && p.alive) {
        if (k.b & K.FIRE) assert.ok(m.players.some(o => o !== p && o.alive && (!m.teams || o.team !== p.team) && plain(m, p, o)), `${p.bot} fired blind`);
        if (was && was[1] === p.life) assert.ok(Math.abs(Math.atan2(Math.sin(k.yaw - was[0]), Math.cos(k.yaw - was[0]))) < SKILLS[1].turn / 60 + 1e-3);
        yaws.set(p.id, [k.yaw, p.life]);
      }
      return s;
    };
    const at = new Map<number, { x: number; y: number; z: number; life: number; t: number }>();
    let outs = 0, under = 0, up = 0;
    for (let t = 0; m.phase === 'play'; t++) {
      m.tick(); if (t % 2) m.view();
      if (t % 10) continue;
      for (const p of m.players) if (p.bot && p.alive) {
        const b = p.body, q = at.get(p.id);
        if (b.y < -1.3) under++; else if (b.y > 1.3) up++;
        if (!q || q.life !== p.life || crew.robots.get(p.id)!.foe || Math.hypot(b.x - q.x, b.y - q.y, b.z - q.z) > 1.5) at.set(p.id, { x: b.x, y: b.y, z: b.z, life: p.life, t });
        else assert.ok(t - q.t < 600, `${w.name}: ${p.bot} stuck at ${b.x}, ${b.y}, ${b.z}`);
      }
    }
    for (const p of m.players) outs += p.outs;
    assert.ok(outs > 20, `${w.name}: ${outs} outs`); assert.ok(under && up, `${w.name}: nobody climbed or went underground`);
  }
});

test('in hill modes they hold it', async t => {
  const w = worldOf(3);
  await learn(w);
  // They look for a way for a millisecond a tick, so by the real clock no two matches would go alike, even from one seed.
  t.mock.method(performance, 'now', () => 0);
  const { m, go } = setup(1, { mode: G.KING_HILL, robots: 3 }, w); go(3600);
  assert.ok(m.players.some(p => p.bot && m.scoreOf(p) > 0));
});
