// How loud music and effects are. Each game has its own levels, and everywhere outside a game shares one pair.
import { preference } from '../../kit/input/store.ts';

export type Channel = 'music' | 'effects';
export const CHANNELS = ['music', 'effects'] as const;
export const LOBBY = 'lobby', MAX = 100, NORMAL = 50;
/** `back` is what each returns to when turned back on. */
type Levels = Record<Channel, number> & { back: Record<Channel, number> };

/** How much to multiply the sound by: 1 at NORMAL, 4 at MAX. */
export const gainOf = (level: number) => (level / NORMAL) ** 2;

const level = (v: unknown, or: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(MAX, Math.max(0, v))) : or);
/** Music and effects used to be only on or off, the same in every game, and before that one setting covered both. */
function before(ch: Channel) {
  try { return (localStorage.getItem('muted:' + ch) ?? localStorage.getItem('muted')) === '1' ? 0 : NORMAL; } catch { return NORMAL; }
}
function clean(v: unknown): Levels {
  const p = (v && typeof v === 'object' ? v : {}) as Partial<Levels>, b = (p.back && typeof p.back === 'object' ? p.back : {}) as Partial<Levels['back']>;
  return {
    music: level(p.music, before('music')), effects: level(p.effects, before('effects')),
    back: { music: level(b.music, 0) || NORMAL, effects: level(b.effects, 0) || NORMAL },
  };
}

const stores = new Map<string, ReturnType<typeof preference<Levels | null>>>();
function store(place: string) {
  if (!stores.has(place)) stores.set(place, preference<Levels | null>('volume:' + place, null, clean));
  return stores.get(place)!;
}
const read = (place: string) => store(place).get() ?? clean(null);

let place = LOBBY, now = read(place);
const listeners = new Set<() => void>();
const changed = () => { for (const run of listeners) run(); };

export const volume = (ch: Channel) => now[ch];
/** Where the levels are for: a game's id, or LOBBY. */
export const volumePlace = () => place;
/** Runs whenever either level changes, including by going somewhere else. */
export function onVolume(run: () => void, signal?: AbortSignal) {
  listeners.add(run);
  signal?.addEventListener('abort', () => listeners.delete(run), { once: true });
}
/** Goes to a game's levels, or the lobby's. */
export function useVolume(of: string) {
  if (of === place) return;
  place = of; now = read(of);
  changed();
}
function put(next: Levels) { now = next; store(place).set(now); changed(); }
/** Call as a slider moves. `done` is when it is let go, so that what it passed on the way to 0 isn't what it goes back to. */
export function setVolume(ch: Channel, to: number, done = false) {
  const v = level(to, now[ch]);
  put({ ...now, [ch]: v, back: done && v ? { ...now.back, [ch]: v } : now.back });
}
export function toggleMute(ch: Channel) {
  const v = now[ch];
  put(v ? { ...now, [ch]: 0, back: { ...now.back, [ch]: v } } : { ...now, [ch]: now.back[ch] });
}
