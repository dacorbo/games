import type { TrackDef } from '../track.ts';

export default {
  name: 'Past Bedtime', room: 'bedroom', tip: 'Wide and friendly. Round the toys and under the bed.', half: 5.8,
  knots: [[44, 9], [66, 9], [94, 9], [112, 14], [118.5, 32], [116, 52], [103, 62], [87, 59], [77, 46], [63, 39], [50, 46], [42, 59], [27, 62.5], [13, 55], [9.5, 35], [14, 16], [27, 9]],
  zones: [
    { kind: 'pad', s: 84, len: 14, d: 3.6, w: 4 }, { kind: 'pad', s: 250, len: 14, d: 3.6, w: 4 },
    { kind: 'zip', s: 44, len: 5, d: -3.4, w: 3.6 }, { kind: 'zip', s: 214, len: 5, d: -3.4, w: 3.6 },
    { kind: 'rug', s: 24, len: 8, d: 2.9, w: 5.2 }, { kind: 'rug', s: 184, len: 10, d: -3.6, w: 4 },
  ],
  ramps: [{ s: 17, len: 6, d: 2.9, w: 4.6, h: 1.6 }],
  blocks: [{ kind: 'cube', s: 112, d: 0.4, r: 1.2 }, { kind: 'ball', s: 160, d: 0, r: 1.2, swing: 3.4, period: 4.2 }, { kind: 'cube', s: 228, d: 0.6, r: 1.1 }],
  switches: [{ s: 131, d: 4.7 }],
  props: [
    { kind: 'mat', x: 62, y: 25, w: 62, h: 13, color: '#6f5a8f' }, { kind: 'bear', x: 100, y: 37, w: 10, h: 12, turn: -0.4 }, { kind: 'cube', x: 91, y: 45, w: 5, h: 5, turn: 0.3, color: '#b5674f' },
    { kind: 'rocket', x: 60, y: 59, w: 6, h: 14, turn: 0.5 }, { kind: 'ball', x: 71, y: 66, w: 7, h: 7, color: '#6d5b9f' }, { kind: 'books', x: 34, y: 47, w: 9, h: 7, turn: 0.2, color: '#4579a8' },
    { kind: 'cube', x: 48, y: 27, w: 4.5, h: 4.5, turn: 0.5, color: '#c09a3f' }, { kind: 'cube', x: 54, y: 24, w: 4.5, h: 4.5, turn: -0.2, color: '#619653' }, { kind: 'yarn', x: 80, y: 26, w: 6, h: 6, color: '#e58aa5' },
    { kind: 'cube', x: 28, y: 39, w: 4.5, h: 4.5, turn: 0.1, color: '#4579a8' },
  ],
  overs: [{ kind: 'bed', x: 10.5, y: 38, w: 19, h: 24 }],
  lamps: [{ x: 66, y: 28, r: 64, color: '#ffd9a0' }, { x: 37, y: 69, r: 40, color: '#ffb984' }, { x: 122, y: 5, r: 40, color: '#ffc890' }, { x: 94, y: 70, r: 30, color: '#b7a0ff' }],
} satisfies TrackDef as TrackDef;
