import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from './engine.ts';
import * as G from './rules.ts';
import { DerbyMatch } from './match.ts';
import { DERBIES, LINEUP, derbyOf } from './music.ts';
import * as M from '../../shared/music.ts';
import { Music } from '../../shared/server/music.ts';
import { TICK } from '../../shared/protocol.ts';

const race = (music: Music) => new DerbyMatch({ players: () => [{ id: 1, name: 'p', color: 0, connected: true }], settings: { ...G.defaults(), bots: 0 }, music });

test('every racing song is complete and playable, start to finish', () => {
  for (const [seed, d] of DERBIES.entries()) {
    for (const p of d.parts) {
      assert.deepEqual([p.chords.length, p.riff.length, p.lead.length], [8, 8, 8], d.name);
      for (const bar of p.riff) assert.match(bar, /^[0-6x._]{16}$/, d.name);
      for (const bar of p.lead) assert.match(bar, /^[0-9a-w._]{16}$/, d.name);
      for (const s of [p.kick, p.snare, p.hat]) assert.match(s, /^[Xx.]{16}$/, d.name);
    }
    for (const mode of ['derby', 'showdown'] as const) for (let k = 0; k < M.SECTION * d.order.length; k++) for (const n of M.notes({ mode, seed, start: 0, from: 0 }, k)) assert.ok(n.n >= 24 && n.n <= 100 && n.d > 0 && n.g > 0 && n.g <= 1, JSON.stringify([d.name, k, n]));
  }
});
test('the line-up lasts as long as the grid, and the song carries through to the finish', () => {
  let t = 100;
  const music = new Music(() => t), m = race(music), lineup = music.cues.at(-1)!;
  assert.equal(lineup.mode, 'lineup');
  assert.ok(Math.abs(LINEUP * M.stepLen(lineup) - G.GRID) < 1e-9);
  const run = (s: number) => { for (let i = 0; i < s * 60; i++) { t += TICK; m.tick(); } };
  run(G.GRID + 1);
  const derby = music.playing()!;
  assert.deepEqual([derby.mode, derby.seed], ['derby', lineup.seed]);
  assert.ok(Math.abs(derby.start - lineup.start - G.GRID) < 0.05);
  m.phase.left = 44; run(3);
  const last = music.playing()!;
  assert.deepEqual([last.mode, last.seed, last.from % M.BAR], ['showdown', derby.seed, 0]);
  assert.ok(Math.abs(derby.start + last.from * M.stepLen(derby) - last.start) < 1e-9);
  m.phase.left = 0; run(1);
  assert.match(music.playing()!.mode, /trophy|deadlock/);
  run(4.2);
  assert.equal(music.playing()!.mode, 'lobby');
});
test('back-to-back races never have the same song', () => {
  const music = new Music(() => 0);
  let last = -1;
  for (let i = 0; i < 30; i++) { race(music); const s = derbyOf(music.cues.at(-1)!.seed); assert.notEqual(s, last); last = s; }
});

const going = (v: number, change: Partial<E.Going> = {}): E.Going => ({ v, gas: true, drift: false, burn: false, air: false, racing: true, ...change });
test('the engine climbs through every gear, and holds one at any steady speed', () => {
  const box = new E.Gearbox(), shifts: string[] = [];
  for (let v = 0; v < 24; v += 0.06) { const did = box.step(going(v), TICK); if (did) shifts.push(did); assert.ok(box.rpm >= E.IDLE_RPM && box.rpm <= E.REDLINE * 1.05); }
  assert.deepEqual(shifts, ['up', 'up', 'up', 'up']);
  for (let v = 0; v <= 29; v += 0.25) {
    for (let i = 0; i < 120; i++) box.step(going(v), TICK);
    for (let i = 0; i < 60; i++) assert.equal(box.step(going(v), TICK), null, `hunting at ${v}`);
  }
  assert.equal(box.step(going(29, { gas: false }), TICK), 'lift');
  for (let i = 0; i < 300; i++) box.step(going(0, { gas: false }), TICK);
  assert.ok(box.gear === 0 && box.rpm < E.IDLE_RPM * 1.1 && box.load < 0.01);
});
test('engine loops are clean, equally loud and join up', () => {
  for (const rpm of E.LOOPS) {
    const d = E.engineLoop(44100, rpm, M.random(rpm)), rms = Math.sqrt(d.reduce((a, x) => a + x * x, 0) / d.length);
    const jump = Math.max(...d.slice(1).map((x, i) => Math.abs(x - d[i])));
    assert.ok(Math.abs(rms - 0.3) < 0.01 && d.every(x => Math.abs(x) <= 1) && Math.abs(d[0] - d.at(-1)!) <= jump, String(rpm));
  }
  for (let rpm = 500; rpm < 7000; rpm += 50) assert.ok(Math.abs(E.mix(rpm).reduce((a, g) => a + g * g, 0) - 1) < 1e-9);
});
