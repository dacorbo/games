// The sums behind the editors for lines of points, openings in walls and gaps in railings (points.tsx and walls.tsx), kept apart from the page so they can be tested.
// Every change here gives back a new list and keeps to what the piece can build: never fewer points than it needs, never an opening out of its wall.
import { FLOOR, door, spin, win, type Opening, type Side } from '../kit.ts';
import type { Placed } from '../level.ts';
import { round } from './doc.ts';

export type Pt = [x: number, z: number];
export type Gap = [side: Side, at: number, w: number];
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

// ---- Points

/** What a line of points must keep to. `eastward`: each point is no further west than the one before, as the creek builds from west to east. */
export type PointRule = { min: number; step: number; eastward: boolean };
/** The creek needs two points or more, going west to east in its own frame, on whole metres since it digs. */
export const pointRule = (piece: string, digs: boolean): PointRule => ({ min: 2, step: digs ? 1 : 0.1, eastward: piece === 'creek' });
export const isPoints = (v: unknown): v is Pt[] => Array.isArray(v) && v.length >= 2 && v.every(p => Array.isArray(p) && p.length === 2 && p.every(fin));
const snapTo = (v: number, step: number) => round(Math.round(v / step) * step);

/** A point of a piece's line, on the map. Points are in the piece's own frame: turned with it, and from where it stands. */
export function toMap(p: Placed, [x, z]: Pt): Pt { const [a, b] = spin(x, z, ((p.turn ?? 0) % 4 + 4) % 4); return [p.x + a, p.z + b]; }
/** A point on the map, in a piece's own frame. */
export function toLocal(p: Placed, x: number, z: number): Pt { return spin(x - p.x, z - p.z, (4 - ((p.turn ?? 0) % 4 + 4) % 4) % 4); }

/** Moves point `i`, on the rule's step and, if eastward, between its neighbours. */
export function movePoint(pts: Pt[], i: number, [x, z]: Pt, r: PointRule): Pt[] {
  if (i < 0 || i >= pts.length || !fin(x) || !fin(z)) return pts;
  let nx = snapTo(x, r.step);
  const nz = snapTo(z, r.step);
  if (r.eastward) nx = clamp(nx, i > 0 ? pts[i - 1][0] : -Infinity, i < pts.length - 1 ? pts[i + 1][0] : Infinity);
  if (nx === pts[i][0] && nz === pts[i][1]) return pts;
  return pts.map((p, j) => (j === i ? [nx, nz] : p));
}
/** A new point after point `i`: at `at` if given, else halfway to the next, or past the end as far as the last step went. */
export function insertPoint(pts: Pt[], i: number, r: PointRule, at?: Pt): Pt[] {
  if (i < 0 || i >= pts.length) return pts;
  const a = pts[i], b = pts[i + 1], prev = pts[i - 1];
  const want: Pt = at ?? (b ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : prev ? [a[0] + (a[0] - prev[0]) / 2, a[1] + (a[1] - prev[1]) / 2] : [a[0] + 4, a[1]]);
  let x = snapTo(want[0], r.step);
  const z = snapTo(want[1], r.step);
  if (r.eastward) x = clamp(x, a[0], b ? b[0] : Infinity);
  if (!b && r.eastward && x === a[0]) x = round(a[0] + Math.max(r.step, 1));
  return [...pts.slice(0, i + 1), [x, z], ...pts.slice(i + 1)];
}
/** Takes point `i` out, unless that would leave fewer than the piece needs. */
export const removePoint = (pts: Pt[], i: number, r: PointRule): Pt[] => (pts.length <= r.min || i < 0 || i >= pts.length ? pts : pts.filter((_, j) => j !== i));

// ---- Openings

/** One wall, as a field of openings is cut into it: its length, height, and how far from its middle an opening may reach (inside the corner posts).
 * `outside` is the side it faces, in the piece's frame; `note` says why its openings aren't used as it stands; `derived` is what `null` gives. */
export type Wall = { l: number; h: number; half: number; outside: Side; note?: string; derived?: Opening[] };
const HOUSE: Record<string, [Side, string | null]> = { n: ['n', null], e: ['e', null], s: ['s', null], west: ['w', null], upN: ['n', 'n'], upE: ['e', 'e'], upS: ['s', 's'], upWest: ['w', 'west'] };
const OF = (v: Record<string, unknown>, k: string, or: number) => (fin(v[k]) ? v[k] as number : or);
/** The wall a field of openings is in, from the piece and its other fields, or null if that can't be known. */
export function wallOf(piece: string, field: string, v: Record<string, unknown>): Wall | null {
  if ('storeys' in v && 'roof' in v && field in HOUSE) {
    // kit.ts house(): north and south walls run the full width, east and west between them; corner posts reach 0.45 in from each end.
    const [side, below] = HOUSE[field], across = side === 'n' || side === 's', w = OF(v, 'w', 7), d = OF(v, 'd', 6), fl = OF(v, 'storeys', 1), flat = v.roof === 'flat';
    const l = across ? w : d - 0.8, half = (across ? w : d) / 2 - 0.45, up = below !== null;
    const h = flat && (up || fl === 1) ? FLOOR - 0.3 : FLOOR;
    const under = up && Array.isArray(v[below]) ? (v[below] as Opening[]).filter(o => Array.isArray(o) && fin(o[0])).map(o => win(o[0])) : undefined;
    return { l, h, half, outside: side, note: up && fl < 2 ? 'Only used with two storeys or more.' : undefined, derived: under };
  }
  if (piece === 'wall' && field === 'holes') { const l = OF(v, 'l', 6); return { l, h: OF(v, 'h', 3), half: l / 2, outside: 's' }; }
  if (piece === 'castle-wall' && field === 'holes') { const l = OF(v, 'l', 12); return { l, h: 4, half: l / 2, outside: 's' }; }
  return null;
}
export const isOpenings = (v: unknown): v is Opening[] => Array.isArray(v) && v.every(o => Array.isArray(o) && o.length === 4 && o.every(fin));
/** Narrowest opening, and the least wall above or below one that still builds as a lintel or sill. */
export const THIN = 0.3;
/** An opening made to fit its wall: wide enough, no wider than the wall, inside it, and between its foot and its top. Without a wall, only made sensible. */
export function fitOpening([at, w, y0, y1]: Opening, wall: Wall | null): Opening {
  const half = wall?.half ?? Infinity, h = wall?.h ?? Infinity;
  const nw = clamp(w, THIN, Math.max(THIN, half * 2)), na = clamp(at, -half + nw / 2, half - nw / 2);
  const ny0 = clamp(y0, 0, h - THIN), ny1 = clamp(y1, ny0 + THIN, h);
  return [round(Number.isFinite(na) ? na : at), round(nw), round(ny0), round(ny1)];
}
/** Door or window, as the quick choice shows it: whatever reaches the floor is a door. */
export const kindOf = (o: Opening): 'door' | 'window' => (o[2] <= 0 ? 'door' : 'window');
/** The usual door or window at the same place, fitted to the wall. */
export const reshape = (o: Opening, k: 'door' | 'window', wall: Wall | null) => fitOpening(k === 'door' ? door(o[0]) : win(o[0]), wall);
/** Where a new opening of width `w` fits without touching the others, as near the middle as it can; null if nowhere. Without a wall, past the last. */
export function freeSpot(ops: Opening[], w: number, wall: Wall | null): number | null {
  if (!wall) return round(ops.reduce((m, o) => Math.max(m, o[0] + o[1] / 2 + 0.3 + w / 2), 0));
  const free = (a: number) => Math.abs(a) + w / 2 <= wall.half + 1e-9 && ops.every(o => Math.abs(a - o[0]) >= (w + o[1]) / 2 + 0.3);
  for (let i = 0; i <= wall.half * 10; i++) for (const a of [i / 10, -i / 10]) if (free(a)) return round(a);
  return null;
}
/** What would build oddly: openings overlapping, or out of the wall it is now. In words, by number from 1. */
export function openingTrouble(ops: Opening[], wall: Wall | null): string[] {
  const out: string[] = [], s = ops.map((o, i) => ({ o, i })).sort((a, b) => a.o[0] - b.o[0]);
  for (let j = 1; j < s.length; j++) if (s[j - 1].o[0] + s[j - 1].o[1] / 2 > s[j].o[0] - s[j].o[1] / 2 + 1e-6) out.push(`${s[j - 1].i + 1} and ${s[j].i + 1} overlap.`);
  if (wall) ops.forEach((o, i) => { if (Math.abs(o[0]) + o[1] / 2 > wall.half + 1e-6 || o[3] > wall.h + 1e-6) out.push(`${i + 1} doesn’t fit the wall.`); });
  return out;
}

// ---- Gaps

/** A railing round a rectangle: its size in the piece's frame and its thickness. Sides n and s run along w, e and w along d less the posts. */
export type Rail = { w: number; d: number; t: number; note?: string; fixed?: Gap[] };
export function railOf(piece: string, v: Record<string, unknown>): Rail | null {
  if ('storeys' in v && 'roof' in v) return { w: OF(v, 'w', 7), d: OF(v, 'd', 6), t: 0.3, note: v.roof === 'flat' ? undefined : 'Only a flat roof has a railing.' };
  if (piece === 'railing-round') return { w: OF(v, 'w', 5), d: OF(v, 'd', 4), t: 0.16 };
  if (piece === 'treehouse') return { w: 5, d: 5, t: 0.16, note: 'It always has a way in to the south.', fixed: [['s', 0, 1.4]] };
  return null;
}
export const sideLength = (r: Rail, s: Side) => (s === 'n' || s === 's' ? r.w : r.d - r.t * 2);
export const isGaps = (v: unknown): v is Gap[] => Array.isArray(v) && v.every(g => Array.isArray(g) && g.length === 3 && ['n', 'e', 's', 'w'].includes(g[0]) && fin(g[1]) && fin(g[2]));
/** A gap made to lie on its side: some width, no wider than the side, and inside it. */
export function fitGap([s, at, w]: Gap, rail: Rail | null): Gap {
  const half = rail ? sideLength(rail, s) / 2 : Infinity, nw = clamp(w, 0.2, Math.max(0.2, half * 2));
  return [s, round(clamp(at, -half + nw / 2, half - nw / 2)), round(nw)];
}
