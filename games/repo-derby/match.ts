import * as G from './rules.ts';
import * as P from './physics.ts';
import * as T from './track.ts';
import { Bot } from './bot.ts';
import { tracks } from './tracks/index.ts';
import { Inbox, type Ran } from './predict.ts';
import { COLORS, TICK } from '../../shared/protocol.ts';
import * as M from '../../shared/music.ts';
import { derbyOf } from './music.ts';
import type { Match, MatchContext, ServerGame } from '../../shared/server/match.ts';

type Player = { id: number; color: number; name: string; bot: Bot | null; truck: P.Truck; inbox: Inbox; control: P.Control; steals: number; whams: number };
const round = (n: number) => Math.round(n * 1000) / 1000;
const tidy = <O extends object>(o: O): O => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? round(v) : v])) as O;
const axis = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.max(-1, Math.min(1, v)) * 100) / 100 : 0);
/** The last song raced to, by room, so none plays twice in a row. */
const heard = new WeakMap<object, number>();

export class DerbyMatch implements Match {
  players: Player[] = [];
  settings: G.Settings;
  rules: P.Rules;
  track: T.Track;
  world: P.World;
  readonly index: number;
  phase: G.Phase = 'grid';
  left = G.GRID;
  /** Time is up, and whoever has the wreck is on their last haul. */
  last = false;
  result: string | null = null;
  private hurried = false;
  private seed = Math.floor(Math.random() * 1e8);
  private events: G.GameEvent[] = [];
  private ctx: MatchContext;

  constructor(ctx: MatchContext) {
    this.ctx = ctx;
    this.settings = ctx.settings as G.Settings;
    this.rules = G.rulesFor(this.settings);
    this.index = this.settings.track >= 0 ? this.settings.track : Math.floor(Math.random() * tracks.length);
    this.track = T.build(tracks[this.index]);
    this.world = { t: 0, trucks: [], wreck: P.newWreck() };
    P.put(this.track, this.world.wreck, G.START, 0);
    this.world.wreck.loose = -8; // nobody is expected there yet
    for (const p of ctx.players()) this.add(p.id, p.color, '', null);
    this.seatRobots();
    this.lineUp();
    while (derbyOf(this.seed) === heard.get(ctx.music)) this.seed++;
    heard.set(ctx.music, derbyOf(this.seed));
    this.ctx.music.cue('lineup', undefined, this.seed);
  }
  private find(id: number) { return this.players.find(p => p.id === id); }
  private here(p: Player) { return !!p.bot || !!this.ctx.players().find(q => q.id === p.id)?.connected; }
  private add(id: number, color: number, name: string, bot: Bot | null) {
    const p: Player = { id, color, name, bot, truck: P.newTruck(id), inbox: new Inbox(), control: P.IDLE, steals: 0, whams: 0 };
    p.truck.on = this.here(p);
    this.players.push(p); this.world.trucks.push(p.truck);
    return p;
  }
  private drop(p: Player) {
    this.park(p);
    this.players = this.players.filter(q => q !== p);
    this.world.trucks = this.world.trucks.filter(t => t !== p.truck);
  }
  /** Takes a truck off the road, leaving the wreck behind if it had it. */
  private park(p: Player) {
    if (this.world.wreck.by === p.id) P.unhook(this.track, this.world, this.rules, this.events);
    p.truck.on = false; p.control = P.IDLE; p.inbox.reset();
  }
  /** Robots take the empty seats and unused colours, and give them up again as people arrive. */
  private seatRobots() {
    const want = this.settings.bots - this.players.filter(p => !p.bot).length;
    let robots = this.players.filter(p => p.bot);
    while (robots.length > Math.max(0, want)) { const p = robots.filter(q => q.id !== this.world.wreck.by).sort((a, b) => a.truck.laps - b.truck.laps || a.truck.tow - b.truck.tow)[0] ?? robots[0]; this.drop(p); robots = robots.filter(q => q !== p); }
    if (this.phase !== 'grid') return;
    while (robots.length < want && this.players.length < 8) {
      const color = [...COLORS.keys()].find(c => !this.players.some(p => p.color === c))!, n = this.players.filter(p => p.bot).length;
      const name = G.BOTS.find(b => !this.players.some(p => p.name === b) && !this.ctx.players().some(p => p.name === b)) ?? `Robot ${n + 1}`;
      robots.push(this.add(G.ROBOT + color, color, name, new Bot(this.settings.skill, n)));
    }
  }
  private lineUp() {
    const on = this.players.filter(p => p.truck.on).sort((a, b) => (a.id * 7 + this.index) % 8 - (b.id * 7 + this.index) % 8);
    on.forEach((p, i) => { const row = Math.floor(i / 4), n = Math.min(4, on.length - row * 4); P.putTruck(this.track, p.truck, -5 - row * 7, (i % 4 - (n - 1) / 2) * 3.2); });
  }

  join(id: number, color: number) {
    const back = this.find(id);
    if (!back) {
      const twin = this.players.find(p => p.bot && p.color === color);
      if (twin) this.drop(twin);
      this.add(id, color, '', null);
      this.seatRobots();
    } else if (this.ctx.players().find(q => q.id === id)?.connected) { back.inbox.reset(); if (back.truck.on) return; }
    const p = this.find(id)!;
    p.truck.on = true;
    if (this.phase === 'grid') return this.lineUp();
    // Back in a little way behind the wreck, where they can do something about it.
    P.putTruck(this.track, p.truck, this.world.wreck.s - 60, 0);
    Object.assign(p.truck, { ghost: 2, cool: 1, held: false });
  }
  leave(id: number) { const p = this.find(id); if (p) this.park(p); }
  remove(id: number) { const p = this.find(id); if (p) this.drop(p); }

  input(id: number, data: unknown) {
    const p = this.find(id), i = data as Partial<Record<string, unknown>> | null;
    if (!p || !i || typeof i !== 'object' || i.a !== 'drive') return;
    p.inbox.push(i.seq, { dx: axis(i.dx), dy: Math.sign(axis(i.dy)), f: i.f === true, j: i.j === true });
  }

  tick() {
    this.left = Math.max(0, this.left - TICK);
    for (const p of this.players) p.control = p.bot ? P.IDLE : this.here(p) ? p.inbox.next() : P.IDLE;
    if (this.phase === 'grid') { if (!this.left) this.go(); }
    else if (this.phase === 'race') this.race();
    else if (!this.left && !this.result) this.result = this.outcome();
  }
  /** The same song, faster and harder from its next bar line. */
  private hurry() {
    this.hurried = true;
    const c = this.ctx.music.playing();
    if (c?.mode !== 'derby') return;
    const { start, from } = M.nextBar(c, this.ctx.music.now());
    this.ctx.music.cue('showdown', start, c.seed, from);
  }
  private go() { this.phase = 'race'; this.left = this.settings.time * 60; this.ctx.music.cue('derby', undefined, this.seed); }

  private race() {
    const w = this.world, by = new Map(this.players.map(p => [p.id, p]));
    for (const p of this.players) if (p.bot && p.truck.on) p.control = p.bot.next(this.track, w, p.truck, TICK);
    for (const h of P.step(this.track, w, id => by.get(id)!.control, TICK, this.rules)) {
      if (h.e === 'steal') by.get(h.id)!.steals++;
      if (h.e === 'wham') by.get(h.by!)!.whams++;
      this.say(h);
    }
    // Nobody is near it, so it is moved to where someone will be. It also never stays anywhere out of reach.
    const o = w.wreck, close = w.trucks.some(b => b.on && T.wrap(this.track, o.s - b.s) < 40);
    if (!o.by && (o.loose > P.LOOSE && !close || o.loose > P.LOOSE * 3)) { P.airlift(this.track, w); this.say({ e: 'drop', id: 0, x: o.x, y: o.y, by: 1 }); }
    if (!this.hurried && (this.left < 45 || this.players.some(p => p.truck.laps === this.settings.laps - 1 && p.truck.tow > this.track.length / 2))) this.hurry();
    if (this.players.some(p => p.truck.laps >= this.settings.laps)) return this.finish();
    if (!this.last) {
      if (this.left) return;
      // Time is up. Whoever has it may see their lap through, for as long as they keep hold of it.
      this.last = true; this.left = G.LAST_HAUL; this.holder = o.by; this.holding = this.lapsOf(o.by);
    }
    if (!this.left || !o.by || o.by !== this.holder || this.lapsOf(o.by) > this.holding) this.finish();
  }
  private holder = 0; private holding = 0;
  private lapsOf(id: number) { return this.find(id)?.truck.laps ?? 0; }
  private say(h: P.Hit) {
    if (this.events.length < 60) this.events.push(tidy(h));
  }
  private finish() {
    if (this.phase === 'over') return;
    this.phase = 'over'; this.left = G.OVER;
    const c = this.ctx.music.cue(this.leaders().length === 1 ? 'trophy' : 'deadlock', undefined, this.seed);
    this.ctx.music.cue('lobby', c.start + 4);
  }
  /** Best first: laps, then how much of the next one, then how far they towed it in all. */
  standings() { return [...this.players].sort((a, b) => b.truck.laps - a.truck.laps || Math.round(b.truck.tow - a.truck.tow) || b.truck.hauled - a.truck.hauled || a.id - b.id); }
  private leaders() { const s = this.standings(); return s.filter(p => p.truck.laps === s[0].truck.laps && Math.round(p.truck.tow - s[0].truck.tow) === 0 && Math.abs(p.truck.hauled - s[0].truck.hauled) < 1); }
  private outcome() {
    const lead = this.leaders(), name = (p: Player) => p.name || this.ctx.players().find(q => q.id === p.id)?.name || 'Someone';
    if (this.players.length === 1) return `${this.players[0].truck.laps} ${this.players[0].truck.laps === 1 ? 'lap' : 'laps'} in ${Math.floor(this.world.t / 60)}:${String(Math.floor(this.world.t % 60)).padStart(2, '0')}`;
    return lead.length === 1 ? `${name(lead[0])} gets the wreck!` : lead.length === 2 ? `${name(lead[0])} and ${name(lead[1])} split the scrap!` : 'Nobody gets the wreck!';
  }

  view(): G.View {
    const v: G.View = {
      clock: this.ctx.music.now(), phase: this.phase, left: this.left, t: this.world.t, track: this.index, last: this.last,
      trucks: this.players.map(({ truck, control }): Ran => tidy({ ...truck, ...control })), wreck: tidy(this.world.wreck),
      players: this.standings().map(p => ({ id: p.id, color: p.color, bot: p.name, laps: p.truck.laps, tow: round(p.truck.tow), steals: p.steals, whams: p.whams })),
      events: this.events,
    };
    this.events = [];
    return v;
  }
  viewFor(id: number) { return { ack: this.find(id)?.inbox.ack ?? 0 }; }
}

export const repoDerby: ServerGame = { info: G.INFO, start: ctx => new DerbyMatch(ctx) };
