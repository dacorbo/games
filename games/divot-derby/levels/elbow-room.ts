import { defineLevel, goody, poly, rect, sand } from '../level.ts';

export default defineLevel({
  name: 'Elbow Room', tip: 'The corner is your friend.', par: 2, theme: 'meadow',
  green: [poly([0, 0], [6, 0], [6, 8], [22, 8], [22, 13], [3, 13], [0, 10])],
  zones: [sand(rect(14, 8, 2.5, 2))],
  tee: [3, 2], cup: [20, 10.5],
  parts: [goody(12, 12)],
});
