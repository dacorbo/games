// The road. The server has all of it. A driver's browser only ever has the piece around the car, so everything here
// works on roads with most of their samples missing.

export type Theme = 'farm' | 'coast' | 'moor' | 'pines';
export type Landmark = 'barn' | 'windmill' | 'lighthouse' | 'pond' | 'stones' | 'scarecrow' | 'tower' | 'caravan';
export type TrackDef = {
  name: string; tip: string; theme: Theme;
  /** Corners of the loop, in driving order: x east, y north, and how high. The line goes smoothly through them, starting at the first. */
  pts: [x: number, y: number, z?: number][];
  /** Narrow lanes that cut a corner. Each runs from the road to the road through these spots. */
  shortcuts: [x: number, y: number][][];
  /** Boost strips: how far around the lap (0 to 1) and how far right of the middle. */
  pads: [at: number, side: number][];
  landmarks: [kind: Landmark, x: number, y: number][];
};
export const defineTrack = (t: TrackDef) => t;

/** `s` is how far around the lap a spot counts as, even on a shortcut. */
export type Sample = { x: number; y: number; z: number; s: number };
export type Strip = { pts: (Sample | undefined)[]; half: number; shoulder: number; loop: boolean };
export type Pad = { x: number; y: number; m: number };
/** The road itself is strip 0; the rest are shortcuts. */
export type Road = { length: number; strips: Strip[]; pads: Pad[] };
export type Track = Road & { def: TrackDef; marks: { kind: Landmark; x: number; y: number }[] };

/** Metres between samples, and how wide things are from their middles. */
export const STEP = 3, HALF = 5, SHOULDER = 4, LANE = 2.6, LANE_SHOULDER = 1.2;
const strip = (pts: (Sample | undefined)[], loop: boolean): Strip => ({ pts, loop, half: loop ? HALF : LANE, shoulder: loop ? SHOULDER : LANE_SHOULDER });

export const wrap = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
export const mod = (a: number, n: number) => ((a % n) + n) % n;
/** How far from one spot on the lap to another, the short way. Negative is behind. */
export const gap = (from: number, to: number, length: number) => mod(to - from + length / 2, length) - length / 2;

const curve = (a: number, b: number, c: number, d: number, t: number) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
/** A smooth line through these, as evenly spaced spots. */
function smooth(pts: readonly (readonly [number, number, number])[], loop: boolean) {
  const at = (i: number) => (loop ? pts[mod(i, pts.length)] : pts[Math.max(0, Math.min(pts.length - 1, i))]);
  const fine: [number, number, number][] = [];
  for (let i = 0; i < (loop ? pts.length : pts.length - 1); i++) for (let k = 0; k < 60; k++) fine.push([0, 1, 2].map(n => curve(at(i - 1)[n], at(i)[n], at(i + 1)[n], at(i + 2)[n], k / 60)) as [number, number, number]);
  fine.push([...at(loop ? 0 : pts.length - 1)] as [number, number, number]);
  const far = [0];
  for (let i = 1; i < fine.length; i++) far.push(far[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]));
  const total = far.at(-1)!, n = Math.round(total / STEP), out: Sample[] = [];
  for (let k = 0, i = 1; k < (loop ? n : n + 1); k++) {
    const want = Math.min(total, (k * total) / n);
    while (i < fine.length - 1 && far[i] < want) i++;
    const f = (want - far[i - 1]) / (far[i] - far[i - 1] || 1), mix = (j: number) => fine[i - 1][j] + (fine[i][j] - fine[i - 1][j]) * f;
    out.push({ x: mix(0), y: mix(1), z: mix(2), s: want });
  }
  return { pts: out, length: total };
}

export function build(def: TrackDef, mirror = false): Track {
  const flip = mirror ? -1 : 1, line = smooth(def.pts.map(([x, y, z = 0]) => [x * flip, y, z] as const), true);
  const t: Track = { def, length: line.length, strips: [strip(line.pts, true)], pads: [], marks: def.landmarks.map(([kind, x, y]) => ({ kind, x: x * flip, y })) };
  for (const path of def.shortcuts) {
    const main: Road = { length: t.length, strips: [t.strips[0]], pads: [] };
    const lane = smooth(path.map(([x, y], i) => { const w = locate(main, x * flip, y)!; return i && i < path.length - 1 ? [x * flip, y, 0] as const : [w.cx, w.cy, w.z] as const; }), false).pts;
    // Where a lane runs over the road it matches it. In between, its height and its place in the lap change steadily.
    const over = lane.map(p => locate(main, p.x, p.y)!), on = (i: number) => over[i].d < HALF + 1.5;
    let a = 0, b = lane.length - 1;
    while (a < b && on(a)) a++;
    while (b > a && on(b)) b--;
    const A = over[Math.max(0, a - 1)], B = over[Math.min(lane.length - 1, b + 1)], span = gap(A.s, B.s, t.length);
    lane.forEach((p, i) => {
      const f = Math.max(0, Math.min(1, (i - a + 1) / (b - a + 2)));
      p.s = i < a || i > b ? over[i].s : mod(A.s + span * f, t.length); p.z = i < a || i > b ? over[i].z : A.z + (B.z - A.z) * f;
    });
    t.strips.push(strip(lane, false));
  }
  t.pads = def.pads.map(([at, side]) => { const p = spot(t, at * t.length); return { x: p.x + p.ty * side * flip, y: p.y - p.tx * side * flip, m: Math.atan2(p.tx, p.ty) }; });
  return t;
}

export type Where = { strip: number; i: number; f: number; d: number; side: number; cx: number; cy: number; tx: number; ty: number; z: number; slope: number; s: number; off: number };
/** The nearest bit of road. `side` is how far right of its middle, `off` how far past its edge. Null with no road in reach. */
export function locate(r: Road, x: number, y: number): Where | null {
  let off = Infinity, strip = -1, at = 0, part = 0;
  for (let k = 0; k < r.strips.length; k++) {
    const { pts, half, loop } = r.strips[k], n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      // Most samples are too far off to matter.
      if (!a || Math.abs(a.x - x) - STEP * 1.6 - half >= off || Math.abs(a.y - y) - STEP * 1.6 - half >= off) continue;
      const b = i < n - 1 ? pts[i + 1] : loop ? pts[0] : undefined;
      if (!b) continue;
      const dx = b.x - a.x, dy = b.y - a.y, f = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy))), ex = x - a.x - dx * f, ey = y - a.y - dy * f, o = Math.sqrt(ex * ex + ey * ey) - half;
      if (o < off) { off = o; strip = k; at = i; part = f; }
    }
  }
  if (strip < 0) return null;
  const st = r.strips[strip], a = st.pts[at]!, b = st.pts[(at + 1) % st.pts.length]!, f = part, dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy), tx = dx / len, ty = dy / len, cx = a.x + dx * f, cy = a.y + dy * f;
  return { strip, i: at, f, d: off + st.half, side: (x - cx) * ty - (y - cy) * tx, cx, cy, tx, ty, z: a.z + (b.z - a.z) * f, slope: (b.z - a.z) / len, s: mod(a.s + gap(a.s, b.s, r.length) * f, r.length), off };
}
/** The middle of the road (or of a lane) this far around the lap, and which way it heads. Needs the whole road. */
export function spot(r: Road, s: number, lane = 0) {
  const pts = r.strips[lane].pts as Sample[];
  let i: number;
  if (!lane) i = Math.floor((mod(s, r.length) / r.length) * pts.length) % pts.length;
  else for (i = 0; i < pts.length - 2 && gap(s, pts[i + 1].s, r.length) < 0;) i++;
  const a = pts[i], b = pts[(i + 1) % pts.length], f = Math.max(0, Math.min(1, gap(a.s, s, r.length) / (gap(a.s, b.s, r.length) || 1))), len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f, tx: (b.x - a.x) / len, ty: (b.y - a.y) / len };
}
/** How sharply it bends there: 1 over the radius, positive to the right. */
export function bend(r: Road, s: number, lane = 0) {
  const a = spot(r, s - 5, lane), b = spot(r, s + 5, lane);
  return wrap(Math.atan2(b.tx, b.ty) - Math.atan2(a.tx, a.ty)) / Math.max(4, Math.hypot(b.x - a.x, b.y - a.y));
}
const known = new WeakMap<Road, { from: number; to: number }[]>();
/** Where on the lap a lane leaves the road, and where it comes back. Needs the whole road. */
export function ends(r: Road, lane: number) {
  let list = known.get(r);
  if (!list) known.set(r, list = r.strips.map((_, i) => span(r, i)));
  return list[lane];
}
const span = (r: Road, lane: number) => { const p = r.strips[lane].pts as Sample[], m = (q: Sample) => { const w = locate({ ...r, strips: [r.strips[0]] }, q.x, q.y)!; return w.s; }; return { from: m(p[0]), to: m(p.at(-1)!) }; };

// ---- the piece of road a driver can see ----
/** [strip, sample, x, y, z, s] */
export type Piece = [number, number, number, number, number, number];
/** How far back the mirror shows. */
export const BEHIND = 18;
/** Whether someone driving this way through fog this thick can see that spot, ahead or in the mirror. */
export const inSight = (x: number, y: number, m: number, sight: number, px: number, py: number) =>
  Math.hypot(px - x, py - y) <= sight && (px - x) * Math.sin(m) + (py - y) * Math.cos(m) > -BEHIND;
export function glimpse(r: Road, x: number, y: number, m: number, sight: number): Piece[] {
  const n = (v: number) => Math.round(v * 100) / 100, out: Piece[] = [];
  r.strips.forEach((st, k) => st.pts.forEach((p, i) => { if (p && inSight(x, y, m, sight, p.x, p.y)) out.push([k, i, n(p.x), n(p.y), n(p.z), n(p.s)]); }));
  return out;
}
/** A road made of only those pieces. `sizes` says how long each strip's list is. */
export function partial(length: number, count: number, pieces: Piece[], pads: Pad[]): Road {
  const strips: Strip[] = [];
  for (const [k, i, x, y, z, s] of pieces) { while (strips.length <= k) strips.push(strip([], !strips.length)); strips[k].pts[i] = { x, y, z, s }; }
  if (!strips.length) strips.push(strip([], true));
  strips[0].pts.length = count;
  return { length, strips, pads };
}
/** Everything, for the navigator. */
export type Chart = { theme: Theme; length: number; strips: { pts: [number, number][]; half: number; loop: boolean }[]; pads: Pad[]; marks: Track['marks'] };
export const chart = (t: Track): Chart => {
  const n = (v: number) => Math.round(v * 10) / 10;
  return { theme: t.def.theme, length: t.length, strips: t.strips.map(s => ({ pts: (s.pts as Sample[]).map(p => [n(p.x), n(p.y)]), half: s.half, loop: s.loop })), pads: t.pads, marks: t.marks };
};
