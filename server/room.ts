import * as G from '../shared/game.ts';
import * as M from '../shared/music.ts';

export const clock = () => performance.now() / 1000;

type Input = { seq: number; dx: number; dy: number; a: boolean };
export type Player = G.PlayerView & {
  token: string; send: ((s: string) => void) | null; gone: number; dying: number;
  queue: Input[]; ack: number; credit: number; held: boolean; holding: number;
};
type Bomb = G.BombView & { owner: number };
type Lob = G.LobView & { owner: number };

export class Room {
  players: Player[] = [];
  settings = G.defaults();
  grid: G.Grid = G.makeGrid(0, 0);
  map: number[] = [];
  bombs: Bomb[] = [];
  lobs: Lob[] = [];
  flames: { cells: number[]; ttl: number; owner: number }[] = [];
  gas: G.Gas | null = null;
  phase: G.Phase = 'lobby';
  left = 0; settle = 0; time = 0; host = 0; winner = 0; empty = 0;
  size = 0; // players who started this game
  music: M.Cue[] = [];
  private gasDist: number[] = [];
  private gasMax = 0; // radius that covers the whole map
  private level = 0; // how intense the battle music is
  private musicDirty = true;
  private now: () => number;
  private nextId = 1;
  private ticks = 0;
  private mapDirty = true;
  private settingsDirty = true;
  private events: G.GameEvent[] = [];
  readonly code: string;
  constructor(code: string, now: () => number = clock) { this.code = code; this.now = now; this.cue('lobby'); }

  join(name: string, token: string, send: (s: string) => void): Player | string {
    const back = this.players.find(p => p.token === token);
    if (back) {
      Object.assign(back, { send, connected: true, gone: 0, queue: [], ack: 0, held: false, holding: 0, charge: 0, name });
      this.mapDirty = this.musicDirty = this.settingsDirty = true;
      return back;
    }
    if (this.players.length >= G.MAX_PLAYERS) return 'That game is full.';
    const used = this.players.map(p => p.color);
    const color = [0, 1, 2, 3, 4, 5, 6, 7].find(c => !used.includes(c))!;
    const p: Player = {
      id: this.nextId++, name, color, token, send, x: 0, y: 0, angle: 0, life: 'spectator', cooldown: 0, gas: 0,
      charge: 0, connected: true, gone: 0, dying: 0, queue: [], ack: 0, credit: 0, held: false, holding: 0,
    };
    this.players.push(p);
    if (!this.players.some(q => q.id === this.host)) this.host = p.id;
    this.mapDirty = this.musicDirty = this.settingsDirty = true;
    this.events.push({ e: 'join' });
    return p;
  }

  leave(p: Player, forGood = false) {
    Object.assign(p, { send: null, connected: false, gone: forGood ? Infinity : 0, queue: [], holding: 0, charge: 0, held: false });
  }

  start(p: Player) {
    if (p.id !== this.host || (this.phase !== 'lobby' && this.phase !== 'ended')) return;
    this.newGame();
  }

  /** Only in the lobby, so the rules never change mid-game. */
  configure(p: Player, change: Partial<G.Settings>) {
    if (p.id !== this.host || this.phase !== 'lobby') return;
    Object.assign(this.settings, change);
    this.settingsDirty = true;
  }

  /** After a game, or partway through to quit it early for everyone. */
  toLobby(p: Player) {
    if (p.id !== this.host || this.phase === 'lobby') return;
    for (const q of this.players) Object.assign(q, { life: 'spectator', queue: [], holding: 0, charge: 0, held: false });
    this.bombs = []; this.lobs = []; this.flames = [];
    if (this.phase !== 'ended') this.cue('lobby'); // once ended, lobby music is already on
    this.phase = 'lobby'; this.winner = 0; this.gas = null;
  }

  input(p: Player, i: Input) {
    const last = p.queue.at(-1)?.seq ?? p.ack;
    if (this.phase !== 'play' || i.seq <= last) return;
    p.queue.push(i);
    if (p.queue.length > 12) p.queue.shift();
  }

  private newGame() {
    const active = this.players.filter(p => p.connected);
    if (!active.length) { this.phase = 'lobby'; this.cue('lobby'); return; }
    const { grid, map, spawns } = G.generate(active.length, this.settings);
    this.grid = grid; this.map = map; this.mapDirty = true;
    this.bombs = []; this.lobs = []; this.flames = [];
    for (const p of this.players) { p.life = 'spectator'; }
    active.forEach((p, i) => Object.assign(p, this.grid.center(spawns[i]), {
      life: 'alive', angle: -Math.PI / 2, cooldown: 0, gas: 0, charge: 0, holding: 0, held: false, queue: [], credit: 0,
    }));
    this.size = active.length;
    this.gas = null;
    if (this.settings.gas) {
      const center = grid.gasCenter(map);
      this.gasDist = grid.gasDistances(map, center);
      this.gasMax = Math.max(...this.gasDist.filter(Number.isFinite));
      this.gas = G.gasAt(center, 0, this.settings.time, this.gasMax);
    }
    this.phase = 'countdown'; this.left = 3; this.settle = 0; this.winner = 0;
    this.level = 0;
    const c = this.cue('countdown');
    this.cue('battle', c.start + 3, c.seed);
  }

  /** Announces a song slightly early so every client can start it together. */
  private cue(mode: M.Mode, start = this.now() + M.LEAD, seed = Math.floor(Math.random() * 2 ** 31), from = 0): M.Cue {
    const c = { mode, seed, start, from }, kept = this.music.filter(q => q.start < start), playing = M.cueAt(kept, this.now());
    this.music = [...kept.filter(q => q === playing || q.start > this.now()), c];
    this.musicDirty = true;
    return c;
  }
  /** Raises the stakes on the next bar line without restarting the song. */
  private intensify(level: number) {
    const c = M.cueAt(this.music, this.now());
    if (level <= this.level || !c || !['battle', 'duel'].includes(c.mode)) return;
    this.level = level;
    const { start, from } = M.nextBar(c, this.now());
    this.cue(level === 2 ? 'hurry' : 'duel', start, c.seed, from);
  }

  tick() {
    const dt = G.TICK;
    this.time += dt;
    this.empty = this.players.some(p => p.connected) ? 0 : this.empty + dt;
    for (const p of this.players) if (!p.connected) p.gone += dt;
    this.players = this.players.filter(p => p.gone < 15);
    // The admin keeps the role through a refresh; it passes on only once they are gone for good.
    if (this.players.length && !this.players.some(p => p.id === this.host))
      this.host = (this.players.find(p => p.connected) ?? this.players[0]).id;

    if (this.phase !== 'lobby') this.left = Math.max(0, this.left - dt);
    if (this.phase === 'countdown' && this.left === 0) { this.phase = 'play'; this.left = this.settings.time; }
    else if (this.phase === 'play') this.play(dt);
    else if (this.phase === 'over' && this.left === 0) this.phase = 'ended';
    if (++this.ticks % 2 === 0) this.broadcast();
  }

  private play(dt: number) {
    for (const p of this.players) {
      p.cooldown = Math.max(0, p.cooldown - dt);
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
      for (const o of this.bombs) if (hit.cells.includes(o.cell)) o.fuse = Math.min(o.fuse, 0.15);
    }
    for (const c of broken) { this.map[c] = G.FLOOR; this.mapDirty = true; }
    for (const f of this.flames) {
      f.ttl -= dt;
      for (const p of this.players)
        if (p.life === 'alive' && f.cells.some(c => this.grid.overlaps(p, c, 0.15))) this.kill(p, f.owner);
    }
    this.flames = this.flames.filter(f => f.ttl > 0);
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
      const c = this.cue(w ? 'champ' : 'draw');
      this.cue('lobby', c.start + 4);
    }
  }

  private kill(p: Player, by: number) {
    p.life = 'dying'; p.dying = 1.5; p.holding = 0; p.charge = 0;
    this.events.push({ e: 'dead', id: p.id, by });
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
    if (this.settle) return; // the game is decided, so the gas can't turn a win into a draw
    for (const p of this.players) {
      if (p.life !== 'alive') continue;
      if (this.gasDist[this.grid.cellOf(p.x, p.y)] <= gas.radius) p.gas = Math.max(0, p.gas - dt / 2);
      else if ((p.gas += dt) >= G.GAS_LIMIT) this.kill(p, 0);
    }
  }

  private apply(p: Player, i: Input) {
    p.ack = i.seq;
    const pressed = i.a && !p.held;
    if (p.life === 'alive') {
      this.grid.moveTank(p, i.dx, i.dy, p.id, this.map, this.bombs, this.settings.speed);
      const c = this.grid.cellOf(p.x, p.y);
      if (pressed && !this.bombs.some(b => b.cell === c) &&
        this.bombs.filter(b => b.owner === p.id && !b.ghost).length < this.settings.bombs) this.place(c, p.id, p.color, false);
    } else if (p.life === 'ghost') {
      this.grid.moveGhost(p, i.dx, i.dy);
      const ready = p.cooldown === 0 && !this.settle;
      if (pressed && ready) p.holding = G.TICK;
      else if (i.a && p.holding) p.holding = Math.min(G.LOB_CHARGE, p.holding + G.TICK);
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

  private broadcast() {
    const players: G.PlayerView[] = this.players.map(({ id, name, color, x, y, angle, life, cooldown, charge, connected, gas }) =>
      ({ id, name, color, x, y, angle, life, cooldown, charge, connected, gas }));
    const snap = {
      t: 'snap' as const, time: this.time, clock: this.now(), phase: this.phase, left: this.left, host: this.host, winner: this.winner,
      solo: this.size === 1, players, bombs: this.bombs.map(({ owner, ...b }) => b), lobs: this.lobs.map(({ owner, ...l }) => l),
      flames: this.flames.flatMap(f => f.cells), gas: this.gas, events: this.events, ...(this.mapDirty ? { map: { w: this.grid.W, h: this.grid.H, cells: this.map } } : {}), ...(this.settingsDirty ? { settings: this.settings } : {}), ...(this.musicDirty ? { music: this.music } : {}),
    };
    for (const p of this.players) p.send?.(JSON.stringify({ ...snap, ack: p.ack } satisfies G.Snapshot));
    this.events = []; this.mapDirty = this.musicDirty = this.settingsDirty = false;
  }
}
