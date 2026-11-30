// Runs the race ahead of the server, so your own ride answers at once and everyone is drawn in the same moment as you.
import * as P from './physics.ts';
import type * as T from './track.ts';
import { TICK } from '../../shared/protocol.ts';

export type Ran = P.Car & { k: P.Control };
type Pending = P.Control & { seq: number };
/** More than this and it is a jump, not a correction. */
const JUMP = 7, AHEAD = 45;

export class Predictor {
  cars: Ran[] = [];
  t = 0;
  seq = 0;
  /** How far each car is drawn from where it now belongs. Fades quickly. */
  off = new Map<number, { x: number; y: number; z: number; h: number }>();
  private pending: Pending[] = [];
  private me: number;
  constructor(me: number) { this.me = me; }

  /** A server state, and the last of our controls it includes. Nothing moves until the race is `going`. */
  snap(track: T.Track, cars: readonly Ran[], t: number, ack: number, going = true) {
    const was = new Map(this.cars.map(c => [c.id, c]));
    this.cars = cars.map(c => ({ ...c }));
    this.t = t;
    this.pending = this.pending.filter(p => p.seq > ack);
    if (going) for (const p of this.pending) this.step(track, p);
    for (const c of this.cars) {
      const w = was.get(c.id), o = this.off.get(c.id) ?? { x: 0, y: 0, z: 0, h: 0 };
      if (!w) { this.off.delete(c.id); continue; }
      const n = { x: o.x + w.x - c.x, y: o.y + w.y - c.y, z: o.z + w.z - c.z, h: o.h + Math.atan2(Math.sin(w.h - c.h), Math.cos(w.h - c.h)) };
      this.off.set(c.id, Math.hypot(n.x, n.y) > JUMP ? { x: 0, y: 0, z: 0, h: 0 } : n);
    }
  }
  /** One tick of our own controls. Returns what it hit. */
  tick(track: T.Track, k: P.Control): P.Hit[] {
    if (this.pending.length >= AHEAD) return []; // too far behind to guess any further
    return this.step(track, k);
  }
  /** Numbers our controls and keeps them until the server has used them. */
  send(k: P.Control): Pending {
    const p = { ...k, seq: ++this.seq };
    this.pending.push(p);
    if (this.pending.length > AHEAD) this.pending.shift();
    return p;
  }
  private step(track: T.Track, mine: P.Control) {
    const by = new Map(this.cars.map(c => [c.id, c.k]));
    this.t += TICK;
    return P.step(track, this.cars, id => (id === this.me ? mine : by.get(id) ?? P.IDLE), this.t, TICK);
  }
  fade(dt: number) { const k = Math.exp(-dt * 11); for (const o of this.off.values()) { o.x *= k; o.y *= k; o.z *= k; o.h *= k; } }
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
