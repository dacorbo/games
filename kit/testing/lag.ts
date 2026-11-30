// A slow, uneven connection between a match and a browser, for testing input and prediction.
import { TICK } from '../../shared/protocol.ts';
import { dice, type TestMatch } from './match.ts';

export type Lag = {
  /** Seconds one way. */
  delay: number;
  /** Up to this much more, at random. */
  jitter?: number;
  /** Every `every` seconds nothing gets through for `seconds`, then it all comes at once. */
  stall?: { every: number; seconds: number };
  seed?: number;
};
/** Like a web socket: things arrive late and in clumps, but all of them, in order. */
export class Pipe<T> {
  private queue: { at: number; what: T }[] = [];
  private last = 0;
  private roll: () => number;
  private lag: Lag;
  constructor(lag: Lag) { this.lag = lag; this.roll = dice(lag.seed ?? 7); }
  push(now: number, what: T) {
    const { delay, jitter = 0, stall } = this.lag;
    let at = now + delay + this.roll() * jitter;
    if (stall && at % stall.every < stall.seconds) at += stall.seconds - (at % stall.every);
    // Copied, as it would be on its way. What JSON can't carry doesn't arrive.
    this.queue.push({ at: (this.last = Math.max(this.last, at)), what: JSON.parse(JSON.stringify(what)) });
  }
  take(now: number): T[] {
    const ready = this.queue.findIndex(q => q.at > now + 1e-9);
    return this.queue.splice(0, ready < 0 ? this.queue.length : ready).map(q => q.what);
  }
  get size() { return this.queue.length; }
}
/** The browser's side. Each game's own predictor goes in here. */
export type Client<View = any, Own = any> = {
  /** A view has arrived. */
  view: (view: View, own: Own) => void;
  /** Once a tick. Returns what to send, if anything. */
  tick: () => unknown;
};
/**
 * Puts people behind slow connections. The server ticks, and sends a view every other tick, just as a room does.
 * Each `run` is so many seconds; `each` is called after every tick, when both sides have done theirs.
 */
export function lagged(t: TestMatch, clients: Record<number, Client>, lag: Lag) {
  const links = Object.entries(clients).map(([id, client], i) => ({
    id: Number(id), client, up: new Pipe<unknown>({ ...lag, seed: (lag.seed ?? 7) + i * 2 }), down: new Pipe<{ view: any; own: any }>({ ...lag, seed: (lag.seed ?? 7) + i * 2 + 1 }),
  }));
  let now = 0, ticks = 0;
  return {
    get now() { return now; },
    run(seconds: number, each?: () => void) {
      for (let i = 0; i < Math.round(seconds / TICK) && !t.over; i++) {
        now += TICK;
        for (const l of links) for (const data of l.up.take(now)) t.input(l.id, data);
        t.tick();
        if (++ticks % 2 === 0) t.seen(...links.map(l => l.id)).forEach((s, n) => links[n].down.push(now, s));
        for (const l of links) {
          for (const s of l.down.take(now)) l.client.view(s.view, s.own);
          const data = l.client.tick();
          if (data !== null && data !== undefined) l.up.push(now, data);
        }
        each?.();
      }
    },
  };
}
