// The hill: its shape, what is on it, and whether it can be finished. X is across, Y is downhill, Z is up, all in metres.

export type Pt = readonly [x: number, y: number];
/** hedge is solid. log trips anyone who doesn't hop it. gale blows the way it was drawn. ramp throws you into the air. */
export const KINDS = ['hedge', 'log', 'mud', 'ice', 'gale', 'ramp'] as const;
export type Kind = (typeof KINDS)[number];
/** Half the width of each kind. */
export const WIDTH: Record<Kind, number> = { hedge: 0.5, log: 0.3, mud: 1.6, ice: 1.8, gale: 1.7, ramp: 0.9 };
/** Something drawn on the hill. `by` drew it just before lap `lap`; 0 came with the course or from the farmer. */
export type Stroke = { kind: Kind; pts: Pt[]; by: number; lap: number };
export type Bale = { x: number; y: number; swing: number; period: number; r: number };
export type Rock = { x: number; y: number; r: number };
export const THEMES = ['meadow', 'quarry', 'orchard', 'frost'] as const;
export type Theme = (typeof THEMES)[number];

/** A course file. Every x is measured from the middle of the hill at that y. */
export type CourseDef = {
  name: string; tip: string; theme: Theme; length: number;
  /** Where the middle of the hill is and half its width, every so often. Curved between. */
  edge: [y: number, middle: number, half: number][];
  /** 0 flat to 1 steep. Steeper is faster. */
  grade: [y: number, steepness: number][];
  strokes?: [kind: Kind, ...pts: Pt[]][];
  rocks?: [x: number, y: number, r: number][];
  bales?: Bale[];
};
export const defineCourse = (c: CourseDef) => c;

export const START = 8, RUNOUT = 14, CELL = 0.5, RADIUS = 0.45;
/** Nothing can be drawn this close to the start or the finish. */
export const SAFE_START = 18, SAFE_END = 10;
const EVERY = 0.5; // how finely the shape of the hill is stored

export type Box = { x0: number; y0: number; x1: number; y1: number };
export type Placed = Stroke & { box: Box };
export type Course = {
  def: CourseDef; length: number; strokes: Placed[]; rocks: Rock[]; bales: Bale[];
  middle: (y: number) => number; half: (y: number) => number; grade: (y: number) => number; height: (y: number) => number;
};
type Shape = Omit<Course, 'strokes'> & { base: Stroke[] };

const lerp = (a: number, b: number, f: number) => a + (b - a) * f;
function curve(points: number[][], col: number, y: number, round: boolean) {
  if (y <= points[0][0]) return points[0][col];
  const i = points.findIndex(p => p[0] > y);
  if (i < 0) return points.at(-1)![col];
  const a = points[i - 1], b = points[i], f = (y - a[0]) / (b[0] - a[0]);
  return lerp(a[col], b[col], round ? f * f * (3 - 2 * f) : f);
}
/** The same line with a point at least every `gap`, so it can be partly cleared. */
export function dense(pts: readonly Pt[], gap = 0.8): Pt[] {
  const out: Pt[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / gap));
    for (let k = 1; k <= n; k++) out.push([lerp(ax, bx, k / n), lerp(ay, by, k / n)]);
  }
  return out;
}

const shapes = new Map<CourseDef, Shape>();
function shapeOf(def: CourseDef): Shape {
  let s = shapes.get(def);
  if (s) return s;
  const n = Math.ceil((def.length + RUNOUT) / EVERY) + 2, table = (f: (y: number) => number) => Float64Array.from({ length: n }, (_, i) => f(i * EVERY));
  const read = (t: Float64Array) => (y: number) => { const p = Math.max(0, Math.min(n - 1.001, y / EVERY)), i = Math.floor(p); return lerp(t[i], t[i + 1], p - i); };
  const grade = read(table(y => curve(def.grade, 1, y, true))), middle = read(table(y => curve(def.edge, 1, y, true))), half = read(table(y => curve(def.edge, 2, y, true)));
  // Height is measured from an average slope, which the camera leans to match.
  let h = 0;
  const height = read(table(y => (h -= y ? (grade(y) - 0.5) * 0.2 * EVERY : 0)));
  s = {
    def, length: def.length, middle, half, grade, height,
    rocks: (def.rocks ?? []).map(([x, y, r]) => ({ x: middle(y) + x, y, r })),
    bales: (def.bales ?? []).map(b => ({ ...b, x: middle(b.y) + b.x })),
    base: (def.strokes ?? []).map(([kind, ...pts]) => ({ kind, pts: dense(pts).map(([x, y]): Pt => [middle(y) + x, y]), by: 0, lap: 0 })),
  };
  shapes.set(def, s);
  return s;
}
export function boxOf(pts: readonly Pt[], pad: number): Box {
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  return { x0: Math.min(...xs) - pad, x1: Math.max(...xs) + pad, y0: Math.min(...ys) - pad, y1: Math.max(...ys) + pad };
}
/** What a course has drawn on it before anyone touches it. */
export const baseStrokes = (def: CourseDef): Stroke[] => shapeOf(def).base;
export const build = (def: CourseDef, strokes: readonly Stroke[] = baseStrokes(def)): Course =>
  ({ ...shapeOf(def), strokes: strokes.map(s => ({ ...s, box: boxOf(s.pts, WIDTH[s.kind] + 1) })) });

/** The spot on a stroke nearest to (x, y), how far away it is, and which way the stroke runs there. */
export function nearest(pts: readonly Pt[], x: number, y: number) {
  let best = { d: Math.hypot(pts[0][0] - x, pts[0][1] - y), x: pts[0][0], y: pts[0][1], ux: 0, uy: 1 };
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], dx = pts[i][0] - ax, dy = pts[i][1] - ay, len = Math.hypot(dx, dy) || 1e-9;
    const f = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (len * len))), px = ax + dx * f, py = ay + dy * f, d = Math.hypot(px - x, py - y);
    if (d < best.d || i === 1) best = { d, x: px, y: py, ux: dx / len, uy: dy / len };
  }
  return best;
}
export const baleX = (b: Bale, t: number) => b.x + Math.sin((t / b.period) * Math.PI * 2) * b.swing;

// ---- is it finishable? ----
/** Gaps have to be this much wider than a chicken on each side. */
const ROOM = 0.3;
export type Route = {
  ok: boolean; rows: number; cols: number; x0: number;
  /** 1 where you can get to from the start and still reach the finish, without ever climbing. */
  open: Uint8Array;
  /** Steps to the finish from each of those. */
  far: Float32Array;
};
export function route(c: Course): Route {
  const rows = Math.floor(c.length / CELL) + 1;
  let lo = 1e9, hi = -1e9;
  for (let y = 0; y <= c.length; y++) { lo = Math.min(lo, c.middle(y) - c.half(y)); hi = Math.max(hi, c.middle(y) + c.half(y)); }
  const x0 = Math.floor(lo), cols = Math.ceil((hi - x0) / CELL) + 1, free = new Uint8Array(rows * cols);
  for (let r = 0; r < rows; r++) {
    const y = r * CELL, m = c.middle(y), h = c.half(y) - RADIUS;
    for (let k = 0; k < cols; k++) if (Math.abs(x0 + k * CELL - m) <= h) free[r * cols + k] = 1;
  }
  const block = (b: Box, hit: (x: number, y: number) => boolean) => {
    for (let r = Math.max(0, Math.floor(b.y0 / CELL)); r <= Math.min(rows - 1, Math.ceil(b.y1 / CELL)); r++)
      for (let k = Math.max(0, Math.floor((b.x0 - x0) / CELL)); k <= Math.min(cols - 1, Math.ceil((b.x1 - x0) / CELL)); k++)
        if (free[r * cols + k] && hit(x0 + k * CELL, r * CELL)) free[r * cols + k] = 0;
  };
  for (const s of c.strokes) if (s.kind === 'hedge') block(s.box, (x, y) => nearest(s.pts, x, y).d < WIDTH.hedge + RADIUS + ROOM);
  for (const s of c.rocks) block(boxOf([[s.x, s.y]], s.r + 1), (x, y) => Math.hypot(x - s.x, y - s.y) < s.r + RADIUS + ROOM);

  // Rows only ever lead to the next, so one pass each way settles everything.
  const reach = new Uint8Array(rows * cols), far = new Float32Array(rows * cols).fill(Infinity);
  const slide = (r: number, each: (i: number, from: number) => void) => {
    for (let k = 1; k < cols; k++) each(r * cols + k, r * cols + k - 1);
    for (let k = cols - 2; k >= 0; k--) each(r * cols + k, r * cols + k + 1);
  };
  const first = Math.round(START / CELL);
  for (let r = first; r < rows; r++) {
    for (let k = 0; k < cols; k++) {
      const i = r * cols + k;
      if (free[i]) reach[i] = +(r === first || !!reach[i - cols] || (k > 0 && !!reach[i - cols - 1]) || (k < cols - 1 && !!reach[i - cols + 1]));
    }
    slide(r, (i, from) => { if (free[i] && reach[from]) reach[i] = 1; });
  }
  for (let r = rows - 1; r >= first; r--) {
    for (let k = 0; k < cols; k++) {
      const i = r * cols + k;
      if (!free[i]) continue;
      if (r === rows - 1) far[i] = 0;
      else far[i] = Math.min(far[i + cols] + 1, k ? far[i + cols - 1] + 1.42 : Infinity, k < cols - 1 ? far[i + cols + 1] + 1.42 : Infinity);
    }
    slide(r, (i, from) => { if (free[i]) far[i] = Math.min(far[i], far[from] + 1); });
  }
  const open = new Uint8Array(rows * cols);
  for (let i = 0; i < open.length; i++) open[i] = +(reach[i] === 1 && far[i] < Infinity);
  return { ok: open.subarray((rows - 1) * cols).includes(1), rows, cols, x0, open, far };
}
/** The open spot nearest to x across the hill at y. */
export function openAt(r: Route, x: number, y: number): number | null {
  const row = Math.max(Math.round(START / CELL), Math.min(r.rows - 1, Math.round(y / CELL)));
  let best: number | null = null;
  for (let k = 0; k < r.cols; k++) if (r.open[row * r.cols + k]) {
    const at = r.x0 + k * CELL;
    if (best === null || Math.abs(at - x) < Math.abs(best - x)) best = at;
  }
  return best;
}
