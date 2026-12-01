// The server's side of a player's controls: used in order and at real speed, however unevenly they arrive.
import { IDLE, MAX_BATCH, unpack, CROUCH, ITEM, LIGHT, OUTFIT, ZOOM, type Control } from './protocol.ts';

/** `seq` is 0 for a tick made up because nothing arrived. */
export type Step = { seq: number; k: Control };
/** Ticks of silence that can be made up for later, and after which a body goes on without its player. */
export const SLACK = 12;
/** Controls run in one tick when catching up. */
export const BURST = 4;
/** A seq further ahead than this is nonsense. */
const LEAP = 3600, SPAN = 60;

export class Inbox {
  ack = 0;
  /** The last control used, for looking around. */
  held: Control = IDLE;
  private queue: Step[] = [];
  private last = 0; private owed = SLACK / 2; private dry = 0;
  /** Ticks their body has fallen behind real time. */
  private behind = 0;
  private span = 0; private least = Infinity;

  /** Untrusted. */
  push(k: unknown) {
    if (!Array.isArray(k) || k.length > MAX_BATCH) return;
    for (const p of k) {
      const c = unpack(p);
      if (!c || c.seq <= this.last || c.seq > this.last + LEAP) continue;
      this.last = c.seq;
      this.queue.push(c);
    }
    // After a long gap only the newest can still be run in time.
    if (this.queue.length > 2 * SLACK) this.queue.splice(0, this.queue.length - SLACK);
  }
  /** What to run this tick: usually one, none in a short gap, a few just after it. Never more than one a tick on the whole. */
  next(): Step[] {
    this.owed = Math.min(SLACK, this.owed + 1);
    const out = this.queue.splice(0, Math.min(Math.floor(this.owed), BURST));
    if (out.length) {
      this.dry = 0;
      const s = out.at(-1)!;
      this.ack = s.seq; this.held = s.k;
    } else this.dry++;
    // Otherwise someone could hang in the air by going quiet, or by only whispering. Nothing is fired or jumped for them, and after a while they stop.
    this.behind = Math.max(0, this.behind + 1 - out.length);
    if (this.behind > SLACK) { this.behind--; out.push({ seq: 0, k: { ...this.held, b: this.held.b & (CROUCH | ITEM | ZOOM | LIGHT | OUTFIT), ...(this.dry > SLACK ? { side: 0, fwd: 0 } : {}) } }); }
    // Old gaps are forgiven slowly, so that ordinary lateness long after one is still exact.
    else if (out.length) this.behind = Math.max(0, this.behind - 0.1);
    this.owed -= out.length;
    // Controls that keep waiting are only delay, as when a browser's clock is a little fast.
    this.least = Math.min(this.least, this.queue.length);
    if (++this.span >= SPAN) {
      if (this.least > 2) this.queue.splice(0, this.least - 1);
      this.span = 0; this.least = Infinity;
    }
    return out;
  }
  /** The browser starts counting again. */
  reset() { this.ack = this.last = this.dry = this.behind = this.span = 0; this.queue = []; this.owed = SLACK / 2; this.least = Infinity; this.held = { ...this.held, b: this.held.b & (ITEM | OUTFIT), side: 0, fwd: 0 }; }
}
