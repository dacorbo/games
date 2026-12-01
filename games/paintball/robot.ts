// Robots that play like people: they move with the same physics, see only what is in front of them and not behind a wall, and take time to turn, notice and aim.
// Each has a temper of its own (temper.ts) and a hand that turns like one (hand.ts), so no two play alike.
// What they are about between fights is a plan (plan.ts) chosen in `think()` and walked through in `next()`. Who they go after is weighed in `look()`, and grenades and sentries go through `act`. Who a robot is: `temper`, `mood` and `daring()`.
import * as G from './rules.ts';
import * as K from './protocol.ts';
import * as P from './physics.ts';
import { fits, eyeOf, type Body } from './physics.ts';
import { guideOf, nodeAt, pathSteps, scratch, Walker, type Guide, type Scratch, type Way } from './nav.ts';
import { baseAt, cast, inZone, isLarge, lieAt, sees } from './world.ts';
import { crowded, placeFor } from './gear.ts';
import { Hand, bell } from './hand.ts';
import { camp, choose, clears, flank, lob, open, outlook, overlook, perch, weigh, type Kind } from './plan.ts';
import { daring, Mood, SKILLS, skillOf, temperOf, type Skill, type Temper } from './temper.ts';
import { falls, glows } from './night.ts';
import type { PaintballMatch, Player } from './match.ts';
import type { Step } from './inbox.ts';
import { angle as spin, clamp } from '../../kit/math.ts';
import { isRobot } from '../../kit/robots.ts';

export { SKILLS };
/** Half of how wide they see, how far a marker is heard, and how near paint has to land to be felt. */
const VIEW = 1, EARSHOT = 24, NEAR = 2;
/** Metres within which they don't stop to shoot. */
const CLOSE = 10;
/** Through a scope far things are nearer: seen from further off, and sooner. */
const SCOPE = 1.6;
/** How far a flashlight shows them someone, and half of how wide they see at night through the Sniper's scope. */
const TORCH = 18, NARROW = 0.16;
/** Ticks between looks round, as seeing is the costly part. */
const LOOK = 6;
/** Milliseconds of a tick that may go on learning a map, and on finding ways. */
const LEARN = 4, SEEK = 1;
/** The longest they hold one spot, in seconds. */
export const HOLD = 24;
type Spot = { x: number; y: number; z: number };
/** What they are about between fights: places to go in turn, then a spot to hold for `stay` ticks looking `face`, or until `end` for the open-ended ones. */
export type Plan = { kind: Kind; legs: number[]; spot: number; stay: number; face: number | null; end: number; mate: number; to: Spot; placed: boolean };
/** Something to throw or put down: where to look, ticks to get it in hand, ticks spent lining up, and when it was used. */
type Act = { item: G.Item; yaw: number; pitch: number; t: number; wait: number; done: number };
/** Someone seen and lost, or only felt: where, which way they seemed to be going, and how sure of it they still are. */
type Trace = Spot & { id: number; vx: number; vz: number; at: number; sure: number; hold: number; chased: boolean; felt?: boolean };

/** Whether someone is in plain sight, whichever way they are facing. */
export const plain = (m: PaintballMatch, p: Player, o: Player) => !baseAt(m.world, p.body.x, p.body.y, p.body.z) && !baseAt(m.world, o.body.x, o.body.y, o.body.z) && [1.5, 0.9].some(h => sees(m.world, p.body.x, eyeOf(p.body), p.body.z, o.body.x, o.body.y + (o.body.crouch ? h * 0.66 : h), o.body.z));
const toward = (from: Spot, to: Spot) => Math.atan2(from.x - to.x, from.z - to.z);

/** How far off they could make someone out. At night that takes a light, one they carry or one that falls on them, unless they are close. */
export function visible(m: PaintballMatch, p: Player, o: Player, far: number): number {
  // The helicopter is lit and loud.
  if (!m.night || o.lit || o.fired || o.body.fly) return far;
  const { x, z } = o.body, y = o.body.y + (o.body.crouch ? 0.7 : 1.1), near = Math.min(far, G.DARK_NEAR);
  if (Math.hypot(x - p.body.x, z - p.body.z) < near) return near;
  if (glows(m.world, x, y, z)) return far;
  return m.players.some(q => q !== o && q.alive && q.lit && falls(m.world, { x: q.body.x, y: eyeOf(q.body), z: q.body.z, yaw: q.yaw, pitch: q.pitch }, x, y, z, TORCH)) ? far : near;
}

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

export class Robot {
  readonly id: number;
  readonly temper: Temper;
  /** The match's skill as this one has it. */
  readonly skill: Skill;
  readonly mood = new Mood();
  feet: Feet | null = null;
  seq = 0;
  /** Who they are fighting, or 0. */
  foe = 0;
  /** What they are about between fights. */
  plan: Plan | null = null;
  /** The gun they took for this life. */
  gun: G.Gun = G.STANDARD;
  private c: Crew;
  private hand: Hand;
  private life = -1;
  // Noticing: how far along they are with each person in view, and the slowness of this encounter.
  private aware = new Map<number, { a: number; roll: number }>();
  /** Someone half noticed, to look at. */
  private peer: Spot | null = null;
  /** Where they expect someone, so anyone there is seen sooner. */
  private watch: Spot | null = null;
  private trace: Trace | null = null;
  // The fight: ticks since they saw this foe, before they may fire, and frozen; which way they think the foe is going; where the aim was going and how fast.
  private seen = 0; private react = 0; private hesitate = 0;
  private ev = { x: 0, z: 0 }; private ty = 0; private tp = 0; private tvy = 0; private tvp = 0;
  private burst = 0; private rest = 0;
  // Footwork: a strafe that lasts `seg` ticks, crouched or not, maybe with a hop. Ducking is going behind something and coming back out to `from`.
  private side = 0; private seg = 0; private low = false; private hop = false; private plant = false;
  private duck: { from: Spot; until: number } | null = null; private reloading = false;
  /** Ticks of surprise after paint from nowhere, and whether they will run from it. */
  private startle = 0; private flee = false;
  // Looking about between fights.
  private glance = 0; private glanceYaw = 0; private nextGlance = 0; private scan = 0; private lookPitch = 0;
  private heard = 0;
  private rumour: Spot | null = null;
  // Where they were a while ago, to tell when they are stuck.
  private was: Spot = { x: 0, y: 0, z: 0 }; private still = 0; private shake = 0; private loiter = 0;
  /** Where they were splatted lately and what they were about, and where they last saw or heard the other side. */
  private deaths: (Spot & { kind: Kind | null })[] = []; private intel: (Spot & { at: number })[] = []; private out = -1;
  private act: Act | null = null;
  /** Ticks until the gun is back up after putting something away. */
  private swap = 0;
  /** A fight walked away from, not to be taken up again soon unless pressed. */
  private shy = { id: 0, until: 0 };
  /** Foes in sight at the last look. */
  private many = 0;
  /** A sentry that shot at them. */
  private nest: Spot | null = null;
  /** Whether their flashlight is on, and ticks until they think again about that. */
  private torch = false; private dwell = 0;
  /** Business with a flag that won't wait, as somewhere to run, and what it is. */
  private errand: { what: string; to: Spot } | null = null;
  /** Whether they are after the helicopter, until when, and where they stand to fight for it. `n` is its round, as they make up their mind once for each. */
  private keen: { n: number; until: number; to: Spot | null } = { n: -1, until: 0, to: null };
  /** When they may next think again about where to put a sentry. */
  private mull = 0;
  constructor(c: Crew, id: number) {
    this.c = c; this.id = id;
    const t = this.temper = temperOf(c.rnd), s = this.skill = skillOf(c.skill, t);
    // Snappier with a quicker head, and steadier ones overshoot less.
    this.hand = new Hand(s.turn, (9 + 9 * t.quick) * Math.sqrt(s.turn / SKILLS[1].turn), 0.45 + 0.4 * t.steady);
  }
  /** How ready they are to push just now. */
  daring(_: Player) { return daring(this.temper, this.mood); }
  private r(a: number, b: number) { return a + this.c.rnd() * (b - a); }
  private chance(p: number) { return this.c.rnd() < p; }
  /** Standing still on purpose: holding a spot, or a look round. */
  get waiting() { return this.loiter > 0 && !!this.feet?.idle; }
  private begin(p: Player) {
    // Only a splat ends a life, so a robot on its second is coming back from one.
    const by = this.life >= 1 ? this.c.m.find(p.by) : undefined;
    if (this.life >= 1) { this.mood.sore = 1; this.mood.by = p.by; }
    this.life = p.life; this.hand.reset(p.yaw); this.mood.shaken = 0;
    this.foe = this.seen = this.burst = this.rest = this.still = this.shake = this.loiter = this.startle = this.swap = this.many = this.shy.id = 0;
    this.last(null); this.rumour = this.peer = this.duck = this.act = this.plan = this.nest = this.errand = null; this.reloading = false; this.was = { ...p.body };
    this.aware.clear(); this.feet?.stop();
    // While out they watched whoever splatted them, so they know where that one is.
    if (by?.alive && by !== p) this.note(by.body);
    this.gun = this.pick(by);
  }
  /** The Sniper for those who like it, more on open maps, and more after being picked off from afar. */
  private pick(by: Player | undefined): G.Gun {
    const t = this.temper, d = this.deaths.at(-1), far = !!by && !!d && (by.marker.gun === G.SNIPER || Math.hypot(by.body.x - d.x, by.body.z - d.z) > 30);
    return this.chance(clamp(1.6 * (t.range - 0.6), 0, 0.5) * (0.4 + 0.6 * (this.c.guide ? open(this.c.guide) : 0.5)) + (far ? 0.15 * t.range : 0)) ? G.SNIPER : G.STANDARD;
  }
  private last(t: Trace | null) { this.trace = t; this.watch = t; }
  /** Somewhere the other side was just now. */
  private note(s: Spot) { this.intel.push({ x: s.x, y: s.y, z: s.z, at: this.c.m.ticks }); if (this.intel.length > 6) this.intel.shift(); }
  hear(p: Player, o: Spot) {
    if (this.foe || this.c.m.ticks <= this.heard) return;
    this.heard = this.c.m.ticks + G.ticks(3); this.note(o);
    if (this.errand) return;
    const guess = this.watch = { x: o.x + this.r(-3, 3), y: o.y, z: o.z + this.r(-3, 3) }, pl = this.plan;
    // Holding a spot, the patient turn to watch for whoever it was rather than go and look, and with the Sniper nearly everyone does.
    if (pl && pl.face !== null && this.waiting && this.chance(p.marker.gun === G.SNIPER ? 0.9 : 0.3 + 0.6 * this.temper.patient)) { pl.face = toward(p.body, guess); this.scan = 0; return; }
    this.rumour = guess; this.loiter = 0; this.feet?.stop();
  }
  /** Paint landing close or stopped by a shield, perhaps from nowhere, from a player's marker or sentry or grenade at `from`. They flinch, guess where it came from, and then turn to fight or run for it. */
  hit(p: Player, by: Player, from: Spot & { sentry?: boolean } = by.body) {
    const t = this.temper, h = this.hand, rnd = this.c.rnd;
    this.mood.shaken = Math.min(1, this.mood.shaken + 0.4 + 0.4 * t.jumpy);
    h.ex += bell(rnd) * 0.12 * (0.5 + t.jumpy); h.ey += bell(rnd) * 0.08 * (0.5 + t.jumpy);
    // Busy with someone, only the jumpy look away.
    if (this.foe === by.id || this.foe && !this.chance(t.jumpy * 0.6)) return;
    this.foe = 0; this.startle = G.ticks(this.r(0.12, 0.3) * (1.6 - t.quick));
    this.glanceYaw = h.yaw + bell(rnd) * 0.4 * (0.4 + t.jumpy); this.lookPitch = h.pitch + bell(rnd) * 0.2 * (0.4 + t.jumpy);
    if (from.sentry) this.nest = { x: from.x, y: from.y, z: from.z };
    const a = toward(p.body, from) + bell(rnd) * (0.9 - 0.6 * t.quick), d = Math.hypot(p.body.x - from.x, p.body.z - from.z) * this.r(0.6, 1.3);
    this.last({ id: by.id, x: p.body.x - Math.sin(a) * d, y: from.y + 0.2, z: p.body.z - Math.cos(a) * d, vx: 0, vz: 0, at: this.c.m.ticks, sure: 0.8, hold: 0, chased: false, felt: true });
    this.note(this.trace!);
    this.flee = this.daring(p) < this.r(0.2, 0.7);
    this.feet?.stop();
  }
  private spots(p: Player, o: Player) {
    const b = p.body, dx = o.body.x - b.x, dz = o.body.z - b.z, d = Math.hypot(dx, dz);
    const sn = p.marker.gun === G.SNIPER, far = this.skill.far * (sn ? SCOPE : 1), off = Math.abs(spin(Math.atan2(-dx, -dz) - this.hand.yaw));
    if (d >= far || d >= 2 && off >= VIEW || !plain(this.c.m, p, o)) return false;
    // The Sniper's scope sees in the dark: holding a spot they look through it, and at whoever they are on.
    return sn && off < NARROW && (this.waiting || this.foe === o.id) || d < visible(this.c.m, p, o, far);
  }
  /** Who they see, and how far along they are with noticing each. Slower at the edge of sight and far off, for someone still or crouched; quicker close, in the middle, for someone moving or firing, or where they were expecting someone. */
  private look(p: Player) {
    const m = this.c.m, s = this.skill, t = this.temper, b = p.body, was = this.foe, zone = m.world.zone;
    const far = s.far * (p.marker.gun === G.SNIPER ? SCOPE : 1);
    let best: Player | null = null, score = Infinity, most = 0.3, many = 0;
    const crowd = { n: 0, x: 0, y: 0, z: 0 };
    this.peer = null;
    for (const o of m.players) {
      if (o === p || !o.alive || m.teams && o.team === p.team) continue;
      const w = this.aware.get(o.id);
      if (!this.spots(p, o)) { if (w && (w.a -= 0.25) <= 0) this.aware.delete(o.id); continue; }
      const q = o.body, d = Math.hypot(q.x - b.x, q.z - b.z), fired = o.marker.cool > 0;
      if (o.id !== was) {
        const off = Math.abs(spin(toward(b, q) - this.hand.yaw)) / VIEW, near = this.watch && Math.hypot(q.x - this.watch.x, q.z - this.watch.z) < 5;
        const roll = w?.roll ?? this.r(0.7, 1.45);
        const time = s.notice * roll * (0.45 + 0.9 * off * off) * (0.55 + 0.9 * d / far) * (Math.hypot(q.vx, q.vz) > 1 ? 0.8 : 1.35) * (q.crouch ? 1.25 : 1) * (fired ? 0.55 : 1) * (near ? 0.5 : 1) * (d < 6 ? 0.6 : 1);
        const a = Math.min(1, (w?.a ?? 0) + LOOK / 60 / time);
        this.aware.set(o.id, { a, roll });
        if (a < 1) { if (a > most) { most = a; this.peer = { x: q.x, y: q.y + 1.2, z: q.z }; } continue; }
      }
      many++;
      if (m.onHill && inZone(zone, q.x, q.y, q.z)) { crowd.n++; crowd.x += q.x; crowd.y = q.y; crowd.z += q.z; }
      // The one they are on, unless another is more pressing: nearer, shooting at them, reloading, looking the other way, or whoever splatted them last.
      const facing = Math.abs(spin(o.yaw - toward(q, b))), aimed = fired && facing < 0.3;
      if (o.id === this.shy.id && m.ticks < this.shy.until && d > 7 && !aimed) continue;
      const sc = d - (o.id === was ? 4 + 6 * t.patient : 0) - (aimed ? 5 : 0) - (o.marker.reload ? 3 + 5 * t.bold : 0) - (facing > 2 ? 2 + 4 * t.bold : 0) - (o.id === this.mood.by ? 3 + 8 * this.mood.sore : 0);
      if (sc < score) { score = sc; best = o; }
    }
    this.many = many;
    // A knot of them on the hill is what a grenade is for.
    if (crowd.n >= 2 && p.grenades && !this.act && !inZone(zone, b.x, b.y, b.z) && this.chance(0.1 + 0.4 * t.grenades)) this.toss(p, { x: crowd.x / crowd.n, y: crowd.y, z: crowd.z / crowd.n });
    if (best) { if (best.id !== was) this.engage(p, best); }
    else if (was) { const o = m.find(was); this.foe = 0; if (o?.alive) this.lose(p, o); }
  }
  private engage(p: Player, o: Player) {
    const t = this.temper, s = this.skill, b = p.body, tr = this.trace;
    this.foe = o.id; this.burst = this.seg = 0;
    // Someone just lost and seen again is no surprise: they carry on much as they were. Someone who just shot them is half expected.
    const known = tr?.id === o.id && this.c.m.ticks - tr.at < G.ticks(2);
    if (known && !tr.felt) { this.seen = G.ticks(0.3); this.react = this.hesitate = 0; }
    else {
      this.seen = 0;
      this.react = known ? 0 : G.ticks(s.notice * this.r(0.1, 0.4));
      this.hesitate = !known && this.chance(0.1 + 0.45 * t.jumpy * (1 - t.bold)) ? G.ticks(this.r(0.1, 0.45)) : 0;
      // They don't yet know which way someone is going.
      this.ev = { x: o.body.vx * this.r(0, 0.6), z: o.body.vz * this.r(0, 0.6) };
      if (Math.hypot(o.body.x - b.x, o.body.z - b.z) < 6) this.mood.shaken = Math.min(1, this.mood.shaken + 0.3 * t.jumpy);
    }
    this.last(null); this.rumour = this.peer = null; this.startle = 0; this.note(o.body);
    // Holding a spot, they go back to it after.
    const pl = this.plan;
    if (pl && pl.spot >= 0 && !pl.legs.length && this.loiter > 0) { pl.legs = [pl.spot]; pl.stay = Math.min(this.loiter, G.ticks(HOLD / 2)); }
    this.loiter = 0;
    if (!this.duck) this.feet?.stop();
  }
  /** Out of sight: they think on where someone was going, sometimes wrongly, and first watch the spot for a moment, longer if patient. */
  private lose(p: Player, o: Player) {
    const t = this.temper, wrong = this.chance(0.3 - 0.12 * t.knack) ? -1 : 1;
    this.aware.set(o.id, { a: 1, roll: 1 }); this.note(o.body);
    this.last({ id: o.id, x: o.body.x, y: o.body.y + 1.2, z: o.body.z, vx: this.ev.x * wrong, vz: this.ev.z * wrong, at: this.c.m.ticks, sure: 1, chased: false,
      hold: this.duck ? 0 : G.ticks(this.r(0.4, 1.6) * (0.5 + t.patient) * (1.4 - this.daring(p))) });
    if (!this.duck) this.feet?.stop();
    // Just round a corner is where a grenade goes.
    if (p.grenades && !this.act && !this.duck && this.chance(0.15 + 0.7 * t.grenades)) this.toss(p, { x: o.body.x + this.ev.x * 0.4, y: o.body.y, z: o.body.z + this.ev.z * 0.4 });
  }
  /** Walks away from a fight they don't fancy: behind something or just away, and not to take it up again for a few seconds unless pressed. */
  private decline(p: Player, o: Player) {
    const { c } = this, b = p.body, q = o.body;
    this.shy = { id: o.id, until: c.m.ticks + G.ticks(this.r(2.5, 5)) };
    this.foe = this.burst = 0; this.flee = true; this.duck = null; this.note(q);
    this.last({ id: o.id, x: q.x, y: q.y + 1.2, z: q.z, vx: 0, vz: 0, at: c.m.ticks, sure: 0.7, hold: 0, chased: true });
    if (!this.feet) return;
    const a = toward(q, b), g = c.guide!, away = nodeAt(g.nav, b.x - Math.sin(a) * 7, b.y, b.z - Math.cos(a) * 7), n = c.cover(p, { x: q.x, y: eyeOf(q), z: q.z });
    if (n >= 0 || away >= 0 && g.good[away]) this.feet.goTo(b, n >= 0 ? n : away); else this.feet.stop();
  }
  /** Gets a grenade out to lob at a spot, if it is in reach and none of their own are near it, judging the throw by eye: often short, sometimes long. */
  private toss(p: Player, at: Spot) {
    const { c } = this, m = c.m, b = p.body, t = this.temper, eye = eyeOf(b), d = Math.hypot(at.x - b.x, at.z - b.z);
    if (d < G.BLAST + 1.5 || d > 24) return false;
    if (m.teams && m.settings.friendly && m.players.some(o => o !== p && o.alive && o.team === p.team && Math.hypot(o.body.x - at.x, o.body.z - at.z) < G.BLAST + 1)) return false;
    // Short of it to roll on in, or over whatever hides it, by however far looks right.
    const over = !sees(m.world, b.x, eye, b.z, at.x, at.y + 0.5, at.z);
    const far = d * clamp((over ? 1.05 : 0.8) + bell(c.rnd) * 0.14 * (1.3 - 0.4 * t.knack - 0.4 * t.grenades), 0.5, 1.3), yaw = toward(b, at) + bell(c.rnd) * 0.05;
    for (const high of [false, true]) {
      const pitch = lob(far, at.y + 0.3 - eye, high);
      if (pitch !== null && clears(m.world, b.x, eye, b.z, yaw, pitch, far)) { this.act = { item: G.GRENADE, yaw, pitch, t: G.ticks(this.r(0.2, 0.5)), wait: 0, done: 0 }; return true; }
    }
    return false;
  }
  /** With something in hand: line up, use it, and a moment later the gun is back up. */
  private use(p: Player): K.Control {
    const a = this.act!, h = this.hand, m = this.c.m;
    if (a.done) { h.move(h.yaw, h.pitch, 0, 0, 0.5); if (m.ticks >= a.done) { this.act = null; this.swap = G.ticks(0.15); } return K.IDLE; }
    h.move(a.yaw, a.pitch, 0, 0, 0.9);
    if (a.t > 0) { a.t--; return K.IDLE; }
    if (++a.wait > G.ticks(2)) { this.act = null; return K.IDLE; }
    if (Math.abs(spin(a.yaw - h.yaw)) + Math.abs(a.pitch - h.pitch) > 0.04 || p.busy) return K.IDLE;
    // Refused there, they give up on it rather than press again.
    if (a.item === G.SENTRY && !this.c.room(p, h.yaw)) { this.act = null; return K.IDLE; }
    a.done = m.ticks + G.ticks(this.r(0.25, 0.6));
    return { ...K.IDLE, b: K.USE };
  }

  tick(p: Player): K.Control {
    const { c } = this, m = c.m, h = this.hand, b = p.body;
    if (p.life !== this.life) this.begin(p);
    if (!p.alive && this.out !== p.life) { this.out = p.life; this.deaths.push({ x: b.x, y: b.y, z: b.z, kind: this.plan?.kind ?? null }); if (this.deaths.length > 4) this.deaths.shift(); }
    if (!m.phase.is('play') || !p.alive) return K.tidy({ ...K.IDLE, b: K.holding(this.gun), yaw: h.yaw });
    if (!this.feet && c.guide) this.feet = new Feet(c.guide.nav);
    this.mood.tick(); this.mood.hot = Math.min(1, p.streak / 3);
    if ((m.ticks + this.id * 5) % LOOK === 0) this.look(p);
    if ((m.flags || m.copter) && (m.ticks + this.id * 5) % LOOK === 0) { const was = this.errand; this.errand = null; if (m.flags) this.duty(p); if (!this.errand) this.contest(p); this.off(was); }
    const foe = this.foe ? m.find(this.foe) : undefined, was = h.yaw;
    // Someone close in a fight is no time to be holding anything but the gun.
    const a0 = this.act;
    if (a0 && foe?.alive && !a0.done && (a0.item === G.SENTRY || Math.hypot(foe.body.x - b.x, foe.body.z - b.z) < 12)) { this.act = null; this.swap = G.ticks(this.r(0.2, 0.45)); }
    if (this.swap > 0) this.swap--;
    let k: K.Control;
    if (this.startle > 0) k = this.flinch(p);
    else if (this.act) { k = this.use(p); this.still = 0; this.was = { ...b }; }
    else if (foe?.alive) { k = this.fight(p, foe); this.still = 0; this.was = { ...b }; }
    else { this.foe = 0; k = this.wander(p); }
    // What they meant to do with their feet still holds while they turn.
    const a = spin(h.yaw - was), { side, fwd } = k, hand = this.act ? this.act.item : this.gun;
    let light = 0;
    if (m.night) {
      // On to find the way or to see who it is, and off now and then so as not to be seen. With the Sniper the scope does for a fight, or holding a spot.
      if (--this.dwell <= 0) { this.dwell = G.ticks(this.r(3, 8)); this.torch = this.chance(0.75 - 0.4 * this.temper.patient); }
      const scoped = this.gun === G.SNIPER && (foe?.alive || this.waiting);
      if (!scoped && (this.torch || foe?.alive)) light = K.LIGHT;
    }
    return K.tidy({ b: k.b & ~K.ITEM | K.holding(hand) | light, side: side * Math.cos(a) + fwd * Math.sin(a), fwd: fwd * Math.cos(a) - side * Math.sin(a), yaw: h.yaw, pitch: h.pitch });
  }
  /** The moment after paint from nowhere: a duck or a jump, a twitch of the hand. Then round to face it, or off to cover. */
  private flinch(p: Player): K.Control {
    const t = this.temper, tr = this.trace;
    this.hand.move(this.glanceYaw, this.lookPitch);
    if (--this.startle > 0) return { ...K.IDLE, b: t.jumpy > 0.65 ? K.CROUCH : t.jumpy > 0.45 && this.startle === 1 ? K.JUMP : 0 };
    if (tr && this.flee && this.feet) {
      // Behind something, or failing that just away.
      const b = p.body, a = toward(tr, b), g = this.c.guide!, away = nodeAt(g.nav, b.x - Math.sin(a) * 5, b.y, b.z - Math.cos(a) * 5), n = this.c.cover(p, { ...tr, y: tr.y + 0.4 });
      if (n >= 0 || away >= 0 && g.good[away]) this.feet.goTo(b, n >= 0 ? n : away); else this.flee = false;
    }
    if (tr && !this.flee) tr.hold = G.ticks(this.r(0.8, 2));
    return K.IDLE;
  }

  private fight(p: Player, foe: Player): K.Control {
    const { c } = this, m = c.m, s = this.skill, t = this.temper, h = this.hand, b = p.body, o = foe.body;
    this.seen++;
    // Which way they think someone is going takes a moment to catch up when that changes.
    const catchUp = 1 / G.ticks(0.15 - 0.08 * t.quick - 0.03 * t.knack);
    this.ev.x += (o.vx - this.ev.x) * catchUp; this.ev.z += (o.vz - this.ev.z) * catchUp;
    // Each gun its own lead and drop. Something in the air is harder to judge.
    const gun = G.GUNS[p.marker.gun], sn = p.marker.gun === G.SNIPER;
    const dx = o.x - b.x, dz = o.z - b.z, d = Math.hypot(dx, dz), up = o.fly ? 1.4 : o.crouch ? 0.7 : 1.05, fly = Math.hypot(d, o.y - b.y) / gun.speed, lead = fly * s.lead * (o.fly ? 0.8 : 1);
    const ty = Math.atan2(-(dx + this.ev.x * lead), -(dz + this.ev.z * lead)), tp = Math.atan2(o.y + (o.fly ? o.vy * lead : 0) + up - eyeOf(b) + gun.gravity * fly * fly / 2, Math.max(0.5, d));
    if (this.seen === 1) {
      this.tvy = this.tvp = 0;
      // The first shots are usually off, often past where they meant, and walked on after.
      h.ex += (Math.sign(spin(ty - h.yaw)) || 1) * s.wild * this.r(0.3, 1.8) * (1.3 - t.steady); h.ey += s.wild * this.r(-0.6, 0.6);
    } else { this.tvy += (spin(ty - this.ty) * 60 - this.tvy) * 0.3; this.tvp += ((tp - this.tp) * 60 - this.tvp) * 0.3; }
    this.ty = ty; this.tp = tp;
    // Better the longer they have been on someone; worse on the move, just turned, or shaken.
    const tracked = Math.min(1, this.seen / G.ticks(0.8 + 1.6 * (1 - t.steady))), speed = Math.hypot(b.vx, b.vz) / G.RUN;
    h.drift(s.wild * (sn ? 0.25 : 0.42) * (1.5 - 0.9 * tracked) * (1 + 0.8 * speed * (1.2 - t.steady)) * (1 + 1.2 * this.mood.shaken) * (1 + 0.6 * h.busy) * (o.fly ? 1.6 : 1), 0.25 + 0.5 * t.steady, c.rnd);
    // A fight they would lose, they may walk away from: reloading, outnumbered, or a Sniper with someone close.
    if ((m.ticks + this.id * 5) % LOOK === 0 && !this.duck && this.seen > G.ticks(0.5)) {
      const mates = m.teams ? m.players.filter(q => q !== p && q.alive && q.team === p.team && Math.hypot(q.body.x - b.x, q.body.z - b.z) < 12).length : 0;
      const bad = (p.marker.reload ? 0.3 : 0) + Math.max(0, this.many - 1 - mates) * 0.3 + (sn && d < 10 ? 0.5 : 0);
      if (bad > 0.3 && this.chance((bad - 0.8 * this.daring(p)) * 0.15)) { this.decline(p, foe); return K.IDLE; }
    }
    // About to shoot from afar, the steady stop (and the Sniper always does), crouch if they like, and look down the gun; the rest shoot on the move and miss more.
    const can = this.seen > this.react && !this.hesitate && !p.marker.reload && !foe.shield && !this.swap, aiming = can && this.rest < G.ticks(0.3) && this.plant;
    const k = this.footwork(p, foe, d, sn, aiming), follow = tracked * (0.7 + 0.3 * t.steady);
    h.move(ty + h.ex, tp + h.ey, this.tvy * follow, this.tvp * follow);
    const zoom = aiming && (sn || d > 18 && t.patient > 0.4);
    let buttons = zoom ? K.ZOOM : 0;
    if (can) {
      if (this.rest > 0) this.rest--;
      else {
        // On, as far as they can tell: tappers wait for it, sprayers don't, and the eager go as it swings on. A Sniper shot is a considered one, still and settled.
        const ey = spin(ty + h.ex - h.yaw), ep = tp + h.ey - h.pitch;
        const on = sn ? clamp(Math.atan2(0.25, d), 0.008, 0.05) + (ey * h.vy > 0 ? t.eager * 0.015 : 0) : clamp(Math.atan2(0.45, d) * (1 + 2.5 * t.spray), 0.025, 0.16) + (ey * h.vy > 0 ? t.eager * 0.06 : 0);
        // Planted, they wait for the aim to settle; never in the air, unless very eager. Tappers start a burst only on a cool barrel, sprayers on a warm one too.
        const settled = !this.plant || p.marker.loose <= P.looseOf(b, p.marker.gun, zoom) * 1.2 + 1e-4, landed = b.ground || t.eager > 0.8;
        const ready = settled && landed && (!sn || tracked > 0.2) && (this.burst > 0 || p.marker.heat < G.WARM + 6 * t.spray);
        if (ready && Math.abs(ey) < on && Math.abs(ep) < on * 1.3 && plain(m, p, foe)) {
          if (!this.burst) this.burst = sn ? 1 : Math.round(this.r(...s.burst));
          buttons |= K.FIRE;
          if (!p.marker.cool && !--this.burst) {
            this.rest = sn ? G.ticks(this.r(0.1, 0.7) * (1.5 - t.patient)) : G.ticks(this.r(...s.rest));
            // Patient, careful ones now and then get behind something between bursts, to come back out.
            if (!this.duck && this.chance(0.25 * t.patient * (1 - this.daring(p)))) this.hide(p, foe, 0);
          }
        }
      }
    }
    // Some top up in a lull; others fire until it runs dry.
    if (this.rest > 0 && t.tidy > 0.6 && p.marker.ammo <= (sn ? 2 : 5)) buttons |= K.RELOAD;
    return { ...k, b: k.b | buttons };
  }
  /** Behind something close that the foe can't see, then back out to where they were. */
  private hide(p: Player, foe: Player, wait: number) {
    const n = this.feet ? this.c.cover(p, { x: foe.body.x, y: eyeOf(foe.body), z: foe.body.z }) : -1;
    if (n < 0) return;
    this.duck = { from: { ...p.body }, until: this.c.m.ticks + G.ticks(wait + this.r(0.3, 1.2) * (0.5 + this.temper.patient)) };
    this.feet!.goTo(p.body, n);
  }
  /** How they move in a fight, which depends on who they are and how it is going. */
  private footwork(p: Player, foe: Player, d: number, sn: boolean, aiming: boolean): K.Control {
    const { c } = this, t = this.temper, s = this.skill, b = p.body, h = this.hand, dare = this.daring(p);
    if (this.hesitate > 0) { this.hesitate--; return K.IDLE; }
    // With a flag to see to, they shoot on the run.
    const f = this.feet;
    if (this.errand && f) {
      this.duck = null;
      if (f.idle && Math.hypot(this.errand.to.x - b.x, this.errand.to.z - b.z) > 1) f.goTo(b, c.node(this.errand.to));
      if (f.ways.length) return f.control(b, h.yaw);
    }
    // Reloading, the less daring get behind something.
    const reload = p.marker.reload > 0;
    if (reload && !this.reloading && !this.duck && this.chance(0.3 + 0.65 * (1 - dare))) this.hide(p, foe, p.marker.reload / 60);
    this.reloading = reload;
    if (this.duck && c.m.ticks > this.duck.until && !reload) { this.duck = null; this.feet?.stop(); }
    if (this.duck && this.feet?.ways.length) return this.feet.control(b, h.yaw);
    if (this.duck) return { ...K.IDLE, b: t.patient > 0.5 ? K.CROUCH : 0 };
    // A strafe of their own rhythm: the restless change it often, often back the other way; the patient crouch to shoot; and now and then a hop.
    if (--this.seg <= 0) {
      this.seg = G.ticks(this.r(0.25, 1.3) * (1.5 - t.restless));
      const dodge = clamp(s.dodge + 0.3 * this.mood.shaken, 0, 1);
      this.side = this.chance(dodge) ? (this.side && this.chance(0.3 + 0.5 * t.restless) ? -Math.sign(this.side) : this.chance(0.5) ? -1 : 1) * this.r(0.5, 1) : 0;
      this.low = !reload && this.chance((this.side ? 0.1 : 0.3) + 0.4 * t.patient * (d > 12 ? 1 : 0.4) - 0.3 * t.restless);
      this.hop = this.chance(0.12 * t.restless * (0.5 + t.bold));
      // Whether they stop to shoot this time: from afar the steady nearly always do, the restless seldom.
      this.plant = sn || d > CLOSE && this.chance(0.2 + 0.8 * t.steady * (1 - 0.6 * t.restless));
      // With the Sniper: still to shoot, maybe low, and only a step aside while it cycles.
      if (sn) { this.side = p.marker.cool > 0 && this.chance(dodge * 0.6) ? this.side || (this.chance(0.5) ? -1 : 1) : 0; this.low = this.chance(0.25 + 0.6 * t.patient); this.hop = false; }
    }
    // Planted to shoot, still; between shots they move.
    if (aiming && !(sn && d < 12)) return { ...K.IDLE, b: this.low || t.patient > 0.5 ? K.CROUCH : 0 };
    // To where they like to fight from, onto someone who is reloading, and back for a Sniper with anyone close.
    const like = sn ? 24 + 12 * t.range : 10 + 16 * t.range, push = !sn && dare > 0.55 && foe.marker.reload > 0, back = sn && d < 12;
    let side = this.side, fwd = push ? 0.8 : back ? -0.7 : d > like + 4 && !sn ? 0.6 : d < 3 + 4 * (1 - dare) ? -0.6 : 0;
    const sin = Math.sin(h.yaw), cos = Math.cos(h.yaw);
    // Never off an edge.
    if (!this.c.floor(b, cos * side - sin * fwd, -sin * side - cos * fwd)) { this.side = side = -side; fwd = 0; if (!this.c.floor(b, cos * side, -sin * side)) side = 0; }
    let buttons = this.low ? K.CROUCH : 0;
    if (this.hop && b.ground) { buttons |= K.JUMP; this.hop = false; }
    return { ...K.IDLE, b: buttons, side, fwd };
  }

  /** No foe in sight: after someone lost, towards something heard, or about the field, looking about as they go. */
  private wander(p: Player): K.Control {
    if (this.errand) { this.last(null); this.duck = null; }
    const { c } = this, t = this.temper, h = this.hand, b = p.body, f = this.feet, tr = this.trace;
    let buttons = 0, k: K.Control = K.IDLE;
    if (p.marker.ammo < Math.round((3 + 15 * t.tidy) * G.GUNS[p.marker.gun].hopper / G.HOPPER) && !p.marker.reload) buttons |= K.RELOAD;
    // A sentry that shot at them: whoever put it there is likely near it.
    if (this.nest && p.grenades && this.chance(0.3 + 0.7 * t.grenades)) this.toss(p, this.nest);
    this.nest = null;
    if (tr && f) {
      // Less and less sure, and then forgotten.
      tr.sure -= 1 / G.ticks(4 + 8 * t.patient);
      const age = Math.min(1.2, (c.m.ticks - tr.at) / 60), guess = { x: tr.x + tr.vx * age, y: tr.y, z: tr.z + tr.vz * age };
      if (tr.sure <= 0) this.last(null);
      else if (tr.hold > 0) {
        tr.hold--;
        this.aimAt(p, tr, 1);
        return { ...K.IDLE, b: buttons | (t.patient > 0.6 ? K.CROUCH : 0) };
      } else if (this.duck) {
        // Back out to where they ducked from, looking where the foe was.
        if (f.idle && c.m.ticks > this.duck.until && !p.marker.reload) { const back = this.duck.from; this.duck = null; f.goTo(b, c.node(back)); }
        k = f.ways.length ? f.control(b, h.yaw) : K.IDLE;
        this.aimAt(p, tr, 1);
        return { ...k, b: k.b | buttons };
      } else if (f.idle && !this.flee && !tr.chased && this.daring(p) > 0.3 && !c.m.onHill && p.marker.gun !== G.SNIPER) { tr.chased = true; f.goTo(b, c.node(guess)); }
      else if (f.idle && (this.flee || !tr.chased)) { this.flee = false; tr.chased = true; tr.hold = G.ticks(this.r(0.4, 1.2)); }
      else if (f.idle) this.last(null);
      if (this.trace && f.ways.length) {
        k = f.control(b, h.yaw);
        // Looking where they think the foe is, unless that would mean walking backwards into things, or they are running for it.
        const way = this.heading(p, f) ?? h.yaw;
        if (Math.abs(spin(toward(b, guess) - way)) < 1.6 && !this.flee) this.aimAt(p, guess, 0.8);
        else this.gaze(p, f, way);
        return { ...k, b: k.b | buttons };
      }
    }
    if (f) { k = this.roam(p, f); this.gaze(p, f, this.heading(p, f)); }
    else h.move(h.yaw, 0, 0, 0, 0.5);
    return { ...k, b: k.b | buttons };
  }
  private aimAt(p: Player, s: Spot, ease: number) {
    const b = p.body;
    this.hand.move(toward(b, s), Math.atan2(s.y - eyeOf(b), Math.max(0.5, Math.hypot(s.x - b.x, s.z - b.z))), 0, 0, ease);
  }
  /** Where their head points between fights: mostly along the way, with a look down side passages and behind now and then, round about when stopped, and at anything half seen. */
  private gaze(p: Player, f: Feet, way: number | null) {
    const { c } = this, t = this.temper, h = this.hand, b = p.body;
    if (this.peer) return this.aimAt(p, this.peer, 0.8);
    if (this.glance > 0) { this.glance--; return h.move(this.glanceYaw, this.lookPitch, 0, 0, 0.6); }
    if (--this.nextGlance <= 0) {
      this.nextGlance = G.ticks(this.r(2, 5) * (1.4 - 0.5 * t.restless - 0.4 * t.jumpy));
      this.glance = G.ticks(this.r(0.25, 0.6)); this.lookPitch = this.r(-0.12, 0.06);
      const base = way ?? h.yaw;
      if (this.rumour) this.glanceYaw = toward(b, this.rumour);
      else if (this.chance(0.1 + 0.2 * t.jumpy)) this.glanceYaw = base + Math.PI + this.r(-0.5, 0.5);
      else {
        // A side passage if there is one: somewhere to stand a few steps off that can be seen from here.
        const turn = this.r(1, 1.6) * (this.chance(0.5) ? 1 : -1), g = c.guide!.nav;
        this.glanceYaw = base + this.r(-0.6, 0.6);
        for (const a of [base + turn, base - turn]) {
          const x = b.x - Math.sin(a) * 5, z = b.z - Math.cos(a) * 5, n = nodeAt(g, x, b.y, z, 1);
          if (n >= 0 && Math.abs(g.y[n] - b.y) < 1 && sees(c.m.world, b.x, eyeOf(b), b.z, g.x[n], g.y[n] + 1.2, g.z[n])) { this.glanceYaw = a; break; }
        }
      }
      return;
    }
    if (way !== null && !this.shake) return h.move(way, this.lookPitch * 0.5, 0, 0, 0.8);
    // Stopped: a look one way, then another, or holding a spot, about the way they are watching, and down from up high.
    const face = this.waiting ? this.plan?.face ?? null : null;
    if (--this.scan <= 0) {
      this.scan = G.ticks(this.r(0.6, 1.6) * (face === null ? 1 : 1 + t.patient));
      this.glanceYaw = face === null ? h.yaw + this.r(-1.4, 1.4) : face + this.r(-0.6, 0.6) * (1.3 - t.patient);
      this.lookPitch = face !== null && b.y - lieAt(c.m.world, b.x, b.z) > 1.3 ? this.r(-0.3, -0.05) : this.r(-0.12, 0.06); this.glance = this.scan;
    }
    h.move(h.yaw, this.lookPitch, 0, 0, 0.5);
  }
  /** About the field, towards what was heard, or to the hill. */
  private roam(p: Player, f: Feet): K.Control {
    const { c } = this, b = p.body;
    if (this.shake > 0) { this.shake--; this.still = 0; return { ...K.IDLE, b: this.shake % 40 > 30 ? K.JUMP : 0, side: this.side, fwd: 1 }; }
    if (f.lost) { f.lost = false; this.push(f); }
    if (f.idle) {
      if (this.loiter > 0) { this.loiter--; return this.stand(p); }
      f.goTo(b, this.next(p));
      this.rumour = null;
    }
    // Not getting anywhere for a while means somewhere else, and at worst a push in any direction.
    if (f.ways.length && ++this.still > G.ticks(2.5)) {
      const went = Math.hypot(b.x - this.was.x, b.y - this.was.y, b.z - this.was.z);
      this.was = { ...b }; this.still = 0;
      if (went < 0.8) this.push(f);
    }
    return f.ways.length ? f.control(b, this.hand.yaw) : K.IDLE;
  }
  /** Standing on purpose. At a spot to hold: which way to watch, and perhaps a sentry to put down facing it. */
  private stand(p: Player): K.Control {
    const pl = this.plan, t = this.temper, sn = p.marker.gun === G.SNIPER;
    if (!pl || pl.spot < 0 || pl.legs.length) return K.IDLE;
    if (pl.face === null) pl.face = pl.kind === 'watch' ? toward(p.body, this.c.m.world.zone) : outlook(this.c.m.world, p.body.x, eyeOf(p.body), p.body.z, toward(p.body, pl.to), sn ? 45 : 30);
    if (p.sentries && !pl.placed && !this.act) {
      // Where it would go shows before it is put down, so they turn a little either way to find room, keeping what it watches in its arc. No room at all, and on the hill modes they look for another spot.
      pl.placed = true;
      const yaw = [0, 0.2, -0.2, 0.33, -0.33].map(o => pl.face! + o).find(y => this.c.room(p, y));
      if (yaw === undefined) { if (this.c.m.onHill) this.loiter = 0; }
      else if (this.c.m.onHill || this.chance(0.35 + 0.65 * t.sentries)) this.act = { item: G.SENTRY, yaw, pitch: -0.15, t: G.ticks(this.r(0.3, 0.6)), wait: 0, done: 0 };
    }
    return { ...K.IDLE, b: t.patient > 0.55 || sn && t.patient > 0.3 ? K.CROUCH : 0 };
  }
  /** Where to go when nothing more pressing calls: towards what was heard, or the next step of the plan, or a new plan. */
  private next(p: Player): number {
    const { c } = this, m = c.m;
    if (this.errand) { this.loiter = this.errand.what === 'wait' || this.errand.what === 'copter' ? G.ticks(1) : 0; return c.node(this.errand.to); }
    if (this.rumour) return c.node(this.rumour);
    let pl = this.plan;
    // A sentry just earned is worth a rethink, but not every moment when there is nowhere it is allowed.
    if (pl && p.sentries && pl.spot < 0 && m.ticks > this.mull && (m.onHill || this.chance(this.temper.sentries))) { pl = null; this.mull = m.ticks + G.ticks(10); }
    for (let i = 0; i < 2; i++) {
      if (pl?.legs.length) { const n = pl.legs.shift()!; if (!pl.legs.length) this.loiter = pl.stay; return n; }
      if (pl && m.ticks < pl.end) {
        if (pl.kind === 'hill') { this.loiter = G.ticks(this.r(1, 3)); return c.hill(); }
        if (pl.kind === 'raid') return c.node(m.flags!.list[1 - p.team]);
        const n = pl.kind === 'mate' ? this.follow(p, pl) : -1;
        if (n >= 0) return n;
      }
      pl = this.plan = this.think(p);
    }
    return c.somewhere(p.body);
  }
  /** A new plan, by who they are and how things are going: what they like, what got them splatted, and what their teammates are already doing. */
  private think(p: Player): Plan {
    const { c } = this, m = c.m, t = this.temper, b = p.body, sn = p.marker.gun === G.SNIPER, d = this.deaths, n = d.length;
    const mates = c.mates(p), taken: Partial<Record<Kind, number>> = {}, held: Spot[] = [];
    for (const o of mates) {
      const q = isRobot(o.id) ? c.robot(o).plan : null;
      if (q) { taken[q.kind] = (taken[q.kind] ?? 0) + 1; if (q.spot >= 0) held.push(c.at(q.spot)); }
    }
    const burnt = n >= 2 && Math.hypot(d[n - 1].x - d[n - 2].x, d[n - 1].z - d[n - 2].z) < 10 ? d[n - 1].kind : null;
    let kind = choose(weigh(t, this.mood, { teams: m.teams, hill: m.onHill, flags: !!m.flags, sniper: sn, sentry: p.sentries > 0, dare: this.daring(p), mate: mates.length > 0, burnt, taken }), c.rnd);
    // A sentry on the hill modes is for covering the hill.
    if (p.sentries && m.onHill && m.ticks >= this.mull - G.ticks(10)) kind = 'watch';
    const to = this.front(p), pl: Plan = { kind, legs: [], spot: -1, stay: G.ticks(this.r(0.3, 1.5)), face: null, end: 0, mate: 0, to, placed: false };
    const hold = () => G.ticks(Math.min(HOLD, this.r(3, 9) * (0.5 + t.patient) * (sn ? 1.4 : 1)));
    if (kind === 'push') pl.legs = [c.node(to)];
    else if (kind === 'flank') { const via = flank(c.guide!, b, to, this.chance(0.5) ? 1 : -1, c.rnd); pl.legs = via >= 0 ? [via, c.node(to)] : [c.node(to)]; }
    else if (kind === 'hold') { pl.spot = perch(c.guide!, b, to, t, sn, [...d, ...held], c.rnd); pl.legs = [pl.spot]; pl.stay = hold(); }
    else if (kind === 'watch') { pl.spot = overlook(c.guide!, p.sentries > 0 ? (x, z) => !c.crowded(p, x, z) : null, c.rnd); if (pl.spot >= 0) { pl.legs = [pl.spot]; pl.stay = hold(); } else { pl.kind = 'hill'; pl.end = m.ticks + G.ticks(this.r(20, 45)); } }
    else if (kind === 'raid') {
      // The long way round as often as straight there.
      const at = m.flags!.list[1 - p.team], via = this.chance(0.5) ? flank(c.guide!, b, at, this.chance(0.5) ? 1 : -1, c.rnd) : -1;
      pl.end = m.ticks + G.ticks(this.r(20, 45)); pl.legs = via >= 0 ? [via, c.node(at)] : [c.node(at)]; pl.stay = 0;
    } else if (kind === 'guard') {
      const s = m.flags!.stands[p.team], a = this.r(0, 6.283), d = this.r(3, 9);
      pl.spot = c.node({ x: s.x + Math.cos(a) * d, y: s.y, z: s.z + Math.sin(a) * d }); pl.legs = [pl.spot]; pl.stay = hold(); pl.to = camp(m.world, 1 - p.team);
    } else if (kind === 'hill') pl.end = m.ticks + G.ticks(this.r(20, 45));
    else if (kind === 'mate') {
      // The nearest, and a person rather than a robot.
      let near = Infinity;
      for (const o of mates) { const dd = Math.hypot(o.body.x - b.x, o.body.z - b.z) * (isRobot(o.id) ? 1 : 0.6); if (dd < near) { near = dd; pl.mate = o.id; } }
      pl.end = m.ticks + G.ticks(this.r(10, 25));
    } else { pl.legs = [c.somewhere(b)]; pl.stay = this.chance(0.3 + 0.3 * t.patient) ? G.ticks(this.r(0.3, 1.2)) : 0; }
    return pl;
  }
  /** Looks to the flags: home with theirs, after one that has just been dropped, or after whoever has their own. Everyone is shown where the flags are. */
  private duty(p: Player) {
    const { c } = this, fl = c.m.flags!, b = p.body, own = fl.list[p.team], theirs = fl.list[1 - p.team];
    const far = (s: Spot) => Math.hypot(s.x - b.x, s.z - b.z), near = (s: Spot) => !c.mates(p).some(o => Math.hypot(o.body.x - s.x, o.body.z - s.z) < far(s));
    const go = (what: string, { x, y, z }: Spot) => ({ what, to: { x, y, z } });
    if (theirs.by === p.id) this.errand = own.state === 'dropped' ? go('fetch', own) : own.state === 'home' ? go('home', fl.stands[p.team]) : go('wait', fl.stands[p.team]);
    else if (own.state === 'dropped' && (far(own) < 15 || near(own))) this.errand = go('fetch', own);
    else if (own.state === 'carried' && (far(own) < 25 || near(own))) this.errand = go('chase', own);
    else if (theirs.state === 'dropped' && (far(theirs) < 15 || near(theirs))) this.errand = go('grab', theirs);
    else if (theirs.state === 'home' && this.plan?.kind === 'raid' && far(theirs) < 12) this.errand = go('grab', theirs);
  }
  /** Some of them make for the helicopter when there is one to be had, or run to where it came down, and fight for it. They don't fly it, but nobody else gets it for nothing. */
  private contest(p: Player) {
    const { c } = this, m = c.m, q = m.copter, b = p.body;
    if (!q || !c.guide || !q.free && !(q.state === 'coming' && q.left < G.ticks(10)) || p.body.fly) return;
    // Its coming and its landing are the one occasion.
    const n = q.state === 'coming' ? q.round + 1 : q.round, k = this.keen;
    if (k.n !== n) {
      const on = c.mates(p).filter(o => isRobot(o.id) && c.robot(o).after(n)).length, d = Math.hypot(q.body.x - b.x, q.body.z - b.z);
      this.keen = { n, until: 0, to: null };
      if (on < 2 && d < 60 && this.chance(0.35 + 0.5 * this.temper.bold)) {
        const a = this.r(0, 6.283), r = this.r(3, 6), x = q.body.x + Math.cos(a) * r, z = q.body.z + Math.sin(a) * r, i = nodeAt(c.guide.nav, x, q.body.y, z);
        // Up on something they can't get to, it is left alone.
        if (i >= 0 && c.guide.good[i] && Math.abs(c.guide.nav.y[i] - q.body.y) < 3) this.keen = { n, until: m.ticks + G.ticks(this.r(18, 30)), to: c.at(i) };
      }
    }
    const { to, until } = this.keen;
    if (to && m.ticks < until) this.errand = { what: 'copter', to };
  }
  /** Whether they are making for the helicopter this time. */
  after(n: number) { return this.keen.n === n && !!this.keen.to && this.c.m.ticks < this.keen.until; }
  private off(was: { what: string; to: Spot } | null) {
    const e = this.errand;
    // Off at once on something new, and again when whoever they are after has got away from where they were headed.
    if (e && (!was || was.what !== e.what || Math.hypot(was.to.x - e.to.x, was.to.z - e.to.z) > 6)) { this.feet?.stop(); this.loiter = 0; this.rumour = null; }
    else if (e && was && !this.feet?.idle) e.to = was.to;
  }
  /** Where the other side is likely to be: where they were seen or heard lately, else their side of the field, or the hill. */
  private front(p: Player): Spot {
    const { c } = this, m = c.m, fresh = this.intel.filter(s => m.ticks - s.at < G.ticks(25));
    if (fresh.length && this.chance(0.8)) return fresh[fresh.length - 1 - Math.floor(c.rnd() ** 2 * fresh.length)];
    if (m.onHill) return m.world.zone;
    if (m.flags) return m.flags.list[1 - p.team];
    if (m.teams) { const s = camp(m.world, 1 - p.team), f = this.r(0.35, 0.75); return { x: s.x * f + this.r(-6, 6), y: 0, z: s.z * f + this.r(-6, 6) }; }
    return c.at(c.somewhere(p.body));
  }
  /** A few steps behind a teammate and to one side, watching the way they aren't. */
  private follow(p: Player, pl: Plan): number {
    const { c } = this, o = c.m.find(pl.mate);
    if (!o?.alive) return -1;
    const q = o.body, a = o.yaw, s = this.id % 2 ? 2 : -2, n = c.guide!.nav, i = nodeAt(n, q.x + Math.sin(a) * 3 + Math.cos(a) * s, q.y, q.z + Math.cos(a) * 3 - Math.sin(a) * s, 2);
    pl.face = a - Math.sign(s) * 0.9;
    this.loiter = G.ticks(this.r(0.3, 1.2));
    return i >= 0 && c.guide!.good[i] ? i : c.node(q);
  }
  private push(f: Feet) { f.stop(); this.rumour = null; this.loiter = 0; this.shake = 30; this.side = this.r(-1, 1); this.glanceYaw = this.hand.yaw + this.r(-Math.PI, Math.PI); }
  /** Along the way ahead, or null when not going anywhere. */
  private heading(p: Player, f: Feet): number | null {
    const b = p.body;
    for (const w of f.ways.slice(0, 6)) if (Math.hypot(w.x - b.x, w.z - b.z) > 1.2) return toward(b, w);
    return f.ways.length || this.shake ? this.hand.yaw : null;
  }
}

/** Every robot in a match, and what they share. */
export class Crew {
  readonly m: PaintballMatch;
  readonly rnd: () => number;
  /** The match's skill, before each robot's temper. */
  readonly skill: Skill;
  guide: Guide | null = null;
  private robots = new Map<number, Robot>();
  private search: { it: Generator<void, Way[] | null>; r: Robot; node: number; life: number } | null = null;
  private space: Scratch | null = null;
  private turn = 0;
  constructor(m: PaintballMatch, rnd: () => number) { this.m = m; this.rnd = rnd; this.skill = SKILLS[m.settings.skill] ?? SKILLS[1]; }
  /** The robot playing in a seat, made the first time it is asked for. */
  robot(p: Player) { let r = this.robots.get(p.id); if (!r) this.robots.set(p.id, r = new Robot(this, p.id)); return r; }
  steps(p: Player): Step[] { const r = this.robot(p), k = r.tick(p); return [{ seq: ++r.seq, k }]; }
  hear(o: Player) {
    for (const p of this.m.players) if (isRobot(p.id) && p !== o && p.alive && !(this.m.teams && p.team === o.team) && Math.hypot(p.body.x - o.body.x, p.body.y - o.body.y, p.body.z - o.body.z) < EARSHOT) this.robot(p).hear(p, o.body);
  }
  /** Paint from the other side landing within a couple of metres, or stopped by a shield or a base, fired from `from`. */
  paint(at: [number, number, number], by: Player | undefined, from: Spot & { sentry?: boolean }) {
    if (!by) return;
    for (const p of this.m.players) if (isRobot(p.id) && p.alive && p !== by && !(this.m.teams && by.team === p.team) && Math.hypot(p.body.x - at[0], p.body.y + 1 - at[1], p.body.z - at[2]) < NEAR) this.robot(p).hit(p, by, from);
  }
  /** Whether a sentry put down now facing `yaw` would be allowed: room and floor, and not too near another of their side's or a base they are kept out of. */
  room(p: Player, yaw: number) { const s = placeFor(this.m.world, p.body, yaw); return !!s && !this.crowded(p, s.x, s.z); }
  crowded(p: Player, x: number, z: number) { return !!crowded(this.m.world, p.team, x, z, this.m.sentries.filter(o => o.by === p.id || this.m.teams && this.m.find(o.by)?.team === p.team)); }
  /** Teammates still in. */
  mates(p: Player) { return this.m.teams ? this.m.players.filter(o => o !== p && o.alive && o.team === p.team) : []; }
  at(i: number): Spot { const n = this.guide!.nav; return { x: n.x[i], y: n.y[i], z: n.z[i] }; }
  /** A place on the hill. */
  hill(): number {
    const g = this.guide!, z = this.m.world.zone, i = nodeAt(g.nav, z.x + (this.rnd() - 0.5) * (z.w - 1), z.y, z.z + (this.rnd() - 0.5) * (z.d - 1));
    return i >= 0 && g.good[i] ? i : this.node(z);
  }
  node(s: Spot): number {
    const n = this.guide!.nav, w = n.world, x = clamp(s.x, 1 - w.w / 2, w.w / 2 - 1), z = clamp(s.z, 1 - w.d / 2, w.d / 2 - 1);
    let i = nodeAt(n, x, s.y, z);
    // Somewhere only roughly known is on the ground, however high that is.
    if (i < 0) i = nodeAt(n, x, lieAt(w, x, z), z);
    // Up in the air, it is whatever is below.
    if (i < 0) { const floor = cast(w, x, s.y, z, 0, -1, 0, 40); if (floor) i = nodeAt(n, x, floor.y, z); }
    return i >= 0 && this.guide!.good[i] ? i : this.any();
  }
  private any() { const g = this.guide!, u = this.rnd(), l = u < 0.22 && g.under.length ? g.under : u < 0.5 && g.up.length ? g.up : g.ground; return l[Math.floor(this.rnd() * l.length)]; }
  /** Somewhere to wander to, not too near, or a place on the hill. */
  somewhere(b: Body): number {
    const g = this.guide!, n = g.nav, z = this.m.world.zone;
    if (this.m.onHill && this.rnd() < 0.8) { const i = nodeAt(n, z.x + (this.rnd() - 0.5) * (z.w - 1), z.y, z.z + (this.rnd() - 0.5) * (z.d - 1)); if (i >= 0 && g.good[i]) return i; }
    let best = this.any();
    for (let i = 0; i < 6 && Math.hypot(n.x[best] - b.x, n.z[best] - b.z) < 12; i++) best = this.any();
    return best;
  }
  /** Somewhere close that can't be seen from an eye at `from`, or -1. */
  cover(p: Player, from: Spot): number {
    const g = this.guide!, b = p.body;
    for (let i = 0; i < 8; i++) {
      const a = this.rnd() * 6.283, d = 2 + this.rnd() * 5, n = nodeAt(g.nav, b.x + Math.cos(a) * d, b.y, b.z + Math.sin(a) * d, 0.8);
      if (n >= 0 && g.good[n] && Math.abs(g.nav.y[n] - b.y) < 1.5 && !sees(this.m.world, from.x, from.y, from.z, g.nav.x[n], g.nav.y[n] + 1, g.nav.z[n])) return n;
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
    let left = isLarge(m.world) ? 60 : 12;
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
