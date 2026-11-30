// Runs your own player ahead of the server, so moving and firing answer at once. Nobody else is guessed at.
import * as K from './protocol.ts';
import * as P from './physics.ts';
import type { World } from './world.ts';
import { Predictor as Keys } from '../../kit/net/predictor.ts';
import { Smooth } from '../../kit/net/smooth.ts';

/** Further out than this and it is a jump, not a correction. */
const JUMP = 3;
type Me = P.Body & P.Marker;

export class Predictor {
  me: Me | null = null;
  life = -1;
  /** Where you were a tick ago, for drawing between ticks. */
  was = { x: 0, y: 0, z: 0 };
  private keys = new Keys<K.Control>();
  private offs = new Smooth({ axes: ['x', 'y', 'z'], rate: 12 });
  private unsent: K.Packed[] = [];

  get seq() { return this.keys.seq; }
  /** How far you are drawn from where you now belong. Fades quickly. */
  get off() { return this.offs.get(0); }

  /** What the server says. Nothing moves unless the match is in `play`. True if this is a new life. */
  snap(w: World, own: K.Own, play: boolean): boolean {
    if (!own.me) { this.keys.snap(own.ack); this.me = null; this.life = -1; this.still(); return false; }
    const before = this.me, fresh = own.life !== this.life || !before;
    const me = this.me = { ...own.me };
    this.life = own.life ?? -1;
    this.keys.snap(own.ack, play ? k => { P.step(w, me, k); P.trigger(me, k, me); } : null);
    const dx = fresh ? 0 : me.x - before!.x, dy = fresh ? 0 : me.y - before!.y, dz = fresh ? 0 : me.z - before!.z;
    if (fresh || Math.hypot(dx, dy, dz) > JUMP) this.still();
    else {
      this.offs.shift(0, before!, me);
      this.was.x += dx; this.was.y += dy; this.was.z += dz;
    }
    return fresh;
  }
  private still() { this.offs.forget(0); if (this.me) { this.was.x = this.me.x; this.was.y = this.me.y; this.was.z = this.me.z; } }
  /** One tick of your own controls, which must be tidy. Returns the ball if one leaves the marker. */
  tick(w: World, k: K.Control, play: boolean, id: number): P.Ball | null {
    const { full } = this.keys, { seq } = this.keys.send(k), me = this.me;
    this.unsent.push(K.pack(seq, k));
    if (this.unsent.length > K.MAX_BATCH) this.unsent.shift();
    this.hold();
    // Too far behind to guess any further. The server will catch us up.
    if (full || !me || !play) return null;
    P.step(w, me, k);
    return P.trigger(me, k, me) ? P.fire(me, me, k, id, seq) : null;
  }
  private hold() { if (this.me) { this.was.x = this.me.x; this.was.y = this.me.y; this.was.z = this.me.z; } }
  /** Controls to send now. */
  take(): K.Input | null {
    if (!this.unsent.length) return null;
    const k = this.unsent;
    this.unsent = [];
    return { a: 'run', k };
  }
  fade(dt: number) { this.offs.fade(dt); }
  /** Where to draw your feet, `f` of the way through this tick. */
  at(f: number, out: { x: number; y: number; z: number }) {
    const { me, was, off } = this;
    if (!me) return false;
    out.x = was.x + (me.x - was.x) * f + off.x; out.y = was.y + (me.y - was.y) * f + off.y; out.z = was.z + (me.z - was.z) * f + off.z;
    return true;
  }
}
