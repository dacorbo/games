import type { TrackDef } from '../track.ts';
import culDeSac from './cul-de-sac.ts';
import lastNight from './last-night.ts';
import lowTide from './low-tide.ts';
import timberline from './timberline.ts';

/** In the order the host sees them. */
export const tracks: TrackDef[] = [culDeSac, lowTide, timberline, lastNight];
