import * as G from './rules.ts';
import { levels } from './levels/index.ts';
import * as P from './physics.ts';
import { read } from './input.ts';
import { TICK } from '../../shared/protocol.ts';
import type { GameMatch, ServerContext } from '../../kit/game.ts';
import { pick, round } from '../../kit/math.ts';
import { Events } from '../../kit/match/events.ts';
import { endMusic } from '../../kit/match/music.ts';
import { Phases } from '../../kit/match/phase.ts';
import { Seats } from '../../kit/match/seats.ts';
import { leaders, outcome } from '../../kit/match/standings.ts';

type Player = {
  id: number; color: number; life: G.Life; strokes: number; ball: P.Ball; from: readonly [number, number];
  perk: G.Perk | null; dizzy: boolean; place: number; taunted: number;
  scores: (number | null)[]; // null for a hole they weren't here for
};

export class DerbyMatch implements GameMatch<G.View, null, G.Input> {
  players: Seats<Player>;
  settings: G.Settings;
  holes: number[];
  hole = 0;
  phase = new Phases<G.Phase>('intro', G.INTRO);
  t = 0; time = 0;
  result: string | null = null;
  rush = false;
  readonly solo: boolean;
  private taken = new Map<number, number>(); // goody to seconds until it is back
  private settle = 0;
  private events = new Events<G.GameEvent>(60);
  private ctx: ServerContext<G.Settings>;

  constructor(ctx: ServerContext<G.Settings>) {
    this.ctx = ctx;
    this.settings = ctx.settings;
    this.holes = G.holesFor(this.settings);
    this.solo = ctx.players().filter(p => p.connected).length === 1;
    this.players = new Seats(ctx, (id, color) => this.newPlayer(id, color));
    for (const p of ctx.players()) this.join(p.id, p.color);
    this.tee();
    ctx.music.cue('stroll');
  }

  get course() { return P.compile(levels[this.holes[this.hole]]); }

  private newPlayer(id: number, color: number) {
    const here = this.phase.is('intro', 'play');
    const p: Player = { id, color, life: 'out', strokes: 0, ball: P.newBall(id, this.course.level.tee), from: this.course.level.tee, perk: null, dizzy: false, place: 0, taunted: -9, scores: Array(this.hole + (here ? 0 : 1)).fill(null) };
    if (here) this.place(p);
    return p;
  }
  join(id: number, color: number) { if (!this.players.find(id)) this.players.add(id, color); }
  leave() {}
  remove(id: number) { const p = this.players.find(id); if (p) this.players.drop(p); }

  private place(p: Player) {
    p.ball = P.newBall(p.id, this.course.level.tee);
    Object.assign(p, { life: 'play', strokes: 0, from: this.course.level.tee, perk: null, dizzy: false, place: 0 });
  }
  private tee() {
    this.phase.enter('intro', G.INTRO); this.t = 0; this.settle = 0; this.rush = false;
    this.taken.clear();
    for (const p of this.players.list) this.place(p);
  }

  input(id: number, i: G.Input) {
    const p = this.players.find(id);
    if (!p) return;
    if (i.a === 'taunt') {
      if (this.time - p.taunted < 1) return;
      p.taunted = this.time;
      this.events.must({ e: 'taunt', id, n: i.n });
    } else {
      if (!this.phase.is('play') || p.life !== 'play' || p.ball.moving || i.hole !== this.hole || i.strokes !== p.strokes) return;
      p.from = [p.ball.x, p.ball.y];
      p.strokes++;
      p.dizzy = false;
      Object.assign(p.ball, { r: p.perk === 'big' ? P.BALL * P.BIG : P.BALL, mass: p.perk === 'big' ? 5 : 1, magnet: p.perk === 'magnet' });
      p.perk = null;
      P.shoot(p.ball, i.angle, i.power);
      this.events.must({ e: 'shot', id, power: i.power });
    }
  }

  tick() {
    const { phase } = this, up = phase.tick();
    this.time += TICK;
    if (phase.is('play')) this.play();
    else if (!up) return;
    else if (phase.is('intro')) phase.enter('play', this.settings.time);
    else if (phase.is('card')) { this.hole++; this.tee(); }
    else this.result = this.outcome();
  }

  private play() {
    this.t += TICK;
    for (const [i, s] of this.taken) if (s <= TICK) this.taken.delete(i); else this.taken.set(i, s - TICK);
    const absent = new Set(this.settings.goodies ? this.taken.keys() : this.course.parts.keys());
    const { phase, players: { list }, players } = this, balls = list.filter(p => p.life === 'play').map(p => p.ball);
    // Nobody is knocked off the tee before their first shot.
    for (const p of list) if (!p.strokes) p.ball.ghost = true;
    for (const h of P.step(this.course, balls, this.t - TICK, TICK, absent, !!this.settings.knocks)) this.onHit(h);

    const still = list.filter(p => p.life === 'play' && players.connected(p.id));
    const finished = list.some(p => p.life === 'in');
    // Once one player is holding up the rest, they get a short clock.
    if (!this.rush && finished && still.length === 1) this.rush = phase.hurry(G.RUSH);
    if (!still.length) this.settle += TICK; else this.settle = 0;
    if (this.settle > 1.2 || phase.left === 0) this.finishHole();
  }

  private onHit(h: P.Hit) {
    if ('v' in h) { this.events.add({ ...h, x: round(h.x), y: round(h.y), v: round(h.v) }); return; }
    const { players: { list } } = this, p = this.players.find(h.id)!;
    if (h.e === 'sink') {
      const place = list.filter(q => q.life === 'in').length + 1;
      P.rest(p.ball);
      Object.assign(p, { life: 'in', place });
      this.events.must({ ...h, strokes: p.strokes, first: place === 1 });
    } else if (h.e === 'splash' || h.e === 'lost') {
      this.events.must(h);
      if (h.e === 'splash') p.strokes++;
      Object.assign(p.ball, P.newBall(p.id, p.from), { parked: true });
      this.checkLimit(p);
    } else if (h.e === 'rest') {
      Object.assign(p.ball, { r: P.BALL, mass: 1, magnet: false });
      this.checkLimit(p);
    } else if (h.e === 'burrow') this.events.must(h);
    else if (h.e === 'goody') {
      this.taken.set(h.part, G.GOODY_BACK);
      const others = list.filter(q => q !== p && q.life === 'play');
      const perk = pick(G.PERKS.filter(k => k !== 'dizzy' || others.length));
      if (perk === 'dizzy') for (const q of others) q.dizzy = true; else p.perk = perk;
      this.events.must({ e: 'perk', id: p.id, perk });
    }
  }
  private checkLimit(p: Player) {
    if (p.life !== 'play' || p.strokes < this.settings.limit) return;
    p.life = 'failed';
    this.events.must({ e: 'failed', id: p.id });
  }

  private finishHole() {
    const { list } = this.players, on = list.filter(p => p.life !== 'out');
    for (const p of list) {
      const miss = this.settings.scoring ? on.length : this.settings.limit + 1;
      p.scores.push(p.life === 'out' ? null : p.life === 'in' ? (this.settings.scoring ? p.place : p.strokes) : miss);
      if (p.life === 'play') p.life = 'failed';
    }
    const last = this.hole === this.holes.length - 1;
    this.phase.enter(last ? 'over' : 'card', last ? G.OVER : G.CARD);
    if (last) endMusic(this.ctx, this.leaders().length === 1 || this.solo ? 'champ' : 'draw');
  }

  /** Missed holes cost the worst score anyone got there. */
  scoresOf(p: Player) { return p.scores.map((s, i) => s ?? Math.max(0, ...this.players.list.map(q => q.scores[i] ?? 0))); }
  totalOf(p: Player) { return this.scoresOf(p).reduce((a, b) => a + b, 0); }
  private leaders() { return leaders(this.players.list, p => -this.totalOf(p)); }
  private outcome() {
    if (this.solo && this.players.list.length === 1) {
      const n = this.totalOf(this.players.list[0]), par = this.holes.reduce((a, h) => a + levels[h].par, 0);
      return this.settings.scoring ? 'Course finished!' : `${n} strokes, par ${par}`;
    }
    return outcome(this.leaders().map(p => this.players.name(p.id)));
  }

  view(): G.View {
    const players: G.PlayerView[] = this.players.list.map(p => ({
      id: p.id, color: p.color, x: round(p.ball.x), y: round(p.ball.y), moving: p.ball.moving, life: p.life, strokes: p.strokes,
      perk: p.perk, dizzy: p.dizzy, big: p.ball.mass > 1, magnet: p.ball.magnet, scores: this.scoresOf(p), total: this.totalOf(p),
    }));
    return {
      time: this.time, clock: this.ctx.music.now(), phase: this.phase.name, left: this.phase.left, t: this.t, hole: this.hole, holes: this.holes,
      taken: [...(this.settings.goodies ? this.taken.keys() : this.course.parts.keys())], rush: this.rush, players, events: this.events.take(),
    };
  }
}

export const divotDerby = G.GAME.server({ input: read, start: ctx => new DerbyMatch(ctx) });
