import { bumper, circle, defineLevel, goody, ice, rect, sand, spinner } from '../level.ts';

export default defineLevel({
  name: 'Snow Globe', tip: 'Somebody shook it.', par: 3, theme: 'ice',
  green: [rect(0, 4.5, 8, 4), circle(12, 6.5, 6.5), rect(16, 4.5, 8, 4)],
  blocks: [rect(19, 4.5, 0.8, 1.2), rect(19, 7.3, 0.8, 1.2)],
  zones: [ice(circle(12, 6.5, 6.5)), sand(circle(8.6, 2.4, 1)), sand(circle(8.6, 10.6, 1)), sand(circle(16.2, 6.5, 0.9))],
  tee: [1.8, 6.5], cup: [22, 6.5],
  parts: [spinner(12, 6.5, { arms: 3, len: 2.4, period: 5 }), bumper(12, 1.8, 0.6), bumper(12, 11.2, 0.6), goody(14.8, 2.4), goody(14.8, 10.6)],
});
