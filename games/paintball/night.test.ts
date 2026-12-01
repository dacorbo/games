import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from './rules.ts';
import * as K from './protocol.ts';
import * as P from './physics.ts';
import { PaintballMatch, paintball } from './match.ts';
import { Kit } from './kit.ts';
import { MAPS, worldOf } from './maps/index.ts';
import { inside } from './bake.ts';
import { byDay, falls, glows } from './night.ts';
import { plain, visible } from './robot.ts';
import { testMatch } from '../../kit/testing/match.ts';

const E = -Math.PI / 2;
function setup(change: Partial<G.Settings> = {}, f: (k: Kit) => void = () => {}) {
  const k = new Kit({ name: 't', w: 64, d: 56 });
  k.zone(0, 0, 20, 6, 6);
  for (let i = 0; i < 8; i++) { k.spawn(0, -28, -14 + i * 4); k.spawn(1, 28, -14 + i * 4); }
  f(k);
  const w = k.done(), t = testMatch({ ...paintball, start: ctx => new PaintballMatch({ ...ctx, settings: ctx.settings as G.Settings }, w, () => 0.4) }, 2, { map: 0, mode: 1, robots: 0, time: 1, ...change }), { m } = t;
  while (m.phase.is('ready')) t.tick();
  let seq = 0;
  const go = (b: number, ticks = 1) => { for (let i = 0; i < ticks; i++) { m.input(1, { a: 'run', k: [K.pack(++seq, K.tidy({ ...K.IDLE, b, yaw: E }))] }); t.tick(); } };
  const put = (id: number, x: number, z: number) => { const p = m.find(id)!; p.body = P.newBody(x, 0, z); p.body.ground = true; p.trail = []; p.shield = 0; p.yaw = E; return p; };
  const flags = () => m.view().players.find(p => p.id === 1)!.f & (K.SHINING | K.PEERING);
  return { w, m, go, put, flags };
}

test('a flashlight shows, as does the light of a standard gun being looked down, and binoculars and a scope show no light', () => {
  const { go, flags, m } = setup(), p = m.find(1)!, is = (b: number, f: number) => { go(b); assert.equal(flags(), f); };
  is(0, 0);
  is(K.LIGHT, K.SHINING);
  is(K.ZOOM, K.SHINING);
  is(K.ZOOM | K.holding(G.THERMAL), K.PEERING);
  is(K.ZOOM | K.LIGHT | K.holding(G.THERMAL), K.PEERING | K.SHINING);
  is(K.ZOOM | K.holding(G.SENTRY), 0);
  p.marker.reload = 50; is(K.ZOOM, 0); p.marker.reload = 0;
  p.fresh = true; is(K.ZOOM | K.holding(G.SNIPER), 0); assert.equal(p.marker.gun, G.SNIPER);
});
test('by day nobody has any of it', () => {
  const { go, flags } = setup({ time: 0 });
  go(K.LIGHT | K.ZOOM); assert.equal(flags(), 0);
  go(K.ZOOM | K.holding(G.THERMAL)); assert.equal(flags(), 0);
});
test('nothing is fired, thrown or placed with the binoculars, or with items there are none of', () => {
  const { m, go, put } = setup(), p = put(1, 0, 0);
  p.grenades = p.sentries = 1;
  for (const i of [4, 5, 6, 7]) go(K.FIRE | K.USE | K.holding(i as G.Item), 3);
  assert.deepEqual([m.balls.length, m.nades.length, m.sentries.length, p.marker.ammo], [0, 0, 0, G.HOPPER]);
});
test('a beam falls on what is in front of it and near enough, and not through a wall', () => {
  const { w } = setup({}, k => k.box(0.4, 3, 4, '#fff', 10, 0, 0)), l = { x: 0, y: 1.65, z: 0, yaw: E, pitch: 0 };
  assert.ok(falls(w, l, 8, 1, 0) && falls(w, l, 8, 1, 5));
  assert.ok(!falls(w, l, 12, 1, 0) && !falls(w, l, -3, 1, 0) && !falls(w, l, 2, 1, 8) && !falls(w, l, G.BEAM_FAR + 1, 1, 8));
});
test('robots make someone out at night only close by, under a lamp, in a beam, or by a light of their own', () => {
  const { m, put } = setup({}, k => k.post(12, 10, 's')), a = put(1, -8, 0), b = put(2, 8, 0), far = () => visible(m, a, b, 31);
  assert.ok(plain(m, a, b));
  assert.equal(far(), G.DARK_NEAR);
  b.lit = true; assert.equal(far(), 31); b.lit = false;
  a.lit = true; assert.equal(far(), 31); a.lit = false;
  put(2, 12.5, 11.2); assert.equal(far(), 31);
  const day = setup({ time: 0 }); assert.equal(visible(day.m, day.put(1, -8, 0), day.put(2, 8, 0), 31), 31);
});
test('every map has lanterns that are lit only at night and hang in the open', () => {
  MAPS.forEach((_, i) => {
    const w = worldOf(i), all = w.lamps.filter(l => l.night);
    assert.ok(all.length >= 30, w.name);
    for (const q of all) assert.ok(!inside(w, q.x, q.y, q.z), `${w.name}: ${q.x}, ${q.y}, ${q.z}`);
    assert.equal(byDay(w).lamps.length, w.lamps.length - all.length);
    assert.ok(all.some(l => glows(w, l.x, l.y - 1, l.z)));
  });
});
