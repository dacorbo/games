// Paints what the driver sees: the road through the fog, whatever is on the glass, and the inside of the car.
import * as T from './track.ts';
import { SIZE, type Car, type Hazard } from './physics.ts';
import { hash, shade } from '../../shared/client/draw.ts';

export const INK = '#33202a', PAPER = '#f3e6c4', DISPLAY = '"Bagel Fat One"', BODY = '"Bricolage Grotesque"';
type Look = { fog: string; sky: string; land: [string, string]; road: [string, string]; kerb: [string, string]; hedge: string; tree: string };
export const LOOKS: Record<T.Theme, Look> = {
  farm: { fog: '#d3dddf', sky: '#aebfc6', land: ['#86a07f', '#7c9876'], road: ['#6b6972', '#62606a'], kerb: ['#f5f1e6', '#e2402b'], hedge: '#4a7353', tree: '#5c8260' },
  coast: { fog: '#dfe0d6', sky: '#a9c2cb', land: ['#b9ae82', '#b0a479'], road: ['#746d6b', '#6b6463'], kerb: ['#f5f1e6', '#3fa7e0'], hedge: '#7e8a5a', tree: '#8f9a68' },
  moor: { fog: '#d9d3dd', sky: '#b1a9bd', land: ['#97708f', '#8a6584'], road: ['#5d5a66', '#54515e'], kerb: ['#f2e3b8', '#7a4f86'], hedge: '#6d5a78', tree: '#7f6a86' },
  pines: { fog: '#c8d4d0', sky: '#9db2ae', land: ['#6b8069', '#637861'], road: ['#69646a', '#605b62'], kerb: ['#f5f1e6', '#c9822f'], hedge: '#3d5c4b', tree: '#35594a' },
};
type V3 = [r: number, d: number, u: number]; // right, deep and up of the camera
export type Eye = { g: CanvasRenderingContext2D; cx: number; hor: number; F: number; x: number; y: number; z: number; sin: number; cos: number; fx: number; fy: number; sight: number; look: Look };
export function eyeAt(g: CanvasRenderingContext2D, o: { cx: number; hor: number; F: number; x: number; y: number; z: number; yaw: number; fx?: number; fy?: number; sight: number; theme: T.Theme }): Eye {
  return { g, cx: o.cx, hor: o.hor, F: o.F, x: o.x, y: o.y, z: o.z, sin: Math.sin(o.yaw), cos: Math.cos(o.yaw), fx: o.fx ?? o.x, fy: o.fy ?? o.y, sight: o.sight, look: LOOKS[o.theme] };
}
const NEAR = 0.45;
const cam = (e: Eye, x: number, y: number, z: number): V3 => { const dx = x - e.x, dy = y - e.y; return [dx * e.cos - dy * e.sin, dx * e.sin + dy * e.cos, z - e.z]; };
const put = (e: Eye, [r, d, u]: V3) => ({ x: e.cx + r * e.F / d, y: e.hor - u * e.F / d, k: e.F / d });
/** Where a spot lands on screen and how many pixels a metre is there, or null if it is behind us. */
export const project = (e: Eye, x: number, y: number, z: number) => { const v = cam(e, x, y, z); return v[1] < NEAR ? null : put(e, v); };

const rgb = (hex: string) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const mixes = new Map<string, string>();
export function mix(a: string, b: string, f: number) {
  const q = Math.round(Math.max(0, Math.min(1, f)) * 40), key = a + b + q;
  let m = mixes.get(key);
  if (!m) { const A = rgb(a), B = rgb(b); if (mixes.size > 4000) mixes.clear(); mixes.set(key, m = '#' + A.map((v, i) => Math.round(v + (B[i] - v) * q / 40).toString(16).padStart(2, '0')).join('')); }
  return m;
}
/** 0 is clear, 1 is lost in the fog. Reaches 1 before the edge of what we were sent, so nothing ever pops in. */
export const haze = (e: Eye, x: number, y: number) => { const f = (Math.hypot(x - e.fx, y - e.fy) - 2) / (e.sight * 0.96 - 2); return f <= 0 ? 0 : f >= 1 ? 1 : f ** 0.68; };
const dim = (e: Eye, c: string, f: number) => mix(c, e.look.fog, f);

function poly(e: Eye, pts: V3[], fill: string, line?: string, lw = 0) {
  const out: V3[] = [];
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length], a = p[1] >= NEAR, b = q[1] >= NEAR;
    if (a) out.push(p);
    if (a !== b) { const f = (NEAR - p[1]) / (q[1] - p[1]); out.push([p[0] + (q[0] - p[0]) * f, NEAR, p[2] + (q[2] - p[2]) * f]); }
  });
  if (out.length < 3) return;
  const g = e.g;
  g.beginPath(); out.forEach((v, i) => { const p = put(e, v); if (i) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y); }); g.closePath();
  g.fillStyle = fill; g.fill();
  if (line) { g.strokeStyle = line; g.lineWidth = lw; g.lineJoin = 'round'; g.stroke(); }
}
/** A flat shape lying on the road. */
function flat(e: Eye, x: number, y: number, z: number, pts: [number, number][], m: number, fill: string) {
  const s = Math.sin(m), c = Math.cos(m);
  poly(e, pts.map(([a, b]) => cam(e, x + a * c + b * s, y - a * s + b * c, z + 0.03)), fill);
}
const round = (n: number, r: number, f = 1): [number, number][] => Array.from({ length: n }, (_, i) => [Math.cos(i / n * 6.283) * r, Math.sin(i / n * 6.283) * r * f]);

// ---- the road ----
type Edge = { x: number; y: number; z: number; tx: number; ty: number; i: number };
/** The samples we have, smoothed and split finer, in runs. */
function runs(st: T.Strip): Edge[][] {
  const n = st.pts.length, at = (i: number) => st.pts[st.loop ? T.mod(i, n) : i], out: Edge[][] = [], FINE = 3;
  const has = [...st.pts.keys()].filter(i => st.pts[i]);
  if (!has.length) return out;
  const start = st.loop ? has.filter(i => !at(i - 1)) : has.filter(i => !i || !st.pts[i - 1]);
  for (const s of start.length ? start : [0]) {
    const run: Edge[] = [];
    for (let i = s; at(i) && at(i + 1) && i < s + n; i++) {
      const b = at(i)!, c = at(i + 1)!, a = at(i - 1) ?? b, d = at(i + 2) ?? c;
      const mix = (p: number, q: number, r: number, t: number, f: number) => q + 0.5 * f * (r - p + f * (2 * p - 5 * q + 4 * r - t + f * (3 * (q - r) + t - p)));
      for (let k = 0; k < FINE; k++) { const f = k / FINE; run.push({ x: mix(a.x, b.x, c.x, d.x, f), y: mix(a.y, b.y, c.y, d.y, f), z: mix(a.z, b.z, c.z, d.z, f), tx: 0, ty: 0, i: (st.loop ? T.mod(i, n) : i) * FINE + k }); }
    }
    run.forEach((p, i) => { const q = run[i + 1] ?? p, o = q === p ? run[i - 1] ?? p : p, l = Math.hypot(q.x - o.x, q.y - o.y) || 1; p.tx = (q.x - o.x) / l; p.ty = (q.y - o.y) / l; });
    if (run.length > 1) out.push(run);
  }
  return out;
}
type Thing = { d: number; draw: () => void };
export type World = { road: T.Road; hazards: readonly Hazard[]; marks: T.Track['marks']; cars: { car: Car; x: number; y: number; z: number; paint: string; heads: [Head, Head]; brake: boolean }[]; now: number; still: boolean };
export type Head = { color: string; robot: boolean } | null;

export function paintWorld(e: Eye, w: World, box: { x: number; y: number; w: number; h: number }) {
  const { g, look } = e, things: Thing[] = [];
  const sky = g.createLinearGradient(0, box.y, 0, e.hor);
  sky.addColorStop(0, look.sky); sky.addColorStop(1, look.fog);
  g.fillStyle = sky; g.fillRect(box.x, box.y, box.w, box.h);
  const turf = g.createLinearGradient(0, e.hor, 0, box.y + box.h);
  turf.addColorStop(0, look.fog); turf.addColorStop(1, mix(look.land[0], look.fog, 0.35));
  g.fillStyle = turf; g.fillRect(box.x, e.hor, box.w, box.y + box.h - e.hor);
  const strips = w.road.strips.map(st => ({ st, runs: runs(st) }));
  const gone = (x: number, y: number) => haze(e, x, y);
  const bands = strips.flatMap(({ st, runs }, n) => runs.flatMap(run => run.slice(1).map((b, i) => ({ st, n, a: run[i], b, d: cam(e, run[i].x, run[i].y, 0)[1] }))));
  bands.sort((p, q) => q.d - p.d);
  const strip = (a: Edge, b: Edge, l: number, r: number, c: string, up = 0) => {
    const f = gone((a.x + b.x) / 2, (a.y + b.y) / 2);
    if (f < 1) poly(e, [cam(e, a.x + a.ty * l, a.y - a.tx * l, a.z + up), cam(e, a.x + a.ty * r, a.y - a.tx * r, a.z + up), cam(e, b.x + b.ty * r + b.tx * 0.06, b.y - b.tx * r + b.ty * 0.06, b.z + up), cam(e, b.x + b.ty * l + b.tx * 0.06, b.y - b.tx * l + b.ty * 0.06, b.z + up)], dim(e, c, f));
  };
  for (const { st, n, a, b } of bands) if (!n) strip(a, b, -st.half - 12, st.half + 12, look.land[Math.floor(a.i / 6) % 2], -0.05); else strip(a, b, -st.half - 3, st.half + 3, look.land[1], -0.04);
  const inside = (x: number, y: number, k: number, by: number) => strips.some((o, j) => j !== k && o.runs.some(r => r.some(p => Math.hypot(p.x - x, p.y - y) < o.st.half + by)));
  for (const { st, n, a, b } of bands) if (!n) for (const s of [-1, 1]) { if (!inside(a.x + a.ty * s * 5.3, a.y - a.tx * s * 5.3, 0, 0)) strip(a, b, s * st.half, s * (st.half + 0.65), look.kerb[Math.floor(a.i / 3) % 2], 0.02); }
  for (const { st, n, a, b } of bands) if (n) { strip(a, b, -st.half, st.half, '#a98f6b'); for (const s of [-1, 1]) strip(a, b, s * 1 - 0.35, s * 1 + 0.35, '#927a59'); }
  for (const { st, n, a, b } of bands) if (!n) { strip(a, b, -st.half, st.half, look.road[Math.floor(a.i / 6) % 2]); if (Math.floor(a.i / 4) % 2) strip(a, b, -0.13, 0.13, '#fff3dc'); if (a.i >= 0 && a.i < 3) for (let i = 0; i < 10; i++) strip(a, b, -5 + i, -4 + i, (i + a.i) % 2 ? '#f5f1e6' : INK); }
  const groundAt = (x: number, y: number) => T.locate(w.road, x, y)?.z ?? e.z - 1.4;
  for (const p of w.road.pads) { const f = gone(p.x, p.y), z = groundAt(p.x, p.y); if (f < 1) for (const k of [-1, 0, 1]) flat(e, p.x, p.y, z, [[-1.8, -1 + k * 1.5], [0, k * 1.5], [1.8, -1 + k * 1.5], [1.8, -0.3 + k * 1.5], [0, 0.7 + k * 1.5], [-1.8, -0.3 + k * 1.5]], p.m, dim(e, k ? '#ffd34d' : '#f08a24', f)); }
  for (const h of w.hazards) { const f = gone(h.x, h.y); if (f < 1 && (h.kind === 'oil' || h.kind === 'mud')) {
    const z = groundAt(h.x, h.y), c = h.kind === 'oil' ? ['#1f1a26', '#3d3350', '#6a8f9a'] : ['#5f4330', '#78573e', '#8a6749'];
    [[1.15, 0], [0.85, 0.1], [0.3, -0.35]].forEach(([r, o], i) => flat(e, h.x + o, h.y + o, z + i * 0.01, round(11, SIZE[h.kind] * r).map(([a, b], j) => [a * (0.85 + hash(h.id + j) * 0.3), b * (0.8 + hash(h.id + j + 9) * 0.3)]), 0, dim(e, c[i], f)));
  } }
  // Tufts on the grass, so there is something to see going by.
  const add = (x: number, y: number, draw: (f: number) => void) => { const f = gone(x, y), d = cam(e, x, y, 0)[1]; if (f < 0.99 && d > NEAR) things.push({ d, draw: () => draw(f) }); };
  for (const { st, n, a } of bands) {
    if (a.i % 2 === 0) for (const s of [-1, 1]) {
      const r = hash(a.i * 1.7 + s + n * 31), off = s * (st.half + st.shoulder + 0.5), x = a.x + a.ty * off, y = a.y - a.tx * off;
      if (!inside(x, y, n, 1.4)) add(x, y, f => bush(e, x, y, a.z, 0.85 + r * 0.45, look.hedge, f));
      if (n || a.i % 4) continue;
      const tx = a.x + a.ty * s * (5.9 + r * 2), ty = a.y - a.tx * s * (5.9 + r * 2);
      if (!inside(tx, ty, n, 0.4)) add(tx, ty, f => tuft(e, tx, ty, a.z, dim(e, shade2(look.land[1], -0.22), f)));
      const far = s * (11.5 + r * 5), fx = a.x + a.ty * far, fy = a.y - a.tx * far;
      if (r > 0.45 && !inside(fx, fy, n, 4)) add(fx, fy, f => tree(e, fx, fy, a.z, 3.6 + r * 3, look, f));
    }
  }
  for (const h of w.hazards) if (h.kind === 'cow' || h.kind === 'cones' || h.kind === 'bales') add(h.x, h.y, f => solid(e, h, groundAt(h.x, h.y), f, w.now));
  for (const m of w.marks) add(m.x, m.y, f => landmark(e, m, e.z - 1.4, f));
  for (const c of w.cars) { const d = cam(e, c.x, c.y, 0)[1]; if (d > 0.2 && gone(c.x, c.y) < 1) things.push({ d, draw: () => vehicle(e, c, gone(c.x, c.y)) }); }
  things.sort((a, b) => b.d - a.d);
  for (const t of things) t.draw();
}
const shade2 = (c: string, f: number) => { const m = shade(c, f).match(/\d+/g)!.map(Number); return '#' + m.map(v => v.toString(16).padStart(2, '0')).join(''); };
function tuft(e: Eye, x: number, y: number, z: number, c: string) {
  const p = project(e, x, y, z), g = e.g;
  if (!p) return;
  g.strokeStyle = c; g.lineWidth = Math.max(1, p.k * 0.05); g.lineCap = 'round';
  g.beginPath(); for (const a of [-0.18, 0, 0.18]) { g.moveTo(p.x + a * p.k * 0.4, p.y); g.lineTo(p.x + a * p.k, p.y - p.k * (0.34 - Math.abs(a))); } g.stroke();
}
function bush(e: Eye, x: number, y: number, z: number, r: number, c: string, f: number) {
  const p = project(e, x, y, z), g = e.g;
  if (!p) return;
  const k = p.k * r, blob = (dx: number, dy: number, s: number, fill: string) => { g.fillStyle = fill; g.beginPath(); g.ellipse(p.x + dx * k, p.y - dy * k, s * k, s * k * 0.85, 0, 0, 7); g.fill(); };
  blob(0, 0.5, 1.02, dim(e, shade2(c, -0.35), f)); blob(0, 0.56, 0.95, dim(e, c, f)); blob(-0.25, 0.85, 0.5, dim(e, shade2(c, 0.14), f));
}
function tree(e: Eye, x: number, y: number, z: number, h: number, L: Look, f: number) {
  const p = project(e, x, y, z), g = e.g;
  if (!p) return;
  const k = p.k;
  g.fillStyle = dim(e, '#5a4233', f); g.fillRect(p.x - k * h * 0.05, p.y - k * h * 0.5, k * h * 0.1, k * h * 0.5);
  if (L === LOOKS.pines) { for (const [i, s] of [[0.2, 0.34], [0.45, 0.27], [0.68, 0.19]] as const) { g.beginPath(); g.moveTo(p.x - k * h * s, p.y - k * h * i); g.lineTo(p.x + k * h * s, p.y - k * h * i); g.lineTo(p.x, p.y - k * h * (i + 0.36)); g.closePath(); g.fillStyle = dim(e, i > 0.4 ? L.tree : shade2(L.tree, -0.12), f); g.fill(); } return; }
  const blob = (dx: number, dy: number, s: number, c: string) => { g.fillStyle = dim(e, c, f); g.beginPath(); g.ellipse(p.x + dx * k * h, p.y - dy * k * h, s * k * h, s * 1.05 * k * h, 0, 0, 7); g.fill(); };
  blob(0, 0.64, 0.355, shade2(L.tree, -0.28)); blob(0, 0.66, 0.335, L.tree); blob(-0.1, 0.77, 0.16, shade2(L.tree, 0.14));
}

// ---- solid things, from boxes ----
type Box = { x: number; y: number; z: number; w: number; l: number; h: number; c: string; ti?: number; tl?: number; layer?: number };
/** Boxes in a body's own frame: x right, y forward, z up. Drawn furthest first within each layer. */
function boxes(e: Eye, X: number, Y: number, Z: number, m: number, list: Box[], f: number) {
  const s = Math.sin(m), c = Math.cos(m), at = (a: number, b: number, h: number): V3 => cam(e, X + a * c + b * s, Y - a * s + b * c, Z + h);
  const ink = dim(e, INK, f);
  const order = list.map(b => ({ b, d: at(b.x, b.y, 0)[1] })).sort((p, q) => (p.b.layer ?? 0) - (q.b.layer ?? 0) || q.d - p.d);
  for (const { b } of order) {
    const v: V3[] = [];
    for (const k of [0, 1]) for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) v.push(at(b.x + i * b.w / 2 * (k ? 1 - (b.ti ?? 0) : 1), b.y + j * b.l / 2 * (k ? 1 - (b.tl ?? b.ti ?? 0) : 1), b.z + k * b.h));
    const lw = Math.min(6, Math.max(0.8, e.F / Math.max(1, v[0][1]) * 0.03));
    for (const [ids, sd] of [[[3, 2, 6, 7], -0.35], [[0, 3, 7, 4], -0.2], [[2, 1, 5, 6], -0.28], [[4, 5, 6, 7], 0.2], [[1, 0, 4, 5], 0]] as [number[], number][]) {
      const [A, B, C] = ids.map(i => v[i]), n = [(B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]), (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]), (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])];
      const mid = v.reduce((p, q) => [p[0] + q[0] / 8, p[1] + q[1] / 8, p[2] + q[2] / 8], [0, 0, 0]);
      const out = n[0] * (A[0] - mid[0]) + n[1] * (A[1] - mid[1]) + n[2] * (A[2] - mid[2]) > 0 ? 1 : -1;
      if ((n[0] * A[0] + n[1] * A[1] + n[2] * A[2]) * out >= 0) continue;
      poly(e, ids.map(i => v[i]), dim(e, shade2(b.c, sd), f), ink, lw);
    }
  }
  return at;
}
/** A rival, from any side. Each car has something silly on it, so a shape in the fog can be recognised. */
export function vehicle(e: Eye, q: World['cars'][number], fog: number) {
  const { car, paint } = q, m = car.m + car.drift * 0.28 + (car.slip > 0 ? Math.sin(car.slip * 14) * 0.5 : 0), s = Math.sin(m), c = Math.cos(m), ground = Math.max(0, 0);
  poly(e, [[-1.15, -2.3], [1.15, -2.3], [1.15, 2.3], [-1.15, 2.3]].map(([a, b]) => cam(e, q.x + a * c + b * s, q.y - a * s + b * c, q.z + 0.02 + ground)), dim(e, mix(e.look.road[1], '#1b101a', 0.55), fog));
  const B: Box[] = [];
  for (const i of [-0.82, 0.82]) for (const j of [1.4, -1.4]) B.push({ x: i, y: j, z: 0, w: 0.36, l: 0.75, h: 0.72, c: '#3a3038', ti: 0.05, tl: 0.25 });
  B.push({ x: 0, y: 0, z: 0.35, w: 2, l: 4.5, h: 0.55, c: paint, ti: 0.04, layer: 1 }, { x: 0, y: 0.15, z: 0.9, w: 1.7, l: 1.9, h: 0.28, c: shade2(paint, -0.1), ti: 0.04, layer: 2 });
  for (const i of [-0.95, 0.95]) B.push({ x: i, y: -1.8, z: 0.85, w: 0.14, l: 0.9, h: 0.5, c: shade2(paint, -0.15), tl: 0.5, layer: 2 });
  q.heads.forEach((h, i) => { if (h) B.push({ x: i ? 0.42 : -0.42, y: 0.1, z: 1.15, w: 0.5, l: 0.36, h: 0.34, c: h.color, ti: 0.15, layer: 3 }, { x: i ? 0.42 : -0.42, y: 0.1, z: 1.5, w: 0.42, l: 0.42, h: 0.42, c: h.robot ? '#aab4bd' : '#f0c49c', ti: h.robot ? 0 : 0.1, layer: 4 }, { x: i ? 0.42 : -0.42, y: 0.1, z: h.robot ? 1.92 : 1.84, w: h.robot ? 0.08 : 0.5, l: h.robot ? 0.08 : 0.5, h: h.robot ? 0.28 : 0.2, c: h.color, ti: 0.2, layer: 5 }); });
  const junk: Box[][] = [
    [{ x: 0, y: -1.75, z: 0.9, w: 1.1, l: 0.7, h: 0.5, c: '#8a5a38', layer: 3 }, { x: 0, y: -1.75, z: 1.4, w: 0.7, l: 0.5, h: 0.3, c: '#c94f33', layer: 4 }],
    [{ x: 0, y: -1.8, z: 0.9, w: 0.16, l: 0.16, h: 1.6, c: '#5b4a55', layer: 3 }, { x: 0, y: -1.8, z: 2.1, w: 0.9, l: 0.08, h: 0.5, c: '#ffd34d', layer: 4 }],
    [{ x: 0, y: -1.7, z: 0.9, w: 0.9, l: 0.9, h: 0.6, c: '#f2c230', ti: 0.15, layer: 3 }, { x: 0, y: -1.45, z: 1.5, w: 0.5, l: 0.5, h: 0.45, c: '#f2c230', layer: 4 }, { x: 0, y: -1.1, z: 1.6, w: 0.26, l: 0.25, h: 0.14, c: '#f08a24', layer: 5 }],
    [{ x: 0.1, y: -1.7, z: 0.9, w: 0.7, l: 0.7, h: 1, c: '#3f8f62', ti: -0.25, layer: 3 }],
    [{ x: 0, y: -1.7, z: 0.9, w: 1.5, l: 0.25, h: 0.9, c: '#e9f3f5', layer: 3 }],
    [{ x: -0.3, y: -1.7, z: 0.9, w: 0.5, l: 0.8, h: 0.35, c: '#7b4b7e', layer: 3 }, { x: 0.35, y: -1.7, z: 0.9, w: 0.5, l: 0.6, h: 0.6, c: '#3fa7e0', layer: 3 }],
  ];
  B.push(...junk[car.id % junk.length]);
  const at = boxes(e, q.x, q.y, q.z, m, B, fog), quad = (x: number, z: number, w: number, h: number, col: string, y = -2.27) => poly(e, [[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]].map(([a, b]) => at(x + a, y, z + b)), dim(e, col, fog));
  const behind = (e.x - q.x) * s + (e.y - q.y) * c < -1.5, front = (e.x - q.x) * s + (e.y - q.y) * c > 1.5;
  // Tail lights cut through a little more fog than anything else.
  if (behind) { for (const i of [-0.7, 0.7]) quad(i, 0.55, 0.42, 0.22, mix(q.brake ? '#ff2a1a' : '#e0503f', e.look.fog, fog * 0.75)); quad(0, 0.42, 0.6, 0.22, '#f5f1e6'); if (car.boost > 0) for (const i of [-0.45, 0.45]) quad(i, 0.25, 0.3, 0.25, '#ffd34d'); }
  if (front) for (const i of [-0.65, 0.65]) quad(i, 0.5, 0.4, 0.3, mix('#fff6c8', e.look.fog, fog * 0.6), 2.27);
}
function solid(e: Eye, h: Hazard, z: number, f: number, now: number) {
  if (h.kind === 'cow') {
    const sway = Math.sin(now * 3 + h.id) * 0.05, spot = '#4a3a40', hide = '#f3ece0';
    boxes(e, h.x, h.y, z, 1.57 + hash(h.id) * 0.8, [
      ...[[-0.35, 0.55], [0.35, 0.55], [-0.35, -0.55], [0.35, -0.55]].map(([x, y]): Box => ({ x, y, z: 0, w: 0.22, l: 0.22, h: 0.7, c: hide })),
      { x: 0, y: 0, z: 0.65, w: 1, l: 1.8, h: 0.85, c: hide, ti: 0.1, layer: 1 }, { x: 0, y: -0.3, z: 1.4, w: 0.86, l: 0.6, h: 0.14, c: spot, layer: 2 }, { x: 0.43, y: 0.2, z: 0.85, w: 0.16, l: 0.5, h: 0.4, c: spot, layer: 2 },
      { x: 0, y: 1.1, z: 1.15 + sway, w: 0.55, l: 0.55, h: 0.6, c: hide, ti: 0.1, layer: 3 }, { x: 0, y: 1.42, z: 1.15 + sway, w: 0.5, l: 0.2, h: 0.28, c: '#e8a0a0', layer: 4 },
      { x: -0.38, y: 1.05, z: 1.6, w: 0.28, l: 0.1, h: 0.14, c: spot, layer: 4 }, { x: 0.38, y: 1.05, z: 1.6, w: 0.28, l: 0.1, h: 0.14, c: spot, layer: 4 },
    ], f);
  } else if (h.kind === 'cones') boxes(e, h.x, h.y, z, 0.4, [-0.95, 0, 0.95].flatMap((x, i): Box[] => [{ x, y: (i - 1) * 0.2, z: 0, w: 0.6, l: 0.6, h: 0.08, c: '#f08a24' }, { x, y: (i - 1) * 0.2, z: 0.08, w: 0.42, l: 0.42, h: 0.35, c: '#f08a24', ti: 0.3, layer: 1 }, { x, y: (i - 1) * 0.2, z: 0.43, w: 0.29, l: 0.29, h: 0.2, c: '#fff6e6', ti: 0.25, layer: 2 }, { x, y: (i - 1) * 0.2, z: 0.63, w: 0.2, l: 0.2, h: 0.25, c: '#f08a24', ti: 0.5, layer: 3 }]), f);
  else { const m = Math.atan2(h.x - e.x, h.y - e.y); boxes(e, h.x, h.y, z, m, [...[-1.9, 0, 1.9].map((x): Box => ({ x, y: 0, z: 0, w: 1.8, l: 1.2, h: 1, c: '#d9b04c' })), ...[-0.95, 0.95].map((x): Box => ({ x, y: 0, z: 1, w: 1.8, l: 1.2, h: 0.95, c: '#cfa443', layer: 1 })), { x: 0, y: -0.75, z: 0.5, w: 2.4, l: 0.1, h: 0.5, c: '#e2402b', layer: 2 }], f); }
}
function landmark(e: Eye, m: { kind: T.Landmark; x: number; y: number }, z: number, f: number) {
  const box = (...b: Box[]) => boxes(e, m.x, m.y, z, 0.4, b, f);
  if (m.kind === 'barn') box({ x: 0, y: 0, z: 0, w: 9, l: 12, h: 5, c: '#a84a3a' }, { x: 0, y: 0, z: 5, w: 9.6, l: 12.6, h: 3, c: '#6b4a3c', ti: 0.9, tl: 0.1, layer: 1 });
  else if (m.kind === 'windmill') box({ x: 0, y: 0, z: 0, w: 4, l: 4, h: 9, c: '#efe4cc', ti: 0.35 }, { x: 0, y: -2, z: 4, w: 0.5, l: 0.2, h: 9, c: '#8a5a38', layer: 1 }, { x: 0, y: -2, z: 8.2, w: 9, l: 0.2, h: 0.5, c: '#8a5a38', layer: 1 });
  else if (m.kind === 'lighthouse') [0, 1, 2, 3].forEach(i => box({ x: 0, y: 0, z: i * 3, w: 4 - i * 0.5, l: 4 - i * 0.5, h: 3, c: i % 2 ? '#f5f1e6' : '#e2402b', ti: 0.12 }));
  else if (m.kind === 'stones') box(...[-4, 0, 4].flatMap((x): Box[] => [{ x, y: hash(x) * 4, z: 0, w: 1.6, l: 1, h: 3 + hash(x + 1) * 2, c: '#8f8a95', ti: 0.15 }]));
  else if (m.kind === 'tower') box({ x: 0, y: 0, z: 0, w: 5, l: 5, h: 10, c: '#8d8290', ti: 0.1 }, { x: 0, y: 0, z: 10, w: 5.4, l: 5.4, h: 1, c: '#746a78', layer: 1 });
  else if (m.kind === 'scarecrow') box({ x: 0, y: 0, z: 0, w: 0.2, l: 0.2, h: 2.4, c: '#8a5a38' }, { x: 0, y: 0, z: 1.5, w: 2.2, l: 0.3, h: 0.6, c: '#3fa7e0', layer: 1 }, { x: 0, y: 0, z: 2.2, w: 0.6, l: 0.6, h: 0.6, c: '#e8c98a', layer: 2 });
  else if (m.kind === 'caravan') box({ x: 0, y: 0, z: 0.5, w: 2.6, l: 5, h: 2.3, c: '#f3ece0', ti: 0.12 }, { x: 0, y: 0, z: 1, w: 2.7, l: 5.1, h: 0.3, c: '#3fa7e0', layer: 1 });
  else flat(e, m.x, m.y, z, round(14, 11, 0.75), 0, dim(e, '#92c4cf', f));
}

// ---- the glass ----
export function paintGlass(g: CanvasRenderingContext2D, w: number, h: number, o: { mist: number; rain: number; splats: readonly number[]; wipe: number; now: number; fog: string; still: boolean }) {
  // Drops stand on the glass until they are wiped, and run when it is wet enough.
  const wet = o.rain * Math.min(1, 0.15 + o.mist * 3);
  if (wet > 0.02) for (let i = 0; i < 90; i++) {
    const life = o.still ? 0.5 : (o.now * (0.18 + hash(i) * 0.3) + hash(i + 50)) % 1, n = Math.floor(o.now * (0.18 + hash(i) * 0.3) + hash(i + 50));
    if (hash(i + 7) > wet) continue;
    const x = hash(i * 3.1 + n) * w, y = hash(i * 1.7 + n * 2) * h * 0.72 + life * h * 0.05, r = h * (0.004 + hash(i + 3) * 0.009);
    g.globalAlpha = 0.75 * Math.sin(life * Math.PI);
    g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(x, y, r * 0.8, r * 1.2, 0, 0, 7); g.fill();
    g.globalAlpha *= 0.6; g.fillStyle = '#5f7a88'; g.beginPath(); g.ellipse(x, y + r * 0.25, r * 0.55, r * 0.8, 0, 0, 7); g.fill();
  }
  g.globalAlpha = 1;
  if (o.mist > 0.02) {
    const q = g.createRadialGradient(w * 0.46, h * 0.5, h * 0.08, w * 0.46, h * 0.46, Math.max(w, h) * 0.6), [r, b, c] = rgb(o.fog), at = (a: number) => `rgba(${r},${b},${c},${Math.min(0.97, a)})`;
    q.addColorStop(0, at(o.mist * 0.12)); q.addColorStop(0.4, at(o.mist * 0.45)); q.addColorStop(1, at(o.mist * 1.05));
    g.fillStyle = q; g.fillRect(0, 0, w, h * 0.8);
  }
  for (const s of o.splats) {
    const x = w * (0.16 + hash(s) * 0.62), y = h * (0.2 + hash(s + 1) * 0.34), r = h * (0.045 + hash(s + 2) * 0.05);
    for (const [k, c] of [[1.06, '#4a3020'], [1, '#6b4a30'], [0.5, '#7f5b3e']] as const) {
      g.fillStyle = c; g.beginPath();
      const at = (i: number) => { const a = i / 16 * 6.283, q = r * k * (0.72 + hash(s + (i % 16) * 3) * (i % 2 ? 0.55 : 0.1)); return [x + Math.cos(a) * q, y + Math.sin(a) * q * 0.85] as const; };
      for (let i = 0; i <= 16; i++) { const [ax, ay] = at(i), [bx, by] = at(i + 1); if (i) g.quadraticCurveTo(ax, ay, (ax + bx) / 2, (ay + by) / 2); else g.moveTo((ax + bx) / 2, (ay + by) / 2); }
      g.fill();
    }
    g.fillStyle = '#6b4a30'; g.beginPath(); g.roundRect(x - r * 0.1, y, r * 0.2, r * (1.2 + hash(s + 5)), r * 0.1); g.fill();
    for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(x + (hash(s + i) - 0.5) * r * 3.4, y + (hash(s + i + 20) - 0.5) * r * 2.6, r * 0.11, 0, 7); g.fill(); }
  }
  // Two blades, parked along the bottom or sweeping.
  const a = o.wipe > 2.4 ? Math.abs(Math.sin((4 - o.wipe) * 3.9)) : 0;
  for (const x of [0.2, 0.56]) {
    const px = w * x, py = h * 0.78, len = Math.min(h * 0.56, w * 0.4), t = -0.12 - a * 1.75, ex = px + Math.cos(t) * len, ey = py + Math.sin(t) * len;
    g.lineCap = 'round';
    for (const [c, lw] of [[INK, 0.014], ['#4d4450', 0.007]] as const) { g.strokeStyle = c; g.lineWidth = h * lw; g.beginPath(); g.moveTo(px, py); g.lineTo(ex, ey); g.stroke(); }
    g.strokeStyle = INK; g.lineWidth = h * 0.02; g.beginPath(); g.moveTo(px + Math.cos(t) * len * 0.3, py + Math.sin(t) * len * 0.3); g.lineTo(ex, ey); g.stroke();
  }
}

// ---- inside the car ----
export type Cabin = {
  paint: string; driver: Head; partner: Head; partnerName: string; speed: number; steer: number; nitro: number; boost: boolean; place: string; lap: string; swap: string; drift: number; charge: number;
  /** What the partner is doing with their face, and saying. */
  mood: 'calm' | 'talk' | 'yell' | 'cheer' | 'ouch'; said: string; saidAge: number;
  /** Lit while a gadget is working: horn, wipers, nitro, anchor. */
  lamps: boolean[]; sway: number; bounce: number; now: number; still: boolean;
};
export const mirrorBox = (w: number, h: number) => { const mw = Math.min(w * 0.32, h * 0.5), mh = mw * 0.3; return { x: w * 0.5 - mw / 2, y: h * 0.035, w: mw, h: mh }; };
export function write(g: CanvasRenderingContext2D, s: string, x: number, y: number, px: number, c: string, o: { align?: CanvasTextAlign; edge?: string | null; font?: string } = {}) {
  g.font = `${o.font === DISPLAY ? 400 : 700} ${px}px ${o.font ?? BODY}`; g.textAlign = o.align ?? 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  if (o.edge !== null) { g.lineWidth = px * 0.24; g.strokeStyle = o.edge ?? INK; g.strokeText(s, x, y); }
  g.fillStyle = c; g.fillText(s, x, y);
}
export function paintCabin(g: CanvasRenderingContext2D, w: number, h: number, c: Cabin) {
  const u = Math.min(h / 675, w / 900), ink = (lw = 4) => { g.strokeStyle = INK; g.lineWidth = lw * u; g.lineJoin = 'round'; g.stroke(); };
  const path = (pts: [number, number][], fill: string, lw = 4) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fillStyle = fill; g.fill(); if (lw) ink(lw); };
  const disc = (x: number, y: number, r: number, fill: string, lw = 3) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = fill; g.fill(); if (lw) ink(lw); };
  const by = (c.still ? 0 : c.bounce) * h;
  // The bonnet, through the bottom of the windshield.
  g.beginPath(); g.moveTo(w * 0.08, h * 0.83); g.quadraticCurveTo(w * 0.2, h * 0.705 + by, w * 0.46, h * 0.7 + by); g.quadraticCurveTo(w * 0.74, h * 0.705 + by, w * 0.88, h * 0.83); g.closePath();
  g.fillStyle = c.paint; g.fill(); ink(5);
  g.beginPath(); g.moveTo(w * 0.35, h * 0.8); g.quadraticCurveTo(w * 0.44, h * 0.715 + by, w * 0.46, h * 0.712 + by); g.quadraticCurveTo(w * 0.48, h * 0.715 + by, w * 0.58, h * 0.8); g.fillStyle = mix(c.paint, '#ffffff', 0.18); g.fill();
  // Pillars and roof.
  const trim = '#4a3440', dark = '#3a2832';
  path([[-9, -9], [w * 0.055, -9], [w * 0.085, h * 0.05], [w * 0.018, h * 0.84], [-9, h * 0.9]], trim, 5);
  path([[w + 9, -9], [w * 0.945, -9], [w * 0.915, h * 0.05], [w * 0.982, h * 0.84], [w + 9, h * 0.9]], trim, 5);
  g.beginPath(); g.moveTo(-9, -9); g.lineTo(w + 9, -9); g.lineTo(w * 0.95, h * 0.03); g.quadraticCurveTo(w * 0.5, h * 0.004, w * 0.05, h * 0.03); g.closePath(); g.fillStyle = dark; g.fill(); ink(5);
  // Dashboard.
  g.beginPath(); g.moveTo(-9, h + 9); g.lineTo(-9, h * 0.82); g.quadraticCurveTo(w * 0.15, h * 0.765, w * 0.5, h * 0.765); g.quadraticCurveTo(w * 0.85, h * 0.765, w + 9, h * 0.82); g.lineTo(w + 9, h + 9); g.closePath();
  const wood = g.createLinearGradient(0, h * 0.76, 0, h); wood.addColorStop(0, '#a06a44'); wood.addColorStop(0.22, '#8a5636'); wood.addColorStop(1, '#5f3a2a');
  g.fillStyle = wood; g.fill(); ink(6);
  g.save(); g.clip(); g.strokeStyle = '#6f452d88'; g.lineWidth = 2 * u;
  for (let i = 0; i < 7; i++) { g.beginPath(); g.moveTo(0, h * (0.83 + i * 0.026)); g.bezierCurveTo(w * 0.3, h * (0.795 + i * 0.026), w * 0.6, h * (0.83 + i * 0.026), w, h * (0.815 + i * 0.03)); g.stroke(); }
  g.restore();
  // Dials sit between the wheel and the map.
  const dial = (x: number, y: number, r: number, f: number, label: string, hot: number) => {
    disc(x, y, r * 1.12, '#c9b48a', 4); disc(x, y, r, '#2a1d28', 3);
    const a0 = 2.3, a1 = 7.12;
    g.lineWidth = r * 0.16; g.lineCap = 'butt'; g.strokeStyle = '#fff3dc'; g.beginPath(); g.arc(x, y, r * 0.78, a0, a1); g.stroke();
    g.strokeStyle = '#e2402b'; g.beginPath(); g.arc(x, y, r * 0.78, a0 + (a1 - a0) * hot, a1); g.stroke();
    const a = a0 + (a1 - a0) * Math.max(0, Math.min(1, f));
    g.strokeStyle = '#ffd34d'; g.lineWidth = r * 0.11; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * r * 0.68, y + Math.sin(a) * r * 0.68); g.stroke(); disc(x, y, r * 0.13, '#ffd34d', 0);
    write(g, label, x, y + r * 0.55, r * 0.26, '#fff3dc', { edge: null });
  };
  const mid = w * 0.56, dy = h * 0.885;
  dial(mid, dy, 46 * u, c.speed / 33, `${Math.max(0, Math.round(c.speed * 3.2))}`, 0.76);
  // Nitro: a bottle that fills with every drift.
  const bx = mid + 78 * u, bh = 88 * u, full = Math.min(1, c.nitro), lit = c.boost && !c.still && Math.floor(c.now * 10) % 2 === 0;
  g.beginPath(); g.roundRect(bx - 15 * u, dy - bh / 2, 30 * u, bh, 13 * u); g.fillStyle = '#2a1d28'; g.fill(); ink(4);
  g.save(); g.clip(); g.fillStyle = lit ? '#fff3b0' : '#8ed04b'; g.fillRect(bx - 15 * u, dy + bh / 2 - bh * full, 30 * u, bh); if (c.nitro > 1) { g.fillStyle = '#c8f58a'; g.fillRect(bx - 15 * u, dy + bh / 2 - bh * (c.nitro - 1), 30 * u, bh); } g.restore(); ink(4);
  g.beginPath(); g.roundRect(bx - 7 * u, dy - bh / 2 - 9 * u, 14 * u, 10 * u, 3 * u); g.fillStyle = '#c9b48a'; g.fill(); ink(3);
  write(g, 'N₂O', bx, dy + 4 * u, 13 * u, '#fff3dc', { edge: '#2a1d28' });
  // A dog that nods, because every car like this has one.
  const nx = w * 0.79, ny = h * 0.777, nod = c.still ? 0 : Math.sin(c.now * 7) * 0.05 * Math.min(1, c.speed / 15) + c.bounce * 5, s = 20 * u;
  g.fillStyle = '#c98a4e'; g.beginPath(); g.ellipse(nx, ny, s * 1.5, s * 0.75, 0, Math.PI, 0); g.fill(); ink(3);
  g.save(); g.translate(nx - s * 0.9, ny - s * 0.8); g.rotate(nod - c.sway * 0.25);
  disc(0, -s * 0.2, s * 0.72, '#d99a5e', 3); g.fillStyle = '#8a5636'; for (const k of [-1, 1]) { g.beginPath(); g.ellipse(k * s * 0.62, -s * 0.3, s * 0.24, s * 0.5, k * 0.3, 0, 7); g.fill(); ink(2); }
  disc(0, s * 0.08, s * 0.16, INK, 0); g.restore();
  // Place and lap, on a card tucked into the dash.
  g.save(); g.translate(w * 0.045 + 62 * u, h * (w < h * 1.2 ? 0.77 : 0.905)); g.rotate(-0.05);
  g.beginPath(); g.roundRect(-60 * u, -42 * u, 120 * u, 92 * u, 5 * u); g.fillStyle = PAPER; g.fill(); ink(4);
  write(g, c.place, 0, -12 * u, 44 * u, '#c9402b', { edge: null, font: DISPLAY }); write(g, c.lap, 0, 18 * u, 15 * u, INK, { edge: null }); write(g, c.swap, 0, 36 * u, 13 * u, '#7a5a3a', { edge: null });
  g.restore();
  // Warning lamps: which gadget your partner just pulled.
  ['HORN', 'WIPE', 'N₂O', 'ANCHOR'].forEach((t, i) => { const x = mid - 60 * u + i * 48 * u, y = h * 0.985 - 8 * u; disc(x, y - 1 * u, 5 * u, c.lamps[i] ? '#ffd34d' : '#3a2832', 2); if (c.lamps[i]) write(g, t, x, y - 15 * u, 11 * u, '#ffd34d'); });
  // Wheel and hands.
  const wx = w * 0.3, wy = h * 1.0, r = Math.min(h * 0.205, w * 0.2), a = c.steer * 0.8;
  g.save(); g.translate(wx, wy); g.scale(1, 0.92); g.rotate(a);
  g.lineCap = 'round';
  for (const t of [Math.PI / 2, Math.PI * 1.08, -Math.PI * 0.08]) for (const [col, lw] of [[INK, 0.17], ['#5b4a55', 0.11]] as const) { g.strokeStyle = col; g.lineWidth = r * lw; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(t) * r, Math.sin(t) * r); g.stroke(); }
  for (const [col, lw] of [[INK, 0.22], ['#3a2d38', 0.16]] as const) { g.strokeStyle = col; g.lineWidth = r * lw; g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); }
  g.strokeStyle = '#6d5a68'; g.lineWidth = r * 0.035; g.beginPath(); g.arc(0, 0, r * 1.03, 3.5, 5.9); g.stroke();
  disc(0, 0, r * 0.27, c.paint, 4); write(g, 'BD', 0, 0, r * 0.2, INK, { edge: null, font: DISPLAY });
  for (const k of [-1, 1]) {
    const t = -Math.PI / 2 + k * 1.02, x = Math.cos(t) * r, y = Math.sin(t) * r;
    g.save(); g.translate(x, y); g.rotate(t + Math.PI / 2 - a * 0.25);
    for (const [col, lw] of [[INK, 0.4], [c.driver?.color ?? '#fff', 0.32]] as const) { g.strokeStyle = col; g.lineWidth = r * lw; g.beginPath(); g.moveTo(k * r * 0.12, r * 0.12); g.quadraticCurveTo(k * r * 0.5, r * 0.5, k * r * 0.55, r * 1.2); g.stroke(); }
    const skin = c.driver?.robot ? '#aab4bd' : '#f0c49c';
    g.beginPath(); g.roundRect(-r * 0.2, -r * 0.17, r * 0.4, r * 0.36, r * 0.13); g.fillStyle = skin; g.fill(); ink(4);
    for (const f of [-0.09, 0.01, 0.11]) { g.beginPath(); g.moveTo(r * f, -r * 0.15); g.lineTo(r * f, r * 0.02); g.lineWidth = 2.5 * u; g.stroke(); }
    g.restore();
  }
  g.restore();
  if (c.drift) for (let i = 0; i < 10; i++) { const t = c.now * 9 + i, col = c.charge > 1.3 ? '#ff8a3a' : c.charge > 0.6 ? '#7fd0ff' : '#ffffff'; g.fillStyle = col; g.globalAlpha = 0.85; const q = hash(i + Math.floor(t)), x = w * (0.46 - c.drift * (0.2 + q * 0.18)), y = h * (0.745 - ((t % 1) * 0.06 + hash(i) * 0.03)); g.beginPath(); g.arc(x, y, (2 + q * 5) * u, 0, 7); g.fill(); } g.globalAlpha = 1;
  partner(g, w, h, u, c);
}
/** Whoever is in the other seat, half buried in a map. */
function partner(g: CanvasRenderingContext2D, w: number, h: number, u: number, c: Cabin) {
  const p = c.partner;
  if (!p) return;
  const shake = c.still ? 0 : c.mood === 'ouch' ? Math.sin(c.now * 50) * 4 : c.mood === 'yell' ? Math.sin(c.now * 34) * 2.5 : 0;
  const ink = (lw = 4) => { g.strokeStyle = INK; g.lineWidth = lw; g.lineJoin = 'round'; g.stroke(); };
  g.save(); g.translate(w - 150 * u + shake * u - c.sway * 22 * u, h * 0.80 + c.bounce * h * 0.6); g.scale(u, u); g.rotate(-c.sway * 0.12);
  g.beginPath(); g.moveTo(-92, 190); g.quadraticCurveTo(-95, 62, 0, 56); g.quadraticCurveTo(105, 62, 110, 190); g.closePath(); g.fillStyle = p.color; g.fill(); ink(5);
  if (p.robot) {
    g.beginPath(); g.moveTo(0, -70); g.lineTo(0, -98); ink(5); g.beginPath(); g.arc(0, -104, 9, 0, 7); g.fillStyle = c.mood === 'calm' ? '#8ed04b' : '#ff5a4a'; g.fill(); ink(4);
    g.beginPath(); g.roundRect(-56, -70, 112, 118, 18); g.fillStyle = '#aab4bd'; g.fill(); ink(5);
    g.beginPath(); g.roundRect(-46, -44, 78, 42, 12); g.fillStyle = '#2a1d28'; g.fill(); ink(3);
    g.fillStyle = c.mood === 'yell' || c.mood === 'ouch' ? '#ff8a70' : '#9ff5ea'; for (const x of [-26, 10]) { g.beginPath(); g.ellipse(x, -23, 9, c.mood === 'cheer' ? 5 : 11, 0, 0, 7); g.fill(); }
    g.fillStyle = '#2a1d28'; g.beginPath(); g.roundRect(-34, 12, 52, c.mood === 'calm' ? 8 : 22, 4); g.fill(); if (c.mood !== 'calm') { g.fillStyle = '#ffd34d'; for (let i = 0; i < 4; i++) g.fillRect(-29 + i * 12, 16, 7, 14); }
  } else {
    g.beginPath(); g.arc(0, 0, 60, 0, 7); g.fillStyle = '#f0c49c'; g.fill(); ink(5);
    g.beginPath(); g.ellipse(-60, 6, 13, 10, 0, 0, 7); g.fillStyle = '#e8b489'; g.fill(); ink(4); // nose, towards the driver
    const wide = c.mood === 'yell' || c.mood === 'ouch';
    for (const x of [-38, -4]) { g.beginPath(); g.ellipse(x, -10, wide ? 13 : 9, wide ? 16 : 12, 0, 0, 7); g.fillStyle = '#fff'; g.fill(); ink(3); g.beginPath(); g.arc(x - (c.mood === 'calm' ? 1 : 4), c.mood === 'calm' ? -3 : -10, wide ? 4 : 5, 0, 7); g.fillStyle = INK; g.fill(); }
    g.beginPath();
    if (c.mood === 'calm') { g.moveTo(-40, 32); g.quadraticCurveTo(-24, 36, -10, 30); ink(5); }
    else if (c.mood === 'cheer') { g.moveTo(-46, 22); g.quadraticCurveTo(-24, 62, 0, 22); g.closePath(); g.fillStyle = '#7a2438'; g.fill(); ink(4); }
    else { const o = c.still ? 14 : 10 + Math.abs(Math.sin(c.now * 13)) * (wide ? 13 : 7); g.ellipse(-26, 32, wide ? 18 : 13, o, 0, 0, 7); g.fillStyle = '#7a2438'; g.fill(); ink(4); }
    g.beginPath(); g.arc(0, -8, 62, Math.PI * 1.14, Math.PI * 1.86); g.closePath(); g.fillStyle = p.color; g.fill(); ink(5);
    g.beginPath(); g.roundRect(-92, -38, 66, 14, 7); g.fillStyle = shade(p.color, -0.18); g.fill(); ink(4);
    if (c.mood === 'ouch') for (const x of [-70, 40]) { g.beginPath(); g.roundRect(x, -4, 34, 46, 14); g.fillStyle = '#f0c49c'; g.fill(); ink(4); }
  }
  // The map they are holding.
  g.save(); g.translate(-14, 116); g.rotate(-0.06);
  g.beginPath(); g.moveTo(-122, -36); g.lineTo(-44, -50); g.lineTo(30, -36); g.lineTo(112, -50); g.lineTo(118, 80); g.lineTo(-126, 80); g.closePath(); g.fillStyle = PAPER; g.fill(); ink(5);
  g.strokeStyle = '#cdb98c'; g.lineWidth = 3; for (const x of [-44, 30]) { g.beginPath(); g.moveTo(x, x < 0 ? -50 : -36); g.lineTo(x, 80); g.stroke(); }
  g.fillStyle = p.robot ? '#aab4bd' : '#f0c49c'; for (const x of [-122, 104]) { g.beginPath(); g.roundRect(x - 12, -8, 34, 28, 12); g.fill(); ink(4); }
  g.restore(); g.restore();
  if (!c.said) return;
  // What they said, as loud as it was.
  const pop = c.still ? 1 : 1 + Math.max(0, 0.22 - c.saidAge) * 1.8, px = Math.min(34 * u, (w * 0.5) / Math.max(6, c.said.length) * 1.9) * pop;
  g.font = `400 ${px}px ${DISPLAY}`;
  const tw = g.measureText(c.said).width + px * 1.4, th = px * 1.9, x = Math.max(tw / 2 + 8, w - 120 * u - tw / 2), y = h * 0.6;
  g.beginPath(); g.moveTo(w - 200 * u, y + th * 0.4); g.lineTo(w - 190 * u, y + th * 0.95); g.lineTo(w - 160 * u, y + th * 0.4); g.fillStyle = '#fff6e0'; ink(6 * u); g.fill();
  g.beginPath(); g.roundRect(x - tw / 2, y - th / 2, tw, th, px * 0.5); g.fillStyle = '#fff6e0'; g.fill(); ink(5 * u);
  write(g, c.said, x, y + px * 0.04, px, '#b5302a', { edge: null, font: DISPLAY });
}
/** The frame around the mirror, and what hangs from it. Paint what is behind inside it first. */
export function paintMirror(g: CanvasRenderingContext2D, w: number, h: number, c: Cabin) {
  const m = mirrorBox(w, h), u = Math.min(h / 675, w / 900);
  g.strokeStyle = INK; g.lineWidth = 16 * u; g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, m.y); g.stroke();
  for (const [col, lw] of [[INK, 14], ['#5b4a55', 8]] as const) { g.strokeStyle = col; g.lineWidth = lw * u; g.beginPath(); g.roundRect(m.x, m.y, m.w, m.h, 14 * u); g.stroke(); }
  // Fluffy dice, swinging with the bends.
  const x0 = w / 2 + m.w * 0.25, y0 = m.y + m.h, t = c.still ? 0 : c.sway * 0.8 + Math.sin(c.now * 3) * 0.04;
  [[46, -0.12], [64, 0.1]].forEach(([len, o], i) => {
    const x = x0 + Math.sin(t + o) * len * u, y = y0 + Math.cos(t + o) * len * u, s = 22 * u;
    g.strokeStyle = INK; g.lineWidth = 3 * u; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x, y); g.stroke();
    g.save(); g.translate(x, y); g.rotate(-t + o * 2); g.beginPath(); g.roundRect(-s / 2, -s / 2, s, s, 5 * u); g.fillStyle = i ? '#fff3dc' : '#ff8ab5'; g.fill(); g.stroke();
    g.fillStyle = INK; for (const [a, b] of i ? [[0, 0]] : [[-1, -1], [1, 1], [0, 0]]) { g.beginPath(); g.arc(a * s * 0.24, b * s * 0.24, s * 0.09, 0, 7); g.fill(); } g.restore();
  });
}
