import { defaultsOf, type GameInfo, type Setting } from '../../shared/protocol.ts';
import { defineGame } from '../../kit/game.ts';
import type { Input } from './input.ts';
import type { Body, Control } from './physics.ts';
import type { Slot } from './items.ts';

export const SETTINGS = {
  pay: { label: 'Money', value: 1, options: [[1, 'Normal'], [2, 'Double'], [5, '5× (quick)'], [10, '10× (testing)']] },
  guards: { label: 'Guards', value: 1, options: [[0.7, 'Weak'], [1, 'Normal'], [1.4, 'Tough']] },
  robots: { label: 'Robot inmates', value: 0, options: [[0, 'None'], [1, '1'], [3, '3'], [7, 'Fill every spot']] },
} satisfies Record<string, Setting>;
export type Settings = Record<keyof typeof SETTINGS, number>;
export const defaults = () => defaultsOf(SETTINGS) as Settings;
/** The lobby is sent this. It must load without a page: the build runs this file. */
export const INFO: GameInfo = {
  id: 'jailbreak', name: 'JailBreak', players: [1, 8], settings: SETTINGS,
  tagline: 'Farm it. Mine it. Buy your way out.',
  about: 'Blocky inmates work their way out of prison. Farm wheat and sell it, buy pickaxes, mine coal and iron, smelt it, and buy keycards to get further in. Then cross the red line, fight past the guards, beat the Warden for the escape key, and get through town to the getaway car.',
};
/** Inmates in a match, people and robots together. */
export const MOST = 8;

/** Seconds of each part of a match. */
export const READY = 3, OVER = 8, RESPAWN = 4;
/** Robots, by their ids. */
export const NAMES = ['Knuckles', 'Spoon', 'Tank', 'Lefty', 'Shank', 'Biscuit', 'Moose', 'Whistler'];

/** Health, as Minecraft counts it: two to a heart. */
export const HEALTH = 20;
/** Guards past the red line: health (four sword hits), how hard and how often they hit, how fast they run. */
export const GUARD = { hp: 20, hit: 3, wind: 0.4, rest: 0.8, speed: 4, reach: 1.5, r: 0.42 };
/** Police in town: how far they see, how fast they walk and run, and how near counts as caught. */
export const COP = { sight: 9, cone: 0.62, walk: 2.2, run: 4.4, catch: 0.9, giveUp: 4 };
export const WARDEN = { hp: 150, hit: 6, wind: 0.75, rest: 1.1, speed: 2.8, reach: 2.4, r: 0.7, bare: 0.25 };
/** How near something has to be to be bought from or hit. */
export const REACH = 4.5, HIT_REACH = 3;

export type Phase = 'ready' | 'play' | 'over';
/**
 * Everyone's controls go along too, as each browser runs every inmate ahead.
 * `held` is the item in hand (its place in ITEMS) or -1, and `armor` the pieces worn, chest, legs and boots as bits 1, 2 and 4.
 */
export type Inmate = Body & Control & { color: number; hp: number; held: number; armor: number; wait: number; kills: number };
export type GuardState = 'post' | 'chase' | 'down';
/** `wind` is how far through winding up a swing, 0 to 1. */
export type Guard = { id: number; warden: boolean; x: number; y: number; face: number; state: GuardState; hp: number; max: number; wind: number; moving: boolean };
/** A police officer in town, walking a round or chasing someone. */
export type Cop = { id: number; x: number; y: number; face: number; state: 'patrol' | 'chase'; moving: boolean };
export type Event =
  | { e: 'swing'; id: number; x: number; y: number; armed: boolean }
  | { e: 'hit'; id: number; x: number; y: number; n: number }
  | { e: 'hurt'; id: number; x: number; y: number; n: number }
  | { e: 'fell' | 'slam'; id: number; x: number; y: number; warden: boolean }
  | { e: 'dead' | 'back'; id: number; x: number; y: number }
  | { e: 'harvest' | 'mined' | 'smelted'; id: number; x: number; y: number; text: string }
  | { e: 'deal'; id: number; text: string; ok: boolean }
  | { e: 'boss'; x: number; y: number }
  | { e: 'key'; id: number }
  | { e: 'won' | 'drive'; id: number }
  | { e: 'spotted' | 'busted'; id: number; x: number; y: number }
  | { e: 'lost'; x: number; y: number };
/** Sent to everybody 60 times a second, spectators included, so nothing secret goes in here. `clock` is the music's time. */
export type View = {
  time: number; clock: number; phase: Phase; left: number; won: boolean; winner: number; /** The winner's name, even once they have left. */ escapee: string;
  /** How grown each crop is, 0 to 10, and which ore blocks have ore (1) or are plain stone (0). */
  crops: number[]; ores: number[];
  players: Inmate[]; guards: Guard[]; cops: Cop[]; events: Event[];
};
/** For one player: the last of their controls that has been used, their inventory and money, and what they are smelting and mining. */
export type Own = { ack: number; inv: Slot[]; money: number; smelt: number; smeltT: number; mine: number };
export type { Input };
export const GAME = defineGame<Settings, View, Own, Input>(INFO);
