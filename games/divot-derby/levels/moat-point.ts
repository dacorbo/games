import { circle, defineLevel, goody, rect, water } from '../level.ts';

export default defineLevel({
  name: 'Moat Point', tip: 'The long way is dry.', par: 4, theme: 'night',
  green: [rect(0, 0, 22, 13)],
  zones: [
    water(rect(9, 0, 1.6, 4.2)), water(rect(9, 6.6, 1.6, 6.4)),
    water(rect(12.6, 2, 8, 1.4)), water(rect(12.6, 9.6, 8, 1.4)), water(rect(12.6, 2, 1.4, 3)), water(rect(12.6, 8, 1.4, 3)),
    water(circle(4.6, 6.5, 1.2)),
  ],
  tee: [2, 11], cup: [18, 6.5],
  parts: [goody(4, 2), goody(21, 1)],
});
