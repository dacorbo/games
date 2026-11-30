import * as G from './rules.ts';
import * as P from './physics.ts';
import * as R from './robot.ts';
import * as T from './track.ts';
import { tracks } from './tracks/index.ts';
import { Inbox } from './predict.ts';
import { COLORS, TICK } from '../../shared/protocol.ts';
import { SONGS } from '../../shared/music.ts';
import type { Match, MatchContext, ServerGame } from '../../shared/server/match.ts';

type Player = { id: number; color: number; score: number; gain: number; inbox: Inbox; called: number; told: number };
type Rig = {
  id: number; color: number; seats: [number, number]; flip: number; body: P.Car; s: number; prog: number; best: number; stuck: number;
  lap: number; done: number | null; place: number; auto: number; sight: number; mist: number; splats: number[]; spray: number; wipe: number;
  cool: Record<G.Gadget, number>; said: G.Said | null; mood: R.Mood; notes: R.Notes; wrong: number; control: P.Control; yell: number;
};
type Wild = P.Hazard & { s: number; side: number; dir: number; flee: number };

const round = (n: number, by = 1000) => Math.round(n * by) / by;
const axis = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? round(Math.max(-1, Math.min(1, v)), 100) : 0);
const roll = (n: number) => Math.floor(Math.random() * n);
function shuffle<V>(a: V[]): V[] { for (let i = a.length - 1; i > 0; i--) { const j = roll(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const tidy = (c: P.Car): P.Car => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, typeof v === 'number' ? round(v, 10000) : v])) as P.Car;

export class BackseatMatch implements Match {
  settings: G.Settings;
  track!: T.Track;
  index = -1;
  players: Player[] = [];
  cars: Rig[] = [];
  hazards: Wild[] = [];
  closed: number[] = [];
  phase: G.Phase = 'grid';
  race = 1; left = G.GRID; t = 0; time = 0; rain = 0; rush = false;
  result: string | null = null;
  private spare: { kind: P.HazardKind }[] = [];
  private events: G.GameEvent[] = [];
  private nextId = 1; private ticks = 0; private wet = 0; private says = 0;
  private ctx: MatchContext;

  constructor(ctx: MatchContext) {
    this.ctx = ctx;
    this.settings = ctx.settings as G.Settings;
    for (const p of ctx.players()) this.players.push(this.newPlayer(p.id, p.color, 0));
    this.setUp();
  }

  private newPlayer(id: number, color: number, score: number): Player { return { id, color, score, gain: 0, inbox: new Inbox(), called: -9, told: -1 }; }
  private find(id: number) { return this.players.find(p => p.id === id); }
  private connected(id: number) { return !!id && !!this.ctx.players().find(p => p.id === id)?.connected; }
  carOf(id: number) { return id ? this.cars.find(c => c.seats.includes(id)) : undefined; }
  /** Who is in each seat this lap. 0 is a robot. */
  driver(c: Rig) { return c.seats[(c.lap - 1 + c.flip) % 2]; }
  nav(c: Rig) { return c.seats[(c.lap + c.flip) % 2]; }
  private get skill() { return this.settings.robots; }

  // ---- setting up a race ----
  private setUp() {
    const pick = this.settings.track >= 0 ? this.settings.track : (this.index < 0 ? roll(tracks.length) : (this.index + 1 + roll(tracks.length - 1)) % tracks.length);
    const mirror = this.settings.mirror < 0 ? Math.random() < 0.5 : !!this.settings.mirror;
    this.index = pick; this.track = T.build(tracks[pick], mirror);
    this.phase = 'grid'; this.left = G.GRID; this.t = 0; this.rush = false; this.events = []; this.wet = 12 + roll(20); this.rain = 0;
    for (const p of this.players) { p.gain = 0; p.inbox.reset(); p.told = -1; }
    // People first, in pairs; robots fill what is left. Whoever is away keeps a seat until they are gone for good.
    const order = [...this.players].sort((a, b) => a.id - b.id);
    if (!this.settings.pairs) shuffle(order);
    const n = Math.max(this.settings.cars, Math.ceil(order.length / 2)), used = new Set<number>();
    this.cars = Array.from({ length: n }, (_, id) => {
      const a = order[id * 2], b = order[id * 2 + 1];
      const color = [a?.color, b?.color].find(c => c !== undefined && !used.has(c)) ?? [2, 1, 0, 5, 3, 7, 4, 6].find(c => !used.has(c) && !order.some(p => p.color === c)) ?? COLORS.findIndex((_, c) => !used.has(c));
      used.add(color);
      return this.newRig(id, color, [a?.id ?? 0, b?.id ?? 0]);
    });
    // Grid places are drawn from a hat.
    shuffle([...this.cars]).forEach((c, i) => {
      const s = -7 - 5 * i, p = T.spot(this.track, s), side = i % 2 ? 2.1 : -2.1;
      c.body = P.newCar(c.id, p.x + p.ty * side, p.y - p.tx * side, Math.atan2(p.tx, p.ty), p.z);
      c.s = T.mod(s, this.track.length); c.prog = c.best = s; c.place = i + 1;
    });
    this.hazards = []; this.spare = []; this.closed = [];
    const kinds: P.HazardKind[] = ['oil', 'cow', 'mud', 'cones', 'oil', 'cow'];
    for (let i = 0; i < this.settings.hazards; i++) this.spare.push({ kind: kinds[i % kinds.length] });
    while (this.spare.length && this.scatter()) { /* as many as fit */ }
    this.track.strips.forEach((_, i) => { if (i && Math.random() < 0.4) this.gate(i, true); });
    this.ctx.music.cue('stroll');
  }
  private newRig(id: number, color: number, seats: [number, number]): Rig {
    return { id, color, seats, flip: (this.race - 1) % 2, body: P.newCar(id), s: 0, prog: 0, best: 0, stuck: 0, lap: 1, done: null, place: id + 1, auto: 0, sight: this.settings.fog, mist: 0, splats: [], spray: 0, wipe: 0, cool: { horn: 0, wipers: 0, nitro: 0, anchor: 0 }, said: null, mood: R.newMood(), notes: R.newNotes(), wrong: 0, control: P.IDLE, yell: 0 };
  }
  /** How far the nearest car is from a spot on the lap. */
  private clear(s: number) { return Math.min(...this.cars.map(c => Math.abs(T.gap(c.s, s, this.track.length)))); }
  /** Puts one spare hazard somewhere nobody can see. False if there was no room. */
  private scatter(): boolean {
    const next = this.spare[0], L = this.track.length;
    if (!next) return false;
    for (let i = 0; i < 30; i++) {
      const s = 45 + Math.random() * (L - 75), side = (Math.random() * 2 - 1) * 3;
      if (this.clear(s) < 75 || this.hazards.some(h => Math.abs(T.gap(h.s, s, L)) < 24) || this.track.pads.some(p => Math.abs(T.gap(T.locate(this.track, p.x, p.y)!.s, s, L)) < 12)) continue;
      this.spare.shift();
      this.hazards.push({ id: this.nextId++, kind: next.kind, s, side, dir: Math.random() < 0.5 ? 1 : -1, flee: 0, x: 0, y: 0 });
      this.place(this.hazards.at(-1)!);
      return true;
    }
    return false;
  }
  private place(h: Wild) { const p = T.spot(this.track, h.s); h.x = round(p.x + p.ty * h.side); h.y = round(p.y - p.tx * h.side); }
  private gate(lane: number, shut: boolean) {
    this.closed = this.closed.filter(l => l !== lane);
    this.hazards = this.hazards.filter(h => h.id !== 1e6 + lane);
    if (!shut) return;
    // Far enough in to be out of the way, near enough to be a nasty surprise.
    const pts = this.track.strips[lane].pts as T.Sample[], main = { ...this.track, strips: [this.track.strips[0]] };
    const p = pts.find(q => T.locate(main, q.x, q.y)!.off > 6) ?? pts[Math.floor(pts.length / 2)];
    this.closed.push(lane);
    this.hazards.push({ id: 1e6 + lane, kind: 'bales', x: round(p.x), y: round(p.y), s: -1e4, side: 0, dir: 0, flee: 0 });
  }

  // ---- people ----
  join(id: number, color: number) {
    let p = this.find(id);
    if (p) { p.inbox.reset(); p.told = -1; }
    else {
      p = this.newPlayer(id, color, this.players.length ? Math.min(...this.players.map(q => q.score)) : 0);
      this.players.push(p);
    }
    let c = this.carOf(id);
    if (!c) {
      // A robot gives up its seat: one beside a person if there is one. There is always a seat, as there are at least four cars.
      const free = this.cars.filter(q => q.seats.includes(0));
      c = free.find(q => q.seats.some(s => s)) ?? free.sort((a, b) => a.place - b.place).at(-1);
      if (c) c.seats[c.seats.indexOf(0)] = id;
    }
    if (c && this.phase === 'race' && this.driver(c) === id) c.auto = Math.max(c.auto, G.SWAP);
  }
  leave(id: number) { this.find(id)?.inbox.reset(); }
  remove(id: number) {
    this.players = this.players.filter(p => p.id !== id);
    const c = this.carOf(id);
    if (c) c.seats[c.seats.indexOf(id)] = 0;
  }

  input(id: number, data: unknown) {
    const p = this.find(id), i = data as Partial<Record<string, unknown>> | null, c = this.carOf(id);
    if (!p || !c || !i || typeof i !== 'object') return;
    const driving = this.driver(c) === id;
    if (i.a === 'drive' && driving) p.inbox.push(i.seq, { dx: axis(i.dx), dy: axis(i.dy), f: i.f === true });
    else if (driving) return;
    else if (i.a === 'use' && typeof i.gadget === 'string' && (G.GADGETS as readonly string[]).includes(i.gadget)) this.use(c, i.gadget as G.Gadget);
    else if (i.a === 'call' && typeof i.call === 'string' && Object.hasOwn(G.CALLS, i.call) && this.time - p.called > 0.2) {
      p.called = this.time;
      const call = i.call as G.Call, now = this.time, m = c.mood;
      this.say(c, G.CALLS[call]);
      // A robot driver does as it is told.
      if (call === 'left' || call === 'right') { m.side = call === 'left' ? -3.4 : 3.4; m.until = now + 1.6; }
      else if (call === 'slow' || call === 'look') { m.pace = 0.6; m.paceUntil = now + 1.3; }
      else if (call === 'go') { m.pace = 1.12; m.paceUntil = now + 1.8; m.until = 0; }
      else if (call === 'lane') m.lane = this.nextLane(c);
    }
  }
  private say(c: Rig, text: string) { c.said = { text, at: this.time, n: ++this.says }; }
  private nextLane(c: Rig) {
    for (let l = 1; l < this.track.strips.length; l++) { const d = T.gap(c.s, T.ends(this.track, l).from, this.track.length); if (d > 0 && d < 110) return l; }
    return 0;
  }

  use(c: Rig, g: G.Gadget): boolean {
    const b = c.body;
    if (this.phase !== 'race' || c.done !== null || c.cool[g] > 0 || (g === 'nitro' && b.nitro < 1) || (g === 'anchor' && b.v < 8)) return false;
    c.cool[g] = G.COOLDOWN[g];
    this.events.push({ e: g, id: c.id, x: b.x, y: b.y });
    const ahead = (x: number, y: number, reach: number, wide: number) => {
      const dx = x - b.x, dy = y - b.y, f = dx * Math.sin(b.m) + dy * Math.cos(b.m), s = dx * Math.cos(b.m) - dy * Math.sin(b.m);
      return f > -1 && f < reach && Math.abs(s) < wide ? (s >= 0 ? 1 : -1) : 0;
    };
    if (g === 'horn') {
      for (const o of this.cars) if (o !== c && o.body.ghost <= 0) { const way = ahead(o.body.x, o.body.y, G.HORN_REACH, 4); if (way) { o.body.kx += Math.cos(b.m) * way * 8; o.body.ky -= Math.sin(b.m) * way * 8; o.body.drift = 0; } }
      for (const h of this.hazards) if (h.kind === 'cow' && Math.hypot(h.x - b.x, h.y - b.y) < G.COW_REACH && ahead(h.x, h.y, G.COW_REACH, 14)) { if (!h.flee) this.events.push({ e: 'moo', id: c.id, x: h.x, y: h.y }); h.flee = h.side >= 0 ? 1 : -1; }
    } else if (g === 'wipers') { c.mist = 0; c.splats = []; c.wipe = G.WIPE; }
    else if (g === 'nitro') { b.nitro -= 1; b.boost = Math.max(b.boost, G.NITRO); }
    else { b.anchor = G.ANCHOR; b.drift = 0; b.boost = 0; }
    return true;
  }

  // ---- running ----
  tick() {
    this.time += TICK; this.ticks++;
    this.left = Math.max(0, this.left - TICK);
    for (const c of this.cars) {
      const id = this.driver(c), k = this.connected(id) ? this.find(id)!.inbox.next() : null;
      const own = k && c.auto <= 0 && c.done === null;
      c.control = own ? k : R.drive(this.track, c.body, c.mood, c.sight, c.done !== null ? 0 : id ? 1 : this.skill, this.time);
      if (c.mood.lane) { const e = T.ends(this.track, c.mood.lane); if (T.gap(e.to, c.s, this.track.length) > 0 && T.gap(e.to, c.s, this.track.length) < 60) c.mood.lane = 0; }
    }
    if (this.phase === 'grid') { if (!this.left) this.go(); }
    else if (this.phase === 'race') this.run();
    else if (this.phase === 'card') { if (!this.left) { this.race++; this.setUp(); } }
    else if (!this.left && !this.result) this.result = this.outcome();
  }
  private go() {
    this.phase = 'race'; this.left = G.LIMIT * this.settings.laps; this.t = 0;
    this.ctx.music.cue('battle', undefined, roll(1e6) * SONGS + SONGS - 1); // always a generated song
  }
  private run() {
    this.t += TICK;
    this.weather();
    const lead = Math.max(...this.cars.map(c => c.prog));
    for (const c of this.cars) c.body.wind = this.settings.catchUp && c.done === null ? round(0.06 * Math.min(1, Math.max(0, (lead - c.prog - 12) / 160))) : 0;
    const by = new Map(this.cars.map(c => [c.id, c]));
    for (const h of P.step(this.track, this.cars.map(c => c.body), id => by.get(id)!.control, this.hazards, TICK)) this.hit(by.get(h.id)!, h);
    for (const c of this.cars) this.follow(c);
    this.cars.filter(c => c.done === null).sort((a, b) => b.prog - a.prog).forEach((c, i, l) => { c.place = this.cars.length - l.length + i + 1; });
    if (this.ticks % 6 === 0) for (const c of this.cars) if (c.done === null) this.robots(c);
    this.roam();
    const racing = this.cars.filter(c => c.done === null && c.seats.some(id => this.connected(id)));
    if (!this.rush && racing.length && this.cars.some(c => c.done !== null)) { this.rush = true; this.left = Math.min(this.left, G.RUSH); }
    if (!racing.length || !this.left) this.finishRace();
  }
  private hit(c: Rig, h: P.Hit) {
    if (this.events.length < 120) this.events.push({ ...h, x: round(h.x), y: round(h.y) });
    if (h.e === 'mud') this.splat(c, 3);
    const w = this.hazards.find(q => q.id === h.n);
    if (h.e === 'cow' && w) { w.flee = w.side >= 0 ? 1 : -1; this.events.push({ e: 'moo', id: c.id, x: w.x, y: w.y }); }
    if (h.e === 'cones' && w) this.lift(w);
  }
  private splat(c: Rig, n: number) { for (let i = 0; i < n; i++) c.splats.push(roll(1000)); c.splats = c.splats.slice(-7); }
  private lift(h: Wild) { this.hazards = this.hazards.filter(q => q !== h); this.spare.push({ kind: h.kind }); }
  /** Where a car has got to, and what that means for it. */
  private follow(c: Rig) {
    const L = this.track.length, b = c.body, w = T.locate(this.track, b.x, b.y)!, d = T.gap(c.s, w.s, L);
    if (Math.abs(d) < 30) { c.s = w.s; c.prog += d; }
    for (const g of G.GADGETS) c.cool[g] = Math.max(0, c.cool[g] - TICK);
    c.auto = Math.max(0, c.auto - TICK);
    c.wrong = Math.sin(b.m) * w.tx + Math.cos(b.m) * w.ty < -0.3 && b.v > 2 ? c.wrong + TICK : 0;
    // What the driver can see: the fog, less whatever has misted up, more just after a wipe.
    c.wipe = Math.max(0, c.wipe - TICK);
    c.mist = c.wipe ? 0 : Math.min(1, c.mist + TICK / G.MIST * (1 + this.rain));
    const sight = this.settings.fog * (1 - G.MIST_LOSS * c.mist) * (c.wipe ? G.WIPE_SIGHT : 1);
    c.sight += (sight - c.sight) * 0.06;
    // Muck flies up from the car in front, worse when it is wet.
    c.spray = b.draft ? c.spray + TICK * (1 + this.rain) : 0;
    if (c.spray > 2) { c.spray = 0; this.splat(c, 1); }
    if (c.done !== null) return;
    if (c.prog > c.best + 0.5) { c.best = c.prog; c.stuck = 0; } else c.stuck += TICK;
    if (c.stuck > G.RESCUE && b.v < 6 || w.off > 20) {
      const at = T.locate({ ...this.track, strips: [this.track.strips[0]] }, b.x, b.y)!;
      Object.assign(b, { ...P.newCar(c.id, at.cx, at.cy, Math.atan2(at.tx, at.ty), at.z), nitro: b.nitro, ghost: 2, safe: 2, v: 6 });
      c.stuck = 0; c.best = c.prog; c.mood.lane = 0;
      this.events.push({ e: 'rescue', id: c.id, x: b.x, y: b.y });
    }
    if (c.prog < c.lap * L) return;
    if (c.lap >= this.settings.laps) {
      c.done = round(this.t); c.place = this.cars.filter(q => q.done !== null).length;
      this.events.push({ e: 'finish', id: c.id });
      return;
    }
    c.lap++; c.auto = G.SWAP; c.mood = R.newMood(); c.notes = R.newNotes(); c.said = null;
    for (const id of c.seats) { const p = this.find(id); if (p) { p.inbox.reset(); p.told = -1; } }
    this.events.push({ e: 'swap', id: c.id });
    if (c.lap === this.settings.laps && this.cars.every(q => q.lap <= c.lap) && this.cars.filter(q => q.lap === c.lap).length === 1) this.ctx.music.cue('hurry');
  }
  /** Robot navigators, and a robot's share of a person's car. */
  private robots(c: Rig) {
    const nav = this.nav(c), b = c.body, now = this.time, driver = this.driver(c), people = c.seats.some(id => this.connected(id));
    if (this.connected(nav)) return;
    // With nobody to tell, a robot pair still isn't perfect.
    const a = R.advise(this.track, b, c.s, this.hazards, this.closed, c.notes, now, c.mood, this.connected(driver));
    if (a) {
      if (people) this.say(c, a.text);
      if (!this.connected(driver) && Math.random() < [0.6, 0.8, 0.95][this.skill]) {
        if (a.side !== undefined) { c.mood.side = a.side; c.mood.until = now + 1.9; }
        if (a.lane) c.mood.lane = a.lane;
      }
    }
    const front = (o: Rig, reach: number) => { const dx = o.body.x - b.x, dy = o.body.y - b.y, f = dx * Math.sin(b.m) + dy * Math.cos(b.m); return f > 1 && f < reach && Math.abs(dx * Math.cos(b.m) - dy * Math.sin(b.m)) < 3; };
    const straight = [6, 14, 24, 36, 48].every(d => Math.abs(T.bend(this.track, c.s + d)) < 1 / 55);
    if (c.cool.wipers <= 0 && (c.mist > 0.55 || c.splats.length > 3)) this.use(c, 'wipers');
    if (c.cool.horn <= 0 && (this.hazards.some(h => h.kind === 'cow' && !h.flee && Math.abs(h.side) < 5 && T.gap(c.s, h.s, this.track.length) > 8 && T.gap(c.s, h.s, this.track.length) < 34) || Math.random() < 0.15 && this.cars.some(o => o !== c && front(o, 12)))) this.use(c, 'horn');
    if (straight && b.nitro >= 1 && b.boost <= 0 && b.v > 8 && Math.random() < 0.15) this.use(c, 'nitro');
    if (c.cool.anchor <= 0 && b.v > 21 && [10, 16].some(d => P.cornering(T.bend(this.track, c.s + d)) < 17.8) && Math.random() < 0.3) this.use(c, 'anchor');
  }
  private weather() {
    if (!this.settings.rain) return;
    this.wet -= TICK;
    if (this.wet < -30) this.wet = 25 + roll(25);
    this.rain = Math.max(0, Math.min(1, this.rain + (this.wet < 0 ? TICK : -TICK) / 4));
  }
  /** The world keeps changing, so last lap's map is never enough. */
  private roam() {
    for (const h of [...this.hazards]) if (h.kind === 'cow') {
      if (h.flee) { h.side += h.flee * 9 * TICK; if (Math.abs(h.side) > 8) { this.lift(h); continue; } }
      else { h.side += h.dir * 0.9 * TICK; if (Math.abs(h.side) > 4) h.dir = -Math.sign(h.side); }
      this.place(h);
    }
    if (this.ticks % 30 === 0) this.scatter();
    if (this.ticks % 180 === 0) {
      const far = this.hazards.filter(h => h.kind !== 'bales' && this.clear(h.s) > 100);
      if (far.length) this.lift(far[roll(far.length)]);
      const lane = 1 + roll(Math.max(1, this.track.strips.length - 1)), e = lane < this.track.strips.length && T.ends(this.track, lane);
      if (e && this.cars.every(c => T.gap(e.from, c.s, this.track.length) < -80 || T.gap(e.to, c.s, this.track.length) > 5)) this.gate(lane, Math.random() < 0.4);
    }
  }

  // ---- results ----
  standings() { return [...this.cars].sort((a, b) => (a.done ?? 1e9) - (b.done ?? 1e9) || b.prog - a.prog); }
  private finishRace() {
    this.standings().forEach((c, i) => {
      c.place = i + 1;
      for (const id of c.seats) { const p = this.find(id); if (p) { p.gain = G.points(c.place, this.cars.length); p.score += p.gain; } }
    });
    const last = this.race >= this.settings.races;
    this.phase = last ? 'over' : 'card'; this.left = last ? G.OVER : G.CARD;
    if (last) {
      const c = this.ctx.music.cue(this.winners().length > 2 ? 'draw' : 'champ');
      this.ctx.music.cue('lobby', c.start + 4);
    } else this.ctx.music.cue('stroll');
  }
  private winners() { const best = Math.max(0, ...this.players.map(p => p.score)); return this.players.filter(p => p.score === best); }
  private outcome() {
    const name = (id: number) => this.ctx.players().find(p => p.id === id)?.name ?? '';
    const crews = this.cars.filter(c => c.seats.some(id => id));
    if (crews.length <= 1) {
      const c = crews[0], place = c?.place ?? 0;
      if (this.settings.races > 1) { const n = this.players[0]?.score ?? 0; return `${n} ${n === 1 ? 'point' : 'points'} from ${this.settings.races} races`; }
      return !c ? 'Nobody made it home' : place === 1 ? `${c.seats.filter(id => id).map(name).join(' and ')} beat the robots!` : `${['', '', '2nd', '3rd'][place] ?? `${place}th`} of ${this.cars.length}`;
    }
    const names = this.winners().map(p => name(p.id)).filter(Boolean);
    return names.length === 1 ? `${names[0]} wins!` : names.length === 2 ? `${names[0]} and ${names[1]} win!` : `${names.length}-way tie!`;
  }

  // ---- what people are told ----
  /** Nothing here may say where anything is: drivers get it too. */
  view(): G.View {
    const v: G.View = {
      time: round(this.time), clock: this.ctx.music.now(), phase: this.phase, left: round(this.left), t: round(this.t), race: this.race, races: this.settings.races, laps: this.settings.laps, track: this.index, theme: this.track.def.theme, tip: this.track.def.tip, rain: round(this.rain, 100), rush: this.rush,
      cars: this.cars.map(c => ({ id: c.id, color: c.color, pair: [...c.seats], driver: this.driver(c), nav: this.nav(c), lap: c.lap, place: c.place, done: c.done })),
      players: [...this.players].sort((a, b) => b.score - a.score || a.id - b.id).map(p => ({ id: p.id, color: p.color, score: p.score, gain: p.gain, car: this.carOf(p.id)?.id ?? -1 })),
    };
    this.shown = this.events; this.events = [];
    return v;
  }
  private shown: G.GameEvent[] = [];
  private tail = -1; private tailed = -9;
  /** The people's car furthest back, which shows no other driver anything they haven't already passed. */
  private rearmost(): Rig | undefined {
    const crews = this.cars.filter(c => c.seats.some(id => id)), out = crews.filter(c => c.done === null);
    const was = out.find(c => c.id === this.tail);
    // Two cars trading places shouldn't make the picture flicker.
    if (was && this.time - this.tailed < 2) return was;
    const last = (out.length ? out : crews).sort((a, b) => a.prog - b.prog)[0];
    if (last && last.id !== this.tail) { this.tail = last.id; this.tailed = this.time; }
    return last;
  }
  viewFor(id: number): G.Own {
    // Spectators get one driver's view, or a second screen would show a driver the map.
    const p = this.find(id), c = p ? this.carOf(id) : this.rearmost();
    if (!c) return null;
    const b = c.body, t = this.track, see = (x: number, y: number, extra = 0) => T.inSight(b.x, b.y, b.m, c.sight + extra, x, y);
    const shared = {
      car: c.id, sight: round(c.sight, 100), mist: round(c.mist, 100), splats: c.splats, wipe: round(c.wipe, 100), nitro: round(b.nitro, 100), cool: Object.fromEntries(G.GADGETS.map(g => [g, round(c.cool[g], 100)])) as Record<G.Gadget, number>,
      swap: c.lap < this.settings.laps ? Math.max(0, Math.round(c.lap * t.length - c.prog)) : null, wrong: c.wrong > 0.7, auto: c.done !== null ? 99 : round(c.auto, 100), said: c.said && this.time - c.said.at < 2 ? c.said : null,
    };
    if (!p || this.driver(c) === id) return {
      ...shared, role: 'driver', ack: p?.inbox.ack ?? 0, me: tidy(b), length: t.length, count: t.strips[0].pts.length,
      road: T.glimpse(t, b.x, b.y, b.m, c.sight), pads: t.pads.filter(q => see(q.x, q.y)), marks: t.marks.filter(q => see(q.x, q.y)),
      rivals: this.cars.filter(o => o !== c && see(o.body.x, o.body.y)).map(o => ({ ...tidy(o.body), wind: 0, nitro: 0, charge: 0 })),
      hazards: this.hazards.filter(h => see(h.x, h.y)).map(({ id, kind, x, y }) => ({ id, kind, x, y })),
      events: this.shown.filter(e => e.id === c.id || 'by' in e && e.by === c.id || 'x' in e && see(e.x, e.y)),
    };
    const own: G.NavView = {
      ...shared, role: 'nav', speed: round(b.v, 10), closed: this.closed, events: this.shown,
      cars: this.cars.map(o => ({ id: o.id, x: round(o.body.x, 100), y: round(o.body.y, 100), m: round(o.body.m, 100), v: round(o.body.v, 10), boost: o.body.boost > 0 })),
      hazards: this.hazards.map(({ id, kind, x, y }) => ({ id, kind, x: round(x, 10), y: round(y, 10) })),
    };
    // The map itself only when they have just sat down with it.
    const turn = this.race * 100 + c.lap;
    if (p.told !== turn) { p.told = turn; own.chart = T.chart(t); }
    return own;
  }
}

export const backseatDrivers: ServerGame = { info: G.INFO, start: ctx => new BackseatMatch(ctx) };
