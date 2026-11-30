import * as C from './course.ts';
import * as G from './rules.ts';
import * as P from './physics.ts';
import { steer } from './bot.ts';
import { courses } from './courses/index.ts';
import { Inbox, type Ran } from './predict.ts';
import { COLORS, MAX_PLAYERS, TICK } from '../../shared/protocol.ts';
import { SONGS } from '../../shared/music.ts';
import type { Match, MatchContext, ServerGame } from '../../shared/server/match.ts';

type Player = G.PlayerView & { car: P.Car; inbox: Inbox; control: P.Control; finished: number | null; order: number; honked: number };
const round = (n: number) => Math.round(n * 1000) / 1000;
const rounded = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? round(v) : v])) as T;
const axis = (v: unknown) => (v === 1 || v === -1 ? v : 0);
const NOWHERE = C.build(courses[0]);
function shuffle<T>(list: readonly T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export class DustMatch implements Match {
  players: Player[] = [];
  settings: G.Settings;
  course!: C.Course;
  world: P.World = { cars: [], coffins: [] };
  phase: G.Phase = 'grid';
  race = 1; left = G.FIRST_GRID; t = 0; time = 0;
  rush = false;
  result: string | null = null;
  readonly order: number[];
  private names: string[] = [];
  private events: G.GameEvent[] = [];
  private arrivals = 0;
  private nextBot = -1;
  private ctx: MatchContext;

  constructor(ctx: MatchContext) {
    this.ctx = ctx;
    this.settings = ctx.settings as G.Settings;
    const all = shuffle(courses.map((_, i) => i)), first = this.settings.course;
    this.order = first >= 0 ? [first, ...all.filter(i => i !== first)] : all;
    for (const p of ctx.players()) this.join(p.id, p.color);
    this.lineUp();
    this.ctx.music.cue('stroll');
  }
  get index() { return this.order[(this.race - 1) % this.order.length]; }
  private find(id: number) { return this.players.find(p => p.id === id); }
  private connected(p: Player) { return p.bot || !!this.ctx.players().find(q => q.id === p.id)?.connected; }
  private get rules() { return G.physicsRules(this.settings); }

  private add(id: number, color: number, bot: boolean, name = ''): Player {
    // Newcomers start level with last place.
    const score = this.players.length ? Math.min(...this.players.map(p => p.score)) : 0;
    const p: Player = { id, name, color, score, gain: 0, bot, place: 0, cargo: '', time: null, raced: false, deceased: '', best: null, car: { ...P.newCar(id, NOWHERE, 0, 0), life: 'out' }, inbox: new Inbox(), control: P.IDLE, finished: null, order: 0, honked: -9 };
    this.players.push(p);
    return p;
  }
  join(id: number, color: number) {
    const back = this.find(id);
    if (back) { back.inbox.reset(); back.control = P.IDLE; back.car.ghost = false; return; }
    this.add(id, color, false);
    if (this.phase === 'grid' && this.course) this.lineUp();
  }
  leave(id: number) {
    const p = this.find(id);
    if (!p) return;
    p.car.ghost = true; p.control = P.IDLE; p.inbox.reset();
  }
  remove(id: number) {
    const p = this.find(id);
    if (!p) return;
    this.players = this.players.filter(q => q !== p);
    this.unload(p);
  }
  /** Takes a hearse off the course. Its own coffin goes with it unless someone else has that, and anyone else's is left behind. */
  private unload(p: Player) {
    this.world.cars = this.world.cars.filter(c => c !== p.car);
    const held = this.world.coffins.find(f => f.by === p.id);
    if (held && held.id !== p.id) { const hits: P.Hit[] = []; P.drop(this.course, this.world, p.car, hits); }
    this.world.coffins = this.world.coffins.filter(f => f.id !== p.id || f.by && f.by !== p.id);
  }

  /** Hired drivers make up the numbers, and step aside for people. */
  private staff() {
    const people = this.players.filter(p => !p.bot && this.connected(p)).length, want = Math.max(0, Math.min(MAX_PLAYERS, this.settings.fill) - people);
    const seats = this.ctx.players();
    let bots = this.players.filter(p => p.bot);
    // A color a person now has is theirs.
    for (const b of bots) if (seats.some(s => s.color === b.color)) b.color = this.freeColor(b);
    while (bots.length > want) { const b = bots.pop()!; this.players = this.players.filter(p => p !== b); }
    while (bots.length < want && this.players.length < MAX_PLAYERS) {
      const name = shuffle(G.DRIVERS.filter(n => !bots.some(b => b.name === n)))[0];
      const b = this.add(this.nextBot--, 0, true, name);
      b.color = this.freeColor(b);
      bots = [...bots, b];
    }
  }
  private freeColor(b: Player) {
    const used = [...this.ctx.players().map(p => p.color), ...this.players.filter(p => p.bot && p !== b).map(p => p.color)];
    return Math.max(0, COLORS.findIndex((_, i) => !used.includes(i)));
  }
  /** Everyone with a connection lines up, whoever is doing worst a little ahead. */
  private lineUp() {
    this.staff();
    this.course = C.build(courses[this.index]);
    if (this.names.length < MAX_PLAYERS * 2) this.names = shuffle(G.DECEASED);
    const on = this.players.filter(p => this.connected(p)), standing = this.standings().filter(p => on.includes(p)), seats = this.race === 1 ? shuffle(on) : standing.reverse();
    this.world = { cars: [], coffins: [] };
    this.arrivals = 0;
    for (const p of this.players) {
      p.gain = 0; p.finished = null; p.order = 0;
      const n = seats.indexOf(p);
      p.car = P.newCar(p.id, this.course, C.START - Math.floor(Math.max(0, n) / C.LANES) * 6.5, [1, 2, 0, 3][Math.max(0, n) % C.LANES]);
      if (n < 0) { p.car.life = 'out'; p.car.coffin = 0; continue; }
      p.car.safe = 4;
      p.deceased = this.names.pop()!;
      this.world.cars.push(p.car);
      this.world.coffins.push(P.newCoffin(p.id));
    }
  }
  /** Best first. Ties go to whoever did better in the latest race. */
  standings(): Player[] {
    const place = (p: Player) => (p.place && p.raced ? p.place : 99);
    return [...this.players].sort((a, b) => b.score - a.score || place(a) - place(b) || a.id - b.id);
  }

  input(id: number, data: unknown) {
    const p = this.find(id), i = data as Partial<Record<string, unknown>> | null;
    if (!p || p.bot || !i || typeof i !== 'object') return;
    if (i.a === 'run') p.inbox.push(i.seq, { dx: axis(i.dx), dy: axis(i.dy), f: i.f === true });
    else if (i.a === 'horn' && this.time - p.honked > 0.8 && this.events.length < 80) { p.honked = this.time; this.events.push({ e: 'horn', id }); }
  }
  tick() {
    this.time += TICK;
    this.left = Math.max(0, this.left - TICK);
    for (const p of this.players) {
      if (p.bot) p.control = this.phase === 'race' ? steer(this.course, this.world, p.car, G.SKILL[this.settings.skill], this.t) : P.IDLE;
      else p.control = this.connected(p) ? p.inbox.next() : P.IDLE;
    }
    if (this.phase === 'grid') { if (!this.left) this.go(); }
    else if (this.phase === 'race') this.racing();
    else if (this.phase === 'card') { if (!this.left) this.next(); }
    else if (!this.left && !this.result) this.result = this.outcome();
  }
  private go() {
    this.phase = 'race'; this.left = G.LIMIT; this.t = 0; this.rush = false;
    const seed = Math.floor(Math.random() * 1e6) * SONGS + SONGS - 1; // always a generated song
    this.ctx.music.cue(this.race === this.settings.races && this.race > 1 ? 'hurry' : 'battle', undefined, seed);
  }
  private racing() {
    this.t += TICK;
    const controls = new Map(this.players.map(p => [p.id, p.control]));
    for (const h of P.step(this.course, this.world, id => controls.get(id) ?? P.IDLE, TICK, this.rules)) {
      if (h.e === 'finish') this.arrive(this.find(h.id)!);
      if (this.events.length < 80) this.events.push(rounded(h));
    }
    this.sexton();
    const still = this.players.filter(p => p.car.life === 'run' && this.connected(p) && !p.bot), bots = this.players.filter(p => p.car.life === 'run' && p.bot);
    if (!this.rush && this.players.some(p => p.finished !== null) && this.left > G.RUSH) { this.rush = true; this.left = G.RUSH; }
    // Nobody waits long for the hired help.
    if (!still.length && bots.length && this.left > 6 && this.players.some(p => !p.bot)) { this.rush = true; this.left = 6; }
    // A moment for the last one in to see how they did.
    if (!still.length && !bots.length) this.left = Math.min(this.left, 1.5);
    if (!this.left) this.finish();
  }
  private arrive(p: Player) { p.finished = this.t; p.order = ++this.arrivals; }
  /** Carries a coffin that has lain too long on ahead of somebody with none: whoever it belongs to, or else the last. */
  private sexton() {
    for (const f of this.world.coffins) {
      if (f.by || f.t < G.SEXTON) continue;
      const need = this.world.cars.filter(c => c.life === 'run' && !c.ghost && (!c.coffin || c.id === f.id)), c = need.find(q => q.id === f.id) ?? need.sort((a, b) => a.x - b.x)[0];
      if (!c || f.x > c.x && f.x - c.x < G.AHEAD + 30) continue;
      const x = Math.min(this.course.length - 12, c.x + G.AHEAD);
      if (x < c.x + 12) continue;
      Object.assign(f, { x, lane: c.to, v: 0, vz: 0, z: C.height(this.course, x, c.to) + 4, t: P.MOURN });
      this.events.push({ e: 'sexton', coffin: f.id });
    }
  }
  /** Who came where: everyone who arrived, then everyone else by how far they got. */
  private finish() {
    const order = this.players.filter(p => p.car.life !== 'out').sort((a, b) => (a.order || 99) - (b.order || 99) || b.car.x - a.car.x || a.id - b.id), last = this.race >= this.settings.races;
    for (const p of this.players) { p.raced = order.includes(p); p.place = 0; p.time = null; p.gain = 0; p.cargo = ''; }
    order.forEach((p, i) => {
      p.place = i + 1; p.time = p.finished;
      p.cargo = p.finished === null ? 'late' : !p.car.coffin ? 'none' : p.car.coffin === p.id ? 'own' : 'wrong';
      p.gain = G.points(p.place, p.cargo);
      p.score += p.gain;
      if (p.time !== null && p.cargo === 'own') p.best = Math.min(p.best ?? Infinity, p.time);
    });
    this.phase = last ? 'over' : 'card'; this.left = last ? G.OVER : G.CARD;
    if (last) {
      const c = this.ctx.music.cue(this.leaders().length === 1 ? 'champ' : 'draw');
      this.ctx.music.cue('lobby', c.start + 4);
    } else this.ctx.music.cue('stroll');
  }
  private next() {
    this.race++; this.phase = 'grid'; this.left = G.GRID; this.t = 0;
    this.lineUp();
  }
  private leaders() { const best = Math.max(...this.players.map(p => p.score)); return this.players.filter(p => p.score === best); }
  private name(p: Player) { return p.bot ? p.name : this.ctx.players().find(q => q.id === p.id)?.name ?? 'Someone'; }
  private outcome() {
    const names = this.leaders().map(p => this.name(p));
    return names.length === 1 ? `${names[0]} is the finest undertaker in town!` : names.length === 2 ? `${names[0]} and ${names[1]} go into business together!` : `${names.length}-way tie!`;
  }

  view(): G.View {
    const cars = this.world.cars.map(c => rounded({ ...c, ...(this.find(c.id)?.control ?? P.IDLE) })) as Ran[];
    const view: G.View = {
      time: this.time, clock: this.ctx.music.now(), phase: this.phase, left: this.left, t: this.t, race: this.race, races: this.settings.races, course: this.index,
      cars, coffins: this.world.coffins.map(rounded), rush: this.rush, events: this.events,
      players: this.standings().map(({ id, name, color, score, gain, bot, place, cargo, time, raced, deceased, best }) => ({ id, name, color, score, gain, bot, place, cargo, time, raced, deceased, best })),
    };
    this.events = [];
    return view;
  }
  viewFor(id: number) { return { ack: this.find(id)?.inbox.ack ?? 0 }; }
}

export const dustToDust: ServerGame = { info: G.INFO, start: ctx => new DustMatch(ctx) };
