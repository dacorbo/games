// Players for tests and trying things out. Never part of a real match.
import * as G from './rules.ts';
import * as K from './protocol.ts';
import { eyeOf } from './physics.ts';
import { sees } from './world.ts';
import { nodeAt, Walker, type Nav } from './nav.ts';
import type { PaintballMatch, Player } from './match.ts';

/** Call tick() once before each tick of the match. */
export class Bot {
  readonly id: number;
  seq = 0;
  /** Ticks an enemy has been in view, and how many have been in all. */
  aware = 0; sightings = 0;
  private walker: Walker; private life = -1; private foe = 0;
  private wild = 0; private tall = 0; private strafe = 0; private think = 0; private until = 0;
  private match: PaintballMatch; private rnd: () => number; private skill: number;
  constructor(match: PaintballMatch, id: number, nav: Nav, rnd: () => number = Math.random, skill = 0.5) {
    this.match = match; this.id = id; this.walker = new Walker(nav); this.rnd = rnd; this.skill = skill;
  }
  tick() { const k = this.decide(); this.match.input(this.id, { a: 'run', k: [K.pack(++this.seq, k)] }); }
  /** A new connection. */
  restart() { this.seq = 0; }

  private enemies(me: Player) { return this.match.players.filter(p => p.alive && p !== me && (p.team !== me.team || p.team === G.SOLO)); }
  private sees(me: Player, o: Player) { return sees(this.match.world, me.body.x, eyeOf(me.body), me.body.z, o.body.x, o.body.y + 1, o.body.z); }
  decide(): K.Control {
    const m = this.match, me = m.find(this.id);
    if (!me?.alive || !m.phase.is('play')) return K.IDLE;
    const b = me.body;
    if (me.life !== this.life) { this.life = me.life; this.foe = this.aware = this.until = 0; this.walker.ways = []; }
    if (--this.think <= 0) {
      this.think = 10;
      const was = this.foe, seen = this.enemies(me).filter(o => this.sees(me, o)).sort((p, q) => Math.hypot(p.body.x - b.x, p.body.z - b.z) - Math.hypot(q.body.x - b.x, q.body.z - b.z))[0];
      this.foe = seen?.id ?? 0;
      if (this.foe && this.foe !== was) { this.sightings++; this.aware = 0; }
      const e = 0.09 * (1 - this.skill);
      this.wild = (this.rnd() - 0.5) * 2 * e; this.tall = (this.rnd() - 0.5) * 2 * e;
      this.strafe = Math.floor(this.rnd() * 3) - 1;
    }
    const foe = m.players.find(p => p.id === this.foe && p.alive);
    if (foe) {
      // Leads them, and allows for the drop and for being tested against where they were.
      const dx0 = foe.body.x - b.x, dz0 = foe.body.z - b.z, t = Math.hypot(dx0, dz0) / G.BALL_SPEED, lead = t - 0.1;
      const dx = dx0 + foe.body.vx * lead, dz = dz0 + foe.body.vz * lead, dy = foe.body.y + 1 - eyeOf(b) + G.BALL_GRAVITY * t * t / 2;
      const ready = ++this.aware > 12;
      return K.tidy({ b: ready ? K.FIRE : 0, side: this.strafe, fwd: 0, yaw: Math.atan2(-dx, -dz) + this.wild, pitch: Math.atan2(dy, Math.hypot(dx, dz)) + this.tall });
    }
    if (this.walker.arrived || !this.walker.ways.length || --this.until <= 0) {
      this.until = 180;
      const z = m.world.zone, o = this.enemies(me)[Math.floor(this.rnd() * this.enemies(me).length)];
      // Where an enemy may be, or the hill.
      const [x, y, zz] = m.onHill ? [z.x, z.y, z.z] : o ? [o.body.x, o.body.y, o.body.z] : [0, 0, 0];
      const at = nodeAt(this.walker.nav, x, y, zz);
      if (!this.walker.goTo(b, at)) this.walker.go(b, 0, 0, 0);
    }
    const k = this.walker.control(b);
    return this.rnd() < 0.01 && me.marker.ammo < 8 ? { ...k, b: k.b | K.RELOAD } : k;
  }
}
