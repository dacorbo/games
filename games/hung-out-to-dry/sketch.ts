// The island and planes drawn flat, in the game's own shapes and colors, for the tutorial.
import * as L from './land.ts';
import * as P from './physics.ts';
import { OFFSET, SHEETS } from './cloth.ts';
import { BRIDGE, CLOTH, HOUSES, LAND, LIGHT, ROOF, ROPE, SUN, TREES, WATER, WOOD, paintOf } from './look.ts';
import { clamp } from '../../kit/math.ts';

/** What is needed of a canvas, so that other things can stand in for one. */
export type G = Pick<CanvasRenderingContext2D, 'beginPath' | 'moveTo' | 'lineTo' | 'closePath' | 'fill' | 'stroke' | 'fillStyle' | 'strokeStyle' | 'lineWidth' | 'lineJoin' | 'lineCap'>;
type V = readonly [x: number, y: number, z: number];
export type Eye = { x: number; y: number; z: number; yaw: number; pitch: number };
export const INK = '#2b1a30', W = 160, H = 90;
const LONG = 118, sun = (() => { const l = Math.hypot(...SUN); return SUN.map(n => n / l) as unknown as V; })();

const hex = (s: string): V => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)) as unknown as V;
const mix = (a: V, b: V, f: number): V => [0, 1, 2].map(i => a[i] + (b[i] - a[i]) * f) as unknown as V;
const css = (c: V, k = 1) => '#' + c.map(v => clamp(Math.round(v * k), 0, 255).toString(16).padStart(2, '0')).join('');
/** Warm where the sun is, and plum where it isn't. */
const lit = (c: V, light: number): V => { const f = clamp(light, 0, 1); return [c[0] * (0.46 + 0.62 * f), c[1] * (0.34 + 0.62 * f), c[2] * (0.56 + 0.24 * f)]; };

export class Sketch {
  readonly g: G; readonly eye: Eye;
  constructor(g: G, eye: Eye) { this.g = g; this.eye = eye; }
  /** Where something is in the picture, and how far off. */
  at(x: number, y: number, z: number): V {
    const { eye: e } = this, s = Math.sin(e.yaw), c = Math.cos(e.yaw), sp = Math.sin(e.pitch), cp = Math.cos(e.pitch), dx = x - e.x, dy = y - e.y, dz = z - e.z;
    const r = dx * c - dz * s, f = -dx * s - dz * c, d = Math.max(0.5, f * cp + dy * sp), u = dy * cp - f * sp;
    return [W / 2 + r / d * LONG, H / 2 - u / d * LONG, d];
  }
  poly(pts: readonly (readonly number[])[], fill: string, line = 0, ink = INK) {
    const { g } = this;
    g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (line) { g.lineWidth = line; g.strokeStyle = ink; g.lineJoin = 'round'; g.stroke(); }
  }
  path(pts: readonly (readonly number[])[], color: string, w: number) {
    const { g } = this;
    g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.lineWidth = w; g.strokeStyle = color; g.lineJoin = g.lineCap = 'round'; g.stroke();
  }
  /** Sky, sea, the island and all that stands on it. `fine` is how many pieces across. */
  scenery(fine = 190) {
    const { eye: e } = this, bands = [LIGHT.top, '#8577b0', '#c98aa0', LIGHT.rose, '#f0b28e', LIGHT.haze, '#ffd9a0'].map(hex), mid = H / 2 + Math.tan(e.pitch) * LONG;
    for (let i = 0; i < 42; i++) { const y = mid - 92 + i * 92 / 42, f = i / 42 * (bands.length - 1), k = Math.floor(f); this.poly([[-2, y - 0.1], [W + 2, y - 0.1], [W + 2, y + 2.5], [-2, y + 2.5]], css(mix(bands[k], bands[Math.min(k + 1, bands.length - 1)], f - k))); }
    const r = L.rng(3);
    for (let i = 0; i < 9; i++) { const x = r() * 170 - 5, y = mid - 12 - r() * 46, w = 10 + r() * 26; this.poly(Array.from({ length: 18 }, (_, k) => { const a = k / 18 * Math.PI * 2; return [x + Math.cos(a) * w, y + Math.sin(a) * w * 0.09 * (1 + 0.5 * Math.sin(k * 2.3 + i))]; }), i % 3 ? '#f3dcae' : '#d7a0a8'); }
    this.poly([[-2, mid - 0.2], [W + 2, mid - 0.2], [W + 2, H + 2], [-2, H + 2]], css(mix(hex(WATER.deep), hex(LIGHT.haze), 0.55)));
    // Back to front, in rows across the view.
    const rows = Math.round(fine * 0.9), far = 1050, near = 24, row = (k: number) => far * (near / far) ** (k / rows), c = Math.cos(e.yaw), s = Math.sin(e.yaw);
    const spot = (i: number, d: number): V => { const r = ((i / fine - 0.5) * W * 1.1) / LONG * d, x = e.x - s * d + c * r, z = e.z - c * d - s * r; return [x, L.surface(x, z), z]; };
    const things: { d: number; draw: () => void }[] = [], depth = (x: number, z: number) => -(x - e.x) * s - (z - e.z) * c;
    this.stand(things, depth, fine);
    things.sort((a, b) => b.d - a.d);
    const high: number[] = Array(fine + 1).fill(mid);
    for (let k = 0, t = 0; k < rows; k++) {
      const d0 = row(k), d1 = row(k + 1), a = Array.from({ length: fine + 1 }, (_, i) => spot(i, d0)), b = Array.from({ length: fine + 1 }, (_, i) => spot(i, d1)), pa = a.map(p => this.at(...p)), pb = b.map(p => this.at(...p)), haze = clamp((d0 - 180) / 1500, 0, 0.62);
      for (let i = 0; i < fine; i++) {
        if (Math.max(a[i][1], a[i + 1][1], b[i][1], b[i + 1][1]) <= 0 && d0 > 700) continue;
        const [x, y, z] = [0, 1, 2].map(n => (a[i][n] + b[i + 1][n]) / 2), g = L.ground(x, z);
        let col: V;
        if (g < 0.3) col = mix(hex(WATER.deep), hex(WATER.shallow), L.smooth(-18, -1, g) * 0.9);
        else {
          const nx = (L.ground(x - 5, z) - L.ground(x + 5, z)) / 10, nz = (L.ground(x, z - 5) - L.ground(x, z + 5)) / 10, l = Math.hypot(nx, 1, nz), ny = 1 / l, q = L.lumps(x * 0.05, (z - 560) * 0.05) - 0.5;
          col = y < 2 ? hex(LAND[0]) : mix(mix(mix(hex(LAND[1]), hex(LAND[2]), L.smooth(-0.2, 0.2, q)), hex(LAND[3]), L.smooth(0.85, 0.62, ny)), hex(LAND[4]), L.smooth(105, 135, y + q * 60) * L.smooth(0.42, 0.62, ny));
          col = lit(col, 0.12 + 1.5 * Math.max(0, (nx * sun[0] + sun[1] + nz * sun[2]) / l) * +!L.shaded(x, y, z, sun));
        }
        this.poly([pa[i], pa[i + 1], pb[i + 1], pb[i]].map(p => [p[0], p[1]]), css(mix(col, hex(LIGHT.haze), haze)), 0.25, css(mix(col, hex(LIGHT.haze), haze)));
      }
      // Ink along the top of whatever stands in front of something further off.
      for (let i = 0; i < fine; i++) if (pb[i][1] < high[i] - 1.3 && pb[i + 1][1] < high[i + 1] + 1 && b[i][1] > 1) this.path([pb[i], pb[i + 1]].map(p => [p[0], p[1]]), INK, 0.28);
      for (let i = 0; i <= fine; i++) high[i] = Math.min(high[i], pb[i][1]);
      for (; t < things.length && things[t].d > d1; t++) things[t].draw();
    }
  }
  private stand(out: { d: number; draw: () => void }[], depth: (x: number, z: number) => number, fine: number) {
    const r = L.rng(31), seen = (p: V) => p[0] > -12 && p[0] < W + 12;
    for (let i = 0, n = 0; i < 26000 && n < Math.min(2400, fine * 16); i++) {
      const x = (r() - 0.5) * 1100, z = 450 - r() * 950, d = depth(x, z), y = d > 12 && d < 520 ? L.ground(x, z) : 0;
      if (y < 4 || y > 95 || Math.abs(L.ground(x + 2, z) - y) + Math.abs(L.ground(x, z + 2) - y) > 4.5 || L.lumps(x * 0.02, (z - 560) * 0.02) < 0.44) continue;
      const p = this.at(x, y, z);
      if (!seen(p)) continue;
      n++;
      const u = LONG / p[2] * (0.75 + (n % 5) * 0.11), col = css(lit(hex(TREES[n % 3]), 0.35));
      out.push({ d, draw: () => { for (const [w, lo, hi] of [[1.5, 0.2, 4.4], [1.1, 2.6, 7]]) this.poly([[p[0] - w * u, p[1] - lo * u], [p[0] + w * u, p[1] - lo * u], [p[0], p[1] - hi * u]], col, u > 0.4 ? 0.22 : 0); } });
    }
    for (const h of L.houses()) {
      const d = depth(h.x, h.z), p = this.at(h.x, h.y, h.z), u = LONG / p[2];
      if (d > 14 && seen(p)) out.push({ d, draw: () => {
        this.poly([[p[0] - 3.4 * u, p[1]], [p[0] + 3.4 * u, p[1]], [p[0] + 3.4 * u, p[1] - 6 * u], [p[0] - 3.4 * u, p[1] - 6 * u]], css(lit(hex(HOUSES[h.kind % 4]), 0.75)), 0.25);
        this.poly([[p[0] - 4.3 * u, p[1] - 5.6 * u], [p[0] + 4.3 * u, p[1] - 5.6 * u], [p[0] + 2.8 * u, p[1] - 9.4 * u], [p[0] - 2.8 * u, p[1] - 9.4 * u]], css(lit(hex(ROOF), 0.4)), 0.25);
      } });
    }
    const B = L.BRIDGE, d = depth(B.x, B.z), red = css(lit(hex(BRIDGE), 0.8)), u = LONG / Math.max(1, d), line = (pts: V[], w: number) => { const q = pts.map(p => this.at(...p)).map(p => [p[0], p[1]]); this.path(q, INK, w * u + 0.5); this.path(q, red, w * u); };
    if (d > 40) out.push({ d, draw: () => {
      line([[B.x - B.reach, B.deck, B.z], [B.x + B.reach, B.deck, B.z]], 1.8);
      for (const s of [-1, 1]) { line([[B.x + s * B.tower, 2, B.z], [B.x + s * B.tower, 73, B.z]], 2.6); line([[B.x + s * B.tower, B.top, B.z], [B.x + s * 112, B.deck, B.z]], 0.7); }
      line(Array.from({ length: 15 }, (_, i): V => { const t = (i / 7 - 1) * B.tower; return [B.x + t, t * t / (B.tower * B.tower) * 28 + 43, B.z]; }), 0.7);
    } });
  }
  /** A washing line and what is still on it. */
  strung(s: L.Strung, left: (i: number) => boolean) {
    for (const [e, y] of [[s.a, s.foot[0]], [s.b, s.foot[1]]] as const) { const a = this.at(e[0], y, e[2]), b = this.at(e[0], e[1] + 1, e[2]); this.path([a, b], INK, LONG / b[2] * 0.8 + 0.5); this.path([a, b], css(lit(hex('#8a5a3c'), 0.6)), LONG / b[2] * 0.8); }
    const pts = Array.from({ length: 13 }, (_, i) => { const k = i / 6 - 1, m = (n: 0 | 1 | 2) => (s.a[n] + s.b[n]) / 2 + (s.b[n] - s.a[n]) / 2 * k; return this.at(m(0), s.a[1] - 1.4 * (1 - k * k), m(2)); });
    this.path(pts, ROPE, 0.45);
    for (const [i, p] of s.pegs.entries()) if (left(i)) this.wash(p.kind, p.x, p.y, p.z, p.id, 2.7);
  }
  /** A piece of laundry, facing whoever looks. */
  wash(kind: number, x: number, y: number, z: number, seed: number, size: number, lean = 0) {
    const p = this.at(x, y, z), u = LONG / p[2] * size, col = hex(CLOTH[seed % CLOTH.length]), c = Math.cos(lean), s = Math.sin(lean);
    const put = (a: number, b: number) => [p[0] + (a * c - b * s) * u, p[1] + (b * c + a * s) * u];
    for (const pass of [0, 1]) SHEETS[kind].forEach((sheet, k) => {
      const n = 6, side = (f: (u: number) => number, i: number) => put(f(i / n) * sheet.w, i / n * sheet.h + OFFSET[kind][k]), out: number[][] = [];
      for (let i = 0; i <= n; i++) out.push(side(sheet.left, i));
      for (let i = n; i >= 0; i--) out.push(side(sheet.right, i));
      this.poly(out, css(lit(col, 0.9)), pass ? 0 : 0.7);
      if (pass) for (let i = 0; i < 12; i++) { const a = i / 12, b = (i + 1) / 12; if (sheet.tint((sheet.left(a) + sheet.right(a)) / 2 + 0.2, (a + b) / 2) < 0.9 && kind) this.poly([put(sheet.left(a) * sheet.w, a * sheet.h + OFFSET[kind][k]), put(sheet.right(a) * sheet.w, a * sheet.h + OFFSET[kind][k]), put(sheet.right(b) * sheet.w, b * sheet.h + OFFSET[kind][k]), put(sheet.left(b) * sheet.w, b * sheet.h + OFFSET[kind][k])], css(lit(col, 0.35))); }
    });
  }
  /** What someone trails, as `Trail.hang` gives it. */
  line(b: { x: number; y: number; z: number; yaw: number; pitch: number }, hang: readonly number[], kinds: readonly number[], color: number, t = 0, size = 1.5) {
    const tail = this.at(b.x + Math.sin(b.yaw) * 3.5, b.y - Math.sin(b.pitch) * 3.5, b.z + Math.cos(b.yaw) * 3.5), pts = [tail, ...kinds.map((_, i) => this.at(hang[3 + i * 3], hang[4 + i * 3], hang[5 + i * 3]))];
    if (!kinds.length) return;
    this.path(pts, INK, 0.8); this.path(pts, ROPE, 0.4);
    kinds.forEach((k, i) => this.wash(k, hang[3 + i * 3], hang[4 + i * 3], hang[5 + i * 3], i * 2 + k + color, size, Math.sin(t * 5 - i) * 0.12));
  }
  plane(b: Pick<P.Body, 'x' | 'y' | 'z' | 'yaw' | 'pitch' | 'w' | 'roll' | 'side'>, color: number, body = paintOf(color)[0], size = 1) {
    const wings = paintOf(color)[1], a = P.lean(b), [cy, sy, cp, sp, cr, sr] = [Math.cos(b.yaw), Math.sin(b.yaw), Math.cos(b.pitch), Math.sin(b.pitch), Math.cos(a), Math.sin(a)];
    const turn = (x: number, y: number, z: number): V => { const X = x * cr - y * sr, Y = x * sr + y * cr, yy = Y * cp - z * sp, zz = z * cp + Y * sp; return [X * cy + zz * sy, yy, -X * sy + zz * cy]; };
    const put = (p: V): V => { const [x, y, z] = turn(p[0] * size, p[1] * size, p[2] * size); return this.at(b.x + x, b.y + y, b.z + z); };
    const faces: { pts: V[]; d: number; fill: string; line?: number }[] = [], face = (pts: V[], color: string, light = 0.8, near = 0) => { const q = pts.map(put); faces.push({ pts: q, d: q.reduce((n, p) => n + p[2], 0) / q.length - near, fill: css(lit(hex(color), light)) }); };
    const prof = [[0.06, -2.4], [0.42, -2.3], [0.57, -1.7], [0.57, -0.6], [0.5, 0.8], [0.32, 2.3], [0.1, 3.7]], N = 8;
    for (let i = 0; i + 1 < prof.length; i++) for (let k = 0; k < N; k++) {
      const p = (j: number, n: number): V => { const an = n / N * Math.PI * 2, [r, z] = prof[j]; return [Math.cos(an) * r, Math.sin(an) * r, z]; }, n = turn(Math.cos((k + 0.5) / N * Math.PI * 2), Math.sin((k + 0.5) / N * Math.PI * 2), 0);
      face([p(i, k), p(i, k + 1), p(i + 1, k + 1), p(i + 1, k)], i ? body : '#4a3a38', 0.45 + 0.6 * Math.max(0, n[0] * sun[0] + n[1] * sun[1] + n[2] * sun[2]));
    }
    const wing = (span: number, y: number, z: number, chord: number, color: string, band: boolean, dihedral: number) => { for (const d of [-1, 1]) {
      const at = (x: number, w: number): V => [d * x * span, y + x * span * dihedral, z + w * chord], tip = [[0.82, 0.02], [0.93, 0.08], [1, 0.45], [0.93, 0.85], [0.82, 0.95]] as const;
      face([at(0, 0), ...tip.map(([x, w]) => at(x, w)), at(0, 1)], color, turn(0, 1, 0)[1] > 0 ? 0.95 : 0.55);
      if (band) face([at(0.66, 0.03), at(0.78, 0.03), at(0.78, 0.95), at(0.66, 0.97)], body, 0.9, 0.05);
    } };
    wing(4, -0.42, -1.1, 1.25, wings, true, 0.05); wing(4.5, 0.95, -1.45, 1.35, wings, true, 0.03); wing(1.6, 0.12, 2.75, 0.85, wings, false, 0.02);
    face([[0, 0.12, 2.7], [0, 1.2, 3.1], [0, 1.3, 3.6], [0, 0.12, 3.8]], body, 0.85);
    const u = LONG / put([0, 0, 0])[2] * size;
    faces.sort((p, q) => q.d - p.d);
    for (const f of faces) this.poly(f.pts, '', u * 0.16 + 0.5);
    const strut = (p: V, q: V) => this.path([put(p), put(q)], css(lit(hex(WOOD), 0.5)), Math.max(0.25, u * 0.09));
    const ball = (p: V, r: number, c: string) => { const o = put(p); this.poly(Array.from({ length: 12 }, (_, i) => [o[0] + Math.cos(i / 12 * 6.283) * r * u, o[1] + Math.sin(i / 12 * 6.283) * r * u]), css(lit(hex(c), 0.8)), Math.max(0.15, u * 0.05)); };
    for (const d of [-1, 1]) { ball([d * 0.75, -1.25, -1.05], 0.36, '#2c2a29'); strut([d * 0.3, -0.4, -1.1], [d * 0.72, -1.2, -1.05]); }
    const mid = put([0, 0.9, 0])[2];
    let seated = false;
    const pilot = () => { seated = true; for (const d of [-1, 1]) { strut([d * 3, -0.35, -0.7], [d * 3, 1, -0.9]); strut([d * 0.45, 0.4, -0.9], [d * 0.55, 1, -0.9]); } ball([0, 0.58, 0.45], 0.3, '#6e4a30'); const s1 = put([0, 0.75, 0.55]), s2 = put([0.1, 0.85, 1.9]); this.path([s1, s2], '#f0e6d0', Math.max(0.3, u * 0.13)); ball([0, 0.95, 0.42], 0.23, '#5b3a26'); };
    for (const f of faces) { if (!seated && f.d < mid && turn(0, 1, 0)[1] < 0.2) pilot(); this.poly(f.pts, f.fill, 0.12, f.fill); }
    if (!seated) pilot();
    this.poly(Array.from({ length: 20 }, (_, i) => put([Math.cos(i / 20 * 6.283) * 1.25, Math.sin(i / 20 * 6.283) * 1.25, -2.5])), '#fff3dc55');
  }
  hoop(s: L.Spot) {
    const R = L.HOOP - 1.5, N = 40, put = (i: number): V => { const a = i / N * Math.PI * 2, x = Math.cos(a) * R; return this.at(s.x + x * Math.cos(s.yaw), s.y + Math.sin(a) * R, s.z - x * Math.sin(s.yaw)); }, u = LONG / this.at(s.x, s.y, s.z)[2];
    const pts = Array.from({ length: N + 1 }, (_, i) => put(i));
    this.path(pts, INK, 2.3 * u + 0.7); this.path(pts, css(lit(hex('#d9a04e'), 0.95)), 2.3 * u);
    for (let i = 0; i < N; i += 2) this.path([pts[i], pts[i + 1]], i % 10 ? '#b97a34' : '#e2533f', 2.3 * u * 0.75);
  }
  pin(x: number, y: number, z: number) { const p = this.at(x, y, z), u = LONG / p[2]; this.poly([[p[0] - 1.1 * u, p[1] - 0.4 * u], [p[0] + 1.1 * u, p[1] - 0.4 * u], [p[0] + 1.1 * u, p[1] + 0.4 * u], [p[0] - 1.1 * u, p[1] + 0.4 * u]], '#d9a45c', 0.4); }
}
