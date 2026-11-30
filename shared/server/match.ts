import type { GameInfo, Person, Settings } from '../protocol.ts';
import type { Music } from './music.ts';

export type MatchContext = {
  /** Everyone in the room right now, including anyone briefly disconnected. */
  players: () => readonly Person[];
  settings: Settings;
  music: Music;
};
/** One play-through of a game. The room makes a new one for every start and rematch. */
export interface Match {
  /** Runs every TICK until there is a result. */
  tick(): void;
  /** Untrusted data from a player's browser. */
  input(id: number, data: unknown): void;
  /** Someone arrived late or reconnected, so the next view must carry everything. */
  join(id: number, color: number): void;
  /** Their connection dropped. They may be back. */
  leave(id: number): void;
  /** They are gone for good. */
  remove(id: number): void;
  /** A spectator arrived, so the next view must carry everything. Only for games that don't always send it all. */
  watch?(): void;
  /** What everyone sees, and anything extra for one player. Spectators get the extra for SPECTATOR, which must give no secrets away. */
  view(): unknown;
  viewFor?(id: number): unknown;
  /** The headline once the match is over. */
  readonly result: string | null;
}
/** `parse` turns untrusted input into what the match takes, or null to drop it. */
export type ServerGame = { info: GameInfo; start(ctx: MatchContext): Match; parse?: (data: unknown) => unknown };
