// What is written over the race.
import * as G from './rules.ts';
import * as P from './physics.ts';
import * as T from './track.ts';
import { RIDES } from './rides.ts';
import { INK, words } from './scene.ts';
import type { Ran } from './predict.ts';
import { COLORS } from '../../shared/protocol.ts';

export type Hud = { m: G.View; t: T.Track; cars: { c: Ran; x: number; y: number }[]; focus: Ran | null; mine: boolean; myId: number; settings: G.Settings; headline: { text: string; c: string; at: number } | null; dpr: number; now: number; still: boolean; touch: boolean };
const nth = (n: number) => ['', '1st', '2nd', '3rd'][n] ?? `${n}th`;
export const condColor = (c: number) => (c > 60 ? '#8ed04b' : c > 30 ? '#f08a24' : '#e2402b');

export function paintHud(g: CanvasRenderingContext2D, w: number, h: number, s: Hud) {
  const { m, focus } = s, tall = w < h * 0.9, u = Math.max(0.42 * s.dpr, Math.min(w / (tall ? 700 : 1200), h / 675)), W = w / u, H = h / u, small = s.touch || W < 900 || h / s.dpr < 420;
  g.save(); g.scale(u, u);
  const T1 = (t: string, x: number, y: number, px: number, c: string, align: CanvasTextAlign = 'left', font = 'Bricolage Grotesque') => words(g, t, x, y, px, c, null, align, font);
  const panel = (x: number, y: number, pw: number, ph: number) => { g.beginPath(); g.roundRect(x, y, pw, ph, 16); g.fillStyle = '#33202ae0'; g.fill(); g.strokeStyle = '#fff3dc'; g.lineWidth = 4; g.stroke(); };
  const dot = (x: number, y: number, r: number, c: string, e: string = INK) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = c; g.fill(); g.strokeStyle = e; g.lineWidth = r * 0.28; g.stroke(); };
  const name = (id: number) => (id === s.myId ? 'You' : m.racers.find(r => r.id === id)?.name ?? ''), color = (id: number) => COLORS[m.racers.find(r => r.id === id)?.color ?? 0];
  // The ride.
  if (focus) {
    const r = RIDES[focus.ride];
    panel(20, 20, 236, 108);
    T1(s.mine ? 'YOUR RIDE' : `WATCHING ${name(focus.id).toUpperCase()}`, 38, 43, 15, '#ffd34d');
    g.font = '400 24px "Bagel Fat One"'; T1(r.name, 38, 70, Math.min(24, 24 * 200 / g.measureText(r.name).width), '#fff', 'left', 'Bagel Fat One');
    T1('CONDITION', 38, 103, 13, '#fff');
    g.beginPath(); g.roundRect(128, 94, 110, 18, 9); g.fillStyle = '#150d12'; g.fill();
    if (focus.cond > 0) { g.beginPath(); g.roundRect(128, 94, Math.max(10, focus.cond * 1.1), 18, 9); g.fillStyle = condColor(focus.cond); g.fill(); }
  }
  // Scores.
  const rows = m.racers, bx = W - 208, rh = small && rows.length > 5 ? 26 : 32;
  panel(bx, 20, 188, rows.length * rh + 18);
  rows.forEach((r, i) => {
    const y = 29 + rh / 2 + i * rh;
    if (r.id === s.myId) { g.fillStyle = '#ffffff1f'; g.beginPath(); g.roundRect(bx + 6, y - rh / 2 + 1, 176, rh - 2, 8); g.fill(); }
    dot(bx + 25, y, 10, COLORS[r.color]);
    let t = name(r.id); g.font = '700 18px "Bricolage Grotesque"'; while (t.length > 2 && g.measureText(t).width > 96) t = t.slice(0, -1);
    T1(t, bx + 44, y, 18, '#fff'); T1(String(r.score), bx + 172, y, 20, '#ffd34d', 'right');
  });
  // The map.
  const ms = small ? 88 : 116, mx = 20 + ms / 2 + 12, my = 146 + ms / 2 + 8;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < s.t.n; i += 4) { x0 = Math.min(x0, s.t.X[i]); x1 = Math.max(x1, s.t.X[i]); y0 = Math.min(y0, s.t.Y[i]); y1 = Math.max(y1, s.t.Y[i]); }
  const k = ms / Math.max(x1 - x0, y1 - y0), at = (x: number, y: number): [number, number] => [mx + (x - (x0 + x1) / 2) * k, my - (y - (y0 + y1) / 2) * k];
  panel(20, 140, ms + 26, ms + 20);
  for (const [lw, c] of [[9, INK], [5, '#fff3dc']] as const) { g.beginPath(); for (let i = 0; i <= s.t.n; i += 3) g.lineTo(...at(s.t.X[i % s.t.n], s.t.Y[i % s.t.n])); g.closePath(); g.lineWidth = lw; g.lineJoin = 'round'; g.strokeStyle = c; g.stroke(); }
  const [sx, sy] = at(s.t.X[0], s.t.Y[0]); g.fillStyle = '#e2402b'; g.fillRect(sx - 6, sy - 2, 12, 4);
  for (const q of [...s.cars].sort((a, b) => +(a.c.id === s.myId) - +(b.c.id === s.myId))) dot(...at(q.x, q.y), q.c.id === s.myId ? 8 : 6, color(q.c.id), q.c.id === s.myId ? '#fff' : INK);
  // Place.
  const order = [...m.turns].reverse(), place = order.indexOf(focus?.id ?? 0) + 1;
  if (m.phase === 'race' && place && focus) { const n = nth(place), y = H - (tall ? 150 : 66); g.font = '400 112px "Bagel Fat One"'; const nw = g.measureText(n.slice(0, -2)).width; words(g, n.slice(0, -2), 34, y, 112, '#ffd34d', INK, 'left'); words(g, n.slice(-2), 40 + nw, y - 24, 42, '#ffd34d', INK, 'left'); }
  // Who would pick when.
  if (m.phase === 'race' && m.lap < m.laps && m.turns.length > 1) {
    const n = m.turns.length, gap = small ? 34 : n > 6 ? 56 : 76, pw = Math.max(250, n * gap + 24), px = W - pw - 20, py = small ? 46 + rows.length * rh : H - 112;
    panel(px, py, pw, small ? 66 : 92);
    T1('NEXT LAP’S PICK ORDER', px + 18, py + 22, 15, '#ffd34d');
    m.turns.forEach((id, i) => { const x = px + 30 + i * gap, y = py + (small ? 46 : 58); dot(x, y, small ? 11 : 14, color(id), id === s.myId ? '#fff' : INK); if (!small) T1(n > 6 ? String(i + 1) : nth(i + 1), x + 20, y, 17, id === s.myId ? '#ffd34d' : '#fff'); });
  }
  // Drift charge, beside the car.
  if (s.mine && focus?.drift && m.phase === 'race') {
    const cx = W / 2 - 80, y = H - 34, n = P.tier(focus.charge), c = ['#cfc6cf', '#7fd0ff', '#ffd34d', '#ff6ad0'][n], lo = n ? P.TIERS[n - 1] : 0, hi = P.TIERS[n] ?? lo + 1;
    g.beginPath(); g.roundRect(cx, y - 11, 160, 22, 11); g.fillStyle = INK; g.fill(); g.strokeStyle = '#fff3dc'; g.lineWidth = 3; g.stroke();
    g.beginPath(); g.roundRect(cx + 4, y - 7, Math.max(8, 152 * (n === 3 ? 1 : (focus.charge - lo) / (hi - lo))), 14, 7); g.fillStyle = c; g.fill();
  } else if (s.mine && focus && focus.draft > 0.4 && m.phase === 'race') words(g, 'DRAFTING', W / 2, H - 34, 24, '#c4ecfb', INK);
  // Headlines.
  const top = tall ? 400 : 48;
  if (m.phase === 'grid' && m.left <= 3) { /* the countdown has the screen */ }
  else if (m.phase === 'grid') { words(g, s.t.def.name, W / 2, top + 14, Math.min(54, W / 14), '#ffd34d', INK); if (focus) words(g, s.t.def.tip, W / 2, top + 60, Math.min(22, W / 32), '#fff', INK, 'center', 'Bricolage Grotesque'); words(g, s.mine && focus ? `You’re in ${RIDES[focus.ride].name}. ${RIDES[focus.ride].quirk}` : '', W / 2, top + 92, Math.min(20, W / 34), '#ffd34d', INK, 'center', 'Bricolage Grotesque'); }
  else {
    const pop = s.headline && !s.still ? 1 + Math.max(0, 0.25 - (s.now - s.headline.at)) : 1;
    if (s.headline) words(g, s.headline.text, W / 2, top, 38 * pop, s.headline.c, INK);
    else if (m.rush) words(g, `HURRY! ${Math.ceil(m.left)}`, W / 2, top, 38, '#ff8a70', INK);
    words(g, `LAP ${m.lap} of ${m.laps}`, W / 2, s.headline || m.rush ? top + 40 : top - 6, 24, '#fff', INK, 'center', 'Bricolage Grotesque');
    if (focus && s.mine && focus.life === 'run') { const left = Math.max(0, 1 - Math.max(0, focus.prog) / s.t.length); if (left < 0.12 && !s.headline) words(g, 'THE LINE IS JUST AHEAD', W / 2, top + (m.rush ? 72 : 28), 22, '#ffd34d', INK); }
  }
  g.restore();
}
