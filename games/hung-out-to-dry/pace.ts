// What to give up when a machine can't keep up: fewer pixels, then the brush, then fewer pixels still. The ink stays.

/** Frames longer than SLOW count against it, until there have been LONG seconds of them. Quicker ones make up for them. */
export const SLOW = 1 / 45, LONG = 1.2, FORGIVE = 0.7;
/** How far the pixels go down before the brush goes, and after. */
export const SOFT = 0.85, LEAST = 0.5, STEP = 0.85;
/** The first frames are slow on anything. */
const WARM = 60;
export class Pace {
  ratio: number; brushed: boolean;
  private slow = 0; private seen = 0;
  constructor(ratio: number, brushed = true) { this.ratio = ratio; this.brushed = brushed; }
  /** True if something was given up. A frame after a long sleep says nothing about how fast the machine is. */
  frame(dt: number): boolean {
    if (this.seen < WARM) { this.seen++; return false; }
    if (dt > 0.5) return false;
    if (dt > SLOW) this.slow += Math.min(dt, 0.1); else this.slow = Math.max(0, this.slow - dt * FORGIVE);
    if (this.slow < LONG) return false;
    this.slow = 0;
    if (this.ratio > SOFT) this.ratio = Math.max(SOFT, this.ratio * STEP);
    else if (this.brushed) this.brushed = false;
    else if (this.ratio > LEAST) this.ratio = Math.max(LEAST, this.ratio * STEP);
    else return false;
    return true;
  }
}
