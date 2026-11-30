import * as G from './rules.ts';
import * as P from './physics.ts';
import * as T from './track.ts';
import { drive } from './bot.ts';
import { Inbox, type Ran } from './predict.ts';
import { RIDES, worth } from './rides.ts';
import { tracks } from './tracks/index.ts';
import { COLORS, TICK } from '../../shared/protocol.ts';
import { SONGS } from '../../shared/music.ts';
import type { Match, MatchContext, ServerGame } from '../../shared/server/match.ts';

export type Racer = G.RacerView & { inbox: Inbox; control: P.Control; finished: number | null; tried: boolean; honked: number; skill: number };
const NAMES = ['Doris', 'Gordon', 'Maureen', 'Clive', 'Beryl', 'Nigel', 'Pam', 'Keith'];
const round = (n: number) => Math.round(n * 1000) / 1000;
const shuffle = <A>(a: A[]) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const axis = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-1, Math.min(1, Math.round(v * 10) / 10)) : 0);

/** A garage with something good, something dreadful and a mix between. */
export function stock(n: number): number[] {
  const best = Math.floor(Math.random() * 2), worst = RIDES.length - 1 - Math.floor(Math.random() * 2);
  const rest = shuffle(RIDES.map((_, i) => i).filter(i => i !== best && i !== worst));
  return [best, worst, ...rest].slice(0, Math.max(1, n));
}

export class HandMeDownsMatch implements Match {
  racers: Racer[] = [];
  garage: G.Slot[] = [];
  cars: P.Car[] = [];
  settings: G.Settings;
  track!: T.Track;
  index = 0;
  phase: G.Phase = 'grid';
  lap = 1; left = G.FIRST_GRID; t = 0; time = 0;
  rush = false;
  turns: number[] = [];
  look = 0;
  result: string | null = null;
  private tour: number[];
  private waiting: { id: number; color: number }[] = [];
  private order: Racer[] = [];
 
  private events: G.GameEvent[] = [];
  private ctx: MatchContext;

  constructor(ctx: MatchContext) {
    this.ctx = ctx;
    this.settings = ctx.settings as G.Settings;
    this.tour = shuffle(tracks.map((_, i) => i));
    const people = ctx.players().filter(p => p.connected), n = Math.max(people.length, people.length === 1 ? G.ALONE : 0, this.settings.fill);
    for (const p of people) this.racers.push(this.newRacer(p.id, p.color, p.name, false));
    const free = shuffle(COLORS.map((_, c) => c).filter(c => !people.some(p => p.color === c))), names = shuffle([...NAMES]);
    while (this.racers.length < n) this.racers.push(this.newRacer(100 + this.racers.length, free.pop()!, names.pop()!, true));
    this.garage = stock(this.racers.length).map(ride => ({ ride, cond: 100, by: 0 }));
    // Nobody has a claim to anything yet, so the first rides are dealt.
    shuffle(this.racers.map((_, i) => i)).forEach((slot, i) => this.take(this.racers[i], slot));
    this.order = shuffle([...this.racers]);
    this.lineUp();
    this.ctx.music.cue('stroll');
  }
  private newRacer(id: number, color: number, name: string, bot: boolean): Racer {
    const skill = G.SKILL[this.settings.skill] + (Math.random() - 0.5) * 0.14;
    return { id, color, name, bot, score: 0, gain: 0, place: 0, time: null, best: null, slot: -1, from: 100, inbox: new Inbox(), control: P.IDLE, finished: null, tried: false, honked: -9, skill };
  }
  private find(id: number) { return this.racers.find(r => r.id === id); }
  private car(id: number) { return this.cars.find(c => c.id === id); }
  private connected(id: number) { return !!this.ctx.players().find(p => p.id === id)?.connected; }
  private here(r: Racer) { return r.bot || this.connected(r.id); }
  private take(r: Racer, slot: number) { r.slot = slot; r.from = this.garage[slot].cond; this.garage[slot].by = r.id; }

  join(id: number, color: number) {
    const back = this.find(id);
    if (back) { back.inbox.reset(); back.control = P.IDLE; return; }
    if (!this.waiting.some(w => w.id === id)) this.waiting.push({ id, color });
  }
  leave(id: number) {
    this.waiting = this.waiting.filter(w => w.id !== id);
    this.find(id)?.inbox.reset();
  }
  remove(id: number) {
    const r = this.find(id);
    if (!r) return;
    if (this.racers.length === 1) return; // nobody left to play with, and the room is closing
    this.racers = this.racers.filter(q => q !== r);
    this.order = this.order.filter(q => q !== r);
    this.cars = this.cars.filter(c => c.id !== id);
    for (const g of this.garage) if (g.by === id) g.by = 0;
    const first = this.turns[0] === id;
    this.turns = this.turns.filter(q => q !== id);
    if (this.phase === 'pick' && first) this.nextTurn();
  }
  /** Newcomers take over a robot, score and all, or come in level with last place. */
  private seat() {
    for (const w of this.waiting) {
      const name = this.ctx.players().find(p => p.id === w.id)?.name ?? '', bot = this.racers.filter(r => r.bot).sort((a, b) => a.score - b.score)[0];
      if (bot) { for (const g of this.garage) if (g.by === bot.id) g.by = w.id; Object.assign(bot, { id: w.id, color: w.color, name, bot: false, best: null }); }
      else { const r = this.newRacer(w.id, w.color, name, false); r.score = Math.min(...this.racers.map(q => q.score)); this.racers.push(r); this.order.push(r); }
      // Two drivers never share a color.
      const clash = this.racers.find(r => r.id !== w.id && r.color === w.color);
      if (clash) clash.color = COLORS.findIndex((_, c) => !this.racers.some(r => r.color === c));
    }
    this.waiting = [];
    // One ride each: spares go to the scrapyard worst first, and extra drivers bring something extra.
    while (this.garage.length < this.racers.length) this.garage.push({ ride: shuffle(RIDES.map((_, i) => i).filter(i => !this.garage.some(g => g.ride === i)))[0], cond: 100, by: 0 });
    while (this.garage.length > this.racers.length) this.garage.splice(this.garage.indexOf([...this.garage].sort((a, b) => worth(a.ride, a.cond) - worth(b.ride, b.cond))[0]), 1);
  }
  private lineUp() {
    const was = this.index;
    if (this.settings.track === G.TOUR) this.index = this.tour[(this.lap - 1) % tracks.length];
    else if (this.lap === 1) this.index = this.settings.track >= 0 ? this.settings.track : this.tour[0];
    if (!this.track || was !== this.index) this.track = T.build(tracks[this.index]);
    // Last lap's last place starts at the front, which is half the point of it being last.
    const grid = [...this.order].reverse(), half = Math.min(3, this.track.half[0] - 2.2);
    this.cars = grid.map((r, i) => P.newCar(this.track, r.id, this.garage[r.slot].ride, this.garage[r.slot].cond, -5 - i * 4, i % 2 ? half : -half));
    for (const r of this.racers) { r.gain = 0; r.finished = null; r.tried = false; r.place = 0; r.time = null; }
    this.t = 0; this.rush = false; this.turns = [];
  }

  input(id: number, data: unknown) {
    const r = this.find(id), i = data as Partial<Record<string, unknown>> | null;
    if (!r || !i || typeof i !== 'object') return;
    if (i.a === 'run') r.inbox.push(i.seq, { x: axis(i.x), y: i.y === 1 || i.y === -1 ? i.y : 0, d: i.d === true });
    else if (i.a === 'honk') {
      if (this.time - r.honked < 0.5) return;
      r.honked = this.time;
      this.events.push({ e: 'honk', id });
    } else if (this.phase === 'pick' && this.turns[0] === id && i.lap === this.lap && this.garage[i.slot as number]?.by === 0) {
      if (i.a === 'look') this.look = i.slot as number;
      else if (i.a === 'pick') this.choose(i.slot as number);
    }
  }

  tick() {
    this.time += TICK;
    this.left = Math.max(0, this.left - TICK);
    for (const r of this.racers) if (!r.bot) r.control = this.connected(r.id) ? r.inbox.next() : P.IDLE;
    if (this.phase === 'grid') { if (!this.left) this.go(); }
    else if (this.phase === 'race') this.race();
    else if (this.phase === 'card') { if (!this.left) this.startPick(); }
    else if (this.phase === 'pick') this.picking();
    else if (!this.left && !this.result) this.result = this.outcome();
  }
  private go() {
    this.phase = 'race'; this.left = G.LAP_LIMIT; this.t = 0;
    const seed = Math.floor(Math.random() * 1e6) * SONGS + SONGS - 1; // always a generated song
    this.ctx.music.cue(this.lap === this.settings.laps ? 'hurry' : 'battle', undefined, seed);
  }
  private race() {
    this.t += TICK;
    for (const r of this.racers) {
      const c = this.car(r.id);
      // A robot takes the wheel for anyone who has dropped out.
      if (c && c.life === 'run' && (r.bot || !this.connected(r.id))) r.control = drive(this.track, c, this.cars, this.t, r.bot ? r.skill : 0.5);
    }
    const controls = new Map(this.racers.map(r => [r.id, r.control]));
    for (const h of P.step(this.track, this.cars, id => controls.get(id) ?? P.IDLE, this.t, TICK)) {
      if (h.e === 'finish') this.find(h.id)!.finished = this.t;
      if (this.events.length < 80) this.events.push({ ...h, x: round(h.x), y: round(h.y), n: round(h.n) });
    }
    const on = this.racers.filter(r => this.car(r.id)?.life === 'run'), people = on.some(r => !r.bot && this.connected(r.id));
    if (!this.rush && this.racers.some(r => r.finished !== null) && on.length && this.left > G.RUSH) { this.rush = true; this.left = G.RUSH; }
    // Nobody waits long just to watch robots come in.
    if (!people && on.length && this.left > 4) this.left = 4;
    if (!on.length || !this.left) this.finishLap();
  }
  /** Best first: finishers by time, then everyone else by how far they got. */
  running(): Racer[] {
    return this.racers.filter(r => this.car(r.id)).sort((a, b) => (a.finished ?? 1e9) - (b.finished ?? 1e9) || this.car(b.id)!.prog - this.car(a.id)!.prog);
  }
  private finishLap() {
    const order = this.running(), last = this.lap === this.settings.laps;
    order.forEach((r, i) => {
      const c = this.car(r.id)!;
      r.place = i + 1; r.time = r.finished; r.tried = c.prog > this.track.length * G.TRIED;
      r.gain = r.tried ? G.points(r.place, order.length) : 0;
      r.score += r.gain;
      if (r.time !== null) r.best = Math.min(r.best ?? Infinity, r.time);
      this.garage[r.slot].cond = c.cond;
    });
    this.order = order;
    this.phase = last ? 'over' : 'card'; this.left = last ? G.OVER : G.CARD;
    this.turns = last ? [] : G.pickOrder(order).map(r => r.id);
    if (last) {
      const c = this.ctx.music.cue(this.leaders().length === 1 ? 'champ' : 'draw');
      this.ctx.music.cue('lobby', c.start + 4);
    } else this.ctx.music.cue('stroll');
  }

  private startPick() {
    this.phase = 'pick';
    for (const g of this.garage) { g.by = 0; g.cond = Math.min(100, g.cond + this.settings.mend); }
    this.seat();
    for (const r of this.racers) r.slot = -1;
    this.turns = [...G.pickOrder(this.order).map(r => r.id)];
    this.nextTurn();
  }
  private free() { return this.garage.map((_, i) => i).filter(i => !this.garage[i].by); }
  /** The best thing still going, which is also what they get if they dither. */
  private favorite() { return this.free().sort((a, b) => worth(this.garage[b].ride, this.garage[b].cond) - worth(this.garage[a].ride, this.garage[a].cond))[0] ?? 0; }
  private nextTurn() {
    this.look = this.favorite();
    const r = this.find(this.turns[0]);
    this.left = !r ? G.SHOW : this.turns.length === 1 ? G.LAST_PICK : r.bot || !this.here(r) ? G.BOT_PICK : this.settings.pick;
  }
  private choose(slot: number) {
    const r = this.find(this.turns[0])!;
    this.take(r, slot);
    this.events.push({ e: 'took', id: r.id, slot });
    this.turns.shift();
    this.nextTurn();
  }
  private picking() {
    if (this.turns.length) {
      if (!this.left) this.choose(this.free().includes(this.look) ? this.look : this.favorite());
    } else if (!this.left) this.nextLap();
  }
  private nextLap() {
    this.lap++; this.phase = 'grid'; this.left = G.GRID;
    this.lineUp();
  }

  standings(): Racer[] { return [...this.racers].sort((a, b) => b.score - a.score || (a.place || 99) - (b.place || 99) || a.id - b.id); }
  private leaders() { const best = Math.max(...this.racers.map(r => r.score)); return this.racers.filter(r => r.score === best); }
  private outcome() {
    const names = this.leaders().map(r => r.name || 'Someone');
    return names.length === 1 ? `${names[0]} gets to keep the keys!` : names.length === 2 ? `${names[0]} and ${names[1]} share the keys!` : `${names.length}-way tie!`;
  }

  view(): G.View {
    const cars = this.cars.map((c): Ran => {
      const v = { ...c } as Record<string, unknown>;
      for (const [k, n] of Object.entries(c)) if (typeof n === 'number') v[k] = round(n);
      return { ...v as P.Car, k: this.find(c.id)?.control ?? P.IDLE };
    });
    const turns = this.phase === 'race' ? G.pickOrder(this.running().map(r => ({ id: r.id, tried: true }))).map(r => r.id) : this.turns;
    const view: G.View = {
      time: this.time, clock: this.ctx.music.now(), phase: this.phase, left: this.left, t: this.t, lap: this.lap, laps: this.settings.laps, track: this.index, rush: this.rush,
      cars, garage: this.garage.map(g => ({ ...g, cond: Math.round(g.cond) })), turns, look: this.look, events: this.events,
      racers: this.standings().map(r => ({ id: r.id, color: r.color, name: r.name, bot: r.bot, score: r.score, gain: r.gain, place: r.place, time: r.time, best: r.best, slot: r.slot, from: r.from })),
    };
    this.events = [];
    return view;
  }
  viewFor(id: number) { return { ack: this.find(id)?.inbox.ack ?? 0 }; }
}

export const handMeDowns: ServerGame = { info: G.INFO, start: ctx => new HandMeDownsMatch(ctx) };
