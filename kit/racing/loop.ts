// A closed line, sampled evenly. Distances along it are `s`, and headings are measured clockwise from +y.
import { gap, mod, turn } from '../math.ts';

/** A corner, or a point on the finished line: x, y, and whatever else the game has all along it. */
export type Row = readonly number[];
/** How one number gets from corner `b` to corner `c`, given the corners either side. Each column of a Row can go its own way. */
export type Curve = (a: Row, b: Row, c: Row, d: Row) => (column: number, u: number) => number;

/** Catmull-Rom with even knots. */
export const uniform: Curve = (a, b, c, d) => (j, t) =>
  0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
/** Catmull-Rom that never makes loops or cusps where corners are unevenly spaced. */
export const centripetal: Curve = (p0, p1, p2, p3) => {
  const far = (p: Row, q: Row) => Math.sqrt(Math.hypot(q[0] - p[0], q[1] - p[1])), a = far(p0, p1), b = far(p1, p2), c = far(p2, p3);
  return (j, u) => {
    const m1 = b * ((p1[j] - p0[j]) / a - (p2[j] - p0[j]) / (a + b) + (p2[j] - p1[j]) / b), m2 = b * ((p2[j] - p1[j]) / b - (p3[j] - p1[j]) / (b + c) + (p3[j] - p2[j]) / c);
    const u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * p1[j] + (u3 - 2 * u2 + u) * m1 + (3 * u2 - 2 * u3) * p2[j] + (u3 - u2) * m2;
  };
};
export const straight: Curve = (_a, b, c) => (j, u) => b[j] + (c[j] - b[j]) * u;
export const eased: Curve = (_a, b, c) => (j, u) => b[j] + (c[j] - b[j]) * (u * u * (3 - 2 * u));

/** `n` places from one corner up to the next. */
export const evenly = (n: number) => Array.from({ length: n }, (_, k) => k / n);
/** Joins the corners up. `columns` is the curve for each number in a row. */
export function sample(path: readonly Row[], columns: readonly Curve[], us: readonly number[] = evenly(48)): number[][] {
  const m = path.length;
  return path.flatMap((_, i) => {
    const [a, b, c, d] = [0, 1, 2, 3].map(k => path[mod(i + k - 1, m)]), by = columns.map(f => f(a, b, c, d));
    return us.map(u => by.map((f, j) => f(j, u)));
  });
}
/** Rounds off kinks by averaging each place with `w` either side of it. */
export function soften(rows: readonly Row[], w: number, passes: number): number[][] {
  const out = rows.map(r => [...r]), n = out.length;
  for (let pass = 0; pass < passes; pass++) {
    const was = out.map(p => [p[0], p[1]]), sum = [0, 0], at = (i: number) => was[mod(i, n)];
    for (let j = -w; j <= w; j++) for (const a of [0, 1]) sum[a] += at(j)[a];
    for (let i = 0; i < n; i++) for (const a of [0, 1]) { out[i][a] = sum[a] / (w * 2 + 1); sum[a] += at(i + w + 1)[a] - at(i - w)[a]; }
  }
  return out;
}

export class Loop {
  readonly n: number;
  /** Metres between samples, as near to what was asked for as fits. */
  readonly step: number;
  readonly length: number;
  /** One for each column of the rows. The first two are X and Y. */
  readonly columns: Float64Array[];
  readonly X: Float64Array; readonly Y: Float64Array;
  /** Which way it runs at each sample. */
  readonly heading: Float64Array;
  /** How sharply it bends right there, in radians a metre. */
  readonly bend: Float64Array;
  /** What `seek` found: the samples either side, and how far between them. */
  i = 0; j = 0; f = 0;

  constructor(rows: readonly Row[], step: number) {
    const far = [0];
    rows.forEach((p, i) => { const q = rows[(i + 1) % rows.length]; far.push(far[i] + Math.hypot(q[0] - p[0], q[1] - p[1])); });
    const length = this.length = far.at(-1)!, n = this.n = Math.round(length / step);
    step = this.step = length / n;
    this.columns = rows[0].map(() => new Float64Array(n));
    for (let i = 0, k = 0; i < n; i++) {
      while (far[k + 1] <= i * step) k++;
      const f = (i * step - far[k]) / (far[k + 1] - far[k]), p = rows[k], q = rows[(k + 1) % rows.length];
      this.columns.forEach((c, j) => { c[i] = p[j] + (q[j] - p[j]) * f; });
    }
    const [X, Y] = this.columns, H = this.heading = new Float64Array(n);
    this.X = X; this.Y = Y;
    for (let i = 0; i < n; i++) H[i] = Math.atan2(X[(i + 1) % n] - X[(i + n - 1) % n], Y[(i + 1) % n] - Y[(i + n - 1) % n]);
    this.bend = Float64Array.from(H, (_, i) => turn(H[(i + 2) % n] - H[mod(i - 2, n)]) / (4 * step));
  }

  wrap(s: number) { return mod(s, this.length); }
  /** The signed distance from `b` forward to `a`, the short way. */
  gap(a: number, b: number) { return gap(a, b, this.length); }
  /** Finds the samples around `s`, making nothing to throw away. `at` is `s` already wrapped. */
  seek(s: number, at = mod(s, this.length)) { const p = at / this.step, i = Math.floor(p); this.i = i % this.n; this.j = (this.i + 1) % this.n; this.f = p - i; return this; }
  /** A column, or anything else kept by sample, at `s`. */
  read(column: ArrayLike<number>, s: number) { this.seek(s); return this.mix(column); }
  /** The same where `seek` last looked. */
  mix(column: ArrayLike<number>) { return column[this.i] + (column[this.j] - column[this.i]) * this.f; }
  /** Which way it runs at `s`. */
  along(s: number) { this.seek(s); return this.facing(); }
  /** The same where `seek` last looked. */
  facing() { const { heading: H, i, j, f } = this; return H[i] + turn(H[j] - H[i]) * f; }
  /** A spot `d` right of the line, as a spot in the world. */
  point(s: number, d = 0) {
    this.seek(s);
    const h = this.facing();
    return { x: this.mix(this.X) + Math.cos(h) * d, y: this.mix(this.Y) - Math.sin(h) * d, h };
  }
  private d2(i: number, x: number, y: number) { return (this.X[i] - x) ** 2 + (this.Y[i] - y) ** 2; }
  /** The nearest sample within `reach` of sample `mid`, so stretches that pass close by are never confused. It may be below 0 or past the end. With no reach, all of them. */
  scan(x: number, y: number, mid = 0, reach = this.n / 2) {
    let best = 0, near = Infinity;
    for (let i = mid - Math.floor(reach); i <= mid + reach; i++) { const d = this.d2(mod(i, this.n), x, y); if (d < near) { near = d; best = i; } }
    return best;
  }
  /** The nearest sample to (x, y), walking downhill from sample `i`. */
  walk(x: number, y: number, i: number, most = Infinity) {
    const n = this.n;
    for (let best = this.d2(i, x, y); most-- > 0;) {
      const a = (i + 1) % n, b = (i + n - 1) % n, da = this.d2(a, x, y), db = this.d2(b, x, y);
      if (da < best && da <= db) { i = a; best = da; } else if (db < best) { i = b; best = db; } else break;
    }
    return i;
  }
}
