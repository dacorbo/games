import { randomInt } from 'node:crypto';
import * as G from './rules.ts';
import * as M from './mine.ts';
import * as P from './physics.ts';
import * as V from './sight.ts';
import { Brain, KINDS } from './bot.ts';
import { Inbox } from './predict.ts';
import { read } from './input.ts';
import { COLORS, SPECTATOR, TICK } from '../../shared/protocol.ts';
import type { GameMatch, ServerContext } from '../../kit/game.ts';
import { Events } from '../../kit/match/events.ts';
import { endMusic, generated } from '../../kit/match/music.ts';
import { Phases } from '../../kit/match/phase.ts';
import { Seats } from '../../kit/match/seats.ts';
import { leaders, outcome, placeOf, ranked } from '../../kit/match/standings.ts';
import { round, seeded, shuffle } from '../../kit/math.ts';
import { isRobot } from '../../kit/robots.ts';

export type Miner = {
  id: number; color: number; claim: number; body: P.Body; inbox: Inbox; control: P.Control & { dyn: boolean };
  known: Uint8Array; delta: Set<number>; fresh: boolean; lookAt: [number, number, number];
  events: Events<G.GameEvent>; noise: G.Noise[]; digging: number; sticks: number; dynHeld: boolean;
  aboard: boolean; boardedAt: number; safeAt: number; fullAt: number; brain: Brain | null; quiet: number;
  banked: number; gain: number; stolen: number; cuts: number; missed: number; best: number; trips: number;
};
export type Item = { id: number; kind: number; x: number; y: number; vx: number; vy: number; by: number; lock: number; from: number; rest: boolean };
type Stick = { x: number; y: number; vy: number; left: number; by: number };
const MAX_ITEMS = 500;
/** What someone has been told since their last view is kept to this many. */
const MOST = 60;
/** Seconds without a word from someone's browser before a bot drives for them. */
const QUIET = 2;

export class CageMatch implements GameMatch<G.View, G.Own, G.Input> {
  readonly settings: G.Settings;
  readonly mine: M.Mine;
  readonly seats: Seats<Miner>;
  items: Item[] = [];
  sticks: Stick[] = [];
  /** A trip's clock runs on while its cage goes up. */
  readonly phase = new Phases<G.Phase>('intro', G.INTRO);
  time = 0; trip = 1;
  cage = { state: 'parked' as G.CageState, floor: M.SKY, left: 0, cut: [] as number[] };
  water: number;
  result: string | null = null;
  private verdict = '';
  /** For the tuning harness. */
  stats = { weights: [] as [weight: number, limit: number][], spills: 0, steals: 0, cuts: 0, rammed: 0, taken: 0, dug: 0 };
  private cutValue = 0;
  readonly events = new Events<G.GameEvent>();
  ticks = 0;
  private report: G.Report | null = null;
  private nextKind: number;
  version = 0;
  private spectators = true;
  private told = new Set<number>();
  private ctx: ServerContext<G.Settings>;
  private rnd: () => number;

  /** Only tests and tuning give a seed. From one, anybody could work the whole mountain out. */
  constructor(ctx: ServerContext<G.Settings>, seed?: number) {
    const secret = () => randomInt(2 ** 32) / 2 ** 32;
    this.ctx = ctx; this.rnd = seed === undefined ? secret : seeded(seed ^ 0x5bd1e995);
    this.settings = ctx.settings;
    const people = ctx.players().filter(p => p.connected), n = Math.min(COLORS.length, Math.max(1, people.length, this.settings.fill));
    this.mine = M.generate(seed ?? secret, n, this.settings.trips, this.settings.ore);
    this.water = this.mine.H;
    this.nextKind = Math.floor(this.rnd() * KINDS.length);
    this.seats = new Seats<Miner>(ctx, (id, color) => this.newMiner(id, color), G.BOTS);
    this.seats.addPeople();
    while (this.miners.length < n) this.seats.addRobot();
    const claims = shuffle(this.mine.starts, this.rnd);
    this.miners.forEach((m, i) => { m.claim = claims[i]; m.body.x = m.claim + 0.5; });
    ctx.music.cue('stroll');
  }
  private newMiner(id: number, color: number): Miner {
    const { W, H, cells } = this.mine, known = new Uint8Array(W * H).fill(M.UNKNOWN);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (M.built(this.mine, x, y)) known[y * W + x] = cells[y * W + x];
    return {
      id, color, claim: -1, body: P.newBody(this.mine.cx + 0.5 + (this.rnd() - 0.5) * 12, M.SKY - P.HH), inbox: new Inbox(), control: { ...P.IDLE, dyn: false },
      known, delta: new Set(), fresh: true, lookAt: [0, 0, -1], events: new Events(MOST), noise: [], digging: 0, sticks: this.settings.dynamite, dynHeld: false,
      aboard: false, boardedAt: 0, safeAt: -99, fullAt: -9, brain: isRobot(id) ? new Brain(this.nextKind++ % KINDS.length, this.rnd) : null, quiet: 0,
      banked: 0, gain: 0, stolen: 0, cuts: 0, missed: 0, best: 0, trips: 0,
    };
  }
  get miners(): readonly Miner[] { return this.seats.list; }
  find(id: number) { return this.seats.find(id); }
  get last() { return this.trip === this.settings.trips; }
  get stop() { return this.mine.stops[Math.min(this.trip, this.mine.stops.length) - 1]; }
  get limit() { return G.limit(Math.max(1, this.miners.length), this.trip, this.settings.trips, this.settings.cage); }
  aboard() { return this.miners.filter(m => m.aboard).sort((a, b) => a.boardedAt - b.boardedAt || a.id - b.id); }
  weight() { return this.miners.reduce((w, m) => w + (m.aboard ? G.PERSON + P.load(m.body) : 0), 0); }

  join(id: number, color: number) {
    const back = this.find(id);
    if (back) { back.inbox.reset(); back.quiet = 0; back.fresh = true; back.brain = null; back.events.take(); back.noise = []; back.dynHeld = false; return; }
    this.told.delete(id);
    if (this.phase.is('over')) return;
    // They take over the bot that has banked least, or start at the surface.
    if (!this.seats.robots.length && this.miners.length >= COLORS.length) return;
    this.seats.newcomer(id, color, r => leaders(r, m => -m.banked)[0], (m, from) => { this.hand(m, from); m.brain = null; m.quiet = 0; });
  }
  /** Gives a seat's new owner everything in the old one's name. */
  private hand(m: Miner, from: number) {
    const { id } = m;
    for (const i of this.items) { if (i.by === from) i.by = id; if (i.from === from) i.from = id; }
    for (const s of this.sticks) if (s.by === from) s.by = id;
    this.cage.cut = this.cage.cut.map(c => (c === from ? id : c));
    Object.assign(m, { fresh: true, inbox: new Inbox(), events: new Events(MOST), noise: [], dynHeld: false, control: { ...P.IDLE, dyn: false } });
  }
  /** A bot drives for them until they are back. */
  leave(id: number) { const m = this.find(id); if (m) m.inbox.reset(); }
  remove(id: number) {
    const m = this.find(id);
    if (!m || this.phase.is('over')) return; // they stay in the ledger
    if (this.miners.length <= this.settings.fill) { this.seats.vacate(m, (_, from) => this.hand(m, from)); m.brain ??= new Brain(this.nextKind++ % KINDS.length, this.rnd); return; }
    // What a rider had is left where the cage was.
    if (m.body.ride) m.body.y = this.stop - P.HH;
    this.scatter(m, m.body.cart.splice(0), 0);
    this.seats.drop(m);
    this.cage.cut = this.cage.cut.filter(c => c !== id);
  }
  watch() { this.spectators = true; }

  input(id: number, i: G.Input) {
    const m = this.find(id);
    if (!m || !this.phase.is('play') || i.seq < 1) return;
    m.quiet = 0;
    m.inbox.push(i);
  }

  tick() {
    if (this.result) return;
    this.time += TICK; this.ticks++;
    const up = this.phase.tick();
    if (this.phase.is('intro')) { if (up) this.begin(); return; }
    if (this.phase.is('over')) { if (up) this.result = this.verdict; return; }
    this.runCage();
    if (this.phase.is('over')) return;
    const env = this.env();
    this.miners.forEach((m, n) => this.drive(m, n, env));
    this.boarding();
    this.rams();
    this.moveItems();
    this.burn();
    this.listen();
  }
  private env(): P.Env { return { water: this.water, cx: this.mine.cx, floor: this.cage.floor, dump: this.cage.state === 'overload' }; }
  private drive(m: Miner, n: number, env: P.Env) {
    let todo: (P.Control & { dyn: boolean })[];
    const here = this.seats.connected(m.id);
    m.quiet += TICK;
    if (here && m.quiet <= QUIET) { m.brain = null; todo = m.inbox.next(); }
    else {
      m.brain ??= new Brain(2, this.rnd);
      if ((this.ticks + n) % 6 === 0) {
        this.look(m);
        m.brain.sense(this.view0(), { body: m.body, seen: this.seenBy(m), loot: this.lootFor(m), lit: this.litFor(m), noise: m.noise, sticks: m.sticks, known: m.known });
        // A browser that has only gone quiet is still told everything. Any other that comes back to this seat gets the whole map.
        if (!here) { m.noise = []; m.events.take(); m.delta.clear(); m.fresh = true; }
      }
      m.inbox.rest();
      todo = [m.brain.act(m.body)];
    }
    for (const k of todo) {
      m.control = k;
      const loadWas = m.body.cart.length;
      for (const h of P.step(this.mine, m.body, k, env)) this.hit(m, h);
      if (k.dyn && !m.dynHeld) this.light(m);
      m.dynHeld = k.dyn;
      if (m.body.cart.length > loadWas) this.full(m);
    }
    if (m.digging > 0) m.digging -= TICK;
    if (m.body.dig.length) m.digging = G.NOISE_EVERY;
  }
  private hit(m: Miner, h: P.Hit) {
    const b = m.body, { W } = this.mine;
    if (h.e === 'dug') {
      const x = h.i % W + 0.5, y = Math.floor(h.i / W) + 0.5, k = M.oreOf(h.v);
      this.version++; m.digging = G.NOISE_EVERY; this.stats.dug++;
      this.tell({ e: 'dug', x, y, m: M.matOf(h.v), k: h.kept ? k : 0 }, m.id);
      if (k && !h.kept) { this.drop(k, x, y, (this.rnd() - 0.5) * 2, -2); if (this.time - m.fullAt > 1.5) { m.fullAt = this.time; m.events.must({ e: 'full' }); } }
      this.wake(x, y);
    } else if (h.e === 'ram') this.tell({ e: 'ram', id: m.id, x: round(b.x), y: round(b.y) }, m.id);
    else if (h.e === 'dump') { this.drop(h.kind, b.x - b.face * 0.3, b.y - 0.2, -b.face * 2.5, -3, m.id, G.DUMP_LOCK); this.tell({ e: 'spill', id: m.id, x: round(b.x), y: round(b.y), n: 1 }, m.id); }
    else if (h.drop > G.FALL && b.cart.length) {
      const lost = b.cart.splice(0, Math.ceil(b.cart.length * Math.min(0.5, 0.1 + (h.drop - G.FALL) * 0.015)));
      this.scatter(m, lost, 0);
      this.tell({ e: 'spill', id: m.id, x: round(b.x), y: round(b.y), n: lost.length }, m.id);
    }
  }
  private full(m: Miner) { if (P.load(m.body) >= P.CART && this.time - m.fullAt > 1.5) { m.fullAt = this.time; m.events.must({ e: 'full' }); } }

  // ---- the cage ----
  private begin() {
    this.phase.enter('play', this.settings.time);
    this.song = generated(this.rnd);
    this.ctx.music.cue('battle', undefined, this.song);
    this.startTrip();
  }
  private song = 0;
  private startTrip() {
    this.events.must({ e: 'trip', n: this.trip });
    this.cage.cut = []; this.cutValue = 0;
    for (const m of this.miners) m.sticks = this.settings.dynamite;
    if (!this.last) return;
    this.events.must({ e: 'motherlode' }, { e: 'flood' });
    for (const [x, y] of this.mine.chips) {
      for (let j = y - 1; j <= y + 1; j++) for (let i = x - 2; i <= x + 2; i++) if (!M.built(this.mine, i, j)) {
        const at = j * this.mine.W + i, k = M.oreOf(this.mine.cells[at]);
        this.mine.cells[at] = M.AIR;
        if (k) this.drop(k, i + 0.5, j + 0.5);
      }
      this.drop(G.MOTHER, x + 0.5, y + 0.5);
      this.wake(x, y);
    }
    this.version++;
  }
  private runCage() {
    const c = this.cage, at = this.phase.left;
    c.left = Math.max(0, c.left - TICK);
    if (c.state === 'parked' && at <= G.BOARD + G.LOWER) c.state = 'moving';
    if (c.state === 'moving') {
      c.floor = M.SKY + (this.stop - M.SKY) * Math.min(1, (G.BOARD + G.LOWER - at) / G.LOWER);
      if (at <= G.BOARD) { c.floor = this.stop; c.state = 'boarding'; this.events.must({ e: 'arrive' }); this.ctx.music.cue('hurry', undefined, this.song); }
    } else if (c.state === 'boarding' && !at) this.bell();
    else if (c.state === 'overload') this.overload();
    else if (c.state === 'rising') {
      c.floor = this.riseFrom + (M.SKY - this.riseFrom) * Math.min(1, 1 - c.left / G.RISE);
      if (!c.left) this.unload();
    } else if (c.state === 'unloading' && !c.left) { if (this.ending) return this.end(); c.state = 'parked'; }
    if (this.last) {
      const { H } = this.mine, full = this.settings.time, low = this.stop + 1.5;
      this.water = this.ending ? Math.max(M.SKY, this.water - 22 * TICK) : H - (H - low) * Math.max(0, 1 - at / full);
    }
  }
  private riseFrom = 0;
  private ending = false;
  private inCage(b: P.Body) { return Math.abs(b.x - this.mine.cx - 0.5) <= M.CAGE - 0.3 && b.y < this.stop && b.y > this.stop - M.TALL; }
  private boarding() {
    const open = this.cage.state === 'boarding';
    for (const m of this.miners) {
      if (m.body.ride) continue;
      const is = open && this.inCage(m.body);
      if (is === m.aboard) continue;
      m.aboard = is;
      if (open || !is) this.events.must({ e: is ? 'board' : 'off', id: m.id });
      if (!is) continue;
      m.boardedAt = this.time;
      // Not again for stepping out and back in.
      if (this.time - m.safeAt > 6) { m.safeAt = this.time; m.body.safe = Math.max(m.body.safe, G.BOARD_SAFE); }
    }
  }
  private bell() {
    this.boarding();
    this.events.must({ e: 'bell' });
    for (const m of this.miners) if (m.aboard) { m.body.ride = true; m.body.vx = 0; }
    const w = this.weight();
    this.stats.weights.push([w, this.limit]);
    for (const m of this.miners) if (!m.aboard) m.missed++;
    if (w <= this.limit) return this.rise();
    this.cage.state = 'overload'; this.cage.left = G.OVERLOAD;
  }
  private overload() {
    if (this.weight() <= this.limit) return this.rise();
    if (this.cage.left) return;
    const load = (m: Miner) => P.load(m.body), heavy = this.aboard().sort((a, b) => load(b) - load(a) || b.boardedAt - a.boardedAt || b.id - a.id)[0];
    if (!heavy || !heavy.body.cart.length) return this.rise(); // nothing left to cut
    const value = G.worth(heavy.body.cart);
    this.cage.cut.push(heavy.id); this.cutValue += value; heavy.cuts++; this.stats.cuts++;
    this.events.must({ e: 'cut', id: heavy.id, value });
    this.scatter(heavy, heavy.body.cart.splice(0), 0);
    this.cage.left = G.CUT_GAP;
  }
  private rise() {
    this.events.must({ e: 'rise' });
    this.cage.state = 'rising'; this.cage.left = G.RISE; this.riseFrom = this.cage.floor;
    if (this.last) { this.ending = true; return; }
    this.phase.left = this.settings.time;
    this.ctx.music.cue(this.trip + 1 === this.settings.trips ? 'duel' : 'battle', undefined, this.song);
  }
  /** At the surface: everything aboard is banked. */
  private unload() {
    const riders = this.aboard(), full = riders.filter(m => m.body.cart.length), load = (m: Miner) => P.load(m.body);
    const greedy = this.settings.bonus && full.length > 1 ? [...full].sort((a, b) => load(b) - load(a) || a.boardedAt - b.boardedAt)[0] : null;
    const share = this.last ? riders.filter(m => !this.cage.cut.includes(m.id)) : [], split = share.length ? Math.ceil(this.cutValue * G.SPLIT / share.length) : 0;
    const lines = riders.map((m): G.Line => {
      const ore = G.worth(m.body.cart);
      return { id: m.id, ore, bonus: m === greedy ? Math.ceil(ore * G.BONUS) : 0, split: share.includes(m) ? split : 0 };
    });
    for (const m of this.miners) m.gain = 0;
    for (const l of lines) {
      const m = this.find(l.id)!, b = m.body;
      m.gain = l.ore + l.bonus + l.split; m.banked += m.gain; m.best = Math.max(m.best, m.gain); m.trips++;
      b.cart = []; b.ride = false; b.y = M.SKY - P.HH; b.safe = Math.max(b.safe, G.BOARD_SAFE); m.aboard = false;
    }
    this.events.must({ e: 'bank', trip: this.trip, lines });
    this.cage.state = 'unloading'; this.cage.left = G.UNLOAD; this.cage.floor = M.SKY;
    if (!this.ending) { this.trip++; this.startTrip(); }
  }
  private end() {
    this.phase.enter('over', G.OVER);
    this.report = this.ranked().map(({ id, color, banked, stolen, cuts, missed, best }) => ({ id, color, name: this.seats.name(id), banked, stolen, cuts, missed, best }));
    this.verdict = this.headline();
    for (const m of this.miners) m.fresh = true;
    this.spectators = true; this.told.clear();
    endMusic(this.ctx, this.leaders().length > 1 ? 'draw' : 'champ');
  }
  private ranked() { return ranked(this.miners, m => m.banked, m => -m.id); }
  leaders() { return leaders(this.miners, m => m.banked); }
  private headline() {
    if (this.miners.length === 1) return `${this.miners[0].banked} banked`;
    return !this.leaders()[0]?.banked ? 'Nobody struck it rich!' : outcome(this.leaders().map(m => this.seats.name(m.id)));
  }

  // ---- ore on the loose ----
  drop(kind: number, x: number, y: number, vx = 0, vy = 0, by = 0, lock = G.SPILL_LOCK, from = 0) {
    if (this.items.length >= MAX_ITEMS) this.items.splice(Math.max(0, this.items.findIndex(i => i.kind !== G.MOTHER)), 1);
    this.items.push({ id: Math.floor(this.rnd() * 2 ** 31), kind, x, y, vx, vy, by, lock: this.time + lock, from, rest: false });
  }
  private scatter(m: Miner, kinds: number[], from: number, by = 0) { for (const k of kinds) this.drop(k, m.body.x, m.body.y - 0.2, (this.rnd() - 0.5) * 9, -3 - this.rnd() * 5, by, by ? G.DUMP_LOCK : G.SPILL_LOCK + this.rnd() * 0.3, from); }
  private wake(x: number, y: number) { for (const i of this.items) if (i.rest && Math.abs(i.x - x) < 4 && Math.abs(i.y - y) < 4) i.rest = false; }
  private moveItems() {
    const g = this.mine, solid = (x: number, y: number) => M.matOf(P.cellAt(g, Math.floor(x), Math.floor(y))) !== M.AIR;
    for (const i of this.items) if (!i.rest) {
      i.vy = Math.min(20, i.vy + 28 * TICK);
      if (solid(i.x, i.y)) { i.vx = i.vy = 0; i.rest = true; continue; } // buried
      if (solid(i.x + i.vx * TICK + Math.sign(i.vx) * 0.2, i.y)) i.vx *= -0.3; else i.x += i.vx * TICK;
      const dy = i.vy * TICK;
      if (!solid(i.x, i.y + dy + Math.sign(dy) * 0.2)) i.y += dy;
      else if (dy < 0) i.vy = 0;
      else { i.y = Math.floor(i.y + dy + 0.2) - 0.2; i.vx *= 0.5; if (i.vy < 3) { i.rest = true; i.vx = i.vy = 0; } else i.vy *= -0.25; }
    }
    this.items = this.items.filter(i => i.y < this.water && !this.taken(i));
  }
  private taken(i: Item) {
    if (this.time < i.lock - (i.by ? G.DUMP_LOCK - G.SPILL_LOCK : 0)) return false;
    for (const m of this.miners) {
      const b = m.body;
      if (Math.abs(b.x - i.x) > G.TAKE_X || Math.abs(b.y - i.y) > G.TAKE_Y || b.stun || b.ride || (i.by === m.id && this.time < i.lock) || P.load(b) + G.WEIGHT[i.kind] > P.CART) continue;
      b.cart.push(i.kind);
      if (i.from && i.from !== m.id) { m.stolen += G.VALUE[i.kind]; this.stats.steals++; }
      this.stats.taken++;
      m.events.must({ e: 'take', id: i.id, kind: i.kind, from: i.from === m.id ? 0 : i.from });
      this.full(m);
      return true;
    }
    return false;
  }
  private rams() {
    for (const m of this.miners) {
      const b = m.body;
      if (!b.ram || b.ride) continue;
      const v = this.miners.find(o => o !== m && !o.body.ride && !o.body.safe && Math.hypot(o.body.x - b.x, o.body.y - b.y) < G.RAM_REACH && V.clear(this.mine, b.x, b.y, o.body.x, o.body.y));
      if (!v) continue;
      const c = v.body.cart, goal = P.load(v.body) * G.RAM_SPILL, lost: number[] = [];
      for (let w = 0; c.length && w < goal - 1e-9;) { const k = c.splice(Math.floor(this.rnd() * c.length), 1)[0]; lost.push(k); w += G.WEIGHT[k]; }
      this.scatter(v, lost, v.id, m.id); // whoever did it has to wait to pick any up
      this.stats.rammed++; this.stats.spills += lost.length;
      if (!v.aboard) { v.body.vx = b.rx * 10; v.body.vy = b.ry * 8 - 4; v.body.stun = G.STUN; v.body.ram = 0; v.body.fall = 0; }
      v.body.safe = G.SAFE;
      this.tell({ e: 'hit', id: v.id, by: m.id, x: round(v.body.x), y: round(v.body.y), n: lost.length, value: G.worth(lost) }, v.id, m.id);
      P.bounce(b);
    }
  }

  // ---- dynamite ----
  private light(m: Miner) {
    if (!m.sticks || m.body.stun || m.body.ride || !this.phase.is('play')) return;
    m.sticks--;
    this.sticks.push({ x: m.body.x, y: m.body.y, vy: 0, left: G.FUSE, by: m.id });
    this.tell({ e: 'fuse', id: m.id, x: round(m.body.x), y: round(m.body.y) }, m.id);
  }
  private burn() {
    for (const s of this.sticks) {
      s.vy = Math.min(18, s.vy + 28 * TICK);
      if (M.matOf(P.cellAt(this.mine, Math.floor(s.x), Math.floor(s.y + s.vy * TICK + 0.25))) === M.AIR) s.y += s.vy * TICK; else s.vy = 0;
      s.left -= TICK;
    }
    const due = this.sticks.filter(s => s.left <= 0);
    if (!due.length) return;
    this.sticks = this.sticks.filter(s => s.left > 0);
    for (const s of due) this.blast(s);
  }
  private blast(s: Stick) {
    const g = this.mine, { W, cells } = g, cx = Math.floor(s.x), cy = Math.floor(s.y), R = Math.ceil(G.RUBBLE);
    const at = (x: number, y: number) => P.cellAt(g, x, y), far = (x: number, y: number) => Math.hypot(x + 0.5 - s.x, y + 0.5 - s.y);
    const stunned = this.miners.filter(m => !m.body.ride && !m.body.safe && Math.hypot(m.body.x - s.x, m.body.y - s.y) < G.BLAST_STUN && V.clear(g, s.x, s.y, m.body.x, m.body.y));
    this.tell({ e: 'blast', x: round(s.x), y: round(s.y) }, s.by);
    for (const m of this.miners) if (m.id !== s.by && !this.seesSpot(m, s.x, s.y)) this.hear(m, s, G.BLAST_NOISE, 'blast');
    for (let y = cy - R; y <= cy + R; y++) for (let x = cx - R; x <= cx + R; x++) {
      const v = at(x, y), d = far(x, y);
      if (d > G.BLAST || M.matOf(v) === M.AIR || M.matOf(v) === M.WALL || M.built(g, x, y)) continue;
      cells[y * W + x] = M.AIR;
      if (M.oreOf(v)) this.drop(M.oreOf(v), x + 0.5, y + 0.5, (this.rnd() - 0.5) * 4, -2);
    }
    // Loose roofs come down just outside the blast: dirt with nothing under it, never on anyone.
    const fall: number[] = [];
    for (let y = cy - R; y <= cy + R; y++) for (let x = cx - R; x <= cx + R; x++) {
      const d = far(x, y);
      if (d <= G.BLAST || d > G.RUBBLE || M.matOf(at(x, y)) !== M.AIR || M.built(g, x, y)) continue;
      let up = 1;
      while (up <= 4 && M.matOf(at(x, y - up)) === M.AIR) up++;
      const roof = M.matOf(at(x, y - up));
      if (up > 4 || (roof !== M.DIRT && roof !== M.RUBBLE) || this.rnd() > 0.8) continue;
      if (this.miners.some(m => Math.abs(m.body.x - x - 0.5) < P.HW + 0.6 && Math.abs(m.body.y - y - 0.5) < P.HH + 0.6)) continue;
      fall.push(y * W + x);
    }
    for (const i of fall) cells[i] = M.RUBBLE;
    for (const i of this.items) if (Math.hypot(i.x - s.x, i.y - s.y) < G.RUBBLE + 3) i.rest = false;
    for (const m of stunned) { m.body.stun = 0.9; m.body.ram = 0; m.body.safe = G.SAFE; const d = Math.hypot(m.body.x - s.x, m.body.y - s.y) || 1; if (!m.aboard) { m.body.vx = (m.body.x - s.x) / d * 9; m.body.vy = -5; } }
    this.version++;
  }

  // ---- what each can see and hear ----
  private seesSpot(m: Miner, x: number, y: number) { return Math.hypot(m.body.x - x, m.body.y - y) <= G.SIGHT && V.clear(this.mine, m.body.x, m.body.y, x, y); }
  private tell(event: { x: number; y: number } & G.GameEvent, ...own: number[]) {
    for (const m of this.miners) if (!isRobot(m.id) && (own.includes(m.id) || this.seesSpot(m, event.x, event.y))) m.events.add(event);
  }
  private hear(m: Miner, from: { x: number; y: number }, reach: number, k: G.Noise['k']) {
    const n = m.noise.length < 12 && V.heard(m.body, from, reach, k);
    if (n && !m.noise.some(o => o.k === n.k && o.dir === n.dir && o.loud === n.loud)) m.noise.push(n);
  }
  private listen() {
    const every = Math.round(G.NOISE_EVERY / TICK), top = this.leaders();
    this.miners.forEach((m, n) => {
      const b = m.body, dig = m.digging > 0;
      if ((this.ticks + n * 4) % every || b.ride || (!dig && Math.hypot(b.vx, b.vy) < 1.5)) return;
      const reach = V.loudness(P.load(b), top.length === 1 && top[0] === m && m.banked > 0);
      for (const o of this.miners) if (o !== m && !V.sees(this.mine, o.body, b)) this.hear(o, b, reach, dig ? 'dig' : 'cart');
    });
  }
  /** Updates what they know of the terrain. */
  private look(m: Miner) {
    const { x, y } = m.body, at = m.lookAt;
    if (at[0] === x && at[1] === y && at[2] === this.version) return;
    m.lookAt = [x, y, this.version];
    const { cells } = this.mine;
    V.lamp(this.mine, x, y, i => { if (m.known[i] !== cells[i]) { m.known[i] = cells[i]; m.delta.add(i); } });
  }
  private seenBy(m: Miner): G.Seen[] { return this.miners.filter(o => o !== m && this.sees(m, o)).map(seen); }
  /** Those riding up together see each other, though the shaft is solid to everyone else. */
  private sees(m: Miner, o: Miner) { return (m.body.ride && o.body.ride) || V.sees(this.mine, m.body, o.body); }
  private lootFor(m: Miner): G.Loot[] { return this.items.filter(i => Math.hypot(i.x - m.body.x, i.y - m.body.y) <= G.SIGHT && (Math.hypot(i.x - m.body.x, i.y - m.body.y) < 1.2 || V.clear(this.mine, m.body.x, m.body.y, i.x, i.y))).map(i => this.loot(i, m.id)); }
  private loot(i: Item, id: number): G.Loot { return [i.id, i.kind, Math.round(i.x * 100) / 100, Math.round(i.y * 100) / 100, Math.round(Math.max(0, i.lock - (i.by && i.by !== id ? G.DUMP_LOCK - G.SPILL_LOCK : 0) - this.time) * 100) / 100]; }
  private litFor(m: Miner): G.Own['lit'] { return this.sticks.filter(s => this.seesSpot(m, s.x, s.y)).map(lit); }

  private view0(): G.View {
    const { W, H, cx, stops } = this.mine, c = this.cage, ranked = this.ranked();
    return {
      time: round(this.time), clock: this.ctx.music.now(), phase: this.phase.name, left: round(this.phase.left), trip: this.trip, trips: this.settings.trips,
      mine: { W, H, cx, sky: M.SKY, stops },
      cage: { state: c.state, floor: c.floor, left: round(c.left), limit: this.limit, weight: this.weight(), aboard: this.aboard().map(m => m.id), cut: c.cut },
      water: this.water, report: this.report, events: [],
      players: ranked.map(m => ({ id: m.id, color: m.color, claim: m.claim, name: isRobot(m.id) ? this.seats.name(m.id) : this.report?.find(r => r.id === m.id)?.name ?? '', banked: m.banked, gain: m.gain, place: placeOf(ranked, m, o => o.banked) })),
    };
  }
  view(): G.View {
    return { ...this.view0(), events: this.events.take() };
  }
  viewFor(id: number): G.Own {
    const m = this.find(id), over = this.phase.is('over'), all = over ? { seen: this.miners.filter(o => o !== m).map(seen), loot: this.items.map(i => this.loot(i, id)), lit: [] } : null;
    if (!m) {
      const map = id === SPECTATOR ? this.spectators : !this.told.has(id);
      if (id === SPECTATOR) this.spectators = false; else this.told.add(id);
      // Only the surface, the shaft and who is in the cage, all of which everyone knows anyway.
      const riders = this.miners.filter(o => o.aboard).map(seen);
      return { role: 'spectator', ack: 0, body: null, sticks: 0, cells: [], seen: riders, loot: [], lit: [], noise: [], events: [], ...all, ...(map ? { map: this.publicMap(over) } : {}) };
    }
    this.look(m);
    const own: G.Own = {
      role: 'miner', ack: m.inbox.ack, body: m.body, sticks: m.sticks, cells: [],
      seen: this.seenBy(m), loot: this.lootFor(m), lit: this.litFor(m), noise: m.noise, events: m.events.take(), ...all,
    };
    if (m.fresh) { own.map = M.pack(over ? this.mine.cells : m.known); m.fresh = false; }
    else if (!over) own.cells = [...m.delta].map(i => i * 64 + m.known[i]);
    m.delta.clear(); m.noise = [];
    return own;
  }
  private publicMap(all: boolean) {
    const { W, cells } = this.mine;
    return M.pack(all ? cells : cells.map((v, i) => (M.built(this.mine, i % W, Math.floor(i / W)) ? v : M.UNKNOWN)));
  }
}
const seen = ({ id, body: b }: Miner): G.Seen => ({ id, x: round(b.x), y: round(b.y), vx: round(b.vx), vy: round(b.vy), face: b.face, load: P.load(b), dig: b.dig.length > 0, ram: b.ram > 0, stun: b.stun > 0, safe: b.safe > 0, ride: b.ride });
const lit = (s: Stick): [number, number, number] => [Math.round(s.x * 100) / 100, Math.round(s.y * 100) / 100, round(s.left)];

export const lastCageUp = G.GAME.server({ input: read, start: ctx => new CageMatch(ctx) });
