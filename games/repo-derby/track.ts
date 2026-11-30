// A closed loop of road: its shape, what lies on it, and where any spot is along it. X and Y are the ground, Z is up, all in metres.
import { angle } from '../../kit/math.ts';
import { Loop, sample, uniform } from '../../kit/racing/loop.ts';

export const THEMES = ['scrapyard', 'county', 'docks', 'snow'] as const;
export type Theme = (typeof THEMES)[number];
/** `at` is how far round the lap, 0 to 1. `off` is metres right of the middle of the road. */
type Spot = [at: number, off: number];
/** A track file. */
export type TrackDef = {
  name: string; tip: string; theme: Theme;
  wreck: { name: string; color: string };
  /** Half the width of the road. */
  half: number;
  /** Corners of the loop, in order, joined by a smooth curve. The start line is at the first. */
  path: [x: number, y: number, height: number][];
  /** Gas strips: drive over one for a burst of speed. */
  strips?: Spot[];
  /** Ramps, with how wide they are. */
  ramps?: [at: number, off: number, wide: number][];
  /** Slippery and slow ground, with their radius. */
  oil?: [at: number, off: number, r: number][];
  mud?: [at: number, off: number, r: number][];
  /** Concrete posts. */
  posts?: Spot[];
  /** A crane's magnet swinging across the road: how far each way, and seconds there and back. */
  magnets?: [at: number, reach: number, period: number][];
};
export const defineTrack = (t: TrackDef) => t;

/** Rough ground beside the road, up to the rail. */
export const SHOULDER = 4;
export const STRIP = { long: 3.4, wide: 1.5 }, RAMP = { long: 6, high: 1.3 }, POST = 0.6, MAGNET = 1.3;

export type Patch = { s: number; off: number; r: number; x: number; y: number };
export type Ramp = { s: number; off: number; wide: number };
export type Magnet = { s: number; reach: number; period: number };
export type Place = { s: number; off: number };
/** The road round, a metre or so at a time. */
export class Track extends Loop {
  readonly def: TrackDef;
  readonly half: number;
  /** How high it is, and which way it runs, as a vector. Right of it is (TY, -TX). */
  readonly H: Float64Array; readonly TX: Float64Array; readonly TY: Float64Array;
  readonly strips: Place[]; readonly ramps: Ramp[]; readonly oil: Patch[]; readonly mud: Patch[]; readonly posts: Patch[]; readonly magnets: Magnet[];

  constructor(def: TrackDef) {
    super(sample(def.path, [uniform, uniform, uniform]), 1);
    const { n, length, X, Y } = this, TX = this.TX = new Float64Array(n), TY = this.TY = new Float64Array(n);
    this.def = def; this.half = def.half; this.H = this.columns[2];
    for (let i = 0; i < n; i++) {
      const p = (i + n - 1) % n, q = (i + 1) % n, dx = X[q] - X[p], dy = Y[q] - Y[p], d = Math.hypot(dx, dy);
      TX[i] = dx / d; TY[i] = dy / d;
    }
    const patch = (at: number, off: number, r: number): Patch => { const s = at * length; return { s, off, r, ...this.spot(s, off) }; };
    this.strips = (def.strips ?? []).map(([at, off]) => ({ s: at * length, off }));
    this.ramps = (def.ramps ?? []).map(([at, off, wide]) => ({ s: at * length, off, wide }));
    this.oil = (def.oil ?? []).map(p => patch(...p)); this.mud = (def.mud ?? []).map(p => patch(...p));
    this.posts = (def.posts ?? []).map(([at, off]) => patch(at, off, POST));
    this.magnets = (def.magnets ?? []).map(([at, reach, period]) => ({ s: at * length, reach, period }));
  }

  // Wrapped a cheaper way than usual, as it is looked up for every point drawn. It differs in the last digit, which the physics was tuned with.
  private look(s: number) { this.seek(s, s - Math.floor(s / this.length) * this.length); }
  /** Which way the road runs, as a vector. */
  way(s: number) { this.look(s); const x = this.mix(this.TX), y = this.mix(this.TY), d = Math.sqrt(x * x + y * y); return { tx: x / d, ty: y / d }; }
  /** The same as an angle. */
  angle(s: number) { this.look(s); return Math.atan2(this.mix(this.TY), this.mix(this.TX)); }
  spot(s: number, off: number) {
    this.look(s);
    const x = this.mix(this.TX), y = this.mix(this.TY), d = off / Math.sqrt(x * x + y * y);
    return { x: this.mix(this.X) + y * d, y: this.mix(this.Y) - x * d };
  }
  /** Where (x, y) is along the road, looking only near `hint`. */
  locate(x: number, y: number, hint: number): Place {
    const i = this.walk(x, y, Math.floor(this.wrap(hint) / this.step) % this.n, 60);
    const f = (x - this.X[i]) * this.TX[i] + (y - this.Y[i]) * this.TY[i], s = this.wrap(i * this.step + f), { tx, ty } = this.way(s);
    return { s, off: (x - this.read(this.X, s)) * ty - (y - this.read(this.Y, s)) * tx };
  }
  height(s: number) { return this.read(this.H, s); }
  slope(s: number) { return (this.height(s + 2) - this.height(s - 2)) / 4; }
  /** Radians turned per metre; positive turns right. */
  curve(s: number) { return -angle(this.angle(s + 3) - this.angle(s - 3)) / 6; }
  /** Height of whatever a wheel would touch there, ramps included. */
  floor(p: Place) {
    let h = this.height(p.s);
    for (const r of this.ramps) { const d = this.gap(p.s, r.s); if (d >= 0 && d < RAMP.long && Math.abs(p.off - r.off) < r.wide / 2) h += RAMP.high * (d / RAMP.long); }
    return h;
  }
}
export const magnetAt = (m: Magnet, t: number) => Math.sin((t / m.period) * Math.PI * 2 + m.s) * m.reach;
