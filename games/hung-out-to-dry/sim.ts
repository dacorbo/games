// Plays whole matches of robots, to tune the numbers in rules.ts, physics.ts and robot.ts: node games/hung-out-to-dry/sim.ts [matches] [robots] [skill, or "mixed", or "teams"]
import * as G from './rules.ts';
import * as P from './physics.ts';
import { hungOutToDry } from './match.ts';
import { testMatch } from '../../kit/testing/match.ts';

const [runs = 10, robots = 4] = process.argv.slice(2, 4).map(Number), how = process.argv[4] ?? '1', mixed = how === 'mixed', teams = how === 'teams', skill = mixed || teams ? 1 : +how;
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
let slowest = 0, ms = 0, ticks = 0, bytes = 0, views = 0, draws = 0;
const tally: Record<string, number> = {}, spread: string[] = [], most: number[] = [], carried: number[] = [], cuts: number[] = [], gaps: number[] = [];
/** By skill, for a mixed sky: how many flew, what they delivered, and what they won. */
const seats = [0, 0, 0], got = [0, 0, 0], wins = [0, 0, 0], red: number[] = [];
for (let seed = 1; seed <= runs; seed++) {
  const t = testMatch(hungOutToDry, 1, { ...G.defaults(), robots, skill, mode: +teams }, { seed });
  t.leave(1); t.remove(1);
  if (mixed) t.m.seats.list.forEach((s, i) => { s.brain.level = (i + seed) % 3; });
  while (!t.over) {
    const a = performance.now(); t.tick(); const d = performance.now() - a;
    ms += d; ticks++; if (ticks > 500) slowest = Math.max(slowest, d);
    if (t.ticks % 2 === 0) { const v = t.view(); bytes += JSON.stringify({ v, o: t.own(1) }).length; views++; for (const e of v.events) if (e.e === 'cut') cuts.push(e.n); }
    if (t.ticks % 60 === 0) for (const s of t.m.seats.list) carried.push(s.kinds.length);
  }
  const list = [...t.m.seats.list].sort((a, b) => b.score - a.score), s = list.map(s => s.score);
  for (const q of list) { const l = q.brain.level ?? skill; seats[l]++; got[l] += q.score; if (q.score === s[0]) wins[l] += 1 / list.filter(o => o.score === s[0]).length; }
  if (teams) { red.push(t.m.won[0] - t.m.won[1]); if (t.m.won[0] === t.m.won[1]) draws++; }
  spread.push(teams ? t.m.won.join('-') : s.join('/')); most.push(s[0]); gaps.push(s[0] - (s[1] ?? 0));
  for (const [k, n] of Object.entries(t.m.tally)) tally[k] = (tally[k] ?? 0) + n;
}
const per = (n: number) => (n / runs).toFixed(1);
console.log(`${runs} matches of ${robots + (robots ? 1 : 0)} planes or so, ${how}\n  scores    ${spread.slice(0, 12).join('  ')}`);
console.log(`  winner    ${(sum(most) / runs).toFixed(1)} delivered, ${(sum(gaps) / runs).toFixed(1)} ahead of second`);
if (mixed) console.log(['easy', 'normal', 'hard'].map((n, i) => `  ${n.padEnd(9)} ${(got[i] / seats[i]).toFixed(1)} delivered, wins ${(wins[i] / seats[i] * 100).toFixed(0)}% of matches it flies in`).join('\n'));
if (teams) console.log(`  teams     ${(sum(red.map(Math.abs)) / runs).toFixed(1)} apart, red ahead by ${(sum(red) / runs).toFixed(1)}, ${draws} drawn`);
console.log(`  a match   ${Object.entries(tally).map(([k, n]) => `${k} ${per(n)}`).join(', ')}`);
console.log(`  a cut     ${(sum(cuts) / Math.max(1, cuts.length)).toFixed(1)} pieces; carried on average ${(sum(carried) / carried.length).toFixed(1)}`);
console.log(`  server    ${(ms / ticks).toFixed(3)} ms a tick, slowest ${slowest.toFixed(1)}; ${Math.round(bytes / views)} bytes a view; turning circle ${(P.CRUISE / P.TURN).toFixed(0)} m`);
