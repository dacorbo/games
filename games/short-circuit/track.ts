// A closed loop round a room. Positions are metres in the toys' world: x and y on the floor, z up.
// Along a track, `s` is how far round from the start line and `d` how far right of the middle.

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
export type Track = {
  def: TrackDef; len: number; step: number; n: number;
  /** Every `step` metres: which way it heads (`a`) and how sharply it bends right, in radians a metre. */
  pts: readonly Spot[];
  at(s: number): Spot;
  /** A point in the world for a spot on the track. */
  spot(s: number, d: number): { x: number; y: number };
  /** Where a point is, near `s` if it is known, so stretches that pass close by are never confused. */
  locate(x: number, y: number, s?: number): { s: number; d: number };
  /** Height of the surface, ramps included. */
  ground(s: number, d: number): number;
  zone(kind: ZoneKind, s: number, d: number): boolean;
};

export const mod = (v: number, n: number) => ((v % n) + n) % n;
/** The shortest way from `b` to `a` round a loop. */
export const gap = (a: number, b: number, len: number) => mod(a - b + len / 2, len) - len / 2;
export const turn = (a: number) => gap(a, 0, Math.PI * 2);
const STEP = 1.5;

/** Headings are measured from +y, clockwise: straight up the map is 0 and right is a quarter turn. */
export function build(def: TrackDef): Track {
  const K = def.knots, m = K.length, fine: [number, number, number, number][] = [];
  const knot = (i: number) => K[mod(i, m)];
  for (let i = 0; i < m; i++) {
    const [p0, p1, p2, p3] = [knot(i - 1), knot(i), knot(i + 1), knot(i + 2)];
    // Centripetal, so uneven spacing never makes loops or cusps.
    const gapOf = (p: Knot, q: Knot) => Math.sqrt(Math.hypot(q[0] - p[0], q[1] - p[1])), a = gapOf(p0, p1), b = gapOf(p1, p2), c = gapOf(p2, p3);
    for (let k = 0; k < 48; k++) {
      const u = k / 48, axis = (j: 0 | 1) => {
        const m1 = b * ((p1[j] - p0[j]) / a - (p2[j] - p0[j]) / (a + b) + (p2[j] - p1[j]) / b), m2 = b * ((p2[j] - p1[j]) / b - (p3[j] - p1[j]) / (b + c) + (p3[j] - p2[j]) / c);
        const u2 = u * u, u3 = u2 * u;
        return (2 * u3 - 3 * u2 + 1) * p1[j] + (u3 - 2 * u2 + u) * m1 + (3 * u2 - 2 * u3) * p2[j] + (u3 - u2) * m2;
      };
      const e = u * u * (3 - 2 * u), z = (p1[2] ?? 0) + ((p2[2] ?? 0) - (p1[2] ?? 0)) * e, h1 = p1[3] ?? def.half, h2 = p2[3] ?? def.half;
      fine.push([axis(0), axis(1), z, h1 + (h2 - h1) * e]);
    }
  }
  const far = [0];
  for (let i = 0; i < fine.length; i++) { const p = fine[i], q = fine[(i + 1) % fine.length]; far.push(far[i] + Math.hypot(q[0] - p[0], q[1] - p[1])); }
  const len = far.at(-1)!, n = Math.round(len / STEP), step = len / n;
  const raw: [number, number, number, number][] = [];
  for (let i = 0, k = 0; i < n; i++) {
    while (far[k + 1] <= i * step) k++;
    const f = (i * step - far[k]) / (far[k + 1] - far[k]), p = fine[k], q = fine[(k + 1) % fine.length];
    raw.push([0, 1, 2, 3].map(j => p[j] + (q[j] - p[j]) * f) as typeof raw[0]);
  }
  const head = raw.map((_, i) => Math.atan2(raw[(i + 1) % n][0] - raw[mod(i - 1, n)][0], raw[(i + 1) % n][1] - raw[mod(i - 1, n)][1]));
  const pts = raw.map(([x, y, z, half], i): Spot => ({ x, y, z, a: head[i], half, bend: turn(head[(i + 2) % n] - head[mod(i - 2, n)]) / (4 * step) }));
  const at = (s: number): Spot => {
    const f = mod(s, len) / step, i = Math.floor(f) % n, p = pts[i], q = pts[(i + 1) % n], t = f - Math.floor(f), mix = (a: number, b: number) => a + (b - a) * t;
    return { x: mix(p.x, q.x), y: mix(p.y, q.y), z: mix(p.z, q.z), a: p.a + turn(q.a - p.a) * t, half: mix(p.half, q.half), bend: mix(p.bend, q.bend) };
  };
  const spot = (s: number, d: number) => { const p = at(s); return { x: p.x + Math.cos(p.a) * d, y: p.y - Math.sin(p.a) * d }; };
  const locate = (x: number, y: number, near?: number) => {
    const mid = near === undefined ? 0 : Math.round(near / step), reach = near === undefined ? n / 2 : 4;
    let best = 0, bestD = Infinity;
    for (let i = mid - Math.floor(reach); i <= mid + reach; i++) {
      const p = pts[mod(i, n)], d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d < bestD) { bestD = d; best = i; }
    }
    // Twice, as the heading changes along the way.
    let s = best * step, p = at(s);
    for (let k = 0; k < 2; k++) { s += (x - p.x) * Math.sin(p.a) + (y - p.y) * Math.cos(p.a); p = at(s); }
    return { s: mod(s, len), d: (x - p.x) * Math.cos(p.a) - (y - p.y) * Math.sin(p.a) };
  };
  const within = (z: { s: number; len: number; d: number; w: number }, s: number, d: number) => mod(s - z.s, len) <= z.len && Math.abs(d - z.d) <= z.w / 2;
  const ground = (s: number, d: number) => {
    let z = at(s).z;
    for (const r of def.ramps) if (within(r, s, d)) z += r.h * mod(s - r.s, len) / r.len;
    return z;
  };
  return { def, len, step, n, pts, at, spot, locate, ground, zone: (k, s, d) => def.zones.some(z => z.kind === k && within(z, s, d)) };
}
export const blockD = (b: Block, t: number) => b.d + (b.swing ? Math.sin((t / b.period!) * Math.PI * 2) * b.swing : 0);
