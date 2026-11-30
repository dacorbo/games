import { defineLevel, goody, gopher, rect } from '../level.ts';

export default defineLevel({
  name: 'Gopher Broke', tip: 'They live here. You are trespassing.', par: 3, theme: 'meadow',
  green: [rect(0, 2, 22, 8)],
  blocks: [rect(6, 2, 0.8, 2.8), rect(6, 7.2, 0.8, 2.8), rect(14, 2, 0.8, 2.8), rect(14, 7.2, 0.8, 2.8)],
  tee: [2, 6], cup: [20, 6],
  parts: [
    gopher(6.4, 6), gopher(10.4, 4.4, { phase: 0.7 }), gopher(10.4, 7.6, { phase: 2.2 }), gopher(14.4, 6, { phase: 1.5 }),
    gopher(18.4, 6, { up: 1, down: 2 }), goody(10.4, 3), goody(10.4, 9),
  ],
});
