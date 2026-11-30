import { defineTrack } from '../track.ts';

/** Long farm bends, for learning to trust each other. */
export default defineTrack({
  name: 'Foggy Bottom', tip: 'Wide farm bends. A good place to learn to listen.', theme: 'farm',
  pts: [[0, 0], [0, 60, 1], [10, 115, 3], [55, 145, 4], [105, 125, 3], [150, 140, 1], [200, 135], [225, 90, 2], [195, 45, 5], [150, 25, 4], [145, -25, 2], [185, -65], [170, -115, 1], [120, -122, 3], [82, -100, 2], [45, -108], [10, -70]],
  shortcuts: [[[188, 138], [172, 105], [172, 70], [176, 34]], [[172, -52], [158, -78], [146, -98], [128, -124]]],
  pads: [[0.06, 0], [0.34, -2.2], [0.72, 2.2]],
  landmarks: [['barn', 60, 70], ['windmill', 245, 150], ['pond', 85, 20], ['scarecrow', -20, 50], ['caravan', 215, -70]],
});
