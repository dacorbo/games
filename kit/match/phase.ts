import { TICK } from '../../shared/protocol.ts';

/** What part of the match it is and how long is left of it. */
export class Phases<P extends string> {
  phase: P;
  left: number;
  /** How long it has been this phase. */
  t = 0;
  constructor(phase: P, left = 0) { this.phase = phase; this.left = left; }
  is(...phases: P[]) { return phases.includes(this.phase); }
  enter(phase: P, left = 0) { this.phase = phase; this.left = left; this.t = 0; }
  /** True once time is up. A phase with no time limit is always out of time. */
  tick(dt = TICK) { this.t += dt; this.left = Math.max(0, this.left - dt); return this.left === 0; }
  /** Leaves no more than this. True if that changed anything, as when the first one home starts a short clock. */
  hurry(seconds: number) { if (this.left <= seconds) return false; this.left = seconds; return true; }
}
