// A closed road over rolling ground, and everything on it. Distances are metres; `s` runs along the road and `x` is how far right of its middle.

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
export type Track = {
  def: TrackDef; n: number; step: number; length: number;
  X: Float64Array; Y: Float64Array; H: Float64Array; half: Float64Array; wall: Float64Array;
  /** How sharply it bends, right positive: 1 / radius. */
  K: Float64Array;
  placed: Placed[];
};
export const mod = (a: number, n: number) => ((a % n) + n) % n;
/** The short way round from one angle to another. */
export const turn = (a: number) => mod(a + Math.PI, Math.PI * 2) - Math.PI;

export function build(def: TrackDef): Track {
  const c = def.path, m = c.length, raw: [number, number, number][] = [];
  for (let i = 0; i < m; i++) {
    const p = [0, 1, 2, 3].map(j => c[mod(i + j - 1, m)]), half = (j: number) => p[j][2] ?? def.half;
    for (let u = 0; u < 1; u += 0.01) {
      const mix = (a: number, b: number, d: number, e: number) => 0.5 * (2 * b + (d - a) * u + (2 * a - 5 * b + 4 * d - e) * u * u + (3 * b - a - 3 * d + e) * u * u * u);
      raw.push([mix(p[0][0], p[1][0], p[2][0], p[3][0]), mix(p[0][1], p[1][1], p[2][1], p[3][1]), half(1) + (half(2) - half(1)) * u]);
    }
  }
  // Kinks are rounded off, so no corner is too tight to drive or for its inside fence to fit.
  for (let pass = 0; pass < 2; pass++) {
    const w = 26, was = raw.map(p => [p[0], p[1]]), n = raw.length, sum = [0, 0];
    const at = (i: number) => was[mod(i, n)];
    for (let j = -w; j <= w; j++) for (const a of [0, 1]) sum[a] += at(j)[a];
    for (let i = 0; i < n; i++) { for (const a of [0, 1]) { raw[i][a] = sum[a] / (w * 2 + 1); sum[a] += at(i + w + 1)[a] - at(i - w)[a]; } }
  }
  const dist = [0];
  raw.forEach((p, i) => dist.push(dist[i] + Math.hypot(raw[(i + 1) % raw.length][0] - p[0], raw[(i + 1) % raw.length][1] - p[1])));
  const length = dist.at(-1)!, n = Math.round(length / STEP), step = length / n;
  const make = () => new Float64Array(n), X = make(), Y = make(), H = make(), K = make(), half = make(), wall = make();
  for (let i = 0, j = 0; i < n; i++) {
    while (dist[j + 1] <= i * step) j++;
    const u = (i * step - dist[j]) / (dist[j + 1] - dist[j]), a = raw[j], b = raw[(j + 1) % raw.length];
    X[i] = a[0] + (b[0] - a[0]) * u; Y[i] = a[1] + (b[1] - a[1]) * u; half[i] = a[2] + (b[2] - a[2]) * u; wall[i] = half[i] + def.verge;
  }
  for (let i = 0; i < n; i++) H[i] = Math.atan2(X[(i + 1) % n] - X[(i + n - 1) % n], Y[(i + 1) % n] - Y[(i + n - 1) % n]);
  for (let i = 0; i < n; i++) K[i] = turn(H[(i + 2) % n] - H[(i + n - 2) % n]) / (4 * step);
  const t: Track = { def, n, step, length, X, Y, H, K, half, wall, placed: [] };
  t.placed = def.features.map(f => { const s = f.at * length, p = point(t, s, f.x ?? 0); return { f, s, x: f.x ?? 0, wx: p.x, wy: p.y, h: p.h }; });
  return t;
}
/** A spot on the road, as a spot in the world. */
export function point(t: Track, s: number, x = 0) {
  const at = mod(s, t.length) / t.step, i = Math.floor(at) % t.n, j = (i + 1) % t.n, u = at - Math.floor(at), h = t.H[i] + turn(t.H[j] - t.H[i]) * u;
  return { x: t.X[i] + (t.X[j] - t.X[i]) * u + Math.cos(h) * x, y: t.Y[i] + (t.Y[j] - t.Y[i]) * u - Math.sin(h) * x, h };
}
export const bend = (t: Track, s: number) => t.K[Math.floor(mod(s, t.length) / t.step) % t.n];
export type Spot = { s: number; x: number; h: number; half: number; wall: number };
/** Where something in the world is along the road, searching from where it last was. */
export function locate(t: Track, x: number, y: number, near = -1): Spot {
  const d2 = (i: number) => (t.X[i] - x) ** 2 + (t.Y[i] - y) ** 2;
  let i = 0;
  if (near < 0) { for (let j = 1; j < t.n; j++) if (d2(j) < d2(i)) i = j; }
  else {
    i = Math.floor(mod(near, t.length) / t.step) % t.n;
    for (let best = d2(i); ;) {
      const a = (i + 1) % t.n, b = (i + t.n - 1) % t.n, da = d2(a), db = d2(b);
      if (da < best && da <= db) { i = a; best = da; } else if (db < best) { i = b; best = db; } else break;
    }
  }
  const along = (x - t.X[i]) * Math.sin(t.H[i]) + (y - t.Y[i]) * Math.cos(t.H[i]), j = (i + (along < 0 ? t.n - 1 : 1)) % t.n, u = Math.min(1, Math.abs(along) / t.step);
  const h = t.H[i] + turn(t.H[j] - t.H[i]) * u, cx = t.X[i] + (t.X[j] - t.X[i]) * u, cy = t.Y[i] + (t.Y[j] - t.Y[i]) * u;
  return { s: mod(i * t.step + Math.max(-t.step, Math.min(t.step, along)), t.length), x: (x - cx) * Math.cos(h) - (y - cy) * Math.sin(h), h, half: t.half[i] + (t.half[j] - t.half[i]) * u, wall: t.wall[i] + (t.wall[j] - t.wall[i]) * u };
}
export function height(t: Track, x: number, y: number) {
  let z = 0;
  for (const [hx, hy, r, h] of t.def.hills) { const d = ((x - hx) ** 2 + (y - hy) ** 2) / (r * r); if (d < 9) z += h * Math.exp(-d); }
  return z;
}
/** Where a mover is across the road. */
export const moverX = (p: Placed, t: number) => (p.f.k === 'mover' ? p.x + p.f.reach * Math.sin((t / p.f.period) * Math.PI * 2) : p.x);
/** The signed distance from `b` forward to `a`, the short way. */
export const ahead = (t: Track, a: number, b: number) => mod(a - b + t.length / 2, t.length) - t.length / 2;
