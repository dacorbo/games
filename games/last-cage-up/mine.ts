// The mountain: one byte a cell, made from a seed.
import * as G from './rules.ts';
import { random } from '../../shared/music.ts';

export const AIR = 0, DIRT = 1, ROCK = 2, HARD = 3, WALL = 4, RUBBLE = 5, UNKNOWN = 255;
export const SKY = 10, SHAFT = 4, ROOM = 9, TALL = 5, CAGE = 3.5;
/** A cell is what it is made of, and the ore in it times eight. */
export const matOf = (v: number) => v & 7, oreOf = (v: number) => v >> 3;
export type Ground = { W: number; H: number; cells: Uint8Array };
export type Mine = Ground & { cx: number; stops: number[]; starts: number[]; chips: [number, number][] };

export const widthFor = (n: number) => 2 * Math.round((48 + Math.max(2, n) * 16) / 2) + 1;
/** The row each trip's cage stands on. */
export const stopsFor = (trips: number) => Array.from({ length: trips }, (_, i) => SKY + 22 + Math.round(i * 54 / Math.max(1, trips - 1)));
/** The shaft's lining, and the stations, which everyone knows about. */
export const built = (m: { W: number; H: number; cx: number; stops: number[] }, x: number, y: number) =>
  x < 1 || x >= m.W - 1 || y >= m.H - 1 || y < SKY || Math.abs(x - m.cx) <= SHAFT || inStation(m, x, y);
/** Including its floor. */
export const inStation = (m: { cx: number; stops: number[] }, x: number, y: number) => Math.abs(x - m.cx) <= ROOM && m.stops.some(s => y <= s && y >= s - TALL);

/** Smooth noise, 0 to 1. */
function haze(rnd: () => number, W: number, H: number, size: number) {
  const gw = Math.ceil(W / size) + 2, g = Array.from({ length: gw * (Math.ceil(H / size) + 2) }, rnd), s = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number) => {
    const fx = x / size, fy = y / size, i = Math.floor(fx), j = Math.floor(fy), u = s(fx - i), v = s(fy - j), at = j * gw + i;
    return (g[at] * (1 - u) + g[at + 1] * u) * (1 - v) + (g[at + gw] * (1 - u) + g[at + gw + 1] * u) * v;
  };
}
/** Where miners start: spread out, and never on the shaft. */
export function startsFor(n: number, W: number) {
  const cx = (W - 1) / 2;
  return Array.from({ length: n }, (_, i) => {
    const x = (i + 0.5) * W / n, off = x - cx - 0.5, least = SHAFT + 7;
    return Math.round(Math.abs(off) < least ? cx + (off < 0 ? -least : least) : x);
  });
}

export function generate(seed: number | (() => number), n: number, trips = 4, plenty = 1): Mine {
  const rnd = typeof seed === 'number' ? random(seed) : seed, W = widthFor(n), stops = stopsFor(trips), H = stops.at(-1)! + 16, cx = (W - 1) / 2;
  const cells = new Uint8Array(W * H), m: Mine = { W, H, cells, cx, stops, starts: startsFor(Math.max(1, n), W), chips: [] };
  const rocky = haze(rnd, W, H, 7), hard = haze(rnd, W, H, 5), int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const deep = (y - SKY) / (H - SKY);
    cells[y * W + x] = x < 1 || x >= W - 1 || y >= H - 1 ? WALL : y < SKY ? AIR
      : y > SKY + 14 && hard(x, y) > 0.9 - deep * 0.18 ? HARD : y > SKY + 4 && rocky(x, y) > 0.84 - deep * 0.3 ? ROCK : DIRT;
  }
  const can = (x: number, y: number) => x >= 1 && x < W - 1 && y > SKY && y < H - 1 && !built(m, x, y);
  const blob = (x: number, y: number, r: number, squash: number, f: (i: number, x: number, y: number) => void) => {
    for (let j = Math.ceil(y - r); j <= y + r; j++) for (let i = Math.ceil(x - r); i <= x + r; i++)
      if (can(i, j) && (i - x) ** 2 + ((j - y) / squash) ** 2 <= r * r * (0.8 + rnd() * 0.3)) f(j * W + i, i, j);
  };
  for (let k = Math.round(W * H / 620); k > 0; k--) blob(int(4, W - 5), int(SKY + 9, H - 5), 1.8 + rnd() * 1.7, 0.75, i => { cells[i] = AIR; });

  const put = (i: number, kind: number) => { if (matOf(cells[i]) !== WALL && matOf(cells[i]) !== AIR) cells[i] = kind * 8 + (kind === 4 ? HARD : matOf(cells[i])); };
  /** A wandering string of ore. */
  const vein = (x: number, y: number, len: number, kind: number, gap = 1) => {
    let a = rnd() * Math.PI * 2;
    for (let k = 0; k < len; k++) {
      if (can(Math.round(x), Math.round(y))) put(Math.round(y) * W + Math.round(x), kind);
      a += (rnd() - 0.5) * 1.4; x += Math.cos(a) * gap; y += Math.sin(a) * gap * 0.8;
    }
  };
  /** Specks no farther apart than a lamp can show, so one leads to the next. */
  const trail = (x0: number, y0: number, x1: number, y1: number) => {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 4);
    for (let k = 1; k < n; k++) {
      const x = Math.round(x0 + (x1 - x0) * k / n + (rnd() - 0.5) * 2), y = Math.round(y0 + (y1 - y0) * k / n + (rnd() - 0.5) * 2);
      if (can(x, y)) put(y * W + x, 1);
    }
  };
  // Scattered ore, richer and heavier with depth, and the farther from the shaft.
  for (let k = Math.round(W * (H - SKY) / 330 * plenty); k > 0; k--) {
    const x = int(2, W - 3), y = int(SKY + 3, H - 3), deep = (y - SKY) / (H - SKY), r = rnd() + deep * 0.85 + (Math.abs(x - cx) / cx - 0.5) * 0.4, kind = r < 0.8 ? 1 : r < 1.32 ? 2 : 3;
    vein(x, y, kind === 1 ? int(2, 4) : kind === 2 ? int(2, 4) : int(2, 3), kind);
  }
  for (let k = Math.round(W / 13 * plenty); k > 0; k--) blob(int(4, W - 5), int(SKY + 18, H - 5), 1.3, 1, (i, x, y) => { cells[i] = HARD; if (rnd() < 0.2) put(y * W + x, 4); });
  // A first handful under each start, and a trail from there to the rich vein it shares with the next claim.
  const rich: [number, number][] = [];
  for (let k = 0; k + 1 < m.starts.length; k++) {
    let x = (m.starts[k] + m.starts[k + 1]) / 2;
    const y = SKY + int(11, 16);
    if (Math.abs(x - cx) <= SHAFT + 2) { rich.push([cx - SHAFT - 4, y], [cx + SHAFT + 4, y]); continue; }
    rich.push([x, y]);
  }
  if (!rich.length) rich.push([cx - 8, SKY + 13], [cx + 8, SKY + 13]);
  for (const [x, y] of rich) {
    blob(x, y, 2.6, 0.8, i => { if (cells[i] === AIR) cells[i] = DIRT; });
    blob(x, y, 2.6, 0.8, i => { if (rnd() < 0.22 * plenty) put(i, 2); });
    for (let k = 0; k < 2; k++) put(Math.round(y + k) * W + Math.round(x) + k, 3);
  }
  for (const s of m.starts) {
    blob(s + int(-2, 2), SKY + 4, 1.6, 0.8, i => { if (rnd() < 0.12 * plenty) put(i, 1); });
    put((SKY + 3) * W + s, 1); put((SKY + 4) * W + s + 1, 1);
    for (const side of [-1, 1]) {
      const r = rich.filter(([x]) => (x - s) * side > 0 && (x - cx) * (s - cx) > 0).sort((a, b) => Math.abs(a[0] - s) - Math.abs(b[0] - s))[0];
      if (r) trail(s, SKY + 5, r[0], r[1]);
    }
  }
  // Deep gold on the way to the last stops.
  for (let k = Math.round(W / 18 * plenty); k > 0; k--) vein(int(3, W - 4), int(stops[Math.max(0, trips - 2)] - 8, H - 4), int(3, 5), 3);
  // Where the motherlode will be uncovered.
  for (let k = 0; k < G.CHIPS; k++) {
    const x = Math.round(4 + (W - 9) * (k + 0.2 + rnd() * 0.6) / G.CHIPS), y = stops.at(-1)! + int(-11, 8), dx = x - cx;
    m.chips.push([Math.abs(dx) <= ROOM + 2 ? cx + (dx < 0 ? -1 : 1) * (ROOM + 3) : x, y]);
  }
  for (let x = cx - SHAFT; x <= cx + SHAFT; x++) for (let y = SKY; y < H; y++) cells[y * W + x] = WALL;
  for (const s of stops) for (let x = cx - ROOM; x <= cx + ROOM; x++) for (let y = s - TALL; y <= s; y++) cells[y * W + x] = y === s ? WALL : AIR;
  return m;
}

/** A whole map as runs of [value, how many]. */
export function pack(cells: ArrayLike<number>): number[] {
  const out: number[] = [];
  for (let i = 0; i < cells.length; i++) if (out.length && out[out.length - 2] === cells[i]) out[out.length - 1]++; else out.push(cells[i], 1);
  return out;
}
export function unpack(runs: readonly number[], size: number): Uint8Array {
  const cells = new Uint8Array(size).fill(UNKNOWN);
  let at = 0;
  for (let k = 0; k + 1 < runs.length; k += 2) { cells.fill(runs[k], at, at + runs[k + 1]); at += runs[k + 1]; }
  return cells;
}
