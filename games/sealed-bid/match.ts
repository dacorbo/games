import * as G from './rules.ts';
import { TICK } from '../../shared/protocol.ts';
import type { Match, MatchContext, ServerGame } from '../../shared/server/match.ts';

type Player = {
  id: number; color: number; cash: number; owned: G.Owned[]; fibs: number;
  in: boolean; dozing: boolean; ready: boolean;
  peek: number; claim: G.Kind | null; bid: number | null;
};

export class BidMatch implements Match {
  players: Player[] = [];
  settings: G.Settings;
  phase: G.Phase = 'talk';
  left = 0; lot = -1;
  crate: G.Item[] = [];
  settled = false; ruined = 0;
  sale = { winner: 0, price: 0, cancelled: [] as number[] };
  result: string | null = null;
  private t = 0;
  private wrecks = G.shuffle(G.WRECKS);
  private ctx: MatchContext;

  constructor(ctx: MatchContext) {
    this.ctx = ctx;
    this.settings = ctx.settings as G.Settings;
    for (const p of ctx.players()) this.add(p.id, p.color, this.settings.money);
    this.nextLot();
    ctx.music.cue('stroll');
  }

  private find(id: number) { return this.players.find(p => p.id === id); }
  private connected(p: Player) { return !!this.ctx.players().find(q => q.id === p.id)?.connected; }
  private add(id: number, color: number, cash: number) {
    this.players.push({ id, color, cash, owned: [], fibs: 0, in: false, dozing: false, ready: false, peek: 0, claim: null, bid: null });
  }
  /** Someone new starts level with whoever has least, so leaving and coming back never pays. */
  join(id: number, color: number) {
    const back = this.find(id);
    if (back) back.dozing = false;
    else this.add(id, color, Math.min(this.settings.money + G.WAGES * this.lot, ...this.players.map(p => this.worth(p))));
  }
  leave() {}
  remove(id: number) {
    this.players = this.players.filter(p => p.id !== id);
    if (this.players.length < 2 && this.phase !== 'over') this.finish();
  }

  private enter(phase: G.Phase, left: number) { this.phase = phase; this.left = left; this.t = 0; }
  private nextLot() {
    this.lot++;
    this.sale = { winner: 0, price: 0, cancelled: [] };
    this.settled = false; this.ruined = 0;
    const gap = this.settings.gap, hidden = G.hiddenFor(this.players.length);
    this.crate = G.makeCrate(hidden + gap, this.settings.pests);
    // Everyone peeks at a different item, until there are more people than items.
    const seats = G.shuffle(this.players);
    seats.forEach((p, i) => Object.assign(p, { in: true, ready: false, peek: gap + (i % hidden), claim: null, bid: null, cash: p.cash + (this.lot ? G.WAGES : 0) }));
    this.enter('talk', this.settings.time);
  }

  private done(p: Player) {
    return this.phase === 'talk' ? p.claim !== null : this.phase === 'bid' ? p.bid !== null || p.cash < G.STEP : p.ready;
  }
  /** Nobody waits for people who are away or not paying attention. */
  private allDone() {
    const here = this.players.filter(p => this.connected(p) && !p.dozing && (p.in || this.phase === 'open'));
    return here.length > 0 && here.every(p => this.done(p));
  }

  input(id: number, data: unknown) {
    const p = this.find(id), i = data as Partial<Record<string, unknown>> | null;
    if (!p || !i || typeof i !== 'object') return;
    if (i.a === 'here') { p.dozing = false; return; }
    if (i.lot !== this.lot) return;
    if (i.a === 'claim') {
      if (this.phase !== 'talk' || !p.in || p.claim || !G.KINDS.includes(i.kind as G.Kind)) return;
      p.claim = i.kind as G.Kind;
    } else if (i.a === 'bid') {
      const n = i.n as number;
      if (this.phase !== 'bid' || !p.in || p.bid !== null || !Number.isInteger(n) || n < 0 || n > p.cash || n % G.STEP) return;
      p.bid = n;
    } else if (i.a === 'ready') {
      if (this.phase !== 'open' || !this.settled) return;
      p.ready = true;
    } else return;
    p.dozing = false;
  }

  tick() {
    this.left = Math.max(0, this.left - TICK);
    this.t += TICK;
    if (this.phase === 'over') { if (this.left === 0) this.result = this.outcome(); return; }
    if (this.phase === 'open' && !this.settled && this.t >= G.BIDS + G.REVEAL * this.crate.length) this.settle();
    if (this.left > 0 && !this.allDone()) return;
    if (this.phase !== 'open') for (const p of this.players) if (p.in && this.connected(p) && !this.done(p)) p.dozing = true;
    if (this.phase === 'talk') this.enter('bid', this.settings.time);
    else if (this.phase === 'bid') this.open();
    else if (this.lot + 1 < this.settings.crates) this.nextLot();
    else this.finish();
  }

  private open() {
    this.sale = G.resolve(new Map(this.players.map(p => [p.id, p.bid ?? 0])));
    this.enter('open', G.BIDS + G.REVEAL * this.crate.length + G.LINGER);
  }
  /** Money and treasure change hands only once everyone has watched the crate being emptied. */
  private settle() {
    this.settled = true;
    for (const p of this.players) if (this.fibbed(p)) p.fibs++;
    const p = this.find(this.sale.winner);
    if (!p) return;
    p.cash -= this.sale.price;
    ({ owned: p.owned, ruined: this.ruined } = G.unpack(p.owned, this.crate));
  }
  private fibbed(p: Player) { return p.in && p.claim !== null && p.claim !== this.crate[p.peek].kind; }
  private finish() {
    this.enter('over', G.OVER);
    const c = this.ctx.music.cue(this.leaders().length === 1 ? 'champ' : 'draw');
    this.ctx.music.cue('lobby', c.start + 4);
  }

  worth(p: Player) { return p.cash + G.stock(p.owned).reduce((a, b) => a + b, 0); }
  private leaders() {
    const best = Math.max(...this.players.map(p => this.worth(p)));
    return this.players.filter(p => this.worth(p) === best);
  }
  private outcome() {
    const top = this.leaders(), names = top.map(p => this.ctx.players().find(q => q.id === p.id)?.name ?? '').filter(Boolean);
    if (!names.length) return 'Auction closed';
    return names.length === 1 ? `${names[0]} wins with $${this.worth(top[0])}!` : names.length === 2 ? `${names[0]} and ${names[1]} tie!` : `${names.length}-way tie!`;
  }

  /** Sent to everyone, so nothing here may be a secret. Hidden items, claims and bids stay on the server until their moment. */
  view(): G.View {
    const opened = this.phase === 'open' ? Math.floor((this.t - G.BIDS) / G.REVEAL) : this.phase === 'over' ? Infinity : 0;
    const said = this.phase !== 'talk', bids = this.phase === 'open' || this.phase === 'over';
    // Ending early for want of players skips the opening, so that last crate stays shut.
    const shown = (i: number) => (this.phase === 'over' ? this.settled : this.settled || i < opened) || (!!this.settings.gap && i === 0);
    return {
      clock: this.ctx.music.now(), phase: this.phase, left: Math.round(this.left * 10) / 10, lot: this.lot, lots: this.settings.crates,
      wreck: this.wrecks[this.lot % this.wrecks.length], gap: !!this.settings.gap, items: this.crate.map((it, i) => (shown(i) ? it : null)),
      settled: this.settled, winner: this.sale.winner, price: this.sale.price, cancelled: this.sale.cancelled, ruined: this.ruined,
      players: this.players.map(p => ({
        id: p.id, color: p.color, cash: p.cash, worth: this.worth(p), fibs: p.fibs, stock: G.stock(p.owned),
        in: p.in, done: this.done(p), dozing: p.dozing,
        claim: said ? p.claim : null, bid: bids ? p.bid : null, saw: this.settled && p.in ? this.crate[p.peek].kind : null,
      })),
    };
  }
  viewFor(id: number): G.Own {
    const p = this.find(id);
    return p?.in ? { peek: p.peek, item: this.crate[p.peek], claim: p.claim, bid: p.bid } : null;
  }
}

export const sealedBid: ServerGame = { info: G.INFO, start: ctx => new BidMatch(ctx) };
