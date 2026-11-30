import { defineTrack } from '../track.ts';

export default defineTrack({
  name: 'County Line', tip: 'Blind crests. You will be in the air more than you like.', theme: 'county', half: 7,
  wreck: { name: 'Uncle Bo’s wagon', color: '#58b09a' },
  path: [[0, 0, 0], [54, -8, 2], [104, 12, 7], [150, 2, 3], [184, 32, 0], [172, 76, 2], [124, 90, 7], [84, 78, 4], [56, 98, 0], [60, 134, 3], [24, 156, 6], [-34, 142, 2], [-52, 88, 0], [-36, 34, 1]],
  strips: [[0.1, 3], [0.36, -3.5], [0.66, 3], [0.93, 0]],
  ramps: [[0.235, -3, 4.5], [0.78, 3, 4.5]],
  mud: [[0.265, -3.4, 2.8], [0.5, 3.8, 2.6], [0.81, 3.4, 2.6], [0.58, -4, 2.2]],
  oil: [[0.43, 2.5, 2]],
});
