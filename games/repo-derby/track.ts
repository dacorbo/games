// A closed loop of road: its shape, what lies on it, and where any spot is along it. X and Y are the ground, Z is up, all in metres.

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
export type Track = {
  def: TrackDef; length: number; n: number; step: number; half: number;
  X: Float64Array; Y: Float64Array; H: Float64Array; TX: Float64Array; TY: Float64Array;
  strips: Place[]; ramps: Ramp[]; oil: Patch[]; mud: Patch[]; posts: Patch[]; magnets: Magnet[];
};

const tracks = new Map<TrackDef, Track>();
export function build(def: TrackDef): Track {
  const had = tracks.get(def);
  if (had) return had;
  const P = def.path, m = P.length, fine: number[][] = [], SUB = 48;
  for (let i = 0; i < m; i++) {
    const [a, b, c, d] = [P[(i + m - 1) % m], P[i], P[(i + 1) % m], P[(i + 2) % m]];
    for (let k = 0; k < SUB; k++) {
      const t = k / SUB, u = (j: 0 | 1 | 2) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
      fine.push([u(0), u(1), u(2)]);
    }
  }
  const run = [0];
  for (let i = 0; i < fine.length; i++) { const a = fine[i], b = fine[(i + 1) % fine.length]; run.push(run[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const length = run.at(-1)!, n = Math.round(length), step = length / n;
  const X = new Float64Array(n), Y = new Float64Array(n), H = new Float64Array(n), TX = new Float64Array(n), TY = new Float64Array(n);
  for (let i = 0, j = 0; i < n; i++) {
    while (run[j + 1] < i * step) j++;
    const a = fine[j], b = fine[(j + 1) % fine.length], f = (i * step - run[j]) / (run[j + 1] - run[j]);
    X[i] = a[0] + (b[0] - a[0]) * f; Y[i] = a[1] + (b[1] - a[1]) * f; H[i] = a[2] + (b[2] - a[2]) * f;
  }
  for (let i = 0; i < n; i++) {
    const p = (i + n - 1) % n, q = (i + 1) % n, dx = X[q] - X[p], dy = Y[q] - Y[p], d = Math.hypot(dx, dy);
    TX[i] = dx / d; TY[i] = dy / d;
  }
  const t: Track = { def, length, n, step, half: def.half, X, Y, H, TX, TY, strips: [], ramps: [], oil: [], mud: [], posts: [], magnets: [] };
  const patch = (at: number, off: number, r: number): Patch => { const s = at * length; return { s, off, r, ...spot(t, s, off) }; };
  t.strips = (def.strips ?? []).map(([at, off]) => ({ s: at * length, off }));
  t.ramps = (def.ramps ?? []).map(([at, off, wide]) => ({ s: at * length, off, wide }));
  t.oil = (def.oil ?? []).map(p => patch(...p)); t.mud = (def.mud ?? []).map(p => patch(...p));
  t.posts = (def.posts ?? []).map(([at, off]) => patch(at, off, POST));
  t.magnets = (def.magnets ?? []).map(([at, reach, period]) => ({ s: at * length, reach, period }));
  tracks.set(def, t);
  return t;
}

export const wrap = (t: Track, s: number) => ((s % t.length) + t.length) % t.length;
/** How far it is from `a` forward to `b`, going backward if that is shorter. */
export const gap = (t: Track, a: number, b: number) => wrap(t, b - a + t.length / 2) - t.length / 2;
const read = (t: Track, A: Float64Array, s: number) => { const p = wrap(t, s) / t.step, i = Math.floor(p) % t.n, f = p - Math.floor(p); return A[i] + (A[(i + 1) % t.n] - A[i]) * f; };
/** Which way the road runs, as a vector. Right of it is (ty, -tx). */
/** The two samples around `s` and how far between them it is. Read for every point drawn, so it makes nothing to throw away. */
let I = 0, J = 0, F = 0;
function seek(t: Track, s: number) { const p = (s - Math.floor(s / t.length) * t.length) / t.step, i = Math.floor(p); I = i % t.n; J = (I + 1) % t.n; F = p - i; }
export function along(t: Track, s: number) { seek(t, s); const x = t.TX[I] + (t.TX[J] - t.TX[I]) * F, y = t.TY[I] + (t.TY[J] - t.TY[I]) * F, d = Math.sqrt(x * x + y * y); return { tx: x / d, ty: y / d }; }
export const heading = (t: Track, s: number) => { seek(t, s); return Math.atan2(t.TY[I] + (t.TY[J] - t.TY[I]) * F, t.TX[I] + (t.TX[J] - t.TX[I]) * F); };
export function spot(t: Track, s: number, off: number) {
  seek(t, s);
  const x = t.TX[I] + (t.TX[J] - t.TX[I]) * F, y = t.TY[I] + (t.TY[J] - t.TY[I]) * F, d = off / Math.sqrt(x * x + y * y);
  return { x: t.X[I] + (t.X[J] - t.X[I]) * F + y * d, y: t.Y[I] + (t.Y[J] - t.Y[I]) * F - x * d };
}
/** Where (x, y) is along the road, looking only near `hint`. */
export function locate(t: Track, x: number, y: number, hint: number): Place {
  let i = Math.floor(wrap(t, hint) / t.step) % t.n;
  const d = (k: number) => (t.X[k] - x) ** 2 + (t.Y[k] - y) ** 2;
  for (let best = d(i), go = 0; go < 60; go++) {
    const a = (i + t.n - 1) % t.n, b = (i + 1) % t.n, da = d(a), db = d(b);
    if (da < best && da <= db) { i = a; best = da; } else if (db < best) { i = b; best = db; } else break;
  }
  const f = (x - t.X[i]) * t.TX[i] + (y - t.Y[i]) * t.TY[i], s = wrap(t, i * t.step + f), { tx, ty } = along(t, s);
  return { s, off: (x - read(t, t.X, s)) * ty - (y - read(t, t.Y, s)) * tx };
}
export const height = (t: Track, s: number) => read(t, t.H, s);
export const slope = (t: Track, s: number) => (height(t, s + 2) - height(t, s - 2)) / 4;
/** Radians turned per metre; positive turns right. */
export const bend = (t: Track, s: number) => { const a = heading(t, s - 3), b = heading(t, s + 3); return -Math.atan2(Math.sin(b - a), Math.cos(b - a)) / 6; };
/** Height of whatever a wheel would touch there, ramps included. */
export function floor(t: Track, p: Place) {
  let h = height(t, p.s);
  for (const r of t.ramps) { const d = gap(t, r.s, p.s); if (d >= 0 && d < RAMP.long && Math.abs(p.off - r.off) < r.wide / 2) h += RAMP.high * (d / RAMP.long); }
  return h;
}
export const magnetAt = (m: Magnet, t: number) => Math.sin((t / m.period) * Math.PI * 2 + m.s) * m.reach;
