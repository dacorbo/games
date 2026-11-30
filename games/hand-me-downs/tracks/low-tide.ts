import { defineTrack } from '../track.ts';

export default defineTrack({
  name: 'Low Tide Lane', tip: 'Flat out along the quay, then in and out of the containers.', theme: 'harbor', half: 6.2, verge: 3,
  path: [[0, 0, 7], [0, 80, 7], [4, 160, 7], [34, 206], [84, 206], [112, 168], [106, 116], [134, 80], [182, 88], [208, 128], [252, 140], [284, 106], [280, 50], [240, 14], [226, -36], [246, -84], [218, -124], [160, -118], [126, -84], [78, -94], [42, -126], [10, -106], [0, -60, 7]],
  hills: [[210, 120, 60, 6], [245, -20, 50, 7], [60, 210, 50, 3], [-160, 100, 80, 5], [370, -40, 90, 20]],
  features: [
    { k: 'pad', at: 0.045, x: -3.5 }, { k: 'pad', at: 0.1, x: 3.5 }, { k: 'slick', at: 0.135, x: -2, r: 2.2 }, { k: 'mover', at: 0.255, reach: 4.5, period: 5, r: 1.1 },
    { k: 'mend', at: 0.3, x: 4.4, len: 24 }, { k: 'block', at: 0.375, x: 0, r: 1.1 }, { k: 'pad', at: 0.45, x: -3 }, { k: 'slick', at: 0.53, x: 2.5, r: 2.2 },
    { k: 'ramp', at: 0.595, x: -2.5, w: 4.4 }, { k: 'block', at: 0.66, x: 4.6, r: 1.1 }, { k: 'mover', at: 0.735, reach: 4.6, period: 4.4, r: 1.1 }, { k: 'pad', at: 0.79, x: 3 },
    { k: 'slick', at: 0.865, x: -3, r: 2 }, { k: 'ramp', at: 0.955, x: 0, w: 4.4 },
  ],
});
