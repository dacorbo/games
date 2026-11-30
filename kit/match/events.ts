/** What has happened since the last view. It can't grow without end, whatever the physics or a player does. */
export class Events<E> {
  private list: E[] = [];
  readonly most: number;
  constructor(most = 80) { this.most = most; }
  get size() { return this.list.length; }
  /** Dropped if there are too many already. */
  add(e: E) { if (this.list.length < this.most) this.list.push(e); }
  /** Never dropped, for what a browser can't do without. */
  must(...e: E[]) { this.list.push(...e); }
  /** Drops the oldest to make room instead. */
  latest(e: E) { this.list.push(e); if (this.list.length > this.most) this.list.splice(0, this.list.length - this.most); }
  /** All of them, for a view. The next starts from nothing. */
  take(): E[] { const l = this.list; this.list = []; return l; }
}
