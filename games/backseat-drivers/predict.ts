// Runs the driver's car ahead of the server, so it answers at once. The driver's browser only has the road and the
// rivals it can see through the fog, which is all its own car can touch. Rivals are assumed to keep going as they were.
import * as P from './physics.ts';
import type { Road } from './track.ts';
import { TICK } from '../../shared/protocol.ts';

type Pending = P.Control & { seq: number };
/** More than this and it is a jump, not a correction. */
const JUMP = 5, AHEAD = 45;

export class Predictor {
  cars: P.Car[] = [];
  me = -1;
  /** How far each car is drawn from where it now belongs. Fades quickly. */
  off = new Map<number, { x: number; y: number; z: number }>();
  private seq = 0;
  private pending: Pending[] = [];

  /** A server state, and the last of our controls it includes. `going` is false while the car isn't ours to drive. */
  snap(r: Road, cars: readonly P.Car[], hazards: readonly P.Hazard[], me: number, ack: number, going: boolean) {
    const was = new Map(this.cars.map(c => [c.id, c]));
    this.me = me;
    this.cars = cars.map(c => ({ ...c }));
    this.pending = going ? this.pending.filter(p => p.seq > ack) : [];
    for (const p of this.pending) P.step(r, this.cars, id => (id === me ? p : null), hazards, TICK);
    for (const c of this.cars) {
      const w = was.get(c.id), o = this.off.get(c.id) ?? { x: 0, y: 0, z: 0 };
      const n = w ? { x: o.x + w.x - c.x, y: o.y + w.y - c.y, z: o.z + w.z - c.z } : { x: 0, y: 0, z: 0 };
      this.off.set(c.id, Math.hypot(n.x, n.y) > JUMP ? { x: 0, y: 0, z: 0 } : n);
    }
  }
  /** One tick of our own controls, numbered and kept until the server has used them. */
  tick(r: Road, k: P.Control, hazards: readonly P.Hazard[], going: boolean): { run: Pending; hits: P.Hit[] } {
    const run = { ...k, seq: ++this.seq };
    this.pending.push(run);
    if (this.pending.length > AHEAD) { this.pending.shift(); return { run, hits: [] }; } // too far behind to guess any further
    return { run, hits: going ? P.step(r, this.cars, id => (id === this.me ? k : null), hazards, TICK) : [] };
  }
  fade(dt: number) { const k = Math.exp(-dt * 10); for (const o of this.off.values()) { o.x *= k; o.y *= k; o.z *= k; } }
}

/** The server's side: a driver's controls in order, one per tick, however unevenly they arrive. */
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
