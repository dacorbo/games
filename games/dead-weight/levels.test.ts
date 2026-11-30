import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from './physics.ts';
import * as G from './rules.ts';
import { THEMES, type Level } from './level.ts';
import { levels } from './levels/index.ts';
import { HaulMatch } from './match.ts';
import { Crew, fits } from './robot.ts';
import { COLORS } from '../../shared/protocol.ts';
import { Music } from '../../shared/server/music.ts';

/** Half squares a mover can walk to from a point. */
function reachable(c: P.Course, [x, y]: readonly [number, number]) {
  const open = (i: number, j: number) => {
    const px = i / 2, py = j / 2, r = P.MOVER;
    for (const [a, b] of [[r, 0], [-r, 0], [0, r], [0, -r], [r * 0.7, r * 0.7], [r * 0.7, -r * 0.7], [-r * 0.7, r * 0.7], [-r * 0.7, -r * 0.7]]) if (c.solid(Math.floor(px + a), Math.floor(py + b))) return false;
    return c.posts.every(q => Math.hypot(q[0] - px, q[1] - py) > P.POST + r);
  };
  const seen = new Set([`${x * 2},${y * 2}`]), queue: [number, number][] = [[x * 2, y * 2]];
  for (const [i, j] of queue) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const k = `${i + a},${j + b}`;
    if (!seen.has(k) && open(i + a, j + b)) { seen.add(k); queue.push([i + a, j + b]); }
  }
  return (px: number, py: number) => seen.has(`${Math.round(px * 2)},${Math.round(py * 2)}`);
}
/** A whole match of one job, on the relaxed clock for anyone alone, played through the same inputs people send. */
function play(level: number, n: number, late: number) {
  const people = COLORS.slice(0, n).map((_, i) => ({ id: i + 1, name: 'p' + i, color: i, connected: true }));
  const m = new HaulMatch({ players: () => people, settings: { ...G.defaults(), retries: 0, time: n === 1 ? 150 : 100 }, music: new Music() }, [level]);
  let crew: Crew | null = null, seq = 0;
  const g = Array(n).fill(0), dirs = Array.from({ length: n }, () => ({ dx: 0, dy: 0 }));
  for (let k = 0; !m.result && k < 60 * 400; k++) {
    if (m.phase === 'play' && (k + late) % 6 === 0) {
      crew ??= new Crew(m.course, m.world);
      const w = P.copy(m.world);
      for (const id of crew.think(w)) g[id - 1]++;
      w.movers.forEach(q => (dirs[q.id - 1] = { dx: q.dx, dy: q.dy }));
    }
    seq++;
    people.forEach((p, i) => m.input(p.id, { seq, ...dirs[i], g: g[i] }));
    m.tick();
  }
  return m;
}

/** Not shown to be possible alone: one robot can't manage them, even on the relaxed clock. */
const NEEDS_HELP = ['The Long Way Round', 'Against the Grain', 'Freezer Aisle', 'Split Level', 'Bear Crossing', 'Last Day'];

test('level names are unique', () => assert.equal(new Set(levels.map(l => l.name)).size, levels.length));

levels.forEach((level: Level, n) => {
  test(`level: ${level.name}`, () => {
    const c = P.compile(level);
    assert.ok(THEMES.includes(level.theme) && level.tip && level.par > 0 && level.time > level.par);
    assert.ok(level.map.every(r => r.length === c.W && /^[#.o~,<>^vDsL]+$/.test(r)), 'rows are even, with known tiles');
    level.map.forEach((r, y) => [...r].forEach((t, x) => { if (!x || !y || x === c.W - 1 || y === c.H - 1) assert.equal(t, '#', `open edge at ${x},${y}`); }));
    assert.ok(level.map.some(r => r.includes('L')) && level.map.some(r => r.includes('D')));
    assert.ok(c.spots.length >= G.CREW, 'a place to start for a full crew');
    const load = P.newWorld(c).load, pts = P.outline(c, load), walk = reachable(c, c.spots[0]);
    assert.ok(fits(c, load, 0.2), 'the load starts in the clear');
    assert.ok(!P.parked(c, load));
    for (const s of c.spots) { assert.ok(P.nearest(pts, ...s).d > P.MOVER, 'a start under the load'); assert.ok(walk(...s), `nobody can get out of ${s}`); }
    for (let y = 0; y < c.H; y++) for (let x = 0; x < c.W; x++) if (c.tile(x, y) === 'D') assert.ok(walk(x + 0.5, y + 0.5));
    for (const p of c.parts) for (let t = 0; t < Math.abs(p.period); t += 0.1) {
      const s = P.pose(p, t);
      for (const f of [-1, 0, 1]) assert.ok(!c.solid(Math.floor(s.x + s.ex * f), Math.floor(s.y + s.ey * f)), `a ${p.kind} is in a wall`);
    }
  });
  for (const size of NEEDS_HELP.includes(level.name) ? [2, G.CREW] : [1, 2, G.CREW]) test(`a crew of ${size} can deliver: ${level.name}`, t => {
    // Robots can tie themselves in knots, so they get a few goes, each thinking a moment later than the last.
    let m = play(n, size, 0);
    for (let i = 1; i < 4 && !m.won; i++) m = play(n, size, i);
    const e = m.log[0];
    t.diagnostic(`${e.outcome} after ${e.seconds} s with ${e.damage}% damage, par ${level.par}`);
    assert.equal(e.outcome, 'delivered');
    assert.match(m.result!, /^Delivered! [123] of 3 stars$/);
    assert.equal(m.view().tally.length, size);
  });
});
