// What is written over the world.
import * as P from './physics.ts';
import * as T from './track.ts';
import * as S from './scene.ts';
import { COLORS } from '../../shared/protocol.ts';
import { shade } from '../../shared/client/draw.ts';

const INK = S.INK, CREAM = '#fff3dc';
export const DISPLAY = 'Bagel Fat One', BODY = 'Bricolage Grotesque';
export type Row = { name: string; color: number; laps: number; tow: number; mine: boolean; has: boolean };
export function hud(g: CanvasRenderingContext2D, w: number, h: number, u: number) {
  const text = (s: string, x: number, y: number, size: number, c = '#fff', align: CanvasTextAlign = 'left', font = DISPLAY, edge: string | null = INK) => {
    g.font = `${font === BODY ? '700 ' : ''}${size * u}px "${font}"`; g.textAlign = align; g.textBaseline = 'middle';
    if (edge) { g.lineJoin = 'round'; g.lineWidth = size * u * 0.24; g.strokeStyle = edge; g.strokeText(s, x, y); }
    g.fillStyle = c; g.fillText(s, x, y);
  };
  const rect = (x: number, y: number, rw: number, rh: number, r: number, c: string, edge?: string, lw = 4) => { g.beginPath(); g.roundRect(x, y, rw, rh, Math.max(0, Math.min(r, rw / 2, rh / 2))); g.fillStyle = c; g.fill(); if (edge) { g.strokeStyle = edge; g.lineWidth = lw * u; g.stroke(); } };
  const panel = (x: number, y: number, pw: number, ph: number) => rect(x, y, pw, ph, 14 * u, '#33202ae0', CREAM, 3.5);
  const dot = (x: number, y: number, r: number, c: string, edge = INK, lw = 2.5) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = c; g.fill(); g.strokeStyle = edge; g.lineWidth = lw * u; g.stroke(); };
  const clip = (s: string, max: number) => { if (g.measureText(s).width <= max) return s; while (s.length > 1 && g.measureText(s + '…').width > max) s = s.slice(0, -1); return s + '…'; };

  /** The whole loop, turned the same way as the view. */
  function map(c: T.Track, marks: { x: number; y: number; c: string; big: boolean }[], wreck: { x: number; y: number }, color: string, x: number, y: number, size: number) {
    const turn = S.flat;
    const pts = Array.from({ length: Math.ceil(c.n / 6) }, (_, i) => turn(c.X[i * 6], c.Y[i * 6]));
    const x0 = Math.min(...pts.map(p => p[0])), x1 = Math.max(...pts.map(p => p[0])), y0 = Math.min(...pts.map(p => p[1])), y1 = Math.max(...pts.map(p => p[1])), k = Math.min(size / (x1 - x0), (size * 0.78) / (y1 - y0)), pw = size + 34 * u, ph = size * 0.78 + 34 * u;
    panel(x, y, pw, ph);
    const to = (px: number, py: number) => { const [m, n] = turn(px, py); return [x + pw / 2 + (m - (x0 + x1) / 2) * k, y + ph / 2 + (n - (y0 + y1) / 2) * k] as const; };
    g.lineJoin = 'round';
    for (const [lw, col] of [[12, INK], [7.5, CREAM]] as const) { g.beginPath(); for (let i = 0; i < c.n; i += 6) { const p = to(c.X[i], c.Y[i]); i ? g.lineTo(...p) : g.moveTo(...p); } g.closePath(); g.strokeStyle = col; g.lineWidth = lw * u; g.stroke(); }
    for (const m of marks) { const p = to(m.x, m.y); dot(p[0], p[1], (m.big ? 7 : 5) * u, m.c, m.big ? '#fff' : INK); }
    const p = to(wreck.x, wreck.y); g.save(); g.translate(...p); g.rotate(Math.PI / 4); g.beginPath(); g.rect(-5.5 * u, -5.5 * u, 11 * u, 11 * u); g.fillStyle = color; g.fill(); g.strokeStyle = INK; g.lineWidth = 3 * u; g.stroke(); g.restore();
    return ph;
  }
  /** The wreck, who has it, and how much of a lap they have hauled. */
  function prize(c: T.Track, has: { color: number; name: string; tow: number } | null, words: string, safe: number, x: number, y: number, pw: number) {
    panel(x - pw / 2, y, pw, 72 * u);
    text(c.def.wreck.name.toUpperCase(), x, y + 21 * u, 19, shade(c.def.wreck.color, 0.35), 'center', BODY, null);
    const bx = x - pw / 2 + 18 * u, bw = pw - 36 * u, by = y + 38 * u, bh = 21 * u, f = has ? Math.min(1, has.tow / c.length) : 0;
    rect(bx, by, bw, bh, 10 * u, '#1d1219');
    if (f > 0.005) rect(bx, by, Math.max(bh * 0.7, bw * f), bh, 10 * u, COLORS[has!.color]);
    for (let i = 1; i < P.QUARTERS; i++) { g.fillStyle = f >= i / P.QUARTERS ? '#ffffffcc' : '#ffffff55'; g.fillRect(bx + (bw * i) / P.QUARTERS - u, by, 2 * u, bh); }
    text(has ? `${has.name.toUpperCase()} · ${Math.floor(f * 100)}% OF A LAP` : words.toUpperCase(), x, by + bh / 2 + u, 13.5, '#fff', 'center', BODY, INK);
    if (safe > 0) text(`Can’t be stolen for ${Math.ceil(safe)}`, x, y + 88 * u, 17, '#c4ecfb', 'center', BODY);
  }
  function board(rows: Row[], goal: number, x: number, y: number, length: number) {
    const pw = 190 * u, line = 31 * u;
    panel(x - pw, y, pw, rows.length * line + 46 * u);
    text(`LAPS HAULED · ${goal} WINS`, x - pw / 2, y + 22 * u, 14, '#ffd34d', 'center', BODY, null);
    rows.forEach((r, i) => {
      const Y = y + 52 * u + i * line;
      if (r.mine) rect(x - pw + 6 * u, Y - 14 * u, pw - 12 * u, 28 * u, 8 * u, '#ffffff22');
      dot(x - pw + 24 * u, Y, 9 * u, COLORS[r.color]);
      g.font = `700 ${17 * u}px "${BODY}"`;
      text(clip(r.mine ? 'You' : r.name, 92 * u), x - pw + 42 * u, Y, 17, '#fff', 'left', BODY, null);
      text(String(r.laps), x - 14 * u, Y, 20, '#ffd34d', 'right', DISPLAY, null);
      rect(x - 72 * u, Y - 4 * u, 38 * u, 8 * u, 4 * u, '#1d1219'); rect(x - 72 * u, Y - 4 * u, 38 * u * Math.min(1, r.tow / length), 8 * u, 4 * u, COLORS[r.color]);
      if (r.has) { g.save(); g.translate(x - pw + 24 * u, Y); g.rotate(Math.PI / 4); g.fillStyle = '#fff'; g.fillRect(-3.5 * u, -3.5 * u, 7 * u, 7 * u); g.restore(); }
    });
  }
  function place(n: number) { const s = ['', '1st', '2nd', '3rd'][n] ?? `${n}th`; text(s.slice(0, -2), 26 * u, h - 48 * u, 88, '#ffd34d'); const pw = g.measureText(s.slice(0, -2)).width; text(s.slice(-2), 30 * u + pw, h - 66 * u, 34, '#ffd34d'); }
  function gas(f: number, burning: number, x: number, y: number) {
    text(burning > 0 ? 'BURNING' : 'GAS', x - 165 * u, y - 16 * u, 18, burning > 0 ? '#ffb45a' : '#fff', 'left', BODY);
    rect(x - 170 * u, y, 170 * u, 22 * u, 10 * u, INK, CREAM, 3);
    const v = Math.max(f, burning); if (v > 0.01) rect(x - 166 * u, y + 4 * u, 162 * u * Math.min(1, v), 14 * u, 7 * u, burning > 0 ? '#ff9a3d' : f >= 1 ? '#8ef06a' : '#ffd34d');
  }
  /** Points at something out of view, from the edge of the screen. */
  function pointer(s: string, p: { x: number; y: number }, color: string, big: boolean) {
    const pad = (big ? 64 : 34) * u, top = big ? 118 * u : pad, dx = p.x - w / 2, dy = p.y - h / 2, k = Math.min((w / 2 - pad) / Math.max(1, Math.abs(dx)), (dy < 0 ? h / 2 - top : h / 2 - pad) / Math.max(1, Math.abs(dy)));
    if (k >= 1) return;
    const x = w / 2 + dx * k, y = h / 2 + dy * k, a = Math.atan2(dy, dx), r = (big ? 24 : 13) * u;
    g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(r * 1.5, 0); g.lineTo(-r * 0.5, r); g.lineTo(-r * 0.1, 0); g.lineTo(-r * 0.5, -r); g.closePath();
    g.fillStyle = color; g.strokeStyle = INK; g.lineJoin = 'round'; g.lineWidth = r * 0.32; g.stroke(); g.fill(); g.restore();
    if (s) text(s, x - Math.cos(a) * r * 2, y - Math.sin(a) * r * 1.7, big ? 20 : 14, '#fff', 'center', BODY);
  }
  function key(k: string, words: string, x: number, y: number) {
    g.font = `700 ${18 * u}px "${BODY}"`; const kw = g.measureText(k).width + 22 * u, all = kw + 10 * u + g.measureText(words).width;
    rect(x - all / 2, y - 17 * u, kw, 34 * u, 8 * u, CREAM, INK, 3); text(k, x - all / 2 + kw / 2, y + u, 18, INK, 'center', BODY, null); text(words, x - all / 2 + kw + 10 * u, y + u, 18, '#fff', 'left', BODY);
  }
  return { text, rect, panel, dot, map, prize, board, place, gas, pointer, key, u };
}
