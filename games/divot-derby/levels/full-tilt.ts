import { boost, bumper, circle, defineLevel, goody, LEFT, poly, rect, RIGHT, sand, slope, spinner } from '../level.ts';

export default defineLevel({
  name: 'Full Tilt', tip: 'Pull the plunger. Blame the table.', par: 3, theme: 'night',
  green: [poly([0, 0], [19.5, 0], [23, 3.5], [23, 9.5], [19.5, 13], [0, 13])],
  blocks: [rect(0, 9.8, 17.5, 0.8)],
  zones: [slope(rect(5, 0, 11, 9.8), LEFT, 4), boost(rect(4, 10.6, 2, 2.4), RIGHT, 30), sand(circle(18.5, 6.2, 0.9))],
  tee: [1.8, 11.8], cup: [1.8, 4.9],
  parts: [
    bumper(13.5, 3.2, 0.7), bumper(13.5, 6.8, 0.7), bumper(10.8, 5, 0.7), bumper(7.5, 1.6, 0.5), bumper(7.5, 8.2, 0.5),
    spinner(5, 2.6, { arms: 2, len: 1.1, period: 2.6 }), spinner(5, 7.2, { arms: 2, len: 1.1, period: -2.6 }), goody(16.5, 1.5), goody(9, 5),
  ],
});
