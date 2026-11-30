import { burrow, circle, defineLevel, goody, rect, RIGHT, water } from '../level.ts';

export default defineLevel({
  name: 'Burrow Airlines', tip: 'All tunnels lead somewhere.', par: 3, theme: 'desert',
  green: [rect(0, 0, 9, 12), rect(13, 0, 9, 5), rect(13, 7, 9, 5)],
  blocks: [rect(4, 4.5, 0.8, 3)],
  zones: [water(circle(17.5, 9.5, 0.8))],
  tee: [2, 6], cup: [20, 2.5],
  parts: [burrow([7.6, 1.6], [14.2, 9.5], RIGHT), burrow([7.6, 10.4], [14.2, 9.5], RIGHT), burrow([7.6, 6], [14.2, 2.5], RIGHT), burrow([20.6, 9.5], [14.2, 2.5], RIGHT), goody(17.5, 11), goody(17.5, 8)],
});
