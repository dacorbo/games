import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defineLevel, gopher, rect, THEMES, type Level } from './level.ts';
import { levels } from './levels/index.ts';
import * as P from './physics.ts';
import { TICK } from '../../shared/protocol.ts';

/** Steps of 0.25 to the cup from every reachable spot. */
function distances(c: P.Course) {
  const S = 0.25, key = (x: number, y: number) => Math.round(x / S) + ',' + Math.round(y / S);
  const out = new Map<string, number>(), dry = (x: number, y: number) => c.floor(x, y) && c.zoneAt(x, y)?.kind !== 'water';
  const queue: [number, number][] = [[...c.level.cup]];
  out.set(key(...c.level.cup), 0);
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i], d = out.get(key(x, y))! + 1;
    const next = [[x + S, y], [x - S, y], [x, y + S], [x, y - S]];
    for (const p of c.parts) if (p.kind === 'burrow' && Math.hypot(p.to[0] - x, p.to[1] - y) < 0.3) next.push([...p.from]);
    for (const [nx, ny] of next) if (dry(nx, ny) && !out.has(key(nx, ny))) { out.set(key(nx, ny), d); queue.push([nx, ny]); }
  }
  return (x: number, y: number) => out.get(key(x, y)) ?? Infinity;
}

/** Fewest strokes a fairly careful robot needs, or Infinity. */
export function solve(level: Level, max: number) {
  const c = P.compile(level), far = distances(c), none = new Set<number>();
  let spots = [{ x: level.tee[0], y: level.tee[1], t: 1 }];
  for (let n = 1; n <= max; n++) {
    const next: typeof spots = [];
    for (const s of spots) for (let a = 0; a < 60; a++) for (const power of [0.2, 0.35, 0.5, 0.65, 0.8, 1]) {
      const b = P.newBall(1, [s.x, s.y]);
      P.shoot(b, a / 60 * 2 * Math.PI, power);
      let t = s.t, end = '';
      while (!end) {
        for (const h of P.step(c, [b], t, TICK, none, false)) if ('id' in h && h.e !== 'burrow' && h.e !== 'goody') end ||= h.e;
        t += TICK;
      }
      if (end === 'sink') return n;
      if (end === 'rest') next.push({ x: b.x, y: b.y, t: t + 0.5 });
    }
    next.sort((p, q) => far(p.x, p.y) - far(q.x, q.y));
    spots = [];
    for (const s of next) if (spots.length < 5 && !spots.some(q => Math.hypot(q.x - s.x, q.y - s.y) < 0.8)) spots.push(s);
  }
  return Infinity;
}

test('level names are unique', () => assert.equal(new Set(levels.map(l => l.name)).size, levels.length));

for (const level of levels) test(`level: ${level.name}`, t => {
  const c = P.compile(level);
  assert.ok(THEMES.includes(level.theme) && level.tip && level.par >= 1);
  const clear = ([x, y]: readonly [number, number], r: number, what: string) => {
    assert.ok(c.floor(x, y), `${what} is off the green`);
    assert.notEqual(c.zoneAt(x, y)?.kind, 'water', `${what} is in water`);
    for (const s of c.rails) {
      const dx = s.bx - s.ax, dy = s.by - s.ay, u = Math.max(0, Math.min(1, ((x - s.ax) * dx + (y - s.ay) * dy) / (dx * dx + dy * dy)));
      assert.ok(Math.hypot(x - s.ax - dx * u, y - s.ay - dy * u) > r + P.RAIL, `${what} touches a rail`);
    }
  };
  clear(level.tee, P.BALL, 'tee'); clear(level.cup, P.CUP, 'cup');
  assert.ok(c.zoneAt(...level.tee)?.kind === undefined, 'the tee must be on plain green');
  for (const p of c.parts) {
    if (p.kind === 'burrow') { clear(p.from, 0, 'burrow'); clear(p.to, P.BALL, 'burrow exit'); for (const q of c.parts) if (q.kind === 'burrow') assert.ok(Math.hypot(p.to[0] - q.from[0], p.to[1] - q.from[1]) > 1, 'a burrow leads into another'); }
    if (p.kind === 'goody') clear(p.at, 0, 'goody');
    if (p.kind === 'bumper' || p.kind === 'spinner' || p.kind === 'gopher') {
      const reach = p.kind === 'bumper' ? p.r : p.kind === 'spinner' ? p.len + P.BAR : P.GOPHER;
      for (const [x, y, what] of [[...level.tee, 'tee'], [...level.cup, 'cup']] as const)
        assert.ok(Math.hypot(p.at[0] - x, p.at[1] - y) > reach + P.BALL, `a ${p.kind} covers the ${what}`);
    }
  }
  assert.ok(Number.isFinite(distances(c)(...level.tee)), 'no dry way from tee to cup');
  const best = solve(level, level.par + 1);
  t.diagnostic(`robot: ${best}, par ${level.par}`);
  assert.ok(best <= level.par, `a robot needs ${best} for par ${level.par}`);
});

const tiny = defineLevel({ name: 'Tiny', tip: 't', par: 1, theme: 'meadow', green: [rect(0, 0, 5, 4), rect(5, 0, 5, 4), rect(8, 0, 2, 9)], blocks: [rect(4, 0, 1, 1)], tee: [1, 2], cup: [9, 8] });
test('touching pieces join without a rail between them, and blocks are fenced off', () => {
  const c = P.compile(tiny), len = (s: typeof c.rails) => s.reduce((n, r) => n + Math.hypot(r.bx - r.ax, r.by - r.ay), 0);
  assert.ok(!c.rails.some(s => s.ax === 5 && s.bx === 5 && Math.max(s.ay, s.by) > 1));
  assert.equal(Math.round(len(c.rails) * 100) / 100, 2 * (10 + 9) + 2);
  assert.ok(c.floor(5, 2) && !c.floor(4.5, 0.5) && !c.floor(2, 6));
});
test('nothing escapes the rails, even at full power', () => {
  for (const level of [tiny, ...levels]) for (let a = 0; a < 90; a++) {
    const c = P.compile(level), b = P.newBall(1, level.tee);
    P.shoot(b, a / 90 * 2 * Math.PI, 1);
    for (let k = 0; k < 900 && b.moving; k++) {
      const hits = P.step(c, [b], k * TICK, TICK, new Set(), true);
      assert.ok(!hits.some(h => h.e === 'lost') || c.parts.some(p => p.kind === 'mover' || p.kind === 'spinner' || p.kind === 'gopher'), `${level.name} leaks at ${a}`);
      if (hits.some(h => 'id' in h && ['sink', 'splash', 'lost'].includes(h.e))) break;
    }
  }
});
test('a gopher blocks the way only while it is up', () => {
  const l = defineLevel({ ...tiny, parts: [gopher(5, 2, { up: 10, down: 10 })] });
  for (const [t, blocked] of [[0, false], [12, true]] as const) {
    const b = P.newBall(1, l.tee); P.shoot(b, 0, 0.6);
    let far = 0;
    for (let k = 0; k < 60; k++) { P.step(P.compile(l), [b], t + k * TICK, TICK, new Set(), true); far = Math.max(far, b.x); }
    assert.equal(far < 5, blocked);
  }
});
