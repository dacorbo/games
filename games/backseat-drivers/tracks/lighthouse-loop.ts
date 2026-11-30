import { defineTrack } from '../track.ts';

/** A coast road with two hairpins on the way up to the lighthouse. */
export default defineTrack({
  name: 'Lighthouse Loop', tip: 'Up the headland, around the light, and down fast.', theme: 'coast',
  pts: [[0, 0], [-5, 70, 1], [25, 125, 4], [75, 135, 6], [95, 100, 7], [85, 45, 8], [105, 10, 9], [135, 25, 10], [145, 80, 11], [150, 140, 12], [185, 175, 12], [225, 155, 11], [235, 95, 8], [220, 30, 5], [225, -35, 2], [195, -75, 1], [140, -65], [85, -50, 1], [40, -75, 1], [10, -55]],
  shortcuts: [[[228, 60], [207, 20], [190, -25], [165, -68]], [[86, 58], [108, 66], [128, 80], [147, 94]]],
  pads: [[0.03, 0], [0.55, 2], [0.63, -2], [0.86, 0]],
  landmarks: [['lighthouse', 187, 145], ['pond', 45, 60], ['caravan', -22, 90], ['stones', 60, -5], ['tower', 250, -60]],
});
