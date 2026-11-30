// The robots. They see what a player sees and press the same keys.
import * as P from './physics.ts';
import * as T from './track.ts';

/** How a robot of each skill plays: how well it holds a line, how often it thinks of firing, and whether it drifts. */
const SKILL = [{ look: 8, wobble: 2.6, pace: 0.86, think: 1.1, drift: false }, { look: 10, wobble: 1.5, pace: 0.95, think: 0.55, drift: true }, { look: 12, wobble: 0.5, pace: 1, think: 0.22, drift: true }];
export class Bot {
  readonly skill: typeof SKILL[number];
  private wait = 0; private aim = 0; private again = 0; private back = 0; private retreat = 0; private seed: number;
  private random: () => number;
  constructor(skill: number, seed: number, random: () => number = Math.random) { this.skill = SKILL[skill]; this.seed = seed; this.random = random; }

  next(c: T.Track, w: P.World, b: P.Truck, dt: number): P.Control {
    const { skill } = this, o = w.wreck, mine = o.by === b.id, v = P.speed(b), forward = b.vx * Math.cos(b.a) + b.vy * Math.sin(b.a);
    if ((this.again -= dt) <= 0) { this.again = 0.5 + this.random(); this.aim = (this.random() * 2 - 1) * skill.wobble; }
    const ahead = T.wrap(c, o.s - b.s), behind = c.length - ahead, look = skill.look + v * 0.28;
    // A loose wreck alongside takes backing well up to line up with again.
    const clear = Math.hypot(o.x - b.x, o.y - b.y) > P.BESIDE - 1;
    if (o.by || !clear || (ahead > 14 && ahead < 100)) this.retreat = 0; else if (behind < 22 || ahead < 3) this.retreat = 1.5;
    let s = b.s + look, off = this.aim + ((this.seed % 5) - 2) * 0.9, gas = true, brake = false;
    // Corners are taken from the inside.
    const turn = T.bend(c, b.s + look + 6);
    off += Math.max(-1, Math.min(1, turn * 24)) * 3;
    if (!mine && ahead < 45) { const near = Math.max(0, 1 - ahead / 45); s = b.s + Math.min(look, Math.max(4, ahead)); off = off * (1 - near) + (o.off + (ahead < 9 ? 0 : this.aim * 0.5)) * near; }
    // The wreck is coming up behind: let it by, then go after it.
    else if (!mine && o.by && behind < 60 && behind > 0) { brake = v > 11; gas = v < 9; off = o.off + (o.off > 0 ? -3.5 : 3.5); }
    if ((this.retreat -= dt) > 0) return { dx: Math.max(-1, Math.min(1, P.angle(T.heading(c, b.s) - b.a) * (forward > 0 ? -2 : 2))), dy: 1, f: false, j: false };
    // Anything in the way is steered around.
    for (const p of [...c.posts, ...c.oil, ...c.mud]) {
      const d = T.gap(c, b.s, p.s), room = p.r + (mine && p.r === T.POST ? 4 : 2.2);
      if (d > -3 && d < 30 && Math.abs(off - p.off) < room) off = p.off + (off >= p.off ? room : -room);
    }
    for (const m of c.magnets) {
      const d = T.gap(c, b.s, m.s);
      if (d < 3 || d > 40) continue;
      const at = T.magnetAt(m, w.t + d / Math.max(8, v));
      off = at > 0 ? at - 5.5 : at + 5.5;
      if (d < 12 && Math.abs(b.off - T.magnetAt(m, w.t + d / Math.max(6, v))) < 2.6) brake = v > 6;
    }
    off = Math.max(-c.half + 1.5, Math.min(c.half - 1.5, off));
    const goal = T.spot(c, s, off), want = P.angle(Math.atan2(goal.y - b.y, goal.x - b.x) - b.a);
    const bend = Math.max(Math.abs(T.bend(c, b.s + v * 0.35)), Math.abs(T.bend(c, b.s + v * 0.7)));
    const safe = Math.min(40, Math.sqrt(26 / Math.max(0.004, bend))) * skill.pace;
    if (v > safe + 2) brake = true;
    if (v > (mine ? 40 : P.TOP * 1.2 * skill.pace)) gas = false;
    if (b.stuck > 0.5 || this.back > 0) { this.back = b.stuck > 0.5 ? 0.8 : this.back - dt; return { dx: want > 0 ? 1 : -1, dy: 1, f: false, j: false }; }
    const spin = Math.abs(want) > 2 && v < 5;
    let dx = Math.max(-1, Math.min(1, -want * 3.2));
    if (Math.abs(dx) < 0.12) dx = 0;
    // With someone's line on the wreck, it is thrown about.
    if (mine && skill.drift && w.trucks.some(q => q.tug > 0)) dx = Math.sin(w.t * 5 + this.seed) > 0 ? Math.min(1, dx + 0.6) : Math.max(-1, dx - 0.6);
    const j = skill.drift && (b.drift ? Math.sign(dx) === b.drift || b.gas < 0.3 : Math.abs(want) > 0.2 && Math.abs(turn) > 0.03 && v > 13) && !brake;
    // Firing takes a moment's thought.
    const can = !mine && P.reach(b, o) === 'yes' && !b.cool && !b.hook && !b.tug && b.stun <= 0;
    this.wait = can ? this.wait + dt * (0.5 + this.random()) : 0;
    const f = this.wait > skill.think;
    if (f) this.wait = 0;
    return { dx: spin ? (want > 0 ? -1 : 1) : dx, dy: brake ? 1 : gas ? -1 : 0, f, j };
  }
}
