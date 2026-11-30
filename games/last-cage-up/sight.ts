// What a miner can see and hear. Server side only: the browser is told, never works it out.
import * as G from './rules.ts';
import { AIR, WALL, matOf, type Ground } from './mine.ts';
import { cellAt } from './physics.ts';

const STEP = 0.5, RAYS = Array.from({ length: 132 }, (_, i) => [Math.cos(i / 66 * Math.PI) * STEP, Math.sin(i / 66 * Math.PI) * STEP]);
/** Calls `see` for each cell the lamp shows, some more than once. Always all of those right beside them, which they may be digging. */
export function lamp(g: Ground, x: number, y: number, see: (i: number) => void) {
  const { W, H, cells } = g;
  for (let j = Math.floor(y) - 2; j <= y + 2; j++) for (let i = Math.floor(x) - 2; i <= x + 2; i++) if (i >= 0 && j >= 0 && i < W && j < H) see(j * W + i);
  for (const [dx, dy] of RAYS) {
    let px = x, py = y, through = 0, last = -1;
    for (let d = 0; d < G.LAMP; d += STEP) {
      px += dx; py += dy;
      const i = Math.floor(py) * W + Math.floor(px);
      if (px < 0 || py < 0 || px >= W || py >= H) break;
      const m = matOf(cells[i]);
      if (m !== AIR && (through += m === WALL ? STEP * 2 : STEP) > G.PIERCE) break;
      if (i !== last) { see(i); last = i; }
    }
  }
}
/** Whether nothing solid is between two points. */
export function clear(g: Ground, x0: number, y0: number, x1: number, y1: number) {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.3);
  for (let k = 1; k < n; k++) if (matOf(cellAt(g, Math.floor(x0 + (x1 - x0) * k / n), Math.floor(y0 + (y1 - y0) * k / n))) !== AIR) return false;
  return true;
}
/** A clear line to any part of a miner. */
export const sees = (g: Ground, a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y) <= G.SIGHT && (clear(g, a.x, a.y, b.x, b.y) || clear(g, a.x, a.y - 0.6, b.x, b.y - 0.6));
/** How far a miner is heard, at work or on the move. */
export const loudness = (load: number, leader: boolean) => G.NOISE * (1 + 3 * Math.min(1, load / 20)) * (leader ? G.LEADER_NOISE : 1);
/** Only an eighth of the compass and one of three strengths, so a sound never gives a place away. */
export function heard(a: { x: number; y: number }, b: { x: number; y: number }, reach: number, k: G.Noise['k']): G.Noise | null {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  if (d > reach) return null;
  return { k, dir: (Math.round(Math.atan2(b.y - a.y, b.x - a.x) / (Math.PI / 4)) + 8) % 8, loud: d < reach / 3 ? 3 : d < reach * 2 / 3 ? 2 : 1 };
}
