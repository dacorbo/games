import * as G from './rules.ts';
import * as P from './physics.ts';
import * as T from './track.ts';
import { Bot } from './bot.ts';
import { tracks } from './tracks/index.ts';
import { read } from './input.ts';
import { TICK } from '../../shared/protocol.ts';
import { derbyOf } from './music.ts';
import type { GameMatch, ServerContext } from '../../kit/game.ts';
import { mmss, plural } from '../../kit/format.ts';
import { round, tidy } from '../../kit/math.ts';
import { Events } from '../../kit/match/events.ts';
import { NotTwice, endMusic, shift } from '../../kit/match/music.ts';
import { Phases } from '../../kit/match/phase.ts';
import { Seats } from '../../kit/match/seats.ts';
import { outcome, ranked } from '../../kit/match/standings.ts';
import { Inbox } from '../../kit/net/inbox.ts';
import { grid } from '../../kit/racing/race.ts';
import { byId, freeName, isRobot } from '../../kit/robots.ts';

type Player = { id: number; color: number; name: string; bot: Bot | null; truck: P.Truck; inbox: Inbox<P.Control>; control: P.Control; steals: number; whams: number };
/** The last song raced to, so none plays twice in a row. */
const heard = new NotTwice();

export class DerbyMatch implements GameMatch<G.View, G.Own, G.Input> {
  players: Seats<Player>;
  settings: G.Settings;
  rules: P.Rules;
  track: T.Track;
  world: P.World;
  readonly index: number;
  phase = new Phases<G.Phase>('grid', G.GRID);
  /** Time is up, and whoever has the wreck is on their last haul. */
  last = false;
  result: string | null = null;
  private hurried = false;
  private seed = Math.floor(Math.random() * 1e8);
  private events = new Events<G.GameEvent>(60);
  private ctx: ServerContext<G.Settings>;

  constructor(ctx: ServerContext<G.Settings>) {
    this.ctx = ctx;
    this.settings = ctx.settings;
    this.rules = G.rulesFor(this.settings);
    this.index = this.settings.track >= 0 ? this.settings.track : Math.floor(Math.random() * tracks.length);
    this.track = new T.Track(tracks[this.index]);
    this.world = { t: 0, trucks: [], wreck: P.newWreck() };
    P.put(this.track, this.world.wreck, G.START, 0);
    this.world.wreck.loose = -8; // nobody is expected there yet
    this.players = new Seats(ctx, (id, color) => this.newPlayer(id, color));
    // Even those who aren't connected, so they come back to a truck of their own.
    for (const p of ctx.players()) this.players.add(p.id, p.color);
    this.seatRobots();
    this.lineUp();
    while (derbyOf(this.seed) === heard.last(ctx)) this.seed++;
    heard.note(ctx, derbyOf(this.seed));
    this.ctx.music.cue('lineup', undefined, this.seed);
  }
  private newPlayer(id: number, color: number): Player {
    const { list, robots } = this.players, truck = P.newTruck(id), robot = isRobot(id);
    truck.on = this.players.here(id);
    this.world.trucks.push(truck);
    return {
      id, color, name: robot ? freeName(G.BOTS, [...list, ...this.ctx.players()].map(p => p.name)) : '', bot: robot ? new Bot(this.settings.skill, robots.length) : null,
      truck, inbox: new Inbox(P.IDLE, (next, skipped) => ({ ...next, f: next.f || skipped.f })), control: P.IDLE, steals: 0, whams: 0,
    };
  }
  private drop(p: Player) {
    this.park(p);
    this.players.drop(p);
    this.world.trucks = this.world.trucks.filter(t => t !== p.truck);
  }
  /** Takes a truck off the road, leaving the wreck behind if it had it. */
  private park(p: Player) {
    if (this.world.wreck.by === p.id) { const hits: P.Hit[] = []; P.unhook(this.track, this.world, this.rules, hits); this.events.must(...hits); }
    p.truck.on = false; p.control = P.IDLE; p.inbox.reset();
  }
  /** Robots take the empty seats and unused colours, and give them up again as people arrive. */
  private seatRobots() {
    const { players } = this, want = this.settings.bots - players.people.length;
    players.staff(this.phase.is('grid') ? want : Math.min(want, players.robots.length), {
      // The furthest behind goes first, but not with the wreck if that can be helped.
      worst: robots => ranked(robots.filter(p => p.id !== this.world.wreck.by), p => -p.truck.laps, p => -p.truck.tow)[0] ?? robots[0],
      gone: p => this.drop(p),
    });
  }
  private lineUp() {
    const on = this.players.list.filter(p => p.truck.on), spot = (p: Player) => ((isRobot(p.id) ? p.color : p.id) * 7 + this.index) % 8;
    ranked(on, p => -spot(p)).forEach((p, i) => {
      const { s, d } = grid(i, on.length, { start: -5, row: 7, wide: 4, apart: 3.2, center: true });
      P.putTruck(this.track, p.truck, s, d);
    });
  }

  join(id: number, color: number) {
    const { players } = this, back = players.find(id);
    if (!back) {
      const twin = players.robots.find(p => p.color === color);
      if (twin) this.drop(twin);
      players.add(id, color);
      this.seatRobots();
    } else if (players.connected(id)) { back.inbox.reset(); if (back.truck.on) return; }
    const p = players.find(id)!;
    p.truck.on = true;
    if (this.phase.is('grid')) return this.lineUp();
    // Back in a little way behind the wreck, where they can do something about it.
    P.putTruck(this.track, p.truck, this.world.wreck.s - 60, 0);
    Object.assign(p.truck, { ghost: 2, cool: 1, held: false });
  }
  leave(id: number) { const p = this.players.find(id); if (p) this.park(p); }
  remove(id: number) { const p = this.players.find(id); if (p) this.drop(p); }

  input(id: number, { a: _, seq, ...k }: G.Input) { this.players.find(id)?.inbox.push(seq, { ...k, dy: Math.sign(k.dy) }); }

  tick() {
    const { phase, players } = this, up = phase.tick();
    for (const p of players.list) p.control = players.connected(p.id) ? p.inbox.next() : P.IDLE;
    if (phase.is('grid')) { if (up) this.go(); }
    else if (phase.is('race')) this.race();
    else if (up) this.result ??= this.outcome();
  }
  private go() { this.phase.enter('race', this.settings.time * 60); this.ctx.music.cue('derby', undefined, this.seed); }

  private race() {
    const { world: w, phase } = this, { list } = this.players, by = new Map(list.map(p => [p.id, p]));
    for (const p of list) if (p.bot && p.truck.on) p.control = p.bot.next(this.track, w, p.truck, TICK);
    for (const h of P.step(this.track, w, id => by.get(id)!.control, TICK, this.rules)) {
      if (h.e === 'steal') by.get(h.id)!.steals++;
      if (h.e === 'wham') by.get(h.by!)!.whams++;
      this.say(h);
    }
    // Nobody is near it, so it is moved to where someone will be. It also never stays anywhere out of reach.
    const o = w.wreck, close = w.trucks.some(b => b.on && this.track.wrap(o.s - b.s) < 40);
    if (!o.by && (o.loose > P.LOOSE && !close || o.loose > P.LOOSE * 3)) { P.airlift(this.track, w); this.say({ e: 'drop', id: 0, x: o.x, y: o.y, by: 1 }); }
    // The same song, faster and harder from its next bar line.
    if (!this.hurried && (phase.left < 45 || list.some(p => p.truck.laps === this.settings.laps - 1 && p.truck.tow > this.track.length / 2))) { this.hurried = true; shift(this.ctx, 'showdown', ['derby']); }
    if (list.some(p => p.truck.laps >= this.settings.laps)) return this.finish();
    if (!this.last) {
      if (phase.left) return;
      // Time is up. Whoever has it may see their lap through, for as long as they keep hold of it.
      this.last = true; phase.left = G.LAST_HAUL; this.holder = o.by; this.holding = this.lapsOf(o.by);
    }
    if (!phase.left || !o.by || o.by !== this.holder || this.lapsOf(o.by) > this.holding) this.finish();
  }
  private holder = 0; private holding = 0;
  private lapsOf(id: number) { return this.players.find(id)?.truck.laps ?? 0; }
  private say(h: P.Hit) { this.events.add(tidy(h)); }
  private finish() {
    if (this.phase.is('over')) return;
    this.phase.enter('over', G.OVER);
    endMusic(this.ctx, this.leaders().length === 1 ? 'trophy' : 'deadlock', { seed: this.seed });
  }
  /** Best first: laps, then how much of the next one, then how far they towed it in all. */
  standings() { return [...this.players.list].sort((a, b) => b.truck.laps - a.truck.laps || Math.round(b.truck.tow - a.truck.tow) || b.truck.hauled - a.truck.hauled || byId(a, b)); }
  private leaders() { const s = this.standings(); return s.filter(p => p.truck.laps === s[0].truck.laps && Math.round(p.truck.tow - s[0].truck.tow) === 0 && Math.abs(p.truck.hauled - s[0].truck.hauled) < 1); }
  private outcome() {
    const { list } = this.players, [only] = list;
    if (list.length === 1) return `${plural(only.truck.laps, 'lap')} in ${mmss(this.world.t, Math.floor)}`;
    return outcome(this.leaders().map(p => p.name || this.players.name(p.id) || 'Someone'), { win: a => `${a} gets the wreck!`, pair: (a, b) => `${a} and ${b} split the scrap!`, tie: () => 'Nobody gets the wreck!', none: 'Nobody gets the wreck!' });
  }

  view(): G.View {
    return {
      clock: this.ctx.music.now(), phase: this.phase.name, left: this.phase.left, t: this.world.t, track: this.index, last: this.last,
      trucks: this.players.list.map(({ truck, control }) => tidy({ ...truck, ...control })), wreck: tidy(this.world.wreck),
      players: this.standings().map(p => ({ id: p.id, color: p.color, bot: p.name, laps: p.truck.laps, tow: round(p.truck.tow), steals: p.steals, whams: p.whams })),
      events: this.events.take(),
    };
  }
  viewFor(id: number): G.Own { return { ack: this.players.find(id)?.inbox.ack ?? 0 }; }
}

export const repoDerby = G.GAME.server({ input: read, start: ctx => new DerbyMatch(ctx) });
