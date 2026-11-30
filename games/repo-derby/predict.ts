// Runs the race ahead of the server, so your own truck answers at once and everyone is drawn in the same moment as you.
import * as P from './physics.ts';
import type { Track } from './track.ts';
import { TICK } from '../../shared/protocol.ts';
import { Ahead } from '../../kit/net/ahead.ts';
import { angle } from '../../kit/math.ts';

export type Ran = P.Truck & P.Control;
/** The wreck is one more thing to run ahead and to smooth, under an id nobody has. */
export const WRECK = 0;
type Lump = P.Wreck & { id: typeof WRECK };
type Body = Ran | Lump;
const isTruck = (b: Body): b is Ran => b.id !== WRECK, isWreck = (b: Body): b is Lump => b.id === WRECK;

/** `track` says which road it is at the moment. */
export class Predictor extends Ahead<Body, P.Control, P.Hit, 'x' | 'y' | 'z' | 'a'> {
  constructor(me: number, track: () => Track, rules: P.Rules) {
    super({
      step(bodies, mine, t) {
        // The physics moves the clock on itself.
        const trucks = bodies.filter(isTruck), by = new Map(trucks.map(b => [b.id, b])), w: P.World = { t: t - TICK, trucks, wreck: bodies.find(isWreck)! };
        return P.step(track(), w, id => (id === me ? mine : by.get(id) ?? P.IDLE), TICK, rules);
      },
      smooth: { axes: ['x', 'y', 'z', 'a'], angles: ['a'], angle: (off, was, now) => angle(off + was - now), across: ['x', 'y', 'z'], jump: 7, rate: 10 },
      shown: b => isWreck(b) || b.on,
    });
  }
  get trucks() { return this.bodies.filter(isTruck); }
  get wreck(): P.Wreck { return this.bodies.find(isWreck) ?? NONE; }
  see(trucks: readonly Ran[], wreck: P.Wreck, t: number, ack: number, going: boolean) { this.snap([...trucks, { ...wreck, id: WRECK }], t, ack, going); }
}
const NONE = P.newWreck();
