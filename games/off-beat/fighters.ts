import { pen, shade } from '../../shared/client/draw.ts';
import { COLORS } from '../../shared/protocol.ts';

export const INK = '#17111d';
export const KINDS = ['Bongo', 'Snare', 'Cowbell', 'Maraca', 'Tambourine', 'Woodblock', 'Triangle', 'Cymbal'];
/** A percussion instrument with feet, about one pad tall, standing at 0,0 and looking (lx, ly). */
export function instrument(g: CanvasRenderingContext2D, color: number, lx: number, ly: number, hop: number, sad: boolean) {
  const { disc, pill, line, ring } = pen(g), c = COLORS[color], dark = shade(c, -0.4), light = shade(c, 0.45), W = 0.045;
  g.lineJoin = g.lineCap = 'round';
  g.fillStyle = '#0006'; g.beginPath(); g.ellipse(0, 0.34, 0.3 - hop * 0.25, 0.09, 0, 0, 7); g.fill();
  g.save(); g.translate(0, -hop);
  for (const s of [-1, 1]) pill(s * 0.15 - 0.1, 0.24, 0.2, 0.12, 0.06, INK);
  const shape = (fill: string, draw: () => void) => { g.beginPath(); draw(); g.fillStyle = fill; g.fill(); g.strokeStyle = INK; g.lineWidth = W; g.stroke(); };
  let eye = 0;
  if (color === 0) {
    shape(c, () => { g.moveTo(-0.3, -0.26); g.lineTo(0.3, -0.26); g.lineTo(0.2, 0.28); g.lineTo(-0.2, 0.28); g.closePath(); });
    line(-0.24, 0.1, 0.24, 0.1, dark, 0.05);
    shape('#fff1d0', () => g.ellipse(0, -0.26, 0.31, 0.1, 0, 0, 7)); eye = -0.04;
  } else if (color === 1) {
    pill(-0.34, -0.2, 0.68, 0.46, 0.06, c, INK, W);
    for (let i = -2; i <= 2; i++) line(i * 0.13 - 0.05, 0.22, i * 0.13 + 0.05, 0.06, light, 0.025);
    pill(-0.37, -0.26, 0.74, 0.11, 0.05, '#e8e2d4', INK, W); pill(-0.37, 0.2, 0.74, 0.09, 0.04, '#e8e2d4', INK, W);
  } else if (color === 2) {
    shape(c, () => { g.moveTo(-0.19, -0.28); g.lineTo(0.19, -0.28); g.lineTo(0.35, 0.28); g.lineTo(-0.35, 0.28); g.closePath(); });
    pill(-0.09, -0.4, 0.18, 0.13, 0.04, dark, INK, W); line(-0.17, -0.16, -0.23, 0.16, light, 0.05);
  } else if (color === 3) {
    pill(-0.07, 0.05, 0.14, 0.26, 0.05, '#e9c38a', INK, W);
    shape(c, () => g.ellipse(0, -0.1, 0.3, 0.32, 0, 0, 7));
    ring(0, -0.1, 0.24, light, 0.04, 3.4, 4.6); line(-0.27, 0.06, 0.27, 0.06, dark, 0.05); eye = -0.06;
  } else if (color === 4) {
    disc(0, -0.02, 0.36, INK); disc(0, -0.02, 0.32, c); disc(0, -0.02, 0.22, light);
    for (let i = 0; i < 6; i++) disc(Math.cos(i * 1.047 + 0.5) * 0.335, -0.02 + Math.sin(i * 1.047 + 0.5) * 0.335, 0.065, '#ffe08a');
    eye = 0.02;
  } else if (color === 5) {
    pill(-0.36, -0.22, 0.72, 0.48, 0.1, c, INK, W); pill(-0.24, 0.12, 0.48, 0.07, 0.035, INK); line(-0.26, -0.14, 0.1, -0.14, light, 0.05); eye = 0.03;
  } else if (color === 6) {
    shape(INK, () => { g.moveTo(0, -0.42); g.lineTo(0.4, 0.28); g.lineTo(-0.4, 0.28); g.closePath(); });
    g.beginPath(); g.moveTo(0.18, 0.2); g.lineTo(-0.28, 0.2); g.lineTo(0, -0.28); g.lineTo(0.27, 0.18); g.strokeStyle = c; g.lineWidth = 0.1; g.stroke(); eye = 0.1;
  } else {
    pill(-0.05, 0, 0.1, 0.3, 0.03, '#8b8291', INK, W);
    shape(c, () => g.ellipse(0, -0.03, 0.4, 0.25, 0, 0, 7)); shape(light, () => g.ellipse(0, -0.2, 0.13, 0.07, 0, 0, 7)); ring(0, -0.03, 0.3, dark, 0.02, 0.3, 2.8); eye = 0.04;
  }
  for (const s of [-1, 1]) {
    disc(s * 0.105, eye, 0.1, INK); disc(s * 0.105, eye, 0.08, '#fff');
    if (sad) { line(s * 0.105 - 0.04, eye - 0.04, s * 0.105 + 0.04, eye + 0.04, INK, 0.03); line(s * 0.105 + 0.04, eye - 0.04, s * 0.105 - 0.04, eye + 0.04, INK, 0.03); }
    else disc(s * 0.105 + lx * 0.035, eye + ly * 0.035, 0.042, INK);
  }
  g.restore();
}
