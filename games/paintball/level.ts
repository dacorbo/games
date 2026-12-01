// A level as a file: a list of pieces and where they stand. Anything that writes these must keep to `Level`.
import { Kit, SUNNY, type KitOptions } from './kit.ts';
import { pieceOf } from './pieces/index.ts';
import { PLACES, type Surroundings } from './surroundings.ts';
import type { World } from './world.ts';

export type Placed = {
  piece: string; x: number; z: number;
  /** What it stands on, or where it hangs. On the ground there, or as far above it as the piece goes, if left out, so whatever stands underground needs one. */
  y?: number;
  /** Quarter turns clockwise, as seen from above. */
  turn?: number;
  /** Fields that aren't as the piece has them. */
  set?: Record<string, unknown>;
};
export type Level = {
  name: string; w: number; d: number;
  ground?: string[]; soil?: string; lining?: string;
  palette?: Record<string, string>;
  /** What lies beyond the fence, for looks, and the light over it. A flat meadow if left out. */
  surroundings?: Surroundings;
  pieces: Placed[];
};

/** What is wrong with a level as written, apart from how it plays (see judge.ts). */
export function faults(l: Level): string[] {
  const out = l.pieces.flatMap(p => pieceFaults(l, p));
  if (l.surroundings !== undefined && !Object.hasOwn(PLACES, l.surroundings)) out.push(`There are no surroundings called ${l.surroundings}`);
  const hills = l.pieces.filter(p => p.piece === 'hill-zone').length;
  if (hills !== 1) out.push(`It has ${hills} hills and needs one`);
  return out;
}
/** What is wrong with one piece of a level as written. */
export function pieceFaults(l: Level, p: Placed): string[] {
  const out: string[] = [], at = `${p.piece} at ${p.x}, ${p.z}`;
  let q;
  try { q = pieceOf(p.piece); } catch (e) { return [(e as Error).message]; }
  if (![p.x, p.z, p.y ?? 0].every(Number.isFinite) || ![0, 1, 2, 3].includes(p.turn ?? 0)) out.push(`${at} isn't anywhere`);
  if (q.digs && (p.x % 1 || p.z % 1)) out.push(`${at} must be on whole metres`);
  if (Math.abs(p.x) > l.w / 2 || Math.abs(p.z) > l.d / 2) out.push(`${at} is off the map`);
  for (const [k, v] of Object.entries(p.set ?? {})) {
    const f = q.fields[k];
    if (!f) out.push(`${at} has no ${k}`);
    else if (f.kind === 'number' ? typeof v !== 'number' || v < f.min || v > f.max : f.kind === 'choice' ? !f.of.includes(v as string) : f.kind === 'colour' ? !/^#[0-9a-f]{3}([0-9a-f]{3})?$/.test(String(v)) : f.kind === 'yes' ? typeof v !== 'boolean' : !Array.isArray(v)) out.push(`${at} can't have ${k} ${JSON.stringify(v)}`);
  }
  return out;
}
/** A level's own settings, as its Kit takes them. */
export function kitOptions({ name, w, d, ground, soil, lining, palette, surroundings }: Level): KitOptions {
  const land = surroundings && Object.hasOwn(PLACES, surroundings) ? surroundings : undefined;
  return { name, w, d, ground: ground as [string, string] | undefined, soil, lining, land, palette: { ...SUNNY, ...(land && PLACES[land].palette), ...palette } };
}
/** Builds a level. */
export function buildLevel(l: Level): World {
  const k = new Kit(kitOptions(l));
  const all = l.pieces.map(p => ({ p, q: pieceOf(p.piece) })).sort((a, b) => a.q.phase - b.q.phase);
  for (const { p, q } of all) k.placed(p.x, p.y ?? (q.digs ? 0 : k.surface(p.x, p.z) + q.y), p.z, p.turn ?? 0, () => q.build(k, p.set));
  return k.done();
}
