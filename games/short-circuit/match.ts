import * as G from './rules.ts';
import * as P from './physics.ts';
import * as T from './track.ts';
import { tracks } from './tracks/index.ts';
import { steer } from './bot.ts';
import { read } from './input.ts';
import { TICK } from '../../shared/protocol.ts';
import type { GameMatch, ServerContext } from '../../kit/game.ts';
import { round, tidy } from '../../kit/math.ts';
import { Events } from '../../kit/match/events.ts';
import { endMusic, generated } from '../../kit/match/music.ts';
import { Phases } from '../../kit/match/phase.ts';
import { Seats } from '../../kit/match/seats.ts';
import { leaders, outcome, ranked } from '../../kit/match/standings.ts';
import { Inbox } from '../../kit/net/inbox.ts';
import { grid, lapsDone } from '../../kit/racing/race.ts';
import { isRobot } from '../../kit/robots.ts';

type Racer = { id: number; color: number; score: number; gain: number; place: number; best: number; lapAt: number; laps: number; car: P.Car; inbox: Inbox<P.Control>; control: P.Control; honked: number; near: boolean };

export class ShortCircuitMatch implements GameMatch<G.View, G.Own, G.Input> {
  racers: Seats<Racer>;
  settings: G.Settings;
  track: T.Track;
  index: number;
  phase = new Phases<G.Phase>('grid', G.GRID);
  race = 1; t = 0; time = 0;
  lights: G.Lights = { off: 0, by: 0, rest: 0 };
  rush = false;
  result: string | null = null;
  readonly races: number;
  private events = new Events<G.GameEvent>();
  private ctx: ServerContext<G.Settings>;

  constructor(ctx: ServerContext<G.Settings>) {
    this.ctx = ctx;
    this.settings = ctx.settings;
    const pick = this.settings.track;
    this.index = pick >= 0 ? pick : pick === -2 ? 0 : Math.floor(Math.random() * tracks.length);
    this.races = pick === -2 ? tracks.length : 1;
    this.track = new T.Track(tracks[this.index]);
    this.racers = new Seats(ctx, (id, color): Racer => ({ id, color, score: 0, gain: 0, place: 0, best: 0, lapAt: 0, laps: 0, car: { ...P.newCar(id, this.track, -4, 0), out: true }, inbox: new Inbox(P.IDLE), control: P.IDLE, honked: -9, near: false }), G.BOTS);
    this.racers.addPeople();
    this.lineUp();
    ctx.music.cue('stroll');
  }
  private get rules(): P.Rules { return { drain: this.settings.battery, bump: !!this.settings.bump, catchUp: !!this.settings.catchUp, dark: this.lights.off > 0 }; }
  private letGo(r: Racer) { r.inbox.reset(); r.control = P.IDLE; }

  join(id: number, color: number) {
    const back = this.racers.find(id);
    if (back) return this.letGo(back);
    // They take over the last bot still racing, or wait for the next race.
    const free = () => (this.phase.is('grid', 'race') ? this.order().findLast(r => isRobot(r.id) && !r.car.out && !r.car.done) : undefined);
    const r = this.racers.newcomer(id, color, free, r => { r.car.id = r.id; this.letGo(r); });
    if (r.car.out && this.phase.is('grid')) this.lineUp();
  }
  // A bot drives for them until they are back.
  leave(id: number) { const r = this.racers.find(id); if (r) this.letGo(r); }
  remove(id: number) { const r = this.racers.find(id); if (r) this.racers.drop(r); }

  /** Two by two behind the line. Newcomers and bots first, then worst in the standings to best at the back of the house tour. */
  private lineUp() {
    const { racers } = this, { people } = racers;
    racers.staff(this.settings.fill - people.length);
    const line = this.race > 1 ? ranked(racers.list, r => -r.score, r => -r.id) : [...racers.robots, ...people.map((_, i) => people[(i + Math.floor(this.time)) % people.length])];
    line.forEach((r, i) => {
      r.gain = r.place = r.laps = r.lapAt = r.best = 0; r.near = false; r.control = P.IDLE;
      const { s, d } = grid(i, line.length, { start: -3, row: 4.1, wide: 2, apart: 4, stagger: 1.2 });
      r.car = P.newCar(r.id, this.track, s, d);
      r.car.out = !racers.here(r.id);
    });
  }
  /** Best first: home, then whoever has gone furthest. */
  order(): Racer[] { return ranked(this.racers.list, r => -r.car.out, r => -(r.car.done || 1e9), r => r.car.prog, r => -r.id); }

  input(id: number, i: G.Input) {
    const r = this.racers.find(id);
    if (!r) return;
    if (i.a === 'run') { const { a: _, seq, ...k } = i; r.inbox.push(seq, k); }
    else if (this.time - r.honked > 0.5 && !r.car.out) { r.honked = this.time; this.events.must({ e: 'honk', id, x: round(r.car.x), y: round(r.car.y) }); }
  }

  tick() {
    const { phase } = this, up = phase.tick(), cars = this.racers.list.map(r => r.car);
    this.time += TICK;
    for (const r of this.racers.list) {
      const on = this.racers.connected(r.id), next = on ? r.inbox.next() : P.IDLE;
      r.control = phase.is('grid') ? P.IDLE : on && !r.car.done && phase.is('race') ? next : this.auto(r, cars);
    }
    if (phase.is('grid')) { if (up) this.go(); return; }
    this.drive();
    if (phase.is('race')) this.racing();
    else if (!up) return;
    else if (phase.is('card')) this.nextRace();
    else this.result ??= this.outcome();
  }
  private auto(r: Racer, cars: P.Car[]): P.Control {
    const skill = isRobot(r.id) ? [0.1, 0.55, 1][this.settings.skill] - ((-r.id * 7) % 4) * 0.06 : 0.5, quirk = (((Math.abs(r.id) * 37) % 11) / 5 - 1) * 0.9;
    const lead = this.order()[0] === r, want = !lead && this.canFlip() && Math.sin(this.t * 0.21 + r.id * 2.4) > 0.55;
    const k = steer(this.track, r.car, cars, this.t, Math.max(0, skill), this.lights.off > 0, quirk, want);
    if (isRobot(r.id) && this.settings.skill === 0) k.push = false;
    // Easier bots don't use all their motor has.
    if (isRobot(r.id) && k.gas > 0 && !k.push && Math.hypot(r.car.vx, r.car.vy) > P.TOP * [0.8, 0.93, 2][this.settings.skill]) k.gas = 0;
    if (r.car.done) { k.push = false; if (Math.hypot(r.car.vx, r.car.vy) > 12) k.gas = 0; }
    return k;
  }
  private canFlip() { return this.settings.lights > 0 && !this.lights.off && !this.lights.rest && this.t > G.FIRST; }

  private go() {
    this.phase.enter('race', G.LIMIT); this.t = 0; this.rush = false;
    this.lights = { off: 0, by: 0, rest: 0 };
    this.ctx.music.cue(this.race === this.races && this.races > 1 ? 'duel' : 'battle', undefined, generated());
  }
  private drive() {
    this.t += TICK;
    const { list } = this.racers, controls = new Map(list.map(r => [r.id, r.control]));
    for (const h of P.step(this.track, list.map(r => r.car), id => controls.get(id)!, this.t, TICK, this.rules))
      if (this.phase.is('race')) this.events.add({ ...h, x: round(h.x), y: round(h.y) });
    if (this.lights.off) { if (!(this.lights.off = Math.max(0, this.lights.off - TICK))) { this.lights = { off: 0, by: 0, rest: G.REST[this.settings.lights] }; this.events.must({ e: 'back' }); } }
    else this.lights.rest = Math.max(0, this.lights.rest - TICK);
  }
  private racing() {
    const order = this.order(), lead = order.find(r => !r.car.done);
    for (const r of order) {
      const c = r.car;
      if (c.out || c.done) continue;
      const laps = lapsDone(c.prog, this.track.length);
      if (laps > r.laps) {
        const time = this.t - r.lapAt, best = !r.best || time < r.best;
        r.laps = laps; r.lapAt = this.t; if (best) r.best = time;
        if (laps >= this.settings.laps) {
          c.done = this.t; r.place = order.filter(o => o.car.done && !o.car.out).length;
          this.events.must({ e: 'finish', id: r.id, place: r.place });
        } else this.events.must({ e: 'lap', id: r.id, n: laps, time: round(time), best });
        if (laps === this.settings.laps - 1 && r === lead && this.settings.laps > 1) { const now = this.ctx.music.playing(); if (now && now.mode !== 'hurry') this.ctx.music.cue('hurry', undefined, now.seed); }
      }
      // Switches. The leader's bumper doesn't trip them, unless they are racing alone.
      let near = false;
      for (const w of this.track.def.switches) {
        const p = this.track.point(w.s, w.d);
        if (Math.hypot(c.x - p.x, c.y - p.y) > G.REACH || Math.abs(c.z - this.track.at(w.s).z) > 2) continue;
        near = true;
        if (r.near || !this.settings.lights) continue;
        const alone = this.racers.list.filter(o => !o.car.out).length === 1, at = { x: round(p.x), y: round(p.y) };
        if (this.canFlip() && (r !== lead || alone)) { this.lights = { off: G.DARK, by: r.id, rest: 0 }; this.events.must({ e: 'lights', id: r.id, ...at }); }
        else if (!this.lights.off) this.events.must({ e: 'dud', id: r.id, ...at });
      }
      r.near = near;
    }
    const { racers } = this, going = racers.list.filter(r => !r.car.done && !r.car.out), people = going.filter(r => racers.connected(r.id));
    if (!this.rush && racers.list.some(r => r.car.done)) this.rush = this.phase.hurry(G.RUSH);
    // Bots don't keep people waiting.
    if (!this.phase.left || !people.length) this.finishRace();
  }
  private finishRace() {
    const order = this.order(), last = this.race === this.races;
    order.forEach((r, i) => { r.gain = r.car.out ? 0 : G.POINTS[i]; r.place = r.car.out ? 0 : i + 1; r.score += r.gain; });
    this.lights = { off: 0, by: 0, rest: 0 };
    if (last) { this.phase.enter('over', G.OVER); endMusic(this.ctx, this.winners().length > 1 ? 'draw' : 'champ'); }
    else { this.phase.enter('card', G.CARD); this.ctx.music.cue('stroll'); }
  }
  private nextRace() {
    this.race++; this.index = (this.index + 1) % tracks.length; this.track = new T.Track(tracks[this.index]);
    this.phase.enter('grid', G.GRID); this.t = 0;
    this.lineUp();
  }
  private raced() { return this.racers.list.filter(r => r.place); }
  private winners() { return leaders(this.raced(), r => r.score); }
  private outcome() {
    const [alone, ...more] = this.raced();
    if (alone && !more.length) return alone.best ? `Best lap ${alone.best.toFixed(2)} sec` : 'No laps finished';
    return outcome(this.winners().map(r => this.racers.name(r.id)));
  }

  view(): G.View {
    const { phase, racers } = this, order = this.order();
    return {
      time: round(this.time), clock: this.ctx.music.now(), phase: phase.name, left: round(phase.left), t: this.t, race: this.race, races: this.races, laps: this.settings.laps, track: this.index,
      cars: racers.list.map(r => tidy({ ...r.car, ...r.control })), lights: tidy(this.lights), rush: this.rush, events: this.events.take(),
      players: (phase.is('card', 'over') ? ranked(order, r => r.score) : order).map(({ id, color, score, gain, place, best, laps, car }) => ({ id, color, name: isRobot(id) ? racers.name(id) : '', score, gain, place, time: round(car.done), best: round(best), laps })),
    };
  }
  viewFor(id: number): G.Own { return { ack: this.racers.find(id)?.inbox.ack ?? 0 }; }
}

export const shortCircuit = G.GAME.server({ input: read, start: ctx => new ShortCircuitMatch(ctx) });
