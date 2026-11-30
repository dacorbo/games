import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from './rules.ts';
import * as K from './protocol.ts';
import * as P from './physics.ts';
import { PaintballMatch, paintball } from './match.ts';
import { Kit } from './kit.ts';
import { testMatch } from '../../kit/testing/match.ts';
import type { World } from './world.ts';

const E = -Math.PI / 2;
const yard = (f: (k: Kit) => void = () => {}): World => {
  const k = new Kit({ name: 't', w: 64, d: 56 });
  k.zone(0, 0, 20, 6, 6);
  for (let i = 0; i < 8; i++) { k.spawn(0, -28, -14 + i * 4); k.spawn(1, 28, -14 + i * 4); }
  f(k);
  return k.done();
};
function setup(change: Partial<G.Settings> = {}, w = yard(), n = 2) {
  const t = testMatch({ ...paintball, start: ctx => new PaintballMatch({ ...ctx, settings: ctx.settings as G.Settings }, w, () => 0.4) }, n, { map: 0, mode: 1, robots: 0, ...change }), { m } = t;
  while (m.phase.is('ready')) t.tick();
  let seq = 0;
  const go = (ks: Record<number, Partial<K.Control>> = {}, ticks = 1) => { for (let i = 0; i < ticks; i++) { seq++; for (const p of m.players) m.input(p.id, { a: 'run', k: [K.pack(seq, K.tidy({ ...K.IDLE, yaw: p.yaw, ...ks[p.id] }))] }); t.tick(); } };
  const put = (id: number, x: number, z: number) => { const p = m.find(id)!; p.body = P.newBody(x, 0, z); p.body.ground = true; p.trail = []; p.shield = 0; p.alive = true; p.back = 0; p.hurt = 0; return p; };
  return { m, go, put, t };
}
const use = (item: G.Item) => K.USE | K.holding(item);

test('the sniper is faster, flatter and slower to fire, and each gun keeps its own ammo and wait', () => {
  const w = yard(), drop = (gun: G.Gun) => { const b = P.shot(0, 1.65, 0, E, 0, 1, 1, gun); let n = 0; while (b.x < 20) { P.stepBall(w, b); n++; } return { n, y: b.y }; };
  const a = drop(G.MARKER), b = drop(G.SNIPER);
  assert.ok(b.n < a.n / 2 && 1.65 - b.y < (1.65 - a.y) / 4);
  const m = P.newMarker(), snipe = { ...K.IDLE, b: K.FIRE | K.holding(G.SNIPER) }, at: number[] = [];
  P.trigger(m, { ...K.IDLE, b: K.FIRE });
  for (let i = 0; i < 400 && at.length < 2; i++) if (P.trigger(m, snipe)) at.push(i);
  assert.deepEqual([at[0], at[1] - at[0], m.ammo, m.spare], [G.SWAP_TICKS, G.GUNS[G.SNIPER].fire, 3, G.HOPPER - 1]);
  // Away and back again is no quicker than waiting.
  for (let i = 0; i < 5; i++) P.trigger(m, K.IDLE);
  assert.ok(m.gun === G.MARKER);
  P.trigger(m, snipe); assert.equal(m.cool, G.GUNS[G.SNIPER].fire - 6);
});

test('five in a row earn a grenade, forty a sentry, and being splatted costs only the streak', () => {
  const { m, go, put } = setup({ goal: 0 });
  const splat = (a: number, b: number) => { const p = put(a, 10, 0); p.marker = P.newMarker(); put(b, 13, 0); go({ [a]: { b: K.FIRE, yaw: E } }); go({}, 12); };
  for (let i = 0; i < 4; i++) splat(1, 2);
  assert.deepEqual(m.viewFor(1).kit, { streak: 4, grenades: 0, sentries: 0 });
  for (let i = 0; i < 6; i++) splat(1, 2);
  assert.deepEqual(m.viewFor(1).kit, { streak: 10, grenades: 2, sentries: 0 });
  for (let i = 0; i < 30; i++) splat(1, 2);
  assert.deepEqual(m.viewFor(1).kit, { streak: 40, grenades: 8, sentries: 1 });
  splat(2, 1);
  assert.deepEqual(m.viewFor(1).kit, { streak: 0, grenades: 8, sentries: 1 });
});

test('a grenade splats everyone near it who is in the open, whatever it takes, and not its thrower', () => {
  const { m, go, put } = setup({ hits: 3 }, yard(k => k.box(0.4, 3, 6, '#fff', 14, 0, 0)), 3);
  const p = put(1, 4, 0); put(2, 12, 2); put(3, 15.5, 0); p.grenades = 1;
  go({ 1: { b: use(G.GRENADE), yaw: E } });
  assert.deepEqual([m.nades.length, p.grenades], [1, 0]);
  go({ 1: { b: use(G.GRENADE), yaw: E } }, 1); assert.equal(m.nades.length, 1);
  go({}, G.FUSE);
  assert.deepEqual([m.nades.length, m.find(1)!.alive, m.find(2)!.alive, m.find(3)!.alive], [0, true, false, true]);
  assert.equal(p.splats, 1);
  const { events } = m.view();
  assert.ok(events.some(e => e.e === 'boom') && events.some(e => e.e === 'paint') && events.some(e => e.e === 'out'));
});

test('nothing is thrown or placed by those who have none, or who hold something else', () => {
  const { m, go, put } = setup(), p = put(1, 4, 0);
  for (const i of [0, 1, 2, 3] as const) go({ 1: { b: use(i) } });
  p.grenades = p.sentries = 1;
  go({ 1: { b: use(G.MARKER) } });
  assert.deepEqual([m.nades.length, m.sentries.length], [0, 0]);
  go({ 1: { b: K.FIRE | K.holding(G.GRENADE) } }); assert.equal(m.balls.length, 0);
});

test('a sentry shoots enemies in its arc and range and no others, and its splats add to the streak', () => {
  const at = (x: number, z: number, team = false) => {
    const { m, go, put } = setup(team ? { mode: 0 } : {}), p = put(1, -2, 0), q = put(2, x, z);
    if (team) q.team = p.team;
    p.sentries = 1;
    go({ 1: { b: use(G.SENTRY), yaw: E } });
    assert.deepEqual([m.sentries.length, p.sentries], [1, 0]);
    put(1, -20, 20);
    let least = 9, most = -9;
    for (let i = 0; i < 100; i++) { go(); for (const s of m.sentries) { least = Math.min(least, s.aim - E); most = Math.max(most, s.aim - E); } }
    assert.ok(least >= -G.SENTRY_ARC - 1e-9 && most <= G.SENTRY_ARC + 1e-9);
    return [q.outs, p.splats, p.streak];
  };
  assert.deepEqual(at(10, 0), [1, 1, 1]);
  assert.deepEqual(at(10, 3), [1, 1, 1]);
  assert.deepEqual(at(10, 6), [0, 0, 0]);
  assert.deepEqual(at(-8, 0), [0, 0, 0]);
  assert.deepEqual(at(24, 0), [0, 0, 0]);
  assert.deepEqual(at(10, 0, true), [0, 0, 0]);
});

test('a sentry needs room, lasts, and goes when its owner does', () => {
  const wall = setup({}, yard(k => k.box(0.4, 3, 6, '#fff', 5, 0, 0))), p = wall.put(1, 4, 0);
  p.sentries = 1; wall.go({ 1: { b: use(G.SENTRY), yaw: E } });
  assert.deepEqual([wall.m.sentries.length, p.sentries], [0, 1]);
  const a = setup({}, yard(), 3); a.put(1, 4, 0).sentries = 1; a.go({ 1: { b: use(G.SENTRY), yaw: E } });
  a.go({}, G.ticks(120)); assert.equal(a.m.sentries.length, 1);
  a.t.remove(1); a.go(); assert.equal(a.m.sentries.length, 0);
});
