// The game drawn flat, for the tutorial.
import { CLOTH, CREAM, paintOf } from './look.ts';

const INK = '#2b1a30';
type G = CanvasRenderingContext2D;
/** Sky, peaks and sea, 160 by 90. */
export function backdrop(g: G) {
  const sky = g.createLinearGradient(0, 0, 0, 70); sky.addColorStop(0, '#c795a8'); sky.addColorStop(0.7, '#f3dcae'); sky.addColorStop(1, '#ffcf9c');
  g.fillStyle = sky; g.fillRect(0, 0, 160, 90);
  const shape = (c: string, pts: number[][]) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fillStyle = c; g.fill(); g.lineWidth = 0.4; g.strokeStyle = INK; g.stroke(); };
  shape('#a98090', [[-5, 70], [18, 38], [27, 47], [41, 24], [60, 58], [76, 50], [90, 70]]);
  shape('#c98a78', [[70, 72], [104, 44], [114, 52], [131, 16], [148, 45], [166, 34], [166, 72]]);
  shape('#7c9a3e', [[-5, 72], [20, 62], [50, 66], [70, 73]]); shape('#b8b04a', [[95, 74], [120, 63], [166, 66], [166, 74]]);
  g.fillStyle = '#2f74a4'; g.fillRect(0, 71, 160, 19); g.fillStyle = '#4fb3ac'; g.fillRect(0, 71, 160, 1.6);
}
/** Seen from the side, flying right, 24 long. */
export function biplane(g: G, x: number, y: number, color: number, tilt = 0, s = 1) {
  const [body, wing] = paintOf(color);
  g.save(); g.translate(x, y); g.rotate(tilt); g.scale(s, s); g.lineWidth = 0.6; g.strokeStyle = INK; g.lineJoin = 'round';
  const part = (c: string, draw: () => void) => { g.beginPath(); draw(); g.fillStyle = c; g.fill(); g.stroke(); };
  g.beginPath(); g.moveTo(1, -4.8); g.lineTo(2, 2.8); g.moveTo(5.5, -4.8); g.lineTo(6, 2.8); g.stroke();
  part(body, () => { g.moveTo(10, -2); g.quadraticCurveTo(12, 0, 10, 2.2); g.quadraticCurveTo(0, 3.4, -12, 0.2); g.quadraticCurveTo(-2, -2.4, 10, -2); });
  part(body, () => { g.moveTo(-12, 0); g.quadraticCurveTo(-14, -5, -10, -5); g.quadraticCurveTo(-8, -3, -7, -0.6); g.closePath(); });
  part('#6e4a30', () => g.arc(-1, -2.8, 1.5, 0, 7)); part('#f0e6d0', () => { g.moveTo(-2, -1.8); g.lineTo(-7, -2.6); g.lineTo(-6, -1); g.closePath(); });
  part(wing, () => g.roundRect(-1, -5.8, 9, 1.4, 0.7)); part(wing, () => g.roundRect(-0.5, 2.2, 9, 1.4, 0.7)); part(CREAM, () => g.ellipse(11.4, 0, 0.5, 5, 0, 0, 7));
  g.restore();
}
/** A shirt, trousers, a pair of socks or a towel, hanging from its top. */
export function wash(g: G, kind: number, x: number, y: number, seed: number, s = 1, lean = 0.1) {
  g.save(); g.translate(x, y); g.rotate(lean); g.scale(s, s); g.lineWidth = 0.5; g.strokeStyle = INK; g.fillStyle = CLOTH[seed % CLOTH.length]; g.lineJoin = 'round';
  const poly = (...p: number[]) => { g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); g.stroke(); };
  if (kind === 0) { poly(-5, 0, 5, 0, 5.4, 3.6, 3, 3.8, 2.8, 8, -2.8, 8, -3, 3.8, -5.4, 3.6); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 8); g.stroke(); }
  else if (kind === 1) poly(-2.6, 0, 2.6, 0, 3.4, 9, 0.8, 9, 0, 3, -0.8, 9, -3.4, 9);
  else if (kind === 2) { poly(-3, 0, -1.4, 0, -1.4, 4, 0.2, 4.6, 0.2, 6, -3, 6); poly(1, 0, 2.6, 0, 2.6, 4, 4.2, 4.6, 4.2, 6, 1, 6); }
  else { poly(-3, 0, 3, 0, 3, 8.4, -3, 8.4); g.beginPath(); g.moveTo(-3, 1.4); g.lineTo(3, 1.4); g.moveTo(-3, 6.8); g.lineTo(3, 6.8); g.stroke(); }
  g.restore();
}
/** A line of it, trailing behind someone. */
export function trailing(g: G, x: number, y: number, n: number, t: number, s = 0.8) {
  g.beginPath(); g.moveTo(x, y);
  const at = (i: number) => [x - 4 - i * 9 * s, y + 3 * (1 - Math.exp(-i / 2)) + Math.sin(t * 5 - i) * 0.5];
  for (let i = 0; i < n; i++) g.lineTo(at(i)[0], at(i)[1]);
  g.lineWidth = 0.5; g.strokeStyle = '#fff3dc'; g.stroke();
  for (let i = 0; i < n; i++) wash(g, i % 4, at(i)[0], at(i)[1], i, s, 0.2 + Math.sin(t * 6 - i) * 0.12);
}
export function ring(g: G, x: number, y: number) { for (const [w, c] of [[3.4, INK], [2.4, '#d9a04e']] as const) { g.beginPath(); g.ellipse(x, y, 7, 15, 0, 0, 7); g.lineWidth = w; g.strokeStyle = c; g.stroke(); } }
