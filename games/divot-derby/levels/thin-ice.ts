import { circle, defineLevel, goody, ice, rect, water } from '../level.ts';

export default defineLevel({
  name: 'Thin Ice', tip: 'Gently. No, gentler than that.', par: 3, theme: 'ice',
  green: [rect(0, 0, 22, 12)],
  blocks: [rect(10, 0, 0.8, 4.5)],
  zones: [ice(rect(4, 0, 14, 12)), water(circle(7.5, 8.8, 1.5)), water(circle(14.5, 3.4, 1.6)), water(circle(13.5, 9.6, 1.1))],
  tee: [2, 2.5], cup: [20, 9.5],
  parts: [goody(10.6, 7), goody(17, 2)],
});
