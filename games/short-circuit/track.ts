// A closed loop round a room. Positions are metres in the toys' world: x and y on the floor, z up.
// Along a track, `s` is how far round from the start line and `d` how far right of the middle.
import { Loop, centripetal, eased, sample } from '../../kit/racing/loop.ts';

export type Room = 'bedroom' | 'kitchen' | 'lounge' | 'attic';
/** One bend in the line: where, and optionally how high and how wide (half) the road is there. */
export type Knot = readonly [x: number, y: number, z?: number, half?: number];
/** pad charges but drags, zip throws you forward, rug drags, wet has no grip. */
export type ZoneKind = 'pad' | 'zip' | 'rug' | 'wet';
export type Zone = { kind: ZoneKind; s: number; len: number; d: number; w: number };
/** A wedge: rises to `h` along its length, then stops dead. */
export type Ramp = { s: number; len: number; d: number; w: number; h: number };
/** Solid and round. It slides `swing` metres each side of `d` every `period` seconds, if it moves at all. */
export type Block = { kind: 'ball' | 'mug' | 'cube' | 'vacuum' | 'cotton'; s: number; d: number; r: number; swing?: number; period?: number };
export type Switch = { s: number; d: number };
/** Scenery, in room coordinates. `over` kinds stand above the road (and any bridge); the rest stand on the floor beside it. */
export type Prop = { kind: 'cube' | 'ball' | 'books' | 'bear' | 'plant' | 'box' | 'mug' | 'plate' | 'yarn' | 'rocket' | 'trunk' | 'frame' | 'mat'; x: number; y: number; w: number; h: number; turn?: number; color?: string };
export type Over = { kind: 'bed' | 'table' | 'sofa' | 'rack'; x: number; y: number; w: number; h: number };
export type Lamp = { x: number; y: number; r: number; color: string };
export type TrackDef = {
  name: string; room: Room; tip: string;
  knots: readonly Knot[]; half: number;
  zones: readonly Zone[]; ramps: readonly Ramp[]; blocks: readonly Block[]; switches: readonly Switch[];
  props: readonly Prop[]; overs: readonly Over[]; lamps: readonly Lamp[];
};
/** Every room is this big, and always on screen whole. X runs right and y up. */
export const W = 128, H = 72;
/** A road this high is a bridge: it clears the road beneath it. */
export const DECK = 2.6;
export type Spot = { x: number; y: number; z: number; a: number; half: number; bend: number };
/** Headings are measured from +y, clockwise: straight up the map is 0 and right is a quarter turn. */
export class Track extends Loop {
  readonly def: TrackDef;
  /** Every `step` metres: which way it heads (`a`) and how sharply it bends right, in radians a metre. */
  readonly pts: readonly Spot[];
  constructor(def: TrackDef) {
    super(sample(def.knots.map(([x, y, z = 0, half = def.half]) => [x, y, z, half]), [centripetal, centripetal, eased, eased]), 1.5);
    this.def = def;
    this.pts = Array.from({ length: this.n }, (_, i) => ({ x: this.X[i], y: this.Y[i], z: this.columns[2][i], a: this.heading[i], half: this.columns[3][i], bend: this.bend[i] }));
  }
  at(s: number): Spot {
    const { X, Y, columns: [, , Z, half], bend } = this.seek(s);
    return { x: this.mix(X), y: this.mix(Y), z: this.mix(Z), a: this.facing(), half: this.mix(half), bend: this.mix(bend) };
  }
  /** Where a point is, near `s` if it is known, so stretches that pass close by are never confused. */
  locate(x: number, y: number, near?: number) {
    // Twice, as the heading changes along the way.
    let s = (near === undefined ? this.scan(x, y) : this.scan(x, y, Math.round(near / this.step), 4)) * this.step, p = this.point(s);
    for (let k = 0; k < 2; k++) { s += (x - p.x) * Math.sin(p.h) + (y - p.y) * Math.cos(p.h); p = this.point(s); }
    return { s: this.wrap(s), d: (x - p.x) * Math.cos(p.h) - (y - p.y) * Math.sin(p.h) };
  }
  private on(z: { s: number; len: number; d: number; w: number }, s: number, d: number) { return this.wrap(s - z.s) <= z.len && Math.abs(d - z.d) <= z.w / 2; }
  /** Height of the surface, ramps included. */
  ground(s: number, d: number) {
    let z = this.read(this.columns[2], s);
    for (const r of this.def.ramps) if (this.on(r, s, d)) z += r.h * this.wrap(s - r.s) / r.len;
    return z;
  }
  zone(kind: ZoneKind, s: number, d: number) { return this.def.zones.some(z => z.kind === kind && this.on(z, s, d)); }
}
export const blockD = (b: Block, t: number) => b.d + (b.swing ? Math.sin((t / b.period!) * Math.PI * 2) * b.swing : 0);
