import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from './rules.ts';
import * as K from './protocol.ts';
import * as P from './physics.ts';
import * as Gear from './gear.ts';
import { Kit } from './kit.ts';
import * as N from './nav.ts';
import { PaintballMatch, paintball } from './match.ts';
import { MAPS, worldOf } from './maps/index.ts';
import { baseAt } from './world.ts';
import { testMatch } from '../../kit/testing/match.ts';

const E = -Math.PI / 2;
const yard = () => { const k = new Kit({ name: 't', w: 64, d: 56 }); k.zone(0, 0, 20, 6, 6); k.base(0, -20, 0, 'e'); k.base(1, 20, 0, 'w'); return k.done(); };
function setup(change: Partial<G.Settings> = {}, n = 2) {
  const w = yard(), t = testMatch({ ...paintball, start: ctx => new PaintballMatch({ ...ctx, settings: ctx.settings as G.Settings }, w, () => 0.4) }, n, { map: 0, robots: 0, mode: G.TEAM_BATTLE, ...change }), { m } = t, seq = new Map<number, number>();
  const go = (ks: Record<number, Partial<K.Control>> = {}, ticks = 1) => { for (let i = 0; i < ticks; i++) { for (const p of m.players) { const s = (seq.get(p.id) ?? 0) + 1; seq.set(p.id, s); m.input(p.id, { a: 'run', k: [K.pack(s, K.tidy({ ...K.IDLE, yaw: p.yaw, b: K.holding(p.marker.gun), ...ks[p.id] }))] }); } t.tick(); } };
  const put = (p: (typeof m.players)[number], x: number, z: number) => { p.body = P.newBody(x, 0, z, p.team); p.body.ground = true; p.trail = []; p.shield = 0; return p; };
  return { w, m, go, put, t };
}
const play = (s: ReturnType<typeof setup>) => { while (s.m.phase.is('ready')) s.go(); };

test('every map has a base for each side, all spawns are in it, and its own can walk out without the other getting in', () => {
  MAPS.forEach((_, i) => {
    const w = worldOf(i), nav = N.buildNav(w), hill = N.nodeAt(nav, w.zone.x, w.zone.y, w.zone.z);
    assert.deepEqual([...new Set(w.bases.map(b => b.side))].sort(), [0, 1]);
    for (const s of w.spawns) {
      assert.equal(baseAt(w, s.x, s.y, s.z)?.side, s.side, w.name);
      const go = (side: number) => { const it = N.pathSteps(nav, N.nodeAt(nav, s.x, s.y, s.z), hill, undefined, side); for (;;) { const r = it.next(); if (r.done) return r.value; } };
      assert.ok(go(s.side), w.name);
      // However hard they run at it, from every side.
      for (let a = 0; a < 12; a++) {
        const q = baseAt(w, s.x, s.y, s.z)!, cx = (q.x0 + q.x1) / 2, cz = (q.z0 + q.z1) / 2, b = P.newBody(cx + Math.sin(a * 0.52) * 9, q.y0, cz + Math.cos(a * 0.52) * 9, 1 - s.side);
        if (Math.abs(b.x) > w.w / 2 - G.EDGE || Math.abs(b.z) > w.d / 2 - G.EDGE || !P.fits(w, b.x, b.y, b.z) || baseAt(w, b.x, b.y, b.z)) continue;
        for (let t = 0; t < 200; t++) { P.step(w, b, K.tidy({ ...K.IDLE, fwd: 1, b: t % 40 < 5 ? K.JUMP : 0, yaw: Math.atan2(b.x - cx, b.z - cz) })); assert.ok(!baseAt(w, b.x, b.y, b.z), `${w.name}: got in at ${b.x}, ${b.z}`); }
      }
    }
  });
});

test('a doorway lets its own side through, and without teams everyone', () => {
  const w = yard(), q = w.bases[1];
  for (const [side, through] of [[1, true], [0, false], [G.SOLO, true]] as const) {
    const b = P.newBody(q.x0 - 3, 0, -2.6, side);
    for (let t = 0; t < 60; t++) P.step(w, b, K.tidy({ ...K.IDLE, fwd: 1, yaw: E }));
    assert.equal(!!baseAt(w, b.x, b.y, b.z), through);
  }
});

test('paint and grenades go neither in nor out, and walls still take paint', () => {
  const w = yard(), q = w.bases[1], fly = (x: number, z: number, yaw: number) => { const b = P.shot(x, 1.6, z, yaw, 0, 1, 1, G.SNIPER); for (;;) { const r = P.stepBall(w, b); if (r) return { r, x: b.x }; } };
  const into = fly(q.x0 - 4, -2.6, E), out = fly(q.x0 + 2, -2.6, -E);
  for (const s of [into, out]) { assert.equal(s.r, 'gone'); assert.ok(Math.abs(s.x - q.x0) < 1e-6); }
  assert.ok(fly(q.x0 - 4, -4.1, E).r !== 'gone');
  for (const [x, yaw, inside] of [[q.x0 - 3, E, false], [q.x0 + 2, -E, true]] as const) {
    const n = Gear.toss(P.newBody(x, 0, -2.6), K.tidy({ ...K.IDLE, yaw, pitch: -0.2 }), 1, 1);
    while (!Gear.stepNade(w, n)) assert.equal(!!baseAt(w, n.x, 0, n.z), inside);
  }
  assert.equal(Gear.placeFor(w, { ...P.newBody(q.x0 - 0.8, 0, -2.6), ground: true }, E), null);
});

test('nobody is hurt in a base, with or without teams, and what is left of the shield waits for them to leave', () => {
  for (const mode of [G.TEAM_BATTLE, G.FREE_FOR_ALL]) {
    const s = setup({ mode }); play(s);
    const [a, b] = s.m.players, q = s.w.bases[(b.team as number) === 0 ? 0 : 1];
    s.put(a, 0, 0); s.put(b, (q.x0 + q.x1) / 2, 0);
    s.m.nades.push({ id: 900, by: a.id, x: q.x0 - 0.3, y: 0.5, z: -2.6, vx: 0, vy: 0, vz: 0, t: 1 });
    b.body.z = -2.6; b.body.x = q.x0 + 0.5; s.go({}, 3);
    assert.ok(b.alive);
    b.shield = 50; s.go({}, 30); assert.equal(b.shield, 50);
    s.go({ [b.id]: { b: K.FIRE } }); assert.equal(b.shield, 50);
    b.body = P.newBody(0, 0, 10, b.team); s.go({}, 10); assert.ok(b.shield < 50);
  }
});

test('a gun is chosen in the countdown, in the base until leaving it, and while out, and not otherwise', () => {
  const s = setup(), [a, b] = s.m.players, pick = (g: G.Gun, n = 1) => s.go({ [a.id]: { b: K.holding(g) } }, n);
  pick(G.SNIPER); assert.deepEqual([a.marker.gun, s.m.viewFor(a.id).pick], [G.SNIPER, 1]);
  play(s);
  pick(G.STANDARD); assert.equal(a.marker.gun, G.STANDARD);
  s.put(a, 0, 0); s.go(); assert.equal(s.m.viewFor(a.id).pick, undefined);
  pick(G.SNIPER, 3); assert.equal(a.marker.gun, G.STANDARD);
  s.put(b, -3, 0); s.go({}, 2); s.put(b, -3, 0); s.go({ [b.id]: { b: K.FIRE, yaw: E } }); s.go({}, 12);
  assert.ok(!a.alive);
  pick(G.SNIPER); assert.equal(s.m.viewFor(a.id).gun, G.SNIPER);
  for (let i = 0; i < 400 && !a.alive; i++) pick(G.SNIPER);
  assert.ok(a.alive && (a.marker.gun as number) === G.SNIPER && a.marker.ammo === G.GUNS[G.SNIPER].hopper);
  // Once they fire there is no going back, even without leaving.
  s.go({ [a.id]: { b: K.FIRE | K.holding(G.SNIPER) } }); pick(G.STANDARD); assert.equal(a.marker.gun, G.SNIPER);
});
