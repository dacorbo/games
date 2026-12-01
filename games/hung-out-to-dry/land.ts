// The island: its ground, houses, bridge and washing lines. Server and browsers must agree on all of it, so it has luck only by seed.
// East is +x and south, where the fjord meets the sea, is +z. A unit is about a metre, and the sea is at 0.
import { clamp } from '../../kit/math.ts';

/** The ground is kept in squares of STEP, and everything outside them is open sea. */
export const SIZE = 1300, CELLS = 400, STEP = SIZE / CELLS, HALF = SIZE / 2, DEEP = -22;
export const rng = (s: number) => () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };

// ---- noise ----
const dice = (() => { const r = rng(8), d = new Float32Array(65536); for (let i = 0; i < d.length; i++) d[i] = r(); return d; })();
const at = (i: number, j: number) => dice[((i & 255) << 8) | (j & 255)];
function noise(x: number, z: number) {
  const i = Math.floor(x), j = Math.floor(z);
  let f = x - i, g = z - j;
  f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
  return (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g;
}
/** Soft lumps, about 0 to 1. */
export function lumps(x: number, z: number) {
  let a = 0.5, t = 0;
  for (let i = 0; i < 6; i++) { t += a * noise(x, z); const q = x * 1.6 - z * 1.2; z = x * 1.2 + z * 1.6; x = q; a *= 0.5; }
  return t;
}
function ridges(x: number, z: number) {
  let a = 0.55, t = 0, w = 1;
  for (let i = 0; i < 6; i++) { let v = 1 - Math.abs(2 * noise(x, z) - 1); v *= v * w; w = Math.min(1, v * 1.8); t += a * v; const q = x * 1.6 - z * 1.2; z = x * 1.2 + z * 1.6; x = q; a *= 0.5; }
  return t;
}
export const smooth = (a: number, b: number, x: number) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const hill = (x: number, z: number, a: number, b: number, w: number) => Math.exp(-((x - a) ** 2 + (z - b) ** 2) / (w * w));

// ---- ground ----
/** The middle of the fjord at this z. */
export const fjord = (z: number) => 45 * Math.sin((z - 560) * 0.0075 + 0.6) + 10;
function shape(x: number, z: number) {
  const w = lumps(x * 0.012, (z - 560) * 0.012) - 0.5, r = Math.hypot(x / 1.25, z) + w * 190, n = z - 560;
  let h = DEEP + 29 * smooth(470, 400, r);
  if (h > 0) {
    const m = 210 * hill(x, n, -250, -560, 125) + 150 * hill(x, n, -250, -310, 90) + 300 * hill(x, n, 230, -690, 150) + 120 * hill(x, n, 285, -370, 105) + 190 * hill(x, n, -80, -880, 130);
    h += m * (0.35 + 0.95 * ridges(x * 0.011 + 3, n * 0.011)) + (lumps(x * 0.04, n * 0.04) - 0.4) * 16;
  }
  return h - Math.max(0, h - DEEP - 2) * smooth(82, 42, Math.abs(x - fjord(z)) + w * 30) * smooth(-240, -130, z);
}
const ROW = CELLS + 1, grid = new Float32Array(ROW * ROW).fill(NaN);
/** The ground at a corner of the squares. Worked out when first asked for, so nobody has to wait for all of it. */
export function corner(i: number, j: number) {
  const n = j * ROW + i, h = grid[n];
  // NaN is the only thing that isn't itself.
  return h === h ? h : (grid[n] = shape(i * STEP - HALF, j * STEP - HALF));
}
/** How high the ground is, or how deep the sea. */
export function ground(x: number, z: number) {
  const u = (x + HALF) / STEP, v = (z + HALF) / STEP;
  if (!(u >= 0 && v >= 0 && u < CELLS && v < CELLS)) return DEEP;
  const i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j;
  return (corner(i, j) * (1 - f) + corner(i + 1, j) * f) * (1 - g) + (corner(i, j + 1) * (1 - f) + corner(i + 1, j + 1) * f) * g;
}
/** What is there to land on: the ground, or the sea over it. */
export const surface = (x: number, z: number) => Math.max(0, ground(x, z));
/** The highest ground on the way from one place to another. */
export function highest(x: number, z: number, dx: number, dz: number, far: number, step = 12) {
  let h = 0;
  for (let d = 0; d <= far; d += step) h = Math.max(h, ground(x + dx * d, z + dz * d));
  return h;
}

/** Whether the land is between a place and the sun. */
export function shaded(x: number, y: number, z: number, [sx, sy, sz]: readonly [number, number, number]) {
  const f = Math.hypot(sx, sz), rise = sy / f;
  for (let t = 8; t < 500; t *= 1.3) { const up = y + 1 + t * rise; if (up > 345) return false; if (ground(x + sx / f * t, z + sz / f * t) > up) return true; }
  return false;
}

// ---- what people built ----
export type House = { x: number; y: number; z: number; yaw: number; kind: number };
export const HOUSE_R = 4.6, HOUSE_H = 8.5;
let village: House[] | null = null;
export function houses(): House[] {
  if (village) return village;
  const r = rng(31), all: House[] = [];
  for (let i = 0; i < 1200 && all.length < 85; i++) {
    const z = 410 - r() * 480, d = r() < 0.5 ? -1 : 1, x = fjord(z) + d * (62 + r() * 65), yaw = r() * 0.7 + d * 1.4, y = ground(x, z);
    if (y < 3 || y > 26 || Math.abs(ground(x + 4, z) - y) > 2.5 || all.some(h => Math.hypot(h.x - x, h.z - z) < 10)) continue;
    all.push({ x, y: y - 1, z, yaw, kind: all.length });
  }
  return (village = all);
}
export type Box = { x: number; y: number; z: number; w: number; h: number; d: number };
export const BRIDGE = { z: 160, x: fjord(160), deck: 40, tower: 52, top: 72, reach: 115 };
/** What there is of the bridge to fly into. Its cables are let off. */
export const beams: readonly Box[] = [
  { x: BRIDGE.x, y: BRIDGE.deck, z: BRIDGE.z, w: BRIDGE.reach * 2, h: 1.6, d: 6 },
  ...[-1, 1].flatMap(s => [
    ...[-2.6, 2.6].map(q => ({ x: BRIDGE.x + s * BRIDGE.tower, y: 28, z: BRIDGE.z + q, w: 2, h: 90, d: 2 })),
    ...[62, 72].map(y => ({ x: BRIDGE.x + s * BRIDGE.tower, y, z: BRIDGE.z, w: 2, h: 2, d: 7 })),
  ]),
];
/** Whether something `r` across is in a house or the bridge. */
export function blocked(x: number, y: number, z: number, r: number) {
  for (const b of beams) if (Math.abs(x - b.x) < b.w / 2 + r && Math.abs(y - b.y) < b.h / 2 + r && Math.abs(z - b.z) < b.d / 2 + r) return true;
  if (y > 40 || Math.abs(x) > 260) return false;
  for (const h of houses()) if (y < h.y + HOUSE_H && (x - h.x) ** 2 + (z - h.z) ** 2 < (HOUSE_R + r * 0.5) ** 2) return true;
  return false;
}

// ---- washing lines and where to deliver ----
export type Peg = { id: number; x: number; y: number; z: number; kind: number };
/** A line between two poles, or masts, each pole standing at `foot`. */
export type Strung = { a: [x: number, y: number, z: number]; b: [x: number, y: number, z: number]; foot: [number, number]; yaw: number; pegs: Peg[] };
export const PEGS = 5;
/** Where the middle is, which way it runs, and how far it hangs above the highest ground under it. */
const LINES: readonly (readonly [x: number, z: number, way: number, up: number])[] = [
  [110, 320, 0.3, 15], [165, 270, 1.2, 16], [85, 235, 1.5, 17], [160, 130, 0.2, 18], [75, 80, 1.5, 16],
  [-125, 330, 0.4, 17], [-115, 225, 1.4, 18], [-85, 115, 1.5, 15], [-100, 20, 1.2, 18], [-75, -60, 1.5, 18],
  [fjord(300), 300, 1.5, 18], [fjord(90), 90, 0.1, 18], [fjord(10), 10, 1.4, 20], [fjord(-90), -90, 1.5, 18],
  [BRIDGE.x, BRIDGE.z, 0, 54], [10, -220, 0.4, 20], [220, 40, 0.8, 22], [-250, 300, 0.2, 20],
];
let hung: Strung[] | null = null;
export function strung(): Strung[] {
  return (hung ??= LINES.map(([x, z, way, up], n) => {
    const c = Math.cos(way), s = Math.sin(way), r = 24, end = (k: number): [number, number] => [x + c * r * k, z + s * r * k];
    let top = 0;
    for (let k = -1.2; k <= 1.2; k += 0.2) top = Math.max(top, ground(...end(k)));
    const y = top + up, [ax, az] = end(-1), [bx, bz] = end(1);
    return {
      a: [ax, y + 1.6, az], b: [bx, y + 1.6, bz], foot: up > 40 ? [y - 14, y - 14] : [Math.max(-3, ground(ax, az)), Math.max(-3, ground(bx, bz))], yaw: -way,
      pegs: Array.from({ length: PEGS }, (_, i) => { const k = (i - (PEGS - 1) / 2) / (PEGS - 1) * 1.6; return { id: n * PEGS + i, x: x + c * r * k, y: y + 1.6 - 1.4 * (1 - k * k), z: z + s * r * k, kind: (n * 3 + i * 2 + (i >> 1)) % KINDS }; }),
    };
  }));
}
export const pegs = () => strung().flatMap(s => s.pegs);
/** Kinds of laundry: shirts, trousers, socks, towels. */
export const KINDS = 4;
export type Spot = { x: number; y: number; z: number; yaw: number };
/** The hoop's places, all along the fjord. */
const SPOTS: readonly (readonly [x: number, z: number, up: number])[] = [[fjord(330), 330, 40], [fjord(60), 60, 36], [130, 300, 46], [BRIDGE.x, BRIDGE.z, 98], [-110, 60, 44], [fjord(-70), -70, 50], [85, 130, 44], [fjord(230), 230, 26]];
/** How near its middle counts as through it. */
export const HOOP = 16;
let places: Spot[] | null = null;
export const spots = (): Spot[] => (places ??= SPOTS.map(([x, z, up], i) => ({ x, y: up > 90 ? up : Math.max(0, highest(x - 20, z, 1, 0, 40)) + up, z, yaw: [0, 0.2, 0.9, 0, 1.2, 0.1, 0.7, 0][i] })));
/** Where planes come in, and the way they face. */
const DOORS: readonly (readonly [x: number, z: number, yaw: number])[] = [[25, 520, 0], [-170, 420, -0.5], [230, 400, 0.6], [330, 120, 1.5], [-330, 190, -1.6], [-60, -380, 3.1], [130, -360, 3], [-350, -100, -2]];
let doors_: Spot[] | null = null;
export const doors = (): Spot[] => (doors_ ??= DOORS.map(([x, z, yaw]) => ({ x, z, yaw, y: Math.max(75, highest(x, z, -Math.sin(yaw), -Math.cos(yaw), 150) + 30) })));
