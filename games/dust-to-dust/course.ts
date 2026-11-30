// A course: hilly ground from the funeral home to the graveside, seen from the side, with lanes one behind another.
// Units are metres: x along it, z up. Lane 0 is at the back of the stage and the last is at the front.
export type Theme = 'autumn' | 'marsh' | 'town' | 'quarry';
/** petals: a burst of speed. mud: a wade. log: a jolt. grave: an open one, which all but stops you. All but mud can be jumped. */
export type FeatureKind = 'petals' | 'mud' | 'log' | 'grave';
export type Feature = { kind: FeatureKind; lane: number; x: number; len: number };
export type Ramp = { lane: number; x: number; len: number; h: number };
export type CourseDef = {
  name: string; tip: string; theme: Theme; length: number;
  /** The ground, as a smooth line through these. */
  ground: [x: number, z: number][];
  /** Where some lanes go their own way. A route meets the ground at both ends, and is never above a lane behind it. */
  routes: { name: string; look: 'bridge' | 'cut'; lanes: number[]; line: [x: number, z: number][] }[];
  /** Planks that throw hearses into the air, and leave a drop behind them. */
  ramps: [x: number, lanes: number[], h?: number][];
  features: [kind: FeatureKind, x: number, lanes: number[], len: number][];
};
export const defineCourse = (d: CourseDef) => d;

export const LANES = 4, START = 34, RUNOUT = 70, RAMP_LEN = 9, RAMP_H = 1.9;
const CELL = 0.25, BEFORE = 60;
export type Course = {
  def: CourseDef; length: number; features: Feature[]; ramps: Ramp[];
  table: Float64Array[];
};

/** A smooth line through points that never overshoots them. */
export function smooth(pts: readonly (readonly [number, number])[]) {
  const n = pts.length, d = pts.slice(1).map((p, i) => (p[1] - pts[i][1]) / (p[0] - pts[i][0]));
  const m = pts.map((_, i) => (!i ? 0 : i === n - 1 ? 0 : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
  let k = 0;
  return (x: number) => {
    if (x <= pts[0][0]) return pts[0][1];
    if (x >= pts[n - 1][0]) return pts[n - 1][1];
    if (x < pts[k][0]) k = 0;
    while (x > pts[k + 1][0]) k++;
    const w = pts[k + 1][0] - pts[k][0], u = (x - pts[k][0]) / w, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * pts[k][1] + (u3 - 2 * u2 + u) * w * m[k] + (3 * u2 - 2 * u3) * pts[k + 1][1] + (u3 - u2) * w * m[k + 1];
  };
}
export function build(def: CourseDef): Course {
  const base = smooth(def.ground), features = def.features.flatMap(([kind, x, lanes, len]) => lanes.map(lane => ({ kind, lane, x, len })));
  const ramps = def.ramps.flatMap(([x, lanes, h = RAMP_H]) => lanes.map(lane => ({ lane, x, len: RAMP_LEN, h })));
  const n = Math.ceil((def.length + RUNOUT + 40 + BEFORE) / CELL);
  const table = Array.from({ length: LANES }, (_, lane) => {
    const own = def.routes.filter(r => r.lanes.includes(lane)).map(r => ({ from: r.line[0][0], to: r.line.at(-1)![0], z: smooth(r.line) }));
    return Float64Array.from({ length: n }, (_, i) => {
      const x = i * CELL - BEFORE, r = own.find(o => x >= o.from && x <= o.to);
      let z = r ? r.z(x) : base(x);
      for (const p of ramps) if (p.lane === lane && x >= p.x && x < p.x + p.len) z += p.h * ((x - p.x) / p.len) ** 2;
      return z;
    });
  });
  return { def, length: def.length, features, ramps, table };
}
function tableAt(t: Float64Array, x: number) {
  const v = Math.max(0, Math.min(t.length - 1.001, (x + BEFORE) / CELL)), i = Math.floor(v);
  return t[i] + (t[i + 1] - t[i]) * (v - i);
}
/** How high the ground is. Between lanes it is between their heights. */
export function height(c: Course, x: number, lane: number) {
  const l = Math.max(0, Math.min(LANES - 1, lane)), i = Math.floor(l), f = l - i, z = tableAt(c.table[i], x);
  return f ? z + (tableAt(c.table[i + 1], x) - z) * f : z;
}
/** How steep it is, as an angle: up to the right is positive. `half`: how far each way to measure. */
export function slope(c: Course, x: number, lane: number, half = 0.5) {
  const z = height(c, x, lane), ahead = height(c, x + half, lane) - z, back = z - height(c, x - half, lane);
  // The drop at the end of a ramp isn't a slope.
  const rise = Math.abs(ahead - back) > 0.9 ? (Math.abs(ahead) < Math.abs(back) ? ahead : back) * 2 : ahead + back;
  return Math.atan2(rise, half * 2);
}
export const routeAt = (c: Course, x: number, lane: number) => c.def.routes.find(r => r.lanes.includes(lane) && x >= r.line[0][0] && x <= r.line.at(-1)![0]);
