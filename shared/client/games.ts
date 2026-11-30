// The games on the shelf, and the rest of each, which is only loaded once somebody picks it.
import { games } from '../../games/client.ts';
import type { ClientGame, Manifest } from './game.ts';
import { fonts, part, type Part } from './load.ts';

export { games };
const parts = new Map(games.map(g => [g, part(`games/${g.info.id}/client.ts`, async () => { const it = await g.load(); await fonts(); return it; })]));
export const partOf = (g: Manifest): Part<ClientGame> => parts.get(g)!;
export const gameOf = (id: string | undefined) => games.find(g => g.info.id === id);
