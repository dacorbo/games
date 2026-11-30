import { defaultsOf, type GameInfo, type Setting } from '../../shared/protocol.ts';
import { LOADS } from './loads.ts';
import { levels } from './levels/index.ts';
import { FREE_BUMP, type Course, type Event, type World } from './physics.ts';

export const SINGLE = 1000; // job settings from here up mean one particular level
export const FOREVER = 99, CREW = 6;
export const SETTINGS = {
  jobs: { label: 'Jobs', value: 3, options: [[3, '3 jobs'], [5, '5 jobs'], [0, `All ${levels.length} jobs`], ...levels.map((l, i): [number, string] => [SINGLE + i, l.name])] },
  order: { label: 'Job order', value: 0, options: [[0, 'In order'], [1, 'Shuffled']] },
  retries: { label: 'Second chances', value: 2, options: [[0, 'None'], [2, '2'], [5, '5'], [FOREVER, 'Endless']] },
  time: { label: 'Time limit', value: 100, options: [[150, 'Relaxed'], [100, 'Normal'], [75, 'Tight']] },
  packing: { label: 'Packing', value: 100, options: [[50, 'Bubble wrap'], [100, 'Normal'], [200, 'Eggshell']] },
} satisfies Record<string, Setting>;
export type Settings = Record<keyof typeof SETTINGS, number>;
export const defaults = () => defaultsOf(SETTINGS) as Settings;
export const INFO: GameInfo = {
  id: 'dead-weight', name: 'Dead Weight', players: [1, CREW], settings: SETTINGS,
  tagline: 'Many hands, one grand piano.',
  about: 'Everyone is roped to the same ridiculous thing. Haul it round corners, over ice and past the forklifts to the drop-off before time runs out. Every bump costs you. Win or lose together.',
};

/** Which levels a match plays, by index. */
export function jobsFor(s: Settings, random = Math.random): number[] {
  if (s.jobs >= SINGLE) return [s.jobs - SINGLE];
  const all = levels.map((_, i) => i);
  if (s.order) for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
  return s.jobs ? all.slice(0, s.jobs) : all;
}

export const INTRO = 4, CARD = 5, OVER = 4, SETTLE = 0.5, HURRY = 20;
export const damageOf = (c: Course, s: Settings, v: number) => Math.max(0, v - FREE_BUMP) ** 1.3 * c.load.fragile * s.packing / 100;
/** A job's score is its seconds plus one for each percent of damage. Lower is better. */
export const scoreOf = (seconds: number, damage: number) => Math.round(seconds + damage);
export const starsOf = (score: number, par: number) => (score <= par ? 3 : score <= par * 1.5 ? 2 : 1);

/** intro: look at the job. card: how it went. over: the final card. */
export type Phase = 'intro' | 'play' | 'card' | 'over';
export type Outcome = 'delivered' | 'ruined' | 'late';
/** `job` is a level's index. */
export type Entry = { job: number; outcome: Outcome; seconds: number; damage: number; score: number; stars: number };
export type Tally = { id: number; color: number; pull: number; harm: number; flat: number };
/** `world.movers` has everyone on the job; anyone else in the room is watching. */
export type View = {
  time: number; clock: number; phase: Phase; left: number; jobs: number[]; job: number; attempt: number;
  hp: number; retries: number; world: World; log: Entry[]; tally: Tally[]; won: boolean;
  events: (Event & { damage?: number })[];
};
/** `g` counts presses of the grab key, so one can't be lost or counted twice. */
export type Input = { seq: number; dx: number; dy: number; g: number };
/** The last of this player's inputs to take effect. */
export type Own = { ack: number; g: number };

export type Award = { title: string; ids: number[]; note: string };
/** Who gets named at the end. Ties share. */
export function awards(tally: readonly Tally[]): Award[] {
  const sum = (k: 'pull' | 'harm' | 'flat') => tally.reduce((n, t) => n + t[k], 0);
  const top = (k: 'pull' | 'harm' | 'flat') => { const most = Math.max(...tally.map(t => Math.round(t[k] * 10))); return tally.filter(t => Math.round(t[k] * 10) === most).map(t => t.id); };
  const out: Award[] = [];
  if (sum('pull') > 0) out.push({ title: 'Pulled hardest', ids: top('pull'), note: `${Math.round(Math.max(...tally.map(t => t.pull)) / sum('pull') * 100)}% of the hauling` });
  if (Math.max(0, ...tally.map(t => t.harm)) >= 0.05) out.push({ title: 'Most damage', ids: top('harm'), note: `${Math.max(1, Math.round(Math.max(...tally.map(t => t.harm))))}% dents` });
  if (sum('flat') > 0) out.push({ title: 'Flattest', ids: top('flat'), note: `squashed ${Math.max(...tally.map(t => t.flat))}×` });
  return out;
}
export const loadOf = (job: number) => LOADS[levels[job].load];
