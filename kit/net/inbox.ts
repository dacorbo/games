// The server's side of a player's controls. What is in them is the game's business.

/** Controls in order, one per tick, however unevenly they arrive. */
export class Inbox<C> {
  ack = 0;
  private queue: { seq: number; k: C }[] = [];
  private held: C;
  private dry = 0; private spare = 0; private least = 0;
  private idle: C;
  private merge: (next: C, skipped: C) => C;

  /** `merge` carries whatever can't be lost, such as a press, from a control that is skipped into the next. */
  constructor(idle: C, merge: (next: C, skipped: C) => C = next => next) { this.idle = this.held = idle; this.merge = merge; }

  /** `seq` is untrusted, but `k` must be tidy already. */
  push(seq: unknown, k: C) {
    if (!Number.isSafeInteger(seq) || (seq as number) <= (this.queue.at(-1)?.seq ?? this.ack) || this.queue.length >= 20) return;
    this.queue.push({ seq: seq as number, k });
  }
  next(): C {
    // A gap repeats what they were doing for a moment, which also builds just enough slack to ride out the next one.
    const p = this.queue.shift();
    if (!p) { if (++this.dry > 30) this.held = this.idle; return this.held; }
    this.dry = 0;
    this.use(p.seq, p.k);
    // Slack that has gone unused for a second is only delay, so one control is skipped.
    this.least = Math.min(this.least, this.queue.length);
    if (++this.spare >= 60) {
      if (this.least > 1 || this.queue.length > 12) { const extra = this.queue.shift(); if (extra) this.use(extra.seq, this.merge(extra.k, p.k)); }
      this.spare = 0; this.least = this.queue.length;
    }
    return this.held;
  }
  private use(seq: number, k: C) { this.ack = seq; this.held = k; }
  /** The browser starts counting again. */
  reset() { this.ack = 0; this.queue = []; this.held = this.idle; this.dry = this.spare = this.least = 0; }
}

/** Runs each control exactly once or not at all. Earned credit absorbs jitter without letting anyone move faster than real time. */
export class Metered<C> {
  ack = 0;
  private queue: { seq: number; k: C }[] = [];
  private credit = 0;
  private most: number;
  /** `most` is how many ticks can be waiting, or owed. */
  constructor(most = 12) { this.most = most; }

  push(seq: unknown, k: C) {
    if (!Number.isSafeInteger(seq) || (seq as number) <= (this.queue.at(-1)?.seq ?? this.ack)) return;
    this.queue.push({ seq: seq as number, k });
    if (this.queue.length > this.most) this.queue.shift();
  }
  /** Call once a tick. `apply` runs once, not at all, or twice to catch up. */
  drain(apply: (k: C) => void) {
    this.credit = Math.min(this.most, this.credit + 1);
    for (let n = 0; n < 2 && this.queue.length && this.credit >= 1; n++) {
      if (n && this.queue.length < 2) break;
      this.credit--;
      const { seq, k } = this.queue.shift()!;
      this.ack = seq;
      apply(k);
    }
  }
  /** Forgets what hasn't run yet. */
  drop() { this.queue = []; }
  /** The browser starts counting again. */
  reset() { this.drop(); this.ack = 0; }
}
