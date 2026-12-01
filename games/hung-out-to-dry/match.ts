import * as G from './rules.ts';
import * as L from './land.ts';
import * as P from './physics.ts';
import { GAP, LEAD, Trail, falling, lengthOf, nearest } from './line.ts';
import { newBrain, think, type Brain, type Look } from './robot.ts';
import { read } from './input.ts';
import { FLIGHTS } from './music.ts';
import { TICK } from '../../shared/protocol.ts';
import type { GameMatch, ServerContext } from '../../kit/game.ts';
import { pick, round, shuffle, tidy } from '../../kit/math.ts';
import { Events } from '../../kit/match/events.ts';
import { NotTwice, endMusic, shift } from '../../kit/match/music.ts';
import { Phases } from '../../kit/match/phase.ts';
import { Seats } from '../../kit/match/seats.ts';
import { leaders, outcome, ranked } from '../../kit/match/standings.ts';
import { Inbox } from '../../kit/net/inbox.ts';
import { byId, isRobot } from '../../kit/robots.ts';

type Seat = {
  id: number; color: number; team: number; score: number; inbox: Inbox<P.Control>; k: P.Control; b: P.Body; brain: Brain;
  /** Their line, front first. */
  kinds: number[]; trail: Trail; hang: number[];
  /** Until they are back, until they can be cut, until they can be cut again, and until a touch of the ground or sea is worth saying. */
  out: number; safe: number; rest: number; touch: number;
  life: number; pins: number; pinIn: number; cool: number;
};
const songs = new NotTwice();
type Pin = { by: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number };
type Drop = G.Loose & { by: number; rest: number };

export class HungOutToDryMatch implements GameMatch<G.View, G.Own, G.Input> {
  seats: Seats<Seat>;
  phase = new Phases<G.Phase>('ready', G.READY);
  time = 0;
  result: string | null = null;
  /** How long until each peg has something on it. */
  pegs: { peg: L.Peg; wait: number }[] = L.pegs().map(peg => ({ peg, wait: 0 }));
  loose: Drop[] = [];
  pinsOut: Pin[] = [];
  hoop: G.Hoop;
  readonly teams: boolean;
  /** The team that starts at the west end of the row. Where they start is worth a little, so it is down to luck. */
  readonly west = +(Math.random() < 0.5);
  /** What each team has delivered. */
  won = [0, 0];
  /** What has happened, for tests and tuning. Everything ever hung up is on a peg, on a line, falling, delivered or lost. */
  tally = { hung: 0, delivered: 0, lost: 0, taken: 0, caught: 0, wing: 0, pin: 0, crashes: 0, banks: 0 };
  private seed: number;
  private made = 0;
  private changed = true;
  private fresh = true;
  private events = new Events<G.Event>(120);
  private ctx: ServerContext<G.Settings>;

  constructor(ctx: ServerContext<G.Settings>) {
    this.ctx = ctx;
    this.teams = ctx.settings.mode === 1;
    this.tally.hung = this.pegs.length;
    const at = Math.floor(Math.random() * L.spots().length);
    this.hoop = { at, next: this.another(at), left: G.STAY };
    this.seats = new Seats(ctx, (id, color): Seat => { const team = this.smaller(); return {
      id, color, team, score: 0, inbox: new Inbox(P.IDLE, (next, skipped) => ({ ...next, roll: next.roll || skipped.roll, fire: next.fire || skipped.fire })), k: P.IDLE, b: this.start(team), brain: newBrain(),
      kinds: [], trail: new Trail(), hang: [], out: 0, safe: 0, rest: 0, touch: 0, life: 1, pins: G.PINS, pinIn: 0, cool: 0,
    }; }, G.NAMES);
    for (const p of this.teams ? shuffle(ctx.players()) : ctx.players()) if (p.connected) this.seats.add(p.id, p.color);
    this.staff();
    this.even();
    this.seed = songs.seed(ctx, Math.floor(Math.random() * 1e6), FLIGHTS.length);
    const c = ctx.music.cue('taxi', undefined, this.seed);
    ctx.music.cue('breeze', c.start + G.READY, this.seed);
  }
  private staff() { this.seats.staff(G.robotsFor(this.ctx.settings, this.seats.people.length), { worst: r => ranked(r, s => -s.score)[0], gone: s => this.spill(s, 0) }); }
  /** The team with fewer planes, and of two the same, the one with fewer people. */
  private smaller() {
    if (!this.teams) return G.SOLO;
    const list = this.seats?.list ?? [], n = (t: number, on: (s: Seat) => boolean) => list.filter(s => s.team === t && on(s)).length, all = () => true, person = (s: Seat) => !isRobot(s.id);
    return n(0, all) - n(1, all) || n(0, person) - n(1, person) ? +(n(0, all) > n(1, all) || n(0, all) === n(1, all) && n(0, person) > n(1, person)) : +(Math.random() < 0.5);
  }
  /** A place in the row that starts off into the fjord, or in through a door once it has. */
  private start(team: number): P.Body {
    const list = this.seats?.list ?? [], d = L.doors()[0];
    if (!this.phase.is('ready')) return this.door(team);
    // Each team is together on its own side of the row, filled from the middle, so neither is nearer anything.
    const order = team === G.SOLO ? [0, 1, 2, 3, 4, 5, 6, 7] : team === this.west ? [3, 2, 1, 0, 4, 5, 6, 7] : [4, 5, 6, 7, 3, 2, 1, 0], free = order.find(i => !list.some(s => Math.abs(s.b.x - (d.x + (i - 3.5) * 22)) < 1)) ?? 0;
    return P.newBody(d.x + (free - 3.5) * 22, d.y + (free % 2) * 8, d.z + (free % 2) * 14, d.yaw);
  }
  /** The way in that is furthest from everybody, or from everybody on the other team. */
  private door(of = G.SOLO): P.Body {
    const up = this.seats.list.filter(s => !s.out && (of === G.SOLO || s.team !== of)), d = ranked(L.doors(), d => Math.min(400, ...up.map(s => Math.hypot(s.b.x - d.x, s.b.z - d.z))) + Math.random() * 120)[0];
    return P.newBody(d.x, d.y, d.z, d.yaw);
  }
  private another(at: number) { return pick(L.spots().map((_, i) => i).filter(i => i !== at && Math.hypot(L.spots()[i].x - L.spots()[at].x, L.spots()[i].z - L.spots()[at].z) > 80)); }

  input(id: number, { seq, ...k }: G.Input) { this.seats.find(id)?.inbox.push(seq, k); }
  /** Someone back gets their seat. Someone new takes over the robot doing worst, if there are robots to spare. */
  join(id: number, color: number) {
    const s = this.seats.find(id) ?? this.seats.newcomer(id, color, robots => this.toTake(robots));
    s.inbox.reset();
    this.fresh = true;
    this.even();
  }
  /** One more robot if the teams need it, even if every color is spoken for. */
  private even() { if (this.teams && this.seats.people.length > 1 && this.count(0) !== this.count(1)) this.seats.addRobot(); }
  private count(team: number) { return this.seats.list.filter(s => s.team === team).length; }
  /** The robot doing worst, of those on the team with fewer people. */
  private toTake(robots: Seat[]) { const people = (t: number) => this.seats.people.filter(s => s.team === t).length; return ranked(robots, r => -people(r.team), r => -r.score)[0]; }
  leave() {}
  watch() { this.fresh = true; }
  remove(id: number) {
    const s = this.seats.find(id);
    if (!s) return;
    if (this.ctx.settings.robots) { this.seats.vacate(s); return; }
    // Without robots the seat goes, and so that teams stay even, so does a robot against them. If there is none, one takes the seat after all.
    const even = this.teams && this.seats.people.length > 1 && this.count(1 - s.team) >= this.count(s.team), extra = even ? this.seats.robots.find(r => r.team !== s.team) : undefined;
    if (even && !extra) { this.seats.vacate(s); return; }
    this.dismiss(s);
    if (extra) this.dismiss(extra);
  }
  private dismiss(s: Seat) { this.spill(s, 0); this.seats.drop(s); this.pinsOut = this.pinsOut.filter(p => p.by !== s.id); }

  tick() {
    const { phase } = this, up = phase.tick();
    this.time += TICK;
    if (phase.is('ready')) { if (up) phase.enter('play', this.ctx.settings.minutes * 60); return; }
    if (phase.is('over')) { if (up) this.result = this.headline(); return; }
    this.play();
    if (phase.left <= G.HURRY) shift(this.ctx, 'gale', ['breeze']);
    if (up) { phase.enter('over', G.OVER); endMusic(this.ctx, this.winners().length === 1 ? 'homeward' : 'becalmed', { seed: this.seed }); }
  }
  private play() {
    const { list } = this.seats;
    let look: Look | null = null;
    // Everyone's controls are used up even if a robot is flying, so nothing old is waiting when they are back.
    for (const s of list) {
      const k = s.inbox.next();
      s.k = this.seats.connected(s.id) ? k : s.out ? P.IDLE : think(s.id, look ??= this.look(), s.brain, this.ctx.settings.skill);
    }
    for (const s of list) this.fly(s);
    for (const s of list) this.hangUp(s);
    for (const s of list) if (!s.out) { this.cutters(s); this.collect(s); }
    this.shoot();
    this.drift();
    this.hoopTick();
    for (const p of this.pegs) if (p.wait && (p.wait = Math.max(0, p.wait - TICK)) === 0) this.tally.hung++;
  }
  private fly(s: Seat) {
    s.safe = Math.max(0, s.safe - TICK); s.rest = Math.max(0, s.rest - TICK); s.cool = Math.max(0, s.cool - TICK);
    if (s.pins < G.PINS && (s.pinIn += TICK) >= G.REPIN) { s.pins++; s.pinIn = 0; }
    if (s.out) {
      if ((s.out = Math.max(0, s.out - TICK)) === 0) { s.b = this.door(s.team); s.safe = G.SHIELD; s.life++; s.trail.reset(); s.brain.until = 0; }
      return;
    }
    s.b.n = s.kinds.length;
    if (P.step(s.b, s.k, TICK)) { this.crash(s); return; }
    s.touch = Math.max(0, s.touch - TICK);
    const sea = L.ground(s.b.x, s.b.z) < 0.2;
    if (!s.touch && (sea ? s.b.y <= P.SKIM + 0.01 : s.b.y <= L.ground(s.b.x, s.b.z) + P.CLEAR + 0.01)) { s.touch = 0.6; this.events.add({ e: sea ? 'splash' : 'scrape', id: s.id, p: this.at(s.b) }); }
    if (s.k.fire && s.pins && !s.cool) this.fire(s);
  }
  private crash(s: Seat) {
    const p = this.at(s.b);
    s.out = G.OUT;
    this.tally.crashes++;
    this.events.must({ e: 'crash', id: s.id, n: s.kinds.length, p });
    this.spill(s, 0);
  }
  private hangUp(s: Seat) {
    if (s.out) { s.hang.length = 0; return; }
    const t = P.rolling(s.b) ? 0 : 1; // the line doesn't follow the sideways kick of a roll quite so closely
    s.trail.push(s.b.x, s.b.y - 0.2 * t, s.b.z, LEAD + GAP * G.FULL);
    s.trail.hang(s.b.x, s.b.y, s.b.z, s.kinds.length, s.hang);
  }
  /** Everything from piece `i` of their line falls. */
  private spill(s: Seat, i: number) {
    const gone = s.kinds.splice(i);
    gone.forEach((kind, j) => {
      const o = 3 + (i + j) * 3, a = Math.random() * Math.PI * 2, v = 2 + Math.random() * 5;
      const x = s.hang[o] ?? s.b.x, y = s.hang[o + 1] ?? s.b.y, z = s.hang[o + 2] ?? s.b.z;
      this.loose.push({ id: ++this.made, kind, x, y: Math.max(y, L.surface(x, z) + 6), z, vx: Math.cos(a) * v - Math.sin(s.b.yaw) * 10, vz: Math.sin(a) * v - Math.cos(s.b.yaw) * 10, t: this.time, by: s.id, rest: 0 });
    });
    s.b.n = s.kinds.length;
    if (gone.length) this.changed = true;
    return gone.length;
  }
  private open(s: Seat, by: Seat) { return s !== by && (s.team === G.SOLO || s.team !== by.team) && !s.out && !s.safe && !s.rest && s.kinds.length > 0; }
  private cut(s: Seat, by: Seat, i: number, p: G.Vec, pin: boolean) {
    const n = this.spill(s, i);
    s.rest = G.CUT_REST;
    this.tally[pin ? 'pin' : 'wing']++;
    this.events.must({ e: 'cut', by: by.id, on: s.id, n, p, pin });
  }
  /** Their wings, against everyone's lines. */
  private cutters(s: Seat) {
    const { b } = s, a = P.lean(b), c = Math.cos(b.yaw), q = Math.sin(b.yaw), h = P.SPAN / 2, ca = Math.cos(a), sa = Math.sin(a);
    const wx = c * ca * h, wy = sa * h, wz = -q * ca * h;
    for (const o of this.seats.list) {
      if (!this.open(o, s) || Math.hypot(o.b.x - b.x, o.b.y - b.y, o.b.z - b.z) > lengthOf(o.kinds.length) + 30) continue;
      const l = o.hang;
      for (let i = 0; i < o.kinds.length; i++) {
        const j = i * 3, n = nearest(b.x - wx, b.y - wy, b.z - wz, b.x + wx, b.y + wy, b.z + wz, l[j], l[j + 1], l[j + 2], l[j + 3], l[j + 4], l[j + 5]);
        if (n.d2 < G.CUT * G.CUT) { this.cut(o, s, i, [round(l[j + 3], 10), round(l[j + 4], 10), round(l[j + 5], 10)], false); break; }
      }
    }
  }
  private collect(s: Seat) {
    const { b } = s, near = (p: { x: number; y: number; z: number }, r: number) => Math.abs(p.x - b.x) < r && Math.abs(p.z - b.z) < r && Math.hypot(p.x - b.x, p.y - b.y, p.z - b.z) < r;
    for (const p of this.pegs) if (!p.wait && s.kinds.length < G.FULL && near(p.peg, G.REACH)) {
      p.wait = G.REHANG; s.kinds.push(p.peg.kind); this.tally.taken++;
      this.events.add({ e: 'take', id: s.id, p: [p.peg.x, p.peg.y, p.peg.z].map(n => round(n, 10)) as G.Vec });
    }
    for (let i = this.loose.length - 1; i >= 0; i--) {
      const l = this.loose[i];
      if (s.kinds.length >= G.FULL || l.by === s.id && this.time - l.t < G.VICTIM) continue;
      const at = falling(l, this.time);
      if (!near(at, G.CATCH)) continue;
      this.loose.splice(i, 1); s.kinds.push(l.kind); this.changed = true; this.tally.caught++;
      this.events.add({ e: 'catch', id: s.id, p: this.at(at) });
    }
    const spot = L.spots()[this.hoop.at];
    if (s.kinds.length && near(spot, L.HOOP)) {
      const n = s.kinds.length;
      s.score += n; if (this.teams) this.won[s.team] += n; s.kinds = []; s.b.n = 0; this.tally.delivered += n; this.tally.banks++;
      this.events.must({ e: 'bank', id: s.id, n, p: this.at(spot) });
    }
    s.b.n = s.kinds.length;
  }
  private fire(s: Seat) {
    const { b } = s;
    s.pins--; s.cool = G.PIN_REST;
    const c = Math.cos(b.pitch);
    let d = [-Math.sin(b.yaw) * c, Math.sin(b.pitch), -Math.cos(b.yaw) * c], best = Math.cos(G.PIN_CONE);
    // A little help: a pin goes for the nearest line it is nearly pointed at.
    for (const o of this.seats.list) if (this.open(o, s)) for (let i = 3; i < o.hang.length; i += 3) {
      const x = o.hang[i] - b.x, y = o.hang[i + 1] - b.y, z = o.hang[i + 2] - b.z, r = Math.hypot(x, y, z), t = r / G.PIN_SPEED;
      if (r > 75 || r < 1) continue;
      // Where that piece will be, as the line goes the way the plane went.
      const ax = x - Math.sin(o.b.yaw) * o.b.v * t * 0.6, az = z - Math.cos(o.b.yaw) * o.b.v * t * 0.6, l = Math.hypot(ax, y, az), dot = (ax * d[0] + y * d[1] + az * d[2]) / l;
      if (dot > best) { best = dot; d = [ax / l, y / l, az / l]; }
    }
    const v = G.PIN_SPEED, p: Pin = { by: s.id, x: b.x, y: b.y, z: b.z, vx: d[0] * v, vy: d[1] * v, vz: d[2] * v, t: 0 };
    this.pinsOut.push(p);
    this.events.add({ e: 'pin', id: s.id, p: this.at(b), v: [p.vx, p.vy, p.vz].map(n => round(n, 10)) as G.Vec });
  }
  private shoot() {
    this.pinsOut = this.pinsOut.filter(p => {
      const by = this.seats.find(p.by), x = p.x, y = p.y, z = p.z;
      p.x += p.vx * TICK; p.y += p.vy * TICK; p.z += p.vz * TICK; p.t += TICK;
      if (!by || p.t > G.PIN_LIFE || p.y < L.surface(p.x, p.z)) return false;
      for (const o of this.seats.list) {
        if (!this.open(o, by) || P.dodging(o.b) || Math.hypot(o.b.x - x, o.b.y - y, o.b.z - z) > lengthOf(o.kinds.length) + 10) continue;
        for (let i = 0; i < o.kinds.length; i++) {
          const l = o.hang, j = i * 3;
          if (nearest(x, y, z, p.x, p.y, p.z, l[j], l[j + 1], l[j + 2], l[j + 3], l[j + 4], l[j + 5]).d2 < G.PIN_REACH ** 2) { this.cut(o, by, i, this.at(p), true); return false; }
        }
      }
      return true;
    });
  }
  private drift() {
    const n = this.loose.length;
    this.loose = this.loose.filter(l => !falling(l, this.time).down || (l.rest += TICK) < G.LIE);
    if (this.loose.length !== n) { this.tally.lost += n - this.loose.length; this.changed = true; }
  }
  private hoopTick() {
    const h = this.hoop;
    const was = h.left;
    h.left -= TICK;
    if (was > G.WARN && h.left <= G.WARN) this.events.must({ e: 'warn' });
    if (h.left > 0) return;
    this.hoop = { at: h.next, next: this.another(h.next), left: G.STAY };
    this.events.must({ e: 'move' });
  }
  private at(p: { x: number; y: number; z: number }): G.Vec { return [round(p.x, 10), round(p.y, 10), round(p.z, 10)]; }
  private look(): Look {
    return {
      time: this.time, left: this.phase.left,
      planes: this.seats.list.map(s => ({ id: s.id, team: s.team, score: s.score, out: s.out > 0, safe: s.safe > 0, b: s.b, hang: s.hang })),
      pegs: this.pegs.map(p => ({ peg: p.peg, up: !p.wait })), loose: this.loose.map(l => ({ ...falling(l, this.time), id: l.id })),
      spot: L.spots()[this.hoop.at], nextSpot: L.spots()[this.hoop.next], hoopLeft: this.hoop.left,
    };
  }
  private winners(): unknown[] { return this.teams ? leaders([0, 1], t => this.won[t]) : leaders(this.seats.list, s => s.score); }
  private headline() {
    const { list } = this.seats;
    if (this.teams) return !this.won[0] && !this.won[1] ? 'Nobody delivered anything!' : this.won[0] === this.won[1] ? 'Red and Blue tie!' : `${G.TEAM_NAMES[+(this.won[1] > this.won[0])]} team wins!`;
    if (!list.some(s => s.score)) return 'Nobody delivered anything!';
    if (list.length === 1) return `${list[0].score} delivered`;
    return outcome(leaders(list, s => s.score).map(s => this.seats.name(s.id)));
  }

  view(): G.View {
    const { fresh, changed } = this;
    this.fresh = this.changed = false;
    let pegs = '';
    for (let i = 0; i < this.pegs.length; i += 5) { let n = 0; for (let k = 0; k < 5; k++) if (this.pegs[i + k] && !this.pegs[i + k].wait) n |= 1 << k; pegs += n.toString(32); }
    return {
      time: round(this.time), clock: this.ctx.music.now(), phase: this.phase.name, left: round(this.phase.left, 100), hoop: { ...this.hoop, left: round(this.hoop.left, 100) }, pegs, teams: this.teams ? [...this.won] : [],
      players: [...this.seats.list].sort(byId).map(s => {
        const { b } = s, on = !s.out && P.boosting(b, s.k);
        return {
          id: s.id, color: s.color, team: s.team, score: s.score, kinds: s.kinds.join(''), life: s.life,
          f: (s.out ? G.IS_OUT : 0) | (s.safe ? G.SAFE : 0) | (on ? G.BOOSTING : 0) | (b.side < 0 ? G.LEFT : 0),
          p: [round(b.x, 100), round(b.y, 100), round(b.z, 100), round(b.yaw), round(b.pitch), round(b.w, 100), round(b.roll, 100)],
        };
      }),
      loose: fresh || changed ? this.loose.map(({ by: _, rest: __, ...l }) => tidy(l, 100)) : null,
      trails: fresh ? this.seats.list.filter(s => !s.out).map(s => ({ id: s.id, pts: s.trail.pts.flatMap(p => this.at(p)) })) : null,
      events: this.events.take(),
    };
  }
  viewFor(id: number): G.Own {
    const s = this.seats.find(id);
    return { ack: s?.inbox.ack ?? 0, me: s && !s.out ? tidy(s.b, 10000) : null, pins: s?.pins ?? 0, pinIn: s && s.pins < G.PINS ? round(s.pinIn / G.REPIN, 100) : 0, out: round(s?.out ?? 0, 100), life: s?.life ?? 0 };
  }
}

export const hungOutToDry = G.GAME.server({ input: read, start: ctx => new HungOutToDryMatch(ctx) });
