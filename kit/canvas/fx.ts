// Things that happen for a moment and are gone. All times are in seconds.
import { replaying } from '../../shared/client/replay.ts';
import { still } from './motion.ts';
import { BODY, label, type Ink } from './text.ts';

/** Where a spot in the world is on screen, and how many pixels a unit is there. Nothing if it can't be seen. */
export type Project = (x: number, y: number, z: number) => { x: number; y: number; k: number } | null;
const clock = () => performance.now() / 1000;

/** Shakes the picture, unless asked to keep still. */
export class Shake {
  left = 0;
  private fade: number;
  constructor(fade = 1) { this.fade = fade; }
  /** A harder knock beats a softer one still going. */
  hit(n: number) { if (!still() && !replaying()) this.left = Math.max(this.left, n); }
  stop() { this.left = 0; }
  /** Call once a frame. Gives back how far to move what is drawn, up to half of `size` each way at full strength. */
  step(dt: number, size = 1) {
    this.left = still() ? 0 : Math.max(0, this.left - dt * this.fade);
    const j = () => (Math.random() - 0.5) * this.left * size;
    return { x: j(), y: j(), z: j() };
  }
}

export type Bit<T = unknown> = {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  /** Size, how much bigger it ends up, and how much of it shows at the start. */
  r: number; grow: number; a: number;
  c: string; age: number; life: number;
  /** Pulls it down: against `z`, or along `y` in a world seen from the side (`fall: 'y'`). */
  gravity: number; drag: number;
  more?: T;
};
/** Dust, sparks and chips. Past `max` the oldest go. `floor` keeps `z` from going under the ground. */
export class Particles<T = unknown> {
  bits: Bit<T>[] = [];
  private o: { max: number; calm: number; floor: boolean; fall: 'y' | 'z' };
  /** `calm` is the most a burst may have for someone who asked for less motion. */
  constructor(o: { max?: number; calm?: number; floor?: boolean; fall?: 'y' | 'z' } = {}) { this.o = { max: 240, calm: 0, floor: false, fall: 'z', ...o }; }
  add(b: Partial<Bit<T>> & { x: number; y: number }) {
    if (replaying()) return;
    this.bits.push({ z: 0, vx: 0, vy: 0, vz: 0, r: 0.1, grow: 0, a: 1, c: '#fff', age: 0, life: 0.6, gravity: 0, drag: 0, ...b });
    if (this.bits.length > this.o.max) this.bits.splice(0, this.bits.length - this.o.max);
  }
  /** Flung out every way at up to `speed`, with `up` thrown in. Sizes and lives vary about what is given. */
  burst(p: { x: number; y: number; z?: number }, n: number, colors: readonly string[], o: { speed?: number; up?: number } & Partial<Pick<Bit<T>, 'r' | 'grow' | 'life' | 'gravity' | 'drag' | 'a' | 'more'>> = {}) {
    const { speed = 4, up = 0, r = 0.1, life = 0.6, ...rest } = o;
    if (still()) n = Math.min(n, this.o.calm);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random() * 0.7);
      this.add({ ...rest, x: p.x, y: p.y, z: p.z ?? 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: up * (0.4 + Math.random() * 0.6), r: r * (0.6 + Math.random() * 0.8), life: life * (0.6 + Math.random() * 0.6), c: colors[i % colors.length] });
    }
  }
  step(dt: number) {
    let n = 0;
    for (const b of this.bits) {
      b.age += dt;
      if (b.age >= b.life) continue;
      const slow = Math.max(0, 1 - b.drag * dt);
      b.vx *= slow; b.vy *= slow; b.vz *= slow;
      if (this.o.fall === 'z') b.vz -= b.gravity * dt; else b.vy += b.gravity * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (this.o.floor && b.z < 0) b.z = 0;
      this.bits[n++] = b;
    }
    this.bits.length = n;
  }
  /** How big and how clear it is just now. */
  static look(b: Bit) { const u = b.age / b.life; return { r: b.r + b.grow * u, a: b.a * (1 - u) }; }
  /** As dots. Games that sort by depth, or draw something else, can go over `bits` instead. */
  draw(g: CanvasRenderingContext2D, at: Project) {
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
    for (const b of this.bits) {
      const p = at(b.x, b.y, b.z), l = Particles.look(b);
      if (!p) continue;
      g.globalAlpha = l.a; g.fillStyle = b.c; g.beginPath(); g.arc(p.x, p.y, Math.max(0.5, l.r * p.k), 0, 7); g.fill();
    }
    g.restore();
  }
  clear() { this.bits = []; }
}

type Float = { text: string; x: number; y: number; z: number; color: string; size: number; at: number; secs: number };
/** Words that float up from somewhere. Several at once in one place stack up. */
export class Floats {
  list: Float[] = [];
  private o: { max: number; secs: number; rise: number; size: number; stack: number };
  /** `size` and `rise` are in world units, and so is how close two must be to stack (`stack`, 0 for never). */
  constructor(o: { max?: number; secs?: number; rise?: number; size?: number; stack?: number } = {}) { this.o = { max: 24, secs: 1.1, rise: 1, size: 0.6, stack: 0, ...o }; }
  add(text: string, x: number, y: number, o: { z?: number; color?: string; size?: number; secs?: number; at?: number } = {}) {
    if (replaying()) return;
    let z = o.z ?? 0;
    const at = o.at ?? clock(), size = o.size ?? 1;
    if (this.o.stack) for (const f of this.list) if (at - f.at < 0.5 && Math.abs(f.x - x) < this.o.stack && Math.abs(f.y - y) < this.o.stack && Math.abs(f.z - z) < this.o.size) z = f.z + this.o.size * 1.2;
    this.list.push({ text, x, y, z, color: o.color ?? '#fff', size, at, secs: o.secs ?? this.o.secs });
    if (this.list.length > this.o.max) this.list.shift();
  }
  /** In pixels no smaller than `min` and no bigger than `max`. */
  draw(g: CanvasRenderingContext2D, at: Project, now: number, o: Ink & { min?: number; max?: number } = {}) {
    const { min = 12, max = Infinity, ...ink } = o;
    this.list = this.list.filter(f => now - f.at < f.secs);
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
    for (const f of this.list) {
      const u = Math.max(0, (now - f.at) / f.secs), p = at(f.x, f.y, f.z + (still() ? 0 : u * this.o.rise));
      if (!p) continue;
      g.globalAlpha = Math.min(1, (1 - u) * 2.5);
      label(g, f.text, p.x, p.y, Math.min(max, Math.max(min, p.k * this.o.size * f.size)), { color: f.color, ...ink });
    }
    g.restore();
  }
  clear() { this.list = []; }
}

/** One big line of words at a time, with a smaller one under it. Draw it yourself, or put it on the page. */
export class Flash {
  text = ''; sub = ''; color = '#fff';
  private from = -9; private until = -9;
  say(text: string, sub = '', color = '#fff', secs = 1.6, at = clock()) { if (replaying()) return; this.text = text; this.sub = sub; this.color = color; this.from = at; this.until = at + secs; }
  stop() { this.until = -9; }
  on(now = clock()) { return now < this.until; }
  /** A little bigger as it appears. 1 for anyone who asked for less motion. */
  pop(now = clock()) { return still() ? 1 : 1 + Math.max(0, 0.25 - (now - this.from)); }
  /** In the middle of a line at x, y, in pixels. */
  draw(g: CanvasRenderingContext2D, x: number, y: number, px: number, now: number, ink: Ink = {}) {
    if (!this.on(now)) return;
    label(g, this.text, x, y, px * this.pop(now), { color: this.color, ...ink });
    if (this.sub) label(g, this.sub, x, y + px * 0.85, px * 0.45, { ...ink, color: '#fff', font: BODY });
  }
}
