// Robots that play like people: they move with the same physics, see only what is in front of them and not behind a wall, and take time to turn, notice and aim.
import * as G from './rules.ts';
import * as K from './protocol.ts';
import { fits, eyeOf, type Body } from './physics.ts';
import { guideOf, nodeAt, pathSteps, scratch, Walker, type Guide, type Scratch, type Way } from './nav.ts';
import { baseAt, sees } from './world.ts';
import type { PaintballMatch, Player } from './match.ts';
import type { Step } from './inbox.ts';
import { angle as spin, clamp } from '../../kit/math.ts';
import { isRobot } from '../../kit/robots.ts';

type Skill = {
  /** Seconds before they react to someone, radians a second they can turn, and how far off they aim at worst. */
  notice: number; turn: number; wild: number;
  /** Balls in a row, and seconds between bursts. */
  burst: [number, number]; rest: [number, number];
  /** How much they dodge, 0 to 1, and how far they look, in metres. */
  dodge: number; far: number;
};
export const SKILLS: Skill[] = [
  { notice: 0.98, turn: 2.2, wild: 0.138, burst: [1, 3], rest: [0.92, 1.72], dodge: 0.21, far: 22 },
  { notice: 0.52, turn: 3.75, wild: 0.069, burst: [2, 4], rest: [0.46, 0.92], dodge: 0.51, far: 31 },
  { notice: 0.28, turn: 6, wild: 0.029, burst: [4, 7], rest: [0.17, 0.4], dodge: 0.81, far: 43 },
];
/** Half of how wide they see, and how far a marker is heard. */
const VIEW = 1, EARSHOT = 24;
/** Metres within which they don't stop to shoot. */
const CLOSE = 10;
/** Milliseconds of a tick that may go on learning a map, and on finding ways. */
const LEARN = 4, SEEK = 1;
type Spot = { x: number; y: number; z: number };

/** Whether someone is in plain sight, whichever way they are facing. */
export const plain = (m: PaintballMatch, p: Player, o: Player) => !baseAt(m.world, p.body.x, p.body.y, p.body.z) && !baseAt(m.world, o.body.x, o.body.y, o.body.z) && [1.5, 0.9].some(h => sees(m.world, p.body.x, eyeOf(p.body), p.body.z, o.body.x, o.body.y + (o.body.crouch ? h * 0.66 : h), o.body.z));

/** Finds ways a bit at a time, in turn with the rest of the crew. */
class Feet extends Walker {
  /** Being looked for. */
  wanted = -1;
  lost = false;
  override goTo(_: Body, node: number) { this.wanted = node; this.goal = -1; this.ways = []; return node >= 0; }
  stop() { this.wanted = this.goal = -1; this.ways = []; }
  found(b: Body, node: number, ways: Way[] | null) {
    if (this.wanted !== node) return;
    this.wanted = -1; this.lost = !ways;
    this.set(b, node, ways);
  }
  get idle() { return this.wanted < 0 && !this.ways.length; }
}

class Robot {
  readonly id: number;
  feet: Feet | null = null;
  seq = 0;
  private c: Crew;
  private life = -1; private yaw = 0; private pitch = 0;
  private foe = 0; private seen = 0; private lost = 0; private last: Spot | null = null;
  private wildX = 0; private wildY = 0; private side = 0; private shift = 0;
  private burst = 0; private rest = 0; private glance = 0; private hiding = 0;
  private heard = 0;
  private rumour: Spot | null = null;
  // Where they were a while ago, to tell when they are stuck.
  private was: Spot = { x: 0, y: 0, z: 0 }; private still = 0; private shake = 0; private loiter = 0;
  constructor(c: Crew, id: number) { this.c = c; this.id = id; }
  private r(a: number, b: number) { return a + this.c.rnd() * (b - a); }
  private begin(p: Player) {
    this.life = p.life; this.yaw = p.yaw; this.pitch = 0; this.foe = this.seen = this.burst = this.rest = this.hiding = this.still = this.shake = this.loiter = 0;
    this.last = this.rumour = null; this.was = { ...p.body };
    this.feet?.stop();
  }
  hear(o: Spot) { if (!this.foe && this.c.m.ticks > this.heard) { this.heard = this.c.m.ticks + G.ticks(3); this.rumour = { x: o.x + this.r(-3, 3), y: o.y, z: o.z + this.r(-3, 3) }; this.feet?.stop(); } }
  private spots(p: Player, o: Player) {
    const b = p.body, dx = o.body.x - b.x, dz = o.body.z - b.z, d = Math.hypot(dx, dz), s = this.c.skill;
    return d < s.far && (d < 2 || Math.abs(spin(Math.atan2(-dx, -dz) - this.yaw)) < VIEW) && plain(this.c.m, p, o);
  }
  private look(p: Player) {
    const m = this.c.m, was = this.foe;
    let best: Player | null = null, near = Infinity;
    for (const o of m.players) {
      if (o === p || !o.alive || m.teams && o.team === p.team) continue;
      const d = Math.hypot(o.body.x - p.body.x, o.body.z - p.body.z) - (o.id === was ? 4 : 0);
      if (d < near && this.spots(p, o)) { near = d; best = o; }
    }
    if (best) { if (best.id !== was) { this.seen = 0; this.burst = 0; this.feet?.stop(); this.hiding = 0; } this.foe = best.id; this.rumour = null; }
    else if (was) { this.foe = 0; this.lost = G.ticks(3); if (this.last) this.feet?.goTo(p.body, this.c.node(this.last)); }
  }
  tick(p: Player): K.Control {
    const { c } = this, m = c.m, s = c.skill, b = p.body;
    if (p.life !== this.life) this.begin(p);
    if (!m.phase.is('play') || !p.alive) return K.tidy({ ...K.IDLE, yaw: this.yaw });
    if (!this.feet && c.guide) this.feet = new Feet(c.guide.nav);
    if ((m.ticks + this.id * 5) % 6 === 0) this.look(p);
    const foe = this.foe ? m.find(this.foe) : undefined;
    let k: K.Control = K.IDLE, buttons = 0, yaw = this.yaw, pitch = 0;
    if (foe?.alive) {
      this.last = { x: foe.body.x, y: foe.body.y, z: foe.body.z };
      this.seen++;
      const dx = foe.body.x - b.x, dz = foe.body.z - b.z, d = Math.hypot(dx, dz), t = d / G.BALL_SPEED, skilled = Math.min(1, this.seen / G.ticks(3));
      if (--this.shift <= 0) {
        this.shift = G.ticks(this.r(0.3, 0.8));
        const w = s.wild * (1.15 - skilled * 0.5);
        this.wildX = this.r(-w, w); this.wildY = this.r(-w, w) * 0.5;
        this.side = c.rnd() < s.dodge ? (c.rnd() < 0.5 ? -1 : 1) * this.r(0.5, 1) : 0;
      }
      const lead = t * (0.4 + s.dodge * 0.6);
      yaw = Math.atan2(-(dx + foe.body.vx * lead), -(dz + foe.body.vz * lead)) + this.wildX;
      pitch = Math.atan2(foe.body.y + (foe.body.crouch ? 0.7 : 1.05) - eyeOf(b) + G.BALL_GRAVITY * t * t / 2, Math.max(0.5, d)) + this.wildY;
      // Behind something to reload, if there is something.
      if (p.marker.reload && !this.hiding && this.feet) { this.hiding = 1; const n = c.cover(p, foe); if (n >= 0) this.feet.goTo(b, n); }
      if (!p.marker.reload) { if (this.hiding) { this.hiding = 0; this.feet?.stop(); } }
      const ready = this.seen > G.ticks(s.notice) && !p.marker.reload && !foe.shield, afar = d > CLOSE && !this.feet?.ways.length;
      if (this.feet && this.feet.ways.length) k = this.feet.control(b, this.yaw);
      // Far off, they stand still to shoot and move between bursts.
      else if (!(afar && ready && this.rest < G.ticks(0.3) && plain(m, p, foe))) {
        // Closer if they are far off, back a little if they are close, and never off an edge.
        const fwd = d > 20 ? 0.6 : d < 5 ? -0.6 : 0, side = this.side, sin = Math.sin(this.yaw), cos = Math.cos(this.yaw), mx = cos * side - sin * fwd, mz = -sin * side - cos * fwd;
        if (c.floor(b, mx, mz)) k = { ...K.IDLE, side, fwd }; else this.side = -this.side;
      }
      if (ready) {
        if (this.rest > 0) this.rest--;
        else if ((this.burst || p.marker.heat < G.WARM) && (!afar || p.marker.loose < G.LOOSE.stand * 1.2) && Math.abs(spin(yaw - this.yaw)) < 0.12 && Math.abs(pitch - this.pitch) < 0.12 && plain(m, p, foe)) {
          if (!this.burst) this.burst = Math.round(this.r(...s.burst));
          buttons |= K.FIRE;
          if (!p.marker.cool && !--this.burst) this.rest = G.ticks(this.r(...s.rest));
        }
      }
      this.still = 0; this.was = { ...b };
    } else {
      this.foe = 0;
      if (this.lost > 0) this.lost--;
      else this.last = null;
      if (this.feet) { k = this.roam(p, this.feet); yaw = this.heading(p, this.feet); }
      if (this.lost > G.ticks(1) && this.last && !this.feet?.ways.length) yaw = this.glance || Math.atan2(b.x - this.last.x, b.z - this.last.z);
      if (p.marker.ammo < 9 && !p.marker.reload) buttons |= K.RELOAD;
    }
    // Nobody can spin round at once. What they meant to do with their feet still holds.
    const was = this.yaw, max = s.turn / 60, by = spin(yaw - this.yaw);
    this.yaw = spin(this.yaw + clamp(by * 0.25, -max, max));
    this.pitch += clamp((pitch - this.pitch) * 0.25, -max, max);
    const a = spin(this.yaw - was), { side, fwd } = k;
    return K.tidy({ b: k.b | buttons, side: side * Math.cos(a) + fwd * Math.sin(a), fwd: fwd * Math.cos(a) - side * Math.sin(a), yaw: this.yaw, pitch: this.pitch });
  }
  /** About the field, towards what was heard, or to the hill. */
  private roam(p: Player, f: Feet): K.Control {
    const { c } = this, b = p.body;
    if (this.shake > 0) { this.shake--; this.still = 0; return { ...K.IDLE, b: this.shake % 40 > 30 ? K.JUMP : 0, side: this.side, fwd: 1 }; }
    if (f.lost) { f.lost = false; this.push(f); }
    if (f.idle) {
      if (this.loiter > 0) { this.loiter--; return K.IDLE; }
      const n = this.rumour ? c.node(this.rumour) : c.somewhere(b);
      // Now and then a look round before setting off again, and longer on the hill.
      if (!this.rumour) this.loiter = c.m.onHill ? G.ticks(this.r(1, 3)) : c.rnd() < 0.3 ? G.ticks(this.r(0.3, 1.2)) : 0;
      this.rumour = null;
      f.goTo(b, n);
      this.glance = this.r(-Math.PI, Math.PI);
    }
    // Not getting anywhere for a while means somewhere else, and at worst a push in any direction.
    if (f.ways.length && ++this.still > G.ticks(2.5)) {
      const went = Math.hypot(b.x - this.was.x, b.y - this.was.y, b.z - this.was.z);
      this.was = { ...b }; this.still = 0;
      if (went < 0.8) this.push(f);
    }
    return f.ways.length ? f.control(b, this.yaw) : K.IDLE;
  }
  private push(f: Feet) { f.stop(); this.rumour = null; this.loiter = 0; this.shake = 30; this.side = this.r(-1, 1); this.glance = this.r(-Math.PI, Math.PI); }
  private heading(p: Player, f: Feet) {
    const b = p.body;
    for (const w of f.ways.slice(0, 6)) if (Math.hypot(w.x - b.x, w.z - b.z) > 1.2) return Math.atan2(b.x - w.x, b.z - w.z);
    return f.ways.length ? this.yaw : this.shake ? this.yaw : this.glance;
  }
}

/** Every robot in a match, and what they share. */
export class Crew {
  readonly m: PaintballMatch;
  readonly rnd: () => number;
  readonly skill: Skill;
  guide: Guide | null = null;
  private robots = new Map<number, Robot>();
  private search: { it: Generator<void, Way[] | null>; r: Robot; node: number; life: number } | null = null;
  private space: Scratch | null = null;
  private turn = 0;
  constructor(m: PaintballMatch, rnd: () => number) { this.m = m; this.rnd = rnd; this.skill = SKILLS[m.settings.skill] ?? SKILLS[1]; }
  private robot(p: Player) { let r = this.robots.get(p.id); if (!r) this.robots.set(p.id, r = new Robot(this, p.id)); return r; }
  steps(p: Player): Step[] { const r = this.robot(p), k = r.tick(p); return [{ seq: ++r.seq, k }]; }
  hear(o: Player) {
    for (const p of this.m.players) if (isRobot(p.id) && p !== o && p.alive && !(this.m.teams && p.team === o.team) && Math.hypot(p.body.x - o.body.x, p.body.y - o.body.y, p.body.z - o.body.z) < EARSHOT) this.robot(p).hear(o.body);
  }
  node(s: Spot) { const n = this.guide!.nav, i = nodeAt(n, Math.max(-n.world.w / 2 + 1, Math.min(n.world.w / 2 - 1, s.x)), s.y, Math.max(-n.world.d / 2 + 1, Math.min(n.world.d / 2 - 1, s.z))); return i >= 0 && this.guide!.good[i] ? i : this.any(); }
  private any() { const g = this.guide!, u = this.rnd(), l = u < 0.22 && g.under.length ? g.under : u < 0.5 && g.up.length ? g.up : g.ground; return l[Math.floor(this.rnd() * l.length)]; }
  /** Somewhere to wander to, not too near, or a place on the hill. */
  somewhere(b: Body): number {
    const g = this.guide!, n = g.nav, z = this.m.world.zone;
    if (this.m.onHill && this.rnd() < 0.8) { const i = nodeAt(n, z.x + (this.rnd() - 0.5) * (z.w - 1), z.y, z.z + (this.rnd() - 0.5) * (z.d - 1)); if (i >= 0 && g.good[i]) return i; }
    let best = this.any();
    for (let i = 0; i < 6 && Math.hypot(n.x[best] - b.x, n.z[best] - b.z) < 12; i++) best = this.any();
    return best;
  }
  /** Somewhere close that they can't see, or -1. */
  cover(p: Player, from: Player): number {
    const g = this.guide!, b = p.body;
    for (let i = 0; i < 8; i++) {
      const a = this.rnd() * 6.283, d = 2 + this.rnd() * 5, n = nodeAt(g.nav, b.x + Math.cos(a) * d, b.y, b.z + Math.sin(a) * d, 0.8);
      if (n >= 0 && g.good[n] && Math.abs(g.nav.y[n] - b.y) < 1.5 && !sees(this.m.world, from.body.x, eyeOf(from.body), from.body.z, g.nav.x[n], g.nav.y[n] + 1, g.nav.z[n])) return n;
    }
    return -1;
  }
  /** Whether there is room and floor a step that way. */
  floor(b: Body, x: number, z: number) {
    const l = Math.hypot(x, z);
    if (l < 0.05) return true;
    const px = b.x + x / l * 0.7, pz = b.z + z / l * 0.7;
    return fits(this.m.world, px, b.y + 0.56, pz, G.LOW) && !fits(this.m.world, px, b.y - 0.7, pz, 0.6);
  }
  tick() {
    const m = this.m;
    if (!this.guide) { this.guide = guideOf(m.world, LEARN); return; }
    const end = performance.now() + SEEK;
    let left = 12;
    do {
      if (!this.search) {
        const list = m.seats.robots.filter(p => p.alive);
        let who: Player | undefined, r: Robot | undefined;
        for (let i = 0; i < list.length; i++) { const p = list[++this.turn % list.length], q = this.robot(p); if (q.feet && q.feet.wanted >= 0) { who = p; r = q; break; } }
        if (!who || !r) return;
        const b = who.body, node = r.feet!.wanted;
        this.space ??= scratch(this.guide.nav);
        this.search = { it: pathSteps(this.guide.nav, nodeAt(this.guide.nav, b.x, b.y, b.z), node, this.space, who.body.side), r, node, life: who.life };
      }
      const s = this.search, q = s.it.next();
      if (!q.done) continue;
      const p = m.find(s.r.id);
      if (p && p.life === s.life) s.r.feet!.found(p.body, s.node, q.value);
      this.search = null;
    } while (--left > 0 && performance.now() < end);
  }
}
