// The cars and everything lying about the room, from above. A car faces up, about 2 wide and 3.4 long.
import type { Block, Over, Prop } from './track.ts';
import { COLORS } from '../../shared/protocol.ts';
import { hash, shade } from '../../shared/client/draw.ts';

type G = CanvasRenderingContext2D;
const INK = '#33202a';
const pen = (g: G, lw: number) => {
  const done = (c: string, edge = true) => { g.fillStyle = c; g.fill(); if (edge) { g.strokeStyle = INK; g.lineWidth = lw; g.lineJoin = 'round'; g.stroke(); } };
  return {
    box: (x: number, y: number, w: number, h: number, r: number, c: string, edge = true) => { g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, r); done(c, edge); },
    disc: (x: number, y: number, r: number, c: string, edge = true) => { g.beginPath(); g.arc(x, y, r, 0, 7); done(c, edge); },
    oval: (x: number, y: number, a: number, b: number, c: string, edge = true) => { g.beginPath(); g.ellipse(x, y, a, b, 0, 0, 7); done(c, edge); },
    poly: (pts: readonly (readonly [number, number])[], c: string, edge = true) => { g.beginPath(); for (const [x, y] of pts) g.lineTo(x, y); g.closePath(); done(c, edge); },
  };
};

export type CarLook = { color: number; steer: number; drift: boolean; charge: number; speed: number };
export function car(g: G, { color, steer, charge, speed }: CarLook, now: number) {
  const c = COLORS[color], dark = shade(c, -0.32), light = shade(c, 0.3), p = pen(g, 0.15), glass = '#bfe7ee';
  // A motor with nothing left in it judders.
  if (!charge) g.translate(Math.sin(now * 40) * 0.05 * Math.min(1, speed), 0);
  const big = color === 3 || color === 7;
  for (const s of [-1, 1]) {
    g.save(); g.translate(s * 0.92, -1); g.rotate(steer * 0.45); p.box(0, 0, 0.42, 0.85, 0.15, '#2d2430'); g.restore();
    p.box(s * (big ? 1 : 0.92), 1, big ? 0.6 : 0.42, big ? 1.1 : 0.85, 0.15, '#2d2430');
  }
  if (color === 1) { p.box(0, 0, 1.9, 3.5, 0.4, c); p.box(0, -1, 1.5, 0.55, 0.2, glass); p.box(0, 0.5, 1.5, 1.9, 0.2, light); for (const y of [-0.1, 0.45, 1]) { g.fillStyle = dark; g.fillRect(-0.75, y, 1.5, 0.14); } } // van
  else if (color === 3) { p.poly([[-0.5, -1.8], [0.5, -1.8], [0.9, 0], [0.95, 1.6], [-0.95, 1.6], [-0.9, 0]], c); p.box(0, -0.85, 0.75, 1, 0.1, '#b9b4c4'); for (const y of [-1.1, -0.85, -0.6]) { g.fillStyle = INK; g.fillRect(-0.35, y, 0.7, 0.08); } p.box(0, 0.15, 1.2, 0.4, 0.15, glass); } // hot rod
  else if (color === 4) { p.oval(0, 0, 1.05, 1.75, c); p.oval(0, 0.1, 0.8, 1.05, light); p.box(0, -0.65, 1.15, 0.42, 0.2, glass); p.disc(-0.45, -1.3, 0.2, '#fff3dc'); p.disc(0.45, -1.3, 0.2, '#fff3dc'); } // bubble
  else if (color === 5) { p.box(0, 0, 1.9, 3.4, 0.35, c); p.box(0, 0.85, 1.45, 1.4, 0.1, dark); p.box(0, -0.75, 1.5, 0.45, 0.15, glass); p.disc(-0.25, 0.75, 0.36, '#c98a4b'); p.disc(0.35, 1.1, 0.3, '#c98a4b'); } // pickup
  else if (color === 6) { p.box(0, 0, 1.9, 3.5, 0.35, c); g.fillStyle = '#e2402b'; g.fillRect(-0.18, -1.7, 0.36, 3.4); g.fillRect(-0.9, 0.55, 1.8, 0.36); p.box(0, -0.75, 1.5, 0.45, 0.15, glass); p.box(0, -0.25, 1.1, 0.3, 0.1, now % 0.5 < 0.25 ? '#3fa7e0' : '#1f5f90'); } // rescue
  else if (color === 7) { p.box(0, 0, 1.2, 3.3, 0.4, c); p.box(0, 0.2, 1.7, 1.5, 0.2, dark); p.box(0, -0.6, 1.1, 0.4, 0.1, glass); for (const s of [-1, 1]) p.box(s * 0.6, 0.35, 0.16, 1.5, 0.08, '#fff3dc'); } // buggy
  else { // coupés: the red one striped, the yellow one with a wing
    p.box(0, 0, 1.85, 3.4, 0.5, c);
    if (!color) { g.fillStyle = '#fff3dc'; g.fillRect(-0.42, -1.6, 0.26, 3.2); g.fillRect(0.16, -1.6, 0.26, 3.2); }
    p.box(0, -0.6, 1.4, 0.5, 0.2, glass); p.box(0, 0.3, 1.35, 1.1, 0.25, light);
    p.box(0, 1.5, 2.1, 0.42, 0.12, dark);
  }
  // Whoever is driving: a wooden peg in a hat.
  p.disc(0, 0.3, 0.42, '#f0c49c'); p.disc(0, 0.34, 0.33, [...COLORS][(color + 3) % 8]); p.disc(0, 0.34, 0.1, '#fff6e0', false);
  // The battery hatch.
  p.box(0, 1.15, 0.5, 0.32, 0.06, '#2d2a3a'); g.fillStyle = charge > 0.5 ? '#8ed04b' : charge > 0.22 ? '#f2c230' : charge > 0 ? '#ff5a4a' : '#5a5060'; g.fillRect(-0.18, 1.06, 0.36 * Math.max(0.15, charge), 0.18);
}

/** Things on the road that don't give way. */
export function under(g: G, b: Block, x: number, y: number, a: number, t: number) {
  const p = pen(g, 0.16), r = b.r, spin = b.swing ? Math.sin((t / b.period!) * 6.283) * b.swing / r : 0;
  g.save(); g.translate(x, -y); g.rotate(a);
  p.oval(0.25, 0.4, r * 1.06, r * 1.04, '#1a102455', false);
  if (b.kind === 'ball') { p.disc(0, 0, r, '#e2402b'); g.fillStyle = '#fff3dc'; g.beginPath(); g.ellipse(Math.sin(spin) * r * 0.5, 0, Math.abs(Math.cos(spin)) * r * 0.32 + 0.05, r * 0.92, 0, 0, 7); g.fill(); p.disc(-r * 0.3, -r * 0.35, r * 0.2, '#ffffff99', false); }
  else if (b.kind === 'cube') { g.rotate(0.4); p.box(0, 0, r * 1.75, r * 1.75, 0.15, '#4579a8'); p.box(0, 0, r * 1.25, r * 1.25, 0.1, '#6fa5d0', false); g.fillStyle = '#fff3dc'; g.font = `900 ${r * 1.3}px "Bagel Fat One"`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('Z', 0, 0.05); }
  else if (b.kind === 'mug') { p.box(r, 0, r * 0.8, r * 0.7, 0.3, '#f5f1e6'); p.disc(0, 0, r, '#f5f1e6'); p.disc(0, 0, r * 0.75, '#6b3f2c'); g.strokeStyle = '#a9714f'; g.lineWidth = 0.14; g.beginPath(); g.arc(-0.1, 0, r * 0.4, 0.5, 4); g.stroke(); }
  else if (b.kind === 'cotton') { p.box(0, 0, r * 1.5, r * 1.5, 0.3, '#d9674d'); p.disc(0, 0, r * 0.72, '#e8dcc0'); p.disc(0, 0, r * 0.25, INK, false); }
  else { p.disc(0, 0, r, '#3a3648'); p.disc(0, 0, r * 0.82, '#55506a'); p.disc(0, 0, r * 0.4, '#2d2a3a'); p.disc(0, -r * 0.62, 0.16, t % 1 < 0.5 ? '#8ef06a' : '#3c6a3a', false); g.fillStyle = '#211d2c'; g.fillRect(-r * 0.75, r * 0.5, r * 1.5, 0.2); }
  g.restore();
}

/** Things on the floor beside the road. */
export function stuff(g: G, o: Prop) {
  const p = pen(g, 0.2), { w, h } = o, c = o.color ?? '#c09a3f', r = Math.min(w, h) / 2;
  g.save(); g.translate(o.x, -o.y); g.rotate(o.turn ?? 0);
  const plain = () => { g.shadowColor = '#0000'; };
  if (o.kind === 'mat') { p.box(0, 0, w, h, 1.2, shade(c, -0.25), false); p.box(0, 0, w - 0.8, h - 0.8, 0.8, c, false); g.strokeStyle = shade(c, 0.3); g.lineWidth = 0.3; g.setLineDash([1.2, 0.8]); g.strokeRect(-w / 2 + 1.5, -h / 2 + 1.5, w - 3, h - 3); g.setLineDash([]); for (let i = -Math.floor(w / 10); i <= w / 10; i++) p.poly([[i * 5, -1.4], [i * 5 + 1.6, 0], [i * 5, 1.4], [i * 5 - 1.6, 0]], shade(c, 0.16), false); }
  else if (o.kind === 'cube') { p.box(0, 0, w, h, 0.4, c); plain(); p.box(0, 0, w * 0.74, h * 0.74, 0.25, shade(c, 0.22)); g.fillStyle = '#fff3dc'; g.font = `900 ${w * 0.6}px "Bagel Fat One"`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('ABCDEFKRQ'[Math.floor(hash(o.x) * 9)], 0, 0.1); }
  else if (o.kind === 'ball') { p.disc(0, 0, r, c); plain(); g.fillStyle = shade(c, 0.3); g.beginPath(); g.ellipse(0, 0, r * 0.95, r * 0.28, 0.5, 0, 7); g.fill(); p.disc(-r * 0.35, -r * 0.4, r * 0.2, '#ffffff77', false); }
  else if (o.kind === 'yarn') { p.disc(0, 0, r, c); plain(); g.strokeStyle = shade(c, -0.25); g.lineWidth = 0.22; for (let i = 0; i < 6; i++) { g.beginPath(); g.ellipse(0, 0, r * 0.85, r * (0.15 + i * 0.12), i * 0.9, 0.4, 2.9); g.stroke(); } }
  else if (o.kind === 'books') { for (let i = 0; i < 3; i++) { g.save(); g.rotate((i - 1) * 0.18); p.box(0, 0, w - i, h - i * 0.6, 0.2, i === 1 ? '#e8dcc0' : shade(c, i * 0.14)); plain(); g.restore(); } g.rotate(0.18); g.fillStyle = '#fff3dc'; g.fillRect(-w * 0.24, -h * 0.2, w * 0.48, 0.5); g.fillRect(-w * 0.16, -h * 0.2 + 1, w * 0.32, 0.35); }
  else if (o.kind === 'box') { p.box(0, 0, w, h, 0.3, c); plain(); g.fillStyle = shade(c, 0.25); g.fillRect(-w / 2 + 0.3, -0.6, w - 0.6, 1.2); g.strokeStyle = shade(c, -0.35); g.lineWidth = 0.16; g.beginPath(); g.moveTo(-w / 2, 0); g.lineTo(w / 2, 0); g.stroke(); g.fillStyle = shade(c, -0.3); g.fillRect(w * 0.18, h * 0.2, w * 0.2, h * 0.14); }
  else if (o.kind === 'plate') { p.disc(0, 0, r, '#f5f1e6'); plain(); p.disc(0, 0, r * 0.72, '#e4dccb', false); p.oval(-r * 0.2, 0, r * 0.36, r * 0.24, '#c98a4b'); p.oval(r * 0.3, r * 0.2, r * 0.24, r * 0.18, '#8ed04b'); p.disc(r * 0.15, -r * 0.35, r * 0.17, '#e2402b'); }
  else if (o.kind === 'mug') { p.box(r * 0.95, 0, r * 0.8, r * 0.6, 0.6, c); p.disc(0, 0, r * 0.85, c); plain(); p.disc(0, 0, r * 0.66, '#5a3324'); g.strokeStyle = '#8a5a40'; g.lineWidth = 0.25; g.beginPath(); g.arc(0, 0, r * 0.35, 0.3, 4); g.stroke(); }
  else if (o.kind === 'plant') { for (let i = 0; i < 9; i++) { g.save(); g.rotate((i / 9) * 6.283); p.poly([[0, 0], [r * 0.3, -r * 0.55], [0, -r], [-r * 0.3, -r * 0.55]], i % 2 ? '#4c9151' : '#3a7544'); plain(); g.restore(); } p.disc(0, 0, r * 0.22, '#82b85e'); }
  else if (o.kind === 'bear') { const f = '#b98552'; for (const s of [-1, 1]) { p.oval(s * w * 0.34, h * 0.32, w * 0.16, h * 0.17, f); p.oval(s * w * 0.4, -h * 0.04, w * 0.13, h * 0.16, f); p.disc(s * w * 0.22, -h * 0.42, w * 0.13, f); } p.oval(0, h * 0.14, w * 0.34, h * 0.32, f); plain(); p.oval(0, h * 0.16, w * 0.2, h * 0.2, '#dcb789', false); p.disc(0, -h * 0.26, w * 0.28, f); p.oval(0, -h * 0.2, w * 0.13, h * 0.08, '#dcb789', false); for (const s of [-1, 1]) p.disc(s * w * 0.11, -h * 0.31, 0.28, INK, false); p.disc(0, -h * 0.23, 0.32, INK, false); }
  else if (o.kind === 'rocket') { p.poly([[-w * 0.5, h * 0.5], [-w * 0.25, h * 0.15], [w * 0.25, h * 0.15], [w * 0.5, h * 0.5]], '#e2402b'); plain(); p.poly([[0, -h * 0.5], [w * 0.28, -h * 0.2], [w * 0.28, h * 0.35], [-w * 0.28, h * 0.35], [-w * 0.28, -h * 0.2]], '#f5f1e6'); p.disc(0, -h * 0.08, w * 0.15, '#8fc3d4'); p.poly([[0, -h * 0.5], [w * 0.2, -h * 0.27], [-w * 0.2, -h * 0.27]], '#3fa7e0'); }
  else if (o.kind === 'trunk') { p.box(0, 0, w, h, 0.6, '#7a4f35'); plain(); for (const x of [-w * 0.32, w * 0.32]) p.box(x, 0, 1.4, h, 0.2, '#c9a04b'); p.box(0, h * 0.42, 2.6, 1.6, 0.3, '#e0b34a'); g.fillStyle = '#e0ceac'; g.save(); g.rotate(-0.15); g.fillRect(-2.6, -2.2, 5, 3); g.restore(); }
  else { p.box(0, 0, w, h, 0.2, '#c9a04b'); plain(); p.box(0, 0, w - 1.6, h - 1.6, 0.1, '#7fa0cf'); p.poly([[-w / 2 + 0.8, h / 2 - 0.8], [-w * 0.1, -h * 0.1], [w * 0.15, h * 0.15], [w * 0.28, 0], [w / 2 - 0.8, h / 2 - 0.8]], '#5f8a5a', false); p.disc(w * 0.24, -h * 0.2, 0.7, '#fff1b8', false); }
  g.restore();
}

/** Furniture over the road. Solid at its edges and legs, thin in the middle so the road shows through. */
export function top(g: G, o: Over) {
  const p = pen(g, 0.25), x = o.x - o.w / 2, y = -o.y - o.h / 2, wood = o.kind === 'table' ? '#8a5a3c' : o.kind === 'bed' ? '#6a4a6f' : o.kind === 'sofa' ? '#8a4450' : '#8fa0a8';
  g.save();
  g.globalAlpha = 0.4; p.box(o.x, -o.y, o.w, o.h, 1.2, wood, false);
  if (o.kind === 'bed') { g.fillStyle = '#d8cfe8'; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) g.fillRect(x + (o.w * i) / 4, y + (o.h * j) / 4, o.w / 4, o.h / 4); }
  else if (o.kind === 'sofa') { g.fillStyle = '#b5606a'; g.beginPath(); g.roundRect(x + 2.4, y + 4, o.w / 2 - 3, o.h - 5, 1); g.roundRect(x + o.w / 2 + 0.6, y + 4, o.w / 2 - 3, o.h - 5, 1); g.fill(); }
  else if (o.kind === 'rack') { g.strokeStyle = '#dfe8ec'; g.lineWidth = 0.35; for (let i = 1; i < o.w / 1.6; i++) { g.beginPath(); g.moveTo(x + i * 1.6, y); g.lineTo(x + i * 1.6, y + o.h); g.stroke(); } }
  else { g.strokeStyle = '#5f3a28'; g.lineWidth = 0.15; for (let i = 1; i < o.h / 3; i++) { g.beginPath(); g.moveTo(x, y + i * 3); g.lineTo(x + o.w, y + i * 3 + 0.4); g.stroke(); } }
  g.globalAlpha = 0.95; g.lineJoin = 'round';
  for (const [lw, c] of [[1.1, INK], [0.75, shade(wood, 0.1)]] as const) { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.roundRect(x, y, o.w, o.h, 1.2); g.stroke(); }
  for (const i of [-1, 1]) for (const j of [-1, 1]) p.box(o.x + i * (o.w / 2 - 0.6), -o.y + j * (o.h / 2 - 0.6), 1.7, 1.7, 0.4, shade(wood, 0.2));
  g.restore();
}
