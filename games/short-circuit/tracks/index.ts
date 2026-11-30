import type { TrackDef } from '../track.ts';
import bedtime from './bedtime.ts';
import spills from './spills.ts';
import cushions from './cushions.ts';
import keepsakes from './keepsakes.ts';

/** In the order the host sees them, and the order a house tour visits them. */
export const tracks: TrackDef[] = [bedtime, spills, cushions, keepsakes];
