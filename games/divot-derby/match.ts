import * as G from './rules.ts';
import { levels } from './levels/index.ts';
import * as P from './physics.ts';
import { TICK } from '../../shared/protocol.ts';
import type { Match, MatchContext, ServerGame } from '../../shared/server/match.ts';

type Player = {
  id: number; color: number; life: G.Life; strokes: number; ball: P.Ball; from: readonly [number, number];
  perk: G.Perk | null; dizzy: boolean; place: number; taunted: number;
  scores: (number | null)[]; // null for a hole they weren't here for
};
const round = (n: number) => Math.round(n * 1000) / 1000;

export class DerbyMatch implements Match {
  players: Player[] = [];
  settings: G.Settings;
  holes: number[];
  hole = 0;
  phase: G.Phase = 'intro';
  left = G.INTRO; t = 0; time = 0;
  result: string | null = null;
  rush = false;
  readonly solo: boolean;
  private taken = new Map<number, number>(); // goody to seconds until it is back
  private settle = 0;
  private events: G.GameEvent[] = [];
  private ctx: MatchContext;

  constructor(ctx: MatchContext) {
    this.ctx = ctx;
    this.settings = ctx.settings as G.Settings;
    this.holes = G.holesFor(this.settings);
    this.solo = ctx.players().filter(p => p.connected).length === 1;
    for (const p of ctx.players()) this.join(p.id, p.color);
    this.tee();
    ctx.music.cue('stroll');
  }

  get course() { return P.compile(levels[this.holes[this.hole]]); }
  private find(id: number) { return this.players.find(p => p.id === id); }
  private connected(id: number) { return !!this.ctx.players().find(p => p.id === id)?.connected; }

  join(id: number, color: number) {
    if (this.find(id)) return;
    const here = this.phase === 'intro' || this.phase === 'play';
    const p: Player = { id, color, life: 'out', strokes: 0, ball: P.newBall(id, this.course.level.tee), from: this.course.level.tee, perk: null, dizzy: false, place: 0, taunted: -9, scores: Array(this.hole + (here ? 0 : 1)).fill(null) };
    if (here) this.place(p);
    this.players.push(p);
  }
  leave() {}
  remove(id: number) { this.players = this.players.filter(p => p.id !== id); }

  private place(p: Player) {
    p.ball = P.newBall(p.id, this.course.level.tee);
    Object.assign(p, { life: 'play', strokes: 0, from: this.course.level.tee, perk: null, dizzy: false, place: 0 });
  }
  private tee() {
    this.phase = 'intro'; this.left = G.INTRO; this.t = 0; this.settle = 0; this.rush = false;
    this.taken.clear();
    for (const p of this.players) this.place(p);
  }

  input(id: number, data: unknown) {
    const p = this.find(id), i = data as Partial<Record<string, unknown>> | null;
    if (!p || !i || typeof i !== 'object') return;
    if (i.a === 'taunt') {
      if (!Number.isInteger(i.n) || !G.TAUNTS[i.n as number] || this.time - p.taunted < 1) return;
      p.taunted = this.time;
      this.events.push({ e: 'taunt', id, n: i.n as number });
    } else if (i.a === 'shot') {
      if (this.phase !== 'play' || p.life !== 'play' || p.ball.moving || i.hole !== this.hole || i.strokes !== p.strokes) return;
      if (!Number.isFinite(i.angle) || !Number.isFinite(i.power)) return;
      const power = Math.max(0.02, Math.min(1, i.power as number));
      p.from = [p.ball.x, p.ball.y];
      p.strokes++;
      p.dizzy = false;
      Object.assign(p.ball, { r: p.perk === 'big' ? P.BALL * P.BIG : P.BALL, mass: p.perk === 'big' ? 5 : 1, magnet: p.perk === 'magnet' });
      p.perk = null;
      P.shoot(p.ball, i.angle as number, power);
      this.events.push({ e: 'shot', id, power });
    }
  }

  tick() {
    this.time += TICK;
    this.left = Math.max(0, this.left - TICK);
    if (this.phase === 'intro' && this.left === 0) { this.phase = 'play'; this.left = this.settings.time; }
    else if (this.phase === 'play') this.play();
    else if (this.phase === 'card' && this.left === 0) { this.hole++; this.tee(); }
    else if (this.phase === 'over' && this.left === 0) this.result = this.outcome();
  }

  private play() {
    this.t += TICK;
    for (const [i, s] of this.taken) if (s <= TICK) this.taken.delete(i); else this.taken.set(i, s - TICK);
    const absent = new Set(this.settings.goodies ? this.taken.keys() : this.course.parts.keys());
    const balls = this.players.filter(p => p.life === 'play').map(p => p.ball);
    // Nobody is knocked off the tee before their first shot.
    for (const p of this.players) if (!p.strokes) p.ball.ghost = true;
    for (const h of P.step(this.course, balls, this.t - TICK, TICK, absent, !!this.settings.knocks)) this.onHit(h);

    const still = this.players.filter(p => p.life === 'play' && this.connected(p.id));
    const finished = this.players.some(p => p.life === 'in');
    // Once one player is holding up the rest, they get a short clock.
    if (!this.rush && finished && still.length === 1 && this.left > G.RUSH) { this.rush = true; this.left = G.RUSH; }
    if (!still.length) this.settle += TICK; else this.settle = 0;
    if (this.settle > 1.2 || this.left === 0) this.finishHole();
  }

  private onHit(h: P.Hit) {
    if ('v' in h) { if (this.events.length < 60) this.events.push({ ...h, x: round(h.x), y: round(h.y), v: round(h.v) }); return; }
    const p = this.find(h.id)!;
    if (h.e === 'sink') {
      const place = this.players.filter(q => q.life === 'in').length + 1;
      P.rest(p.ball);
      Object.assign(p, { life: 'in', place });
      this.events.push({ ...h, strokes: p.strokes, first: place === 1 });
    } else if (h.e === 'splash' || h.e === 'lost') {
      this.events.push(h);
      if (h.e === 'splash') p.strokes++;
      Object.assign(p.ball, P.newBall(p.id, p.from), { parked: true });
      this.checkLimit(p);
    } else if (h.e === 'rest') {
      Object.assign(p.ball, { r: P.BALL, mass: 1, magnet: false });
      this.checkLimit(p);
    } else if (h.e === 'burrow') this.events.push(h);
    else if (h.e === 'goody') {
      this.taken.set(h.part, G.GOODY_BACK);
      const others = this.players.filter(q => q !== p && q.life === 'play');
      const options = G.PERKS.filter(k => k !== 'dizzy' || others.length);
      const perk = options[Math.floor(Math.random() * options.length)];
      if (perk === 'dizzy') for (const q of others) q.dizzy = true; else p.perk = perk;
      this.events.push({ e: 'perk', id: p.id, perk });
    }
  }
  private checkLimit(p: Player) {
    if (p.life !== 'play' || p.strokes < this.settings.limit) return;
    p.life = 'failed';
    this.events.push({ e: 'failed', id: p.id });
  }

  private finishHole() {
    const on = this.players.filter(p => p.life !== 'out');
    for (const p of this.players) {
      const miss = this.settings.scoring ? on.length : this.settings.limit + 1;
      p.scores.push(p.life === 'out' ? null : p.life === 'in' ? (this.settings.scoring ? p.place : p.strokes) : miss);
      if (p.life === 'play') p.life = 'failed';
    }
    const last = this.hole === this.holes.length - 1;
    this.phase = last ? 'over' : 'card';
    this.left = last ? G.OVER : G.CARD;
    if (last) {
      const c = this.ctx.music.cue(this.leaders().length === 1 || this.solo ? 'champ' : 'draw');
      this.ctx.music.cue('lobby', c.start + 4);
    }
  }

  /** Missed holes cost the worst score anyone got there. */
  scoresOf(p: Player) { return p.scores.map((s, i) => s ?? Math.max(0, ...this.players.map(q => q.scores[i] ?? 0))); }
  totalOf(p: Player) { return this.scoresOf(p).reduce((a, b) => a + b, 0); }
  private leaders() {
    const best = Math.min(...this.players.map(p => this.totalOf(p)));
    return this.players.filter(p => this.totalOf(p) === best);
  }
  private outcome() {
    if (this.solo && this.players.length === 1) {
      const n = this.totalOf(this.players[0]), par = this.holes.reduce((a, h) => a + levels[h].par, 0);
      return this.settings.scoring ? 'Course finished!' : `${n} strokes, par ${par}`;
    }
    const names = this.leaders().map(p => this.ctx.players().find(q => q.id === p.id)?.name ?? '').filter(Boolean);
    return names.length === 1 ? `${names[0]} wins!` : names.length === 2 ? `${names[0]} and ${names[1]} tie!` : `${names.length}-way tie!`;
  }

  view(): G.View {
    const players: G.PlayerView[] = this.players.map(p => ({
      id: p.id, color: p.color, x: round(p.ball.x), y: round(p.ball.y), moving: p.ball.moving, life: p.life, strokes: p.strokes,
      perk: p.perk, dizzy: p.dizzy, big: p.ball.mass > 1, magnet: p.ball.magnet, scores: this.scoresOf(p), total: this.totalOf(p),
    }));
    const view: G.View = {
      time: this.time, clock: this.ctx.music.now(), phase: this.phase, left: this.left, t: this.t, hole: this.hole, holes: this.holes,
      taken: [...(this.settings.goodies ? this.taken.keys() : this.course.parts.keys())], rush: this.rush, players, events: this.events,
    };
    this.events = [];
    return view;
  }
}

export const divotDerby: ServerGame = { info: G.INFO, start: ctx => new DerbyMatch(ctx) };
