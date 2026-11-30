// Written songs for battles. A part is 8 bars of 16 steps.
// Lead: a scale degree in base 36 starts a note, '.' holds it, '_' rests. Rhythms: X loud, x soft, '.' silent.
import type { Voice } from './music.ts';

type Part = { chords: number[]; lead: string[]; voice: Voice; octave?: number; harmony?: number; bass: string; comp: string; kick: string; snare: string; hat: string; fill?: boolean };
export type Track = { name: string; bpm: number; swing: number; root: number; scale: number[]; bassVoice: Voice; compVoice: Voice; bounce: boolean; parts: Part[]; order: number[] };

const SURF = { voice: 'twang', bass: 'X.xxX.xxX.xxX.xx', comp: '....X.......X.x.', kick: 'X.....X.X.....X.', snare: '....X..X....X...', hat: 'X.x.X.x.X.x.X.x.' } as const;
const DISCO = { voice: 'horn', bass: 'X.x.X.x.X.x.X.xx', comp: '..X...X...X..X..', kick: 'X...X...X...X...', snare: '....X.......X..x', hat: '..X.x.X...X.x.X.' } as const;
const MARCH = { voice: 'horn', bass: 'X...X...X...X...', comp: '..X...X...X...X.', kick: 'X.......X.......', snare: 'X..xX.x.X.xxX.x.', hat: '....x.......x...' } as const;
const BREAK = { voice: 'bell', bass: 'X.....X...X..x..', comp: 'x..x..x..x..x.x.', kick: 'X.........X.....', snare: '....X..x.x..X..x', hat: 'X.x.X.x.X.x.X.xx' } as const;

export const TRACKS: Track[] = [
  { // frantic surf guitar over a galloping bass
    name: 'Short Fuse', bpm: 158, swing: 0, root: 40, scale: [0, 2, 3, 5, 7, 8, 11], bassVoice: 'bass', compVoice: 'stab', bounce: false, order: [0, 1, 0, 2],
    parts: [
      { ...SURF, chords: [0, 0, 3, 0, 5, 3, 4, 4], lead: [
        '4.4.5.4.2...0.2.', '4...7...4.......', '5.5.7.5.3...5.7.', '4.5.4.2.0.......',
        '7.7.9.7.5...7.9.', 'a...9...7...5...', '8.8.9.8.6.8.6.4.', '6.......4_4_6_8_'] },
      { ...SURF, harmony: -2, chords: [5, 5, 0, 0, 3, 3, 4, 4], lead: [
        '9...7...5...7...', '9.9.a.9.7.......', '9...7...4...2...', '4.4.5.4.2.......',
        'a...9...7...5...', '7.7.9.a.9.7.5...', '6...8...b...8...', '6666____8888bbbb'] },
      { ...SURF, comp: '................', kick: 'X...X...X...X...', snare: '..............x.', hat: 'x.......x.......', fill: true, chords: [0, 0, 5, 5, 0, 0, 4, 4], lead: [
        '0_0_2_0_________', '4_4_5_4_________', '5_5_7_5_________', '9_9_a_9_________',
        '7_7_9_7_4_2_0___', '2_4_7_9_b_9_7___', '4444666688886666', '8888bbbb88886666'] },
    ],
  },
  { // four-on-the-floor funk with brass stabs
    name: 'Demolition Disco', bpm: 128, swing: 0.08, root: 45, scale: [0, 2, 3, 5, 7, 9, 10], bassVoice: 'bass', compVoice: 'stab', bounce: true, order: [0, 1, 0, 2],
    parts: [
      { ...DISCO, chords: [0, 0, 3, 3, 0, 0, 6, 3], lead: [
        '__4_4__6___4_2__', '0...__2_3_2_0___', '__5_5__7___5_3__', '7.....5.3___5_6_',
        '__7_7__9___7_4__', '6.4.2...0_______', '__6_6__8___a_8__', '7...5...3_5_7_9_'] },
      { ...DISCO, harmony: -2, chords: [2, 2, 6, 6, 3, 3, 4, 4], lead: [
        '9.......8...6...', '4...6...9.......', '8.......6...a...', '8...6.......5...',
        '7.......9...a...', '9...7...5.......', 'b.......a...8...', '6_6_8_8_b_b_8___'] },
      { ...DISCO, voice: 'bell', octave: 1, comp: '................', hat: 'x.x.x.x.x.x.x.x.', bass: 'X..X..x.X.x..Xx.', fill: true, chords: [0, 0, 0, 0, 3, 3, 4, 4], lead: [
        '________________', '__0_2_4_________', '________________', '__4_2_0_________',
        '3__5__7__5__3___', '7__9__a__9__7___', '8__6__4__6__8___', 'b.......8_8_b_b_'] },
    ],
  },
  { // cheerful oompah march that swings
    name: 'Tin Army', bpm: 144, swing: 0.3, root: 43, scale: [0, 2, 4, 5, 7, 9, 11], bassVoice: 'bass', compVoice: 'harm', bounce: false, order: [0, 1, 0, 2],
    parts: [
      { ...MARCH, chords: [0, 0, 4, 4, 1, 4, 0, 0], lead: [
        '0...2...4..24...', '7...4...2...0...', '1...4...6..46...', '8...6...4.......',
        '5...3...1..35...', '8...6...4..68...', '9...7...4..57...', '7.......__4_5_6_'] },
      { ...MARCH, voice: 'lead', harmony: -2, chords: [3, 3, 0, 0, 1, 1, 4, 4], lead: [
        'a.......9...7...', '5...7...a.......', '9.......7...4...', '2...4...7.......',
        '8.......7...5...', '3...5...8.......', 'b...8...6...8...', '4...5...6...8...'] },
      { ...MARCH, voice: 'bell', octave: 1, bass: 'X.......X.......', snare: 'x.xxx.x.x.xxxxx.', kick: 'x...............', fill: true, chords: [5, 5, 2, 2, 3, 0, 4, 4], lead: [
        '5...7...5...2...', '0.......2...5...', '4...6...4...2...', '6.......4...2...',
        '3...5...7...5...', '4...2...0.......', '1...4...6...8...', 'b...a...9...8...'] },
    ],
  },
  { // fast breakbeats under a cold, sparse tune
    name: 'Gas Leak', bpm: 168, swing: 0, root: 41, scale: [0, 2, 3, 5, 7, 8, 10], bassVoice: 'sub', compVoice: 'arp', bounce: false, order: [0, 1, 2, 1],
    parts: [
      { ...BREAK, octave: 1, chords: [0, 0, 5, 5, 3, 3, 4, 6], lead: [
        '4.......7.....6.', '4...........2...', '5.......7.....6.', '5...........4...',
        '3.......5.....7.', 'a...........9...', '8.......6.....5.', '8.....6.....4...'] },
      { ...BREAK, voice: 'lead', harmony: -2, kick: 'X.X.......X..x..', chords: [5, 5, 6, 6, 0, 0, 2, 4], lead: [
        '7...5...9.......', '9.8.7...5.......', '8...6...a.......', 'a.9.8...6.......',
        '9...7...b.......', 'b.a.9...7.......', '9...6...4...6...', '8...6...4.......'] },
      { ...BREAK, octave: 1, bass: 'X...............', kick: 'x...............', snare: '................', hat: '..x...x...x...x.', fill: true, chords: [0, 0, 5, 5, 3, 3, 4, 4], lead: [
        '________4...2...', '0...............', '________5...4...', '2...............',
        '________7...5...', '3...............', '8...6...4...6...', '8...9...a...b...'] },
    ],
  },
];
