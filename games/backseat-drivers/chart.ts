// The navigator's map: paper, ink and pencil, seen from above, spread across the dashboard.
import type * as G from './rules.ts';
import { SIZE, type HazardKind } from './physics.ts';
import { BODY, DISPLAY, INK, PAPER, write } from './scene.ts';
import type { Chart } from './track.ts';
import { hash } from '../../shared/client/draw.ts';

type Drawn = { chart: Chart; roads: Path2D[]; edges: Path2D[]; trees: [number, number, number][] };
/** The fixed part of a map, inked once. The hand shakes a little. */
export function ink(chart: Chart): Drawn {
  const path = (pts: [number, number][], loop: boolean, wobble: number, seed: number) => {
    const p = new Path2D(), n = pts.length;
    for (let i = 0; i < (loop ? n + 1 : n); i++) { const [x, y] = pts[i % n], k = (i % n) * 7 + seed; p[i ? 'lineTo' : 'moveTo'](x + (hash(k) - 0.5) * wobble, -(y + (hash(k + 3) - 0.5) * wobble)); }
    return p;
  };
  const xs = chart.strips[0].pts.map(p => p[0]), ys = chart.strips[0].pts.map(p => p[1]), trees: Drawn['trees'] = [];
  for (let x = Math.min(...xs) - 90; x < Math.max(...xs) + 90; x += 15) for (let y = Math.min(...ys) - 90; y < Math.max(...ys) + 90; y += 15) {
    const r = hash(x * 3.3 + y * 1.7), px = x + r * 12, py = y + hash(r * 99) * 12;
    if (r > 0.55 || chart.strips.some(s => s.pts.some(p => Math.hypot(p[0] - px, p[1] - py) < s.half + 8)) || chart.marks.some(m => Math.hypot(m.x - px, m.y - py) < 18)) continue;
    trees.push([px, py, 0.8 + r]);
  }
  return { chart, roads: chart.strips.map((s, i) => path(s.pts, s.loop, 0.3, i * 50)), edges: chart.strips.map((s, i) => path(s.pts, s.loop, 0.9, i * 50 + 9)), trees };
}
export type Plan = {
  w: number; h: number; dpr: number; x: number; y: number; m: number; now: number; still: boolean; sight: number; lookAhead: number;
  cars: { id: number; x: number; y: number; m: number; color: string; name: string; mine: boolean; boost: boolean }[];
  hazards: readonly { id: number; kind: HazardKind; x: number; y: number }[]; closed: readonly number[];
};
const NAMES: Record<HazardKind, string> = { oil: 'OIL', cow: 'COW', mud: 'MUD', cones: 'CONES', bales: 'BLOCKED' };
const TINT: Record<HazardKind, string> = { oil: '#f08a24', cow: '#e2402b', mud: '#a9713f', cones: '#f2c230', bales: '#c9302b' };

/** The sheet itself, with folds and a coffee ring, as a clip for whatever is drawn on it. Returns how to take the clip off. */
export function paper(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, dpr: number) {
  const edge = new Path2D(), n = 14;
  const jag = (k: number) => (hash(k * 5.1) - 0.5) * 5 * dpr;
  for (let i = 0; i <= n; i++) edge[i ? 'lineTo' : 'moveTo'](x + w * i / n, y + jag(i));
  for (let i = 1; i <= n; i++) edge.lineTo(x + w + jag(i + 20), y + h * i / n);
  for (let i = n - 1; i >= 0; i--) edge.lineTo(x + w * i / n, y + h + jag(i + 40));
  for (let i = n - 1; i >= 1; i--) edge.lineTo(x + jag(i + 60), y + h * i / n);
  edge.closePath();
  g.save(); g.translate(4 * dpr, 9 * dpr); g.fillStyle = '#1b101a66'; g.fill(edge); g.restore();
  g.fillStyle = PAPER; g.fill(edge);
  g.save(); g.clip(edge);
  return () => {
    for (let i = 1; i < 4; i++) { const fx = x + w * i / 4, s = g.createLinearGradient(fx - 26 * dpr, 0, fx + 26 * dpr, 0); s.addColorStop(0, '#6b4a2000'); s.addColorStop(0.49, i % 2 ? '#6b4a202e' : '#fffbe82e'); s.addColorStop(0.51, i % 2 ? '#fffbe83a' : '#6b4a2030'); s.addColorStop(1, '#6b4a2000'); g.fillStyle = s; g.fillRect(fx - 26 * dpr, y, 52 * dpr, h); }
    const s = g.createLinearGradient(0, y + h / 2 - 20 * dpr, 0, y + h / 2 + 20 * dpr); s.addColorStop(0, '#6b4a2000'); s.addColorStop(0.5, '#6b4a2024'); s.addColorStop(1, '#6b4a2000'); g.fillStyle = s; g.fillRect(x, y, w, h);
    g.strokeStyle = '#8a5a2a30'; g.lineWidth = 7 * dpr; g.beginPath(); g.arc(x + w * 0.1, y + h * 0.83, 34 * dpr, 0.3, 6); g.stroke(); g.lineWidth = 2 * dpr; g.beginPath(); g.arc(x + w * 0.1, y + h * 0.83, 39 * dpr, 2, 8); g.stroke();
    g.restore();
    g.strokeStyle = INK; g.lineWidth = 3.5 * dpr; g.lineJoin = 'round'; g.stroke(edge);
  };
}
export function paintChart(g: CanvasRenderingContext2D, d: Drawn, p: Plan) {
  const { chart } = d, k = p.h / p.lookAhead, cx = p.w / 2, cy = p.h * 0.74, s = Math.sin(p.m), c = Math.cos(p.m), base = g.getTransform();
  const at = (x: number, y: number) => { const dx = x - p.x, dy = y - p.y; return { x: cx + (dx * c - dy * s) * k, y: cy - (dx * s + dy * c) * k }; };
  const near = (q: { x: number; y: number }, m = 60 * p.dpr) => q.x > -m && q.x < p.w + m && q.y > -m && q.y < p.h + m;
  const world = () => { g.translate(cx, cy); g.rotate(-p.m); g.scale(k, k); g.translate(-p.x, p.y); };
  g.save(); world();
  g.strokeStyle = '#cdb98c88'; g.lineWidth = 0.25; g.beginPath();
  const reach = p.lookAhead * 1.6, gx = Math.floor((p.x - reach) / 25) * 25, gy = Math.floor((-p.y - reach) / 25) * 25;
  for (let i = 0; i <= reach * 2 / 25 + 1; i++) { g.moveTo(gx + i * 25, gy); g.lineTo(gx + i * 25, gy + reach * 2 + 25); g.moveTo(gx, gy + i * 25); g.lineTo(gx + reach * 2 + 25, gy + i * 25); }
  g.stroke();
  g.lineCap = g.lineJoin = 'round';
  // Lanes under the road, in green pencil if they are open and crossed out if not.
  for (let i = 1; i < d.roads.length; i++) {
    const shut = p.closed.includes(i);
    g.strokeStyle = INK; g.lineWidth = 6.6; g.stroke(d.edges[i]); g.strokeStyle = shut ? '#e6c9b4' : '#dfeab8'; g.lineWidth = 5.2; g.stroke(d.roads[i]);
    g.setLineDash([3, 2.4]); g.strokeStyle = shut ? '#c9302b' : '#5f9a2c'; g.lineWidth = 1.1; g.stroke(d.roads[i]); g.setLineDash([]);
  }
  g.strokeStyle = INK; g.lineWidth = 12; g.stroke(d.edges[0]); g.lineWidth = 11.6; g.stroke(d.roads[0]);
  g.strokeStyle = '#fdf6e2'; g.lineWidth = 9.8; g.stroke(d.roads[0]);
  g.setLineDash([3.2, 3]); g.strokeStyle = '#cdb98c'; g.lineWidth = 0.7; g.stroke(d.roads[0]); g.setLineDash([]);
  for (const q of chart.pads) { g.save(); g.translate(q.x, -q.y); g.rotate(q.m); g.strokeStyle = '#f08a24'; g.lineWidth = 0.9; for (const j of [-1.6, 0, 1.6]) { g.beginPath(); g.moveTo(-1.8, 1 + j); g.lineTo(0, -0.6 + j); g.lineTo(1.8, 1 + j); g.stroke(); } g.restore(); }
  const [a, b] = chart.strips[0].pts; g.save(); g.translate(a[0], -a[1]); g.rotate(Math.atan2(b[0] - a[0], b[1] - a[1])); for (let i = 0; i < 10; i++) for (const j of [0, 1]) { g.fillStyle = (i + j) % 2 ? INK : '#fff'; g.fillRect(-5 + i, -j * 1.2, 1, 1.2); } g.restore();
  // Everything the driver can make out is inside this smudge.
  const me = p.cars.find(q => q.mine);
  if (me) { const f = g.createRadialGradient(me.x, -me.y, 0, me.x, -me.y, p.sight); f.addColorStop(0, '#8fb3c400'); f.addColorStop(0.8, '#8fb3c444'); f.addColorStop(1, '#8fb3c466'); g.fillStyle = f; g.beginPath(); g.arc(me.x, -me.y, p.sight, 0, 7); g.fill(); g.strokeStyle = '#5f8a9e'; g.lineWidth = 0.5; g.setLineDash([2, 2]); g.stroke(); g.setLineDash([]); }
  g.restore(); g.setTransform(base);
  for (const [x, y, r] of d.trees) { const q = at(x, y); if (!near(q, 20 * p.dpr)) continue; const z = r * k * 3; g.strokeStyle = '#7f9a5c'; g.lineWidth = 1.6 * p.dpr; g.lineCap = 'round'; g.beginPath(); g.arc(q.x, q.y - z * 0.6, z * 0.7, 0.9, 8.5); g.moveTo(q.x, q.y + z * 0.1); g.lineTo(q.x, q.y + z * 0.8); g.stroke(); }
  for (const m of chart.marks) { const q = at(m.x, m.y); if (near(q, 120 * p.dpr)) landmark(g, m.kind, q.x, q.y, k, p.dpr); }
  for (const h of p.hazards) {
    const q = at(h.x, h.y);
    if (!near(q)) continue;
    const r = Math.max(13 * p.dpr, SIZE[h.kind] * k), beat = p.still ? 0 : Math.sin(p.now * 5 + h.id) * 0.06;
    g.save(); g.translate(q.x, q.y); g.scale(1 + beat, 1 + beat);
    if (h.kind === 'bales') { g.strokeStyle = '#c9302b'; g.lineWidth = 6 * p.dpr; g.lineCap = 'round'; g.beginPath(); g.moveTo(-r * 0.7, -r * 0.7); g.lineTo(r * 0.7, r * 0.7); g.moveTo(r * 0.7, -r * 0.7); g.lineTo(-r * 0.7, r * 0.7); g.stroke(); }
    else { g.beginPath(); g.moveTo(0, -r * 1.15); g.lineTo(r * 1.1, r * 0.8); g.lineTo(-r * 1.1, r * 0.8); g.closePath(); g.fillStyle = TINT[h.kind]; g.strokeStyle = INK; g.lineWidth = 3 * p.dpr; g.lineJoin = 'round'; g.fill(); g.stroke(); write(g, '!', 0, r * 0.2, r * 1.15, INK, { edge: null, font: DISPLAY }); }
    g.restore();
    write(g, NAMES[h.kind], q.x + r * 1.4, q.y, 14 * p.dpr, INK, { align: 'left', edge: PAPER, font: DISPLAY });
  }
  for (const e of [...p.cars].sort((a, b) => +a.mine - +b.mine)) {
    const q = at(e.x, e.y), r = (e.mine ? 14 : 11) * p.dpr;
    if (!near(q)) { // off the sheet: a note in the margin
      if (!e.mine) { const t = Math.atan2(q.y - cy, q.x - cx), f = Math.min(Math.abs((p.w / 2 - 14 * p.dpr) / Math.cos(t)), Math.abs(((q.y < cy ? cy : p.h - cy) - 14 * p.dpr) / Math.sin(t))); g.beginPath(); g.arc(cx + Math.cos(t) * f, cy + Math.sin(t) * f, 6 * p.dpr, 0, 7); g.fillStyle = e.color; g.fill(); g.strokeStyle = INK; g.lineWidth = 2 * p.dpr; g.stroke(); }
      continue;
    }
    g.save(); g.translate(q.x, q.y); g.rotate(e.m - p.m);
    if (e.boost) { g.strokeStyle = '#f08a24'; g.lineWidth = 3 * p.dpr; g.beginPath(); for (const x of [-5, 0, 5]) { g.moveTo(x * p.dpr, r * 1.2); g.lineTo(x * p.dpr, r * 2.2); } g.stroke(); }
    g.beginPath(); g.moveTo(0, -r * 1.45); g.lineTo(r * 0.95, r); g.quadraticCurveTo(0, r * 0.45, -r * 0.95, r); g.closePath();
    g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 7 * p.dpr; g.stroke(); if (e.mine) { g.strokeStyle = '#fff'; g.lineWidth = 3.5 * p.dpr; g.stroke(); } g.fillStyle = e.color; g.fill();
    g.restore();
    write(g, e.mine ? 'YOU' : e.name, q.x + r * 1.5, q.y + r * (e.mine ? 1.4 : 0), (e.mine ? 17 : 13) * p.dpr, e.mine ? INK : '#5b4a55', { align: 'left', edge: PAPER, font: DISPLAY });
  }
}
function landmark(g: CanvasRenderingContext2D, kind: Chart['marks'][number]['kind'], x: number, y: number, k: number, dpr: number) {
  const s = k * 5;
  g.save(); g.translate(x, y); g.lineJoin = g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = 2.5 * dpr;
  const path = (pts: [number, number][], fill: string) => { g.beginPath(); pts.forEach(([a, b], i) => (i ? g.lineTo(a * s, b * s) : g.moveTo(a * s, b * s))); g.closePath(); g.fillStyle = fill; g.fill(); g.stroke(); };
  if (kind === 'pond') { g.beginPath(); g.ellipse(0, 0, s * 2.3, s * 1.5, 0.15, 0, 7); g.fillStyle = '#9cc8d4'; g.fill(); g.stroke(); g.strokeStyle = '#5f97a8'; for (const i of [-0.4, 0.3]) { g.beginPath(); g.moveTo(-s * 0.8, i * s); g.quadraticCurveTo(-s * 0.4, i * s - s * 0.3, 0, i * s); g.quadraticCurveTo(s * 0.4, i * s + s * 0.3, s * 0.8, i * s); g.stroke(); } }
  else if (kind === 'barn') path([[-1.2, 1], [-1.2, -0.3], [0, -1.2], [1.2, -0.3], [1.2, 1]], '#d98a72');
  else if (kind === 'lighthouse') { path([[-0.6, 1.2], [-0.35, -1], [0.35, -1], [0.6, 1.2]], '#fff6e0'); path([[-0.52, 0.5], [-0.45, -0.1], [0.45, -0.1], [0.52, 0.5]], '#e2402b'); path([[-0.4, -1], [0, -1.6], [0.4, -1]], '#ffd34d'); }
  else if (kind === 'windmill') { path([[-0.6, 1.2], [-0.3, -0.6], [0.3, -0.6], [0.6, 1.2]], '#fff6e0'); g.beginPath(); for (const [a, b] of [[1, 1], [-1, 1]]) { g.moveTo(-a * s * 1.1, -s * 0.6 - b * s * 1.1); g.lineTo(a * s * 1.1, -s * 0.6 + b * s * 1.1); } g.stroke(); }
  else if (kind === 'stones') for (const i of [-1, 0, 1]) path([[i - 0.3, 0.8], [i - 0.2, -0.6], [i + 0.2, -0.7], [i + 0.3, 0.8]], '#b5aebb');
  else if (kind === 'tower') path([[-0.7, 1.2], [-0.7, -1.2], [-0.35, -1.2], [-0.35, -0.8], [0.35, -0.8], [0.35, -1.2], [0.7, -1.2], [0.7, 1.2]], '#b5aebb');
  else if (kind === 'caravan') path([[-1.1, 0.6], [-1.1, -0.5], [-0.8, -0.8], [0.9, -0.8], [1.1, -0.4], [1.1, 0.6]], '#a9dbe8');
  else { g.beginPath(); g.moveTo(0, s); g.lineTo(0, -s * 0.8); g.moveTo(-s * 0.8, -s * 0.2); g.lineTo(s * 0.8, -s * 0.2); g.stroke(); g.beginPath(); g.arc(0, -s, s * 0.35, 0, 7); g.fillStyle = '#e8c98a'; g.fill(); g.stroke(); }
  write(g, kind, 0, s * 1.9, 13 * dpr, '#7a5a3a', { edge: PAPER, font: BODY });
  g.restore();
}
export type { Drawn };
export type NavHazards = G.NavView['hazards'];
