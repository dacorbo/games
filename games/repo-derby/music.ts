// Racing songs for Repo Derby: distorted guitars over hard drums. A part is 8 bars of 16 steps.
// Riff: 'x' is a muted chug on the root, a digit an open power chord on that scale degree, '.' holds it and '_' rests.
// Lead: as in shared/songs.ts. Rhythms: X loud, x soft, '.' silent.
import { BAR, SECTION, chordIn, pitch, register, sectioned, type Key, type Mode, type Note, type Style, type Voice } from '../../shared/music.ts';

declare module '../../shared/music.ts' { interface Modes { lineup: true; derby: true; showdown: true; trophy: true; deadlock: true } }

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

/** Races have songs of their own. The line-up before one and the fanfare after it share its key. */
export const derbyOf = (seed: number) => seed % DERBIES.length;
const song = (seed: number) => DERBIES[derbyOf(seed)];
/** How many steps the line-up lasts: the 5 seconds before a race. */
export const LINEUP = 40;

function race(s: Derby, index: number, mode: Mode): Note[][] {
  const out: Note[][] = Array.from({ length: SECTION }, () => []), p = s.parts[s.order[index % s.order.length]];
  const hot = mode === 'showdown', up = hot ? 2 : 0, riff = p.riff.join(''), tune = p.lead.join('');
  const put = (at: number, v: Voice, n: number, d: number, g: number) => out[at].push({ v, n: n + up, d, g });
  const at = (deg: number) => s.root + s.scale[((deg % 7) + 7) % 7] + 12 * Math.floor(deg / 7);
  const held = (line: string, k: number) => { let d = 1; while (line[k + d] === '.') d++; return d; };
  const loud = (ch: string) => (ch === 'X' ? 1 : ch === 'x' ? 0.5 : 0);
  for (let k = 0; k < SECTION; k++) {
    const i = k % BAR, last = k >= SECTION - BAR, fill = p.fill && last;
    if (riff[k] === 'x') { put(k, 'chug', s.root, 0.9, i % 4 ? 0.7 : 0.9); put(k, 'growl', s.root - 12, 0.9, 0.6); }
    else if (/[0-9]/.test(riff[k])) { const d = held(riff, k), n = at(+riff[k]); put(k, 'power', n, d * 0.95, 0.8); put(k, 'growl', n - 12, d * 0.95, 0.75); }
    const deg = parseInt(tune[k], 36);
    if (Number.isFinite(deg)) {
      const d = held(tune, k) * 0.95;
      put(k, 'shred', at(deg + 14), d, 0.7);
      if (p.harmony && (hot || index >= s.order.length / 2)) put(k, 'shred', at(deg + 14 + p.harmony), d, 0.4);
    }
    // The showdown never lets up on the kick.
    const kick = loud(p.kick[i]) || (hot && i % 2 === 0 ? 0.6 : 0), snare = loud(p.snare[i]), hat = loud(p.hat[i]);
    if (kick) put(k, 'boom', 36, 1, kick === 1 ? 1 : 0.65);
    if (fill && (i % 2 === 0 || i >= 8)) put(k, i >= 8 && i < 12 ? 'tom' : 'crack', 50 - (i >= 8 && i < 12 ? i - 4 : 0), 1, 0.4 + i / 32);
    else if (snare) put(k, 'crack', 50, 1, snare === 1 ? 0.9 : 0.35);
    else if (last && !fill && i >= 12) put(k, 'tom', 62 - i, 1.5, 0.75);
    if (hat) put(k, 'hat', 80, hat === 1 ? 1.5 : 0.5, hat === 1 ? 0.45 : 0.22);
    else if (hot && i % 2 === 0) put(k, 'hat', 80, 0.5, 0.2);
    if (i === 0 && (k === 0 || k === SECTION / 2)) put(k, 'crash', 60, 12, k ? 0.45 : 0.7);
  }
  return out;
}

/** Waiting on the grid: a held growl, then a heartbeat that quickens into the start. */
function lineup(s: Key, k: number): Note[] {
  const out: Note[] = [], put = (v: Voice, n: number, d: number, g: number) => out.push({ v, n, d, g });
  if (k >= LINEUP) return out;
  if (k === 0) { put('crash', 60, 14, 0.4); put('growl', s.root - 12, 16, 0.6); put('power', s.root, 10, 0.6); }
  if (k === 16) put('growl', s.root - 12 + s.scale[1], 16, 0.6);
  if (k === 8) put('riser', 40, LINEUP - 8, 0.4);
  if (k < 16 ? k % 8 === 0 || k % 8 === 3 : k < 32 ? k % 4 === 0 : k % 2 === 0) put('boom', 36, 1, 0.5 + k / 80);
  // A count in threes lands on the start: one strike a second.
  if (k >= 16 && k % 8 === 0) { put('power', s.root, 4, 0.8); put('crack', 50, 1, 0.8); }
  else if (k >= 24 && k % (k < 32 ? 2 : 1) === 0) put('chug', s.root, 0.9, 0.5 + k / 90);
  if (k >= 32) put('tom', 72 - k / 2, 1, 0.3 + k / 80);
  return out;
}
/** How a race ends: three blows and a chord left to ring, with a lead over it if somebody won. */
function ending(s: Key, k: number, won: boolean): Note[] {
  const out: Note[] = [], put = (v: Voice, n: number, d: number, g: number) => out.push({ v, n, d, g }), at = [0, 3, 6, 10].indexOf(k);
  if (at >= 0) {
    const n = pitch(s, [0, 5, 6, 0][at]) + (at < 3 || !won ? 0 : 12), d = at === 3 ? 18 : 2;
    put('power', n, d, 0.85); put('growl', n - (at < 3 || !won ? 12 : 24), d, 0.8); put('boom', 36, 1, 1); put('crack', 50, 1, 0.9);
    put('crash', 60, at === 3 ? 18 : 4, at === 3 ? 0.8 : 0.4);
    if (won) put('shred', pitch(s, [14, 16, 18, 21][at]), d, 0.75);
  }
  if (won && k === 10) put('shred', pitch(s, 18), 18, 0.45);
  return out;
}

const raceStyle = (mode: Mode, bpm: number): Style => ({
  bpm: seed => song(seed).bpm * bpm / 160, key: song, chord: (seed, step) => chordIn(song(seed), step),
  notes: sectioned(mode, (seed, i) => race(song(seed), i, mode)),
});
const around = (bpm: number, notes: (s: Key, k: number) => Note[]): Style => ({ bpm: () => bpm, key: song, notes: (c, k) => notes(song(c.seed), k) });
register({
  lineup: around(120, lineup), derby: raceStyle('derby', 160), showdown: { ...raceStyle('showdown', 171), up: 2 },
  trophy: around(150, (s, k) => ending(s, k, true)), deadlock: around(110, (s, k) => ending(s, k, false)),
});
