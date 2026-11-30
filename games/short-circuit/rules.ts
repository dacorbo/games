import { defaultsOf, type GameInfo, type Setting } from '../../shared/protocol.ts';
import { tracks } from './tracks/index.ts';
import type { Bump } from './physics.ts';
import type { Input } from './input.ts';
import type { Ran } from './predict.ts';
import { defineGame } from '../../kit/game.ts';

export const SETTINGS = {
  track: { label: 'Room', value: -1, options: [[-1, 'Surprise me'], ...tracks.map((t, i): [number, string] => [i, t.name]), [-2, 'House tour (all four)']] },
  laps: { label: 'Laps', value: 6, options: [[4, '4'], [6, '6'], [9, '9']] },
  fill: { label: 'Fill with bots to', value: 4, options: [[0, 'No bots'], [4, '4 cars'], [6, '6 cars'], [8, '8 cars']] },
  skill: { label: 'Bots', value: 1, options: [[0, 'Sleepy'], [1, 'Wound up'], [2, 'Live wire']] },
  battery: { label: 'Batteries', value: 1, options: [[0.7, 'Long life'], [1, 'Normal'], [1.4, 'Cheap']] },
  lights: { label: 'Light switches', value: 1, options: [[0, 'Off'], [1, 'On'], [2, 'Often']] },
  bump: { label: 'Bumping and stealing', value: 1, options: [[0, 'Off'], [1, 'On']] },
  catchUp: { label: 'Help for stragglers', value: 1, options: [[0, 'Off'], [1, 'On']] },
} satisfies Record<string, Setting>;
export type Settings = Record<keyof typeof SETTINGS, number>;
export const defaults = () => defaultsOf(SETTINGS) as Settings;
export const INFO: GameInfo = {
  id: 'short-circuit', name: 'Short Circuit', players: [1, 8], settings: SETTINGS,
  tagline: 'Toy cars, flat batteries, lights out.',
  about: 'Toy cars race around one big room, all on screen at once. Batteries drain, so stop by the charging pads on the slow line or bump someone and steal theirs. Anyone but the leader can hit a light switch and plunge the room into darkness, when stealing takes double.',
};

/** grid: lined up and counting down. card: how the race went. over: final standings. */
export type Phase = 'grid' | 'race' | 'card' | 'over';
export const GRID = 7, CARD = 7, OVER = 6, RUSH = 25, LIMIT = 300;

// The lights. Dark favours the hunters: thieves take double, the leader can't reach the switch,
// and whoever flipped it gets long headlights until the lights are back.
export const DARK = 7;
/** Seconds after the lights are back before a switch works again, with switches on and with them often. */
export const REST = [0, 18, 8];
/** No switch works this early in a race. */
export const FIRST = 10;
/** How close a car's middle must come. */
export const REACH = 1.9;

export const POINTS = [10, 8, 6, 5, 4, 3, 2, 1];
export const BOTS = ['Sprocket', 'Fizz', 'Dynamo', 'Tinny', 'Widget', 'Gizmo', 'Ratchet', 'Beep'];

export type PlayerView = { id: number; color: number; name: string; score: number; gain: number; place: number; time: number; best: number; laps: number };
export type Lights = { off: number; by: number; rest: number };
export type GameEvent =
  | { e: Bump; id: number; by?: number; x: number; y: number; n?: number }
  | { e: 'lights' | 'dud'; id: number; x: number; y: number }
  | { e: 'back' }
  | { e: 'honk'; id: number; x: number; y: number }
  | { e: 'lap'; id: number; n: number; time: number; best: boolean }
  | { e: 'finish'; id: number; place: number };
export type View = {
  time: number; clock: number; phase: Phase; left: number; t: number; race: number; races: number; laps: number; track: number;
  cars: Ran[]; players: PlayerView[]; lights: Lights; rush: boolean; events: GameEvent[];
};
/** `ack`: the last of their controls that was used. */
export type Own = { ack: number };
export type { Input };
export const GAME = defineGame<Settings, View, Own, Input>(INFO);
