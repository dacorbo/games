import { defineTrack } from '../track.ts';

/** Tight and twisty through the pines, with a lane through almost every knot. */
export default defineTrack({
  name: 'Tanglewood', tip: 'Hairpins in the pines. Bring an anchor.', theme: 'pines',
  pts: [[0, 0], [0, 60, 1], [5, 110, 2], [35, 130, 3], [60, 105, 3], [60, 60, 2], [85, 35, 2], [112, 55, 3], [112, 105, 5], [135, 135, 7], [170, 120, 8], [168, 75, 7], [150, 40, 5], [160, 0, 4], [195, -15, 3], [222, -45, 2], [205, -85, 1], [165, -85, 1], [145, -50, 2], [110, -35, 2], [80, -60, 1], [50, -90], [15, -75]],
  shortcuts: [[[60, 66], [76, 72], [94, 78], [113, 86]], [[214, -34], [196, -38], [180, -60], [178, -87]]],
  pads: [[0.05, 0], [0.5, 2], [0.78, -2]],
  landmarks: [['tower', 30, 50], ['pond', 155, 100], ['caravan', 195, 60], ['stones', 85, 130], ['windmill', 85, -10]],
});
