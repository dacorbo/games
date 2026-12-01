// Plays whole matches of robots, to tune the numbers in rules.ts and physics.ts: node games/hung-out-to-dry/sim.ts [matches] [robots] [skill]
import * as G from './rules.ts';
import * as P from './physics.ts';
import { hungOutToDry } from './match.ts';
import { testMatch } from '../../kit/testing/match.ts';

const [runs = 10, robots = 4, skill = 1] = process.argv.slice(2).map(Number);
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
let slowest = 0, long = 0, ms = 0, ticks = 0, bytes = 0, views = 0;
const tally: Record<string, number> = {}, spread: string[] = [], most: number[] = [], carried: number[] = [], cuts: number[] = [], gaps: number[] = [];
for (let seed = 1; seed <= runs; seed++) {
  const t = testMatch(hungOutToDry, 1, { ...G.defaults(), robots, skill }, { seed });
  t.leave(1); t.remove(1);
  while (!t.over) {
    const a = performance.now(); t.tick(); const d = performance.now() - a;
    ms += d; ticks++; if (ticks > 500) { slowest = Math.max(slowest, d); if (d > 5) long++; }
    if (t.ticks % 2 === 0) { const v = t.view(); bytes += JSON.stringify({ v, o: t.own(1) }).length; views++; for (const e of v.events) if (e.e === 'cut') cuts.push(e.n); }
    if (t.ticks % 60 === 0) for (const s of t.m.seats.list) carried.push(s.kinds.length);
  }
  const s = t.m.seats.list.map(s => s.score).sort((a, b) => b - a);
  spread.push(s.join('/')); most.push(s[0]); gaps.push(s[0] - s[1]);
  for (const [k, n] of Object.entries(t.m.tally)) tally[k] = (tally[k] ?? 0) + n;
}
const per = (n: number) => (n / runs).toFixed(1);
console.log(`${runs} matches of ${robots + (robots ? 1 : 0)} planes or so, skill ${skill}\n  scores    ${spread.join('  ')}`);
console.log(`  winner    ${(sum(most) / runs).toFixed(1)} delivered, ${(sum(gaps) / runs).toFixed(1)} ahead of second`);
console.log(`  a match   ${Object.entries(tally).map(([k, n]) => `${k} ${per(n)}`).join(', ')}`);
console.log(`  a cut     ${(sum(cuts) / Math.max(1, cuts.length)).toFixed(1)} pieces; carried on average ${(sum(carried) / carried.length).toFixed(1)}`);
console.log(`  server    ${(ms / ticks).toFixed(3)} ms a tick, slowest ${slowest.toFixed(1)}, ${long} of ${ticks} over 5 ms; ${Math.round(bytes / views)} bytes a view; turning circle ${(P.CRUISE / P.TURN).toFixed(0)} m`);
