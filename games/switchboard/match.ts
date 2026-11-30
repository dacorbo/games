import * as G from './rules.ts';
import { TICK } from '../../shared/protocol.ts';
import type { Match, MatchContext, ServerGame } from '../../shared/server/match.ts';

/** Something one operator has in front of them. `home` is whose it is, `holder` who has it while they are away. */
type Held = { home: number; holder: number };
type Slip = Held & { note: G.Note };
type Jack = Held & { house: number; cord: number | null };
type Scrap = Held & { kin: number | null };
type Call = Held & { id: number; caller: number; ask: G.Ask; kind: G.Kind; opening: number; target: number; left: number; full: number; age: number; cord: number | null; scrap: Scrap | null; graced: boolean };
type Cord = { ring: number; talk: number; dead: boolean };

export class SwitchboardMatch implements Match {
  phase: G.Phase = 'intro';
  left = G.INTRO; time = 0; stage = 0; water = 0;
  result: string | null = null;
  slips: Slip[] = []; jacks: Jack[] = []; calls: Call[] = []; cords: Cord[];
  /** Where everyone is now, by resident. */
  readonly at = new Map<number, number>();
  readonly settings: G.Settings;
  private seats = new Set<number>();
  private tally: [number, number, number][] = G.STAGES.map(() => [0, 0, 0]);
  private streak = 0; private best = 0; private fastest: number | null = null;
  private next = 0; private nextMove = 8; private nextDead = 6; private newStage = true;
  private ids = 0; private recent: number[] = [];
  private won = false;
  private events: G.GameEvent[] = [];
  private ctx: MatchContext;
  private random: () => number;

  constructor(ctx: MatchContext, random: () => number = Math.random) {
    this.ctx = ctx; this.random = random;
    this.settings = ctx.settings as G.Settings;
    const here = this.here(), n = here.length;
    this.seats = new Set(ctx.players().map(p => p.id));
    this.cords = Array.from({ length: G.cordsFor(n) }, () => ({ ring: 0, talk: 0, dead: false }));
    const count = G.residentsFor(n), pickN = (list: unknown[]) => this.shuffle([...list.keys()]).slice(0, count);
    const people = pickN(G.NAMES), houses = pickN(G.HOUSES), trades = pickN(G.TRADES);
    people.forEach((p, i) => this.at.set(p, houses[i]));
    let turn = 0;
    const deal = () => { const id = here[turn++ % n]; return { home: id, holder: id }; };
    for (const house of this.shuffle([...houses])) this.jacks.push({ ...deal(), house, cord: null });
    const notes = (list: G.Note[]) => { for (const note of this.shuffle(list)) this.slips.push({ ...deal(), note }); };
    notes(people.map((who, i) => ({ k: 'lives', who, house: houses[i] })));
    notes(people.map((who, i) => ({ k: 'trade', who, trade: trades[i] })));
    const pairs = this.shuffle([...people]);
    notes(pairs.filter((_, i) => i % 2 === 0).map((who, i) => ({ k: 'kin', who, and: pairs[i * 2 + 1], kin: i % G.KIN.length })));
    ctx.music.cue('stroll');
  }

  // ---- who holds what ----
  private here() { return this.ctx.players().filter(p => p.connected).map(p => p.id); }
  private pick<T>(list: readonly T[]): T { return list[Math.floor(this.random() * list.length)]; }
  private shuffle<T>(a: T[]): T[] {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  private scraps() { return this.calls.flatMap(c => c.scrap ?? []); }
  private piles(): Held[][] { return [this.jacks, this.slips, this.calls, this.scraps()]; }
  /** Whoever has least of something, at random among equals. */
  private lightest(ids: number[], pile: Held[]) {
    const load = (id: number) => pile.filter(h => h.holder === id).length;
    return this.shuffle([...ids]).reduce((a, b) => (load(b) < load(a) ? b : a));
  }
  /** Everything goes to its owner if they are here, or else to someone who is. */
  private settle() {
    const here = this.here();
    if (!here.length) return;
    for (const pile of this.piles()) for (const h of pile) {
      if (here.includes(h.home)) h.holder = h.home;
      else if (!here.includes(h.holder)) h.holder = this.lightest(here, pile);
    }
    // Time to take stock, once per call so that nobody can stall by reconnecting.
    for (const c of this.calls) if (!c.graced) { c.graced = true; c.left += G.GRACE; c.full += G.GRACE; }
  }
  join(id: number) {
    const fresh = !this.seats.has(id);
    this.seats.add(id);
    // Anything whose owner went while the room was empty.
    for (const pile of this.piles()) for (const h of pile) if (!this.seats.has(h.home)) h.home = this.seats.has(h.holder) ? h.holder : id;
    if (fresh) for (const pile of [this.jacks, this.slips] as Held[][]) {
      for (const fair = Math.floor(pile.length / this.seats.size); pile.filter(h => h.home === id).length < fair;) {
        const count = (o: number) => pile.filter(h => h.home === o).length;
        const most = [...this.seats].filter(o => o !== id).reduce((a, b) => (count(b) > count(a) ? b : a));
        const taken = this.pick(pile.filter(h => h.home === most));
        taken.home = taken.holder = id;
      }
    }
    this.settle();
    this.events.push({ e: 'seats', id, here: true });
  }
  leave(id: number) {
    this.settle();
    this.events.push({ e: 'seats', id, here: false });
  }
  remove(id: number) {
    this.seats.delete(id);
    this.settle();
    for (const pile of this.piles()) for (const h of pile) if (h.home === id) h.home = h.holder;
  }

  // ---- cords ----
  private callOn(i: number) { return this.calls.find(c => c.cord === i); }
  private jackOn(i: number) { return this.jacks.find(j => j.cord === i); }
  private free(i: number) { return !this.cords[i].dead && !this.callOn(i) && !this.jackOn(i); }
  private clear(i: number) {
    const c = this.callOn(i), j = this.jackOn(i);
    if (c) c.cord = null;
    if (j) j.cord = null;
    Object.assign(this.cords[i], { ring: 0, talk: 0 });
  }
  input(id: number, data: unknown) {
    const i = data as Partial<Record<string, unknown>> | null;
    if (this.phase !== 'play' || !i || typeof i !== 'object') return;
    const end = i.on === 'call' ? this.calls.find(c => c.id === i.id) : i.on === 'house' ? this.jacks.find(j => j.house === i.id) : undefined;
    if (!end || end.holder !== id || (end.cord !== null && this.cords[end.cord].talk)) return;
    if (i.a === 'pull') {
      if (end.cord === null) return;
      this.cords[end.cord].ring = 0;
      end.cord = null;
      this.event('pull');
    } else if (i.a === 'plug') {
      const n = i.cord as number, cord = Number.isInteger(n) ? this.cords[n] : undefined;
      if (!cord || cord.dead || cord.talk || end.cord === n || (i.on === 'call' ? this.callOn(n) : this.jackOn(n))) return;
      if (end.cord !== null) this.cords[end.cord].ring = 0;
      end.cord = n;
      if (this.callOn(n) && this.jackOn(n)) cord.ring = G.RING;
      this.event('plug');
    }
  }
  private event(e: Exclude<G.GameEvent['e'], 'seats'>) { if (this.events.length < 60) this.events.push({ e }); }

  // ---- the night ----
  tick() {
    const n = this.here().length;
    if (!n) return; // the storm waits for someone to come back
    if (this.phase === 'intro') { if ((this.left -= TICK) <= 0) { this.phase = 'play'; this.event('stage'); } return; }
    if (this.phase === 'over') { if ((this.left -= TICK) <= 0) this.result = this.won ? `Dawn! ${this.through} calls put through` : `The exchange flooded at ${G.hour(this.done)}`; return; }
    this.time += TICK;
    if (this.time >= this.settings.length) return this.finish(true);
    const stage = Math.floor(this.done * G.STAGES.length);
    if (stage !== this.stage) {
      this.stage = stage; this.newStage = true;
      this.event('stage');
      if (stage === G.STAGES.length - 1) this.ctx.music.cue('duel');
    }
    this.cords.forEach((c, i) => {
      if (c.talk) { if ((c.talk -= TICK) <= 0) this.clear(i); }
      else if (c.ring && (c.ring -= TICK) <= 0) this.answer(i);
    });
    for (const c of [...this.calls]) {
      c.age += TICK;
      if (c.cord !== null && this.cords[c.cord].ring) continue; // they wait while it rings
      if ((c.left -= TICK) <= 0) this.drop(c);
    }
    if (this.water >= G.FULL) return this.finish(false);
    this.next -= TICK;
    if (!this.calls.length) this.next = Math.min(this.next, 3);
    if (this.next <= 0 && this.calls.length < Math.min(G.atOnce(n), this.cords.filter(c => !c.dead).length)) { this.ring(); this.next = G.gap(n, this.done, this.settings); }
    if (G.movesIn(this.settings, this.stage) && (this.nextMove -= TICK) <= 0) { this.move(); this.nextMove = this.stage === 4 ? 24 : 36; }
    if (this.stage === 4 && this.cords.filter(c => c.dead).length < 2 && (this.nextDead -= TICK) <= 0) {
      const idle = [...this.cords.keys()].filter(i => this.free(i));
      if (idle.length) { this.cords[this.pick(idle)].dead = true; this.nextDead = this.settings.length / 20; this.event('dead'); }
    }
  }
  get done() { return this.time / this.settings.length; }
  get through() { return this.tally.reduce((a, t) => a + t[0], 0); }
  private finish(won: boolean) {
    this.won = won; this.phase = 'over'; this.left = G.OVER;
    const c = this.ctx.music.cue(won ? 'champ' : 'draw');
    this.ctx.music.cue('lobby', c.start + 4);
  }
  private drop(c: Call) {
    if (c.cord !== null) this.cords[c.cord].ring = 0;
    this.calls.splice(this.calls.indexOf(c), 1);
    this.tally[this.stage][1]++; this.streak = 0;
    this.water = Math.min(G.FULL, this.water + G.LOST);
    this.event('lost');
  }
  private answer(i: number) {
    const call = this.callOn(i)!, jack = this.jackOn(i)!;
    this.cords[i].ring = 0;
    if (this.at.get(call.target) !== jack.house) {
      this.clear(i);
      this.tally[this.stage][2]++; this.streak = 0;
      this.water = Math.min(G.FULL, this.water + G.WRONG);
      this.event('wrong');
      return;
    }
    this.calls.splice(this.calls.indexOf(call), 1);
    this.cords[i].talk = G.TALK;
    this.tally[this.stage][0]++;
    this.best = Math.max(this.best, ++this.streak);
    this.fastest = Math.min(this.fastest ?? Infinity, call.age);
    this.water = Math.max(0, this.water - G.THROUGH);
    this.event('through');
  }

  // ---- trouble ----
  private kind(): G.Kind {
    const first = this.newStage, r = this.random();
    this.newStage = false;
    const hard = this.settings.crossed ? 'split' : 'kin';
    switch (this.stage) {
      case 0: return 'name';
      case 1: return first || r < 0.7 ? 'trade' : 'name';
      case 2: return first || r < 0.5 ? 'kin' : 'trade';
      case 3: return first || r < 0.6 ? hard : 'kin';
      default: return r < 0.5 ? hard : r < 0.8 ? 'kin' : 'trade';
    }
  }
  private ring() {
    const busy = new Set([...this.calls.map(c => this.at.get(c.target)), ...this.jacks.filter(j => j.cord !== null && this.cords[j.cord].talk).map(j => j.house)]);
    const open = [...this.at.keys()].filter(p => !busy.has(this.at.get(p)!)), fresh = open.filter(p => !this.recent.includes(p));
    if (!open.length) return;
    const target = this.pick(fresh.length ? fresh : open), kind = this.kind();
    this.recent = [target, ...this.recent].slice(0, 4);
    const pair = this.slips.map(s => s.note).find(n => n.k === 'kin' && (n.who === target || n.and === target)) as Extract<G.Note, { k: 'kin' }>;
    const viaKin = kind === 'kin' || (kind === 'split' && this.random() < 0.65);
    const asked = viaKin ? (pair.who === target ? pair.and : pair.who) : target;
    const trade = this.slips.map(s => s.note).find(n => n.k === 'trade' && n.who === asked) as Extract<G.Note, { k: 'trade' }>;
    const byName = kind === 'name' || (kind === 'kin' && this.stage === 2);
    const ask: G.Ask = byName ? { who: asked } : { trade: trade.trade };
    if (viaKin && kind === 'kin') ask.kin = pair.kin;
    // Whoever takes the call never has the jack it needs, if there is anyone else.
    const here = this.here(), jack = this.jacks.find(j => j.house === this.at.get(target))!, others = here.filter(id => id !== jack.holder);
    const mine = this.lightest(others.length ? others : here, this.calls);
    const listeners = here.filter(id => id !== mine);
    let scrap: Scrap | null = null;
    if (kind === 'split') {
      const id = this.lightest(listeners.length ? listeners : here, this.scraps());
      scrap = { home: id, holder: id, kin: viaKin ? pair.kin : null };
    }
    const used = this.calls.map(c => c.caller), left = G.PATIENCE[kind] * (1.1 - 0.2 * this.done) * this.settings.pressure / 100;
    this.calls.push({
      home: mine, holder: mine, id: ++this.ids, caller: this.pick([...G.CALLERS.keys()].filter(c => !used.includes(c))), ask, kind,
      opening: Math.floor(this.random() * G.OPENINGS.length), target, left, full: left, age: 0, cord: null, scrap, graced: false,
    });
    this.event('call');
  }
  /** The directory keeps the old address, so only whoever gets the slip knows. Nobody moves while a caller wants them. */
  private move() {
    const still = [...this.at.keys()].filter(p => !this.calls.some(c => c.target === p));
    if (!still.length) return;
    const who = this.pick(still), house = this.pick(this.jacks.map(j => j.house).filter(h => h !== this.at.get(who)));
    const here = this.here(), old = this.slips.find(s => s.note.k === 'lives' && s.note.who === who)!, others = here.filter(id => id !== old.holder);
    const id = this.lightest(others.length ? others : here, this.slips.filter(s => s.note.k === 'moved'));
    this.slips = this.slips.filter(s => !(s.note.k === 'moved' && s.note.who === who));
    this.slips.push({ home: id, holder: id, note: { k: 'moved', who, house, at: G.hour(this.done) } });
    this.at.set(who, house);
    this.event('moved');
  }

  private cordView(i: number): G.Cord {
    const c = this.cords[i];
    return c.dead ? 'dead' : c.talk ? 'talking' : c.ring ? 'ringing' : this.callOn(i) ? 'caller' : this.jackOn(i) ? 'house' : 'free';
  }
  view(): G.View {
    const view: G.View = {
      clock: this.ctx.music.now(), phase: this.phase, left: this.phase === 'play' ? this.settings.length - this.time : this.left, done: this.done, stage: this.stage,
      water: this.water, waiting: this.calls.length, cords: this.cords.map((_, i) => this.cordView(i)), events: this.events, through: this.through,
      lost: this.tally.reduce((a, t) => a + t[1], 0), wrong: this.tally.reduce((a, t) => a + t[2], 0),
      report: this.phase === 'over' ? { won: this.won, hour: G.hour(this.done), stages: this.tally, streak: this.best, fastest: this.fastest } : null,
    };
    this.events = [];
    return view;
  }
  viewFor(id: number): G.Own {
    const mine = <T extends Held>(pile: T[]) => pile.filter(h => h.holder === id);
    return {
      calls: mine(this.calls).map(({ id, caller, ask, scrap, opening, left, full, cord }) => ({ id, caller, ask, split: !!scrap, opening, left: Math.round(left * 10) / 10, full, cord })),
      scraps: this.calls.flatMap(c => (c.scrap?.holder === id ? [{ caller: c.caller, kin: c.scrap.kin }] : [])),
      houses: mine(this.jacks).map(({ house, cord }) => ({ house, cord })),
      notes: mine(this.slips).map(s => s.note),
    };
  }
}

export const switchboard: ServerGame = { info: G.INFO, start: ctx => new SwitchboardMatch(ctx) };
