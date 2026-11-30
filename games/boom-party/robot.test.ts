import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from './rules.ts';
import { boomParty } from './match.ts';
import { isRobot } from '../../kit/robots.ts';
import { testMatch } from '../../kit/testing/match.ts';

const game = (n: number, change: Partial<G.Settings> = {}, seed = 1) => {
  const t = testMatch(boomParty, n, change, { seed });
  t.until(m => m.phase.is('play'));
  return t;
};
/** Plays on until somebody has won, or nobody has. */
const finish = (t: ReturnType<typeof game>) => assert.ok(t.until(m => m.phase.is('over')), 'it never ended');

test('three robots join someone alone, and nobody else unless the host asks', () => {
  for (const [n, robots, want] of [[1, -1, 3], [2, -1, 0], [1, 0, 0], [2, 3, 3], [3, 7, 5], [8, 7, 0]]) {
    const { m } = game(n, { robots });
    assert.equal(m.players.robots.length, want);
    assert.equal(m.players.list.filter(p => p.life === 'alive').length, n + want);
    assert.equal(m.view().solo, n + want === 1);
  }
});

test('robots fight their matches out, whatever the settings', () => {
  for (const change of [{}, { turrets: 0 }, { bombs: 0 }, { bombs: 1, blast: 4 }, { friendly: 0 }, { boxes: 0 }, { speed: 3.7, fuse: 2 }, { lives: 2, size: 1 }])
    for (const skill of [0, 1, 2]) {
      const t = game(1, { ...change, skill }, 5 + skill), died = t.m.players.robots.length;
      t.remove(1);
      finish(t);
      assert.ok(died === 3 && t.m.players.robots.filter(p => p.lives > 0).length < 3, JSON.stringify({ ...change, skill }));
    }
});

test('a robot alone digs out and never blows itself up', () => {
  for (const skill of [0, 1, 2]) for (let seed = 1; seed <= 6; seed++) {
    // Someone who can't be hurt, so the only thing that can go wrong is its own doing.
    const t = game(1, { robots: 1, skill, turrets: 0, gas: 0, bombs: 3, time: 60 }, seed), [r] = t.m.players.robots;
    const boxes = t.m.map.filter(v => v === G.BOX).length;
    for (let i = 0; i < 1500; i++) { t.m.players.find(1)!.shield = 9; t.tick(); }
    assert.equal(r.life, 'alive', JSON.stringify({ skill, seed }));
    assert.ok(t.m.map.filter(v => v === G.BOX).length < boxes);
  }
});

test('a robot gets out of the way of a bomb', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const t = game(1, { robots: 1, skill: 1, turrets: 0, gas: 0 }, seed), { m } = t, [r] = m.players.robots;
    m.map.fill(G.FLOOR);
    Object.assign(r, m.grid.center(5 * m.grid.W + 9)); Object.assign(m.players.find(1)!, m.grid.center(0));
    (m as any).place(m.grid.cellOf(r.x, r.y), 1, 0, false);
    t.run(m.settings.fuse + 0.5);
    assert.equal(r.life, 'alive');
  }
});

test('a better robot beats a worse one', () => {
  const hits = [0, 2].map(skill => {
    let sum = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const t = game(1, { robots: 1, skill, bombs: 0, gas: 0 }, seed), { m } = t;
      const me = m.players.find(1)!;
      t.until(() => me.life !== 'alive', 60);
      sum += 180 - m.phase.left;
    }
    return sum;
  });
  assert.ok(hits[1] < hits[0], String(hits));
});

test('robots haunt the rim and lob', () => {
  const t = game(1, { robots: 3 }), { m } = t, [r] = m.players.robots;
  for (const q of m.players.list) q.shield = 999;
  r.shield = 0; (m as any).kill(r, 0);
  let lobbed = false;
  for (let i = 0; i < 1800 && !lobbed; i++) { t.tick(); lobbed = m.lobs.some(l => l.owner === r.id); }
  assert.equal(r.life, 'ghost');
  assert.ok(lobbed);
});

test('a robot can win, by name, and a latecomer waits without sharing its color', () => {
  const t = game(1), { m } = t, robot = m.players.robots[0], late = t.join(9, robot.color);
  assert.equal(m.players.find(late.id)!.life, 'spectator');
  assert.notEqual(robot.color, late.color);
  for (const p of m.players.list) if (p !== robot && p.life === 'alive') (m as any).kill(p, 0);
  finish(t);
  t.until(q => q.result !== null);
  assert.ok(isRobot(m.winner));
  assert.ok(m.result === `${G.ROBOTS[0]} wins!`);
});
