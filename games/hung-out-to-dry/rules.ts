import { defaultsOf, type GameInfo, type Setting } from '../../shared/protocol.ts';
import { defineGame } from '../../kit/game.ts';
import type { Input } from './input.ts';
import type { Body } from './physics.ts';

export const SETTINGS = {
  mode: { label: 'Mode', value: 0, options: [[0, 'Everyone for themselves'], [1, 'Two teams']] },
  minutes: { label: 'Match length', value: 3, options: [[2, '2 min'], [3, '3 min'], [5, '5 min']] },
  robots: { label: 'Robots', value: -1, options: [[-1, '3, only when alone'], [0, 'None'], [1, '1'], [2, '2'], [3, '3'], [5, '5'], [7, 'Fill every seat']] },
  skill: { label: 'Robots are', value: 1, options: [[0, 'Easy'], [1, 'Normal'], [2, 'Hard']] },
} satisfies Record<string, Setting>;
export type Settings = Record<keyof typeof SETTINGS, number>;
export const defaults = () => defaultsOf(SETTINGS) as Settings;
export const INFO: GameInfo = {
  id: 'hung-out-to-dry', name: 'Hung Out to Dry', players: [1, 8], settings: SETTINGS,
  tagline: 'Biplanes fight over the laundry.',
  about: 'Biplanes over a fjord trail clotheslines. Collect laundry, cut other people’s lines with a wing or a clothespin, catch what falls, and fly it through the hoop. Most delivered wins.',
};
export const MOST = 8;
export const SOLO = -1, RED = 0, BLUE = 1;
export const TEAM_NAMES = ['Red', 'Blue'], TEAM_COLORS = ['#e2533f', '#4f9be0'];
/** How many robots play with this many people. Two teams get one more if they would be uneven, unless someone has asked to be alone. */
export function robotsFor(s: Settings, people: number) {
  const n = Math.min(Math.max(0, MOST - people), s.robots < 0 ? (people === 1 ? 3 : 0) : s.robots);
  return s.mode === 1 && people + n > 1 ? n + (people + n) % 2 : n;
}
export const NAMES = ['Starch', 'Bobbin', 'Suds', 'Pegs', 'Lint', 'Hanger', 'Bleach', 'Fringe'];

// ---- tuning, in seconds and metres. How planes fly is in physics.ts. ----
export const READY = 3, HURRY = 20, OVER = 6;
/** Out after a crash, then safe for a while. */
export const OUT = 2, SHIELD = 3;
/** The hoop stays this long, and says where it goes next WARN before it does. */
export const STAY = 35, WARN = 8;
/** Near enough to take something off a line, to catch it falling, or to cut with a wing. */
export const REACH = 7, CATCH = 8, CUT = 1.9;
/** How long a line can't be cut again, and before whoever lost something can catch it back. */
export const CUT_REST = 2, VICTIM = 0.8;
/** Laundry falls this fast, and lies this long. A peg is filled again after REHANG. */
export const FALL = 5, LIE = 4, REHANG = 14;
/** The most a line holds. */
export const FULL = 30;
export const PINS = 4, REPIN = 3.5, PIN_REST = 0.4, PIN_SPEED = 150, PIN_LIFE = 0.55, PIN_REACH = 1.9, PIN_CONE = 0.16;

// ---- messages ----
export type Phase = 'ready' | 'play' | 'over';
export type Vec = [x: number, y: number, z: number];
/** `p` is x, y, z, yaw, pitch, w, and how much of a roll is left. `f` is a set of flags below. `kinds` is their line, front first, a digit each. */
export type Plane = { id: number; color: number; team: number; score: number; kinds: string; f: number; life: number; p: [...Vec, number, number, number, number] };
export const IS_OUT = 1, SAFE = 2, BOOSTING = 4, LEFT = 8;
/** Something falling. Where it is at a time is in line.ts. `t` is when it came loose. */
export type Loose = { id: number; kind: number; x: number; y: number; z: number; vx: number; vz: number; t: number };
export type Hoop = { at: number; next: number; left: number };
export type Event =
  | { e: 'take' | 'catch'; id: number; p: Vec }
  | { e: 'cut'; by: number; on: number; n: number; p: Vec; pin: boolean }
  | { e: 'crash'; id: number; n: number; p: Vec }
  | { e: 'bank'; id: number; n: number; p: Vec }
  | { e: 'pin'; id: number; p: Vec; v: Vec }
  | { e: 'scrape' | 'splash'; id: number; p: Vec }
  | { e: 'warn' | 'move' };
export type View = {
  time: number; clock: number; phase: Phase; left: number; players: Plane[]; hoop: Hoop;
  /** What each team has delivered, which outlasts whoever did. Nothing without teams. */
  teams: number[];
  /** A bit for each peg that has something on it, as digits of 5 bits. */
  pegs: string;
  /** Only when it has changed or somebody is new. */
  loose: Loose[] | null;
  /** The way each has come, for somebody new. */
  trails: { id: number; pts: number[] }[] | null;
  events: Event[];
};
/** For one player: the last of their controls that has been used, and exactly how they are. */
export type Own = { ack: number; me: Body | null; pins: number; pinIn: number; out: number; life: number };
export type { Input };
export const GAME = defineGame<Settings, View, Own, Input>(INFO);
