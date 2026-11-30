// How the museum, its exhibits and its animals look. Everything is drawn one square to a unit.
import { COLORS } from '../../shared/protocol.ts';
import { hash, pen, shade } from '../../shared/client/draw.ts';
import type { Museum, Vec } from './map.ts';

type Ctx = CanvasRenderingContext2D;
const INK = '#191427';
const FLOORS = ['#8a5a46', '#4f6a78', '#6d5b86', '#7a6a42', '#4f7460', '#865368', '#5d6286'];

/** The building with nothing in it, the same for every player. */
export function paintMuseum(g: Ctx, m: Museum) {
  const { box, disc } = pen(g);
  for (let y = 0; y < m.H; y++) for (let x = 0; x < m.W; x++) {
    if (m.wall(x, y)) continue;
    const room = m.galleryAt({ x: x + 0.5, y: y + 0.5 }), base = FLOORS[room < 0 ? 6 : room % FLOORS.length], v = hash(y * m.W + x) * 0.07;
    // Herringbone floorboards.
    box(x, y, 1.02, 1.02, shade(base, (x + y) % 2 ? v : -0.06 - v));
    g.strokeStyle = '#0002'; g.lineWidth = 0.03;
    for (let i = 1; i < 3; i++) { g.beginPath(); if ((x + y) % 2) { g.moveTo(x + i / 3, y); g.lineTo(x + i / 3, y + 1); } else { g.moveTo(x, y + i / 3); g.lineTo(x + 1, y + i / 3); } g.stroke(); }
  }
  for (let y = 0; y < m.H; y++) for (let x = 0; x < m.W; x++) {
    if (!m.wall(x, y)) continue;
    box(x, y, 1.01, 1.01, '#3a2c54');
    if (!m.wall(x, y + 1) && y + 1 < m.H) {
      // A wall seen from the front: plaster, a gold rail, and a portrait now and then.
      box(x, y + 0.25, 1.01, 0.75, '#b3a2bd'); box(x, y + 0.25, 1.01, 0.07, '#d8b45f'); box(x, y + 0.9, 1.01, 0.1, '#5c4668');
      if (hash(x * 31 + y * 7) > 0.55) {
        box(x + 0.22, y + 0.38, 0.56, 0.45, '#d8b45f'); box(x + 0.27, y + 0.43, 0.46, 0.35, shade(FLOORS[(x + y) % 7], -0.3));
        disc(x + 0.5, y + 0.63, 0.11, '#9a96a6'); disc(x + 0.41, y + 0.54, 0.045, '#9a96a6'); disc(x + 0.59, y + 0.54, 0.045, '#9a96a6'); box(x + 0.4, y + 0.59, 0.2, 0.05, INK);
      }
    }
  }
  for (const e of m.exits) {
    const side = e.x < 1 || e.x > m.W - 1;
    box(e.x - 0.5, e.y - 0.5, 1, 1, '#1f3b33');
    for (let i = 0; i < 4; i++) box(e.x - 0.42 + (side ? i * 0.22 : 0), e.y - 0.42 + (side ? 0 : i * 0.22), side ? 0.1 : 0.84, side ? 0.84 : 0.1, '#5ad08f');
  }
  for (const p of m.plinths) {
    g.fillStyle = '#0003'; g.beginPath(); g.ellipse(p.x, p.y + 0.4, 0.5, 0.16, 0, 0, 7); g.fill();
    box(p.x - 0.36, p.y - 0.05, 0.72, 0.5, '#a79d99'); box(p.x - 0.36, p.y - 0.05, 0.1, 0.5, '#bdb3ad'); box(p.x - 0.12, p.y + 0.12, 0.24, 0.12, '#d8b45f');
    box(p.x - 0.44, p.y - 0.24, 0.88, 0.24, '#d3cac2'); box(p.x - 0.44, p.y + 0.36, 0.88, 0.1, '#8f8683');
  }
  for (const c of m.cases) {
    g.fillStyle = '#0003'; g.beginPath(); g.ellipse(c.x, c.y + 0.42, 0.5, 0.14, 0, 0, 7); g.fill();
    box(c.x - 0.42, c.y + 0.02, 0.84, 0.43, '#5c2740'); box(c.x - 0.42, c.y + 0.02, 0.84, 0.07, '#d8b45f'); box(c.x - 0.42, c.y + 0.38, 0.84, 0.07, '#d8b45f');
    box(c.x - 0.38, c.y - 0.42, 0.76, 0.44, '#7b3350'); g.strokeStyle = '#cfe7f5aa'; g.lineWidth = 0.035; g.strokeRect(c.x - 0.38, c.y - 0.42, 0.76, 0.44);
  }
  if (m.jail.length) {
    const x0 = Math.min(...m.jail.map(p => p.x)) - 0.5, y0 = Math.min(...m.jail.map(p => p.y)) - 0.5, w = Math.max(...m.jail.map(p => p.x)) + 0.5 - x0, h = Math.max(...m.jail.map(p => p.y)) + 0.5 - y0;
    box(x0, y0, w, h, '#4a4656'); box(x0 + 0.1, y0 + 0.1, w - 0.2, h - 0.2, '#6a6476');
  }
  g.strokeStyle = '#f5c65a88'; g.lineWidth = 0.05; g.setLineDash([0.12, 0.1]); g.strokeRect(m.door.x - 0.4, m.door.y - 0.4, 0.8, 0.8); g.setLineDash([]);
}
export function paintBars(g: Ctx, m: Museum, shake: number) {
  if (!m.jail.length) return;
  const { box } = pen(g), x0 = Math.min(...m.jail.map(p => p.x)) - 0.5, y0 = Math.min(...m.jail.map(p => p.y)) - 0.5, w = Math.max(...m.jail.map(p => p.x)) + 0.5 - x0, h = Math.max(...m.jail.map(p => p.y)) + 0.5 - y0;
  for (let i = 0; i <= 6; i++) box(x0 + (w - 0.07) * i / 6 + shake, y0, 0.07, h, '#23202c');
  box(x0, y0 - 0.04, w, 0.12, '#35313f'); box(x0, y0 + h - 0.1, w, 0.14, '#35313f');
}

// ---- exhibits, each in a 24 by 24 square ----
const LOOT: [color: string, path: string, detail: string][] = [
  ['#f5c65a', 'M6 8h12l-1 14H7zM4 5h16v3H4zM10 2h4v3h-4z', 'M10 11v8M14 11v8'],
  ['#e8b877', 'M3 8q9-8 18 0v3H3zM3 15h18v3q-9 4-18 0z', 'M3 13h18'],
  ['#e05f7c', 'M10 2h4v13h-4zM5 14h14l-3 8H8z', 'M7 5h10'],
  ['#b9c4d0', 'M2 16q10-16 20 0zM10 5h4v3h-4z', 'M3 19h18'],
  ['#e9e4da', 'M5 10q7-5 14 0-1 9-7 13-6-4-7-13zM4 9q8-8 16 0z', 'M12 2v4'],
  ['#8fe3ff', 'M2 12 7 7v10zM7 11h10v2H7zM17 6l5 6-5 6q-4-6 0-12z', 'M10 7v10M14 7v10'],
  ['#d5f2ff', 'M11 3h3q3 8 8 12l-3 2-6-6-2 11-3-1 1-11-5 5-2-3q6-5 7-9z', ''],
  ['#d98a3f', 'M2 18Q12 2 22 18l-3 3Q12 10 5 21z', 'M8 13l1 2M15 12l-1 2'],
  ['#d3dbe3', 'M11 12h2v11h-2zM7 2h2v4h2V2h2v4h2V2h2v6q-5 8-10 0z', ''],
  ['#f2d25c', 'M2 17 20 6q3 7 0 12z', 'M9 16v1M15 12v1M17 15v1'],
  ['#f5f1e6', 'M8 2h8v10l5 5-3 5H9z', 'M8 5h8M8 8h8'],
  ['#e2402b', 'M12 3l3 2 4 0 1 4 2 3-2 3-1 4-4 0-3 2-3-2-4 0-1-4-2-3 2-3 1-4 4 0z', 'M9 12h6'],
  ['#b5763f', 'M12 3a9 9 0 1 0 .1 0zM12 9a3 3 0 1 1-.1 0z', ''],
  ['#f6eef8', 'M7 12a4 4 0 1 1 3-6 4 4 0 1 1 7 2 4 4 0 0 1-2 7l-2 7h-4l-1-8z', ''],
  ['#9adfc0', 'M12 2q8 8 7 14-2 6-7 6t-7-6q-1-6 7-14z', 'M6 13l4 2 4-2 4 2'],
  ['#cdb6ff', 'M10 9h4v13h-4zM9 2h6v7H9z', 'M11 2v4M13 2v4'],
  ['#dcc39a', 'M4 15 15 4q6-1 5 5L9 20q-6 1-5-5z', 'M8 11l5 5M11 8l5 5'],
  ['#f2ead8', 'M12 3a9 9 0 1 0 .1 0z', 'M9 10v.1M15 10v.1M9 15v.1M15 15v.1'],
];
const paths = new Map<string, Path2D>();
const path = (d: string) => { let p = paths.get(d); if (!p) paths.set(d, (p = new Path2D(d))); return p; };
export function paintLoot(g: Ctx, kind: number, x: number, y: number, size: number) {
  const [color, d, detail] = LOOT[kind % LOOT.length];
  g.save(); g.translate(x - size / 2, y - size / 2); g.scale(size / 24, size / 24);
  g.lineJoin = g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = 2; g.fillStyle = color;
  g.fill(path(d), 'evenodd'); g.stroke(path(d)); if (detail) { g.lineWidth = 1.6; g.stroke(path(detail)); }
  g.restore();
}

// ---- animals ----
type Fur = { fur: string; dark: string; light: string; eye: string; edge: string };
const LIVE: Fur = { fur: '#8d8a98', dark: '#2a2635', light: '#d9d6de', eye: '#fff', edge: INK };
const MARBLE: Fur = { fur: '#e3ded5', dark: '#bab3aa', light: '#f2efe8', eye: '#e3ded5', edge: '#6d6662' };
/** Hands, from the middle of the chest, for each statue pose. */
const ARMS: [left: [number, number], right: [number, number]][] = [
  [[-0.2, 0.22], [0.1, -0.06]], [[-0.34, -0.2], [0.34, -0.2]], [[-0.2, 0.2], [0.33, -0.38]],
  [[-0.13, 0.17], [0.13, 0.17]], [[-0.18, -0.5], [0.18, -0.5]], [[-0.36, -0.02], [0.2, -0.42]],
];
/** A raccoon standing at a spot. With a pose it is a statue, whoever is inside. */
export function paintRaccoon(g: Ctx, p: Vec, o: { color?: number; pose?: number; flip?: boolean; walk?: number; lift?: number }) {
  const c = o.pose === undefined ? LIVE : MARBLE, { disc } = pen(g);
  const limb = (x: number, y: number, hx: number, hy: number, w: number) => {
    const bend = o.pose === 3 ? (hx < 0 ? -0.3 : 0.3) : (x + hx) / 2 + Math.sign(x) * 0.09;
    for (const [color, width] of [[c.edge, w + 0.06], [c.fur, w]] as const) { g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(bend, (y + hy) / 2, hx, hy); g.stroke(); }
  };
  g.save(); g.translate(p.x, p.y + 0.22 - (o.lift ?? 0)); if (o.flip) g.scale(-1, 1);
  if (o.pose === undefined) { g.fillStyle = '#0005'; g.beginPath(); g.ellipse(0, 0.06, 0.32, 0.12, 0, 0, 7); g.fill(); }
  const step = o.walk ? Math.sin(o.walk) * 0.07 : 0;
  g.translate(0, -Math.abs(step) * 0.6);
  // Tail, with its rings.
  g.lineCap = 'round';
  for (const [color, w, dash] of [[c.edge, 0.22, []], [c.fur, 0.16, []], [c.dark, 0.16, [0.07, 0.12]]] as const) { g.setLineDash([...dash]); g.lineCap = dash.length ? 'butt' : 'round'; g.strokeStyle = color; g.lineWidth = w; g.beginPath(); g.moveTo(-0.14, -0.1); g.quadraticCurveTo(-0.5, -0.06, -0.42, -0.42); g.stroke(); }
  g.setLineDash([]);
  limb(-0.1, -0.12, -0.12 + step, 0.02, 0.13); limb(0.1, -0.12, o.pose === 5 ? 0.3 : 0.12 - step, o.pose === 5 ? -0.12 : 0.02, 0.13);
  g.fillStyle = c.fur; g.strokeStyle = c.edge; g.lineWidth = 0.035; g.beginPath(); g.ellipse(0, -0.26, 0.2, 0.23, 0, 0, 7); g.fill(); g.stroke();
  g.fillStyle = c.light; g.beginPath(); g.ellipse(0, -0.2, 0.12, 0.14, 0, 0, 7); g.fill();
  const [l, r] = o.pose === undefined ? [[-0.24, 0.12 - step], [0.24, 0.12 + step]] : ARMS[o.pose];
  limb(-0.16, -0.36, l[0], -0.36 + l[1], 0.09);
  if (o.pose !== 0) limb(0.16, -0.36, r[0], -0.36 + r[1], 0.09);
  if (o.color !== undefined) { g.strokeStyle = INK; g.lineWidth = 0.15; g.beginPath(); g.moveTo(-0.15, -0.43); g.quadraticCurveTo(0, -0.35, 0.15, -0.43); g.stroke(); g.strokeStyle = COLORS[o.color]; g.lineWidth = 0.1; g.stroke(); }
  // Head.
  for (const s of [-1, 1]) { disc(s * 0.18, -0.77, 0.1, c.edge); disc(s * 0.18, -0.77, 0.068, c.dark); }
  g.fillStyle = c.fur; g.strokeStyle = c.edge; g.lineWidth = 0.035; g.beginPath(); g.ellipse(0, -0.61, 0.28, 0.22, 0, 0, 7); g.fill(); g.stroke();
  g.fillStyle = c.light; g.beginPath(); g.ellipse(0, -0.53, 0.15, 0.1, 0, 0, 7); g.fill();
  for (const s of [-1, 1]) { g.fillStyle = c.dark; g.beginPath(); g.ellipse(s * 0.125, -0.62, 0.115, 0.075, s * 0.35, 0, 7); g.fill(); disc(s * 0.11, -0.63, 0.045, c.eye); if (o.pose === undefined) disc(s * 0.11 + 0.012, -0.625, 0.024, INK); }
  g.fillStyle = o.pose === undefined ? INK : c.dark; g.beginPath(); g.ellipse(0, -0.55, 0.045, 0.032, 0, 0, 7); g.fill();
  if (o.pose === 0) limb(0.16, -0.36, 0.08, -0.46, 0.09);
  if (o.pose === 4) { g.fillStyle = c.dark; g.strokeStyle = c.edge; g.lineWidth = 0.035; g.beginPath(); g.moveTo(-0.16, -1.12); g.quadraticCurveTo(-0.34, -0.9, -0.1, -0.84); g.lineTo(0.1, -0.84); g.quadraticCurveTo(0.34, -0.9, 0.16, -1.12); g.closePath(); g.fill(); g.stroke(); }
  g.restore();
}
/** The guard: a badger with a cap and a flashlight. */
export function paintBadger(g: Ctx, p: Vec, o: { aim: number; color: number; walk: number; stunned: boolean; now: number }) {
  const { disc, box } = pen(g);
  g.save(); g.translate(p.x, p.y + 0.22);
  g.fillStyle = '#0006'; g.beginPath(); g.ellipse(0, 0.06, 0.38, 0.14, 0, 0, 7); g.fill();
  const step = Math.sin(o.walk) * 0.06, torch = () => {
    g.save(); g.translate(Math.cos(o.aim) * 0.3, -0.3 + Math.sin(o.aim) * 0.2); g.rotate(o.aim);
    g.fillStyle = '#22202b'; g.fillRect(-0.16, -0.06, 0.3, 0.12); g.fillStyle = '#f5c65a'; g.fillRect(0.12, -0.1, 0.1, 0.2); disc(-0.06, 0, 0.09, '#4b4650');
    g.restore();
  };
  g.translate(0, -Math.abs(step) * 0.5);
  for (const s of [-1, 1]) disc(s * 0.15, s * step, 0.11, '#24212c');
  if (Math.sin(o.aim) < 0) torch();
  g.fillStyle = shade(COLORS[o.color], -0.55); g.strokeStyle = INK; g.lineWidth = 0.04; g.beginPath(); g.ellipse(0, -0.27, 0.31, 0.29, 0, 0, 7); g.fill(); g.stroke();
  box(-0.02, -0.42, 0.04, 0.36, '#0005'); disc(0.14, -0.36, 0.055, '#f5c65a');
  for (const s of [-1, 1]) { disc(s * 0.23, -0.75, 0.09, INK); disc(s * 0.23, -0.75, 0.055, '#efeae0'); }
  g.fillStyle = '#efeae0'; g.beginPath(); g.ellipse(0, -0.62, 0.29, 0.24, 0, 0, 7); g.fill(); g.stroke();
  for (const s of [-1, 1]) { g.fillStyle = '#24212c'; g.beginPath(); g.ellipse(s * 0.135, -0.64, 0.065, 0.19, s * 0.2, 0, 7); g.fill(); if (!o.stunned) disc(s * 0.13, -0.6, 0.032, '#fff'); else { box(s * 0.13 - 0.04, -0.61, 0.08, 0.025, '#fff'); } }
  g.fillStyle = INK; g.beginPath(); g.ellipse(0, -0.49, 0.065, 0.045, 0, 0, 7); g.fill();
  g.fillStyle = COLORS[o.color]; g.beginPath(); g.ellipse(0, -0.82, 0.27, 0.13, 0, Math.PI, 0); g.fill(); g.stroke(); g.beginPath(); g.ellipse(0, -0.81, 0.3, 0.06, 0, 0, 7); g.fill(); g.stroke(); disc(0, -0.87, 0.04, '#f5c65a');
  if (Math.sin(o.aim) >= 0) torch();
  if (o.stunned) for (let i = 0; i < 3; i++) disc(Math.cos(o.now * 4 + i * 2.1) * 0.35, -1.02 + Math.sin(o.now * 4 + i * 2.1) * 0.1, 0.05, '#f5c65a');
  g.restore();
}
