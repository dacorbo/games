import { defaultsOf, type GameInfo, type Setting } from '../../shared/protocol.ts';
import { courses } from './courses/index.ts';
import type { Bump, Coffin, Rules } from './physics.ts';
import type { Ran } from './predict.ts';

export const SETTINGS = {
  course: { label: 'First course', value: -1, options: [[-1, 'Surprise me'], ...courses.map((c, i): [number, string] => [i, c.name])] },
  races: { label: 'Funerals', value: 4, options: [[1, '1'], [2, '2'], [4, '4'], [6, '6']] },
  straps: { label: 'Coffin straps', value: 1, options: [[0, 'Frayed'], [1, 'Regular'], [2, 'Snug']] },
  fill: { label: 'Hired drivers', value: 4, options: [[0, 'None'], [4, 'Fill up to 4'], [6, 'Fill up to 6'], [8, 'Fill up to 8']] },
  skill: { label: 'Hired drivers are', value: 1, options: [[0, 'Dozy'], [1, 'Decent'], [2, 'Deadly']] },
  ram: { label: 'Ramming', value: 1, options: [[0, 'Off'], [1, 'On']] },
  catchUp: { label: 'Tailwind for stragglers', value: 1, options: [[0, 'Off'], [1, 'On']] },
} satisfies Record<string, Setting>;
export type Settings = Record<keyof typeof SETTINGS, number>;
export const defaults = () => defaultsOf(SETTINGS) as Settings;
export const INFO: GameInfo = {
  id: 'dust-to-dust', name: 'Dust to Dust', players: [1, 8], settings: SETTINGS,
  tagline: 'Get to the grave first. Bring the body.',
  about: 'A puppet theater race between hearses, from the funeral home to the graveside. Your coffin slides about in the back, and hard climbs, bad landings and rude drivers throw it out of the doors. Stop and load it again, or make off with somebody else’s.',
};
export const physicsRules = (s: Settings): Rules => ({ slide: [1.3, 1, 0.72][s.straps], ram: !!s.ram, catchUp: !!s.catchUp });

/** grid: lined up and counting down. card: how the funeral went. over: final standings. */
export type Phase = 'grid' | 'race' | 'card' | 'over';
export const FIRST_GRID = 7, GRID = 5, CARD = 8, OVER = 7, RUSH = 30, LIMIT = 180, SKILL = [0.1, 0.5, 0.95];
/** A coffin nobody has picked up for this long is carried on ahead of somebody who needs one, by the sexton. */
export const SEXTON = 15, AHEAD = 55;

export type Cargo = 'own' | 'wrong' | 'none' | 'late';
const PLACE = [10, 8, 6, 5, 4, 3, 2, 1];
/** Arriving is worth points by place, and half as many with nobody in the back. Turning up late is worth one. */
export const points = (place: number, cargo: Cargo): number =>
  cargo === 'late' ? 1 : cargo === 'none' ? Math.ceil(PLACE[place - 1] / 2) : PLACE[place - 1] + FARE[cargo];
export const FARE = { own: 6, wrong: 2 } as const;

/** Each funeral has new clients. Never two with the same name at once. */
export const DECEASED = [
  'Uncle Mort', 'Aunt Pearl', 'Great-Gran Edna', 'Cousin Wilf', 'Lady Thistlewick', 'Old Mr. Crumb', 'Barnaby Snoot', 'Nana Doris', 'Colonel Mustache', 'Mrs. Pettigrew', 'Grandpa Gus', 'Sir Reginald', 'Dotty Dumpling', 'Big Kevin', 'Little Kevin', 'Madame Fifi',
  'Professor Plonk', 'Aunt Agatha', 'Captain Bilge', 'Mildred from Bingo', 'Stan the Ham Man', 'Dame Judy Crust', 'Norman', 'The Late Mr. Late', 'Auntie Climax', 'Dr. Upton Rest', 'Barry Dalive', 'Rhoda Hearse', 'Philippa Plott', 'Paul Bearer', 'Grant Remains', 'Ella Gee',
];
/** Who is at the wheel when nobody else will. */
export const DRIVERS = ['Mr. Dirge', 'Miss Lament', 'Old Knell', 'Mr. Shroud', 'Widow Wimple', 'Young Grimsby', 'Mr. Pall', 'Dolores'];

export type PlayerView = {
  id: number; name: string; color: number; score: number; gain: number; bot: boolean;
  /** Where they came in the last race they ran, or 0, and who was in the back. */
  place: number; cargo: Cargo | ''; time: number | null; raced: boolean; deceased: string;
  /** The best they have done: seconds with the right coffin aboard. */
  best: number | null;
};
export type GameEvent = { e: Bump; id: number; by?: number; coffin?: number; x: number; lane: number; v?: number } | { e: 'sexton'; coffin: number } | { e: 'horn'; id: number };
export type View = {
  time: number; clock: number; phase: Phase; left: number; t: number; race: number; races: number; course: number;
  cars: Ran[]; coffins: Coffin[]; players: PlayerView[]; rush: boolean; events: GameEvent[];
};
export type Input = { a: 'run'; seq: number; dx: number; dy: number; f: boolean } | { a: 'horn' };
