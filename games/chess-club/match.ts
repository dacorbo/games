import * as C from './chess.ts';
import * as G from './rules.ts';
import { read } from './input.ts';
import { STUCK, Thinker, pace, rescue } from './bot.ts';
import { MAX_PLAYERS, SPECTATOR, TICK } from '../../shared/protocol.ts';
import type { GameMatch, ServerContext } from '../../kit/game.ts';
import { list } from '../../kit/format.ts';
import { round, shuffle } from '../../kit/math.ts';
import { countIn, endMusic, shift } from '../../kit/match/music.ts';
import { Phases } from '../../kit/match/phase.ts';

type Seat = G.SeatView & { called: number };
type Table = { pos: C.Position; ply: number; last: G.BoardView['last']; log: string[]; taken: [number[], number[]]; seen: Map<string, number>; fifty: number; view: G.BoardView | null; bot: Bot | null };
/** A robot's turn in progress. `due` is when it means to move, `held` how long it has put that off. */
type Bot = { thinker: Thinker | null; held: number; pockets: string; wants: string; hurried: boolean; t: number; due: number; stalled: boolean };
type Call = { n: number; seat: number; call: number; t: number };

const none = () => POCKET.map(() => 0);
const POCKET = G.POCKET, RUSH = 20;
/** Milliseconds of thinking each tick, for all the robots together, in every room. */
const BUDGET = 3, thinking = new Map<ChessMatch, number>();
function share(m: ChessMatch, now: number) {
  thinking.set(m, now);
  for (const [k, t] of thinking) if (now - t > 100) thinking.delete(k);
  return BUDGET / thinking.size;
}
/** Who sat where in each room's last match, as known by its music, so a rematch can be between the same people. */
const before = new WeakMap<object, { mode: number; ids: number[] }>();
const HOW: Record<G.End, string> = { mate: 'by checkmate', time: 'on time', resign: 'by resignation', stalemate: 'by stalemate', repeat: 'by repetition', fifty: 'after 50 quiet moves', material: 'with too little left to mate', agreed: 'by agreement', gone: '' };

export class ChessMatch implements GameMatch<G.View, G.Own, G.Input> {
  settings: G.Settings;
  phase = new Phases<G.Phase>('seat', G.SEATING);
  /** Chairs rather than the kit's Seats: they stand at fixed boards, may be empty, and people move between them. */
  seats: Seat[] = [];
  boards: Table[] = [];
  ends: (G.TableEnd | null)[] = [];
  result: string | null = null;
  readonly house: boolean;
  readonly clock: number;
  private headlines: { draw: boolean; names: string[]; text: string }[] = [];
  private calls: Call[] = [];
  private known = new Set<number>();
  private watching = new Set<number>();
  private answered = new Map<number, number>();
  private sat: number[] = [];
  private t = 0; private n = 0; private turn = 0;
  private rushed = false; private robotsOnly = false;
  private ctx: ServerContext<G.Settings>;

  constructor(ctx: ServerContext<G.Settings>) {
    this.ctx = ctx;
    this.settings = ctx.settings;
    this.house = this.settings.mode === G.BUGHOUSE;
    this.clock = G.clockFor(this.settings);
    const people = shuffle(ctx.players().filter(p => p.connected).map(p => p.id));
    for (const id of people) this.known.add(id);
    const last = before.get(ctx.music);
    if (last?.mode !== this.settings.mode || !this.again(last.ids, people)) this.spread(people);
    ctx.music.cue('stroll');
  }

  /** Seats everyone afresh. In Chess opponents come in pairs. In Bughouse everyone is spread out, each next to a partner if there are two. */
  private spread(people: number[]) {
    const tables = Math.ceil(people.length / this.size) || 1, order = Array.from({ length: tables }, () => (Math.random() < 0.5 ? [0, 3, 1, 2] : [1, 2, 0, 3]));
    while (this.ends.length < tables) this.addTable();
    people.forEach((id, i) => {
      const t = this.house ? i % tables : i >> 1;
      this.seats[this.house ? t * 4 + order[t][Math.floor(i / tables)] : t * 2 + ((order[t][0] + i) & 1)].id = id;
    });
  }
  /** Seats everyone who was in the last match where they were, with the colors swapped, and newcomers around them. Tables that someone left join up if there are too many, keeping partners together. */
  private again(ids: number[], people: number[]): boolean {
    const here = (id: number) => people.includes(id), size = this.size, pairs = (t: number[]) => (this.house ? [0, 1].filter(i => here(t[i]) && here(t[i ^ 3])) : []);
    let old = Array.from({ length: ids.length / size }, (_, t) => ids.slice(t * size, (t + 1) * size)).map(t => ({ t, here: t.filter(here).length, pairs: pairs(t), whole: t.every(id => !id || here(id)) })).filter(o => o.here);
    const most = Math.ceil(people.length / size), torn = old.filter(o => !o.whole).sort((a, b) => a.here - b.here || a.pairs.length - b.pairs.length).slice(0, Math.max(0, old.length - most));
    old = old.filter(o => !torn.includes(o));
    if (!old.length) return false;
    for (const _ of old) this.addTable();
    while (this.seats.length < people.length) this.addTable();
    const sit = (at: number, id: number) => { if (here(id) && this.seatOf(id) < 0 && !this.seats[at].id) this.seats[at].id = id; };
    old.forEach(({ t, pairs }, n) => { for (const i of torn.length ? pairs.flatMap(i => [i, i ^ 3]) : t.keys()) sit(n * size + (i ^ 1), t[i]); });
    for (const { t, pairs } of torn) for (const i of pairs) {
      const at = this.seats.findIndex((s, k) => !s.id && !this.seats[k ^ 3].id);
      if (at >= 0) { sit(at, t[i]); sit(at ^ 3, t[i ^ 3]); }
    }
    old.forEach(({ t }, n) => t.forEach((id, i) => sit(n * size + (i ^ 1), id)));
    for (const id of people) if (this.seatOf(id) < 0) this.place(id);
    return true;
  }
  private get size() { return this.house ? 4 : 2; }
  private addTable() {
    for (let i = 0; i < (this.house ? 2 : 1); i++) {
      const pos = C.start();
      this.boards.push({ pos, ply: 0, last: { from: -1, to: -1, took: null, san: '' }, log: [], taken: [none(), none()], seen: new Map([[C.keyOf(pos), 1]]), fifty: 0, view: null, bot: null });
      for (let s = 0; s < 2; s++) this.seats.push({ id: 0, ready: false, left: this.clock, pocket: none(), draw: false, wants: -1, called: -9 });
    }
    this.ends.push(null);
  }
  private tableOf(board: number) { return G.tableOf(board, this.settings.mode); }
  private seatOf(id: number) { return id > 0 ? this.seats.findIndex(s => s.id === id) : -1; }
  private connected(id: number) { return !!this.ctx.players().find(p => p.id === id)?.connected; }
  private name(id: number) { return this.ctx.players().find(p => p.id === id)?.name ?? ''; }
  private seatsAt(t: number) { return this.seats.filter((_, i) => this.tableOf(i >> 1) === t); }

  join(id: number) {
    if (this.known.has(id)) { if (this.phase.is('seat')) this.grow(); return; }
    this.known.add(id);
    if (!this.phase.is('seat')) return;
    this.grow();
    this.place(id);
  }
  /** Gives them whichever empty seat suits best. */
  private place(id: number) {
    const free = this.seats.map((s, i) => ({ s, i, n: this.seatsAt(this.tableOf(i >> 1)).filter(q => q.id).length, friend: this.seats[this.house ? G.partnerOf(i) : i ^ 1].id ? 1 : 0 })).filter(f => !f.s.id);
    const best = free.sort((a, b) => (this.house ? a.n - b.n || b.friend - a.friend : b.friend - a.friend))[0];
    if (best) this.put(best.i, id);
  }
  leave() {}
  /** A robot takes over, clock and all. */
  remove(id: number) {
    this.known.delete(id); this.watching.delete(id); this.answered.delete(id);
    const at = this.seatOf(id);
    if (at >= 0) this.put(at, 0);
  }
  /** Changes who has a seat. Anyone asking for it was asking whoever had it before. */
  private put(at: number, id: number) {
    Object.assign(this.seats[at], { id, ready: false, draw: false, wants: -1 });
    for (const s of this.seats) if (s.wants === at) s.wants = -1;
  }

  input(id: number, i: G.Input) {
    if (this.result !== null || !this.known.has(id)) return;
    const at = this.seatOf(id), seat = this.seats[at];
    if (i.a === 'move') this.answered.set(id, Math.max(i.n, this.answered.get(id) ?? 0));
    if (i.a === 'sit') return this.sit(id, at, i.seat);
    if (i.a === 'ready') {
      if (!this.phase.is('seat')) return;
      if (seat) seat.ready = !seat.ready;
      else if (!this.watching.delete(id)) this.watching.add(id);
      return;
    }
    if (!seat) return;
    const b = at >> 1, side = (at & 1) as G.Side, table = this.boards[b];
    if (!this.phase.is('play') || this.ends[this.tableOf(b)]) return;
    if (i.a === 'move') {
      if (i.board !== b || i.ply !== table.ply || table.pos.turn !== side) return;
      const m = i.move;
      if (m && C.legal(table.pos, this.house ? seat.pocket : undefined).some(q => C.sameMove(q, m))) this.play(b, m);
    } else if (i.a === 'resign') this.end(b, side ^ 1, 'resign');
    else if (i.a === 'draw') {
      if (this.house) return;
      seat.draw = true;
      if (this.seats[at ^ 1].draw) this.end(b, -1, 'agreed');
    } else if (this.house) this.call(at, i.call);
  }
  private sit(id: number, at: number, to: number) {
    if (to === -1) { if (this.phase.is('seat') && at >= 0) { this.put(at, 0); this.grow(); } return; }
    if (!this.seats[to] || to === at) return;
    const other = this.seats[to], seat = this.seats[at];
    if (!this.phase.is('seat')) {
      if (this.phase.is('over') || seat || other.id || this.ends[this.tableOf(to >> 1)]) return;
      this.put(to, id); this.sat[to] = id; this.boards[to >> 1].bot = null;
      return;
    }
    const holder = other.id;
    if (holder && this.connected(holder) && (!seat || other.wants !== at)) {
      if (!seat) return;
      seat.wants = seat.wants === to ? -1 : to;
      if (seat.wants === to) seat.ready = other.ready = false;
      return;
    }
    this.put(to, id);
    if (seat) this.put(at, holder);
    this.watching.delete(id);
  }
  /** Makes sure there's a seat for everyone, including whoever is standing, should they want it. */
  private grow() {
    const people = this.seats.filter(s => s.id).length + this.standing().length;
    while (people > this.seats.length && this.seats.length + this.size <= MAX_PLAYERS) this.addTable();
  }
  /** Connected people without a seat. */
  private standing() { return this.ctx.players().filter(p => p.connected && this.known.has(p.id) && this.seatOf(p.id) < 0).map(p => ({ id: p.id, ready: this.watching.has(p.id) })); }
  private call(seat: number, call: number) {
    if (this.t - this.seats[seat].called < 0.5) return;
    this.seats[seat].called = this.t;
    this.calls = [...this.calls.filter(c => this.t - c.t < 20), { n: ++this.n, seat, call, t: this.t }];
  }
  /** Whether someone made a call in the last few seconds. */
  private heard(seat: number, call: string, within: number) { return this.calls.some(c => c.seat === seat && this.t - c.t < within && G.CALLS[c.call] === call); }

  tick() {
    this.t += TICK;
    const { phase } = this, up = phase.tick();
    if (phase.is('seat')) {
      const here = [...this.seats.filter(s => s.id && this.connected(s.id)), ...this.standing()];
      if (up || (here.length && here.every(s => s.ready))) this.start();
    } else if (phase.is('count')) { if (up) phase.enter('play'); }
    else if (phase.is('play')) this.run();
    else if (up) this.result ??= this.outcome();
  }
  private start() {
    const keep = this.ends.map((_, t) => this.seatsAt(t).some(s => s.id));
    this.robotsOnly = !keep.includes(true);
    if (this.robotsOnly) keep[0] = true;
    this.seats = this.seats.filter((_, i) => keep[this.tableOf(i >> 1)]);
    this.boards = this.boards.filter((_, b) => keep[this.tableOf(b)]);
    this.ends = this.ends.filter((_, t) => keep[t]);
    for (const s of this.seats) s.wants = -1;
    this.sat = this.seats.map(s => s.id);
    before.set(this.ctx.music, { mode: this.settings.mode, ids: this.sat });
    this.phase.enter('count', G.COUNTDOWN);
    countIn(this.ctx, G.COUNTDOWN, this.house ? 'battle' : 'stroll');
  }
  private run() {
    if (this.clock) {
      const fallen: number[] = [];
      this.boards.forEach((b, i) => {
        const seat = this.seats[i * 2 + b.pos.turn];
        if (this.ends[this.tableOf(i)]) return;
        seat.left = Math.max(0, seat.left - TICK);
        if (!seat.left) fallen.push(i);
        else if (seat.left < RUSH && !this.rushed) this.rush();
      });
      // When both teams run out at once, only luck can tell.
      for (const i of shuffle(fallen)) { const { pos } = this.boards[i], foe = (pos.turn ^ 1) as G.Side; this.end(i, !this.house && !C.canMate(pos, foe) ? -1 : foe, 'time'); }
    }
    this.robots();
    // Nobody waits for robots to finish a game that its people have left.
    const going = this.ends.flatMap((e, t) => (e ? [] : [t]));
    if (!this.robotsOnly && going.every(t => this.seatsAt(t).every(s => !s.id))) for (const t of going) this.finish(t, { winner: -1, why: 'gone', board: this.house ? t * 2 : t });
    if (this.ends.every(Boolean)) {
      this.phase.enter('over', G.OVER);
      endMusic(this.ctx, this.headlines.some(h => h && !h.draw) ? 'champ' : 'draw');
    }
  }
  private rush() {
    this.rushed = true;
    if (!shift(this.ctx, 'duel', ['battle'])) this.ctx.music.cue('duel');
  }

  /** `m` has to be legal. */
  private play(i: number, m: G.Move) {
    const b = this.boards[i], side = b.pos.turn, at = i * 2 + side, seat = this.seats[at], notation = C.san(b.pos, m, this.house);
    const pawn = 'from' in m && b.pos.squares[m.from].toLowerCase() === 'p', { pos, took } = C.apply(b.pos, m);
    if ('drop' in m) seat.pocket[POCKET.indexOf(m.drop as 'p')]--;
    if (took) (this.house ? this.seats[G.partnerOf(at)].pocket : b.taken[side])[POCKET.indexOf(took as 'p')]++;
    if (this.clock) seat.left += this.settings.bonus;
    this.seats[at ^ 1].draw = false;
    b.pos = pos; b.ply++; b.view = null; b.bot = null;
    b.last = { from: 'drop' in m ? -1 : m.from, to: m.to, took, san: notation };
    b.log = [...b.log, notation].slice(-16);
    if (this.house) { if (C.mated(pos, true)) this.end(i, side, 'mate'); return; }
    b.fifty = took || pawn ? 0 : b.fifty + 1;
    if (!b.fifty) b.seen.clear();
    const key = C.keyOf(pos), times = (b.seen.get(key) ?? 0) + 1;
    b.seen.set(key, times);
    if (C.stuck(pos)) this.end(i, C.inCheck(pos) ? side : -1, C.inCheck(pos) ? 'mate' : 'stalemate');
    else if (!C.canMate(pos, 0) && !C.canMate(pos, 1)) this.end(i, -1, 'material');
    else if (times > 2) this.end(i, -1, 'repeat');
    else if (b.fifty >= 100) this.end(i, -1, 'fifty');
  }
  /** A board is decided: `side` won it, or -1 for a draw. */
  private end(board: number, side: number, why: G.End) {
    this.finish(this.tableOf(board), { winner: side < 0 ? -1 : this.house ? G.teamOf(board, side as G.Side) : side, why, board });
  }
  private finish(t: number, e: G.TableEnd) {
    if (this.ends[t]) return;
    this.ends[t] = e;
    this.seats.forEach((s, i) => { if (this.tableOf(i >> 1) === t) s.draw = false; });
    this.boards.forEach((b, i) => { if (this.tableOf(i) === t) b.bot = null; });
    const won = this.seats.filter((_, i) => this.tableOf(i >> 1) === t && (this.house ? G.teamOf(i >> 1, (i & 1) as G.Side) : i & 1) === e.winner);
    const names = won.filter(s => s.id).map(s => this.name(s.id)).filter(Boolean), robots = won.length - names.length;
    const who = !names.length ? (robots > 1 ? 'The robots' : 'A robot') : list([...names, ...(robots ? ['a robot'] : [])]);
    const text = e.why === 'gone' ? 'Everyone left their game' : e.winner < 0 ? `Draw ${e.why === 'time' ? 'on time, with too little left to mate' : HOW[e.why]}` : `${who} ${won.length > 1 ? 'win' : 'wins'} ${HOW[e.why]}!`;
    this.headlines[t] = { draw: e.winner < 0, names, text };
  }
  private outcome() {
    if (this.ends.length === 1) return this.headlines[0].text;
    const names = this.headlines.flatMap(h => h.names);
    if (names.length) return `${list(names)} ${names.length > 1 ? 'win' : 'wins'}!`;
    return this.headlines.every(h => h.draw) ? 'Nobody wins' : 'The robots win!';
  }

  private robots() {
    const busy: Bot[] = [], level = this.settings.robots;
    this.boards.forEach((b, i) => {
      const at = i * 2 + b.pos.turn, seat = this.seats[at], other = this.seats[at ^ 1];
      if (this.ends[this.tableOf(i)]) return;
      if (other.draw && !seat.id && b.bot?.thinker?.depth && b.ply > 30 && b.bot.thinker.score < (b.ply > 60 ? 40 : -80)) return this.end(i, -1, 'agreed');
      if (seat.id) return;
      const pockets = JSON.stringify([seat.pocket, other.pocket]), bot = (b.bot ??= { thinker: null, pockets: '', wants: '', hurried: false, t: 0, due: -1, held: 0, stalled: false });
      bot.t += TICK;
      const partner = G.partnerOf(at), friend = this.house && !!this.seats[partner]?.id, wants = none().concat(0);
      if (friend) for (let k = 1; k <= 5; k++) wants[k] = (this.heard(partner, G.CALLS[k - 1], 20) ? 70 : 0) + (this.heard(partner, 'Trade!', 12) ? 40 : 0) - (this.heard(partner, 'Don’t trade', 12) ? 90 : 0);
      const asked = wants.join(), arrived = bot.pockets !== pockets;
      if (arrived || (bot.thinker && bot.wants !== asked)) {
        // Something arrived, or their partner asked for something, so think again.
        const choices = C.legal(b.pos, this.house ? seat.pocket : undefined).length;
        bot.pockets = pockets; bot.wants = asked;
        if (!choices) {
          bot.thinker = null;
          if (!bot.stalled && friend) { const k = rescue(b.pos); if (k >= 0) this.call(at, k); }
          bot.stalled = true;
          return;
        }
        const think = new Thinker({ pos: b.pos, pockets: b.pos.turn ? [other.pocket, seat.pocket] : [seat.pocket, other.pocket], house: this.house, level, seen: this.house ? undefined : b.seen, wants });
        if (bot.due < 0) bot.due = pace(level, seat.left, !!this.clock, this.settings.bonus, b.ply, choices);
        else if (arrived) bot.due = Math.max(bot.due, bot.t + Math.min(0.5, this.clock ? seat.left / 10 : 1));
        bot.thinker = think;
      }
      if (friend && !bot.hurried && this.heard(partner, 'Hurry up', 10)) { bot.hurried = true; bot.due *= 0.4; }
      if (bot.thinker) busy.push(bot);
    });
    // Robots take turns going first, as whoever goes last may find the time already spent.
    const start = performance.now(), thinkers = busy.filter(b => !b.thinker!.done), time = thinkers.length ? share(this, start) : 0;
    this.turn++;
    thinkers.forEach((_, i) => thinkers[(i + this.turn) % thinkers.length].thinker!.step(start + time * (i + 1) / thinkers.length));
    this.boards.forEach((b, i) => {
      const bot = b.bot, think = bot?.thinker;
      if (!bot || !think?.best || bot.t < bot.due || (!think.depth && !think.done && bot.t < bot.due + 1.5) || this.ends[this.tableOf(i)]) return;
      const at = i * 2 + b.pos.turn, seat = this.seats[at], partner = G.partnerOf(at);
      if (this.house) {
        // About to be mated, or asked to wait: sit, as long as it's the other team's clock that gets hurt.
        const rival = this.seats[at ^ 2], doomed = this.settings.robots > 0 && think.score < 300 - STUCK, asked = !!this.seats[partner].id && this.heard(partner, 'Stall, I’m mating', 8);
        if ((doomed || asked) && bot.held < (asked ? 8 : 12) && seat.left > (asked ? 8 : rival.left + 2)) { bot.held += TICK; return; }
        if (think.score > STUCK - 300 && think.score < STUCK * 2 && this.seats[partner].id && this.t - seat.called > 12) this.call(at, G.CALLS.indexOf('Stall, I’m mating'));
      }
      this.play(i, think.best);
    });
  }

  private boardView(b: Table): G.BoardView {
    return (b.view ??= {
      squares: b.pos.squares.join(''), promoted: [...b.pos.promoted], castle: b.pos.castle, ep: b.pos.ep, turn: b.pos.turn, check: C.inCheck(b.pos), ply: b.ply,
      last: b.last, log: b.log, taken: b.taken,
    });
  }
  view(): G.View {
    return {
      phase: this.phase.name, left: round(this.phase.left, 100),
      seats: this.seats.map(s => ({ id: s.id, ready: s.ready, left: Math.ceil(s.left * 100 - 1e-6) / 100, pocket: s.pocket, draw: s.draw, wants: s.wants })),
      boards: this.boards.map(b => this.boardView(b)), ends: this.ends,
      standing: this.phase.is('seat') ? this.standing() : [],
    };
  }
  /** Calls stay between partners. */
  viewFor(id: number): G.Own {
    if (id === SPECTATOR) return null;
    const seat = this.seatOf(id);
    return { seat, calls: seat < 0 ? [] : this.calls.filter(c => this.t - c.t < G.CALL && (c.seat === seat || c.seat === G.partnerOf(seat))).slice(-6).map(({ n, seat: s, call }) => ({ n, seat: s, call })), heard: this.answered.get(id) ?? 0 };
  }
}

export const chessClub = G.GAME.server({ input: read, start: ctx => new ChessMatch(ctx) });
