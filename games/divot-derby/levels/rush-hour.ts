import { defineLevel, goody, mover, rect } from '../level.ts';

export default defineLevel({
  name: 'Rush Hour', tip: 'Look both ways.', par: 3, theme: 'night',
  green: [rect(0, 1, 23, 10)],
  tee: [2, 6], cup: [21, 6],
  parts: [
    mover([5.5, 2.5], [5.5, 9.5], { half: [0, 1.1], period: 3.6 }), mover([9, 2.5], [9, 9.5], { half: [0, 1.1], period: 4.6, phase: 0.5 }),
    mover([12.5, 2.5], [12.5, 9.5], { half: [0, 1.1], period: 3.2, phase: 0.2 }), mover([16, 2.5], [16, 9.5], { half: [0, 1.1], period: 4, phase: 0.7 }),
    goody(10.8, 2.2), goody(10.8, 9.8),
  ],
});
