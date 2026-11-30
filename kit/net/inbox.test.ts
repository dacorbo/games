import test from 'node:test';
import assert from 'node:assert/strict';
import { seeded } from '../math.ts';
import { Inbox, Metered } from './inbox.ts';

// As the racers had it, before there was one of these for all of them. `keep` is the line that only Repo Derby's differed in.
type K = { dx: number; f: boolean };
const IDLE: K = { dx: 0, f: false };
class Was {
  ack = 0;
  private queue: (K & { seq: number })[] = [];
  private held: K = IDLE;
  private dry = 0; private spare = 0; private least = 0;
  private keep: boolean;
  constructor(keep: boolean) { this.keep = keep; }
  push(seq: unknown, k: K) {
    if (!Number.isSafeInteger(seq) || (seq as number) <= (this.queue.at(-1)?.seq ?? this.ack) || this.queue.length >= 20) return;
    this.queue.push({ seq: seq as number, ...k });
  }
  next(): K {
    const p = this.queue.shift();
    if (!p) { if (++this.dry > 30) this.held = IDLE; return this.held; }
    this.dry = 0;
    this.use(p);
    this.least = Math.min(this.least, this.queue.length);
    if (++this.spare >= 60) {
      if (this.least > 1 || this.queue.length > 12) { const extra = this.queue.shift(); if (extra) this.use(this.keep ? { ...extra, f: extra.f || p.f } : extra); }
      this.spare = 0; this.least = this.queue.length;
    }
    return this.held;
  }
  private use({ seq, ...k }: K & { seq: number }) { this.ack = seq; this.held = k; }
  reset() { this.ack = 0; this.queue = []; this.held = IDLE; this.dry = this.spare = this.least = 0; }
}
for (const keep of [false, true]) test(`an inbox does what the racers' did, ${keep ? 'merging' : 'dropping'} what it skips`, () => {
  let skips = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const r = seeded(seed), was = new Was(keep), now = new Inbox<K>(IDLE, keep ? (k, skipped) => (skips++, { ...k, f: k.f || skipped.f }) : k => (skips++, k));
    const pace = 0.2 + r() * 1.4;
    for (let t = 0, seq = 0, owed = 0; t < 900; t++) {
      owed += pace * (r() < 0.1 ? 8 * r() : r());
      for (; owed >= 1; owed--) { const k = { dx: Math.floor(r() * 3) - 1, f: r() < 0.2 }, s = r() < 0.03 ? [seq, -1, 1.5, '9', null, NaN][Math.floor(r() * 6)] : ++seq; was.push(s, k); now.push(s, k); }
      if (r() < 0.004) { was.reset(); now.reset(); seq = 0; }
      if (r() < 0.004) owed = -50;
      assert.deepEqual(now.next(), was.next()); assert.equal(now.ack, was.ack);
    }
  }
  assert.ok(skips > 20);
});

// As Boom Party and Night Shift had it.
class Drained {
  queue: { seq: number; n: number }[] = []; ack = 0; credit = 0;
  push(seq: unknown, n: number) {
    if (!Number.isSafeInteger(seq) || (seq as number) <= (this.queue.at(-1)?.seq ?? this.ack)) return;
    this.queue.push({ seq: seq as number, n });
    if (this.queue.length > 12) this.queue.shift();
  }
  drain(apply: (n: number) => void) {
    this.credit = Math.min(12, this.credit + 1);
    for (let n = 0; n < 2 && this.queue.length && this.credit >= 1; n++) {
      if (n && this.queue.length < 2) break;
      this.credit--;
      const i = this.queue.shift()!;
      this.ack = i.seq;
      apply(i.n);
    }
  }
}
test('a metered queue does what the hand-rolled ones did, and never outruns real time', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const r = seeded(seed), was = new Drained(), now = new Metered<number>();
    let ran = 0;
    for (let t = 0, seq = 0; t < 600; t++) {
      for (let k = Math.floor(r() * (r() < 0.1 ? 12 : 2.5)); k > 0; k--) { const s = r() < 0.05 ? [seq, 0.5, '3', Infinity][Math.floor(r() * 4)] : ++seq; was.push(s, t * 100 + k); now.push(s, t * 100 + k); }
      if (r() < 0.01) { was.queue = []; now.drop(); }
      if (r() < 0.004) { was.queue = []; was.ack = seq = 0; now.reset(); }
      const a: number[] = [], b: number[] = [];
      was.drain(n => a.push(n)); now.drain(n => b.push(n));
      assert.deepEqual(b, a); assert.equal(now.ack, was.ack);
      ran += b.length;
    }
    assert.ok(ran <= 600);
  }
});

// As Stool Pigeon had it: longer, refusing what doesn't fit, and as many at once as are owed.
class Saved {
  queue: { seq: number; n: number }[] = []; ack = 0; credit = 0;
  push(seq: unknown, n: number) {
    if (!Number.isSafeInteger(seq) || (seq as number) <= (this.queue.at(-1)?.seq ?? this.ack) || this.queue.length >= 30) return;
    this.queue.push({ seq: seq as number, n });
  }
  drain(apply: (n: number) => void) {
    this.credit = Math.min(10, this.credit + 1);
    while (this.queue.length && this.credit >= 1) { const i = this.queue.shift()!; this.credit--; this.ack = i.seq; apply(i.n); }
  }
}
test('a metered queue can have limits of its own, and does what Stool Pigeon’s did after stalls of any length', () => {
  let most = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const r = seeded(seed), was = new Saved(), now = new Metered<number>({ queue: 30, credit: 10, perTick: Infinity, cushion: 0, full: 'refuse' });
    for (let t = 0, seq = 0, until = 0, late: number[] = []; t < 900; t++) {
      late.push(++seq);
      if (t >= until) { for (const s of late) { was.push(s, s); now.push(s, s); } late = []; if (r() < 0.05) until = t + 6 + r() * 60; }
      if (r() < 0.004) { was.queue = []; was.ack = seq = 0; now.reset(); }
      const a: number[] = [], b: number[] = [];
      was.drain(n => a.push(n)); now.drain(n => b.push(n));
      assert.deepEqual(b, a); assert.equal(now.ack, was.ack);
      most = Math.max(most, b.length);
    }
  }
  assert.equal(most, 10);
});
