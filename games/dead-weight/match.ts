import * as G from './rules.ts';
import { levels } from './levels/index.ts';
import * as P from './physics.ts';
import { TICK } from '../../shared/protocol.ts';
import { nextBar } from '../../shared/music.ts';
import type { Match, MatchContext, ServerGame } from '../../shared/server/match.ts';

type Player = {
  id: number; color: number; seq: number; g: number; queue: G.Input[]; idle: number;
  /** On the crew, or watching because it was full. */
  crew: boolean; away: boolean; pull: number; harm: number; flat: number;
};
const round = (n: number) => Math.round(n * 1e4) / 1e4;

export class HaulMatch implements Match {
  players: Player[] = [];
  settings: G.Settings;
  jobs: number[];
  job = 0; attempt = 0;
  phase: G.Phase = 'intro';
  left = 0; time = 0; used = 0; hp = 100; retries: number;
  result: string | null = null;
  won = false;
  world!: P.World;
  log: G.Entry[] = [];
  private settled = 0;
  private hurried = false;
  private tug = new Map<number, [number, number]>();
  private events: G.View['events'] = [];
  private ctx: MatchContext;

  /** Tests choose the jobs themselves. */
  constructor(ctx: MatchContext, jobs?: number[]) {
    this.ctx = ctx;
    this.settings = ctx.settings as G.Settings;
    this.jobs = jobs ?? G.jobsFor(this.settings);
    this.retries = this.settings.retries;
    // Those here to play get the places before anyone who is away.
    for (const p of [...ctx.players()].sort((a, b) => +b.connected - +a.connected)) this.join(p.id, p.color);
    for (const p of ctx.players()) if (!p.connected) this.leave(p.id);
    this.begin();
  }

  get course() { return P.compile(levels[this.jobs[this.job]]); }
  private find(id: number) { return this.players.find(p => p.id === id); }
  private mover(id: number) { return this.world?.movers.find(m => m.id === id); }

  join(id: number, color: number) {
    const known = this.find(id);
    // A fresh screen counts its inputs from the start again.
    const p = known ?? { id, color, seq: 0, g: 0, queue: [], idle: 0, crew: false, away: false, pull: 0, harm: 0, flat: 0 };
    Object.assign(p, { seq: 0, g: 0, queue: [], away: false });
    if (!known) this.players.push(p);
    this.enlist();
    const m = this.mover(id);
    // Whatever drifted over them while they were gone passes by.
    if (m) Object.assign(m, { away: false, flat: m.away || m.flat, dx: 0, dy: 0 });
  }
  leave(id: number) {
    const p = this.find(id), m = this.mover(id);
    if (p) Object.assign(p, { away: true, queue: [] });
    if (m) Object.assign(m, { away: true, hold: null, dx: 0, dy: 0, vx: 0, vy: 0, strain: 0 });
  }
  remove(id: number) {
    this.players = this.players.filter(p => p.id !== id);
    this.world.movers = this.world.movers.filter(m => m.id !== id);
    this.tug.delete(id);
    this.enlist();
  }
  /** Fills free places on the crew from those watching. */
  private enlist() {
    for (const p of this.players) {
      if (p.crew || p.away || this.players.filter(q => q.crew).length >= G.CREW) continue;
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
    this.phase = 'intro'; this.left = G.INTRO; this.used = 0; this.hp = 100; this.settled = 0; this.attempt++;
    this.tug.clear();
    this.world = P.newWorld(this.course);
    for (const p of this.players) { p.queue = []; if (p.crew) this.place(p); }
    this.hurried = false;
    const playing = this.ctx.music.playing();
    if (playing?.mode !== 'stroll') this.ctx.music.cue('stroll');
  }
  get limit() { return levels[this.jobs[this.job]].time * this.settings.time / 100; }

  input(id: number, data: unknown) {
    const p = this.find(id), i = data as Partial<Record<string, unknown>> | null;
    if (!p || p.away || !i || typeof i !== 'object') return;
    const { seq, dx, dy, g } = i, dir = (v: unknown) => v === -1 || v === 0 || v === 1;
    if (!Number.isSafeInteger(seq) || !Number.isSafeInteger(g) || !dir(dx) || !dir(dy)) return;
    if ((seq as number) <= (p.queue.at(-1)?.seq ?? p.seq)) return;
    p.queue.push({ seq, dx, dy, g } as G.Input);
    if (p.queue.length > 30) p.queue.shift();
  }

  tick() {
    // Nobody here, nothing happens.
    if (!this.players.some(p => !p.away)) return;
    this.time += TICK;
    if (this.phase === 'play') { this.play(); return; }
    this.left = Math.max(0, this.left - TICK);
    if (this.left > 0) return;
    if (this.phase === 'intro') { this.phase = 'play'; this.left = this.limit; }
    else if (this.phase === 'card') {
      if (this.log.at(-1)!.outcome === 'delivered') { this.job++; this.attempt = 0; }
      else if (this.retries < G.FOREVER) this.retries--;
      this.begin();
    } else this.result = this.headline();
  }

  private listen() {
    for (const p of this.players) {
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
        if (pressed) this.events.push(P.grab(this.course, this.world, m));
      }
    }
  }
  private play() {
    const c = this.course;
    this.listen();
    const { events, pulls } = P.step(c, this.world, TICK);
    this.used += TICK; this.left = Math.max(0, this.left - TICK);
    for (const u of pulls) { const p = this.find(u.id); if (p) p.pull += Math.hypot(u.x, u.y); }
    P.remember(this.tug, pulls, TICK);
    for (const e of events) {
      if (e.e === 'bump') {
        const damage = Math.min(this.hp, G.damageOf(c, this.settings, e.v));
        this.hp -= damage;
        for (const [id, share] of P.blame(this.tug, e.nx, e.ny)) { const p = this.find(id); if (p) p.harm += damage * share; }
        this.events.push({ ...e, x: round(e.x), y: round(e.y), v: round(e.v), damage: round(damage) });
      } else {
        if (e.e === 'flat') { const p = this.find(e.id); if (p) p.flat++; }
        this.events.push(e);
      }
    }
    if (this.events.length > 60) this.events.splice(0, this.events.length - 60);
    this.settled = P.parked(c, this.world.load) ? this.settled + TICK : 0;
    if (this.hp <= 0) this.finish('ruined');
    else if (this.settled >= G.SETTLE) this.finish('delivered');
    else if (this.left <= 0) this.finish('late');
    else if (!this.hurried && this.left <= G.HURRY) {
      const cur = this.ctx.music.playing();
      this.ctx.music.cue('hurry', cur ? nextBar(cur, this.ctx.music.now()).start : undefined);
      this.hurried = true;
    }
  }

  private finish(outcome: G.Outcome) {
    const won = outcome === 'delivered', damage = Math.round(100 - this.hp), seconds = Math.round(this.used * 10) / 10, score = G.scoreOf(seconds, damage);
    this.log.push({ job: this.jobs[this.job], outcome, seconds, damage, score, stars: won ? G.starsOf(score, levels[this.jobs[this.job]].par) : 0 });
    for (const m of this.world.movers) Object.assign(m, { dx: 0, dy: 0, strain: 0 });
    this.won = won && this.job === this.jobs.length - 1;
    const over = this.won || (!won && this.retries <= 0);
    this.phase = over ? 'over' : 'card';
    this.left = over ? G.OVER : G.CARD;
    const { music } = this.ctx;
    if (over) { const q = music.cue(won ? 'champ' : 'draw'); music.cue('lobby', q.start + 4); }
    else if (this.hurried) music.cue('stroll');
  }
  private headline() {
    const stars = this.log.reduce((n, e) => n + e.stars, 0);
    if (this.won) return `Delivered! ${stars} of ${this.jobs.length * 3} stars`;
    return this.log.at(-1)!.outcome === 'late' ? 'Too late. You’re all fired!' : 'Smashed. You’re all fired!';
  }

  view(): G.View {
    const w = this.world, l = w.load;
    const view: G.View = {
      time: this.time, clock: this.ctx.music.now(), phase: this.phase, left: round(this.left), jobs: this.jobs, job: this.job, attempt: this.attempt,
      hp: round(this.hp), retries: this.retries, log: this.log, won: this.won, events: this.events,
      world: {
        t: w.t,
        load: Object.fromEntries(Object.entries(l).map(([k, v]) => [k, round(v)])) as P.World['load'],
        movers: w.movers.map(m => ({ ...m, x: round(m.x), y: round(m.y), vx: round(m.vx), vy: round(m.vy), stun: round(m.stun), strain: round(m.strain), hold: m.hold && [round(m.hold[0]), round(m.hold[1])] as const })),
      },
      tally: this.players.filter(p => p.crew).map(({ id, color, pull, harm, flat }) => ({ id, color, pull: Math.round(pull), harm: round(harm), flat })),
    };
    this.events = [];
    return view;
  }
  viewFor(id: number) { const p = this.find(id); return { ack: p?.seq ?? 0, g: p?.g ?? 0 } satisfies G.Own; }
}

export const deadWeight: ServerGame = { info: G.INFO, start: ctx => new HaulMatch(ctx) };
