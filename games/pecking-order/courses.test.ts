import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from './course.ts';
import * as E from './edit.ts';
import * as P from './physics.ts';
import { courses } from './courses/index.ts';
import { steer } from './bot.ts';
import { random } from '../../shared/music.ts';

const rules: P.Rules = { lap: 1, pass: true, bump: true, catchUp: false };
/** Races one bird down and returns the seconds it took, or Infinity, and how often it had to be rescued. */
function race(c: C.Course, skill: number | null) {
  const r = C.route(c), b = P.newBird(1, c.middle(C.START), C.START);
  let t = 0, rescues = 0;
  for (; t < 300 && b.life === 'run'; t += 1 / 60) { P.step(c, [b], () => (skill === null ? P.IDLE : steer(c, r, b, skill)), t, 1 / 60, rules); if (P.rescue(r, b)) rescues++; }
  return { t: b.life === 'in' ? t : Infinity, rescues };
}
/** The meanest editor there could be: tries to wall off every row, then fills what's left with everything else. */
function vandalize(c: C.Course, seed: number, tries: number): C.Course {
  const r = random(seed);
  for (let i = 0; i < tries; i++) {
    const brush = r() < 0.6 ? 'hedge' : E.BRUSHES[Math.floor(r() * E.BRUSHES.length)], y = C.SAFE_START + r() * (c.length - C.SAFE_START - C.SAFE_END), x = c.middle(y) + (r() * 2 - 1) * c.half(y), a = r() * 7;
    const pts: C.Pt[] = [];
    for (let k = 0; k < 24; k++) { const p: C.Pt = [x + Math.cos(a) * k * 0.6, y + Math.sin(a + (r() < 0.3 ? 0.4 : 0)) * k * 0.6]; if (E.drawable(c, ...p)) pts.push(p); else break; }
    const s = E.clean(c, brush, pts), next = s && E.tryEdit(c, s, 0, 1);
    if (next) c = C.build(c.def, next);
  }
  return c;
}

test('course names are unique', () => assert.equal(new Set(courses.map(c => c.name)).size, courses.length));
for (const def of courses) {
  test(`${def.name}: well formed and finishable as it comes`, () => {
    const c = C.build(def);
    assert.ok(C.route(c).ok);
    assert.ok(C.THEMES.includes(def.theme));
    for (const s of c.strokes) for (const [x, y] of s.pts) assert.ok(Math.abs(x - c.middle(y)) <= c.half(y) + 0.5 && y > C.START + 6 && y < c.length - 4, `${s.kind} at ${y}`);
    for (const r of c.rocks) assert.ok(Math.abs(r.x - c.middle(r.y)) <= c.half(r.y) && r.y > C.START + 8, `rock at ${r.y}`);
  });
  test(`${def.name}: simulated chickens of any skill get down, and good ones are quick about it`, () => {
    const good = race(C.build(def), 1);
    assert.ok(good.t < 32 && good.rescues === 0, JSON.stringify(good));
    assert.ok(race(C.build(def), 0.5).t < 45);
    assert.ok(race(C.build(def), null).t < 80, 'even with nobody steering');
  });
  test(`${def.name}: still finishable after the worst editing`, () => {
    for (const seed of [1, 2]) {
      const c = vandalize(C.build(def), seed, 45), r = C.route(c);
      assert.ok(r.ok);
      assert.ok(race(c, 1).t < 200); assert.ok(race(c, null).t < 300);
    }
  });
  test(`${def.name}: no hedge can close it, in one stroke or many`, () => {
    let c = C.build(def), refused = 0;
    for (let pass = 0; pass < 4; pass++) for (const at of [0.35, 0.5, 0.65]) {
      const y = Math.round(c.length * at), x0 = c.middle(y) - c.half(y), n = Math.ceil((c.half(y) * 2) / 2.5);
      for (let i = 0; i < n; i++) {
        const pts = Array.from({ length: 10 }, (_, k): C.Pt => [x0 + i * 2.5 + k * 0.6, y]).filter(p => E.drawable(c, ...p)), s = E.clean(c, 'hedge', pts), next = s && E.tryEdit(c, s, 1, 2);
        if (next) c = C.build(def, next); else if (s) refused++;
      }
    }
    assert.ok(refused > 0); assert.ok(C.route(c).ok); assert.ok(race(c, 1).t < 200);
  });
}

const c = C.build(courses[0]), line = (n: number, y = 100, gap = 0.6): [number, number][] => Array.from({ length: n }, (_, i) => [c.middle(y) - 5 + i * gap, y]);
test('a route never climbs: a hill only passable by going back up is refused', () => {
  const def: C.CourseDef = { ...courses[0], strokes: [], rocks: [], bales: [], edge: [[0, 0, 6]] };
  // A wall with its only gap at the top of a pocket, reached by running down past it and back.
  const hedges: C.Stroke[] = [
    { kind: 'hedge', by: 0, lap: 0, pts: C.dense([[-6, 60], [2, 60]]) }, { kind: 'hedge', by: 0, lap: 0, pts: C.dense([[2, 60], [2, 72]]) },
    { kind: 'hedge', by: 0, lap: 0, pts: C.dense([[6, 80], [-2, 80]]) }, { kind: 'hedge', by: 0, lap: 0, pts: C.dense([[-2, 80], [-2, 66]]) },
  ];
  assert.equal(C.route(C.build(def, hedges.slice(0, 3))).ok, true);
  assert.equal(C.route(C.build(def, hedges)).ok, false);
});
test('strokes that make no sense are refused', () => {
  const bad: unknown[] = [null, 5, 'x', [], {}, [[1]], [[1, 2, 3], [1, 2]], [[NaN, 50], [1, 50]], [['0', '50'], ['3', '50']], [[Infinity, 50], [1, 50]], line(1), line(2), Array(33).fill([0, 100]), [[0, 100], [0, 1e9]], line(9, 5), line(9, c.length - 2), [[200, 100], [205, 100]], line(40)];
  for (const pts of bad) assert.equal(E.clean(c, 'hedge', pts), null, JSON.stringify(pts));
  for (const brush of ['__proto__', 'rock', null, 0, {}]) assert.equal(E.clean(c, brush, line(9)), null);
});
test('a stroke is cut off at its brush\'s reach', () => {
  for (const brush of E.BRUSHES) {
    const s = E.clean(c, brush, Array.from({ length: 30 }, (_, i) => [c.middle(100), 60 + i * 1.2]))!;
    assert.ok(Math.abs(E.lengthOf(s.pts) - E.REACH[brush]) < 1e-6, brush);
  }
  const far = E.clean(c, 'mud', [[c.middle(100), 100], [c.middle(100), 180]])!;
  assert.ok(E.lengthOf(far.pts) <= E.REACH.mud + 1e-6);
});
test('the rake clears what it passes over and leaves the rest', () => {
  const mud = E.apply([], E.clean(c, 'mud', line(16))!, 1, 2), raked = E.apply(mud, { brush: 'rake', pts: [[c.middle(100), 98], [c.middle(100), 102]] }, 2, 3);
  assert.equal(mud.length, 1); assert.equal(raked.length, 2);
  assert.ok(raked.every(s => s.kind === 'mud' && s.by === 1 && s.pts.length > 1));
  assert.equal(E.apply(mud, { brush: 'rake', pts: [[c.middle(100), 120], [c.middle(100), 124]] }, 2, 3).length, 1);
});
test('the farmer always finds something to draw', () => {
  for (const def of courses) for (let i = 0; i < 10; i++) { const k = C.build(def), s = E.farmer(k, random(i + 1)); assert.ok(s && E.tryEdit(k, s, 0, 1)); }
});
