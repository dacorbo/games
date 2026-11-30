// Paints the world from above and to one side: a tilted camera that follows but never turns. Everything with height is solid boxes.
import * as P from './physics.ts';
import * as T from './track.ts';
import { COLORS } from '../../shared/protocol.ts';
import { hash, shade } from '../../shared/client/draw.ts';

export const INK = '#33202a';
type Look = { land: string; blots: string[]; rough: string; road: string; line: string; kerb: [string, string]; skirt: string; rail: string; low: number; water?: boolean };
export const LOOKS: Record<T.Theme, Look> = {
  scrapyard: { land: '#c98a55', blots: ['#c08150', '#b57748', '#d4985f'], rough: '#b97c4b', road: '#5c5160', line: '#ffd34d', kerb: ['#f5f1e6', '#e2402b'], skirt: '#9c6540', rail: '#8d8793', low: 0 },
  county: { land: '#82b552', blots: ['#7aab4a', '#8fc25b', '#74a448'], rough: '#b99a63', road: '#77717f', line: '#fff3dc', kerb: ['#f5f1e6', '#3f8fc0'], skirt: '#8a7145', rail: '#f1e6cc', low: 0 },
  docks: { land: '#2c7f93', blots: ['#348c9f', '#27748a', '#3c97a8'], rough: '#8b8f98', road: '#565562', line: '#ffd34d', kerb: ['#ffd34d', '#33202a'], skirt: '#5c5a68', rail: '#c2873c', low: -1.8, water: true },
  snow: { land: '#dfe9ef', blots: ['#d3e0e9', '#ebf2f5', '#c9d8e4'], rough: '#c3d0da', road: '#6c7583', line: '#fff3dc', kerb: ['#f5f1e6', '#d94f4f'], skirt: '#8e9aa8', rail: '#b4584b', low: 0 },
};

// ---- the camera ----
const YAW = 0.32, SIN = 0.82, COS = Math.sqrt(1 - SIN * SIN), FAR = 80, cy = Math.cos(YAW), sy = Math.sin(YAW);
/** How much of the world is in view, in square metres. */
const AREA = 62 * 44;
export type Pt = { x: number; y: number; k: number };
export type Eye = { w: number; h: number; x: number; y: number; z: number; k: number; at(x: number, y: number, z: number): Pt; depth(x: number, y: number): number; sees(x: number, y: number, pad: number): boolean };
export function look(w: number, h: number, x: number, y: number, z: number, zoom = 1): Eye {
  const k = Math.sqrt((w * h) / AREA) * zoom, W = w / k / 2, H = h / k / 2 / SIN;
  return {
    w, h, x, y, z, k,
    at(px, py, pz) {
      const dx = px - x, dy = py - y, u = dx * cy + dy * sy, v = dy * cy - dx * sy, up = pz - z, s = (k * FAR) / Math.max(20, FAR + v * COS - up * SIN);
      return { x: w / 2 + u * s, y: h / 2 - (v * SIN + up * COS) * s, k: s };
    },
    depth: (px, py) => (py - y) * cy - (px - x) * sy,
    sees(px, py, pad) { const dx = px - x, dy = py - y, v = dy * cy - dx * sy, far = 1 + Math.max(0, v) / FAR; return Math.abs(dx * cy + dy * sy) < W * far + pad + 2 && v < H * 1.4 + pad + 2 && v > -H - pad - 4; },
  };
}
/** A spot on flat ground as it lies on screen, in metres. */
export const flat = (x: number, y: number) => [x * cy + y * sy, -(y * cy - x * sy) * SIN] as const;
/** The way a direction on the ground points on screen. Radians, clockwise from right. */
export const onScreen = (dx: number, dy: number) => Math.atan2(-(dy * cy - dx * sy) * SIN, dx * cy + dy * sy);
/** The way on the ground that a direction on screen points. */
export const onGround = (sx: number, sdown: number) => { const u = sx, v = -sdown / SIN; return Math.atan2(u * sy + v * cy, u * cy - v * sy); };

export type Scene = { g: CanvasRenderingContext2D; track: T.Track; eye: Eye; now: number; t: number };
const poly = (g: CanvasRenderingContext2D, pts: Pt[], c: string, edge = 0) => {
  g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.closePath(); g.fillStyle = c; g.fill();
  if (edge) { g.strokeStyle = INK; g.lineWidth = edge; g.lineJoin = 'round'; g.stroke(); }
};
/** A point beside the road. */
const beside = (s: Scene, at: number, off: number, up = 0) => { const p = T.spot(s.track, at, off); return s.eye.at(p.x, p.y, T.height(s.track, at) + up); };
/** A patch lying on the road. */
const decal = (s: Scene, at: number, off: number, pts: [number, number][], c: string, edge = 0, up = 0.02) => poly(s.g, pts.map(([r, f]) => beside(s, at + f, off + r, up)), c, edge);

// ---- the ground ----
export function paintGround(s: Scene) {
  const { g, track: c, eye } = s, L = LOOKS[c.def.theme], half = c.half, edge = half + T.SHOULDER;
  g.fillStyle = L.land; g.fillRect(0, 0, eye.w, eye.h);
  const reach = Math.max(eye.w, eye.h) / eye.k * 0.95, G = 7;
  for (let gx = Math.floor((eye.x - reach) / G); gx <= (eye.x + reach) / G; gx++) for (let gy = Math.floor((eye.y - reach) / G); gy <= (eye.y + reach) / G; gy++) {
    const n = gx * 71 + gy * 193, x = (gx + hash(n)) * G, y = (gy + hash(n + 5)) * G;
    if (hash(n + 9) < 0.25 || !eye.sees(x, y, 4)) continue;
    const p = eye.at(x + (L.water ? Math.sin(s.now * 0.7 + n) : 0), y, L.low), r = p.k * (0.6 + hash(n + 2) * 2);
    g.fillStyle = L.blots[Math.floor(hash(n + 3) * L.blots.length)]; g.beginPath(); g.ellipse(p.x, p.y, r * (L.water ? 1.8 : 1.3), r * (L.water ? 0.22 : 0.55), 0, 0, 7); g.fill();
  }
  // The stretches of road in view, each drawn as one shape so no seams show.
  const STEP = 2, n = Math.floor(c.n / STEP), vis = Array.from({ length: n }, (_, i) => eye.sees(c.X[i * STEP], c.Y[i * STEP], edge + 10)), runs: [number, number][] = [];
  for (let i = 0; i < n; i++) if (vis[i] && !vis[(i + n - 1) % n]) { let k = i; while (vis[(k + 1) % n] && k - i < n) k++; runs.push([i - 1, k + 1]); }
  if (!runs.length && vis[0]) runs.push([0, n]);
  const band = ([a, b]: [number, number], lo: number, hi: number, color: string, up = 0) => {
    const pts: Pt[] = [];
    for (let i = a; i <= b; i++) pts.push(beside(s, i * STEP * c.step, hi, up));
    for (let i = b; i >= a; i--) pts.push(beside(s, i * STEP * c.step, lo, up));
    poly(g, pts, color);
  };
  // Where the road is raised, banks run down to the land.
  for (const [a, b] of runs) for (const side of [-1, 1]) {
    for (let i = a; i < b; i++) {
      const q = [i, i + 1].map(j => { const at = j * STEP * c.step, h = T.height(c, at) - L.low, p = T.spot(c, at, side * (edge + 0.7)), f = T.spot(c, at, side * (edge + 0.7 + (L.water ? 0.1 : h * 0.8))); return { h, top: eye.at(p.x, p.y, h + L.low), foot: eye.at(f.x, f.y, L.low) }; });
      if (Math.max(q[0].h, q[1].h) < 0.15) continue;
      const at = i * STEP * c.step, { tx, ty } = T.along(c, at), lit = ((ty * side) * 0.8 + (-tx * side) * -0.5) * 0.2;
      const fill = shade(L.skirt, lit - 0.08); poly(g, [q[0].top, q[1].top, q[1].foot, q[0].foot], fill); g.strokeStyle = fill; g.lineWidth = 1.5; g.stroke();
    }
  }
  for (const r of runs) {
    band(r, -edge - 0.7, edge + 0.7, shade(L.rough, -0.12)); band(r, -edge, edge, L.rough);
    for (let i = r[0] * 2; i < r[1] * 2; i++) if (hash(i * 3.1) < 0.5) for (const side of [-1, 1]) { const p = beside(s, i + hash(i) * 1, side * (half + 1.2 + hash(i + side * 7) * 2.4)); g.fillStyle = shade(L.rough, hash(i + side) < 0.5 ? -0.1 : 0.1); g.beginPath(); g.ellipse(p.x, p.y, p.k * 0.3, p.k * 0.14, 0, 0, 7); g.fill(); }
    band(r, -half - 0.7, half + 0.7, L.kerb[0]);
    for (let i = r[0]; i < r[1]; i++) if (((i % 2) + 2) % 2) for (const side of [-1, 1]) decal(s, i * STEP * c.step, side * (half + 0.35), [[-0.35, 0], [0.35, 0], [0.35, STEP], [-0.35, STEP]], L.kerb[1]);
    band(r, -half, half, L.road);
    for (let i = r[0]; i < r[1]; i++) {
      const at = i * STEP * c.step, slope = T.slope(c, at + 1), { ty } = T.along(c, at);
      const lit = slope * 1.5 + slope * ty * 0.6;
      if (Math.abs(lit) > 0.015) decal(s, at, 0, [[-half, 0], [half, 0], [half, STEP * 1.04], [-half, STEP * 1.04]], shade(L.road, Math.max(-0.4, Math.min(0.3, lit))));
      if (((i % 5) + 5) % 5 < 2) decal(s, at, 0, [[-0.14, 0], [0.14, 0], [0.14, STEP], [-0.14, STEP]], L.line);
    }
  }
  const here = (at: number, pad = 12) => { const p = T.spot(c, at, 0); return eye.sees(p.x, p.y, pad); };
  // Arrows up the steep bits, a chequered start, and whatever lies on the road.
  for (let at = 6; at < c.length; at += 12) { const up = T.slope(c, at); if (Math.abs(up) > 0.06 && here(at)) { const f = Math.sign(up); for (const d of [0, 1.6]) decal(s, at + d * f, half * 0.5, [[-1.1, 0], [0, f * 1.2], [1.1, 0], [1.1, f * 0.6], [0, f * 1.8], [-1.1, f * 0.6]], '#ffffff30'); } }
  if (here(0)) for (let r = 0; r < 2; r++) for (let i = 0; i < 14; i++) { const w = (half * 2) / 14; decal(s, r * 0.9 - 0.9, -half + w * (i + 0.5), [[-w / 2, 0], [w / 2, 0], [w / 2, 0.9], [-w / 2, 0.9]], (i + r) % 2 ? '#fff6e0' : INK); }
  for (const p of c.mud) if (here(p.s)) blot(s, p, ['#5f3f2c', '#7b523b']);
  for (const p of c.oil) if (here(p.s)) c.def.theme === 'snow' ? blot(s, p, ['#8cc6e6', '#d8f1fb']) : blot(s, p, ['#221a2b', '#4a3a66']);
  for (const p of c.strips) if (here(p.s)) {
    const { long: l, wide: w } = T.STRIP;
    decal(s, p.s, p.off, [[-w, -l / 2], [w, -l / 2], [w, l / 2], [-w, l / 2]], '#f08a24', eye.k * 0.08);
    for (let i = 0; i < 3; i++) { const f = -l / 2 + 0.15 + ((i + (s.now * 2.2) % 1) / 3) * (l - 0.9); decal(s, p.s, p.off, [[-w * 0.8, f], [0, f + 0.6], [w * 0.8, f], [w * 0.8, f + 0.35], [0, f + 0.95], [-w * 0.8, f + 0.35]], '#ffe98a'); }
  }
}
function blot(s: Scene, p: T.Patch, [c, d]: [string, string]) {
  const ring = (r: number, seed: number, ox = 0, oy = 0): [number, number][] => Array.from({ length: 18 }, (_, i) => { const q = r * (0.86 + hash(i + seed + p.s) * 0.2), a = (i / 18) * Math.PI * 2; return [ox + Math.cos(a) * q, oy + Math.sin(a) * q]; });
  decal(s, p.s, p.off, ring(p.r, 1), c, s.eye.k * 0.05);
  decal(s, p.s, p.off, ring(p.r * 0.45, 4, -p.r * 0.2, p.r * 0.25), d); decal(s, p.s, p.off, ring(p.r * 0.16, 9, p.r * 0.45, -p.r * 0.3), d);
}
/** Marks left by sliding tyres: world spots with how strong they are. */
export type Skid = { x: number; y: number; z: number; x2: number; y2: number; z2: number; at: number };
export function paintSkids(s: Scene, skids: readonly Skid[], life: number) {
  s.g.lineCap = 'butt';
  for (const k of skids) {
    if (!s.eye.sees(k.x, k.y, 2)) continue;
    const a = s.eye.at(k.x, k.y, k.z), b = s.eye.at(k.x2, k.y2, k.z2);
    s.g.strokeStyle = `rgba(30,18,28,${0.42 * Math.max(0, 1 - (s.now - k.at) / life)})`; s.g.lineWidth = a.k * 0.34; s.g.beginPath(); s.g.moveTo(a.x, a.y); s.g.lineTo(b.x, b.y); s.g.stroke();
  }
}
/** Where the hook can reach from a truck. */
export function paintReach(s: Scene, b: { x: number; y: number; z: number; a: number }, color: string, strong: boolean) {
  const { g, eye } = s, pts = [eye.at(b.x, b.y, b.z)];
  for (let i = -8; i <= 8; i++) { const a = b.a + (i / 8) * P.CONE; pts.push(eye.at(b.x + Math.cos(a) * P.REACH, b.y + Math.sin(a) * P.REACH, b.z)); }
  g.globalAlpha = strong ? 0.28 : 0.13; poly(g, pts, color); g.globalAlpha = strong ? 0.95 : 0.5;
  g.strokeStyle = color; g.lineWidth = eye.k * 0.13; g.setLineDash([eye.k * 0.6, eye.k * 0.4]); g.beginPath();
  pts.slice(1).forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
}

// ---- solid things ----
type Body = { x: number; y: number; z: number; a: number; tilt?: number };
/** Something made of boxes, in its own frame: x right, y ahead, z up. Boxes in a higher layer stand on the ones below. */
function body(s: Scene, o: Body) {
  const { g, eye } = s, c = Math.cos(o.a), n = Math.sin(o.a), tilt = o.tilt ?? 0, parts: { layer: number; depth: number; draw: () => void }[] = [];
  const world = (x: number, y: number) => [o.x + x * n + y * c, o.y - x * c + y * n] as const;
  const at = (x: number, y: number, z: number) => { const [X, Y] = world(x, y); return eye.at(X, Y, o.z + z + y * tilt); };
  const add = (layer: number, x: number, y: number, draw: () => void, nudge = 0) => { const [X, Y] = world(x, y); parts.push({ layer, depth: eye.depth(X, Y) + nudge, draw }); };
  const box = (layer: number, x: number, y: number, z: number, w: number, l: number, h: number, color: string, taper = 0, taperL = taper, edge = 0.06) => add(layer, x, y, () => {
    const v: Pt[] = [];
    for (const k of [0, 1]) for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) v.push(at(x + (i * w / 2) * (k ? 1 - taper : 1), y + (j * l / 2) * (k ? 1 - taperL : 1), z + k * h));
    for (const [f, nx, ny] of [[[1, 0, 4, 5], 0, -1], [[3, 2, 6, 7], 0, 1], [[0, 3, 7, 4], -1, 0], [[2, 1, 5, 6], 1, 0]] as [number[], number, number][]) {
      const p = f.map(i => v[i]); let area = 0;
      p.forEach((m, i) => { const q = p[(i + 1) % 4]; area += m.x * q.y - q.x * m.y; });
      // The sun is fixed in the world, so a turning truck is lit as it turns.
      if (area > 0) { const X = nx * n + ny * c, Y = -nx * c + ny * n; poly(g, p, shade(color, -0.22 + (X * 0.8 - Y * 0.5) * -0.16), edge ? Math.max(1, v[0].k * edge) : 0); }
    }
    poly(g, [v[4], v[5], v[6], v[7]], shade(color, 0.14), edge ? Math.max(1, v[0].k * edge) : 0);
  });
  /** A flat panel, drawn after what it is on. */
  const panel = (layer: number, pts: [number, number, number][], color: string, edge = 0.04, oneSided = true) => {
    const x = pts.reduce((m, p) => m + p[0], 0) / pts.length, y = pts.reduce((m, p) => m + p[1], 0) / pts.length;
    add(layer, x, y, () => {
      const p = pts.map(q => at(...q)); let area = 0;
      p.forEach((m, i) => { const q = p[(i + 1) % p.length]; area += m.x * q.y - q.x * m.y; });
      if (!oneSided || area > 0) poly(g, p, color, edge ? Math.max(1, p[0].k * edge) : 0);
    }, -0.05);
  };
  const disc = (layer: number, x: number, y: number, z: number, r: number, color: string, edge = 0.05, squash = 1) => add(layer, x, y, () => { const p = at(x, y, z); g.beginPath(); g.ellipse(p.x, p.y, p.k * r, p.k * r * squash, 0, 0, 7); g.fillStyle = color; g.fill(); if (edge) { g.strokeStyle = INK; g.lineWidth = Math.max(1, p.k * edge); g.stroke(); } });
  const beam = (layer: number, a: [number, number, number], b: [number, number, number], color: string, w: number) => add(layer, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, () => rope(g, at(...a), at(...b), color, w));
  const draw = () => { parts.sort((p, q) => p.layer - q.layer || q.depth - p.depth); for (const p of parts) p.draw(); };
  return { box, panel, disc, beam, at, draw, add };
}
function rope(g: CanvasRenderingContext2D, a: Pt, b: Pt, color: string, w: number) {
  g.lineCap = 'round';
  for (const [c, r] of [[INK, w + 0.12], [color, w]] as const) { g.strokeStyle = c; g.lineWidth = a.k * r; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
  g.lineCap = 'butt';
}
export function shadow(s: Scene, o: Body, floor: number, w: number, l: number) {
  const c = Math.cos(o.a), n = Math.sin(o.a), pts = Array.from({ length: 16 }, (_, i) => { const t = (i / 16) * Math.PI * 2, sq = (v: number) => Math.sign(v) * Math.sqrt(Math.abs(v)), x = sq(Math.cos(t)) * w, y = sq(Math.sin(t)) * l; return s.eye.at(o.x + x * n + y * c + 0.25, o.y - x * c + y * n - 0.2, floor); });
  poly(s.g, pts, '#1b101a55');
}
const wheels = (b: ReturnType<typeof body>, w: number, l: number, r: number, turn = 0) => { for (const j of [1, -1]) for (const i of [-1, 1]) b.box(0, i * w + (j > 0 ? turn * 0.06 * i : 0), j * l, 0, 0.4, r * 1.25, r, '#3a3038', 0.06); };

export type Rig = Body & { color: number; spin: number; turn: number; brake: boolean; burn: boolean; ghost: boolean };
/** Where the crane's tip and the wreck's nose are, for ropes. */
export const tip = (s: Scene, o: Body) => s.eye.at(o.x - Math.cos(o.a) * P.HITCH, o.y - Math.sin(o.a) * P.HITCH, o.z + 1.95 - P.HITCH * (o.tilt ?? 0));
const nose = (s: Scene, o: Body) => s.eye.at(o.x + Math.cos(o.a) * P.NOSE, o.y + Math.sin(o.a) * P.NOSE, o.z + 0.95);
export function truck(s: Scene, r: Rig) {
  const c = COLORS[r.color], b = body(s, { ...r, a: r.a + r.spin }), on = Math.floor(s.now * 5) % 2 === 0;
  s.g.globalAlpha = r.ghost ? 0.55 : 1;
  wheels(b, 0.92, 1.35, 0.72, r.turn);
  b.box(1, 0, 0, 0.36, 1.95, 4.1, 0.5, c);
  b.box(1, 0, 2.12, 0.36, 2, 0.24, 0.34, '#d8d2c8');
  // The bed, with the mast and its boom; then the cab.
  b.box(2, 0, -0.95, 0.86, 1.62, 1.9, 0.1, '#5b4a55');
  for (const i of [-1, 1]) b.box(2, i * 0.88, -0.95, 0.86, 0.16, 1.9, 0.26, c);
  b.box(3, 0, 1.45, 0.86, 1.8, 1.05, 0.32, c, 0.06, 0.12);
  b.box(3, 0, 0.5, 0.86, 1.82, 1.3, 1, c, 0.14, 0.16);
  b.panel(4, [[0.7, 1.02, 1.28], [-0.7, 1.02, 1.28], [-0.63, 0.99, 1.72], [0.63, 0.99, 1.72]], '#a9dbe8');
  b.panel(4, [[-0.7, -0.03, 1.28], [0.7, -0.03, 1.28], [0.62, 0.0, 1.72], [-0.62, 0.0, 1.72]], '#a9dbe8');
  for (const i of [-1, 1]) b.panel(4, (i > 0 ? [[0.89, 0.1, 1.25], [0.89, 0.85, 1.25], [0.83, 0.8, 1.72], [0.83, 0.16, 1.72]] : [[-0.89, 0.85, 1.25], [-0.89, 0.1, 1.25], [-0.83, 0.16, 1.72], [-0.83, 0.8, 1.72]]) as [number, number, number][], '#a9dbe8');
  b.box(5, 0, 0.5, 1.86, 1.1, 0.28, 0.14, '#4a3a44');
  b.disc(6, -0.34, 0.5, 2.06, 0.17, on ? '#fff0a0' : '#f5a623'); b.disc(6, 0.34, 0.5, 2.06, 0.17, on ? '#ff6a4d' : '#ffb09a');
  b.box(3, 0, -0.75, 0.96, 0.5, 0.5, 0.75, '#e8dcc0', 0.15);
  b.beam(5, [0, -0.55, 1.05], [0, -P.HITCH, 1.95], '#ffe08a', 0.24);
  b.box(1, 0, -2.1, 0.4, 1.9, 0.14, 0.3, '#ffd34d'); for (const i of [-0.6, 0, 0.6]) b.panel(2, [[i - 0.2, -2.18, 0.4], [i, -2.18, 0.4], [i + 0.2, -2.18, 0.7], [i, -2.18, 0.7]], INK, 0);
  for (const i of [-1, 1]) { b.panel(2, [[i * 0.72 - 0.2, -2.08, 0.72], [i * 0.72 + 0.2, -2.08, 0.72], [i * 0.72 + 0.2, -2.08, 0.88], [i * 0.72 - 0.2, -2.08, 0.88]], r.brake ? '#ff8a6a' : '#c23b30', 0.03); b.panel(2, [[i * 0.62 + 0.22, 2.26, 0.74], [i * 0.62 - 0.22, 2.26, 0.74], [i * 0.62 - 0.22, 2.2, 0.86], [i * 0.62 + 0.22, 2.2, 0.86]], '#fff6c8', 0.03); }
  if (r.burn) for (const i of [-1, 1]) b.add(0, i * 0.5, -2.5, () => { const p = b.at(i * 0.5, -2.2, 0.5), q = b.at(i * 0.5, -3.2 - hash(Math.floor(s.now * 30) + i) * 1.2, 0.5); rope(s.g, p, q, '#ff9a3d', 0.34); s.g.strokeStyle = '#fff0a0'; s.g.lineWidth = p.k * 0.16; s.g.beginPath(); s.g.moveTo(p.x, p.y); s.g.lineTo((p.x + q.x) / 2, (p.y + q.y) / 2); s.g.stroke(); });
  b.draw();
  s.g.globalAlpha = 1;
}
export function wreck(s: Scene, o: Body & { hauled: boolean }, color: string) {
  // Lifted by the nose while it is towed.
  const b = body(s, { ...o, tilt: (o.tilt ?? 0) + (o.hauled ? 0.1 : 0), z: o.z + (o.hauled ? 0.16 : 0) }), rust = '#8d5a3c';
  wheels(b, 0.88, 1.4, 0.62);
  b.box(1, 0, 0, 0.32, 2.05, 4.6, 0.58, color, 0.04, 0.02);
  b.box(2, 0, -0.15, 0.9, 1.75, 2.2, 0.6, color, 0.16, 0.26);
  b.panel(3, [[0.74, 0.93, 0.98], [-0.74, 0.93, 0.98], [-0.66, 0.68, 1.42], [0.66, 0.68, 1.42]], '#bfe3ea'); b.panel(3, [[-0.74, -1.23, 0.98], [0.74, -1.23, 0.98], [0.66, -0.98, 1.42], [-0.66, -0.98, 1.42]], '#8fc3d4');
  for (const i of [-1, 1]) b.panel(3, (i > 0 ? [[0.86, -0.95, 0.98], [0.86, 0.7, 0.98], [0.77, 0.5, 1.42], [0.77, -0.75, 1.42]] : [[-0.86, 0.7, 0.98], [-0.86, -0.95, 0.98], [-0.77, -0.75, 1.42], [-0.77, 0.5, 1.42]]) as [number, number, number][], '#8fc3d4');
  for (const i of [-1, 1]) b.box(2, i * 0.92, -1.95, 0.9, 0.16, 0.7, 0.4, color, 0, 0.35);
  b.panel(2, [[0.75, 1.0, 0.92], [0.35, 1.0, 0.92], [0.3, 1.9, 0.92], [0.85, 1.7, 0.92]], rust, 0.03, false); b.panel(2, [[-0.9, -1.5, 0.92], [-0.35, -1.4, 0.92], [-0.45, -2.1, 0.92], [-0.9, -2, 0.92]], rust, 0.03, false);
  b.panel(4, [[-0.25, -0.75, 1.52], [0.25, -0.75, 1.52], [0.25, 0.3, 1.52], [-0.25, 0.3, 1.52]], '#fff3dc', 0.03, false);
  b.box(1, 0, 2.3, 0.35, 1.9, 0.16, 0.26, '#d8d2c8'); b.box(1, 0.1, -2.3, 0.35, 1.8, 0.16, 0.26, '#d8d2c8');
  for (const i of [-1, 1]) { b.panel(2, [[i * 0.68 + 0.22, 2.4, 0.62], [i * 0.68 - 0.22, 2.4, 0.62], [i * 0.68 - 0.22, 2.36, 0.82], [i * 0.68 + 0.22, 2.36, 0.82]], i > 0 ? '#fff6c8' : '#5b4a55', 0.03); b.panel(2, [[i * 0.7 - 0.2, -2.38, 0.66], [i * 0.7 + 0.2, -2.38, 0.66], [i * 0.7 + 0.2, -2.36, 0.86], [i * 0.7 - 0.2, -2.36, 0.86]], '#ff5a4a', 0.03); }
  b.draw();
}
export function tether(s: Scene, t: Body, w: Body, taut: boolean, color = '#e8e2d4') {
  const a = tip(s, t), b = nose(s, w), g = s.g;
  if (taut) rope(g, a, b, color, 0.13);
  else { g.lineCap = 'round'; for (const [c, r] of [[INK, 0.25], [color, 0.13]] as const) { g.strokeStyle = c; g.lineWidth = a.k * r; g.beginPath(); g.moveTo(a.x, a.y); g.quadraticCurveTo((a.x + b.x) / 2, (a.y + b.y) / 2 + a.k * 0.8, b.x, b.y); g.stroke(); } }
  g.beginPath(); g.arc(b.x, b.y, b.k * 0.2, 0, 7); g.fillStyle = '#ffd34d'; g.fill(); g.strokeStyle = INK; g.lineWidth = b.k * 0.07; g.stroke();
}
/** A hook on its way, `f` of the way there. */
export function thrown(s: Scene, t: Body, w: Body, f: number, color: string, tug: boolean) {
  const a = s.eye.at(t.x, t.y, t.z + 1.9), to = s.eye.at(w.x, w.y, w.z + 1), e = { x: a.x + (to.x - a.x) * f, y: a.y + (to.y - a.y) * f - (tug ? 0 : Math.sin(f * 3.1) * a.k * 0.9), k: a.k };
  if (tug) { e.x += Math.sin(s.now * 60) * a.k * 0.06; }
  rope(s.g, a, e, color, tug ? 0.2 : 0.14);
  s.g.beginPath(); s.g.arc(e.x, e.y, a.k * 0.28, 0, 7); s.g.fillStyle = '#ffd34d'; s.g.fill(); s.g.strokeStyle = INK; s.g.lineWidth = a.k * 0.08; s.g.stroke();
}

// ---- beside the road ----
export type Thing = { depth: number; draw: () => void };
type Prop = { x: number; y: number; kind: string; n: number };
const tall: Record<string, number> = { stack: 2.4, cactus: 2.4, tyres: 1, hulk: 1.2, sign: 4.5, tree: 4, barn: 4.6, hay: 1.4, silo: 6, cow: 1.2, boat: 2, barge: 4, buoy: 1.6, pine: 4.6, rock: 1.2, snowman: 2, cabin: 3.6 };
const MIX: Record<T.Theme, string[]> = {
  scrapyard: ['stack', 'stack', 'cactus', 'tyres', 'hulk', 'hulk', 'sign', 'tyres', 'stack'],
  county: ['tree', 'tree', 'tree', 'hay', 'cow', 'barn', 'silo', 'tree', 'hay'],
  docks: ['boat', 'barge', 'buoy', 'barge', 'buoy', 'boat'],
  snow: ['pine', 'pine', 'pine', 'pine', 'rock', 'snowman', 'cabin', 'pine'],
};
const props = new Map<T.Track, Prop[]>();
function propsOf(c: T.Track): Prop[] {
  let list = props.get(c);
  if (list) return list;
  list = []; props.set(c, list);
  const x0 = Math.min(...c.X) - 60, x1 = Math.max(...c.X) + 60, y0 = Math.min(...c.Y) - 60, y1 = Math.max(...c.Y) + 60, CELL = 8.5, mix = MIX[c.def.theme];
  for (let i = 0, gx = x0; gx < x1; gx += CELL) for (let gy = y0; gy < y1; gy += CELL) {
    const n = ++i, x = gx + hash(n) * 3, y = gy + hash(n + 40) * 3, kind = mix[Math.floor(hash(n + 80) * mix.length)];
    if (hash(n + 120) < (c.def.theme === 'docks' ? 0.5 : 0.22)) continue;
    let near = Infinity;
    for (let k = 0; k < c.n; k += 3) near = Math.min(near, Math.hypot(c.X[k] - x, c.Y[k] - y) - c.H[k] * 0.9);
    // Never where it would hide the road, or on the banks.
    const wide = kind === 'barn' || kind === 'barge' || kind === 'cabin' ? 4 : kind === 'stack' ? 2.2 : 1;
    if (near > c.half + T.SHOULDER + 1.6 + wide + tall[kind] * 0.75) list.push({ x, y, kind, n });
  }
  return list;
}
function prop(s: Scene, p: Prop) {
  const z = LOOKS[s.track.def.theme].low, r = (k: number) => hash(p.n * 1.7 + k), pick = <X>(a: X[]) => a[Math.floor(r(3) * a.length)], b = body(s, { x: p.x, y: p.y, z: z + (p.kind === 'boat' || p.kind === 'buoy' ? Math.sin(s.now * 1.4 + p.n) * 0.12 : 0), a: p.kind === 'sign' ? YAW + Math.PI / 2 : r(1) * 6.3 });
  const shade0 = (w: number, l: number) => shadow(s, { x: p.x + 0.3, y: p.y, z, a: r(1) * 6.3 }, z + 0.01, w, l);
  const ball = (layer: number, y: number, zz: number, rad: number, c: string) => b.disc(layer, 0, y, zz, rad, c, 0.07);
  if (p.kind === 'stack') { shade0(1.5, 2.6); const n = 1 + Math.floor(r(2) * 3); for (let i = 0; i < n; i++) b.box(i, (r(i + 5) - 0.5) * 0.4, (r(i + 8) - 0.5) * 0.5, i * 1.15, 2.2, 4.6, 1.15, COLORS[Math.floor(r(i + 11) * 8)]); }
  else if (p.kind === 'cactus') { shade0(0.6, 0.6); b.box(0, 0, 0, 0, 0.55, 0.55, 2.3, '#5f7a45', 0.1); b.box(0, 0.5, 0, 0.9, 0.7, 0.36, 0.36, '#5f7a45'); b.box(1, 0.75, 0, 0.9, 0.36, 0.36, 0.9, '#5f7a45'); }
  else if (p.kind === 'tyres') { shade0(1, 1); for (let i = 0; i < 3; i++) { b.disc(i, 0, 0, 0.2 + i * 0.36, 0.85, '#3a3038', 0.08, 0.72); b.disc(i, 0, 0, 0.3 + i * 0.36, 0.36, '#231a22', 0, 0.72); } }
  else if (p.kind === 'hulk') { const c = shade2(pick(COLORS), -0.25); shade0(1.2, 2.2); b.box(1, 0, 0, 0.05, 1.9, 4.1, 0.6, c); b.box(2, 0, -0.2, 0.65, 1.6, 1.9, 0.5, c, 0.16, 0.25); }
  else if (p.kind === 'sign') { b.box(0, 0, 0, 0, 0.35, 0.35, 3, '#6b4a3c'); b.add(1, 0, 0, () => { const q = b.at(0, 0, 3.4); s.g.save(); s.g.translate(q.x, q.y); s.g.beginPath(); s.g.roundRect(-q.k * 2.4, -q.k * 0.8, q.k * 4.8, q.k * 1.6, q.k * 0.2); s.g.fillStyle = '#ffd34d'; s.g.fill(); s.g.strokeStyle = INK; s.g.lineWidth = q.k * 0.12; s.g.stroke(); s.g.font = `${q.k * 1.05}px "Bagel Fat One"`; s.g.textAlign = 'center'; s.g.textBaseline = 'middle'; s.g.fillStyle = INK; s.g.fillText(pick(['SCRAP', 'PARTS', 'TOWING', 'CA$H']), 0, q.k * 0.06); s.g.restore(); }); }
  else if (p.kind === 'tree') { const c = pick(['#3e8a4b', '#4d9a4a', '#6aa544', '#357a49']); shade0(1.7, 1.7); b.box(0, 0, 0, 0, 0.5, 0.5, 1.6, '#70492f'); ball(1, 0, 2.7, 1.75, c); b.add(2, 0, 0, () => { const q = b.at(0, 0, 3.2); s.g.fillStyle = shade(c, 0.2); s.g.beginPath(); s.g.ellipse(q.x - q.k * 0.45, q.y - q.k * 0.2, q.k * 0.75, q.k * 0.55, 0, 0, 7); s.g.fill(); }); }
  else if (p.kind === 'barn') { shade0(3.6, 4.4); b.box(0, 0, 0, 0, 6, 8, 2.6, '#c04a3a'); b.box(1, 0, 0, 2.6, 6.6, 8.6, 1.9, '#7d3a33', 0.85, 0.06); b.panel(1, [[-1, -4.02, 0], [1, -4.02, 0], [1, -4.02, 1.9], [-1, -4.02, 1.9]], '#f5f1e6'); b.panel(1, [[1, 4.02, 0], [-1, 4.02, 0], [-1, 4.02, 1.9], [1, 4.02, 1.9]], '#f5f1e6'); }
  else if (p.kind === 'hay') { shade0(0.9, 1.1); b.box(0, 0, 0, 0, 1.5, 2, 1.2, '#e8bd55', 0.05); }
  else if (p.kind === 'silo') { shade0(1.6, 1.6); b.box(0, 0, 0, 0, 2.6, 2.6, 4.4, '#c9d1d6', 0.04); b.box(1, 0, 0, 4.4, 2.6, 2.6, 1.1, '#a8483c', 0.7); }
  else if (p.kind === 'cow') { shade0(0.6, 1); for (const i of [-1, 1]) for (const j of [-1, 1]) b.box(0, i * 0.28, j * 0.6, 0, 0.18, 0.18, 0.5, '#f5f1e6'); b.box(1, 0, 0, 0.45, 0.8, 1.7, 0.75, '#f5f1e6'); b.panel(2, [[-0.35, -0.3, 1.21], [0.2, -0.4, 1.21], [0.3, 0.35, 1.21], [-0.2, 0.4, 1.21]], '#4a3a44', 0, false); b.box(2, 0, 1.05, 0.8, 0.5, 0.55, 0.5, '#f5f1e6'); }
  else if (p.kind === 'boat') { b.box(0, 0, 0, 0, 1.8, 4.2, 0.8, pick(['#e2402b', '#f5f1e6', '#3fa7e0', '#f2c230']), -0.1); b.box(1, 0, -0.4, 0.8, 1.2, 1.4, 0.9, '#f5f1e6', 0.1); }
  else if (p.kind === 'barge') { b.box(0, 0, 0, 0, 6, 9.5, 1, '#8a4b3c', -0.04); for (let i = 0; i < 4; i++) { const x = i % 2 ? 1.4 : -1.4, y = i < 2 ? -2.3 : 2.3; b.box(1, x, y, 1, 2.3, 4.2, 1.2, COLORS[Math.floor(r(i + 20) * 8)]); if (r(i + 30) < 0.5) b.box(2, x, y, 2.2, 2.3, 4.2, 1.2, COLORS[Math.floor(r(i + 25) * 8)]); } }
  else if (p.kind === 'buoy') { b.box(0, 0, 0, 0, 0.9, 0.9, 0.5, '#e2402b'); b.box(1, 0, 0, 0.5, 0.6, 0.6, 1, '#f5f1e6', 0.5); b.disc(2, 0, 0, 1.6, 0.16, Math.floor(s.now + p.n) % 2 ? '#ffd34d' : '#b9772a'); }
  else if (p.kind === 'pine') { shade0(1.4, 1.4); b.box(0, 0, 0, 0, 0.4, 0.4, 0.9, '#5d4436'); const c = pick(['#2f6a62', '#3a7a6c', '#2b5c5a']); b.box(1, 0, 0, 0.8, 2.6, 2.6, 1.5, c, 0.55); b.box(2, 0, 0, 2, 2, 2, 1.3, c, 0.6); b.box(3, 0, 0, 3.1, 1.3, 1.3, 1.4, '#eef5f7', 0.9); }
  else if (p.kind === 'rock') { shade0(1.1, 1.3); b.box(0, 0, 0, 0, 2, 2.4, 1, '#8794a3', 0.3); b.box(1, 0, 0, 1, 1.3, 1.5, 0.16, '#f4f8fa', 0.1); }
  else if (p.kind === 'snowman') { shade0(0.8, 0.8); b.disc(0, 0, 0, 0.6, 0.75, '#f7fafb', 0.07); b.disc(1, 0, 0, 1.45, 0.52, '#f7fafb', 0.07); b.box(2, 0, 0, 1.8, 0.8, 0.8, 0.1, INK); b.box(3, 0, 0, 1.9, 0.5, 0.5, 0.4, INK); }
  else if (p.kind === 'cabin') { shade0(2.6, 3); b.box(0, 0, 0, 0, 4.4, 5.2, 2, '#8a5a3c'); b.box(1, 0, 0, 2, 5, 5.8, 1.6, '#eef5f7', 0.85, 0.06); b.panel(1, [[-0.6, -2.62, 0], [0.6, -2.62, 0], [0.6, -2.62, 1.6], [-0.6, -2.62, 1.6]], '#ffd98a'); }
  b.draw();
}
const shade2 = (h: string, f: number) => '#' + shade(h, f).match(/\d+/g)!.map(v => Number(v).toString(16).padStart(2, '0')).join('');

/** Everything with height that belongs to the track, to be drawn far to near. */
export function standing(s: Scene): Thing[] {
  const { track: c, eye, g } = s, L = LOOKS[c.def.theme], out: Thing[] = [], edge = c.half + T.SHOULDER + 0.15;
  for (const p of propsOf(c)) if (eye.sees(p.x, p.y, 6)) out.push({ depth: eye.depth(p.x, p.y), draw: () => prop(s, p) });
  const N = Math.floor(c.length / 4), gapLen = c.length / N;
  for (let i = 0; i < N; i++) for (const side of [-1, 1]) {
    const p = T.spot(c, i * gapLen, side * edge);
    if (!eye.sees(p.x, p.y, 4)) continue;
    const q = T.spot(c, (i + 1) * gapLen, side * edge);
    out.push({ depth: Math.max(eye.depth(p.x, p.y), eye.depth(q.x, q.y)), draw: () => {
      const h1 = T.height(c, i * gapLen), h2 = T.height(c, (i + 1) * gapLen), a = eye.at(p.x, p.y, h1 + 0.25), b = eye.at(q.x, q.y, h2 + 0.25), a2 = eye.at(p.x, p.y, h1 + 0.7), b2 = eye.at(q.x, q.y, h2 + 0.7), foot = eye.at(p.x, p.y, h1);
      rope(g, foot, a2, shade(L.rail, -0.35), 0.12);
      poly(g, [a, b, b2, a2], i % 8 === 0 ? L.kerb[1] : L.rail, Math.max(1, a.k * 0.045));
    } });
  }
  for (const p of c.posts) if (eye.sees(p.x, p.y, 2)) out.push({ depth: eye.depth(p.x, p.y), draw: () => { const z = T.height(c, p.s); shadow(s, { x: p.x, y: p.y, z, a: 0 }, z + 0.01, 0.8, 0.8); const b = body(s, { x: p.x, y: p.y, z, a: T.heading(c, p.s) }); for (let i = 0; i < 4; i++) b.box(i, 0, 0, i * 0.42, 1.15, 1.15, 0.42, i % 2 ? '#f5f1e6' : '#e2402b'); b.draw(); } });
  for (const r of c.ramps) { const m = T.spot(c, r.s + 3, r.off); if (eye.sees(m.x, m.y, 6)) out.push({ depth: eye.depth(m.x, m.y) + 4, draw: () => wedge(s, r) }); }
  for (const m of c.magnets) {
    const p = T.spot(c, m.s, 0);
    if (!eye.sees(p.x, p.y, 16)) continue;
    const z = T.height(c, m.s), feet = [-1, 1].map(i => T.spot(c, m.s, i * (c.half + T.SHOULDER + 1.4))), x = T.magnetAt(m, s.t), q = T.spot(c, m.s, x), TOPZ = 6.5;
    for (const f of feet) out.push({ depth: eye.depth(f.x, f.y), draw: () => { const b = body(s, { ...f, z: Math.min(z, L.low), a: T.heading(c, m.s) }); b.box(0, 0, 0, 0, 1.6, 1.6, 0.7, '#8d8793'); b.box(1, 0, 0, 0.7, 0.7, 0.7, z - Math.min(z, L.low) + TOPZ - 0.7, '#f2b632'); b.draw(); } });
    out.push({ depth: eye.depth(q.x, q.y), draw: () => {
      shadow(s, { ...q, z, a: 0 }, z + 0.02, T.MAGNET, T.MAGNET);
      const top = eye.at(q.x, q.y, z + TOPZ), low = eye.at(q.x, q.y, z + 1.5); rope(g, top, low, '#4a3a44', 0.12);
      const b = body(s, { ...q, z: z + 0.5, a: 0 }); b.disc(0, 0, 0, 0.1, T.MAGNET, '#8a1f1a', 0.09, 0.82); b.disc(1, 0, 0, 0.75, T.MAGNET, '#d8372c', 0.09, 0.82); b.disc(2, 0, 0, 0.85, T.MAGNET * 0.5, '#5b4a55', 0.07, 0.82); b.draw();
    } });
    // The beam is over everything that drives beneath it, and only there.
    out.push({ depth: Math.min(...feet.map(f => eye.depth(f.x, f.y))) - 0.01, draw: () => { g.globalAlpha = 0.8; rope(g, eye.at(feet[0].x, feet[0].y, z + TOPZ), eye.at(feet[1].x, feet[1].y, z + TOPZ), '#f2b632', 0.4); g.globalAlpha = 1; } });
  }
  return out;
}
function wedge(s: Scene, r: T.Ramp) {
  const { g, eye, track: c } = s, at = (d: number, off: number, up: number) => { const p = T.spot(c, r.s + d, r.off + off); return eye.at(p.x, p.y, T.height(c, r.s + d) + up); }, w = r.wide / 2, l = T.RAMP.long, h = T.RAMP.high, e = eye.k * 0.07;
  const face = (p: Pt[], color: string) => { let area = 0; p.forEach((m, i) => { const q = p[(i + 1) % p.length]; area += m.x * q.y - q.x * m.y; }); if (area > 0) poly(g, p, color, e); };
  face([at(l, w, 0), at(l, -w, 0), at(l, -w, h), at(l, w, h)], '#9c3f2c');
  face([at(0, w, 0), at(l, w, 0), at(l, w, h)], '#8a3626'); face([at(l, -w, 0), at(0, -w, 0), at(l, -w, h)], '#b04a35');
  poly(g, [at(0, -w, 0), at(0, w, 0), at(l, w, h), at(l, -w, h)], '#d9674d', e);
  for (let i = 0; i < 3; i++) { const d = 0.7 + i * 1.8, u = (x: number) => (h * x) / l; poly(g, [at(d, -w * 0.6, u(d)), at(d + 0.9, 0, u(d + 0.9)), at(d, w * 0.6, u(d)), at(d + 0.6, w * 0.6, u(d + 0.6)), at(d + 1.5, 0, u(d + 1.5)), at(d + 0.6, -w * 0.6, u(d + 0.6))], '#ffd34d'); }
}
