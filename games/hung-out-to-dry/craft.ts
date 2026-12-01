// Planes and laundry as meshes.
import { BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, Euler, ExtrudeGeometry, IcosahedronGeometry, LatheGeometry, Matrix4, PlaneGeometry, Quaternion, Shape, SplineCurve, TorusGeometry, TubeGeometry, Vector2, Vector3 } from 'three';
import { paintOf, WOOD } from './look.ts';

export const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const m = new Matrix4(), q = new Quaternion(), e = new Euler(), c = new Color();
type At = { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number; sx?: number; sy?: number; sz?: number };
/** Many shapes of many colors in one mesh. */
export class Parts {
  private pos: number[] = []; private nor: number[] = []; private col: number[] = []; private idx: number[] = [];
  /** Where everything added after this goes. */
  frame = new Matrix4();
  add(g: BufferGeometry, color: string, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 }: At = {}, outer?: Matrix4) {
    m.compose(V(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), V(sx, sy, sz));
    if (outer) m.premultiply(outer);
    g.applyMatrix4(m.premultiply(this.frame));
    const n = this.pos.length / 3, p = g.attributes.position, d = g.attributes.normal, flip = m.determinant() < 0;
    c.set(color);
    for (let i = 0; i < p.count; i++) { this.pos.push(p.getX(i), p.getY(i), p.getZ(i)); this.nor.push(d.getX(i), d.getY(i), d.getZ(i)); this.col.push(c.r, c.g, c.b); }
    const ix = g.index ? [...g.index.array] : [...Array(p.count).keys()];
    for (let i = 0; i < ix.length; i += 3) this.idx.push(n + ix[i], n + ix[i + (flip ? 2 : 1)], n + ix[i + (flip ? 1 : 2)]);
    g.dispose();
  }
  box(w: number, h: number, d: number, color: string, at?: At, outer?: Matrix4) { this.add(new BoxGeometry(w, h, d), color, at, outer); }
  cyl(a: number, b: number, h: number, color: string, at?: At, sides = 8, outer?: Matrix4) { this.add(new CylinderGeometry(a, b, h, sides), color, at, outer); }
  ball(r: number, color: string, at?: At, detail = 2) { this.add(new IcosahedronGeometry(r, detail), color, at); }
  tube(pts: Vector3[], r: number, color: string, n = 8, sides = 4) { this.add(new TubeGeometry(new CatmullRomCurve3(pts), n, r, sides), color); }
  /** A straight round pole between two places. */
  pole(a: Vector3, b: Vector3, r: number, color: string, sides = 5) {
    const d = b.clone().sub(a), o = new Matrix4().compose(a.clone().addScaledVector(d, 0.5), new Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize()), V(1, 1, 1));
    this.add(new CylinderGeometry(r, r, d.length(), sides), color, {}, o);
  }
  build() {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    g.setIndex(this.idx); g.computeBoundingSphere();
    return g;
  }
}

function wing(p: Parts, span: number, y: number, z: number, chord: number, color: string, dihedral: number, trim = '') {
  for (const d of [-1, 1]) {
    const s = new Shape();
    s.moveTo(0, 0); s.lineTo(span * 0.8, 0.06); s.quadraticCurveTo(span, 0.1, span, chord * 0.45); s.quadraticCurveTo(span, chord * 0.85, span * 0.82, chord * 0.92); s.lineTo(0, chord);
    const tilt = new Matrix4().makeRotationZ(d * dihedral);
    p.add(new ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.04, bevelSegments: 2, curveSegments: 8 }), color, { y, z, rx: Math.PI / 2, sx: d }, tilt);
    if (!trim) continue;
    p.box(0.55, 0.2, chord * 0.9, trim, { x: d * span * 0.72, y, z: z + chord * 0.48 }, tilt);
    const rib = '#' + c.set(color).multiplyScalar(0.82).getHexString();
    for (let i = 1; i < 10; i++) p.box(0.025, 0.162, chord * 0.9, rib, { x: d * span * i / 10, y, z: z + chord * 0.48 }, tilt);
  }
}
/** Nose along -z, wingtips 9 apart. */
export function plane(color: number) {
  const [body, wings] = paintOf(color), p = new Parts(), trim = body;
  const prof = [[0, -2.35], [0.42, -2.3], [0.56, -1.8], [0.58, -1.1], [0.56, 0], [0.46, 1.1], [0.3, 2.4], [0.12, 3.6], [0, 3.75]].map(([x, y]) => new Vector2(x, y));
  p.add(new LatheGeometry(new SplineCurve(prof).getPoints(28).map(v => { v.x = Math.max(0, v.x); return v; }).reverse(), 20), body, { rx: Math.PI / 2 });
  p.cyl(0.42, 0.44, 0.3, '#4a3a38', { z: -2.12, rx: Math.PI / 2 }, 20);
  wing(p, 4.5, 0.95, -1.45, 1.35, wings, 0.03, trim); wing(p, 4, -0.42, -1.1, 1.25, wings, 0.05, trim);
  for (const d of [-1, 1]) {
    for (const z of [-1.1, -0.3]) { p.cyl(0.04, 0.04, 1.45, WOOD, { x: d * 3, y: 0.35, z, rz: d * -0.03 }, 6); p.cyl(0.035, 0.035, 0.7, WOOD, { x: d * 0.45, y: 0.7, z, rz: d * -0.25 }, 6); }
    p.pole(V(d * 0.5, -0.4, -0.7), V(d * 3, 1.05, -0.7), 0.014, '#555', 3); p.pole(V(d * 0.5, 0.95, -0.7), V(d * 3, -0.3, -0.7), 0.014, '#555', 3);
    p.cyl(0.36, 0.36, 0.16, '#2c2a29', { x: d * 0.75, y: -1.25, z: -1.05, rz: Math.PI / 2 }, 16);
    p.pole(V(d * 0.3, -0.4, -1.1), V(d * 0.72, -1.2, -1.05), 0.05, WOOD);
  }
  wing(p, 1.6, 0.12, 2.75, 0.85, wings, 0.02);
  const fin = new Shape(); fin.moveTo(0, 0); fin.quadraticCurveTo(0.2, 1.25, 0.8, 1.2); fin.quadraticCurveTo(1.25, 1, 1.1, 0);
  p.add(new ExtrudeGeometry(fin, { depth: 0.06, bevelEnabled: false, curveSegments: 8 }), trim, { x: 0.03, y: 0.12, z: 2.7, ry: -Math.PI / 2 });
  p.ball(0.2, '#3a3836', { z: -2.42 });
  p.cyl(0.36, 0.36, 0.12, '#2e2420', { y: 0.5, z: 0.35 }, 16);
  // The pilot: a coat, a face, a leather cap, goggles and a scarf.
  p.ball(0.3, '#6e4a30', { y: 0.54, z: 0.45, sx: 1.1, sy: 0.8, sz: 0.7 }); p.ball(0.2, '#c98f6c', { y: 0.92, z: 0.4, sy: 1.2 }); p.ball(0.215, '#5b3a26', { y: 0.97, z: 0.43, sy: 1.05 });
  p.add(new TorusGeometry(0.2, 0.025, 6, 16), '#222222', { y: 0.97, z: 0.4, rx: Math.PI / 2 });
  p.tube([V(0, 0.74, 0.55), V(0.1, 0.82, 1.1), V(-0.02, 0.88, 1.5), V(0.12, 0.84, 2)], 0.06, '#f0e6d0');
  return p.build();
}

/** A piece of cloth `n` across, whose edges at each depth `u` are given, colored by place. 0 is its top, and it hangs down. */
type Sheet = { w: number; h: number; left: (u: number) => number; right: (u: number) => number; tint: (x: number, u: number) => number; cols?: number };
const WHITE = 1, DARK = 0.52, PALE = 1.35;
/** Shirts, trousers, socks, towels, each made of a few sheets. They hang from y 0, and are about 1.4 tall. */
const SHEETS: Sheet[][] = [
  [ // a shirt: body, with sleeves held out along the line, a collar and a placket
    { w: 0.62, h: 1.3, left: u => -1 + 0.1 * u, right: u => 1 - 0.1 * u, tint: (x, u) => (u < 0.07 && Math.abs(x) < 0.45 || Math.abs(x) < 0.07 ? DARK : u > 0.93 ? PALE : WHITE), cols: 10 },
    { w: 1, h: 0.62, left: u => -1.02 + 0.02 * u - 0.1 * (1 - u), right: u => -0.6 - 0.12 * u * u, tint: (_x, u) => (u > 0.86 ? DARK : WHITE), cols: 4 },
    { w: 1, h: 0.62, left: u => 0.6 + 0.12 * u * u, right: u => 1.02 - 0.02 * u + 0.1 * (1 - u), tint: (_x, u) => (u > 0.86 ? DARK : WHITE), cols: 4 },
  ],
  [ // trousers: a seat, then two legs
    { w: 0.46, h: 0.48, left: () => -1, right: () => 1, tint: (_x, u) => (u < 0.22 ? DARK : WHITE), cols: 8 },
    { w: 0.5, h: 1.72, left: u => -0.94 - 0.16 * u, right: u => (u < 0.27 ? -0.02 : -0.12 - 0.1 * u), tint: (_x, u) => (u > 0.93 ? DARK : WHITE), cols: 5 },
    { w: 0.5, h: 1.72, left: u => (u < 0.27 ? 0.02 : 0.12 + 0.1 * u), right: u => 0.94 + 0.16 * u, tint: (_x, u) => (u > 0.93 ? DARK : WHITE), cols: 5 },
  ],
  // a pair of socks, toes the same way
  [-0.5, 0.38].flatMap((x): Sheet[] => [
    { w: 1, h: 0.95, left: () => x - 0.13, right: u => x + 0.15 + 0.04 * u, tint: (_x, u) => (u < 0.12 || u > 0.22 && u < 0.32 ? DARK : WHITE), cols: 4 },
    { w: 1, h: 0.34, left: u => x - 0.13 + 0.06 * u * u, right: u => x + 0.5 - 0.16 * (2 * u - 1) ** 2, tint: X => (X > x + 0.34 || X < x - 0.04 ? DARK : WHITE), cols: 6 },
  ]),
  // a towel, with stripes and a fringe
  [{ w: 0.62, h: 1.5, left: () => -1, right: () => 1, tint: (_x, u) => (u > 0.1 && u < 0.17 || u > 0.74 && u < 0.79 || u > 0.83 && u < 0.88 ? DARK : u > 0.96 ? PALE : WHITE), cols: 8 }],
];
const OFFSET = [[0, 0, 0], [0, 0.06, 0.06], [0, 0.88, 0, 0.88], [0]];
export function cloth(kind: number) {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
  SHEETS[kind].forEach((s, k) => {
    const cols = s.cols ?? 6, rows = 10, n = pos.length / 3;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const u = j / rows, l = s.left(u), r = s.right(u), x = l + (r - l) * i / cols, t = s.tint(x, u);
      pos.push(x * s.w, -u * s.h - OFFSET[kind][k], 0); nor.push(0, 0, 1); col.push(t, t, t);
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = n + j * (cols + 1) + i, b = a + cols + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  return g;
}
/** A clothespin, for firing. */
export function pin() {
  const p = new Parts();
  for (const s of [-1, 1]) p.box(0.12, 0.2, 1.3, '#d9a45c', { x: s * 0.13, ry: s * 0.08 });
  p.cyl(0.16, 0.16, 0.36, '#55565e', { rz: Math.PI / 2 }, 8);
  return p.build();
}
export const disc = () => new PlaneGeometry(2, 2);
