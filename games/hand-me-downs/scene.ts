// Paints the road, the land around it and everything on it, from a low camera that turns with whoever it follows.
import * as T from './track.ts';
import { turn } from '../../kit/math.ts';
import { label } from '../../kit/canvas/text.ts';
import { hash, shade } from '../../shared/client/draw.ts';

export const INK = '#33202a';
export type V3 = readonly [x: number, y: number, z: number];
export type Spot = { x: number; y: number; k: number; d: number };
/** A pinhole camera. `k` is how many pixels a metre is, `d` how far ahead. Only what is between `from` and `to` ahead is filled. */
export type Eye = { g: CanvasRenderingContext2D; w: number; h: number; x: number; y: number; z: number; sin: number; cos: number; F: number; mid: number; ox: number; from: number; to: number; at(x: number, y: number, z: number): Spot };
const NEAR = 0.7;
export function makeEye(g: CanvasRenderingContext2D, w: number, h: number, x: number, y: number, z: number, yaw: number, F: number, mid: number, ox = w / 2): Eye {
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  return { g, w, h, x, y, z, sin, cos, F, mid, ox, from: NEAR, to: Infinity, at(px, py, pz) { const dx = px - x, dy = py - y, d = dx * sin + dy * cos, k = F / Math.max(d, NEAR); return { x: ox + (dx * cos - dy * sin) * k, y: mid + (z - pz) * k, k, d }; } };
}
/** The part of a shape further (or, with `side` -1, nearer) than `d`. Points are right, ahead and down of the camera. */
function cut(pts: number[][], d: number, side: 1 | -1) {
  if (pts.every(p => (p[1] - d) * side >= 0)) return pts;
  const out: number[][] = [];
  pts.forEach((b, i) => {
    const a = pts[(i + pts.length - 1) % pts.length], ai = (a[1] - d) * side >= 0, bi = (b[1] - d) * side >= 0;
    if (ai !== bi) { const u = (d - a[1]) / (b[1] - a[1]); out.push([a[0] + (b[0] - a[0]) * u, d, a[2] + (b[2] - a[2]) * u]); }
    if (bi) out.push(b);
  });
  return out;
}
/** Fills a shape in the world, cut off where it passes behind the camera or out of the part being painted. */
export function fill(e: Eye, pts: readonly V3[], color: string, edge = 0) {
  const g = e.g, cam = cut(cut(pts.map(([x, y, z]) => { const dx = x - e.x, dy = y - e.y; return [dx * e.cos - dy * e.sin, dx * e.sin + dy * e.cos, e.z - z]; }), e.from, 1), e.to, -1);
  if (cam.length < 3) return;
  let k = 0;
  g.beginPath();
  cam.forEach((p, i) => { const f = e.F / p[1]; k = Math.max(k, f); if (i) g.lineTo(e.ox + p[0] * f, e.mid + p[2] * f); else g.moveTo(e.ox + p[0] * f, e.mid + p[2] * f); });
  g.closePath(); g.fillStyle = color; g.fill();
  if (edge) { g.strokeStyle = INK; g.lineWidth = Math.min(6, Math.max(0.8, k * edge)); g.lineJoin = 'round'; g.stroke(); }
}

type Look = { sky: [string, string]; far: [string, string]; land: [string, string]; road: [string, string]; kerb: [string, string]; dash: string; post: string; rail: string; glow?: string; night?: boolean };
export const LOOKS: Record<T.Theme, Look> = {
  suburb: { sky: ['#67bde6', '#e6f5e6'], far: ['#8fcb9e', '#68ac74'], land: ['#82bd55', '#7ab44f'], road: ['#77717f', '#716b79'], kerb: ['#e9e0d0', '#d4cab8'], dash: '#fff3dc', post: '#fff6e6', rail: '#fff6e6' },
  harbor: { sky: ['#f09a6a', '#ffe3b0'], far: ['#7e9fae', '#5f8798'], land: ['#c3b08d', '#b9a683'], road: ['#6d6a77', '#676471'], kerb: ['#f5f1e6', '#3f7fa0'], dash: '#ffd34d', post: '#51606e', rail: '#f2c230', glow: '#fff0b8' },
  pass: { sky: ['#8fb8d8', '#f1f3ea'], far: ['#b4c4d6', '#8fa9b4'], land: ['#e6eef0', '#dae5e9'], road: ['#7a7580', '#746f7a'], kerb: ['#d9604d', '#f5f1e6'], dash: '#fff3dc', post: '#6b4a3c', rail: '#8a6248' },
  fair: { sky: ['#1d1a42', '#8a4a86'], far: ['#3a2c5e', '#2d2450'], land: ['#4a6a52', '#44634c'], road: ['#57506b', '#514a64'], kerb: ['#f2c230', '#c9406e'], dash: '#f5d9ff', post: '#2d2450', rail: '#ff8ab5', glow: '#ffd98a', night: true },
};
/** Something standing beside the road. */
type Prop = { x: number; y: number; z: number; h: number; w: number; l: number; kind: string; n: number };
/** Half how wide and long each kind is on the ground. */
const FOOT: Record<string, [w: number, l: number]> = { house: [4.1, 5], cabin: [3.6, 4], shed: [3.9, 4.8], stack: [2, 4], crane: [0.6, 3.6], tent: [3.8, 4], booth: [2.1, 2.5], wheel: [0.5, 6.5], tree: [1.1, 1.1], pine: [1.1, 1.1], rock: [1, 0.9], stump: [0.5, 0.5], drum: [1, 0.7], box: [0.3, 0.45], lamp: [0.3, 0.3], bulbs: [0.3, 0.3] };
/** Across the road: verge, kerb, two lines down the middle for the dashes, and the same again. The road is in halves so that it follows the ground. */
const ACROSS = 8, VERGE = [[0, 1], [6, 7]], KERB = [[1, 2], [5, 6]], ROAD = [[2, 3], [3, 5]], DASH = [[3, 4]];
/** `road` is x, y and z of each place across it, for each step along it. */
export type Land = { t: T.Track; props: Prop[]; Z: Float64Array; road: Float64Array };
export function grow(t: T.Track): Land {
  const props: Prop[] = [], theme = t.def.theme, Z = Float64Array.from({ length: t.n }, (_, i) => t.height(t.X[i], t.Y[i])), road = new Float64Array(t.n * ACROSS * 3);
  for (let i = 0; i < t.n; i++) {
    const c = Math.cos(t.heading[i]), s = Math.sin(t.heading[i]), w = t.wall[i], h = t.half[i];
    [-w, -h - 0.55, -h, -0.13, 0.13, h, h + 0.55, w].forEach((x, k) => { const px = t.X[i] + c * x, py = t.Y[i] - s * x; road.set([px, py, t.height(px, py)], (i * ACROSS + k) * 3); });
  }
  /** Whether none of it is over the fence. */
  const clear = (p: Rect) => { for (let i = 0; i < t.n; i++) if (offBy(p, t.X[i], t.Y[i]) < t.wall[i] + 0.4) return false; return true; };
  const add = (s: number, side: number, out: number, kind: string, r: number, n: number) => {
    const i = Math.floor(t.wrap(s) / t.step) % t.n, q = t.point(s, side * (t.wall[i] + r + out)), [w, l] = FOOT[kind], p = { x: q.x, y: q.y, h: side > 0 ? q.h : q.h + Math.PI, w, l };
    if (clear(p) && props.every(o => behind(p, o, p.x, p.y))) props.push({ ...p, z: t.height(p.x, p.y), kind, n });
  };
  const kinds: Record<T.Theme, [big: string[], r: number, gap: number, small: string[]]> = {
    suburb: [['house'], 6.5, 15, ['tree', 'tree', 'tree', 'box']],
    harbor: [['stack', 'stack', 'shed', 'stack', 'crane'], 5.5, 17, ['drum', 'lamp', 'drum']],
    pass: [['pine', 'pine', 'cabin', 'pine', 'pine'], 4.5, 13, ['pine', 'pine', 'rock', 'stump']],
    fair: [['tent', 'booth', 'tent', 'tent', 'booth', 'wheel', 'tent', 'booth'], 5.5, 17, ['bulbs', 'tree', 'bulbs']],
  };
  const [big, r, gap, small] = kinds[theme];
  for (let s = 8, n = 1; s < t.length - 6; s += gap, n++) for (const side of [-1, 1]) if (hash(n * 2 + side) < 0.86) add(s, side, 2.5 + hash(n + side * 7) * 2, big[Math.floor(hash(n * 3 + side) * big.length)], r, n * 2 + (side > 0 ? 1 : 0));
  for (let s = 5, n = 1; s < t.length; s += 9, n++) for (const side of [-1, 1]) if (hash(n * 5 + side * 2) < 0.75) add(s + hash(n) * 4, side, hash(n * 7 + side) * (n % 3 ? 2 : 22), small[Math.floor(hash(n * 11 + side) * small.length)], 1.1, n * 2 + side);
  // Further off, so the land isn't bare.
  for (let s = 0, n = 1; s < t.length; s += 12, n++) for (const side of [-1, 1]) add(s, side, 24 + hash(n * 13 + side) * 34, theme === 'pass' ? 'pine' : theme === 'harbor' ? 'stack' : theme === 'fair' ? 'tent' : hash(n + side) < 0.4 ? 'house' : 'tree', theme === 'pass' ? 2 : 5, n + 400);
  return { t, props, Z, road };
}

const blends = new Map<string, string>();
/** Some of the way from one color to another. */
function blend(c: string, to: string, u: number) {
  if (u <= 0) return c;
  const key = c + to + u, had = blends.get(key);
  if (had) return had;
  const a = parseInt(c.slice(1), 16), b = parseInt(to.slice(1), 16), v = '#' + [16, 8, 0].map(s => Math.round(((a >> s) & 255) * (1 - u) + ((b >> s) & 255) * u).toString(16).padStart(2, '0')).join('');
  blends.set(key, v);
  return v;
}
/** A color as it looks through some air. */
const mist = (c: string, to: string, d: number) => blend(c, to, Math.min(40, Math.floor(d / 5.5)) * 0.01375);
/** Something on the ground: which way it faces, and half how wide and long it is. */
type Rect = { x: number; y: number; h: number; w: number; l: number };
/** Something standing up. With no size it's a point. `low` is for what others can be on top of. */
export type Item = { x: number; y: number; h?: number; w?: number; l?: number; low?: boolean; draw: () => void };
/** How far a place is from the side of it. */
function offBy(p: Rect, x: number, y: number) {
  const c = Math.cos(p.h), s = Math.sin(p.h), dx = x - p.x, dy = y - p.y;
  return Math.hypot(Math.max(0, Math.abs(dx * c - dy * s) - p.w), Math.max(0, Math.abs(dx * s + dy * c) - p.l));
}
/** Seen from (x, y): 1 if `a` is behind `b`, -1 if it's in front, 0 if they overlap. One of them has a side with the other wholly beyond it. */
function behind(a: Rect, b: Rect, x: number, y: number) {
  for (const [p, q, way] of [[a, b, 1], [b, a, -1]] as const) {
    const c = Math.cos(p.h), s = Math.sin(p.h), turned = q.h - p.h, tc = Math.abs(Math.cos(turned)), ts = Math.abs(Math.sin(turned));
    const right = (q.x - p.x) * c - (q.y - p.y) * s, ahead = (q.x - p.x) * s + (q.y - p.y) * c;
    if (Math.abs(right) >= p.w + q.w * tc + q.l * ts) return ((x - p.x) * c - (y - p.y) * s) * Math.sign(right) > p.w ? way : -way;
    if (Math.abs(ahead) >= p.l + q.w * ts + q.l * tc) return ((x - p.x) * s + (y - p.y) * c) * Math.sign(ahead) > p.l ? way : -way;
  }
  return 0;
}
const FAR = 200, HORIZON = 300, COLS = 40;
/** Where the ground is cut into slices across the view. */
const CUTS = [1.2];
while (CUTS.at(-1)! < HORIZON) CUTS.push(CUTS.at(-1)! + Math.max(2.5, CUTS.at(-1)! * 0.1));
const tones = new Map<string, string>();
/** `shade`, remembered: the same few colors come up thousands of times a second. */
export function tone(c: string, f: number) { const k = c + f; let v = tones.get(k); if (!v) { if (tones.size > 9000) tones.clear(); tones.set(k, v = shade(c, f)); } return v; }
export type Shot = { e: Eye; land: Land; now: number; time: number; still: boolean };

export function paintSky(shot: Shot) {
  const { e, land } = shot, { g, w, h } = e, L = LOOKS[land.t.def.theme], hor = e.mid, yaw = Math.atan2(e.sin, e.cos);
  const q = g.createLinearGradient(0, 0, 0, Math.max(10, hor)); q.addColorStop(0, L.sky[0]); q.addColorStop(1, L.sky[1]);
  g.fillStyle = q; g.fillRect(0, 0, w, h);
  /** Where a compass bearing is across the screen. */
  const across = (a: number) => { const r = turn(a - yaw); return Math.abs(r) > 1.4 ? null : e.ox + Math.tan(r) * e.F; };
  if (L.night) for (let i = 0; i < 90; i++) { const x = across(hash(i) * 6.283), y = hor - (0.08 + hash(i + 9) * 0.6) * h; if (x !== null && y < hor) { g.fillStyle = '#fff3dcaa'; g.fillRect(x, y, 2 + hash(i + 3) * 1.5, 2); } }
  if (L.glow) { const x = across(0.5), r = h * 0.3; if (x !== null) { const y = hor - h * 0.1, s = g.createRadialGradient(x, y, 0, x, y, r); s.addColorStop(0, L.glow + 'cc'); s.addColorStop(1, L.glow + '00'); g.fillStyle = s; g.fillRect(x - r, y - r, r * 2, r * 2); g.fillStyle = L.glow; g.beginPath(); g.arc(x, y - (L.night ? h * 0.12 : 0), h * (L.night ? 0.04 : 0.08), 0, 7); g.fill(); } }
  if (!L.night) { g.fillStyle = L.glow ? '#fff3dc66' : '#ffffffbb'; for (let i = 0; i < 14; i++) { const x = across((i + hash(i) * 0.7) / 14 * 6.283), y = hor - h * (0.12 + hash(i + 40) * 0.2); if (x !== null) for (let j = 0; j < 4; j++) { g.beginPath(); g.ellipse(x + (j - 1.5) * h * 0.04, y - (j % 2 ? h * 0.018 : 0), h * 0.045, h * 0.027, 0, 0, 7); g.fill(); } } }
  L.far.forEach((c, i) => {
    g.fillStyle = c; g.beginPath(); g.moveTo(0, h);
    for (let x = 0; x <= 40; x++) { const a = yaw + Math.atan((w * x / 40 - e.ox) / e.F), k = [5, 9][i]; g.lineTo(w * x / 40, hor - h * (0.06 - i * 0.028) * (1.2 + Math.sin(a * k + i) * 0.55 + Math.sin(a * k * 2 + 2) * 0.28)); }
    g.lineTo(w, h); g.fill();
  });
}

/** Painted on the road between `near` and `far` ahead. It is asked for a slice at a time, so it has to be opaque, and have no outline.
 * `over` comes before each layer on top of the last, and cuts it a touch longer, so that what is under it doesn't show along the cut. */
type Paint = { near: number; far: number; draw: (over: () => void) => void };
/** Far to near, going by what is really in front of what rather than by how far off their middles are. */
function inOrder(e: Eye, items: Item[]) {
  const all = items.map(item => {
    const { x, y, h = 0, w = 0, l = 0 } = item, dx = x - e.x, dy = y - e.y, d = dx * e.sin + dy * e.cos, side = dx * e.cos - dy * e.sin;
    const c = Math.cos(h), s = Math.sin(h), fr = c * e.sin - s * e.cos, fa = s * e.sin + c * e.cos, reach = Math.abs(w * fr) + Math.abs(l * fa), near = d - reach;
    // How far left and right it is on the screen, with a bit to spare for whatever leans out over its base.
    let from = -Infinity, to = Infinity;
    if (near > NEAR) { from = Infinity; to = -Infinity; for (const i of [-1, 1]) for (const j of [-1, 1]) { const q = d + i * w * fr + j * l * fa, u = side + i * w * fa - j * l * fr; from = Math.min(from, (u - 1.2) / q); to = Math.max(to, (u + 1.2) / q); } }
    return { item, r: { x, y, h, w, l }, d, reach, near, from, to, done: false };
  }).sort((a, b) => b.d - a.d);
  const most = all.reduce((m, a) => Math.max(m, a.reach), 0), out: typeof all = [];
  const visit = (a: (typeof all)[number], i: number) => {
    a.done = true;
    for (let k = i + 1; k < all.length && all[k].d + most > a.near; k++) {
      const b = all[k];
      if (b.done || b.d + b.reach <= a.near || b.from >= a.to || b.to <= a.from) continue;
      const way = behind(b.r, a.r, e.x, e.y);
      if (way > 0 || (!way && b.item.low && !a.item.low)) visit(b, i);
    }
    out.push(a);
  };
  all.forEach((a, i) => { if (!a.done) visit(a, i); });
  return out;
}
/**
 * Land, road and roadside. `more` is whatever else is standing on the road.
 * The ground is painted in slices across the view, far to near, each with the road and whatever is painted on it cut to fit, so a slice only ever covers what is behind it.
 * What stands on the ground goes on after the slice its near side is in, and the slices in front then hide what a hill should.
 */
export function paintWorld(shot: Shot, more: Item[]) {
  const { e, land } = shot, { g } = e, { t, Z, road } = land, L = LOOKS[t.def.theme], haze = L.sky[1], paint: Paint[] = [], tall: Item[] = [...more];
  const depth = (x: number, y: number) => (x - e.x) * e.sin + (y - e.y) * e.cos, across = (x: number, y: number) => (x - e.x) * e.cos - (y - e.y) * e.sin, wide = (e.w / 2 + Math.abs(e.ox - e.w / 2)) / e.F;
  const seen = (x: number, y: number, pad: number) => { const d = depth(x, y); return d > -pad && d < FAR && Math.abs(across(x, y)) < Math.max(0, d) * wide + pad ? d : null; };
  fences(); gantry();
  { const near = depth(t.X[0], t.Y[0]); if (Math.abs(near) < FAR) paint.push({ near: near - t.half[0] - 2, far: near + t.half[0] + 2, draw: chequers }); }
  for (const p of land.props) { const d = seen(p.x, p.y, 12); if (d !== null && d + p.w + p.l > NEAR && (d < 110 || !/^(box|drum|bulbs|stump|rock)$/.test(p.kind))) tall.push({ x: p.x, y: p.y, h: p.h, w: p.w, l: p.l, draw: () => prop(shot, p) }); }
  for (const p of t.placed) if (seen(p.wx, p.wy, 40) !== null) feature(shot, p, paint, tall);

  // The road as the camera sees it: right, ahead and down.
  const cam: number[][] = [], slices = CUTS.length - 1, bits: number[][] = Array.from({ length: slices }, () => []);
  for (let i = 0; i < road.length; i += 3) { const dx = road[i] - e.x, dy = road[i + 1] - e.y; cam.push([dx * e.cos - dy * e.sin, dx * e.sin + dy * e.cos, e.z - road[i + 2]]); }
  const slice = (d: number) => { let lo = 0, hi = slices; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (CUTS[m] <= d) lo = m; else hi = m; } return lo; };
  const lap = (k: number) => Math.min(CUTS[k + 1] - CUTS[k], 1.5 * CUTS[k] * CUTS[k] / (e.F * 3)); // about a pixel and a half of ground
  for (let i = 0; i < t.n; i++) {
    const a = i * ACROSS, b = (i + 1) % t.n * ACROSS, c = [cam[a], cam[a + ACROSS - 1], cam[b], cam[b + ACROSS - 1]], near = Math.min(...c.map(p => p[1])), far = Math.max(...c.map(p => p[1]));
    if (far < CUTS[0] || near > CUTS[slices] || c.every(p => p[0] > Math.max(0, p[1]) * wide) || c.every(p => -p[0] > Math.max(0, p[1]) * wide)) continue;
    // One slice extra each way, as each is cut a little long.
    for (let k = Math.max(0, slice(near) - 1), to = Math.min(slices - 1, slice(far) + 1); k <= to; k++) bits[k].push(i);
  }
  /** One color over some of the road, all at once so that no seams show. */
  function lay(list: readonly number[], columns: readonly number[][], color: string, n: number, f: number) {
    g.beginPath();
    for (const i of list) for (const [l, r] of columns) {
      const a = i * ACROSS, b = (i + 1) % t.n * ACROSS, q = cut(cut([cam[a + l], cam[a + r], cam[b + r], cam[b + l]], n, 1), f, -1);
      if (q.length < 3) continue;
      const s = q.map(p => [e.ox + p[0] * e.F / p[1], e.mid + p[2] * e.F / p[1]]);
      // Over the brow of a hill.
      if (s.reduce((v, p, j) => { const o = s[(j + 1) % s.length]; return v + p[0] * o[1] - o[0] * p[1]; }, 0) >= 0) continue;
      s.forEach((p, j) => { if (j) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); });
      g.closePath();
    }
    g.fillStyle = color; g.fill();
  }
  /** The land goes a touch low, so that it never shows along the top of the road. */
  const row = (d: number) => Array.from({ length: COLS + 1 }, (_, i): [number, number] => { const r = (i / COLS * 2 - 1) * wide * d * 1.03, x = e.x + e.sin * d + e.cos * r, y = e.y + e.cos * d - e.sin * r, k = e.F / d; return [e.ox + r * k, e.mid + (e.z - t.height(x, y) + 0.03) * k + 1]; });
  const order = inOrder(e, tall);
  let at = 0, edge = Infinity, far = row(CUTS[slices]);
  for (let k = slices - 1; k >= 0; k--) {
    const n = CUTS[k], f = CUTS[k + 1], near = row(n), c = (s: string) => mist(s, haze, n), list = bits[k], over = lap(k), lo = Math.max(NEAR, n - over), hi = f + over;
    g.beginPath();
    far.forEach(([x, y], i) => { if (i) g.lineTo(x, y); else g.moveTo(x, y); });
    for (let i = COLS; i >= 0; i--) g.lineTo(near[i][0], near[i][1] + 1.5);
    if (!k) { g.lineTo(0, e.h * 1.5); g.lineTo(e.w, e.h * 1.5); }
    g.closePath(); g.fillStyle = c(L.land[0]); g.fill();
    far = near;
    if (list.length) {
      // Stripes run together in the distance, where they are too fine to draw and would only shimmer.
      const u = Math.min(1, Math.max(0, Math.floor((n - 40) / 6) / 12)), pair = ([a, b]: [string, string]) => [c(blend(a, b, u / 2)), c(blend(b, a, u / 2))];
      const [verge0, verge1] = [c(L.land[0]), c(blend(L.land[1], L.land[0], u))], [road0, road1] = pair(L.road), [kerb0, kerb1] = pair(L.kerb), band = list.filter(i => (i >> 1) % 2);
      lay(list, ROAD, road0, lo, f); lay(list, KERB, kerb0, lo, f);
      if (verge1 !== verge0) lay(band, VERGE, verge1, lo, hi);
      if (road1 !== road0) lay(band, ROAD, road1, lo, hi);
      if (kerb1 !== kerb0) lay(list.filter(i => i % 2), KERB, kerb1, lo, hi);
      lay(list.filter(i => (i >> 1) % 3 === 0), DASH, c(L.dash), lo, hi + over / 2);
    }
    e.from = lo;
    for (const p of paint) if (p.near < hi + over && p.far > lo) { e.to = hi + over / 2; p.draw(() => { e.to += over / 2; }); }
    e.from = NEAR; e.to = Infinity;
    // Nothing waits for long, so this is as good as each in its own place.
    for (; at < order.length && Math.min(edge, order[at].near - 0.5) >= n; at++) { edge = Math.min(edge, order[at].near - 0.5); order[at].item.draw(); }
  }
  for (; at < order.length; at++) order[at].item.draw();

  function fences() {
    for (let i = 0; i < t.n; i += 4) {
      const whole = depth(t.X[i], t.Y[i]) > 60, by = whole ? 4 : 1;
      if (seen(t.X[i], t.Y[i], 26) === null) continue;
      for (let j = i; j < Math.min(i + 4, t.n); j += by) for (const k of [0, ACROSS - 1]) {
        const place = (n: number): V3 => { const q = ((n % t.n) * ACROSS + k) * 3; return [road[q], road[q + 1], road[q + 2]]; };
        const p = place(j), q = place(Math.min(j + by, t.n)), x = (p[0] + q[0]) / 2, y = (p[1] + q[1]) / 2, d = depth(x, y);
        if (Math.max(depth(p[0], p[1]), depth(q[0], q[1])) < NEAR) continue;
        tall.push({ x, y, h: Math.atan2(q[0] - p[0], q[1] - p[1]), w: 0.02, l: Math.hypot(q[0] - p[0], q[1] - p[1]) / 2, draw: () => {
          const H = 0.85, c = (s: string) => mist(s, haze, Math.max(0, d)), s = e.at(...p);
          fill(e, [[p[0], p[1], p[2] + H * 0.5], [q[0], q[1], q[2] + H * 0.5], [q[0], q[1], q[2] + H * 0.72], [p[0], p[1], p[2] + H * 0.72]], c(L.rail));
          if (s.d > 1 && s.d < 130 && j % 2 === 0) { g.fillStyle = c(L.post); g.strokeStyle = INK; g.lineWidth = Math.max(0.6, s.k * 0.03); g.beginPath(); g.rect(s.x - s.k * 0.12, s.y - s.k * H, s.k * 0.24, s.k * H); g.fill(); if (s.d < 60) g.stroke(); }
        } });
      }
    }
  }
  function chequers() {
    const h = t.half[0], n = 12;
    for (let r = 0; r < 2; r++) for (let k = 0; k < n; k++) {
      const c = [[k, r], [k + 1, r], [k + 1, r + 1], [k, r + 1]].map(([u, v]): V3 => { const p = t.point(v * 0.9, -h + (u / n) * h * 2); return [p.x, p.y, t.height(p.x, p.y) + 0.03]; });
      fill(e, c, (k + r) % 2 ? '#fff6e6' : INK);
    }
  }
  function gantry() {
    const h = t.wall[0] - 0.4, l = t.point(0, -h), r = t.point(0, h), z = Z[0], d = Math.max(depth(l.x, l.y), depth(r.x, r.y));
    if (d < 1 || d > FAR) return;
    for (const p of [l, r]) if (depth(p.x, p.y) > 0.5) tall.push({ x: p.x, y: p.y, h: p.h, w: 0.2, l: 0.2, draw: () => { const zz = t.height(p.x, p.y); box(e, p.x, p.y, zz, p.h, [0, 0, 0, 0.4, 0.4, z - zz + 5.2], '#6b4a3c'); } });
    tall.push({ x: t.X[0], y: t.Y[0], h: l.h, w: h - 0.2, l: 0.1, draw: () => {
      const up = (p: { x: number; y: number }, u: number): V3 => [p.x, p.y, z + u];
      fill(e, [up(l, 4.4), up(r, 4.4), up(r, 6.1), up(l, 6.1)], '#c9406e', 0.06);
      const m = e.at(t.X[0], t.Y[0], z + 5.2); if (m.k > 4 && m.d > 1.2) label(g, 'HAND-ME-DOWNS', m.x, m.y, m.k * 1.0, { color: '#fff6e6' });
    } });
  }
}
// ---- solid shapes ----
/** Right, forward and up of the middle of its base; then how wide, long and tall; then how far each end of the top leans in. */
export type Box = readonly [a: number, b: number, u: number, w: number, l: number, t: number, lean?: number, leanL?: number];
const FACES: [number[], number][] = [[[0, 1, 5, 4], -0.14], [[2, 3, 7, 6], -0.14], [[1, 2, 6, 5], -0.28], [[3, 0, 4, 7], -0.28], [[4, 5, 6, 7], 0.2]];
/** A box in a thing's own frame, with only the sides that face the camera. Given the ground, one that starts below it stops there: more would be painted over whatever is in front. */
export function box(e: Eye, x: number, y: number, z: number, yaw: number, [a, b, u, w, l, t, lean = 0, leanL = lean]: Box, color: string, edge = 0.03, ground?: T.Track) {
  const c = Math.cos(yaw), s = Math.sin(yaw), v: V3[] = [];
  for (const top of [0, 1]) for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const r = a + (i * w) / 2 * (top ? 1 - lean : 1), f = b + (j * l) / 2 * (top ? 1 - leanL : 1);
    const px = x + r * c + f * s, py = y - r * s + f * c;
    v.push([px, py, top ? z + u + t : ground && u < 0 ? ground.height(px, py) - 0.1 : z + u]);
  }
  for (const [ids, f] of FACES) {
    const [p, q, r] = [v[ids[0]], v[ids[1]], v[ids[2]]], ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], wx = r[0] - p[0], wy = r[1] - p[1], wz = r[2] - p[2];
    if ((uy * wz - uz * wy) * (e.x - p[0]) + (uz * wx - ux * wz) * (e.y - p[1]) + (ux * wy - uy * wx) * (e.z - p[2]) > 0) fill(e, ids.map(i => v[i]), tone(color, f), edge);
  }
}
const ball = (e: Eye, x: number, y: number, z: number, r: number, c: string, edge = 0.03, flat = 1) => {
  const p = e.at(x, y, z);
  if (p.d < NEAR) return;
  e.g.beginPath(); e.g.ellipse(p.x, p.y, p.k * r, p.k * r * flat, 0, 0, 7); e.g.fillStyle = c; e.g.fill();
  if (edge) { e.g.strokeStyle = INK; e.g.lineWidth = Math.max(0.8, p.k * edge); e.g.stroke(); }
};
function prop(shot: Shot, p: Prop) {
  const { e, land } = shot, { g } = e, L = LOOKS[land.t.def.theme], haze = L.sky[1], s = e.at(p.x, p.y, p.z), n = p.n, v = hash(n), c = (x: string) => mist(x, haze, s.d), edge = s.d > 70 ? 0 : 0.035;
  const b = (...q: Box) => (color: string) => box(e, p.x, p.y, p.z, p.h, q, c(color), edge, land.t);
  /** Whether the camera is further along it than that, so that what is in a row can go far to near. */
  const past = (e.x - p.x) * Math.sin(p.h) + (e.y - p.y) * Math.cos(p.h) > 0, row = (...q: number[]) => (past ? q : q.reverse());
  const of = <A>(a: A[]) => a[Math.floor(hash(n * 3.7 + 1) * a.length)];
  if (p.kind === 'house') {
    const wall = of(['#f3c9a0', '#a9d3d9', '#f2e2a2', '#e3a6a0', '#c9b5de']), tall = v < 0.4 ? 5.6 : 3.8;
    b(0, 0, -2, 7, 9, tall + 2)(wall);
    // The road is always to the left.
    for (const q of [-2.6, 2.6]) for (let z = 1.3; z < tall - 1; z += 2.4) panel(e, p, -3.52, q, z, 1.6, 1.2, hash(n + q + z) < 0.3 ? '#ffe39a' : '#dff4f7');
    panel(e, p, -3.52, 0, 0, 1.2, 2.2, of(['#6b4a3c', '#3f7f9f', '#9c3848']));
    for (const z of [1.4]) for (const q of [-1.6, 1.6]) gable(e, p, q, z, '#dff4f7');
    b(0, 0, tall, 8.2, 10, 2.4, 0.98, 0.1)(of(['#a4523f', '#8d4b54', '#6d5f7a', '#b5653c']));
  } else if (p.kind === 'tree') tree(e, p, of(['#3e8a4b', '#4f9a4a', '#357a52']), 3.6 + v * 2.2, L.night ? '#2d2038' : '#70492f');
  else if (p.kind === 'box') { b(0, 0, 0, 0.18, 0.18, 1.1)('#6b4a3c'); b(0, 0, 1.1, 0.5, 0.8, 0.45)(of(['#c9406e', '#3f7f9f', '#e0a53a'])); }
  else if (p.kind === 'pine') {
    const h = 4.5 + v * 3.5; b(0, 0, 0, 0.5, 0.5, h * 0.25)('#6b4a3c');
    for (let i = 0; i < 3; i++) { const z = p.z + h * (0.16 + i * 0.24), w = h * (0.27 - i * 0.06), a = e.at(p.x, p.y, z); if (a.d < 1) break; g.beginPath(); g.moveTo(a.x - a.k * w, a.y); g.lineTo(a.x, a.y - a.k * h * 0.42); g.lineTo(a.x + a.k * w, a.y); g.closePath(); g.fillStyle = c(i === 2 ? '#e6eef0' : of(['#3f7a6b', '#356c62', '#4b8573'])); g.fill(); g.strokeStyle = INK; g.lineWidth = Math.max(0.6, a.k * 0.04); if (s.d < 120) g.stroke(); if (i < 2) { g.beginPath(); g.moveTo(a.x - a.k * w * 0.5, a.y - a.k * h * 0.21); g.lineTo(a.x, a.y - a.k * h * 0.42); g.lineTo(a.x + a.k * w * 0.1, a.y - a.k * h * 0.2); g.fillStyle = c('#e6eef0'); g.fill(); } }
  } else if (p.kind === 'rock') { b(0, 0, -0.3, 2, 1.7, 1.5 + v, 0.35)('#8f98a3'); b(0, 0, 1.1 + v, 1.4, 1.2, 0.25, 0.3)('#f2f6f6'); }
  else if (p.kind === 'stump') b(0, 0, 0, 0.9, 0.9, 0.7, 0.1)('#8a6248');
  else if (p.kind === 'cabin') { b(0, 0, -2, 6, 7, 5)('#8a5a40'); panel(e, p, -3.02, 0, 0, 1.2, 2, '#4a3038'); for (const q of [-2.2, 2.2]) panel(e, p, -3.02, q, 1.1, 1.2, 1, '#ffe39a'); b(0, 0, 3, 7.2, 8, 2.8, 0.95, 0.1)('#f2f6f6'); }
  else if (p.kind === 'stack') { const k = 1 + Math.floor(v * 3); for (let i = 0; i < k; i++) { const col = of(['#c9604a', '#3f7fa0', '#e0a53a', '#5f9466', '#8a6a9a'].map((_, j, a) => a[(j + i) % a.length])); b((hash(n + i) - 0.5) * 0.6, 0, i * 2.4 - (i ? 0 : 0.8), 3.4, 8, i ? 2.4 : 3.2)(col); for (let q = -3; q <= 3; q++) panel(e, p, -1.72 + (hash(n + i) - 0.5) * 0.6, q * 1.1, i * 2.4 + 0.25, 0.14, 1.9, shade(col, -0.35)); } }
  else if (p.kind === 'shed') { b(0, 0, -2, 7, 9, 5.4)('#b5a58a'); panel(e, p, -3.52, 0, 0, 4, 2.8, '#6a5f5a'); b(0, 0, 3.4, 7.8, 9.6, 1, 0.2)('#7f8f98'); }
  else if (p.kind === 'crane') { for (const q of row(-3, 3)) b(0, q, -2, 0.7, 0.7, 13)('#d9604d'); b(0, 0, 10.5, 1, 8, 1)('#d9604d'); b(-4, 0, 11.3, 14, 0.8, 0.8)('#e8745f'); b(-8, 0, 7.5, 0.12, 0.12, 4)('#33202a'); b(-8, 0, 6, 2.2, 2.2, 1.6)('#3f7fa0'); }
  else if (p.kind === 'drum') { const two = [[-0.6, 0], [0.5, 0.3]]; for (const [q, r] of (e.x - p.x) * Math.cos(p.h) - (e.y - p.y) * Math.sin(p.h) > 0 ? two : two.reverse()) b(q, r, 0, 0.8, 0.8, 1.1)(of(['#c9604a', '#3f7fa0', '#e0a53a'])); }
  else if (p.kind === 'lamp') { b(0, 0, 0, 0.2, 0.2, 5)('#4c4653'); b(-0.6, 0, 4.9, 1.6, 0.35, 0.2)('#4c4653'); ball(e, p.x - Math.cos(p.h) * 1.1, p.y + Math.sin(p.h) * 1.1, p.z + 4.8, 0.28, '#fff0b8'); }
  else if (p.kind === 'tent') { const col = of(['#e2402b', '#3fa7e0', '#b06be0', '#f08a24']); for (const i of row(-2, -1, 0, 1, 2)) b(0, i * 1.4, -1, 6, 1.4, 4)(i % 2 ? '#fff3dc' : col); b(0, 0, 3, 7.6, 8, 3.2, 0.96)(col); ball(e, p.x, p.y, p.z + 6.6, 0.3, '#ffd34d'); }
  else if (p.kind === 'booth') { const col = of(['#c9406e', '#3f9a8f', '#e0a53a']); b(0, 0, -1, 3, 5, 2.1)(col); b(0, 0, 1.1, 2.6, 4.8, 1.3)('#2d2038'); for (const i of row(-2, -1, 0, 1, 2)) b(-0.3, i, 2.4, 4, 1, 0.7, 0.4, 0)(i % 2 ? '#fff3dc' : col); for (let i = -2; i <= 2; i++) ball(e, p.x - Math.cos(p.h) * 1.4 + Math.sin(p.h) * i, p.y + Math.sin(p.h) * 1.4 + Math.cos(p.h) * i, p.z + 1.9, 0.22, ['#ffd34d', '#ff8ab5', '#8ed04b'][(i + 2) % 3]); }
  else if (p.kind === 'bulbs') { b(0, 0, 0, 0.16, 0.16, 3.4)('#2d2038'); for (let i = 0; i < 3; i++) ball(e, p.x, p.y, p.z + 3.5 - i * 0.6, 0.24, Math.floor(shot.now * 3 + i + n) % 3 || shot.still ? ['#ffd34d', '#ff8ab5', '#7fe0ff'][i] : '#fff', 0.02); }
  else if (p.kind === 'wheel') {
    const z = p.z + 8, spin = shot.still ? 0 : shot.now * 0.25, R = 6.5;
    for (const q of row(-2.5, 2.5)) b(0, q * 0.4, 0, 0.5, 0.5, 8)('#4a3a66');
    const at = (a: number, r: number): V3 => [p.x + Math.sin(p.h) * Math.cos(a) * r, p.y + Math.cos(p.h) * Math.cos(a) * r, z + Math.sin(a) * r];
    const line = (A: V3, B: V3, w: number, col: string) => { const i = e.at(...A), j = e.at(...B); if (i.d < 1 || j.d < 1) return; g.strokeStyle = col; g.lineWidth = Math.max(1, i.k * w); g.beginPath(); g.moveTo(i.x, i.y); g.lineTo(j.x, j.y); g.stroke(); };
    for (let i = 0; i < 10; i++) { const a = spin + i * 0.6283; line(at(a, 0), at(a, R), 0.12, '#c9b5de'); line(at(a, R), at(a + 0.6283, R), 0.28, '#ff8ab5'); }
    for (let i = 0; i < 10; i++) { const q = at(spin + i * 0.6283, R); ball(e, q[0], q[1], q[2] - 0.7, 0.75, ['#e2402b', '#3fa7e0', '#f2c230', '#8ed04b', '#b06be0'][i % 5]); }
  }
}
/** A flat rectangle on the side of something. `b` is along it, and it faces left. */
function panel(e: Eye, p: Prop, a: number, b: number, u: number, w: number, h: number, c: string) {
  const C = Math.cos(p.h), S = Math.sin(p.h);
  if ((e.x - (p.x + a * C)) * -C + (e.y - (p.y - a * S)) * S <= 0 || e.at(p.x, p.y, 0).d > 120) return;
  fill(e, [[b - w / 2, u], [b + w / 2, u], [b + w / 2, u + h], [b - w / 2, u + h]].map(([q, z]): V3 => [p.x + a * C + q * S, p.y - a * S + q * C, p.z + z]), c, 0.03);
}
function gable(e: Eye, p: Prop, a: number, u: number, c: string) {
  const C = Math.cos(p.h), S = Math.sin(p.h);
  for (const f of [-4.52, 4.52]) {
    const x = p.x + f * S, y = p.y + f * C, k = Math.sign(f);
    if (((e.x - x) * S + (e.y - y) * C) * k <= 0 || e.at(p.x, p.y, 0).d > 120) continue;
    fill(e, [[-0.7, 0], [0.7, 0], [0.7, 1.3], [-0.7, 1.3]].map(([q, z]): V3 => [x + (a + q) * C, y - (a + q) * S, p.z + u + z]), c, 0.03);
  }
}
function tree(e: Eye, p: Prop, leaf: string, h: number, trunk: string) {
  const s = e.at(p.x, p.y, p.z), { g } = e, k = s.k;
  if (s.d < 1.5) return;
  g.fillStyle = trunk; g.strokeStyle = INK; g.lineWidth = Math.max(0.7, k * 0.04);
  g.beginPath(); g.rect(s.x - k * h * 0.05, s.y - k * h * 0.5, k * h * 0.1, k * h * 0.5); g.fill(); g.stroke();
  const y = s.y - k * h * 0.66;
  g.fillStyle = leaf; g.beginPath(); g.ellipse(s.x, y, k * h * 0.34, k * h * 0.38, 0, 0, 7); g.fill(); g.stroke();
  g.fillStyle = shade(leaf, 0.18); g.beginPath(); g.ellipse(s.x - k * h * 0.09, y - k * h * 0.12, k * h * 0.17, k * h * 0.14, 0, 0, 7); g.fill();
}
/** Everything on the road that does something. */
function feature(shot: Shot, p: T.Placed, paint: Paint[], tall: Item[]) {
  const { e, land, now, time, still } = shot, { t } = land, f = p.f;
  const at = (ds: number, x: number, u = 0.04): V3 => { const q = t.point(p.s + ds, p.x + x); return [q.x, q.y, t.height(q.x, q.y) + u]; };
  const depth = (v: V3) => (v[0] - e.x) * e.sin + (v[1] - e.y) * e.cos, quad = (s0: number, s1: number, x0: number, x1: number, c: string) => fill(e, [at(s0, x0), at(s0, x1), at(s1, x1), at(s1, x0)], c);
  /** The same in short lengths, so that it lies on the ground. */
  const strip = (s0: number, s1: number, x0: number, x1: number, c: string) => { const n = Math.ceil((s1 - s0) / 2); for (let i = 0; i < n; i++) quad(s0 + (s1 - s0) * i / n, s0 + (s1 - s0) * (i + 1) / n + (i < n - 1 ? 0.1 : 0), x0, x1, c); };
  const spot = (reach: number, draw: Paint['draw'], ds = 0) => { const d = depth(at(ds, 0)); paint.push({ near: d - reach, far: d + reach, draw }); };
  if (f.k === 'pad') spot(T.PAD.l + T.PAD.w, over => {
    strip(-T.PAD.l - 0.04, T.PAD.l + 0.04, -T.PAD.w - 0.04, T.PAD.w + 0.04, INK); over();
    strip(-T.PAD.l, T.PAD.l, -T.PAD.w, T.PAD.w, '#f08a24'); over();
    strip(-T.PAD.l + 0.25, T.PAD.l - 0.25, -T.PAD.w + 0.2, T.PAD.w - 0.2, '#ffd34d');
    over();
    const go = still ? 0 : (now * 4) % 1.8;
    for (let s = -T.PAD.l + 0.3 + go; s < T.PAD.l - 1.3; s += 1.8) fill(e, [at(s, -1.2, 0.05), at(s + 0.9, 0, 0.05), at(s, 1.2, 0.05), at(s + 0.55, 1.2, 0.05), at(s + 1.4, 0, 0.05), at(s + 0.55, -1.2, 0.05)], '#e2402b');
  });
  else if (f.k === 'slick') spot(f.r * 1.2, over => {
    const ring = (r: number, ox = 0) => Array.from({ length: 18 }, (_, i) => { const a = i / 18 * 6.283, k = r * (1 + 0.1 * Math.sin(a * 3 + p.s)); return at(Math.sin(a) * k, Math.cos(a) * k + ox); });
    const theme = t.def.theme, c = theme === 'pass' ? ['#8ccbe8', '#c4ecfb', '#ffffff'] : theme === 'fair' ? ['#b23a72', '#e26aa0', '#ffb0d2'] : theme === 'harbor' ? ['#2a2733', '#3c3848', '#8a7fb0'] : ['#4f8fc0', '#7fbce0', '#d8f0fa'];
    fill(e, ring(f.r + 0.03), INK); over(); fill(e, ring(f.r), c[0]); over(); fill(e, ring(f.r * 0.8), c[1]); over(); fill(e, ring(f.r * 0.22, -f.r * 0.3), c[2]);
  });
  else if (f.k === 'mend') for (let s = 0; s < f.len - 0.01; s += 2) { const a = s, b = Math.min(f.len, s + 2); spot(2 + T.MEND, over => {
    const a0 = Math.max(0, a - 0.1); quad(a, b + 0.1, -T.MEND, T.MEND, '#2f8a5a'); over(); quad(a0, b + 0.1, -T.MEND, -T.MEND + 0.25, '#fff6e6'); quad(a0, b + 0.1, T.MEND - 0.25, T.MEND, '#fff6e6');
    if (Math.floor(a / 2) % 3 === 1) { quad(a + 0.2, b - 0.2, -0.22, 0.22, '#c9ffdb'); quad(a + 0.75, b - 0.75, -0.75, 0.75, '#c9ffdb'); }
  }, a + 1); }
  if (f.k === 'mend') for (const s of [0, f.len]) { const v = at(s, T.MEND + 0.6, 0), d = depth(v); if (d > 9) tall.push({ x: v[0], y: v[1], draw: () => { const h = t.point(p.s + s).h; box(e, v[0], v[1], v[2], h, [0, 0, 0, 0.15, 0.15, 2.4], '#6b4a3c'); const m = e.at(v[0], v[1], v[2] + 2.7); e.g.fillStyle = '#2f8a5a'; e.g.strokeStyle = '#fff6e6'; e.g.lineWidth = Math.max(1, m.k * 0.07); e.g.beginPath(); e.g.roundRect(m.x - m.k * 0.85, m.y - m.k * 0.4, m.k * 1.7, m.k * 0.8, m.k * 0.15); e.g.fill(); e.g.stroke(); if (m.k > 10) label(e.g, 'REPAIRS', m.x, m.y, m.k * 0.4, { color: '#fff6e6', edge: null }); } }); }
  else if (f.k === 'ramp') { const L = T.RAMP / 2, w = f.w / 2; if (depth(at(0, 0)) > -3) tall.push({ x: p.wx, y: p.wy, h: p.h, w, l: L, low: true, draw: () => {
    const top = 0.85, n = 6, dx = e.x - p.wx, dy = e.y - p.wy, ahead = dx * Math.sin(p.h) + dy * Math.cos(p.h), right = dx * Math.cos(p.h) - dy * Math.sin(p.h);
    // Whichever sides face us, over the slope if it faces away.
    const sides = () => { for (const s of [-1, 1]) if (right * s > w) fill(e, [at(-L, s * w, 0), at(L, s * w, 0), at(L, s * w, top)], '#8d4b2c', 0.03); if (ahead > L) fill(e, [at(L, -w, 0), at(L, w, 0), at(L, w, top), at(L, -w, top)], '#8d4b2c', 0.03); };
    const eye = e.z - t.height(p.wx, p.wy);
    if (eye > (ahead + L) / (L * 2) * top) {
      for (let k = 0; k < n; k++) { const i = ahead > 0 ? k : n - 1 - k, s0 = -L + i / n * L * 2, s1 = -L + (i + 1) / n * L * 2; fill(e, [at(s0, -w, i / n * top), at(s0, w, i / n * top), at(s1, w, (i + 1) / n * top), at(s1, -w, (i + 1) / n * top)], i % 2 ? '#f0a04b' : '#e8913a', 0.02); }
      for (const s of [-0.6, 0.6]) fill(e, [at(-L + 1, s - 0.5, top * 0.25), at(-L + 2.6, s, top * 0.6), at(-L + 1, s + 0.5, top * 0.25), at(-L + 1.5, s, top * 0.36)], '#fff3dc');
    }
    sides();
  } }); }
  else if (f.k === 'block') { if (depth([p.wx, p.wy, 0]) > 1) tall.push({ x: p.wx, y: p.wy, h: p.h, w: f.r, l: f.r, draw: () => solid(shot, p, p.wx, p.wy, t.height(p.wx, p.wy), p.h, f.r) }); }
  else if (f.k === 'mover') {
    const q = t.point(p.s, T.moverX(p, time)), { road, sky } = LOOKS[t.def.theme], dark = blend(road[0], INK, 0.2), path = f.reach + f.r;
    spot(path + 0.5, () => { for (let i = 0; i < 4; i++) quad(-0.5, 0.5, path * (i / 2 - 1), path * ((i + 1) / 2 - 1) + (i < 3 ? 0.1 : 0), mist(dark, sky[1], e.from)); });
    if (depth([q.x, q.y, 0]) > 1) tall.push({ x: q.x, y: q.y, h: p.h, w: f.r, l: f.r, draw: () => solid(shot, p, q.x, q.y, t.height(q.x, q.y), p.h + (Math.cos(time / f.period * Math.PI * 2) > 0 ? 1 : -1) * Math.PI / 2, f.r) });
  }
}
function solid(shot: Shot, p: T.Placed, x: number, y: number, z: number, h: number, r: number) {
  const { e, land, now } = shot, theme = land.t.def.theme, b = (...q: Box) => (c: string) => box(e, x, y, z, h, q, c), moving = p.f.k === 'mover';
  shadow(e, land.t, x, y, h, r * 2, r * 2);
  if (theme === 'suburb') {
    if (moving) { b(0, 0, 0.15, 1.5, 1.9, 0.5, 0.1)('#c9406e'); b(0, 0.2, 0.65, 0.8, 0.8, 0.5)('#33202a'); for (const i of [-1, 1]) b(i * 0.5, -1.3, 0.5, 0.1, 1, 0.5)('#8a98a5'); ball(e, x, y, z + 1.4 + Math.sin(now * 30) * 0.03, 0.14, '#8a98a5'); }
    else { b(0, 0, 0.1, r * 1.5, r * 1.5, 1.5, -0.1)(p.s % 2 < 1 ? '#4f8a5f' : '#3f6f9f'); b(0, 0, 1.6, r * 1.8, r * 1.8, 0.2, 0.15)('#33202a'); }
  } else if (theme === 'harbor') {
    if (moving) { b(0, -0.2, 0.2, 1.5, 1.8, 0.9)('#f2c230'); b(0, -0.2, 1.1, 1.2, 1.2, 1, 0.1)('#33202a'); b(0, 0.8, 0.2, 1.3, 0.15, 2.2)('#51606e'); b(0, 1.5, 0.35, 1.4, 1.1, 0.9)('#b9743f'); }
    else { const two = [[-0.55, '#c9604a'], [0.55, '#e0a53a']] as const; for (const [a, c] of (e.x - x) * Math.cos(h) - (e.y - y) * Math.sin(h) > 0 ? two : two.toReversed()) b(a, 0, 0, 1, 1, 1.3)(c); b(0, 0, 1.3, 1, 1, 1.3)('#3f7fa0'); }
  } else if (theme === 'pass') {
    if (moving) { ball(e, x, y, z + r, r * 1.1, '#f5fafa', 0.04); const s = e.at(x, y, z + r); e.g.strokeStyle = '#b9ccd6'; e.g.lineWidth = s.k * 0.08; e.g.beginPath(); e.g.arc(s.x, s.y, s.k * r * 0.65, now * 4, now * 4 + 2); e.g.stroke(); }
    else { b(0, 0, -0.2, r * 2, r * 1.8, 1.6, 0.35)('#8f98a3'); b(0, 0, 1.2, r * 1.5, r * 1.3, 0.3, 0.25)('#f2f6f6'); }
  } else if (moving) { // a runaway dodgem
    b(0, 0, 0.1, 2, 2, 0.5, 0.05)('#33202a'); b(0, 0, 0.4, 1.7, 1.8, 0.6, 0.2)('#b06be0'); b(0, -0.2, 0.9, 0.9, 0.3, 0.6)('#ffd34d'); b(0, -0.8, 0.5, 0.06, 0.06, 2.6)('#c9b5de'); ball(e, x, y, z + 3.1, 0.12, '#fff59a');
  } else { for (let i = 0; i < 3; i++) b(0, 0, i * 0.55, r * 1.8, r * 1.8, 0.55)(i % 2 ? '#fff3dc' : '#c9406e'); }
}
/** Lies on whatever slope is under it. */
export function shadow(e: Eye, t: T.Track | null, x: number, y: number, h: number, w: number, l: number, z = 0) {
  const s = Math.sin(h), c = Math.cos(h), n = 12, pts = Array.from({ length: n }, (_, i): V3 => { const a = i / n * 6.283 + 0.26, k = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) * 0.5, q = Math.cos(a) * w * Math.min(0.56, k), r = Math.sin(a) * l * Math.min(0.56, k), px = x + q * c + r * s, py = y - q * s + r * c; return [px, py, (t ? t.height(px, py) : z) + 0.05]; });
  fill(e, pts, '#1b101a55');
}
