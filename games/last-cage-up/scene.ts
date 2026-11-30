// The mountain as it is seen: cut paper, carved smooth. Drawn in pieces that are kept until something in them changes.
import { AIR, CAGE, DIRT, HARD, ROCK, ROOM, RUBBLE, SHAFT, SKY, TALL, WALL, matOf, oreOf } from './mine.ts';
import { INK, oreSprite } from './folk.ts';
import { hash, pen, shade } from '../../shared/client/draw.ts';

export type Land = { W: number; H: number; cells: Uint8Array; cx: number; stops: readonly number[] };
export type Eye = { x: number; y: number; k: number; w: number; h: number }; // the middle of the screen, pixels a cell, the screen's size

// ---- layers of rock, from the top ----
type Band = { at: number; fill: string; lit: string; back: string; stone: string; hard: string };
const band = (at: number, fill: string, stone: string, hard: string): Band => ({ at, fill, stone, hard, lit: shade(fill, 0.34), back: shade(fill, -0.62) });
export const BANDS = [
  band(-99, '#8f6236', '#94806b', '#6f6a70'), band(4, '#c07c3c', '#a08a70', '#75707a'), band(21, '#b25238', '#9c7166', '#6c5a68'),
  band(39, '#83466a', '#8b6a86', '#55466f'), band(57, '#3f6a7a', '#64878f', '#31506b'), band(75, '#3b4080', '#5d649c', '#2b2d5e'),
];
const brim = (i: number, x: number) => SKY + BANDS[i].at + Math.sin(x * 0.21 + i * 1.9) * 1.4 + Math.sin(x * 0.57 + i * 3.1) * 0.6;
export const bandAt = (x: number, y: number) => { let i = BANDS.length - 1; while (i > 0 && y < brim(i, x)) i--; return BANDS[i]; };
const noise = (x: number, y: number, n = 0) => { const v = Math.sin(x * 12.9898 + y * 78.233 + n * 37.719) * 43758.5453; return v - Math.floor(v); };

const at = (m: Land, x: number, y: number) => (y < SKY ? AIR : x < 0 || x >= m.W || y >= m.H ? HARD : m.cells[y * m.W + x]);
/** Adds the outline of everything `is` says yes to. Each edge leans on its neighbors, so stairs come out as slopes, but every cell stays what it is. */
function carve(m: Land, x0: number, y0: number, x1: number, y1: number, is: (mat: number) => boolean, fill: Path2D, line: Path2D | null) {
  const q = (x: number, y: number) => matOf(at(m, x, y)), G = 0.3;
  const fw = x1 - x0 + 5, on = new Uint8Array(fw * (y1 - y0 + 5)), thick = new Float32Array(on.length);
  for (let y = 0, n = 0; y < y1 - y0 + 5; y++) for (let x = 0; x < fw; x++, n++) on[n] = +is(q(x + x0 - 2, y + y0 - 2));
  for (let n = fw + 1; n < on.length - fw - 1; n++) {
    const s = (on[n] * 4 + (on[n - 1] + on[n + 1] + on[n - fw] + on[n + fw]) * 2 + on[n - fw - 1] + on[n - fw + 1] + on[n + fw - 1] + on[n + fw + 1]) / 16;
    const corner = on[n - 1] !== on[n + 1] && on[n - fw] !== on[n + fw]; // only these give way much, or thin walls would waste away
    thick[n] = on[n] ? Math.max(corner ? 0.53 : 0.68, s) : Math.min(corner ? 0.47 : 0.32, s);
  }
  /** Where between two cells the edge runs. */
  const mid = (x: number, y: number, dx: number, dy: number) => { const a = thick[(y - y0 + 2) * fw + x - x0 + 2], b = thick[(y + dy - y0 + 2) * fw + x + dx - x0 + 2]; return (0.5 - a) / (b - a || 1); };
  for (let j = y0 - 1; j <= y1; j++) for (let i = x0 - 1; i <= x1; i++) {
    const ma = q(i, j), mb = q(i + 1, j), mc = q(i, j + 1), md = q(i + 1, j + 1), a = is(ma), b = is(mb), c = is(mc), d = is(md);
    if (!a && !b && !c && !d) continue;
    const l = i + 0.5, r = i + 1.5, t = j + 0.5, u = j + 1.5;
    if (a && b && c && d) { fill.rect(l - 0.01, t - 0.01, 1.02, 1.02); continue; }
    // A little unevenness where a blade went through, except along anything built.
    const run = (p: number, o: number, x: number, y: number, dx: number, dy: number) => (p === WALL || o === WALL || j < SKY || is(p) === is(o) ? 0.5 : mid(x, y, dx, dy) + (noise(x + dx, y + dy * 1.5, 5) - 0.5) * 0.16);
    const T = l + run(ma, mb, i, j, 1, 0), B = l + run(mc, md, i, j + 1, 1, 0), L = t + run(ma, mc, i, j, 0, 1), R = t + run(mb, md, i + 1, j, 0, 1);
    const cut = (p: Path2D, from: number, to: number, move: boolean) => { // 0 top, 1 right, 2 bottom, 3 left
      const px = (e: number) => (e === 0 ? T : e === 1 ? r : e === 2 ? B : l), py = (e: number) => (e === 0 ? t : e === 1 ? R : e === 2 ? u : L);
      const ix = (e: number) => (e === 1 ? -G : e === 3 ? G : 0), iy = (e: number) => (e === 0 ? G : e === 2 ? -G : 0);
      if (move) p.moveTo(px(from), py(from));
      p.bezierCurveTo(px(from) + ix(from), py(from) + iy(from), px(to) + ix(to), py(to) + iy(to), px(to), py(to));
    };
    const part = (from: number, to: number, ...corners: number[]) => {
      cut(fill, from, to, true);
      for (const k of corners) fill.lineTo(k === 0 || k === 3 ? l - 0.01 : r + 0.01, k < 2 ? t - 0.01 : u + 0.01);
      fill.closePath();
      if (line) cut(line, from, to, true);
    };
    const mask = +a + +b * 2 + +d * 4 + +c * 8; // corners 0..3: tl, tr, br, bl
    switch (mask) {
      case 1: part(0, 3, 0); break;
      case 2: part(1, 0, 1); break;
      case 4: part(2, 1, 2); break;
      case 8: part(3, 2, 3); break;
      case 3: part(1, 3, 0, 1); break;
      case 6: part(2, 0, 1, 2); break;
      case 12: part(3, 1, 2, 3); break;
      case 9: part(0, 2, 3, 0); break;
      case 7: part(2, 3, 0, 1, 2); break;
      case 14: part(3, 0, 1, 2, 3); break;
      case 13: part(0, 1, 2, 3, 0); break;
      case 11: part(1, 2, 3, 0, 1); break;
      case 5: part(0, 3, 0); part(2, 1, 2); break;
      case 10: part(1, 0, 1); part(3, 2, 3); break;
    }
  }
}
function layers(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, key: 'fill' | 'back', top = y0) {
  for (let i = 0; i < BANDS.length; i++) {
    if (i && brim(i, x0) - 3 > y1) break;
    g.fillStyle = BANDS[i][key];
    g.beginPath(); g.moveTo(x0, y1 + 1); g.lineTo(x0, i ? Math.max(top, brim(i, x0)) : top);
    if (i) for (let x = x0; x <= x1 + 0.5; x += 0.5) g.lineTo(x, Math.max(top, brim(i, x)));
    g.lineTo(x1, i ? Math.max(top, brim(i, x1)) : top); g.lineTo(x1, y1 + 1); g.fill();
    if (i && brim(i, x0) + 3 > y0) { // the sheet above casts a shadow on the one below, and shows a pale cut edge
      for (const [c, w, o] of [['#1a0c1230', 0.5, 0.2], [key === 'fill' ? '#fff0d01c' : '#fff0d008', 0.12, -0.04]] as const) {
        g.strokeStyle = c; g.lineWidth = w; g.beginPath();
        for (let x = x0 - 0.5; x <= x1 + 0.5; x += 0.5) g.lineTo(x, Math.max(top - 1, brim(i, x) + o));
        g.stroke();
      }
    }
  }
}
/** Paints some cells. The canvas is already scaled to cells. */
export function paintCells(g: CanvasRenderingContext2D, m: Land, x0: number, y0: number, x1: number, y1: number) {
  const p = pen(g);
  g.save(); g.beginPath(); g.rect(x0, y0, x1 - x0, y1 - y0); g.clip(); g.clearRect(x0, y0, x1 - x0, y1 - y0);
  g.lineCap = g.lineJoin = 'round';
  const top = Math.max(SKY, y0 - 1);
  if (y1 > SKY) {
    // The back of the tunnels, with the marks of old picks.
    g.save(); g.beginPath(); g.rect(x0, SKY + 0.08, x1 - x0, y1 - SKY); g.clip();
    layers(g, x0, y0, x1, y1, 'back', top);
    for (let y = top; y <= y1; y++) for (let x = x0 - 1; x <= x1; x++) {
      const n = noise(x, y, 1);
      if (n > 0.55) continue;
      g.strokeStyle = n < 0.28 ? '#fff0d010' : '#00000026'; g.lineWidth = 0.09;
      const ax = x + noise(x, y, 2), ay = y + noise(x, y, 3);
      g.beginPath(); g.moveTo(ax, ay); g.quadraticCurveTo(ax + 0.3, ay - 0.16, ax + 0.55, ay + 0.1); g.stroke();
    }
    g.restore();
  }
  const solid = new Path2D(), edge = new Path2D(), stone = new Path2D(), hard = new Path2D(), stoneEdge = new Path2D(), hardEdge = new Path2D();
  carve(m, x0 - 1, y0 - 1, x1 + 1, y1 + 1, v => v !== AIR, solid, edge);
  carve(m, x0 - 1, y0 - 1, x1 + 1, y1 + 1, v => v === ROCK || v === HARD, stone, stoneEdge);
  carve(m, x0 - 1, y0 - 1, x1 + 1, y1 + 1, v => v === HARD, hard, hardEdge);
  // The front sheet's shadow on the back.
  g.save(); g.beginPath(); g.rect(x0, SKY, x1 - x0, y1 - SKY + 2); g.clip();
  g.fillStyle = '#12060e59'; g.translate(0.1, 0.34); g.fill(solid); g.translate(0.06, 0.28); g.fillStyle = '#12060e30'; g.fill(solid);
  g.restore();
  g.save(); g.clip(solid);
  layers(g, x0, y0, x1, y1, 'fill', SKY - 1);
  const cy = (y0 + y1) / 2, b = bandAt((x0 + x1) / 2, cy);
  // Specks and pebbles in the soil.
  for (let y = Math.max(SKY, y0 - 1); y <= y1; y++) for (let x = x0 - 1; x <= x1; x++) {
    const v = at(m, x, y), k = bandAt(x + 0.5, y + 0.5);
    if (matOf(v) === AIR || matOf(v) === WALL) continue;
    for (let n = 0; n < 2; n++) {
      const r = noise(x, y, 10 + n), ax = x + noise(x, y, 20 + n), ay = y + noise(x, y, 30 + n);
      if (r < 0.3) p.disc(ax, ay, 0.05 + r * 0.22, shade(k.fill, r < 0.15 ? 0.16 : -0.18));
      else if (r < 0.55) { g.strokeStyle = '#1a0c1226'; g.lineWidth = 0.06; g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax + 0.24, ay + (r - 0.42) * 0.8); g.stroke(); }
    }
    if (y < SKY + 4 && noise(x, y, 40) < 0.12) { g.strokeStyle = '#e8c99a44'; g.lineWidth = 0.07; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + 0.3, y + 0.5, x - 0.3, y + 0.7, x + 0.2, y + 1.2); g.stroke(); } // roots
  }
  // Rock and hard rock are sheets of their own on top, each with its own cut.
  g.fillStyle = '#1a0c1233'; g.save(); g.translate(0.06, 0.12); g.fill(stone); g.restore();
  g.save(); g.clip(stone);
  g.fillStyle = b.stone; g.fillRect(x0, y0, x1 - x0, y1 - y0);
  for (let i = 1; i < BANDS.length; i++) { const yy = brim(i, (x0 + x1) / 2); if (yy < y1 + 3 && yy > y0 - 3) { g.beginPath(); g.moveTo(x0, y1 + 1); for (let x = x0; x <= x1 + 0.5; x += 0.5) g.lineTo(x, brim(i, x)); g.lineTo(x1, y1 + 1); g.fillStyle = BANDS[i].stone; g.fill(); if (brim(i - 1, x0) < y0 - 3) { g.beginPath(); g.moveTo(x0, y0 - 1); for (let x = x0; x <= x1 + 0.5; x += 0.5) g.lineTo(x, brim(i, x)); g.lineTo(x1, y0 - 1); g.fillStyle = BANDS[i - 1].stone; g.fill(); } } }
  for (let y = Math.max(SKY, y0 - 1); y <= y1; y++) for (let x = x0 - 1; x <= x1; x++) { // facets
    if (matOf(at(m, x, y)) !== ROCK) continue;
    const n = noise(x, y, 50), ax = x + noise(x, y, 51), ay = y + noise(x, y, 52);
    g.fillStyle = n < 0.5 ? '#ffffff1c' : '#1a0c121f'; g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax + 0.55, ay + 0.1); g.lineTo(ax + 0.3, ay + 0.5); g.lineTo(ax - 0.2, ay + 0.35); g.fill();
  }
  g.strokeStyle = '#ffffff40'; g.lineWidth = 0.16; g.save(); g.translate(0, 0.07); g.stroke(stoneEdge); g.restore();
  g.restore();
  g.save(); g.clip(hard);
  g.fillStyle = b.hard; g.fillRect(x0, y0, x1 - x0, y1 - y0);
  g.strokeStyle = '#ffffff26'; g.lineWidth = 0.08; g.beginPath(); // hatching, so it reads without color
  for (let d = Math.floor(x0 - (y1 - y0)) - 1; d < x1 + 1; d++) if (noise(d, 0, 60) < 0.85) { g.moveTo(d + ((y0 % 1) + 1) % 1, y0); g.lineTo(d + (y1 - y0), y1); }
  g.stroke();
  for (let y = Math.max(SKY, y0 - 1); y <= y1; y++) for (let x = x0 - 1; x <= x1; x++) {
    if (matOf(at(m, x, y)) !== HARD) continue;
    const n = noise(x, y, 61);
    if (n < 0.6) { const ax = x + 0.2 + noise(x, y, 62) * 0.5, ay = y + 0.2 + noise(x, y, 63) * 0.5; g.fillStyle = n < 0.3 ? '#ffffff30' : '#0a081a44'; g.beginPath(); g.moveTo(ax, ay - 0.28); g.lineTo(ax + 0.2, ay); g.lineTo(ax, ay + 0.28); g.lineTo(ax - 0.16, ay + 0.05); g.fill(); }
  }
  g.strokeStyle = '#ffffff4d'; g.lineWidth = 0.18; g.stroke(hardEdge);
  g.restore();
  for (let y = Math.max(SKY, y0 - 1); y <= y1; y++) for (let x = x0 - 1; x <= x1; x++) if (matOf(at(m, x, y)) === RUBBLE) for (let n = 0; n < 4; n++) {
    const ax = x + 0.15 + noise(x, y, 70 + n) * 0.7, ay = y + 0.2 + (n % 2) * 0.5, r = 0.2 + noise(x, y, 80 + n) * 0.14;
    p.disc(ax + 0.03, ay + 0.05, r, '#1a0c1266'); p.disc(ax, ay, r, shade(b.fill, n % 2 ? 0.12 : -0.2));
  }
  // A lit rim all round, as if the paper had thickness.
  g.save(); g.translate(0, 0.1); g.strokeStyle = b.lit; g.globalAlpha = 0.55; g.lineWidth = 0.22; g.stroke(edge); g.restore();
  g.restore();
  g.strokeStyle = INK; g.lineWidth = 0.09; g.stroke(edge);
  if (y0 <= SKY + 1 && y1 >= SKY - 1) turf(g, m, x0, x1);
  lining(g, m, x0, y0, x1, y1);
  for (let y = Math.max(SKY, y0 - 1); y <= y1; y++) for (let x = x0 - 1; x <= x1; x++) {
    const k = oreOf(at(m, x, y));
    if (!k || k > 5) continue;
    const a = (noise(x, y, 90) - 0.5) * 1.2, s = 1.02 + noise(x, y, 91) * 0.14;
    g.save(); g.translate(x + 0.5, y + 0.5); g.rotate(k === 4 ? a * 0.4 : a); g.drawImage(oreSprite(k), -s / 2, -s / 2, s, s); g.restore();
  }
  g.restore();
}
function turf(g: CanvasRenderingContext2D, m: Land, x0: number, x1: number) {
  for (let x = x0 - 1; x <= x1; x++) {
    if (matOf(at(m, x, SKY)) === AIR || Math.abs(x - m.cx) <= SHAFT) continue;
    g.fillStyle = '#5f7d3a'; g.beginPath(); g.moveTo(x - 0.06, SKY + 0.42);
    for (let i = 0; i <= 4; i++) { const u = x + i / 4; g.lineTo(u, SKY + 0.3 + noise(x, i, 95) * 0.28); g.lineTo(u + 0.13, SKY + 0.1); }
    g.lineTo(x + 1.06, SKY - 0.08); g.lineTo(x - 0.06, SKY - 0.08); g.fill();
    g.fillStyle = '#8fa84a'; g.fillRect(x - 0.02, SKY - 0.12, 1.04, 0.24);
    g.strokeStyle = '#9db24e'; g.lineWidth = 0.055; g.beginPath();
    for (let i = 0; i < 4; i++) { const u = x + noise(x, i, 96); g.moveTo(u, SKY); g.lineTo(u + (noise(x, i, 97) - 0.5) * 0.25, SKY - 0.16 - noise(x, i, 98) * 0.2); }
    g.stroke();
  }
}
/** Writing sized in cells. Browsers space letters badly at tiny sizes, so it is set large and shrunk. */
export function letter(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string, font: string, most = 99) {
  g.save(); g.translate(x, y); g.scale(size / 50, size / 50); g.font = `700 50px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color;
  g.fillText(text, 0, 0, most / size * 50); g.restore();
}
const SIGN = '"Stardos Stencil", serif', PLAIN = '"Bricolage Grotesque", sans-serif';
const TIMBER = '#8a5a32', TIMBER_D = '#5b3820', TIMBER_L = '#b98350';
export function beam(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, c = TIMBER) {
  const p = pen(g);
  p.pill(x, y, w, h, 0.06, c, INK, 0.07);
  g.strokeStyle = shade(c, -0.25); g.lineWidth = 0.045; g.beginPath();
  if (w > h) for (let i = 1; i < 3; i++) { g.moveTo(x + 0.12, y + h * i / 3); g.lineTo(x + w - 0.12, y + h * i / 3 + 0.03); } else for (let i = 1; i < 3; i++) { g.moveTo(x + w * i / 3, y + 0.12); g.lineTo(x + w * i / 3 + 0.03, y + h - 0.12); }
  g.stroke();
  g.fillStyle = '#ffffff22'; if (w > h) g.fillRect(x + 0.06, y + 0.04, w - 0.12, h * 0.2); else g.fillRect(x + 0.04, y + 0.06, w * 0.2, h - 0.12);
}
/** The cage's shaft and its stations, in timber. */
function lining(g: CanvasRenderingContext2D, m: Land, x0: number, y0: number, x1: number, y1: number) {
  const { cx } = m, l = cx - SHAFT, r = cx + SHAFT + 1, p = pen(g);
  if (x1 < cx - ROOM - 2 || x0 > cx + ROOM + 3 || y1 < SKY - 1) return;
  for (let y = Math.max(SKY, y0 - 2); y <= Math.min(m.H - 1, y1 + 2); y++) {
    if (matOf(at(m, cx, y)) !== WALL || m.stops.includes(y)) continue;
    p.box(l, y, r - l, 1.01, '#1d1418');
    p.box(l + 1, y, 0.22, 1.01, '#4b4650'); p.box(r - 1.22, y, 0.22, 1.01, '#4b4650'); // guide rails
    if (y % 3 === 0) { beam(g, l + 0.5, y + 0.34, r - l - 1, 0.3, '#4a3020'); }
    if (y % 6 === 1 && matOf(at(m, cx, y + 2)) === WALL) { g.strokeStyle = '#3a2519'; g.lineWidth = 0.22; g.beginPath(); g.moveTo(l + 1.4, y - 0.4); g.lineTo(r - 1.4, y + 2.2); g.moveTo(r - 1.4, y - 0.4); g.lineTo(l + 1.4, y + 2.2); g.stroke(); }
    for (const x of [l, r - 1]) { p.box(x, y, 1, 1.01, TIMBER_D); beam(g, x + 0.06, y, 0.88, 1.02, y % 2 ? TIMBER : '#7d5029'); p.disc(x + 0.5, y + 0.5, 0.09, '#2e2020'); }
  }
  m.stops.forEach((s, n) => {
    if (s < y0 - 8 || s > y1 + 8) return;
    const a = cx - ROOM, w = ROOM * 2 + 1;
    // Posts and the roof beam.
    beam(g, a - 0.2, s - TALL - 0.28, w + 0.4, 0.5);
    for (const x of [a + 0.7, a + w - 1.1]) { beam(g, x, s - TALL + 0.2, 0.4, TALL - 0.2); g.strokeStyle = TIMBER_D; g.lineWidth = 0.2; const d = x < cx ? 1 : -1; g.beginPath(); g.moveTo(x + 0.2, s - TALL + 1.5); g.lineTo(x + 0.2 + d * 1.2, s - TALL + 0.3); g.stroke(); }
    beam(g, a - 0.1, s - 0.04, w + 0.2, 0.5, '#75502e');
    p.box(a, s + 0.46, w, 0.56, TIMBER_D);
    for (let x = a; x < a + w; x++) p.box(x + 0.94, s + 0.02, 0.06, 0.9, '#2e1c14aa');
    for (const x of [a + 2.6, a + w - 2.6]) { // a sign by each door
      p.pill(x - 0.75, s - 3.9, 1.5, 0.9, 0.1, '#e9d6a8', INK, 0.07);
      letter(g, `No. ${n + 1}`, x, s - 3.44, 0.46, INK, SIGN);
      g.strokeStyle = INK; g.lineWidth = 0.05; g.beginPath(); g.moveTo(x - 0.5, s - 3.9); g.lineTo(x - 0.5, s - TALL + 0.2); g.moveTo(x + 0.5, s - 3.9); g.lineTo(x + 0.5, s - TALL + 0.2); g.stroke();
    }
  });
}

// ---- pieces of the world, kept ----
const C = 10;
type Chunk = { cv: HTMLCanvasElement; g: CanvasRenderingContext2D; key: number; used: number };
export class World {
  land: Land = { W: 0, H: 0, cells: new Uint8Array(0), cx: 0, stops: [] };
  known: Uint8Array = new Uint8Array(0);
  /** One dot a cell. */
  readonly map = document.createElement('canvas');
  private fog = document.createElement('canvas');
  private fogPx: ImageData | null = null; private mapPx: ImageData | null = null;
  private chunks = new Map<number, Chunk>(); private spare: Chunk[] = [];
  private scale = 0; private turn = 0;
  private was: Uint8Array = new Uint8Array(0);
  /** How dark what nobody has seen is. */
  dark = 214;
  private rgb = BANDS.map(b => [b.fill, b.back].map(c => (c[0] === '#' ? [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)) : c.match(/\d+/g)!.map(Number))));

  private from: Uint8Array = this.land.cells;

  /** Everything, from scratch. What isn't known is drawn as plain soil. */
  set(given: Land, known: Uint8Array) {
    const land = { ...given, cells: given.cells.map((v, i) => (known[i] ? v : DIRT)) };
    this.from = given.cells;
    const fresh = land.W !== this.land.W || land.H !== this.land.H;
    this.land = land; this.known = known; this.was = new Uint8Array(land.W * land.H).fill(254);
    for (const c of this.chunks.values()) this.spare.push(c);
    this.chunks.clear();
    if (fresh || !this.fogPx) {
      for (const cv of [this.fog, this.map]) { cv.width = land.W; cv.height = land.H; }
      this.fogPx = new ImageData(land.W, land.H); this.mapPx = new ImageData(land.W, land.H);
    }
    for (let i = 0; i < this.was.length; i++) this.dot(i);
    this.put();
  }
  private dot(i: number) {
    const { W } = this.land, y = Math.floor(i / W), v = this.from[i], f = this.fogPx!.data, m = this.mapPx!.data, k = this.known[i];
    this.was[i] = k ? v : 255;
    f[i * 4] = 16; f[i * 4 + 1] = 8; f[i * 4 + 2] = 16; f[i * 4 + 3] = k || y < SKY ? 0 : this.dark;
    let b = BANDS.length - 1; while (b > 0 && y < SKY + BANDS[b].at) b--;
    const o = oreOf(v), open = matOf(v) === AIR, c = o && k ? [[], [226, 130, 60], [225, 236, 240], [255, 211, 62], [255, 95, 190], []][o] : this.rgb[b][0];
    const air = open || Math.abs(i % W - this.land.cx) <= SHAFT, dim = y < SKY ? 0 : !k ? 0.16 : o ? 1 : air ? 0 : 0.62;
    m[i * 4] = y < SKY ? 120 : air && k ? 236 : c[0] * dim; m[i * 4 + 1] = y < SKY ? 150 : air && k ? 214 : c[1] * dim; m[i * 4 + 2] = y < SKY ? 160 : air && k ? 170 : c[2] * dim; m[i * 4 + 3] = 255;
  }
  private put() { this.fog.getContext('2d')!.putImageData(this.fogPx!, 0, 0); this.map.getContext('2d')!.putImageData(this.mapPx!, 0, 0); }
  /** Cells that may have changed. */
  touch(cells: Iterable<number>) {
    const { W } = this.land, dirty = new Map<number, [number, number, number, number]>();
    let n = 0;
    for (const i of cells) {
      const v = this.known[i] ? this.from[i] : DIRT;
      if (this.was[i] === (this.known[i] ? v : 255)) continue;
      const same = this.land.cells[i] === v;
      this.land.cells[i] = v; this.dot(i); n++;
      if (same) continue;
      const x = i % W, y = Math.floor(i / W);
      for (let cy = Math.floor((y - 3) / C); cy <= Math.floor((y + 3) / C); cy++) for (let cx = Math.floor((x - 3) / C); cx <= Math.floor((x + 3) / C); cx++) {
        const key = cy * 64 + cx + 1;
        if (!this.chunks.has(key)) continue;
        const d = dirty.get(key) ?? [1e9, 1e9, -1, -1];
        d[0] = Math.max(cx * C, Math.min(d[0], x - 3)); d[1] = Math.max(cy * C, Math.min(d[1], y - 3)); d[2] = Math.min(cx * C + C, Math.max(d[2], x + 4)); d[3] = Math.min(cy * C + C, Math.max(d[3], y + 4));
        dirty.set(key, d);
      }
    }
    for (const [key, d] of dirty) paintCells(this.chunks.get(key)!.g, this.land, d[0], d[1], d[2], d[3]);
    if (n) this.put();
  }
  private chunk(cx: number, cy: number, make: boolean) {
    const key = cy * 64 + cx + 1;
    let c = this.chunks.get(key);
    if (!c) {
      if (!make) return null;
      if (!this.spare.length && this.chunks.size > 70) { let old: Chunk | null = null; for (const o of this.chunks.values()) if (!old || o.used < old.used) old = o; this.chunks.delete(old!.key); this.spare.push(old!); }
      c = this.spare.pop();
      if (!c) { const cv = document.createElement('canvas'); c = { cv, g: cv.getContext('2d')!, key, used: 0 }; }
      const px = C * this.scale;
      if (c.cv.width !== px) c.cv.width = c.cv.height = px;
      c.key = key; this.chunks.set(key, c);
      c.g.setTransform(this.scale, 0, 0, this.scale, -cx * C * this.scale, -cy * C * this.scale);
      paintCells(c.g, this.land, cx * C, cy * C, cx * C + C, cy * C + C);
    }
    c.used = this.turn;
    return c;
  }
  /** Rock, tunnels and what hasn't been seen. `sharp` is how many pixels a cell to keep pieces at. */
  draw(g: CanvasRenderingContext2D, e: Eye, sharp: number) {
    const s = Math.max(8, Math.min(72, Math.ceil(sharp)));
    if (s !== this.scale) { this.scale = s; for (const c of this.chunks.values()) this.spare.push(c); this.chunks.clear(); }
    this.turn++;
    const { k, w, h } = e, l = e.x - w / 2 / k, t = e.y - h / 2 / k, x0 = Math.floor(l / C), x1 = Math.floor((l + w / k) / C), y0 = Math.max(0, Math.floor(t / C)), y1 = Math.floor((t + h / k) / C);
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
      const c = this.chunk(cx, cy, true)!, ax = Math.floor((cx * C - l) * k), ay = Math.floor((cy * C - t) * k);
      g.drawImage(c.cv, ax, ay, Math.floor((cx * C + C - l) * k) - ax, Math.floor((cy * C + C - t) * k) - ay);
    }
    // One piece a frame just outside the screen, so walking into it costs nothing.
    look: for (let cy = y0 - 1; cy <= y1 + 1; cy++) for (let cx = x0 - 1; cx <= x1 + 1; cx++) if (cy >= 0 && !this.chunks.has(cy * 64 + cx + 1)) { this.chunk(cx, cy, true); break look; }
    g.imageSmoothingEnabled = true;
    g.drawImage(this.fog, (0 - l) * k, (0 - t) * k, this.land.W * k, this.land.H * k);
  }
}

// ---- light ----
const glow = new Map<string, HTMLCanvasElement>();
/** A soft round light. */
export function glowSprite(c: string) {
  let cv = glow.get(c);
  if (!cv) {
    cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const g = cv.getContext('2d')!, r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, c); r.addColorStop(0.35, c + '99'); r.addColorStop(0.7, c + '30'); r.addColorStop(1, c + '00');
    g.fillStyle = r; g.fillRect(0, 0, 128, 128); glow.set(c, cv);
  }
  return cv;
}
export type Lamp = { x: number; y: number; r: number; a: number; warm: number; cast: boolean };
const RAYS = 120, COS = Array.from({ length: RAYS }, (_, i) => Math.cos(i / RAYS * Math.PI * 2)), SIN = Array.from({ length: RAYS }, (_, i) => Math.sin(i / RAYS * Math.PI * 2)), far = new Float32Array(RAYS), LIGHT = 7;
export class Dark {
  private cv = document.createElement('canvas'); private g = this.cv.getContext('2d')!;
  paint(to: CanvasRenderingContext2D, e: Eye, m: Land, lamps: Lamp[], deep: number) {
    const g = this.g, w = Math.ceil(e.w / LIGHT), h = Math.ceil(e.h / LIGHT), k = e.k / LIGHT;
    if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; }
    const X = (x: number) => (x - e.x) * k + w / 2, Y = (y: number) => (y - e.y) * k + h / 2;
    if (Y(SKY + 7) < 0) { g.globalCompositeOperation = 'copy'; g.fillStyle = `rgba(18,8,22,${deep})`; }
    else { const r = g.createLinearGradient(0, Y(SKY - 0.6), 0, Y(SKY + 7)); r.addColorStop(0, 'rgba(18,8,22,0)'); r.addColorStop(0.16, `rgba(18,8,22,${deep * 0.4})`); r.addColorStop(1, `rgba(18,8,22,${deep})`); g.globalCompositeOperation = 'copy'; g.fillStyle = r; }
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'destination-out';
    for (const l of lamps) {
      const x = X(l.x), y = Y(l.y), r = l.r * k;
      if (x < -r || y < -r || x > w + r || y > h + r) continue;
      g.globalAlpha = l.a;
      if (!l.cast) { g.drawImage(glowSprite('#ffffff'), x - r, y - r, r * 2, r * 2); continue; }
      for (let i = 0; i < RAYS; i++) {
        let d = 0.25, through = 0;
        for (; d < l.r && through < 1.9; d += 0.25) if (matOf(at(m, Math.floor(l.x + COS[i] * d), Math.floor(l.y + SIN[i] * d))) !== AIR) through += 0.25;
        far[i] = d;
      }
      for (let pass = 0; pass < 4; pass++) { // a soft edge, from a few slightly smaller ones
        g.save(); g.beginPath();
        for (let i = 0; i < RAYS; i++) { const d = Math.max(0.3, (far[i] * 2 + far[(i + 1) % RAYS] + far[(i + RAYS - 1) % RAYS]) / 4 + 0.25 - pass * 0.5) * k; g.lineTo(x + COS[i] * d, y + SIN[i] * d); }
        g.closePath(); g.clip(); g.globalAlpha = l.a * 0.55;
        g.drawImage(glowSprite('#ffffff'), x - r, y - r, r * 2, r * 2);
        g.restore();
      }
      // A faint halo even through rock, so its edge isn't a knife's.
      g.globalAlpha = 0.3; g.drawImage(glowSprite('#ffffff'), x - r * 0.75, y - r * 0.75, r * 1.5, r * 1.5);
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    to.imageSmoothingEnabled = true; to.drawImage(this.cv, 0, 0, w, h, 0, 0, w * LIGHT, h * LIGHT);
    to.globalCompositeOperation = 'lighter';
    for (const l of lamps) { const r = l.r * 0.75 * e.k, x = (l.x - e.x) * e.k + e.w / 2, y = (l.y - e.y) * e.k + e.h / 2; if (x < -r || y < -r || x > e.w + r || y > e.h + r || !l.warm) continue; to.globalAlpha = l.warm; to.drawImage(glowSprite('#ff9a3c'), x - r, y - r, r * 2, r * 2); }
    to.globalAlpha = 1; to.globalCompositeOperation = 'source-over';
  }
}

// ---- above ground ----
/** Sky, sun and hills for each part of the day, from the first trip to the last. */
const DAYS = [['#8fc4c9', '#f6dca6', '#7ba08a', '#567f6c', '#3c5f4f'], ['#7fb4c9', '#fbe6b0', '#86a37a', '#5e8259', '#41633f'], ['#d98a5c', '#f9cf83', '#a0685a', '#7a4a4c', '#56323d'], ['#3a3566', '#c2607a', '#4b3a66', '#382a52', '#271c3c']];
let sky: HTMLCanvasElement | null = null, skyFor = '';
export function paintSky(g: CanvasRenderingContext2D, e: Eye, part: number) {
  const line = (SKY - e.y) * e.k + e.h / 2;
  if (line < -e.k) return;
  const d = DAYS[Math.max(0, Math.min(3, Math.round(part * 3)))], key = `${part},${e.w},${e.h},${Math.round(e.k)}`;
  if (key !== skyFor || !sky) { // kept, since it only ever slides
    sky ??= document.createElement('canvas'); skyFor = key;
    const w = (sky.width = Math.ceil(e.w * 1.5)), h = (sky.height = Math.ceil(e.k * 16)), s = sky.getContext('2d')!, p = pen(s), base = h;
    const r = s.createLinearGradient(0, 0, 0, h); r.addColorStop(0, d[0]); r.addColorStop(0.85, d[1]); s.fillStyle = r; s.fillRect(0, 0, w, h);
    const u = e.k, sx = w * (0.3 + part * 0.4), sy = h * (part > 0.9 ? 0.4 : 0.3 + part * 0.25);
    for (let i = 3; i >= 0; i--) p.disc(sx, sy, u * (1.1 + i * 0.55), i ? '#fff3c41c' : part > 0.9 ? '#f4ecd8' : '#fff0bd');
    if (part > 0.9) for (let i = 0; i < 70; i++) p.disc(hash(i) * w, hash(i + 90) * h * 0.6, u * (0.03 + hash(i + 7) * 0.04), '#fff3dcaa');
    for (let i = 0; i < 5; i++) { const cx = w * (0.1 + i * 0.2 + hash(i) * 0.08), cy = h * (0.12 + hash(i + 4) * 0.3); s.globalAlpha = part > 0.9 ? 0.16 : 0.6; for (const [ox, oy, rr] of [[-1, 0.1, 0.55], [0, -0.1, 0.8], [0.9, 0.12, 0.6]]) p.disc(cx + ox * u, cy + oy * u, rr * u, '#fff4dd'); p.box(cx - u * 1.4, cy + u * 0.1, u * 2.8, u * 0.55, '#fff4dd'); s.globalAlpha = 1; }
    for (let n = 0; n < 3; n++) { // three sheets of hills, each with a pale cut edge
      const top = (x: number) => base - u * (6.2 - n * 1.9) - Math.sin(x / u * (0.16 + n * 0.07) + n * 2) * u * 1.2 - Math.abs(Math.sin(x / u * (0.33 + n * 0.1) + n)) * u * 1.1;
      s.fillStyle = '#00000022'; s.beginPath(); s.moveTo(0, h); for (let x = 0; x <= w; x += 8) s.lineTo(x, top(x) - u * 0.16); s.lineTo(w, h); s.fill();
      s.fillStyle = d[2 + n]; s.beginPath(); s.moveTo(0, h); for (let x = 0; x <= w; x += 8) s.lineTo(x, top(x)); s.lineTo(w, h); s.fill();
      s.strokeStyle = '#ffffff22'; s.lineWidth = u * 0.07; s.beginPath(); for (let x = 0; x <= w; x += 8) s.lineTo(x, top(x) + u * 0.05); s.stroke();
      if (n > 0) for (let i = 0; i < 24; i++) { const x = hash(i + n * 40) * w, y = top(x) + u * 0.2, q = u * (0.5 + hash(i + n) * 0.6); s.fillStyle = shade(d[2 + n], -0.16); s.beginPath(); s.moveTo(x, y - q * 2); s.lineTo(x + q * 0.6, y); s.lineTo(x - q * 0.6, y); s.fill(); }
    }
  }
  const x = -((e.x * e.k * 0.12) % (sky.width - e.w) + (sky.width - e.w)) % (sky.width - e.w);
  if (line - sky.height > 0) { g.fillStyle = d[0]; g.fillRect(0, 0, e.w, line - sky.height + 1); }
  g.drawImage(sky, x, line - sky.height + e.k * 0.4);
}
/** A claim: a leaning shed in its owner's color, and what they have banked heaped up beside it. */
export function paintShed(g: CanvasRenderingContext2D, x: number, color: string, name: string, banked: number) {
  const p = pen(g);
  g.save(); g.translate(x, SKY); g.lineJoin = 'round';
  p.pill(-1.7, -2.5, 3.4, 2.5, 0.06, '#9a6a3d', INK, 0.09);
  for (let i = 1; i < 6; i++) p.box(-1.7 + i * 0.57, -2.45, 0.05, 2.4, '#5b382088');
  p.pill(-0.5, -1.7, 1, 1.7, 0.08, '#3a2218', INK, 0.07); p.disc(0.3, -0.85, 0.07, '#e9c46a');
  p.pill(0.8, -1.8, 0.62, 0.62, 0.05, '#ffd98a', INK, 0.07); p.box(1.08, -1.8, 0.06, 0.62, INK);
  g.fillStyle = color; g.strokeStyle = INK; g.lineWidth = 0.1; g.beginPath(); g.moveTo(-2.15, -2.35); g.lineTo(-1.3, -3.6); g.lineTo(1.7, -3.4); g.lineTo(2.2, -2.2); g.closePath(); g.fill(); g.stroke();
  g.strokeStyle = '#00000030'; g.lineWidth = 0.08; g.beginPath(); for (let i = 0; i < 6; i++) { g.moveTo(-1.1 + i * 0.5, -3.5); g.lineTo(-1.7 + i * 0.66, -2.35); } g.stroke();
  p.box(1, -4, 0.35, 0.7, '#5b4650');
  if (name) { const w = Math.min(3.6, name.length * 0.32 + 0.6); p.pill(-w / 2, -2.6, w, 0.84, 0.08, '#f3e3bd', INK, 0.07); letter(g, name, 0, -2.16, 0.56, INK, PLAIN, w - 0.25); }
  const n = Math.min(45, Math.ceil(banked / 3));
  for (let i = 0, row = 0, c = 0; i < n; i++) { const wide = 9 - row; g.drawImage(oreSprite(i % 3 === 0 ? 3 : i % 5 === 0 ? 4 : i % 2 ? 2 : 3), 2.1 + row * 0.16 + c * 0.32, -0.42 - row * 0.24, 0.46, 0.46); if (++c >= wide) { c = 0; row++; } }
  g.restore();
}
/** The winding gear over the shaft. `turn` is how far the wheel has gone round. */
export function paintPithead(g: CanvasRenderingContext2D, cx: number, turn: number) {
  const p = pen(g), x = cx + 0.5;
  g.save(); g.translate(x, SKY); g.lineJoin = g.lineCap = 'round';
  // The engine house, with its stack and big lit window.
  p.pill(6.3, -4.2, 4, 4.2, 0.06, '#a4503c', INK, 0.1);
  for (let y = 0; y < 9; y++) for (let i = 0; i < 4; i++) p.box(6.45 + i * 0.95 + (y % 2) * 0.4, -4.05 + y * 0.46, 0.6, 0.05, '#6d2f2855');
  p.pill(8.9, -7.4, 1, 3.4, 0.05, '#7b3a32', INK, 0.1); p.pill(8.7, -7.7, 1.4, 0.45, 0.06, '#5f2a28', INK, 0.08);
  g.fillStyle = '#4a3440'; g.strokeStyle = INK; g.lineWidth = 0.1; g.beginPath(); g.moveTo(5.9, -4.1); g.lineTo(8.3, -5.7); g.lineTo(10.7, -4.1); g.closePath(); g.fill(); g.stroke();
  p.pill(7.5, -3.1, 1.6, 1.7, 0.7, '#ffd98a', INK, 0.09); p.box(8.26, -3.1, 0.08, 1.7, INK);
  g.strokeStyle = '#2a1a1c'; g.lineWidth = 0.1; g.beginPath(); g.moveTo(1.1, -11.8); g.lineTo(7, -4.6); g.stroke();
  for (const s of [-1, 1]) { g.strokeStyle = INK; g.lineWidth = 0.62; g.beginPath(); g.moveTo(s * 5.2, 0); g.lineTo(s * 1.3, -11); g.stroke(); g.strokeStyle = TIMBER; g.lineWidth = 0.46; g.stroke(); g.strokeStyle = TIMBER_L; g.lineWidth = 0.1; g.stroke(); }
  for (const [y, w] of [[-2.4, 4.4], [-5.6, 3.3], [-8, 2.5]]) beam(g, -w, y, w * 2, 0.34);
  g.strokeStyle = TIMBER_D; g.lineWidth = 0.16; g.beginPath(); g.moveTo(-4.2, -2.2); g.lineTo(3.2, -5.4); g.moveTo(4.2, -2.2); g.lineTo(-3.2, -5.4); g.stroke();
  beam(g, -2.1, -11.3, 4.2, 0.44);
  p.disc(0, -12, 1.5, '#3a3038'); p.ring(0, -12, 1.42, INK, 0.1); p.ring(0, -12, 1.2, '#8d8794', 0.18);
  g.strokeStyle = '#8d8794'; g.lineWidth = 0.12; g.beginPath(); for (let i = 0; i < 6; i++) { const a = turn + i * Math.PI / 3; g.moveTo(0, -12); g.lineTo(Math.cos(a) * 1.15, -12 + Math.sin(a) * 1.15); } g.stroke(); p.disc(0, -12, 0.26, '#d9b04a');
  p.pill(-2.9, -9.6, 5.8, 1.05, 0.1, '#e9d6a8', INK, 0.09);
  letter(g, 'LAST CAGE UP', 0, -9.06, 0.72, '#8c2f22', SIGN, 5.4);
  for (const s of [-1, 1]) beam(g, s < 0 ? -4.5 : 3.5, -0.2, 1, 0.5); // the collar of the shaft
  g.restore();
}
/** Behind the riders: the back of the cage, its cable and its lamp. */
export function paintCageBack(g: CanvasRenderingContext2D, cx: number, floor: number, over: number, sway: number) {
  const p = pen(g), x = cx + 0.5, w = CAGE;
  g.save(); g.lineJoin = 'round';
  p.line(x, SKY - 12, x, floor - TALL - 0.9, INK, 0.16); p.line(x - 0.03, SKY - 12, x - 0.03, floor - TALL - 0.9, '#8d8794', 0.06);
  p.box(x - w + 0.1, floor - TALL + 0.1, w * 2 - 0.2, TALL, '#3c272c');
  for (let i = 0; i < 9; i++) p.box(x - w + 0.5 + i * 0.75, floor - TALL + 0.4, 0.07, TALL - 0.4, '#57393d');
  p.box(x - w, floor - 1.7, w * 2, 0.1, '#4a3038');
  g.globalAlpha = 0.5 + over * 0.2; g.drawImage(glowSprite(over ? '#ff4a30' : '#ffc860'), x + sway - 2.6, floor - TALL - 1.4, 5.2, 5.2); g.globalAlpha = 1;
  g.restore();
}
/** In front of them: posts, roof, floor and the dial. */
export function paintCageFront(g: CanvasRenderingContext2D, cx: number, floor: number, shut: boolean, weight: number, limit: number, over: number, sway: number) {
  const p = pen(g), x = cx + 0.5, w = CAGE, top = floor - TALL;
  g.save(); g.lineJoin = g.lineCap = 'round';
  const iron = '#5d5a6b', lit = '#8a8798';
  for (const s of [-1, 1]) p.pill(x + s * (w - 0.12) - 0.14, top, 0.28, TALL, 0.05, iron, INK, 0.07);
  if (shut) { // gates fold across
    g.strokeStyle = '#8a8798aa'; g.lineWidth = 0.07; g.beginPath();
    for (const s of [-1, 1]) for (let i = 0; i < 2; i++) { const a = x + s * (w - 0.5 - i * 0.5); g.moveTo(a, top + 0.5); g.lineTo(a, floor); }
    for (const s of [-1, 1]) for (let y = 0; y < 5; y++) { g.moveTo(x + s * (w - 0.3), top + 0.4 + y * 0.92); g.lineTo(x + s * (w - 1.1), top + 1.3 + y * 0.92); g.moveTo(x + s * (w - 1.1), top + 0.4 + y * 0.92); g.lineTo(x + s * (w - 0.3), top + 1.3 + y * 0.92); }
    g.stroke();
  }
  p.pill(x - w - 0.15, floor - 0.06, w * 2 + 0.3, 0.46, 0.08, '#6d4a2c', INK, 0.08);
  for (let i = 0; i < 9; i++) p.disc(x - w + 0.3 + i * 0.8, floor + 0.17, 0.06, '#2e2020');
  g.fillStyle = iron; g.strokeStyle = INK; g.lineWidth = 0.09; g.beginPath(); g.moveTo(x - w - 0.3, top + 0.12); g.lineTo(x - w + 0.6, top - 0.6); g.lineTo(x + w - 0.6, top - 0.6); g.lineTo(x + w + 0.3, top + 0.12); g.closePath(); g.fill(); g.stroke();
  p.line(x - w + 0.7, top - 0.44, x + w - 0.7, top - 0.44, lit, 0.07);
  p.disc(x, top - 0.9, 0.22, iron); p.ring(x, top - 0.9, 0.22, INK, 0.08);
  // The lantern, red when it can't lift.
  p.line(x + sway * 0.4, top, x + sway, top + 0.5, INK, 0.07);
  p.pill(x + sway - 0.2, top + 0.46, 0.4, 0.46, 0.1, over ? '#ff5a3a' : '#ffd772', INK, 0.06);
  // The dial.
  const a = -Math.PI * 0.8 + Math.PI * 1.1 * Math.min(1.25, weight / limit) * 0.8;
  p.pill(x - w + 0.5, top - 1.5, 2.7, 1, 0.12, over ? '#8c1f14' : '#2b1c22', INK, 0.08);
  letter(g, `${weight}/${limit}`, x - w + 1.85, top - 0.98, 0.7, weight > limit ? '#ff8a70' : '#ffe2a6', PLAIN, 2.5);
  p.disc(x + w - 1.5, top - 0.85, 0.78, '#f3e3bd'); p.ring(x + w - 1.5, top - 0.85, 0.78, INK, 0.1); p.ring(x + w - 1.5, top - 0.85, 0.58, '#c9412c', 0.14, -Math.PI * 0.8 + Math.PI * 0.88, 0.4);
  p.line(x + w - 1.5, top - 0.85, x + w - 1.5 + Math.cos(a) * 0.6, top - 0.85 + Math.sin(a) * 0.6, INK, 0.09); p.disc(x + w - 1.5, top - 0.85, 0.1, INK);
  g.restore();
}
/** Rising water, over everything below it. */
export function paintWater(g: CanvasRenderingContext2D, e: Eye, y: number, now: number, still: boolean) {
  const top = (y - e.y) * e.k + e.h / 2;
  if (top > e.h + e.k) return;
  const t = still ? 0 : now, l = e.x - e.w / 2 / e.k;
  for (const [o, c, s] of [[-0.12, '#8fd8d055', 1.3], [0, '#1f6f80a6', 1], [0.5, '#17456855', 0.7]] as const) {
    g.fillStyle = c; g.beginPath(); g.moveTo(0, e.h);
    for (let x = 0; x <= e.w + 12; x += 12) { const u = x / e.k + l; g.lineTo(x, top + e.k * (o + Math.sin(u * s + t * 2.2) * 0.14 + Math.sin(u * 2.3 - t * 1.4) * 0.06)); }
    g.lineTo(e.w, e.h); g.fill();
  }
  g.strokeStyle = '#d6fff2aa'; g.lineWidth = e.k * 0.07; g.beginPath();
  for (let x = 0; x <= e.w + 12; x += 12) { const u = x / e.k + l; g.lineTo(x, top + e.k * (Math.sin(u + t * 2.2) * 0.14 + Math.sin(u * 2.3 - t * 1.4) * 0.06)); }
  g.stroke();
}
