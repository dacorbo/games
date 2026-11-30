// Drawing on the hill between laps. Everything here comes from a browser, so nothing is trusted.
import * as C from './course.ts';

export const BRUSHES = [...C.KINDS, 'rake'] as const;
export type Brush = (typeof BRUSHES)[number];
/** How many metres one stroke of each can be. */
export const REACH: Record<Brush, number> = { hedge: 9, log: 9, mud: 11, ice: 14, gale: 12, ramp: 5, rake: 14 };
export const RAKE = 1.4, MAX_POINTS = 32, MIN_GAP = 0.5, MIN_LENGTH = 1.5;

export const isBrush = (b: unknown): b is Brush => typeof b === 'string' && (BRUSHES as readonly string[]).includes(b);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export const lengthOf = (pts: readonly C.Pt[]) => pts.reduce((n, p, i) => n + (i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);

/** Where on the hill drawing is allowed. */
export const drawable = (c: C.Course, x: number, y: number) => y >= C.SAFE_START && y <= c.length - C.SAFE_END && Math.abs(x - c.middle(y)) <= c.half(y) + 0.5;

/** The stroke someone meant, cut off at the brush's reach, or nothing if it makes no sense. */
export function clean(c: C.Course, brush: unknown, raw: unknown): { brush: Brush; pts: C.Pt[] } | null {
  if (!isBrush(brush) || !Array.isArray(raw) || !raw.length || raw.length > MAX_POINTS) return null;
  const pts: C.Pt[] = [];
  let left = REACH[brush];
  for (const p of raw) {
    if (!Array.isArray(p) || p.length !== 2 || !num(p[0]) || !num(p[1]) || !drawable(c, p[0], p[1])) return null;
    const last = pts.at(-1), d = last ? Math.hypot(p[0] - last[0], p[1] - last[1]) : 0;
    if (last && d < MIN_GAP * 0.9) continue;
    if (last && d > left) {
      const f = left / d;
      if (left > 0.05) pts.push([last[0] + (p[0] - last[0]) * f, last[1] + (p[1] - last[1]) * f]);
      break;
    }
    left -= d;
    pts.push([p[0], p[1]]);
  }
  return pts.length > 1 && lengthOf(pts) >= MIN_LENGTH ? { brush, pts } : null;
}

/** The hill's strokes after one more. A rake clears what it passes over; everything else is added on top. */
export function apply(strokes: readonly C.Stroke[], { brush, pts }: { brush: Brush; pts: C.Pt[] }, by: number, lap: number): C.Stroke[] {
  if (brush !== 'rake') return [...strokes, { kind: brush, pts: C.dense(pts), by, lap }];
  const out: C.Stroke[] = [], box = C.boxOf(pts, RAKE + 2);
  for (const s of strokes) {
    if (s.pts.every(([x, y]) => x < box.x0 || x > box.x1 || y < box.y0 || y > box.y1)) { out.push(s); continue; }
    let run: C.Pt[] = [];
    const end = () => { if (run.length > 1) out.push({ ...s, pts: run }); run = []; };
    for (const p of s.pts) if (C.nearest(pts, p[0], p[1]).d < RAKE + C.WIDTH[s.kind] * 0.4) end(); else run.push(p);
    end();
  }
  return out;
}
/** The strokes after an edit, or nothing if the hill could no longer be finished. */
export function tryEdit(c: C.Course, stroke: { brush: Brush; pts: C.Pt[] }, by: number, lap: number): C.Stroke[] | null {
  const next = apply(c.strokes.map(({ box: _, ...s }) => s), stroke, by, lap);
  if (stroke.brush === 'hedge' && !C.route(C.build(c.def, next)).ok) return null;
  return next;
}
/** What the farmer draws when nobody else will. */
export function farmer(c: C.Course, random = Math.random): { brush: Brush; pts: C.Pt[] } | null {
  for (let i = 0; i < 40; i++) {
    const brush = C.KINDS[Math.floor(random() * C.KINDS.length)], y = C.SAFE_START + 4 + random() * (c.length - C.SAFE_START - C.SAFE_END - 12);
    const x = c.middle(y) + (random() * 2 - 1) * c.half(y) * 0.7, a = brush === 'gale' ? Math.PI / 2 + (random() - 0.5) : random() * 0.8 - 0.4, n = 8, len = REACH[brush] * 0.8;
    const pts = Array.from({ length: n + 1 }, (_, k): C.Pt => [x + Math.cos(a) * len * (k / n - 0.5), y + Math.sin(a) * len * (k / n - 0.5)]).filter(p => drawable(c, p[0], p[1]));
    const s = clean(c, brush, pts);
    if (s && tryEdit(c, s, 0, 0)) return s;
  }
  return null;
}
