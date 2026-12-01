import type { GameInfo, Person, Settings } from '../protocol.ts';
import type { Tutorial } from './tutorial.ts';

/** What the platform gives a game while it is on screen. */
export type GameContext = {
  /** Empty element to draw in. */
  stage: HTMLElement;
  /** SPECTATOR when spectating. */
  myId: number;
  /** Someone looking on with no part in the match. Nothing they send arrives: show no controls, and a view worth putting on a big screen. */
  spectating: boolean;
  settings: Settings;
  players: () => readonly Person[];
  send: (data: unknown) => void;
  /** Ends when the game leaves the screen. Pass it to every listener. */
  signal: AbortSignal;
  clock: (text: string) => void;
  hint: (text: string) => void;
  banner: (text: string) => void;
  /** Adds a line under the player list. */
  feed: (text: string) => void;
  /** Marks players in the list, e.g. as out, with an optional note after their name. */
  marks: (marks: ReadonlyMap<number, { out?: boolean; note?: string }>) => void;
};
export type GameScreen = {
  /** `view` and `own` come from this game's own match on the server. */
  view: (view: any, own: any) => void;
  /** 60 times a second while connected and a match is on. */
  tick?: () => void;
  /** `part` is how far it is from the last tick to the next one, 0 to 1, for drawing smoothly between them. */
  frame?: (now: number, dt: number, part: number) => void;
};
export type ClientGame = {
  info: GameInfo;
  /** A 500x200 SVG for the game shelf. Keep the left half clear of detail: the name goes there. */
  art: string;
  /** How to play with these settings. */
  tutorial(settings: Settings): Tutorial;
  open(ctx: GameContext): GameScreen;
};
/** What the lobby needs of a game before anyone picks it. */
export type Manifest = {
  info: GameInfo; art: string; load: () => Promise<ClientGame>;
  /** A page of the game's own to offer beside How to play. Opens in a new tab, so nobody leaves the room. */
  extra?: { label: string; href: string };
};
