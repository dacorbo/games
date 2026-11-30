import * as G from './rules.ts';
import { levels } from './levels/index.ts';
import * as P from './physics.ts';
import { read } from './input.ts';
import { TICK } from '../../shared/protocol.ts';
import type { GameMatch, ServerContext } from '../../kit/game.ts';
import { round as roundTo, tidy } from '../../kit/math.ts';
import { Events } from '../../kit/match/events.ts';
import { cutTo, endMusic } from '../../kit/match/music.ts';
import { Phases } from '../../kit/match/phase.ts';
import { Seats } from '../../kit/match/seats.ts';

// Not the kit's queues: several inputs may be used in one tick, as each only says which way they walk from now on.
type Player = {
  id: number; color: number; seq: number; g: number; queue: G.Input[]; idle: number;
  /** On the crew, or watching because it was full. */
  crew: boolean; away: boolean; pull: number; harm: number; flat: number;
};
const FINE = 1e4, round = (n: number) => roundTo(n, FINE);

export class HaulMatch implements GameMatch<G.View, G.Own, G.Input> {
  players: Seats<Player>;
  settings: G.Settings;
  jobs: number[];
  job = 0; attempt = 0;
  phase = new Phases<G.Phase>('intro');
  time = 0; used = 0; hp = 100; retries: number;
  result: string | null = null;
  won = false;
  world!: P.World;
  log: G.Entry[] = [];
  private settled = 0;
  private hurried = false;
  private tug = new Map<number, [number, number]>();
  private events = new Events<G.View['events'][number]>(60);
  private ctx: ServerContext<G.Settings>;

  /** Tests choose the jobs themselves. */
  constructor(ctx: ServerContext<G.Settings>, jobs?: number[]) {
    this.ctx = ctx;
    this.settings = ctx.settings;
    this.jobs = jobs ?? G.jobsFor(this.settings);
    this.retries = this.settings.retries;
    this.players = new Seats(ctx, (id, color): Player => ({ id, color, seq: 0, g: 0, queue: [], idle: 0, crew: false, away: false, pull: 0, harm: 0, flat: 0 }));
    // Those here to play get the places before anyone who is away.
    for (const p of [...ctx.players()].sort((a, b) => +b.connected - +a.connected)) this.join(p.id, p.color);
    for (const p of ctx.players()) if (!p.connected) this.leave(p.id);
    this.begin();
  }

  get course() { return P.compile(levels[this.jobs[this.job]]); }
  private mover(id: number) { return this.world?.movers.find(m => m.id === id); }

  join(id: number, color: number) {
    // A fresh screen counts its inputs from the start again.
    Object.assign(this.players.find(id) ?? this.players.add(id, color), { seq: 0, g: 0, queue: [], away: false });
    this.enlist();
    const m = this.mover(id);
    // Whatever drifted over them while they were gone passes by.
    if (m) Object.assign(m, { away: false, flat: m.away || m.flat, dx: 0, dy: 0 });
  }
  leave(id: number) {
    const p = this.players.find(id), m = this.mover(id);
    if (p) Object.assign(p, { away: true, queue: [] });
    if (m) Object.assign(m, { away: true, hold: null, dx: 0, dy: 0, vx: 0, vy: 0, strain: 0 });
  }
  remove(id: number) {
    const p = this.players.find(id);
    if (p) this.players.drop(p);
    this.world.movers = this.world.movers.filter(m => m.id !== id);
    this.tug.delete(id);
    this.enlist();
  }
  /** Fills free places on the crew from those watching. */
  private enlist() {
    const { list } = this.players;
    for (const p of list) {
      if (p.crew || p.away || list.filter(q => q.crew).length >= G.CREW) continue;
      p.crew = true;
      if (this.world) this.place(p);
    }
  }
  private place(p: Player) {
    const c = this.course, taken = this.world.movers;
    // Their spot at the start, unless someone or the load is on it.
    const n = c.spots.findIndex(([x, y]) => taken.every(m => Math.hypot(m.x - x, m.y - y) > P.MOVER * 2) && P.nearest(P.outline(c, this.world.load), x, y).d > P.MOVER);
    this.world.movers.push({ ...P.newMover(c, p.id, n < 0 ? taken.length : n), away: p.away });
  }

  private begin() {
    this.phase.enter('intro', G.INTRO); this.used = 0; this.hp = 100; this.settled = 0; this.attempt++;
    this.tug.clear();
    this.world = P.newWorld(this.course);
    for (const p of this.players.list) { p.queue = []; if (p.crew) this.place(p); }
    this.hurried = false;
    const playing = this.ctx.music.playing();
    if (playing?.mode !== 'stroll') this.ctx.music.cue('stroll');
  }
  get limit() { return levels[this.jobs[this.job]].time * this.settings.time / 100; }

  input(id: number, i: G.Input) {
    const p = this.players.find(id);
    if (!p || p.away || i.seq <= (p.queue.at(-1)?.seq ?? p.seq)) return;
    p.queue.push(i);
    if (p.queue.length > 30) p.queue.shift();
  }

  tick() {
    // Nobody here, nothing happens.
    if (!this.players.list.some(p => !p.away)) return;
    const { phase } = this, up = phase.tick();
    this.time += TICK;
    if (phase.is('play')) this.play();
    else if (!up) return;
    else if (phase.is('intro')) phase.enter('play', this.limit);
    else if (phase.is('card')) {
      if (this.log.at(-1)!.outcome === 'delivered') { this.job++; this.attempt = 0; }
      else if (this.retries < G.FOREVER) this.retries--;
      this.begin();
    } else this.result = this.headline();
  }

  private listen() {
    for (const p of this.players.list) {
      const m = this.mover(p.id);
      // Normally one input a tick; catch up gently if a burst arrives.
      // A browser that has gone quiet, such as a hidden tab, stops walking.
      p.idle = p.queue.length ? 0 : p.idle + 1;
      if (m && p.idle > 20) m.dx = m.dy = 0;
      for (let n = p.queue.length > 4 ? 2 : 1; n > 0 && p.queue.length; n--) {
        const i = p.queue.shift()!, pressed = i.g !== p.g;
        Object.assign(p, { seq: i.seq, g: i.g });
        if (!m) continue;
        Object.assign(m, { dx: i.dx, dy: i.dy });
        if (pressed) this.events.latest(P.grab(this.course, this.world, m));
      }
    }
  }
  private play() {
    const c = this.course, { phase, players } = this;
    this.listen();
    const { events, pulls } = P.step(c, this.world, TICK);
    this.used += TICK;
    for (const u of pulls) { const p = players.find(u.id); if (p) p.pull += Math.hypot(u.x, u.y); }
    P.remember(this.tug, pulls, TICK);
    for (const e of events) {
      if (e.e === 'bump') {
        const damage = Math.min(this.hp, G.damageOf(c, this.settings, e.v));
        this.hp -= damage;
        for (const [id, share] of P.blame(this.tug, e.nx, e.ny)) { const p = players.find(id); if (p) p.harm += damage * share; }
        this.events.latest({ ...e, x: round(e.x), y: round(e.y), v: round(e.v), damage: round(damage) });
      } else {
        if (e.e === 'flat') { const p = players.find(e.id); if (p) p.flat++; }
        this.events.latest(e);
      }
    }
    this.settled = P.parked(c, this.world.load) ? this.settled + TICK : 0;
    if (this.hp <= 0) this.finish('ruined');
    else if (this.settled >= G.SETTLE) this.finish('delivered');
    else if (phase.left <= 0) this.finish('late');
    else if (!this.hurried && phase.left <= G.HURRY) { cutTo(this.ctx, 'hurry'); this.hurried = true; }
  }

  private finish(outcome: G.Outcome) {
    const won = outcome === 'delivered', damage = Math.round(100 - this.hp), seconds = Math.round(this.used * 10) / 10, score = G.scoreOf(seconds, damage);
    this.log.push({ job: this.jobs[this.job], outcome, seconds, damage, score, stars: won ? G.starsOf(score, levels[this.jobs[this.job]].par) : 0 });
    for (const m of this.world.movers) Object.assign(m, { dx: 0, dy: 0, strain: 0 });
    this.won = won && this.job === this.jobs.length - 1;
    const over = this.won || (!won && this.retries <= 0);
    this.phase.enter(over ? 'over' : 'card', over ? G.OVER : G.CARD);
    if (over) endMusic(this.ctx, won ? 'champ' : 'draw');
    else if (this.hurried) this.ctx.music.cue('stroll');
  }
  private headline() {
    const stars = this.log.reduce((n, e) => n + e.stars, 0);
    if (this.won) return `Delivered! ${stars} of ${this.jobs.length * 3} stars`;
    return this.log.at(-1)!.outcome === 'late' ? 'Too late. You’re all fired!' : 'Smashed. You’re all fired!';
  }

  view(): G.View {
    const w = this.world, l = w.load;
    return {
      time: this.time, clock: this.ctx.music.now(), phase: this.phase.name, left: round(this.phase.left), jobs: this.jobs, job: this.job, attempt: this.attempt,
      hp: round(this.hp), retries: this.retries, log: this.log, won: this.won, events: this.events.take(),
      world: {
        t: w.t,
        load: tidy(l, FINE),
        movers: w.movers.map(m => ({ ...tidy(m, FINE), hold: m.hold && [round(m.hold[0]), round(m.hold[1])] as const })),
      },
      tally: this.players.list.filter(p => p.crew).map(({ id, color, pull, harm, flat }) => ({ id, color, pull: Math.round(pull), harm: round(harm), flat })),
    };
  }
  viewFor(id: number): G.Own { const p = this.players.find(id); return { ack: p?.seq ?? 0, g: p?.g ?? 0 }; }
}

export const deadWeight = G.GAME.server({ input: read, start: ctx => new HaulMatch(ctx) });
