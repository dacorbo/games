// Moving gently from one number to another, whatever the frame rate.

/** How much of the way to go this frame. A higher `rate` gets there sooner. */
export const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
export const glide = (at: number, to: number, rate: number, dt: number) => at + (to - at) * ease(rate, dt);
const apart = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
/** The same for an angle, turning the short way. */
export const glideAngle = (at: number, to: number, rate: number, dt: number) => at + apart(at, to) * ease(rate, dt);
export const mix = (a: number, b: number, f: number) => a + (b - a) * f;
export const mixAngle = (a: number, b: number, f: number) => a + apart(a, b) * f;
/** Between two known places. Anything further apart than `jump` went there at once, so isn't drawn on the way. */
export function mixPoint(a: { x: number; y: number }, b: { x: number; y: number }, f: number, jump = Infinity) {
  return Math.hypot(b.x - a.x, b.y - a.y) > jump ? { x: b.x, y: b.y } : { x: mix(a.x, b.x, f), y: mix(a.y, b.y, f) };
}

/** How long since the last tick, for carrying things on at their own speed until the next one. Frames rarely line up with ticks. */
export class Owed {
  private owed = 0;
  private step: number;
  constructor(step = 1 / 60) { this.step = step; }
  tick() { this.owed = Math.max(0, this.owed - this.step); }
  /** Seconds to carry on by, never more than one tick. */
  frame(dt: number) { return (this.owed = Math.min(this.step, this.owed + dt)); }
}
