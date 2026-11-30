import * as G from './rules.ts';
import * as P from './physics.ts';
import * as T from './track.ts';
import { drive } from './bot.ts';
import { read } from './input.ts';
import { RIDES, worth } from './rides.ts';
import { tracks } from './tracks/index.ts';
import { COLORS, TICK } from '../../shared/protocol.ts';
import type { GameMatch, ServerContext } from '../../kit/game.ts';
import { pick, round, shuffle, tidy } from '../../kit/math.ts';
import { Events } from '../../kit/match/events.ts';
import { endMusic, generated } from '../../kit/match/music.ts';
import { Phases } from '../../kit/match/phase.ts';
import { Seats } from '../../kit/match/seats.ts';
import { leaders, outcome, ranked } from '../../kit/match/standings.ts';
import { Inbox } from '../../kit/net/inbox.ts';
import { faster, grid } from '../../kit/racing/race.ts';
import { byId, freeName, isRobot } from '../../kit/robots.ts';

export type Racer = G.RacerView & { inbox: Inbox<P.Control>; control: P.Control; finished: number | null; tried: boolean; honked: number; skill: number };
const NAMES = ['Doris', 'Gordon', 'Maureen', 'Clive', 'Beryl', 'Nigel', 'Pam', 'Keith'];

/** A garage with something good, something dreadful and a mix between. */
export function stock(n: number): number[] {
  const best = Math.floor(Math.random() * 2), worst = RIDES.length - 1 - Math.floor(Math.random() * 2);
  const rest = shuffle(RIDES.map((_, i) => i).filter(i => i !== best && i !== worst));
  return [best, worst, ...rest].slice(0, Math.max(1, n));
}

export class HandMeDownsMatch implements GameMatch<G.View, G.Own, G.Input> {
  racers: Seats<Racer>;
  garage: G.Slot[] = [];
  cars: P.Car[] = [];
  settings: G.Settings;
  track!: T.Track;
  index = 0;
  phase = new Phases<G.Phase>('grid', G.FIRST_GRID);
  lap = 1; t = 0; time = 0;
  rush = false;
  turns: number[] = [];
  look = 0;
  result: string | null = null;
  private tour = shuffle([...tracks.keys()]);
  private waiting: { id: number; color: number }[] = [];
  private order: Racer[];
  private events = new Events<G.GameEvent>();
  private ctx: ServerContext<G.Settings>;

  constructor(ctx: ServerContext<G.Settings>) {
    this.ctx = ctx;
    this.settings = ctx.settings;
    const racers = this.racers = new Seats(ctx, (id, color) => this.newRacer(id, color)), from = shuffle([...COLORS.keys()]);
    racers.addPeople();
    const n = racers.list.length;
    for (let bots = Math.max(n === 1 ? G.ALONE : 0, this.settings.fill) - n; bots > 0; bots--) racers.addRobot(racers.spare({ from }));
    this.garage = stock(racers.list.length).map(ride => ({ ride, cond: 100, by: 0 }));
    // Nobody has a claim to anything yet, so the first rides are dealt.
    shuffle([...racers.list.keys()]).forEach((slot, i) => this.take(racers.list[i], slot));
    this.order = shuffle(racers.list);
    this.lineUp();
    this.ctx.music.cue('stroll');
  }
  private newRacer(id: number, color: number): Racer {
    const skill = G.SKILL[this.settings.skill] + (Math.random() - 0.5) * 0.14, name = isRobot(id) ? freeName(NAMES, this.racers.list.map(r => r.name), Math.random) : this.racers.name(id);
    return { id, color, name, score: 0, gain: 0, place: 0, time: null, best: null, slot: -1, from: 100, inbox: new Inbox(P.IDLE), control: P.IDLE, finished: null, tried: false, honked: -9, skill };
  }
  private car(id: number) { return this.cars.find(c => c.id === id); }
  private take(r: Racer, slot: number) { r.slot = slot; r.from = this.garage[slot].cond; this.garage[slot].by = r.id; }

  join(id: number, color: number) {
    const back = this.racers.find(id);
    if (back) { back.inbox.reset(); back.control = P.IDLE; return; }
    if (!this.waiting.some(w => w.id === id)) this.waiting.push({ id, color });
  }
  leave(id: number) {
    this.waiting = this.waiting.filter(w => w.id !== id);
    this.racers.find(id)?.inbox.reset();
  }
  remove(id: number) {
    const r = this.racers.find(id);
    if (!r) return;
    if (this.racers.list.length === 1) return; // nobody left to play with, and the room is closing
    this.racers.drop(r);
    this.order = this.order.filter(q => q !== r);
    this.cars = this.cars.filter(c => c.id !== id);
    for (const g of this.garage) if (g.by === id) g.by = 0;
    const first = this.turns[0] === id;
    this.turns = this.turns.filter(q => q !== id);
    if (this.phase.is('pick') && first) this.nextTurn();
  }
  /** Newcomers take over a robot, score and all, or come in level with last place. */
  private seat() {
    const { racers, garage } = this;
    for (const { id, color } of this.waiting) {
      const least = Math.min(...racers.list.map(r => r.score));
      const r = racers.newcomer(id, color, bots => ranked(bots, b => -b.score)[0], (r, from) => {
        for (const g of garage) if (g.by === from) g.by = id;
        r.name = racers.name(id); r.best = null;
      });
      if (!this.order.includes(r)) { r.score = least; this.order.push(r); }
      // The last driver keeps their seat even if they left for good, but not their color.
      const clash = racers.list.find(q => q !== r && q.color === color);
      if (clash) clash.color = Math.max(0, racers.spare({ but: clash }));
    }
    this.waiting = [];
    // One ride each: spares go to the scrapyard worst first, and extra drivers bring something extra.
    while (garage.length < racers.list.length) garage.push({ ride: pick([...RIDES.keys()].filter(i => !garage.some(g => g.ride === i))), cond: 100, by: 0 });
    while (garage.length > racers.list.length) garage.splice(garage.indexOf(ranked(garage, g => -worth(g.ride, g.cond))[0]), 1);
  }
  private lineUp() {
    const was = this.index;
    if (this.settings.track === G.TOUR) this.index = this.tour[(this.lap - 1) % tracks.length];
    else if (this.lap === 1) this.index = this.settings.track >= 0 ? this.settings.track : this.tour[0];
    if (!this.track || was !== this.index) this.track = new T.Track(tracks[this.index]);
    // Last lap's last place starts at the front, which is half the point of it being last.
    const half = Math.min(3, this.track.half[0] - 2.2);
    this.cars = [...this.order].reverse().map((r, i, { length }) => {
      const { s, d } = grid(i, length, { start: -5, row: 8, wide: 2, apart: 2 * half, stagger: 4 }), { ride, cond } = this.garage[r.slot];
      return P.newCar(this.track, r.id, ride, cond, s, d);
    });
    for (const r of this.racers.list) { r.gain = 0; r.finished = null; r.tried = false; r.place = 0; r.time = null; }
    this.t = 0; this.rush = false; this.turns = [];
  }

  input(id: number, i: G.Input) {
    const r = this.racers.find(id);
    if (!r) return;
    if (i.a === 'run') { const { a: _, seq, ...k } = i; r.inbox.push(seq, k); }
    else if (i.a === 'honk') {
      if (this.time - r.honked < 0.5) return;
      r.honked = this.time;
      this.events.must({ e: 'honk', id });
    } else if (this.phase.is('pick') && this.turns[0] === id && i.lap === this.lap && this.garage[i.slot]?.by === 0) {
      if (i.a === 'look') this.look = i.slot;
      else this.choose(i.slot);
    }
  }

  tick() {
    const { phase } = this, up = phase.tick();
    this.time += TICK;
    for (const r of this.racers.people) r.control = this.racers.connected(r.id) ? r.inbox.next() : P.IDLE;
    if (phase.is('grid')) { if (up) this.go(); }
    else if (phase.is('race')) this.race();
    else if (phase.is('card')) { if (up) this.startPick(); }
    else if (phase.is('pick')) { if (up) this.timeUp(); }
    else if (up) this.result ??= this.outcome();
  }
  private go() {
    this.phase.enter('race', G.LAP_LIMIT); this.t = 0;
    this.ctx.music.cue(this.lap === this.settings.laps ? 'hurry' : 'battle', undefined, generated());
  }
  private race() {
    this.t += TICK;
    const { racers: { list }, racers, phase } = this;
    for (const r of list) {
      const c = this.car(r.id);
      // A robot takes the wheel for anyone who has dropped out.
      if (c?.life === 'run' && !racers.connected(r.id)) r.control = drive(this.track, c, this.cars, this.t, isRobot(r.id) ? r.skill : 0.5);
    }
    const controls = new Map(list.map(r => [r.id, r.control]));
    for (const h of P.step(this.track, this.cars, id => controls.get(id) ?? P.IDLE, this.t, TICK)) {
      if (h.e === 'finish') racers.find(h.id)!.finished = this.t;
      this.events.add({ ...h, x: round(h.x), y: round(h.y), n: round(h.n) });
    }
    const on = list.filter(r => this.car(r.id)?.life === 'run');
    if (!this.rush && on.length && list.some(r => r.finished !== null)) this.rush = phase.hurry(G.RUSH);
    // Nobody waits long just to watch robots come in.
    if (on.length && !on.some(r => racers.connected(r.id))) phase.hurry(4);
    if (!on.length || !phase.left) this.finishLap();
  }
  /** Best first: finishers by time, then everyone else by how far they got. */
  running(): Racer[] {
    return ranked(this.racers.list.filter(r => this.car(r.id)), r => -(r.finished ?? 1e9), r => this.car(r.id)!.prog);
  }
  private finishLap() {
    const order = this.running(), last = this.lap === this.settings.laps;
    order.forEach((r, i) => {
      const c = this.car(r.id)!;
      r.place = i + 1; r.time = r.finished; r.tried = c.prog > this.track.length * G.TRIED;
      r.gain = r.tried ? G.points(r.place, order.length) : 0;
      r.score += r.gain;
      r.best = faster(r.best, r.time);
      this.garage[r.slot].cond = c.cond;
    });
    this.order = order;
    this.turns = last ? [] : G.pickOrder(order).map(r => r.id);
    if (last) { this.phase.enter('over', G.OVER); endMusic(this.ctx, this.leaders().length === 1 ? 'champ' : 'draw'); }
    else { this.phase.enter('card', G.CARD); this.ctx.music.cue('stroll'); }
  }

  private startPick() {
    this.phase.enter('pick');
    for (const g of this.garage) { g.by = 0; g.cond = Math.min(100, g.cond + this.settings.mend); }
    this.seat();
    for (const r of this.racers.list) r.slot = -1;
    this.turns = G.pickOrder(this.order).map(r => r.id);
    this.nextTurn();
  }
  private free() { return this.garage.map((_, i) => i).filter(i => !this.garage[i].by); }
  /** The best thing still going, which is also what they get if they dither. */
  private favorite() { return ranked(this.free(), i => worth(this.garage[i].ride, this.garage[i].cond))[0] ?? 0; }
  private nextTurn() {
    this.look = this.favorite();
    const [id] = this.turns;
    this.phase.left = !id ? G.SHOW : this.turns.length === 1 ? G.LAST_PICK : this.racers.connected(id) ? this.settings.pick : G.BOT_PICK;
  }
  private choose(slot: number) {
    const r = this.racers.find(this.turns[0])!;
    this.take(r, slot);
    this.events.must({ e: 'took', id: r.id, slot });
    this.turns.shift();
    this.nextTurn();
  }
  private timeUp() {
    if (this.turns.length) this.choose(this.free().includes(this.look) ? this.look : this.favorite());
    else this.nextLap();
  }
  private nextLap() {
    this.lap++; this.phase.enter('grid', G.GRID);
    this.lineUp();
  }

  standings(): Racer[] { return ranked([...this.racers.list].sort(byId), r => r.score, r => -(r.place || 99)); }
  private leaders() { return leaders(this.racers.list, r => r.score); }
  private outcome() {
    return outcome(this.leaders().map(r => r.name || 'Someone'), { win: a => `${a} gets to keep the keys!`, pair: (a, b) => `${a} and ${b} share the keys!` });
  }

  view(): G.View {
    const { phase } = this;
    return {
      time: this.time, clock: this.ctx.music.now(), phase: phase.name, left: phase.left, t: this.t, lap: this.lap, laps: this.settings.laps, track: this.index, rush: this.rush,
      cars: this.cars.map(c => ({ ...tidy(c), k: this.racers.find(c.id)?.control ?? P.IDLE })), garage: this.garage.map(g => ({ ...g, cond: Math.round(g.cond) })),
      turns: phase.is('race') ? this.running().map(r => r.id).reverse() : this.turns, look: this.look, events: this.events.take(),
      racers: this.standings().map(({ id, color, name, score, gain, place, time, best, slot, from }) => ({ id, color, name, score, gain, place, time, best, slot, from })),
    };
  }
  viewFor(id: number): G.Own { return { ack: this.racers.find(id)?.inbox.ack ?? 0 }; }
}

export const handMeDowns = G.GAME.server({ input: read, start: ctx => new HandMeDownsMatch(ctx) });
