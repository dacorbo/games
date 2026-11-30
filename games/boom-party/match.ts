import * as G from './rules.ts';
import * as M from '../../shared/music.ts';
import { TICK } from '../../shared/protocol.ts';
import type { Match, MatchContext, ServerGame } from '../../shared/server/match.ts';

type Player = G.PlayerView & { dying: number; queue: G.Input[]; ack: number; credit: number; held: boolean; holding: number };
type Bomb = G.BombView & { owner: number };
type Shot = G.ShotView & { owner: number; armed: boolean };
type Lob = G.LobView & { owner: number };

export class BoomMatch implements Match {
  players: Player[] = [];
  settings: G.Settings;
  grid: G.Grid;
  map: number[];
  bombs: Bomb[] = [];
  lobs: Lob[] = [];
  shots: Shot[] = [];
  flames: { cells: number[]; ttl: number; owner: number }[] = [];
  gas: G.Gas | null = null;
  phase: G.Phase = 'countdown';
  left = 3; settle = 0; time = 0; winner = 0;
  result: string | null = null;
  readonly size: number; // players who started this match
  private gasDist: number[] = [];
  private gasMax = 0; // radius that covers the whole map
  private level = 0; // how intense the battle music is
  private nextId = 1;
  private mapDirty = true;
  private events: G.GameEvent[] = [];
  private ctx: MatchContext;

  constructor(ctx: MatchContext) {
    this.ctx = ctx;
    this.settings = G.inEffect(ctx.settings as G.Settings);
    const roster = ctx.players(), active = roster.filter(p => p.connected);
    const { grid, map, spawns } = G.generate(active.length, this.settings);
    this.grid = grid; this.map = map; this.size = active.length;
    for (const p of roster) this.join(p.id, p.color);
    active.forEach((p, i) => Object.assign(this.find(p.id)!, grid.center(spawns[i]), { life: 'alive' }));
    if (this.settings.gas) {
      const center = grid.gasCenter(map);
      this.gasDist = grid.gasDistances(map, center);
      this.gasMax = Math.max(...this.gasDist.filter(Number.isFinite));
      this.gas = G.gasAt(center, 0, this.settings.time, this.gasMax);
    }
    const c = ctx.music.cue('countdown');
    ctx.music.cue('battle', c.start + 3, c.seed);
  }

  private find(id: number) { return this.players.find(p => p.id === id); }

  join(id: number, color: number) {
    this.mapDirty = true;
    const back = this.find(id);
    if (back) this.letGo(back, { ack: 0 });
    else this.players.push({ id, color, x: 0, y: 0, angle: -Math.PI / 2, aim: -Math.PI / 2, reload: 0, life: 'spectator', cooldown: 0, gas: 0, charge: 0, dying: 0, queue: [], ack: 0, credit: 0, held: false, holding: 0 });
  }
  leave(id: number) { const p = this.find(id); if (p) this.letGo(p); }
  remove(id: number) { this.players = this.players.filter(p => p.id !== id); }
  private letGo(p: Player, more: Partial<Player> = {}) { Object.assign(p, { queue: [], held: false, holding: 0, charge: 0 }, more); }

  input(id: number, data: unknown) {
    const p = this.find(id), i = data as Partial<G.Input> | null;
    if (!p || this.phase !== 'play' || !i || !Number.isSafeInteger(i.seq) || i.seq! <= (p.queue.at(-1)?.seq ?? p.ack)) return;
    const axis = (v: unknown) => (v === 1 || v === -1 ? v : 0);
    p.queue.push({ seq: i.seq!, dx: axis(i.dx), dy: axis(i.dy), a: i.a === true, f: i.f === true, aim: Number.isFinite(i.aim) ? i.aim! : null });
    if (p.queue.length > 12) p.queue.shift();
  }

  tick() {
    this.time += TICK;
    this.left = Math.max(0, this.left - TICK);
    if (this.phase === 'countdown' && this.left === 0) { this.phase = 'play'; this.left = this.settings.time; }
    else if (this.phase === 'play') this.play(TICK);
    else if (this.phase === 'over' && this.left === 0) this.result = this.outcome();
  }
  private outcome() {
    const w = this.ctx.players().find(p => p.id === this.winner);
    return w ? `${w.name} wins!` : this.size === 1 ? 'Practice over' : 'Draw!';
  }

  /** Raises the stakes on the next bar line without restarting the song. */
  private intensify(level: number) {
    const c = this.ctx.music.playing();
    if (level <= this.level || !c || !['battle', 'duel'].includes(c.mode)) return;
    this.level = level;
    const { start, from } = M.nextBar(c, this.ctx.music.now());
    this.ctx.music.cue(level === 2 ? 'hurry' : 'duel', start, c.seed, from);
  }

  private play(dt: number) {
    for (const p of this.players) {
      p.cooldown = Math.max(0, p.cooldown - dt);
      p.reload = Math.max(0, p.reload - dt);
      if (p.life === 'dying' && (p.dying -= dt) <= 0) {
        if (!this.settings.lobs) { p.life = 'spectator'; continue; }
        p.life = 'ghost'; p.cooldown = 1; p.held = true; p.holding = 0;
        this.grid.toRim(p);
      }
      // Earned credit absorbs network jitter without letting anyone move faster than real time.
      p.credit = Math.min(12, p.credit + 1);
      for (let n = 0; n < 2 && p.queue.length && p.credit >= 1; n++) {
        if (n && p.queue.length < 2) break;
        p.credit--;
        this.apply(p, p.queue.shift()!);
      }
    }
    for (const l of this.lobs) if ((l.left -= dt) <= 0) this.place(l.cell, l.owner, l.color, true);
    this.lobs = this.lobs.filter(l => l.left > 0);
    for (const b of this.bombs) {
      b.fuse -= dt;
      b.pass = b.pass.filter(id => { const p = this.players.find(q => q.id === id); return p?.life === 'alive' && this.grid.overlaps(p, b.cell); });
    }
    // All bombs due this tick see the same map, so order never changes the result.
    const due = this.bombs.filter(b => b.fuse <= 0);
    this.bombs = this.bombs.filter(b => b.fuse > 0);
    const broken = new Set<number>();
    for (const b of due) {
      const hit = this.grid.blast(this.map, b.cell, b.range);
      const boxes = b.ghost ? [] : hit.boxes;
      boxes.forEach(c => broken.add(c));
      this.flames.push({ cells: hit.cells, ttl: 0.35, owner: b.owner });
      this.events.push({ e: 'boom', cells: hit.cells, boxes });
      // Any bomb the blast reaches joins this loop, so a whole chain goes off at once.
      due.push(...this.bombs.filter(o => hit.cells.includes(o.cell)));
      this.bombs = this.bombs.filter(o => !hit.cells.includes(o.cell));
    }
    for (const c of broken) { this.map[c] = G.FLOOR; this.mapDirty = true; }
    for (const f of this.flames) {
      f.ttl -= dt;
      for (const p of this.players)
        if (p.life === 'alive' && f.cells.some(c => this.grid.overlaps(p, c, 0.15))) this.kill(p, f.owner);
    }
    this.flames = this.flames.filter(f => f.ttl > 0);
    this.moveShots(dt);
    this.spreadGas(dt);

    const alive = this.players.filter(p => p.life === 'alive');
    if (this.left < 30) this.intensify(2);
    else if (alive.length === 2 && this.size > 2) this.intensify(1);
    // A short settle lets simultaneous deaths count as a draw. Solo practice ends only on death.
    if (alive.length <= (this.size > 1 ? 1 : 0)) this.settle += dt;
    if (this.settle > 1 || this.left === 0) {
      this.phase = 'over'; this.left = 4;
      const w = this.settle > 1 && alive.length === 1 ? alive[0] : undefined;
      if (w) this.winner = w.id;
      const c = this.ctx.music.cue(w ? 'champ' : 'draw');
      this.ctx.music.cue('lobby', c.start + 4);
    }
  }

  private moveShots(dt: number) {
    this.shots = this.shots.filter(s => {
      const hits = this.grid.moveShot(s, dt, this.map);
      if (hits) this.events.push({ e: 'bounce', cell: this.grid.cellOf(s.x, s.y) });
      if (s.bounces < 0) return false;
      const owner = this.find(s.owner);
      if (!owner || Math.hypot(s.x - owner.x, s.y - owner.y) > G.SHOT_ARM) s.armed = true;
      const reach = G.HALF + G.SHOT_RADIUS;
      const hit = this.players.find(p => p.life === 'alive' && (s.armed || p.id !== s.owner) && Math.abs(p.x - s.x) < reach && Math.abs(p.y - s.y) < reach);
      if (hit) this.kill(hit, s.owner, true);
      return !hit;
    });
  }

  private kill(p: Player, by: number, shot = false) {
    p.life = 'dying'; p.dying = 1.5; p.holding = 0; p.charge = 0;
    this.events.push({ e: 'dead', id: p.id, by, shot });
  }

  private spreadGas(dt: number) {
    if (!this.gas) return;
    const was = this.gas;
    const gas = this.gas = G.gasAt(was.center, this.settings.time - this.left, this.settings.time, this.gasMax);
    if (was.wait > 0 && gas.wait === 0) this.events.push({ e: 'gas' });
    if (gas.radius < this.gasMax) {
      const cells = [...this.map.keys()].filter(c => this.map[c] === G.BOX && this.gasDist[c] > gas.radius - G.GAS_CRUMBLE);
      for (const c of cells) this.map[c] = G.FLOOR;
      if (cells.length) { this.mapDirty = true; this.events.push({ e: 'crumble', cells }); }
    }
    if (this.settle) return; // the match is decided, so the gas can't turn a win into a draw
    for (const p of this.players) {
      if (p.life !== 'alive') continue;
      if (this.gasDist[this.grid.cellOf(p.x, p.y)] <= gas.radius) p.gas = Math.max(0, p.gas - dt / 2);
      else if ((p.gas += dt) >= G.GAS_LIMIT) this.kill(p, 0);
    }
  }

  private apply(p: Player, i: G.Input) {
    p.ack = i.seq;
    const pressed = i.a && !p.held;
    if (p.life === 'alive') {
      this.grid.moveTank(p, i.dx, i.dy, p.id, this.map, this.bombs, this.settings.speed);
      const c = this.grid.cellOf(p.x, p.y);
      if (pressed && !this.bombs.some(b => b.cell === c) &&
        this.bombs.filter(b => b.owner === p.id && !b.ghost).length < this.settings.bombs) this.place(c, p.id, p.color, false);
      p.aim = i.aim ?? p.angle;
      if (this.settings.turrets && i.f && p.reload === 0 && !this.settle) {
        p.reload = G.SHOT_RELOAD;
        // It starts under the turret, so a barrel poking into a wall can't shoot through it.
        this.shots.push({ id: this.nextId++, color: p.color, x: p.x, y: p.y, vx: Math.cos(p.aim) * G.SHOT_SPEED, vy: Math.sin(p.aim) * G.SHOT_SPEED, bounces: G.SHOT_BOUNCES, owner: p.id, armed: false });
        this.events.push({ e: 'shot', cell: c });
      }
    } else if (p.life === 'ghost') {
      this.grid.moveGhost(p, i.dx, i.dy);
      const ready = p.cooldown === 0 && !this.settle;
      if (pressed && ready) p.holding = TICK;
      else if (i.a && p.holding) p.holding = Math.min(G.LOB_CHARGE, p.holding + TICK);
      else if (!i.a && p.holding) {
        const cell = this.grid.lobTarget(p, p.holding, this.map);
        if (cell >= 0 && ready) {
          this.lobs.push({ id: this.nextId++, color: p.color, from: { x: p.x, y: p.y }, cell, left: G.LOB_FLIGHT, owner: p.id });
          this.events.push({ e: 'lob', cell });
          // Ghosts slow down once it's a duel so they don't decide it.
          p.cooldown = this.settings.lobs * (this.players.filter(q => q.life === 'alive').length <= 2 ? 2 : 1);
        }
        p.holding = 0;
      }
      p.charge = p.holding;
    }
    p.held = i.a;
  }

  private place(cell: number, owner: number, color: number, ghost: boolean) {
    this.bombs.push({
      id: this.nextId++, color, cell, owner, ghost, fuse: ghost ? G.LOB_FUSE : this.settings.fuse, range: ghost ? G.LOB_BLAST : this.settings.blast,
      pass: this.players.filter(p => p.life === 'alive' && this.grid.overlaps(p, cell)).map(p => p.id),
    });
    this.events.push({ e: 'drop', cell });
  }

  view(): G.View {
    const players: G.PlayerView[] = this.players.map(({ id, color, x, y, angle, life, cooldown, charge, gas, aim, reload }) => ({ id, color, x, y, angle, life, cooldown, charge, gas, aim, reload }));
    const view: G.View = {
      time: this.time, clock: this.ctx.music.now(), phase: this.phase, left: this.left, winner: this.winner, solo: this.size === 1,
      players, bombs: this.bombs.map(({ owner, ...b }) => b), lobs: this.lobs.map(({ owner, ...l }) => l), shots: this.shots.map(({ owner, armed, ...s }) => s), gas: this.gas, events: this.events,
      ...(this.mapDirty ? { map: { w: this.grid.W, h: this.grid.H, cells: this.map } } : {}),
    };
    this.events = []; this.mapDirty = false;
    return view;
  }
  viewFor(id: number) { return { ack: this.find(id)?.ack ?? 0 }; }
}

export const boomParty: ServerGame = { info: G.INFO, start: ctx => new BoomMatch(ctx) };
