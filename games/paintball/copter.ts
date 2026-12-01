// The helicopter: one on the map, for either side to take. It lands on its pad, is flown by whoever holds on beside it for long enough, and comes down when they are splatted, get out, run dry or have had the hull shot through.
import * as G from './rules.ts';
import * as K from './protocol.ts';
import * as P from './physics.ts';
import type { CopterDid, CopterState } from './protocol.ts';
import type { Player } from './match.ts';
import type { World } from './world.ts';

type Spot = { x: number; y: number; z: number };

export class Copter {
  readonly pad: Spot;
  state: CopterState = 'coming';
  /** Who flies it, or 0. Their body is where it is, and `body` follows. */
  by = 0;
  body: P.Body;
  yaw = 0;
  hull = G.HULL;
  /** Ticks until it lands on its pad, or goes back there. */
  left = G.COPTER_FIRST;
  /** Goes up each time there is one to be had, so robots think about it once each time. */
  round = 0;
  /** Where it was at the end of the last few ticks, latest last. */
  trail: Spot[] = [];
  private world: World;
  private say: (did: CopterDid, by: number) => void;
  constructor(world: World, say: (did: CopterDid, by: number) => void) {
    this.world = world; this.say = say; this.pad = world.pads[0];
    this.body = this.parked();
  }
  private parked(): P.Body { return { ...P.newBody(this.pad.x, this.pad.y, this.pad.z), fly: true, ground: true, fuel: G.FUEL }; }
  /** There for the taking. */
  get free() { return (this.state === 'ready' || this.state === 'down') && this.hull > G.HULL_WILD && this.body.fuel > 0; }
  reaches(b: P.Body) { const q = this.body; return this.free && Math.hypot(b.x - q.x, b.z - q.z) < G.COPTER_REACH && Math.abs(b.y - q.y) < 2; }
  /** One control of someone's, with the button down or not. True if it put them at the stick. */
  act(p: Player, on: boolean): boolean {
    if (!on) { p.hold = 0; return false; }
    // Until it is let go, so that getting in doesn't go on to get out.
    if (p.hold < 0) return false;
    if (p.body.fly) { if (++p.hold >= G.COPTER_OUT) { this.leave(p); p.hold = -1; } return false; }
    if (!this.reaches(p.body)) { p.hold = 0; return false; }
    p.shield = 0;
    if (++p.hold < G.COPTER_BOARD) return false;
    const q = this.body;
    p.body = { ...P.newBody(q.x, q.y, q.z, p.team), fly: true, ground: q.ground, fuel: q.fuel, harm: q.harm, sway: q.sway };
    this.by = p.id; this.state = 'flown'; p.hold = -1; p.fresh = false;
    this.say('take', p.id);
    return true;
  }
  /** Takes someone out of it, wherever it is. */
  leave(p: Player) {
    if (this.by !== p.id || !p.body.fly) return;
    this.follow(p);
    this.body = { ...p.body, side: G.SOLO };
    this.by = 0;
    const b = p.body, spots = [[0, 0], [1.7, 0], [-1.7, 0], [0, 1.7], [0, -1.7]];
    p.body = { ...P.newBody(b.x, b.y, b.z, b.side), vx: b.vx, vy: b.vy, vz: b.vz };
    // Beside it, if there is room and something to stand on.
    if (b.ground) for (const [x, z] of spots.slice(1)) if (P.fits(this.world, b.x + x, b.y + 0.1, b.z + z) && !P.fits(this.world, b.x + x, b.y - 0.4, b.z + z)) { p.body.x += x; p.body.z += z; p.body.y += 0.1; break; }
    this.state = 'falling';
    this.say('empty', p.id);
    if (b.ground) this.settle();
  }
  /** It is on the ground with nobody in it. */
  private settle() {
    this.body.vx = this.body.vy = this.body.vz = 0;
    // Out of control, it doesn't survive the landing.
    if (this.hull <= G.HULL_WILD) this.hull = 0;
    if (this.hull > 0 && this.body.fuel > 0 && P.onPad(this.world, this.body)) { this.state = 'ready'; this.left = 0; }
    else { this.state = 'down'; this.left = G.COPTER_DOWN; }
    this.round++;
  }
  private follow(p: Player) { this.body = { ...p.body }; this.yaw = p.yaw; }
  /** Paint on the hull, which counts only while it is flown. True if that brought it down. */
  hurt(n: number, p: Player | undefined): boolean {
    if (!this.by || !p || this.hull <= 0) return false;
    const was = this.hull;
    this.hull = Math.max(0, was - n);
    p.body.harm = G.harmOf(this.hull);
    if (this.hull && this.hull <= G.HULL_WILD && was > G.HULL_WILD) this.say('wild', p.id);
    if (this.hull) return false;
    p.body.fuel = P.BROKEN; this.say('broken', p.id);
    return true;
  }
  /** One tick, after everyone has moved. `p` is whoever flies it. */
  tick(p: Player | undefined) {
    if (p?.body.fly) {
      const had = this.body.fuel;
      this.follow(p);
      if (had > 0 && this.body.fuel === 0) this.say('dry', p.id);
      if ((this.body.fuel <= 0 || P.isWild(this.body)) && this.body.ground) this.leave(p);
    } else if (this.state === 'falling') {
      P.glide(this.world, this.body, K.IDLE, false);
      if (this.body.ground) this.settle();
    } else if (this.state === 'ready') this.body.fuel = Math.min(G.FUEL, this.body.fuel + G.REFUEL);
    else if (this.left && !--this.left) {
      if (this.state === 'down') { this.state = 'coming'; this.left = G.COPTER_AGAIN; this.hull = G.HULL; this.body = this.parked(); this.yaw = 0; this.say('gone', 0); }
      else { this.state = 'ready'; this.round++; this.say('land', 0); }
    }
    this.trail.push({ x: this.body.x, y: this.body.y, z: this.body.z });
  }
  view(): K.CopterView {
    const b = this.body;
    return { state: this.state, p: [K.mm(b.x), K.mm(b.y), K.mm(b.z)], yaw: K.mm(this.yaw), hull: this.hull, fuel: K.mm(Math.max(0, b.fuel) / G.FUEL), ...(this.by ? { by: this.by } : {}), ...(this.left ? { left: K.mm(this.left / 60) } : {}) };
  }
}
