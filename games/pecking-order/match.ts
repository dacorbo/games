import * as C from './course.ts';
import * as E from './edit.ts';
import * as G from './rules.ts';
import * as P from './physics.ts';
import { courses } from './courses/index.ts';
import { Inbox, type Ran } from './predict.ts';
import { TICK } from '../../shared/protocol.ts';
import { SONGS } from '../../shared/music.ts';
import type { Match, MatchContext, ServerGame } from '../../shared/server/match.ts';

type Player = G.PlayerView & { bird: P.Bird; inbox: Inbox; control: P.Control; finished: number | null; clucked: number };
const round = (n: number) => Math.round(n * 1000) / 1000;
const axis = (v: unknown) => (v === 1 || v === -1 ? v : 0);

export class PeckingMatch implements Match {
  players: Player[] = [];
  settings: G.Settings;
  course: C.Course;
  route: C.Route;
  readonly index: number;
  phase: G.Phase = 'grid';
  lap = 1; left = G.FIRST_GRID; t = 0; time = 0;
  rush = false;
  editor = 0; used = 0;
  result: string | null = null;
  readonly solo: boolean;
  private before: C.Stroke[][] = []; // the hill before each of this edit's strokes, for undo
  private draft: G.Draft | null = null;
  private away = 0; private placed = -9; private ended = false;
  private changed = true;
  private events: G.GameEvent[] = [];
  private ctx: MatchContext;

  constructor(ctx: MatchContext) {
    this.ctx = ctx;
    this.settings = ctx.settings as G.Settings;
    this.index = this.settings.course >= 0 ? this.settings.course : Math.floor(Math.random() * courses.length);
    this.course = C.build(courses[this.index]);
    this.route = C.route(this.course);
    this.solo = ctx.players().filter(p => p.connected).length === 1;
    for (const p of ctx.players()) this.join(p.id, p.color);
    this.lineUp();
    this.ctx.music.cue('stroll');
  }

  private find(id: number) { return this.players.find(p => p.id === id); }
  private connected(id: number) { return !!this.ctx.players().find(p => p.id === id)?.connected; }
  private get rules(): P.Rules { return { lap: this.lap, pass: !!this.settings.pass, bump: !!this.settings.bump, catchUp: !!this.settings.catchUp }; }
  private set hill(strokes: readonly C.Stroke[]) { this.course = C.build(this.course.def, strokes); this.route = C.route(this.course); this.changed = true; }

  join(id: number, color: number) {
    this.changed = true;
    const back = this.find(id);
    if (back) { back.inbox.reset(); back.control = P.IDLE; back.bird.ghost = false; return; }
    // Newcomers start level with last place, so they are neither out of it nor handed the pencil.
    const score = this.players.length ? Math.min(...this.players.map(p => p.score)) : 0;
    const p: Player = { id, color, score, gain: 0, place: 0, time: null, best: null, raced: false, bird: P.newBird(id, 0, C.START), inbox: new Inbox(), control: P.IDLE, finished: null, clucked: -9 };
    p.bird.life = 'out';
    this.players.push(p);
    if (this.phase === 'grid') this.lineUp();
  }
  leave(id: number) {
    const p = this.find(id);
    if (!p) return;
    p.bird.ghost = true; p.control = P.IDLE; p.inbox.reset();
    if (id === this.editor) this.draft = null;
  }
  remove(id: number) {
    this.players = this.players.filter(p => p.id !== id);
    if (id === this.editor && this.phase === 'edit') { this.editor = 0; this.finishEdit(); }
  }

  /** Everyone with a connection lines up, the bottom of the standings a little ahead. */
  private lineUp() {
    const on = this.standings().filter(p => this.connected(p.id)), n = on.length, m = this.course.middle(C.START);
    // Spread by join order, so nobody is stuck beside the same fence for being good.
    const seats = [...on].sort((a, b) => (a.id + this.lap * 3) % 8 - (b.id + this.lap * 3) % 8);
    for (const p of this.players) {
      p.gain = 0; p.finished = null;
      p.bird = P.newBird(p.id, m, C.START);
      if (!on.includes(p)) { p.bird.life = 'out'; continue; }
      p.bird.x = m + (seats.indexOf(p) - (n - 1) / 2) * 2;
      p.bird.y = p.bird.best = C.START + (n > 1 ? on.indexOf(p) / (n - 1) - 1 : 0) * 1.5;
    }
  }
  /** Best first. Ties go to whoever did better in the latest lap, where places are never shared. */
  standings(): Player[] {
    const place = (p: Player) => (p.place && p.raced ? p.place : 99);
    return [...this.players].sort((a, b) => b.score - a.score || place(a) - place(b) || a.id - b.id);
  }

  input(id: number, data: unknown) {
    const p = this.find(id), i = data as Partial<Record<string, unknown>> | null;
    if (!p || !i || typeof i !== 'object') return;
    if (i.a === 'run') p.inbox.push(i.seq, { dx: axis(i.dx), dy: axis(i.dy), f: i.f === true });
    else if (i.a === 'cluck') {
      if (this.time - p.clucked < 0.4) return;
      p.clucked = this.time;
      this.events.push({ e: 'cluck', id });
    } else if (this.phase === 'edit' && id === this.editor && !this.ended) this.edit(i);
  }
  private edit(i: Partial<Record<string, unknown>>) {
    if (i.a === 'draft') {
      if (!E.isBrush(i.brush) || !Array.isArray(i.pts) || i.pts.length > E.MAX_POINTS || ![i.x, i.y].every(Number.isFinite)) return;
      if (!i.pts.every(q => Array.isArray(q) && q.length === 2 && Number.isFinite(q[0]) && Number.isFinite(q[1]))) return;
      this.draft = { brush: i.brush, pts: i.pts as [number, number][], x: round(i.x as number), y: round(Math.max(0, Math.min(this.course.length, i.y as number))) };
    } else if (i.lap !== this.lap) return; // meant for an earlier edit
    else if (i.a === 'place') {
      if (this.used >= this.settings.strokes || this.time - this.placed < 0.15) return;
      this.placed = this.time;
      if (this.draft) this.draft.pts = [];
      const stroke = E.clean(this.course, i.brush, i.pts), next = stroke && E.tryEdit(this.course, stroke, this.editor, this.lap + 1);
      if (!next) { this.events.push({ e: 'refused' }); return; }
      this.draw(next, stroke.brush);
    } else if (i.a === 'undo') {
      const was = this.before.pop();
      if (!was) return;
      this.hill = was; this.used--;
      this.events.push({ e: 'undid' });
    } else if (i.a === 'done' && this.used) this.finishEdit();
  }
  private draw(next: C.Stroke[], brush: E.Brush) {
    this.before.push(this.course.strokes.map(({ box: _, ...s }) => s));
    this.hill = next; this.used++;
    this.events.push({ e: 'drew', by: this.editor, brush });
  }

  tick() {
    this.time += TICK;
    this.left = Math.max(0, this.left - TICK);
    for (const p of this.players) p.control = this.connected(p.id) ? p.inbox.next() : P.IDLE;
    if (this.phase === 'grid') { if (!this.left) this.go(); }
    else if (this.phase === 'race') this.race();
    else if (this.phase === 'card') { if (!this.left) this.startEdit(); }
    else if (this.phase === 'edit') this.editing();
    else if (!this.left && !this.result) this.result = this.outcome();
  }

  private go() {
    this.phase = 'race'; this.left = G.LAP_LIMIT; this.t = 0; this.rush = false;
    const seed = Math.floor(Math.random() * 1e6) * SONGS + SONGS - 1; // always a generated song
    this.ctx.music.cue(this.lap === this.settings.laps ? 'hurry' : 'battle', undefined, seed);
  }
  private race() {
    this.t += TICK;
    const controls = new Map(this.players.map(p => [p.id, p.control]));
    for (const h of P.step(this.course, this.players.map(p => p.bird), id => controls.get(id)!, this.t, TICK, this.rules)) {
      if (h.e === 'finish') { const p = this.find(h.id)!; p.finished = this.t; }
      if (this.events.length < 80) this.events.push({ ...h, x: round(h.x), y: round(h.y) });
    }
    for (const p of this.players) if (P.rescue(this.route, p.bird)) this.events.push({ e: 'rescue', id: p.id, x: round(p.bird.x), y: round(p.bird.y) });
    const still = this.players.filter(p => p.bird.life === 'run' && this.connected(p.id));
    if (!this.rush && this.players.some(p => p.finished !== null) && still.length && this.left > G.RUSH) { this.rush = true; this.left = G.RUSH; }
    if (!still.length || !this.left) this.finishLap();
  }

  /** Who came where this lap: finishers by time, then everyone else by how far they got. */
  finishers() {
    return this.players.filter(p => p.bird.life !== 'out').sort((a, b) => (a.finished ?? 1e9) - (b.finished ?? 1e9) || b.bird.best - a.bird.best || a.id - b.id);
  }
  private finishLap() {
    const order = this.finishers(), last = this.lap === this.settings.laps;
    for (const p of this.players) { p.raced = order.includes(p); p.place = 0; p.time = null; p.gain = 0; }
    order.forEach((p, i) => {
      p.place = i + 1; p.time = p.finished;
      p.gain = p.finished === null ? 0 : G.points(p.place, order.length, last);
      p.score += p.gain;
      if (p.time !== null) p.best = Math.min(p.best ?? Infinity, p.time);
    });
    this.phase = last ? 'over' : 'card'; this.left = last ? G.OVER : G.CARD;
    if (last) {
      const c = this.ctx.music.cue(this.solo || this.leaders().length === 1 ? 'champ' : 'draw');
      this.ctx.music.cue('lobby', c.start + 4);
    } else {
      this.editor = this.lastPlace()?.id ?? 0;
      this.ctx.music.cue('stroll');
    }
  }
  /** The lowest in the standings who ran this lap and is here to draw. */
  lastPlace(): Player | undefined { return this.standings().findLast(p => p.raced && this.connected(p.id)); }

  private startEdit() {
    // They may have left while the results were up.
    if (!this.connected(this.editor)) this.editor = this.lastPlace()?.id ?? 0;
    this.phase = 'edit'; this.left = this.settings.time; this.used = 0; this.away = 0; this.ended = false;
    this.before = []; this.draft = null;
    if (!this.editor) this.finishEdit();
  }
  private editing() {
    if (this.ended) { if (!this.left) this.nextLap(); return; }
    this.away = this.connected(this.editor) ? 0 : this.away + TICK;
    if (!this.left || this.away >= G.GRACE) this.finishEdit();
    else if (this.used >= this.settings.strokes && this.time - this.placed > 4) this.finishEdit(); // time to undo
  }
  private finishEdit() {
    if (this.ended) return;
    this.ended = true; this.left = G.SHOW; this.draft = null;
    if (this.used) return;
    const s = E.farmer(this.course);
    if (!s) return;
    this.editor = 0;
    this.draw(E.tryEdit(this.course, s, 0, this.lap + 1)!, s.brush);
    this.left = G.SHOW + 1;
  }
  private nextLap() {
    this.lap++; this.phase = 'grid'; this.left = G.GRID; this.t = 0;
    this.lineUp();
  }

  private leaders() {
    const best = Math.max(...this.players.map(p => p.score));
    return this.players.filter(p => p.score === best);
  }
  private outcome() {
    const best = this.players[0]?.best;
    if (this.solo && this.players.length === 1) return best ? `Best lap ${best.toFixed(1)} sec` : 'No laps finished';
    const names = this.leaders().map(p => this.ctx.players().find(q => q.id === p.id)?.name ?? '').filter(Boolean);
    return names.length === 1 ? `${names[0]} rules the roost!` : names.length === 2 ? `${names[0]} and ${names[1]} share the top perch!` : `${names.length}-way tie!`;
  }

  view(): G.View {
    const birds = this.players.map(({ bird: b, control: k }): Ran => ({
      ...b, ...k, x: round(b.x), y: round(b.y), z: round(b.z), vx: round(b.vx), vy: round(b.vy), vz: round(b.vz), glide: round(b.glide),
      stun: round(b.stun), safe: round(b.safe), peckSafe: round(b.peckSafe), best: round(b.best), stuck: round(b.stuck),
    }));
    const view: G.View = {
      time: this.time, clock: this.ctx.music.now(), phase: this.phase, left: this.left, t: this.t, lap: this.lap, laps: this.settings.laps, course: this.index,
      birds, rush: this.rush, editor: this.editor, used: this.used, draft: this.draft, events: this.events,
      players: this.standings().map(({ id, color, score, gain, place, time, best, raced }) => ({ id, color, score, gain, place, time, best, raced })),
    };
    if (this.changed) view.strokes = this.course.strokes.map(({ box: _, ...s }) => ({ ...s, pts: s.pts.map(([x, y]): C.Pt => [round(x), round(y)]) }));
    this.events = []; this.changed = false;
    return view;
  }
  watch() { this.changed = true; }
  viewFor(id: number) { return { ack: this.find(id)?.inbox.ack ?? 0 }; }
}

export const peckingOrder: ServerGame = { info: G.INFO, start: ctx => new PeckingMatch(ctx) };
