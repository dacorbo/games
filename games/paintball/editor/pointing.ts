// Pure geometry and input reading shared by the plan and the 3D view: what a marquee takes in, and whether a wheel event is a wheel or a trackpad. No page here, so it can be tested.
import type { Rect } from '../kit.ts';

export type Pt = [x: number, y: number];
export type Mode = 'set' | 'add' | 'take';
/** As in Blender: a marquee selects, with Shift adds, and with Ctrl (or Cmd) takes away. */
export const modeOf = (e: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }): Mode => (e.ctrlKey || e.metaKey ? 'take' : e.shiftKey ? 'add' : 'set');
export const combine = (base: number[], got: number[], mode: Mode) => (mode === 'set' ? got : mode === 'add' ? [...new Set([...base, ...got])] : base.filter(i => !got.includes(i)));
export const rectOf = (a: Pt, b: Pt): Rect => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];

const turnOf = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
/** The convex outline of some points. */
export function hull(ps: Pt[]): Pt[] {
  const s = [...ps].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (s.length < 3) return s;
  const half = (l: Pt[]) => { const o: Pt[] = []; for (const p of l) { while (o.length > 1 && turnOf(o[o.length - 2], o[o.length - 1], p) <= 0) o.pop(); o.push(p); } o.pop(); return o; };
  return [...half(s), ...half([...s].reverse())];
}
const corners = (r: Rect): Pt[] => [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]];
/** Whether a convex outline and a rectangle overlap: no side of either has the other wholly beyond it. */
export function touches(h: Pt[], r: Rect): boolean {
  if (!h.length) return false;
  const xs = h.map(p => p[0]), ys = h.map(p => p[1]);
  if (Math.max(...xs) < r[0] || Math.min(...xs) > r[2] || Math.max(...ys) < r[1] || Math.min(...ys) > r[3]) return false;
  return h.length < 3 || !h.some((a, i) => corners(r).every(c => turnOf(a, h[(i + 1) % h.length], c) < 0));
}
/** Whether a convex outline goes all round a rectangle. */
export const around = (h: Pt[], r: Rect) => h.length > 2 && corners(r).every(c => h.every((a, i) => turnOf(a, h[(i + 1) % h.length], c) >= 0));
/** What a marquee takes of something made of these outlines: it if any is touched, unless the marquee was drawn within one, as on a floor to have what stands on it. */
export const takes = (hulls: Pt[][], r: Rect) => hulls.some(h => touches(h, r)) && !hulls.some(h => around(h, r));

type Wheel = { deltaX: number; deltaY: number; deltaMode: number; timeStamp: number; wheelDeltaY?: number };
/** Tells a mouse's wheel from a trackpad. What a gesture began as it stays, so a fast flick on a trackpad isn't taken for a wheel partway. */
export class WheelKind {
  private last = -Infinity; private was = false;
  mouse(e: Wheel): boolean {
    if (e.timeStamp - this.last > 200) {
      // Trackpads report three to the pixel; wheels in notches of 120.
      const n = e.wheelDeltaY;
      this.was = e.deltaMode === 1 || !e.deltaX && (n === undefined ? Math.abs(e.deltaY) >= 50 && Number.isInteger(e.deltaY) : n !== 0 && n % 120 === 0 && Math.abs(n + 3 * e.deltaY) > 0.5);
    }
    this.last = e.timeStamp;
    return this.was;
  }
}
