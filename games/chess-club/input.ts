import * as V from '../../kit/validate.ts';
import { CALLS, POCKET, type Move, type PieceKind } from './rules.ts';

const whole = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < max;
/** A move from a browser, or null if it isn't even shaped like one. */
export function readMove(v: unknown): Move | null {
  if (!v || typeof v !== 'object') return null;
  const { from, to, drop, promo } = v as Record<string, unknown>;
  if (!whole(to, 64)) return null;
  if (drop !== undefined) return POCKET.includes(drop as 'p') ? { drop: drop as PieceKind, to } : null;
  if (!whole(from, 64) || (promo !== undefined && !['n', 'b', 'r', 'q'].includes(promo as string))) return null;
  return promo === undefined ? { from, to } : { from, to, promo: promo as 'q' };
}
export const read = V.messages({
  // -1 stands up. While playing, someone without a seat may take a robot's. While choosing, a person's seat asks them to swap (again cancels), which happens when they ask for yours, or at once if they're disconnected; without a seat, only a disconnected person's can be taken
  sit: { seat: V.id },
  ready: {}, // or not ready, if already. Standing, it means just watching
  // Ignored unless `ply` matches, so nothing arrives late. `n` counts up, to be told it was `heard`, which even a move that makes no sense is.
  move: { board: V.raw, ply: V.raw, move: V.raw.transform(readMove), n: V.raw.transform(v => (whole(v, 1e9) ? v : 0)) },
  resign: {},
  draw: {}, // offer, or accept. Chess only
  call: { call: V.index(CALLS.length) }, // Bughouse only
});
export type Input = V.Parsed<typeof read>;
