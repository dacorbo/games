import { defaultsOf, type GameInfo, type Setting } from '../../shared/protocol.ts';
import type { Stroke } from './course.ts';
import { courses } from './courses/index.ts';
import type { Brush } from './edit.ts';
import type { Bump } from './physics.ts';
import type { Ran } from './predict.ts';

export const SETTINGS = {
  course: { label: 'Course', value: -1, options: [[-1, 'Surprise me'], ...courses.map((c, i): [number, string] => [i, c.name])] },
  laps: { label: 'Laps', value: 5, options: [[3, '3'], [5, '5'], [7, '7']] },
  strokes: { label: 'Edits per lap', value: 2, options: [[1, '1'], [2, '2'], [3, '3']] },
  time: { label: 'Editing time', value: 25, options: [[15, '15 sec'], [25, '25 sec'], [40, '40 sec']] },
  bump: { label: 'Pecking', value: 1, options: [[0, 'Off'], [1, 'On']] },
  pass: { label: 'Builder\'s pass', value: 1, options: [[0, 'Off'], [1, 'On']] },
  catchUp: { label: 'Tailwind for stragglers', value: 1, options: [[0, 'Off'], [1, 'On']] },
} satisfies Record<string, Setting>;
export type Settings = Record<keyof typeof SETTINGS, number>;
export const defaults = () => defaultsOf(SETTINGS) as Settings;
export const INFO: GameInfo = {
  id: 'pecking-order', name: 'Pecking Order', players: [1, 8], settings: SETTINGS,
  tagline: 'Last place redraws the hill.',
  about: 'Chickens race downhill. After each lap, whoever is bottom of the standings draws on the course: hedges, mud, gales, ramps. With the builder\'s pass, they run straight through their own work on the next lap. The last lap counts double.',
};

/** grid: lined up and counting down. card: how the lap went. edit: last place is drawing. over: final standings. */
export type Phase = 'grid' | 'race' | 'card' | 'edit' | 'over';
export const GRID = 4, FIRST_GRID = 6, CARD = 5, OVER = 6, RUSH = 12, LAP_LIMIT = 80;
/** How long an editor's connection can be gone before the farmer takes over, and how long the last stroke stays on show. */
export const GRACE = 5, SHOW = 2;

/** Last place always gets nothing, so being there is never worth points. */
export const points = (place: number, racers: number, double: boolean) => Math.max(0, racers - place + (place === 1 && racers > 2 ? 1 : 0)) * (double ? 2 : 1);

export type PlayerView = {
  id: number; color: number; score: number; gain: number;
  /** Where they came in the last lap they ran, or 0. */
  place: number; time: number | null; best: number | null; raced: boolean;
};
export type GameEvent =
  | { e: Bump; id: number; by?: number; x: number; y: number }
  | { e: 'cluck'; id: number }
  | { e: 'drew'; by: number; brush: Brush }
  | { e: 'undid' | 'refused' };
export type Draft = { brush: Brush; pts: [number, number][]; x: number; y: number };
export type View = {
  time: number; clock: number; phase: Phase; left: number; t: number; lap: number; laps: number; course: number;
  /** Only when it has changed or someone has just arrived. */
  strokes?: Stroke[];
  birds: Ran[]; players: PlayerView[]; rush: boolean;
  /** Who is drawing; 0 is the farmer. */
  editor: number; used: number; draft: Draft | null;
  events: GameEvent[];
};
export type Input =
  | { a: 'run'; seq: number; dx: number; dy: number; f: boolean }
  | { a: 'draft'; brush: Brush; pts: [number, number][]; x: number; y: number }
  | { a: 'place'; lap: number; brush: Brush; pts: [number, number][] }
  | { a: 'undo' | 'done'; lap: number }
  | { a: 'cluck' };
export const BRUSH: Record<Brush, [name: string, note: string]> = {
  hedge: ['Hedge', 'Solid. Only a ramp clears it.'], log: ['Log', 'Trips anyone who doesn\'t hop.'], mud: ['Mud', 'Slows to a wade.'], ice: ['Ice', 'Fast, with no grip.'],
  gale: ['Gale', 'Blows the way you draw it.'], ramp: ['Ramp', 'Throws chickens over hedges.'], rake: ['Rake', 'Clears what was drawn.'],
};
