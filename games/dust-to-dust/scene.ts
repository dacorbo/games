// Paints the paper theater: cut-paper hills behind, four lanes of ground one in front of the other, and puppets on sticks.
import * as C from './course.ts';
import { CLEAN, turned, type Car } from './physics.ts';
import { COLORS } from '../../shared/protocol.ts';
import { hash, shade } from '../../shared/client/draw.ts';

export const INK = '#33202a', CREAM = '#fff3dc', GOLD = '#ffd34d', WOOD = '#b9743f';
type Look = { sky: [string, string, string]; sun: string; far: string[]; lanes: string[]; road: string; edge: string; leaf: string[]; tree: 'round' | 'willow' | 'bare' | 'pine'; back: 'church' | 'reeds' | 'roofs' | 'crane' };
export const LOOKS: Record<C.Theme, Look> = {
  autumn: { sky: ['#433256', '#b5586a', '#f2a468'], sun: '#ffe9bd', far: ['#8a4f76', '#70406a', '#553a55'], lanes: ['#a8763f', '#98642f', '#83502c', '#6a3d2a'], road: '#c9a476', edge: '#e0bd8c', leaf: ['#d9792f', '#c94f33', '#e0a63a'], tree: 'round', back: 'church' },
  marsh: { sky: ['#2b2a4c', '#5d4a78', '#c97f86'], sun: '#f6e3ea', far: ['#5d4d7c', '#4a4069', '#383557'], lanes: ['#6f7a56', '#5c6b4e', '#4b5a46', '#394838'], road: '#a39a78', edge: '#c3b98f', leaf: ['#7f8f55', '#67794d', '#93965a'], tree: 'willow', back: 'reeds' },
  town: { sky: ['#4a2a4e', '#c0504f', '#ffb35c'], sun: '#fff0c2', far: ['#8c4660', '#703a59', '#56304f'], lanes: ['#9b6a6c', '#875760', '#714656', '#58374a'], road: '#c8a090', edge: '#e2bfa6', leaf: ['#b5473c', '#d07a35', '#8f3a4a'], tree: 'bare', back: 'roofs' },
  quarry: { sky: ['#3a2c50', '#a04a52', '#ef8f4c'], sun: '#ffd9a0', far: ['#8d4a50', '#74404d', '#593647'], lanes: ['#b87848', '#a3643d', '#885035', '#6b3e30'], road: '#d6ac7c', edge: '#edc896', leaf: ['#7d7a3c', '#8f6b35', '#5f6a3c'], tree: 'pine', back: 'crane' },
};

/** The stage as it is being looked at. `k` is how many pixels a metre is, and `gap` how far down the screen each lane is. */
export type Stage = { g: CanvasRenderingContext2D; w: number; h: number; c: C.Course; x: number; z: number; k: number; gap: number; now: number; still: boolean };
export function stage(g: CanvasRenderingContext2D, w: number, h: number, c: C.Course, x: number, z: number, now: number, still: boolean, zoom = 1): Stage {
  const k = Math.max(Math.min(w / 47, h / 25.5), h / 46) * zoom;
  return { g, w, h, c, x, z, k, gap: k * 2.2, now, still };
}
export const sx = (s: Stage, x: number) => s.w * 0.31 + (x - s.x) * s.k;
export const sy = (s: Stage, z: number, lane: number) => s.h * 0.525 - (z - s.z) * s.k + lane * s.gap;

// ---- paper ----
let grain: HTMLCanvasElement | null = null;
/** Flecks and fibres, laid over everything that is meant to be paper. */
function paper() {
  if (grain) return grain;
  grain = document.createElement('canvas'); grain.width = grain.height = 320;
  const g = grain.getContext('2d')!;
  for (let i = 0; i < 5200; i++) { g.fillStyle = i % 2 ? `rgba(255,240,215,${hash(i) * 0.1})` : `rgba(30,12,20,${hash(i) * 0.12})`; g.fillRect(hash(i + 0.3) * 320, hash(i + 0.6) * 320, 1 + hash(i + 0.1) * 2.4, 1 + hash(i + 0.2) * 1.4); }
  g.lineWidth = 0.8;
  for (let i = 0; i < 150; i++) {
    const x = hash(i + 0.15) * 320, y = hash(i + 0.35) * 320, a = hash(i + 0.55) * 7, l = 5 + hash(i + 0.75) * 14;
    g.strokeStyle = i % 2 ? '#fff0d522' : '#2a0f1a22';
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l, y + Math.sin(a) * l, x + Math.cos(a + 0.7) * l * 1.6, y + Math.sin(a + 0.7) * l * 1.6); g.stroke();
  }
  return grain;
}
/** Fills the current path with colored paper. `ox` and `oy` move its grain, so it travels with whatever it is part of. */
function sheet(s: Stage, color: string | CanvasGradient, ox = 0, oy = 0) {
  const { g } = s;
  g.fillStyle = color; g.fill();
  g.save(); g.translate(ox % 320, oy % 320);
  g.fillStyle = g.createPattern(paper(), 'repeat')!; g.fill(); g.restore();
}
type Pt = readonly [number, number];
const trace = (g: CanvasRenderingContext2D, pts: readonly Pt[], close = true) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (close) g.closePath(); };
/** A piece of cut card in metres, with its shadow on whatever is behind it. */
function cut(g: CanvasRenderingContext2D, color: string, pts: readonly Pt[], edge = 0.035) {
  trace(g, pts); g.fillStyle = color; g.fill();
  if (edge) { g.lineJoin = 'round'; g.lineWidth = edge; g.strokeStyle = INK; g.stroke(); }
}
const round = (g: CanvasRenderingContext2D, color: string, x: number, y: number, r: number, edge = 0.035) => { g.beginPath(); g.arc(x, y, Math.max(0, r), 0, 7); g.fillStyle = color; g.fill(); if (edge) { g.lineWidth = edge; g.strokeStyle = INK; g.stroke(); } };
/** A split pin, the kind that holds jointed puppets together. */
const pin = (g: CanvasRenderingContext2D, x: number, y: number, r = 0.075) => { round(g, '#d9a441', x, y, r, 0.025); round(g, '#ffe9ad', x - r * 0.25, y - r * 0.3, r * 0.35, 0); };

// ---- what is behind the lanes ----
// None of it changes shape, so it is cut out once for each screen size and then only slid along.
type Flats = { key: string; sky: HTMLCanvasElement; sun: HTMLCanvasElement; clouds: HTMLCanvasElement[]; ridges: HTMLCanvasElement[] };
let cache: Flats[] = [];
function flat(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.ceil(w)); cv.height = Math.max(1, Math.ceil(h));
  draw(cv.getContext('2d')!);
  return cv;
}
const SPAN = 1600; // how many pixels, at full size, before a ridge repeats
function flats(s: Stage): Flats {
  const { w, h } = s, dens = s.g.getTransform().a, W = Math.round(w * dens), H = Math.round(h * dens), key = `${s.c.def.theme},${W},${H}`, found = cache.find(f => f.key === key);
  if (found) return found;
  const L = LOOKS[s.c.def.theme], u = Math.min(W / 1200, H / 675), k = u * 26, put = (g: CanvasRenderingContext2D): Stage => ({ ...s, g });
  const sky = flat(W, H, g => { const q = g.createLinearGradient(0, 0, 0, H * 0.72); q.addColorStop(0, L.sky[0]); q.addColorStop(0.62, L.sky[1]); q.addColorStop(1, L.sky[2]); g.rect(0, 0, W, H); sheet(put(g), q); });
  const sun = flat(380 * u, 380 * u, g => { const m = 190 * u, q = g.createRadialGradient(m, m, 0, m, m, m); q.addColorStop(0, L.sun + '99'); q.addColorStop(1, L.sun + '00'); g.fillStyle = q; g.fillRect(0, 0, 2 * m, 2 * m); g.beginPath(); g.arc(m + 3 * u, m + 5 * u, 54 * u, 0, 7); g.fillStyle = '#2a0f1a33'; g.fill(); g.beginPath(); g.arc(m, m, 54 * u, 0, 7); sheet(put(g), L.sun); });
  const clouds = [0, 1, 2].map(i => flat(150 * u, 100 * u, g => {
    const r = 34 * u, shape = (dx: number, dy: number) => { g.beginPath(); for (const [x, y, q] of [[-1.1, 0.1, 0.55], [-0.35, -0.2 - i * 0.1, 0.75], [0.5, -0.05, 0.7 - i * 0.06], [1.2, 0.15, 0.5]]) { g.moveTo(75 * u + dx + (x + q) * r, 54 * u + dy + y * r); g.arc(75 * u + dx + x * r, 54 * u + dy + y * r, q * r, 0, 7); } };
    shape(3 * u, 5 * u); g.fillStyle = '#2a0f1a2b'; g.fill(); shape(0, 0); sheet(put(g), shade(L.sky[1], 0.2 + i * 0.1));
  }));
  const ridges = L.far.map((color, r) => flat(SPAN * u, H * 0.8, g => {
    // Whole numbers of waves, so the two ends meet.
    const span = g.canvas.width, top = H * 0.26, amp = H * (0.085 - r * 0.012), wave = (px: number) => { const q = px / span * Math.PI * 2; return top - amp * (Math.sin(q * (2 + r) + r * 2) * 0.7 + Math.sin(q * (5 + r * 2) + r) * 0.3); };
    const line = (up: number): Pt[] => [[-9, H], ...Array.from({ length: 120 }, (_, i): Pt => { const px = -9 + (span + 18) * i / 119; return [px, wave(px) - up + (i % 119 ? (hash(i + r) - 0.5) * 1.5 : 0)]; }), [span + 9, H]];
    trace(g, line(k * 0.28)); g.fillStyle = '#2a0f1a38'; g.fill();
    const n = Math.round(SPAN / 26 / [4.4, 5.6, 4.2][r]), d = span / n;
    for (let i = 0; i < n; i++) { const v = hash(i * 3 + r * 17), px = (i + 0.2 + v * 0.5) * d; if (hash(i * 7 + r) < [0.7, 0.7, 0.82][r]) for (const o of [-span, 0, span]) if (px + o > -k * 4 && px + o < span + k * 4) decor(put(g), L, px + o, wave(px) + k * 0.15, k * [0.55, 0.8, 1.05][r], shade(color, r === 2 ? 0.05 : -0.08), v, r); }
    trace(g, line(0)); sheet(put(g), color); trace(g, line(0), false); g.lineWidth = Math.max(1.5, k * 0.07); g.strokeStyle = shade(color, 0.2); g.stroke();
  }));
  const made = { key, sky, sun, clouds, ridges };
  cache = [...cache.slice(-3), made];
  return made;
}
function backdrop(s: Stage) {
  const { g, w, h } = s, f = flats(s), k = w / f.sky.width, u = Math.min(w / 1200, h / 675), put = (cv: HTMLCanvasElement, x: number, y: number) => g.drawImage(cv, x, y, cv.width * k, cv.height * k);
  put(f.sky, 0, 0);
  // The sun, or moon, and clouds hang on strings.
  const sunX = w * 0.23 - s.x * u * 0.05, sunY = h * 0.25, swing = s.still ? 0 : Math.sin(s.now * 0.7) * 4 * u;
  string(s, sunX + swing * 0.4, 0, sunX + swing, sunY - 52 * u); put(f.sun, sunX + swing - 190 * u, sunY - 190 * u);
  for (let i = 0; i < 6; i++) {
    const span = w + 340 * u, x = (((i * 260 + hash(i) * 120) * u - s.x * u * (1.2 + hash(i + 4))) % span + span) % span - 170 * u, y = h * (0.13 + hash(i + 8) * 0.16), sway = s.still ? 0 : Math.sin(s.now * 0.6 + i) * 3 * u;
    for (const d of [-22, 26]) string(s, x + d * u, 0, x + d * u + sway, y - 8 * u);
    put(f.clouds[i % 3], x + sway - 75 * u, y - 54 * u);
  }
  f.ridges.forEach((cv, r) => {
    const move = [0.1, 0.22, 0.4][r], span = cv.width * k, y = h * (0.14 + r * 0.06) + Math.max(-h * 0.1, Math.min(h * 0.14, (s.z - 6) * s.k * move * 0.4));
    for (let x = -(((s.x * s.k * move) % span) + span) % span; x < w; x += span) put(cv, x, y);
  });
}
function string(s: Stage, x1: number, y1: number, x2: number, y2: number) {
  const { g } = s;
  g.strokeStyle = '#fff3dc55'; g.lineWidth = Math.max(1, s.k * 0.035); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
}
/** One thing on a far ridge, as a flat silhouette. `n` metres are about `k` pixels. */
function decor(s: Stage, L: Look, x: number, y: number, k: number, color: string, v: number, r: number) {
  const { g } = s;
  g.save(); g.translate(x, y); g.scale(k, -k); g.fillStyle = color;
  const fill = (...pts: Pt[]) => { trace(g, pts); g.fill(); }, big = v > 0.86;
  if (L.back === 'church' && big && r < 2) { fill([-1.6, -1], [-1.6, 1.8], [-0.9, 2.6], [-0.2, 1.8], [-0.2, 3.4], [0.5, 5.6], [1.2, 3.4], [1.2, -1]); fill([0.43, 5.5], [0.43, 6.5], [0.57, 6.5], [0.57, 5.5]); fill([0.2, 6], [0.2, 6.15], [0.8, 6.15], [0.8, 6]); window(g, 0.5, 2.6); }
  else if (L.back === 'roofs' && v > 0.3 && r < 2) { const w = 0.9 + v, h = 1.2 + hash(v * 99) * 2; fill([-w, -1], [-w, h], [-w - 0.25, h], [0, h + 1.3 + v], [w + 0.25, h], [w, h], [w, -1]); if (v > 0.55) fill([0.4, h], [0.4, h + 1.8], [0.8, h + 1.8], [0.8, h]); window(g, -0.3, h - 0.5); if (v > 0.6) window(g, 0.4, h - 0.5); }
  else if (L.back === 'crane' && big && r < 2) { fill([-0.2, -1], [-0.1, 5], [0.1, 5], [0.2, -1]); fill([-1.4, 4.6], [-1.4, 4.9], [3.2, 5.4], [3.2, 5.2]); fill([2.8, 5.3], [2.8, 3], [2.86, 3], [2.86, 5.3]); fill([2.5, 3], [3.2, 3], [3, 2.4], [2.6, 2.4]); }
  else if (L.back === 'reeds' && v < 0.5) for (let i = 0; i < 5; i++) { const t = (i - 2) * 0.22; fill([t - 0.04, -1], [t * 1.4, 1.2 + hash(i + v) * 0.9], [t + 0.05, -1]); g.beginPath(); g.ellipse(t * 1.4, 1.3 + hash(i + v) * 0.9, 0.08, 0.28, 0, 0, 7); g.fill(); }
  else if (v < 0.42 && r > 0) { const t = 0.55 + v; g.beginPath(); g.roundRect(-0.42, -0.6, 0.84, 0.6 + t, [0, 0, 0.42, 0.42]); g.fill(); }
  else foliage(g, L.tree, 2.2 + v * 1.6, color, [color], v);
  g.restore();
}
const window = (g: CanvasRenderingContext2D, x: number, y: number) => { const c = g.fillStyle; g.fillStyle = '#ffd98acc'; g.beginPath(); g.roundRect(x - 0.14, y - 0.25, 0.28, 0.5, [0, 0, 0.14, 0.14]); g.fill(); g.fillStyle = c; };
/** A tree standing at 0,0, with up as up. */
function foliage(g: CanvasRenderingContext2D, kind: Look['tree'], h: number, trunk: string, leaf: string[], v: number) {
  const part = (c: string, ...pts: Pt[]) => { trace(g, pts); g.fillStyle = c; g.fill(); };
  part(trunk, [-0.13, -0.6], [-0.09, h * 0.8], [0.09, h * 0.8], [0.16, -0.6]);
  const c = leaf[Math.floor(v * 97) % leaf.length];
  if (kind === 'round') {
    g.beginPath(); g.ellipse(0, h * 0.82, h * 0.36, h * 0.42, 0, 0, 7); g.fillStyle = c; g.fill();
    if (leaf.length > 1) { g.beginPath(); g.ellipse(-h * 0.1, h * 0.94, h * 0.19, h * 0.17, 0, 0, 7); g.fillStyle = shade(c, 0.18); g.fill(); for (let i = 0; i < 4; i++) { g.save(); g.translate((hash(v + i) - 0.4) * h * 0.4, h * (0.6 + hash(v + i + 5) * 0.35)); g.rotate(0.7 + i); g.fillStyle = shade(c, -0.2); g.fillRect(-h * 0.06, -0.02, h * 0.12, 0.05); g.restore(); } }
  } else if (kind === 'willow') {
    g.beginPath(); g.ellipse(0, h * 0.85, h * 0.4, h * 0.2, 0, 0, 7); g.fillStyle = c; g.fill();
    for (let i = -5; i <= 5; i++) { const x = i * h * 0.076, top = h * (0.97 - i * i * 0.006), low = h * (0.2 + hash(v + i) * 0.32); g.beginPath(); g.moveTo(x - h * 0.045, top - h * 0.12); g.lineTo(x - h * 0.03, low + h * 0.1); g.quadraticCurveTo(x, low - h * 0.05, x + h * 0.03, low + h * 0.1); g.lineTo(x + h * 0.045, top - h * 0.12); g.fillStyle = i % 2 ? c : leaf.length > 1 ? shade(c, -0.15) : c; g.fill(); }
  } else if (kind === 'pine') for (const [w, y] of [[0.34, 0.25], [0.27, 0.5], [0.19, 0.75]]) part(leaf.length > 1 ? shade(c, y * 0.2 - 0.1) : c, [-w * h, y * h], [0, (y + 0.45) * h], [w * h, y * h]);
  else {
    for (let i = 0; i < 6; i++) { const d = i % 2 ? 1 : -1, y = h * (0.35 + i * 0.09), l = h * (0.42 - i * 0.045); part(trunk, [0, y - 0.05], [d * l, y + l * 0.7], [d * l * 0.96, y + l * 0.78], [0, y + 0.07]); }
    if (leaf.length > 1) for (let i = 0; i < 9; i++) round(g, leaf[i % 3], (hash(v + i) - 0.5) * h * 0.75, h * (0.55 + hash(v + i * 2) * 0.5), 0.09 + hash(i) * 0.06, 0);
  }
}

// ---- the lanes ----
const WORDS = ['RIP', 'OOPS', 'BRB', 'TOLD YOU', 'ZZZ', 'ASK BOB', 'AFK', 'AT LAST', 'NEXT!', 'SHH'];
/** Draws the whole stage. `things` in a lane are drawn after its ground and before the ground of the lane in front. */
export function paint(s: Stage, things: { lane: number; x: number; draw: () => void }[]) {
  const { g } = s;
  g.save();
  backdrop(s);
  const sorted = [...things].sort((a, b) => a.lane - b.lane || a.x - b.x);
  let n = 0;
  for (let lane = 0; lane < C.LANES; lane++) {
    if (!lane) behind(s);
    ground(s, lane);
    for (; n < sorted.length && (sorted[n].lane < lane + 0.99 || lane === C.LANES - 1); n++) sorted[n].draw();
  }
  front(s);
  g.restore();
}
/** In metres from a spot on a lane, with up as up, tipped to lie along the ground. */
function on(s: Stage, x: number, lane: number, draw: (g: CanvasRenderingContext2D) => void, tip = false, z = C.height(s.c, x, lane)) {
  const px = sx(s, x), { g } = s;
  if (px < -s.k * 9 || px > s.w + s.k * 9) return;
  g.save(); g.translate(px, sy(s, z, lane)); g.scale(s.k, -s.k);
  if (tip) g.rotate(C.slope(s.c, x, lane));
  draw(g); g.restore();
}
/** What stands along the back edge of the stage: the start, the finish, trees, fences and headstones. */
function behind(s: Stage) {
  const { c } = s, L = LOOKS[c.def.theme], x0 = Math.floor((s.x - 22) / 3.4), x1 = Math.ceil((s.x + s.w / s.k) / 3.4);
  const base = (x: number) => C.height(c, x, 0);
  for (let i = x0; i <= x1; i++) {
    const v = hash(i * 1.7 + 3), x = i * 3.4 + v * 1.6;
    if (x > 2 && x < 26 || x > c.length + 4 || c.ramps.some(r => r.lane === 0 && x > r.x - 3 && x < r.x + 12)) continue;
    on(s, x, 0, g => {
      g.translate(0, 0.25);
      if (v < 0.3) { g.save(); g.translate(0.12, -0.1); g.globalAlpha = 0.22; foliage(g, L.tree, 4.5 + v * 8, '#2a0f1a', ['#2a0f1a'], v); g.restore(); foliage(g, L.tree, 4.5 + v * 8, '#4a3238', L.leaf, v); }
      else if (v < 0.75) stone(g, v, WORDS[Math.floor(v * 1000) % WORDS.length]);
      else if (v < 0.86) lamp(g);
    });
  }
  for (let x = Math.floor((s.x - 20) / 1.6) * 1.6; x < s.x + s.w / s.k; x += 1.6) {
    if (x < 27 || x > c.length || hash(Math.floor(x / 26)) < 0.4) continue;
    on(s, x, 0, g => { const d = base(x + 1.6) - base(x); g.fillStyle = '#33282f'; g.fillRect(-0.06, 0, 0.12, 1.35); cut(g, '#33282f', [[-0.12, 1.35], [0, 1.65], [0.12, 1.35]], 0); for (const z of [0.45, 1.05]) cut(g, '#33282f', [[0, z], [1.6, z + d], [1.6, z + d + 0.08], [0, z + 0.08]], 0); });
  }
  on(s, 14, 0, g => house(g, s.now, s.still));
  on(s, c.length + 34, 0, g => chapel(g));
  on(s, c.length, 0, g => { g.fillStyle = '#4a3238'; g.fillRect(-0.2, 0, 0.4, 5.4); cut(g, GOLD, [[-0.34, 5.4], [0, 6.1], [0.34, 5.4]]); });
}
function stone(g: CanvasRenderingContext2D, v: number, text: string) {
  const t = 1 + hash(v * 31) * 0.5, w = 0.55;
  g.rotate((v - 0.5) * 0.25);
  g.beginPath(); g.roundRect(-w + 0.1, -0.5, w * 2, t + 0.45, [0, 0, w, w]); g.fillStyle = '#2a0f1a33'; g.fill();
  g.beginPath(); g.roundRect(-w, -0.4, w * 2, t + 0.4, [0, 0, w, w]); g.fillStyle = shade('#b3a0a8', -0.15 + v * 0.25); g.fill(); g.lineWidth = 0.04; g.strokeStyle = INK; g.stroke();
  letters(g, text, 0, t * 0.58, text.length > 5 ? 0.2 : 0.3, '#4d3a4a');
}
function lamp(g: CanvasRenderingContext2D) {
  const glow = g.createRadialGradient(0, 2.9, 0, 0, 2.9, 1.6); glow.addColorStop(0, '#ffd98a77'); glow.addColorStop(1, '#ffd98a00');
  g.fillStyle = '#33282f'; g.fillRect(-0.07, -0.3, 0.14, 2.9); g.fillStyle = glow; g.fillRect(-1.6, 1.3, 3.2, 3.2);
  cut(g, '#ffe3a1', [[-0.2, 2.6], [-0.3, 3.2], [0.3, 3.2], [0.2, 2.6]]); cut(g, '#33282f', [[-0.4, 3.2], [0, 3.6], [0.4, 3.2]], 0);
}
const letters = (g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string, font = '"Bricolage Grotesque",sans-serif') => { g.save(); g.translate(x, y); g.scale(size / 20, -size / 20); g.font = `700 20px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(text, 0, 0); g.restore(); };
function house(g: CanvasRenderingContext2D, now: number, still: boolean) {
  cut(g, '#2a0f1a44', [[-7.3, -1], [-7.3, 4], [0.3, 8.6], [8.1, 4], [8.1, -1]], 0);
  cut(g, '#6d4a66', [[-7, -1], [-7, 4.2], [7, 4.2], [7, -1]]);
  cut(g, '#43304a', [[-8, 4.2], [-5, 7], [5, 7], [8, 4.2]]); cut(g, '#43304a', [[-2.6, 6], [0, 9], [2.6, 6]]);
  for (const x of [-5.2, -2.9, 2.9, 5.2]) { g.beginPath(); g.roundRect(x - 0.6, 1.5, 1.2, 1.8, [0, 0, 0.6, 0.6]); g.fillStyle = '#ffd98a'; g.fill(); g.lineWidth = 0.06; g.strokeStyle = INK; g.stroke(); g.fillStyle = INK; g.fillRect(x - 0.03, 1.5, 0.06, 1.8); g.fillRect(x - 0.6, 2.3, 1.2, 0.06); }
  cut(g, '#2f2436', [[-1.2, -1], [-1.2, 3], [1.2, 3], [1.2, -1]]); pin(g, 0.8, 1.2, 0.1);
  g.save(); g.translate(0, 5.4); g.rotate(still ? 0 : Math.sin(now * 1.3) * 0.02); cut(g, CREAM, [[-4, -0.6], [-4, 0.6], [4, 0.6], [4, -0.6]], 0.07); letters(g, 'FUNERAL HOME', 0, 0, 0.85, INK, '"Bagel Fat One"'); g.restore();
}
function chapel(g: CanvasRenderingContext2D) {
  cut(g, '#6d4a66', [[-6, -1], [-6, 4], [0, 7.4], [6, 4], [6, -1]]); cut(g, '#54395a', [[3, -1], [3, 8.5], [4.9, 12.5], [6.8, 8.5], [6.8, -1]]);
  g.fillStyle = GOLD; g.fillRect(4.8, 12.4, 0.2, 1.6); g.fillRect(4.4, 13.2, 1, 0.2);
  round(g, '#ffd98a', 4.9, 7.4, 0.8, 0.07); round(g, '#ffd98a', 0, 4.4, 0.9, 0.07);
  cut(g, '#2f2436', [[-1, -1], [-1, 2.2], [0, 3.1], [1, 2.2], [1, -1]]);
}
/** One lane's ground: a sheet of paper cut along the hills, with the road along its top edge. */
function ground(s: Stage, lane: number) {
  const { g, c, w, h, k } = s, L = LOOKS[c.def.theme], x0 = s.x - w * 0.31 / k - 1, x1 = x0 + w / k + 2, step = 0.5, pts: Pt[] = [];
  for (let x = Math.floor(x0 / step) * step; x <= x1; x += step) {
    pts.push([sx(s, x), sy(s, C.height(c, x, lane), lane)]);
    for (const r of c.ramps) if (r.lane === lane && x <= r.x + r.len && x + step > r.x + r.len) { const e = r.x + r.len - 0.01; pts.push([sx(s, e - 0.25), sy(s, C.height(c, e - 0.25, lane), lane)], [sx(s, e), sy(s, C.height(c, e + 0.3, lane), lane)]); }
  }
  // Only as deep as the lane in front leaves in view.
  const foot: Pt[] = lane === C.LANES - 1 ? [[pts.at(-1)![0], h + 40], [pts[0][0], h + 40]] : Array.from({ length: 40 }, (_, i): Pt => { const x = x1 - (x1 - x0) * i / 39; return [sx(s, x), Math.max(sy(s, C.height(c, x, lane + 1), lane + 1), sy(s, C.height(c, x, lane), lane)) + k * 2.5]; });
  const body = (up: number) => trace(g, [...pts.map(([x, y]): Pt => [x, y - up]), ...foot]);
  body(k * 0.34); g.fillStyle = '#2a0f1a2e'; g.fill();
  body(0); sheet(s, L.lanes[lane], -s.x * k, lane * 70);
  g.save(); body(0); g.clip();
  arches(s, lane, L);
  // The road itself, then the cut edge of the paper catching the light.
  g.lineJoin = 'round'; g.lineCap = 'butt';
  trace(g, pts, false); g.strokeStyle = shade(L.lanes[lane], -0.3); g.lineWidth = k * 1.02; g.stroke();
  trace(g, pts, false); g.strokeStyle = L.road; g.lineWidth = k * 0.8; g.stroke();
  for (let i = Math.floor(x0 / 1.3); i < x1 / 1.3; i++) { // pebbles and tufts, to see the ground go by
    const x = i * 1.3 + hash(i + lane * 31), v = hash(i * 3 + lane), y = sy(s, C.height(c, x, lane), lane) + k * (0.12 + v * 0.2);
    g.fillStyle = v < 0.5 ? shade(L.road, -0.22) : shade(L.road, 0.2); g.beginPath(); g.ellipse(sx(s, x), y, k * (0.06 + v * 0.1), k * 0.045, 0, 0, 7); g.fill();
    if (v > 0.3) { g.fillStyle = shade(L.lanes[lane], v > 0.65 ? 0.13 : -0.14); const ty = y + k * (0.45 + hash(i + 9) * 0.9), tx = sx(s, x); trace(g, [[tx - k * 0.22, ty + k * 0.12], [tx - k * 0.12, ty - k * 0.16], [tx, ty + k * 0.08], [tx + k * 0.14, ty - k * 0.2], [tx + k * 0.22, ty + k * 0.12]]); g.fill(); }
    if (v > 0.86) { g.fillStyle = L.leaf[i % 3 < 0 ? 0 : i % 3]; g.save(); g.translate(sx(s, x + 0.5), y + k * 0.1); g.rotate(v * 40); g.beginPath(); g.ellipse(0, 0, k * 0.13, k * 0.07, 0, 0, 7); g.fill(); g.restore(); }
  }
  trace(g, pts, false); g.strokeStyle = L.edge; g.lineWidth = k * 0.17; g.stroke();
  g.restore();
  for (const r of c.ramps) if (r.lane === lane && r.x < x1 && r.x + r.len > x0) ramp(s, r);
  for (const f of c.features) if (f.lane === lane && f.x < x1 + 2 && f.x + f.len > x0 - 2) feature(s, f);
  markers(s, lane, x0, x1);
}
/** Stonework on the face of a lane where the one in front drops away from it. */
function arches(s: Stage, lane: number, L: Look) {
  const { g, c, k, h } = s;
  for (const r of c.def.routes) {
    if (lane !== Math.min(...r.lanes) - 1) continue;
    const a = r.line[0][0] + 6, b = r.line.at(-1)![0] - 6;
    if (sx(s, b) < 0 || sx(s, a) > s.w) continue;
    g.fillStyle = shade(L.lanes[lane], -0.16); trace(g, [...Array.from({ length: 30 }, (_, i): Pt => { const x = a + (b - a) * i / 29; return [sx(s, x), sy(s, C.height(c, x, lane), lane) + k * 0.4]; }), [sx(s, b), h + 40], [sx(s, a), h + 40]]); g.fill();
    for (let x = a + 4; x < b - 2; x += 6.5) {
      const y = sy(s, C.height(c, x, lane), lane) + k * 1.5, px = sx(s, x);
      g.fillStyle = shade(L.lanes[lane], -0.55); g.beginPath(); g.moveTo(px - k * 2, h + 40); g.lineTo(px - k * 2, y + k * 2); g.arc(px, y + k * 2, k * 2, Math.PI, 0); g.lineTo(px + k * 2, h + 40); g.fill();
      g.strokeStyle = shade(L.lanes[lane], 0.16); g.lineWidth = k * 0.16; g.stroke();
    }
  }
}
function ramp(s: Stage, r: C.Ramp) {
  const { g, c, k } = s, top: Pt[] = [], under: Pt[] = [];
  for (let i = 0; i <= 12; i++) { const x = r.x + r.len * Math.min(0.999, i / 12), z = C.height(c, x, r.lane); top.push([sx(s, x), sy(s, z, r.lane)]); under.unshift([sx(s, x), sy(s, z - r.h * (i / 12) ** 2, r.lane) + k * 0.2]); }
  // The last sample can land on the drop.
  top[12] = [top[12][0], 2 * top[11][1] - top[10][1]];
  trace(g, [...top.map(([x, y]): Pt => [x + k * 0.1, y - k * 0.16]), ...under]); g.fillStyle = '#2a0f1a33'; g.fill();
  trace(g, [...top, ...under]); sheet(s, '#c98a4b', -s.x * k); g.lineJoin = 'round'; g.lineWidth = k * 0.06; g.strokeStyle = INK; g.stroke();
  for (let i = 3; i < 12; i += 2) { g.beginPath(); g.moveTo(...(top[i] as [number, number])); g.lineTo(...(under[12 - i] as [number, number])); g.strokeStyle = '#8d5a2e'; g.lineWidth = k * 0.08; g.stroke(); }
  trace(g, top, false); g.strokeStyle = CREAM; g.lineWidth = k * 0.2; g.stroke();
  // Chevrons, so a ramp can be told from a hill a long way off.
  for (const u of [0.45, 0.68]) { const i = u * 12, j = Math.floor(i), [x, y] = [top[j][0], top[j][1] + k * 0.34]; g.strokeStyle = '#e2402b'; g.lineWidth = k * 0.14; g.lineCap = 'round'; g.beginPath(); g.moveTo(x - k * 0.2, y - k * 0.16 + k * 0.1); g.lineTo(x + k * 0.2, y); g.lineTo(x - k * 0.2, y + k * 0.22); g.stroke(); }
}
function feature(s: Stage, f: C.Feature) {
  const { g, c, k } = s, at = (x: number, up = 0): Pt => [sx(s, x), sy(s, C.height(c, x, f.lane) + up, f.lane)], line = (a: number, b: number, up: (u: number) => number, n = 14): Pt[] => Array.from({ length: n + 1 }, (_, i) => at(a + (b - a) * i / n, up(i / n)));
  if (f.kind === 'mud') {
    trace(g, [...line(f.x, f.x + f.len, u => 0.06 + 0.14 * Math.min(1, u * 8, (1 - u) * 8) + Math.sin(u * 40) * 0.03), ...line(f.x + f.len, f.x, u => -0.5 - Math.abs(Math.sin(u * 13)) * 0.35)]);
    sheet(s, '#4a2d22', -s.x * k); g.strokeStyle = '#6d4632'; g.lineWidth = k * 0.07; g.stroke();
    for (let i = 0; i < f.len / 1.5; i++) { const [x, y] = at(f.x + 0.8 + i * 1.5, 0.02), b = s.still ? 0.5 : (s.now * 0.7 + hash(i)) % 1; g.strokeStyle = '#8f6449'; g.lineWidth = k * 0.05; g.beginPath(); g.ellipse(x, y, k * 0.22 * b, k * 0.1 * b, 0, 0, 7); g.stroke(); }
  } else if (f.kind === 'petals') {
    trace(g, [...line(f.x, f.x + f.len, () => 0.1), ...line(f.x + f.len, f.x, () => -0.42)]); g.fillStyle = '#ff8ab5'; g.fill(); g.strokeStyle = '#fff3dc'; g.lineWidth = k * 0.06; g.stroke();
    for (let i = 0; i < f.len * 4; i++) { const [x, y] = at(f.x + hash(i) * f.len, 0.12 - hash(i + 3) * 0.5); g.fillStyle = ['#ffd0e0', '#fff3dc', '#e2557f'][i % 3]; g.save(); g.translate(x, y); g.rotate(i); g.beginPath(); g.ellipse(0, 0, k * 0.13, k * 0.08, 0, 0, 7); g.fill(); g.restore(); }
    for (let i = 0; i < 3; i++) { const [x, y] = at(f.x + 1 + i * (f.len - 2) / 2, -0.16), p = s.still ? 0 : Math.sin(s.now * 9 - i) * k * 0.1; g.strokeStyle = INK; g.lineCap = g.lineJoin = 'round'; for (const [c2, lw] of [[INK, 0.3], [GOLD, 0.17]] as const) { g.strokeStyle = c2; g.lineWidth = k * lw; g.beginPath(); g.moveTo(x - k * 0.22 + p, y - k * 0.24); g.lineTo(x + k * 0.16 + p, y); g.lineTo(x - k * 0.22 + p, y + k * 0.24); g.stroke(); } }
  } else if (f.kind === 'log') on(s, f.x + f.len / 2, f.lane, g => { round(g, '#2a0f1a44', 0.12, 0.2, 0.55, 0); round(g, '#7a4c33', 0, 0.22, 0.52, 0.06); round(g, '#c98f5e', 0, 0.22, 0.36, 0.04); round(g, '#c98f5e', 0, 0.22, 0.2, 0.04); round(g, '#7a4c33', 0, 0.22, 0.05, 0); cut(g, '#7a4c33', [[0.3, 0.55], [0.55, 0.95], [0.68, 0.85], [0.48, 0.42]], 0.04); round(g, '#d9792f', 0.68, 1, 0.14, 0.03); }, true);
  else {
    trace(g, [at(f.x - 0.2, 0.06), at(f.x + f.len + 0.2, 0.06), at(f.x + f.len, -1.1), at(f.x, -1.1)]); g.fillStyle = '#150b12'; g.fill(); g.strokeStyle = INK; g.lineWidth = k * 0.1; g.stroke();
    on(s, f.x + f.len + 0.9, f.lane, g => { cut(g, '#6b4630', [[-0.7, -0.1], [-0.3, 0.6], [0.2, 0.75], [0.8, -0.1]], 0.04); g.rotate(-0.35); g.fillStyle = '#d8b07a'; g.fillRect(0.1, 0.4, 0.09, 1.3); cut(g, '#9aa0a8', [[-0.05, 0.1], [-0.05, 0.55], [0.35, 0.55], [0.35, 0.1]], 0.03); });
    on(s, f.x - 0.5, f.lane, g => { g.beginPath(); g.roundRect(-0.32, -0.1, 0.64, 1.15, [0, 0, 0.32, 0.32]); g.fillStyle = '#cfc2c6'; g.fill(); g.lineWidth = 0.04; g.strokeStyle = INK; g.stroke(); letters(g, '!', 0, 0.55, 0.6, '#b3263a'); });
  }
}
/** Ribbons at the start and the line at the end. */
function markers(s: Stage, lane: number, x0: number, x1: number) {
  const { c, g, k } = s;
  for (const [x, colors] of [[C.START + 3, ['#fff3dc', '#8f3a4a']], [c.length, ['#fff3dc', INK]]] as const) if (x > x0 - 2 && x < x1 + 2) for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { const px = sx(s, x + i * 0.4), y = sy(s, C.height(c, x, lane), lane) + j * k * 0.26; g.fillStyle = colors[(i + j) % 2]; g.fillRect(px, y, k * 0.41, k * 0.27); }
  if (lane === C.LANES - 1) on(s, c.length, lane, g2 => {
    const back = s.gap * lane / k + 0; // the banner runs from the post at the back to the one at the front
    g2.fillStyle = '#4a3238'; g2.fillRect(-0.24, 0, 0.48, 6.2); cut(g2, GOLD, [[-0.4, 6.2], [0, 7], [0.4, 6.2]]);
    cut(g2, CREAM, [[0, 4.2], [0, 6], [-0.0 - 0.25, 5.2 + back], [-0.25, 3.6 + back]], 0.06);
    g2.save(); g2.translate(0.1, 5.1); cut(g2, CREAM, [[0.2, -0.5], [0.2, 0.5], [4.6, 0.5], [5, 0], [4.6, -0.5]], 0.06); letters(g2, 'GRAVESIDE', 2.5, 0, 0.72, INK, '"Bagel Fat One"'); g2.restore();
  });
}
/** Things between the audience and the front lane. */
function front(s: Stage) {
  const { g, w, h, k } = s, ox = s.x * k * 1.5, L = LOOKS[s.c.def.theme], dark = shade(L.lanes[3], -0.45);
  const y = (px: number) => h - k * (1.5 + Math.sin((px + ox) / k * 0.35) * 0.5 + Math.sin((px + ox) / k * 0.9) * 0.2);
  const step = k * 7;
  for (let i = Math.floor((ox - step) / step); i * step - ox < w + step; i++) {
    const v = hash(i * 5 + 1), px = i * step - ox + v * step * 0.6;
    g.save(); g.translate(px, y(px) + k * 0.2); g.scale(k, -k); g.fillStyle = dark;
    if (v < 0.35) { g.beginPath(); g.roundRect(-0.7, -1, 1.4, 1.9 + v, [0, 0, 0.7, 0.7]); g.fill(); }
    else if (v < 0.75) for (let j = 0; j < 6; j++) { const t = (j - 2.5) * 0.25; trace(g, [[t - 0.1, -0.5], [t * 2.2, 0.7 + hash(i + j) * 0.8], [t + 0.12, -0.5]]); g.fill(); }
    g.restore();
  }
  trace(g, [[-20, h + 20], ...Array.from({ length: 40 }, (_, i): Pt => { const px = -20 + (w + 40) * i / 39; return [px, y(px)]; }), [w + 20, h + 20]]);
  sheet(s, dark, -ox); g.lineWidth = k * 0.1; g.strokeStyle = shade(L.lanes[3], -0.2); g.stroke();
}
/** The theater around it all: a scalloped valance, curtains and footlights. */
function frameOf(g: CanvasRenderingContext2D, w: number, h: number, u: number) {
  const v = g.createRadialGradient(w / 2, h * 0.5, h * 0.35, w / 2, h * 0.5, Math.max(w, h) * 0.72);
  v.addColorStop(0, '#1b0a1400'); v.addColorStop(1, '#1b0a14a8'); g.fillStyle = v; g.fillRect(0, 0, w, h);
  const n = Math.max(5, Math.round(w / (92 * u))), sw = w / n;
  const scallops = (dy: number) => { g.beginPath(); g.moveTo(0, 0); for (let i = 0; i < n; i++) { g.lineTo(i * sw, 10 * u + dy); g.quadraticCurveTo((i + 0.5) * sw, 44 * u + dy, (i + 1) * sw, 10 * u + dy); } g.lineTo(w, 0); g.closePath(); };
  scallops(7 * u); g.fillStyle = '#1b0a1466'; g.fill(); scallops(0); g.fillStyle = '#7d2336'; g.fill(); g.strokeStyle = '#d9a441'; g.lineWidth = 3 * u; g.stroke();
  for (let i = 0; i < n; i++) { g.strokeStyle = '#561526'; g.lineWidth = 2 * u; for (const f of [0.28, 0.5, 0.72]) { g.beginPath(); g.moveTo((i + f) * sw, 0); g.lineTo((i + f) * sw, 20 * u); g.stroke(); } }
  for (const side of [0, 1]) {
    g.save(); if (side) { g.translate(w, 0); g.scale(-1, 1); }
    const sway = 0, edge = (dx: number) => { g.beginPath(); g.moveTo(0, 0); g.lineTo(34 * u + dx, 0); g.bezierCurveTo(40 * u + dx, h * 0.3, 10 * u + dx + sway, h * 0.45, 12 * u + dx, h * 0.62); g.bezierCurveTo(16 * u + dx, h * 0.8, 24 * u + dx + sway, h * 0.9, 26 * u + dx, h); g.lineTo(0, h); g.closePath(); };
    edge(6 * u); g.fillStyle = '#1b0a1466'; g.fill(); edge(0); g.fillStyle = '#8f2b40'; g.fill(); g.strokeStyle = '#561526'; g.lineWidth = 2 * u; g.stroke();
    for (const f of [8, 19]) { g.beginPath(); g.moveTo(f * u, 0); g.bezierCurveTo(f * 1.2 * u, h * 0.3, f * 0.4 * u, h * 0.45, f * 0.4 * u, h * 0.62); g.bezierCurveTo(f * 0.5 * u, h * 0.8, f * 0.8 * u, h * 0.9, f * 0.8 * u, h); g.stroke(); }
    g.fillStyle = '#d9a441'; g.fillRect(0, h * 0.61, 14 * u, 7 * u);
    g.restore();
  }
}

let frame: { key: string; cv: HTMLCanvasElement } | null = null;
export function proscenium(g: CanvasRenderingContext2D, w: number, h: number, u: number) {
  const key = `${w},${h},${u}`;
  if (frame?.key !== key) frame = { key, cv: flat(w, h, q => frameOf(q, w, h, u)) };
  g.drawImage(frame.cv, 0, 0);
}

// ---- puppets ----
export type Pose = { color: number; a: number; roll: number; b: number | null; slip: number; cargo: number; boost: number; air: boolean; ghost: boolean; mine: boolean; safe: boolean; load: number; bob: number; sticks?: boolean };
export const bodyOf = (color: number) => shade(COLORS[color], -0.62);
/** A hearse, cut away so the coffin in the back is always in view. */
export function hearse(s: Stage, x: number, z: number, lane: number, p: Pose) {
  const { g, c, k, h } = s, px = sx(s, x), py = sy(s, z, lane), color = COLORS[p.color], body = bodyOf(p.color);
  if (px < -k * 6 || px > s.w + k * 6) return;
  const gz = C.height(c, x, lane), gy = sy(s, gz, lane), up = Math.max(0, z - gz);
  // Its shadow stays on the road, which is how you can tell the lane it is above.
  g.save(); g.translate(px, gy); g.rotate(-C.slope(c, x, lane, 1.5)); g.fillStyle = `rgba(27,10,20,${0.42 - Math.min(0.22, up * 0.05)})`; g.beginPath(); g.ellipse(0, k * 0.08, k * Math.max(1.2, 2.4 - up * 0.15), k * 0.24, 0, 0, 7); g.fill(); g.restore();
  if (p.mine) { g.save(); g.translate(px, gy); g.rotate(-C.slope(c, x, lane, 1.5)); for (const [c2, lw] of [[INK, 0.2], ['#fff', 0.1]] as const) { g.strokeStyle = c2; g.lineWidth = k * lw; g.beginPath(); g.ellipse(0, k * 0.1, k * 2.75, k * 0.36, 0, 0, 7); g.stroke(); } g.restore(); }
  g.save(); g.globalAlpha = p.ghost ? 0.45 : 1;
  if (p.sticks !== false) for (const d of [-1.1, 1.1]) {
    const ax = px + Math.cos(p.a) * d * k, ay = py - Math.sin(p.a) * d * k - k * 0.5;
    for (const [c2, lw] of [['#3a2418', 0.17], ['#c99a63', 0.1]] as const) { g.strokeStyle = c2; g.lineWidth = k * lw; g.beginPath(); g.moveTo(ax, ay); g.lineTo(px + d * k * 0.75, h + 10); g.stroke(); }
  }
  g.translate(px, py); g.scale(k, -k); g.rotate(p.a);
  const lift = 0.42 + p.bob, shell: Pt[] = [[-2.3, 0.1], [-2.3, 1.42], [-2.15, 1.62], [0.55, 1.62], [0.85, 1.5], [1.2, 0.95], [2.1, 0.85], [2.3, 0.65], [2.32, 0.1]];
  if (p.boost > 0) for (let i = 0; i < 3; i++) { const f = 0.75 + hash(Math.floor(s.now * 24) + i) * 0.5; cut(g, ['#f08a24', GOLD, '#fff6d8'][i], [[-2.2, lift + 0.5 - i * 0.07], [-2.2 - (1.9 - i * 0.5) * f, lift + 0.28], [-2.2, lift + 0.06 + i * 0.07]], 0); }
  g.save(); g.translate(0, lift);
  g.save(); g.translate(0.1, -0.12); trace(g, shell); g.fillStyle = '#1b0a1455'; g.fill(); g.restore();
  trace(g, shell); g.lineJoin = 'round'; g.lineWidth = 0.24; g.strokeStyle = CREAM; g.stroke();
  trace(g, shell); g.fillStyle = body; g.fill();
  // The hold, open to the audience, with its rollers and the coffin.
  cut(g, '#e9cfa6', [[-2.2, 0.24], [-2.2, 1.36], [-2.08, 1.46], [0.42, 1.46], [0.42, 0.24]], 0.04);
  cut(g, '#d8b88a', [[-2.2, 0.24], [-2.2, 0.36], [0.42, 0.36], [0.42, 0.24]], 0);
  if (p.b !== null) { const red = Math.max(0, Math.min(1, (-p.b - 0.5) / 0.4)); if (red) { g.fillStyle = `rgba(226,64,43,${red * 0.55})`; g.fillRect(-2.2, 0.36, 0.8, 1.02); } }
  for (let i = 0; i < 6; i++) round(g, '#9b7a55', -1.98 + i * 0.44, 0.37, 0.07, 0.02);
  if (p.b !== null) { g.save(); g.translate(-0.89 + p.b * 0.6, 0.46); g.rotate(p.slip > 0.4 && !s.still ? Math.sin(s.now * 40) * 0.05 : 0); coffin(g, p.cargo); g.restore(); if (p.safe) for (const x2 of [-1.35, -0.45]) { g.strokeStyle = '#8ed04b'; g.lineWidth = 0.09; g.beginPath(); g.moveTo(x2, 0.36); g.lineTo(x2, 1.4); g.stroke(); } }
  for (const x2 of [-1.35, -0.45]) { cut(g, color, [[x2 - 0.2, 1.46], [x2 + 0.2, 1.46], [x2, 1.26]], 0.025); }
  // Cab, driver and trim.
  cut(g, '#a9cbd6', [[0.58, 0.95], [0.58, 1.48], [0.82, 1.4], [1.08, 0.95]], 0.035);
  g.save(); g.translate(0.74, 0.9); g.rotate(Math.max(-0.5, Math.min(0.5, -p.bob * 4 - p.a * 0.3)));
  round(g, '#f0c49c', 0, 0.26, 0.2, 0.03); cut(g, color, [[-0.28, 0.4], [-0.28, 0.48], [-0.18, 0.48], [-0.16, 0.82], [0.16, 0.82], [0.18, 0.48], [0.28, 0.48], [0.28, 0.4]], 0.03); g.fillStyle = INK; g.fillRect(0.06, 0.26, 0.06, 0.08); g.fillRect(0.02, 0.14, 0.18, 0.05); g.restore();
  cut(g, body, [[0.5, 0.24], [0.5, 0.95], [1.2, 0.95], [1.2, 0.24]], 0);
  cut(g, color, [[-2.3, 0.1], [-2.3, 0.22], [2.32, 0.22], [2.32, 0.1]], 0.02); cut(g, color, [[-2.2, 1.6], [-2.12, 1.72], [0.5, 1.72], [0.6, 1.6]], 0.03);
  round(g, '#fff3b0', 2.22, 0.56, 0.13, 0.03); cut(g, GOLD, [[2, 0.86], [2.1, 1.08], [2.2, 0.84]], 0.02);
  for (let i = 0; i < 5; i++) round(g, i % 2 ? CREAM : color, -1.2 + Math.cos(i * 1.26) * 0.17, 1.86 + Math.sin(i * 1.26) * 0.14, 0.11, 0.02);
  // The back doors are hinged at the roof, and swing as they give way.
  g.save(); g.translate(-2.26, 1.42); g.rotate(p.b === null ? -0.35 - Math.abs(p.bob) : -p.slip * 1.5); cut(g, shade(color, -0.4), [[-0.07, 0.03], [0.07, 0.03], [0.07, -1.18], [-0.07, -1.18]], 0.035); pin(g, 0, 0); g.restore();
  pin(g, 0.5, 0.6); pin(g, 1.22, 0.72, 0.055);
  g.restore();
  for (const x2 of [-1.45, 1.45]) { g.save(); g.translate(x2, 0.43); g.rotate(-p.roll); round(g, '#2d2430', 0, 0, 0.45, 0.04); round(g, '#c9b59a', 0, 0, 0.27, 0.03); g.strokeStyle = '#6d5a4a'; g.lineWidth = 0.05; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(Math.cos(i * 1.05) * 0.26, Math.sin(i * 1.05) * 0.26); g.lineTo(-Math.cos(i * 1.05) * 0.26, -Math.sin(i * 1.05) * 0.26); g.stroke(); } pin(g, 0, 0, 0.09); g.restore(); }
  g.restore();
  if (p.load > 0) { const y = py - k * 3.2; for (const [c2, lw, to] of [[INK, 0.42, 1], ['#fff3dc55', 0.24, 1], ['#8ed04b', 0.24, Math.min(1, p.load)]] as const) { g.strokeStyle = c2; g.lineWidth = k * lw; g.beginPath(); g.arc(px, y, k * 0.55, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * to); g.stroke(); } }
}
/** Lying at 0,0 in metres, with up as up. Its head is to the right and its color is its owner's. */
export function coffin(g: CanvasRenderingContext2D, color: number, big = 1) {
  g.save(); g.scale(big, big);
  const pts: Pt[] = [[-0.62, 0.1], [0.3, 0], [0.62, 0.12], [0.62, 0.4], [0.3, 0.54], [-0.62, 0.42]];
  g.save(); g.translate(0.05, -0.06); cut(g, '#1b0a1444', pts, 0); g.restore();
  cut(g, WOOD, pts, 0.045); g.save(); g.translate(0, 0.27); g.scale(0.84, 0.72); g.translate(0, -0.27); cut(g, '#cf8a50', pts, 0.02); g.restore();
  g.fillStyle = COLORS[color] ?? CREAM; g.fillRect(-0.4, 0.22, 0.85, 0.1); g.fillRect(0.14, 0.09, 0.1, 0.36);
  g.strokeStyle = INK; g.lineWidth = 0.018; g.strokeRect(-0.4, 0.22, 0.85, 0.1);
  g.restore();
}
/** A coffin on the loose, hanging from strings. */
export function loose(s: Stage, x: number, z: number, lane: number, a: number, color: number) {
  const { g, k } = s, px = sx(s, x), py = sy(s, z, lane), gy = sy(s, C.height(s.c, x, lane), lane);
  if (px < -k * 4 || px > s.w + k * 4) return;
  g.fillStyle = '#1b0a1455'; g.beginPath(); g.ellipse(px, gy + k * 0.05, k * 1.05, k * 0.17, 0, 0, 7); g.fill();
  for (const d of [-0.7, 0.7]) string(s, px + d * k * 0.7, 0, px + Math.cos(a) * d * k, py - Math.sin(a) * d * k - k * 0.6);
  g.save(); g.translate(px, py); g.scale(k, -k); g.rotate(a); g.translate(0, -0.02); coffin(g, color, 1.7); g.restore();
}
/** Where a hearse in the air will come down, and whether it is level enough. */
export function landingMark(s: Stage, l: { x: number; z: number; a: number }, q: Car) {
  const { g, k } = s, r = k * 2.2, good = Math.abs(turned(l.a - q.a)) < CLEAN;
  g.save(); g.translate(sx(s, l.x), sy(s, l.z, q.to)); g.rotate(-l.a); g.setLineDash([k * 0.4, k * 0.25]);
  for (const [c, lw] of [[INK, 0.34], [good ? '#8ef06a' : '#ff8a70', 0.18]] as const) { g.strokeStyle = c; g.lineWidth = k * lw; g.beginPath(); g.moveTo(-r, 0); g.lineTo(r, 0); g.stroke(); }
  g.restore();
}
