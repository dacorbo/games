import { defaultsOf, type GameInfo, type Setting } from '../../shared/protocol.ts';
import { defineGame } from '../../kit/game.ts';
import type { Input } from './input.ts';
import type { Body, Control, Spot } from './physics.ts';

export const SETTINGS = {
  minutes: { label: 'Time', value: 2, options: [[1, '1 minute'], [2, '2 minutes'], [3, '3 minutes']] },
  acorns: { label: 'Acorns', value: 8, options: [[5, 'Scarce'], [8, 'Normal'], [14, 'Plenty']] },
  robots: { label: 'Robots', value: 3, options: [[0, 'None'], [1, '1'], [3, '3'], [7, 'Fill every seat']] },
} satisfies Record<string, Setting>;
export type Settings = Record<keyof typeof SETTINGS, number>;
export const defaults = () => defaultsOf(SETTINGS) as Settings;
/** The lobby is sent this. It must load without a page: the build runs this file. */
export const INFO: GameInfo = {
  id: 'acorn-rush', name: 'Acorn Rush', players: [1, 8], settings: SETTINGS,
  tagline: 'Finders keepers. Bumpers takers.',
  about: 'Squirrels gather acorns and take them home. The more you carry, the slower you go, and anyone who dashes into you knocks one loose.',
};

/** Seconds of each part of a match. */
export const READY = 3, HURRY = 15, OVER = 4;
/** Robots, by their ids. */
export const NAMES = ['Hazel', 'Chip', 'Maple', 'Scamper', 'Twig', 'Conker', 'Bramble'];

export type Phase = 'ready' | 'play' | 'over';
export type Acorn = Spot & { id: number };
/** Everyone's controls go along too, as each browser runs everybody ahead. */
export type Squirrel = Body & Control & { color: number; score: number };
export type Event =
  | { e: 'pick' | 'home'; id: number; x: number; y: number; n: number }
  | { e: 'dash'; id: number; x: number; y: number }
  | { e: 'bump'; id: number; to: number; x: number; y: number; lost: boolean };
/** Sent to everybody 30 times a second, spectators included, so nothing secret goes in here. `clock` is the music's time. */
export type View = { time: number; clock: number; phase: Phase; left: number; players: Squirrel[]; acorns: Acorn[]; events: Event[] };
/** For one player: the last of their controls that has been used. */
export type Own = { ack: number };
export type { Input };
export const GAME = defineGame<Settings, View, Own, Input>(INFO);
