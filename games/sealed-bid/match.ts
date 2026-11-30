import * as G from './rules.ts';
import { read } from './input.ts';
import type { GameMatch, ServerContext } from '../../kit/game.ts';
import { round, shuffle } from '../../kit/math.ts';
import { endMusic } from '../../kit/match/music.ts';
import { Phases } from '../../kit/match/phase.ts';
import { Seats } from '../../kit/match/seats.ts';
import { leaders, outcome } from '../../kit/match/standings.ts';

type Player = {
  id: number; color: number; cash: number; owned: G.Owned[]; fibs: number;
  in: boolean; dozing: boolean; ready: boolean;
  peek: number; claim: G.Kind | null; bid: number | null;
};

export class BidMatch implements GameMatch<G.View, G.Own, G.Input> {
  players: Seats<Player>;
  settings: G.Settings;
  phase = new Phases<G.Phase>('talk');
  lot = -1;
  crate: G.Item[] = [];
  settled = false; ruined = 0;
  sale = { winner: 0, price: 0, cancelled: [] as number[] };
  result: string | null = null;
  private wrecks = shuffle(G.WRECKS);
  private ctx: ServerContext<G.Settings>;

  constructor(ctx: ServerContext<G.Settings>) {
    this.ctx = ctx;
    this.settings = ctx.settings;
    this.players = new Seats<Player>(ctx, (id, color) => ({ id, color, cash: this.settings.money, owned: [], fibs: 0, in: false, dozing: false, ready: false, peek: 0, claim: null, bid: null }));
    for (const p of ctx.players()) this.players.add(p.id, p.color); // anyone away too: their place is kept
    this.nextLot();
    ctx.music.cue('stroll');
  }

  /** Someone new starts level with whoever has least, so leaving and coming back never pays. */
  join(id: number, color: number) {
    const back = this.players.find(id);
    if (back) { back.dozing = false; return; }
    const cash = Math.min(this.settings.money + G.WAGES * this.lot, ...this.players.list.map(p => this.worth(p)));
    this.players.add(id, color).cash = cash;
  }
  leave() {}
  remove(id: number) {
    const p = this.players.find(id);
    if (p) this.players.drop(p);
    if (this.players.list.length < 2 && !this.phase.is('over')) this.finish();
  }

  private nextLot() {
    this.lot++;
    this.sale = { winner: 0, price: 0, cancelled: [] };
    this.settled = false; this.ruined = 0;
    const gap = this.settings.gap, hidden = G.hiddenFor(this.players.list.length);
    this.crate = G.makeCrate(hidden + gap, this.settings.pests);
    // Everyone peeks at a different item, until there are more people than items.
    const seats = shuffle(this.players.list);
    seats.forEach((p, i) => Object.assign(p, { in: true, ready: false, peek: gap + (i % hidden), claim: null, bid: null, cash: p.cash + (this.lot ? G.WAGES : 0) }));
    this.phase.enter('talk', this.settings.time);
  }

  private done(p: Player) {
    return this.phase.is('talk') ? p.claim !== null : this.phase.is('bid') ? p.bid !== null || p.cash < G.STEP : p.ready;
  }
  /** Nobody waits for people who are away or not paying attention. */
  private allDone() {
    const here = this.players.list.filter(p => this.players.connected(p.id) && !p.dozing && (p.in || this.phase.is('open')));
    return here.length > 0 && here.every(p => this.done(p));
  }

  input(id: number, i: G.Input) {
    const p = this.players.find(id);
    if (!p) return;
    if (i.a === 'here') { p.dozing = false; return; }
    if (i.lot !== this.lot) return;
    if (i.a === 'claim') {
      if (!this.phase.is('talk') || !p.in || p.claim) return;
      p.claim = i.kind;
    } else if (i.a === 'bid') {
      const { n } = i;
      if (!this.phase.is('bid') || !p.in || p.bid !== null || n < 0 || n > p.cash || n % G.STEP) return;
      p.bid = n;
    } else {
      if (!this.phase.is('open') || !this.settled) return;
      p.ready = true;
    }
    p.dozing = false;
  }

  tick() {
    const { phase } = this, up = phase.tick();
    if (phase.is('over')) { if (up) this.result = this.outcome(); return; }
    if (phase.is('open') && !this.settled && phase.t >= G.BIDS + G.REVEAL * this.crate.length) this.settle();
    if (!up && !this.allDone()) return;
    if (!phase.is('open')) for (const p of this.players.list) if (p.in && this.players.connected(p.id) && !this.done(p)) p.dozing = true;
    if (phase.is('talk')) this.phase.enter('bid', this.settings.time);
    else if (phase.is('bid')) this.open();
    else if (this.lot + 1 < this.settings.crates) this.nextLot();
    else this.finish();
  }

  private open() {
    this.sale = G.resolve(new Map(this.players.list.map(p => [p.id, p.bid ?? 0])));
    this.phase.enter('open', G.BIDS + G.REVEAL * this.crate.length + G.LINGER);
  }
  /** Money and treasure change hands only once everyone has watched the crate being emptied. */
  private settle() {
    this.settled = true;
    for (const p of this.players.list) if (this.fibbed(p)) p.fibs++;
    const p = this.players.find(this.sale.winner);
    if (!p) return;
    p.cash -= this.sale.price;
    ({ owned: p.owned, ruined: this.ruined } = G.unpack(p.owned, this.crate));
  }
  private fibbed(p: Player) { return p.in && p.claim !== null && p.claim !== this.crate[p.peek].kind; }
  private finish() {
    this.phase.enter('over', G.OVER);
    endMusic(this.ctx, this.leaders().length === 1 ? 'champ' : 'draw');
  }

  worth(p: Player) { return p.cash + G.stock(p.owned).reduce((a, b) => a + b, 0); }
  private leaders() { return leaders(this.players.list, p => this.worth(p)); }
  private outcome() {
    const top = this.leaders();
    return outcome(top.map(p => this.players.name(p.id)), { win: a => `${a} wins with $${this.worth(top[0])}!`, none: 'Auction closed' });
  }

  /** Sent to everyone, so nothing here may be a secret. Hidden items, claims and bids stay on the server until their moment. */
  view(): G.View {
    const { phase } = this, opened = phase.is('open') ? Math.floor((phase.t - G.BIDS) / G.REVEAL) : phase.is('over') ? Infinity : 0;
    const said = !phase.is('talk'), bids = phase.is('open', 'over');
    // Ending early for want of players skips the opening, so that last crate stays shut.
    const shown = (i: number) => (phase.is('over') ? this.settled : this.settled || i < opened) || (!!this.settings.gap && i === 0);
    return {
      clock: this.ctx.music.now(), phase: phase.name, left: round(phase.left, 10), lot: this.lot, lots: this.settings.crates,
      wreck: this.wrecks[this.lot % this.wrecks.length], gap: !!this.settings.gap, items: this.crate.map((it, i) => (shown(i) ? it : null)),
      settled: this.settled, winner: this.sale.winner, price: this.sale.price, cancelled: this.sale.cancelled, ruined: this.ruined,
      players: this.players.list.map(p => ({
        id: p.id, color: p.color, cash: p.cash, worth: this.worth(p), fibs: p.fibs, stock: G.stock(p.owned),
        in: p.in, done: this.done(p), dozing: p.dozing,
        claim: said ? p.claim : null, bid: bids ? p.bid : null, saw: this.settled && p.in ? this.crate[p.peek].kind : null,
      })),
    };
  }
  viewFor(id: number): G.Own {
    const p = this.players.find(id);
    return p?.in ? { peek: p.peek, item: this.crate[p.peek], claim: p.claim, bid: p.bid } : null;
  }
}

export const sealedBid = G.GAME.server({ input: read, start: ctx => new BidMatch(ctx) });
