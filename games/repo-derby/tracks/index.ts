import type { TrackDef } from '../track.ts';
import coldStorage from './cold-storage.ts';
import countyLine from './county-line.ts';
import dryDock from './dry-dock.ts';
import scrapLoop from './scrap-loop.ts';

/** In the order the host sees them. */
export const tracks: TrackDef[] = [scrapLoop, countyLine, dryDock, coldStorage];
