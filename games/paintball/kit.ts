// Pieces maps are built from. x, z is a piece's middle and y its bottom unless said otherwise, and w, d its size along x and z.
import { CAP, indexWorld, type Base, type Box, type Flag, type Ladder, type Lamp, type Palette, type Place, type Spawn, type Pad, type Stand, type Water, type World, type Zone } from './world.ts';
import { CEILING } from './rules.ts';
import { PLACES, type Surroundings } from './surroundings.ts';

export const C = { red: '#f0503c', blue: '#2f7de0', yellow: '#ffcf3f', cream: '#f4ecd6', wood: '#c98d4d', dark: '#a96f38', stone: '#b9b4a8', stone2: '#a19c92', dirt: '#c9a468', ink: '#2d3142', leaf: '#3f9148', leaf2: '#4faa52', leaf3: '#66bd5c', trunk: '#8c5a35', steel: '#8d97a8', floor: '#b58955', green: '#3f9148', grass: '#78bd4e', grass2: '#83c957' };
/** Grass up a hillside, and on its top, where the ground is grass. */
const MID = ['#8bbf55', '#95c95e'], HIGH = ['#a3c066', '#adc970'];
export const SUNNY: Palette = { sky: '#7fd0f2', fog: '#a5def2', ground: C.grass, sun: '#fff0cf', hemiSky: '#e4f6ff', hemiGround: '#8aa05a' };
export type Side = 'n' | 's' | 'e' | 'w';
export type Axis = 'x' | 'z';
/** A hole in a wall: middle along it, width, bottom and top. */
export type Opening = [at: number, w: number, y0: number, y1: number];
export type Rect = [x0: number, z0: number, x1: number, z1: number];
type Flags = Partial<Pick<Box, 'deco' | 'see' | 'off' | 'hide' | 'glow' | 'rx' | 'ry' | 'rz'>>;

export const OUT: Record<Side, [number, number]> = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
export const FACING: Record<Side, Side> = { n: 's', s: 'n', e: 'w', w: 'e' };
/** Yaw that looks that way, or from one point to another. */
export const yawOf = (s: Side) => ({ n: 0, w: Math.PI / 2, s: Math.PI, e: -Math.PI / 2 })[s];
export const yawTo = (x0: number, z0: number, x1: number, z1: number) => Math.atan2(x0 - x1, z0 - z1);
export const door = (at = 0, w = 1.7, h = 2.3): Opening => [at, w, 0, h];
export const win = (at = 0, w = 1.5): Opening => [at, w, 1.1, 2.2];

type Span = { x0: number; x1: number; z0: number; z1: number; y?: number; y0?: number; y1?: number; nx?: number; nz?: number; rx?: number; rz?: number };
type Spot = { x: number; y: number; z: number; yaw?: number };
/** A point turned about 0, 0 by quarters, clockwise as seen from above. */
export const spin = (x: number, z: number, turn: number): [number, number] => { for (let i = 0; i < turn; i++) [x, z] = [-z + 0, x]; return [x, z]; };

/** Cuts holes out of a rectangle, leaving rectangles. */
export function cut(r: Rect, holes: Rect[]): Rect[] {
  let out = [r];
  for (const [a, b, c, d] of holes) out = out.flatMap(q => {
    const [x0, z0, x1, z1] = q;
    if (a >= x1 || c <= x0 || b >= z1 || d <= z0) return [q];
    const n: Rect[] = [[x0, z0, x1, b], [x0, d, x1, z1], [x0, Math.max(z0, b), a, Math.min(z1, d)], [c, Math.max(z0, b), x1, Math.min(z1, d)]];
    return n.filter(([e, f, g, h]) => g - e > 1e-6 && h - f > 1e-6);
  });
  return out;
}

export type DigOptions = { depth?: number; c?: string };
export type TunnelOptions = DigOptions & {
  /** Width, an even number. */
  w?: number;
  /** Whether each end has steps up to the surface. An end without simply stops, or opens into whatever else is dug there. */
  ends?: [boolean | 0 | 1, boolean | 0 | 1];
  /** Stretches along it open to the sky. */
  gaps?: [from: number, to: number][];
  beams?: boolean; lamps?: boolean;
  /** The height of the ground over it if it isn't to be what was there, and the lining's colour. */
  top?: number; lining?: string;
};
export type HouseOptions = {
  y?: number;
  /** Storeys, each 3 high. */
  fl?: number;
  c?: string; rc?: string;
  /** flat is a deck with a parapet, reached by stairs inside unless noHatch. none leaves the top open. */
  r?: 'gable' | 'flat' | 'none';
  n?: Opening[]; s?: Opening[]; e?: Opening[]; w?: Opening[];
  /** Openings of the storeys above. By default, windows above whatever is below. */
  up?: Partial<Record<Side, Opening[]>>;
  /** Which wall the first stairs run along. Chosen for you if left out; those after alternate. */
  stair?: Side;
  noHatch?: boolean;
  /** Gaps in a flat roof's parapet, for outside stairs, bridges and ladders: middle along that side, and width. */
  gaps?: [side: Side, at: number, w: number][];
  /** A crate in a corner. */
  inner?: boolean;
  floor?: string;
};
export type KitOptions = {
  name: string; w: number; d: number;
  palette?: Palette;
  /** The two colours of the checkered ground. */
  ground?: [string, string];
  soil?: string; lining?: string; seed?: number;
  /** What lies beyond the fence. A flat meadow if left out. */
  land?: Surroundings;
};
export const FLOOR = 3, RISE = 0.5, RUN = 0.6, STAIR_W = 1.3, STAIR_L = 3;
/** How long and how deep a base is. */
export const BASE_L = 9, BASE_W = 5.2;

export class Kit {
  readonly o: KitOptions;
  readonly boxes: Box[] = [];
  readonly ladders: Ladder[] = [];
  readonly waters: Water[] = [];
  readonly lamps: Lamp[] = [];
  readonly flags: Flag[] = [];
  readonly spawns: Spawn[] = [];
  readonly scattered: Place[] = [];
  readonly bases: Base[] = [];
  readonly stands: Stand[] = [];
  readonly pads: Pad[] = [];
  private hill: Zone | null = null;
  private h: Float64Array;
  private dug: (string | undefined)[];
  private roofed: ({ top: number; lining: string; /** The ground it was dug from. */ from: number } | undefined)[];
  private timbers: { ax: Axis; u: number; v: number; w: number; floor: number; lamp: boolean; beam: boolean }[] = [];
  private seed: number;
  private readonly w: number;
  private readonly d: number;
  /** The ground before anything was dug under it, and its colour. */
  private top: Float64Array;
  private skin: (string | undefined)[];
  /** Landforms put down so far, and the lie of the land once they have been made into ground. */
  private forms: { order: number; at: (x: number, z: number, h: number) => number }[] = [];
  private lie: Float64Array | undefined;
  private frame: { x: number; z: number; y: number; turn: number } | null = null;

  constructor(o: KitOptions) {
    this.o = o; this.w = o.w; this.d = o.d;
    if (o.w % 2 || o.d % 2) throw new Error('A map must be an even number of metres each way');
    this.h = new Float64Array(o.w * o.d);
    this.dug = new Array(o.w * o.d);
    this.roofed = new Array(o.w * o.d);
    this.top = new Float64Array(o.w * o.d);
    this.skin = new Array(o.w * o.d);
    this.seed = o.seed ?? 77;
  }
  /** Repeatable chance. */
  rnd(a = 0, b = 1) { this.seed = this.seed * 16807 % 2147483647; return a + this.seed / 2147483647 * (b - a); }

  // ---- Boxes

  box(w: number, h: number, d: number, c: string, x: number, y: number, z: number, f: Flags = {}): Box {
    const b: Box = { x0: x - w / 2, y0: y, z0: z - d / 2, x1: x + w / 2, y1: y + h, z1: z + d / 2, c, ...f };
    this.boxes.push(b);
    return b;
  }
  /** Decoration. */
  deco(w: number, h: number, d: number, c: string, x: number, y: number, z: number, f: Flags = {}) { return this.box(w, h, d, c, x, y, z, { deco: true, ...f }); }
  /** Solid, but nobody is meant to be on top of it. */
  off(w: number, h: number, d: number, c: string, x: number, y: number, z: number, f: Flags = {}) { return this.box(w, h, d, c, x, y, z, { off: true, ...f }); }
  /** A box by its corners. */
  span(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: string, f: Flags = {}) { const b: Box = { x0, y0, z0, x1, y1, z1, c, ...f }; this.boxes.push(b); return b; }
  /** Unseen, and only stops players. */
  barrier(w: number, h: number, d: number, x: number, y: number, z: number) { return this.off(w, h, d, '#fff', x, y, z, { hide: true, see: true }); }
  /** A floor with its surface at y, with holes. */
  slab(r: Rect, y: number, c: string, holes: Rect[] = [], t = 0.2) { for (const [x0, z0, x1, z1] of cut(r, holes)) this.span(x0, y - t, z0, x1, y, z1, c); }
  /** A box `t` thick and `l` long running along an axis. */
  private bar(ax: Axis, l: number, h: number, t: number, c: string, x: number, y: number, z: number, f: Flags = {}) { return ax === 'x' ? this.box(l, h, t, c, x, y, z, f) : this.box(t, h, l, c, x, y, z, f); }

  // ---- The lie of the land

  /** Shapes the land, from how high it is so far at each place. Those of a lower order go first. Only before anything else is put down. */
  form(order: number, at: (x: number, z: number, h: number) => number) {
    if (this.lie) throw new Error('The land is shaped before anything stands on it');
    const { x, z, turn } = this.frame ?? { x: 0, z: 0, turn: 0 };
    this.forms.push({ order, at: (a, b, h) => { const [i, j] = spin(a - x, b - z, (4 - turn) % 4); return at(i, j, h); } });
  }
  /** Makes the landforms into ground: in steps of half a metre, none of them too high to walk up, and level with the country beyond along the fence. */
  private settle() {
    const { w, d, h } = this, forms = this.forms.sort((a, b) => a.order - b.order), lie = new Float64Array(w * d);
    this.forms = [];
    for (let k = 0; k < d; k++) for (let i = 0; i < w; i++) {
      const edge = Math.min(i, k, w - 1 - i, d - 1 - k);
      let y = 0;
      for (const f of forms) y = f.at(i + 0.5 - w / 2, k + 0.5 - d / 2, y);
      lie[k * w + i] = Math.round(Math.max(0, Math.min(y, (edge - 2) * 0.4)) * 2);
    }
    // Two sweeps bring every place down to within a step of its neighbours.
    for (let c = 0; c < w * d; c++) { if (c % w) lie[c] = Math.min(lie[c], lie[c - 1] + 1); if (c >= w) lie[c] = Math.min(lie[c], lie[c - w] + 1); }
    for (let c = w * d - 1; c >= 0; c--) { if (c % w < w - 1) lie[c] = Math.min(lie[c], lie[c + 1] + 1); if (c < w * d - w) lie[c] = Math.min(lie[c], lie[c + w] + 1); }
    for (let c = 0; c < w * d; c++) h[c] = this.top[c] = lie[c] /= 2;
    this.lie = lie;
  }

  // ---- Ground

  private cell(x: number, z: number) {
    const f = this.frame;
    if (this.forms.length) this.settle();
    // By the middle of the column, which stays inside it however it is turned.
    if (f) [x, z] = spin(Math.floor(x) + 0.5, Math.floor(z) + 0.5, f.turn), x += f.x, z += f.z;
    const i = Math.floor(x + this.w / 2), k = Math.floor(z + this.d / 2);
    return i < 0 || k < 0 || i >= this.w || k >= this.d ? -1 : k * this.w + i;
  }
  /** Height of the ground dug so far. */
  height(x: number, z: number) { const c = this.cell(x, z); return (c < 0 ? 0 : this.h[c]) - (this.frame?.y ?? 0); }
  /** What something stands on if nobody says. While placing, that is what the piece was put on. */
  private floor(x: number, z: number) { return this.frame ? 0 : this.height(x, z); }
  /** Height of the ground up there, whatever is dug under it. */
  surface(x: number, z: number) { const c = this.cell(x, z); return (c < 0 ? 0 : this.top[c]) - (this.frame?.y ?? 0); }
  /** Colours the surface from x0, z0 up to but not including x1, z1. */
  tint(x0: number, z0: number, x1: number, z1: number, c: string) { for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) { const i = this.cell(x, z); if (i >= 0) this.skin[i] = c; } }
  /** Digs a floor under the ground, unless it is deeper already. */
  sink(x0: number, z0: number, x1: number, z1: number, h: number, c: string) { for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) this.lower(x, z, h, c); }
  /** Sets the height of every column from x0, z0 up to but not including x1, z1. The function gets each one's northwest corner. */
  dig(x0: number, z0: number, x1: number, z1: number, h: number | ((x: number, z: number) => number), c?: string) {
    for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) {
      const i = this.cell(x, z);
      if (i < 0) continue;
      this.h[i] = this.top[i] = (typeof h === 'number' ? h : h(x, z)) + this.ground0;
      if (c) this.skin[i] = c;
    }
  }
  /** What depths are measured from. */
  private get ground0() { return this.frame?.y ?? 0; }
  private lower(x: number, z: number, h: number, c: string) { h += this.ground0; const i = this.cell(x, z); if (i >= 0 && this.h[i] > h) { this.h[i] = h; this.dug[i] = c; } }
  /** Covers columns with ground you can walk on, over something dug. The ground that was there, unless a height is given. */
  roof(x0: number, z0: number, x1: number, z1: number, top?: number, lining = this.o.lining ?? '#9c7647') { for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) { const i = this.cell(x, z); if (i >= 0) this.roofed[i] = { top: top === undefined ? this.top[i] : top + this.ground0, lining, from: this.ground0 }; } }
  /** Opens a roof back up. */
  unroof(x0: number, z0: number, x1: number, z1: number) { for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) { const i = this.cell(x, z); if (i >= 0) this.roofed[i] = undefined; } }

  /** A straight tunnel along an axis from a to b, with stepped ramps at its ends (2 m of run for each metre of depth). Overlap tunnels and rooms freely: the deepest wins. Ramps count as open trench, so leave them room to walk in, and keep anything crossing at least that far from them. */
  tunnel(ax: Axis, at: number, a: number, b: number, { w = 4, ends = [1, 1], gaps = [], c = C.dirt, depth = 3, beams = true, lamps = true, top, lining }: TunnelOptions = {}) {
    const n = (u: number) => Math.min(depth, ends[0] ? (u - a + 1) * 0.5 : depth, ends[1] ? (b - u) * 0.5 : depth);
    for (let u = a; u < b; u++) {
      const roofed = n(u) >= depth && !gaps.some(g => u >= g[0] && u < g[1]);
      for (let v = at - w / 2; v < at + w / 2; v++) {
        const [x, z] = ax === 'x' ? [u, v] : [v, u];
        // Where a ramp runs into something already roofed, the roof goes, or there would be no headroom.
        if (roofed && !(this.lie && this.surface(x, z) + depth < 2.3)) this.roof(x, z, x + 1, z + 1, top, lining); else if (n(u) < depth || gaps.length) this.unroof(x, z, x + 1, z + 1);
        this.lower(x, z, -n(u), c);
      }
    }
    const ramp = Math.ceil(depth * 2);
    for (const e of [0, 1]) if (ends[e]) {
      const u = e ? b - ramp : a + ramp;
      for (const s of [-1, 1]) this.bar(ax, 0.5, 0.6, 0.4, C.wood, ax === 'x' ? u : at + s * (w / 2 + 0.2), 0, ax === 'x' ? at + s * (w / 2 + 0.2) : u, { off: true });
      this.bar(ax, 0.5, 0.5, w + 1.2, C.dark, ax === 'x' ? u : at, 0.6, ax === 'x' ? at : u, { off: true });
      // Beside the way down, out of everybody's headroom.
      const out: Side = ax === 'x' ? (e ? 'e' : 'w') : e ? 's' : 'n', [i, j] = OUT[out];
      this.bracket(ax === 'x' ? u + i * 0.25 : at + w / 2 - 0.2, 0.75, ax === 'x' ? at + w / 2 - 0.2 : u + j * 0.25, out);
    }
    const from = a + (ends[0] ? ramp : 0), to = b - (ends[1] ? ramp : 0);
    for (let u = from + 1.5, i = 0; u <= to - 1; u += 4, i++) this.timbers.push({ ax, u, v: at, w, floor: -depth, lamp: lamps, beam: beams });
  }
  /** A tunnel along a line of points, turning corners. Ends as for tunnel. Points are on whole metres. */
  path(pts: [number, number][], o: TunnelOptions = {}) {
    const h = (o.w ?? 4) / 2, ends = o.ends ?? [1, 1];
    for (let i = 1; i < pts.length; i++) {
      const [x0, z0] = pts[i - 1], [x1, z1] = pts[i], ax: Axis = z0 === z1 ? 'x' : 'z', p = ax === 'x' ? x0 : z0, q = ax === 'x' ? x1 : z1, first = i === 1, last = i === pts.length - 1, up = q > p;
      const a = first ? p : p - (up ? h : -h), b = last ? q : q + (up ? h : -h), e0 = first ? ends[0] : 0, e1 = last ? ends[1] : 0;
      this.tunnel(ax, ax === 'x' ? z0 : x0, Math.min(a, b), Math.max(a, b), { ...o, ends: up ? [e0, e1] : [e1, e0] });
    }
  }
  /** A roofed room dug underground. */
  room(x0: number, z0: number, x1: number, z1: number, { depth = 3, c = C.dirt, top, lining, lamp = true }: DigOptions & { top?: number; lining?: string; lamp?: boolean } = {}) {
    for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) this.lower(x, z, -depth, c);
    this.roof(x0, z0, x1, z1, top, lining);
    if (lamp) this.lamp((x0 + x1) / 2, (top ?? Math.min(0, this.surface((x0 + x1) / 2, (z0 + z1) / 2))) - 0.6, (z0 + z1) / 2);
  }
  water(x0: number, z0: number, x1: number, z1: number, y: number) { this.waters.push({ x0, z0, x1, z1, y }); }

  // ---- Getting about

  /** n solid steps climbing towards dir. x, z is the middle of the lowest. Step up to n * rise. Keep rise at most 0.55. */
  stairs(x: number, y: number, z: number, w: number, n: number, dir: Side, c = C.wood, rise = RISE, run = RUN) {
    const [i, j] = OUT[dir];
    for (let k = 0; k < n; k++) this.bar(i ? 'x' : 'z', run, rise * (k + 1), w, c, x + i * k * run, y, z + j * k * run);
  }
  /** Rungs at x, z from y0 up to a floor at y1, standing out to a side of the thing they climb. Set x, z at the edge of the upper floor, which must begin right behind. Anything in front of them up to y1 + 1.8 must be clear, and any railing must have a gap at least 1.2 wide. */
  ladder(x: number, z: number, y0: number, y1: number, out: Side, c = C.cream) {
    const [i, j] = OUT[out], ax: Axis = i ? 'z' : 'x', t = 0.1, px = x + i * t, pz = z + j * t;
    this.bar(ax, 1, y1 - y0, t, C.dark, x + i * t / 2, y0, z + j * t / 2);
    for (let y = y0 + 0.4; y < y1; y += 0.5) this.bar(ax, 1, 0.1, 0.08, c, px + i * 0.04, y, pz + j * 0.04, { deco: true });
    const dw = i ? 0.15 : 0.5, dd = j ? 0.15 : 0.5, cx = px + i * 0.15, cz = pz + j * 0.15;
    this.ladders.push({ x0: cx - dw, y0, z0: cz - dd, x1: cx + dw, y1, z1: cz + dd, nx: i, nz: j });
  }
  /** A railing along an axis. Gaps are middle and width, from the railing's own middle. */
  rail(ax: Axis, x: number, y: number, z: number, l: number, gaps: [at: number, w: number][] = [], h = 0.7, c: string = C.dark, t = 0.16) {
    let a = -l / 2;
    for (const [at, w] of [...gaps].sort((p, q) => p[0] - q[0]).concat([[l, l]])) {
      const b = Math.min(l / 2, at - w / 2);
      if (b - a > 0.02) this.bar(ax, b - a, h, t, c, ax === 'x' ? x + (a + b) / 2 : x, y, ax === 'x' ? z : z + (a + b) / 2, { off: true });
      a = Math.max(a, at + w / 2);
    }
  }
  /** A railing round a rectangle. Gaps name a side, the middle along it, and a width. */
  railing([x0, z0, x1, z1]: Rect, y: number, gaps: [side: Side, at: number, w: number][] = [], h = 0.7, c: string = C.dark, t = 0.16) {
    const of = (s: Side): [number, number][] => gaps.filter(g => g[0] === s).map(g => [g[1], g[2]]), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    this.rail('x', cx, y, z0 + t / 2, x1 - x0, of('n'), h, c, t); this.rail('x', cx, y, z1 - t / 2, x1 - x0, of('s'), h, c, t);
    this.rail('z', x0 + t / 2, y, cz, z1 - z0 - t * 2, of('w'), h, c, t); this.rail('z', x1 - t / 2, y, cz, z1 - z0 - t * 2, of('e'), h, c, t);
  }
  /** Flat planks with a railing on both sides. `y` is the surface. */
  bridge(ax: Axis, x: number, y: number, z: number, l: number, w = 2.4, c = C.wood) {
    this.bar(ax, l, 0.3, w, c, x, y - 0.3, z);
    for (const s of [-1, 1]) this.bar(ax, l, 0.7, 0.16, C.dark, ax === 'x' ? x : x + s * (w / 2 - 0.08), y, ax === 'x' ? z + s * (w / 2 - 0.08) : z, { off: true });
  }
  /** Sagging planks from u = a to b along an axis, at v across it. `y` is the surface at both ends. */
  rope(ax: Axis, v: number, a: number, b: number, y: number, sag = 0.5, w = 1.4) { this.planks(ax, v, a, b, y, sag, w); }
  private planks(ax: Axis, v: number, a: number, b: number, y: number, sag: number, w: number) {
    const n = Math.ceil((b - a) / 0.8), p = (b - a) / n, at = (t: number) => y - sag * Math.sin(t * Math.PI);
    const put = (u: number, across: number, l: number, h: number, t: number, c: string, yy: number, f: Flags) => this.bar(ax, l, h, t, c, ax === 'x' ? u : v + across, yy, ax === 'x' ? v + across : u, f);
    for (let i = 0; i < n; i++) {
      const u = a + (i + 0.5) * p, h = at((i + 0.5) / n);
      put(u, 0, p - 0.16, 0.15, w, C.wood, h - 0.15, {});
      // Unseen filling, so feet don't catch in the gaps.
      put(u, 0, p, 0.12, w, C.wood, h - 0.14, { hide: true, see: true });
      for (const s of [-1, 1]) { put(u, s * w / 2, p, 0.08, 0.08, C.cream, h + 0.75, { deco: true }); put(u, s * w / 2, 0.08, 0.8, 0.08, C.cream, h - 0.05, { deco: true }); }
    }
  }

  // ---- Buildings

  /** A wall along an axis with openings, which get a lintel and a sill. */
  wall(ax: Axis, x: number, z: number, l: number, h: number, ops: Opening[] = [], c = C.cream, y = 0, t = 0.4, trim: string = C.cream) {
    const p = (a: number, b: number, y0: number, y1: number) => { if (b - a >= 0.02 && y1 - y0 >= 0.02) this.bar(ax, b - a, y1 - y0, t, c, ax === 'x' ? x + (a + b) / 2 : x, y + y0, ax === 'x' ? z : z + (a + b) / 2, { off: true }); };
    let a = -l / 2;
    for (const [at, w, y0, y1] of [...ops].sort((q, r) => q[0] - r[0])) {
      p(a, at - w / 2, 0, h); p(at - w / 2, at + w / 2, 0, y0); p(at - w / 2, at + w / 2, y1, h);
      a = at + w / 2;
      const f = (yy: number) => this.bar(ax, w + 0.3, 0.16, t + 0.14, trim, ax === 'x' ? x + at : x, y + yy, ax === 'x' ? z : z + at, { deco: true });
      if (y1 < h) f(y1 - 0.01);
      if (y0) f(y0 - 0.15);
    }
    p(a, l / 2, 0, h);
  }
  /** A building to walk into. Storeys above, and flat roofs, have stairs up through a hole in the floor. Returns the height of its top. */
  house(x: number, z: number, w: number, d: number, o: HouseOptions = {}): number {
    const { y: base = 0, fl = 1, c = C.cream, r = 'gable', rc = C.red, inner = true, floor = C.wood, gaps = [] } = o;
    const ops: Record<Side, Opening[]> = { n: o.n ?? [door()], s: o.s ?? [door()], e: o.e ?? [win()], w: o.w ?? [win()] };
    const at = (f: number, s: Side) => f ? o.up?.[s] ?? ops[s].map(q => win(q[0])) : ops[s];
    const x0 = x - w / 2 + 0.4, x1 = x + w / 2 - 0.4, z0 = z - d / 2 + 0.4, z1 = z + d / 2 - 0.4;
    this.deco(w - 0.8, 0.04, d - 0.8, C.floor, x, base, z);
    let was: Side | undefined;
    for (let f = 0; f < fl; f++) {
      const y = base + f * FLOOR, last = f === fl - 1, h = last && r === 'flat' ? FLOOR - 0.3 : FLOOR;
      this.wall('x', x, z - d / 2 + 0.2, w, h, at(f, 'n'), c, y); this.wall('x', x, z + d / 2 - 0.2, w, h, at(f, 's'), c, y);
      this.wall('z', x - w / 2 + 0.2, z, d - 0.8, h, at(f, 'w'), c, y); this.wall('z', x + w / 2 - 0.2, z, d - 0.8, h, at(f, 'e'), c, y);
      for (const i of [-1, 1]) for (const j of [-1, 1]) this.deco(0.5, h, 0.5, C.dark, x + i * (w / 2 - 0.2), y, z + j * (d / 2 - 0.2));
      // A lantern by the first door of each side, where there is wall for one and no window.
      for (const s of ['n', 's', 'e', 'w'] as const) {
        const q = at(f, s).find(o => o[2] === 0), l = s === 'n' || s === 's' ? w : d;
        const spot = q && [1, -1].map(i => q[0] + i * (q[1] / 2 + 0.4)).find(u => Math.abs(u) < l / 2 - 0.3 && !at(f, s).some(o => o !== q && Math.abs(u - o[0]) < o[1] / 2 + 0.15));
        if (spot === undefined) continue;
        const [i, j] = OUT[s];
        this.bracket(x + (i ? i * w / 2 : spot), y + 2, z + (j ? j * d / 2 : spot), s);
      }
      const up = !last || r === 'flat' && !o.noHatch, holes: Rect[] = [];
      if (up) {
        const room = (s: Side) => (s === 'e' || s === 'w' ? z1 - z0 : x1 - x0) >= STAIR_L + 1.6 && !at(f, s).some(q => q[2] < 0.6);
        // Never the side the last flight came up on, whose hole is there.
        const pick: Side | undefined = (!f && o.stair) || (was ? [FACING[was], 'w', 'e', 'n', 's'] : ['w', 'e', 'n', 's']).find(s => s !== was && room(s as Side)) as Side | undefined;
        if (!pick || !room(pick)) throw new Error(`No wall for stairs in the house at ${x}, ${z}: it must be at least ${STAIR_L + 2.4} long, with no door`);
        was = pick;
        holes.push(this.flight(pick, [x0, z0, x1, z1], y));
      }
      if (f === 0 && inner && Math.min(w, d) > 5) this.crate(x + (was === 'e' ? -1 : 1) * (w / 2 - 1.1), z + (was === 'n' ? 1 : -1) * (d / 2 - 1.1), 1.1, base);
      if (!last) this.slab([x0, z0, x1, z1], y + FLOOR, floor, holes);
      else if (r === 'flat') {
        this.slab([x - w / 2, z - d / 2, x + w / 2, z + d / 2], y + FLOOR, floor, holes, 0.3);
        this.railing([x - w / 2, z - d / 2, x + w / 2, z + d / 2], y + FLOOR, gaps, 0.8, c, 0.3);
      }
    }
    const y = base + fl * FLOOR;
    if (r === 'gable') for (let i = 0; i < 5; i++) { const k = 1 - i * 0.2; w > d ? this.off(w + 0.8, 0.55, (d + 1) * k, rc, x, y + i * 0.5, z) : this.off((w + 1) * k, 0.55, d + 0.8, rc, x, y + i * 0.5, z); }
    return y;
  }
  /** Stairs up one storey along a wall inside a room. Returns the hole to leave in the floor above. */
  flight(s: Side, [x0, z0, x1, z1]: Rect, y: number, c: string = C.floor): Rect {
    const along = s === 'e' || s === 'w', m = along ? (z0 + z1) / 2 : (x0 + x1) / 2, v = s === 'w' ? x0 + STAIR_W / 2 : s === 'e' ? x1 - STAIR_W / 2 : s === 'n' ? z0 + STAIR_W / 2 : z1 - STAIR_W / 2;
    if (along) this.stairs(v, y, m + STAIR_L / 2 - RUN / 2, STAIR_W, 5, 'n', c); else this.stairs(m - STAIR_L / 2 + RUN / 2, y, v, STAIR_W, 5, 'e', c);
    const a = STAIR_W / 2, b = STAIR_L / 2;
    return along ? [v - a, m - b, v + a, m + b] : [m - b, v - a, m + b, v + a];
  }
  /** A lookout with a ladder on one side. Its floor is at y + h + 0.3. Gaps are in its railing, besides the ladder's. */
  tower(x: number, z: number, h = 4, rc: string = C.red, side: Side = 's', y = 0, gaps: [Side, number, number][] = []) {
    for (const i of [-1, 1]) for (const j of [-1, 1]) this.off(0.3, h + 2.4, 0.3, C.dark, x + i * 1.66, y, z + j * 1.66);
    this.box(3.6, 0.3, 3.6, C.wood, x, y + h, z);
    this.railing([x - 1.8, z - 1.8, x + 1.8, z + 1.8], y + h + 0.3, [[side, 0, 1.4], ...gaps], 0.7, C.wood);
    this.off(4.2, 0.4, 4.2, rc, x, y + h + 2.4, z); this.off(2.6, 0.4, 2.6, rc, x, y + h + 2.8, z);
    this.hang(x, y + h + 2.4, z, 0.5);
    const [i, j] = OUT[side];
    this.ladder(x + i * 1.8, z + j * 1.8, y, y + h + 0.3, side);
  }
  /** A platform round a tree with a ladder, its floor at y + 4.3. */
  treehouse(x: number, z: number, side: Side = 's', gaps: [Side, number, number][] = [], y = 0) {
    this.off(1.4, 8, 1.4, C.trunk, x, y, z);
    for (const [a, b, c, d] of cut([x - 2.5, z - 2.5, x + 2.5, z + 2.5], [[x - 0.7, z - 0.7, x + 0.7, z + 0.7]])) this.span(a, y + 4, b, c, y + 4.3, d, C.wood);
    this.railing([x - 2.5, z - 2.5, x + 2.5, z + 2.5], y + 4.3, [[side, 0, 1.4], ...gaps], 0.8, C.dark);
    this.off(6.4, 2.2, 6.4, C.leaf, x, y + 7.2, z); this.off(4.4, 1.8, 4.4, C.leaf2, x, y + 9.4, z); this.off(2.2, 1.2, 2.2, C.leaf3, x, y + 11.2, z);
    const [i, j] = OUT[side];
    this.hang(x - i * 1.8, y + 4, z - j * 1.8, 0.7); this.bracket(x + i * 0.7, y + 6.2, z + j * 0.7, side);
    this.ladder(x + i * 2.5, z + j * 2.5, y, y + 4.3, side);
  }
  /** Teeth along the top of a wall. */
  merlons(ax: Axis, x: number, z: number, l: number, y: number, c: string = C.stone, gap: [number, number][] = [], t = 0.4, w = 1, every = 1.8, h = 0.9) {
    this.teeth(ax, x, z, l, y, c, gap, t, w, every, h);
  }
  private teeth(ax: Axis, x: number, z: number, l: number, y: number, c: string, gap: [number, number][], t: number, w: number, every: number, h: number) {
    for (let i = -l / 2 + w / 2; i <= l / 2 - w / 2 + 0.01; i += every) if (!gap.some(g => i + w / 2 > g[0] - g[1] / 2 && i - w / 2 < g[0] + g[1] / 2)) this.bar(ax, w, h, t, c, ax === 'x' ? x + i : x, y, ax === 'x' ? z : z + i, { off: true });
  }

  // ---- Props

  tree(x: number, z: number, k = 1, y = this.floor(x, z)) {
    this.off(0.7 * k, 2.4 * k, 0.7 * k, C.trunk, x, y, z);
    this.off(3 * k, 1.6 * k, 3 * k, C.leaf, x, y + 2 * k, z); this.off(2.1 * k, 1.3 * k, 2.1 * k, C.leaf2, x, y + 3.5 * k, z); this.off(k, 0.8 * k, k, C.leaf3, x, y + 4.8 * k, z);
  }
  crate(x: number, z: number, s = 1.4, y = this.floor(x, z)) {
    this.off(s, s, s, C.wood, x, y, z);
    for (const a of [0, s - 0.17]) this.deco(s + 0.1, 0.16, s + 0.1, C.dark, x, y + a, z);
    for (const i of [-1, 1]) for (const j of [-1, 1]) this.deco(0.16, s - 0.01, 0.16, C.dark, x + i * (s / 2 - 0.04), y, z + j * (s / 2 - 0.04));
  }
  cover(x: number, z: number, w: number, d: number, c: string = C.blue, h = 1.3, y = this.floor(x, z)) { this.off(w, h, d, c, x, y, z); this.deco(w + 0.12, 0.14, d + 0.12, C.cream, x, y + h - 0.02, z); }
  bush(x: number, z: number, k = 1, y = this.floor(x, z)) { this.off(1.8 * k, 1.1 * k, 1.4 * k, C.leaf, x, y, z); this.off(1.2 * k, 0.5 * k, k, C.leaf2, x, y + 1.1 * k, z); }
  /** Layered rock. Its flat top counts as somewhere to walk unless `off`. Returns the height of the top. */
  rock(x: number, z: number, w: number, d: number, h: number, cs: string[] = ['#d98c5a', '#c97a4b', '#e6a36e'], f: Flags = {}, y = 0) {
    for (let i = 0, a = 0; a < h; i++, a += 2) { const t = Math.min(2, h - a); this.box(w - i * 0.5, t, d - i * 0.5, cs[i % cs.length], x, y + a, z, { ...f, ...(a + t < h ? { off: true } : {}) }); }
    return y + h;
  }
  /** A pipe to run through, open at both ends. */
  pipe(x: number, z: number, l: number, ax: Axis = 'x', c: string = C.steel, y = this.floor(x, z)) {
    const t = 0.3, w = 2.6, h = 2.4;
    this.bar(ax, l, t, w + t, c, x, y + h, z, { off: true });
    for (const s of [-1, 1]) {
      this.bar(ax, l, h, t, c, ax === 'x' ? x : x + s * w / 2, y, ax === 'x' ? z + s * w / 2 : z, { off: true });
      this.bar(ax, 0.5, 0.52, w + 0.7, C.yellow, ax === 'x' ? x + s * l / 2 : x, y + h - 0.02, ax === 'x' ? z : z + s * l / 2, { off: true });
    }
  }
  /** A market stall: a counter with an awning, its back posts to the north. */
  stall(x: number, z: number, c: string = C.red, y = this.floor(x, z)) {
    this.off(3, 1.1, 1.2, C.wood, x, y, z);
    for (const i of [-1, 1]) this.off(0.2, 2.6, 0.2, C.dark, x + i * 1.42, y, z - 0.6);
    this.off(3.4, 0.2, 2, c, x, y + 2.6, z); this.hang(x, y + 2.6, z + 0.2, 0.4);
    for (const i of [-1, 1]) this.deco(0.7, 0.22, 2.02, C.cream, x + i * 0.8, y + 2.59, z);
  }
  /** A heap of five logs. */
  logs(x: number, z: number, y = this.floor(x, z)) { for (const [i, j] of [[-1, 0], [0, 0], [1, 0], [-0.5, 1], [0.5, 1]]) this.off(5, 0.8, 0.8, j ? '#a97048' : C.trunk, x, y + j * 0.8, z + i * 0.85); }
  cart(x: number, z: number, y = this.floor(x, z)) { this.off(2, 1.4, 1.5, '#6d7280', x, y, z); this.off(1.6, 0.2, 1.1, '#c97a4b', x, y + 1.4, z); this.deco(2.1, 0.14, 1.6, C.yellow, x, y + 1.3, z); }
  cactus(x: number, z: number, y = this.floor(x, z)) { this.off(0.7, 3, 0.7, C.leaf, x, y, z); this.off(1.6, 0.5, 0.5, C.leaf, x + 0.5, y + 1.3, z); this.off(0.5, 1.2, 0.48, C.leaf2, x + 1.1, y + 1.6, z); }
  /** Decoration: a mill wheel against an east or west wall. y is the middle. */
  wheel(x: number, y: number, z: number, r = 2.2, n = 8) { for (let i = 0; i < n; i++) { const a = i * Math.PI * 2 / n; this.deco(1, 0.35, r * 1.18, C.dark, x, y + Math.sin(a) * r - 0.175, z + Math.cos(a) * r, { rx: -a }); } }
  lamp(x: number, y: number, z: number, i = 9) { this.deco(0.4, 0.2, 0.4, '#fff0b0', x, y, z, { glow: true }); this.lamps.push({ x, y: y - 0.3, z, i }); }
  /** A lantern hanging in the air, its light in the middle. It hangs there by day too, but gives no light. */
  lantern(x: number, y: number, z: number, i = 5) {
    this.deco(0.22, 0.28, 0.22, '#ffd98a', x, y - 0.14, z, { glow: true });
    this.deco(0.32, 0.08, 0.32, C.ink, x, y + 0.14, z); this.deco(0.32, 0.06, 0.32, C.ink, x, y - 0.2, z);
    for (const a of [-1, 1]) for (const b of [-1, 1]) this.deco(0.04, 0.28, 0.04, C.ink, x + a * 0.12, y - 0.14, z + b * 0.12);
    this.lamps.push({ x, y, z, i, night: true });
  }
  /** A lantern on a bracket, out from a wall that faces a side. x, z is on the wall, and y the middle of the lantern. */
  bracket(x: number, y: number, z: number, out: Side) {
    const [i, j] = OUT[out], ax: Axis = i ? 'x' : 'z';
    this.bar(ax, 0.5, 0.07, 0.07, C.ink, x + i * 0.25, y + 0.32, z + j * 0.25, { deco: true });
    this.deco(0.05, 0.12, 0.05, C.ink, x + i * 0.42, y + 0.22, z + j * 0.42);
    this.lantern(x + i * 0.42, y, z + j * 0.42);
  }
  /** A lantern hung from something above, whose underside is at `top`. */
  hang(x: number, top: number, z: number, drop = 0.5) { this.deco(0.05, drop - 0.2, 0.05, C.ink, x, top - drop + 0.2, z); this.lantern(x, top - drop, z); }
  /** A lantern on a post, hanging out to a side. */
  post(x: number, z: number, out: Side = 's', y = this.floor(x, z)) { this.off(0.18, 2.75, 0.18, C.dark, x, y, z); const [i, j] = OUT[out]; this.bracket(x + i * 0.09, y + 2.3, z + j * 0.09, out); }
  flag(x: number, y: number, z: number, c: string = C.red) { this.flags.push({ x, y, z, c }); }
  /** The hill, with its yellow outline and flag. Its flag moves with `fx, fz`, from its middle. */
  zone(x: number, y: number, z: number, w: number, d: number, { h = 2.5, fx = 0, fz = 0 } = {}) {
    this.hill = { x, y, z, w, d, h };
    for (const s of [-1, 1]) { this.deco(w, 0.06, 0.2, C.yellow, x, y, z + s * d / 2); this.deco(0.2, 0.06, d, C.yellow, x + s * w / 2, y, z); }
    this.flags.push({ x: x + fx, y, z: z + fz, c: C.cream, hill: true });
  }
  /** Side 0 red, 1 blue. Faces the middle of the map unless told otherwise. */
  spawn(side: 0 | 1, x: number, z: number, yaw = yawTo(x, z, 0, 0), y = this.floor(x, z)) { this.spawns.push({ x, y, z, yaw, side }); }
  /** Where a side's flag stands: a plate to walk over. */
  stand(side: 0 | 1, x: number, z: number, y = this.floor(x, z)) {
    this.stands.push({ x, y, z, side });
    this.deco(1.8, 0.05, 1.8, side ? C.blue : C.red, x, y, z); this.deco(1.4, 0.07, 1.4, C.stone, x, y, z);
  }
  /** Where the helicopter lands, which needs open sky. */
  pad(x: number, z: number, y = this.floor(x, z)) {
    this.pads.push({ x, y, z });
    this.deco(4.4, 0.04, 4.4, C.yellow, x, y, z); this.deco(4, 0.05, 4, C.steel, x, y, z);
    for (const s of [-1, 1]) this.deco(0.4, 0.06, 2, C.cream, x + s * 0.75, y, z);
    this.deco(1.2, 0.06, 0.4, C.cream, x, y, z);
  }
  /** Where everyone comes in without teams, and the way they look. Best out of sight of each other, and clear of the bases and the hill. */
  scatter(l: [x: number, z: number, front: Side][]) { for (const [x, z, front] of l) this.scattered.push({ x, y: this.floor(x, z), z, yaw: yawOf(front) }); }

  /** A side's spawn building, with eight places to come in. It is long across the way it faces, with two doors there and one at each end. Needs level ground. */
  base(side: 0 | 1, x: number, z: number, front: Side) {
    const c = side ? C.blue : C.red, across = front === 'n' || front === 's', [w, d] = across ? [BASE_L, BASE_W] : [BASE_W, BASE_L], ops: Partial<Record<Side, Opening[]>> = {};
    for (const s of ['n', 's', 'e', 'w'] as const) ops[s] = s === front ? [door(-2.6), win(0, 1.2), door(2.6)] : s === FACING[front] ? [win(-2.4), win(2.4)] : [door()];
    this.house(x, z, w, d, { ...ops, c: side ? '#a9d2e8' : '#f0b8a0', rc: c, inner: false });
    this.deco(w - 0.8, 0.05, d - 0.8, C.cream, x, 2.96, z);
    for (const i of [-1, 1]) this.lamp(x + (across ? i * 2.4 : 0), 2.7, z + (across ? 0 : i * 2.4), 6);
    const [i, j] = OUT[front];
    this.deco(across ? 1.6 : 0.06, 0.5, across ? 0.06 : 1.6, c, x + i * (w / 2 + 0.03), 2.4, z + j * (d / 2 + 0.03));
    this.bases.push({ side, x0: x - w / 2 + 0.2, z0: z - d / 2 + 0.2, x1: x + w / 2 - 0.2, z1: z + d / 2 - 0.2, y0: 0, y1: FLOOR });
    for (const a of [-3.1, -1.05, 1.05, 3.1]) for (const b of [-1.05, 1.05]) this.spawn(side, x + (across ? a : b), z + (across ? b : a), yawOf(front));
  }

  // ---- Finishing

  /** Builds round 0, 0 and puts it down turned clockwise, as seen from above, by quarters. Ground is dug that far below `y`. Keep x and z to whole metres for anything that digs. */
  placed(x: number, y: number, z: number, turn: number, f: () => void) {
    if (this.frame) throw new Error('Already placing something');
    const lists = [this.boxes, this.ladders, this.waters, this.bases] as Span[][], points = [this.lamps, this.flags, this.spawns, this.scattered, this.stands, this.pads] as Spot[][];
    const from = lists.map(l => l.length), at = points.map(l => l.length), timbers = this.timbers.length, hill = this.hill, q = ((turn % 4) + 4) % 4;
    this.frame = { x, y, z, turn: q };
    try { f(); } finally { this.frame = null; }
    lists.forEach((l, i) => { for (const b of l.slice(from[i])) {
      const p = spin(b.x0, b.z0, q), r = spin(b.x1, b.z1, q);
      b.x0 = x + Math.min(p[0], r[0]); b.x1 = x + Math.max(p[0], r[0]); b.z0 = z + Math.min(p[1], r[1]); b.z1 = z + Math.max(p[1], r[1]);
      if (b.y !== undefined) b.y += y; else { b.y0! += y; b.y1! += y; }
      if (b.nx !== undefined) [b.nx, b.nz] = spin(b.nx, b.nz!, q);
      for (let n = 0; n < q && (b.rx || b.rz); n++) [b.rx, b.rz] = [-(b.rz ?? 0), b.rx ?? 0];
    } });
    const put = (p: Spot) => { [p.x, p.z] = spin(p.x, p.z, q); p.x += x; p.y += y; p.z += z; if (p.yaw !== undefined) p.yaw -= q * Math.PI / 2; };
    points.forEach((l, i) => l.slice(at[i]).forEach(put));
    if (this.hill && this.hill !== hill) { put(this.hill); if (q % 2) [this.hill.w, this.hill.d] = [this.hill.d, this.hill.w]; }
    for (const t of this.timbers.slice(timbers)) { const [a, b] = t.ax === 'x' ? spin(t.u, t.v, q) : spin(t.v, t.u, q); t.floor += y; if (q % 2) t.ax = t.ax === 'x' ? 'z' : 'x'; [t.u, t.v] = t.ax === 'x' ? [x + a, z + b] : [z + b, x + a]; }
  }
  private colour(c: number) { const g = this.o.ground ?? [C.grass, C.grass2], { w, d } = this; const lift = this.o.ground ? 0 : this.lie?.[c] ?? 0, G = lift >= 9 ? HIGH : lift >= 4.5 ? MID : g;
    return this.skin[c] ?? G[(Math.floor((c % w - w / 2) / 4) + Math.floor((Math.floor(c / w) - d / 2) / 4)) & 1]; }
  /** The finished map: fills in roofs, timbers, the fence and what is beyond it. */
  done(): World {
    if (this.forms.length) this.settle();
    const { name, soil = '#9c7647', palette = SUNNY, land } = this.o;
    if (!this.hill) throw new Error(`${name} has no hill`);
    const { w, d } = this, n = w * d;
    const cap: string[] = new Array(n), soils: string[] = new Array(n);
    for (let c = 0; c < n; c++) { cap[c] = this.dug[c] ?? this.colour(c); soils[c] = soil; }
    const covered = (c: number) => { const r = this.roofed[c]; return r && this.h[c] < r.top - CAP ? r : undefined; };
    // How low a roof hangs: below any ground beside it that is lower, or its edge would show there, while there is headroom.
    // And under a hill, no higher than it would be without one.
    const under = (c: number) => Math.min(hung(c), this.lie ? this.roofed[c]!.from - CAP : Infinity);
    const hung = (c: number) => { const { top } = this.roofed[c]!; return Math.min(top, ...[c - 1, c + 1, c - w, c + w].filter(i => i >= 0 && i < n && this.top[i] - CAP >= this.h[c] + 1.8).map(i => this.top[i])) - CAP; };
    // Roofs are one layer of ground over one of lining, merged into as few boxes as the colours allow.
    this.merge(c => covered(c) && `${covered(c)!.top}|${this.colour(c)}`, (x0, z0, x1, z1, k) => { const [top, col] = k.split('|'); this.span(x0, +top - 0.12, z0, x1, +top, z1, col); });
    this.merge(c => covered(c) && `${covered(c)!.top}|${covered(c)!.lining}|${under(c)}`, (x0, z0, x1, z1, k) => { const [top, col, low] = k.split('|'); this.span(x0, +low, z0, x1, +top - 0.12, z1, col); });
    for (const t of this.timbers) {
      const pt = (v: number) => t.ax === 'x' ? this.cell(t.u, v) : this.cell(v, t.u), a = pt(t.v - t.w / 2 - 0.5), b = pt(t.v + t.w / 2 + 0.5), m = pt(t.v);
      if (m < 0 || !covered(m)) continue;
      const over: number[] = [];
      for (let v = t.v - t.w / 2 + 0.5; v < t.v + t.w / 2; v++) { const c = pt(v); if (c >= 0 && covered(c)) over.push(under(c)); }
      const top = Math.min(...over);
      // Not where a side tunnel opens.
      if (t.beam && [a, b].every(c => c >= 0 && this.h[c] > t.floor + 1.5)) {
        for (const s of [-1, 1]) this.bar(t.ax, 0.3, top - t.floor, 0.3, C.dark, t.ax === 'x' ? t.u : t.v + s * (t.w / 2 - 0.15), t.floor, t.ax === 'x' ? t.v + s * (t.w / 2 - 0.15) : t.u, { deco: true });
        this.bar(t.ax, 0.35, 0.25, t.w, C.wood, t.ax === 'x' ? t.u : t.v, top - 0.25, t.ax === 'x' ? t.v : t.u, { deco: true });
      }
      const lx = t.ax === 'x' ? t.u + 2 : t.v, lz = t.ax === 'x' ? t.v : t.u + 2, lc = this.cell(lx, lz);
      if (t.lamp && lc >= 0 && covered(lc) && !this.lamps.some(l => !l.night && Math.hypot(l.x - lx, l.z - lz) < 3.5 && Math.abs(l.y - top) < 2)) this.lamp(lx, Math.min(top, under(lc)) - 0.2, lz);
    }
    const { post, thick, rails, c, wood } = land ? PLACES[land].fence : { post: 1.8, thick: 0.2, rails: [0.6, 1.3], c: C.cream, wood: C.cream };
    for (const s of [-1, 1]) {
      for (let x = -w / 2; x <= w / 2; x += 3) this.deco(0.3, post, 0.3, wood, x, 0, s * d / 2);
      for (const y of rails) { this.deco(w, thick, 0.12, c, 0, y, s * d / 2); this.deco(0.12, thick, d, c, s * w / 2, y, 0); }
      for (let z = -d / 2; z <= d / 2; z += 3) this.deco(0.3, post, 0.3, wood, s * w / 2, 0, z);
    }
    const trees: { x: number; z: number; k: number }[] = [];
    for (let i = 0; i < 90; i++) {
      const a = this.rnd(0, 6.283), r = this.rnd(1.12, 1.6), x = Math.cos(a) * w * 0.72 * r, z = Math.sin(a) * d * 0.78 * r, k = this.rnd(1.1, 2.1);
      if (Math.abs(x) > w / 2 + 4 || Math.abs(z) > d / 2 + 4) trees.push({ x, z, k });
    }
    const clouds = [], far = Math.max(85, w * 0.95);
    for (let i = 0; i < 10; i++) { const a = (i + this.rnd(0, 0.7)) * 0.628; clouds.push({ x: Math.cos(a) * far, y: 26 + this.rnd(0, 12), z: Math.sin(a) * far, k: this.rnd(1.1, 1.7) }); }
    return indexWorld({ name, w, d, terrain: { w, d, h: this.h, cap, soil: soils, ...(this.lie ? { lie: this.lie } : {}) }, boxes: this.boxes, ladders: this.ladders, water: this.waters, lamps: this.lamps, flags: this.flags, zone: this.hill, spawns: this.spawns, scattered: this.scattered, bases: this.bases, stands: this.stands, pads: this.pads, palette, backdrop: { trees, clouds, land, ground: this.o.ground ?? [C.grass, C.grass2] }, ceiling: CEILING + (this.lie ? this.lie.reduce((a, v) => Math.max(a, v), 0) : 0) });
  }
  /** Rectangles of columns that share a key. */
  private merge(key: (c: number) => string | undefined, put: (x0: number, z0: number, x1: number, z1: number, k: string) => void) {
    const { w, d } = this, done = new Uint8Array(w * d);
    for (let c = 0; c < w * d; c++) {
      const k = done[c] ? undefined : key(c);
      if (!k) continue;
      const x = c % w, z = Math.floor(c / w), same = (i: number) => !done[i] && key(i) === k;
      let x1 = x + 1, z1 = z + 1;
      while (x1 < w && same(z * w + x1)) x1++;
      grow: while (z1 < d) { for (let i = x; i < x1; i++) if (!same(z1 * w + i)) break grow; z1++; }
      for (let j = z; j < z1; j++) for (let i = x; i < x1; i++) done[j * w + i] = 1;
      put(x - w / 2, z - d / 2, x1 - w / 2, z1 - d / 2, k);
    }
  }
}
