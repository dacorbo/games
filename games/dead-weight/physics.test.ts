import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from './physics.ts';
import { cart, defineLevel, spinner, type Level } from './level.ts';
import { LOADS, type LoadId } from './loads.ts';
import { levels } from './levels/index.ts';
import { random } from '../../shared/music.ts';
import { TICK } from '../../shared/protocol.ts';

const room = (load: LoadId, tile = '.', more: Partial<Level> = {}) => defineLevel({
  name: 't', tip: 't', theme: 'house', load, time: 60, par: 30,
  map: ['#'.repeat(26), ...Array.from({ length: 11 }, (_, y) => '#' + [...tile.repeat(24)].map((t, x) => (y === 5 && x === 7 ? 'L' : t)).join('') + '#'), '#'.repeat(26)], ...more,
});
function setup(level: Level, at: [number, number][] = []) {
  const c = P.compile(level), w = P.newWorld(c);
  at.forEach(([x, y], i) => w.movers.push({ id: i + 1, x: w.load.x + x, y: w.load.y + y, vx: 0, vy: 0, dx: 0, dy: 0, hold: null, stun: 0, flat: false, away: false, strain: 0 }));
  const run = (s: number) => { const events: P.Event[] = [], pulls: P.Pull[] = []; for (let i = 0; i < Math.round(s * 60); i++) { const r = P.step(c, w, TICK); events.push(...r.events); pulls.push(...r.pulls); } return { events, pulls }; };
  return { c, w, l: w.load, m: w.movers, run, grab: () => w.movers.map(m => P.grab(c, w, m).e) };
}

test('shapes are centered on their weight, whichever way round they are listed', () => {
  for (const { shape } of Object.values(LOADS)) for (const s of [shape, [...shape].reverse()]) {
    const a = P.measure(s), b = P.measure(a.shape);
    assert.ok(Math.hypot(...b.center) < 1e-9 && a.gyration > 0);
    const n = P.nearest(a.shape, 50, 0);
    assert.ok(n.d > 0 && n.nx > 0);
  }
  const sq = P.measure([[0, 0], [2, 0], [2, 2], [0, 2]]).shape;
  assert.equal(P.nearest(sq, 0, 0.5).d, -0.5);
  assert.equal(P.nearest(sq, 0, 0.5).ny, 1);
});
test('a rope pulls when taut, does nothing when slack, and never stretches far', () => {
  const { w, l, m, grab, run } = setup(room('piano'), [[1.9, 0]]);
  assert.deepEqual(grab(), ['grab']);
  m[0].dx = 1; run(0.1);
  assert.equal(l.vx, 0);
  const { pulls } = run(1.5);
  assert.ok(l.vx > 1, `${l.vx}`);
  assert.ok(pulls.length && pulls.every(p => p.x > -1e-9));
  const [x, y] = P.toWorld(l, m[0].hold!);
  assert.ok(Math.hypot(m[0].x - x, m[0].y - y) < P.ROPE + 0.3);
  assert.ok(m[0].strain > 0.5);
  assert.equal(P.grab(P.compile(levels[0]), w, m[0]).e, 'drop');
  assert.equal(m[0].hold, null);
});
test('a load can be grabbed only from close by, and not while dizzy or away', () => {
  const { m, grab } = setup(room('piano'), [[5, 0], [1.8, 0], [1.8, 1]]);
  m[1].stun = 1; m[2].away = true;
  assert.deepEqual(grab(), ['miss', 'miss', 'miss']);
});
test('two pulling together go faster than one, and pulling apart goes nowhere', () => {
  const speed = (at: [number, number][], dirs: number[]) => { const s = setup(room('piano'), at); s.grab(); s.m.forEach((m, i) => (m.dx = dirs[i])); s.run(1); return s.l.vx; };
  const one = speed([[1.7, -0.5]], [1]), two = speed([[1.7, -0.5], [1.7, 0.4]], [1, 1]);
  assert.ok(two > one * 1.2, `${two} ${one}`);
  assert.ok(Math.abs(speed([[1.8, -0.2], [-1.8, -0.2]], [1, -1])) < 0.3);
});
test('pulling off center turns the load, and digging in stops it sooner', () => {
  const s = setup(room('baguette'), [[1.9, 0.75]]);
  s.grab(); s.m[0].dy = 1; s.run(1.2);
  assert.ok(s.l.a > 0.3, `${s.l.a}`);
  const coast = (brake: boolean) => {
    const q = setup(room('cake'), [[-1.4, 0]]);
    q.grab(); q.l.vx = 3; q.m[0].vx = 3;
    if (!brake) q.m[0].hold = null;
    q.run(1.5);
    return q.l.vx;
  };
  assert.ok(coast(true) < coast(false) - 0.5, `${coast(true)} ${coast(false)}`);
});
test('ice barely slows a load, mud holds it back, and belts carry it', () => {
  const slide = (tile: string) => { const s = setup(room('piano', tile)); s.l.vx = 2; s.run(1); return s.l.vx; };
  assert.ok(slide('~') > 1.3 && slide('.') < 0.8 && slide(',') < slide('.'));
  const s = setup(room('piano', '>')); s.run(2);
  assert.ok(Math.abs(s.l.vx - P.BELT) < 0.4);
});
test('a load half on ice swings toward the side that grips', () => {
  const level = room('baguette'), map = level.map.map((r, y) => (y > 6 && y < 12 ? '#' + '~'.repeat(24) + '#' : r));
  const s = setup({ ...level, map, turn: 1 });
  s.l.vx = 3; s.run(0.6);
  assert.ok(s.l.w < -0.1, `${s.l.w}`);
});
test('walls stop the load and report how hard it hit, gentle contact is free', () => {
  const s = setup(room('piano'));
  s.l.x = 23; s.l.vx = 3;
  const hits = s.run(1).events.filter(e => e.e === 'bump');
  assert.equal(hits.length, 1);
  assert.ok(hits[0].e === 'bump' && hits[0].v > 2 && hits[0].nx < -0.9);
  const t = setup(room('piano'));
  t.l.x = 23.65; t.l.vx = 0.6;
  assert.equal(t.run(1).events.length, 0);
});
test('a bear bounces more than a fish tank', () => {
  const back = (id: LoadId) => { const s = setup(room(id)); s.l.x = 22.5; s.l.vx = 4; s.run(0.6); return s.l.vx; };
  assert.ok(back('bear') < back('aquarium') - 0.4, `${back('bear')} ${back('aquarium')}`);
});
test('water keeps sloshing after the tank stops', () => {
  const s = setup(room('aquarium'));
  s.l.vx = s.l.svx = 3; s.run(0.3); s.l.vx = 0; s.run(0.2);
  assert.ok(s.l.vx > 0.1, `${s.l.vx}`);
});
test('a mover squashed against a wall is flattened, lets go, and gets free', () => {
  const s = setup(room('aquarium'));
  s.l.x = 22.6; s.l.vx = s.l.svx = 4;
  s.w.movers.push({ id: 1, x: 24.5, y: s.l.y, vx: 0, vy: 0, dx: 0, dy: 0, hold: [1, 0], stun: 0, flat: false, away: false, strain: 0 });
  assert.ok(s.run(0.8).events.some(e => e.e === 'flat'));
  assert.equal(s.w.movers[0].hold, null);
  s.w.movers[0].dy = 1; s.run(4);
  assert.equal(s.w.movers[0].flat, false);
});
test('carts and spinners bowl movers over', () => {
  const s = setup(room('piano', '.', { parts: [cart([15, 2], [15, 11], { period: 6 }), spinner(20, 6, { period: 4 })] }));
  for (const [i, x, y] of [[1, 15, 6], [2, 20, 4.8]]) s.w.movers.push({ id: i, x, y, vx: 0, vy: 0, dx: 0, dy: 0, hold: null, stun: 0, flat: false, away: false, strain: 0 });
  const ids = s.run(3).events.filter(e => e.e === 'knock').map(e => e.e !== 'bump' && e.id);
  assert.ok(ids.includes(1) && ids.includes(2));
});
test('a load pinned by a cart stays in the room, and neither explodes', () => {
  const s = setup(room('piano', '.', { parts: [cart([16, 6.5], [25, 6.5], { period: 6, r: 0.8 })] }));
  s.l.x = 23.6;
  for (let i = 0; i < 900; i++) { P.step(s.c, s.w, TICK); assert.ok(s.l.x < 24.4 && Math.hypot(s.l.vx, s.l.vy) < 6, `${s.l.x} ${s.l.vx}`); }
});
test('nobody and nothing gets through a wall, however wild the crew', () => {
  levels.forEach((level, n) => {
    const r = random(n + 1), c = P.compile(level), w = P.newWorld(c);
    for (let i = 0; i < 6; i++) w.movers.push(P.newMover(c, i, i));
    for (let k = 0; k < 60 * 40; k++) {
      for (const m of w.movers) {
        if (r() < 0.04) { m.dx = Math.floor(r() * 3) - 1; m.dy = Math.floor(r() * 3) - 1; }
        if (r() < (m.hold ? 0.004 : 0.2)) P.grab(c, w, m);
      }
      P.step(c, w, TICK);
      for (const m of w.movers) assert.ok(!c.solid(Math.floor(m.x), Math.floor(m.y)), `${level.name}: a mover is in a wall at ${m.x},${m.y}`);
      // A corner may sink in a little when squeezed, never by much.
      for (const [x, y] of P.outline(c, w.load)) for (const [a, b] of [[0.25, 0], [-0.25, 0], [0, 0.25], [0, -0.25]])
        if (c.solid(Math.floor(x), Math.floor(y))) { const out = [[0.25, 0], [-0.25, 0], [0, 0.25], [0, -0.25]].some(([p, q]) => !c.solid(Math.floor(x + p), Math.floor(y + q))); assert.ok(out, `${level.name}: the load is in a wall at ${x},${y} (${a},${b})`); }
      assert.ok(Number.isFinite(w.load.a) && Math.hypot(w.load.vx, w.load.vy) < 12 && Math.abs(w.load.w) < 15, `${level.name}: ${w.load.vx} ${w.load.vy} ${w.load.w}`);
    }
  });
});
test('the same inputs always give the same outcome, so browsers can run ahead', () => {
  const go = (w: P.World, c: P.Course, ticks: number) => { for (let k = 0; k < ticks; k++) { w.movers.forEach((m, i) => { m.dx = (Math.floor(k / 20) + i) % 3 - 1; m.dy = (Math.floor(k / 30) + i) % 3 - 1; }); P.step(c, w, TICK); } };
  const a = setup(room('sofa'), [[-1.6, 0], [0, -2]]); a.grab(); go(a.w, a.c, 60);
  const b = P.copy(a.w);
  go(a.w, a.c, 120); go(b, a.c, 120);
  assert.deepEqual(a.w, b);
});
test('parked means all of it, at rest', () => {
  const c = P.compile(levels[0]), l = P.newWorld(c).load, at = (x: number, y: number, vx = 0) => P.parked(c, { ...l, x, y, vx });
  assert.ok(at(19, 13)); assert.ok(!at(16.5, 13)); assert.ok(!at(19, 13, 2));
});
test('blame goes to those who pulled that way lately', () => {
  const tug = new Map<number, [number, number]>();
  P.remember(tug, [{ id: 1, x: 3, y: 0 }, { id: 2, x: 1, y: 0 }, { id: 3, x: -2, y: 0 }], TICK);
  assert.deepEqual([...P.blame(tug, -1, 0)], [[1, 0.75], [2, 0.25]]);
  for (let i = 0; i < 300; i++) P.remember(tug, [], TICK);
  assert.equal(P.blame(tug, -1, 0).size, 0);
});
