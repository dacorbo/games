import { defineTrack } from '../track.ts';

/** Big humps on a moor. Flat out over a blind crest, if your navigator says so. */
export default defineTrack({
  name: 'Sheep Dip', tip: 'Humps and dips. Ask what is over the crest before you find out.', theme: 'moor',
  pts: [[0, 0], [0, 40, 8], [0, 80, 2], [10, 120, 10], [45, 150, 13], [85, 140, 6], [105, 100, 2], [140, 85, 5], [175, 110, 11], [190, 155, 14], [230, 175, 10], [270, 150, 3], [275, 105, 8], [250, 70, 2], [255, 25, 10], [230, -15, 13], [185, -10, 6], [150, 20, 2], [110, 25, 3], [85, -10, 10], [45, -50, 6], [10, -40, 2]],
  shortcuts: [[[176, 112], [205, 115], [235, 100], [267, 93]], [[9, 116], [38, 106], [68, 96], [103, 104]]],
  pads: [[0.04, 0], [0.3, 0], [0.62, 2], [0.8, -2]],
  landmarks: [['stones', 55, 60], ['tower', 220, 140], ['pond', 205, 40], ['scarecrow', 125, 160], ['barn', 130, -35]],
});
