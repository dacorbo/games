import { defineTrack } from '../track.ts';

export default defineTrack({
  name: 'Last Night of the Fair', tip: 'Tight, twisty and lit by the rides. Two ramps, so aim for the second one early.', theme: 'fair', half: 6, verge: 3.5,
  path: [[0, 0, 7], [0, 60, 7], [12, 112], [56, 134], [96, 108], [104, 60], [142, 34], [186, 54], [196, 102], [232, 134], [276, 116], [286, 66], [262, 22], [264, -30], [232, -68], [182, -60], [150, -94], [102, -106], [70, -74], [32, -82], [4, -54, 7]],
  hills: [[190, 70, 45, 6], [50, 130, 45, 4], [270, 10, 50, 6], [110, -100, 45, 5], [400, 100, 100, 26], [-120, -60, 90, 20]],
  features: [
    { k: 'pad', at: 0.06, x: 0 }, { k: 'slick', at: 0.175, x: 3, r: 1.9 }, { k: 'mover', at: 0.25, reach: 4.6, period: 4.2, r: 1 }, { k: 'pad', at: 0.31, x: -3 },
    { k: 'ramp', at: 0.4, x: 2, w: 4.6 }, { k: 'block', at: 0.485, x: -3.8, r: 0.9 }, { k: 'mend', at: 0.55, x: -4.2, len: 24 }, { k: 'ramp', at: 0.625, x: 0, w: 4.4 },
    { k: 'slick', at: 0.7, x: -2.6, r: 2 }, { k: 'pad', at: 0.755, x: 3 }, { k: 'mover', at: 0.83, reach: 4.4, period: 3.8, r: 1 }, { k: 'block', at: 0.9, x: 3.8, r: 0.9 }, { k: 'pad', at: 0.965, x: -3.5 },
  ],
});
