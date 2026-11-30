// Plays headless matches and prints how they went: node games/last-cage-up/sim.ts [matches per size] [sizes, e.g. 2,4,6,8]
import * as G from './rules.ts';
import { SKY } from './mine.ts';
import { CageMatch } from './match.ts';
import { KINDS } from './bot.ts';
import { sees } from './sight.ts';
import { Music } from '../../shared/server/music.ts';

const runs = Number(process.argv[2]) || 50, sizes = (process.argv[3] ?? '2,4,6,8').split(',').map(Number);
const median = (l: number[]) => { const s = [...l].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };
const pct = (a: number, b: number) => `${Math.round(a / (b || 1) * 100)}%`;
for (const n of sizes) {
  const met: number[] = [], weights: [number, number][][] = [[], [], [], []], lengths: number[] = [], rows: number[][] = [];
  const wins = [0, 0, 0], seats = [0, 0, 0], banked = [0, 0, 0];
  let zero = 0, spills = 0, steals = 0, rammed = 0, cuts = 0, missed = 0, rides = 0, still = 0, shakes = 0, ticks = 0, rode = 0, longest = 0, tops = 0;
  const missTrip = [0, 0, 0, 0], gain = [0, 0, 0, 0], t0 = performance.now();
  for (let r = 0; r < runs; r++) {
    const m = new CageMatch({ players: () => [], settings: { ...G.defaults(), fill: n }, music: new Music(() => 0) }, 1000 + r * 7919);
    let first = 0;
    const at = m.miners.map(o => ({ x: 0, y: 0, t: 0 }));
    while (!m.result && m.ticks < 60 * 420) {
      const trip = m.trip, missedWas = m.miners.reduce((s, o) => s + o.missed, 0);
      m.tick(); ticks++;
      missTrip[Math.min(3, trip - 1)] += m.miners.reduce((s, o) => s + o.missed, 0) - missedWas;
      for (const e of m.events.take()) if (e.e === 'bank') gain[e.trip - 1] += e.lines.reduce((s, l) => s + l.ore, 0);
      if (!first && m.phase.is('play') && m.ticks % 6 === 0)
        for (const a of m.miners) for (const b of m.miners) if (a.id < b.id && a.body.y > SKY + 2 && b.body.y > SKY + 2 && sees(m.mine, a.body, b.body)) first ||= m.settings.time - m.phase.left + (m.trip - 1) * 60;
      if (m.phase.is('play')) m.miners.forEach((o, i) => {
        const p = at[i], b = o.body;
        if (o.brain!.goal === 'wait' || b.ride || o.aboard || b.stun || b.dig.length || Math.hypot(b.x - p.x, b.y - p.y) > 1) { p.x = b.x; p.y = b.y; p.t = 0; }
        else if ((p.t += 1 / 60) > 3) { still += 1 / 60; longest = Math.max(longest, p.t); }
      });
    }
    if (!m.result) console.log('never ended', r);
    met.push(first || 999); lengths.push(m.time);
    m.stats.weights.forEach((w, i) => weights[i]?.push(w));
    spills += m.stats.spills; steals += m.stats.steals; rammed += m.stats.rammed; cuts += m.stats.cuts;
    const top = Math.max(...m.miners.map(o => o.banked));
    tops += top;
    for (const o of m.miners) {
      const k = o.brain!.kind;
      seats[k]++; banked[k] += o.banked; zero += +!o.banked; missed += o.missed; rides += 4; rode += o.trips; shakes += o.brain!.stuck;
      if (o.banked === top) wins[k] += 1 / m.leaders().length;
    }
  }
  const secs = (performance.now() - t0) / 1000, over = weights.map(w => w.filter(([a, l]) => a > l).length), share = wins.map((w, k) => w / Math.max(1, seats[k])), sum = share.reduce((a, b) => a + b, 0);
  console.log(`\n${n} miners, ${runs} matches`);
  console.log(`  first meeting    median ${median(met).toFixed(1)} s, by 45 s in ${pct(met.filter(t => t <= 45).length, runs)}`);
  console.log(`  overloaded       ${pct(over.reduce((a, b) => a + b, 0), weights.reduce((s, w) => s + w.length, 0))} of bells; by trip ${over.map((o, i) => pct(o, weights[i].length)).join(' ')}; weight/miner ${weights.map(w => (w.reduce((s, [a]) => s + a, 0) / w.length / n).toFixed(1)).join(' ')}`);
  console.log(`  win share        ${KINDS.map((k, i) => `${k} ${pct(share[i], sum)}`).join('  ')}   banked ${KINDS.map((_, i) => Math.round(banked[i] / seats[i])).join(' / ')}`);
  console.log(`  ore value/rider  ${gain.map((g, i) => (g / (runs * n - missTrip[i])).toFixed(1)).join(' ')} by trip; winner banks ${Math.round(tops / runs)}; nobody's bank is zero but ${pct(zero, runs * n)}`);
  console.log(`  missed the cage  ${pct(missed, rides)}; by trip ${missTrip.map(x => pct(x, runs * n)).join(' ')}`);
  console.log(`  a match          ${(rammed / runs).toFixed(1)} rams land, ${(spills / runs).toFixed(1)} pieces spill, ${(steals / runs).toFixed(1)} stolen, ${(cuts / runs).toFixed(1)} carts cut`);
  console.log(`  stuck            ${(still / runs / n).toFixed(2)} s a miner a match, longest ${longest.toFixed(1)} s, ${(shakes / runs / n).toFixed(1)} shakes`);
  console.log(`  length           ${median(lengths).toFixed(0)} s; ${Math.round(ticks / secs)} ticks/s, ${Math.round(ticks / 60 / secs)} times real time`);
}
