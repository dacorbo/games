import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from './rules.ts';
import * as P from './physics.ts';
import { acornRush } from './match.ts';
import { predict } from './predict.ts';
import { lagged } from '../../kit/testing/lag.ts';
import { testMatch } from '../../kit/testing/match.ts';

function setup(n: number, settings: Partial<G.Settings> = {}) {
  const t = testMatch(acornRush, n, { robots: 0, ...settings }), { m } = t;
  return { ...t, m, t, go: () => t.until(m => m.phase.is('play')), at: (id: number) => m.seats.find(id)! };
}

test('a match counts in, plays for its time, and says who won', () => {
  const { t, m, go, at } = setup(2, { minutes: 1 });
  assert.ok(go()); assert.ok(Math.abs(t.time - G.READY) < 0.1);
  at(2).score = 3;
  assert.ok(t.until(m => m.phase.is('over'), 61));
  t.run(0.5); assert.equal(t.music.playing()!.mode, 'champ');
  t.run(G.OVER + 0.1);
  assert.equal(m.result, 'p2 wins!');
});
test('headlines for ties, for nothing at all and for playing alone', () => {
  const end = (n: number, ...scores: number[]) => { const { t, m } = setup(n, { minutes: 1 }); scores.forEach((s, i) => { m.seats.list[i].score = s; }); t.run(70); return m.result; };
  assert.equal(end(2, 4, 4), 'p1 and p2 tie!'); assert.equal(end(2), 'Nobody gathered anything!'); assert.equal(end(1, 1), '1 acorn gathered');
});
test('acorns are picked up until hands are full, and count at home', () => {
  const { t, m, go, at } = setup(1);
  go();
  for (let i = 1; i <= P.MOST + 1; i++) { Object.assign(at(1), { x: 8, y: 4.5 }); m.acorns.push({ id: -i, x: 8, y: 4.5 }); t.tick(); }
  assert.equal(at(1).carry, P.MOST);
  Object.assign(at(1), P.home(at(1).slot)); t.tick();
  assert.deepEqual([at(1).carry, at(1).score], [0, P.MOST]);
  assert.ok(t.view().events.some((e: G.Event) => e.e === 'home' && e.n === P.MOST));
});
test('a dash makes the other drop one, which is left lying there', () => {
  const { t, m, go, at } = setup(2);
  go(); m.acorns = [];
  Object.assign(at(1), { x: 5, y: 4.5 }); Object.assign(at(2), { x: 7, y: 4.5, carry: 2 });
  for (let seq = 1; seq < 25; seq++) { t.input(1, { seq, dx: 1, dy: 0, dash: true }); t.tick(); }
  const bump = t.view().events.find((e: G.Event) => e.e === 'bump');
  assert.deepEqual([bump.id, bump.to, bump.lost], [1, 2, true]);
  assert.ok(at(1).carry + m.acorns.length > 0);
});
test('controls are brought within bounds, and rubbish is dropped', () => {
  const { t, go, at } = setup(1);
  go(); t.input(1, { seq: 1, dx: 99, dy: 'x', dash: 1 });
  t.tick(); assert.deepEqual(at(1).k, { dx: 1, dy: 0, dash: false });
  for (const bad of [null, 7, 'x', [], {}, { seq: 'x' }]) t.input(1, bad);
  t.tick();
  assert.deepEqual(t.own(1), { ack: 1 });
});
test('robots gather, and give up their seats to people', () => {
  const { t, m, go } = setup(1, { robots: 3 });
  go(); t.run(30);
  assert.ok(m.seats.robots.some(s => s.score > 0));
  const worst = Math.min(...m.seats.robots.map(s => s.score)), { id } = t.join();
  assert.deepEqual([m.seats.list.length, m.seats.robots.length, m.seats.find(id)!.score], [4, 2, worst]);
  t.remove(id);
  assert.deepEqual([m.seats.list.length, m.seats.robots.length], [4, 3]);
});
test('a robot drives for whoever drops out, until they are back', () => {
  const { t, go, at } = setup(2);
  go(); t.leave(1); t.run(20);
  assert.ok(at(1).score + at(1).carry > 0);
  t.join(1); t.input(1, { seq: 1, dx: 0, dy: 0, dash: false }); t.tick();
  assert.deepEqual(t.own(1), { ack: 1 });
});
test('a browser running ahead agrees with the server in the end', () => {
  const { t, m, go } = setup(1);
  go(); m.acorns = []; // picking one up is for the server to say
  const me = predict(1);
  let n = 0;
  const net = lagged(t, { 1: {
    view(v: G.View, own: G.Own) { me.snap(v.players, v.time, own.ack, v.phase === 'play'); },
    tick() { const k = me.send({ dx: n < 120 ? 1 : 0, dy: n < 60 ? 0.5 : 0, dash: n === 80 }); n++; me.run(k); return k; },
  } }, { delay: 0.08, jitter: 0.02 });
  net.run(2);
  const ghost = me.find(1)!, real = m.seats.find(1)!;
  assert.ok(P.apart(ghost, real) > 0.05, 'ahead of the server while moving');
  net.run(1.5);
  assert.ok(P.apart(me.find(1)!, real) < 0.01);
});
