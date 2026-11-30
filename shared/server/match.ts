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
  /** What everyone sees, and anything extra for one player. */
  view(): unknown;
  viewFor?(id: number): unknown;
  /** The headline once the match is over. */
  readonly result: string | null;
}
export type ServerGame = { info: GameInfo; start(ctx: MatchContext): Match };
