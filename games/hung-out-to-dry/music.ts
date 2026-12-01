// Songs for flying to: breezy, in major keys, over a light shuffle. Written like the ones in shared/songs.ts.
import { BAR, pitch, register, writtenStyle, type Key, type Note, type Style, type Voice } from '../../shared/music.ts';
import type { Track } from '../../shared/songs.ts';

declare module '../../shared/music.ts' { interface Modes { taxi: true; breeze: true; gale: true; homeward: true; becalmed: true } }

const MAJOR = [0, 2, 4, 5, 7, 9, 11], LYDIAN = [0, 2, 4, 6, 7, 9, 11], MIXO = [0, 2, 4, 5, 7, 9, 10];
const GLIDE = { bass: 'X.....x.X...x...', comp: '....X..x....X.x.', kick: 'X.......X.......', snare: '....x.......x..x', hat: 'X.x.X.x.X.x.X.xx' } as const;
const SWOOP = { bass: 'X.x.X.x.X.x.X.x.', comp: '..X...X...X..X..', kick: 'X...x...X...x...', snare: '....X.......X...', hat: 'x.X.x.X.x.X.x.X.' } as const;
const DRIFT = { bass: 'X.......X.......', comp: 'x..x..x..x..x.x.', kick: 'X...............', snare: '............x...', hat: 'x...x...x...x...' } as const;

export const FLIGHTS: Track[] = [
  { // a whistle over brushed drums
    name: 'Fair Wind', bpm: 126, swing: 0.1, root: 48, scale: MAJOR, bassVoice: 'bass', compVoice: 'harm', bounce: true, order: [0, 1, 0, 2, 1, 3],
    parts: [
      { ...GLIDE, voice: 'bell', chords: [0, 0, 5, 5, 3, 3, 4, 4], lead: [
        '4...2.4.7.......', '9...7.4.2.......', '5...4.5.7...9...', '7.......5.......',
        '3...5.7.a...9...', '7...5...3.......', '4...6.8.b...9...', '8...6...4.......'] },
      { ...SWOOP, voice: 'horn', chords: [3, 4, 2, 5, 3, 4, 0, 0], harmony: -2, lead: [
        'a.......9...7...', '8...9...b.......', '9.......8...6...', '7.......9.......',
        'a...9.7.a...c...', 'b...9.8.6.......', '7...4...9...7...', '7...............'] },
      { ...DRIFT, voice: 'bell', chords: [5, 3, 0, 4, 5, 3, 4, 4], lead: [
        '9...............', 'a.......7.......', '9.......7...4...', '8...............',
        '9...........c...', 'a.......9...7...', '6...8...b.......', 'b...9...8...6...'] },
      { ...SWOOP, voice: 'lead', fill: true, chords: [0, 4, 5, 3, 0, 4, 3, 4], lead: [
        '7.4.7.9.b.9.7.4.', '8.6.4.6.8.b.8.6.', '9.7.5.7.9.c.9.7.', 'a.7.5.7.a.9.7.5.',
        '7.4.7.9.b.9.b.e.', 'd.b.8.b.d.b.9.8.', 'a...9...7...5...', '6.8.b.d.b.8.6.4.'] },
    ],
  },
  { // twanging, over the sea
    name: 'Salt Line', bpm: 138, swing: 0.04, root: 45, scale: MIXO, bassVoice: 'bass', compVoice: 'stab', bounce: false, order: [0, 0, 1, 2, 1, 3],
    parts: [
      { ...SWOOP, voice: 'twang', chords: [0, 0, 6, 6, 3, 3, 0, 4], lead: [
        '7..7..9.b...9...', '7..4..2.4.......', '6..6..8.a...8...', '6..8..a.8.......',
        '5..5..7.a...9...', '7..5..3.5.......', '7..9..b.9..7..4.', '8...6...4.......'] },
      { ...SWOOP, voice: 'twang', harmony: 2, chords: [3, 3, 0, 0, 6, 6, 4, 4], lead: [
        'a...c...a.9.7...', 'a.......7.......', 'b...9...7.9.b...', '9.......7.......',
        'd...c...a.8.6...', 'a.......8.......', 'b...9...8.6.4...', '8...............'] },
      { ...DRIFT, voice: 'horn', chords: [5, 5, 3, 3, 0, 0, 4, 4], lead: [
        '9...........7...', '5...............', 'a...........9...', '7...............',
        '7...9...b.......', '9.......7.......', '8...6...8.......', 'b...............'] },
      { ...GLIDE, voice: 'twang', fill: true, chords: [0, 6, 3, 0, 0, 6, 3, 4], lead: [
        '7.9.7.4.7.9.b.9.', '6.8.6.4.6.8.a.8.', '5.7.a.7.5.7.a.c.', 'b.9.7.9.b.......',
        '7.9.7.4.7.9.b.e.', 'd.a.8.a.d.a.8.6.', '7.a.c.a.7.5.7.a.', '8.b.d.b.8.6.4.6.'] },
    ],
  },
  { // floating, with a raised fourth
    name: 'Thermals', bpm: 118, swing: 0.12, root: 50, scale: LYDIAN, bassVoice: 'sub', compVoice: 'arp', bounce: false, order: [0, 1, 0, 2, 3, 1],
    parts: [
      { ...GLIDE, voice: 'horn', chords: [0, 1, 0, 1, 4, 5, 1, 1], lead: [
        '4.......7...9...', '8.......6.......', '7...b...9...7...', 'a.......8.......',
        'b.......8...6...', '9.......7.......', '8...a...c...a...', '8...............'] },
      { ...SWOOP, voice: 'bell', harmony: -2, chords: [4, 4, 0, 0, 5, 5, 1, 1], lead: [
        'b.8.6.8.b...d...', 'b.......8.......', 'b.9.7.9.b...e...', 'b.......9.......',
        'c.9.7.9.c...e...', 'c.......9.......', 'a.8.5.8.a...c...', 'f...c...a...8...'] },
      { ...DRIFT, voice: 'bell', chords: [5, 1, 4, 0, 5, 1, 4, 4], lead: [
        '9.......7.......', 'a...........8...', 'b.......8.......', '9...7...4.......',
        '9.......c.......', 'c...........a...', 'b...........d...', 'b...8...6...4...'] },
      { ...SWOOP, voice: 'lead', fill: true, chords: [0, 1, 4, 5, 0, 1, 4, 1], lead: [
        '7...4.7.9...b...', 'a...8.a.c...a...', 'b...8.b.d...b...', 'c...9.c.e...c...',
        'b.9.7.9.b.e.b.9.', 'c.a.8.a.c.f.c.a.', 'd.b.8.b.d.b.8.6.', 'a.8.6.5.6.8.a.c.'] },
    ],
  },
];
export const songOf = (seed: number) => FLIGHTS[seed % FLIGHTS.length];
/** Three seconds of engines catching, and a step up the scale for each. */
export const TAXI = 24;
function taxi(s: Key, k: number): Note[] {
  const out: Note[] = [], put = (v: Voice, n: number, d: number, g: number) => out.push({ v, n, d, g });
  if (k >= TAXI) return out;
  if (k === 0) put('riser', 40, TAXI, 0.45);
  if (k % 8 === 0) { const d = [0, 2, 4][k / 8]; put('horn', pitch(s, 7 + d), 6, 0.7); put('harm', pitch(s, 9 + d), 6, 0.35); put('bass', pitch(s, d) - 12, 6, 0.7); put('kick', 36, 1, 0.9); }
  if (k >= 16 || k % 4 === 0 || k >= 8 && k % 2 === 0) put('snare', 46 + k / 3, 1, 0.12 + k / 60);
  return out;
}
function ending(s: Key, k: number, won: boolean): Note[] {
  const out: Note[] = [], put = (v: Voice, n: number, d: number, g: number) => out.push({ v, n, d, g });
  const tune = won ? [[0, 4], [2, 7], [4, 9], [6, 11], [10, 14]] : [[0, 9], [4, 7], [8, 4], [12, 5]], hit = tune.find(([t]) => t === k);
  if (hit) { const last = hit === tune.at(-1), d = last ? BAR + 4 : 3; put('horn', pitch(s, hit[1] + 7), d, 0.75); put('harm', pitch(s, hit[1] + 5), d, 0.4); put('bass', pitch(s, last ? 0 : hit[1] % 7) - 12, d, 0.7); if (last) { put('crash', 60, 16, 0.7); for (const t of [0, 2, 4]) put('bell', pitch(s, t + 14), d, 0.4); } put('kick', 36, 1, 0.8); }
  if (won && k < 10 && k % 2 === 0) put('snare', 50, 1, 0.3 + k / 30);
  return out;
}
const around = (bpm: number, notes: (s: Key, k: number) => Note[]): Style => ({ bpm: () => bpm, key: songOf, notes: (c, k) => notes(songOf(c.seed), k) });
const breeze = writtenStyle('breeze', songOf), gale = writtenStyle('gale', songOf);
register({
  taxi: around(120, taxi), breeze,
  // The last stretch: the same song, faster and a step up.
  gale: { ...gale, bpm: seed => songOf(seed).bpm * 1.12, up: 2 },
  homeward: around(132, (s, k) => ending(s, k, true)), becalmed: around(104, (s, k) => ending(s, k, false)),
});
