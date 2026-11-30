import { bumper, defineLevel, goody, poly, rect } from '../level.ts';

export default defineLevel({
  name: 'Warm Welcome', tip: 'Pull back, let go, hope.', par: 2, theme: 'meadow',
  green: [rect(0, 2, 20, 7)],
  blocks: [poly([8.5, 5.5], [10, 4], [11.5, 5.5], [10, 7])],
  tee: [2, 5.5], cup: [17.5, 5.5],
  parts: [bumper(14.5, 3.4, 0.5), bumper(14.5, 7.6, 0.5), goody(10, 3)],
});
