// The prison: one floor of rooms, and the way around it. In metres: x across, y down the map, the way out in the top wall.
// Both halves use this, so it holds no luck and no clock.
//
//  +--------+-----------------------+------------------------------+
//  | Room 3 kc3   No Escape Zone    |        Warden's room       EXIT
//  |  (kc3) |       | red line      |                              |
//  +--kc2---+-------+---------------+------------------------------+
//  | No Guards room kc1   Chill room           Smelter room         |
//  |   (kc2)        |  (kc1, Angry Man)    |    (furnaces)         |
//  +----------------+---------  -----------+--------  -------------+
//  |   Hall (spawn, |        Farm          |        Mine            |
//  |    Trader)                            |                        |
//  +----------------+----------------------+------------------------+

export type Kind = 'wall' | 'low' | 'bed' | 'table' | 'bench' | 'couch' | 'crate' | 'pillar' | 'furnace' | 'counter' | 'ore' | 'fence' | 'house' | 'car';
/** Something standing on the floor that nobody walks through. */
export type Box = { x0: number; y0: number; x1: number; y1: number; h: number; k: Kind };
export type Spot = { x: number; y: number };

export const W = 60, H = 50, WALL = 3.2, T = 0.6;
/** Past the way out, a short road runs north (to negative y) into the town, which reaches as far as TOP. */
export const TOP = -62;
/** Where the town starts, past its fence. */
export const TOWN = -10;
/** The town's buildings: the three shops with their keepers out front, and two houses. `name` goes on a sign over the door. */
export const BUILDINGS: readonly { x0: number; y0: number; x1: number; y1: number; name: string; color: string }[] = [
  { x0: 8, y0: -24, x1: 18, y1: -16, name: 'CLOTHES', color: '#3f6a8a' },
  { x0: 24, y0: -22, x1: 30, y1: -18, name: 'BURGERS', color: '#c8553d' },
  { x0: 40, y0: -46, x1: 52, y1: -36, name: 'GARAGE', color: '#5a6068' },
  { x0: 10, y0: -50, x1: 18, y1: -42, name: '', color: '#8a7a5a' },
  { x0: 24, y0: -54, x1: 32, y1: -46, name: '', color: '#6a8a5a' },
];
/** The getaway car, parked by the highway out of town. */
export const CAR = { x0: 9.5, y0: -57.2, x1: 14.5, y1: -54.8 };
/** Police walk these rounds in town. */
export const COP_ROUTES: readonly (readonly Spot[])[] = [
  [{ x: 24, y: -13 }, { x: 56, y: -13 }],
  [{ x: 36, y: -28 }, { x: 55, y: -28 }, { x: 55, y: -58 }, { x: 36, y: -58 }],
  [{ x: 6, y: -30 }, { x: 21, y: -30 }, { x: 21, y: -59 }, { x: 6, y: -59 }],
];
const b = (x0: number, y0: number, x1: number, y1: number, h: number, k: Kind): Box => ({ x0, y0, x1, y1, h, k });

/** Doors that need a keycard: level 1, 2, 3, and 4 for the escape key. */
export const DOORS: readonly { level: number; box: Box; name: string }[] = [
  { level: 1, box: b(20, 24, 20.6, 27, WALL, 'wall'), name: 'Keycard 1 door' },
  { level: 2, box: b(5, 18, 8, 18.6, WALL, 'wall'), name: 'Keycard 2 door' },
  { level: 3, box: b(14, 8, 14.6, 11, WALL, 'wall'), name: 'Keycard 3 door' },
  { level: 4, box: b(49, 0, 52, T, WALL, 'wall'), name: 'The way out' },
];
export const OUT: Spot = { x: 50.5, y: 0.4 };
export const SPAWN: Spot = { x: 10, y: 44 };
/** Past this line in the No Escape Zone, the guards come for you. */
export const RED_LINE = 20;

function build(): Box[] {
  const s: Box[] = [
    b(0, 0, T, H, WALL, 'wall'), b(W - T, 0, W, H, WALL, 'wall'), b(0, H - T, W, H, 0.8, 'low'),
    b(0, 0, 49, T, WALL, 'wall'), b(52, 0, W, T, WALL, 'wall'),
    // Between the bottom row and the middle one: through to the chill room from the farm, and to the smelter from the mine.
    b(T, 34, 28, 34.6, WALL, 'wall'), b(32, 34, 48, 34.6, WALL, 'wall'), b(52, 34, W - T, 34.6, WALL, 'wall'),
    // Between the middle row and the top: only the keycard 2 door.
    b(T, 18, 5, 18.6, WALL, 'wall'), b(8, 18, W - T, 18.6, WALL, 'wall'),
    // Hall | farm | mine.
    b(20, 34.6, 20.6, 40, WALL, 'wall'), b(20, 44, 20.6, H - T, WALL, 'wall'),
    b(40, 34.6, 40.6, 40, WALL, 'wall'), b(40, 44, 40.6, H - T, WALL, 'wall'),
    // No guards | chill | smelter.
    b(20, 18.6, 20.6, 24, WALL, 'wall'), b(20, 27, 20.6, 34, WALL, 'wall'),
    b(40, 18.6, 40.6, 24, WALL, 'wall'), b(40, 28, 40.6, 34, WALL, 'wall'),
    // Room 3 | No Escape Zone | Warden's room, open to it.
    b(14, T, 14.6, 8, WALL, 'wall'), b(14, 11, 14.6, 18, WALL, 'wall'),
    b(32, T, 32.6, 7, WALL, 'wall'), b(32, 12, 32.6, 18, WALL, 'wall'),
  ];
  // The hall: beds along the bottom, where everyone wakes up.
  for (let x = 2; x < 19; x += 3.4) s.push(b(x, 47.3, x + 1.2, H - T, 0.5, 'bed'));
  // The chill room: couches and a table.
  s.push(b(24, 30, 30, 31, 0.6, 'couch'), b(33, 30, 39, 31, 0.6, 'couch'), b(29, 26, 33, 27.2, 0.8, 'table'));
  // Furnaces along the smelter room's top wall.
  for (const x of FURNACES) s.push(b(x - 0.7, 18.6, x + 0.7, 19.9, 1.5, 'furnace'));
  // The No Guards room: crates.
  s.push(b(3, 28, 5, 30, 1.2, 'crate'), b(15, 29, 17, 31, 1.2, 'crate'));
  // The Warden's room: pillars.
  for (const [x, y] of [[38, 5], [54, 5], [38, 13], [54, 13]]) s.push(b(x - 0.6, y - 0.6, x + 0.6, y + 0.6, WALL, 'pillar'));
  // Outside: fences either side of the road up to the town, and a fence round the town with a gap for the road.
  s.push(b(47.6, TOWN, 48, 0, 1.6, 'fence'), b(53, TOWN, 53.4, 0, 1.6, 'fence'));
  s.push(b(4, TOWN - 0.4, 48, TOWN, 1.6, 'fence'), b(53, TOWN - 0.4, 58, TOWN, 1.6, 'fence'));
  s.push(b(4, TOP, 4.4, TOWN, 1.6, 'fence'), b(57.6, TOP, 58, TOWN, 1.6, 'fence'), b(4, TOP, 58, TOP + 0.4, 1.6, 'fence'));
  for (const q of BUILDINGS) s.push(b(q.x0, q.y0, q.x1, q.y1, 3.2, 'house'));
  s.push(b(CAR.x0, CAR.y0, CAR.x1, CAR.y1, 1.4, 'car'));
  // Ore blocks stay solid: a mined one is plain stone until the ore grows back.
  for (const o of ORES) s.push(b(o.x - ORE / 2, o.y - ORE / 2, o.x + ORE / 2, o.y + ORE / 2, ORE, 'ore'));
  return s;
}
export const FURNACES = [44, 48, 52, 56];

// ---- what can be used ----
/** Each crop tile in the farm: where it is. */
export const CROPS: readonly Spot[] = (() => { const c: Spot[] = []; for (let j = 0; j < 6; j++) for (let i = 0; i < 8; i++) c.push({ x: 23.5 + i * 1.9, y: 37 + j * 1.9 }); return c; })();
export const CROP = 1.5;
/** Ore blocks in the mine, against its walls: every third is iron. */
export const ORES: readonly (Spot & { iron: boolean })[] = (() => {
  const o: (Spot & { iron: boolean })[] = [];
  for (let y = 36; y < 48.5; y += 1.6) o.push({ x: 58.7, y, iron: o.length % 3 === 2 });
  for (let x = 42; x < 57.5; x += 1.6) o.push({ x, y: 48.7, iron: o.length % 3 === 2 });
  for (let x = 54; x < 57.5; x += 1.6) o.push({ x, y: 35.3, iron: o.length % 3 === 2 });
  return o;
})();
export const ORE = 1.2;
export const BOXES: readonly Box[] = build();
/** Who stands where: the shops. */
export const NPCS = [
  { id: 'trader', name: 'Trader', x: 10, y: 36 },
  { id: 'kc1', name: 'Keycard Kev', x: 25, y: 21 },
  { id: 'angry', name: 'Angry Man', x: 36, y: 21 },
  { id: 'kc2', name: 'Keycard Kyle', x: 10, y: 21 },
  { id: 'kc3', name: 'Keycard Karl', x: 7, y: 3.5 },
  { id: 'clothes', name: 'Clothes Carla', x: 13, y: -14.8 },
  { id: 'food', name: 'Burger Bob', x: 27, y: -16.8 },
  { id: 'garage', name: 'Mechanic Mo', x: 46, y: -34.8 },
] as const;
export type NpcId = (typeof NPCS)[number]['id'];
/** Guards standing just past the red line, and the Warden in his room. */
export const GUARD_POSTS: readonly Spot[] = [{ x: 24, y: 4 }, { x: 24, y: 14 }, { x: 28, y: 7 }, { x: 28, y: 11 }];
export const WARDEN_AT: Spot = { x: 47, y: 9 };

export type Room = 'Hall' | 'Farm' | 'Mine' | 'No Guards room' | 'Chill room' | 'Smelter room' | 'Room 3' | 'No Escape Zone' | 'Warden’s room' | 'The road' | 'Town';
/** Out of the prison, where the police patrol. */
export const outside = (p: Spot) => p.y < 0;
export function roomAt(p: Spot): Room {
  if (p.y < 0) return p.y < TOWN ? 'Town' : 'The road';
  if (p.y > 34.3) return p.x < 20.3 ? 'Hall' : p.x < 40.3 ? 'Farm' : 'Mine';
  if (p.y > 18.3) return p.x < 20.3 ? 'No Guards room' : p.x < 40.3 ? 'Chill room' : 'Smelter room';
  return p.x < 14.3 ? 'Room 3' : p.x < 32.3 ? 'No Escape Zone' : 'Warden’s room';
}
/** Past the red line, where the guards attack. */
export const pastLine = (p: Spot) => p.y < 18.3 && p.x > RED_LINE && p.x < 32.3;
export const inArena = (p: Spot) => p.y < 18.3 && p.x > 32.3;

/** Everything in the way of someone with keycards up to `level`. */
const byLevel = new Map<number, Box[]>();
export function blocks(level: number) {
  let s = byLevel.get(level);
  if (!s) byLevel.set(level, s = [...BOXES, ...NPC_BOXES, ...DOORS.filter(d => d.level > level).map(d => d.box)]);
  return s;
}
/** What the NPCs take up, so nobody walks through them. */
export const NPC_BOXES: readonly Box[] = NPCS.map(n => b(n.x - 0.35, n.y - 0.35, n.x + 0.35, n.y + 0.35, 1.9, 'crate'));

// ---- looking at things ----
export type Target = { kind: 'ore' | 'crop' | 'npc' | 'furnace' | 'guard' | 'car'; i: number; dist: number };
/** A guard as the ray sees it. */
export type Body = { x: number; y: number; r: number; tall: number };
/**
 * What the crosshair is on, within `reach`: a ray from the eye (x, y at height h) along `yaw` (as `face`) and `pitch` (down is positive).
 * `ores` says which ore blocks are there, `guards` who can be hit. Walls stop it.
 */
export function aim(x: number, y: number, h: number, yaw: number, pitch: number, ores: readonly boolean[], guards: readonly (Body | null)[], level: number, reach = 4.5): Target | null {
  const dx = Math.sin(yaw) * Math.cos(pitch), dh = -Math.sin(pitch), dy = Math.cos(yaw) * Math.cos(pitch);
  const slab = (x0: number, x1: number, h0: number, h1: number, y0: number, y1: number) => {
    let lo = 0, hi = reach;
    for (const [o, d, a, c] of [[x, dx, x0, x1], [h, dh, h0, h1], [y, dy, y0, y1]]) {
      if (Math.abs(d) < 1e-9) { if (o < a || o > c) return Infinity; continue; }
      let t0 = (a - o) / d, t1 = (c - o) / d;
      if (t0 > t1) [t0, t1] = [t1, t0];
      lo = Math.max(lo, t0); hi = Math.min(hi, t1);
      if (lo > hi) return Infinity;
    }
    return lo;
  };
  let best: Target | null = null, near = reach;
  const consider = (kind: Target['kind'], i: number, t: number) => { if (t < near) { near = t; best = { kind, i, dist: t }; } };
  CROPS.forEach((c, i) => consider('crop', i, slab(c.x - CROP / 2, c.x + CROP / 2, 0, 0.45, c.y - CROP / 2, c.y + CROP / 2)));
  ORES.forEach((o, i) => { if (ores[i]) consider('ore', i, slab(o.x - ORE / 2, o.x + ORE / 2, 0, ORE, o.y - ORE / 2, o.y + ORE / 2)); });
  NPCS.forEach((n, i) => consider('npc', i, slab(n.x - 0.4, n.x + 0.4, 0, 1.9, n.y - 0.4, n.y + 0.4)));
  FURNACES.forEach((f, i) => consider('furnace', i, slab(f - 0.7, f + 0.7, 0, 1.5, 18.6, 19.9)));
  consider('car', 0, slab(CAR.x0, CAR.x1, 0, 1.4, CAR.y0, CAR.y1));
  guards.forEach((g, i) => { if (g) consider('guard', i, slab(g.x - g.r, g.x + g.r, 0, g.tall, g.y - g.r, g.y + g.r)); });
  // A wall in front of it hides it.
  for (const q of blocks(level)) if (q.k !== 'furnace' && q.k !== 'ore' && q.k !== 'car' && !NPC_BOXES.includes(q) && slab(q.x0, q.x1, 0, q.h, q.y0, q.y1) < near) return null;
  return best;
}

/** Whether nothing tall stands between two spots. Fences are see-through. */
export const sees = (a: Spot, b: Spot) => !BOXES.some(q => {
  if (q.h <= 1.2 || q.k === 'fence') return false;
  let lo = 0, hi = 1;
  for (const [o, d, x0, x1] of [[a.x, b.x - a.x, q.x0, q.x1], [a.y, b.y - a.y, q.y0, q.y1]]) {
    if (Math.abs(d) < 1e-9) { if (o <= x0 || o >= x1) return false; continue; }
    const t0 = (x0 - o) / d, t1 = (x1 - o) / d;
    lo = Math.max(lo, Math.min(t0, t1)); hi = Math.min(hi, Math.max(t0, t1));
  }
  return lo < hi;
});

/** A grid of where someone fits, for finding the way round walls. */
export class Nav {
  private cols: number; private rows: number; private free: Uint8Array; private dist: Int32Array; private queue: Int32Array; private cell: number;
  constructor(all: readonly Box[], r = 0.45, cell = 0.5) {
    this.cell = cell;
    this.cols = Math.ceil(W / cell); this.rows = Math.ceil((H - TOP) / cell);
    const n = this.cols * this.rows;
    this.free = new Uint8Array(n); this.dist = new Int32Array(n); this.queue = new Int32Array(n);
    for (let j = 0; j < this.rows; j++) for (let i = 0; i < this.cols; i++) {
      const x = (i + 0.5) * cell, y = TOP + (j + 0.5) * cell;
      this.free[j * this.cols + i] = +(x > r && y > TOP + r && x < W - r && y < H - r && !all.some(q => x > q.x0 - r && x < q.x1 + r && y > q.y0 - r && y < q.y1 + r));
    }
  }
  private at(p: Spot) {
    const i = Math.min(this.cols - 1, Math.max(0, Math.floor(p.x / this.cell))), j = Math.min(this.rows - 1, Math.max(0, Math.floor((p.y - TOP) / this.cell)));
    return j * this.cols + i;
  }
  private near(p: Spot) {
    const c = this.at(p);
    if (this.free[c]) return c;
    for (let ring = 1; ring < 6; ring++) for (let dj = -ring; dj <= ring; dj++) for (let di = -ring; di <= ring; di++) {
      const i = (c % this.cols) + di, j = Math.floor(c / this.cols) + dj;
      if (i >= 0 && j >= 0 && i < this.cols && j < this.rows && this.free[j * this.cols + i]) return j * this.cols + i;
    }
    return -1;
  }
  clear(a: Spot, b: Spot) {
    const d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.ceil(d / (this.cell * 0.5));
    for (let s = 1; s < n; s++) if (!this.free[this.at({ x: a.x + (b.x - a.x) * s / n, y: a.y + (b.y - a.y) * s / n })]) return false;
    return true;
  }
  /** Where to head next on the way from one spot to another. */
  toward(from: Spot, to: Spot): Spot {
    if (this.clear(from, to)) return to;
    const goal = this.near(to), start = this.near(from), { cols, dist, queue, free } = this;
    if (goal < 0 || start < 0) return to;
    dist.fill(-1); dist[goal] = 0;
    let head = 0, tail = 0;
    queue[tail++] = goal;
    while (head < tail && dist[start] < 0) {
      const c = queue[head++], i = c % cols;
      for (const n of [c - 1, c + 1, c - cols, c + cols]) {
        if (n < 0 || n >= free.length || !free[n] || dist[n] >= 0 || (n === c - 1 && i === 0) || (n === c + 1 && i === cols - 1)) continue;
        dist[n] = dist[c] + 1; queue[tail++] = n;
      }
    }
    if (dist[start] < 0) return to;
    let c = start;
    const path: number[] = [];
    while (dist[c] > 0 && path.length < 24) {
      const i = c % cols;
      let best = c;
      for (const n of [c - 1, c + 1, c - cols, c + cols]) {
        if (n < 0 || n >= free.length || (n === c - 1 && i === 0) || (n === c + 1 && i === cols - 1)) continue;
        if (dist[n] >= 0 && dist[n] < dist[best]) best = n;
      }
      if (best === c) break;
      path.push(c = best);
    }
    const spot = (n: number) => ({ x: (n % cols + 0.5) * this.cell, y: TOP + (Math.floor(n / cols) + 0.5) * this.cell });
    let far = path.length ? spot(path[0]) : to;
    for (const n of path) { const s = spot(n); if (!this.clear(from, s)) break; far = s; }
    return far;
  }
}
