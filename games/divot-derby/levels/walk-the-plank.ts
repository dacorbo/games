import { circle, defineLevel, goody, mover, rect, water } from '../level.ts';

export default defineLevel({
  name: 'Walk the Plank', tip: 'Mind the swinging bits.', par: 4, theme: 'meadow',
  green: [rect(0, 0, 23, 13)],
  zones: [
    water(rect(5, 0, 3.5, 2.6)), water(rect(5, 5.8, 3.5, 7.2)),
    water(rect(14, 0, 3.5, 7.2)), water(rect(14, 10.4, 3.5, 2.6)),
    water(circle(11.2, 6.5, 0.8)),
  ],
  tee: [2, 9.5], cup: [20.8, 3],
  parts: [
    mover([6.75, 2.2], [6.75, 6.2], { half: [0, 0.8], period: 3.8 }), mover([15.75, 6.8], [15.75, 10.8], { half: [0, 0.8], period: 3.2, phase: 0.4 }),
    goody(11.2, 1.6), goody(11.2, 11.6), goody(21.5, 11.5),
  ],
});
