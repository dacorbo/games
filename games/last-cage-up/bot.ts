// Plays from what a player in the same seat would know: their own view, and the terrain they have seen.
import * as G from './rules.ts';
import * as P from './physics.ts';
import { AIR, SHAFT, SKY, TALL, UNKNOWN, WALL, matOf, oreOf } from './mine.ts';

export const KINDS = ['hoarder', 'thief', 'cautious'] as const;
/** keen: how heavy a cart they want, against a fair share of what the cage lifts. margin: seconds in hand for the trip back. nerve: when in an overload they start dumping. */
const TASTE = [
  { keen: 1.42, margin: 1.2, nerve: 1.3, hunt: 0.15 },
  { keen: 1.3, margin: 1.6, nerve: 1.6, hunt: 1 },
  { keen: 1.35, margin: 2.6, nerve: 1.6, hunt: 0 },
];
export type Sense = { body: P.Body; seen: G.Seen[]; loot: G.Loot[]; lit: G.Own['lit']; noise: G.Noise[]; sticks: number; known: Uint8Array };
type Act = P.Control & { dyn: boolean };
const worth1 = (k: number) => G.VALUE[k] / G.WEIGHT[k];
/** Ticks a path may cost before it isn't worth looking any further. */
const FAR = 60 * 50, NEAR = 60 * 9;

/** What a cell costs to dig, by its value. */
const TICKS = Int16Array.from({ length: 256 }, (_, v) => (v === UNKNOWN ? 12 : matOf(v) === AIR ? 0 : matOf(v) === WALL ? 999 : Math.ceil(P.digTime(v) * 66)));

class Field {
  W = 0; H = 0;
  cost = new Int32Array(0); from = new Int32Array(0); start = 0;
  private buckets: number[][] = [];
  /** Cheapest ways from here to everywhere, by block of two by two cells. */
  run(known: Uint8Array, W: number, H: number, x: number, y: number, f: number, water: number, home: number) {
    if (this.W !== W || this.H !== H) { this.W = W; this.H = H; this.cost = new Int32Array(W * H); this.from = new Int32Array(W * H); }
    const { cost, from, buckets } = this, N = 128;
    cost.fill(FAR); from.fill(-1);
    while (buckets.length < N) buckets.push([]);
    for (const b of buckets) b.length = 0;
    const walk = Math.ceil(60 / P.WALK / f), climb = Math.ceil(60 / P.CLIMB / f);
    const start = this.start = y * W + x;
    cost[start] = 0; buckets[0].push(start);
    let left = 1;
    // Once the way home is known, nothing much farther off matters.
    for (let c = 0; left > 0 && c < FAR && (c < NEAR || cost[home] >= c); c++) {
      const list = buckets[c % N];
      for (let q = 0; q < list.length; q++) {
        const i = list[q];
        left--;
        if (cost[i] !== c) continue;
        const cx = i % W, cy = (i - cx) / W, deep = cy + 1 > water;
        // What holds them up here: a floor, or a wall within reach on either side.
        const floor = cy + 2 >= H || TICKS[known[i + 2 * W]] > 0 || TICKS[known[i + 2 * W + 1]] > 0;
        let wall = false;
        for (let j = -1; j <= 2 && !wall; j++) { const r = i + j * W; if (cy + j >= 0 && cy + j < H) wall = (cx > 0 && TICKS[known[r - 1]] > 0) || (cx + 2 < W && TICKS[known[r + 2]] > 0); }
        const held = floor || wall || deep;
        if (held && cx + 2 < W) left += this.relax(known, c, i, i + 1, i + 2, i + W + 2, walk);
        if (held && cx > 0) left += this.relax(known, c, i, i - 1, i - 1, i + W - 1, walk);
        if ((wall || deep) && cy > 0) left += this.relax(known, c, i, i - W, i - W, i - W + 1, climb);
        else if (floor && cy > 0 && TICKS[known[i - W]] + TICKS[known[i - W + 1]] > 0) left += this.relax(known, c, i, i - W, i - W, i - W + 1, climb);
        if (cy + 2 < H) left += this.relax(known, c, i, i + W, i + 2 * W, i + 2 * W + 1, 4);
      }
      list.length = 0;
    }
  }
  private relax(known: Uint8Array, c: number, i: number, to: number, a: number, b: number, t: number) {
    const d = Math.max(TICKS[known[a]], TICKS[known[b]]);
    if (d >= 999) return 0;
    const n = c + Math.min(127, Math.max(t, d + (d ? 2 : 0)));
    if (n >= this.cost[to] || n >= FAR) return 0;
    this.cost[to] = n; this.from[to] = i; this.buckets[n % 128].push(to);
    return 1;
  }
  path(to: number): number[] {
    const out: number[] = [];
    for (let i = to; i >= 0 && out.length < 400; i = this.from[i]) out.push(i);
    return out.reverse();
  }
}
const shared = new Field(); // one thinks at a time

export class Brain {
  kind: number;
  /** For the tuning harness. */
  stuck = 0;
  private rnd: () => number;
  private v: G.View | null = null;
  private s: Sense | null = null;
  private path: number[] = [];
  private at = 0;
  private replan = 0;
  goal = '';
  private tx = 0; private ty = 0;
  private lastX = 0; private lastY = 0; private still = 0; private wiggle = 0; private jams = 0; private hops = 0; private jamX = 0; private jamY = 0; private wx = 0; private wy = 0;
  private bad = new Map<number, number>(); // cells that proved hard to get to, until when
  private want = false; private ramNow = false; private ramX = 0; private ramY = 0; private dump = false; private dyn = false;
  private trip = 0; private full = 10; private bold = false;
  private rested = 0; private seed: number; private dumpAt = 0;
  private shed = 99; private thrown = 0; private thrownAt = -99; // how light to get for something better, and what went over the side
  constructor(kind: number, rnd: () => number) { this.kind = kind; this.rnd = rnd; this.seed = rnd(); }

  /** Ten times a second: look around and decide. */
  sense(v: G.View, s: Sense) {
    this.v = v; this.s = s;
    const b = s.body, taste = TASTE[this.kind], { cx, stops } = v.mine, c = v.cage, stop = stops[Math.min(v.trip, stops.length) - 1];
    const w = P.load(b);
    if (v.trip !== this.trip) { this.trip = v.trip; this.full = Math.min(19, Math.max(3, Math.round((c.limit / Math.max(1, v.players.length) - G.PERSON) * taste.keen * (v.trip === v.trips ? 0.6 : 0.7) * (0.75 + this.rnd() * 0.5)))); this.bold = this.kind === 0 && this.rnd() < 0.2; }
    this.dump = this.dyn = this.ramNow = this.want = false;
    if (b.ride) { this.weigh(v, s, w); this.path = []; this.goal = ''; return; }
    const inCage = Math.abs(b.x - cx - 0.5) < 2.9 && b.y < stop && b.y > stop - TALL, before = v.left - (c.state === 'overload' || c.state === 'rising' ? -1 : 0);
    // Ram whoever is worth ramming and lined up.
    const prey = s.seen.filter(o => !o.ride && !o.safe && o.load >= (this.kind === 1 ? 3 : 7) && Math.hypot(o.x - b.x, o.y - b.y) < 12).sort((p, q) => q.load - p.load)[0];
    if (prey && !b.cool && !b.stun && v.time > this.rested) {
      const dx = prey.x - b.x, dy = prey.y - b.y, d = Math.hypot(dx, dy), sx = Math.abs(dx) > d * 0.38 ? Math.sign(dx) : 0, sy = Math.abs(dy) > d * 0.38 ? Math.sign(dy) : 0;
      const keen = this.kind === 1 ? 0.16 : this.kind === 0 ? 0.02 : 0.015;
      if (d < 3 && this.rnd() < keen) { this.ramNow = true; this.rested = v.time + (this.kind === 1 ? 11 : 16) * (0.6 + this.rnd()); this.ramX = sx; this.ramY = sy; }
    }
    // Throw out the worst of it for something better close by.
    if (w > this.shed && (this.goal === 'ore' || this.goal === 'loot' || this.goal === 'home')) { this.dump = true; this.thrown = worth1(b.cart[P.worst(b.cart)]); this.thrownAt = v.time; }
    // Leave a stick behind when running home heavy with someone close.
    if (s.sticks && w >= 12 && !inCage && this.kind !== 2 && s.seen.some(o => Math.hypot(o.x - b.x, o.y - b.y) < 5 && o.load < w) && this.rnd() < 0.02) this.dyn = true;
    if (s.sticks && w < 8 && this.rnd() < 0.004 && s.seen.length && !inCage) this.dyn = true;

    // Back out of the cage to think again if it looks far too heavy? Only the cautious bother, by travelling light.
    if (inCage && this.goal === 'home' && c.state !== 'boarding') this.goal = 'wait';
    if (this.goal === 'wait' && !inCage) { this.goal = ''; this.replan = 0; }
    if (this.goal === 'wait' && c.state !== 'boarding') { if (inCage && v.left < 59 && c.state !== 'rising' && c.state !== 'unloading' && c.state !== 'overload') return; this.goal = ''; }
    if (inCage && c.state === 'boarding') {
      const over = c.weight - c.limit;
      if (this.kind === 2 && over > 0 && w > 9 && w > this.full + 1 && before < 4 && before < 1 + this.seed * 3) this.dump = true;
      // Anything knocked loose in here is anyone's.
      const near = before > 0.5 ? s.loot.find(l => l[4] < 0.2 && Math.abs(l[2] - cx - 0.5) < (before > 2 ? 7 : 2.8) && Math.abs(l[3] - b.y) < 1.5 && w + G.WEIGHT[l[1]] <= P.CART) : undefined;
      this.path = []; this.goal = 'wait'; this.tx = near ? near[2] : cx + 0.5 + (this.seed - 0.5) * 4;
      return;
    }
    // On the way in, stop for whatever has just been knocked out of someone.
    if (this.goal === 'home' && c.state === 'boarding' && Math.abs(b.x - cx) < 11 && b.y < stop && b.y > stop - TALL && before > 1.5) {
      const l = s.loot.find(l => l[4] < 0.2 && Math.abs(l[2] - b.x) < 4 && Math.abs(l[3] - b.y) < 1.5 && w + G.WEIGHT[l[1]] <= P.CART);
      if (l) { this.path = []; this.goal = 'wait'; this.tx = l[2]; return; }
    }
    if (--this.replan > 0 && this.path.length && this.at < this.path.length - 1) return;
    if (this.goal === 'wait' && inCage && before < 12 && this.replan > 0) return;
    this.plan(v, s, w, inCage);
  }
  private plan(v: G.View, s: Sense, w: number, inCage: boolean) {
    const b = s.body, { W, H, cx, stops } = v.mine, taste = TASTE[this.kind], stop = stops[Math.min(v.trip, stops.length) - 1], c = v.cage;
    const [x0, y0] = P.lane(b), x = Math.max(0, Math.min(W - 2, x0)), y = Math.max(0, Math.min(H - 2, y0));
    this.replan = 8 + Math.floor(this.rnd() * 5);
    const home = (stop - 2) * W + Math.round(cx - 0.5 + (this.seed - 0.5) * 3);
    shared.run(s.known, W, H, x, y, P.pace(w), v.water, home);
    const cost = shared.cost;
    const closed = c.state === 'overload' || (c.state === 'rising' && v.trip === v.trips), back = cost[home] / 60, last = v.trip === v.trips;
    const time = closed ? v.left + 60 : v.left;
    // A heavier cart on the way back would slow them, and the route there is never quite as planned.
    const spare = time - back * 1.12 - taste.margin - (last ? 1.5 : 0), done = w >= this.full;
    this.shed = 99;
    const go = (to: number, goal: string) => { this.path = shared.path(to); this.at = 0; this.goal = goal; };
    if (!closed && c.state !== 'rising' && (spare <= 0 || (done && spare < 1.5))) { go(home, 'home'); if (w > this.full + 1) this.shed = this.full + 1; return; }

    let best = -1, score = 0, why = '', need = 0;
    const now = v.time, cap = P.CART - w, low = w ? worth1(b.cart[P.worst(b.cart)]) : 9;
    const consider = (i: number, value: number, weight: number, goal: string, cell = i, full = false) => {
      if (i < 0 || cost[i] >= FAR || (this.bad.get(cell) ?? 0) > now) return;
      const t = cost[i] / 60, x1 = i % W, y1 = Math.floor(i / W), home2 = (Math.abs(x1 - cx) + Math.abs(y1 - stop)) / 5.2;
      if (!closed && c.state !== 'rising' && t + home2 * 1.1 + taste.margin > time) return;
      let q = value / (t + 1.2) * (weight ? Math.min(1.4, 0.75 + value / weight / 8) : 1);
      if (i === this.marked) q *= 1.5;
      if (q > score) { score = q; best = i; why = goal; need = full ? weight : 0; }
    };
    const block = (cell: number) => { // the cheapest block that takes this cell in
      const X = cell % W, Y = (cell - X) / W;
      let at = -1, lo = FAR;
      for (let j = -1; j <= 0; j++) for (let i = -1; i <= 0; i++) { const n = (Y + j) * W + X + i; if (Y + j >= 0 && X + i >= 0 && cost[n] < lo) { lo = cost[n]; at = n; } }
      return at;
    };
    {
      const R = 34;
      for (let j = Math.max(SKY, y - R); j < Math.min(H, y + R); j++) for (let i = Math.max(0, x - R); i < Math.min(W, x + R); i++) {
        const cell = j * W + i, known = s.known[cell];
        if (known === UNKNOWN || known < 8) continue;
        const k = oreOf(known), wt = G.WEIGHT[k];
        const full = done || wt > cap, value = full ? G.VALUE[k] - low * wt : G.VALUE[k];
        if (value < (full ? 1 : 0.5)) continue;
        // Company in the same vein makes it worth more than one piece.
        let more = 0;
        for (const n of [cell - 1, cell + 1, cell - W, cell + W]) { const o = s.known[n]; if (o !== UNKNOWN && o >= 8) more += G.VALUE[oreOf(o)] * 0.4; }
        consider(block(cell), value + more, wt, 'ore', cell, full);
      }
      for (const [, k, lx, ly, wait] of s.loot) {
        if (wait > 1 || (worth1(k) <= this.thrown && now - this.thrownAt < 8)) continue;
        const full = done || G.WEIGHT[k] > cap, value = full ? G.VALUE[k] - low * G.WEIGHT[k] : G.VALUE[k];
        if (value >= 1) consider(block(Math.floor(ly) * W + Math.floor(lx)), value * 1.6, G.WEIGHT[k], 'loot', Math.floor(ly) * W + Math.floor(lx), full);
      }
    }
    if (taste.hunt && cap >= 4 && (!done || this.kind === 1)) for (const o of s.seen) if (!o.ride && !o.safe && o.load >= 6 && Math.hypot(o.x - b.x, o.y - b.y) > 2) { const [a, d] = P.lane(o); consider(d * W + a, o.load * 0.5 * taste.hunt, 0, 'prey'); }
    if (best >= 0) { if (why === 'ore' || why === 'loot') this.want = true; if (need && cost[best] < 50) this.shed = Math.max(0, (done ? Math.max(this.full, 4) : P.CART) - need); go(best, why); this.mark(best); return; }
    // Nothing in sight: dig on towards the level of the next stop, or after a sound.
    const noise = this.kind === 1 && w < 12 ? s.noise.filter(n => n.k !== 'blast').sort((p, q) => q.loud - p.loud)[0] : undefined;
    let gx: number, gy: number;
    if (noise) { gx = x + Math.cos(noise.dir * Math.PI / 4) * 11; gy = y + Math.sin(noise.dir * Math.PI / 4) * 11; }
    else {
      if (Math.abs(x - this.tx) + Math.abs(y - this.ty) < 5 || this.goal !== 'roam' || this.still > 30) {
        const reach = Math.max(8, Math.min(26, time * 1.2)), deep = Math.min(H - 5, stop + 4);
        this.tx = x + (this.rnd() - 0.5) * 2 * reach + (cx - x) * (time < 30 ? 0.4 : 0.1);
        this.ty = Math.min(deep, Math.max(SKY + 4, y + (stop - 4 - y) * (0.3 + this.rnd() * 0.5) + (this.rnd() - 0.5) * 12));
        const side = x < cx ? -1 : 1;
        if ((this.tx - cx) * side < SHAFT + 2 && y < stop - TALL) this.tx = cx + side * (SHAFT + 3 + this.rnd() * 10);
      }
      gx = this.tx; gy = this.ty;
    }
    const tx = Math.round(Math.max(1, Math.min(W - 3, gx))), ty = Math.round(Math.max(SKY - 2, Math.min(H - 4, Math.min(v.water - 3, gy))));
    let to = -1, near = 1e9;
    for (let j = ty - 3; j <= ty + 3; j++) for (let i = tx - 3; i <= tx + 3; i++) {
      if (i < 1 || j < SKY - 2 || i > W - 3 || j > H - 3) continue;
      const n = j * W + i, d = Math.abs(i - tx) + Math.abs(j - ty);
      if (cost[n] < FAR && d < near && n !== shared.start) { near = d; to = n; }
    }
    if (to < 0) { this.tx = this.ty = -9; go(home, 'home'); } else go(to, noise ? 'hunt' : 'roam');
    if (!noise) { this.tx = gx; this.ty = gy; } else this.goal = 'hunt';
  }
  /** Reaching for the same thing over and over isn't working. */
  private marked = -1; private marks = 0;
  private mark(i: number) {
    if (i !== this.marked) { this.marked = i; this.marks = 0; }
    else if (++this.marks > 6 && this.v && this.s) { const W = this.v.mine.W; for (const n of [i, i + 1, i + W, i + W + 1]) this.bad.set(n, this.v.time + 12); this.marks = 0; }
  }
  /** Riding in a cage that can't lift: how long to hold on, knowing the heaviest cart goes. */
  private weigh(v: G.View, s: Sense, w: number) {
    const c = v.cage, over = c.weight - c.limit, taste = TASTE[this.kind];
    if (c.state !== 'overload' || over <= 0 || !w) return;
    const rest = s.seen.filter(o => o.ride).map(o => o.load), most = Math.max(0, ...rest);
    const heavy = w >= most;
    if (c.left < taste.nerve * (0.7 + this.seed * 0.6)) {
      if (heavy) this.dump = !this.bold;
    }
  }

  /** Every tick: follow the path. */
  act(b: P.Body): Act {
    const none: Act = { ...P.IDLE, dyn: false };
    if (!this.v || !this.s) return none;
    const extra = { ram: this.ramNow && !b.held, dump: this.dump && !b.dump, dyn: this.dyn };
    this.dyn = false;
    const fresh = this.dumpAt !== this.s.body.cart.length;
    this.dumpAt = this.s.body.cart.length;
    if (fresh) this.dump = false;
    if (b.ride) { const d = this.tx - b.x; return { ...none, dump: extra.dump, dx: Math.abs(d) > 1.5 && Math.abs(d) < 3 ? Math.sign(d) : 0 }; }
    if (extra.ram) { this.ramNow = false; return { ...none, dx: this.ramX, dy: this.ramY, ram: true }; }
    if (b.ram || b.stun) return none;
    if (this.goal === 'wait') { const d = this.tx - b.x; return { ...none, ...extra, dx: Math.abs(d) > 0.4 ? Math.sign(d) : 0 }; }

    const { W } = this.v.mine, to = this.path.at(-1);
    if (to === undefined) return none;
    if (Math.hypot(b.x - this.jamX, b.y - this.jamY) > 2.2 || b.dig.length) { this.jamX = b.x; this.jamY = b.y; this.hops = 0; this.jams = Math.max(0, this.jams - 1); }
    const working = b.dig.length > 0;
    if (Math.hypot(b.x - this.lastX, b.y - this.lastY) > 0.6) { this.lastX = b.x; this.lastY = b.y; this.still = 0; }
    else this.still++;
    if (this.still > (working ? 130 : 45) || ++this.hops > 150) { // jammed, or hopping on the spot: shake loose, then think again
      this.still = this.hops = 0; this.replan = 0; this.wiggle = 18 + Math.floor(this.rnd() * 20) + Math.min(6, this.jams++) * 20; this.stuck++;
      this.wx = this.rnd() < 0.5 ? -1 : 1; this.wy = Math.floor(this.rnd() * 3) - 1;
      this.mark(to); this.marks += 3; this.path = this.path.slice(0, 0);
    }
    if (this.wiggle > 0) { this.wiggle--; return { ...none, dx: this.wx, dy: this.wy }; }
    const mid = (i: number): [number, number] => [i % W + 1, Math.floor(i / W) + 1];
    // Where along the path they are: the last of the next few they have reached.
    for (let k = Math.min(this.path.length - 1, this.at + 4); k > this.at; k--) { const [x, y] = mid(this.path[k]); if (Math.abs(x - b.x) < 0.45 && Math.abs(y - b.y) < 0.45) { this.at = k; break; } }
    if (this.at >= this.path.length - 1) { this.replan = 0; return { ...none, ...extra }; }
    const [hx, hy] = mid(this.path[this.at]), [x, y] = mid(this.path[this.at + 1]), mx = x - hx, my = y - hy;
    if (Math.abs(hx - b.x) > 2.2 || Math.abs(hy - b.y) > 2.2) { // fell off the path
      const near = this.path.findIndex(i => { const [a, c] = mid(i); return Math.abs(a - b.x) < 0.7 && Math.abs(c - b.y) < 0.7; });
      if (near > this.at) this.at = near; else this.replan = 0;
    }
    if (mx) {
      const off = y - b.y;
      if (off < -0.35 && !this.roof(b)) return { ...none, ...extra, dy: -1 };
      if (off > 0.6 && b.grip && !b.ground) return { ...none, ...extra, dy: 1 };
      return { ...none, ...extra, dx: mx };
    }
    const side = x - b.x;
    if (Math.abs(side) > (my < 0 ? 0.28 : 0.36)) return { ...none, ...extra, dx: Math.sign(side) };
    if (my > 0) {
      // Don't fall past the turning, or far enough to spill.
      let run = 0;
      while (this.at + run + 1 < this.path.length && Math.floor(this.path[this.at + run + 1] / W) > Math.floor(this.path[this.at + run] / W)) run++;
      const room = hy + run - b.y;
      if (b.vy > 6 && (b.vy * b.vy / 160 + 0.3 > room || (b.cart.length && b.fall > G.FALL - 3))) return { ...none, ...extra };
      return { ...none, ...extra, dy: 1 };
    }
    return { ...none, ...extra, dy: -1 };
  }
  /** Whether the two cells above their head are solid, so rising would mean digging. */
  private roof(b: P.Body) {
    const { W } = this.v!.mine, y = Math.floor(b.y - P.HH - 0.25);
    for (let x = Math.floor(b.x - P.HW); x <= b.x + P.HW - 1e-4; x++) if (matOf(this.s!.known[y * W + x] ?? 0) !== AIR) return true;
    return false;
  }
}
