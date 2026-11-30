import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import * as P from './physics.ts';
import * as R from './robot.ts';
import * as T from './track.ts';
import { tracks } from './tracks/index.ts';
import { NAMES } from './tracks/names.ts';

test('the settings name the tracks in order', () => assert.deepEqual(NAMES, tracks.map(t => t.name)));

test('browsers are never given the tracks', () => {
  const seen = new Set<string>(), visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const [, kind, to] of readFileSync(file, 'utf8').matchAll(/^(import type|import|export).*? from '(\.[^']+\.ts)'/gms)) if (kind !== 'import type') visit(join(dirname(file), to));
  };
  visit(join(import.meta.dirname, 'client.ts'));
  assert.ok(seen.size > 8);
  assert.deepEqual([...seen].filter(f => f.includes('/tracks/')).map(f => f.split('/').at(-1)), ['names.ts']);
});

for (const def of tracks) for (const mirror of [false, true]) test(`${def.name}${mirror ? ', mirrored' : ''}`, () => {
  const t = T.build(def, mirror), road = t.strips[0].pts as T.Sample[];
  assert.ok(t.length > 700 && t.length < 1300, `${t.length} m around`);
  for (let s = 0; s < t.length; s += 3) assert.ok(Math.abs(T.bend(t, s)) < 1 / 13, `too tight at ${Math.round(s)} m`);
  for (const a of road) for (const b of road) if (Math.abs(T.gap(a.s, b.s, t.length)) > 60) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 2 * (T.HALF + T.SHOULDER) + 8, `too close at ${Math.round(a.s)} and ${Math.round(b.s)} m`);
  road.forEach((a, i) => { const b = road[(i + 1) % road.length]; assert.ok(Math.abs(b.z - a.z) / T.STEP < 0.32, `too steep at ${Math.round(a.s)} m`); });
  for (const [kind, x, y] of def.landmarks) assert.ok(T.locate(t, mirror ? -x : x, y)!.off > 12, `the ${kind} is in the way`);
  const main = { ...t, strips: [t.strips[0]] };
  t.strips.slice(1).forEach((st, i) => {
    const e = T.ends(t, i + 1), along = T.gap(e.from, e.to, t.length);
    assert.ok(along > 40 && (st.pts.length - 1) * T.STEP < along - 8, `shortcut ${i + 1} isn't shorter`);
    const out = (st.pts as T.Sample[]).map(p => T.locate(main, p.x, p.y)!.off > 2);
    assert.ok(out.lastIndexOf(true) - out.indexOf(true) + 1 === out.filter(Boolean).length, `shortcut ${i + 1} crosses the road`);
  });
  // A robot can take every way around, and no car it drives is ever somewhere odd.
  for (let lane = 0; lane < t.strips.length; lane++) {
    const p = T.spot(t, 2), c = P.newCar(0, p.x, p.y, Math.atan2(p.tx, p.ty), p.z), mood = { ...R.newMood(), lane };
    let prog = 2, s = 2, ticks = 0, took = false;
    for (; prog < t.length && ticks < 60 * 80; ticks++) {
      P.step(t, [c], () => R.drive(t, c, mood, 40, 1, 0), [], 1 / 60);
      const w = T.locate(t, c.x, c.y)!, d = T.gap(s, w.s, t.length);
      assert.ok(Math.abs(d) < 12, `the lap jumps ${d.toFixed(1)} m at ${Math.round(s)}`);
      assert.ok(w.off < 5 && Math.abs(c.v) < 40 && Number.isFinite(c.x + c.y + c.z + c.m));
      s = w.s; prog += d; took ||= w.strip === lane;
    }
    assert.ok(prog >= t.length && took, `a robot got ${Math.round(prog)} m around by way ${lane}`);
  }
});

test('a driver is only sent the road they can see, ahead and in the mirror', () => {
  const t = T.build(tracks[0]), p = T.spot(t, 200), m = Math.atan2(p.tx, p.ty), got = T.glimpse(t, p.x, p.y, m, 30);
  assert.ok(got.length > 8 && got.length < 40);
  for (const [, , x, y] of got) assert.ok(Math.hypot(x - p.x, y - p.y) < 30.1);
  for (const [, , x, y] of got) assert.ok((x - p.x) * p.tx + (y - p.y) * p.ty > -T.BEHIND - 0.1);
  const part = T.partial(t.length, t.strips[0].pts.length, got, []), a = T.locate(t, p.x + 1, p.y + 1)!, b = T.locate(part, p.x + 1, p.y + 1)!;
  assert.ok(Math.abs(a.side - b.side) < 0.05 && a.i === b.i && Math.abs(a.s - b.s) < 0.1);
});
