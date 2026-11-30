// The browser's side: our controls, numbered and kept until the server has used them, to run again on top of what it says.

/** Controls the server hasn't used that may be guessed ahead on. */
export const AHEAD = 45;
export type Sent<C> = C & { seq: number };

export class Predictor<C extends object> {
  seq = 0;
  private list: Sent<C>[] = [];
  readonly limit: number;
  constructor(limit = AHEAD) { this.limit = limit; }

  get pending(): readonly Sent<C>[] { return this.list; }
  /** Too far behind to guess any further. */
  get full() { return this.list.length >= this.limit; }
  /** Numbers our controls. `keep` is false when there is nothing of ours to run them on. */
  send(k: C, keep = true): Sent<C> {
    const p = { ...k, seq: ++this.seq };
    if (keep) { this.list.push(p); if (this.list.length > this.limit) this.list.shift(); }
    return p;
  }
  /** Forgets what the server has used, then runs the rest again, or nothing if the match isn't moving. */
  snap(ack: number, step: ((k: Sent<C>) => void) | null = null) {
    this.list = this.list.filter(p => p.seq > ack);
    if (step) for (const p of this.list) step(p);
  }
  clear() { this.list = []; }
}
