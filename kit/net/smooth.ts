// Hides corrections. Each thing is drawn off from where it now belongs, by an offset that fades.
import { turn } from '../math.ts';

type Vec<A extends string> = Record<A, number>;
export type SmoothOptions<A extends string> = {
  axes: readonly A[];
  /** Which of the axes are angles, and go the short way round. */
  angles?: readonly NoInfer<A>[];
  /** How an angle's new offset is worked out, if not by wrapping all of it. */
  angle?: (off: number, was: number, now: number) => number;
  /** Further off than this and it is a jump, not a correction. It is measured over `across`, or the first two axes. */
  jump?: number;
  across?: readonly NoInfer<A>[];
  /** Replaces `jump`. `moved` is this correction alone. */
  far?: (off: Vec<A>, moved: Vec<A>) => boolean;
  /** How fast it fades. */
  rate: number;
};

export class Smooth<A extends string, Id = number> {
  private offs = new Map<Id, Vec<A>>();
  private o: SmoothOptions<A>;
  private zero: Vec<A>;
  private across: readonly A[];
  constructor(o: SmoothOptions<A>) {
    this.o = o;
    this.zero = Object.freeze(this.none());
    this.across = o.across ?? o.axes.slice(0, 2);
  }
  private none() { const v = {} as Vec<A>; for (const a of this.o.axes) v[a] = 0; return v; }

  /** How far off to draw it. Not for writing to. */
  get(id: Id): Readonly<Vec<A>> { return this.offs.get(id) ?? this.zero; }
  has(id: Id) { return this.offs.has(id); }
  /** It was drawn from `was` and now belongs at `now`. With no `was` it is drawn just where it is. */
  shift(id: Id, was: Readonly<Vec<A>> | null | undefined, now: Readonly<Vec<A>>) {
    if (!was) { this.offs.delete(id); return; }
    const { axes, angles, angle, far } = this.o, o = this.get(id), n = {} as Vec<A>;
    for (const a of axes) n[a] = !angles?.includes(a) ? o[a] + was[a] - now[a] : angle ? angle(o[a], was[a], now[a]) : turn(o[a] + was[a] - now[a]);
    this.offs.set(id, (far ? far(n, this.moved(was, now)) : this.size(n) > (this.o.jump ?? Infinity)) ? this.none() : n);
  }
  private size(v: Vec<A>) { const [a, b, c] = this.across; return c === undefined ? Math.hypot(v[a], v[b] ?? 0) : Math.hypot(...this.across.map(a => v[a])); }
  private moved(was: Readonly<Vec<A>>, now: Readonly<Vec<A>>) { const v = {} as Vec<A>; for (const a of this.o.axes) v[a] = now[a] - was[a]; return v; }
  /** Shifts a whole list of things, by id. `on` is false for what isn't there to be drawn. Anything no longer listed is forgotten. */
  shiftAll<T extends { id: Id } & Vec<A>>(was: readonly T[], now: readonly T[], on: (t: T) => boolean = () => true) {
    const old = new Map(was.map(t => [t.id, t])), here = new Set(now.map(t => t.id));
    for (const t of old.keys()) if (!here.has(t)) this.offs.delete(t);
    for (const t of now) { const w = old.get(t.id); this.shift(t.id, w && on(w) && on(t) ? w : null, t); }
  }
  forget(id: Id) { this.offs.delete(id); }
  clear() { this.offs.clear(); }
  fade(dt: number) {
    const k = Math.exp(-dt * this.o.rate);
    for (const v of this.offs.values()) for (const a of this.o.axes) v[a] *= k;
  }
}
