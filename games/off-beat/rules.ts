// Off Beat's rules, shared by the server and browsers.
import { BAR, SECTION, random, stepLen } from '../../shared/music.ts';
import { BRAWLS } from './music.ts';
import { defaultsOf, type GameInfo, type Setting } from '../../shared/protocol.ts';
import type { Input } from './input.ts';
import { defineGame } from '../../kit/game.ts';

export const SETTINGS = {
  song: { label: 'Song', value: 0, options: [[0, 'Shuffle'], ...BRAWLS.map((s, i): [number, string] => [i + 1, s.name])] },
  length: { label: 'Song length', value: 6, options: [[4, '4 sections'], [6, '6 sections'], [8, '8 sections']] },
  win: { label: 'Win by', value: 0, options: [[0, 'Most knockouts'], [1, 'Last one standing']] },
  hearts: { label: 'Hearts', value: 3, options: [[2, '2'], [3, '3'], [5, '5']] },
  timing: { label: 'Timing', value: 100, options: [[125, 'Relaxed'], [100, 'Normal'], [70, 'Strict']] },
  arena: { label: 'Arena changes', value: 1, options: [[1, 'On'], [0, 'Off']] },
  bots: { label: 'Extra fighters', value: 0, options: [[0, 'None'], [1, '1 bot'], [2, '2 bots'], [3, '3 bots']] },
} satisfies Record<string, Setting>;
export type Settings = Record<keyof typeof SETTINGS, number>;
export const defaults = () => defaultsOf(SETTINGS) as Settings;
export const INFO: GameInfo = {
  id: 'off-beat', name: 'Off Beat', players: [1, 8], settings: SETTINGS,
  tagline: 'Fight on the beat or trip over it.',
  about: 'The percussion section has fallen out. Step, strike, and block in time with the music while each part of the song rebuilds the floor. Strikes beat shoves, shoves beat blocks, blocks beat strikes, and missing the beat trips you. Alone, you spar with a bot.',
};

// ---- the beat ----
export const BEATS = SECTION / 4; // beats in a section
export const FIRST = BEATS / 2; // the soundcheck is half a section, and nobody gets hurt in it
/** How long after a beat's window the server keeps it open for slow connections and delayed speakers. */
export const GRACE = 0.2;
/** The furthest back, and ahead, that a press may claim to have happened. */
export const MAX_BACK = 0.4, MAX_AHEAD = 0.1;
/** How far a player can shift their own beat: later, and earlier (which must stay inside MAX_AHEAD). */
export const MAX_SHIFT = 0.2, MIN_SHIFT = -0.08;
export type Timing = { base: number; period: number; window: number; live: (beat: number) => boolean };
export const beatTime = (t: Pick<Timing, 'base' | 'period'>, beat: number) => t.base + beat * t.period;
export const periodOf = (song: number) => stepLen({ mode: 'brawl', seed: song }) * 4;
export const deadline = (t: Timing, beat: number) => beatTime(t, beat) + t.window + GRACE;
export const nextLive = (t: Timing, beat: number) => { while (!t.live(beat)) beat++; return beat; };

/** The live beat closest to a moment, how far off it was, and whether that counts. */
export function judge(t: Timing, at: number) {
  const near = Math.round((at - t.base) / t.period);
  let beat = near, off = Infinity;
  for (let b = near - 2; b <= near + 2; b++) if (t.live(b) && Math.abs(at - beatTime(t, b)) < Math.abs(off)) { beat = b; off = at - beatTime(t, b); }
  return { beat, off, ok: Math.abs(off) <= t.window, perfect: Math.abs(off) <= t.window * 0.4 };
}
/**
 * What a press does, given the next beat to be settled and which beats this player has already used.
 * Off the beat, it trips them on the next beat they could have acted on. So mashing loses every beat.
 */
export function press(t: Timing, at: number, next: number, used: (beat: number) => boolean): { beat: number; off: number; ok: boolean; perfect: boolean } | null {
  const j = judge(t, at);
  if (j.ok) return j.beat < next || used(j.beat) ? null : j;
  let beat = Math.max(j.beat, next);
  for (beat = nextLive(t, beat); used(beat); beat = nextLive(t, beat + 1));
  return beat > j.beat + 4 ? null : { ...j, beat };
}

// ---- the song ----
/** check: soundcheck. spin: rings turn each bar. break: only beats 1 and 3 count, and hits are doubled. strobe: lanes fire on beat 4. drop: pads fall away. */
export type Form = 'check' | 'open' | 'spin' | 'break' | 'strobe' | 'drop';
export const FORMS: Record<Form, { name: string; tip: string }> = {
  check: { name: 'Soundcheck', tip: 'Get in time. Nobody gets hurt yet.' },
  open: { name: 'Verse', tip: 'Clear floor. Just fight.' },
  spin: { name: 'Turntable', tip: 'Two rings of pads turn on every beat 1.' },
  break: { name: 'Half-time', tip: 'Only beats 1 and 3 count. Hits are doubled.' },
  strobe: { name: 'Light show', tip: 'Marked lanes fire on beat 4.' },
  drop: { name: 'The drop', tip: 'Striped pads fall away on beat 1.' },
};
const SETLISTS: Form[][] = [
  ['open', 'spin', 'break', 'drop', 'open', 'strobe', 'break', 'drop'],
  ['open', 'strobe', 'spin', 'drop', 'break', 'strobe', 'spin', 'drop'],
  ['spin', 'break', 'strobe', 'drop', 'open', 'spin', 'break', 'drop'],
];
/** Section 0 is the soundcheck. */
export const formOf = (song: number, section: number, s: Pick<Settings, 'arena'>): Form =>
  section <= 0 ? 'check' : s.arena ? SETLISTS[song][(section - 1) % 8] : 'open';
export const formAt = (song: number, beat: number, s: Pick<Settings, 'arena'>) => formOf(song, Math.floor(beat / BEATS), s);
export const isLive = (form: Form, beat: number) => form !== 'break' || beat % 2 === 0;
export const endBeat = (s: Pick<Settings, 'length'>) => BEATS * (1 + s.length);
export function timingOf(song: number, base: number, s: Settings): Timing {
  return { base, period: periodOf(song), window: s.timing / 1000, live: b => isLive(formAt(song, b, s), b) };
}

// ---- the floor ----
export type Floor = { w: number; h: number; pads: boolean[] };
export const sizeFor = (n: number): [number, number] => (n <= 3 ? [9, 7] : n <= 6 ? [11, 9] : [13, 9]);
/** Every song has its own floor. */
export function floorFor(song: number, w: number, h: number): Floor {
  const cx = (w - 1) / 2, cy = (h - 1) / 2;
  const pads = Array.from({ length: w * h }, (_, i) => {
    const x = i % w, y = Math.floor(i / w), ax = Math.abs(x - cx), ay = Math.abs(y - cy);
    if (song === 0) return ax + ay < cx + cy; // clipped corners
    if (song === 1) return ax > 1 || ay > 0; // a pit in the middle
    return ax !== cx - 2 || ay !== cy - 2; // four holes
  });
  return { w, h, pads };
}
export const ringOf = (f: Floor, x: number, y: number) => Math.min(x, y, f.w - 1 - x, f.h - 1 - y);
const loops = new WeakMap<Floor, number[][]>();
/** The pads of each ring that turns, in the order they travel. */
export function turning(f: Floor): number[][] {
  let out = loops.get(f);
  if (!out) {
    out = [0, 2].map((r, i) => {
      const loop: number[] = [], x2 = f.w - 1 - r, y2 = f.h - 1 - r, at = (x: number, y: number) => y * f.w + x;
      for (let x = r; x < x2; x++) loop.push(at(x, r));
      for (let y = r; y < y2; y++) loop.push(at(x2, y));
      for (let x = x2; x > r; x--) loop.push(at(x, y2));
      for (let y = y2; y > r; y--) loop.push(at(r, y));
      const solid = loop.filter(c => f.pads[c]);
      return i ? solid.reverse() : solid;
    });
    loops.set(f, out);
  }
  return out;
}
/** Where a pad's passenger is carried to when the rings turn. */
export function carried(f: Floor, cell: number): number {
  for (const l of turning(f)) { const i = l.indexOf(cell); if (i >= 0) return l[(i + 1) % l.length]; }
  return cell;
}
export type Hazards = { gone: Set<number>; warn: Set<number>; hot: Set<number>; turn: boolean };
const order = new WeakMap<Floor, Map<number, number[]>>();
/** What the floor is doing on a beat. Browsers work it out for themselves from the seed. */
export function hazards(f: Floor, form: Form, beat: number, seed: number): Hazards {
  const out: Hazards = { gone: new Set(), warn: new Set(), hot: new Set(), turn: false };
  const inSection = ((beat % BEATS) + BEATS) % BEATS, bar = Math.floor(inSection / 4), count = inSection % 4, key = seed + Math.floor(beat / BEATS) * 613;
  if (form === 'spin') out.turn = count === 0 && bar > 0;
  else if (form === 'strobe') {
    const r = random(key + bar * 31), lanes = new Set<string>();
    while (lanes.size < 4) { const row = r() < 0.5; lanes.add(row ? 'y' + Math.floor(r() * f.h) : 'x' + Math.floor(r() * f.w)); }
    const to = count === 3 ? out.hot : out.warn;
    f.pads.forEach((p, c) => { if (p && (lanes.has('x' + (c % f.w)) || lanes.has('y' + Math.floor(c / f.w)))) to.add(c); });
  } else if (form === 'drop') {
    let all = order.get(f);
    if (!all) order.set(f, (all = new Map()));
    let list = all.get(key);
    if (!list) {
      const r = random(key), rank = f.pads.map((_, c) => ringOf(f, c % f.w, Math.floor(c / f.w)) + r() * 0.95);
      all.set(key, (list = rank.map((_, c) => c).filter(c => f.pads[c]).sort((a, b) => rank[a] - rank[b])));
    }
    const upTo = (b: number) => Math.floor(list.length * 0.62 * Math.min(6, Math.max(0, b)) / 6);
    list.forEach((c, i) => { if (i < upTo(bar)) out.gone.add(c); else if (i < upTo(bar + 1) && bar < 6) out.warn.add(c); });
  }
  return out;
}

// ---- fighting ----
export const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const; // up, right, down, left
export const SOLO = 12; // groove for a solo strike
export const BACK = 4, SHIELD = 6, CREDIT = 8, OVER = 5; // beats to come back, shielded for, and that a hit earns a later fall; seconds of finale
export type Act = 'step' | 'strike' | 'block' | 'trip' | 'rest';
/** in: on the floor. out: knocked out, coming back. bench: away, or waiting for the next match. */
export type Life = 'in' | 'out' | 'bench';
export type FighterView = {
  id: number; color: number; x: number; y: number; face: number; life: Life; hp: number; groove: number;
  kos: number; falls: number; lives: number; shield: boolean; dazed: boolean; weary: boolean; // weary: blocked last beat, so can't now
};
export const LIVES = 3;
export type GameEvent =
  | { e: 'act'; id: number; act: Act; d: number; solo: boolean; beat: number }
  | { e: 'hit'; id: number; by: number; solo: boolean; beat: number }
  | { e: 'blocked' | 'shove' | 'clash'; id: number; by: number; beat: number }
  | { e: 'out'; id: number; by: number; how: 'hit' | 'fall' | 'lights'; beat: number };
export type View = {
  phase: 'play' | 'over'; song: number; seed: number; base: number; w: number; h: number;
  next: number; end: number; left: number; clock: number; fighters: FighterView[]; events: GameEvent[]; winners: number[];
};
/** Their latest press, and how the server took it. */
export type Own = { beat: number; off: number; ok: boolean; n: number } | null;
export type { Input };
export const GAME = defineGame<Settings, View, Own, Input>(INFO);
export const BOT_NAMES = ['Metro', 'Nome', 'Clicktrack'];
