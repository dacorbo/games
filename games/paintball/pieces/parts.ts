// Shapes that several pieces share.
import { C, OUT, cut, type Axis, type Kit, type Rect, type Side } from '../kit.ts';

export const K1 = '#d98c5a', K2 = '#c97a4b', K3 = '#e6a36e', SEAM = '#b5693f', IRON = '#6d7280', GOLD = '#f2c14a', BRICK = '#a8a39a';
/** A box `l` long along an axis and `t` thick across it, u along and v across. */
export const bar = (k: Kit, ax: Axis, l: number, h: number, t: number, c: string, u: number, y: number, v: number, off = false) =>
  ax === 'x' ? k[off ? 'off' : 'deco'](l, h, t, c, u, y, v) : k[off ? 'off' : 'deco'](t, h, l, c, v, y, u);
/** Layered rock to stand on. Sides named in `flush` rise straight, for ladders and bridges. */
export function butte(k: Kit, x0: number, z0: number, x1: number, z1: number, h: number, flush = '') {
  for (let i = 0, y = 0; y < h; i++, y += 2) {
    const n = i * 0.25, inset = (s: Side) => flush.includes(s) ? 0 : n, t = Math.min(y + 2, h);
    k.span(x0 + inset('w'), y, z0 + inset('n'), x1 - inset('e'), t, z1 - inset('s'), [K1, K2, K3][i % 3], t < h ? { off: true } : {});
  }
}
/** Lumps of gold and darker rock in a wall along an axis, at v across it. */
export function ore(k: Kit, ax: Axis, v: number, a: number, b: number, floor: number) {
  for (let u = a + k.rnd(0.1, 0.6); u < b - 0.2; u += k.rnd(0.5, 1.3))
    bar(k, ax, k.rnd(0.18, 0.42), k.rnd(0.16, 0.4), k.rnd(0.08, 0.16), k.rnd() < 0.42 ? GOLD : k.rnd() < 0.5 ? SEAM : K1, u, floor + k.rnd(0.3, 2), v);
}
/** Cuts a hole in the floor a house has just been given. */
export function hatch(k: Kit, hole: Rect) {
  const i = k.boxes.findIndex(b => b.deco && b.c === C.floor && b.x0 < hole[0] && b.x1 > hole[2] && b.z0 < hole[1] && b.z1 > hole[3]);
  if (i < 0) throw new Error('A hatch must be inside a house, away from its walls');
  const [f] = k.boxes.splice(i, 1);
  for (const [x0, z0, x1, z1] of cut([f.x0, f.z0, f.x1, f.z1], [hole])) k.span(x0, f.y0, z0, x1, f.y1, z1, f.c, { deco: true });
}
/** Steps outside up to a landing at `h`, whose middle is at x, z, climbing towards `dir`. */
export function outsideStairs(k: Kit, x: number, z: number, h: number, w: number, dir: Side, c: string) {
  const [i, j] = OUT[dir], n = Math.ceil(h / 0.5), run = 0.6;
  k.stairs(x - i * (n * run + w / 2 - run / 2), 0, z - j * (n * run + w / 2 - run / 2), w, n, dir, c, h / n, run);
  k.box(w, 0.3, w, c, x, h - 0.3, z);
  for (const a of [-1, 1]) k.off(0.25, h - 0.3, 0.25, C.dark, x + (i || a) * (w / 2 - 0.13), 0, z + (j || a) * (w / 2 - 0.13));
}
export function barrel(k: Kit, x: number, z: number, y: number) { k.off(0.8, 1.1, 0.8, '#b07a44', x, y, z); for (const h of [0.15, 0.8]) k.deco(0.86, 0.12, 0.86, C.ink, x, y + h, z); }
