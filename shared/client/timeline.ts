/** Recent server views, for drawing others slightly in the past, blended between two known positions. */
export class Timeline<V extends { time: number }> {
  /** Oldest first. */
  readonly seen: V[] = [];
  private offset = Infinity;
  /** The server's clock as of the newest view that could have arrived by `now`. */
  time(now: number) { return now - this.offset; }
  push(v: V, now: number) {
    // The smallest delay seen is the best estimate of the clock difference.
    this.offset = Math.min(this.offset + 0.0002, now - v.time);
    this.seen.push(v);
    if (this.seen.length > 30) this.seen.shift();
  }
  /** The views either side of the moment to draw, and how far between them it is. Push one first. */
  at(now: number, behind = 0.1) {
    const t = this.time(now) - behind;
    let i = this.seen.length - 1;
    while (i > 0 && this.seen[i].time > t) i--;
    const a = this.seen[i], b = this.seen[i + 1] ?? a;
    return { a, b, f: b.time > a.time ? Math.max(0, Math.min(1, (t - a.time) / (b.time - a.time))) : 0 };
  }
}
