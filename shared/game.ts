import type { Cue } from './music.ts';

// Rules used by both sides: the server runs them, the client predicts with them.
export const W = 25, H = 19;
export const FLOOR = 0, BOX = 1, FIXED = 2;
export const TICK = 1 / 60;
export const SPEED = 3.7, GHOST_SPEED = 6, HALF = 0.36;
export const FUSE = 2.6, BLAST = 2, MAX_BOMBS = 2;
export const LOB_FLIGHT = 0.9, LOB_FUSE = 1.2, LOB_BLAST = 1, LOB_COOLDOWN = 6, LOB_CHARGE = 1;
export const RIM = 1; // how far outside the map ghosts ride
export const BOX_FILL = 0.42; // share of the map that starts as boxes
export const MAX_PLAYERS = 8, WIN_SCORE = 3, ROUND_TIME = 180;

export type Vec = { x: number; y: number };
export type Phase = 'lobby' | 'countdown' | 'play' | 'over' | 'ended';
export type Life = 'alive' | 'dying' | 'ghost' | 'spectator';
export type PlayerView = Vec & {
  id: number; name: string; color: number; angle: number; life: Life; score: number;
  cooldown: number; charge: number; connected: boolean;
};
export type BombView = { id: number; cell: number; fuse: number; range: number; ghost: boolean; pass: number[] };
export type LobView = { id: number; from: Vec; cell: number; left: number };
export type GameEvent =
  | { e: 'boom'; cells: number[]; boxes: number[] }
  | { e: 'dead'; id: number; by: number }
  | { e: 'drop'; cell: number }
  | { e: 'lob'; cell: number }
  | { e: 'join' };
export type Snapshot = {
  t: 'snap'; time: number; ack: number; phase: Phase; left: number; host: number;
  winner: number; champion: boolean; players: PlayerView[]; bombs: BombView[]; lobs: LobView[];
  flames: number[]; events: GameEvent[]; map?: number[];
  clock: number; music?: Cue[]; // the server's steady clock, and what to play on it
};
export type ServerMsg = Snapshot | { t: 'sync'; at: number; clock: number } | { t: 'joined'; id: number; code: string; token: string } | { t: 'error'; text: string };
export type ClientMsg =
  | { t: 'join'; name: string; code: string; token: string }
  | { t: 'input'; seq: number; dx: number; dy: number; a: boolean }
  | { t: 'start' } // admin: begin, or rematch once the game has ended
  | { t: 'lobby' } // admin: back to the lobby for a new game
  | { t: 'sync'; at: number } // measures the clock difference
  | { t: 'leave' };

export const cellOf = (x: number, y: number) => Math.floor(y) * W + Math.floor(x);
export const center = (c: number): Vec => ({ x: (c % W) + 0.5, y: Math.floor(c / W) + 0.5 });
export function neighbors(c: number): number[] {
  const x = c % W, y = Math.floor(c / W), out: number[] = [];
  if (x > 0) out.push(c - 1);
  if (x < W - 1) out.push(c + 1);
  if (y > 0) out.push(c - W);
  if (y < H - 1) out.push(c + W);
  return out;
}

/** Distances from a cell, stepping only through cells `open` allows. */
export function flood(start: number, open: (c: number) => boolean, limit = Infinity): Map<number, number> {
  const dist = new Map([[start, 0]]);
  for (const c of dist.keys()) {
    const d = dist.get(c)!;
    if (d >= limit) continue;
    for (const n of neighbors(c)) if (!dist.has(n) && open(n)) dist.set(n, d + 1);
  }
  return dist;
}

/** Blasts pour through open floor for `range` steps and break the boxes they touch. */
export function blast(map: number[], cell: number, range: number) {
  const reach = flood(cell, c => map[c] === FLOOR, range);
  const boxes = new Set<number>();
  for (const [c, d] of reach) if (d < range) for (const n of neighbors(c)) if (map[n] === BOX) boxes.add(n);
  return { cells: [...reach.keys()], boxes: [...boxes] };
}

export function generate(count: number, rnd: () => number = Math.random): { map: number[]; spawns: number[] } {
  for (;;) {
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
      carve(best, 6 + Math.floor(rnd() * 3), i + 1);
      spawns.push(best);
    }
    // Every start needs somewhere safe to run from a bomb dropped where you stand.
    if (!ok || !spawns.every(s => Math.max(...flood(s, c => map[c] === FLOOR).values()) > BLAST)) continue;

    // Steel blocks go in one at a time and never cut off part of the map.
    let fixed = 0;
    for (let k = 0; k < 400 && fixed < 45; k++) {
      const c = random();
      if (map[c] !== BOX) continue;
      map[c] = FIXED;
      const open = map.filter(v => v !== FIXED).length;
      if (flood(spawns[0], n => map[n] !== FIXED).size < open) map[c] = BOX;
      else fixed++;
    }
    // Clearings share one id, so they may join each other but never open a starting pocket.
    const target = W * H * BOX_FILL;
    for (let k = 0; k < 2000; k++) {
      const left = map.filter(v => v === BOX).length - target;
      if (left <= 0) break;
      const c = random();
      if (free(c, 100)) carve(c, Math.min(Math.ceil(left), 2 + Math.floor(rnd() * 5)), 100);
    }
    return { map, spawns };
  }
}

export const overlaps = (p: Vec, c: number, half = HALF) => {
  const q = center(c);
  return Math.abs(p.x - q.x) < 0.5 + half - 1e-6 && Math.abs(p.y - q.y) < 0.5 + half - 1e-6;
};

export type Body = Vec & { angle: number };
export function moveTank(b: Body, dx: number, dy: number, id: number, map: number[], bombs: BombView[]) {
  if (!dx && !dy) return;
  b.angle = Math.atan2(dy, dx);
  const step = (SPEED * TICK) / Math.hypot(dx, dy);
  const solid = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return true;
    const c = cellOf(x, y);
    return map[c] !== FLOOR || bombs.some(m => m.cell === c && !m.pass.includes(id));
  };
  const blocked = (x: number, y: number) =>
    solid(x - HALF, y - HALF) || solid(x + HALF, y - HALF) || solid(x - HALF, y + HALF) || solid(x + HALF, y + HALF);
  const slide = (from: number) => {
    const gap = Math.floor(from) + 0.5 - from;
    return from + Math.sign(gap) * Math.min(Math.abs(gap), step);
  };
  // Driving into a corner eases you toward the lane so gaps are easy to enter.
  if (dx) {
    const nx = b.x + dx * step;
    if (!blocked(nx, b.y)) b.x = nx;
    else {
      if (!dy && !solid(b.x + dx, b.y) && !blocked(b.x, slide(b.y))) b.y = slide(b.y);
    }
  }
  if (dy) {
    const ny = b.y + dy * step;
    if (!blocked(b.x, ny)) b.y = ny;
    else {
      if (!dx && !solid(b.x, b.y + dy) && !blocked(slide(b.x), b.y)) b.x = slide(b.x);
    }
  }
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export function moveGhost(b: Body, dx: number, dy: number) {
  const step = GHOST_SPEED * TICK;
  const x0 = -RIM, x1 = W + RIM, y0 = -RIM, y1 = H + RIM;
  const side = b.x === x0 || b.x === x1, flat = b.y === y0 || b.y === y1;
  const nx = flat ? clamp(b.x + dx * step, x0, x1) : b.x;
  if (nx !== b.x) b.x = nx;
  else if (side) b.y = clamp(b.y + dy * step, y0, y1);
  const aim = inward(b);
  b.angle = Math.atan2(aim.y, aim.x);
}
export function inward(p: Vec): Vec {
  if (p.x <= -RIM) return { x: 1, y: 0 };
  if (p.x >= W + RIM) return { x: -1, y: 0 };
  return { x: 0, y: p.y <= -RIM ? 1 : -1 };
}
export function toRim(b: Body) {
  const d = [b.x, W - b.x, b.y, H - b.y], k = d.indexOf(Math.min(...d));
  if (k === 0) b.x = -RIM;
  else if (k === 1) b.x = W + RIM;
  else if (k === 2) b.y = -RIM;
  else b.y = H + RIM;
  moveGhost(b, 0, 0);
}
/** Where a lob lands: the open cell in the ghost's line nearest the charged distance. */
export function lobTarget(p: Vec, charge: number, map: number[]): number {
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
