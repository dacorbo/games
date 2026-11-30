import * as G from './rules.ts';
import { pen, shade } from '../../shared/client/draw.ts';

export const INK = '#1a1626', PAPER = '#f3e3c0', LAMP = '#ffc861';
export const TINT = ['#6f8dff', '#e8574a', '#d9a94e', '#6cc2a1'];
const PATHS = [
  'M12 2C8 9 5 12 5 16a7 7 0 0 0 14 0c0-4-3-7-7-14z',
  'M12 2l2.6 2.2 3.4-.4.9 3.3 3 1.7-1.2 3.2 1.2 3.2-3 1.7-.9 3.3-3.4-.4L12 22l-2.6-2.2-3.4.4-.9-3.3-3-1.7L3.300 12 2.100 8.800l3-1.700.9-3.300 3.400.4z',
  'M12 11C8 4 2 4 2 10s6 5 10 2c4 3 10 4 10-2s-6-6-10 1zM10 12l-4 9h4l2-5 2 5h4l-4-9z',
  'M11 3h2v3h7v2h-1l3 7h-8l3-7h-4v10h4v2H7v-2h4V8H7l3 7H2l3-7H4V6h7z',
];
export const FEATHER = 'M21 2C10 2 4 9 6 17l-4 4 2 1 4-4c8 1 14-6 13-16z';
export const svg = (path: string, color: string) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="${color}" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round" d="${path}"/></svg>`;
export const stationSvg = (i: number) => svg(PATHS[i], TINT[i]);
const shapes = new Map<string, Path2D>();
export function glyph(g: CanvasRenderingContext2D, path: string, x: number, y: number, size: number, color: string) {
  let p = shapes.get(path);
  if (!p) shapes.set(path, (p = new Path2D(path)));
  g.save(); g.translate(x - size / 2, y - size / 2); g.scale(size / 24, size / 24);
  g.fillStyle = color; g.fill(p); g.strokeStyle = INK; g.lineWidth = 1.5; g.lineJoin = 'round'; g.stroke(p);
  g.restore();
}
export const icon = (g: CanvasRenderingContext2D, i: number, x: number, y: number, size: number, dim = false) => glyph(g, PATHS[i], x, y, size, dim ? '#5b5266' : TINT[i]);

/** The loft, without anything that moves. */
export function paintRoom(g: CanvasRenderingContext2D) {
  const { box, disc, pill, ring } = pen(g);
  pill(-0.3, -0.5, G.W + 0.6, G.H + 0.8, 0.5, '#150f1d');
  box(0, 0, G.W, G.H, '#7a4d39');
  for (let i = 0; i < 12; i++) {
    const y = 1 + i * 0.75;
    box(0, y, G.W, 0.72, i % 2 ? '#83543d' : '#8a5a42');
    for (let j = 0; j < 4; j++) box(((i * 3.7 + j * 5) % G.W), y, 0.04, 0.72, '#5e3a2c');
  }
  // Back wall, with pigeonholes along it.
  box(0, -0.2, G.W, 1.2, '#3a2b4c'); box(0, 0.92, G.W, 0.1, '#21172e');
  for (let i = 0; i < 22; i++) {
    if (Math.abs(i - 10.5) < 2.5) continue;
    pill(0.25 + i * 0.8, 0.02, 0.62, 0.74, 0.06, '#241a33');
    if ((i * 7) % 5 < 3) { box(0.35 + i * 0.8, 0.4, 0.42, 0.28, '#d8c6a0'); box(0.35 + i * 0.8, 0.4, 0.42, 0.06, '#b09a70'); }
  }
  const glow = g.createRadialGradient(9, 4.7, 0.4, 9, 4.7, 4.2);
  glow.addColorStop(0, '#ffd98577'); glow.addColorStop(1, '#ffd98500');
  g.fillStyle = glow; g.fillRect(4, 1, 10, 9);
  // The cage, in the middle of the back wall.
  g.strokeStyle = '#b9a98c'; g.lineWidth = 0.07;
  g.beginPath(); g.arc(9, 1.1, 1.15, Math.PI, 0); g.lineTo(10.15, 2.1); g.lineTo(7.85, 2.1); g.closePath(); g.fillStyle = '#1d152b'; g.fill(); g.stroke();
  // The grilling stool.
  disc(9, 5.15, 0.62, '#0004'); box(8.65, 4.9, 0.12, 0.55, INK); box(9.23, 4.9, 0.12, 0.55, INK);
  pill(8.45, 4.62, 1.1, 0.4, 0.2, '#b8332e', INK, 0.07);
  // In-tray and window.
  pill(0.15, 4.1, 1.15, 1.9, 0.15, '#59402f', INK, 0.08); pill(0.3, 4.28, 0.85, 1.5, 0.1, '#392719');
  pill(16.75, 3.5, 1.45, 3, 0.15, '#4b3a5e', INK, 0.08); pill(16.95, 3.72, 1.1, 2.56, 0.1, '#16254a');
  disc(17.55, 4.25, 0.3, '#f6e7b4'); disc(17.42, 4.18, 0.27, '#16254a');
  ring(9, 1.1, 0.2, '#b9a98c', 0.07);
  G.TITLES.forEach((_, i) => {
    const [x, y] = G.SPOTS[i];
    box(x - 0.95, y + 0.3, 1.9, 0.45, '#2a1b16');
    pill(x - 0.95, y - 0.5, 1.9, 1, 0.14, '#a8734a', INK, 0.08);
    pill(x - 0.83, y - 0.4, 1.66, 0.72, 0.1, '#bd8757');
    icon(g, i, x - 0.48, y - 0.08, 0.72);
  });
}
/** Where the vote lines are, while someone is on the stool. */
export function paintVote(g: CanvasRenderingContext2D) {
  g.fillStyle = '#d9382b55'; g.fillRect(0, 1.02, 7, G.H - 1.02);
  g.fillStyle = '#39b48455'; g.fillRect(11, 1.02, 7, G.H - 1.02);
  g.strokeStyle = '#fff8'; g.lineWidth = 0.08; g.setLineDash([0.35, 0.25]);
  for (const x of [7, 11]) { g.beginPath(); g.moveTo(x, 1.1); g.lineTo(x, G.H); g.stroke(); }
  g.setLineDash([]);
}
/** The cat outside gets closer with every strike. */
export function paintCat(g: CanvasRenderingContext2D, close: number, now: number) {
  const { disc } = pen(g), r = 0.12 + close * 0.42, x = 17.5, y = 6.05 - r * 1.1;
  g.save(); g.beginPath(); g.rect(16.95, 3.72, 1.1, 2.56); g.clip();
  g.fillStyle = '#05070f';
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(x + s * r, y); g.lineTo(x + s * r * 0.95, y - r * 1.5); g.lineTo(x + s * r * 0.2, y - r * 0.8); g.fill(); }
  disc(x, y, r, '#05070f'); disc(x, y + r * 1.4, r * 1.2, '#05070f');
  if (now % 4 > 0.16) for (const s of [-1, 1]) { disc(x + s * r * 0.42, y - r * 0.05, r * 0.24, '#e9f25c'); g.fillStyle = '#05070f'; g.fillRect(x + s * r * 0.42 - r * 0.05, y - r * 0.27, r * 0.1, r * 0.44); }
  g.restore();
}
export function paintLetter(g: CanvasRenderingContext2D, x: number, y: number, done: number, small = 1) {
  const { pill, line, disc } = pen(g), w = 0.62 * small, h = 0.42 * small;
  pill(x - w / 2, y - h / 2, w, h, 0.05, PAPER, INK, 0.05);
  line(x - w / 2, y - h / 2, x, y + h * 0.12, INK, 0.035); line(x + w / 2, y - h / 2, x, y + h * 0.12, INK, 0.035);
  if (done === G.STEPS) disc(x, y + 0.04, 0.1 * small, TINT[1]);
}
export type Pose = { x: number; y: number; face: number; step: number; peck: number; wipe: boolean; look: [number, number] | null; now: number };
export function paintPigeon(g: CanvasRenderingContext2D, color: string, p: Pose) {
  const { disc } = pen(g), dark = shade(color, -0.35);
  g.save(); g.translate(p.x, p.y);
  g.fillStyle = '#0005'; g.beginPath(); g.ellipse(0, 0.42, 0.45, 0.14, 0, 0, 7); g.fill();
  const bob = Math.abs(Math.sin(p.step)) * 0.07;
  g.scale(p.face, 1);
  g.strokeStyle = '#ff8f5a'; g.lineWidth = 0.08; g.lineCap = 'round';
  for (const s of [-1, 1]) { const k = Math.sin(p.step + (s > 0 ? Math.PI : 0)) * 0.12; g.beginPath(); g.moveTo(s * 0.1, 0.2); g.lineTo(s * 0.1 + k, 0.42); g.lineTo(s * 0.1 + k + 0.1, 0.42); g.stroke(); }
  g.translate(0, -bob); g.lineJoin = 'round'; g.lineWidth = 0.07; g.strokeStyle = INK;
  // Tail and body.
  g.fillStyle = dark; g.beginPath(); g.moveTo(-0.3, -0.05); g.lineTo(-0.72, 0.12); g.lineTo(-0.62, 0.3); g.lineTo(-0.2, 0.22); g.closePath(); g.stroke(); g.fill();
  g.fillStyle = color; g.beginPath(); g.ellipse(-0.02, 0.02, 0.43, 0.3, -0.25, 0, 7); g.stroke(); g.fill();
  // Neck and head, dipping when at work.
  const dip = p.peck * 0.16, hx = 0.3 + dip * 0.5 + Math.sin(p.step) * 0.03, hy = -0.4 + dip;
  g.beginPath(); g.moveTo(-0.02, -0.16); g.quadraticCurveTo(0.08, hy, hx - 0.12, hy - 0.1); g.lineTo(hx + 0.12, hy + 0.1); g.quadraticCurveTo(0.42, -0.05, 0.34, 0.1); g.stroke(); g.fill();
  disc(hx, hy, 0.21 + 0.035, INK); disc(hx, hy, 0.21, color);
  g.fillStyle = '#43d0a8'; g.beginPath(); g.ellipse(0.24, -0.16 + dip * 0.4, 0.17, 0.07, -0.4, 0, 7); g.fill();
  g.fillStyle = '#c172e8'; g.beginPath(); g.ellipse(0.26, -0.07 + dip * 0.3, 0.17, 0.05, -0.4, 0, 7); g.fill();
  g.fillStyle = '#f2b84b'; g.beginPath(); g.moveTo(hx + 0.16, hy - 0.04); g.lineTo(hx + 0.4, hy + 0.06); g.lineTo(hx + 0.15, hy + 0.12); g.closePath(); g.stroke(); g.fill();
  disc(hx + 0.06, hy - 0.04, 0.1, '#fff');
  const [lx, ly] = p.look ? [p.look[0] * p.face, p.look[1]] : [1, 0];
  disc(hx + 0.06 + lx * 0.045, hy - 0.04 + ly * 0.045, 0.05, INK);
  // Postal cap and wing.
  g.fillStyle = '#2b3566'; g.beginPath(); g.moveTo(hx - 0.22, hy - 0.11); g.quadraticCurveTo(hx - 0.18, hy - 0.36, hx + 0.06, hy - 0.34); g.lineTo(hx + 0.16, hy - 0.15); g.closePath(); g.lineWidth = 0.05; g.stroke(); g.fill();
  g.fillStyle = LAMP; g.fillRect(hx - 0.21, hy - 0.16, 0.42, 0.06);
  g.fillStyle = dark; g.lineWidth = 0.045;
  const flap = p.wipe ? Math.sin(p.now * 18) * 0.4 : 0;
  g.save(); g.translate(0.08, 0); g.rotate(flap); g.beginPath(); g.ellipse(-0.18, 0.06, 0.28, 0.16, 0.25, 0, 7); g.stroke(); g.fill(); g.restore();
  g.restore();
}
