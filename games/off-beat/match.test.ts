import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from './rules.ts';
import { BeatMatch, offBeat } from './match.ts';
import { deliver } from '../../kit/game.ts';
import { seeded } from '../../kit/math.ts';
import { isRobot } from '../../kit/robots.ts';
import { COLORS, TICK } from '../../shared/protocol.ts';
import { Music } from '../../shared/server/music.ts';
import { Room, type Player } from '../../shared/server/room.ts';

/** A match on a clock the test moves, by less than a tick where it matters, which kit/testing can't do. Bots are off unless asked for. */
function setup(n: number, change: Partial<G.Settings> = {}, seed = 1) {
  let t = 100;
  const people = COLORS.slice(0, n).map((_, i) => ({ id: i + 1, name: 'p' + (i + 1), color: i, connected: true }));
  const music = new Music(() => t);
  const m = new BeatMatch({ players: () => people, settings: { ...G.defaults(), song: 1, ...change }, music }, seeded(seed));
  const T = m.timing, when = (b: number) => G.beatTime(T, b);
  /** As it arrives from a browser. */
  const send = (id: number, data: unknown) => deliver(offBeat, m, id, data);
  let quiet = false; // whether silent players stay silent; otherwise they are heard from all along
  const until = (at: number) => { while (t < at) { t = Math.min(at, t + TICK); if (!quiet) for (const f of m.fighters) f.heard = t; m.tick(); } };
  const press = (id: number, a: 'step' | 'strike' | 'block', d: number, at = t) => send(id, { a, d, t: at });
  /** Everyone acts exactly on the next live beat, then it settles. */
  const beat = (...acts: [id: number, a: 'step' | 'strike' | 'block', d: number][]) => {
    const b = G.nextLive(T, m.next);
    until(when(b));
    for (const [id, a, d] of acts) press(id, a, d, when(b));
    until(G.deadline(T, b) + 0.001);
    return b;
  };
  /** Straight to the beat where a section starts. */
  const section = (s: number) => until(when(s * G.BEATS - 1) + 0.4);
  const put = (id: number, x: number, y: number, more = {}) => Object.assign(m.find(id)!, { x, y, shield: -1, life: 'in' }, more);
  const f = (id: number) => m.find(id)!;
  return { m, send, T, people, music, when, until, press, beat, section, put, f, now: () => t, set: (v: number) => { t = v; }, hush: () => { quiet = true; } };
}
const UP = 0, RIGHT = 1, DOWN = 2, LEFT = 3;

// ---- judging ----
test('a press is judged by the nearest beat that counts', () => {
  const t: G.Timing = { base: 10, period: 0.5, window: 0.1, live: b => b % 2 === 0 };
  assert.deepEqual([G.judge(t, 12.01).beat, G.judge(t, 12.01).ok, G.judge(t, 12.01).perfect], [4, true, true]);
  assert.deepEqual([G.judge(t, 11.92).beat, G.judge(t, 11.92).ok, G.judge(t, 11.92).perfect], [4, true, false]);
  assert.equal(G.judge(t, 12.11).ok, false);
  assert.equal(G.judge(t, 12.5).ok, false); // a beat, but not one that counts
});
test('windows never overlap, and every beat settles before the next one opens', () => {
  for (const song of [0, 1, 2]) for (const [timing] of G.SETTINGS.timing.options) {
    const T = G.timingOf(song, 0, { ...G.defaults(), timing });
    assert.ok(G.deadline(T, 40) < G.beatTime(T, 41) - T.window - 0.015, `${song} ${timing}`);
  }
});
test('off the beat, a press trips the next beat still free; mashing loses every beat', () => {
  const s = setup(2);
  s.until(s.when(20) + 0.35);
  s.press(1, 'step', UP);
  assert.equal(s.f(1).moves.get(21)?.act, 'trip');
  s.until(s.when(21)); s.press(1, 'step', UP);
  assert.equal(s.f(1).moves.get(21)?.act, 'trip');
  for (const gap of [0.03, 0.07, 0.11]) {
    const m = setup(2), acts: string[] = [];
    for (let t = m.when(20) - 0.2; t < m.when(28); t += gap) {
      m.until(t); m.press(1, 'step', UP);
      for (const e of m.m.view().events) if (e.e === 'act' && e.id === 1) acts.push(e.act);
    }
    assert.ok(acts.length >= 7 && acts.every(a => a === 'trip'), `${gap} ${acts}`);
  }
});
test('resting is safe, and only your first press on a beat counts', () => {
  const s = setup(2);
  s.until(s.when(18));
  s.press(1, 'strike', UP); s.press(1, 'step', DOWN);
  assert.equal(s.f(1).moves.get(18)?.act, 'strike');
  assert.equal(s.f(1).moves.has(19), false);
});

// ---- lag and jitter ----
type Net = { up: number; down: number; jitter: number; skew?: number; shift?: number };
/** A player who presses with a human error, over a slow connection, with the browser's own clock estimate. */
function online(nets: Net[], beats = 60, change: Partial<G.Settings> = {}) {
  const s = setup(nets.length, { bots: 0, ...change }), r = seeded(99), sends: { at: number; id: number; data: unknown }[] = [], expect: { id: number; beat: number; ok: boolean; off: number }[] = [];
  nets.forEach((net, i) => {
    let last = 0;
    const id = i + 1, post = (at: number, data: unknown) => { last = Math.max(last, at + net.up + r() * net.jitter); sends.push({ at: last, id, data }); };
    for (let b = G.FIRST + 2; b < G.FIRST + beats; b++) {
     
      const clock = net.skew ?? 0, off = (r() - 0.5) * 2 * s.T.window * 0.7, heard = net.shift ?? 0;
      const at = s.when(b) + heard + off, claim = at - heard + clock;
      if (b % 5 === 4) { post(s.when(b) + s.T.window + heard, { a: 'pass', b }); continue; }
      post(at, { a: 'strike', d: 0, t: claim });
      expect.push({ id, beat: b, ok: Math.abs(off + clock) <= s.T.window, off: off + clock });
    }
  });
  sends.sort((a, b) => a.at - b.at);
  const seen: { id: number; beat: number; ok: boolean }[] = [], delay: number[] = [];
  let at = s.m.next;
  // Tick by tick, as the server does, with messages arriving in between.
  for (const end = sends.at(-1)!.at + 1; s.now() < end;) {
    const to = s.now() + TICK;
    while (sends[0]?.at <= to) {
      const m = sends.shift()!; s.set(Math.max(s.now(), m.at));
      const n = s.f(m.id).verdict?.n ?? 0;
      s.send(m.id, m.data);
      const v = s.f(m.id).verdict;
      if (v && v.n !== n && v.beat >= 0) seen.push({ id: m.id, beat: v.beat, ok: v.ok });
    }
    s.set(to); s.m.tick();
    for (; at < s.m.next; at++) delay.push(to - s.when(at));
  }
  return { seen, expect, delay: delay.slice(4, -2) };
}
const counted = ({ seen, expect }: ReturnType<typeof online>, id: number) => {
  const mine = expect.filter(e => e.id === id);
  return mine.filter(e => seen.some(v => v.id === id && v.beat === e.beat && v.ok === e.ok)).length / mine.length;
};
test('ping and jitter never change a verdict, up to 120 ms each way with 60 ms of jitter', () => {
  const o = online([{ up: 0.005, down: 0.005, jitter: 0 }, { up: 0.04, down: 0.04, jitter: 0.03 }, { up: 0.08, down: 0.08, jitter: 0.06 }, { up: 0.12, down: 0.12, jitter: 0.06 }]);
  for (const id of [1, 2, 3, 4]) assert.equal(counted(o, id), 1, 'player ' + id);
});
test('150 ms Bluetooth delay over a 30 ms connection still counts every beat once shifted for', () => {
  const o = online([{ up: 0.015, down: 0.015, jitter: 0.01, shift: 0.15 }, { up: 0.005, down: 0.005, jitter: 0 }]);
  assert.equal(counted(o, 1), 1);
});
test('a badly lopsided connection costs accuracy, not whole beats', () => {
  // 80 ms up and 20 ms down puts the midpoint estimate 30 ms out.
  const o = online([{ up: 0.08, down: 0.02, jitter: 0.02, skew: 0.03 }, { up: 0.005, down: 0.005, jitter: 0 }]);
  assert.equal(counted(o, 1), 1); // each verdict is off by the 30 ms and no more
});
test('with quick connections, beats settle well before the deadline', () => {
  const o = online([{ up: 0.01, down: 0.01, jitter: 0.01 }, { up: 0.02, down: 0.02, jitter: 0.01 }]), mean = o.delay.reduce((a, b) => a + b, 0) / o.delay.length;
  assert.ok(mean < 0.12, `${mean}`);
  assert.ok(Math.min(...o.delay) >= 0 && Math.max(...o.delay) < 0.32);
});
test('a hidden tab stops holding everyone else up after 2 seconds', () => {
  const s = setup(2);
  s.until(s.when(24)); s.hush();
  for (let b = 24; b < 28; b++) { s.until(s.when(b)); s.press(1, 'step', UP); }
  s.until(s.when(28) + 0.01); s.press(1, 'step', UP); s.m.tick();
  assert.equal(s.m.next, 29);
});

test('someone just back from a knockout over a slow connection is waited for', () => {
  const s = ring();
  Object.assign(s.f(2), { life: 'out', back: s.m.next + 4 });
  s.hush();
  const b = s.m.next + 5;
  while (s.now() < s.when(b) + 0.14) { for (const id of [1, 2]) s.send(id, null); if (s.m.next === b) s.send(1, { a: 'pass', b }); s.until(s.now() + TICK); }
  assert.equal(s.m.next, b);
  s.press(2, 'strike', UP, s.when(b));
  assert.equal(s.f(2).moves.get(b)?.act, 'strike');
});

// ---- dishonest timing ----
test('a press is believed only near when it arrived, and never for a settled beat', () => {
  const s = setup(2);
  s.until(s.when(22) + 0.02);
  const before = s.m.next;
  for (const t of [s.when(21), s.when(24), s.when(19), NaN, Infinity, -1, '5', null]) s.send(1, { a: 'strike', d: 0, t });
  assert.equal(s.f(1).moves.size, 0);
  // Off the beat, but claiming to be on it: believed, since it can't be told from lag, but only until it settles.
  s.until(G.deadline(s.T, before) - 0.02);
  s.press(1, 'strike', 0, s.when(before));
  assert.equal(s.f(1).moves.get(before)?.act, 'strike');
  s.until(G.deadline(s.T, before) + 0.02);
  s.press(1, 'strike', 0, s.when(before));
  assert.equal(s.f(1).moves.size, 0);
});
test('nobody can choose beats ahead of time or hold one open', () => {
  const s = setup(2);
  s.until(s.when(20) + 0.05);
  s.press(1, 'strike', 0, s.when(21) - 0.05);
  assert.equal(s.f(1).moves.size, 0);
  s.send(1, { a: 'pass', b: 23 });
  assert.equal(s.f(1).moves.size, 0);
  s.until(G.deadline(s.T, 20) + TICK); // player 1 never answers for beat 20
  assert.equal(s.m.next, 21);
});
test('choices stay secret until everyone has made theirs', () => {
  const s = setup(2);
  s.until(s.when(20) + 0.01);
  s.press(1, 'strike', UP); s.m.tick();
  const v = JSON.stringify(s.m.view());
  assert.equal(s.m.next, 20);
  assert.ok(!v.includes('"strike"') && !v.includes('moves'));
  assert.equal(s.m.viewFor(2), null);
  s.press(2, 'block', UP); s.m.tick();
  assert.equal(s.m.next, 21);
  assert.match(JSON.stringify(s.m.view()), /"strike"/);
});
test('rubbish input is ignored', () => {
  const s = setup(2);
  s.until(s.when(20));
  for (const d of [null, 5, 'x', [], {}, { a: 'step' }, { a: 'step', d: 4, t: s.now() }, { a: 'step', d: '1', t: s.now() }, { a: 'step', d: 'length', t: s.now() }, { a: 'trip', d: 0, t: s.now() }, { a: 'pass', b: 'x' }]) s.send(1, d);
  s.send(99, { a: 'step', d: 0, t: s.now() });
  assert.equal(s.f(1).moves.size, 0);
});

// ---- fighting ----
function ring(n = 2, change: Partial<G.Settings> = {}) {
  const s = setup(n, { arena: 0, ...change });
  s.section(1);
  for (let i = 1; i <= n; i++) s.put(i, 1 + i, 3);
  s.beat();
  for (let i = 1; i <= n; i++) s.put(i, 1 + i, 3);
  return s;
}
const pos = (f: { x: number; y: number }) => [f.x, f.y];
test('a strike takes a heart and knocks back; stepping away dodges it', () => {
  const s = ring();
  s.beat([1, 'strike', RIGHT]);
  assert.equal(s.f(2).hp, 2);
  assert.deepEqual(pos(s.f(2)), [4, 3]);
  s.put(2, 3, 3);
  s.beat([1, 'strike', RIGHT], [2, 'step', UP]);
  assert.equal(s.f(2).hp, 2);
  s.put(2, 4, 3);
  s.beat([1, 'strike', RIGHT], [2, 'step', LEFT]); // walking into one doesn't
  assert.equal(s.f(2).hp, 1);
});
test('a block beats a strike, a shove beats a block, a strike beats a shove', () => {
  const s = ring();
  s.beat([1, 'strike', RIGHT], [2, 'block', LEFT]);
  assert.equal(s.f(2).hp, 3);
  assert.equal(s.f(1).dazed, 1);
  s.beat([1, 'step', LEFT]); // dazed: nothing happens
  assert.deepEqual(pos(s.f(1)), [2, 3]);
  s.beat([1, 'step', RIGHT], [2, 'block', LEFT]);
  assert.deepEqual(pos(s.f(2)), [4, 3]);
  assert.equal(s.f(2).dazed, 1);
  s.put(2, 3, 3, { dazed: 0 });
  s.beat([1, 'step', RIGHT], [2, 'strike', LEFT]);
  assert.deepEqual([s.f(1).hp, ...pos(s.f(2))], [2, 3, 3]);
});
test('blocking two beats running fails', () => {
  const s = ring();
  s.beat([2, 'block', LEFT]);
  s.beat([1, 'strike', RIGHT], [2, 'block', LEFT]);
  assert.equal(s.f(2).hp, 2);
});
test('two strikes at each other clash', () => {
  const s = ring();
  s.beat([1, 'strike', RIGHT], [2, 'strike', LEFT]);
  assert.deepEqual([s.f(1).hp, s.f(2).hp, ...pos(s.f(1)), ...pos(s.f(2))], [3, 3, 1, 3, 4, 3]);
});
test('swaps and races for one pad bounce; following someone works', () => {
  const s = ring(3);
  s.beat([1, 'step', RIGHT], [2, 'step', LEFT]);
  assert.deepEqual([pos(s.f(1)), pos(s.f(2))], [[2, 3], [3, 3]]);
  s.put(3, 5, 3);
  s.beat([2, 'step', RIGHT], [3, 'step', LEFT]);
  assert.deepEqual([pos(s.f(2)), pos(s.f(3))], [[3, 3], [5, 3]]);
  s.beat([1, 'step', RIGHT], [2, 'step', RIGHT]);
  assert.deepEqual([pos(s.f(1)), pos(s.f(2))], [[3, 3], [4, 3]]);
});
test('knocking someone off scores it; they come back with full hearts and a shield', () => {
  const s = ring();
  s.put(2, 1, 3); s.put(1, 2, 3); s.put(2, 0, 3); s.put(1, 1, 3);
  const b = s.beat([1, 'step', LEFT]);
  assert.deepEqual([s.f(2).life, s.f(1).kos, s.f(2).falls], ['out', 1, 1]);
  s.until(G.deadline(s.T, b + G.BACK) + 0.1);
  assert.deepEqual([s.f(2).life, s.f(2).hp], ['in', 3]);
  assert.ok(s.f(2).shield > b + G.BACK);
  s.put(1, s.f(2).x, s.f(2).y + 1); s.m.find(1)!.shield = -1;
  s.beat([1, 'strike', UP]);
  assert.equal(s.f(2).hp, 3);
});
test('nobody can walk off the floor by themselves', () => {
  const s = ring();
  s.put(1, 0, 3);
  s.beat([1, 'step', LEFT]);
  assert.deepEqual([s.f(1).life, ...pos(s.f(1))], ['in', 0, 3]);
});
test('groove builds on the beat, goes with a trip, and buys a solo that beats a block', () => {
  const s = ring();
  s.beat([1, 'step', UP]);
  assert.equal(s.f(1).groove, 2); // dead on, so double
  s.beat();
  assert.equal(s.f(1).groove, 1);
  s.f(1).groove = G.SOLO; s.put(1, 2, 3); s.put(2, 5, 3);
  s.beat([1, 'strike', RIGHT], [2, 'block', LEFT]);
  assert.deepEqual([s.f(2).hp, s.f(2).x, s.f(1).groove], [1, 7, 0]);
  s.f(1).groove = 9;
  s.until(G.beatTime(s.T, s.m.next) - 0.22); s.press(1, 'step', UP);
  s.until(G.deadline(s.T, s.m.next) + 0.01);
  assert.equal(s.f(1).groove, 0);
});
test('nothing hurts in the soundcheck', () => {
  const s = setup(2);
  s.until(s.when(19) + 0.31);
  s.put(1, 1, 3); s.put(2, 0, 3);
  s.beat([1, 'strike', LEFT]); s.beat([1, 'step', LEFT]);
  assert.deepEqual([s.f(2).hp, s.f(2).life], [3, 'in']);
});

// ---- sections ----
test('every song has a form for every section, and the soundcheck first', () => {
  for (const song of [0, 1, 2]) {
    const forms = Array.from({ length: 9 }, (_, i) => G.formOf(song, i, { arena: 1 }));
    assert.equal(forms[0], 'check');
    assert.deepEqual(new Set(forms), new Set(Object.keys(G.FORMS)));
    assert.ok(Array.from({ length: 9 }, (_, i) => G.formOf(song, i, { arena: 0 })).slice(1).every(f => f === 'open'));
  }
});
test('the rings turn on beat 1 and carry everyone without collisions', () => {
  for (const song of [0, 1, 2]) for (const n of [2, 5, 8]) {
    const f = G.floorFor(song, ...G.sizeFor(n)), cells = f.pads.flatMap((p, c) => (p ? [c] : []));
    assert.deepEqual(cells.map(c => G.carried(f, c)).sort((a, b) => a - b), cells);
  }
  const s = setup(2); s.section(2); // Rimshot Rodeo's second section
  s.until(s.when(2 * G.BEATS + 3) + 0.31);
  s.put(1, 3, 0); s.put(2, 4, 3);
  s.beat();
  assert.deepEqual([pos(s.f(1)), pos(s.f(2))], [[4, 0], [4, 3]]);
});
test('in half-time only beats 1 and 3 count, and hits take two hearts', () => {
  const s = setup(2); s.section(3);
  s.until(s.when(3 * G.BEATS + 1));
  s.press(1, 'strike', RIGHT);
  assert.equal(s.f(1).moves.get(3 * G.BEATS + 2)?.act, 'trip');
  s.until(s.when(3 * G.BEATS + 3));
  s.put(1, 3, 3, { hp: 3 }); s.put(2, 4, 3, { hp: 3 });
  s.beat([1, 'strike', RIGHT]);
  assert.equal(s.f(2).hp, 1);
});
test('lanes warn for three beats, then fire on the fourth', () => {
  const s = setup(2, { song: 2 }); s.section(2);
  assert.equal(G.formAt(1, 2 * G.BEATS, s.m.settings), 'strobe');
  const b = 2 * G.BEATS + 4, warn = G.hazards(s.m.floor, 'strobe', b, s.m.seed).warn, hot = G.hazards(s.m.floor, 'strobe', b + 3, s.m.seed).hot;
  assert.deepEqual(warn, hot);
  s.until(s.when(b + 2) + 0.31);
  const [bad] = hot, good = s.m.floor.pads.findIndex((p, c) => p && !hot.has(c));
  s.put(1, bad % s.m.floor.w, Math.floor(bad / s.m.floor.w), { hp: 3 }); s.put(2, good % s.m.floor.w, Math.floor(good / s.m.floor.w), { hp: 3 });
  s.beat();
  assert.deepEqual([s.f(1).hp, s.f(2).hp], [2, 3]);
});
test('in the drop, striped pads fall and leave enough to stand on; the floor comes back after', () => {
  for (const song of [0, 1, 2]) {
    const f = G.floorFor(song, 13, 9), pads = f.pads.filter(Boolean).length;
    for (let bar = 1; bar < 8; bar++) {
      const prev = G.hazards(f, 'drop', bar * 4 - 1, 77), next = G.hazards(f, 'drop', bar * 4, 77);
      for (const c of next.gone) assert.ok(prev.gone.has(c) || prev.warn.has(c));
      assert.ok(pads - next.gone.size > 20);
    }
  }
  const s = setup(2); s.section(4);
  const b = 4 * G.BEATS + 4;
  s.until(s.when(b - 1) + 0.31);
  const [bad] = G.hazards(s.m.floor, 'drop', b - 1, s.m.seed).warn, w = s.m.floor.w;
  s.put(1, bad % w, Math.floor(bad / w)); s.put(2, 4, 3, { hitBy: 0 });
  s.beat();
  assert.deepEqual([s.f(1).life, s.f(2).kos], ['out', 0]);
  assert.equal(G.hazards(s.m.floor, G.formAt(0, 5 * G.BEATS, s.m.settings), 5 * G.BEATS, s.m.seed).gone.size, 0);
});

// ---- matches ----
test('the song ends the match; most knockouts wins, then fewest falls', () => {
  const s = setup(3, { length: 4, arena: 0 });
  s.section(4);
  Object.assign(s.f(1), { kos: 2, falls: 1 }); Object.assign(s.f(2), { kos: 2, falls: 0 });
  s.until(s.when(s.m.end) + 0.1);
  assert.deepEqual([s.m.phase, s.m.winners], ['over', [2]]);
  s.until(s.now() + G.OVER + 0.1);
  assert.equal(s.m.result, 'p2 wins!');
  assert.equal(s.music.playing()?.mode, 'lobby');
});
test('a match nobody scored in is a draw', () => {
  const s = setup(2, { length: 4, arena: 0 });
  s.until(s.when(s.m.end) + G.OVER + 1);
  assert.equal(s.m.result, 'Nobody wins!');
});
test('last one standing: out of lives is out, and the last fighter wins at once', () => {
  const s = ring(2, { win: 1 });
  s.f(2).lives = 1; s.put(1, 1, 3); s.put(2, 0, 3);
  s.beat([1, 'step', LEFT]);
  s.until(s.now() + 0.1);
  assert.deepEqual([s.m.phase, s.m.winners], ['over', [1]]);
});
test('late joiners play in a knockout match, and wait for the next one in last one standing', () => {
  for (const win of [0, 1]) {
    const s = ring(2, { win });
    s.people.push({ id: 3, name: 'p3', color: 2, connected: true }); s.m.join(3, 2);
    assert.equal(s.f(3).life, 'bench');
    s.until(s.now() + 4);
    assert.equal(s.f(3).life, win ? 'bench' : 'in');
  }
});
test('someone who drops is taken off the floor, and returns with the same hearts and score', () => {
  const s = ring();
  Object.assign(s.f(2), { hp: 1, kos: 2 });
  s.m.leave(2);
  assert.equal(s.f(2).life, 'bench');
  s.until(s.now() + 2); s.m.join(2, 1); s.until(s.now() + 4);
  assert.deepEqual([s.f(2).life, s.f(2).hp, s.f(2).kos, s.f(2).lives], ['in', 1, 2, 3]);
});
test('the match ends when everyone else has left for good', () => {
  const s = ring();
  s.m.leave(2); s.until(s.now() + 3);
  assert.equal(s.m.phase, 'play');
  s.m.remove(2); s.until(s.now() + 1);
  assert.deepEqual([s.m.phase, s.m.winners], ['over', [1]]);
});
test('alone you get a bot to spar with, and eight fighters is the most there are', () => {
  assert.equal(setup(1).m.fighters.filter(f => isRobot(f.id)).length, 1);
  const s = setup(6, { bots: 3 });
  assert.equal(s.m.fighters.length, 8);
  assert.equal(new Set(s.m.fighters.map(f => f.color)).size, 8);
});
test('a newcomer never shares a color with a bot', () => {
  const s = setup(1, { bots: 3 }), taken = s.m.fighters.find(f => isRobot(f.id))!.color;
  s.people.push({ id: 9, name: 'new', color: taken, connected: true }); s.m.join(9, taken);
  assert.equal(new Set(s.m.fighters.map(f => f.color)).size, 5);
});
test('whole matches of bots finish, with nobody sharing a pad or standing on nothing', () => {
  for (let seed = 0; seed < 9; seed++) {
    const s = setup(1, { song: 1 + (seed % 3), bots: 3, length: 4, win: seed % 2 }, seed);
    let kos = 0, at = 0;
    while (!s.m.result) {
      s.until(s.now() + 0.05);
      for (const e of s.m.view().events) if (e.e === 'out') kos++;
      const on = s.m.fighters.filter(f => f.life === 'in');
      assert.equal(new Set(on.map(f => `${f.x},${f.y}`)).size, on.length);
      if (s.m.phase === 'play' && s.m.next > at) {
        at = s.m.next;
        const gone = G.hazards(s.m.floor, G.formAt(s.m.song, at - 1, s.m.settings), at - 1, s.m.seed).gone;
        for (const f of on) assert.ok(s.m.floor.pads[f.y * s.m.floor.w + f.x] && !gone.has(f.y * s.m.floor.w + f.x), `${seed} ${at}`);
      }
    }
    assert.ok(kos > 2, `seed ${seed}: ${kos}`);
  }
});

// ---- in a room ----
test('from the shelf to a rematch, over the real room', () => {
  let t = 0;
  const room = new Room('TST', [offBeat], () => t), got: any[] = [];
  const a = room.join('a', 'ta', m => got.push(JSON.parse(m))) as Player;
  room.join('b', 'tb', () => {});
  const run = (s: number) => { for (let i = 0; i < s * 60; i++) { t += TICK; room.tick(); } };
  room.pick(a, 'off-beat', { length: 4 }); room.start(a); run(1);
  const first = room.match as BeatMatch;
  assert.equal(room.music.playing()?.mode, 'brawl');
  run(110);
  assert.equal(room.phase, 'ended');
  assert.equal(room.music.playing()?.mode, 'lobby');
  const view = got.findLast(m => m.t === 'view').view as G.View;
  assert.equal(view.phase, 'over');
  room.start(a); run(1);
  assert.equal(room.phase, 'match');
  assert.notEqual((room.match as BeatMatch).song, first.song);
  room.toSetup(a); run(1);
  assert.equal(room.music.playing()?.mode, 'lobby');
});
