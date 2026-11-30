import { randomInt } from 'node:crypto';
import * as G from './rules.ts';
import { TICK } from '../../shared/protocol.ts';
import type { Match, MatchContext, ServerGame } from '../../shared/server/match.ts';

type Letter = { id: number; steps: number[]; done: number; last: number; spoiled: boolean; prints: G.Case['prints'] };
type Move = { seq: number; dx: number; dy: number; act: boolean; wipe: boolean };
type Seat = {
  id: number; color: number; name: string; x: number; y: number; carry: Letter | null; job: G.Job | null;
  eye: number; cleared: boolean; caged: number; safe: number; found: G.Own['found'];
  queue: Move[]; credit: number; quiet: number; seq: number; act: boolean; wipe: boolean; press: boolean;
  spent: boolean; // finished a job and hasn't let go of the key yet
  called: number; talked: number;
};
type Station = { letter: Letter | null; print: G.Print; foul: G.Foul | null };
const round = (n: number) => Math.round(n * 1000) / 1000;
// Music seeds reach every browser and come from Math.random, whose other results can be worked out from them.
const secure = (n: number) => randomInt(n);

export class PigeonMatch implements Match {
  seats: Seat[] = [];
  stations: Station[] = G.STATIONS.map(() => ({ letter: null, print: null, foul: null }));
  phase: G.Phase = 'intro';
  left = G.INTRO; time = 0; shift: number;
  delivered = 0; strikes = 0; rest = 0;
  settings: G.Settings;
  result: string | null = null;
  /** The secret. Only `viewFor` this player, and `reveal`, may depend on it. */
  readonly cat: number;
  private catSeat: Seat;
  armed = false; wait: number;
  fouls: G.Foul[] = [];
  cases: G.Case[] = [];
  trial: G.Trial | null = null;
  reveal: G.Reveal | null = null;
  heat: { id: number; t: number } | null = null;
  tray: Letter[] = []; // letters put back part done
  flying: { letter: Letter; left: number }[] = [];
  private nextId = 1;
  private finds = 0;
  private events: G.GameEvent[] = [];
  private ctx: MatchContext;
  private pick: (n: number) => number;

  constructor(ctx: MatchContext, pick = secure) {
    this.ctx = ctx; this.pick = pick;
    this.settings = ctx.settings as G.Settings;
    this.shift = this.settings.time;
    this.wait = this.settings.cool / 2;
    const here = ctx.players().filter(p => p.connected);
    here.forEach((p, i) => {
      const a = (i / here.length) * Math.PI * 2;
      this.seats.push({
        id: p.id, color: p.color, name: p.name, x: 9 + Math.cos(a) * 2, y: 6 + Math.sin(a) * 1.2, carry: null, job: null,
        eye: 0, cleared: false, caged: 0, safe: 0, found: null, queue: [], credit: 0, quiet: 0, seq: 0,
        act: false, wipe: false, press: false, spent: false, called: -9, talked: -9,
      });
    });
    this.catSeat = this.seats[pick(this.seats.length)];
    this.cat = this.catSeat.id;
    ctx.music.cue('stroll');
  }

  get quota() { return this.settings.quota * this.seats.length; }
  private find(id: unknown) { return this.seats.find(s => s.id === id); }
  private connected(s: Seat) { return !!this.ctx.players().find(p => p.id === s.id)?.connected; }
  private here() { return this.seats.filter(s => this.connected(s)); }

  /** Late joiners watch. Seating them would tell everyone they can't be the stool pigeon. */
  join(id: number) {
    const s = this.find(id);
    if (!s) return;
    // A reloaded browser counts its moves from 1 again.
    Object.assign(s, { queue: [], seq: 0, act: false, wipe: false, press: false, name: this.ctx.players().find(p => p.id === id)?.name ?? s.name });
  }
  leave(id: number) {
    const s = this.find(id);
    if (!s) return;
    this.dropAll(s);
    Object.assign(s, { eye: 0, queue: [], act: false, wipe: false, press: false, job: null });
  }
  remove(id: number) {
    const s = this.find(id);
    if (!s) return;
    this.dropAll(s);
    this.seats = this.seats.filter(q => q !== s);
    for (const q of this.seats) if (q.eye === id) q.eye = 0;
    if (this.phase === 'over') return;
    if (this.trial) { if (this.trial.id === id) this.resume(); else if (this.trial.sing === id) this.trial.sing = 0; }
    if (id === this.cat) this.end('none', 'The stool pigeon flew the coop.');
    else if (this.seats.length < G.MIN_LEFT) this.end('none', 'Too few pigeons left to carry on.');
  }
  private dropAll(s: Seat) { if (s.carry) this.tray.push(s.carry); s.carry = null; }

  input(id: number, data: unknown) {
    const s = this.find(id), i = data as Partial<Record<string, unknown>> | null;
    if (!s || !i || typeof i !== 'object') return;
    if (i.a === 'move') {
      if (!Number.isSafeInteger(i.seq) || (i.seq as number) <= (s.queue.at(-1)?.seq ?? s.seq)) return;
      if (!Number.isFinite(i.dx) || !Number.isFinite(i.dy) || s.queue.length >= 30) return;
      const clamp = (v: unknown) => Math.max(-1, Math.min(1, v as number));
      s.queue.push({ seq: i.seq as number, dx: clamp(i.dx), dy: clamp(i.dy), act: i.act === true, wipe: i.wipe === true });
    } else if (i.a === 'eye') {
      if (this.phase !== 'play') return;
      const at = this.find(i.id);
      if (i.id === 0) s.eye = 0;
      else if (at && at !== s && !at.cleared) s.eye = at.id;
    } else if (i.a === 'sing') {
      const on = this.find(i.id);
      if (this.phase !== 'grill' || this.trial!.id !== id || !on || on === s || this.trial!.sing === on.id) return;
      this.trial!.sing = on.id;
      this.events.push({ e: 'sing', id, on: on.id });
    } else if (i.a === 'dirty') {
      if (id === this.cat && this.phase === 'play' && this.wait <= 0) this.armed = !this.armed;
    } else if (i.a === 'call') {
      if (!Number.isInteger(i.n) || !G.CALLS[i.n as number] || this.time - s.called < 1) return;
      const at = G.spotAt(s), n = i.n as number;
      if (n >= 2 && (at < 0 || at > 3)) return;
      s.called = this.time;
      this.events.push({ e: 'call', id, n, station: n >= 2 ? at : -1 });
    } else if (i.a === 'talk') {
      if (typeof i.text !== 'string' || this.time - s.talked < 0.7) return;
      const text = i.text.replace(/[\p{C}]/gu, '').trim().slice(0, G.TALK_MAX);
      if (!text) return;
      s.talked = this.time;
      this.events.push({ e: 'talk', id, text });
    }
  }

  tick() {
    this.time += TICK;
    for (const s of this.seats) this.move(s);
    if (this.phase === 'play') { this.play(); this.settle(); return; }
    this.left = Math.max(0, this.left - TICK);
    if (this.phase === 'intro' && !this.left) this.phase = 'play';
    else if (this.phase === 'grill') this.grill();
    else if (this.phase === 'verdict' && !this.left) this.resume();
    else if (this.phase === 'over' && !this.left) this.result = this.headline();
  }

  /** Never more than one move per tick on average, however fast they are sent. */
  private move(s: Seat) {
    s.credit = Math.min(10, s.credit + 1);
    s.quiet += TICK;
    const free = !s.caged && (this.phase === 'play' || (this.phase === 'grill' && this.trial!.id !== s.id));
    while (s.queue.length && s.credit >= 1) {
      const m = s.queue.shift()!;
      s.credit--; s.seq = m.seq; s.quiet = 0;
      if (m.act && !s.act) s.press = true;
      s.act = m.act; s.wipe = m.wipe;
      if (free) G.walk(s, m.dx, m.dy, TICK);
    }
    if (s.quiet > 0.4) s.act = s.wipe = false;
    if (!s.act && !s.wipe) s.spent = false;
    if (this.phase !== 'play' || s.caged) s.press = false;
  }

  private play() {
    this.shift = Math.max(0, this.shift - TICK);
    this.rest = Math.max(0, this.rest - TICK);
    this.wait = Math.max(0, this.wait - TICK);
    for (const s of this.seats) {
      if (s.caged) {
        s.caged = Math.max(0, s.caged - TICK);
        if (!s.caged) { s.y = 2.6; this.events.push({ e: 'freed', id: s.id }); }
      } else if (this.shift) this.hands(s);
      else s.job = null;
    }
    this.flying = this.flying.filter(f => {
      if ((f.left -= TICK) > 0) return true;
      if (f.letter.spoiled) {
        this.strikes++;
        this.cases.push({ id: f.letter.id, prints: this.settings.prints ? f.letter.prints : [] });
        this.events.push({ e: 'caught' });
      } else { this.delivered++; this.events.push({ e: 'home' }); }
      return false;
    });
    this.stares();
  }
  private settle() {
    if (this.phase !== 'play') return;
    if (this.strikes >= this.settings.strikes) this.end('cat', 'The post office is ruined.');
    else if (this.delivered >= this.quota) this.end('crew', 'Every letter got through.');
    // Letters already in the air when the shift ends still count.
    else if (!this.shift && !this.flying.length) this.end('cat', 'The shift ended with mail still to send.');
  }

  /** Whoever did the last step may not do the next, unless there is nobody else. */
  private barred(s: Seat, l: Letter) { return l.last === s.id && this.here().some(q => q !== s && !q.caged); }
  private busy(at: number, s: Seat) { return this.seats.some(q => q !== s && q.job?.at === at); }

  private hands(s: Seat) {
    const at = G.spotAt(s), st = this.stations[at];
    if (s.press) { s.press = false; this.pressed(s, at, st); }
    // Walking off, letting go, or the letter being taken all stop a job.
    if (s.job && (s.job.at !== at || (s.job.kind === 'work' ? !s.act || !this.workable(s, st) : !s.wipe))) s.job = null;
    if (!s.job && st && !s.carry && !s.spent && !this.busy(at, s)) {
      if (s.act && this.workable(s, st)) s.job = { kind: 'work', at, u: 0 };
      else if (s.wipe && !s.act) s.job = { kind: 'wipe', at, u: 0 };
    }
    if (!s.job) return;
    s.job.u += TICK / (s.job.kind === 'work' ? G.WORK : G.WIPE);
    if (s.job.u < 1) return;
    const { kind } = s.job;
    s.job = null; s.spent = true;
    if (kind === 'work') this.worked(s, st, at); else this.wiped(s, st, at);
    // Every job takes the same time and looks the same, dirty or not.
    if (s.id === this.cat && this.armed && !st.foul) {
      st.foul = { at: round(this.time), station: at, how: kind, hit: false };
      this.fouls.push(st.foul);
      this.armed = false; this.wait = this.settings.cool;
    }
  }
  private workable(s: Seat, st: Station | undefined) { return !!st?.letter && !this.finishedHere(st) && !this.barred(s, st.letter); }
  private finishedHere(st: Station) { return st.letter!.steps[st.letter!.done] !== this.stations.indexOf(st); }

  private pressed(s: Seat, at: number, st: Station | undefined) {
    const put = () => { this.events.push({ e: 'put', id: s.id }); }, took = () => { this.events.push({ e: 'take', id: s.id }); };
    if (at === G.TRAY) {
      if (s.carry) { this.tray.push(s.carry); s.carry = null; put(); }
      else if ((s.carry = this.tray.shift() ?? this.fresh())) took();
    } else if (at === G.WINDOW && s.carry && s.carry.done === G.STEPS) {
      const [a, b] = G.FLIGHT;
      this.flying.push({ letter: s.carry, left: a + (this.pick(1000) / 1000) * (b - a) });
      s.carry = null;
      this.events.push({ e: 'launch', id: s.id });
    } else if (st && !this.busy(at, s)) {
      if (s.carry) {
        if (s.carry.steps[s.carry.done] !== at || (st.letter && !this.finishedHere(st))) return;
        [s.carry, st.letter] = [st.letter, s.carry]; // trades it for a finished one, so full beaks never block each other
        put();
      } else if (st.letter && !this.workable(s, st)) { s.carry = st.letter; st.letter = null; s.spent = true; took(); }
    }
  }
  private loose() { return this.tray.length + this.stations.filter(s => s.letter).length + this.seats.filter(s => s.carry).length; }
  /** How many letters could be picked up from the tray now. */
  private waiting() { return this.tray.length + Math.max(0, Math.max(3, this.seats.length) - this.loose()); }
  private fresh(): Letter | null {
    if (!this.waiting()) return null;
    const order = [0, 1, 2, 3];
    for (let i = 3; i > 0; i--) { const j = this.pick(i + 1); [order[i], order[j]] = [order[j], order[i]]; }
    return { id: this.nextId++, steps: order.slice(0, G.STEPS), done: 0, last: 0, spoiled: false, prints: [] };
  }
  private worked(s: Seat, st: Station, at: number) {
    const l = st.letter!;
    if (st.foul) { st.foul.hit = true; l.spoiled = true; st.foul = null; }
    l.prints.push({ station: at, print: st.print });
    l.last = s.id; l.done++;
    st.print = { id: s.id, color: s.color, name: s.name };
    this.events.push({ e: 'stamp', id: s.id });
  }
  private wiped(s: Seat, st: Station, at: number) {
    s.found = { n: ++this.finds, station: at, fouled: !!st.foul };
    st.foul = null; st.print = null;
    this.events.push({ e: 'wiped', id: s.id });
  }

  // ---- the stool ----
  private stares() {
    const here = this.here();
    const target = this.rest || !this.shift ? undefined : this.seats.find(t => !t.caged && !t.cleared && this.time >= t.safe && this.connected(t)
      && here.filter(s => s.eye === t.id).length >= G.needed(here.length - 1));
    if (!target) { this.heat = null; return; }
    if (this.heat?.id !== target.id) this.heat = { id: target.id, t: 0 };
    if ((this.heat.t += TICK) < G.HEAT) return;
    this.heat = null;
    this.phase = 'grill'; this.left = this.settings.grill;
    this.trial = { id: target.id, sing: 0, caged: null, cage: 0, spring: 0 };
    // Everyone starts in the undecided strip, so nobody votes by accident.
    const crowd = this.seats.filter(s => s !== target && !s.caged);
    crowd.forEach((s, i) => { s.x = 9 + (i - (crowd.length - 1) / 2) * 0.5; s.y = 7.4 + (i % 2) * 0.7; });
    [target.x, target.y] = G.STOOL;
    for (const s of this.seats) { s.job = null; s.eye = 0; }
    this.events.push({ e: 'grill', id: target.id });
    this.ctx.music.cue('duel');
  }
  private grill() {
    const t = this.trial!, voters = this.here().filter(s => s.id !== t.id && !s.caged);
    t.cage = voters.filter(s => G.side(s.x) < 0).length;
    t.spring = voters.filter(s => G.side(s.x) > 0).length;
    if (voters.length && t.cage + t.spring === voters.length) this.left = Math.min(this.left, 5);
    if (this.left) return;
    const s = this.find(t.id)!;
    t.caged = t.cage > t.spring && t.cage >= 2;
    this.events.push({ e: 'verdict', id: s.id, caged: t.caged });
    if (t.caged && s.id === this.cat) return this.end('crew', 'You put the right bird on the stool.');
    this.phase = 'verdict'; this.left = G.VERDICT;
    if (t.caged) {
      this.strikes += G.WRONG;
      s.caged = G.CAGED; s.cleared = true;
      this.dropAll(s);
      [s.x, s.y] = G.CAGE;
    } else s.safe = this.time + G.VERDICT + G.SPRUNG;
  }
  private resume() {
    this.phase = 'play'; this.left = 0; this.trial = null; this.rest = G.REST;
    this.ctx.music.cue('stroll');
    this.settle();
  }

  private end(win: G.Reveal['win'], why: string) {
    const c = this.catSeat;
    this.phase = 'over'; this.left = G.OVER;
    this.heat = null;
    for (const s of this.seats) s.job = null;
    this.reveal = { id: c.id, name: c.name, color: c.color, win, why, fouls: this.fouls };
    const cue = this.ctx.music.cue(win === 'none' ? 'draw' : 'champ');
    this.ctx.music.cue('lobby', cue.start + 4);
  }
  private headline() {
    const { name, win } = this.reveal!;
    return win === 'crew' ? `The crew wins! ${name} was the stool pigeon.` : win === 'cat' ? `${name}, the stool pigeon, wins!` : `No winner. ${name} was the stool pigeon.`;
  }

  private show(l: Letter | null): G.LetterView | null { return l && { id: l.id, steps: l.steps, done: l.done, last: l.last }; }
  view(): G.View {
    const view: G.View = {
      time: this.time, clock: this.ctx.music.now(), phase: this.phase, left: this.left, shift: this.shift,
      players: this.seats.map(s => ({
        id: s.id, color: s.color, x: round(s.x), y: round(s.y), carry: this.show(s.carry), job: s.job && { ...s.job, u: round(s.job.u) },
        eye: s.eye, cleared: s.cleared, caged: s.caged,
      })),
      stations: this.stations.map(s => ({ letter: this.show(s.letter), print: this.settings.prints ? s.print : null })),
      tray: this.waiting(), flying: this.flying.length,
      delivered: this.delivered, quota: this.quota, strikes: this.strikes, limit: this.settings.strikes,
      heat: this.heat && { id: this.heat.id, u: round(this.heat.t / G.HEAT) }, rest: this.rest, trial: this.trial,
      cases: this.cases, events: this.events, reveal: this.reveal,
    };
    this.events = [];
    return view;
  }
  viewFor(id: number): G.Own {
    const s = this.find(id);
    if (!s) return { ack: 0, role: 'watching', found: null, dirty: null };
    const cat = id === this.cat;
    return {
      ack: s.seq, role: cat ? 'cat' : 'crew', found: s.found,
      dirty: cat ? { armed: this.armed, wait: this.wait, stations: this.stations.flatMap((st, i) => (st.foul ? [i] : [])) } : null,
    };
  }
}

export const stoolPigeon: ServerGame = { info: G.INFO, start: ctx => new PigeonMatch(ctx) };
