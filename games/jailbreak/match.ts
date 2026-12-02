import * as G from './rules.ts';
import * as I from './items.ts';
import * as L from './level.ts';
import * as P from './physics.ts';
import { think } from './bot.ts';
import { read } from './input.ts';
import { TICK } from '../../shared/protocol.ts';
import type { GameMatch, ServerContext } from '../../kit/game.ts';
import { angle, clamp, tidy } from '../../kit/math.ts';
import { Events } from '../../kit/match/events.ts';
import { countIn, endMusic, shift } from '../../kit/match/music.ts';
import { Phases } from '../../kit/match/phase.ts';
import { Seats } from '../../kit/match/seats.ts';
import { Inbox } from '../../kit/net/inbox.ts';
import { byId } from '../../kit/robots.ts';

/** `mineAt` is the ore block being mined and `mineT` the seconds spent on it. `smelt` is iron ore waiting in a furnace, `smeltT` how far through one. */
type Seat = Omit<G.Inmate, keyof P.Control> & {
  inbox: Inbox<P.Control>; k: P.Control; inv: I.Slot[]; money: number;
  smelt: number; smeltT: number; mineAt: number; mineT: number; told: boolean; way: L.Spot | null; wayAt: number;
  /** The armor pieces put on, as bits, and whether the right button was down last tick. */
  worn: number; alting: boolean;
  /** Told that their inventory is full, which they needn't be again until it isn't. */
  full: boolean;
};
type Guard = G.Guard & { post: L.Spot; rest: number; windOf: number; target: number; way: L.Spot | null; wayAt: number };
type Cop = G.Cop & { route: readonly L.Spot[]; leg: number; lost: number; target: number; way: L.Spot | null; wayAt: number };
/** Anyone who walks somewhere round walls. */
type Walker = { x: number; y: number; face: number; moving: boolean; way: L.Spot | null; wayAt: number };

const WAY_EVERY = 0.25;
const toward = (from: L.Spot, to: L.Spot) => Math.atan2(to.x - from.x, to.y - from.y);
const turn = (a: number, b: number, most: number) => a + clamp(angle(b - a), -most, most);
/** A held control whose one-off parts aren't lost if two arrive in one tick. */
const merge = (next: P.Control, skipped: P.Control): P.Control => ({ ...next, deal: next.deal || skipped.deal, hit: next.hit || skipped.hit, alt: next.alt || skipped.alt, jump: next.jump || skipped.jump });

export class JailbreakMatch implements GameMatch<G.View, G.Own, G.Input> {
  seats: Seats<Seat>;
  phase = new Phases<G.Phase>('ready', G.READY);
  time = 0;
  result: string | null = null;
  won = false; winner = 0; escapee = '';
  /** The Warden has been beaten, so everyone gets an escape key. */
  freed = false;
  /** How grown each crop is, 0 to 1. */
  crops = L.CROPS.map(() => 1);
  /** Seconds until each ore block has ore again, 0 when it has. */
  ores = L.ORES.map(() => 0);
  guards: Guard[] = [];
  cops: Cop[] = [];
  boss = false;
  private made = 0;
  private nav = new L.Nav(L.blocks(4));
  private events = new Events<G.Event>();
  private ctx: ServerContext<G.Settings>;

  constructor(ctx: ServerContext<G.Settings>) {
    this.ctx = ctx;
    this.seats = new Seats(ctx, (id, color) => this.newSeat(id, color), G.NAMES);
    this.seats.addPeople();
    this.seats.staff(Math.max(0, Math.min(ctx.settings.robots, G.MOST - this.seats.people.length)));
    for (const p of L.GUARD_POSTS) this.guards.push(this.newGuard(false, p));
    this.guards.push(this.newGuard(true, L.WARDEN_AT));
    this.cops = L.COP_ROUTES.map(route => ({ id: ++this.made, ...route[0], face: 0, state: 'patrol', moving: false, route, leg: 1 % route.length, lost: 0, target: 0, way: null, wayAt: 0 }));
    countIn(ctx, G.READY);
  }
  private newSeat(id: number, color: number): Seat {
    const n = this.seats?.list.length ?? 0, inv: I.Slot[] = Array.from({ length: I.SLOTS }, () => null);
    I.add(inv, 'hoe', 1);
    return {
      id, color, x: L.SPAWN.x + (n % 2 ? 1.2 : -1.2) * Math.ceil(n / 2), y: L.SPAWN.y, z: 0, vz: 0, face: Math.PI, swing: 0, rest: 0, kx: 0, ky: 0,
      dead: false, armed: false, level: 0, hp: G.HEALTH, held: I.item('hoe'), armor: 0, wait: 0, kills: 0,
      inbox: new Inbox(P.IDLE, merge), k: P.IDLE, inv, money: 0, smelt: 0, smeltT: 0, mineAt: -1, mineT: 0, told: false, way: null, wayAt: 0, worn: 0, alting: false, full: false,
    };
  }
  private newGuard(warden: boolean, post: L.Spot): Guard {
    const hp = warden ? Math.round(G.WARDEN.hp * this.ctx.settings.guards * (1 + 0.5 * (Math.max(1, this.seats.people.length) - 1))) : Math.round(G.GUARD.hp * this.ctx.settings.guards);
    return { id: ++this.made, warden, ...post, face: -Math.PI / 2, state: 'post', hp, max: hp, wind: 0, moving: false, post, rest: 0, windOf: 0, target: 0, way: null, wayAt: 0 };
  }

  input(id: number, { seq, look, pitch, slot, deal, ...k }: G.Input) {
    this.seats.find(id)?.inbox.push(seq, { ...k, look, pitch: clamp(pitch ?? 0, -1.5, 1.5), slot: clamp(Math.round(slot ?? 0), 0, I.HOTBAR - 1), deal: Math.round(deal ?? 0) });
  }
  /** Someone back gets their seat. Someone new takes over a robot if there is one, or wakes up in the hall. */
  join(id: number, color: number) {
    const s = this.seats.find(id) ?? this.seats.newcomer(id, color, robots => robots[0]);
    s.inbox.reset();
  }
  /** Nothing to do: whoever isn't connected is played by a robot until they are back. */
  leave() {}
  remove(id: number) {
    const s = this.seats.find(id);
    if (!s) return;
    if (this.ctx.settings.robots) this.seats.vacate(s); else this.seats.drop(s);
  }

  tick() {
    const { phase } = this, up = phase.tick();
    this.time += TICK;
    if (phase.is('ready')) { if (up) phase.enter('play'); return; }
    if (phase.is('over')) { if (up && !this.result) this.result = this.headline(); return; }
    this.play();
  }
  private play() {
    const list = this.seats.list;
    for (const s of list) {
      // A late control is made up for by repeating the last one, but what was traded isn't traded again.
      const { ack } = s.inbox, next = s.inbox.next(), k = s.inbox.ack === ack ? { ...next, deal: 0 } : next;
      s.k = this.seats.connected(s.id) ? k : think(this.inmate(s), { inv: s.inv, crops: this.crops, way: (from, to) => this.way(s, from, to) });
      this.dress(s);
    }
    for (const h of P.step(list, id => this.seats.find(id)!.k, TICK)) {
      const s = this.seats.find(h.id)!;
      if (h.e === 'swing') this.events.add({ e: 'swing', id: s.id, x: s.x, y: s.y, armed: s.armed }); else this.strike(s);
    }
    for (const s of list) {
      if (s.k.deal) this.deal(s, s.k.deal);
      if (s.k.alt && !s.alting) this.equip(s);
      s.alting = s.k.alt;
      this.mine(s);
      if (this.freed) this.giveKey(s);
      this.smelting(s);
      if (s.dead && (s.wait -= TICK) <= 0) {
        Object.assign(s, { dead: false, wait: 0, hp: G.HEALTH, ...L.SPAWN, z: 0, vz: 0, kx: 0, ky: 0, face: Math.PI });
        this.events.must({ e: 'back', id: s.id, x: s.x, y: s.y });
      }
    }
    for (let i = 0; i < this.crops.length; i++) this.crops[i] = Math.min(1, this.crops[i] + TICK / I.GROW);
    for (let i = 0; i < this.ores.length; i++) this.ores[i] = Math.max(0, this.ores[i] - TICK);
    this.moveGuards();
    this.moveCops();
  }
  /** What is in hand and worn, and which doors open, from what they carry. */
  private dress(s: Seat) {
    const slot = s.inv[s.k.slot];
    s.held = slot ? slot[0] : -1;
    s.armed = s.held === I.item('sword');
    s.level = I.level(s.inv);
    s.armor = s.worn;
  }
  private finish(s: Seat) {
    this.won = true; this.winner = s.id; this.escapee = this.seats.name(s.id) || 'Someone';
    this.events.must({ e: 'won', id: s.id });
    this.phase.enter('over', G.OVER);
    endMusic(this.ctx, 'champ');
  }

  // ---- doing things ----
  private inmate({ inbox: _, k, inv: _i, money: _m, smelt: _s, smeltT: _t, mineAt: _a, mineT: _b, told: _c, way: _w, wayAt: _x, worn: _o, alting: _l, full: _f, ...s }: Seat): G.Inmate { return { ...s, ...k }; }
  /** Right click with an armor piece in hand puts it on, swapping out one already worn there. */
  private equip(s: Seat) {
    if (s.dead) return;
    const slot = s.inv[s.k.slot];
    if (slot && slot[0] === I.item('burger')) {
      if (s.hp >= G.HEALTH) { this.events.add({ e: 'deal', id: s.id, ok: false, text: 'You’re not hungry.' }); return; }
      s.hp = Math.min(G.HEALTH, s.hp + I.BURGER);
      I.take(s.inv, 'burger', 1);
      this.events.add({ e: 'deal', id: s.id, ok: true, text: `Yum! +${I.BURGER / 2} hearts` });
      return;
    }
    const piece = slot && I.PIECES.find(([, id]) => I.item(id) === slot[0]);
    if (!piece) return;
    const [bit, id] = piece, name = I.ITEMS[I.item(id)].name.toLowerCase();
    s.inv[s.k.slot] = s.worn & bit ? [I.item(id), 1] : null;
    s.worn |= bit;
    this.dress(s);
    this.events.add({ e: 'deal', id: s.id, ok: true, text: `You put on the ${name}!` });
  }
  private oresUp() { return this.ores.map(t => t === 0); }
  private bodies() { return this.guards.map(g => (g.state === 'down' ? null : { x: g.x, y: g.y, r: g.warden ? G.WARDEN.r : G.GUARD.r, tall: g.warden ? 2.9 : 1.9 })); }
  /** What their crosshair is on. */
  target(s: Seat) { return L.aim(s.x, s.y, 1.62 + s.z, s.k.look ?? s.face, s.k.pitch, this.oresUp(), this.bodies(), s.level); }
  private heldId(s: Seat): I.ItemId | null { return s.held >= 0 ? I.ITEMS[s.held].id : null; }
  /** A swing lands on whatever the crosshair is on: a ripe crop with the hoe, a guard, or a furnace with iron ore. */
  private strike(s: Seat) {
    const t = this.target(s), held = this.heldId(s);
    if (!t) return;
    if (t.kind === 'crop' && held === 'hoe') {
      if (this.crops[t.i] < 1) return;
      const pay = I.HARVEST;
      if (!I.fits(s.inv, ['wheat', pay.wheat], ['seeds', pay.seeds])) return this.noRoom(s);
      this.crops[t.i] = 0;
      I.add(s.inv, 'wheat', pay.wheat); I.add(s.inv, 'seeds', pay.seeds);
      this.events.add({ e: 'harvest', id: s.id, ...L.CROPS[t.i], text: `+${pay.wheat} wheat +${pay.seeds} seeds` });
    } else if (t.kind === 'guard' && t.dist <= G.HIT_REACH) {
      const g = this.guards[t.i], n = held === 'sword' ? I.SWORD : held ? I.TOOL : I.FIST;
      g.hp -= n;
      if (g.state === 'post') { g.state = 'chase'; g.target = s.id; }
      const d = P.apart(g, s) || 1, kb = g.warden ? 0.15 : 0.5;
      g.x += (g.x - s.x) / d * kb; g.y += (g.y - s.y) / d * kb;
      this.events.add({ e: 'hit', id: g.id, x: g.x, y: g.y, n });
      if (g.hp <= 0) this.fell(g, s);
    } else if (t.kind === 'car') {
      const keys = I.has(s.inv, 'car_keys'), gas = I.has(s.inv, 'gas');
      if (keys && gas) { this.events.must({ e: 'drive', id: s.id }); this.finish(s); }
      else this.events.add({ e: 'deal', id: s.id, ok: false, text: keys ? 'The tank is empty. You need a gas can.' : gas ? 'It’s locked. You need the car keys.' : 'You need car keys and a gas can. Mechanic Mo at the garage sells both.' });
    } else if (t.kind === 'furnace' && held === 'iron_ore') {
      const slot = s.inv[s.k.slot]!, n = slot[1];
      s.inv[s.k.slot] = null;
      s.smelt += n;
      this.events.add({ e: 'smelted', id: s.id, x: L.FURNACES[t.i], y: 19.5, text: `Smelting ${n} iron ore…` });
    }
  }
  /** Holding the button with a pickaxe on an ore block digs it out, slowly with wood, faster with stone. Wood can't dig iron. */
  private mine(s: Seat) {
    const held = this.heldId(s), t = s.k.hit && !s.dead && (held === 'wood_pick' || held === 'stone_pick') ? this.target(s) : null;
    if (!s.k.hit) s.told = false;
    if (!t || t.kind !== 'ore') { s.mineAt = -1; s.mineT = 0; return; }
    const ore = L.ORES[t.i], need = I.MINE[held as 'wood_pick' | 'stone_pick'][ore.iron ? 'iron' : 'coal'];
    if (!need) { if (!s.told) { s.told = true; this.events.add({ e: 'deal', id: s.id, ok: false, text: 'A wooden pickaxe can’t mine iron. You need a stone one.' }); } return; }
    if (!I.fits(s.inv, [ore.iron ? 'iron_ore' : 'coal', 1])) { s.mineAt = -1; s.mineT = 0; if (!s.told) { s.told = true; this.noRoom(s); } return; }
    if (s.mineAt !== t.i) { s.mineAt = t.i; s.mineT = 0; }
    if ((s.mineT += TICK) < need) return;
    s.mineAt = -1; s.mineT = 0;
    this.ores[t.i] = I.REGROW;
    I.add(s.inv, ore.iron ? 'iron_ore' : 'coal', 1);
    this.events.add({ e: 'mined', id: s.id, ...ore, text: ore.iron ? '+1 iron ore' : '+1 coal' });
  }
  private smelting(s: Seat) {
    if (!s.smelt) return;
    s.smeltT = Math.min(1, s.smeltT + TICK / I.SMELT);
    if (s.smeltT < 1) return;
    // It waits in the furnace until there is room for it.
    if (!I.fits(s.inv, ['iron', 1])) { if (!s.full) { s.full = true; this.noRoom(s); } return; }
    s.full = false;
    s.smeltT = 0; s.smelt--;
    I.add(s.inv, 'iron', 1);
    if (!s.smelt) this.events.add({ e: 'smelted', id: s.id, x: s.x, y: s.y, text: 'Your iron ingots are ready!' });
  }
  private noRoom(s: Seat) { this.events.add({ e: 'deal', id: s.id, ok: false, text: 'Your inventory is full.' }); }
  /** For everyone, as soon as they are up and have room: those who were knocked out or weren't here yet need it too. */
  private giveKey(s: Seat) {
    if (s.dead || I.has(s.inv, 'escape')) return;
    if (I.add(s.inv, 'escape', 1)) {
      if (!s.full) { s.full = true; this.events.must({ e: 'deal', id: s.id, ok: false, text: 'Your inventory is full. Make room for the escape key.' }); }
      return;
    }
    s.full = false;
    this.events.must({ e: 'key', id: s.id });
  }
  /** Trades with a shop they are standing near, and moving things round the inventory. */
  private deal(s: Seat, code: number) {
    const d = I.readDeal(code);
    if (!d || s.dead) return;
    if ('swap' in d) { const [a, b] = d.swap; [s.inv[a], s.inv[b]] = [s.inv[b], s.inv[a]]; return; }
    if ('unequip' in d) {
      const piece = I.PIECES.find(([b]) => b === d.unequip)!;
      if (!(s.worn & d.unequip)) return;
      if (I.add(s.inv, piece[1], 1)) { this.events.add({ e: 'deal', id: s.id, ok: false, text: 'No room in your inventory to take it off.' }); return; }
      s.worn &= ~d.unequip;
      return;
    }
    const npc = L.NPCS[d.shop], o = npc && I.SHOPS[npc.id].offers[d.offer];
    if (!o || P.apart(s, npc) > G.REACH + 0.5) return;
    const say = (ok: boolean, text: string) => this.events.add({ e: 'deal', id: s.id, ok, text });
    const [gw, gn] = o.give, [tw, tn] = o.get;
    const have = gw === '$' ? s.money : I.count(s.inv, gw), times = o.all ? Math.floor(have / gn) : have >= gn ? 1 : 0;
    const name = (w: I.ItemId | '$', n: number) => (w === '$' ? `$${n}` : `${n > 1 ? `${n} ` : ''}${I.ITEMS[I.item(w)].name.toLowerCase()}`);
    if (!times) return say(false, `You need ${name(gw, gn)}.`);
    const wearing = I.PIECES.some(([b, id]) => id === tw && s.worn & b);
    if (tw !== '$' && I.ITEMS[I.item(tw)].stack === 1 && (I.has(s.inv, tw) || wearing)) return say(false, `You already have the ${name(tw, 1)}.`);
    if (tw !== '$') { if (!I.fits(s.inv, [tw, tn * times])) return say(false, 'No room in your inventory.'); }
    if (gw === '$') s.money -= gn * times; else I.take(s.inv, gw, gn * times);
    const got = tw === '$' ? tn * times * this.ctx.settings.pay : tn * times;
    if (tw === '$') s.money += got; else I.add(s.inv, tw, got);
    say(true, gw === '$' ? `Bought the ${name(tw, 1)}!` : tw === '$' ? `Sold ${name(gw, gn * times)} for $${got}` : `Traded ${name(gw, gn * times)} for the ${name(tw, 1)}!`);
  }
  private way(s: Seat, from: L.Spot, to: L.Spot) {
    if (!s.way || this.time >= s.wayAt || P.apart(s, s.way) < 0.4) { s.way = this.nav.toward(from, to); s.wayAt = this.time + WAY_EVERY; }
    return s.way;
  }

  // ---- guards ----
  private hurt(s: Seat, n: number, from: L.Spot, kb: number) {
    if (s.dead) return;
    const worn = (s.armor & 1 ? I.ARMOR.chest : 0) + (s.armor & 2 ? I.ARMOR.legs : 0) + (s.armor & 4 ? I.ARMOR.boots : 0);
    n = Math.round(n * (1 - worn) * 2) / 2;
    s.hp -= n;
    const d = P.apart(s, from) || 1;
    s.kx = (s.x - from.x) / d * kb; s.ky = (s.y - from.y) / d * kb;
    this.events.add({ e: 'hurt', id: s.id, x: s.x, y: s.y, n });
    if (s.hp > 0) return;
    Object.assign(s, { hp: 0, dead: true, wait: G.RESPAWN, swing: 0, mineAt: -1 });
    this.events.must({ e: 'dead', id: s.id, x: s.x, y: s.y });
  }
  private fell(g: Guard, by: Seat) {
    // Down for good.
    Object.assign(g, { hp: 0, state: 'down', wind: 0, moving: false });
    by.kills++;
    this.events.must({ e: 'fell', id: g.id, x: g.x, y: g.y, warden: g.warden });
    if (g.warden) this.freed = true;
  }
  private walk(g: Walker, to: L.Spot, speed: number) {
    if (!g.way || this.time >= g.wayAt || P.apart(g, g.way) < 0.4) { g.way = this.nav.toward(g, to); g.wayAt = this.time + WAY_EVERY; }
    const d = P.apart(g, g.way);
    if (d < 0.05) return;
    g.x += (g.way.x - g.x) / d * speed * TICK; g.y += (g.way.y - g.y) / d * speed * TICK;
    g.moving = true;
    g.face = turn(g.face, toward(g, g.way), TICK * 10);
  }
  // ---- police in town ----
  /** Whether a cop can see someone: in front, near enough, nothing solid between. Fences are see-through. */
  private copSees(c: Cop, s: L.Spot) {
    const d = P.apart(c, s);
    if (d > G.COP.sight || Math.abs(angle(toward(c, s) - c.face)) > G.COP.cone) return false;
    return L.sees(c, s);
  }
  /** The disguise keeps the police off you. Without it, outside the prison, they chase and send you back. */
  private moveCops() {
    const wanted = (s: Seat) => !s.dead && L.outside(s) && !(s.worn & 8), walls = L.blocks(4);
    for (const c of this.cops) {
      c.moving = false;
      if (c.state === 'chase') {
        const s = this.seats.find(c.target);
        if (!s || !wanted(s)) { this.copHome(c); continue; }
        c.lost = this.copSees(c, s) || P.apart(c, s) < 3 ? 0 : c.lost + TICK;
        if (c.lost > G.COP.giveUp) { this.events.add({ e: 'lost', x: c.x, y: c.y }); this.copHome(c); continue; }
        this.walk(c, s, G.COP.run);
        if (P.apart(c, s) < G.COP.catch) this.busted(s, c);
      } else {
        const to = c.route[c.leg];
        if (P.apart(c, to) < 0.3) c.leg = (c.leg + 1) % c.route.length; else this.walk(c, to, G.COP.walk);
        const seen = this.seats.list.find(s => wanted(s) && this.copSees(c, s));
        if (seen) { Object.assign(c, { state: 'chase', target: seen.id, lost: 0, way: null }); this.events.add({ e: 'spotted', id: seen.id, x: c.x, y: c.y }); }
      }
      P.push(c, 0.42, walls);
    }
  }
  private copHome(c: Cop) {
    Object.assign(c, { state: 'patrol', target: 0, lost: 0, way: null });
    c.leg = c.route.reduce((best, p, i) => (P.apart(c, p) < P.apart(c, c.route[best]) ? i : best), 0);
  }
  /** Caught by the police: back in the hall, with everything still on you. */
  private busted(s: Seat, c: Cop) {
    Object.assign(s, { ...L.SPAWN, z: 0, vz: 0, kx: 0, ky: 0, hp: G.HEALTH, face: Math.PI, way: null });
    this.events.must({ e: 'busted', id: s.id, x: c.x, y: c.y });
    for (const o of this.cops) if (o.target === s.id) this.copHome(o);
  }

  private moveGuards() {
    const up = this.seats.list.filter(s => !s.dead), walls = L.blocks(4);
    for (const g of this.guards) {
      g.moving = false;
      if (g.state === 'down') continue;
      const st = g.warden ? G.WARDEN : G.GUARD;
      // Guards come for anyone past the red line, and stay out of the Warden's room: he fights without them, against however many come.
      const near = up.filter(s => (g.warden ? L.inArena(s) : L.pastLine(s)));
      const t = near.length ? near.reduce((a, b) => (P.apart(g, b) < P.apart(g, a) ? b : a)) : null;
      g.rest -= TICK;
      if (g.warden && t && !this.boss) { this.boss = true; this.events.must({ e: 'boss', x: g.x, y: g.y }); shift(this.ctx, 'hurry', ['battle']); }
      if (g.wind > 0) {
        if (t) g.face = turn(g.face, toward(g, t), TICK * (g.warden ? 2 : 4));
        if ((g.wind -= TICK) <= 0) {
          g.wind = 0; g.rest = st.rest * (g.warden && g.hp < g.max / 3 ? 0.65 : 1);
          this.events.add({ e: 'slam', id: g.id, x: g.x, y: g.y, warden: g.warden });
          const fx = Math.sin(g.face), fy = Math.cos(g.face);
          for (const s of up) {
            const dx = s.x - g.x, dy = s.y - g.y, d = Math.hypot(dx, dy);
            if (d > st.reach + P.RADIUS + 0.2 || (!g.warden && d > 0.3 && (dx * fx + dy * fy) / d < 0.2)) continue;
            if (!L.sees(g, s)) continue;
            this.hurt(s, st.hit * this.ctx.settings.guards, g, g.warden ? 9 : 5);
          }
        }
      } else if (!t) {
        g.state = 'post';
        if (P.apart(g, g.post) > 0.3) this.walk(g, g.post, st.speed * 0.6);
        else g.face = turn(g.face, g.warden ? Math.PI / 2 * -1 : -Math.PI / 2, TICK * 4);
      } else {
        g.state = 'chase';
        const speed = st.speed * (g.warden && g.hp < g.max / 3 ? 1.35 : 1);
        if (P.apart(g, t) <= st.reach * 0.85 + P.RADIUS) { g.face = toward(g, t); if (g.rest <= 0) g.wind = g.windOf = st.wind; }
        else this.walk(g, t, speed);
      }
      P.push(g, st.r, walls);
    }
    // Guards keep out of each other and of inmates.
    const live = this.guards.filter(g => g.state !== 'down');
    for (let i = 0; i < live.length; i++) {
      const a = live[i], ra = a.warden ? G.WARDEN.r : G.GUARD.r;
      for (let j = i + 1; j < live.length; j++) {
        const b = live[j], r = ra + (b.warden ? G.WARDEN.r : G.GUARD.r), d = P.apart(a, b);
        if (d >= r) continue;
        const nx = d ? (b.x - a.x) / d : 1, ny = d ? (b.y - a.y) / d : 0, by = (r - d) / 2;
        a.x -= nx * by; a.y -= ny * by; b.x += nx * by; b.y += ny * by;
      }
      for (const s of up) {
        const r = ra + P.RADIUS, d = P.apart(a, s);
        if (d >= r) continue;
        const nx = d ? (a.x - s.x) / d : 1, ny = d ? (a.y - s.y) / d : 0;
        a.x += nx * (r - d); a.y += ny * (r - d);
      }
      P.push(a, ra, walls);
    }
  }

  private headline() { return this.won ? `${this.escapee} escaped!` : 'Still locked up'; }
  view(): G.View {
    return {
      time: this.time, clock: this.ctx.music.now(), phase: this.phase.name, left: this.phase.left, won: this.won, winner: this.winner, escapee: this.escapee,
      crops: this.crops.map(c => Math.floor(c * 10)), ores: this.ores.map(t => (t === 0 ? 1 : 0)),
      players: [...this.seats.list].sort(byId).map(s => tidy(this.inmate(s))),
      guards: this.guards.map(({ id, warden, x, y, face, state, hp, max, wind, windOf, moving }) => tidy({ id, warden, x, y, face, state, hp: Math.max(0, hp), max, wind: wind > 0 ? 1 - wind / windOf : 0, moving })),
      cops: this.cops.map(({ id, x, y, face, state, moving }) => tidy({ id, x, y, face, state, moving })),
      events: this.events.take(),
    };
  }
  viewFor(id: number): G.Own {
    const s = this.seats.find(id);
    if (!s) return { ack: 0, inv: [], money: 0, smelt: 0, smeltT: 0, mine: 0 };
    const held = this.heldId(s), ore = s.mineAt >= 0 ? L.ORES[s.mineAt] : null;
    const need = ore && (held === 'wood_pick' || held === 'stone_pick') ? I.MINE[held][ore.iron ? 'iron' : 'coal'] : 0;
    return { ack: s.inbox.ack, inv: s.inv.map(x => (x ? [x[0], x[1]] : null)), money: s.money, smelt: s.smelt, smeltT: Math.round(s.smeltT * 100) / 100, mine: need ? Math.round(s.mineT / need * 100) / 100 : 0 };
  }
}

export const jailbreak = G.GAME.server({ input: read, start: ctx => new JailbreakMatch(ctx) });
