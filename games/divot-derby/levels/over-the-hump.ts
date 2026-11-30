import { defineLevel, DOWN, goody, LEFT, rect, slope, UP } from '../level.ts';

export default defineLevel({
  name: 'Over the Hump', tip: 'What goes up had better keep going.', par: 3, theme: 'meadow',
  green: [rect(0, 2, 24, 8)],
  blocks: [rect(17.5, 4.6, 0.8, 2.8)],
  zones: [slope(rect(6, 2, 4, 8), LEFT, 12), slope(rect(12.5, 2, 3, 2.6), DOWN, 8), slope(rect(12.5, 7.4, 3, 2.6), UP, 8)],
  tee: [2.5, 6], cup: [21.5, 6],
  parts: [goody(11.2, 3), goody(11.2, 9)],
});
