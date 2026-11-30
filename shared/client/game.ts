import type { GameInfo, Person, Settings } from '../protocol.ts';

/** What the platform gives a game while it is on screen. */
export type GameContext = {
  /** Empty element to draw in. */
  stage: HTMLElement;
  myId: number;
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
  /** 60 times a second while connected and the game is on. */
  tick?: () => void;
  frame?: (now: number, dt: number) => void;
};
export type ClientGame = {
  info: GameInfo;
  /** A 500x200 SVG for the game shelf. Keep the left half clear of detail: the name goes there. */
  art: string;
  open(ctx: GameContext): GameScreen;
};
