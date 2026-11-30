import { TICK, defaultsOf, type GameInfo, type Setting } from '../../shared/protocol.ts';
import { defineGame } from '../../kit/game.ts';
import { clamp } from '../../kit/math.ts';
import type { Input } from './input.ts';

// Rules used by both sides: the server runs them, the client predicts with them.
export const FLOOR = 0, BOX = 1, FIXED = 2;
export const GHOST_SPEED = 6, HALF = 0.36;
export const SPEED_UP = 0.15, SLOW_DOWN = 0.08; // seconds a tank takes to reach full speed, and to roll to a stop
export const LOB_FLIGHT = 0.9, LOB_FUSE = 1.2, LOB_BLAST = 1, LOB_CHARGE = 1;
export const DIG = 2; // how far from a bomb bricks break; the blast itself can reach further
// Turret shots bounce off everything solid, break nothing, and set off bombs. They go twice as fast as a Turbo tank.
export const SHOT_SPEED = 15, SHOT_RADIUS = 0.09, SHOT_BOUNCES = 4, SHOT_RELOAD = 1.5;
export const BARREL = 0.45; // shots start this far out, at the end of the gun
export const TANK_RADIUS = 0.4; // tanks are drawn round, so shots hit a circle; walls still see a square of HALF
export const BOMB_RADIUS = 0.3; // how close to the middle of a bomb a shot has to come
export const SHOT_ARM = 1; // a shot can hit its own tank only once it has been this far away
export const SHIELD = 2; // seconds a tank that just came back can't be bombed or shot, unless it shoots first
export const RIM = 1; // how far outside the map ghosts ride
export const MAX_PLAYERS = 8;

// Poison gas closes in on a random spot in stages, resting between them. Times are shares of the time limit,
// and sizes are shares of the starting safe area. The last stage covers everything.
export const GAS_STAGES: [start: number, end: number, size: number][] =
  [[0.15, 0.3, 0.7], [0.4, 0.52, 0.45], [0.62, 0.72, 0.22], [0.74, 0.8, 0.1], [0.84, 0.88, 0]];
export const GAS_LIMIT = 4; // seconds a tank survives in the gas; it recovers at half speed outside
export const GAS_CRUMBLE = 2; // bricks fall this far ahead of the gas, so nobody is walled in with it
/** Cells further than `radius` steps from `center` are gassed. `next` is where it stops; `wait` is 0 while it moves. */
export type Gas = { center: number; radius: number; next: number; wait: number };
export function gasAt(center: number, elapsed: number, time: number, max: number): Gas {
  let radius = max;
  for (const [start, end, size] of GAS_STAGES) {
    const next = size ? Math.round(max * size) : -1;
    const u = (elapsed - start * time) / ((end - start) * time);
    if (u < 1) return { center, radius: u > 0 ? radius + (next - radius) * u : radius, next, wait: Math.max(0, start * time - elapsed) };
    radius = next;
  }
  return { center, radius, next: radius, wait: 0 };
}

// What the host can change before a match. Only the listed values are ever accepted.
export const SIZES = [[19, 15], [25, 19], [31, 23], [37, 29]];
export const SETTINGS = {
  robots: { label: 'Robots', value: -1, options: [[-1, '3, only when alone'], [0, 'None'], [1, '1'], [2, '2'], [3, '3'], [5, '5'], [7, '7']] },
  skill: { label: 'Robots are', value: 1, options: [[0, 'Easy'], [1, 'Normal'], [2, 'Hard']] },
  lives: { label: 'Lives', value: 1, options: [[1, '1'], [2, '2'], [3, '3'], [5, '5'], [10, '10']] },
  friendly: { label: 'Friendly fire', value: 1, options: [[0, 'Off'], [1, 'On']] }, // whether your own bombs and shots can kill you
  size: { label: 'Map size', value: 0, options: [[0, 'Small'], [1, 'Medium'], [2, 'Large'], [3, 'Huge']] },
  boxes: { label: 'Brick walls', value: 0.42, options: [[0, 'None'], [0.3, 'Few'], [0.42, 'Normal'], [0.55, 'Lots']] }, // share of the map
  steel: { label: 'Steel blocks', value: 0.16, options: [[0, 'None'], [0.095, 'Normal'], [0.16, 'Lots']] }, // share of the map
  time: { label: 'Time limit', value: 180, options: [[60, '1 min'], [120, '2 min'], [180, '3 min'], [300, '5 min']] },
  gas: { label: 'Poison gas', value: 1, options: [[0, 'Off'], [1, 'On']] },
  speed: { label: 'Tank speed', value: 7.5, options: [[3.7, 'Slow'], [4.8, 'Normal'], [6, 'Fast'], [7.5, 'Turbo']] },
  bombs: { label: 'Bombs each', value: 5, options: [[0, 'Off, shooting only'], [1, '1'], [2, '2'], [3, '3'], [5, '5'], [10, '10']] },
  blast: { label: 'Blast reach', value: 2, options: [[1, '1 square'], [2, '2 squares'], [3, '3 squares'], [4, '4 squares']] },
  turrets: { label: 'Turrets', value: 1, options: [[0, 'Off'], [1, 'On']] },
  fuse: { label: 'Bomb fuse', value: 2.6, options: [[2, 'Short'], [2.6, 'Normal'], [3.5, 'Long']] },
  lobs: { label: 'Ghost bombs', value: 6, options: [[0, 'No ghosts'], [10, 'Rare'], [6, 'Normal'], [3, 'Frequent']] }, // seconds between lobs
} satisfies Record<string, Setting>;
export type Settings = Record<keyof typeof SETTINGS, number>;
export const defaults = () => defaultsOf(SETTINGS) as Settings;
/** The settings a match really uses. Without bombs, nothing can break bricks and guns are the only weapon. */
export const inEffect = (s: Settings): Settings => s.bombs ? s : { ...s, boxes: 0, lobs: 0, turrets: 1 };
export const INFO: GameInfo = {
  id: 'boom-party', name: 'Boom Party', players: [1, MAX_PLAYERS], settings: SETTINGS,
  tagline: 'Blow your way out of your box.',
  about: 'Bomb through the bricks, trap the other tanks, and stay ahead of the gas. Last tank standing wins. Alone, you play against robots.',
};

/** How many robots play when a match starts with this many people. */
export const robotsFor = (s: Settings, people: number) => Math.min(Math.max(0, MAX_PLAYERS - people), s.robots < 0 ? (people === 1 ? 3 : 0) : s.robots);
/** Robots' names, by their ids. */
export const ROBOTS = ['Sprocket', 'Fizzle', 'Cinder', 'Rivet', 'Tinder', 'Gasket', 'Sparky', 'Clunk'];

export type Vec = { x: number; y: number };
export type Phase = 'countdown' | 'play' | 'over';
export type Life = 'alive' | 'dying' | 'ghost' | 'spectator';
export type PlayerView = Vec & {
  id: number; color: number; angle: number; go: number; life: Life;
  cooldown: number; charge: number; gas: number; // seconds of gas breathed
  lives: number; kills: number; shield: number; // lives left, counting this one; seconds of shield left
  aim: number; reload: number; // where the turret points, and seconds until it can fire
};
export type BombView = { id: number; color: number; cell: number; fuse: number; range: number; ghost: boolean; pass: number[] };
export type Flight = Vec & { vx: number; vy: number; bounces: number };
export type ShotView = Flight & { id: number; color: number };
export type LobView = { id: number; color: number; from: Vec; cell: number; left: number };
export type GameEvent =
  | { e: 'boom'; cells: number[]; boxes: number[] }
  | { e: 'dead'; id: number; by: number; shot: boolean } // by 0 is the gas
  | { e: 'shot'; cell: number; by: number; id: number } // id is the new shot's
  | { e: 'bounce'; cell: number }
  | { e: 'drop'; cell: number }
  | { e: 'lob'; cell: number }
  | { e: 'crumble'; cells: number[] }
  | { e: 'gas' }; // it starts moving
/** What everyone sees. */
export type View = {
  time: number; clock: number; phase: Phase; left: number; winner: number; solo: boolean;
  players: PlayerView[]; bombs: BombView[]; lobs: LobView[]; shots: ShotView[]; gas: Gas | null; events: GameEvent[];
  map?: { w: number; h: number; cells: number[] };
};
/** `ack`: the last of their inputs that was used. */
export type Own = { ack: number };
/** What is held. No aim points the turret straight ahead. */
export type Control = Omit<Input, 'seq'>;
export type { Input };
export const GAME = defineGame<Settings, View, Own, Input>(INFO);

export type Body = Vec & { angle: number; go: number }; // go is the share of full speed it has built up

/** Everything that depends on the size of the map. Matches on one server can differ, so each has its own. */
export type Grid = ReturnType<typeof makeGrid>;
export function makeGrid(W: number, H: number) {
  const cellOf = (x: number, y: number) => Math.floor(y) * W + Math.floor(x);
  const center = (c: number): Vec => ({ x: (c % W) + 0.5, y: Math.floor(c / W) + 0.5 });
  function neighbors(c: number): number[] {
    const x = c % W, y = Math.floor(c / W), out: number[] = [];
    if (x > 0) out.push(c - 1);
    if (x < W - 1) out.push(c + 1);
    if (y > 0) out.push(c - W);
    if (y < H - 1) out.push(c + W);
    return out;
  }

  /** Distances from a cell, stepping only through cells `open` allows. */
  function flood(start: number, open: (c: number) => boolean, limit = Infinity): Map<number, number> {
    const dist = new Map([[start, 0]]);
    for (const c of dist.keys()) {
      const d = dist.get(c)!;
      if (d >= limit) continue;
      for (const n of neighbors(c)) if (!dist.has(n) && open(n)) dist.set(n, d + 1);
    }
    return dist;
  }

  /** Blasts pour through open floor for `range` steps and break the boxes they touch. */
  function blast(map: number[], cell: number, range: number) {
    const reach = flood(cell, c => map[c] === FLOOR, range);
    const boxes = new Set<number>();
    for (const [c, d] of reach) if (d < DIG) for (const n of neighbors(c)) if (map[n] === BOX) boxes.add(n);
    return { cells: [...reach.keys()], boxes: [...boxes] };
  }

  /** Driving distance to the gas's target, so the safe area never gets split up by steel. */
  function gasDistances(map: number[], center: number): number[] {
    const dist = flood(center, c => map[c] !== FIXED);
    // Steel can't be driven through, so it goes under with whatever is beside it.
    const all = [...dist.keys()];
    for (const c of all) for (const n of neighbors(c)) if (!dist.has(n)) { dist.set(n, dist.get(c)!); all.push(n); }
    return map.map((_, c) => dist.get(c) ?? Infinity);
  }
  /** A random spot near the middle that a tank can reach. */
  function gasCenter(map: number[], rnd: () => number = Math.random): number {
    const open = [...map.keys()].filter(c => map[c] !== FIXED);
    const middle = open.filter(c => { const p = center(c); return Math.abs(p.x / W - 0.5) < 0.25 && Math.abs(p.y / H - 0.5) < 0.25; });
    const from = middle.length ? middle : open;
    return from[Math.floor(rnd() * from.length)];
  }

  const overlaps = (p: Vec, c: number, half = HALF) => {
    const q = center(c);
    return Math.abs(p.x - q.x) < 0.5 + half - 1e-6 && Math.abs(p.y - q.y) < 0.5 + half - 1e-6;
  };

  function moveTank(b: Body, dx: number, dy: number, id: number, map: number[], bombs: BombView[], speed: number) {
    if (dx || dy) {
      // Turning keeps its speed, but going back the way it came starts from a standstill.
      const angle = Math.atan2(dy, dx);
      if (Math.cos(angle - b.angle) < -0.5) b.go = 0;
      b.go = Math.min(1, b.go + TICK / SPEED_UP); b.angle = angle;
    } else {
      // With nothing held it rolls on the way it faces for a moment.
      if (!(b.go = Math.max(0, b.go - TICK / SLOW_DOWN))) return;
      dx = Math.round(Math.cos(b.angle)); dy = Math.round(Math.sin(b.angle));
    }
    speed *= b.go;
    const solid = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= W || y >= H) return true;
      const c = cellOf(x, y);
      return map[c] !== FLOOR || bombs.some(m => m.cell === c && !m.pass.includes(id));
    };
    const blocked = (x: number, y: number) =>
      solid(x - HALF, y - HALF) || solid(x + HALF, y - HALF) || solid(x - HALF, y + HALF) || solid(x + HALF, y + HALF);
    let step = (speed * TICK) / Math.hypot(dx, dy);
    // Sliding along a wall goes at full speed, not the share of it a free diagonal gets.
    if (dx && dy && blocked(b.x + dx * step, b.y) !== blocked(b.x, b.y + dy * step)) step = speed * TICK;
    const slide = (from: number) => {
      const gap = Math.floor(from) + 0.5 - from;
      return from + Math.sign(gap) * Math.min(Math.abs(gap), step);
    };
    // Otherwise a blocked move goes as far as it can, so tanks stop flush against what is in the way.
    const upTo = (from: number, to: number) => {
      const edge = to > from ? Math.floor(to + HALF) - HALF - 1e-9 : Math.floor(to - HALF) + 1 + HALF + 1e-9;
      return (to > from ? edge > from : edge < from) ? edge : from;
    };
    // Driving into a corner eases you toward the lane so gaps are easy to enter.
    if (dx) {
      const nx = b.x + dx * step;
      if (!blocked(nx, b.y)) b.x = nx;
      else if (!dy && !solid(b.x + dx, b.y) && !blocked(b.x, slide(b.y))) b.y = slide(b.y);
      else if (!blocked(upTo(b.x, nx), b.y)) b.x = upTo(b.x, nx);
    }
    if (dy) {
      const ny = b.y + dy * step;
      if (!blocked(b.x, ny)) b.y = ny;
      else if (!dx && !solid(b.x, b.y + dy) && !blocked(slide(b.x), b.y)) b.x = slide(b.x);
      else if (!blocked(b.x, upTo(b.y, ny))) b.y = upTo(b.y, ny);
    }
  }

  /** Moves a shot, bouncing it off walls. Returns how many it hit; below 0 bounces left it is spent. */
  function moveShot(s: Flight, dt: number, map: number[]): number {
    const solid = (x: number, y: number) => x < 0 || y < 0 || x >= W || y >= H || map[cellOf(x, y)] !== FLOOR;
    // One axis at a time, so a shot can't slip diagonally between two walls. One that reaches a wall
    // turns at its face and comes back the rest of the way.
    let hits = 0;
    const nx = s.x + s.vx * dt, ex = Math.sign(s.vx) * SHOT_RADIUS;
    if (solid(nx + ex, s.y)) { s.x = 2 * (Math.floor(nx + ex) + (ex < 0 ? 1 : 0) - ex) - nx; s.vx = -s.vx; hits++; } else s.x = nx;
    const ny = s.y + s.vy * dt, ey = Math.sign(s.vy) * SHOT_RADIUS;
    if (solid(s.x, ny + ey)) { s.y = 2 * (Math.floor(ny + ey) + (ey < 0 ? 1 : 0) - ey) - ny; s.vy = -s.vy; hits++; } else s.y = ny;
    s.bounces -= hits;
    return hits;
  }
  /** A new shot at the end of the barrel. It flies there from the middle of the tank, so a barrel poking into a wall can't shoot through it. */
  function fire(p: Vec, aim: number, map: number[]): Flight {
    const s = { x: p.x, y: p.y, vx: Math.cos(aim) * SHOT_SPEED, vy: Math.sin(aim) * SHOT_SPEED, bounces: SHOT_BOUNCES };
    for (let left = BARREL / SHOT_SPEED; left > 1e-9; left -= TICK) moveShot(s, Math.min(left, TICK), map);
    return s;
  }

  function moveGhost(b: Body, dx: number, dy: number) {
    const step = GHOST_SPEED * TICK;
    const x0 = -RIM, x1 = W + RIM, y0 = -RIM, y1 = H + RIM;
    const side = b.x === x0 || b.x === x1, flat = b.y === y0 || b.y === y1;
    const nx = flat ? clamp(b.x + dx * step, x0, x1) : b.x;
    if (nx !== b.x) b.x = nx;
    else if (side) b.y = clamp(b.y + dy * step, y0, y1);
    const aim = inward(b);
    b.angle = Math.atan2(aim.y, aim.x);
  }
  function inward(p: Vec): Vec {
    if (p.x <= -RIM) return { x: 1, y: 0 };
    if (p.x >= W + RIM) return { x: -1, y: 0 };
    return { x: 0, y: p.y <= -RIM ? 1 : -1 };
  }
  function toRim(b: Body) {
    const d = [b.x, W - b.x, b.y, H - b.y], k = d.indexOf(Math.min(...d));
    if (k === 0) b.x = -RIM;
    else if (k === 1) b.x = W + RIM;
    else if (k === 2) b.y = -RIM;
    else b.y = H + RIM;
    moveGhost(b, 0, 0);
  }
  /** Where a lob lands: the open cell in the ghost's line nearest the charged distance. */
  function lobTarget(p: Vec, charge: number, map: number[]): number {
    const dir = inward(p);
    const len = dir.x ? W : H;
    const want = (charge / LOB_CHARGE) * (len - 1);
    let best = -1, bestD = Infinity;
    for (let i = 0; i < len; i++) {
      const x = dir.x ? (dir.x > 0 ? i : W - 1 - i) : clamp(Math.floor(p.x), 0, W - 1);
      const y = dir.y ? (dir.y > 0 ? i : H - 1 - i) : clamp(Math.floor(p.y), 0, H - 1);
      const c = y * W + x;
      if (map[c] === FLOOR && Math.abs(i - want) < bestD) { best = c; bestD = Math.abs(i - want); }
    }
    return best;
  }

  return { W, H, cellOf, center, neighbors, flood, blast, gasDistances, gasCenter, overlaps, moveTank, moveShot, fire, moveGhost, inward, toRim, lobTarget };
}

export function generate(count: number, set: Settings = defaults(), rnd: () => number = Math.random): { grid: Grid; map: number[]; spawns: number[] } {
  let [W, H] = SIZES[set.size];
  for (let tries = 1; ; tries++) {
    // Crowded settings can be impossible to fit, so make room rather than retry forever.
    if (tries % 100 === 0) { W += 2; H += 2; }
    const grid = makeGrid(W, H), { neighbors, center, flood } = grid;
    const map: number[] = Array(W * H).fill(BOX);
    const pocket: number[] = Array(W * H).fill(0);
    const pick = <T>(a: T[]) => a[Math.floor(rnd() * a.length)];
    const random = () => Math.floor(rnd() * W * H);
    // A cell can be carved only if it touches no other pocket, so pockets always start sealed.
    const free = (c: number, id: number) => map[c] === BOX && neighbors(c).every(n => !pocket[n] || pocket[n] === id);
    const carve = (start: number, size: number, id: number) => {
      const cells: number[] = [];
      let c = start;
      while (cells.length < size) {
        map[c] = FLOOR; pocket[c] = id; cells.push(c);
        const ahead = neighbors(c).filter(n => free(n, id));
        const any = ahead.length ? ahead : cells.flatMap(k => neighbors(k).filter(n => free(n, id)));
        if (!any.length) break;
        c = pick(any);
      }
    };

    const spawns: number[] = [];
    let ok = true;
    for (let i = 0; i < count; i++) {
      // Best of several random spots keeps starts spread out without being predictable.
      let best = -1, bestD = -1;
      for (let k = 0; k < 40; k++) {
        const c = random();
        if (!free(c, i + 1)) continue;
        const p = center(c);
        const d = Math.min(99, ...spawns.map(s => { const q = center(s); return Math.hypot(p.x - q.x, p.y - q.y); }));
        if (d > bestD) { best = c; bestD = d; }
      }
      if (best < 0) { ok = false; break; }
      carve(best, set.blast + 4 + Math.floor(rnd() * 3), i + 1);
      spawns.push(best);
    }
    // Every start needs somewhere safe to run from a bomb dropped where you stand.
    if (!ok || !spawns.every(s => Math.max(...flood(s, c => map[c] === FLOOR).values()) > set.blast)) continue;

    // Steel blocks go in one at a time and never cut off part of the map.
    const steel = Math.round(W * H * set.steel);
    let fixed = 0;
    for (let k = 0; k < W * H && fixed < steel; k++) {
      const c = random();
      if (map[c] !== BOX) continue;
      map[c] = FIXED;
      const open = map.filter(v => v !== FIXED).length;
      if (flood(spawns[0], n => map[n] !== FIXED).size < open) map[c] = BOX;
      else fixed++;
    }
    // Steel never splits the map, so with the bricks gone everyone can still reach everyone.
    if (!set.boxes) return { grid, map: map.map(v => (v === BOX ? FLOOR : v)), spawns };
    // Clearings share one id, so they may join each other but never open a starting pocket.
    const target = W * H * set.boxes;
    for (let k = 0; k < 2000; k++) {
      const left = map.filter(v => v === BOX).length - target;
      if (left <= 0) break;
      const c = random();
      if (free(c, 100)) carve(c, Math.min(Math.ceil(left), 2 + Math.floor(rnd() * 5)), 100);
    }
    return { grid, map, spawns };
  }
}
