import * as C from './course.ts';
import * as E from './edit.ts';
import * as G from './rules.ts';
import * as P from './physics.ts';
import { courses } from './courses/index.ts';
import { read } from './input.ts';
import { TICK } from '../../shared/protocol.ts';
import type { GameMatch, ServerContext } from '../../kit/game.ts';
import { clamp, round, tidy } from '../../kit/math.ts';
import { Events } from '../../kit/match/events.ts';
import { endMusic, generated } from '../../kit/match/music.ts';
import { Phases } from '../../kit/match/phase.ts';
import { Seats } from '../../kit/match/seats.ts';
import { leaders, outcome, ranked } from '../../kit/match/standings.ts';
import { Inbox } from '../../kit/net/inbox.ts';
import { faster } from '../../kit/racing/race.ts';

type Player = G.PlayerView & { bird: P.Bird; inbox: Inbox<P.Control>; control: P.Control; finished: number | null; clucked: number };

export class PeckingMatch implements GameMatch<G.View, G.Own, G.Input> {
  players: Seats<Player>;
  settings: G.Settings;
  course: C.Course;
  route: C.Route;
  readonly index: number;
  phase = new Phases<G.Phase>('grid', G.FIRST_GRID);
  lap = 1; t = 0; time = 0;
  rush = false;
  editor = 0; used = 0;
  result: string | null = null;
  readonly solo: boolean;
  private before: C.Stroke[][] = []; // the hill before each of this edit's strokes, for undo
  private draft: G.Draft | null = null;
  private away = 0; private placed = -9; private ended = false;
  private changed = true;
  private events = new Events<G.GameEvent>();
  private ctx: ServerContext<G.Settings>;

  constructor(ctx: ServerContext<G.Settings>) {
    this.ctx = ctx;
    this.settings = ctx.settings;
    this.index = this.settings.course >= 0 ? this.settings.course : Math.floor(Math.random() * courses.length);
    this.course = C.build(courses[this.index]);
    this.route = C.route(this.course);
    this.solo = ctx.players().filter(p => p.connected).length === 1;
    this.players = new Seats(ctx, (id, color) => this.newPlayer(id, color));
    // Even those who aren't connected, so they come back to a seat of their own.
    for (const p of ctx.players()) this.join(p.id, p.color);
    this.lineUp();
    this.ctx.music.cue('stroll');
  }

  private get rules(): P.Rules { return { lap: this.lap, pass: !!this.settings.pass, bump: !!this.settings.bump, catchUp: !!this.settings.catchUp }; }
  private set hill(strokes: readonly C.Stroke[]) { this.course = C.build(this.course.def, strokes); this.route = C.route(this.course); this.changed = true; }

  private newPlayer(id: number, color: number): Player {
    // Newcomers start level with last place, so they are neither out of it nor handed the pencil.
    const { list } = this.players, score = list.length ? Math.min(...list.map(p => p.score)) : 0;
    const bird = P.newBird(id, 0, C.START);
    bird.life = 'out';
    return { id, color, score, gain: 0, place: 0, time: null, best: null, raced: false, bird, inbox: new Inbox(P.IDLE), control: P.IDLE, finished: null, clucked: -9 };
  }
  join(id: number, color: number) {
    this.changed = true;
    const back = this.players.find(id);
    if (back) { back.inbox.reset(); back.control = P.IDLE; back.bird.ghost = false; return; }
    this.players.add(id, color);
    if (this.phase.is('grid')) this.lineUp();
  }
  leave(id: number) {
    const p = this.players.find(id);
    if (!p) return;
    p.bird.ghost = true; p.control = P.IDLE; p.inbox.reset();
    if (id === this.editor) this.draft = null;
  }
  remove(id: number) {
    const p = this.players.find(id);
    if (p) this.players.drop(p);
    if (id === this.editor && this.phase.is('edit')) { this.editor = 0; this.finishEdit(); }
  }

  /** Everyone with a connection lines up, the bottom of the standings a little ahead. */
  private lineUp() {
    const on = this.standings().filter(p => this.players.connected(p.id)), n = on.length, m = this.course.middle(C.START);
    // Spread by join order, so nobody is stuck beside the same fence for being good.
    const seats = [...on].sort((a, b) => (a.id + this.lap * 3) % 8 - (b.id + this.lap * 3) % 8);
    for (const p of this.players.list) {
      p.gain = 0; p.finished = null;
      p.bird = P.newBird(p.id, m, C.START);
      if (!on.includes(p)) { p.bird.life = 'out'; continue; }
      p.bird.x = m + (seats.indexOf(p) - (n - 1) / 2) * 2;
      p.bird.y = p.bird.best = C.START + (n > 1 ? on.indexOf(p) / (n - 1) - 1 : 0) * 1.5;
    }
  }
  /** Best first. Ties go to whoever did better in the latest lap, where places are never shared. */
  standings(): Player[] {
    return ranked(this.players.list, p => p.score, p => -(p.place && p.raced ? p.place : 99), p => -p.id);
  }

  input(id: number, i: G.Input) {
    const p = this.players.find(id);
    if (!p) return;
    if (i.a === 'run') { const { a: _, seq, ...k } = i; p.inbox.push(seq, k); }
    else if (i.a === 'cluck') {
      if (this.time - p.clucked < 0.4) return;
      p.clucked = this.time;
      this.events.must({ e: 'cluck', id });
    } else if (this.phase.is('edit') && id === this.editor && !this.ended) this.edit(i);
  }
  private edit(i: Exclude<G.Input, { a: 'run' | 'cluck' }>) {
    if (i.a === 'draft') this.draft = { brush: i.brush, pts: i.pts, x: round(i.x), y: round(clamp(i.y, 0, this.course.length)) };
    else if (i.lap !== this.lap) return; // meant for an earlier edit
    else if (i.a === 'place') {
      if (this.used >= this.settings.strokes || this.time - this.placed < 0.15) return;
      this.placed = this.time;
      if (this.draft) this.draft.pts = [];
      const stroke = E.clean(this.course, i.brush, i.pts), next = stroke && E.tryEdit(this.course, stroke, this.editor, this.lap + 1);
      if (!next) { this.events.must({ e: 'refused' }); return; }
      this.draw(next, stroke.brush);
    } else if (i.a === 'undo') {
      const was = this.before.pop();
      if (!was) return;
      this.hill = was; this.used--;
      this.events.must({ e: 'undid' });
    } else if (this.used) this.finishEdit();
  }
  private draw(next: C.Stroke[], brush: E.Brush) {
    this.before.push(this.course.strokes.map(({ box: _, ...s }) => s));
    this.hill = next; this.used++;
    this.events.must({ e: 'drew', by: this.editor, brush });
  }

  tick() {
    const { phase, players } = this, up = phase.tick();
    this.time += TICK;
    for (const p of players.list) p.control = players.connected(p.id) ? p.inbox.next() : P.IDLE;
    if (phase.is('grid')) { if (up) this.go(); }
    else if (phase.is('race')) this.race();
    else if (phase.is('card')) { if (up) this.startEdit(); }
    else if (phase.is('edit')) this.editing(up);
    else if (up) this.result ??= this.outcome();
  }

  private go() {
    this.phase.enter('race', G.LAP_LIMIT); this.t = 0; this.rush = false;
    this.ctx.music.cue(this.lap === this.settings.laps ? 'hurry' : 'battle', undefined, generated());
  }
  private race() {
    this.t += TICK;
    const { players: { list }, players, phase } = this, controls = new Map(list.map(p => [p.id, p.control]));
    for (const h of P.step(this.course, list.map(p => p.bird), id => controls.get(id)!, this.t, TICK, this.rules)) {
      if (h.e === 'finish') players.find(h.id)!.finished = this.t;
      this.events.add({ ...h, x: round(h.x), y: round(h.y) });
    }
    for (const p of list) if (P.rescue(this.route, p.bird)) this.events.must({ e: 'rescue', id: p.id, x: round(p.bird.x), y: round(p.bird.y) });
    const still = list.filter(p => p.bird.life === 'run' && players.connected(p.id));
    if (!this.rush && still.length && list.some(p => p.finished !== null)) this.rush = phase.hurry(G.RUSH);
    if (!still.length || !phase.left) this.finishLap();
  }

  /** Who came where this lap: finishers by time, then everyone else by how far they got. */
  finishers() {
    return ranked(this.players.list.filter(p => p.bird.life !== 'out'), p => -(p.finished ?? 1e9), p => p.bird.best, p => -p.id);
  }
  private finishLap() {
    const order = this.finishers(), last = this.lap === this.settings.laps;
    for (const p of this.players.list) { p.raced = order.includes(p); p.place = 0; p.time = null; p.gain = 0; }
    order.forEach((p, i) => {
      p.place = i + 1; p.time = p.finished;
      p.gain = p.finished === null ? 0 : G.points(p.place, order.length, last);
      p.score += p.gain;
      p.best = faster(p.best, p.time);
    });
    if (last) { this.phase.enter('over', G.OVER); endMusic(this.ctx, this.solo || this.leaders().length === 1 ? 'champ' : 'draw'); }
    else {
      this.phase.enter('card', G.CARD);
      this.editor = this.lastPlace()?.id ?? 0;
      this.ctx.music.cue('stroll');
    }
  }
  /** The lowest in the standings who ran this lap and is here to draw. */
  lastPlace(): Player | undefined { return this.standings().findLast(p => p.raced && this.players.connected(p.id)); }

  private startEdit() {
    // They may have left while the results were up.
    if (!this.players.connected(this.editor)) this.editor = this.lastPlace()?.id ?? 0;
    this.phase.enter('edit', this.settings.time); this.used = 0; this.away = 0; this.ended = false;
    this.before = []; this.draft = null;
    if (!this.editor) this.finishEdit();
  }
  private editing(up: boolean) {
    if (this.ended) { if (up) this.nextLap(); return; }
    this.away = this.players.connected(this.editor) ? 0 : this.away + TICK;
    if (up || this.away >= G.GRACE) this.finishEdit();
    else if (this.used >= this.settings.strokes && this.time - this.placed > 4) this.finishEdit(); // time to undo
  }
  private finishEdit() {
    if (this.ended) return;
    this.ended = true; this.phase.left = G.SHOW; this.draft = null;
    if (this.used) return;
    const s = E.farmer(this.course);
    if (!s) return;
    this.editor = 0;
    this.draw(E.tryEdit(this.course, s, 0, this.lap + 1)!, s.brush);
    this.phase.left = G.SHOW + 1;
  }
  private nextLap() {
    this.lap++; this.phase.enter('grid', G.GRID); this.t = 0;
    this.lineUp();
  }

  private leaders() { return leaders(this.players.list, p => p.score); }
  private outcome() {
    const { players } = this, best = players.list[0]?.best;
    if (this.solo && players.list.length === 1) return best ? `Best lap ${best.toFixed(1)} sec` : 'No laps finished';
    return outcome(this.leaders().map(p => players.name(p.id)), { win: a => `${a} rules the roost!`, pair: (a, b) => `${a} and ${b} share the top perch!` });
  }

  view(): G.View {
    const { phase } = this, birds = this.players.list.map(p => tidy({ ...p.bird, ...p.control }));
    const view: G.View = {
      time: this.time, clock: this.ctx.music.now(), phase: phase.name, left: phase.left, t: this.t, lap: this.lap, laps: this.settings.laps, course: this.index,
      birds, rush: this.rush, editor: this.editor, used: this.used, draft: this.draft, events: this.events.take(),
      players: this.standings().map(({ id, color, score, gain, place, time, best, raced }) => ({ id, color, score, gain, place, time, best, raced })),
    };
    if (this.changed) view.strokes = this.course.strokes.map(({ box: _, ...s }) => ({ ...s, pts: s.pts.map(([x, y]): C.Pt => [round(x), round(y)]) }));
    this.changed = false;
    return view;
  }
  watch() { this.changed = true; }
  viewFor(id: number): G.Own { return { ack: this.players.find(id)?.inbox.ack ?? 0 }; }
}

export const peckingOrder = G.GAME.server({ input: read, start: ctx => new PeckingMatch(ctx) });
