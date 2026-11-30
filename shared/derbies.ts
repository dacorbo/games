// Racing songs for Repo Derby: distorted guitars over hard drums. A part is 8 bars of 16 steps.
// Riff: 'x' is a muted chug on the root, a digit an open power chord on that scale degree, '.' holds it and '_' rests.
// Lead: as in songs.ts. Rhythms: X loud, x soft, '.' silent.
type Part = { chords: number[]; riff: string[]; lead: string[]; harmony?: number; kick: string; snare: string; hat: string; fill?: boolean };
export type Derby = { name: string; bpm: number; root: number; scale: number[]; parts: Part[]; order: number[] };

const NONE = Array<string>(8).fill('________________');
const twice = (bars: string[]) => [...bars, ...bars];
const THRASH = { kick: 'X.xxX.xxX.xxX.xx', snare: '....X.......X...', hat: 'X.x.X.x.X.x.X.x.' } as const;
const GROOVE = { kick: 'X..X..X...XX..X.', snare: '....X.......X...', hat: 'X...X...X...X...' } as const;
const BREAK = { kick: 'X.........X..X..', snare: '....X..x.x..X..x', hat: 'X.x.X.x.X.x.X.xx' } as const;
const HALF = { kick: 'X.....X..X......', snare: '........X.......', hat: 'X...X...X...X...' } as const;

export const DERBIES: Derby[] = [
  { // galloping thrash, forever a half step from home
    name: 'Scrap Iron', bpm: 164, root: 40, scale: [0, 1, 3, 5, 7, 8, 10], order: [0, 1, 2, 1, 0, 3, 2, 1],
    parts: [
      { ...THRASH, chords: [0, 0, 0, 1, 0, 0, 5, 6], lead: NONE, riff: [
        'x_xxx_xxx_xx1...', 'x_xxx_xxx_xx3.1.', 'x_xxx_xxx_xx1...', 'x_xx1...x_xx3...',
        'x_xxx_xxx_xx1...', 'x_xxx_xxx_xx3.1.', '5...x_xx5...x_xx', '6...x_xx6.6.6.6.'] },
      { ...THRASH, harmony: -2, chords: [0, 0, 5, 5, 3, 3, 1, 1], riff: [
        '0...x_xx0...x_xx', '0...x_xx0.x.0.x.', '5...x_xx5...x_xx', '5...x_xx5.x.5.x.',
        '3...x_xx3...x_xx', '3...x_xx3.x.3.x.', '1...x_xx1...x_xx', '1.x.1.x.1.1.1.1.'], lead: [
        '4...............', '5.......4.......', '7...............', '9.......7.......',
        '7...............', '5.......3.......', '8...............', '5...4...3...1...'] },
      { ...GROOVE, hat: 'X.x.X.x.X.x.X.x.', harmony: 2, chords: [0, 0, 1, 1, 0, 0, 6, 6], riff: twice([
        '0..0..0...x_x_x_', '0..0..0...x_3.1.', '1..1..1...x_x_x_', '1..1..1.6..6..6.']), lead: [
        '7.4.7.4.8.4.7.4.', '7.4.7.4.9.8.7.5.', '8.5.8.5.9.5.8.5.', '8.5.8.5.a.9.8.5.',
        '7.4.7.4.b.4.7.4.', 'b.9.7.4.b.9.8.7.', '8.6.8.6.a.6.8.6.', 'a.8.6.8.a.8.b.d.'] },
      { ...HALF, fill: true, chords: [0, 0, 1, 1, 0, 0, 1, 1], riff: twice([
        '0.......x__x__x_', '__________x_x_x_', '1.......x__x__x_', '1.....3.....1...']), lead: [
        '________________', '________________', '________________', '________________',
        '4...............', '................', '5...............', '8.......7...5...'] },
    ],
  },
  { // fast broken beats under a machine-like riff
    name: 'Redline', bpm: 172, root: 38, scale: [0, 2, 3, 5, 7, 8, 10], order: [0, 1, 1, 2, 3, 1, 2, 2],
    parts: [
      { ...BREAK, chords: [0, 0, 0, 0, 5, 5, 6, 6], lead: NONE, riff: [
        'x__x__x___x__x__', 'x__x__x_x_x_2.1.', 'x__x__x___x__x__', 'x__x__x_x_x_3.2.',
        '5__x__x___x__x__', '5__x__x_x_x_5.5.', '6__x__x___x__x__', '6__x__x_6.6.6.6.'] },
      { ...BREAK, chords: [0, 0, 5, 5, 3, 3, 4, 6], riff: [
        '0.....x_x_0...x_', 'x_x_0...x_x_0.0.', '5.....x_x_5...x_', 'x_x_5...x_x_5.5.',
        '3.....x_x_3...x_', 'x_x_3...x_x_3.3.', '4.....x_x_4...x_', '6.....x_6.6.6.6.'], lead: [
        '7.....6.4.......', '............2...', '5.....4.2.......', '............4...',
        '5.....7.a.......', '........9...7...', '8...............', '9.......8...6...'] },
      { ...BREAK, kick: 'X.X...X...X..X..', harmony: -2, chords: [5, 5, 6, 6, 0, 0, 4, 4], riff: [
        '5.......5...5...', '5.......5.x.5.x.', '6.......6...6...', '6.......6.x.6.x.',
        '0.......0...0...', '0.......0.x.0.x.', '4.......4...4...', '4...4...4.4.4.4.'], lead: [
        '9...............', '7.......9.......', 'a...............', '8.......a.......',
        'b...............', '9.......7.......', '8...............', 'b.......d...b...'] },
      { ...HALF, fill: true, hat: 'x...x...x...x...', chords: [0, 0, 5, 5, 3, 3, 4, 4], lead: NONE, riff: [
        '0...............', 'x_____x_x_______', '5...............', 'x_____x_x_______',
        '3...............', 'x___x___x___x___', '4.......4.......', '4...4...4.4.4444'] },
    ],
  },
  { // a heavy, shoving groove with a siren over it
    name: 'No Quarter', bpm: 146, root: 41, scale: [0, 2, 3, 5, 7, 8, 11], order: [0, 0, 1, 2, 1, 3, 2, 2],
    parts: [
      { ...GROOVE, chords: [0, 0, 0, 5, 0, 0, 4, 4], lead: NONE, riff: [
        '0..x__0...xx__x_', '0..x__0...xx2.1.', '0..x__0...xx__x_', '5..x__5.5..4....',
        '0..x__0...xx__x_', '0..x__0...xx2.1.', '4..x__4...xx__x_', '4..4..4.4.4.4.4.'] },
      { ...GROOVE, hat: 'X.x.X.x.X.x.X.x.', chords: [0, 0, 5, 5, 3, 3, 4, 4], riff: [
        '0.....x_0.....x_', '0...xxx_0...xxx_', '5.....x_5.....x_', '5...xxx_5...xxx_',
        '3.....x_3.....x_', '3...xxx_3...xxx_', '4.....x_4.....x_', '4.4.4.4.4.4.4.4.'], lead: [
        '7.......6.......', '7...........4...', '7.......5.......', '9...........7...',
        'a.......9.......', '7...........5...', '8.......6.......', '8...........b...'] },
      { ...THRASH, hat: 'X.x.X.x.X.x.X.x.', harmony: -2, chords: [0, 0, 5, 5, 3, 3, 4, 4], riff: [
        '0.xx0.xx0.xx0.xx', '0.xx0.xx0.xx0.0.', '5.xx5.xx5.xx5.xx', '5.xx5.xx5.xx5.5.',
        '3.xx3.xx3.xx3.xx', '3.xx3.xx3.xx3.3.', '4.xx4.xx4.xx4.xx', '4.4.4.4.44444444'], lead: [
        'b...............', 'b...9...8...7...', '9...............', 'c...b...9...7...',
        'a...............', 'c...a...9...7...', '8...............', '6...8...b...d...'] },
      { ...HALF, fill: true, chords: [0, 0, 0, 0, 5, 5, 4, 4], riff: [
        '0...........x_x_', '0...........x_x_', '0.......x__x__x_', '0.......x__x__x_',
        '5...........x_x_', '5.......x__x__x_', '4.......4...4...', '4.4.4.4.44444444'], lead: [
        '________________', '________7.......', '........6.......', '................',
        '9...............', '........7.......', '8...............', 'b.......d.......'] },
    ],
  },
];
