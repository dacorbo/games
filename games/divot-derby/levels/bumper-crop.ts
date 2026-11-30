import { bumper, circle, defineLevel, goody, rect } from '../level.ts';

export default defineLevel({
  name: 'Bumper Crop', tip: 'Control is an illusion.', par: 3, theme: 'candy',
  green: [rect(0, 3.5, 8, 5), circle(12, 6, 6), rect(16, 3.5, 6, 5)],
  tee: [1.8, 6], cup: [20, 6],
  parts: [bumper(12, 6, 1), bumper(9.2, 3.6), bumper(9.2, 8.4), bumper(14.8, 3.6), bumper(14.8, 8.4), goody(12, 2), goody(12, 10)],
});
