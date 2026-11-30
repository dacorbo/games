import { defaultsOf, type GameInfo, type Setting } from '../../shared/protocol.ts';
import type { Input } from './input.ts';
import * as P from './physics.ts';
import type { Ran } from './predict.ts';
import { tracks } from './tracks/index.ts';
import { defineGame } from '../../kit/game.ts';

export const SETTINGS = {
  track: { label: 'Track', value: -1, options: [[-1, 'Surprise me'], ...tracks.map((t, i): [number, string] => [i, t.name])] },
  laps: { label: 'Laps to win', value: 2, options: [[1, '1'], [2, '2'], [3, '3'], [5, '5']] },
  time: { label: 'Time limit', value: 5, options: [[3, '3 min'], [5, '5 min'], [8, '8 min']] },
  bots: { label: 'Robot drivers', value: 4, options: [[0, 'None'], [3, 'Fill up to 3'], [4, 'Fill up to 4'], [6, 'Fill up to 6'], [8, 'Fill up to 8']] },
  skill: { label: 'Robots are', value: 1, options: [[0, 'Rusty'], [1, 'Decent'], [2, 'Ruthless']] },
  weight: { label: 'Wreck', value: 1, options: [[0, 'Light'], [1, 'Heavy'], [2, 'Enormous']] },
  keep: { label: 'When robbed, keep', value: 1, options: [[0, 'Nothing'], [1, 'Full quarters'], [2, 'Everything']] },
  grip: { label: 'Safe after a steal', value: 5, options: [[3, '3 sec'], [5, '5 sec'], [7, '7 sec']] },
  catchUp: { label: 'Help stragglers', value: 1, options: [[0, 'Off'], [1, 'On']] },
} satisfies Record<string, Setting>;
export type Settings = Record<keyof typeof SETTINGS, number>;
export const defaults = () => defaultsOf(SETTINGS) as Settings;
export const INFO: GameInfo = {
  id: 'repo-derby', name: 'Repo Derby', players: [1, 8], settings: SETTINGS,
  tagline: 'One wreck. Everyone wants to tow it.',
  about: 'Everyone drives a tow truck, and there is one prized wreck. Only laps completed while towing it score. Get close behind and hook it away from whoever has it, then keep it: it swings wide, flattens chasers and slows you down. Best with 3 to 8. Robots fill the empty seats.',
};
export const rulesFor = (s: Settings): P.Rules => ({
  haul: [0.98, 0.94, 0.89][s.weight], swing: [2, 1.1, 0.55][s.weight], grip: s.grip,
  keep: (['none', 'quarters', 'all'] as const)[s.keep], catchUp: !!s.catchUp,
});

/** grid: lined up and counting down. over: final standings. */
export type Phase = 'grid' | 'race' | 'over';
export const GRID = 5, OVER = 6;
/** When time runs out, whoever has the wreck may finish their lap as long as they hold on, for at most this long. */
export const LAST_HAUL = 30;
/** How far up the road the wreck starts. */
export const START = 48;
export const BOTS = ['Rusty', 'Dolores', 'Big Lou', 'Gasket', 'Marge', 'Sprocket', 'Earl', 'Peaches'];

/** `bot` is a robot's name, which browsers can't know otherwise. */
export type PlayerView = { id: number; color: number; bot: string; laps: number; tow: number; steals: number; whams: number };
export type GameEvent = P.Hit;
export type View = {
  clock: number; phase: Phase; left: number; t: number; track: number; last: boolean;
  trucks: Ran[]; wreck: P.Wreck; players: PlayerView[]; events: GameEvent[];
};
export type Own = { ack: number };
export type { Input };

export const GAME = defineGame<Settings, View, Own, Input>(INFO);
