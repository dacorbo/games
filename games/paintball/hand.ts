// How a robot turns its view, like a hand on a mouse: it speeds up and slows down rather than snapping, big turns overshoot and settle back, and the aim wanders a little rather than jumping about.
import { MAX_PITCH } from './protocol.ts';
import { angle as spin, clamp } from '../../kit/math.ts';

const DT = 1 / 60;
/** A rough bell curve, from -1.5 to 1.5 or so. */
export const bell = (rnd: () => number) => rnd() + rnd() + rnd() - 1.5;

export class Hand {
  yaw = 0; pitch = 0;
  /** Radians a second each way, now. */
  vy = 0; vp = 0;
  /** How far off the aim is, and drifting. */
  ex = 0; ey = 0;
  /** The fastest it can turn, how snappy it is, and how much it holds back from overshooting (1 not at all). */
  readonly max: number; readonly snap: number; readonly damp: number;
  constructor(max: number, snap: number, damp: number) { this.max = max; this.snap = snap; this.damp = damp; }
  reset(yaw: number) { this.yaw = yaw; this.pitch = 0; this.vy = this.vp = this.ex = this.ey = 0; }
  /** One tick towards a yaw and pitch that are themselves turning at `fy` and `fp` a second, as far as the robot can tell. `ease` below 1 is a lazier turn, for looking about. */
  move(yaw: number, pitch: number, fy = 0, fp = 0, ease = 1) {
    const w = this.snap * ease, z = this.damp, top = this.max * 14 * ease;
    const ay = clamp(w * w * spin(yaw - this.yaw) + 2 * z * w * (fy - this.vy), -top, top);
    const ap = clamp(w * w * (pitch - this.pitch) + 2 * z * w * (fp - this.vp), -top, top);
    this.vy = clamp(this.vy + ay * DT, -this.max, this.max);
    this.vp = clamp(this.vp + ap * DT, -this.max, this.max);
    this.yaw = spin(this.yaw + this.vy * DT);
    this.pitch = clamp(this.pitch + this.vp * DT, -MAX_PITCH, MAX_PITCH);
    if (Math.abs(this.pitch) === MAX_PITCH) this.vp = 0;
  }
  /** The error wanders about `size` from nothing and is pulled back over `tau` seconds, so it drifts rather than jumps. */
  drift(size: number, tau: number, rnd: () => number) {
    // A bell's spread is a half, so this keeps the usual error at `size`.
    const pull = DT / tau, kick = size * Math.sqrt(2 * pull) * 2;
    this.ex += -this.ex * pull + bell(rnd) * kick;
    this.ey += -this.ey * pull + bell(rnd) * kick * 0.5;
  }
  /** How fast it is turning, from 0 to 1 of its fastest. */
  get busy() { return Math.min(1, Math.hypot(this.vy, this.vp) / this.max); }
}
