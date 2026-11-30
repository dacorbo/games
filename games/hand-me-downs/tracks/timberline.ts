import { defineTrack } from '../track.ts';

export default defineTrack({
  name: 'Timberline', tip: 'Up one side of the hill and much too fast down the other.', theme: 'pass', half: 5.8, verge: 4,
  path: [[0, 0], [0, 56], [-8, 112], [10, 160], [58, 176], [104, 156], [134, 116], [180, 108], [222, 136], [264, 126], [284, 82], [262, 38], [214, 24], [170, -4], [182, -54], [226, -84], [214, -130], [160, -144], [108, -124], [64, -138], [18, -120], [0, -64]],
  hills: [[230, 110, 80, 17], [60, 170, 55, 6], [190, -110, 55, 7], [10, -110, 50, 4], [400, 170, 95, 40], [-120, 150, 80, 28], [100, 30, 55, 9]],
  features: [
    { k: 'pad', at: 0.07, x: 2.8 }, { k: 'slick', at: 0.16, x: -2.6, r: 2.1 }, { k: 'block', at: 0.27, x: 3.6, r: 1 }, { k: 'pad', at: 0.325, x: -2.8 },
    { k: 'mend', at: 0.385, x: 4, len: 24 }, { k: 'mover', at: 0.455, reach: 4.2, period: 4.8, r: 1.1 }, { k: 'ramp', at: 0.535, x: 0, w: 5 }, { k: 'slick', at: 0.615, x: 2.4, r: 2.1 },
    { k: 'block', at: 0.66, x: -3.6, r: 1 }, { k: 'pad', at: 0.73, x: 3 }, { k: 'mover', at: 0.81, reach: 4.2, period: 4, r: 1.1 }, { k: 'slick', at: 0.89, x: -1.6, r: 2 }, { k: 'pad', at: 0.95, x: 0 },
  ],
});
