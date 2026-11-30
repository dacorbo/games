import { defaultsOf, type GameInfo, type Setting } from '../../shared/protocol.ts';

// Rules used by both sides: the server runs them, the client predicts movement with them.
export const W = 18, H = 10, RADIUS = 0.42, SPEED = 4.6, REACH = 1.75;
export const INTRO = 8, VERDICT = 5, OVER = 10;
export const WORK = 2.2, WIPE = 1.8, STEPS = 3;
export const CAGED = 20; // seconds a wrongly caged pigeon sits out
export const WRONG = 1; // strikes for caging the wrong pigeon
export const HEAT = 3; // seconds enough pigeons must keep staring before someone is put on the stool
export const REST = 15; // seconds between grillings
export const SPRUNG = 30; // seconds before someone let go can be grilled again
export const FLIGHT: [min: number, max: number] = [5, 9]; // seconds until word comes back about a letter
export const MIN_LEFT = 3; // the match is called off with fewer pigeons than this
export const TALK_MAX = 90;

export const SETTINGS = {
  time: { label: 'Shift length', value: 300, options: [[180, '3 min'], [300, '5 min'], [420, '7 min']] },
  quota: { label: 'Letters per pigeon', value: 5, options: [[4, '4 (light)'], [5, '5'], [6, '6 (heavy)']] },
  strikes: { label: 'Strikes allowed', value: 5, options: [[4, '4'], [5, '5'], [7, '7']] },
  cool: { label: 'Dirty work every', value: 20, options: [[15, '15 sec'], [20, '20 sec'], [30, '30 sec']] },
  grill: { label: 'Grilling time', value: 30, options: [[15, '15 sec'], [30, '30 sec'], [60, '60 sec']] },
  prints: { label: 'Feather evidence', value: 1, options: [[0, 'Off'], [1, 'On']] },
} satisfies Record<string, Setting>;
export type Settings = Record<keyof typeof SETTINGS, number>;
export const defaults = () => defaultsOf(SETTINGS) as Settings;
export const INFO: GameInfo = {
  id: 'stool-pigeon', name: 'Stool Pigeon', players: [4, 8], settings: SETTINGS,
  tagline: 'Someone here works for the cat.',
  about: 'The pigeon post works the night shift: do three jobs on each letter, then send it out the window. One of you is on the cat’s payroll and secretly fouls the tools. Read the feathers, stare down your suspect, and put them on the stool. Best with 5 or more.',
};

export const STATIONS = ['ink', 'wax', 'twine', 'scale'] as const;
export const TITLES = ['Ink', 'Wax', 'Twine', 'Scale'];
/** The four stations, then the in-tray and the window. */
export const SPOTS: readonly (readonly [x: number, y: number])[] = [[4.8, 2.1], [13.2, 2.1], [4.8, 7.9], [13.2, 7.9], [1.1, 5], [16.9, 5]];
export const TRAY = 4, WINDOW = 5;
export const STOOL = [9, 4.6] as const, CAGE = [9, 1.5] as const;
const HALF_W = 0.95, HALF_H = 0.5;
export const CALLS = ['It wasn’t me!', 'I saw something.', 'was fouled! I wiped it.', 'was clean.'];

/** During a grilling, where you stand is your vote: -1 to cage, 1 to let go, 0 for neither. */
export const side = (x: number) => (x < 7 ? -1 : x > 11 ? 1 : 0);

export type Body = { x: number; y: number };
/** One tick of walking. */
export function walk(b: Body, dx: number, dy: number, dt: number) {
  const len = Math.hypot(dx, dy) || 1, k = (Math.min(1, len) / len) * SPEED * dt;
  b.x = Math.max(RADIUS, Math.min(W - RADIUS, b.x + dx * k));
  b.y = Math.max(1, Math.min(H - RADIUS, b.y + dy * k));
  for (const [sx, sy] of SPOTS.slice(0, 4)) {
    const nx = Math.max(sx - HALF_W, Math.min(sx + HALF_W, b.x)), ny = Math.max(sy - HALF_H, Math.min(sy + HALF_H, b.y));
    const ox = b.x - nx, oy = b.y - ny, d = Math.hypot(ox, oy);
    if (d >= RADIUS) continue;
    if (d > 1e-6) { b.x = nx + (ox / d) * RADIUS; b.y = ny + (oy / d) * RADIUS; }
    else b.y = b.y < sy ? sy - HALF_H - RADIUS : sy + HALF_H + RADIUS;
  }
}
/** Which spot someone standing here can use, or -1. */
export function spotAt(b: Body) {
  let best = -1, bd = REACH;
  SPOTS.forEach(([x, y], i) => { const d = Math.hypot(b.x - x, b.y - y); if (d < bd) { bd = d; best = i; } });
  return best;
}
/** How many of a suspect's `others` it takes to put them on the stool: more than half. */
export const needed = (others: number) => Math.floor(others / 2) + 1;

export type Phase = 'intro' | 'play' | 'grill' | 'verdict' | 'over';
export type Job = { kind: 'work' | 'wipe'; at: number; u: number };
/** Whose feather it is. The color stays even when the player has gone. */
export type Print = { id: number; color: number; name: string } | null;
export type LetterView = { id: number; steps: number[]; done: number; last: number };
export type PlayerView = {
  id: number; color: number; x: number; y: number; carry: LetterView | null; job: Job | null;
  /** Who they are staring at, or 0. */
  eye: number; cleared: boolean; caged: number;
};
export type StationView = { letter: LetterView | null; print: Print };
/** A letter the cat got. A tool used on it was fouled, so here is the feather found on each before it was used. */
export type Case = { id: number; prints: { station: number; print: Print }[] };
export type Trial = { id: number; sing: number; caged: boolean | null; cage: number; spring: number };
export type Foul = { at: number; station: number; how: 'work' | 'wipe'; hit: boolean };
/** Only sent once the match is over. */
export type Reveal = { id: number; name: string; color: number; win: 'crew' | 'cat' | 'none'; why: string; fouls: Foul[] };
export type GameEvent =
  | { e: 'take' | 'put' | 'launch' | 'stamp' | 'wiped' | 'freed'; id: number }
  | { e: 'home' | 'caught' }
  | { e: 'call'; id: number; n: number; station: number }
  | { e: 'talk'; id: number; text: string }
  | { e: 'grill'; id: number }
  | { e: 'sing'; id: number; on: number }
  | { e: 'verdict'; id: number; caged: boolean };
/** Goes to everyone, so nothing here may depend on who the stool pigeon is, or on what they have fouled, until `reveal`. */
export type View = {
  time: number; clock: number; phase: Phase; left: number; shift: number;
  players: PlayerView[]; stations: StationView[]; tray: number; flying: number;
  delivered: number; quota: number; strikes: number; limit: number;
  heat: { id: number; u: number } | null; rest: number; trial: Trial | null;
  cases: Case[]; events: GameEvent[]; reveal: Reveal | null;
};
/** Goes to one player. */
export type Own = {
  ack: number; role: 'crew' | 'cat' | 'watching';
  /** What their latest wipe turned up. */
  found: { n: number; station: number; fouled: boolean } | null;
  /** The stool pigeon only. */
  dirty: { armed: boolean; wait: number; stations: number[] } | null;
};
export type Input =
  | { a: 'move'; seq: number; dx: number; dy: number; act: boolean; wipe: boolean }
  | { a: 'eye' | 'sing'; id: number } // 0 to look away
  | { a: 'dirty' }
  | { a: 'call'; n: number }
  | { a: 'talk'; text: string };
