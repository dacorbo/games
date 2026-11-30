// A small painter for the tutorial's pictures: the game's own boxes on a plain canvas.
import { Rig } from './rig.ts';

type Face = { p: number[]; d: number; c: string; layer: number };
const SIDES = [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]];
const shades = new Map<string, string>();
/** Sunlit from above and the left, as on the field. */
function shade(c: string, k: number) {
  const key = c + k.toFixed(2);
  let s = shades.get(key);
  if (!s) { const n = parseInt(c.slice(1), 16), q = (v: number) => Math.min(255, Math.round(v * k)); shades.set(key, s = `rgb(${q(n >> 16 & 255)},${q(n >> 8 & 255)},${q(n & 255)})`); }
  return s;
}
export class Sketch {
  readonly rig: Rig;
  /** Higher layers are painted over lower ones, whatever is nearer. */
  layer = 1;
  /** Each box goes over the ones before it, until the next paint(). */
  stacked = false;
  private g: CanvasRenderingContext2D; private faces: Face[] = []; private w: number; private h: number;
  private e = { x: 0, y: 1.65, z: 0, sy: 0, cy: 1, sp: 0, cp: 1, f: 1 };
  constructor(g: CanvasRenderingContext2D, w: number, h: number) { this.g = g; this.w = w; this.h = h; this.rig = new Rig((m, bw, bh, bd, c) => this.put(m, [bw / 2, bh / 2, bd / 2], c)); }
  eye(x: number, y: number, z: number, yaw: number, pitch: number, fov = 60) { this.e = { x, y, z, sy: Math.sin(yaw), cy: Math.cos(yaw), sp: Math.sin(pitch), cp: Math.cos(pitch), f: this.h / 2 / Math.tan(fov * Math.PI / 360) }; return this; }
  /** Looks at a point from another. */
  look(x: number, y: number, z: number, tx: number, ty: number, tz: number, fov = 50) { return this.eye(x, y, z, Math.atan2(x - tx, z - tz), Math.atan2(ty - y, Math.hypot(tx - x, tz - z)), fov); }
  private view(x: number, y: number, z: number): [number, number, number] {
    const e = this.e, dx = x - e.x, dy = y - e.y, dz = z - e.z, r = dx * e.cy - dz * e.sy, f = -dx * e.sy - dz * e.cy;
    return [r, dy * e.cp - f * e.sp, f * e.cp + dy * e.sp];
  }
  at(x: number, y: number, z: number) { const [r, u, f] = this.view(x, y, z), k = this.e.f / Math.max(0.05, f); return { x: this.w / 2 + r * k, y: this.h / 2 - u * k, k }; }
  private put(m: ArrayLike<number>, half: number[], c: string) {
    if (this.stacked) this.layer++;
    for (const [ax, s] of SIDES) {
      const nx = m[ax * 3] * s, ny = m[ax * 3 + 1] * s, nz = m[ax * 3 + 2] * s, mx = m[9] + nx * half[ax], my = m[10] + ny * half[ax], mz = m[11] + nz * half[ax];
      if ((this.e.x - mx) * nx + (this.e.y - my) * ny + (this.e.z - mz) * nz <= 0) continue;
      const u = (ax + 1) % 3, v = (ax + 2) % 3, pts: [number, number, number][] = [];
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = half[u] * a, q = half[v] * b;
        pts.push(this.view(mx + m[u * 3] * p + m[v * 3] * q, my + m[u * 3 + 1] * p + m[v * 3 + 1] * q, mz + m[u * 3 + 2] * p + m[v * 3 + 2] * q));
      }
      const l = Math.hypot(nx, ny, nz) || 1, k = 0.72 + 0.28 * ny / l - 0.1 * nx / l + 0.1 * nz / l;
      this.face(pts, shade(c, Math.max(0.4, Math.min(1.02, k))));
    }
  }
  /** A flat patch of the ground or any level surface. */
  flat(x0: number, z0: number, x1: number, z1: number, y: number, c: string) { this.face([this.view(x0, y, z0), this.view(x1, y, z0), this.view(x1, y, z1), this.view(x0, y, z1)], c); }
  private face(pts: [number, number, number][], c: string) {
    const out: number[] = [], N = 0.08;
    let d = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if (a[2] > N) out.push(a[0] / a[2], a[1] / a[2]);
      if (a[2] > N !== b[2] > N) { const t = (N - a[2]) / (b[2] - a[2]); out.push((a[0] + (b[0] - a[0]) * t) / N, (a[1] + (b[1] - a[1]) * t) / N); }
      d += Math.hypot(a[0], a[1], a[2]);
    }
    if (out.length > 5) this.faces.push({ p: out, d: d / pts.length, c, layer: this.layer });
  }
  paint() {
    const { g, w, h, e } = this;
    this.faces.sort((a, b) => a.layer - b.layer || b.d - a.d);
    g.lineJoin = 'round'; g.lineWidth = 0.8;
    for (const f of this.faces) {
      g.beginPath();
      for (let i = 0; i < f.p.length; i += 2) g.lineTo(w / 2 + f.p[i] * e.f, h / 2 - f.p[i + 1] * e.f);
      g.closePath(); g.fillStyle = f.c; g.fill();
      if (!f.layer) { g.strokeStyle = f.c; g.stroke(); }
    }
    this.faces = []; this.layer = 1; this.stacked = false;
  }
}
