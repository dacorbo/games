import type { TrackDef } from '../track.ts';

export default {
  name: 'Spill Street', room: 'kitchen', tip: 'A figure of eight with a tray for a bridge. Mind the spills and the robot vacuum.', half: 5.5,
  knots: [[28, 9], [46, 11], [60, 22], [68, 36, 0], [78, 53, 0], [92, 62], [109, 59], [118, 46], [118, 28], [111, 13, 0], [96, 9, 0], [82, 15, 3], [68, 33, 6], [56, 49, 3.5], [42, 60, 0], [24, 62.5], [11, 52], [9.5, 33], [13, 15]],
  zones: [
    { kind: 'pad', s: 124, len: 14, d: -3.4, w: 3.9 }, { kind: 'pad', s: 296, len: 14, d: 3.4, w: 3.9 },
    { kind: 'zip', s: 60, len: 5, d: 3.1, w: 3.6 }, { kind: 'zip', s: 238, len: 5, d: -3, w: 3.6 },
    { kind: 'wet', s: 82, len: 13, d: -1.4, w: 6 }, { kind: 'wet', s: 262, len: 11, d: 2, w: 5.4 }, { kind: 'wet', s: 14, len: 8, d: 3, w: 4.4 },
  ],
  ramps: [{ s: 9, len: 6, d: 3, w: 4.2, h: 1.5 }],
  blocks: [{ kind: 'vacuum', s: 164, d: 0, r: 1.8, swing: 2.8, period: 5.4 }, { kind: 'mug', s: 108, d: 0.5, r: 1.2 }, { kind: 'mug', s: 280, d: 0, r: 1.2 }],
  switches: [{ s: 110, d: -4.5 }],
  props: [
    { kind: 'plate', x: 26, y: 38, w: 13, h: 13 }, { kind: 'mug', x: 38, y: 43, w: 6, h: 6, color: '#d9674d' }, { kind: 'box', x: 34, y: 24, w: 12, h: 7, turn: -0.15, color: '#e0b04f' },
    { kind: 'plate', x: 98, y: 40, w: 13, h: 13 }, { kind: 'mug', x: 87, y: 36, w: 6, h: 6, color: '#4579a8' }, { kind: 'box', x: 98, y: 25, w: 14, h: 6, turn: 0.12, color: '#c9674f' }, { kind: 'plant', x: 64, y: 66, w: 9, h: 9 }, { kind: 'plant', x: 65, y: 6, w: 8, h: 8 },
    { kind: 'mat', x: 28, y: 37, w: 25, h: 25, color: '#8a5a52' }, { kind: 'mat', x: 101, y: 36, w: 20, h: 24, color: '#4f6f7a' },
  ],
  overs: [{ kind: 'table', x: 118, y: 36, w: 18, h: 16 }, { kind: 'rack', x: 10.5, y: 36, w: 19, h: 10 }],
  lamps: [{ x: 30, y: 38, r: 52, color: '#ffd9a0' }, { x: 99, y: 36, r: 52, color: '#ffe0ac' }, { x: 64, y: 70, r: 36, color: '#ffb984' }, { x: 64, y: 2, r: 30, color: '#9fd0e8' }],
} satisfies TrackDef as TrackDef;
