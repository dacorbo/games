// The soundtrack. Every note is a pure function of (cue, step), so clients that agree on the
// server's clock play the same song at the same moment without any audio being sent.
import { BRAWLS } from './brawls.ts';
import { DERBIES, type Derby } from './derbies.ts';
import { TRACKS, type Track } from './songs.ts';

export type Mode = 'lobby' | 'stroll' | 'countdown' | 'battle' | 'duel' | 'hurry' | 'brawl' | 'win' | 'champ' | 'draw' | 'lineup' | 'derby' | 'showdown' | 'trophy' | 'deadlock';
/** Play `mode` from server-clock second `start`, beginning at step `from` of the song. */
export type Cue = { mode: Mode; seed: number; start: number; from: number };
export type Voice = 'lead' | 'harm' | 'arp' | 'bass' | 'bell' | 'twang' | 'horn' | 'stab' | 'sub' | 'kick' | 'snare' | 'hat' | 'tom' | 'crash' | 'riser' | 'chug' | 'power' | 'growl' | 'shred' | 'boom' | 'crack';
export type Note = { v: Voice; n: number; d: number; g: number }; // MIDI note, length in steps, loudness

/** How far ahead sounds are cued, so a slow connection still hears them on time. */
export const LEAD = 0.12;
export const BAR = 16, SECTION = BAR * 8; // steps are 16th notes
const BPM: Record<Mode, number> = { lobby: 108, stroll: 126, countdown: 120, battle: 150, duel: 160, hurry: 176, brawl: 150, win: 150, champ: 150, draw: 110, lineup: 120, derby: 160, showdown: 171, trophy: 150, deadlock: 110 };
/** Late steps get pushed back in the lobby for a lazy shuffle. */
const swing = (c: Tune) => (lobbyish(c.mode) ? 0.28 : trackOf(c)?.swing ?? 0);

/** A battle's seed picks its song: one of the written ones, or one generated on the spot. */
export const SONGS = TRACKS.length + 1;
export const songOf = (seed: number) => seed % SONGS;
type Tune = Pick<Cue, 'mode' | 'seed'>;
const battling = (m: Mode) => m === 'battle' || m === 'duel' || m === 'hurry' || m === 'brawl';
const trackOf = (c: Tune): Track | undefined => (c.mode === 'brawl' ? BRAWLS[c.seed % BRAWLS.length] : battling(c.mode) ? TRACKS[songOf(c.seed)] : undefined);

/** Races have songs of their own. The line-up before one and the fanfare after it share its key. */
const DERBY = new Set<Mode>(['lineup', 'derby', 'showdown', 'trophy', 'deadlock']);
export const derbyOf = (seed: number) => seed % DERBIES.length;
const racing = (m: Mode) => m === 'derby' || m === 'showdown';
/** How many steps the line-up lasts: the 5 seconds before a race. */
export const LINEUP = 40;

export const stepLen = (c: Tune) => {
  const track = trackOf(c);
  if (racing(c.mode)) return 15 / (DERBIES[derbyOf(c.seed)].bpm * BPM[c.mode] / BPM.derby);
  return 15 / (track ? track.bpm * BPM[c.mode] / BPM.battle : BPM[c.mode]);
};
export const stepTime = (c: Cue, k: number) => c.start + (k + (k % 2 ? swing(c) : 0)) * stepLen(c);
export const cueAt = (cues: Cue[], t: number): Cue | undefined => cues.findLast(c => c.start <= t);
/** The next bar line that is still far enough away to announce. */
export function nextBar(c: Cue, t: number): { start: number; from: number } {
  const k = Math.max(0, Math.ceil((t + LEAD - c.start) / stepLen(c) / BAR - 1e-9)) * BAR;
  return { start: c.start + k * stepLen(c), from: c.from + k };
}

export function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MINOR = [0, 2, 3, 5, 7, 8, 10], MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR_LOOPS = [[0, 5, 2, 6], [0, 6, 5, 6], [0, 3, 5, 6], [5, 6, 0, 0], [0, 2, 6, 3], [0, 5, 3, 6]];
const MAJOR_LOOPS = [[0, 4, 5, 3], [0, 3, 4, 3], [5, 3, 0, 4], [0, 5, 3, 4], [3, 4, 2, 5]];
const LOBBY_LOOPS = [[0, 5, 1, 4], [0, 3, 1, 4], [0, 2, 3, 4], [3, 2, 1, 0]];
const RHYTHMS = ['x..x..x.x.x.x...', 'x.x.x..x..x.x.x.', 'x..x..x..x..x.x.', 'x.xx..x.x.xx..x.', 'x...x.x.x..x..x.', 'x.x..x.xx.x.x...'];
const EASY = ['x.....x...x.....', '..x...x..x..x...', 'x..x......x...x.', 'x...x..x..x.....'];
const BASS = ['x.xxx.xxx.xxx.xx', 'x.x.x.x.x.x.x.x.', 'x..x..x.x..x..x.', 'x.xx.xx.x.xx.xx.'];

type Song = { scale: number[]; root: number; a: number[]; b: number[]; bass: string };
const songs = new Map<string, Song>();
const sections = new Map<string, Note[][]>();
function remember<T>(cache: Map<string, T>, key: string, make: () => T): T {
  let v = cache.get(key);
  if (!v) {
    if (cache.size > 24) cache.clear();
    cache.set(key, (v = make()));
  }
  return v;
}

const lobbyish = (m: Mode) => m === 'lobby' || m === 'stroll';
function song(seed: number, mode: Mode): Song {
  const easy = lobbyish(mode), brawl = mode === 'brawl', derby = DERBY.has(mode), track = easy ? undefined : trackOf({ mode: brawl ? mode : 'battle', seed });
  return remember(songs, `${seed},${easy},${brawl},${derby}`, () => {
    if (derby) { const d = DERBIES[derbyOf(seed)]; return { scale: d.scale, root: d.root, a: d.parts[0].chords, b: d.parts[0].chords, bass: '' }; }
    if (track) return { scale: track.scale, root: track.root, a: track.parts[0].chords, b: track.parts[0].chords, bass: '' };
    const r = random(seed), pick = <T>(a: T[]) => a[Math.floor(r() * a.length)];
    const minor = !easy && r() < 0.7, loops = easy ? LOBBY_LOOPS : minor ? MINOR_LOOPS : MAJOR_LOOPS;
    const a = pick(loops), b = pick(loops.filter(l => l !== a));
    return { scale: minor ? MINOR : MAJOR, root: 45 + Math.floor(r() * 7), a, b, bass: pick(BASS) };
  });
}
/** Scale degree to MIDI note, for any degree including below the root. */
const pitch = (s: Song, deg: number) => s.root + s.scale[((deg % 7) + 7) % 7] + 12 * Math.floor(deg / 7);

/** A two-bar hook that bends to follow the chords, so it repeats without feeling copied. */
function melody(s: Song, r: () => number, loop: number[], rhythms: string[]): { at: number; deg: number; d: number }[] {
  const pick = <T>(a: T[]) => a[Math.floor(r() * a.length)];
  const bars = [pick(rhythms), pick(rhythms), pick(rhythms)].map(p => {
    let d = Math.floor(r() * 5);
    return [...p].map(ch => {
      if (ch !== 'x') return null;
      d += pick([-2, -1, -1, 1, 1, 2, 4, -3]);
      if (d > 8) d -= 5;
      if (d < -2) d += 4;
      return d;
    });
  });
  const out: { at: number; deg: number; d: number }[] = [];
  [0, 1, 0, 2, 0, 1, 0, 2].forEach((m, bar) => bars[m].forEach((off, i) => {
    if (off === null) return;
    const chord = loop[bar % 4];
    let deg = 14 + off;
    // Strong beats land on a chord note; everything between may pass through.
    if (i % 4 === 0) for (const t of [0, 1, -1, 2]) if ([0, 2, 4].includes((((deg + t - chord) % 7) + 7) % 7)) { deg += t; break; }
    out.push({ at: bar * BAR + i, deg, d: 1 });
  }));
  out.forEach((n, i) => (n.d = Math.min(4, (out[i + 1]?.at ?? SECTION) - n.at) * 0.9));
  return out;
}

function section(seed: number, index: number, mode: Mode): Note[][] {
  return remember(sections, `${seed},${index},${mode}`, () => {
    const track = trackOf({ mode, seed });
    if (racing(mode)) return race(DERBIES[derbyOf(seed)], index, mode);
    return lobbyish(mode) ? lobby(seed, index) : track ? written(track, index, mode) : battle(seed, index, mode);
  });
}

function battle(seed: number, index: number, mode: Mode): Note[][] {
  const s = song(seed, mode), out: Note[][] = Array.from({ length: SECTION }, () => []);
  // The main hook comes back every cycle; the other parts are new each time round.
  const kind = index % 4, cycle = Math.floor(index / 4), r = random(seed + (kind < 2 ? 17 : 101 * (index + 1)));
  const loop = kind === 2 ? s.b : s.a, hurry = mode === 'hurry', hot = hurry || mode === 'duel', up = hurry ? 2 : 0;
  const put = (at: number, v: Voice, n: number, d: number, g: number) => out[at]?.push({ v, n: n + up, d, g });
  const tune = melody(s, r, loop, RHYTHMS), drop = kind === 3;
  for (const n of tune) {
    if (drop && n.at >= SECTION / 2) break;
    put(n.at, drop ? 'bell' : 'lead', pitch(s, n.deg) + (kind === 2 ? 12 : 0), n.d, drop ? 0.5 : 0.7);
    if (kind === 1 || kind === 2 || (cycle && kind === 0)) put(n.at, 'harm', pitch(s, n.deg - 2) + (kind === 2 ? 12 : 0), n.d, 0.45);
  }
  for (let k = 0; k < SECTION; k++) {
    const i = k % BAR, bar = Math.floor(k / BAR), c = loop[bar % 4], build = drop && bar >= 4, last = bar === 7;
    const tones = [c, c + 2, c + 4, c + 7, c + 4, c + 2];
    if (!drop || k % 2 === 0 || build) put(k, 'arp', pitch(s, tones[(k + bar) % 6] + 7), 0.8, drop ? 0.45 : 0.32);
    if (drop ? i % 8 === 0 : s.bass[i] === 'x') put(k, 'bass', pitch(s, c) - 12 + (!drop && i % 4 === 2 ? 12 : 0), drop ? 7 : 1.5, 0.8);
    if (!drop) {
      if (i % 4 === 0 || (hurry && i % 8 === 6)) put(k, 'kick', 36, 1, 1);
      if (i % 8 === 4 || (hot && (i === 7 || i === 15))) put(k, 'snare', 50, 1, i % 8 === 4 ? 0.8 : 0.4);
      if (i % 4 === 2 || hot || (kind === 2 && i % 2 === 0)) put(k, 'hat', 80, i % 4 === 2 ? 1.5 : 0.5, i % 4 === 2 ? 0.5 : 0.25);
      if (last && i >= 8 && i % 2 === 0) put(k, 'tom', 60 - i, 1.5, 0.8);
    } else if (build) {
      // Snare roll that doubles in speed into the next section.
      if (i % (bar < 6 ? 4 : bar < 7 ? 2 : 1) === 0) put(k, 'snare', 45 + bar, 1, 0.25 + (k - SECTION / 2) / SECTION);
      if (k === SECTION / 2) put(k, 'riser', 40, SECTION / 2, 0.5);
    } else if (i % 4 === 0) put(k, 'hat', 80, 1, 0.4);
  }
  put(0, 'crash', 60, 12, 0.7);
  return out;
}

function written(s: Track, index: number, mode: Mode): Note[][] {
  const out: Note[][] = Array.from({ length: SECTION }, () => []), p = s.parts[s.order[index % s.order.length]];
  const hurry = mode === 'hurry', hot = hurry || mode === 'duel', up = hurry ? 2 : 0;
  const put = (at: number, v: Voice, n: number, d: number, g: number) => out[at].push({ v, n: n + up, d, g });
  const at = (deg: number) => s.root + s.scale[((deg % 7) + 7) % 7] + 12 * Math.floor(deg / 7);
  const loud = (ch: string) => (ch === 'X' ? 1 : ch === 'x' ? 0.5 : 0);
  const tune = p.lead.join('');
  for (let k = 0; k < SECTION; k++) {
    const i = k % BAR, bar = Math.floor(k / BAR), c = p.chords[bar], last = bar === 7, fill = p.fill && last;
    const deg = parseInt(tune[k], 36);
    if (Number.isFinite(deg)) {
      let d = 1;
      while (tune[k + d] === '.') d++;
      const n = at(deg + 14) + 12 * (p.octave ?? 0);
      put(k, p.voice, n, d * 0.9, 0.7);
      // The second time round, every part gets its harmony.
      const harmony = p.harmony ?? (index >= s.order.length ? -2 : 0);
      if (harmony) put(k, 'harm', at(deg + 14 + harmony), d * 0.9, 0.4);
    }
    const bass = loud(p.bass[i]), comp = loud(p.comp[i]);
    if (bass) put(k, s.bassVoice, at(c) - (s.bounce && i % 4 === 2 ? 0 : 12) + (s.bounce || i % 8 !== 4 ? 0 : 7), s.bassVoice === 'sub' ? 3.5 : 1.6, 0.5 + bass * 0.3);
    // An arpeggio takes the chord one note at a time; anything else strikes it whole.
    if (comp) for (const t of s.compVoice === 'arp' ? [[0, 2, 4, 7][k % 4]] : [0, 2, 4]) put(k, s.compVoice, at(c + t + 7), 1.2, s.compVoice === 'arp' ? 0.35 : 0.22);
    const kick = loud(p.kick[i]), snare = loud(p.snare[i]), hat = loud(p.hat[i]);
    if (kick || (hurry && i % 8 === 6)) put(k, 'kick', 36, 1, kick || 0.6);
    if (fill && i % (i < 8 ? 2 : 1) === 0) put(k, 'snare', 50, 1, 0.3 + i / 32);
    else if (snare || (hot && i === 15)) put(k, 'snare', 50, 1, (snare || 0.5) * 0.8);
    if (hat || (hot && i % 2 === 1)) put(k, 'hat', 80, hat === 1 ? 1 : 0.5, hat === 1 ? 0.42 : 0.22);
    if (last && !fill && i >= 10 && i % 2 === 0) put(k, 'tom', 60 - i, 1.5, 0.7);
  }
  put(0, 'crash', 60, 12, p.fill ? 0.4 : 0.65);
  return out;
}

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
function lineup(s: Song, k: number): Note[] {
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
function ending(s: Song, k: number, won: boolean): Note[] {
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

function lobby(seed: number, index: number): Note[][] {
  const s = song(seed, 'lobby'), out: Note[][] = Array.from({ length: SECTION }, () => []);
  const loop = index % 4 === 2 ? s.b : s.a, r = random(seed + (index % 2 ? 900 + index : 31));
  const put = (at: number, v: Voice, n: number, d: number, g: number) => out[at]?.push({ v, n, d, g });
  if (index) for (const n of melody(s, r, loop, EASY)) put(n.at, index % 4 === 3 ? 'lead' : 'bell', pitch(s, n.deg) + 12, n.d + 1, index % 4 === 3 ? 0.4 : 0.6);
  for (let k = 0; k < SECTION; k++) {
    const i = k % BAR, c = loop[Math.floor(k / BAR) % 4];
    if (i === 0 || i === 6 || i === 10) put(k, 'bass', pitch(s, c + (i === 6 ? 4 : 0)) - 12, i ? 3 : 4, 0.7);
    if (i === 4 || i === 7 || i === 12) for (const t of [0, 2, 4, 6]) put(k, 'harm', pitch(s, c + t + 7), 1, 0.2);
    if (i === 0 || i === 10) put(k, 'kick', 36, 1, 0.5);
    if (i === 4 || i === 12) put(k, 'snare', 60, 1, 0.22);
    if (i % 2 === 0 || i === 15) put(k, 'hat', 84, 0.5, i % 4 ? 0.22 : 0.12);
  }
  return out;
}

function jingle(c: Cue, k: number): Note[] {
  const s = song(c.seed, c.mode), out: Note[] = [];
  const put = (v: Voice, n: number, d: number, g: number) => out.push({ v, n, d, g });
  if (c.mode === 'countdown') {
    if (k >= 24) return out;
    if (k % 8 === 0) { put('lead', pitch(s, 14), 3, 0.8); put('bass', pitch(s, 0), 3, 0.8); put('kick', 36, 1, 1); }
    if (k === 0) put('riser', 40, 24, 0.5);
    if (k >= 16 || k % 4 === 0 || (k >= 8 && k % 2 === 0)) put('snare', 45 + k / 3, 1, 0.15 + k / 50);
    return out;
  }
  const M = (deg: number) => 57 + MAJOR[((deg % 7) + 7) % 7] + 12 * Math.floor(deg / 7);
  if (c.mode === 'draw') {
    const i = [0, 4, 8, 12].indexOf(k);
    if (i >= 0) { put('lead', 69 - i, i === 3 ? 10 : 3, 0.6); put('harm', 63 - i, i === 3 ? 10 : 3, 0.5); put('bass', 45 - i, 3, 0.8); }
    return out;
  }
  // Win: a quick run up. Champion: the run, then a second, bigger one.
  const r = random(c.seed), top = [7, 9, 11][Math.floor(r() * 3)], run = [0, 2, 4, 7, 9];
  const at = (base: number, shift: number) => {
    const j = k - base;
    if (j >= 0 && j < 10 && j % 2 === 0) { const d = run[j / 2] + shift; put('lead', M(d + 7), 1.6, 0.7); put('harm', M(d + 4), 1.6, 0.5); put('snare', 50, 1, 0.35); }
    if (j === 10) {
      for (const t of [0, 2, 4]) put('harm', M(top + t), 11, 0.4);
      put('lead', M(top + 7), 11, 0.7); put('bass', M(top) - 24, 11, 0.8); put('crash', 60, 12, 0.8); put('kick', 36, 1, 1);
    }
  };
  at(0, 0);
  if (c.mode === 'champ') {
    at(16, 2);
    if (k >= 26 && k < 40) { put('arp', M([0, 2, 4, 7][k % 4] + 14), 0.8, 0.5); if (k % 4 === 2) put('kick', 36, 1, 0.8); }
  }
  return out;
}

/** The notes that begin on step `k` after the cue starts. */
export function notes(c: Cue, k: number): Note[] {
  if (c.mode === 'lineup') return lineup(song(c.seed, c.mode), k);
  if (c.mode === 'trophy' || c.mode === 'deadlock') return ending(song(c.seed, c.mode), k, c.mode === 'trophy');
  if (battling(c.mode) || lobbyish(c.mode) || racing(c.mode)) {
    const step = c.from + k;
    return section(c.seed, Math.floor(step / SECTION), c.mode)[step % SECTION];
  }
  return jingle(c, k);
}

/** A note of the chord playing at server time `t`, so sound effects stay in tune with the song. */
export function chordTone(c: Cue | undefined, t: number, i: number): number {
  if (!c) return 69;
  const s = song(c.seed, c.mode), step = c.from + Math.max(0, Math.floor((t - c.start) / stepLen(c)));
  const index = Math.floor(step / SECTION), track = trackOf(c);
  const derby = racing(c.mode) ? DERBIES[derbyOf(c.seed)] : undefined;
  const loop = derby ? derby.parts[derby.order[index % derby.order.length]].chords : track ? track.parts[track.order[index % track.order.length]].chords : index % 4 === 2 ? s.b : s.a;
  const chord = derby || battling(c.mode) || lobbyish(c.mode) ? loop[Math.floor(step / BAR) % loop.length] : 0;
  return pitch(s, chord + [0, 2, 4][i % 3] + 7 * Math.floor(i / 3)) + (c.mode === 'hurry' || c.mode === 'showdown' ? 2 : 0);
}
