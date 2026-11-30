import { boost, bumper, burrow, circle, defineLevel, DOWN, goody, gopher, LEFT, rect, RIGHT, sand, spinner, water } from '../level.ts';

export default defineLevel({
  name: 'The Whole Circus', tip: 'Everything, all at once.', par: 5, theme: 'candy',
  green: [rect(0, 0, 24, 4), rect(19, 0, 5, 14), rect(0, 9, 24, 5), circle(3, 11.5, 3)],
  zones: [boost(rect(5, 0.8, 2, 2.4), RIGHT), water(rect(15, 0, 1.6, 1.3)), water(rect(15, 2.7, 1.6, 1.3)), sand(circle(22.4, 12.6, 1.3)), boost(rect(19, 5, 5, 1), DOWN, 18)],
  tee: [2, 2], cup: [2, 11.5],
  parts: [
    spinner(11, 2, { arms: 2, len: 1.3, period: 3.4 }), bumper(21.5, 8, 0.6), gopher(16, 11.5), gopher(13.4, 10.2, { phase: 1 }), gopher(13.4, 12.8, { phase: 2 }),
    spinner(8.5, 11.5, { arms: 3, len: 1.9, period: 4 }), burrow([23, 1], [12, 11.5], LEFT), goody(18, 12.8), goody(20, 7.5),
  ],
});
