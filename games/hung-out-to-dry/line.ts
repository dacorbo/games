// The clothesline behind each plane, which goes wherever the plane went, and laundry falling. The server and browsers work both out the same way.
import { FALL, type Loose } from './rules.ts';
import { surface } from './land.ts';

/** Where the first piece hangs behind the plane's middle, how far apart they are, and how often the way is noted down. */
export const LEAD = 6, GAP = 2.7, STEP = 1.1;
/** How far the line has sagged below the way it came, and blown out to the right of it, which is where its owner can see it without it being in the way. */
export const SAG = 1.7, ASIDE = 8;
export const sag = (s: number) => SAG * (1 - Math.exp(-s / 10)), aside = (s: number) => ASIDE * (1 - Math.exp(-s / 9));
export const lengthOf = (n: number) => (n ? LEAD + (n - 1) * GAP : 0);

export class Trail {
  /** Newest first. */
  pts: { x: number; y: number; z: number }[] = [];
  reset() { this.pts = []; }
  push(x: number, y: number, z: number, most: number) {
    const last = this.pts[0], d = last ? Math.hypot(x - last.x, y - last.y, z - last.z) : Infinity;
    if (d > 40) this.reset();
    if (d >= STEP) this.pts.unshift({ x, y, z });
    const keep = Math.ceil(most / STEP) + 6;
    if (this.pts.length > keep) this.pts.length = keep;
  }
  /** Where the tail is and then each of `n` pieces, as x, y, z. Until there is enough way behind it, the rest hang at its end. */
  hang(x: number, y: number, z: number, n: number, out: number[]) {
    out.length = 0;
    out.push(x, y, z);
    let i = 0, s = 0, ax = x, ay = y, az = z, l = 0;
    const next = () => { const p = this.pts[i]; l = p ? Math.hypot(p.x - ax, p.y - ay, p.z - az) : Infinity; return p; };
    let b = next(), rx = 0, rz = 0;
    for (let k = 0; k < n; k++) {
      const want = LEAD + k * GAP;
      while (b && s + l < want) { s += l; ax = b.x; ay = b.y; az = b.z; i++; b = next(); }
      const f = b && l > 0 ? (want - s) / l : 0, d = b ? Math.hypot(b.x - ax, b.z - az) : 0, o = aside(want);
      if (b && d > 1e-6) { rx = (b.z - az) / d; rz = (ax - b.x) / d; }
      out.push((b ? ax + (b.x - ax) * f : ax) + rx * o, (b ? ay + (b.y - ay) * f : ay) - sag(want), (b ? az + (b.z - az) * f : az) + rz * o);
    }
    return out;
  }
}
/** How near two lengths come to each other, squared, and how far along the second that is. */
export function nearest(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, dx: number, dy: number, dz: number) {
  const ux = bx - ax, uy = by - ay, uz = bz - az, vx = dx - cx, vy = dy - cy, vz = dz - cz, rx = ax - cx, ry = ay - cy, rz = az - cz;
  const a = ux * ux + uy * uy + uz * uz, e = vx * vx + vy * vy + vz * vz, f = vx * rx + vy * ry + vz * rz, c = ux * rx + uy * ry + uz * rz, b = ux * vx + uy * vy + uz * vz, den = a * e - b * b;
  const lim = (t: number) => Math.max(0, Math.min(1, t));
  let s = den > 1e-9 ? lim((b * f - c * e) / den) : 0, t = e > 1e-9 ? (b * s + f) / e : 0;
  if (t < 0) { t = 0; s = a > 1e-9 ? lim(-c / a) : 0; } else if (t > 1) { t = 1; s = a > 1e-9 ? lim((b - c) / a) : 0; }
  const x = rx + ux * s - vx * t, y = ry + uy * s - vy * t, z = rz + uz * s - vz * t;
  return { d2: x * x + y * y + z * z, t };
}
/** Where something that came loose is, and whether it has come to rest. */
export function falling(l: Loose, time: number) {
  const t = Math.max(0, time - l.t), drift = (1 - Math.exp(-1.3 * t)) / 1.3, sway = Math.min(1, t) * 1.3;
  const x = l.x + l.vx * drift + Math.sin(t * 1.9 + l.id) * sway, z = l.z + l.vz * drift + Math.cos(t * 1.6 + l.id * 2) * sway, y = l.y - FALL * Math.max(0, t - 0.3 * (1 - Math.exp(-3 * t)));
  const floor = surface(x, z) + 0.7;
  return { x, y: Math.max(floor, y), z, down: y <= floor };
}
