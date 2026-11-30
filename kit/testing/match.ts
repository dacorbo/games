// Plays a match without a room or a browser: made-up people, a clock that only moves when told to, and the same luck every time.
import { deliver } from '../game.ts';
import { COLORS, SPECTATOR, TICK, defaultsOf, type Person, type Settings } from '../../shared/protocol.ts';
import { Music } from '../../shared/server/music.ts';
import type { Match, MatchContext, ServerGame } from '../../shared/server/match.ts';

/** The same numbers every time, between 0 and 1. */
export function dice(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
type Options = {
  /** Two matches with the same seed go the same way, unless the game rolls `node:crypto`'s dice. */
  seed?: number;
  /** The first person's id. The rest count up from it. */
  firstId?: number;
  /** Another match's, to play in the same room after it. Its clock goes on from there. */
  music?: Music;
};
/** The time in each made-up room, which its matches share. */
const clocks = new WeakMap<Music, { time: number }>();
export type TestMatch = ReturnType<typeof testMatch>;
/** `m` is the game's own kind of match, if it was made by `defineGame`. */
export function testMatch<M extends Match>(game: Pick<ServerGame, 'info' | 'parse'> & { start(ctx: MatchContext): M }, n: number, settings: Settings = {}, { seed = 1, firstId = 1, music: from }: Options = {}) {
  const roll = dice(seed);
  /** Luck is only fixed while the match itself is running. */
  const lucky = <T>(f: () => T): T => {
    const real = Math.random;
    Math.random = roll;
    try { return f(); } finally { Math.random = real; }
  };
  const clock = (from && clocks.get(from)) ?? { time: from?.now() ?? 0 }, music = from ?? new Music(() => clock.time);
  clocks.set(music, clock);
  let ticks = 0, nextId = firstId + n;
  // The room's own list, so it must stay the one array the match was given.
  const people: Person[] = Array.from({ length: n }, (_, i) => ({ id: firstId + i, name: `p${firstId + i}`, color: i, connected: true }));
  const m: M = lucky(() => game.start({ players: () => people, settings: { ...defaultsOf(game.info.settings), ...settings }, music }));
  const person = (id: number) => people.find(p => p.id === id);
  const view = () => lucky(() => m.view()) as any;
  const own = (id: number) => lucky(() => m.viewFor?.(id) ?? null) as any;
  /** Ends when there is a result, as the room does. */
  const tick = (count = 1) => { for (let i = 0; i < count && !m.result; i++) { clock.time += TICK; ticks++; lucky(() => m.tick()); } };
  const run = (seconds: number) => tick(Math.round(seconds / TICK));
  return {
    m, people, music, view, own, tick, run, lucky,
    get time() { return clock.time; },
    get ticks() { return ticks; },
    get over() { return m.result !== null; },
    /** Plays on until it's so. Says whether it ever was. */
    until(done: (m: M) => boolean, seconds = 300) {
      for (let i = 0; i < seconds / TICK && !m.result && !done(m); i++) tick();
      return done(m);
    },
    /** What one person is sent. Nothing is thrown away between: the room asks for `view` once and hands it to everyone. */
    seen(...ids: number[]) { const v = view(); return ids.map(id => ({ view: v, own: own(id) })); },
    input: (id: number, data: unknown) => lucky(() => deliver(game, m, id, data)),
    /** Someone new, in the first color nobody has unless told otherwise, or someone who had dropped out. Says who. */
    join(id = nextId, color = COLORS.findIndex((_, c) => !people.some(q => q.color === c))) {
      nextId = Math.max(nextId, id + 1);
      let p = person(id);
      if (p) p.connected = true;
      else people.push(p = { id, name: `p${id}`, color, connected: true });
      lucky(() => m.join(id, p.color));
      return p;
    },
    /** Their connection drops. `join` brings them back. */
    leave(id: number) { const p = person(id); if (p) p.connected = false; lucky(() => m.leave(id)); },
    /** They are gone for good. */
    remove(id: number) {
      const at = people.findIndex(p => p.id === id);
      if (at < 0) return;
      if (people[at].connected) { people[at].connected = false; lucky(() => m.leave(id)); }
      people.splice(at, 1);
      lucky(() => m.remove(id));
    },
    /** A spectator arrives. Returns what they are sent next. */
    watch() { lucky(() => m.watch?.()); return { view: view(), own: own(SPECTATOR) }; },
  };
}
