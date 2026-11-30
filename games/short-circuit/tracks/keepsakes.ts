import type { TrackDef } from '../track.ts';

export default {
  name: 'Keepsake Run', room: 'attic', tip: 'Tight and dusty, with a hairpin. Pads are rare, so save some charge.', half: 5.2,
  knots: [[26, 9], [48, 9], [76, 9], [102, 9], [117, 17], [118, 33], [105, 43, 0], [84, 43, 0], [62, 43], [45, 43], [35, 47], [34.5, 58], [44, 63], [70, 63, 0.5], [83, 58, 4], [88, 43, 6], [84, 31, 4], [72, 25.5, 0], [48, 25.5], [24, 26], [11.5, 24], [8.5, 17], [12.5, 10.5]],
  zones: [
    { kind: 'pad', s: 92, len: 13, d: 3.1, w: 3.8 }, { kind: 'pad', s: 338, len: 13, d: 3.1, w: 3.8 },
    { kind: 'zip', s: 56, len: 5, d: -2.6, w: 3.6 }, { kind: 'zip', s: 226, len: 5, d: 2.6, w: 3.6 }, { kind: 'zip', s: 318, len: 5, d: -2.6, w: 3.4 },
    { kind: 'rug', s: 32, len: 9, d: 2.7, w: 4.6 }, { kind: 'rug', s: 168, len: 10, d: -2.6, w: 4.4 }, { kind: 'rug', s: 124, len: 9, d: -3, w: 3.8 },
  ],
  ramps: [{ s: 25, len: 6, d: 2.7, w: 4, h: 1.6 }, { s: 161, len: 6, d: -2.6, w: 4, h: 1.6 }],
  blocks: [{ kind: 'cotton', s: 112, d: 0, r: 1.3 }, { kind: 'ball', s: 222, d: 0, r: 1.1, swing: 2.8, period: 4 }, { kind: 'cube', s: 342, d: -1.4, r: 1 }],
  switches: [{ s: 214, d: -4.2 }],
  props: [
    { kind: 'trunk', x: 16, y: 52, w: 20, h: 13, turn: 0.1 }, { kind: 'frame', x: 17, y: 38, w: 13, h: 9, turn: -0.3 }, { kind: 'box', x: 110, y: 62, w: 15, h: 11, turn: 0.2, color: '#9c7a52' }, { kind: 'box', x: 121, y: 52, w: 9, h: 8, turn: -0.3, color: '#8a6a4f' },
    { kind: 'plant', x: 102, y: 54, w: 6, h: 6 }, { kind: 'books', x: 100, y: 26, w: 10, h: 8, turn: -0.3, color: '#7a4f5f' }, { kind: 'cube', x: 107, y: 31, w: 4, h: 4, turn: 0.4, color: '#b5674f' }, { kind: 'yarn', x: 62, y: 53, w: 5, h: 5, color: '#b5674f' }, { kind: 'ball', x: 28, y: 66, w: 6, h: 6, color: '#4579a8' }, { kind: 'cube', x: 50, y: 34.3, w: 4, h: 4, turn: 0.2, color: '#c09a3f' }, { kind: 'rocket', x: 24, y: 67, w: 3, h: 8, turn: 1.5 }, { kind: 'mat', x: 98, y: 27, w: 17, h: 14, color: '#5f5a4a' }, { kind: 'bear', x: 5, y: 64, w: 7, h: 8, turn: 0.2 },
  ],
  overs: [{ kind: 'table', x: 41, y: 17.5, w: 14, h: 33 }, { kind: 'rack', x: 117, y: 26, w: 18, h: 9 }],
  lamps: [{ x: 22, y: 44, r: 50, color: '#ffc890' }, { x: 100, y: 27, r: 50, color: '#ffd9a0' }, { x: 97, y: 69, r: 40, color: '#ffb984' }, { x: 60, y: 52, r: 30, color: '#b7a0ff' }, { x: 58, y: 17, r: 30, color: '#ffc890' }],
} satisfies TrackDef as TrackDef;
