// Runs our own miner ahead of the server, on the terrain we know of. What we dig is tentative until the server says the same.
import * as G from './rules.ts';
import * as P from './physics.ts';
import { ROCK, UNKNOWN, unpack, type Ground } from './mine.ts';
import { clear } from './sight.ts';
import { TICK } from '../../shared/protocol.ts';

export type Hit = P.Hit | { e: 'take'; id: number; kind: number };

/** How many ticks someone may fall behind before they are moved along without their say. */
const HOLD = 24;
/** More than this and it is a jump, not a correction. */
const JUMP = 7, AHEAD = 45;

export class Predictor {
  /** The mine as far as we know, including what we have just dug. Unknown is rock. */
  ground: Ground = { W: 0, H: 0, cells: new Uint8Array(0) };
  /** 1 for each cell we have seen. */
  known = new Uint8Array(0);
  body: P.Body | null = null;
  seq = 0;
  /** How far we are drawn from where we are. Fades quickly. */
  off = { x: 0, y: 0 };
  /** Cells whose value changed since the caller last emptied this, for redrawing. null means all of them. */
  changed: Set<number> | null = null;
  private pending: G.Input[] = [];
  private undo: [cell: number, value: number][] = [];
  private env: P.Env = { water: 1e9, cx: 0, floor: 0, dump: false };
  private going = false;
  /** Loose ore we have picked up, as far as we can tell. */
  readonly took = new Set<number>();
  private loot: G.Loot[] = []; private safeLoot: G.Loot[] = [];
  private seen: G.Seen[] = [];
  private since = 0;

  /** Takes in a server state, then replays the inputs it doesn't have yet. */
  snap(view: G.View, own: G.Own) {
    const { W, H, cx } = view.mine, was = this.body;
    const now = this.ground;
    for (const [i, v] of this.undo.reverse()) if (i < now.cells.length) { now.cells[i] = v; this.changed?.add(i); }
    this.undo = [];
    if (own.map || now.W !== W || now.H !== H) {
      const cells = own.map ? unpack(own.map, W * H) : new Uint8Array(W * H).fill(UNKNOWN);
      this.known = cells.map(v => (v === UNKNOWN ? 0 : 1));
      this.ground = { W, H, cells: cells.map(v => (v === UNKNOWN ? ROCK : v)) };
      this.changed = null;
    }
    for (const c of own.cells) { const i = Math.floor(c / 64); this.ground.cells[i] = c % 64; this.known[i] = 1; this.changed?.add(i); }
    this.env = { water: view.water, cx, floor: view.cage.floor, dump: view.cage.state === 'overload' };
    this.going = view.phase === 'play';
    // Ore still rolling, or that someone else is after, is the server's to give.
    const still = this.loot, rivals = own.seen.filter(o => !o.ride && !o.stun);
    this.safeLoot = own.loot.filter(l => still.some(o => o[0] === l[0] && Math.abs(o[2] - l[2]) + Math.abs(o[3] - l[3]) < 0.02) && !rivals.some(o => Math.hypot(o.x - l[2], o.y - l[3]) < 2.5));
    this.loot = own.loot; this.seen = own.seen; this.since = 0; this.took.clear();
    this.pending = this.pending.filter(p => p.seq > own.ack);
    this.body = own.body && P.copy(own.body);
    if (!this.going) this.pending = [];
    else if (this.body) for (const p of this.pending) this.step(this.body, p);
    if (!was || !this.body) { this.off = { x: 0, y: 0 }; return; }
    const x = this.off.x + was.x - this.body.x, y = this.off.y + was.y - this.body.y;
    this.off = Math.hypot(x, y) > JUMP || this.body.ride ? { x: 0, y: 0 } : { x, y };
  }
  /** One TICK of our own controls. Send what comes back, and play what it hit. */
  tick(k: P.Control & { dyn?: boolean }): { input: G.Input | null; hits: Hit[] } {
    if (!this.body || !this.going || this.pending.length >= AHEAD) return { input: null, hits: [] };
    const input: G.Input = { seq: ++this.seq, dx: k.dx, dy: k.dy, ram: k.ram, dump: k.dump, dyn: !!k.dyn };
    this.pending.push(input);
    return { input, hits: this.step(this.body, input) };
  }
  private step(b: P.Body, k: P.Control) {
    const hits: Hit[] = P.step(this.ground, b, k, this.env), t = this.since += TICK;
    if (b.ram && !b.ride && this.seen.some(o => !o.ride && !o.safe && Math.hypot(o.x - b.x, o.y - b.y) < G.RAM_REACH && clear(this.ground, b.x, b.y, o.x, o.y))) P.bounce(b);
    if (!b.stun && !b.ride) for (const [id, kind, x, y, wait] of this.safeLoot) {
      if (wait > t - 0.05 || this.took.has(id) || Math.abs(b.x - x) > G.TAKE_X || Math.abs(b.y - y) > G.TAKE_Y || P.load(b) + G.WEIGHT[kind] > P.CART) continue;
      this.took.add(id); b.cart.push(kind); hits.push({ e: 'take', id, kind });
    }
    for (const h of hits) if (h.e === 'dug') { this.undo.push([h.i, h.v]); this.changed?.add(h.i); }
    return hits;
  }
  fade(dt: number) { const k = Math.exp(-dt * 9); this.off.x *= k; this.off.y *= k; }
}

/** The server's side: inputs in order, one a tick on average, so replaying them gives exactly what happened here. */
export class Inbox {
  ack = 0;
  private queue: G.Input[] = [];
  private credit = 0;
  push(i: G.Input) {
    if (i.seq <= (this.queue.at(-1)?.seq ?? this.ack)) return;
    this.queue.push(i);
    if (this.queue.length > HOLD) this.queue.shift();
  }
  /** Earned credit absorbs jitter without letting anyone outrun real time, or fall far behind it by saying nothing. A long gap lets go of everything. */
  next(): (P.Control & { dyn: boolean })[] {
    this.credit = Math.min(HOLD, this.credit + 1);
    const out: G.Input[] = [];
    while (out.length < 2 && this.queue.length > (out.length ? 1 : 0) && this.credit >= 1) { this.credit--; out.push(this.queue.shift()!); }
    if (out.length) { this.ack = out.at(-1)!.seq; return out; }
    if (this.credit < HOLD) return [];
    this.credit--;
    return [{ ...P.IDLE, dyn: false }];
  }
  /** Someone else was driving, so nothing is owed. */
  rest() { this.queue = []; this.credit = 0; }
  reset() { this.ack = 0; this.queue = []; this.credit = 0; }
}
