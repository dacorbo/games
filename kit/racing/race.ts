export type Grid = {
  /** Where the front row is, behind the line if negative, and how far back each row after it is. */
  start: number; row: number;
  /** How many abreast, and how far apart. */
  wide: number; apart: number;
  /** How far back each in a row is from the one to their left. */
  stagger?: number;
  /** Spreads a short last row about the middle. */
  center?: boolean;
};
/** Where the `i`th of `n` lines up: `s` along the track and `d` right of its middle. */
export function grid(i: number, n: number, { start, row, wide, apart, stagger = 0, center = false }: Grid) {
  const r = Math.floor(i / wide), c = i % wide, across = center ? Math.min(wide, n - r * wide) : wide;
  return { s: start - r * row - c * stagger, d: (c - (across - 1) / 2) * apart };
}
/** Laps finished by someone who has come `prog` in all. They start behind the line, so it can be negative. */
export const lapsDone = (prog: number, length: number) => Math.max(0, Math.floor(prog / length));
/** The better of a time and the best so far, where either may be missing. */
export const faster = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.min(a, b));
