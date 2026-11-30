import * as G from './rules.ts';
import * as P from './physics.ts';
import { think } from './bot.ts';
import { read } from './input.ts';
import { TICK } from '../../shared/protocol.ts';
import { plural } from '../../kit/format.ts';
import type { GameMatch, ServerContext } from '../../kit/game.ts';
import { clamp, tidy } from '../../kit/math.ts';
import { Events } from '../../kit/match/events.ts';
import { countIn, endMusic, shift } from '../../kit/match/music.ts';
import { Phases } from '../../kit/match/phase.ts';
import { Seats } from '../../kit/match/seats.ts';
import { leaders, outcome, ranked } from '../../kit/match/standings.ts';
import { Inbox } from '../../kit/net/inbox.ts';
import { byId } from '../../kit/robots.ts';

type Seat = P.Body & { color: number; score: number; inbox: Inbox<P.Control>; k: P.Control };

export class AcornRushMatch implements GameMatch<G.View, G.Own, G.Input> {
  seats: Seats<Seat>;
  acorns: G.Acorn[] = [];
  phase = new Phases<G.Phase>('ready', G.READY);
  time = 0;
  result: string | null = null;
  private made = 0;
  private events = new Events<G.Event>();
  private ctx: ServerContext<G.Settings>;

  constructor(ctx: ServerContext<G.Settings>) {
    this.ctx = ctx;
    this.seats = new Seats(ctx, (id, color): Seat => ({ ...P.newBody(id, this.freeSlot()), color, score: 0, inbox: new Inbox(P.IDLE), k: P.IDLE }), G.NAMES);
    this.seats.addPeople();
    this.seats.staff(ctx.settings.robots);
    this.grow();
    countIn(ctx, G.READY);
  }
  private freeSlot() { for (let n = 0; ; n++) if (!this.seats.list.some(s => s.slot === n)) return n; }
  private grow() {
    while (this.acorns.length < this.ctx.settings.acorns) this.drop({ x: 2.5 + Math.random() * (P.W - 5), y: 2 + Math.random() * (P.H - 4) });
  }
  private drop({ x, y }: P.Spot) { this.acorns.push({ id: ++this.made, x: clamp(x, 0.5, P.W - 0.5), y: clamp(y, 0.5, P.H - 0.5) }); }

  input(id: number, { seq, ...k }: G.Input) { this.seats.find(id)?.inbox.push(seq, k); }
  /** Someone back gets their seat, and counts their controls from the start. Someone new takes over the robot doing worst, if there is one. */
  join(id: number, color: number) {
    const s = this.seats.find(id) ?? this.seats.newcomer(id, color, robots => ranked(robots, r => -r.score)[0]);
    s.inbox.reset();
  }
  /** Nothing to do: whoever isn't connected is driven by a robot until they are back. */
  leave() {}
  remove(id: number) {
    const s = this.seats.find(id);
    if (!s) return;
    if (this.ctx.settings.robots) this.seats.vacate(s); else this.seats.drop(s);
  }

  tick() {
    const { phase } = this, up = phase.tick();
    this.time += TICK;
    if (phase.is('ready')) { if (up) phase.enter('play', this.ctx.settings.minutes * 60); return; }
    if (phase.is('over')) { if (up) this.result = this.headline(); return; }
    this.play();
    if (phase.left <= G.HURRY) shift(this.ctx, 'hurry', ['battle']);
    if (up) { phase.enter('over', G.OVER); endMusic(this.ctx, this.winners().length === 1 ? 'champ' : 'draw'); }
  }
  private play() {
    const { list } = this.seats;
    // Everyone's controls are used up even if a robot is driving, so nothing old is waiting when they are back.
    for (const s of list) { const k = s.inbox.next(); s.k = this.seats.connected(s.id) ? k : think(this.squirrel(s), list.map(q => this.squirrel(q)), this.acorns); }
    for (const h of P.step(list, id => this.seats.find(id)!.k, TICK)) {
      if (h.e === 'dash') { this.events.add(h); continue; }
      const to = this.seats.find(h.to)!, lost = to.carry > 0;
      if (lost) { to.carry--; this.drop({ x: to.x - Math.sign(to.vx) * 1.2, y: to.y - Math.sign(to.vy) * 1.2 }); }
      this.events.add({ ...h, lost });
    }
    for (const s of list) {
      const got = s.carry < P.MOST && this.acorns.find(a => P.apart(a, s) < P.REACH);
      if (got) { s.carry++; this.acorns = this.acorns.filter(a => a !== got); this.events.add({ e: 'pick', id: s.id, x: s.x, y: s.y, n: s.carry }); }
      const at = P.home(s.slot);
      if (s.carry && P.apart(s, at) < P.DOOR) { s.score += s.carry; this.events.add({ e: 'home', id: s.id, ...at, n: s.carry }); s.carry = 0; }
    }
    this.grow();
  }
  private winners() { return leaders(this.seats.list, s => s.score); }
  private headline() {
    const { list } = this.seats;
    if (list.length === 1) return `${plural(list[0].score, 'acorn')} gathered`;
    if (!list.some(s => s.score)) return 'Nobody gathered anything!';
    return outcome(this.winners().map(s => this.seats.name(s.id)));
  }

  private squirrel({ inbox: _, k, ...s }: Seat): G.Squirrel { return { ...s, ...k }; }
  view(): G.View {
    return {
      time: this.time, clock: this.ctx.music.now(), phase: this.phase.name, left: this.phase.left,
      players: [...this.seats.list].sort(byId).map(s => tidy(this.squirrel(s))), acorns: this.acorns.map(a => tidy(a)), events: this.events.take(),
    };
  }
  viewFor(id: number): G.Own { return { ack: this.seats.find(id)?.inbox.ack ?? 0 }; }
}

export const acornRush = G.GAME.server({ input: read, start: ctx => new AcornRushMatch(ctx) });
