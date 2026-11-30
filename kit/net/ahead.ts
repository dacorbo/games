// Runs a race ahead of the server, so your own answers at once and everyone is drawn in the same moment as you.
import { TICK } from '../../shared/protocol.ts';
import { Predictor, type Sent } from './predictor.ts';
import { Smooth, type SmoothOptions } from './smooth.ts';

type Body<A extends string> = { id: number } & Record<A, number>;
export type AheadOptions<B, K, H, A extends string> = {
  /** The game's own physics: one tick of everything in `bodies`, which it moves in place, with our controls on our own. `t` is the time as of the end of it. */
  step(bodies: B[], mine: K, t: number): H[];
  /** How corrections are hidden. */
  smooth: SmoothOptions<A>;
  /** False for what isn't there to be drawn, so nothing slides in from where it was not. */
  shown?: (b: B) => boolean;
};
/** For a game in which a browser runs everybody. One that runs only its own player needs just the Predictor. */
export class Ahead<B extends Body<A>, K extends object, H = never, A extends string = string> {
  /** Everything as we guess it is now. */
  bodies: B[] = [];
  t = 0;
  readonly keys = new Predictor<K>();
  /** How far each is drawn from where it now belongs. */
  readonly off: Smooth<A>;
  private o: AheadOptions<B, K, H, A>;
  constructor(o: AheadOptions<B, K, H, A>) { this.o = o; this.off = new Smooth(o.smooth); }

  /** A server state, and the last of our controls it includes. Nothing moves unless the race is `going`. */
  snap(bodies: readonly B[], t: number, ack: number, going: boolean) {
    const was = this.bodies;
    this.bodies = bodies.map(b => ({ ...b })); this.t = t;
    this.keys.snap(ack, going ? k => this.step(k) : null);
    this.off.shiftAll(was, this.bodies, this.o.shown);
  }
  /** Numbers our controls. A spectator's are never answered, so none are kept. */
  send(k: K, keep = true): Sent<K> { return this.keys.send(k, keep); }
  /** One tick of what was just sent. Says what happened, or nothing once it is too far behind to guess any further. */
  run(k: Sent<K>): H[] { return this.keys.full ? [] : this.step(k); }
  find(id: number) { return this.bodies.find(b => b.id === id); }
  private step(k: K) { this.t += TICK; return this.o.step(this.bodies, k, this.t); }
}
