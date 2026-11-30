// The squares of paint a ball leaves, kept to the faces it could have landed on.
import { inside } from './bake.ts';
import { chance } from './chance.ts';
import type { Box, World } from './world.ts';

/** Whether the face with this normal (an axis) runs under a point of it. */
const onFace = (w: World, x: number, y: number, z: number, nx: number, ny: number, nz: number) =>
  inside(w, x - nx * 0.02, y - ny * 0.02, z - nz * 0.02) && !inside(w, x + nx * 0.02, y + ny * 0.02, z + nz * 0.02);

/** Calls back with the middle of every square, and whether it is on the edge of the paint. Returns how wide they are. */
export function squares(w: World, deco: (x: number, z: number) => Box[], seed: number, at: readonly number[], n: readonly number[], put: (x: number, y: number, z: number, rim: boolean) => void): number {
  const r = chance(seed), size = 0.26 + r() * 0.16, s = size / 3, e = s * 0.47;
  // The face's own axis: balls only ever hit upright or level faces.
  const ax = Math.abs(n[0]) > 0.5 ? 0 : Math.abs(n[1]) > 0.5 ? 1 : 2, sign = n[ax] > 0 ? 1 : -1, N = [0, 0, 0], u = ax === 0 ? 1 : 0, v = ax === 2 ? 1 : 2;
  N[ax] = sign;
  const p = [0, 0, 0], got = new Map<number, [number, number, number]>();
  for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) {
    const d = Math.hypot(i, j) + r() * 1.8 - 0.9, drop = r();
    if (d > 3.5 && !(d < 5 && drop < 0.16)) continue;
    p[ax] = at[ax]; p[u] = at[u] + i * s; p[v] = at[v] + j * s;
    let ok = true;
    for (let c = 0; ok && c < 4; c++) { const a = c & 1 ? e : -e, b = c & 2 ? e : -e; p[u] += a; p[v] += b; ok = onFace(w, p[0], p[1], p[2], N[0], N[1], N[2]); p[u] -= a; p[v] -= b; }
    if (!ok) continue;
    // On top of any trim there.
    for (const b of deco(p[0], p[2])) {
      const lo = [b.x0, b.y0, b.z0], hi = [b.x1, b.y1, b.z1];
      if (p[u] < lo[u] - e || p[u] > hi[u] + e || p[v] < lo[v] - e || p[v] > hi[v] + e) continue;
      const out = sign > 0 ? hi[ax] : lo[ax], back = sign > 0 ? lo[ax] : hi[ax];
      if ((out - p[ax]) * sign <= 0 || (back - p[ax]) * sign > 0.01) continue;
      if ((out - at[ax]) * sign > 0.2 || p[u] - e < lo[u] || p[u] + e > hi[u] || p[v] - e < lo[v] || p[v] + e > hi[v]) { ok = false; break; }
      p[ax] = out;
    }
    // Nothing is left on the meadow beyond the fence.
    if (ok && Math.abs(p[0]) <= w.w / 2 && Math.abs(p[2]) <= w.d / 2) got.set(i * 16 + j, [p[0], p[1], p[2]]);
  }
  for (const [k, [x, y, z]] of got) put(x, y, z, !got.has(k - 1) || !got.has(k + 1) || !got.has(k - 16) || !got.has(k + 16));
  return s;
}
