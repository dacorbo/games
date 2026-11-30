import { defineTrack } from '../track.ts';

export default defineTrack({
  name: 'Cul-de-Sac Circuit', tip: 'Round the block, past everyone’s bins. Mind the lawnmower.', theme: 'suburb', half: 6, verge: 4,
  path: [[0, 0], [0, 60], [0, 120], [18, 168], [66, 186], [112, 168], [140, 130], [186, 118], [222, 86], [218, 36], [178, 10], [150, -30], [150, -84], [112, -118], [56, -112], [12, -84], [0, -44]],
  hills: [[70, 180, 60, 7], [215, 60, 60, 9], [150, -90, 50, 5], [300, 200, 120, 24], [-130, 60, 90, 18], [80, 40, 45, 6]],
  features: [
    { k: 'pad', at: 0.1, x: 3 }, { k: 'block', at: 0.155, x: -4.6, r: 0.8 }, { k: 'block', at: 0.165, x: -2.4, r: 0.8 },
    { k: 'ramp', at: 0.315, x: 0, w: 4 }, { k: 'slick', at: 0.4, x: -2.5, r: 2 }, { k: 'pad', at: 0.475, x: 3.4 },
    { k: 'mover', at: 0.58, reach: 5, period: 5.5, r: 0.9 }, { k: 'mend', at: 0.64, x: -4.2, len: 26 },
    { k: 'slick', at: 0.77, x: 2.6, r: 1.9 }, { k: 'block', at: 0.845, x: 4.8, r: 0.8 }, { k: 'pad', at: 0.885, x: -3 }, { k: 'mover', at: 0.945, reach: 4.5, period: 4.5, r: 0.9 },
  ],
});
