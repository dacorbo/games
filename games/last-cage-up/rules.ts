import { defaultsOf, type GameInfo, type Setting } from '../../shared/protocol.ts';
import { defineGame } from '../../kit/game.ts';
import type { Input } from './input.ts';
import type { Body } from './physics.ts';

export const SETTINGS = {
  trips: { label: 'Trips', value: 4, options: [[3, '3'], [4, '4'], [5, '5']] },
  time: { label: 'Trip length', value: 50, options: [[40, '40 sec'], [50, '50 sec'], [65, '65 sec']] },
  fill: { label: 'Fill with bots to', value: 4, options: [[0, 'No bots'], [4, '4 miners'], [6, '6 miners'], [8, '8 miners']] },
  cage: { label: 'Cage', value: 1, options: [[0.85, 'Rickety'], [1, 'Normal'], [1.2, 'Sturdy']] },
  ore: { label: 'Ore', value: 1, options: [[0.7, 'Scarce'], [1, 'Normal'], [1.4, 'Plenty']] },
  dynamite: { label: 'Dynamite a trip', value: 1, options: [[0, 'None'], [1, '1'], [2, '2']] },
  bonus: { label: 'Greed bonus', value: 1, options: [[0, 'Off'], [1, 'On']] },
} satisfies Record<string, Setting>;
export type Settings = Record<keyof typeof SETTINGS, number>;
export const defaults = () => defaultsOf(SETTINGS) as Settings;
export const INFO: GameInfo = {
  id: 'last-cage-up', name: 'Last Cage Up', players: [1, 8], settings: SETTINGS,
  tagline: 'Gold is heavy. So are you.',
  about: 'Greedy prospectors tunnel through one shared mountain, seeing only as far as their lamps. Only ore aboard the cage when it leaves is yours, the cage can lift less every trip, and when it is overloaded the heaviest cart gets cut loose.',
};

// ---- tuning ----
export const INTRO = 4, OVER = 9;
/** The cage is at its stop this long before the bell, after a ride down of LOWER seconds. */
export const BOARD = 10, LOWER = 5, RISE = 3.5, UNLOAD = 1;
export const OVERLOAD = 5, CUT_GAP = 1.2;
export const PERSON = 5;
/** What the cage lifts, per miner, on the first trip and the last. */
export const LIMIT = [15, 11];
export const limit = (miners: number, trip: number, trips: number, k = 1) => Math.max(PERSON * miners, Math.round(miners * (LIMIT[0] + (LIMIT[1] - LIMIT[0]) * (trip - 1) / Math.max(1, trips - 1)) * k));
export const BONUS = 0.25, SPLIT = 0.5;

/** Ore kinds, from 1. */
export const ORE = ['', 'Copper', 'Silver', 'Gold', 'Gem', 'Motherlode'];
export const VALUE = [0, 1, 3, 8, 6, 5], WEIGHT = [0, 1, 2, 4, 1, 2];
export const CHIPS = 5, MOTHER = 5;
export const worth = (cart: readonly number[]) => cart.reduce((s, k) => s + VALUE[k], 0);

/** How far a lamp shows terrain, and how far off another miner's lamp can be made out with a clear line. */
export const LAMP = 10, PIERCE = 4, SIGHT = 16;
/** How far an empty miner is heard. A full cart is heard four times as far. */
export const NOISE = 8, LEADER_NOISE = 1.3, NOISE_EVERY = 0.5, BLAST_NOISE = 70;
export const RAM_REACH = 1.6, RAM_SPILL = 0.25, STUN = 0.6, SAFE = 3, BOARD_SAFE = 2;
export const FUSE = 1.6, BLAST = 3.3, BLAST_STUN = 4.6, RUBBLE = 6.5;
/** Falls longer than this spill some of the cart. */
export const FALL = 14;
/** Seconds before whoever threw ore out, or rammed it out of someone, can pick it up. Anyone else can after SPILL_LOCK. */
export const DUMP_LOCK = 1.5, SPILL_LOCK = 0.35, TAKE_X = 0.95, TAKE_Y = 1.1;
export const BOTS = ['Nugget', 'Dusty', 'Pearl', 'Grubb', 'Opal', 'Flint', 'Tilly', 'Sooty'];

// ---- messages ----
export type Phase = 'intro' | 'play' | 'over';
/** parked: at the surface. moving: on its way down. overload: doors shut, too heavy. unloading: riders are free again. */
export type CageState = 'parked' | 'moving' | 'boarding' | 'overload' | 'rising' | 'unloading';
export type PlayerView = { id: number; color: number; name: string; claim: number; banked: number; gain: number; place: number }; // claim: the column they started at, or -1
export type Cage = {
  state: CageState; floor: number; left: number; // floor: the height it stands at. left: seconds of overload, rising or unloading to go
  limit: number; weight: number; aboard: number[]; cut: number[]; // both in order. cut: whose cart was cut this trip
};
export type Line = { id: number; ore: number; bonus: number; split: number };
export type Report = { id: number; color: number; name: string; banked: number; stolen: number; cuts: number; missed: number; best: number }[];
/** What everyone sees. Nothing here may depend on where someone is or what they carry, unless they are in the cage. */
export type View = {
  time: number; clock: number; phase: Phase; left: number; trip: number; trips: number;
  mine: { W: number; H: number; cx: number; sky: number; stops: number[] };
  cage: Cage; water: number; players: PlayerView[]; events: GameEvent[]; report: Report | null;
};
export type Seen = { id: number; x: number; y: number; vx: number; vy: number; face: number; load: number; dig: boolean; ram: boolean; stun: boolean; safe: boolean; ride: boolean };
/** Something out of sight. dir: 0 east, then clockwise in eighths. loud: 1 to 3. */
export type Noise = { k: 'dig' | 'cart' | 'blast'; dir: number; loud: number };
/** Loose ore, and how long until we may pick it up. */
export type Loot = [id: number, kind: number, x: number, y: number, wait: number];
export type Own = {
  role: 'miner' | 'spectator'; ack: number; body: Body | null; sticks: number;
  /** Every cell they know, as runs of [cell value, how many]. 255 is unknown. Replaces all they had. */
  map?: number[];
  /** Cells that changed since, each index * 64 + value. */
  cells: number[];
  seen: Seen[]; loot: Loot[];
  /** Lit dynamite in sight: x, y, seconds left. */
  lit: [number, number, number][];
  noise: Noise[]; events: GameEvent[];
};
export type GameEvent =
  // Public, in View.
  | { e: 'trip'; n: number } | { e: 'bell' } | { e: 'arrive' } | { e: 'board' | 'off'; id: number } | { e: 'cut'; id: number; value: number }
  | { e: 'bank'; trip: number; lines: Line[] } | { e: 'rise' } | { e: 'motherlode' } | { e: 'flood' }
  // For whoever sees it happen, in Own. The last two are for oneself.
  | { e: 'ram'; id: number; x: number; y: number } | { e: 'hit'; id: number; by: number; x: number; y: number; n: number; value: number }
  | { e: 'spill'; id: number; x: number; y: number; n: number } | { e: 'dug'; x: number; y: number; m: number; k: number }
  | { e: 'fuse'; id: number; x: number; y: number } | { e: 'blast'; x: number; y: number }
  | { e: 'take'; id: number; kind: number; from: number } | { e: 'full' };
export type { Input };
export const GAME = defineGame<Settings, View, Own, Input>(INFO);
