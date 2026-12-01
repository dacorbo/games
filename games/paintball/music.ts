// The music, on both sides. It is recorded (recordings.ts), so there are no notes, only the key for sounds to be in tune with.
import { register, type Style } from '../../shared/music.ts';

declare module '../../shared/music.ts' { interface Modes { skirmish: true; skirmishEnd: true } }

/** Each map's song, in the order of MAP_NAMES. The seed of a cue is the map. `loop` is exactly as long as music/paintball made it. */
export const SONGS = [
  { name: 'warpath', bpm: 126, root: 50, loop: 2688000 / 44100, scale: [0, 2, 3, 5, 7, 8, 10] },
  { name: 'last-stand', bpm: 112, root: 52, loop: 3024000 / 44100, scale: [0, 2, 3, 5, 7, 8, 10] },
  { name: 'iron-gate', bpm: 96, root: 50, loop: 2646000 / 44100, scale: [0, 2, 3, 5, 7, 9, 10] },
  { name: 'covert', bpm: 118, root: 52, loop: 2511458 / 44100, scale: [0, 2, 3, 5, 7, 8, 10] },
  // Castle Creek marches to the fort's.
  { name: 'iron-gate', bpm: 96, root: 50, loop: 2646000 / 44100, scale: [0, 2, 3, 5, 7, 9, 10] },
] as const;
export const songOf = (seed: number) => SONGS[seed] ?? SONGS[0];

const style: Style = { bpm: seed => songOf(seed).bpm, key: seed => ({ root: songOf(seed).root, scale: [...songOf(seed).scale] }), notes: () => [] };
register({ skirmish: style, skirmishEnd: style });
