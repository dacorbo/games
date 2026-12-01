// Building a level for the editor, and the shape of each piece on the plan. No page here, so it can be tested.
// `build` is buildLevel (level.ts) step for step, but carries on past a piece that fails, says which, and notes what each piece stood on.
// A piece's shape comes from building it alone in a scratch Kit, so it follows the piece's own code and moves at once while dragged.
import { Kit, SUNNY, spin, type Rect } from '../kit.ts';
import type { Level, Placed } from '../level.ts';
import { pieceOf, type Piece } from '../pieces/index.ts';
import type { World } from '../world.ts';

const known = (id: string): Piece | undefined => { try { return pieceOf(id); } catch { return undefined; } };

export type Built = {
  /** The level this was built from. */
  level: Level;
  /** Null if the level couldn't be built at all. */
  world: World | null;
  /** What each piece was put down on, by its place in the level; NaN for one that wasn't built. */
  ys: number[];
  /** What went wrong while building, in words. */
  errors: string[];
  /** How long it took. */
  ms: number;
};
/** Builds a level as the game would, as far as it can. */
export function build(l: Level): Built {
  const t = performance.now(), errors: string[] = [], ys = l.pieces.map(() => NaN);
  const { name, w, d, ground, soil, lining, palette } = l;
  let k: Kit;
  try { k = new Kit({ name, w, d, ground: ground as [string, string] | undefined, soil, lining, palette: { ...SUNNY, ...palette } }); }
  catch (e) { return { level: l, world: null, ys, errors: [(e as Error).message], ms: performance.now() - t }; }
  const all = l.pieces.map((p, i) => ({ p, i, q: known(p.piece) })).filter(a => a.q).sort((a, b) => a.q!.phase - b.q!.phase);
  for (const { p, i, q } of all) {
    const y = p.y ?? (q!.digs ? 0 : k.surface(p.x, p.z) + q!.y), n = k.boxes.length;
    try { k.placed(p.x, y, p.z, p.turn ?? 0, () => q!.build(k, p.set)); ys[i] = y; }
    catch (e) { k.boxes.length = n; errors.push(`${p.piece} at ${p.x}, ${p.z} can’t be built: ${(e as Error).message}`); }
  }
  // A level without its hill is still drawn; faults() says what is missing.
  if (!(k as unknown as { hill: unknown }).hill) (k as unknown as { hill: unknown }).hill = { x: 0, y: -99, z: 0, w: 0, d: 0, h: 0 };
  let world: World | null = null;
  try { world = k.done(); } catch (e) { errors.push((e as Error).message); }
  return { level: l, world, ys, errors, ms: performance.now() - t };
}

/** What a piece covers on the plan, as built round 0, 0 unturned: rectangles, their bounds, and how far down and up it goes from what it stands on. */
export type Shape = { rects: Rect[]; box: Rect; y0: number; y1: number; points: [number, number][] };
const shapes = new Map<string, Shape>();
type Inside = { h: Float64Array; skin: unknown[]; dug: unknown[]; roofed: unknown[] };

/** The shape of a piece with these fields set. Remembered, so only the first of each costs anything. */
export function shapeOf(id: string, set?: Record<string, unknown>): Shape {
  const key = id + JSON.stringify(set ?? {}), was = shapes.get(key);
  if (was) return was;
  const q = known(id), s = q ? measure(q, set) : { rects: [[-0.5, -0.5, 0.5, 0.5]] as Rect[], box: [-0.5, -0.5, 0.5, 0.5] as Rect, y0: 0, y1: 1, points: [] };
  if (shapes.size > 4000) shapes.clear();
  shapes.set(key, s);
  return s;
}
function measure(q: Piece, set?: Record<string, unknown>): Shape {
  // Big enough for what its fields ask for, so nothing it digs falls off the edge.
  let far = 8;
  const look = (v: unknown): void => { if (typeof v === 'number') far = Math.max(far, Math.abs(v)); else if (Array.isArray(v)) v.forEach(look); };
  for (const [k, f] of Object.entries(q.fields)) look(set && k in set ? set[k] : f.is);
  const size = Math.min(512, 2 * Math.ceil(far + 24)), k = new Kit({ name: 'scratch', w: size, d: size }), opened: Rect[] = [];
  const unroof = k.unroof.bind(k);
  k.unroof = (x0, z0, x1, z1) => { opened.push([x0, z0, x1, z1]); unroof(x0, z0, x1, z1); };
  try { k.placed(0, 0, 0, 0, () => q.build(k, set)); } catch { /* a piece that can't be built alone, such as a hatch, still has what it made */ }
  const rects: Rect[] = [...opened], points: [number, number][] = [];
  let y0 = 0, y1 = 0;
  for (const b of [...k.boxes, ...k.ladders, ...k.waters.map(w => ({ ...w, y0: w.y, y1: w.y })), ...k.bases]) {
    if ((b as { hide?: boolean }).hide && q.layer !== 'marker') continue;
    rects.push([b.x0, b.z0, b.x1, b.z1]); y0 = Math.min(y0, b.y0); y1 = Math.max(y1, b.y1);
  }
  for (const p of [...k.lamps, ...k.flags, ...k.spawns, ...k.scattered, ...k.stands]) { points.push([p.x, p.z]); rects.push([p.x - 0.5, p.z - 0.5, p.x + 0.5, p.z + 0.5]); y1 = Math.max(y1, p.y + 0.5); }
  const zone = (k as unknown as { hill: { x: number; z: number; w: number; d: number } | null }).hill;
  if (zone) rects.push([zone.x - zone.w / 2, zone.z - zone.d / 2, zone.x + zone.w / 2, zone.z + zone.d / 2]);
  // Ground it dug, coloured or roofed, merged along each row.
  const g = k as unknown as Inside, half = size / 2;
  for (let z = 0; z < size; z++) for (let x = 0; x < size;) {
    const c = z * size + x, on = (c: number) => g.h[c] !== 0 || g.skin[c] !== undefined || g.dug[c] !== undefined || g.roofed[c] !== undefined;
    if (!on(c)) { x++; continue; }
    let e = x + 1;
    while (e < size && on(z * size + e)) e++;
    for (let i = x; i < e; i++) y0 = Math.min(y0, g.h[z * size + i]), y1 = Math.max(y1, g.h[z * size + i]);
    rects.push([x - half, z - half, e - half, z + 1 - half]);
    x = e;
  }
  if (!rects.length) rects.push([-0.5, -0.5, 0.5, 0.5]);
  const box: Rect = [Math.min(...rects.map(r => r[0])), Math.min(...rects.map(r => r[1])), Math.max(...rects.map(r => r[2])), Math.max(...rects.map(r => r[3]))];
  return { rects: merge(rects), box, y0, y1, points };
}
/** Drops rectangles inside others, so hit tests and outlines stay quick. */
function merge(rs: Rect[]): Rect[] {
  const big = rs.map(r => ({ r, a: (r[2] - r[0]) * (r[3] - r[1]) })).sort((p, q) => q.a - p.a), out: Rect[] = [];
  for (const { r } of big) if (!out.some(o => o[0] <= r[0] + 1e-6 && o[1] <= r[1] + 1e-6 && o[2] >= r[2] - 1e-6 && o[3] >= r[3] - 1e-6)) out.push(r);
  return out.length > 400 ? out.slice(0, 400) : out;
}
/** A rectangle of a shape, turned and put where a piece is. */
export function place(r: Rect, p: Pick<Placed, 'x' | 'z' | 'turn'>): Rect {
  const q = ((p.turn ?? 0) % 4 + 4) % 4, [ax, az] = spin(r[0], r[1], q), [bx, bz] = spin(r[2], r[3], q);
  return [p.x + Math.min(ax, bx), p.z + Math.min(az, bz), p.x + Math.max(ax, bx), p.z + Math.max(az, bz)];
}
