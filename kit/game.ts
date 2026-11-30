// What a game's server half and browser half say to each other, written down once so both are held to it.
import type { GameInfo, Person, Settings as AnySettings } from '../shared/protocol.ts';
import type { ClientGame, GameContext, GameScreen } from '../shared/client/game.ts';
import type { Match, MatchContext, ServerGame } from '../shared/server/match.ts';

/** Untrusted data in, an input or null out. It must never throw. See validate.ts. */
export type Parse<Input> = (data: unknown) => Input | null;
export type GameMatch<View, Own, Input> = Omit<Match, 'input' | 'view' | 'viewFor'> & {
  /** Already parsed. Anything malformed never gets here. */
  input(id: number, data: Input): void;
  view(): View;
} & (null extends Own ? { viewFor?(id: number): Own } : { viewFor(id: number): Own });
/** What a match is given. */
export type ServerContext<Settings> = Omit<MatchContext, 'settings'> & { settings: Settings };
export type ServerHalf<Settings, View, Own, Input, M extends GameMatch<View, Own, Input> = GameMatch<View, Own, Input>> = {
  input: Parse<Input>;
  start(ctx: ServerContext<Settings>): M;
};
export type Context<Settings, Input> = Omit<GameContext, 'settings' | 'send'> & { settings: Settings; send(data: Input): void };
export type Screen<View, Own> = Omit<GameScreen, 'view'> & { view(view: View, own: Own): void };
export type ClientHalf<Settings, View, Own, Input> = {
  art: string;
  tutorial(settings: Settings): ReturnType<ClientGame['tutorial']>;
  open(ctx: Context<Settings, Input>): Screen<View, Own>;
};
/** A ServerGame whose input the room parses first. It knows its own kind of match, for tests. */
export type ParsedGame<M = unknown> = Omit<ServerGame, 'start'> & { parse: Parse<unknown>; start(ctx: MatchContext): M & Match };
export type Game<Settings, View, Own, Input> = {
  info: GameInfo;
  server<M extends GameMatch<View, Own, Input>>(half: ServerHalf<Settings, View, Own, Input, M>): ParsedGame<M>;
  client(half: ClientHalf<Settings, View, Own, Input>): ClientGame;
};

/**
 * In rules.ts: `export const GAME = defineGame<Settings, View, Own, Input>(INFO)`. The two halves are `GAME.server` in match.ts and `GAME.client` in client.ts.
 * Own is null for a game without viewFor. Settings are the room's, which lets through only what INFO lists.
 */
export function defineGame<Settings extends AnySettings, View, Own, Input>(info: GameInfo): Game<Settings, View, Own, Input> {
  return {
    info,
    server: ({ input, start }) => ({ info, parse: input, start: ctx => start(ctx as typeof ctx & { settings: Settings }) as any }),
    client: ({ art, tutorial, open }) => ({ info, art, tutorial: s => tutorial(s as Settings), open: ctx => open(ctx as typeof ctx & { settings: Settings }) as GameScreen }),
  };
}
/** What the room does with an input. It also runs games from before this, which take anything. For tests and simulations. */
export function deliver(game: { parse?: Parse<unknown> }, match: Pick<Match, 'input'>, id: Person['id'], data: unknown) {
  if (!game.parse) return match.input(id, data);
  const input = game.parse(data);
  if (input !== null) match.input(id, input);
}
