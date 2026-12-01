// What laundry looks like, for both the game and its pictures. It must load without three.js.
/** A piece of cloth, whose edges at each depth `u` are given, colored by place. 0 is its top, and it hangs down. */
export type Sheet = { w: number; h: number; left: (u: number) => number; right: (u: number) => number; tint: (x: number, u: number) => number; cols?: number };
const WHITE = 1, DARK = 0.52, PALE = 1.35;
/** Shirts, trousers, socks, towels, each made of a few sheets. They hang from y 0, and are about 1.4 tall. */
export const SHEETS: Sheet[][] = [
  [ // a shirt: body, with sleeves held out along the line, a collar and a placket
    { w: 0.62, h: 1.3, left: u => -1 + 0.1 * u, right: u => 1 - 0.1 * u, tint: (x, u) => (u < 0.07 && Math.abs(x) < 0.45 || Math.abs(x) < 0.07 ? DARK : u > 0.93 ? PALE : WHITE), cols: 10 },
    { w: 1, h: 0.62, left: u => -1.02 + 0.02 * u - 0.1 * (1 - u), right: u => -0.6 - 0.12 * u * u, tint: (_x, u) => (u > 0.86 ? DARK : WHITE), cols: 4 },
    { w: 1, h: 0.62, left: u => 0.6 + 0.12 * u * u, right: u => 1.02 - 0.02 * u + 0.1 * (1 - u), tint: (_x, u) => (u > 0.86 ? DARK : WHITE), cols: 4 },
  ],
  [ // trousers: a seat, then two legs
    { w: 0.46, h: 0.48, left: () => -1, right: () => 1, tint: (_x, u) => (u < 0.22 ? DARK : WHITE), cols: 8 },
    { w: 0.5, h: 1.72, left: u => -0.94 - 0.16 * u, right: u => (u < 0.27 ? -0.02 : -0.12 - 0.1 * u), tint: (_x, u) => (u > 0.93 ? DARK : WHITE), cols: 5 },
    { w: 0.5, h: 1.72, left: u => (u < 0.27 ? 0.02 : 0.12 + 0.1 * u), right: u => 0.94 + 0.16 * u, tint: (_x, u) => (u > 0.93 ? DARK : WHITE), cols: 5 },
  ],
  // a pair of socks, toes the same way
  [-0.5, 0.38].flatMap((x): Sheet[] => [
    { w: 1, h: 0.95, left: () => x - 0.13, right: u => x + 0.15 + 0.04 * u, tint: (_x, u) => (u < 0.12 || u > 0.22 && u < 0.32 ? DARK : WHITE), cols: 4 },
    { w: 1, h: 0.34, left: u => x - 0.13 + 0.06 * u * u, right: u => x + 0.5 - 0.16 * (2 * u - 1) ** 2, tint: X => (X > x + 0.34 || X < x - 0.04 ? DARK : WHITE), cols: 6 },
  ]),
  // a towel, with stripes and a fringe
  [{ w: 0.62, h: 1.5, left: () => -1, right: () => 1, tint: (_x, u) => (u > 0.1 && u < 0.17 || u > 0.74 && u < 0.79 || u > 0.83 && u < 0.88 ? DARK : u > 0.96 ? PALE : WHITE), cols: 8 }],
];
/** How far down each of them starts. */
export const OFFSET = [[0, 0, 0], [0, 0.06, 0.06], [0, 0.88, 0, 0.88], [0]];
