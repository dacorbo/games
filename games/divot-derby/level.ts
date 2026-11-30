// The level API. A level is plain data: what it is made of, not how it behaves or looks.
// Behavior of each part is in physics.ts; drawing is in board.ts. See levels/README.md to add one.

export type Point = readonly [x: number, y: number];
/** A closed outline. Any shape works, in either direction, as long as it doesn't cross itself. */
export type Shape = readonly Point[];
/** Shapes that act as one. */
export type Area = Shape | readonly Shape[];
export const THEMES = ['meadow', 'desert', 'ice', 'candy', 'night'] as const;

export type Zone =
  | { kind: 'sand' | 'water' | 'ice'; area: Shape }
  | { kind: 'slope' | 'boost'; area: Shape; dir: Point; power: number };
export type Part =
  | { kind: 'bumper'; at: Point; r: number }
  | { kind: 'spinner'; at: Point; arms: number; len: number; period: number }
  | { kind: 'mover'; from: Point; to: Point; half: Point; period: number; phase: number }
  | { kind: 'gopher'; at: Point; up: number; down: number; phase: number }
  | { kind: 'burrow'; from: Point; to: Point; face: Point | null }
  | { kind: 'goody'; at: Point };
export type Level = {
  name: string;
  /** One line shown before the hole. */
  tip: string;
  par: number;
  theme: (typeof THEMES)[number];
  /** The floor. Pieces that touch or overlap become one, and rails go up around the outside. */
  green: readonly Area[];
  /** Solid obstacles cut out of the floor. They get rails too. */
  blocks?: readonly Area[];
  tee: Point;
  cup: Point;
  zones?: readonly Zone[];
  parts?: readonly Part[];
};
export const defineLevel = (level: Level) => level;

// ---- shapes ----
export const poly = (...points: Point[]): Shape => points;
export const rect = (x: number, y: number, w: number, h: number): Shape => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
export const circle = (x: number, y: number, r: number, sides = 32): Shape =>
  Array.from({ length: sides }, (_, i) => [x + r * Math.cos(i / sides * 2 * Math.PI), y + r * Math.sin(i / sides * 2 * Math.PI)] as const);
/** A lane of this width through the points, with round corners and ends. */
export const lane = (width: number, ...points: Point[]): Shape[] => [
  ...points.map(p => circle(p[0], p[1], width / 2)),
  ...points.slice(1).map((b, i): Shape => {
    const a = points[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l * width / 2, ny = (b[0] - a[0]) / l * width / 2;
    return [[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]];
  }),
];

// ---- ground ----
export const UP: Point = [0, -1], DOWN: Point = [0, 1], LEFT: Point = [-1, 0], RIGHT: Point = [1, 0];
/** Slows balls down a lot. */
export const sand = (area: Shape): Zone => ({ kind: 'sand', area });
/** Costs a stroke and sends the ball back to where it was hit from. */
export const water = (area: Shape): Zone => ({ kind: 'water', area });
/** Balls barely slow down. */
export const ice = (area: Shape): Zone => ({ kind: 'ice', area });
/** Pulls balls downhill. Balls can't rest on it unless power is under 5. */
export const slope = (area: Shape, dir: Point, power = 9): Zone => ({ kind: 'slope', area, dir, power });
/** Fires balls along. */
export const boost = (area: Shape, dir: Point, power = 45): Zone => ({ kind: 'boost', area, dir, power });

// ---- parts ----
/** Kicks balls away. */
export const bumper = (x: number, y: number, r = 0.6): Part => ({ kind: 'bumper', at: [x, y], r });
/** Turns once every `period` seconds. A negative period turns it the other way. */
export const spinner = (x: number, y: number, o: { arms?: number; len?: number; period?: number } = {}): Part =>
  ({ kind: 'spinner', at: [x, y], arms: o.arms ?? 2, len: o.len ?? 2, period: o.period ?? 4 });
/** A bar that slides between two points and back every `period` seconds. `half` is from its middle to one end. */
export const mover = (from: Point, to: Point, o: { half?: Point; period?: number; phase?: number } = {}): Part =>
  ({ kind: 'mover', from, to, half: o.half ?? [0, 1], period: o.period ?? 4, phase: o.phase ?? 0 });
/** Pops up and blocks the way for `up` seconds, then hides for `down`. `phase` delays it. */
export const gopher = (x: number, y: number, o: { up?: number; down?: number; phase?: number } = {}): Part =>
  ({ kind: 'gopher', at: [x, y], up: o.up ?? 1.5, down: o.down ?? 1.5, phase: o.phase ?? 0 });
/** A one-way tunnel. Balls keep their heading unless it has a direction to face. */
export const burrow = (from: Point, to: Point, face: Point | null = null): Part => ({ kind: 'burrow', from, to, face });
/** A surprise for whoever rolls over it. */
export const goody = (x: number, y: number): Part => ({ kind: 'goody', at: [x, y] });
