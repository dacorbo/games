import { defaultsOf, type GameInfo, type Setting } from '../../shared/protocol.ts';
import type { Bump } from './physics.ts';
import type { Ran } from './predict.ts';
import { defineGame } from '../../kit/game.ts';
import type { Input } from './input.ts';
import { tracks } from './tracks/index.ts';

export const TOUR = -2, RANDOM = -1;
export const SETTINGS = {
  track: { label: 'Track', value: RANDOM, options: [[RANDOM, 'Surprise me'], [TOUR, 'A new one each lap'], ...tracks.map((t, i): [number, string] => [i, t.name])] },
  laps: { label: 'Laps', value: 5, options: [[3, '3'], [5, '5'], [7, '7'], [9, '9']] },
  fill: { label: 'Robots fill up to', value: 4, options: [[0, 'No robots'], [4, '4 drivers'], [6, '6 drivers'], [8, '8 drivers']] },
  skill: { label: 'Robots are', value: 1, options: [[0, 'Learners'], [1, 'Decent'], [2, 'Ruthless']] },
  mend: { label: 'Mended between laps', value: 15, options: [[0, 'Nothing'], [15, '15%'], [30, '30%']] },
  pick: { label: 'Time to pick', value: 8, options: [[5, '5 sec'], [8, '8 sec'], [12, '12 sec']] },
} satisfies Record<string, Setting>;
export type Settings = Record<keyof typeof SETTINGS, number>;
export const defaults = () => defaultsOf(SETTINGS) as Settings;
export const INFO: GameInfo = {
  id: 'hand-me-downs', name: 'Hand-Me-Downs', players: [1, 8], settings: SETTINGS,
  tagline: 'Swap rides every lap. Last place picks first.',
  about: 'Race a lap, then everyone hands back their ride. Last place picks first from the garage, and the winner gets whatever nobody wanted. Dents stay with the ride. Finishing well is what scores, and last place scores nothing.',
};

/** grid: counting down. race: one lap. card: how it went. pick: choosing rides. over: final standings. */
export type Phase = 'grid' | 'race' | 'card' | 'pick' | 'over';
export const GRID = 4, FIRST_GRID = 6, CARD = 5, OVER = 6, RUSH = 20, LAP_LIMIT = 120, BOT_PICK = 1.1, LAST_PICK = 1, SHOW = 1.8;
/** Alone, there are always at least this many on the road. */
export const ALONE = 4, SKILL = [0.5, 0.74, 0.96];
/** Anyone who doesn't get this far round picks last, so parking earns nothing. */
export const TRIED = 0.6;

/** Everyone below you is a point, and one more for not being last. Last gets nothing, so a pick is never cheap. */
export const points = (place: number, racers: number) => (place >= racers ? 0 : racers - place + 1);
/** Who picks first: last place to first, then anyone who didn't really race. `order` is best first. */
export const pickOrder = <R extends { tried: boolean }>(order: readonly R[]): R[] => [...order.filter(r => r.tried).reverse(), ...order.filter(r => !r.tried)];

export type RacerView = {
  id: number; color: number; name: string;
  score: number; gain: number; place: number; time: number | null; best: number | null;
  /** What they're in, as a place in the garage, and its condition when they took it. */
  slot: number; from: number;
};
export type Slot = { ride: number; cond: number; by: number };
export type GameEvent = { e: Bump; id: number; by?: number; x: number; y: number; n: number } | { e: 'honk'; id: number } | { e: 'took'; id: number; slot: number };
export type View = {
  time: number; clock: number; phase: Phase; left: number; t: number; lap: number; laps: number; track: number; rush: boolean;
  cars: Ran[];
  /** Best in the standings first. */
  racers: RacerView[];
  garage: Slot[];
  /** Whose turn it is and who is still to come, in order. While racing, the order as things stand. */
  turns: number[];
  /** What the picker is looking at. */
  look: number;
  events: GameEvent[];
};
/** `ack`: the last of their controls that was used. */
export type Own = { ack: number };
export type { Input };
export const GAME = defineGame<Settings, View, Own, Input>(INFO);
