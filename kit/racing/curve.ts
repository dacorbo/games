// A line through points, for ground seen from the side or anything that changes along a course.
import { clamp, lerp } from '../math.ts';

/** A smooth line through points that never overshoots them. The slope carries through each. Read it in order and it is quickest. */
export function smooth(pts: readonly (readonly [x: number, y: number])[]) {
  const n = pts.length, d = pts.slice(1).map((p, i) => (p[1] - pts[i][1]) / (p[0] - pts[i][0]));
  const m = pts.map((_, i) => (!i ? 0 : i === n - 1 ? 0 : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
  let k = 0;
  return (x: number) => {
    if (x <= pts[0][0]) return pts[0][1];
    if (x >= pts[n - 1][0]) return pts[n - 1][1];
    if (x < pts[k][0]) k = 0;
    while (x > pts[k + 1][0]) k++;
    const w = pts[k + 1][0] - pts[k][0], u = (x - pts[k][0]) / w, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * pts[k][1] + (u3 - 2 * u2 + u) * w * m[k] + (3 * u2 - 2 * u3) * pts[k + 1][1] + (u3 - u2) * w * m[k + 1];
  };
}
/** Level at every point and eased between. `column` is which number of each point to follow, the first being where it is. */
export function eased(pts: readonly (readonly number[])[], column = 1) {
  return (x: number) => {
    if (x <= pts[0][0]) return pts[0][column];
    const i = pts.findIndex(p => p[0] > x);
    if (i < 0) return pts.at(-1)![column];
    const a = pts[i - 1], b = pts[i], f = (x - a[0]) / (b[0] - a[0]);
    return lerp(a[column], b[column], f * f * (3 - 2 * f));
  };
}
/** A line worked out once, every `cell` from `from`, so reading it is cheap and the same everywhere. Past either end it stays level. */
export function table(n: number, cell: number, f: (x: number) => number, from = 0): { values: Float64Array; at: (x: number) => number } {
  const values = Float64Array.from({ length: n }, (_, i) => f(i * cell + from));
  return { values, at: x => read(values, (x - from) / cell) };
}
/** `v` is how many cells along. */
export function read(t: ArrayLike<number>, v: number) {
  v = clamp(v, 0, t.length - 1.001);
  const i = Math.floor(v);
  return t[i] + (t[i + 1] - t[i]) * (v - i);
}
