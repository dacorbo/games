import * as G from './rules.ts';
import * as K from './protocol.ts';
import * as P from './physics.ts';
import { Inbox } from './inbox.ts';
import { Crew } from './robot.ts';
import { MEMORY, pickSpawn, type Past } from './spawns.ts';
import { MAPS, worldOf } from './maps/index.ts';
import { inZone, type World } from './world.ts';
import { COLORS, SPECTATOR, TICK } from '../../shared/protocol.ts';
import { LEAD, SONGS } from '../../shared/music.ts';
import type { Match, MatchContext, ServerGame } from '../../shared/server/match.ts';

/** Ticks that others are drawn behind, so balls are tested against where everyone was then. */
export const REWIND = 6;
const HURRY = 30;

type Spot = { x: number; y: number; z: number; crouch: boolean };
export type Player = {
  id: number; color: number; /** A robot's name, or ''. */ bot: string; team: number; splats: number; outs: number;
  /** Ticks held on the hill modes. */
  held: number;
  alive: boolean; away: boolean;
  hurt: number; life: number; shield: number; back: number; by: number;
  body: P.Body; marker: P.Marker; inbox: Inbox;
  yaw: number; pitch: number;
  /** Where they were at the end of the last few ticks of this life, latest last. */
  trail: Spot[];
  fired: boolean;
  /** Left while in play, so this life is waiting for them. */
  kept: boolean;
};
type Flying = P.Ball & { view: K.BallView; team: number; c: number };
type Fresh<T> = T extends { id: number } ? Omit<T, 'id'> : never;

export class FieldMatch implements Match {
  players: Player[] = [];
  readonly settings: G.Settings;
  readonly map: number;
  readonly world: World;
  readonly teams: boolean;
  readonly onHill: boolean;
  phase: K.Phase = 'ready';
  ticks = 0;
  left = G.ticks(G.COUNTDOWN);
  balls: Flying[] = [];
  /** Splats, or ticks held, by team. They outlast whoever earned them. */
  tally: [number, number] = [0, 0];
  hill: K.Hill = { by: null, state: 'empty', holders: [] };
  result: string | null = null;
  /** It started with someone alone and no robots, so there is nothing to forfeit. */
  readonly roam: boolean;
  private crew: Crew | null = null;
  private headline = '';
  private won: string[] = [];
  private events: K.GameEvent[] = [];
  private eventId = 0; private ballId = 0;
  private paint: K.Paint[] = []; private feed: K.Splat[] = [];
  private newPaint = 0; private newFeed = 0; private seen = 0;
  private full = true; private hurried = false;
  private outs: (Past & { tick: number })[] = []; private used: (Past & { tick: number })[] = [];
  private ctx: MatchContext;
  private rnd: () => number;

  constructor(ctx: MatchContext, world?: World, rnd: () => number = Math.random) {
    this.ctx = ctx; this.rnd = rnd;
    this.settings = ctx.settings as G.Settings;
    this.map = this.settings.map >= 0 ? this.settings.map : Math.floor(rnd() * MAPS.length);
    this.world = world ?? worldOf(this.map);
    this.teams = G.isTeams(this.settings.mode);
    this.onHill = G.isHill(this.settings.mode);
    const who = ctx.players().filter(p => p.connected), order = [...who.keys()];
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const first = rnd() < 0.5 ? 0 : 1;
    const robots = G.robotsFor(this.settings, who.length);
    this.roam = who.length === 1 && !robots;
    const team = who.map((_, i) => this.teams ? (order.indexOf(i) + first) % 2 : G.SOLO);
    this.players = who.map((p, i) => this.make(p.id, p.color, team[i]));
    const names = [...G.ROBOTS];
    for (let i = 1; i <= robots; i++) {
      const p = this.make(-i, this.spare(), this.teams ? this.smaller() : G.SOLO);
      p.bot = names.splice(Math.floor(rnd() * names.length), 1)[0];
      this.players.push(p);
    }
    if (robots) this.crew = new Crew(this, rnd);
    for (const p of this.players) if (p.bot) order.push(this.players.indexOf(p));
    for (const i of order) this.spawn(this.players[i]);
    const seed = Math.floor(Math.random() * 1e6) * SONGS + SONGS - 1; // always a generated song
    const c = ctx.music.cue('countdown', ctx.music.now() + LEAD, seed);
    ctx.music.cue('battle', c.start + G.COUNTDOWN, seed);
  }

  private make(id: number, color: number, team: number): Player {
    return { id, color, bot: '', team, splats: 0, outs: 0, held: 0, alive: false, away: false, hurt: 0, life: 0, shield: 0, back: 0, by: 0, body: P.newBody(0, 0, 0), marker: P.newMarker(), inbox: new Inbox(), yaw: 0, pitch: 0, trail: [], fired: false, kept: false };
  }
  find(id: number) { return this.players.find(p => p.id === id); }
  private say(e: Fresh<K.GameEvent>) { this.events.push({ ...e, id: ++this.eventId } as K.GameEvent); }

  join(id: number, color: number) {
    this.full = true;
    let p = this.find(id);
    if (!p) {
      const seat = this.seat();
      p = this.make(id, color, seat ? seat.team : this.teams ? this.smaller() : G.SOLO);
      if (seat) this.drop(seat);
      this.players.push(p);
      // Colours are the room's to give out, so a robot wearing theirs changes.
      for (const q of this.players) if (q.bot && q.color === color) q.color = this.spare();
    }
    p.inbox.reset();
    p.away = false;
    // A second tab takes over as they are. Leaving while out doesn't bring anyone back sooner.
    if (p.kept) { p.alive = true; p.kept = false; p.trail = []; this.holders(); } // just as they were, so leaving is no way out of trouble
    else if (!p.alive && !p.back && this.phase !== 'over') this.spawn(p);
  }
  /** A colour nobody wears, for a robot. */
  private spare() { const worn = [...this.ctx.players(), ...this.players].map(p => p.color), free = COLORS.findIndex((_, i) => !worn.includes(i)); return free < 0 ? 0 : free; }
  /** The robot a newcomer takes over from, if there is no room for them otherwise or they would make the teams uneven. */
  private seat(): Player | undefined {
    const n = (t: number, f: (p: Player) => boolean = () => true) => this.players.filter(p => p.team === t && f(p)).length, robots = this.players.filter(p => p.bot), even = this.teams && n(0) === n(1);
    if (this.players.length < G.MOST && !even) return;
    const people = (p: Player) => n(p.team, q => !q.bot);
    return robots.sort((a, b) => (this.teams ? n(b.team) - n(a.team) || people(a) - people(b) : 0) || a.splats - b.splats)[0];
  }
  private drop(p: Player) {
    this.players = this.players.filter(q => q !== p);
    if (!this.teams && this.hill.by === p.id) this.hill.by = null;
  }
  private smaller() {
    const n = (t: number, on: (p: Player) => boolean) => this.players.filter(p => p.team === t && on(p)).length;
    const d = n(0, () => true) - n(1, () => true) || n(0, p => !p.away) - n(1, p => !p.away) || this.tally[0] - this.tally[1];
    return d < 0 ? G.RED : d > 0 ? G.BLUE : Math.floor(this.rnd() * 2);
  }
  leave(id: number) {
    const p = this.find(id);
    if (!p) return;
    p.away = true; p.inbox.reset();
    if (p.alive) { p.alive = false; p.kept = true; }
    if (this.phase !== 'over') this.holders();
  }
  remove(id: number) {
    const p = this.find(id);
    if (!p) return;
    this.drop(p);
    if (this.phase === 'over') return;
    this.holders();
    const people = this.players.filter(q => !q.bot), foes = this.teams ? new Set(this.players.map(q => q.team)).size > 1 : this.players.length > 1;
    if (!people.length || !foes && !this.roam) this.finish();
  }
  watch() { this.full = true; }

  input(id: number, data: unknown) {
    const p = this.find(id), i = data as Partial<Record<string, unknown>> | null;
    if (p && !p.away && i && typeof i === 'object' && i.a === 'run') p.inbox.push(i.k);
  }

  private spawn(p: Player) {
    const on = this.players.filter(q => q.alive && q !== p), mate = (q: Player) => this.teams && q.team === p.team;
    const past = (l: (Past & { tick: number })[]) => l.map(o => ({ ...o, ago: (this.ticks - o.tick) * TICK })).filter(o => o.ago < MEMORY);
    this.outs = past(this.outs); this.used = past(this.used);
    const s = pickSpawn(this.world, p.team, { enemies: on.filter(q => !mate(q)).map(q => q.body), friends: on.filter(mate).map(q => q.body), outs: this.outs, used: this.used }, this.rnd);
    this.used.push({ x: s.x, y: s.y, z: s.z, ago: 0, tick: this.ticks });
    p.alive = true; p.life++; p.hurt = 0; p.back = 0; p.shield = G.ticks(G.SHIELD);
    p.body = P.newBody(s.x, s.y, s.z); p.body.ground = true;
    p.marker = P.newMarker(); p.trail = [];
    p.yaw = s.yaw; p.pitch = 0;
    this.say({ e: 'back', on: p.id, at: [s.x, s.y, s.z] });
  }

  tick() {
    this.ticks++;
    this.left = Math.max(0, this.left - 1);
    const shots: Flying[] = [];
    this.crew?.tick();
    for (const p of this.players) this.run(p, shots);
    if (this.phase === 'ready') { if (!this.left) { this.phase = 'play'; this.left = G.ticks(this.settings.minutes * 60); } }
    else if (this.phase === 'play') this.play(shots);
    else if (!this.left && !this.result) this.result = this.headline;
  }
  private run(p: Player, shots: Flying[]) {
    if (p.away) return;
    for (const { seq, k } of p.bot ? this.crew!.steps(p) : p.inbox.next()) {
      if (seq) { p.yaw = k.yaw; p.pitch = k.pitch; }
      if (this.phase !== 'play' || !p.alive) continue;
      P.step(this.world, p.body, k);
      const loading = p.marker.reload > 0;
      if (P.trigger(p.marker, k)) shots.push(this.shoot(p, k, seq));
      if (!loading && p.marker.reload > 0) this.say({ e: 'reload', by: p.id });
    }
  }
  private shoot(p: Player, k: K.Control, seq: number): Flying {
    const b = P.fire(p.body, k, p.id, seq);
    p.shield = 0; p.fired = true;
    const view: K.BallView = { b: ++this.ballId, by: p.id, seq, tick: this.ticks, at: [K.mm(b.x), K.mm(b.y), K.mm(b.z)], v: [K.mm(b.vx), K.mm(b.vy), K.mm(b.vz)] };
    this.say({ e: 'shot', ...view });
    this.crew?.hear(p);
    return { ...b, view, team: p.team, c: this.teams ? p.team : p.color };
  }

  private play(shots: Flying[]) {
    for (const p of this.players) {
      if (p.back && !--p.back && !p.away) this.spawn(p);
      if (!p.alive) continue;
      p.trail.push({ x: p.body.x, y: p.body.y, z: p.body.z, crouch: p.body.crouch });
      if (p.trail.length > REWIND + 1) p.trail.shift();
    }
    this.fly();
    this.balls.push(...shots);
    for (const p of this.players) if (p.shield && !p.away) p.shield--;
    if (this.onHill) this.hold();
    const goal = G.goalOf(this.settings);
    if (!this.left || goal && this.tops().some(n => n >= goal)) this.finish();
    else if (!this.hurried && this.left <= G.ticks(HURRY)) { this.hurried = true; this.ctx.music.cue('hurry'); }
  }

  private fly() {
    const targets = this.players.filter(p => p.alive).map(p => ({ id: p.id, ...p.trail[0] }));
    const still: Flying[] = [];
    for (const b of this.balls) {
      const hit = P.stepBall(this.world, b, targets.filter(t => t.id !== b.view.by));
      if (!hit) { still.push(b); continue; }
      if (hit === 'gone') { this.say({ e: 'gone', b: b.view.b }); continue; }
      const at: K.Vec = [K.mm(hit.x), K.mm(hit.y), K.mm(hit.z)], n: K.Vec = [K.mm(hit.nx), K.mm(hit.ny), K.mm(hit.nz)];
      if (hit.on === null) {
        const paint: K.Paint = { b: b.view.b, by: b.view.by, c: b.c, at, n };
        this.paint.push(paint); this.newPaint++;
        if (this.paint.length > G.PAINT_KEPT) this.paint.shift();
        this.say({ e: 'paint', ...paint });
      } else if (this.strike(b, this.find(hit.on)!, at, n)) targets.splice(targets.findIndex(t => t.id === hit.on), 1);
    }
    this.balls = still;
  }
  /** True if it put them out. */
  private strike(b: Flying, p: Player, at: K.Vec, n: K.Vec): boolean {
    const mate = this.teams && b.team === p.team, safe = p.shield > 0 || mate && !this.settings.friendly;
    if (!safe) p.hurt++;
    const left = this.settings.hits - p.hurt, by = b.view.by;
    this.say({ e: 'hit', b: b.view.b, by, on: p.id, at, n, left, ...(safe ? { safe: 1 as const } : {}) });
    if (safe || left > 0) { if (!safe) this.crew?.hurt(p, this.find(by)); return false; }
    p.alive = false; p.outs++; p.by = by; p.back = G.ticks(this.settings.respawn);
    this.outs.push({ x: p.body.x, y: p.body.y, z: p.body.z, ago: 0, tick: this.ticks });
    this.feed.push({ by, on: p.id }); this.newFeed++;
    if (this.feed.length > G.FEED_KEPT) this.feed.shift();
    this.say({ e: 'out', by, on: p.id });
    if (!mate) {
      const q = this.find(by);
      if (q) q.splats++;
      if (this.teams && !this.onHill) this.tally[b.team]++;
    }
    return true;
  }

  /** Who is on the hill now. */
  private holders() {
    if (!this.onHill) return;
    const on = this.players.filter(p => p.alive && inZone(this.world.zone, p.body.x, p.body.y, p.body.z));
    this.hill.holders = [...new Set(on.map(p => this.teams ? p.team : p.id))].sort((a, b) => a - b);
    this.hill.state = !this.hill.holders.length ? 'empty' : this.hill.holders.length > 1 ? 'contested' : 'held';
    return on;
  }
  private hold() {
    const on = this.holders()!, h = this.hill;
    if (h.state !== 'held') return;
    if (h.by !== h.holders[0]) { h.by = h.holders[0]; this.say({ e: 'hill', by: h.by }); }
    for (const p of on) p.held++;
    if (this.teams) this.tally[h.by]++;
  }

  scoreOf(p: Player) { return this.onHill ? Math.floor(p.held * TICK + 1e-6) : p.splats; }
  get teamScores(): [number, number] { return this.onHill ? this.tally.map(n => Math.floor(n * TICK + 1e-6)) as [number, number] : [...this.tally]; }
  private tops() { return this.teams ? this.teamScores : this.players.map(p => this.scoreOf(p)); }
  private finish() {
    this.phase = 'over'; this.left = G.ticks(G.OVER);
    for (const b of this.balls) this.say({ e: 'gone', b: b.view.b });
    this.balls = [];
    const won = this.won = this.winners();
    this.headline = won.length === 1 ? `${won[0]} owns Saturday!` : won.length === 2 ? `${won[0]} and ${won[1]} share Saturday!` : won.length ? `${won.length}-way tie!` : 'Nobody is left.';
    const c = this.ctx.music.cue(won.length === 1 ? 'champ' : 'draw');
    this.ctx.music.cue('lobby', c.start + 4);
  }
  /** By score, unless only one side is still here. */
  private winners(): string[] {
    const who = this.ctx.players(), on = this.players.filter(p => p.bot || who.some(q => q.id === p.id)), here = this.teams ? [0, 1].filter(t => on.some(p => p.team === t)) : [...this.players.keys()].filter(i => on.includes(this.players[i]));
    const score = this.tops(), best = Math.max(...here.map(i => score[i]));
    return here.filter(i => score[i] === best).map(i => this.teams ? G.TEAM_NAMES[i] : this.players[i].bot || who.find(p => p.id === this.players[i].id)!.name);
  }

  view(): K.View {
    const players = this.players.map((p): K.PlayerView => {
      const b = p.body;
      let f = p.away ? K.AWAY : 0;
      if (p.alive) f |= K.ALIVE | (b.crouch ? K.CROUCHED : 0) | (p.marker.reload ? K.RELOADING : 0) | (p.shield ? K.SHIELDED : 0) | (b.ground ? K.GROUNDED : 0) | (b.climb ? K.CLIMBING : 0) | (p.fired ? K.FIRING : 0) | (b.wade ? K.WADING : 0);
      return { id: p.id, ...(p.bot ? { bot: p.bot } : {}), color: p.color, team: p.team, score: this.scoreOf(p), splats: p.splats, outs: p.outs, hurt: p.hurt, f, life: p.life, ...(p.alive ? { p: [K.mm(b.x), K.mm(b.y), K.mm(b.z), K.mm(p.yaw), K.mm(p.pitch)] as K.PlayerView['p'] } : {}) };
    });
    const view: K.View = { tick: this.ticks, clock: this.ctx.music.now(), phase: this.phase, left: K.mm(this.left * TICK), map: this.map, mode: this.settings.mode, players, events: this.events };
    if (this.teams) view.teams = this.teamScores;
    if (this.phase === 'over') view.won = this.won;
    if (this.onHill) view.hill = { ...this.hill };
    // As it was before this view's events, which everyone gets anyway.
    if (this.full) view.full = {
      last: this.eventId - this.events.length,
      paint: this.paint.slice(0, Math.max(0, this.paint.length - this.newPaint)),
      balls: this.balls.filter(b => b.view.tick <= this.seen).map(b => b.view),
      feed: this.feed.slice(0, Math.max(0, this.feed.length - this.newFeed)),
    };
    for (const p of this.players) p.fired = false;
    this.events = []; this.full = false; this.newPaint = this.newFeed = 0; this.seen = this.ticks;
    return view;
  }
  viewFor(id: number): K.Own {
    const p = id === SPECTATOR ? undefined : this.find(id);
    if (!p) return { ack: 0 };
    if (p.alive) return { ack: p.inbox.ack, me: { ...p.body, ...p.marker }, life: p.life, shield: p.shield };
    return { ack: p.inbox.ack, ...(p.back ? { back: p.back, by: p.by } : {}) };
  }
}

export const saturdayField: ServerGame = { info: G.INFO, start: ctx => new FieldMatch(ctx) };
