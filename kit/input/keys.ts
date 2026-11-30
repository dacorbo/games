const STALE = 0.5; // seconds after which a tap nobody asked about, such as one from before the match, is dropped

/** Keys by code (or any other name), read once a tick. A tap shorter than a tick still counts. */
export class Keys {
  private held = new Set<string>();
  private taps = new Map<string, number>();
  private now = new Set<string>();
  /** Says whether it wasn't already down. */
  press(code: string, at: number) {
    if (this.held.has(code)) return false;
    this.held.add(code); this.taps.set(code, at);
    return true;
  }
  /** Still down, as a key that repeats says it is. Not a tap. */
  hold(code: string) { this.held.add(code); }
  release(code: string) { this.held.delete(code); }
  clear() { this.held.clear(); this.taps.clear(); this.now.clear(); }
  /** Call once a tick, before asking anything. */
  read(at: number) {
    this.now = new Set([...this.taps].filter(([, t]) => at - t < STALE).map(([c]) => c));
    this.taps.clear();
  }
  down(codes: readonly string[]) { return codes.some(c => this.held.has(c)); }
  /** Pressed since the last read. */
  hit(codes: readonly string[]) { return codes.some(c => this.now.has(c)); }
  on(codes: readonly string[]) { return this.down(codes) || this.hit(codes); }
  /** -1, 0 or 1. What is still held beats what was only tapped. */
  axis(less: readonly string[], more: readonly string[]) {
    return this.down(less) || this.down(more) ? +this.down(more) - +this.down(less) : +this.hit(more) - +this.hit(less);
  }
}
