import { defineTrack } from '../track.ts';

export default defineTrack({
  name: 'Cold Storage', tip: 'Up the mountain, round the hairpins, and back down on ice.', theme: 'snow', half: 7.2,
  wreck: { name: 'The mayor’s limousine', color: '#a86fd6' },
  path: [[0, 0, 0], [52, 0, 1], [100, 0, 3], [130, 20, 5], [120, 48, 7], [82, 54, 8], [52, 70, 8.5], [56, 98, 9], [92, 104, 9], [130, 110, 8], [142, 142, 6], [112, 164, 4], [64, 160, 3.5], [20, 168, 3], [-32, 154, 1.5], [-54, 112, 1], [-50, 62, 0.5], [-38, 22, 0]],
  strips: [[0.05, 0], [0.32, -3], [0.52, 3], [0.8, -3]],
  ramps: [[0.62, 3, 4.5], [0.9, -3, 4.5]],
  oil: [[0.14, -3, 2.2], [0.44, 2.5, 2.3], [0.74, 3, 2.6], [0.93, -3.5, 2.2]],
  posts: [[0.38, 0], [0.69, -2]],
});
