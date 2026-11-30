// Only the server may import this. See names.ts.
import type { TrackDef } from '../track.ts';
import foggyBottom from './foggy-bottom.ts';
import lighthouseLoop from './lighthouse-loop.ts';
import sheepDip from './sheep-dip.ts';
import tanglewood from './tanglewood.ts';

/** In the order the host sees them. */
export const tracks: TrackDef[] = [foggyBottom, lighthouseLoop, sheepDip, tanglewood];
