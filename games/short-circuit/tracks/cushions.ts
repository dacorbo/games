import type { TrackDef } from '../track.ts';

export default {
  name: 'Cushion Canyon', room: 'lounge', tip: 'One long straight, crossed twice by bridges of books.', half: 5.4,
  knots: [[24, 36], [44, 36], [64, 36], [88, 36], [105, 36.5], [117, 44], [117, 57], [105, 63.5, 0.3], [93, 58, 2], [87, 48, 5.5], [84, 36, 6], [80, 22, 4.5], [72, 11, 0], [58, 9, 0.2], [49, 20, 3.8], [46, 36, 6], [42, 50, 4], [33, 61, 0], [18, 62.5], [9.5, 50], [12.5, 39]],
  zones: [
    { kind: 'pad', s: 69, len: 13, d: 3.3, w: 3.8 }, { kind: 'pad', s: 266, len: 14, d: 3.3, w: 3.8 },
    { kind: 'zip', s: 34, len: 5, d: -2.9, w: 3.6 }, { kind: 'zip', s: 176, len: 5, d: 2.6, w: 3.4 },
    { kind: 'rug', s: 44, len: 9, d: 2.9, w: 4.6 }, { kind: 'rug', s: 194, len: 14, d: -3, w: 4 },
  ],
  ramps: [{ s: 37, len: 6, d: 2.9, w: 4, h: 1.6 }],
  blocks: [{ kind: 'ball', s: 100, d: 0, r: 1.2, swing: 3, period: 4.4 }, { kind: 'cube', s: 201, d: 1.8, r: 1.1 }, { kind: 'cotton', s: 284, d: 0, r: 1.3 }],
  switches: [{ s: 283, d: 4.4 }],
  props: [
    { kind: 'mat', x: 64, y: 24, w: 20, h: 12, color: '#7a4f5f' }, { kind: 'mat', x: 65, y: 56, w: 28, h: 18, color: '#5a5f85' }, { kind: 'bear', x: 64, y: 57, w: 11, h: 13, turn: 0.25 }, { kind: 'books', x: 18, y: 16, w: 14, h: 10, turn: 0.3, color: '#b5674f' }, { kind: 'plant', x: 34, y: 10, w: 11, h: 11 },
    { kind: 'ball', x: 101, y: 20, w: 9, h: 9, color: '#c9674f' }, { kind: 'box', x: 115, y: 13, w: 14, h: 11, turn: -0.3, color: '#8a6a4f' }, { kind: 'cube', x: 98, y: 8, w: 5, h: 5, turn: 0.4, color: '#619653' }, { kind: 'plate', x: 64, y: 22, w: 10, h: 10 }, { kind: 'yarn', x: 25, y: 49, w: 6, h: 6, color: '#d9a04b' }, { kind: 'plant', x: 122, y: 67, w: 6, h: 6 }, { kind: 'cube', x: 103, y: 49, w: 4, h: 4, turn: 0.2, color: '#4579a8' }, { kind: 'ball', x: 7, y: 25, w: 7, h: 7, color: '#6d5b9f' },
  ],
  overs: [{ kind: 'sofa', x: 12.5, y: 62, w: 23, h: 18 }, { kind: 'table', x: 65, y: 37, w: 16, h: 17 }],
  lamps: [{ x: 64, y: 24, r: 50, color: '#ffd9a0' }, { x: 22, y: 22, r: 44, color: '#ffc890' }, { x: 106, y: 22, r: 46, color: '#ffc890' }, { x: 64, y: 68, r: 46, color: '#ffb984' }],
} satisfies TrackDef as TrackDef;
