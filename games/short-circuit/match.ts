import * as G from './rules.ts';
import * as P from './physics.ts';
import * as T from './track.ts';
import { tracks } from './tracks/index.ts';
import { steer } from './bot.ts';
import { Inbox } from './predict.ts';
import { COLORS, TICK } from '../../shared/protocol.ts';
import { SONGS } from '../../shared/music.ts';
import type { Match, MatchContext, ServerGame } from '../../shared/server/match.ts';

type Racer = { id: number; color: number; score: number; gain: number; place: number; best: number; lapAt: number; laps: number; car: P.Car; inbox: Inbox; control: P.Control; honked: number; near: boolean };
const round = (n: number) => Math.round(n * 1000) / 1000;
const unit = (v: unknown) => (typeof v === 'number' && v >= -1 && v <= 1 ? Math.round(v * 16) / 16 : 0);

export class ShortCircuitMatch implements Match {
  racers: Racer[] = [];
  settings: G.Settings;
  track: T.Track;
  index: number;
  phase: G.Phase = 'grid';
  race = 1; left = G.GRID; t = 0; time = 0;
  lights: G.Lights = { off: 0, by: 0, rest: 0 };
  rush = false;
  result: string | null = null;
  readonly races: number;
  private events: G.GameEvent[] = [];
  private ctx: MatchContext;
  private nextBot = 1;

  constructor(ctx: MatchContext) {
    this.ctx = ctx;
    this.settings = ctx.settings as G.Settings;
    const pick = this.settings.track;
    this.index = pick >= 0 ? pick : pick === -2 ? 0 : Math.floor(Math.random() * tracks.length);
    this.races = pick === -2 ? tracks.length : 1;
    this.track = T.build(tracks[this.index]);
    for (const p of ctx.players()) if (p.connected) this.racers.push(this.racer(p.id, p.color));
    this.lineUp();
    ctx.music.cue('stroll');
  }
  private racer(id: number, color: number): Racer {
    return { id, color, score: 0, gain: 0, place: 0, best: 0, lapAt: 0, laps: 0, car: { ...P.newCar(id, this.track, -4, 0), out: true }, inbox: new Inbox(), control: P.IDLE, honked: -9, near: false };
  }
  find(id: number) { return this.racers.find(r => r.id === id); }
  private connected(id: number) { return id > 0 && !!this.ctx.players().find(p => p.id === id)?.connected; }
  private get rules(): P.Rules { return { drain: this.settings.battery, bump: !!this.settings.bump, catchUp: !!this.settings.catchUp, dark: this.lights.off > 0 }; }
  private name(id: number) { return id < 0 ? G.BOTS[(-id - 1) % G.BOTS.length] : this.ctx.players().find(p => p.id === id)?.name ?? ''; }

  join(id: number, color: number) {
    const back = this.find(id);
    if (back) { back.inbox.reset(); back.control = P.IDLE; return; }
    // Colours are the room's to give out, so a bot wearing theirs changes.
    const clash = this.racers.find(r => r.id < 0 && r.color === color);
    if (clash) clash.color = this.spare(color);
    // They take over the last bot still racing, or wait for the next race.
    const bot = this.order().findLast(r => r.id < 0 && !r.car.out && !r.car.done);
    if (bot && this.phase !== 'card' && this.phase !== 'over') { bot.id = bot.car.id = id; bot.color = color; bot.inbox.reset(); bot.control = P.IDLE; return; }
    this.racers.push(this.racer(id, color));
    if (this.phase === 'grid') this.lineUp();
  }
  // A bot drives for them until they are back.
  leave(id: number) { const r = this.find(id); if (r) { r.inbox.reset(); r.control = P.IDLE; } }
  remove(id: number) { this.racers = this.racers.filter(r => r.id !== id); }
  private spare(not = -1) { return COLORS.findIndex((_, c) => c !== not && !this.racers.some(r => r.color === c) && !this.ctx.players().some(p => p.color === c)); }

  /** Two by two behind the line. Newcomers and bots first, then worst in the standings to best at the back of the house tour. */
  private lineUp() {
    const people = this.racers.filter(r => r.id > 0), n = Math.max(people.length, this.settings.fill);
    const bots = this.racers.filter(r => r.id < 0).slice(0, Math.max(0, n - people.length));
    this.racers = [...people, ...bots];
    while (this.racers.length < n) { const c = this.spare(); if (c < 0) break; this.racers.push(this.racer(-this.nextBot++, c)); }
    const seats = this.race > 1 ? [...this.racers].sort((a, b) => a.score - b.score || a.id - b.id) : [...bots, ...this.racers.filter(r => !bots.includes(r) && r.id < 0), ...people.map((_, i) => people[(i + Math.floor(this.time)) % people.length])];
    seats.forEach((r, i) => {
      r.gain = r.place = r.laps = r.lapAt = r.best = 0; r.near = false; r.control = P.IDLE;
      r.car = P.newCar(r.id, this.track, -3 - Math.floor(i / 2) * 4.1 - (i % 2) * 1.2, i % 2 ? 2 : -2);
      r.car.out = r.id > 0 && !this.connected(r.id);
    });
  }
  /** Best first: home, then whoever has gone furthest. */
  order(): Racer[] { return [...this.racers].sort((a, b) => +a.car.out - +b.car.out || (a.car.done || 1e9) - (b.car.done || 1e9) || b.car.prog - a.car.prog || a.id - b.id); }

  input(id: number, data: unknown) {
    const r = this.find(id), i = data as Partial<Record<string, unknown>> | null;
    if (!r || !i || typeof i !== 'object') return;
    if (i.a === 'run') r.inbox.push(i.seq, { st: unit(i.st), gas: Math.sign(unit(i.gas)), slide: i.slide === true, push: i.push === true });
    else if (i.a === 'honk' && this.time - r.honked > 0.5 && !r.car.out) { r.honked = this.time; this.events.push({ e: 'honk', id, x: round(r.car.x), y: round(r.car.y) }); }
  }

  tick() {
    this.time += TICK;
    this.left = Math.max(0, this.left - TICK);
    const cars = this.racers.map(r => r.car);
    for (const r of this.racers) {
      const on = this.connected(r.id);
      const next = on ? r.inbox.next() : P.IDLE;
      if (this.phase === 'race' || this.phase === 'card' || this.phase === 'over') r.control = on && !r.car.done && this.phase === 'race' ? next : this.auto(r, cars);
      else r.control = P.IDLE;
    }
    if (this.phase === 'grid') { if (!this.left) this.go(); return; }
    this.drive();
    if (this.phase === 'race') this.racing();
    else if (this.left) return;
    else if (this.phase === 'card') this.nextRace();
    else this.result ??= this.outcome();
  }
  private auto(r: Racer, cars: P.Car[]): P.Control {
    const skill = r.id < 0 ? [0.1, 0.55, 1][this.settings.skill] - ((-r.id * 7) % 4) * 0.06 : 0.5, quirk = (((Math.abs(r.id) * 37) % 11) / 5 - 1) * 0.9;
    const lead = this.order()[0] === r, want = !lead && this.canFlip() && Math.sin(this.t * 0.21 + r.id * 2.4) > 0.55;
    const k = steer(this.track, r.car, cars, this.t, Math.max(0, skill), this.lights.off > 0, quirk, want);
    if (r.id < 0 && this.settings.skill === 0) k.push = false;
    // Easier bots don't use all their motor has.
    if (r.id < 0 && k.gas > 0 && !k.push && Math.hypot(r.car.vx, r.car.vy) > P.TOP * [0.8, 0.93, 2][this.settings.skill]) k.gas = 0;
    if (r.car.done) { k.push = false; if (Math.hypot(r.car.vx, r.car.vy) > 12) k.gas = 0; }
    return k;
  }
  private canFlip() { return this.settings.lights > 0 && !this.lights.off && !this.lights.rest && this.t > G.FIRST; }

  private go() {
    this.phase = 'race'; this.left = G.LIMIT; this.t = 0; this.rush = false;
    this.lights = { off: 0, by: 0, rest: 0 };
    const seed = Math.floor(Math.random() * 1e6) * SONGS + SONGS - 1; // always a generated song
    this.ctx.music.cue(this.race === this.races && this.races > 1 ? 'duel' : 'battle', undefined, seed);
  }
  private drive() {
    this.t += TICK;
    const controls = new Map(this.racers.map(r => [r.id, r.control]));
    for (const h of P.step(this.track, this.racers.map(r => r.car), id => controls.get(id)!, this.t, TICK, this.rules))
      if (this.events.length < 80 && this.phase === 'race') this.events.push({ ...h, x: round(h.x), y: round(h.y) });
    if (this.lights.off) { if (!(this.lights.off = Math.max(0, this.lights.off - TICK))) { this.lights = { off: 0, by: 0, rest: G.REST[this.settings.lights] }; this.events.push({ e: 'back' }); } }
    else this.lights.rest = Math.max(0, this.lights.rest - TICK);
  }
  private racing() {
    const order = this.order(), lead = order.find(r => !r.car.done);
    for (const r of order) {
      const c = r.car;
      if (c.out || c.done) continue;
      const laps = G.lapsDone(c.prog, this.track.len);
      if (laps > r.laps) {
        const time = this.t - r.lapAt, best = !r.best || time < r.best;
        r.laps = laps; r.lapAt = this.t; if (best) r.best = time;
        if (laps >= this.settings.laps) {
          c.done = this.t; r.place = order.filter(o => o.car.done && !o.car.out).length;
          this.events.push({ e: 'finish', id: r.id, place: r.place });
        } else this.events.push({ e: 'lap', id: r.id, n: laps, time: round(time), best });
        if (laps === this.settings.laps - 1 && r === lead && this.settings.laps > 1) { const now = this.ctx.music.playing(); if (now && now.mode !== 'hurry') this.ctx.music.cue('hurry', undefined, now.seed); }
      }
      // Switches. The leader's bumper doesn't trip them, unless they are racing alone.
      let near = false;
      for (const w of this.track.def.switches) {
        const p = this.track.spot(w.s, w.d);
        if (Math.hypot(c.x - p.x, c.y - p.y) > G.REACH || Math.abs(c.z - this.track.at(w.s).z) > 2) continue;
        near = true;
        if (r.near || !this.settings.lights) continue;
        const alone = this.racers.filter(o => !o.car.out).length === 1, at = { x: round(p.x), y: round(p.y) };
        if (this.canFlip() && (r !== lead || alone)) { this.lights = { off: G.DARK, by: r.id, rest: 0 }; this.events.push({ e: 'lights', id: r.id, ...at }); }
        else if (!this.lights.off) this.events.push({ e: 'dud', id: r.id, ...at });
      }
      r.near = near;
    }
    const going = this.racers.filter(r => !r.car.done && !r.car.out), people = going.filter(r => this.connected(r.id)), anyHome = this.racers.some(r => r.car.done);
    if (anyHome && !this.rush && this.left > G.RUSH) { this.rush = true; this.left = G.RUSH; }
    // Bots don't keep people waiting.
    if (!this.left || !going.length || !people.length) this.finishRace();
  }
  private finishRace() {
    const order = this.order(), last = this.race === this.races;
    order.forEach((r, i) => { r.gain = r.car.out ? 0 : G.POINTS[i]; r.place = r.car.out ? 0 : i + 1; r.score += r.gain; });
    this.lights = { off: 0, by: 0, rest: 0 };
    this.phase = last ? 'over' : 'card'; this.left = last ? G.OVER : G.CARD;
    if (last) { const c = this.ctx.music.cue(this.leaders().length > 1 ? 'draw' : 'champ'); this.ctx.music.cue('lobby', c.start + 4); }
    else this.ctx.music.cue('stroll');
  }
  private nextRace() {
    this.race++; this.index = (this.index + 1) % tracks.length; this.track = T.build(tracks[this.index]);
    this.phase = 'grid'; this.left = G.GRID; this.t = 0;
    this.lineUp();
  }
  private leaders() {
    const raced = this.racers.filter(r => r.place), best = Math.max(...raced.map(r => r.score));
    return raced.filter(r => r.score === best);
  }
  private outcome() {
    const raced = this.racers.filter(r => r.place);
    if (raced.length === 1) return raced[0].best ? `Best lap ${raced[0].best.toFixed(2)} sec` : 'No laps finished';
    const names = this.leaders().map(r => this.name(r.id)).filter(Boolean);
    return names.length === 1 ? `${names[0]} wins!` : names.length === 2 ? `${names[0]} and ${names[1]} tie!` : names.length ? `${names.length}-way tie!` : 'Nobody wins!';
  }

  view(): G.View {
    const cars = this.racers.map(({ car: c, control: k }) => {
      const r = { ...c, ...k } as Record<string, unknown>;
      for (const key in r) if (typeof r[key] === 'number') r[key] = round(r[key] as number);
      return r as unknown as G.View['cars'][number];
    });
    const view: G.View = {
      time: round(this.time), clock: this.ctx.music.now(), phase: this.phase, left: round(this.left), t: this.t, race: this.race, races: this.races, laps: this.settings.laps, track: this.index,
      cars, lights: { ...this.lights, off: round(this.lights.off), rest: round(this.lights.rest) }, rush: this.rush, events: this.events,
      players: (this.phase === 'card' || this.phase === 'over' ? [...this.order()].sort((a, b) => b.score - a.score) : this.order()).map(({ id, color, score, gain, place, best, laps, car }) => ({ id, color, name: id < 0 ? this.name(id) : '', score, gain, place, time: round(car.done), best: round(best), laps })),
    };
    this.events = [];
    return view;
  }
  viewFor(id: number) { return { ack: this.find(id)?.inbox.ack ?? 0 }; }
}

export const shortCircuit: ServerGame = { info: G.INFO, start: ctx => new ShortCircuitMatch(ctx) };
