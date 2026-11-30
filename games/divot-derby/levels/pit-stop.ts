import { boost, circle, defineLevel, DOWN, goody, gopher, LEFT, rect, RIGHT, sand, UP } from '../level.ts';

export default defineLevel({
  name: 'Pit Stop', tip: 'Fast in, slow out, then turn left.', par: 4, theme: 'desert',
  green: [circle(6.5, 6.5, 6.5), rect(6.5, 0, 11, 13), circle(17.5, 6.5, 6.5)],
  // The infield, with the pits open at the top.
  blocks: [circle(6.5, 6.5, 2.6), rect(6.5, 8.3, 11, 0.8), circle(17.5, 6.5, 2.6), rect(6.5, 3.9, 3, 5.2), rect(14.5, 3.9, 3, 5.2)],
  zones: [
    boost(rect(10, 10.2, 2, 1.8), RIGHT, 30), boost(rect(20.8, 6, 2.2, 1.6), UP, 26),
    boost(rect(17, 1.2, 1.6, 1.8), LEFT, 22), boost(rect(1, 5.4, 2.2, 1.6), DOWN, 26),
    sand(circle(12, 1, 1.2)),
  ],
  tee: [6, 11.1], cup: [12, 7],
  parts: [gopher(12, 4.3, { up: 1.2, down: 1.8 }), goody(22, 10), goody(2, 10), goody(10.2, 6.5)],
});
