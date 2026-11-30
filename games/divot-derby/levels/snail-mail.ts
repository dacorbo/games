import { bumper, circle, defineLevel, goody, poly, sand } from '../level.ts';

export default defineLevel({
  name: 'Snail Mail', tip: 'Arrives eventually.', par: 5, theme: 'desert',
  green: [poly(
    [0, 13.5], [0, 10.1], [18.8, 10.1], [18.8, 3.4], [7.7, 3.4], [7.7, 5.1], [17, 5.1], [17, 8.6], [5.7, 8.6], [4.3, 7.2],
    [4.3, 1.4], [5.7, 0], [20.2, 0], [22.2, 2], [22.2, 11.5], [20.2, 13.5],
  )],
  zones: [sand(circle(11, 10.6, 1.2, 16)), sand(circle(13.5, 0.4, 1.4, 16)), sand(circle(11, 8.4, 1, 16))],
  tee: [2, 11.8], cup: [15.4, 6.85],
  parts: [bumper(20.5, 6.85, 0.5), goody(20.9, 11.8), goody(6, 4.2)],
});
