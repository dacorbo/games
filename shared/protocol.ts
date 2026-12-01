// What the server and browsers agree on, whatever the game.
import type { Cue } from './music.ts';

export const TICK = 1 / 60;
export const MAX_PLAYERS = 8;
export const MAX_SPECTATORS = 20;
/** Stands in for a player's id on a spectator's screen. Never anyone's id, bots included. */
export const SPECTATOR = -1000;
export const CODE = /^[A-Z0-9]{3}$/;
export const COLORS = ['#e2402b', '#3fa7e0', '#f2c230', '#b06be0', '#ff8ab5', '#8ed04b', '#f5f1e6', '#f08a24'];

/** One thing the host can change. Only the listed values are ever accepted. */
export type Setting = { label: string; value: number; options: [value: number, text: string][] };
export type Settings = Record<string, number>;
export type GameInfo = {
  id: string; name: string; tagline: string; about: string;
  players: [min: number, max: number];
  settings: Record<string, Setting>;
};
export const defaultsOf = (s: Record<string, Setting>): Settings => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.value]));
export const allowed = (s: Record<string, Setting>, key: unknown, value: unknown): key is string =>
  typeof key === 'string' && Object.hasOwn(s, key) && s[key].options.some(o => o[0] === value);
/** Only the valid entries of something untrusted. */
export const cleanSettings = (s: Record<string, Setting>, raw: unknown): Settings =>
  Object.fromEntries(Object.entries(raw && typeof raw === 'object' ? raw : {}).filter(([k, v]) => allowed(s, k, v)));

/** pick: the host chooses a game. setup: they choose its settings. */
export type Phase = 'pick' | 'setup' | 'match' | 'ended';
/** `voice` is which call of the room's they are in, if any: one counted afresh each time someone joins it. */
export type Person = { id: number; name: string; color: number; connected: boolean; voice?: number; muted?: boolean };
/** How long what one browser says to another to set up a call can be. */
export const MAX_SIGNAL = 12_000;
/** Sent whenever anything in it changes. `matches` counts those started. */
export type RoomView = {
  phase: Phase; game: string; settings: Settings; host: number; players: Person[];
  spectators: number; matches: number; result: string | null; music: Cue[]; clock: number;
};
/** `build` is the server's, or '' in development. A page from another build is out of date. */
export type ServerMsg =
  | { t: 'room'; room: RoomView }
  | { t: 'view'; view: unknown; own: unknown } // 30 times a second while a match is on; only its game knows what is inside
  | { t: 'sync'; at: number; clock: number }
  | { t: 'joined'; id: number; code: string; token: string; created: boolean; build?: string }
  | { t: 'watching'; code: string; build?: string }
  | { t: 'waiting'; code: string; build?: string } // no such room yet, or it closed; `watching` follows once someone creates it
  | { t: 'call'; call: number } // they are in the voice call
  | { t: 'signal'; from: number; call: number; data: string } // passed on from another browser in the call
  | { t: 'error'; text: string };
export type ClientMsg =
  | { t: 'join'; name: string; code: string; token: string; back?: boolean } // no code makes one up; `back` never starts a new room
  | { t: 'watch'; code: string } // spectate a room, or wait for it to be created
  | { t: 'pick'; game: string; settings?: Settings } // host: choose a game, or '' to go back to choosing
  | { t: 'set'; key: string; value: number } // host
  | { t: 'reset' } // host: default settings
  | { t: 'start' } // host: begin, or rematch
  | { t: 'setup' } // host: back to settings, ending any match in progress
  | { t: 'host'; id: number } // host: make someone else the host, outside a match
  | { t: 'call'; on: boolean; muted: boolean } // join or leave the voice call, or mute
  | { t: 'signal'; to: number; call: number; mine: number; data: string } // passed on, if both are still in those calls
  | { t: 'input'; data: unknown }
  | { t: 'sync'; at: number } // measures the clock difference
  | { t: 'leave' };
