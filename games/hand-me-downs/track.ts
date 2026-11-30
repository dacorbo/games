// A closed road over rolling ground, and everything on it. Distances are metres; `s` runs along the road and `x` is how far right of its middle.
import { clamp, lerp, mod, turn } from '../../kit/math.ts';
import { Loop, sample, soften, straight, uniform } from '../../kit/racing/loop.ts';

export type Theme = 'suburb' | 'harbor' | 'pass' | 'fair';
export type Pt = readonly [x: number, y: number];
/** `at` is how far round the lap, 0 to 1. `x` is metres right of the middle of the road. */
export type Feature =
  | { k: 'pad'; at: number; x: number } // a push of speed
  | { k: 'ramp'; at: number; x: number; w: number }
  | { k: 'slick'; at: number; x: number; r: number } // no grip
  | { k: 'mend'; at: number; x: number; len: number } // a lane that repairs whatever drives along it
  | { k: 'block'; at: number; x: number; r: number }
  | { k: 'mover'; at: number; x?: number; reach: number; period: number; r: number }; // slides from side to side
export type TrackDef = {
  name: string; tip: string; theme: Theme;
  /** Corners of the loop, in driving order, as [x, y] or [x, y, half the road's width]. The line starts at the first. */
  path: readonly (Pt | readonly [x: number, y: number, half: number])[];
  half: number;
  /** Grass on each side before the fence. */
  verge: number;
  /** Rises in the ground: where, how far across, how high. */
  hills: readonly (readonly [x: number, y: number, r: number, h: number])[];
  features: readonly Feature[];
};
export const defineTrack = (d: TrackDef): TrackDef => d;

export const STEP = 2, PAD = { w: 1.7, l: 3 }, RAMP = 4.5, MEND = 1.8;
/** A feature in place on the road. `s` is the middle of it, or where a mend lane begins. */
export type Placed = { f: Feature; s: number; x: number; wx: number; wy: number; h: number };
export type Spot = { s: number; x: number; h: number; half: number; wall: number };
const US: number[] = []; // added up, as the last digit of where everything is depends on it
for (let u = 0; u < 1; u += 0.01) US.push(u);

export class Track extends Loop {
  readonly def: TrackDef;
  /** Half the road's width, and how far out the fence is. */
  readonly half: Float64Array; readonly wall: Float64Array;
  readonly placed: Placed[];
  constructor(def: TrackDef) {
    const corners = def.path.map(([x, y, half = def.half]) => [x, y, half]);
    // Kinks are rounded off, so no corner is too tight to drive or for its inside fence to fit.
    super(soften(sample(corners, [uniform, uniform, straight], US), 26, 2), STEP);
    this.def = def;
    this.half = this.columns[2]; this.wall = this.half.map(v => v + def.verge);
    this.placed = def.features.map(f => { const s = f.at * this.length, p = this.point(s, f.x ?? 0); return { f, s, x: f.x ?? 0, wx: p.x, wy: p.y, h: p.h }; });
  }
  /** How sharply it bends at `s`, right positive: 1 / radius. */
  bendAt(s: number) { return this.bend[this.seek(s).i]; }
  /** Where something in the world is along the road, searching from where it last was. */
  locate(x: number, y: number, near = -1): Spot {
    const { n, step, X, Y, heading: H, half, wall } = this, i = near < 0 ? mod(this.scan(x, y), n) : this.walk(x, y, this.seek(near).i);
    const along = (x - X[i]) * Math.sin(H[i]) + (y - Y[i]) * Math.cos(H[i]), j = (i + (along < 0 ? n - 1 : 1)) % n, u = Math.min(1, Math.abs(along) / step), mix = (c: Float64Array) => lerp(c[i], c[j], u);
    const h = H[i] + turn(H[j] - H[i]) * u, cx = mix(X), cy = mix(Y);
    return { s: this.wrap(i * step + clamp(along, -step, step)), x: (x - cx) * Math.cos(h) - (y - cy) * Math.sin(h), h, half: mix(half), wall: mix(wall) };
  }
  height(x: number, y: number) {
    let z = 0;
    for (const [hx, hy, r, h] of this.def.hills) { const d = ((x - hx) ** 2 + (y - hy) ** 2) / (r * r); if (d < 9) z += h * Math.exp(-d); }
    return z;
  }
}
/** Where a mover is across the road. */
export const moverX = (p: Placed, t: number) => (p.f.k === 'mover' ? p.x + p.f.reach * Math.sin((t / p.f.period) * Math.PI * 2) : p.x);
