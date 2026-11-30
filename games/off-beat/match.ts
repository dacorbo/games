import * as G from './rules.ts';
import { LEAD, stepLen } from '../../shared/music.ts';
import { BRAWLS } from '../../shared/brawls.ts';
import { MAX_PLAYERS } from '../../shared/protocol.ts';
import type { Match, MatchContext, ServerGame } from '../../shared/server/match.ts';

type Move = { act: G.Act; d: number; perfect: boolean };
type Fighter = {
  id: number; color: number; bot: boolean; x: number; y: number; face: number; life: G.Life; hp: number; groove: number;
  kos: number; falls: number; lives: number; back: number; shield: number; dazed: number;
  blocked: number; // the last beat they blocked on
  hitBy: number; hitAt: number;
  moves: Map<number, Move>; // what they chose, by beat, kept secret until the beat settles
  heard: number; // when anything last arrived from them
  verdict: { beat: number; off: number; ok: boolean; n: number } | null;
  away: boolean; // connection dropped
};
const lastSong = new WeakMap<object, number>(); // by room, so no song plays twice in a row
const round = (n: number) => Math.round(n * 1000) / 1000;

export class BeatMatch implements Match {
  fighters: Fighter[] = [];
  settings: G.Settings;
  floor: G.Floor;
  timing: G.Timing;
  phase: 'play' | 'over' = 'play';
  next = G.FIRST; // the beat to settle next
  winners: number[] = [];
  result: string | null = null;
  readonly song: number;
  readonly seed: number;
  readonly end: number;
  private left = 0;
  private started = false; // the soundcheck is over
  private rivals = false; // there has been someone to fight
  private events: G.GameEvent[] = [];
  private ctx: MatchContext;
  private rng: () => number;

  constructor(ctx: MatchContext, rng: () => number = Math.random) {
    this.ctx = ctx; this.rng = rng;
    this.settings = ctx.settings as G.Settings;
    const people = ctx.players().filter(p => p.connected), last = lastSong.get(ctx.music);
    const songs = [...BRAWLS.keys()].filter(s => s !== last);
    this.song = this.settings.song ? this.settings.song - 1 : songs[Math.floor(rng() * songs.length)];
    lastSong.set(ctx.music, this.song);
    this.seed = this.song + BRAWLS.length * Math.floor(rng() * 1e8);
    this.end = G.endBeat(this.settings);
    const from = G.FIRST * 4, cue = ctx.music.cue('brawl', ctx.music.now() + 0.6, this.seed, from);
    this.timing = G.timingOf(this.song, cue.start - from * stepLen(cue), this.settings);
    const bots = Math.min(MAX_PLAYERS - people.length, this.settings.bots || (people.length === 1 ? 1 : 0));
    this.floor = G.floorFor(this.song, ...G.sizeFor(people.length + bots));
    for (const p of people) this.add(p.id, p.color, false);
    for (let i = 0; i < bots; i++) this.add(-1 - i, this.freeColor(), true);
    for (const f of this.fighters) this.place(f);
    for (const p of ctx.players()) this.join(p.id, p.color);
    this.rivals = this.fighters.filter(f => !f.away).length > 1;
  }

  private freeColor() { return [...Array(MAX_PLAYERS).keys()].reverse().find(c => !this.fighters.some(f => f.color === c) && !this.ctx.players().some(p => p.color === c)) ?? 7; }
  private add(id: number, color: number, bot: boolean): Fighter {
    const f: Fighter = { id, color, bot, x: 0, y: 0, face: 2, life: 'bench', hp: this.settings.hearts, groove: 0, kos: 0, falls: 0, lives: G.LIVES, back: 0, shield: -1, dazed: 0, blocked: -9, hitBy: 0, hitAt: -99, moves: new Map(), heard: -99, verdict: null, away: false };
    this.fighters.push(f);
    return f;
  }
  find(id: number) { return this.fighters.find(f => f.id === id); }
  private get standing() { return this.fighters.filter(f => f.life === 'in'); }
  private floorAt(beat: number) { return G.hazards(this.floor, G.formAt(this.song, beat, this.settings), beat, this.seed); }
  private solid(x: number, y: number, gone: Set<number>) {
    const c = y * this.floor.w + x;
    return x >= 0 && y >= 0 && x < this.floor.w && y < this.floor.h && this.floor.pads[c] && !gone.has(c);
  }

  join(id: number, color: number) {
    let f = this.find(id);
    if (!f) {
      f = this.add(id, color, false);
      for (const b of this.fighters) if (b.bot && b.color === color) b.color = this.freeColor();
      // Once a knockout match is under way, a newcomer would have an unfair number of lives.
      if (this.settings.win && this.started) f.lives = 0;
      if (!this.ctx.players().find(p => p.id === id)?.connected) f.away = true;
      f.back = this.next + G.BACK;
    } else if (f.away) {
      f.away = false;
      f.back = Math.max(f.back, this.next + G.BACK);
    }
    f.heard = this.ctx.music.now();
  }
  /** They are taken off the floor, so nobody can farm someone who isn't there. Their hearts stay as they were. */
  leave(id: number) {
    const f = this.find(id);
    if (!f) return;
    f.away = true; f.moves.clear();
    if (f.life === 'in') Object.assign(f, { life: 'bench', groove: 0, dazed: 0 });
  }
  remove(id: number) { this.fighters = this.fighters.filter(f => f.id !== id); }

  input(id: number, data: unknown) {
    const f = this.find(id), i = data as Record<string, unknown> | null;
    if (!f || this.phase !== 'play') return;
    const now = this.ctx.music.now();
    f.heard = now; // an empty message only says they are still here
    if (!i || typeof i !== 'object' || f.life !== 'in' || f.dazed) return;
    if (i.a === 'pass') {
      if (i.b === this.next && !f.moves.has(this.next) && now >= G.beatTime(this.timing, this.next)) f.moves.set(this.next, { act: 'rest', d: f.face, perfect: false });
      return;
    }
    if (i.a !== 'step' && i.a !== 'strike' && i.a !== 'block') return;
    if (typeof i.d !== 'number' || !G.DIRS[i.d] || typeof i.t !== 'number' || !Number.isFinite(i.t)) return;
    // Nobody can prove when a key went down, so a claim is only believed near when it arrived. A beat
    // that has settled can't be touched, and nothing is revealed until it has, so waiting gains nothing.
    if (i.t > now + G.MAX_AHEAD || i.t < now - G.MAX_BACK) return;
    const j = G.press(this.timing, i.t, this.next, b => f.moves.has(b));
    f.verdict = { beat: j?.beat ?? -1, off: j?.off ?? 0, ok: !!j?.ok, n: (f.verdict?.n ?? 0) + 1 };
    if (!j || j.beat >= this.end) return;
    f.moves.set(j.beat, { act: !j.ok ? 'trip' : i.a, d: i.d, perfect: j.perfect });
  }

  tick() {
    const now = this.ctx.music.now();
    if (this.phase === 'over') {
      if (now >= this.left) this.result = this.outcome();
      return;
    }
    while (this.phase === 'play') {
      if (this.next >= this.end) { this.finish(); break; }
      if (!this.ready(now)) break;
      this.settle(this.next);
      this.next++;
      this.check();
    }
  }
  /** A beat settles once everyone has chosen, or when its time is up. */
  private ready(now: number) {
    const n = this.next;
    if (now < G.beatTime(this.timing, n)) return false;
    if (!this.timing.live(n) || now >= G.deadline(this.timing, n)) return true;
    // Someone whose tab is hidden isn't worth holding everyone else up for.
    return this.standing.every(f => f.bot || f.dazed || f.moves.has(n) || now - f.heard > 2);
  }

  private settle(n: number) {
    if (n === G.BEATS) this.begin();
    if (this.timing.live(n)) this.fight(n);
    const check = n < G.BEATS, h = this.floorAt(n);
    if (!check) {
      if (h.turn) for (const f of this.standing) {
        const c = G.carried(this.floor, f.y * this.floor.w + f.x);
        f.x = c % this.floor.w; f.y = Math.floor(c / this.floor.w);
      }
      for (const f of this.standing) {
        const c = f.y * this.floor.w + f.x;
        if (!this.solid(f.x, f.y, h.gone)) this.knockOut(f, 'fall', n);
        else if (h.hot.has(c) && f.shield < n) this.hurt(f, 1, 'lights', n);
      }
    }
    for (const f of this.fighters) {
      f.moves.delete(n);
      if (f.life === 'in' || f.away || f.back > n || (this.settings.win && f.lives <= 0)) continue;
      if (f.life === 'out') f.hp = this.settings.hearts;
      this.place(f, n + 1);
    }
  }
  private begin() {
    this.started = true;
    for (const f of this.fighters) Object.assign(f, { hp: this.settings.hearts, groove: 0, kos: 0, falls: 0, dazed: 0, hitBy: 0, shield: -1 });
  }

  /** Everyone's choices for a beat happen at once: steps, then strikes where people ended up, then shoves. */
  private fight(n: number) {
    const gone = this.floorAt(n - 1).gone, all = this.standing, w = this.floor.w, at = (f: Fighter) => f.y * w + f.x;
    const moves = new Map<Fighter, Move>(), soloing = new Set<Fighter>(), scored = new Set<Fighter>();
    for (const f of all) {
      let m: Move = f.bot && !f.dazed ? this.think(f, n) : f.moves.get(n) ?? { act: 'rest', d: f.face, perfect: false };
      if (f.dazed) { m = { act: 'rest', d: f.face, perfect: false }; f.dazed--; }
      if (m.act === 'block' && this.weary(f, n)) m = { ...m, act: 'rest' };
      if (m.act === 'step' || m.act === 'strike') f.face = m.d;
      if (m.act === 'block') f.blocked = n;
      if (m.act === 'strike') { f.shield = -1; if (f.groove >= G.SOLO) { soloing.add(f); f.groove = 0; } }
      moves.set(f, m);
      if (m.act !== 'rest') this.events.push({ e: 'act', id: f.id, act: m.act, d: f.face, solo: soloing.has(f), beat: n });
    }
    const dir = (f: Fighter) => G.DIRS[moves.get(f)!.d];

    // Steps. Two people after the same pad, or swapping pads, both stay put.
    const going = new Map<Fighter, number>();
    for (const f of all) if (moves.get(f)!.act === 'step') {
      const [dx, dy] = dir(f);
      if (this.solid(f.x + dx, f.y + dy, gone)) going.set(f, (f.y + dy) * w + f.x + dx);
    }
    const shoving = new Map<Fighter, Fighter>(), start = new Map(all.map(f => [f, at(f)]));
    for (let changed = true; changed;) {
      changed = false;
      const stop = [...going].filter(([f, to]) => [...going].some(([o, t]) => o !== f && (t === to || (t === start.get(f) && start.get(o) === to)))
        || all.some(o => o !== f && !going.has(o) && start.get(o) === to)).map(([f]) => f);
      for (const f of stop) {
        const held = all.find(o => !going.has(o) && start.get(o) === going.get(f));
        if (held) shoving.set(f, held);
        changed = true;
      }
      for (const f of stop) going.delete(f);
    }
    for (const [f, to] of going) { f.x = to % w; f.y = Math.floor(to / w); }

    // Strikes.
    const hits: { by: Fighter; f: Fighter; solo: boolean }[] = [], pushes: { f: Fighter; d: readonly [number, number]; far: number; by: Fighter }[] = [];
    for (const by of all) if (moves.get(by)!.act === 'strike') {
      const [dx, dy] = dir(by);
      for (let i = 1; i <= (soloing.has(by) ? 3 : 1); i++) {
        const f = all.find(o => o.x === by.x + dx * i && o.y === by.y + dy * i);
        if (f && f.shield < n) hits.push({ by, f, solo: soloing.has(by) });
      }
    }
    const struck = new Set<Fighter>(), harm: { by: Fighter; f: Fighter; solo: boolean }[] = [];
    for (const h of hits) {
      const back = hits.find(o => o.by === h.f && o.f === h.by);
      if (back && back.solo === h.solo) {
        if (h.by.id < h.f.id) this.events.push({ e: 'clash', id: h.f.id, by: h.by.id, beat: n });
        pushes.push({ f: h.f, d: dir(h.by), far: 1, by: h.by }); scored.add(h.by); struck.add(h.f);
      } else if (moves.get(h.f)!.act === 'block' && !h.solo) {
        h.by.dazed = 1; scored.add(h.f);
        this.events.push({ e: 'blocked', id: h.f.id, by: h.by.id, beat: n });
      } else if (!(back?.solo && !h.solo)) harm.push(h); // a solo beats an ordinary strike
    }
    for (const h of harm) { struck.add(h.f); scored.add(h.by); }
    for (const [by, f] of shoving) if (!struck.has(by) && f.shield < n) {
      if (moves.get(f)!.act === 'block') f.dazed = 1;
      this.events.push({ e: 'shove', id: f.id, by: by.id, beat: n });
      pushes.push({ f, d: dir(by), far: 1, by });
    }
    for (const h of harm) pushes.unshift({ f: h.f, d: dir(h.by), far: h.solo ? 2 : 1, by: h.by });

    // Groove: perfect beats earn double, rests cost, a trip loses it all.
    for (const [f, m] of moves) {
      if (m.act === 'trip') f.groove = 0;
      else if (m.act === 'rest') f.groove = Math.max(0, f.groove - 1);
      else if (m.act === 'step' ? going.has(f) || shoving.has(f) : m.act === 'block' || (scored.has(f) && !soloing.has(f))) f.groove = Math.min(G.SOLO, f.groove + (m.perfect ? 2 : 1));
    }
    const heavy = G.formAt(this.song, n, this.settings) === 'break' ? 2 : 1;
    for (const h of harm) {
      Object.assign(h.f, { hitBy: h.by.id, hitAt: n });
      this.events.push({ e: 'hit', id: h.f.id, by: h.by.id, solo: h.solo, beat: n });
      if (n >= G.BEATS) h.f.hp -= (h.solo ? 2 : 1) * heavy;
    }
    for (const p of pushes) if (n >= G.BEATS) Object.assign(p.f, { hitBy: p.by.id, hitAt: n });
    for (const f of all) if (f.hp <= 0) this.knockOut(f, 'hit', n);
    for (const p of pushes) for (let i = 0; i < p.far && p.f.life === 'in'; i++) {
      const x = p.f.x + p.d[0], y = p.f.y + p.d[1];
      if (this.standing.some(o => o.x === x && o.y === y)) break;
      if (!this.solid(x, y, gone)) { if (n >= G.BEATS) this.knockOut(p.f, 'fall', n); break; }
      p.f.x = x; p.f.y = y;
    }
  }
  /** Blocking two beats running is too tiring. */
  private weary(f: Fighter, n: number) {
    let b = n - 1;
    while (!this.timing.live(b)) b--;
    return f.blocked === b;
  }
  private hurt(f: Fighter, by: number, how: 'hit' | 'lights', n: number) {
    f.hp -= by;
    this.events.push({ e: 'hit', id: f.id, by: 0, solo: false, beat: n });
    if (f.hp <= 0) this.knockOut(f, how, n);
  }
  private knockOut(f: Fighter, how: 'hit' | 'fall' | 'lights', n: number) {
    if (f.life !== 'in') return;
    const by = n - f.hitAt <= G.CREDIT ? this.find(f.hitBy) : undefined;
    if (by && by !== f) by.kos++;
    f.falls++; f.lives--;
    Object.assign(f, { life: 'out', groove: 0, dazed: 0, hitBy: 0, hitAt: -99, back: n + G.BACK, hp: 0 });
    f.moves.clear();
    this.events.push({ e: 'out', id: f.id, by: by && by !== f ? by.id : 0, how, beat: n });
  }
  /** On the pad furthest from everyone, and not one that is about to go. */
  private place(f: Fighter, n = this.next) {
    const h = this.floorAt(n), w = this.floor.w, others = this.standing;
    let best = -1, top = -1;
    this.floor.pads.forEach((p, c) => {
      const x = c % w, y = Math.floor(c / w);
      if (!p || h.gone.has(c) || h.warn.has(c) || others.some(o => o.x === x && o.y === y)) return;
      const away = Math.min(20, ...others.map(o => Math.abs(o.x - x) + Math.abs(o.y - y)));
      // Not the very edge, and a little luck so nobody can wait there.
      const score = Math.min(away, 6) + (G.ringOf(this.floor, x, y) ? 1 : 0) + this.rng() * 1.5;
      if (score > top) { top = score; best = c; }
    });
    if (best < 0) return;
    const x = best % w, y = Math.floor(best / w), dx = (w - 1) / 2 - x, dy = (this.floor.h - 1) / 2 - y;
    Object.assign(f, { life: 'in', x, y, dazed: 0, hitBy: 0, face: Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy < 0 ? 0 : 2, shield: n >= G.BEATS ? n + G.SHIELD : -1 });
    f.moves.clear();
  }

  // ---- bots ----
  private think(f: Fighter, n: number): Move {
    const h = this.floorAt(n), soon = this.floorAt(n + 1), w = this.floor.w, r = this.rng();
    const move = (act: G.Act, d = f.face): Move => ({ act, d, perfect: this.rng() < 0.3 });
    if (r < 0.1) return move('trip');
    if (r < 0.22) return move('rest');
    const others = this.standing.filter(o => o !== f), bad = (x: number, y: number) => {
      const c = y * w + x;
      return !this.solid(x, y, h.gone) || h.hot.has(c) || soon.hot.has(c) || soon.gone.has(c) || h.warn.has(c);
    };
    const near = others.map(o => ({ o, gap: Math.abs(o.x - f.x) + Math.abs(o.y - f.y) })).sort((a, b) => a.gap - b.gap)[0];
    const safe = G.DIRS.map((_, d) => d).filter(d => !bad(f.x + G.DIRS[d][0], f.y + G.DIRS[d][1]) && !others.some(o => o.x === f.x + G.DIRS[d][0] && o.y === f.y + G.DIRS[d][1]));
    if (bad(f.x, f.y) && safe.length) return move('step', safe[Math.floor(this.rng() * safe.length)]);
    if (near?.gap === 1) {
      const d = G.DIRS.findIndex(([dx, dy]) => f.x + dx === near.o.x && f.y + dy === near.o.y), k = this.rng();
      return k < 0.55 ? move('strike', d) : k < 0.7 && !this.weary(f, n) ? move('block') : k < 0.85 ? move('step', d) : safe.length ? move('step', safe[0]) : move('rest');
    }
    const gap = (d: number) => (near ? Math.abs(near.o.x - f.x - G.DIRS[d][0]) + Math.abs(near.o.y - f.y - G.DIRS[d][1]) : 0);
    const best = safe.sort((a, b) => gap(a) - gap(b) + (this.rng() - 0.5))[0];
    return best === undefined || (near?.gap === 2 && this.rng() < 0.35) ? move('strike', best ?? f.face) : move('step', best);
  }

  // ---- the end ----
  private check() {
    // Anyone whose connection dropped still counts until the room gives up on them.
    const here = this.fighters;
    if (here.length > 1) this.rivals = true;
    const alive = this.settings.win && this.started ? here.filter(f => f.lives > 0) : here;
    if (this.rivals && alive.length <= 1) this.finish();
  }
  private rank(f: Fighter) { return this.settings.win ? [f.lives, f.kos, -f.falls] : [f.kos, -f.falls]; }
  private finish() {
    if (this.phase === 'over') return;
    this.phase = 'over';
    const music = this.ctx.music, now = music.now(), better = (a: Fighter, b: Fighter) => this.rank(a).reduce((v, x, i) => v || x - this.rank(b)[i], 0);
    const top = this.fighters.reduce<Fighter | undefined>((a, f) => (!a || better(f, a) > 0 ? f : a), undefined);
    this.winners = top && (this.settings.win || this.fighters.length === 1 || this.fighters.some(f => f.kos || f.falls)) ? this.fighters.filter(f => better(f, top) === 0).map(f => f.id) : [];
    this.left = now + G.OVER;
    // The song has written endings only at the end of a section, so anything earlier cuts straight to the fanfare.
    const start = this.next >= this.end ? Math.max(now + LEAD, G.beatTime(this.timing, this.end)) : now + LEAD;
    const c = music.cue(this.winners.length === 1 ? 'champ' : 'draw', start, this.seed);
    music.cue('lobby', c.start + 4);
  }
  private nameOf(id: number) { return id < 0 ? G.botName(id) : this.ctx.players().find(p => p.id === id)?.name ?? ''; }
  private outcome() {
    const names = this.winners.map(id => this.nameOf(id)).filter(Boolean);
    return names.length === 1 ? `${names[0]} wins!` : names.length === 2 ? `${names[0]} and ${names[1]} tie!` : names.length ? `${names.length}-way tie!` : 'Nobody wins!';
  }

  view(): G.View {
    const n = this.next, now = this.ctx.music.now();
    const view: G.View = {
      phase: this.phase, song: this.song, seed: this.seed, base: this.timing.base, w: this.floor.w, h: this.floor.h, next: n, end: this.end,
      left: round(Math.max(0, this.phase === 'over' ? this.left - now : G.beatTime(this.timing, this.end) - now)), clock: now,
      fighters: this.fighters.map(f => ({
        id: f.id, color: f.color, bot: f.bot, x: f.x, y: f.y, face: f.face, life: f.life, hp: Math.max(0, f.hp), groove: f.groove, kos: f.kos, falls: f.falls,
        lives: Math.max(0, f.lives), shield: f.shield >= n, dazed: f.dazed > 0, weary: this.weary(f, G.nextLive(this.timing, n)),
      })),
      events: this.events, winners: this.winners,
    };
    this.events = [];
    return view;
  }
  /** Only your own choice is ever sent to you before its beat settles. */
  viewFor(id: number) { return this.find(id)?.verdict ?? null; }
}

export const offBeat: ServerGame = { info: G.INFO, start: ctx => new BeatMatch(ctx) };
