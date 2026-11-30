import { defaultsOf, type GameInfo, type Setting } from '../../shared/protocol.ts';
import { levels } from './levels/index.ts';

export const SINGLE = 1000; // course settings from here up mean one particular level
export const COURSES: [number, string][] = ([[3, '3 holes'], [6, '6 holes'], [9, '9 holes']] as [number, string][]).filter(([n]) => n < levels.length);
export const SETTINGS = {
  course: { label: 'Course', value: 6, options: [...COURSES, [0, `All ${levels.length} holes`], ...levels.map((l, i): [number, string] => [SINGLE + i, l.name])] },
  order: { label: 'Hole order', value: 0, options: [[0, 'In order'], [1, 'Shuffled']] },
  scoring: { label: 'Win by', value: 0, options: [[0, 'Strokes'], [1, 'Speed']] },
  knocks: { label: 'Ball bumping', value: 1, options: [[0, 'Off'], [1, 'On']] },
  goodies: { label: 'Goodies', value: 1, options: [[0, 'Off'], [1, 'On']] },
  time: { label: 'Time per hole', value: 90, options: [[45, '45 sec'], [90, '90 sec'], [180, '3 min']] },
  limit: { label: 'Stroke limit', value: 10, options: [[6, '6'], [10, '10'], [15, '15']] },
} satisfies Record<string, Setting>;
export type Settings = Record<keyof typeof SETTINGS, number>;
export const defaults = () => defaultsOf(SETTINGS) as Settings;
export const INFO: GameInfo = {
  id: 'divot-derby', name: 'Divot Derby', players: [1, 8], settings: SETTINGS,
  tagline: 'Mini golf with no manners.',
  about: 'Everyone putts at once. Dodge the gophers, knock rivals into the pond, and grab goodies on the way to the cup. Lowest total score wins.',
};

/** Which levels a match plays, by index. */
export function holesFor(s: Settings, random = Math.random): number[] {
  if (s.course >= SINGLE) return [s.course - SINGLE];
  const all = levels.map((_, i) => i);
  if (s.order) for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
  return s.course ? all.slice(0, s.course) : all;
}

export const INTRO = 3.5, CARD = 5, OVER = 6, RUSH = 20, GOODY_BACK = 8;
export const TAUNTS = ['Nice one!', 'Oops!', 'Ha ha!', 'Fore!'];
/** big: a heavy ball. magnet: the cup pulls it in. dizzy: everyone else aims crooked. */
export const PERKS = ['big', 'magnet', 'dizzy'] as const;
export type Perk = (typeof PERKS)[number];
/** intro: look at the hole. card: scores so far. over: the final scores. */
export type Phase = 'intro' | 'play' | 'card' | 'over';
/** out: not on this hole, because they joined too late. */
export type Life = 'play' | 'in' | 'failed' | 'out';
export type PlayerView = {
  id: number; color: number; x: number; y: number; moving: boolean; life: Life; strokes: number;
  perk: Perk | null; dizzy: boolean; big: boolean; magnet: boolean;
  /** One per finished hole. */
  scores: number[]; total: number;
};
export type GameEvent =
  | { e: 'shot'; id: number; power: number }
  | { e: 'rail' | 'bump' | 'knock'; x: number; y: number; v: number }
  | { e: 'sink'; id: number; x: number; y: number; strokes: number; first: boolean }
  | { e: 'splash' | 'lost'; id: number; x: number; y: number }
  | { e: 'failed'; id: number }
  | { e: 'burrow'; id: number; x: number; y: number; toX: number; toY: number }
  | { e: 'perk'; id: number; perk: Perk }
  | { e: 'taunt'; id: number; n: number };
export type View = {
  /** `time` never goes back; `t` is this hole's clock, which moves its parts. */
  time: number; clock: number; phase: Phase; left: number; t: number;
  hole: number; holes: number[]; taken: number[]; rush: boolean; players: PlayerView[]; events: GameEvent[];
};
export type Input =
  | { a: 'shot'; hole: number; strokes: number; angle: number; power: number } // which hole and stroke, so a late one can't count twice
  | { a: 'taunt'; n: number };

/** Golf's name for a score. */
export function scoreName(strokes: number, par: number) {
  if (strokes === 1) return 'Hole in one!';
  const d = strokes - par;
  return d <= -3 ? 'Albatross!' : ['Eagle!', 'Birdie!', 'Par', 'Bogey', 'Double bogey'][d + 2] ?? `${d} over`;
}
