// What each ride looks like: solid boxes in its own frame, drawn far to near.
import * as T from './track.ts';
import { INK, fill, shadow, tone, type Box, type Eye, type V3 } from './scene.ts';
import { RIDES } from './rides.ts';
import { label } from '../../kit/canvas/text.ts';
import { COLORS } from '../../shared/protocol.ts';
import { hash, shade } from '../../shared/client/draw.ts';

export type Pose = { ride: number; cond: number; color: number; x: number; y: number; z: number; h: number; pitch: number; roll: number; steer: number; now: number; drift: number; stun: number; driver: boolean; ghost?: boolean };
const hex = (c: string, f: number) => '#' + shade(c, f).match(/\d+/g)!.map(v => (+v).toString(16).padStart(2, '0')).join('');

export function drawRide(e: Eye, t: T.Track | null, p: Pose) {
  const ride = RIDES[p.ride], C = COLORS[p.color], D = hex(C, -0.2), { g } = e, hurt = 1 - p.cond / 100;
  // A drift swings the tail out further than the physics does.
  const yaw = p.h + p.drift * 0.12 + (p.stun > 0 ? Math.sin(p.now * 20) * 0.08 : 0), s = Math.sin(yaw), c = Math.cos(yaw);
  const away = Math.cos(yaw) * e.cos + Math.sin(yaw) * e.sin, side = Math.sin(yaw) * e.cos - Math.cos(yaw) * e.sin; // how much it points away from us, and to our right
  shadow(e, t, p.x, p.y, yaw, ride.w * 1.15, ride.l * 1.08, t ? 0 : p.z);
  const at = (a: number, b: number, u: number): V3 => [p.x + a * c + b * s, p.y - a * s + b * c, p.z + u + b * p.pitch + a * p.roll];
  type Part = { key: number; draw: () => void };
  const parts: Part[] = [], far = e.at(p.x, p.y, p.z).d > 70;
  /** Boxes lower down and further off go first. */
  const key = (a: number, b: number, u: number) => (b * away - a * side) - u * 1.9;
  const add = (a: number, b: number, u: number, draw: () => void, bias = 0) => parts.push({ key: key(a, b, u) - bias, draw });
  const B = (a: number, b: number, u: number, w: number, l: number, h: number, col: string, lean = 0, leanL = lean, bias = 0) => add(a, b, u, () => solid([a, b, u, w, l, h, lean, leanL], col), bias);
  const solid = ([a, b, u, w, l, h, lean = 0, leanL = lean]: Box, col: string) => {
    const v: V3[] = [];
    for (const top of [0, 1]) for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) v.push(at(a + i * w / 2 * (top ? 1 - lean : 1), b + j * l / 2 * (top ? 1 - leanL : 1), u + (top ? h : 0)));
    faces(v, col);
  };
  const faces = (v: V3[], col: string) => { for (const [ids, f] of [[[4, 5, 6, 7], 0.2], [[0, 1, 5, 4], -0.12], [[2, 3, 7, 6], -0.12], [[1, 2, 6, 5], -0.28], [[3, 0, 4, 7], -0.28]] as [number[], number][]) { const q = ids.map(i => v[i]); if (shows(q)) fill(e, q, tone(col, f), far ? 0 : 0.028); } };
  const shows = ([p, q, r]: V3[]) => { const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], wx = r[0] - p[0], wy = r[1] - p[1], wz = r[2] - p[2]; return (uy * wz - uz * wy) * (e.x - p[0]) + (uz * wx - ux * wz) * (e.y - p[1]) + (ux * wy - uy * wx) * (e.z - p[2]) > 0; };
  /** A flat shape, drawn only from its front unless `both`. */
  const Q = (pts: V3[], col: string, bias = 0.4, edge = 0.02, both = false) => { const m = pts.reduce((o, q) => [o[0] + q[0] / pts.length, o[1] + q[1] / pts.length, o[2] + q[2] / pts.length], [0, 0, 0]); add(m[0], m[1], m[2], () => { const w = pts.map(q => at(...q)); if (both || shows(w)) fill(e, w, col, edge); }, bias); };
  const back = (a: number, b: number, u: number, w: number, h: number, col: string, bias = 1.2) => Q([[a - w / 2, b, u], [a + w / 2, b, u], [a + w / 2, b, u + h], [a - w / 2, b, u + h]], col, bias);
  const front = (a: number, b: number, u: number, w: number, h: number, col: string, bias = 1.2) => Q([[a + w / 2, b, u], [a - w / 2, b, u], [a - w / 2, b, u + h], [a + w / 2, b, u + h]], col, bias);
  const sides = (x: number, b: number, u: number, l: number, h: number, col: string, bias = 0.9) => { Q([[x, b - l / 2, u], [x, b + l / 2, u], [x, b + l / 2, u + h], [x, b - l / 2, u + h]], col, bias); Q([[-x, b + l / 2, u], [-x, b - l / 2, u], [-x, b - l / 2, u + h], [-x, b + l / 2, u + h]], col, bias); };
  const dot = (a: number, b: number, u: number, r: number, col: string, bias = 0.3, edge = 0.025) => add(a, b, u, () => { const q = e.at(...at(a, b, u)); if (q.d < 0.7) return; g.beginPath(); g.arc(q.x, q.y, q.k * r, 0, 7); g.fillStyle = col; g.fill(); if (edge) { g.strokeStyle = INK; g.lineWidth = Math.max(0.8, q.k * edge); g.stroke(); } }, bias);
  const wheels = (w: number, l: number, r = 0.6, flat = hurt > 0.75) => { for (const j of [1, -1]) for (const i of [-1, 1]) { const turned = j > 0 ? p.steer * 0.35 : 0; add(i * w, j * l, 0, () => { const v: V3[] = [], rr = flat && i * j > 0 ? r * 0.8 : r; for (const top of [0, 1]) for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const a = x * 0.17, b = y * rr * 0.55; v.push(at(i * w + a * Math.cos(turned) + b * Math.sin(turned), j * l - a * Math.sin(turned) + b * Math.cos(turned), top ? rr : 0)); } faces(v, '#3a3038'); }, -4); } };
  const lights = (b: number, a: number, u: number, w = 0.34, h = 0.2) => { for (const i of [-1, 1]) back(i * a, b, u, w, h, hurt > 0.55 && i > 0 ? '#5b3038' : '#ff5a4a'); };
  const lamps = (b: number, a: number, u: number, w = 0.34, h = 0.2) => { for (const i of [-1, 1]) front(i * a, b, u, w, h, hurt > 0.4 && i < 0 ? '#6b6550' : '#fff3b0'); };
  const head = (a: number, b: number, u: number) => {
    if (!p.driver) return;
    B(a, b, u, 0.62, 0.36, 0.42, C, 0.15);
    add(a, b, u + 0.5, () => {
      const q = e.at(...at(a + p.steer * 0.06, b, u + 0.68)), k = q.k; if (q.d < 0.7) return;
      g.lineWidth = Math.max(0.8, k * 0.025); g.strokeStyle = INK;
      g.beginPath(); g.arc(q.x, q.y, k * 0.27, 0, 7); g.fillStyle = '#f0c49c'; g.fill(); g.stroke();
      if (away < -0.2) { g.fillStyle = INK; for (const i of [-1, 1]) { g.beginPath(); g.arc(q.x + i * k * 0.1, q.y + k * 0.04, k * 0.035, 0, 7); g.fill(); } }
      g.beginPath(); g.arc(q.x, q.y - k * 0.04, k * 0.3, Math.PI, 0); g.closePath(); g.fillStyle = C; g.fill(); g.stroke();
    }, 1.4);
  };
  switch (p.ride) {
    case 0: // sports car
      wheels(0.82, 1.3, 0.62); B(0, 0, 0.3, 1.95, 4.1, 0.46, C, 0.06, 0.03); B(0, 1.1, 0.72, 1.6, 1.5, 0.2, C, 0.15); B(0, -0.35, 0.72, 1.5, 1.3, 0.06, '#4a3038');
      Q([[-0.75, 0.45, 0.8], [0.75, 0.45, 0.8], [0.6, 0.1, 1.25], [-0.6, 0.1, 1.25]], '#a9dbe8aa', 0.5, 0.025, true); B(0, -1.45, 0.74, 1.7, 0.7, 0.16, D); B(0, -1.85, 1, 1.9, 0.3, 0.08, hex(C, -0.35)); for (const i of [-1, 1]) B(i * 0.7, -1.85, 0.8, 0.1, 0.16, 0.22, INK);
      back(0, -2.06, 0.36, 0.7, 0.18, '#f5f1e6'); lights(-2.06, 0.68, 0.5, 0.42, 0.16); lamps(2.06, 0.66, 0.46); for (const i of [-1, 1]) dot(i * 0.42, -2.08, 0.36, 0.09, '#8a98a5', 1.6); head(0, -0.35, 0.72); break;
    case 1: // sedan
      wheels(0.82, 1.45, 0.58); B(0, 0, 0.34, 2, 4.5, 0.56, C, 0.04, 0.02); B(0, 0.05, 0.9, 1.75, 2.2, 0.62, C, 0.17, 0.24);
      Q([[-0.68, -0.99, 0.98], [0.68, -0.99, 0.98], [0.6, -0.82, 1.42], [-0.6, -0.82, 1.42]], '#8fc3d4', 0.5); Q([[0.68, 1.1, 0.98], [-0.68, 1.1, 0.98], [-0.6, 0.93, 1.42], [0.6, 0.93, 1.42]], '#8fc3d4', 0.5);
      Q([[0.87, -0.8, 0.98], [0.87, 0.85, 0.98], [0.76, 0.7, 1.4], [0.76, -0.65, 1.4]], '#8fc3d4', 0.5); Q([[-0.87, 0.85, 0.98], [-0.87, -0.8, 0.98], [-0.76, -0.65, 1.4], [-0.76, 0.7, 1.4]], '#8fc3d4', 0.5);
      lights(-2.26, 0.72, 0.6); lamps(2.26, 0.72, 0.56); back(0, -2.26, 0.46, 0.6, 0.2, '#f5f1e6'); B(0, -2.25, 0.32, 1.9, 0.12, 0.16, '#c9d0d4'); dot(0, -0.1, 1.62, 0.12, C, 0.2); break;
    case 2: // limo
      wheels(0.82, 2.2, 0.58); B(0, 0, 0.34, 2, 6.4, 0.58, '#f5f1e6', 0.04, 0.01); B(0, -0.2, 0.92, 1.75, 4.2, 0.6, '#f5f1e6', 0.15, 0.12); sides(0.83, -0.2, 1, 3.6, 0.36, '#4a4458'); sides(1.02, 0, 0.55, 5.8, 0.12, C);
      Q([[-0.68, -2.26, 1], [0.68, -2.26, 1], [0.62, -2.1, 1.42], [-0.62, -2.1, 1.42]], '#4a4458', 0.5); Q([[0.68, 1.86, 1], [-0.68, 1.86, 1], [-0.62, 1.72, 1.42], [0.62, 1.72, 1.42]], '#8fc3d4', 0.5);
      lights(-3.21, 0.72, 0.6); lamps(3.21, 0.72, 0.56); back(0, -3.21, 0.44, 0.7, 0.2, C); for (const i of [-1, 1]) { B(i * 0.75, 2.9, 0.9, 0.04, 0.04, 0.4, INK); Q([[i * 0.75, 2.9, 1.15], [i * 0.75, 2.6, 1.15], [i * 0.75, 2.6, 1.35], [i * 0.75, 2.9, 1.35]], C, 0.4, 0.02, true); } break;
    case 3: // hearse
      wheels(0.85, 1.6, 0.65); B(0, 0, 0.4, 2.1, 5, 0.6, '#3b3446'); B(0, -0.3, 1, 1.95, 3.9, 0.82, '#3b3446', 0.1, 0.05); sides(0.95, -0.9, 1.12, 2, 0.46, '#c9b7d6'); sides(1.06, 0, 0.62, 4.8, 0.08, C);
      Q([[-0.75, -2.27, 1.06], [0.75, -2.27, 1.06], [0.68, -2.2, 1.68], [-0.68, -2.2, 1.68]], '#c9b7d6', 0.5); Q([[-0.72, -2.28, 1.06], [-0.1, -2.21, 1.66], [-0.7, -2.22, 1.66]], '#7b4b7e', 0.8); Q([[0.72, -2.28, 1.06], [0.7, -2.22, 1.66], [0.1, -2.21, 1.66]], '#7b4b7e', 0.8);
      Q([[0.8, 1.66, 1.08], [-0.8, 1.66, 1.08], [-0.74, 1.6, 1.66], [0.74, 1.6, 1.66]], '#8fc3d4', 0.5); lights(-2.52, 0.82, 0.6, 0.3, 0.28); lamps(2.52, 0.8, 0.6); back(0, -2.52, 0.45, 1.95, 0.1, C); dot(0, -0.5, 1.95, 0.17, C); dot(0.14, -1, 1.92, 0.12, '#fff3dc'); dot(-0.14, -0.9, 1.92, 0.12, C); break;
    case 4: // golf cart
      wheels(0.68, 0.95, 0.5); B(0, 0, 0.35, 1.6, 2.9, 0.3, '#f5f1e6'); B(0, 1.05, 0.65, 1.5, 0.7, 0.42, '#f5f1e6', 0.1, 0.25); B(0, -0.25, 0.65, 1.4, 0.6, 0.3, C); B(0, -0.6, 0.85, 1.4, 0.16, 0.45, C); B(0, -1.15, 0.6, 1.2, 0.5, 0.9, hex(C, -0.35)); for (const [i, l] of [[-0.35, 0.5], [0, 0.7], [0.35, 0.4]]) { B(i, -1.15, 1.5, 0.06, 0.06, l, '#8a98a5'); dot(i, -1.15, 1.5 + l, 0.1, '#c9d0d4'); }
      for (const i of [-1, 1]) for (const j of [0.8, -0.8]) B(i * 0.7, j, 0.65, 0.07, 0.07, 1.4, '#51606e'); B(0, 0, 2.05, 1.7, 2.3, 0.14, C, 0.06, 0.06, 1.5); lights(-1.46, 0.6, 0.42, 0.22, 0.14); lamps(1.46, 0.5, 0.66, 0.24, 0.2); head(-0.3, -0.25, 0.92); break;
    case 5: // bathtub
      wheels(0.75, 0.95, 0.5); B(0, 0, 0.35, 1.5, 2.7, 0.75, '#f3eee4', -0.16, -0.06); Q([[-0.74, -1.3, 1.12], [0.74, -1.3, 1.12], [0.74, 1.3, 1.12], [-0.74, 1.3, 1.12]], '#a6dff0', 0.1, 0.03); B(0, 1.2, 1.1, 0.16, 0.16, 0.7, '#e0b34a', 0, 0, 0.3); B(0, 1.05, 1.7, 0.14, 0.42, 0.12, '#e0b34a', 0, 0, 0.3); back(0, -1.42, 0.55, 1.2, 0.2, C); sides(0.82, 0, 0.6, 2.2, 0.18, C); head(0, 0.1, 1.15);
      ([[-0.4, -0.7], [0.45, -0.8], [0, -1], [-0.6, 0.2], [0.55, 0], [0.2, -0.6], [-0.1, -0.75], [-0.3, 0.8], [0.4, 0.7]] as const).forEach(([a, b], i) => dot(a, b, 1.18 + hash(i) * 0.16 + Math.sin(p.now * 5 + i) * 0.03, 0.15 + hash(i + 4) * 0.13, '#fff', 0.8, 0.014)); break;
    case 6: // ice cream truck
      wheels(0.85, 1.4, 0.65); B(0, -0.45, 0.4, 2.2, 3.6, 2.1, '#f9d4df', 0.03); B(0, 1.75, 0.4, 2, 1.1, 1.15, C, 0.08, 0.2); back(0, -2.27, 0.45, 2.1, 0.22, C); back(0, -2.26, 1.2, 1.5, 0.78, '#fff6e8'); add(0, -2.3, 1.6, () => { if (away < 0.2) return; const q = e.at(...at(0, -2.3, 1.6)); if (q.k > 11) label(g, 'MR DRIP', q.x, q.y, q.k * 0.36, { color: '#c9406e', edge: null }); }, 2.4);
      for (let i = -4; i < 4; i++) back(i * 0.25 + 0.125, -2.3, 2.2, 0.25, 0.24, i % 2 ? '#e2402b' : '#fff', 1.6); lights(-2.28, 0.85, 0.78, 0.28, 0.2); lamps(2.31, 0.7, 0.75); sides(1.12, -0.5, 1.4, 1.8, 0.7, '#5b4a55'); sides(1.14, -0.5, 1.3, 2.1, 0.12, '#fff6e8', 1.3); Q([[0.85, 2.15, 1.05], [-0.85, 2.15, 1.05], [-0.8, 2, 1.5], [0.8, 2, 1.5]], '#8fc3d4', 0.6);
      Q([[-0.25, -0.4, 3.25], [0.25, -0.4, 3.25], [0, -0.4, 2.5]], '#d99a4e', 0.2, 0.03, true); dot(0, -0.4, 3.45, 0.33, '#fff0d2', 0.4); dot(0, -0.4, 3.82, 0.11, '#e2402b', 0.6); break;
    case 7: // sofa
      wheels(0.95, 0.8, 0.4); B(0, 0, 0.3, 2.3, 2, 0.5, C); for (const i of [-1, 1]) B(i * 0.5, 0.15, 0.8, 0.95, 1.5, 0.22, hex(C, 0.25), 0.06); B(0, -0.85, 0.7, 2.2, 0.45, 1.05, C, 0.05); for (const i of [-1, 1]) B(i * 1.05, 0, 0.5, 0.4, 2, 0.75, D, 0.05); for (const i of [-1, 0, 1]) dot(i * 0.65, -1.1, 1.3, 0.06, D, 1.4); back(0, -1.09, 0.42, 1.6, 0.2, '#6b4a3c'); B(0.72, 0.35, 1.02, 0.1, 0.5, 0.06, INK); head(-0.45, 0, 1.0); break;
    case 8: // mower
      wheels(0.62, 0.8, 0.5); B(0, 0.75, 0.4, 0.85, 1.3, 0.62, C, 0.08, 0.1); B(0, 0.1, 0.25, 1.7, 1.1, 0.16, '#33202a'); B(0, -0.75, 0.4, 1.1, 0.9, 0.3, D); B(0, -0.75, 0.7, 0.8, 0.6, 0.16, '#33202a'); B(0, -1.05, 0.86, 0.75, 0.14, 0.5, '#33202a'); B(0, 0.15, 0.9, 0.07, 0.3, 0.35, '#8a98a5'); B(0.5, 0.9, 0.95, 0.09, 0.09, 0.6, '#51606e'); lamps(1.42, 0.25, 0.65, 0.2, 0.16); lights(-1.21, 0.42, 0.45, 0.16, 0.12); B(0, -1.35, 0.3, 1.2, 0.5, 0.6, '#8a7a4a'); head(0, -0.7, 0.9); break;
    default: // shopping cart
      wheels(0.45, 0.75, 0.28); B(0, 0, 0.3, 1.05, 1.8, 0.1, '#8a98a5'); B(0, 0.1, 0.55, 0.9, 1.6, 0.9, '#c9d4da', -0.2); head(0, 0.15, 1.2);
      for (let i = 0; i < 6; i++) Q([[-0.44 + i * 0.17, -0.72, 0.57], [-0.41 + i * 0.17, -0.72, 0.57], [-0.49 + i * 0.205, -0.88, 1.42], [-0.53 + i * 0.205, -0.88, 1.42]], '#75838f', 1.2, 0);
      for (let i = 1; i < 4; i++) { back(0, -0.72 - i * 0.04, 0.57 + i * 0.21, 0.95 + i * 0.04, 0.03, '#75838f', 1.3); sides(0.46 + i * 0.023, 0.1, 0.57 + i * 0.21, 1.6, 0.03, '#75838f'); } B(0, -1.05, 1.42, 1.2, 0.12, 0.12, C); for (const i of [-1, 1]) B(i * 0.42, -0.8, 0.4, 0.06, 0.06, 1.1, '#8a98a5'); B(0.2, 0.55, 1.1, 0.3, 0.2, 0.5, '#e0a53a'); B(-0.25, 0.6, 1.1, 0.22, 0.22, 0.4, '#5f9466');
  }
  // Sooty dents and bits hanging off, worse the worse it is.
  for (let i = 0; i < Math.floor(hurt * 7); i++) { const a = (hash(i + p.ride * 7) - 0.5) * ride.w * 0.75, u = 0.42 + hash(i + 30) * 0.45, r = 0.05 + hash(i + 60) * 0.09; Q(Array.from({ length: 7 }, (_, k): V3 => [a + Math.cos(k * 0.9) * r * (0.8 + hash(k + i) * 0.6), -ride.l / 2 - 0.02, u + Math.sin(k * 0.9) * r]), '#2b1d2688', 2, 0); }
  if (hurt > 0.5) B(ride.w * 0.3, -ride.l / 2 - 0.12, 0.08, ride.w * 0.6, 0.1, 0.12, '#8a98a5', 0, 0, 1);
  if (p.ghost) g.globalAlpha = 0.4;
  parts.sort((a, b) => b.key - a.key);
  for (const q of parts) q.draw();
  g.globalAlpha = 1;
}
/** One ride on its own, for the garage and the tutorial. */
export function portrait(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, ride: number, cond: number, color: number, yaw: number, makeEye: typeof import('./scene.ts').makeEye, driver = false, now = 0) {
  const size = Math.max(RIDES[ride].l * 0.8, ride === 6 ? 4 : 3.1), F = Math.min(w, h * 1.35) * 1.85, e = makeEye(g, w, h, 0, -size * 2.2, 2.6, 0, F * 0.98, y + h * 0.54 - (F * 0.98 * (2.6 - (ride === 6 ? 1.7 : 0.8))) / (size * 2.2), x + w / 2);
  drawRide(e, null, { ride, cond, color, x: 0, y: 0, z: 0, h: yaw, pitch: 0, roll: 0, steer: 0, now, drift: 0, stun: 0, driver });
}
