import type { Manifest } from '../shared/client/game.ts';
import { onShelf } from './shelf.ts';

/** Songs that games bring. They can play before the game itself has loaded, so browsers get them at once. */
import.meta.glob('./*/music.ts', { eager: true });
/** Every folder with a manifest.ts, in the order they appear on the game shelf. Each game's own code loads later. */
export const games: Manifest[] = onShelf(import.meta.glob<Manifest>('./*/manifest.ts', { eager: true, import: 'default' }));
