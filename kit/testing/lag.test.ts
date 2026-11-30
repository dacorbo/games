import { test } from 'node:test';
import assert from 'node:assert/strict';
import { testMatch } from './match.ts';
import { lagged, Pipe } from './lag.ts';
import type { ServerGame } from '../../shared/server/match.ts';

/** Walks one way, as fast as you tell it to. */
const walk: ServerGame = {
  info: { id: 'walk', name: 'Walk', tagline: '', about: '', players: [1, 8], settings: {} },
  start: () => {
    const at = new Map<number, { x: number; ack: number; queue: { seq: number; dx: number }[] }>();
    return {
      result: null,
      tick() { for (const p of at.values()) { const i = p.queue.shift(); if (i) { p.x += i.dx; p.ack = i.seq; } } },
      input(id, data) { if (!at.has(id)) at.set(id, { x: 0, ack: 0, queue: [] }); at.get(id)!.queue.push(data as any); },
      join() {}, leave() {}, remove() {},
      view: () => ({ x: Object.fromEntries([...at].map(([id, p]) => [id, p.x])) }),
      viewFor: id => ({ ack: at.get(id)?.ack ?? 0 }),
    };
  },
};
test('a pipe delays and clumps, but never loses or reorders', () => {
  const p = new Pipe<number>({ delay: 0.1, jitter: 0.2, stall: { every: 1, seconds: 0.4 } }), got: number[] = [];
  let silence = 0;
  for (let i = 0; i < 300; i++) {
    if (i < 200) p.push(i / 60, i);
    const now = p.take(i / 60);
    if (now.length) got.push(...now); else silence++;
    assert.ok(now.every(n => n / 60 + 0.1 <= i / 60 + 1e-6));
  }
  assert.deepEqual(got, Array.from({ length: 200 }, (_, i) => i));
  assert.ok(silence > 60);
  assert.equal(p.size, 0);
});
test('a predictor behind lag is ahead of the server until it stops', () => {
  const t = testMatch(walk, 2);
  let seq = 0, ahead = 0, most = 0, on = true, right = 0;
  const pending: { seq: number; dx: number }[] = [];
  const me = {
    view: (v: any, own: any) => { pending.splice(0, pending.findIndex(p => p.seq > own.ack) < 0 ? pending.length : pending.findIndex(p => p.seq > own.ack)); ahead = (v.x[1] ?? 0) + pending.reduce((s, p) => s + p.dx, 0); },
    tick: () => { if (!on) return null; const i = { seq: ++seq, dx: 1 }; pending.push(i); ahead++; return i; },
  };
  const l = lagged(t, { 1: me }, { delay: 0.1, jitter: 0.05 });
  l.run(2, () => { most = Math.max(most, pending.length); if (ahead === seq) right++; });
  assert.equal(right, 120); // a perfect guess never needs correcting
  assert.ok(most >= 12 && most <= 24, `${most} unanswered`);
  on = false; l.run(1);
  assert.deepEqual([t.view().x[1], pending.length, ahead], [120, 0, 120]);
});
test('a test match goes the same way twice, and leaves luck alone outside it', () => {
  const lucky: ServerGame = { ...walk, start: () => ({ result: null, tick() {}, input() {}, join() {}, leave() {}, remove() {}, view: () => Math.random() }) };
  const a = testMatch(lucky, 1), b = testMatch(lucky, 1), real = Math.random;
  assert.deepEqual([a.view(), a.view()], [b.view(), b.view()]);
  assert.equal(Math.random, real);
});
