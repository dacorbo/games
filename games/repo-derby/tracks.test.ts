import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from './rules.ts';
import * as P from './physics.ts';
import * as T from './track.ts';
import { Bot } from './bot.ts';
import { tracks } from './tracks/index.ts';
import { random } from '../../shared/music.ts';

const rules = G.rulesFor(G.defaults());
test('there are several tracks, with names of their own', () => { assert.ok(tracks.length >= 3); for (const k of ['name', 'theme'] as const) assert.equal(new Set(tracks.map(t => t[k])).size, tracks.length); });
for (const def of tracks) {
  const c = T.build(def), edge = c.half + T.SHOULDER;
  test(`${def.name}: a closed loop that never meets itself, with corners that can be driven`, () => {
    assert.ok(c.length > 450 && c.length < 850, `${c.length}`); assert.ok(T.THEMES.includes(def.theme));
    for (let i = 0; i < c.n; i++) {
      assert.ok(Math.hypot(c.X[i] - c.X[(i + 1) % c.n], c.Y[i] - c.Y[(i + 1) % c.n]) < 1.2);
      assert.ok(Math.abs(T.bend(c, i * c.step)) < 1 / 11, `corner at ${i / c.n}`); assert.ok(Math.abs(T.slope(c, i * c.step)) < 0.2);
      for (let k = i + 60; k < c.n && k < i + c.n - 60; k += 2) assert.ok(Math.hypot(c.X[i] - c.X[k], c.Y[i] - c.Y[k]) > edge * 2 + 6, `${i / c.n} meets ${k / c.n}`);
    }
  });
  test(`${def.name}: finding a spot again gives the same spot`, () => { for (let s = 0; s < c.length; s += 7.3) for (const off of [-7, 0, 7]) { const p = T.spot(c, s, off), q = T.locate(c, p.x, p.y, s + 5); assert.ok(Math.abs(T.gap(c, s, q.s)) < 1 && Math.abs(q.off - off) < 0.35, `${s} ${off}: ${q.s} ${q.off}`); } });
  test(`${def.name}: everything is on the road, with room to get by, and clear of the start`, () => {
    for (const p of [...c.strips, ...c.ramps, ...c.oil, ...c.mud, ...c.posts]) { assert.ok(Math.abs(p.off) < c.half); assert.ok(Math.abs(T.gap(c, 0, p.s)) > 12 || p.s > 12); }
    for (const p of c.posts) assert.ok(Math.max(c.half - p.off, c.half + p.off) > 5);
    for (const r of c.ramps) assert.ok(Math.abs(r.off) + r.wide / 2 <= c.half + 0.3);
    for (const m of c.magnets) { assert.ok(m.reach < c.half + T.SHOULDER); for (const p of c.posts) assert.ok(Math.abs(T.gap(c, m.s, p.s)) > 10); }
  });
  for (const skill of [0, 1, 2]) test(`${def.name}: a robot of skill ${skill} finds the wreck and hauls it round`, () => {
    const w: P.World = { t: 0, trucks: [P.newTruck(1)], wreck: P.newWreck() }, bot = new Bot(skill, 1, random(skill + 5));
    P.putTruck(c, w.trucks[0], -5, 0); P.put(c, w.wreck, G.START, 0);
    let t = 0, rescues = 0;
    for (; t < 150 && !w.trucks[0].laps; t += 1 / 60) for (const h of P.step(c, w, () => bot.next(c, w, w.trucks[0], 1 / 60), 1 / 60, { ...rules, keep: 'all' })) if (h.e === 'rescue') rescues++;
    assert.ok(w.trucks[0].laps === 1 && rescues < 4, `${t} s, ${rescues} rescues, ${w.trucks[0].hauled / c.length} hauled`);
  });
}
