// Runs the race ahead of the server, so your own hearse answers at once and everyone is drawn in the same moment as you.
import * as P from './physics.ts';
import type { Course } from './course.ts';
import { TICK } from '../../shared/protocol.ts';

export type Ran = P.Car & P.Control;
type Pending = P.Control & { seq: number };
export type Off = { x: number; z: number; a: number; lane: number };
const NONE: Off = { x: 0, z: 0, a: 0, lane: 0 };
/** More than this and it is a jump, not a correction. */
const JUMP = 7, AHEAD = 45;

export class Predictor {
  cars: Ran[] = [];
  coffins: P.Coffin[] = [];
  seq = 0;
  /** How far each thing is drawn from where it now belongs. Fades quickly. */
  off = new Map<number, Off>();
  boxOff = new Map<number, Off>();
  private pending: Pending[] = [];
  private me: number;
  constructor(me: number) { this.me = me; }

  /** A server state, and the last of our controls it includes. Nothing moves unless the race is `going`. */
  snap(c: Course, cars: readonly Ran[], coffins: readonly P.Coffin[], ack: number, rules: P.Rules, going = true) {
    const was = new Map(this.cars.map(b => [b.id, b])), wasBox = new Map(this.coffins.map(f => [f.id, f]));
    this.cars = cars.map(b => ({ ...b })); this.coffins = coffins.map(f => ({ ...f }));
    this.pending = this.pending.filter(p => p.seq > ack);
    if (going) for (const p of this.pending) this.step(c, p, rules);
    const shift = (to: Map<number, Off>, id: number, a: Off, b: Off | undefined) => {
      const o = to.get(id) ?? NONE;
      if (!b) { to.delete(id); return; }
      const n = { x: o.x + b.x - a.x, z: o.z + b.z - a.z, a: P.turned(o.a + b.a - a.a), lane: o.lane + b.lane - a.lane };
      to.set(id, Math.hypot(n.x, n.z) > JUMP ? { ...NONE } : n);
    };
    for (const b of this.cars) { const w = was.get(b.id); shift(this.off, b.id, b, w && w.life !== 'out' && b.life !== 'out' ? w : undefined); }
    for (const f of this.coffins) { const w = wasBox.get(f.id); shift(this.boxOff, f.id, f, w && !w.by && !f.by ? w : undefined); }
  }
  /** One tick of our own controls. Returns what it hit. */
  tick(c: Course, k: P.Control, rules: P.Rules): P.Hit[] {
    return this.pending.length >= AHEAD ? [] : this.step(c, k, rules); // too far behind to guess any further
  }
  /** Numbers our controls and keeps them until the server has used them. */
  send(k: P.Control): Pending {
    const p = { ...k, seq: ++this.seq };
    this.pending.push(p);
    if (this.pending.length > AHEAD) this.pending.shift();
    return p;
  }
  private step(c: Course, mine: P.Control, rules: P.Rules) {
    const by = new Map(this.cars.map(b => [b.id, b]));
    const hits = P.step(c, this, id => (id === this.me ? mine : by.get(id) ?? P.IDLE), TICK, rules);
    // What anyone else presses next isn't known, so a change of lane is only repeated if they go on holding it.
    for (const b of this.cars) if (b.id !== this.me) b.dy = 0;
    return hits;
  }
  fade(dt: number) {
    const k = Math.exp(-dt * 11);
    for (const m of [this.off, this.boxOff]) for (const o of m.values()) { o.x *= k; o.z *= k; o.a *= k; o.lane *= k; }
  }
}

/** The server's side: a player's controls in order, one per tick, however unevenly they arrive. */
export class Inbox {
  ack = 0;
  private queue: Pending[] = [];
  private held: P.Control = P.IDLE;
  private dry = 0; private spare = 0; private least = 0;

  push(seq: unknown, k: P.Control) {
    if (!Number.isSafeInteger(seq) || (seq as number) <= (this.queue.at(-1)?.seq ?? this.ack) || this.queue.length >= 20) return;
    this.queue.push({ seq: seq as number, ...k });
  }
  next(): P.Control {
    // A gap repeats what they were doing for a moment, which also builds just enough slack to ride out the next one.
    const p = this.queue.shift();
    if (!p) { if (++this.dry > 30) this.held = P.IDLE; return this.held; }
    this.dry = 0;
    this.use(p);
    // Slack that has gone unused for a second is only delay, so one control is skipped.
    this.least = Math.min(this.least, this.queue.length);
    if (++this.spare >= 60) {
      if (this.least > 1 || this.queue.length > 12) { const extra = this.queue.shift(); if (extra) this.use(extra); }
      this.spare = 0; this.least = this.queue.length;
    }
    return this.held;
  }
  private use({ seq, ...k }: Pending) { this.ack = seq; this.held = k; }
  reset() { this.ack = 0; this.queue = []; this.held = P.IDLE; this.dry = this.spare = this.least = 0; }
}
