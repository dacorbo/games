import { defaultsOf, type GameInfo, type Setting } from '../../shared/protocol.ts';
import type { Museum, Vec } from './map.ts';
import { maps } from './maps/index.ts';
import type { Input } from './input.ts';
import { defineGame } from '../../kit/game.ts';

export const SETTINGS = {
  map: { label: 'Museum', value: -1, options: [[-1, 'Surprise me'], ...maps.map((m, i): [number, string] => [i, m.name])] },
  guard: { label: 'Guard', value: 0, options: [[0, 'Take turns'], [1, 'Random']] },
  time: { label: 'Night length', value: 180, options: [[120, '2 min'], [180, '3 min'], [240, '4 min']] },
  haul: { label: 'Loot to win', value: 0, options: [[-2, 'Less'], [0, 'Normal'], [2, 'More']] },
  beam: { label: 'Flashlight', value: 26, options: [[18, 'Narrow'], [26, 'Normal'], [36, 'Wide']] },
  lights: { label: 'Room lights', value: 1, options: [[0, 'Off'], [1, 'On']] },
  decoys: { label: 'Decoys each', value: 1, options: [[0, 'None'], [1, '1'], [2, '2'], [3, '3']] },
  rescue: { label: 'Jailbreaks', value: 1, options: [[0, 'Off'], [1, 'On']] },
} satisfies Record<string, Setting>;
export type Settings = Record<keyof typeof SETTINGS, number>;
export const defaults = () => defaultsOf(SETTINGS) as Settings;
export const INFO: GameInfo = {
  id: 'night-shift', name: 'Night Shift', players: [1, 8], settings: SETTINGS,
  tagline: 'One flashlight. Too many raccoons.',
  about: 'One badger guards the museum in the dark. Everyone else is a raccoon: steal the exhibits, carry them to an exit, and when the beam swings your way, hop on an empty plinth and pretend to be art.',
};

// ---- tuning ----
export const INTRO = 5, OVER = 8, HURRY = 30;
export const GUARD_SPEED = 3.1, THIEF_SPEED = 3; // squares a second
/** A lone thief is easier on the guard: slower with loot, and the alarm goes off sooner. */
export const carrySpeed = (thieves: number) => (thieves === 1 ? 2.3 : 2.5);
export const RANGE = 7.5, GLOW = 1.7; // how far the flashlight reaches, and the dim light around the guard
export const GRAB_THIEF = 1, GRAB_STATUE = 1.5, GRAB_ANGLE = 0.95, GRAB_COOL = 0.7;
export const STUN = 3; // for grabbing real art
export const LIGHTS = 1.8, LIGHTS_COOL = 18;
export const STEAL_REACH = 1.25, STEAL_TIME = 3.5;
export const POSE_REACH = 1.3, POSE_COOL = 0.4, POSES = 6;
export const RESCUE_REACH = 1.2, RESCUE_TIME = 1.5, SAFE = 2;
export const EXIT_REACH = 0.75;
/** An exit someone just used sticks for a while, so loot has to cross the museum. */
export const JAM = 15;
export const RATTLE = 4;
/** The guard hears about a theft late, so an alarm never says where a thief is now. */
export const alarmDelay = (thieves: number) => (thieves === 1 ? 1 : 2.5);
export const ALARM = 5, LEDGER_DELAY = 5;
export const FILLED = 0.6; // share of plinths that hold real statues
export const BOT_AFTER = 4; // seconds the guard can be away before the night manager takes over

export const LOOT = [
  'Golden Trash Can', 'First Sandwich', 'Jeweled Can Opener', 'Emperor’s Bin Lid', 'Marble Acorn', 'Diamond Fishbone', 'Crystal Banana Peel',
  'Antique Pizza Crust', 'Silver Spork', 'Royal Cheese Rind', 'Sacred Sock', 'Ruby Bottle Cap', 'Bronze Donut', 'Pearl Popcorn',
  'Enchanted Egg', 'Opal Toothbrush', 'Mummy Burrito', 'Ivory Button',
];

/** Enough to keep every thief out for most of the night, but never the whole museum. Several share the work, so they owe more than a lone thief. */
export const haulFor = (thieves: number, cases: number, extra: number) => Math.min(cases - 2, (thieves === 1 ? 5 : 5 + Math.ceil(thieves * 0.85)) + extra);

// ---- what the guard can see ----
export type Light = Vec & { aim: number; stun: number; lit: number }; // lit: the gallery whose lights are on, or -1
/** Whether any part of something this wide is in the guard's light. */
export function inLight(m: Museum, g: Light, p: Vec, half: number, width = 0.25): boolean {
  const gallery = m.galleries[g.lit];
  if (gallery && p.x >= gallery[1] && p.y >= gallery[2] && p.x < gallery[1] + gallery[3] && p.y < gallery[2] + gallery[4]) return true;
  const dx = p.x - g.x, dy = p.y - g.y, d = Math.hypot(dx, dy);
  if (d > RANGE + width) return false;
  if (d < 0.01) return true;
  return [0, 1, -1].some(side => {
    const q = { x: p.x - (dy / d) * width * side, y: p.y + (dx / d) * width * side }, far = Math.hypot(q.x - g.x, q.y - g.y);
    const inBeam = g.stun === 0 && far <= RANGE && Math.abs(turn(g.aim, Math.atan2(q.y - g.y, q.x - g.x))) <= (half * Math.PI) / 180;
    return (far <= GLOW || inBeam) && m.clear(g, q);
  });
}
/** The shortest turn from one angle to another. */
export const turn = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

// ---- messages ----
export type Phase = 'intro' | 'play' | 'over';
/** free covers posing, so it says nothing about who is a statue. */
export type Status = 'free' | 'jailed';
export type Report = { title: string; rows: { id: number; text: string }[]; awards: string[]; next: number; tally: string };
/** What everyone sees, so nothing here may depend on where a thief is. */
export type View = {
  time: number; clock: number; phase: Phase; left: number; map: number; loot: number; target: number;
  guard: Light & { id: number; bot: boolean; lightsIn: number; stunned: boolean };
  thieves: { id: number; color: number; status: Status }[];
  report: Report | null;
};
export type SeenThief = Vec & { id: number; color: number; carry: number; safe: boolean };
export type MyThief = { status: Status; posed: boolean; carry: number; work: number; goal: 'steal' | 'rescue' | null; decoys: number };
/** What one player sees. Posed thieves are only ever entries in `statues`, like the real ones. */
export type Own = {
  role: 'guard' | 'thief' | 'spectator'; ack: number; delivered: number;
  seen: SeenThief[];
  statues: [plinth: number, pose: number][];
  cases: [index: number, full: boolean][];
  alarm: number; // gallery, or -1
  events: GameEvent[];
  // Only for thieves, or once the night is over.
  posed?: { id: number; color: number; plinth: number; carry: number }[];
  decoys?: number[];
  jams?: number[]; // seconds until each exit opens again
  me?: MyThief;
};
export type GameEvent =
  | { e: 'grab'; x: number; y: number }
  | { e: 'caught'; id: number; posed: boolean }
  | { e: 'fooled'; plinth: number; decoy: boolean }
  | { e: 'lights'; gallery: number }
  | { e: 'freed'; by: number; ids: number[] }
  | { e: 'rattle'; id: number }
  | { e: 'bail'; id: number }
  | { e: 'alarm'; gallery: number }
  | { e: 'ledger'; total: number }
  | { e: 'manager'; on: boolean }
  // For thieves only.
  | { e: 'stole'; id: number; loot: number }
  | { e: 'delivered'; id: number; loot: number }
  | { e: 'pose'; plinth: number } | { e: 'hop'; plinth: number; decoy: boolean };
export type { Input };
export const NO_INPUT: Input = { seq: 0, dx: 0, dy: 0, a: false, b: false, c: false, aim: null };
export const GAME = defineGame<Settings, View, Own, Input>(INFO);
