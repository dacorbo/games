// A line through points, for ground seen from the side or anything that changes along a course.
import { clamp, lerp } from '../math.ts';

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
/** A line worked out once, every `cell`, so reading it is cheap and the same everywhere. Past either end it stays level. */
export function table(n: number, cell: number, f: (x: number) => number): { values: Float64Array; at: (x: number) => number } {
  const values = Float64Array.from({ length: n }, (_, i) => f(i * cell));
  return { values, at: x => read(values, x / cell) };
}
/** `v` is how many cells along. */
export function read(t: ArrayLike<number>, v: number) {
  v = clamp(v, 0, t.length - 1.001);
  const i = Math.floor(v);
  return t[i] + (t[i + 1] - t[i]) * (v - i);
}
