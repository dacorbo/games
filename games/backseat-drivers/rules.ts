import { defaultsOf, type GameInfo, type Setting } from '../../shared/protocol.ts';
import type { Bump, Car, Hazard } from './physics.ts';
import type { Chart, Pad, Piece, Theme, Track } from './track.ts';
import { NAMES } from './tracks/names.ts';

export const SETTINGS = {
  track: { label: 'Track', value: -1, options: [[-1, 'Surprise me'], ...NAMES.map((n, i): [number, string] => [i, n])] },
  mirror: { label: 'Mirrored', value: -1, options: [[-1, 'Sometimes'], [0, 'Never'], [1, 'Always']] },
  laps: { label: 'Laps', value: 4, options: [[2, '2'], [4, '4'], [6, '6']] },
  races: { label: 'Races', value: 1, options: [[1, '1'], [2, '2'], [3, '3'], [4, '4']] },
  pairs: { label: 'Partners', value: 0, options: [[0, 'Shuffled each race'], [1, 'In joining order']] },
  cars: { label: 'Cars, at least', value: 4, options: [[4, '4'], [5, '5'], [6, '6']] },
  robots: { label: 'Robot drivers', value: 1, options: [[0, 'Sunday drivers'], [1, 'Steady'], [2, 'Sharp']] },
  fog: { label: 'Fog', value: 38, options: [[50, 'Light'], [38, 'Thick'], [29, 'Pea soup']] },
  rain: { label: 'Rain', value: 1, options: [[0, 'Dry'], [1, 'Showers']] },
  hazards: { label: 'Hazards', value: 4, options: [[0, 'None'], [4, 'Few'], [8, 'Some'], [14, 'Lots']] },
  catchUp: { label: 'Tailwind for stragglers', value: 1, options: [[0, 'Off'], [1, 'On']] },
} satisfies Record<string, Setting>;
export type Settings = Record<keyof typeof SETTINGS, number>;
export const defaults = () => defaultsOf(SETTINGS) as Settings;
export const INFO: GameInfo = {
  id: 'backseat-drivers', name: 'Backseat Drivers', players: [1, 8], settings: SETTINGS,
  tagline: 'One steers blind. One reads the map.',
  about: 'Two to a car, racing through fog. The driver sees a few car lengths and not much else. The navigator has the map, with every bend, cow, rival and shortcut on it, and works the horn, wipers, nitro and anchor. Talk. Seats swap every lap, so be nice. Best with 4 to 8 on a voice call. Robots fill empty seats.',
};

/** grid: lined up and counting down. card: how a race went, with another to come. over: final standings. */
export type Phase = 'grid' | 'race' | 'card' | 'over';
export const GRID = 8, CARD = 8, OVER = 6, RUSH = 45, LIMIT = 110;
/** How long the car steers itself while people change seats. */
export const SWAP = 2.4;
export const RESCUE = 4;

// ---- the navigator's gadgets ----
export const GADGETS = ['horn', 'wipers', 'nitro', 'anchor'] as const;
export type Gadget = typeof GADGETS[number];
/** Seconds before each works again. Nitro instead takes a full bottle. */
export const COOLDOWN: Record<Gadget, number> = { horn: 5, wipers: 7, nitro: 1.5, anchor: 8 };
export const HORN_REACH = 18, COW_REACH = 45, NITRO = 1.7, ANCHOR = 0.85, WIPE = 4, WIPE_SIGHT = 1.55;
/** Seconds for the glass to mist over completely, and how much of the view that takes. */
export const MIST = 32, MIST_LOSS = 0.4;

/** What the navigator can say without saying it. Drawn inside the car. */
export const CALLS = { left: 'LEFT!', right: 'RIGHT!', go: 'FLOOR IT!', slow: 'SLOW DOWN!', lane: 'SHORTCUT!', look: 'LOOK OUT!' } as const;
export type Call = keyof typeof CALLS;

export const points = (place: number, cars: number) => Math.max(0, cars - place) + (place === 1 ? 1 : 0);

export type CarView = { id: number; color: number; pair: [number, number]; driver: number; nav: number; lap: number; place: number; done: number | null };
export type PlayerView = { id: number; color: number; score: number; gain: number; car: number };
/** For everyone, so nothing in it may depend on where anything is. */
export type View = {
  time: number; clock: number; phase: Phase; left: number; t: number; race: number; races: number; laps: number; track: number; theme: Theme; tip: string; rain: number; rush: boolean;
  cars: CarView[]; players: PlayerView[];
};
export type Said = { text: string; at: number; n: number };
export type GameEvent = { e: Bump; id: number; by?: number; x: number; y: number; n?: number } | { e: Gadget | 'rescue' | 'moo'; id: number; x: number; y: number } | { e: 'swap' | 'finish'; id: number };
type Shared = {
  car: number; sight: number; mist: number; splats: number[]; wipe: number; nitro: number; cool: Record<Gadget, number>;
  /** Metres until the seats swap, or null once they won't. */
  swap: number | null; wrong: boolean; auto: number; said: Said | null; events: GameEvent[];
};
/** Only what shows through the fog. */
export type DriverView = Shared & {
  role: 'driver'; ack: number; me: Car; rivals: Car[]; hazards: Hazard[];
  length: number; count: number; road: Piece[]; pads: Pad[]; marks: Track['marks'];
};
export type Dot = { id: number; x: number; y: number; m: number; v: number; boost: boolean };
export type NavView = Shared & { role: 'nav'; chart?: Chart; cars: Dot[]; hazards: Hazard[]; closed: number[]; speed: number };
export type Own = DriverView | NavView | null;
export type Input = { a: 'drive'; seq: number; dx: number; dy: number; f: boolean } | { a: 'use'; gadget: Gadget } | { a: 'call'; call: Call };
