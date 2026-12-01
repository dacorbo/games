import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from './rules.ts';
import * as L from './land.ts';
import * as P from './physics.ts';
import { hungOutToDry } from './match.ts';
import { testMatch } from '../../kit/testing/match.ts';

function setup(n: number, settings: Partial<G.Settings> = {}) {
  const t = testMatch(hungOutToDry, n, { robots: 0, ...settings }), { m } = t;
  t.until(m => m.phase.is('play'));
  const at = (id: number) => m.seats.find(id)!;
  let seq = 0;
  return {
    t, m, at,
    /** Puts someone high over the sea, with this much on a line that is all there. */
    put(id: number, x: number, y: number, z: number, yaw: number, n = 0) {
      const s = at(id);
      s.b = P.newBody(x, y, z, yaw); s.kinds = Array.from({ length: n }, (_, i) => i % L.KINDS); s.b.n = n; s.trail.reset();
      m.tally.hung += n;
      for (let d = 90; d >= 0; d--) s.trail.push(x + Math.sin(yaw) * d, y, z + Math.cos(yaw) * d, 80);
      s.trail.hang(x, y, z, n, s.hang);
    },
    keys(id: number, k: Partial<P.Control>) { t.input(id, { seq: ++seq, ...P.IDLE, ...k }); },
  };
}
const HIGH = 250;
const all = (m: ReturnType<typeof setup>['m']) => m.pegs.filter(p => !p.wait).length + m.seats.list.reduce((n, s) => n + s.kinds.length, 0) + m.loose.length + m.tally.delivered + m.tally.lost;
type Got = Extract<G.Event, { e: 'cut' }>;

test('laundry is never made or lost but as the rules say', () => {
  for (const [robots, skill] of [[3, 1], [7, 2]]) {
    const t = testMatch(hungOutToDry, 1, { robots, skill, minutes: 2 }, { seed: robots });
    t.leave(1);
    for (let i = 0; i < 2 * 60 * 60 && t.m.phase.name !== 'over'; i++) { t.tick(); if (i % 20 === 0) assert.equal(all(t.m), t.m.tally.hung, `at ${t.time}`); }
    assert.equal(t.m.tally.delivered, t.m.seats.list.reduce((n, s) => n + s.score, 0));
    assert.ok(t.m.tally.wing + t.m.tally.pin > 2, 'cuts happen');
  }
});
test('flying along a line takes everything on it', () => {
  const { m, at, put, t } = setup(1), s = L.strung()[10], a = s.pegs[0], yaw = Math.atan2(-(s.b[0] - s.a[0]), -(s.b[2] - s.a[2]));
  put(1, a.x + Math.sin(yaw) * 12, a.y, a.z + Math.cos(yaw) * 12, yaw);
  t.run(1.4);
  assert.equal(at(1).kinds.length, L.PEGS); assert.deepEqual(at(1).kinds, s.pegs.map(p => p.kind)); assert.ok(s.pegs.every(p => m.pegs[p.id].wait > 0));
  const view = t.view() as G.View; assert.equal(view.pegs[10], '0'); assert.equal(view.players[0].kinds, at(1).kinds.join(''));
  t.run(G.REHANG + 1); assert.ok(m.pegs[s.pegs[0].id].wait === 0, 'and it is hung again');
});
test('a wing through a line drops everything behind the cut', () => {
  const { t, m, at, put } = setup(2);
  put(2, 0, HIGH, 480, 0, 10);
  // Across its line, about halfway along.
  put(1, -20, HIGH - 2, 480 + 6 + 2.2 * 5 - 18, -Math.PI / 2);
  const was = at(2).kinds.slice();
  t.run(0.8);
  const cut = (t.view() as G.View).events.find(e => e.e === 'cut') as Got;
  assert.deepEqual([cut.by, cut.on, cut.pin], [1, 2, false]);
  assert.ok(cut.n > 0 && cut.n < 10); assert.deepEqual(at(2).kinds, was.slice(0, 10 - cut.n));
  assert.equal(m.loose.length + at(1).kinds.length, cut.n); assert.equal(all(m), m.tally.hung);
});
test('your own line, and someone with a shield, can’t be cut', () => {
  const { t, at, put } = setup(2);
  put(2, 0, HIGH, 480, 0, 10); at(2).safe = 9;
  put(1, -20, HIGH - 2, 480, -Math.PI / 2, 12);
  t.run(0.8);
  assert.equal(at(2).kinds.length, 10); assert.equal(at(1).kinds.length, 12);
});
test('a pin cuts, unless they are rolling, and runs out', () => {
  const fire = (roll: boolean) => {
    const { t, at, put, keys } = setup(2);
    put(2, 0, HIGH, 440, 0, 12); put(1, 0, HIGH - 1, 515, 0);
    t.tick();
    if (roll) at(2).b.roll = P.ROLL_REST;
    keys(1, { fire: true }); t.run(0.5);
    return { n: at(2).kinds.length, pins: at(1).pins };
  };
  const hit = fire(false); assert.ok(hit.n < 12); assert.ok(hit.pins < G.PINS);
  assert.equal(fire(true).n, 12);
  const { t, at, put, keys } = setup(1); put(1, 0, HIGH, 500, 0);
  for (let i = 0; i < 130; i++) { keys(1, { fire: true }); t.tick(); }
  assert.equal(at(1).pins, 0); t.run(G.REPIN + 0.6); assert.ok(at(1).pins >= 1);
});
test('anyone can catch what falls, though whoever lost it has to wait', () => {
  const { t, m, at, put } = setup(2);
  put(1, 0, HIGH, 480, 0); put(2, 300, HIGH, 480, 0);
  m.tally.hung++; m.loose.push({ id: 900, kind: 2, x: 0, y: HIGH, z: 478, vx: 0, vz: 0, t: m.time, by: 1, rest: 0 });
  t.tick(2); assert.equal(at(1).kinds.length, 0);
  put(1, -300, HIGH, 480, 0); put(2, 0, HIGH, 480, 0); t.tick(2);
  assert.deepEqual(at(2).kinds, [2]); assert.equal(m.loose.length, 0);
});
test('what nobody catches is gone once it has lain a while', () => {
  const { t, m, put } = setup(1); put(1, 300, HIGH, 480, 0);
  m.tally.hung++; m.loose.push({ id: 900, kind: 2, x: 0, y: 20, z: 560, vx: 0, vz: 0, t: m.time, by: 0, rest: 0 });
  t.run(4); assert.equal(m.loose.length, 1); t.run(G.LIE + 2);
  assert.equal(m.loose.length, 0); assert.equal(m.tally.lost, 1);
});
test('the hoop counts everything on the line once, and an empty line counts for nothing', () => {
  const { t, at, put, m } = setup(1), s = L.spots()[m.hoop.at];
  put(1, s.x, s.y, s.z + 20, 0, 7); t.run(1);
  assert.deepEqual([at(1).score, at(1).kinds.length, m.tally.banks], [7, 0, 1]);
  assert.ok((t.view() as G.View).events.some(e => e.e === 'bank' && e.n === 7));
});
test('the hoop goes where it said it would', () => {
  const { t, m } = setup(1), { next } = m.hoop, v = t.view() as G.View;
  assert.equal(v.hoop.next, next); assert.notEqual(next, m.hoop.at);
  t.run(G.STAY + 0.1); assert.equal(m.hoop.at, next); assert.ok((t.view() as G.View).events.some(e => e.e === 'move'));
});
test('a crash drops the line, then they are back with a shield and a new life', () => {
  const { t, m, at, put } = setup(1);
  put(1, L.BRIDGE.x, L.BRIDGE.deck, L.BRIDGE.z + 12, 0, 6); t.run(0.5);
  assert.ok(at(1).out > 0); assert.equal(m.loose.length, 6); assert.equal(at(1).kinds.length, 0); assert.equal(t.own(1).me, null);
  assert.ok((t.view() as G.View).players[0].f & G.IS_OUT);
  t.run(G.OUT); assert.equal(at(1).out, 0); assert.ok(at(1).safe > 2); assert.equal(at(1).life, 2); assert.ok(t.own(1).me);
});
test('a match ends, and says who won or who tied', () => {
  const end = (...scores: number[]) => { const { t, m } = setup(2, { minutes: 2 }); m.seats.list.forEach((s, i) => { s.score = scores[i]; }); m.pegs.forEach(p => { p.wait = 999; }); m.seats.list.forEach(s => { s.kinds = []; }); m.phase.left = 0.1; t.run(G.OVER + 1); return m.result; };
  assert.equal(end(4, 1), 'p1 wins!'); assert.equal(end(3, 3), 'p1 and p2 tie!'); assert.equal(end(0, 0), 'Nobody delivered anything!');
});
test('someone alone gets robots, who fly, deliver and rarely crash', () => {
  const t = testMatch(hungOutToDry, 1, {}, { seed: 5 });
  assert.equal(t.m.seats.robots.length, 3);
  t.leave(1); t.until(m => m.phase.is('over'), 200);
  assert.ok(t.m.seats.robots.filter(s => s.score > 0).length >= 2, JSON.stringify(t.m.seats.list.map(s => s.score)));
  assert.ok(t.m.tally.crashes < 16, `${t.m.tally.crashes} crashes`);
  assert.equal(testMatch(hungOutToDry, 2).m.seats.robots.length, 0);
});
test('someone who drops out is flown by a robot, and who leaves gives their seat up', () => {
  const { t, m, at } = setup(2);
  t.leave(1); t.run(20); assert.ok(at(1).kinds.length + at(1).score + m.tally.delivered > 0);
  t.join(1); t.input(1, { seq: 1, ...P.IDLE }); t.tick(); assert.equal(t.own(1).ack, 1);
  const n = all(m); t.remove(2); assert.equal(m.seats.list.length, 1); assert.equal(all(m), n, 'what they had falls');
  const r = setup(2, { robots: 2 }); r.t.remove(2); assert.equal(r.m.seats.robots.length, 3);
  const { id } = r.t.join(); assert.ok(r.at(id)); assert.equal(r.m.seats.list.length, 4);
});
test('controls are brought within bounds, rubbish is dropped, and spectators are told nothing of anyone’s own', () => {
  const { t, at } = setup(1);
  t.input(1, { seq: 1, x: 99, y: 'x', boost: 1 }); t.tick();
  assert.deepEqual(at(1).k, { x: 1, y: 0, boost: false, fire: false, roll: false });
  for (const bad of [null, 7, 'x', [], {}, { seq: 'x' }, { seq: NaN }]) t.input(1, bad);
  t.tick(); assert.equal(t.own(1).ack, 1);
  const seen = t.watch(); assert.equal(seen.own.me, null); assert.ok(seen.view.trails && seen.view.loose, 'everything, for someone new');
  assert.equal((t.view() as G.View).trails, null);
});
test('views stay small', () => {
  const t = testMatch(hungOutToDry, 1, { robots: 7 }, { seed: 3 }); let most = 0, sum = 0, n = 0;
  t.leave(1); t.run(4); t.view();
  for (let i = 0; i < 1200; i++) { t.tick(2); const l = JSON.stringify(t.view()).length; most = Math.max(most, l); sum += l; n++; }
  assert.ok(sum / n < 1500, `${sum / n} on average`); assert.ok(most < 9000, `${most} at most`);
});
