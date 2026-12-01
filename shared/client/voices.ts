// How loud each person in a voice call is for us. Kept by name, the only thing about someone that lasts from room to room.
import { preference } from '../../kit/input/store.ts';
import { MAX, NORMAL } from './volume.ts';

const KEPT = 100;
/** Pairs, oldest first. Only those that aren't NORMAL. */
type Levels = [name: string, level: number][];
const isLevel = (v: unknown) => typeof v === 'number' && v >= 0 && v <= MAX;
const store = preference<Levels>('volume:voices', [], v => Array.isArray(v) ? v.filter(e => Array.isArray(e) && typeof e[0] === 'string' && isLevel(e[1])).slice(-KEPT) : undefined);

let now = new Map(store.get());
export const voiceLevel = (name: string) => now.get(name) ?? NORMAL;
export function setVoiceLevel(name: string, to: number) {
  if (!isLevel(to)) return;
  now.delete(name);
  if (to !== NORMAL) now.set(name, Math.round(to));
  now = new Map([...now].slice(-KEPT));
  store.set([...now]);
}
