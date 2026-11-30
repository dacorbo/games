// Draws a hole. Coordinates are the level's own; the caller sets the scale.
import { hash, pen, shade } from '../../shared/client/draw.ts';
import type { Level, Part, Shape, Zone } from './level.ts';
import * as P from './physics.ts';

const INK = '#2b2118';
type Theme = { floor: string; stripe: string; rail: string; block: string; sand: string };
const THEMES: Record<Level['theme'], Theme> = {
  meadow: { floor: '#7cc255', stripe: '#86cc5e', rail: '#f4ead2', block: '#c98a4b', sand: '#ecd59a' },
  desert: { floor: '#b5b556', stripe: '#bfbf60', rail: '#e8744f', block: '#b3553a', sand: '#f3dca0' },
  ice: { floor: '#79b8ab', stripe: '#84c2b5', rail: '#ffffff', block: '#6f93b8', sand: '#e8e2cf' },
  candy: { floor: '#f09ab5', stripe: '#f4a6bf', rail: '#fff3d6', block: '#8e6bc4', sand: '#f8dd9c' },
  night: { floor: '#3f7f78', stripe: '#46887f', rail: '#f0c85a', block: '#4b4a86', sand: '#c9b88a' },
};
export const trace = (shapes: readonly Shape[]) => {
  const p = new Path2D();
  for (const s of shapes) { s.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); p.closePath(); }
  return p;
};
const lie = (z: Zone) => { const xs = z.area.map(p => p[0]), ys = z.area.map(p => p[1]); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; };

/** Everything that never changes while the hole is played. */
export function paintCourse(g: CanvasRenderingContext2D, c: P.Course) {
  const t = THEMES[c.level.theme], { disc, ring } = pen(g), green = trace(c.green);
  g.lineJoin = g.lineCap = 'round';
  const rails = railPath(c);
  g.save(); g.translate(0.12, 0.4); g.fillStyle = g.strokeStyle = '#0003'; g.lineWidth = 0.5; g.fill(green); g.stroke(rails); g.restore();

  g.save(); g.clip(green);
  g.fillStyle = t.floor; g.fill(green);
  g.fillStyle = t.stripe;
  for (let x = Math.floor(c.min[0]); x < c.max[0]; x += 2) g.fillRect(x, c.min[1], 1, c.max[1] - c.min[1]);
  for (const z of c.zones) zone(g, z, t);
  // The tee mat.
  const [tx, ty] = c.level.tee;
  g.fillStyle = '#0002'; g.beginPath(); g.roundRect(tx - 0.7, ty - 0.7, 1.4, 1.4, 0.25); g.fill();
  ring(tx, ty, 0.34, '#fff8', 0.05);
  for (const p of c.parts) {
    if (p.kind === 'burrow') {
      disc(p.from[0], p.from[1], 0.58, '#8a5a33'); disc(p.from[0], p.from[1], 0.48, '#4a2c17'); disc(p.from[0], p.from[1] + 0.06, 0.38, '#1c0f07');
      disc(p.to[0], p.to[1], 0.5, '#8a5a3399'); ring(p.to[0], p.to[1], 0.36, '#4a2c1788', 0.06);
    } else if (p.kind === 'gopher') { disc(p.at[0], p.at[1], 0.52, '#8a5a33'); disc(p.at[0], p.at[1], 0.4, '#4a2c17'); }
  }
  const [cx, cy] = c.level.cup;
  disc(cx, cy, P.CUP + 0.09, '#ffffff55'); disc(cx, cy, P.CUP, '#16120e'); disc(cx, cy + 0.07, P.CUP - 0.08, '#2c241c');
  // Rails throw a little shade on the floor.
  g.translate(0.06, 0.14); g.strokeStyle = '#0003'; g.lineWidth = P.RAIL * 2; g.stroke(rails);
  g.restore();

  const blocks = trace(c.blocks);
  g.save(); g.clip(green); g.fillStyle = t.block; g.fill(blocks); g.restore();
}
const paths = new WeakMap<P.Course, Path2D>();
function railPath(c: P.Course) {
  let p = paths.get(c);
  if (!p) { paths.set(c, (p = new Path2D())); for (const s of c.rails) { p.moveTo(s.ax, s.ay); p.lineTo(s.bx, s.by); } }
  return p;
}
export function paintRails(g: CanvasRenderingContext2D, c: P.Course) {
  const rails = railPath(c);
  g.lineJoin = g.lineCap = 'round';
  g.strokeStyle = INK; g.lineWidth = P.RAIL * 2 + 0.1; g.stroke(rails);
  g.strokeStyle = THEMES[c.level.theme].rail; g.lineWidth = P.RAIL * 2 - 0.04; g.stroke(rails);
}

function zone(g: CanvasRenderingContext2D, z: Zone, t: Theme) {
  const { disc, line } = pen(g), path = trace([z.area]), { x0, x1, y0, y1 } = lie(z);
  if (z.kind === 'sand') {
    g.fillStyle = t.sand; g.fill(path); g.strokeStyle = shade(t.sand, -0.18); g.lineWidth = 0.1; g.stroke(path);
    g.save(); g.clip(path);
    const n = (x1 - x0) * (y1 - y0) * 5;
    for (let i = 0; i < n; i++) disc(x0 + hash(i) * (x1 - x0), y0 + hash(i + 500) * (y1 - y0), 0.035, shade(t.sand, -0.22));
    g.restore();
  } else if (z.kind === 'water') {
    g.fillStyle = '#3f9fd8'; g.fill(path); g.strokeStyle = '#d9f1fb'; g.lineWidth = 0.1; g.stroke(path);
  } else if (z.kind === 'ice') {
    g.fillStyle = '#d4f0f8'; g.fill(path);
    g.save(); g.clip(path);
    for (let i = 0; i < (x1 - x0) * (y1 - y0) / 4; i++) { const x = x0 + hash(i) * (x1 - x0), y = y0 + hash(i + 77) * (y1 - y0); line(x, y, x + 0.7, y - 0.4, '#fff', 0.06); }
    g.restore();
  } else if (z.kind === 'slope') {
    const l = Math.hypot(...z.dir), mx = (x0 + x1) / 2, my = (y0 + y1) / 2, w = (x1 - x0) / 2 * z.dir[0] / l, h = (y1 - y0) / 2 * z.dir[1] / l;
    const fade = g.createLinearGradient(mx - w, my - h, mx + w, my + h);
    fade.addColorStop(0, '#fff6'); fade.addColorStop(1, '#0005'); g.fillStyle = fade; g.fill(path);
  } else { g.fillStyle = '#f7c531'; g.fill(path); g.strokeStyle = INK; g.lineWidth = 0.08; g.stroke(path); }
}

/** Ground that moves: chevrons and ripples. Goes under the balls. */
export function paintGround(g: CanvasRenderingContext2D, c: P.Course, now: number) {
  for (const z of c.zones) {
    const { x0, x1, y0, y1 } = lie(z);
    if (z.kind === 'water') {
      g.save(); g.clip(trace([z.area])); g.strokeStyle = '#fff6'; g.lineWidth = 0.07; g.lineCap = 'round';
      for (let i = 0; i < (x1 - x0) * (y1 - y0) / 1.4; i++) {
        const x = x0 + hash(i) * (x1 - x0) + Math.sin(now + i) * 0.12, y = y0 + hash(i + 41) * (y1 - y0);
        g.beginPath(); g.moveTo(x - 0.25, y); g.quadraticCurveTo(x, y - 0.14, x + 0.25, y); g.stroke();
      }
      g.restore();
    } else if (z.kind === 'slope' || z.kind === 'boost') {
      const fast = z.kind === 'boost', l = Math.hypot(...z.dir), ux = z.dir[0] / l, uy = z.dir[1] / l, gap = fast ? 0.8 : 1.3;
      const slide = (now * (fast ? 2.4 : 0.5)) % gap, s = fast ? 0.24 : 0.2;
      g.save(); g.clip(trace([z.area])); g.strokeStyle = fast ? '#a0491c' : '#fff8'; g.lineWidth = fast ? 0.13 : 0.09; g.lineCap = g.lineJoin = 'round';
      for (let i = Math.floor(x0 - gap); i * gap < x1 + gap; i++) for (let j = Math.floor(y0 - gap); j * gap < y1 + gap; j++) {
        const x = i * gap + ux * slide, y = j * gap + uy * slide;
        g.beginPath(); g.moveTo(x - ux * s - uy * s, y - uy * s + ux * s); g.lineTo(x, y); g.lineTo(x - ux * s + uy * s, y - uy * s - ux * s); g.stroke();
      }
      g.restore();
    }
  }
}

/** Turns what is drawn next upright about a point, when the whole board is on its side. */
export const upright = (g: CanvasRenderingContext2D, x: number, y: number, turned: boolean) => { if (turned) { g.translate(x, y); g.rotate(-Math.PI / 2); g.translate(-x, -y); } };

/** Solid moving things. Goes over the balls that have stopped in the cup, under names. */
export function paintPart(g: CanvasRenderingContext2D, p: Part, t: number, now: number, hitAt: number, gone: boolean, turned: boolean) {
  const { disc, ring, line, pill } = pen(g);
  const bar = (c1: string, c2: string) => {
    for (const b of P.bars(p, t)) {
      line(b.ax + 0.06, b.ay + 0.16, b.bx + 0.06, b.by + 0.16, '#0003', P.BAR * 2);
      line(b.ax, b.ay, b.bx, b.by, INK, P.BAR * 2 + 0.1); line(b.ax, b.ay, b.bx, b.by, c1, P.BAR * 2 - 0.02);
      g.lineCap = 'butt'; g.setLineDash([0.32, 0.32]); line(b.ax, b.ay, b.bx, b.by, c2, P.BAR * 2 - 0.02); g.setLineDash([]); g.lineCap = 'round';
    }
  };
  g.lineCap = 'round';
  if (p.kind === 'spinner') { bar('#fff3d6', '#e2402b'); disc(p.at[0], p.at[1], 0.36, INK); disc(p.at[0], p.at[1], 0.28, '#f7c531'); disc(p.at[0], p.at[1], 0.1, INK); }
  else if (p.kind === 'mover') { line(p.from[0], p.from[1], p.to[0], p.to[1], '#0002', 0.1); bar('#f7c531', '#2b2118'); }
  else if (p.kind === 'bumper') {
    const pop = Math.max(0, 1 - (now - hitAt) * 5), r = p.r * (1 + pop * 0.14);
    disc(p.at[0] + 0.06, p.at[1] + 0.18, r, '#0003'); disc(p.at[0], p.at[1], r, INK); disc(p.at[0], p.at[1], r - 0.06, '#e2402b'); ring(...p.at, r * 0.62, '#fff6e0', r * 0.24);
    disc(p.at[0], p.at[1], r * 0.36, pop ? '#fff6b0' : '#f7c531');
  } else if (p.kind === 'goody' && !gone) {
    const [x, y] = p.at;
    g.save(); upright(g, x, y, turned); g.translate(x, y + Math.sin(now * 3 + x) * 0.07); g.rotate(Math.sin(now * 2 + y) * 0.12);
    pill(-0.32, -0.28, 0.64, 0.6, 0.08, '#fff6e0', INK, 0.06);
    g.fillStyle = '#8e4fd0'; g.fillRect(-0.09, -0.26, 0.18, 0.56); g.fillRect(-0.3, -0.06, 0.6, 0.15);
    ring(-0.11, -0.36, 0.1, '#8e4fd0', 0.07); ring(0.11, -0.36, 0.1, '#8e4fd0', 0.07);
    g.restore();
  } else if (p.kind === 'gopher') {
    const [x, y] = p.at;
    if (!P.gopherUp(p, t)) {
      // Two eyes peer out of the dark just before it pops up.
      if (P.gopherUp(p, t + 0.5)) { disc(x - 0.12, y, 0.07, '#fff'); disc(x + 0.12, y, 0.07, '#fff'); }
      return;
    }
    g.save(); upright(g, x, y, turned);
    const look = Math.sin(now * 1.7 + x) * 0.04;
    for (const s of [-1, 1]) disc(x + s * 0.28, y - 0.3, 0.12, INK), disc(x + s * 0.28, y - 0.3, 0.07, '#c98a5a');
    disc(x, y, P.GOPHER, INK); disc(x, y, P.GOPHER - 0.05, '#a9703f');
    g.fillStyle = '#e4c195'; g.beginPath(); g.ellipse(x, y + 0.14, 0.23, 0.18, 0, 0, 7); g.fill();
    for (const s of [-1, 1]) { disc(x + s * 0.15, y - 0.11, 0.09, '#fff'); disc(x + s * 0.15 + look, y - 0.1, 0.05, INK); }
    g.fillStyle = INK; g.beginPath(); g.ellipse(x, y + 0.04, 0.08, 0.055, 0, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.fillRect(x - 0.08, y + 0.13, 0.07, 0.13); g.fillRect(x + 0.01, y + 0.13, 0.07, 0.13);
    g.restore();
  }
}
/** The flag. It leans out of the way when a ball is close. */
export function paintFlag(g: CanvasRenderingContext2D, [x, y]: readonly [number, number], now: number, near: number, turned: boolean) {
  const { line } = pen(g);
  g.save(); g.globalAlpha = near < 1 ? 0.45 : 1; upright(g, x, y, turned); g.translate(x, y); g.lineCap = 'round'; g.lineJoin = 'round';
  line(0, 0, 0.5, 0.2, '#0003', 0.08); line(0, 0, 0, -1.7, INK, 0.12); line(0, 0, 0, -1.7, '#fff6e0', 0.05);
  const w = Math.sin(now * 4) * 0.07;
  g.beginPath(); g.moveTo(0.04, -1.7); g.quadraticCurveTo(0.5, -1.72 + w, 1, -1.38 - w); g.quadraticCurveTo(0.5, -1.2 + w, 0.04, -1.05); g.closePath();
  g.fillStyle = '#e2402b'; g.fill(); g.strokeStyle = INK; g.lineWidth = 0.06; g.stroke();
  g.restore();
}
