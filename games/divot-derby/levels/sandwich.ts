import { circle, defineLevel, goody, rect, sand } from '../level.ts';

export default defineLevel({
  name: 'Sandwich', tip: 'Crunchy. Stay off the filling.', par: 3, theme: 'desert',
  green: [rect(0, 0, 22, 4.5), rect(17, 0, 5, 13), rect(0, 8.5, 22, 4.5)],
  zones: [sand(rect(6, 0, 4, 2.4)), sand(rect(12, 2, 4, 2.5)), sand(circle(18, 6.5, 1)), sand(rect(8, 8.5, 5, 2.2)), sand(circle(5, 12.4, 1.6))],
  tee: [2, 2.25], cup: [2, 10.6],
  parts: [goody(21, 12)],
});
