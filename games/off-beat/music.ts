// Songs for Off Beat, written like the ones in shared/songs.ts but with the beat up front. Part 0 is the
// soundcheck; then verse, big part, half-time break, and turntable bridge. `order` follows the game's set list.
import { register, writtenStyle } from '../../shared/music.ts';
import type { Track } from '../../shared/songs.ts';

const SILENT = Array<string>(8).fill('________________');
const REST = { lead: SILENT, voice: 'bell', comp: '................', kick: 'X...X...X...X...', snare: '....X.......X...', hat: 'X...x...x...x...', bass: 'X.......X.......' } as const;
const STOMP = { kick: 'X...X...X...X...', snare: '....X.......X...', hat: '..x...x...x...xx' } as const;
const HALF = { kick: 'X.......X.......', snare: '........X.......', hat: 'x...x...x...x...' } as const;

export const BRAWLS: Track[] = [
  { // clattering desert funk
    name: 'Rimshot Rodeo', bpm: 112, swing: 0.06, root: 43, scale: [0, 2, 4, 5, 7, 9, 10], bassVoice: 'bass', compVoice: 'stab', bounce: true, order: [0, 1, 4, 3, 2, 1, 2, 3, 2],
    parts: [
      { ...REST, fill: true, chords: [0, 0, 0, 0, 0, 0, 6, 6] },
      { ...STOMP, voice: 'twang', bass: 'X..x..X.X..x..x.', comp: '..X...X...X...X.', chords: [0, 0, 6, 6, 3, 3, 0, 4], lead: [
        '0.2.4...__4_2_0_', '2...0...________', '6.5.4...__2_4_6_', '5...3...________',
        '3.5.7...__7_5_3_', '5...7...9.7.5...', '4.4_2.0.__0_2_4_', '8...6...4_4_6_8_'] },
      { ...STOMP, voice: 'horn', harmony: -2, fill: true, bass: 'X.X.X.X.X.X.X.X.', comp: 'X..X..X.X..X..X.', snare: '....X..x....X.xx', hat: 'X.x.X.x.X.x.X.x.', chords: [0, 0, 5, 5, 3, 3, 6, 4], lead: [
        '7...7_7_9.7.4...', '7_9_b...9...7...', '9...9_9_b.9.7...', '9_7_5...7...9...',
        '7...7_5_7.a.9...', 'a_9_7...5...3...', '6_8_a...8...6...', '8_8_8_8_b_b_b_b_'] },
      { ...HALF, voice: 'bell', octave: 1, bass: 'X.......x...X...', comp: '................', fill: true, chords: [5, 5, 3, 3, 0, 0, 4, 4], lead: [
        '2.......4.......', '5...4...2.......', '3.......5.......', '7...5...3.......',
        '4.......2.......', '0...2...4.......', '4.......6.......', '8...6...4...2...'] },
      { ...STOMP, voice: 'lead', bass: 'X..X..X.X..X..X.', comp: '....x.......x.x.', chords: [3, 3, 0, 0, 3, 3, 4, 4], lead: [
        '3_3_5_7_5_3_____', '__3_5_7_a...9...', '4_4_2_0_2_4_____', '__4_2_0_7...4...',
        '3_5_7_9_7_5_____', '__7_9_a_c...a...', '8_6_4_6_8_6_4___', '__4_6_8_b...b...'] },
    ],
  },
  { // dark, rolling warehouse beat
    name: 'Cowbell Cartel', bpm: 120, swing: 0, root: 41, scale: [0, 2, 3, 5, 7, 8, 10], bassVoice: 'sub', compVoice: 'stab', bounce: false, order: [0, 1, 2, 4, 2, 3, 2, 4, 2],
    parts: [
      { ...REST, fill: true, chords: [0, 0, 0, 0, 0, 0, 6, 6] },
      { ...STOMP, voice: 'bell', bass: '..X...X...X...X.', comp: '...X..X....X..X.', chords: [0, 0, 0, 0, 5, 5, 6, 6], lead: [
        '7_7___4_7_______', '7_7___9_7___4___', '7_7___4_7_______', 'b_9___7_4_______',
        '9_9___7_9_______', '9_9___c_9___7___', '8_8___6_8_______', 'a_8___6_8_a_b___'] },
      { ...STOMP, voice: 'lead', harmony: -2, fill: true, bass: 'X.xxX.xxX.xxX.xx', comp: 'X..X..X...X..X..', hat: 'x.X.x.X.x.X.x.X.', chords: [0, 0, 5, 5, 3, 3, 6, 6], lead: [
        '7.....9.7.4.....', 'b.....9.7.......', '9.....7.5.7.....', 'c.....b.9.......',
        'a.....9.7.5.....', '7.....9.a.......', '8.....a.b.a.....', '8_8_8_8_a_a_b_b_'] },
      { ...HALF, voice: 'twang', bass: 'X...............', comp: '..........x...x.', fill: true, chords: [0, 0, 5, 5, 3, 3, 6, 4], lead: [
        '4...............', '2...0...........', '5...............', '4...2...........',
        '7...............', '5...3...........', '6...........4...', '8...6...4...1...'] },
      { ...STOMP, voice: 'horn', bass: 'X..X..X...X..X..', comp: '................', snare: '....X.......X..x', chords: [3, 3, 0, 0, 5, 5, 4, 4], lead: [
        '5...7...a...7...', '5...3...________', '4...7...b...7...', '4...2...________',
        '7...9...c...9...', '7...5...________', '8...b...8...6...', '4...6...8...b...'] },
    ],
  },
  { // a brass band falling down the stairs, in time
    name: 'Two Left Feet', bpm: 126, swing: 0.24, root: 46, scale: [0, 2, 3, 5, 7, 9, 10], bassVoice: 'bass', compVoice: 'harm', bounce: false, order: [0, 4, 3, 2, 2, 1, 4, 3, 2],
    parts: [
      { ...REST, fill: true, chords: [0, 0, 0, 0, 3, 3, 4, 4] },
      { ...STOMP, voice: 'horn', bass: 'X...X...X...X...', comp: '..X...X...X...X.', chords: [0, 0, 3, 3, 0, 0, 4, 4], lead: [
        '4..34...2...0...', '__0_2_4_7.......', '5..45...3.......', '__3_5_7_a.......',
        '9..89...7...4...', '__4_2_0_2.......', '6..56...4...1...', '4_6_8_6_4.......'] },
      { ...STOMP, voice: 'horn', harmony: -2, fill: true, bass: 'X...X...X...X.X.', comp: '..X...X...X...X.', snare: 'x..xX..xx..xX.xx', hat: 'X.x.X.x.X.x.X.x.', chords: [3, 3, 0, 0, 3, 4, 0, 4], lead: [
        'a..9a...c...a...', '7...5...7.......', '9..89...b...9...', '7...4...7.......',
        'a..9a...c...a...', '8..78...b...8...', '7...9...b...9...', '8_8_b_b_8_8_b_b_'] },
      { ...HALF, voice: 'bell', octave: 1, bass: 'X.......X.......', comp: '....x.......x...', fill: true, chords: [5, 5, 0, 0, 3, 3, 4, 4], lead: [
        '5.......7.......', '9.......________', '4.......7.......', '9.......________',
        '3.......5.......', '7.......________', '6.......4.......', '1...4...6...8...'] },
      { ...STOMP, voice: 'lead', bass: 'X.....X.X.....X.', comp: '....x.......x...', chords: [0, 3, 0, 3, 5, 5, 4, 4], lead: [
        '4_5_4_2_0_______', '5_7_5_3_________', '7_9_7_4_2_______', 'a_9_7_5_3_______',
        '9_b_9_7_5_______', '7_9_c...b_9_7___', '8_6_4_6_8_______', 'b_8_6_8_b.......'] },
    ],
  },
];

declare module '../../shared/music.ts' { interface Modes { brawl: true } }
register({ brawl: writtenStyle('brawl', seed => BRAWLS[seed % BRAWLS.length]) });
