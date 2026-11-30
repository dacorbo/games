// Prospectors, their carts, and what they dig up. Cut from the same paper as the mountain.
import { hash, pen, shade } from '../../shared/client/draw.ts';

export const INK = '#26131a';
type G2 = CanvasRenderingContext2D;

// ---- ore: each kind has a shape of its own ----
const sprites: HTMLCanvasElement[] = [];
export const ORE_COLOR = ['#8d7a68', '#e07b3a', '#e4eef2', '#ffcf3a', '#ff5fb8', '#ffe98a'];
/** Copper is round, silver a sheaf of bars, gold a nugget, gems a kite, the motherlode a star. 0 is a lump nobody has looked at closely. */
export function oreSprite(kind: number) {
  if (sprites[kind]) return sprites[kind];
  const cv = document.createElement('canvas'); cv.width = cv.height = 96;
  const g = cv.getContext('2d')!, p = pen(g);
  g.translate(48, 48); g.scale(48, 48); g.lineJoin = g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = 0.13;
  const poly = (c: string, pts: number[], stroke = true) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.closePath(); g.fill(); if (stroke) g.stroke(); };
  if (kind === 0) { poly('#8d7a68', [-0.7, 0.2, -0.45, -0.5, 0.15, -0.65, 0.7, -0.15, 0.55, 0.5, -0.2, 0.65]); poly('#b09a84', [-0.45, -0.1, -0.2, -0.42, 0.2, -0.4, -0.05, -0.05], false); }
  if (kind === 1) for (const [x, y, r] of [[-0.3, 0.22, 0.46], [0.34, 0.3, 0.38], [0.06, -0.32, 0.46]]) { p.disc(x, y, r, '#d96f33'); p.ring(x, y, r, INK, 0.12); p.disc(x - r * 0.3, y - r * 0.32, r * 0.3, '#ffc08a'); p.disc(x + r * 0.34, y + r * 0.4, r * 0.18, '#59b39a'); }
  if (kind === 2) for (const [x, y, a] of [[-0.34, 0.06, -0.5], [0.36, 0.14, 0.5], [0, -0.06, 0.04]]) { g.save(); g.translate(x, y); g.rotate(a); poly('#cfdde4', [-0.2, -0.72, 0.14, -0.84, 0.24, 0.62, -0.18, 0.72]); poly('#ffffff', [-0.14, -0.62, 0.02, -0.68, 0.02, 0.6, -0.12, 0.62], false); g.restore(); }
  if (kind === 3) { poly('#f2b51f', [-0.78, 0.06, -0.5, -0.56, 0.04, -0.4, 0.4, -0.76, 0.82, -0.1, 0.6, 0.6, 0, 0.5, -0.4, 0.74]); poly('#fff0a0', [-0.52, -0.08, -0.36, -0.36, 0, -0.2, -0.2, 0.14], false); poly('#ffdd5c', [0.12, -0.14, 0.42, -0.5, 0.58, -0.1, 0.3, 0.1], false); poly('#c98412', [-0.2, 0.42, 0.06, 0.26, 0.5, 0.34, 0.4, 0.48, 0, 0.38], false); }
  if (kind === 4) { poly('#e83d9f', [0, -0.88, 0.62, -0.2, 0, 0.88, -0.62, -0.2]); poly('#ffa3dc', [0, -0.72, 0.2, -0.2, 0, 0.1, -0.46, -0.2], false); poly('#a81c76', [0.2, -0.16, 0.46, -0.16, 0.04, 0.62], false); g.lineWidth = 0.07; g.beginPath(); g.moveTo(-0.62, -0.2); g.lineTo(0.62, -0.2); g.stroke(); }
  if (kind === 5) { const pts: number[] = []; for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, r = i % 2 ? 0.52 : 0.92; pts.push(Math.cos(a) * r, Math.sin(a) * r); } poly('#ffe27a', pts); p.disc(0, 0, 0.42, '#fff8dc'); p.ring(0, 0, 0.42, '#e8a520', 0.1); poly('#e8a520', [0, -0.24, 0.2, 0, 0, 0.24, -0.2, 0], false); }
  return (sprites[kind] = cv);
}
/** A star that comes and goes on something shiny. */
export function glint(g: G2, x: number, y: number, r: number) {
  g.fillStyle = '#fffbe6'; g.beginPath();
  g.moveTo(x, y - r); g.quadraticCurveTo(x, y, x + r, y); g.quadraticCurveTo(x, y, x, y + r); g.quadraticCurveTo(x, y, x - r, y); g.quadraticCurveTo(x, y, x, y - r); g.fill();
}

// ---- carts ----
const ROWS = [5, 4, 5, 4, 3, 2];
/** `kinds` from the bottom up. Origin on the rails between the wheels. */
export function paintCart(g: G2, kinds: readonly number[], color: string, roll: number) {
  const p = pen(g);
  g.lineJoin = 'round';
  let row = 0, col = 0;
  for (let i = 0; i < kinds.length; i++) {
    const n = ROWS[Math.min(row, ROWS.length - 1)], s = kinds[i] === 1 || kinds[i] === 4 ? 0.36 : kinds[i] === 3 ? 0.48 : 0.42;
    g.drawImage(oreSprite(kinds[i]), (col - (n - 1) / 2) * 0.205 - s / 2 + (hash(i) - 0.5) * 0.06, -0.72 - row * 0.15 - s / 2, s, s);
    if (++col >= n) { col = 0; row++; }
  }
  g.fillStyle = '#6a5a66'; g.strokeStyle = INK; g.lineWidth = 0.08;
  g.beginPath(); g.moveTo(-0.66, -0.74); g.lineTo(0.66, -0.74); g.lineTo(0.48, -0.16); g.lineTo(-0.48, -0.16); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = color; g.beginPath(); g.moveTo(-0.64, -0.64); g.lineTo(0.64, -0.64); g.lineTo(0.59, -0.48); g.lineTo(-0.59, -0.48); g.closePath(); g.fill();
  p.pill(-0.72, -0.8, 1.44, 0.15, 0.07, '#8d7d88', INK, 0.06);
  for (const x of [-0.32, 0.32]) { p.disc(x, -0.13, 0.17, '#2b1c22'); p.ring(x, -0.13, 0.11, '#a89aa4', 0.05); p.line(x - Math.cos(roll) * 0.1, -0.13 - Math.sin(roll) * 0.1, x + Math.cos(roll) * 0.1, -0.13 + Math.sin(roll) * 0.1, '#a89aa4', 0.05); }
}

// ---- miners ----
const BEARDS = ['#c96a2c', '#efe6d6', '#4a2f28', '#b9b0a8', '#8a4a22', '#e0b25a', '#6e5a50', '#3a3238'];
const SKIN = ['#e8ab85', '#c98a63', '#f0bd98', '#9a6446', '#dba07c', '#b87a55', '#e8b08a', '#8a573c'];
export type Pose = {
  color: string; who: number; face: number; walk: number; speed: number; vy: number;
  /** Which way they are swinging, if they are. */
  dig: boolean; dx: number; dy: number; climb: boolean; ram: boolean; stun: boolean; now: number; still: boolean; beam?: boolean;
};
/** Origin at the middle of the body. Feet at +.8. */
export function paintMiner(g: G2, o: Pose) {
  const p = pen(g), n = ((o.who % 8) + 8) % 8, beard = BEARDS[n], skin = SKIN[n], t = o.still ? 0 : o.now, f = o.face < 0 ? -1 : 1;
  const step = Math.sin(o.walk * 2.6), moving = Math.min(1, o.speed / 4), hop = o.climb ? 0 : Math.abs(step) * 0.07 * moving;
  g.save(); g.scale(f, 1); g.lineJoin = g.lineCap = 'round';
  if (o.ram) { g.rotate(0.42); g.scale(1.12, 0.92); }
  if (o.stun) g.rotate(Math.sin(t * 14) * 0.14 - 0.2);
  g.translate(0, -hop + (o.still ? 0 : Math.sin(t * 2.4 + n) * 0.012));
  // boots
  for (const s of [-1, 1]) {
    const k = o.climb ? Math.sin(o.walk * 2.2 + (s > 0 ? Math.PI : 0)) * 0.16 : 0, sx = o.climb ? 0.14 + s * 0.12 : s * 0.2 + step * s * 0.17 * moving, up = o.climb ? k : Math.max(0, -step * s) * 0.12 * moving;
    p.line(s * 0.17, 0.36, sx, 0.64 - up + hop, '#3d4a6b', 0.25);
    p.pill(sx - 0.16, 0.6 - up + hop, 0.42, 0.2, 0.08, '#5a3322', INK, 0.06);
  }
  // body, and a strap
  p.pill(-0.4, -0.26, 0.8, 0.78, 0.26, o.color, INK, 0.07); p.box(-0.38, 0.28, 0.76, 0.1, '#4a2c20');
  // far arm
  const swing = o.dig ? Math.sin(t * 19) : 0, phase = o.dig ? (swing + 1) / 2 : 0;
  // The pick comes down where they are digging.
  const aim = o.dx || o.dy ? Math.atan2(o.dy, Math.abs(o.dx)) : 0;
  const arm = o.climb && !o.dig ? -1.15 + Math.sin(o.walk * 2.2) * 0.5 : o.dig ? aim - 1.25 + phase * 1.75 : o.ram ? 0.2 : 0.75 + step * 0.18 * moving;
  const pick = () => {
    const hx = 0.16 + Math.cos(arm) * 0.36, hy = -0.02 + Math.sin(arm) * 0.36;
    g.save(); g.translate(hx, hy); g.rotate(o.dig ? arm + 0.15 : o.climb ? -1.2 : o.ram ? 0 : -0.95);
    p.line(-0.2, 0, 0.62, 0, INK, 0.17); p.line(-0.2, 0, 0.62, 0, '#b0753f', 0.1);
    g.fillStyle = '#b9c2cc'; g.strokeStyle = INK; g.lineWidth = 0.06; g.beginPath(); g.moveTo(0.52, -0.5); g.quadraticCurveTo(0.84, 0, 0.52, 0.5); g.quadraticCurveTo(0.6, 0, 0.52, -0.5); g.closePath(); g.lineWidth = 0.1; g.stroke(); g.fill();
    g.restore();
    p.line(0.16, -0.06, hx, hy, INK, 0.27); p.line(0.16, -0.06, hx, hy, shade(o.color, -0.2), 0.19); p.disc(hx, hy, 0.12, skin);
  };
  if (!o.dig) pick();
  // head
  p.disc(0.06, -0.4, 0.36, INK); p.disc(0.06, -0.4, 0.32, skin);
  // The beard: as wide as they are and nearly as long, with a will of its own.
  const lag = Math.max(-0.3, Math.min(0.3, -o.speed * 0.022)) + (o.still ? 0 : Math.sin(t * 3 + n) * 0.02), lift = Math.max(-0.3, Math.min(0.2, -o.vy * 0.02));
  g.fillStyle = beard; g.strokeStyle = INK; g.lineWidth = 0.075; g.beginPath(); g.moveTo(-0.32, -0.48);
  const L = [0.42, 0.36, 0.5, 0.4, 0.44, 0.34, 0.46, 0.38][n] + lift, W = [0.46, 0.5, 0.42, 0.48, 0.44, 0.5, 0.46, 0.44][n];
  g.bezierCurveTo(-W - 0.1, -0.3, -W + lag, 0.1, -0.2 + lag, L - 0.1);
  if (n % 3 === 0) { g.quadraticCurveTo(-0.05 + lag, L + 0.14, 0.06 + lag, L - 0.02); g.quadraticCurveTo(0.14 + lag, L + 0.14, 0.28 + lag, L - 0.1); } // forked
  else if (n % 3 === 1) g.quadraticCurveTo(0.04 + lag, L + 0.12, 0.28 + lag, L - 0.1); // a bib
  else { g.lineTo(0.05 + lag * 1.4, L + 0.2); g.lineTo(0.26 + lag, L - 0.1); } // a point
  g.bezierCurveTo(W + 0.06 + lag, 0.1, W + 0.12, -0.26, 0.38, -0.46);
  g.quadraticCurveTo(0.2, -0.3, 0.04, -0.3); g.quadraticCurveTo(-0.16, -0.3, -0.32, -0.48); g.closePath(); g.fill(); g.stroke();
  g.strokeStyle = shade(beard, -0.22); g.lineWidth = 0.045; g.beginPath(); for (const x of [-0.2, 0.02, 0.22]) { g.moveTo(x, -0.1); g.quadraticCurveTo(x * 1.2 + lag * 0.5, 0.12, x * 0.7 + lag, L - 0.14); } g.stroke();
  // moustache, nose, eyes
  g.fillStyle = shade(beard, 0.14); g.beginPath(); g.ellipse(0.02, -0.25, 0.19, 0.09, 0.25, 0, 7); g.ellipse(0.34, -0.26, 0.17, 0.085, -0.3, 0, 7); g.fill();
  if (o.stun) { g.strokeStyle = INK; g.lineWidth = 0.05; g.beginPath(); for (const x of [0.06, 0.3]) { g.moveTo(x - 0.05, -0.49); g.lineTo(x + 0.05, -0.39); g.moveTo(x + 0.05, -0.49); g.lineTo(x - 0.05, -0.39); } g.stroke(); }
  else for (const x of [0.07, 0.3]) { p.disc(x, -0.44, 0.065, '#fff8ea'); p.disc(x + 0.022, -0.44, 0.04, INK); }
  p.disc(0.22, -0.33, 0.125, INK); p.disc(0.22, -0.33, 0.1, shade(skin.length === 7 ? skin : '#e8ab85', 0.08)); p.disc(0.2, -0.36, 0.03, '#fff8ea99');
  // hat and lamp
  g.save(); g.translate(0.02, -0.67); g.rotate(o.climb ? -0.12 : lag * 0.3 - 0.04);
  g.fillStyle = o.color; g.strokeStyle = INK; g.lineWidth = 0.075; g.beginPath(); g.moveTo(-0.34, 0); g.bezierCurveTo(-0.36, -0.5, -0.12, -0.46, 0.02, -0.38); g.bezierCurveTo(0.14, -0.48, 0.36, -0.46, 0.34, 0); g.closePath(); g.fill(); g.stroke();
  p.box(-0.33, -0.13, 0.66, 0.1, shade(o.color, -0.45));
  g.fillStyle = shade(o.color, -0.12); g.beginPath(); g.moveTo(-0.62, -0.04); g.quadraticCurveTo(0, 0.14, 0.64, -0.06); g.quadraticCurveTo(0.66, 0.06, 0.5, 0.08); g.quadraticCurveTo(0, 0.2, -0.5, 0.08); g.quadraticCurveTo(-0.66, 0.04, -0.62, -0.04); g.closePath(); g.fill(); g.stroke();
  p.disc(0.22, -0.16, 0.12, INK); p.disc(0.22, -0.16, 0.085, '#fff2b8');
  g.restore();
  if (o.dig) pick();
  g.restore();
  if (o.stun) for (let i = 0; i < 3; i++) { const a = t * 5 + i * 2.1; glint(g, Math.cos(a) * 0.55, -1.1 + Math.sin(a) * 0.16, 0.18); }
}
/** The man who works the cage. He has seen it all, and weighed it. */
export function paintOperator(g: G2, talk: boolean, now: number, bust = false) {
  const p = pen(g), jaw = talk ? Math.abs(Math.sin(now * 11)) * 0.05 : 0;
  g.lineJoin = g.lineCap = 'round';
  if (!bust) { p.pill(-0.34, 0.1, 0.68, 0.12, 0.04, '#8a5a32', INK, 0.06); p.line(-0.2, 0.2, -0.26, 0.8, INK, 0.12); p.line(0.2, 0.2, 0.26, 0.8, INK, 0.12); p.line(0.1, 0.1, 0.4, 0.2, '#2f3550', 0.24); p.line(0.4, 0.2, 0.42, 0.66, '#2f3550', 0.2); p.pill(0.32, 0.62, 0.3, 0.17, 0.06, '#3a2218', INK, 0.06); }
  p.pill(-0.4, -0.32, 0.8, 0.56, 0.2, '#3f4a78', INK, 0.07);
  for (const y of [-0.16, 0.02]) p.disc(0, y, 0.045, '#e9c46a');
  p.disc(0, -0.56, 0.36, INK); p.disc(0, -0.56, 0.31, '#e0a882');
  g.fillStyle = '#d8cfc4'; g.strokeStyle = INK; g.lineWidth = 0.05; // whiskers, but modest ones
  for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * 0.26, -0.44, 0.13, 0.2, s * 0.3, 0, 7); g.fill(); g.stroke(); }
  p.line(-0.1, -0.36 + jaw, 0.12, -0.35 + jaw, INK, 0.05);
  p.disc(0.02, -0.5, 0.11, INK); p.disc(0.02, -0.5, 0.085, '#e8936f');
  for (const x of [-0.14, 0.16]) { p.disc(x, -0.6, 0.075, '#fff8ea'); p.disc(x + 0.01, -0.575, 0.035, INK); g.fillStyle = '#c98d6a'; g.beginPath(); g.arc(x, -0.6, 0.085, Math.PI, 0); g.fill(); } // half asleep
  p.pill(-0.36, -0.98, 0.72, 0.24, 0.08, '#2f3550', INK, 0.06); p.pill(-0.4, -0.8, 0.86, 0.11, 0.05, '#1d2238', INK, 0.05); p.disc(0, -0.87, 0.06, '#e9c46a');
}
