// A map as plain data, and fast questions about it for both the server and the browser. x is east, y up, z south.
import type { Surroundings } from './surroundings.ts';

/** An axis-aligned box. Unless flagged it stops players, balls and sight. */
export type Box = {
  x0: number; y0: number; z0: number; x1: number; y1: number; z1: number;
  c: string;
  /** Only drawn: nothing touches it. */
  deco?: boolean;
  /** Stops players, but balls and sight go through. */
  see?: boolean;
  /** Not meant to be stood on (roofs, treetops, wall tops), so nav doesn't mind if nobody can get there. */
  off?: boolean;
  /** Not drawn. */
  hide?: boolean;
  /** Drawn at full brightness. */
  glow?: boolean;
  /** Turned about its centre, in radians, when drawn. Decoration only. */
  rx?: number; ry?: number; rz?: number;
};
/** Columns one metre square, row by row from the northwest corner: index (z + d/2) * w + (x + w/2). The cap is the top CAP metres. */
export type Terrain = { w: number; d: number; h: Float64Array; cap: string[]; soil: string[]; /** How the land lay before anything was dug, on a map with hills. Without it that is flat at 0. */ lie?: Float64Array };
/** Soil is drawn from the cap down to BEDROCK. */
export const CAP = 0.35, BEDROCK = -8;
/** The space you climb in: just in front of the rungs, which face along (nx, nz). Walk at them to climb. `y1` is the top floor. */
export type Ladder = { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; nx: number; nz: number };
/** `y` is the surface. */
export type Water = { x0: number; z0: number; x1: number; z1: number; y: number };
/** `night` is a lantern, lit only then. */
export type Lamp = { x: number; y: number; z: number; i: number; night?: boolean };
/** The foot of a pole. The browser draws them. `hill` takes the holder's colour, the rest wear `c`. */
export type Flag = { x: number; y: number; z: number; c: string; hill?: boolean };
/** A rectangle on the floor at y: feet within it and from 0.5 below to `h` above count. */
export type Zone = { x: number; y: number; z: number; w: number; d: number; h: number };
/** Somewhere to come in, and the way to look. */
export type Place = { x: number; y: number; z: number; yaw: number };
/** Side 0 is red's, 1 is blue's. */
export type Spawn = Place & { side: 0 | 1 };
/** Where a side's flag stands. */
export type Stand = { x: number; y: number; z: number; side: 0 | 1 };
/** Where the helicopter lands. */
export type Pad = { x: number; y: number; z: number };
/** A side's spawn building, as the middle of its walls. Only they may go in, and no paint gets in or out. Without teams it is open to all, and nobody starts there. */
export type Base = { side: 0 | 1; x0: number; z0: number; x1: number; z1: number; y0: number; y1: number };
export type Palette = { sky: string; fog: string; ground: string; sun: string; hemiSky: string; hemiGround: string };
/** Beyond the fence, for looks: one of the surroundings (land.ts), or if there is none, trees of scale k on a flat meadow, and clouds. */
export type Backdrop = { trees: { x: number; z: number; k: number }[]; clouds: { x: number; y: number; z: number; k: number }[]; land?: Surroundings; ground: readonly [string, string] };
export type WorldData = {
  name: string; w: number; d: number;
  terrain: Terrain; boxes: Box[]; ladders: Ladder[]; water: Water[]; lamps: Lamp[]; flags: Flag[];
  zone: Zone; spawns: Spawn[]; /** Where everyone comes in without teams: all over the map, outdoors. */ scattered: Place[]; bases: Base[]; stands: Stand[]; pads: Pad[]; palette: Palette; backdrop: Backdrop;
  /** The highest the helicopter goes. */
  ceiling: number;
};
/** Boxes by the one metre column they touch: ids[start[c]] to ids[start[c + 1] - 1]. `b` holds x0 y0 z0 x1 y1 z1 for each, and decoration isn't in it. */
type Grid = { start: Int32Array; ids: Int32Array; b: Float64Array; see: Uint8Array };
export type World = WorldData & { grid: Grid };

const EPS = 1e-6;
const lim = (n: number, hi: number) => (n < 0 ? 0 : n > hi ? hi : n);

export function indexWorld(data: WorldData): World {
  const { w, d, boxes } = data, n = boxes.length, start = new Int32Array(w * d + 1), b = new Float64Array(n * 6), see = new Uint8Array(n);
  const each = (i: number, f: (c: number) => void) => {
    const q = boxes[i];
    if (q.deco) return;
    const x0 = Math.floor(q.x0 + w / 2 - 0.01), x1 = Math.floor(q.x1 + w / 2 + 0.01), z0 = Math.floor(q.z0 + d / 2 - 0.01), z1 = Math.floor(q.z1 + d / 2 + 0.01);
    for (let z = Math.max(0, z0); z <= Math.min(d - 1, z1); z++) for (let x = Math.max(0, x0); x <= Math.min(w - 1, x1); x++) f(z * w + x);
  };
  boxes.forEach((q, i) => { b.set([q.x0, q.y0, q.z0, q.x1, q.y1, q.z1], i * 6); see[i] = q.see ? 1 : 0; each(i, c => start[c + 1]++); });
  for (let c = 0; c < w * d; c++) start[c + 1] += start[c];
  const ids = new Int32Array(start[w * d]), at = start.slice();
  for (let i = 0; i < n; i++) each(i, c => { ids[at[c]++] = i; });
  return { ...data, grid: { start, ids, b, see } };
}

/** Height of the bare ground, ignoring boxes. Flat at 0 outside. */
export function groundAt(w: World, x: number, z: number): number {
  const i = Math.floor(x + w.w / 2), k = Math.floor(z + w.d / 2);
  return i < 0 || k < 0 || i >= w.w || k >= w.d ? 0 : w.terrain.h[k * w.w + i];
}

/** How the land lies there, whatever is dug in it. What is upstairs or underground is so by this. */
export function lieAt(w: World, x: number, z: number): number {
  const { lie } = w.terrain, i = Math.floor(x + w.w / 2), k = Math.floor(z + w.d / 2);
  return !lie || i < 0 || k < 0 || i >= w.w || k >= w.d ? 0 : lie[k * w.w + i];
}
/** A map for large teams, with far to go. */
export const isLarge = (w: { w: number; d: number }) => w.w * w.d > 40_000;

/** Whether anything that stops players reaches into this box. Touching doesn't count. */
export function overlaps(w: World, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean {
  x0 += EPS; y0 += EPS; z0 += EPS; x1 -= EPS; y1 -= EPS; z1 -= EPS;
  const { start, ids, b } = w.grid, hw = w.w / 2, hd = w.d / 2, h = w.terrain.h;
  const i0 = lim(Math.floor(x0 + hw), w.w - 1), i1 = lim(Math.floor(x1 + hw), w.w - 1), k0 = lim(Math.floor(z0 + hd), w.d - 1), k1 = lim(Math.floor(z1 + hd), w.d - 1);
  for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) {
    const c = k * w.w + i;
    if (y0 < h[c]) return true;
    for (let j = start[c]; j < start[c + 1]; j++) {
      const o = ids[j] * 6;
      if (x0 < b[o + 3] && x1 > b[o] && y0 < b[o + 4] && y1 > b[o + 1] && z0 < b[o + 5] && z1 > b[o + 2]) return true;
    }
  }
  return false;
}

/** How far a box can slide along an axis (0 x, 1 y, 2 z) before something that stops players is in the way. Whatever it is already inside is ignored. */
export function slide(w: World, axis: 0 | 1 | 2, d: number, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): number {
  if (!d) return 0;
  const { start, ids, b } = w.grid, hw = w.w / 2, hd = w.d / 2, h = w.terrain.h;
  const lo = axis === 0 ? x0 : axis === 1 ? y0 : z0, hi = axis === 0 ? x1 : axis === 1 ? y1 : z1;
  const i0 = lim(Math.floor(x0 + hw + (axis === 0 ? Math.min(d, 0) : 0)), w.w - 1), i1 = lim(Math.floor(x1 + hw + (axis === 0 ? Math.max(d, 0) : 0)), w.w - 1);
  const k0 = lim(Math.floor(z0 + hd + (axis === 2 ? Math.min(d, 0) : 0)), w.d - 1), k1 = lim(Math.floor(z1 + hd + (axis === 2 ? Math.max(d, 0) : 0)), w.d - 1);
  const test = (bx0: number, by0: number, bz0: number, bx1: number, by1: number, bz1: number) => {
    if (axis !== 0 && (x0 >= bx1 - EPS || x1 <= bx0 + EPS)) return;
    if (axis !== 1 && (y0 >= by1 - EPS || y1 <= by0 + EPS)) return;
    if (axis !== 2 && (z0 >= bz1 - EPS || z1 <= bz0 + EPS)) return;
    const a = axis === 0 ? bx0 : axis === 1 ? by0 : bz0, e = axis === 0 ? bx1 : axis === 1 ? by1 : bz1;
    if (d > 0) { const gap = a - hi; if (gap >= -EPS && gap < d) d = Math.max(0, gap); }
    else { const gap = e - lo; if (gap <= EPS && gap > d) d = Math.min(0, gap); }
  };
  for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) {
    const c = k * w.w + i;
    test(i - hw, -1e9, k - hd, i + 1 - hw, h[c], k + 1 - hd);
    for (let j = start[c]; j < start[c + 1]; j++) { const o = ids[j] * 6; test(b[o], b[o + 1], b[o + 2], b[o + 3], b[o + 4], b[o + 5]); }
    if (!d) return 0;
  }
  return d;
}

/** `box` is an index into boxes, or -1 for the ground. The normal points back out of what was hit. */
export type Hit = { x: number; y: number; z: number; nx: number; ny: number; nz: number; dist: number; box: number };

/** The first thing that stops balls and sight along a ray, whose direction must be of length 1. */
export function cast(w: World, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number): Hit | null {
  const { start, ids, b, see } = w.grid, hw = w.w / 2, hd = w.d / 2, h = w.terrain.h;
  let best = max, axis = -1, sign = 0, box = -2;
  // Where it enters and leaves the map.
  let t = 0, end = max, face = -1;
  const ix = 1 / dx, iz = 1 / dz, iy = 1 / dy;
  if (dx) { let a = (-hw - ox) * ix, e = (hw - ox) * ix; if (a > e) [a, e] = [e, a]; if (a > t) { t = a; face = 0; } if (e < end) end = e; } else if (ox < -hw || ox > hw) end = -1;
  if (dz) { let a = (-hd - oz) * iz, e = (hd - oz) * iz; if (a > e) [a, e] = [e, a]; if (a > t) { t = a; face = 2; } if (e < end) end = e; } else if (oz < -hd || oz > hd) end = -1;
  const inside = t < end;
  // The meadow outside is flat at 0.
  if (dy < 0 && oy >= 0) {
    const g = -oy * iy;
    if (g < best && (!inside || g < t || g > end)) { best = g; axis = 1; sign = 1; box = -1; }
  }
  if (inside) {
    let i = lim(Math.floor(ox + dx * t + hw), w.w - 1), k = lim(Math.floor(oz + dz * t + hd), w.d - 1);
    const si = dx > 0 ? 1 : -1, sk = dz > 0 ? 1 : -1;
    let tx = dx ? (i + (dx > 0 ? 1 : 0) - hw - ox) * ix : Infinity, tz = dz ? (k + (dz > 0 ? 1 : 0) - hd - oz) * iz : Infinity;
    while (t < best) {
      const out = Math.min(tx, tz, end), c = k * w.w + i, top = h[c], y = oy + dy * t;
      if (y < top) { best = t; axis = face < 0 ? 1 : face; sign = axis === 1 ? 1 : axis === 0 ? -si : -sk; box = -1; }
      else if (dy < 0) { const g = (top - oy) * iy; if (g <= out && g < best) { best = g; axis = 1; sign = 1; box = -1; } }
      for (let j = start[c]; j < start[c + 1]; j++) {
        const id = ids[j], o = id * 6;
        if (see[id]) continue;
        let n = -Infinity, f = Infinity, a = 1;
        if (dx) { const p = (b[o] - ox) * ix, q = (b[o + 3] - ox) * ix; n = p < q ? p : q; f = p < q ? q : p; a = 0; } else if (ox < b[o] || ox >= b[o + 3]) continue;
        if (dy) { const p = (b[o + 1] - oy) * iy, q = (b[o + 4] - oy) * iy, m = p < q ? p : q, e = p < q ? q : p; if (m > n) { n = m; a = 1; } if (e < f) f = e; } else if (oy < b[o + 1] || oy >= b[o + 4]) continue;
        if (dz) { const p = (b[o + 2] - oz) * iz, q = (b[o + 5] - oz) * iz, m = p < q ? p : q, e = p < q ? q : p; if (m > n) { n = m; a = 2; } if (e < f) f = e; } else if (oz < b[o + 2] || oz >= b[o + 5]) continue;
        if (n >= f || f <= 0) continue;
        if (n < 0) n = 0;
        if (n < best) { best = n; axis = a; sign = (a === 0 ? dx : a === 1 ? dy : dz) > 0 ? -1 : 1; box = id; }
      }
      if (best <= out || out >= end) break;
      t = out;
      if (tx <= tz) { i += si; tx += Math.abs(ix); face = 0; } else { k += sk; tz += Math.abs(iz); face = 2; }
      if (i < 0 || k < 0 || i >= w.w || k >= w.d) break;
    }
  }
  return box === -2 ? null : { x: ox + dx * best, y: oy + dy * best, z: oz + dz * best, nx: axis === 0 ? sign : 0, ny: axis === 1 ? sign : 0, nz: axis === 2 ? sign : 0, dist: best, box };
}
/** The first thing in the way from one point to another. */
export function segment(w: World, ax: number, ay: number, az: number, bx: number, by: number, bz: number): Hit | null {
  const x = bx - ax, y = by - ay, z = bz - az, l = Math.sqrt(x * x + y * y + z * z);
  return l < 1e-9 ? null : cast(w, ax, ay, az, x / l, y / l, z / l, l);
}
export const sees = (w: World, ax: number, ay: number, az: number, bx: number, by: number, bz: number) => !segment(w, ax, ay, az, bx, by, bz);

/** The ladder these feet could climb, if any. */
export function ladderAt(w: World, x: number, y: number, z: number, half: number): Ladder | null {
  for (const l of w.ladders) {
    // Their middle must be in line with the rungs, and their body close against them.
    const r = l.nx ? x + half > l.x0 && x - half < l.x1 && z > l.z0 && z < l.z1 : z + half > l.z0 && z - half < l.z1 && x > l.x0 && x < l.x1;
    if (r && y + 1 > l.y0 && y < l.y1) return l;
  }
  return null;
}
/** How deep the water is at these feet. */
export function wadeDepth(w: World, x: number, y: number, z: number): number {
  for (const q of w.water) if (x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1 && y < q.y && groundAt(w, x, z) < q.y && y > q.y - 1.5) return q.y - y;
  return 0;
}
/** The base these feet are in, if any. */
export const baseAt = (w: World, x: number, y: number, z: number): Base | undefined => w.bases.find(q => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1 && y > q.y0 - 0.5 && y < q.y1);
/** Whether somewhere is within `far` metres of a base a side is kept out of, at any height. */
export const nearBase = (w: World, side: number, x: number, z: number, far: number) => side >= 0 && w.bases.some(q => q.side !== side && Math.hypot(Math.max(q.x0 - x, 0, x - q.x1), Math.max(q.z0 - z, 0, z - q.z1)) < far);
/** How far along a line, 0 to 1, it first goes into or out of a base. Infinity if it doesn't. */
export function crosses(w: World, x: number, y: number, z: number, dx: number, dy: number, dz: number): number {
  let best = Infinity;
  for (const q of w.bases) {
    let a = -Infinity, e = Infinity;
    for (const [o, d, lo, hi] of [[x, dx, q.x0, q.x1], [y, dy, q.y0, q.y1], [z, dz, q.z0, q.z1]]) {
      if (!d) { if (o <= lo || o >= hi) e = -Infinity; continue; }
      const p = (lo - o) / d, r = (hi - o) / d;
      a = Math.max(a, Math.min(p, r)); e = Math.min(e, Math.max(p, r));
    }
    if (a >= e) continue;
    const t = a >= 0 ? a : e;
    // Starting on the very edge and heading away isn't crossing it.
    if (t >= 0 && t <= 1 && !(t === e && e < 1e-9)) best = Math.min(best, t);
  }
  return best;
}
export const inZone = (q: Zone, x: number, y: number, z: number) => Math.abs(x - q.x) <= q.w / 2 && Math.abs(z - q.z) <= q.d / 2 && y > q.y - 0.5 && y < q.y + q.h;
