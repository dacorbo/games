// The level API. A level is plain data: a map drawn in text, a load, and what moves about.
// Behavior of each tile and part is in physics.ts; drawing is in board.ts. See levels/README.md to add one.
import type { LoadId } from './loads.ts';

export type Point = readonly [x: number, y: number];
export const THEMES = ['house', 'office', 'depot', 'cold', 'woods'] as const;
export type Part =
  | { kind: 'cart'; from: Point; to: Point; r: number; period: number; phase: number }
  | { kind: 'spinner'; at: Point; len: number; period: number };
export type Level = {
  name: string;
  /** One line shown before the job. */
  tip: string;
  theme: (typeof THEMES)[number];
  load: LoadId;
  /** Quarter turns clockwise the load starts with. */
  turn?: number;
  /** Seconds before the job is lost, and the score that earns three stars. */
  time: number; par: number;
  /**
   * One character per square:
   * `#` wall, `.` floor, `o` post, `~` ice, `,` mud, `<` `>` `^` `v` conveyor belt,
   * `D` drop-off, `s` where movers start, `L` where the load starts (the middle of them all).
   */
  map: readonly string[];
  parts?: readonly Part[];
};
export const defineLevel = (level: Level) => level;

/** A floor buffer or forklift that drives between two points and back every `period` seconds. `phase` is 0 to 1. */
export const cart = (from: Point, to: Point, o: { r?: number; period?: number; phase?: number } = {}): Part =>
  ({ kind: 'cart', from, to, r: o.r ?? 0.55, period: o.period ?? 6, phase: o.phase ?? 0 });
/** A bar that turns once every `period` seconds. A negative period turns it the other way. */
export const spinner = (x: number, y: number, o: { len?: number; period?: number } = {}): Part =>
  ({ kind: 'spinner', at: [x, y], len: o.len ?? 1.6, period: o.period ?? 8 });
