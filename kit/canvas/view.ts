import { ease } from './smooth.ts';

export type Point = { x: number; y: number };
export type Box = { x: number; y: number; w: number; h: number };
/** A way to see a flat world: units to pixels, where its 0,0 lands, and whether it is turned a quarter clockwise. */
export class View {
  readonly k: number; readonly x: number; readonly y: number; readonly turned: boolean;
  constructor(k: number, x: number, y: number, turned = false) { this.k = k; this.x = x; this.y = y; this.turned = turned; }
  /** Draws in world units from now on. */
  apply(g: CanvasRenderingContext2D, off: Point = { x: 0, y: 0 }) {
    const { k, x, y } = this;
    if (this.turned) g.setTransform(0, k, -k, 0, x + off.x, y + off.y); else g.setTransform(k, 0, 0, k, x + off.x, y + off.y);
  }
  /** World to pixels. `z` lifts it up the screen, whichever way the world is turned. */
  at = (x: number, y: number, z = 0) => (this.turned ? { x: this.x - y * this.k, y: this.y + (x - z) * this.k, k: this.k } : { x: this.x + x * this.k, y: this.y + (y - z) * this.k, k: this.k });
  /** Pixels to world. */
  world = (p: Point): Point => { const x = (p.x - this.x) / this.k, y = (p.y - this.y) / this.k; return this.turned ? { x: y, y: -x } : { x, y }; };
}

type Edges = { top?: number; right?: number; bottom?: number; left?: number };
/**
 * The whole of a world, as big as fits and in the middle of what is left. `room` is kept clear around it in world units, and `px`
 * in pixels. `turn` may lay it on its side when that shows it that much bigger, such as 1.15.
 */
export function fitWorld(size: { w: number; h: number }, box: Box, o: { room?: number | Edges; px?: Edges; turn?: number; most?: number } = {}) {
  const r = typeof o.room === 'number' ? { top: o.room, right: o.room, bottom: o.room, left: o.room } : { top: 0, right: 0, bottom: 0, left: 0, ...o.room };
  const p = { top: 0, right: 0, bottom: 0, left: 0, ...o.px }, w = size.w - p.left - p.right, h = size.h - p.top - p.bottom;
  const scale = (bw: number, bh: number) => Math.max(0.001, Math.min(w / (bw + r.left + r.right), h / (bh + r.top + r.bottom), o.most ?? Infinity));
  const turned = !!o.turn && scale(box.h, box.w) > scale(box.w, box.h) * o.turn, [bw, bh] = turned ? [box.h, box.w] : [box.w, box.h], k = scale(bw, bh);
  const left = p.left + (w - (bw + r.left + r.right) * k) / 2 + r.left * k, top = p.top + (h - (bh + r.top + r.bottom) * k) / 2 + r.top * k;
  return turned ? new View(k, left + (box.y + box.h) * k, top - box.x * k, true) : new View(k, left - box.x * k, top - box.y * k);
}

/** Follows something about. Works for any axes: give `follow` only what moves. */
export class Camera {
  x = 0; y = 0; k = 1;
  private set = false;
  /** The next `follow` goes straight there. */
  cut() { this.set = false; }
  /** `rate` is how tightly it keeps up, or one for each axis. Past `jump` away it cuts instead. */
  follow(to: { x: number; y: number; k?: number }, dt: number, o: { rate?: number | { x: number; y: number }; zoom?: number; jump?: number } = {}) {
    const r = o.rate ?? 8, k = to.k ?? this.k;
    if (!this.set || Math.hypot(to.x - this.x, to.y - this.y) > (o.jump ?? Infinity)) { this.x = to.x; this.y = to.y; this.k = k; this.set = true; return this; }
    this.x += (to.x - this.x) * ease(typeof r === 'number' ? r : r.x, dt); this.y += (to.y - this.y) * ease(typeof r === 'number' ? r : r.y, dt);
    this.k += (k - this.k) * ease(o.zoom ?? 5, dt);
    return this;
  }
  /** Seen with the camera in the middle of the screen. */
  view(size: { w: number; h: number }) { return new View(this.k, size.w / 2 - this.x * this.k, size.h / 2 - this.y * this.k); }
}
/** A spot ahead of something moving, up to `most` away, for a camera to look at. */
export function ahead(p: { x: number; y: number; vx: number; vy: number }, secs: number, most = Infinity): Point {
  const d = Math.hypot(p.vx, p.vy) * secs, f = d > most ? most / d : 1;
  return { x: p.x + p.vx * secs * f, y: p.y + p.vy * secs * f };
}
/** Keeps a camera from showing what is outside a world. One that fits whole is put in the middle. */
export function within(at: Point, size: { w: number; h: number }, k: number, box: Box): Point {
  const one = (v: number, view: number, lo: number, len: number) => (len * k <= view + 1 ? lo + len / 2 : Math.min(lo + len - view / k / 2, Math.max(lo + view / k / 2, v)));
  return { x: one(at.x, size.w, box.x, box.w), y: one(at.y, size.h, box.y, box.h) };
}
