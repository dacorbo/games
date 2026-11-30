import * as G from './rules.ts';
import { guardBot } from './bot.ts';
import type { Museum, Vec } from './map.ts';
import { maps } from './maps/index.ts';
import * as M from '../../shared/music.ts';
import { TICK } from '../../shared/protocol.ts';
import type { Match, MatchContext, ServerGame } from '../../shared/server/match.ts';

type Held = { a: boolean; b: boolean; c: boolean };
type Control = { queue: G.Input[]; ack: number; credit: number; held: Held };
type Thief = Vec & Control & {
  id: number; color: number; jailed: boolean; plinth: number; pose: number; poseCool: number; carry: number; decoys: number;
  from: Vec; work: number; goal: 'steal' | 'rescue' | null; workOn: number; safe: number; rattled: number;
  stole: number; caught: number; freed: number; nerves: number;
};
type Guard = G.Light & Control & { id: number; color: number; cool: number; lightsLeft: number; lightsIn: number; away: number; caught: number; fooled: number };
/** Who hears about an event: a player must be on the list to be told. */
type Heard = { event: G.GameEvent; by: 'all' | 'thieves' };

const round = (n: number) => Math.round(n * 1000) / 1000;
const control = (): Control => ({ queue: [], ack: 0, credit: 0, held: { a: false, b: false, c: false } });
const letGo = (c: Control) => { c.queue = []; c.held = { a: false, b: false, c: false }; };

/** What a room remembers from night to night, so guarding rotates and there are scores to settle. */
type Ledger = { nights: number; shifts: Map<number, number>; map: number; guard: number; thieves: number; streak: number; last: 'guard' | 'thieves' | null };
const ledgers = new WeakMap<object, Ledger>();
/** Whoever has gone longest without guarding, so nobody guards twice before everyone has once. */
function nextGuard(ids: number[], l: Ledger) {
  for (const id of ids) if (!l.shifts.has(id)) l.shifts.set(id, 0);
  return [...ids].sort((a, b) => l.shifts.get(a)! - l.shifts.get(b)! || a - b)[0] ?? 0;
}

export class NightMatch implements Match {
  readonly museum: Museum;
  readonly mapIndex: number;
  readonly lootOffset: number;
  readonly target: number;
  settings: G.Settings;
  guard: Guard;
  thieves: Thief[] = [];
  /** By plinth: the real statue's pose, or -1. Decoys are kept separately. */
  statues: number[];
  decoys = new Map<number, number>();
  cases: boolean[]; // still has its exhibit
  jams: number[]; // by exit, seconds until it opens again
  phase: G.Phase = 'intro';
  left = G.INTRO; time = 0; delivered = 0; ledgered = 0;
  winner: 'guard' | 'thieves' | null = null;
  result: string | null = null;
  bails: number;
  private alarm = -1; private alarmLeft = 0;
  private later: { at: number; run: () => void }[] = [];
  private events: Heard[] = [];
  private outbox: Heard[] = [];
  private bot = guardBot();
  private botOn = false;
  private hurried = false;
  private report: G.Report | null = null;
  private ledger: Ledger;
  private ctx: MatchContext;

  constructor(ctx: MatchContext) {
    this.ctx = ctx;
    this.settings = ctx.settings as G.Settings;
    if (!ledgers.has(ctx.music)) ledgers.set(ctx.music, { nights: 0, shifts: new Map(), map: -1, guard: 0, thieves: 0, streak: 0, last: null });
    this.ledger = ledgers.get(ctx.music)!;
    this.ledger.nights++;
    // A surprise is never the museum they were just in.
    const choices = maps.map((_, i) => i).filter(i => i !== this.ledger.map);
    this.mapIndex = this.settings.map >= 0 ? this.settings.map : choices[Math.floor(Math.random() * choices.length)];
    this.ledger.map = this.mapIndex;
    this.museum = maps[this.mapIndex];
    this.lootOffset = Math.floor(Math.random() * G.LOOT.length);
    this.cases = this.museum.cases.map(() => true);
    this.jams = this.museum.exits.map(() => 0);

    const active = ctx.players().filter(p => p.connected), ids = active.map(p => p.id);
    const guardId = active.length < 2 ? 0 : this.settings.guard ? ids[Math.floor(Math.random() * ids.length)] : nextGuard(ids, this.ledger);
    if (guardId) this.ledger.shifts.set(guardId, this.ledger.nights);
    this.guard = { ...this.museum.post, ...control(), id: guardId, color: active.find(p => p.id === guardId)?.color ?? 6, aim: Math.PI / 2, stun: 0, lit: -1, cool: 0, lightsLeft: 0, lightsIn: 0, away: 0, caught: 0, fooled: 0 };
    this.botOn = !guardId;

    const exits = shuffle(this.museum.exits);
    this.thieves = active.filter(p => p.id !== guardId).map((p, i) => ({
      ...exits[i % exits.length], ...control(), id: p.id, color: p.color, jailed: false, plinth: -1, pose: 0, poseCool: 0, carry: -1, decoys: this.settings.decoys,
      from: { x: 0, y: 0 }, work: 0, goal: null, workOn: -1, safe: 0, rattled: 0, stole: 0, caught: 0, freed: 0, nerves: 0,
    }));
    this.target = G.haulFor(this.thieves.length, this.cases.length, this.settings.haul);
    this.bails = this.thieves.length === 1 && this.settings.rescue ? 1 : 0; // a lone thief has nobody to be rescued by
    // Some plinths in every museum are empty, so there is always somewhere to pose.
    this.statues = this.museum.plinths.map(() => -1);
    for (const i of shuffle(this.statues.map((_, i) => i)).slice(0, Math.round(this.statues.length * G.FILLED))) this.statues[i] = randomPose();
    ctx.music.cue('stroll');
  }

  private thief(id: number) { return this.thieves.find(t => t.id === id); }
  private connected(id: number) { return !!this.ctx.players().find(p => p.id === id)?.connected; }
  /** What stands on a plinth: real statue, decoy, or thief all answer the same way. -1 is empty. */
  poseOn(plinth: number): number {
    if (this.statues[plinth] >= 0) return this.statues[plinth];
    return this.decoys.get(plinth) ?? this.thieves.find(t => t.plinth === plinth)?.pose ?? -1;
  }
  private tell(event: G.GameEvent, by: Heard['by'] = 'all') { this.events.push({ event, by }); }
  private sees(p: Vec) { return G.inLight(this.museum, this.guard, p, this.settings.beam); }

  join(id: number) {
    const c = id === this.guard.id ? this.guard : this.thief(id);
    if (c) { letGo(c); c.ack = 0; } // latecomers just watch
  }
  leave(id: number) { const c = id === this.guard.id ? this.guard : this.thief(id); if (c) { letGo(c); if ('work' in c) this.stopWork(c); } }
  remove(id: number) {
    if (id === this.guard.id) { this.guard.id = 0; return; }
    const t = this.thief(id);
    if (!t) return;
    this.putBack(t);
    this.thieves = this.thieves.filter(q => q !== t);
  }

  input(id: number, data: unknown) {
    const c = id === this.guard.id ? this.guard : this.thief(id), i = data as Partial<G.Input> | null;
    if (!c || this.phase !== 'play' || !i || typeof i !== 'object' || !Number.isSafeInteger(i.seq) || i.seq! <= (c.queue.at(-1)?.seq ?? c.ack)) return;
    const axis = (v: unknown) => (v === 1 || v === -1 ? v : 0);
    c.queue.push({ seq: i.seq!, dx: axis(i.dx), dy: axis(i.dy), a: i.a === true, b: i.b === true, c: i.c === true, aim: Number.isFinite(i.aim) ? Math.atan2(Math.sin(i.aim!), Math.cos(i.aim!)) : null });
    if (c.queue.length > 12) c.queue.shift();
  }

  tick() {
    this.time += TICK;
    this.left = Math.max(0, this.left - TICK);
    if (this.phase === 'intro' && this.left === 0) { this.phase = 'play'; this.left = this.settings.time; }
    else if (this.phase === 'play') this.play();
    else if (this.phase === 'over' && this.left === 0) this.result = this.headline();
  }

  private play() {
    const g = this.guard;
    g.stun = Math.max(0, g.stun - TICK); g.cool = Math.max(0, g.cool - TICK); g.lightsIn = Math.max(0, g.lightsIn - TICK);
    if ((g.lightsLeft = Math.max(0, g.lightsLeft - TICK)) === 0) g.lit = -1;
    if ((this.alarmLeft = Math.max(0, this.alarmLeft - TICK)) === 0) this.alarm = -1;
    // Someone has to mind the museum when its guard wanders off.
    g.away = this.connected(g.id) ? 0 : g.away + TICK;
    const bot = !g.id || g.away > G.BOT_AFTER;
    if (bot !== this.botOn) { this.botOn = bot; this.bot = guardBot(); letGo(g); this.tell({ e: 'manager', on: bot }); }

    if (bot) this.moveGuard({ ...G.NO_INPUT, ...this.bot(this.museum, this.settings, this.view0(), this.guardSight(), this.time) });
    else this.drain(g, i => this.moveGuard(i));
    for (const t of this.thieves) {
      t.poseCool = Math.max(0, t.poseCool - TICK); t.safe = Math.max(0, t.safe - TICK); t.rattled = Math.max(0, t.rattled - TICK);
      this.drain(t, i => this.moveThief(t, i));
      if (t.plinth >= 0 && this.sees(t)) t.nerves += TICK;
    }
    this.jams = this.jams.map(s => Math.max(0, s - TICK));
    const due = this.later.filter(l => l.at <= this.time);
    this.later = this.later.filter(l => l.at > this.time);
    for (const l of due) l.run();

    if (!this.hurried && this.left <= G.HURRY) {
      this.hurried = true;
      const c = this.ctx.music.playing();
      const at = c ? M.nextBar(c, this.ctx.music.now()) : undefined;
      this.ctx.music.cue('hurry', at?.start);
    }
    if (this.delivered >= this.target) this.end('thieves');
    else if (!this.thieves.length || this.thieves.every(t => t.jailed)) this.end('guard');
    else if (this.left === 0) this.end('guard');
  }

  /** Earned credit absorbs network jitter without letting anyone move faster than real time. */
  private drain(c: Control, apply: (i: G.Input) => void) {
    c.credit = Math.min(12, c.credit + 1);
    for (let n = 0; n < 2 && c.queue.length && c.credit >= 1; n++) {
      if (n && c.queue.length < 2) break;
      c.credit--;
      const i = c.queue.shift()!;
      c.ack = i.seq;
      apply(i);
      c.held = { a: i.a, b: i.b, c: i.c };
    }
  }

  private moveGuard(i: G.Input) {
    const g = this.guard;
    const pressed = { a: i.a && !g.held.a, b: i.b && !g.held.b };
    if (this.botOn) g.held = { a: i.a, b: i.b, c: false };
    if (g.stun > 0) return;
    if (i.aim !== null) g.aim = i.aim; else if (i.dx || i.dy) g.aim = Math.atan2(i.dy, i.dx);
    this.museum.walk(g, i.dx, i.dy, G.GUARD_SPEED * TICK);
    if (pressed.b && this.settings.lights && g.lightsIn === 0) {
      const gallery = this.museum.galleryAt(g);
      if (gallery >= 0) { g.lit = gallery; g.lightsLeft = G.LIGHTS; g.lightsIn = G.LIGHTS_COOL; this.tell({ e: 'lights', gallery }); }
    }
    if (pressed.a && g.cool === 0) this.grab();
  }

  private grab() {
    const g = this.guard, m = this.museum;
    g.cool = G.GRAB_COOL;
    const inReach = (p: Vec, reach: number) => {
      const d = Math.hypot(p.x - g.x, p.y - g.y);
      return d <= reach && (d < 0.3 || Math.abs(G.turn(g.aim, Math.atan2(p.y - g.y, p.x - g.x))) <= G.GRAB_ANGLE) && m.clear(g, p);
    };
    const nearest = <T extends { p: Vec }>(all: T[]) => all.sort((a, b) => Math.hypot(a.p.x - g.x, a.p.y - g.y) - Math.hypot(b.p.x - g.x, b.p.y - g.y))[0];
    // Someone running past is always who they meant, not the statue behind.
    const runner = nearest(this.thieves.filter(t => !t.jailed && t.plinth < 0 && !t.safe && inReach(t, G.GRAB_THIEF)).map(t => ({ p: t, t })));
    this.tell({ e: 'grab', x: round(g.x + Math.cos(g.aim) * 0.8), y: round(g.y + Math.sin(g.aim) * 0.8) });
    if (runner) return this.capture(runner.t, false);
    const art = nearest(m.plinths.map((p, plinth) => ({ p, plinth })).filter(q => this.poseOn(q.plinth) >= 0 && inReach(q.p, G.GRAB_STATUE)));
    if (!art) return;
    const poser = this.thieves.find(t => t.plinth === art.plinth);
    if (poser) return this.capture(poser, true);
    const decoy = this.decoys.delete(art.plinth);
    g.stun = G.STUN; g.fooled++;
    this.tell({ e: 'fooled', plinth: art.plinth, decoy });
  }

  private capture(t: Thief, posed: boolean) {
    this.putBack(t);
    this.stopWork(t);
    t.jailed = true; t.plinth = -1; t.caught++; this.guard.caught++;
    Object.assign(t, this.museum.cell);
    this.tell({ e: 'caught', id: t.id, posed });
    if (this.bails && this.thieves.every(q => q.jailed)) { this.bails--; this.release([t]); this.tell({ e: 'bail', id: t.id }); }
  }
  private release(jailed: Thief[]) {
    // Out through the gate, unless it's a lone thief's free pass: those get the exit farthest from the guard.
    const far = [...this.museum.exits].sort((a, b) => Math.hypot(b.x - this.guard.x, b.y - this.guard.y) - Math.hypot(a.x - this.guard.x, a.y - this.guard.y))[0];
    const at = this.thieves.length === 1 ? far : this.museum.door;
    for (const t of jailed) Object.assign(t, at, { jailed: false, safe: G.SAFE, poseCool: 0 });
  }
  private putBack(t: Thief) { if (t.carry >= 0) this.cases[t.carry] = true; t.carry = -1; }
  private stopWork(t: Thief) { t.work = 0; t.goal = null; t.workOn = -1; }

  private moveThief(t: Thief, i: G.Input) {
    const pressed = { a: i.a && !t.held.a, b: i.b && !t.held.b, c: i.c && !t.held.c };
    if (t.jailed) {
      if (pressed.a && t.rattled === 0) { t.rattled = G.RATTLE; this.tell({ e: 'rattle', id: t.id }); }
      return;
    }
    if (t.plinth >= 0) {
      if ((pressed.b || pressed.c) && t.poseCool === 0) this.hop(t, i, pressed.c);
      return;
    }
    if (pressed.b && t.poseCool === 0) {
      const spot = this.emptyPlinth(t);
      if (spot >= 0) {
        this.stopWork(t);
        t.from = { x: t.x, y: t.y };
        Object.assign(t, this.museum.plinths[spot], { plinth: spot, pose: randomPose(), poseCool: G.POSE_COOL });
        return this.tell({ e: 'pose', plinth: spot }, 'thieves');
      }
    }
    this.museum.walk(t, i.dx, i.dy, (t.carry >= 0 ? G.carrySpeed(this.thieves.length) : G.THIEF_SPEED) * TICK);
    this.work(t, i);
    const exit = this.museum.exits.findIndex((e, n) => this.jams[n] === 0 && Math.hypot(e.x - t.x, e.y - t.y) <= G.EXIT_REACH);
    if (t.carry >= 0 && exit >= 0) {
      this.jams[exit] = G.JAM;
      const loot = t.carry;
      t.carry = -1; t.stole++; this.delivered++;
      this.tell({ e: 'delivered', id: t.id, loot }, 'thieves');
      const total = this.delivered;
      this.later.push({ at: this.time + G.LEDGER_DELAY, run: () => { this.ledgered = total; this.tell({ e: 'ledger', total }); } });
    }
  }
  private emptyPlinth(p: Vec) {
    return this.museum.plinths.map((q, i) => ({ i, d: Math.hypot(q.x - p.x, q.y - p.y), q }))
      .filter(o => o.d <= G.POSE_REACH && this.poseOn(o.i) < 0 && this.museum.clear(p, o.q)).sort((a, b) => a.d - b.d)[0]?.i ?? -1;
  }
  /** Down the side they are pushing toward, or back the way they came. */
  private hop(t: Thief, i: G.Input, decoy: boolean) {
    const at = this.museum.plinths[t.plinth], plinth = t.plinth, leave = decoy && t.decoys > 0;
    const sides = ([[i.dx, 0], [0, i.dy]] as const).filter(([x, y]) => (x || y) && !this.museum.solid(Math.floor(at.x) + x, Math.floor(at.y) + y));
    const to = sides[0] ? { x: at.x + sides[0][0] * 0.82, y: at.y + sides[0][1] * 0.82 } : t.from;
    if (leave) { t.decoys--; this.decoys.set(plinth, t.pose); }
    Object.assign(t, to, { plinth: -1, poseCool: G.POSE_COOL });
    this.tell({ e: 'hop', plinth, decoy: leave }, 'thieves');
  }

  /** Stealing and rescuing both mean standing still and holding on. */
  private work(t: Thief, i: G.Input) {
    const job = !i.a || i.dx || i.dy ? null : this.job(t);
    if (!job) return this.stopWork(t);
    if (t.goal !== job.goal || t.workOn !== job.on) { this.stopWork(t); t.goal = job.goal; t.workOn = job.on; }
    t.work += TICK;
    if (job.goal === 'steal' && t.work >= G.STEAL_TIME) {
      this.cases[job.on] = false; t.carry = job.on;
      this.stopWork(t);
      this.tell({ e: 'stole', id: t.id, loot: job.on }, 'thieves');
      const gallery = this.museum.galleryAt(this.museum.cases[job.on]);
      this.later.push({ at: this.time + G.alarmDelay(this.thieves.length), run: () => { this.alarm = gallery; this.alarmLeft = G.ALARM; this.tell({ e: 'alarm', gallery }); } });
    } else if (job.goal === 'rescue' && t.work >= G.RESCUE_TIME) {
      const jailed = this.thieves.filter(q => q.jailed);
      this.stopWork(t); t.freed += jailed.length; t.safe = G.SAFE;
      this.release(jailed);
      this.tell({ e: 'freed', by: t.id, ids: jailed.map(q => q.id) });
    }
  }
  private job(t: Thief): { goal: 'steal' | 'rescue'; on: number } | null {
    const m = this.museum;
    if (this.settings.rescue && this.thieves.some(q => q.jailed) && Math.hypot(m.door.x - t.x, m.door.y - t.y) <= G.RESCUE_REACH) return { goal: 'rescue', on: 0 };
    if (t.carry >= 0) return null;
    const on = m.cases.map((c, i) => ({ i, d: Math.hypot(c.x - t.x, c.y - t.y), c })).filter(o => this.cases[o.i] && o.d <= G.STEAL_REACH && m.clear(t, o.c)).sort((a, b) => a.d - b.d)[0];
    return on ? { goal: 'steal', on: on.i } : null;
  }

  // ---- the end ----
  private end(winner: 'guard' | 'thieves') {
    this.winner = winner; this.phase = 'over'; this.left = G.OVER;
    this.ledgered = this.delivered;
    for (const t of this.thieves) this.stopWork(t);
    const l = this.ledger;
    l[winner]++;
    l.streak = l.last === winner ? l.streak + 1 : 1; l.last = winner;
    const c = this.ctx.music.cue(winner === 'thieves' ? 'champ' : 'win');
    this.ctx.music.cue('lobby', c.start + 4);

    const name = (id: number) => this.nameOf(id), g = this.guard;
    const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
    const most = (of: (t: Thief) => number, min: number) => { const t = [...this.thieves].sort((a, b) => of(b) - of(a))[0]; return t && of(t) >= min ? t : null; };
    const awards: string[] = [], fingers = most(t => t.stole, 2), statue = most(t => t.nerves, 1.5), hero = most(t => t.freed, 1);
    if (fingers) awards.push(`Stickiest paws: ${name(fingers.id)}, ${plural(fingers.stole, 'treasure')}`);
    if (statue) awards.push(`Best statue: ${name(statue.id)}, ${Math.round(statue.nerves)} sec in the light`);
    if (hero) awards.push(`Locksmith: ${name(hero.id)}, freed ${hero.freed}`);
    if (g.fooled > 1) awards.push(`Art critic: ${this.guardName()} grabbed ${g.fooled} statues`);
    this.report = {
      title: this.headline(),
      rows: [
        { id: g.id, text: `${plural(g.caught, 'catch', 'catches')}, ${plural(g.fooled, 'false alarm')}` },
        ...this.thieves.map(t => ({ id: t.id, text: `${plural(t.stole, 'treasure')}, ${t.caught ? `caught ${plural(t.caught, 'time')}` : 'never caught'}` })),
      ],
      awards,
      next: !this.settings.guard && this.ctx.players().length > 1 ? nextGuard(this.ctx.players().filter(p => p.connected).map(p => p.id), l) : 0,
      tally: `Nights won here: guards ${l.guard}, raccoons ${l.thieves}.` + (l.streak > 1 ? ` ${winner === 'guard' ? 'Guards' : 'Raccoons'} have won ${l.streak} in a row.` : ''),
    };
  }
  private nameOf(id: number) { return this.ctx.players().find(p => p.id === id)?.name ?? 'Someone'; }
  private guardName() { return this.guard.id ? this.nameOf(this.guard.id) : 'The night manager'; }
  headline() {
    if (this.winner === 'thieves') return `Raccoons got away with ${this.delivered === 1 ? '1 treasure' : this.delivered + ' treasures'}!`;
    return this.thieves.length && this.thieves.every(t => t.jailed) ? `${this.guardName()} caught ${this.thieves.length === 1 ? 'the raccoon' : 'every raccoon'}!` : `${this.guardName()} saved the museum!`;
  }

  // ---- views ----
  private view0(): G.View {
    const g = this.guard;
    return {
      time: this.time, clock: this.ctx.music.now(), phase: this.phase, left: this.left, map: this.mapIndex, loot: this.lootOffset, target: this.target,
      guard: { id: g.id, bot: this.botOn, x: round(g.x), y: round(g.y), aim: round(g.aim), stun: round(g.stun), lit: g.lit, lightsIn: round(g.lightsIn), stunned: g.stun > 0 },
      thieves: this.thieves.map(t => ({ id: t.id, color: t.color, status: t.jailed ? 'jailed' : 'free' })),
      report: this.report,
    };
  }
  /** Everything in the guard's light, and nothing else. Statues and posed thieves come from the same list in plinth order. */
  private guardSight(): Pick<G.Own, 'seen' | 'statues' | 'cases' | 'alarm' | 'delivered'> {
    const m = this.museum;
    return {
      delivered: this.ledgered, alarm: this.alarm,
      seen: this.thieves.filter(t => !t.jailed && t.plinth < 0 && this.sees(t)).map(seen),
      statues: m.plinths.flatMap((p, i): [number, number][] => { const pose = this.poseOn(i); return pose >= 0 && this.sees(p) ? [[i, pose]] : []; }),
      cases: m.cases.flatMap((p, i): [number, boolean][] => (this.sees(p) ? [[i, this.cases[i]]] : [])),
    };
  }
  private allSight(): Pick<G.Own, 'seen' | 'statues' | 'cases' | 'alarm' | 'delivered' | 'posed' | 'decoys' | 'jams'> {
    return {
      delivered: this.delivered, alarm: this.alarm,
      seen: this.thieves.filter(t => !t.jailed && t.plinth < 0).map(seen),
      statues: this.museum.plinths.flatMap((_, i): [number, number][] => (this.poseOn(i) >= 0 ? [[i, this.poseOn(i)]] : [])),
      cases: this.cases.map((full, i): [number, boolean] => [i, full]),
      posed: this.thieves.filter(t => t.plinth >= 0).map(t => ({ id: t.id, color: t.color, plinth: t.plinth, carry: t.carry })),
      decoys: [...this.decoys.keys()], jams: this.jams.map(Math.ceil),
    };
  }

  view(): G.View {
    this.outbox = this.events; this.events = [];
    return this.view0();
  }
  viewFor(id: number): G.Own {
    const t = this.thief(id), role = id === this.guard.id ? 'guard' : t ? 'thief' : 'spectator';
    // Latecomers get the guard's view, or a second tab would show the guard everything.
    const knows = !!t || this.phase === 'over';
    return {
      role, ack: (t ?? (role === 'guard' ? this.guard : null))?.ack ?? 0,
      ...(knows ? this.allSight() : this.guardSight()),
      events: this.outbox.filter(h => h.by === 'all' || t).map(h => h.event),
      ...(t ? { me: { status: t.jailed ? 'jailed' : 'free', posed: t.plinth >= 0, carry: t.carry, work: round(t.goal ? t.work / (t.goal === 'steal' ? G.STEAL_TIME : G.RESCUE_TIME) : 0), goal: t.goal, decoys: t.decoys } } : {}),
    };
  }
}
const seen = (t: Thief): G.SeenThief => ({ id: t.id, color: t.color, x: round(t.x), y: round(t.y), carry: t.carry, safe: t.safe > 0 });
const randomPose = () => Math.floor(Math.random() * G.POSES);
function shuffle<T>(list: readonly T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export const nightShift: ServerGame = { info: G.INFO, start: ctx => new NightMatch(ctx) };
