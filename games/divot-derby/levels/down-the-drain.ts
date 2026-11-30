import { circle, defineLevel, DOWN, goody, LEFT, poly, rect, RIGHT, slope, spinner, UP, water } from '../level.ts';

export default defineLevel({
  name: 'Down the Drain', tip: 'Everyone ends up here sooner or later.', par: 2, theme: 'candy',
  green: [circle(14, 6.5, 6.5), rect(0, 4.5, 9, 4)],
  zones: [
    slope(poly([9.4, 1.9], [18.6, 1.9], [15.8, 4.7], [12.2, 4.7]), DOWN, 6), slope(poly([9.4, 11.1], [18.6, 11.1], [15.8, 8.3], [12.2, 8.3]), UP, 6),
    slope(poly([9.4, 1.9], [9.4, 11.1], [12.2, 8.3], [12.2, 4.7]), RIGHT, 6), slope(poly([18.6, 1.9], [18.6, 11.1], [15.8, 8.3], [15.8, 4.7]), LEFT, 6),
    water(circle(19, 4.2, 0.8)), water(circle(19, 8.8, 0.8)), water(circle(14, 1.4, 0.8)), water(circle(14, 11.6, 0.8)),
  ],
  tee: [1.8, 6.5], cup: [14, 6.5],
  parts: [spinner(10, 6.5, { arms: 2, len: 1.4, period: 3.2 }), goody(10.6, 2.2), goody(10.6, 10.8)],
});
