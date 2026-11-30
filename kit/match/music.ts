import { SONGS, nextBar, type Cue, type Mode } from '../../shared/music.ts';
import type { Music } from '../../shared/server/music.ts';

type Ctx = { music: Music };
/** Seconds a fanfare has before the lobby's music is back. */
const FANFARE = 4;

/** The fanfare, then back to the lobby. `start` and `seed` are for one that has to fit the song before it. */
export function endMusic({ music }: Ctx, mode: Mode, { start, seed }: { start?: number; seed?: number } = {}): Cue {
  const c = music.cue(mode, start, seed);
  music.cue('lobby', c.start + FANFARE);
  return c;
}
/** A countdown, then whatever follows it, in the same song. */
export function countIn({ music }: Ctx, seconds: number, then: Mode = 'battle', { start, seed }: { start?: number; seed?: number } = {}): Cue {
  const c = music.cue('countdown', start, seed);
  return music.cue(then, c.start + seconds, c.seed);
}
/** A seed that is always a generated song, never a written one. */
export const generated = (random: () => number = Math.random) => Math.floor(random() * 1e6) * SONGS + SONGS - 1;
/** Carries on with the song that is playing, in another mode, from its next bar line. False if that isn't what is playing. */
export function shift({ music }: Ctx, mode: Mode, from?: readonly Mode[]): boolean {
  const c = music.playing();
  if (!c || (from && !from.includes(c.mode))) return false;
  const bar = nextBar(c, music.now());
  music.cue(mode, bar.start, c.seed, bar.from);
  return true;
}
/** Starts a new song at the bar line of the one playing, or at once if none is. */
export function cutTo({ music }: Ctx, mode: Mode): Cue {
  const c = music.playing();
  return music.cue(mode, c ? nextBar(c, music.now()).start : undefined);
}

/** Remembers what each room had last, so it doesn't get the same twice in a row. A game keeps one for as long as the server runs. */
export class NotTwice {
  private had = new WeakMap<object, number>();
  /** For something a player chose. */
  note({ music }: Ctx, n: number) { this.had.set(music, n); return n; }
  last({ music }: Ctx) { return this.had.get(music); }
  /** One of `count`, not the last unless that is all there is. */
  pick(ctx: Ctx, count: number, random: () => number = Math.random): number {
    const last = this.last(ctx);
    if (last === undefined || last >= count || count < 2) return this.note(ctx, Math.floor(random() * count));
    const n = Math.floor(random() * (count - 1));
    return this.note(ctx, n < last ? n : n + 1);
  }
  /** The same for a seed, which picks one of `count` by its remainder. */
  seed(ctx: Ctx, seed: number, count: number, random: () => number = Math.random): number {
    if (count > 1 && seed % count === this.last(ctx)) seed += 1 + Math.floor(random() * (count - 1));
    this.note(ctx, seed % count);
    return seed;
  }
}
