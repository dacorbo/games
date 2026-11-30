// Carries the eye smoothly over steps, which the feet take all at once.

/** How fast the eye catches up. Faster shows each step, slower leaves it too far behind on long stairs. */
const RATE = 20;

export class Climb {
  private off = 0;
  private v = 0;
  private rise = 0;
  reset() { this.off = this.v = this.rise = 0; }
  /** Every tick: how far the feet stepped up or down in it, or 0. */
  tick(rise: number) { this.rise = rise; this.off -= rise; }
  /** Every frame. A critically damped spring, solved exactly, so frame rate doesn't matter. */
  fade(dt: number) {
    const k = Math.exp(-RATE * dt), j = this.v + RATE * this.off;
    this.off = (this.off + j * dt) * k; this.v = (this.v - RATE * j * dt) * k;
  }
  /** How far above the drawn feet's usual eye it is, `f` of the way through this tick. The feet are drawn easing through the step, so only that much of it is undone. */
  at(f: number) { return this.off + this.rise * (1 - f); }
}
