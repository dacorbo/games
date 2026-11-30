import * as G from './rules.ts';
import * as M from '../../shared/music.ts';
import { TICK } from '../../shared/protocol.ts';
import type { Match, MatchContext, ServerGame } from '../../shared/server/match.ts';

type Player = G.PlayerView & { dying: number; queue: G.Input[]; ack: number; credit: number; held: boolean; holding: number };
type Bomb = G.BombView & { owner: number };
type Shot = G.ShotView & { owner: number; armed: boolean };
type Lob = G.LobView & { owner: number };

const lastSong = new WeakMap<object, number>(); // by room, so no song plays twice in a row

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
    active.forEach((p, i) => Object.assign(this.find(p.id)!, grid.center(spawns[i]), { life: 'alive', lives: this.settings.lives }));
    if (this.settings.gas) {
      const center = grid.gasCenter(map);
      this.gasDist = grid.gasDistances(map, center);
      this.gasMax = Math.max(...this.gasDist.filter(Number.isFinite));
      this.gas = G.gasAt(center, 0, this.settings.time, this.gasMax);
    }
    let seed = Math.floor(Math.random() * 2 ** 30);
    if (M.songOf(seed) === lastSong.get(ctx.music)) seed += 1 + Math.floor(Math.random() * (M.SONGS - 1));
    lastSong.set(ctx.music, M.songOf(seed));
    const c = ctx.music.cue('countdown', undefined, seed);
    ctx.music.cue('battle', c.start + 3, c.seed);
  }

  private find(id: number) { return this.players.find(p => p.id === id); }

  join(id: number, color: number) {
    this.mapDirty = true;
    const back = this.find(id);
    if (back) this.letGo(back, { ack: 0 });
    else this.players.push({ id, color, x: 0, y: 0, angle: -Math.PI / 2, go: 0, aim: -Math.PI / 2, reload: 0, life: 'spectator', cooldown: 0, gas: 0, charge: 0, lives: 0, kills: 0, shield: 0, dying: 0, queue: [], ack: 0, credit: 0, held: false, holding: 0 });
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
      p.shield = Math.max(0, p.shield - dt);
      if (p.life === 'dying' && (p.dying -= dt) <= 0) {
        if (p.lives) { this.respawn(p); continue; }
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
    this.moveShots(dt); // before the blasts, so a bomb that gets shot goes off this tick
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
        if (this.canHit(p, f.owner) && f.cells.some(c => this.grid.overlaps(p, c, 0.15))) this.kill(p, f.owner);
    }
    this.flames = this.flames.filter(f => f.ttl > 0);
    this.spreadGas(dt);

    const standing = this.standing();
    if (this.left < 30) this.intensify(2);
    else if (standing.length === 2 && this.size > 2) this.intensify(1);
    // A short settle lets simultaneous deaths count as a draw. Solo practice ends only on the last death.
    if (standing.length <= (this.size > 1 ? 1 : 0)) this.settle += dt;
    if (this.settle > 1 || this.left === 0) {
      this.phase = 'over'; this.left = 4;
      const w = this.settle > 1 ? standing[0] : this.leader(standing);
      if (w) this.winner = w.id;
      const c = this.ctx.music.cue(w ? 'champ' : 'draw');
      this.ctx.music.cue('lobby', c.start + 4);
    }
  }

  /** Everyone still in the match, including those about to come back. */
  private standing() { return this.players.filter(p => p.life === 'alive' || (p.life === 'dying' && p.lives > 0)); }
  /** Who wins when time runs out: most lives, then most kills. With one life each, surviving isn't enough. */
  private leader(standing: Player[]) {
    if (this.size === 1 || this.settings.lives === 1) return;
    const [a, b] = [...standing].sort((a, b) => b.lives - a.lives || b.kills - a.kills);
    return a && b && a.lives === b.lives && a.kills === b.kills ? undefined : a;
  }
  private canHit(p: Player, by: number) { return p.life === 'alive' && !p.shield && (this.settings.friendly > 0 || p.id !== by); }

  private respawn(p: Player) {
    const { grid, map, gas, settings } = this;
    const taken = new Set([...this.bombs, ...this.lobs].map(b => b.cell));
    const marked = new Set(this.bombs.flatMap(b => grid.blast(map, b.cell, b.range).cells));
    const others = this.players.filter(q => q.life === 'alive');
    const wishes: ((c: number) => boolean)[] = [ // most important first; one nothing meets is dropped
      c => !taken.has(c),
      c => !gas || this.gasDist[c] <= gas.radius,
      c => !gas || this.gasDist[c] <= gas.next,
      c => Math.max(...grid.flood(c, n => map[n] === G.FLOOR, settings.blast + 1).values()) > settings.blast, // room to run from a bomb
      c => !marked.has(c),
    ];
    let cells = [...map.keys()].filter(c => map[c] === G.FLOOR);
    for (const ok of wishes) { const met = cells.filter(ok); if (met.length) cells = met; }
    // Best of several random spots, like the starts, so it's away from everyone but hard to predict.
    let best = cells[0], bestD = -1;
    for (let k = 0; k < 20; k++) {
      const c = cells[Math.floor(Math.random() * cells.length)], at = grid.center(c);
      const d = Math.min(99, ...others.map(q => Math.hypot(q.x - at.x, q.y - at.y)));
      if (d > bestD) { best = c; bestD = d; }
    }
    Object.assign(p, grid.center(best), { life: 'alive', go: 0, shield: G.SHIELD, gas: 0, cooldown: 0, reload: 0, charge: 0, holding: 0, held: true });
  }

  private moveShots(dt: number) {
    this.shots = this.shots.filter(s => {
      const hits = this.grid.moveShot(s, dt, this.map);
      if (hits) this.events.push({ e: 'bounce', cell: this.grid.cellOf(s.x, s.y) });
      if (s.bounces < 0) return false;
      const owner = this.find(s.owner);
      if (!owner || Math.hypot(s.x - owner.x, s.y - owner.y) > G.SHOT_ARM) s.armed = true;
      const hit = this.players.find(p => this.canHit(p, s.owner) && (s.armed || p.id !== s.owner) && Math.hypot(p.x - s.x, p.y - s.y) < G.TANK_RADIUS + G.SHOT_RADIUS);
      if (hit) { this.kill(hit, s.owner, true); return false; }
      // Only a shot coming at a bomb sets it off, so a tank on top of one can shoot away from it.
      const bomb = this.bombs.find(b => {
        const c = this.grid.center(b.cell), dx = c.x - s.x, dy = c.y - s.y;
        return Math.hypot(dx, dy) < G.BOMB_RADIUS + G.SHOT_RADIUS && dx * s.vx + dy * s.vy > 0;
      });
      if (bomb) bomb.fuse = 0;
      return !bomb;
    });
  }

  private kill(p: Player, by: number, shot = false) {
    p.lives--;
    const killer = by === p.id ? undefined : this.find(by);
    if (killer) killer.kills++;
    p.life = 'dying'; p.dying = 1.5; p.holding = 0; p.charge = 0; p.go = 0;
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
        p.reload = G.SHOT_RELOAD; p.shield = 0;
        const id = this.nextId++;
        this.shots.push({ id, color: p.color, ...this.grid.fire(p, p.aim, this.map), owner: p.id, armed: false });
        this.events.push({ e: 'shot', cell: c, by: p.id, id });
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
          p.cooldown = this.settings.lobs * (this.standing().length <= 2 ? 2 : 1);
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
    const players: G.PlayerView[] = this.players.map(({ id, color, x, y, angle, go, life, cooldown, charge, gas, aim, reload, lives, kills, shield }) => ({ id, color, x, y, angle, go, life, cooldown, charge, gas, aim, reload, lives, kills, shield }));
    const view: G.View = {
      time: this.time, clock: this.ctx.music.now(), phase: this.phase, left: this.left, winner: this.winner, solo: this.size === 1,
      players, bombs: this.bombs.map(({ owner, ...b }) => b), lobs: this.lobs.map(({ owner, ...l }) => l), shots: this.shots.map(({ owner, armed, ...s }) => s), gas: this.gas, events: this.events,
      ...(this.mapDirty ? { map: { w: this.grid.W, h: this.grid.H, cells: this.map } } : {}),
    };
    this.events = []; this.mapDirty = false;
    return view;
  }
  watch() { this.mapDirty = true; }
  viewFor(id: number) { return { ack: this.find(id)?.ack ?? 0 }; }
}

export const boomParty: ServerGame = { info: G.INFO, start: ctx => new BoomMatch(ctx) };
