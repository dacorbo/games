// Places turned boxes in space, for the 3D scene and for the tutorial's drawings alike.

/** Three axes and a place, column by column. */
export type Frame = Float64Array;
/** Draws a box `w` by `h` by `d` about the middle of a frame. */
export type Put = (m: Frame, w: number, h: number, d: number, c: string) => void;
const DEPTH = 24;

export class Rig {
  m: Frame = new Float64Array(12);
  put: Put;
  private stack = Array.from({ length: DEPTH }, () => new Float64Array(12));
  private n = 0;
  private t: Frame = new Float64Array(12);
  constructor(put: Put) { this.put = put; this.reset(); }
  reset() { this.n = 0; this.m.fill(0); this.m[0] = this.m[4] = this.m[8] = 1; return this; }
  push() { this.stack[this.n++].set(this.m); return this; }
  pop() { this.m.set(this.stack[--this.n]); return this; }
  move(x: number, y: number, z: number) { const m = this.m; for (let i = 0; i < 3; i++) m[9 + i] += m[i] * x + m[3 + i] * y + m[6 + i] * z; return this; }
  scale(k: number) { for (let i = 0; i < 9; i++) this.m[i] *= k; return this; }
  private spin(a: number, b: number, r: number) { const m = this.m, c = Math.cos(r), s = Math.sin(r); for (let i = 0; i < 3; i++) { const p = m[a + i], q = m[b + i]; m[a + i] = p * c + q * s; m[b + i] = q * c - p * s; } return this; }
  rx(r: number) { return this.spin(3, 6, r); }
  ry(r: number) { return this.spin(6, 0, r); }
  rz(r: number) { return this.spin(0, 3, r); }
  /** By its middle. */
  box(w: number, h: number, d: number, c: string, x = 0, y = 0, z = 0) {
    const { m, t } = this;
    t.set(m);
    for (let i = 0; i < 3; i++) t[9 + i] = m[9 + i] + m[i] * x + m[3 + i] * y + m[6 + i] * z;
    this.put(t, w, h, d, c);
    return this;
  }
  /** By the middle of its bottom. */
  up(w: number, h: number, d: number, c: string, x = 0, y = 0, z = 0) { return this.box(w, h, d, c, x, y + h / 2, z); }
  /** From one point to another. */
  limb(ax: number, ay: number, az: number, bx: number, by: number, bz: number, t: number, c: string) {
    const x = bx - ax, y = by - ay, z = bz - az, l = Math.hypot(x, y, z) || 1;
    this.push().move((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2).ry(Math.atan2(-x, -z)).rx(Math.asin(y / l));
    this.box(t, t, l + t * 0.5, c);
    return this.pop();
  }
}
