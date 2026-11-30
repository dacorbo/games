import { C, Kit, SUNNY, door, win, type Axis, type Side } from '../kit.ts';
import type { World } from '../world.ts';

const K1 = '#d98c5a', K2 = '#c97a4b', K3 = '#e6a36e', SEAM = '#b5693f', MUD = '#b98a58', IRON = '#6d7280', GOLD = '#f2c14a';

export function redRockQuarry(): World {
  const k = new Kit({
    name: 'Red Rock Quarry', w: 66, d: 56, soil: K2, lining: C.dark, ground: ['#dcb878', '#e4c286'],
    paint: (x, z) => Math.abs(z + 0.5) < 3 && Math.abs(x) > 12 ? '#cfa766' : Math.abs(x + 0.5) < 2 && Math.abs(z) > 8 && Math.abs(z) < 18 ? '#d3ae6d' : 0,
    palette: { ...SUNNY, ground: '#dcb878', hemiGround: '#a8834f' },
  });
  mine(k);
  mesa(k);
  rocks(k);
  yard(k);
  // Red's side is the north, blue's the south.
  k.base(0, -1, -24.6, 's'); k.base(1, 1, 24.6, 'n');
  k.scatter([[-9, -10, 'w'], [30, 25, 'n'], [-30, 25, 'e'], [28, -23, 's'], [1, 18, 'n'], [-30, -25, 'e'], [24, 1, 'w'], [-15, 20, 'n'], [15, 22, 'n'], [-23, -1, 'e'], [9, -10, 'w'], [14, -24, 's'], [-9, -25, 's'], [25, 14, 'w'], [-26, 13, 'e'], [30, -11, 's']]);
  return k.done();
}

/** The shaft bends between two ways down. A loop to an ore room leaves it on one side, and on the other a gallery to a cavern under the mesa and a lift shaft beyond. */
function mine(k: Kit) {
  const o = { c: MUD }, narrow = { c: MUD, w: 2, ends: [0, 0] as [0, 0] };
  k.path([[-20, -20], [-20, -8], [-14, -8], [-14, 8], [-20, 8], [-20, 20]], o);
  for (const s of [-1, 1]) k.path([[-22, 8 * s], [-27, 8 * s], [-27, 5 * s]], narrow);
  k.room(-30, -5, -24, 5, { c: MUD, lamp: false });
  k.tunnel('x', 0, -12, -5, narrow);
  k.room(-5, -5, 5, 5, { c: MUD, depth: 4, lamp: false });
  for (const x of [-5, 4]) k.dig(x, -1, x + 1, 1, -3.5, MUD);
  k.path([[5, 0], [9, 0], [9, -4], [12, -4]], narrow);
  k.room(12, -7, 18, -1, { c: MUD });
  // A hole up into the middle of the mesa.
  k.unroof(3, 3, 5, 5); k.ladder(3, 4, -4, 0, 'e');
  // The lift shaft, with its headframe.
  k.unroof(16, -5, 18, -3); k.ladder(18, -4, -3, 0, 'w');
  for (const x of [15.6, 18.4]) for (const z of [-5.5, -2.5]) k.off(0.35, 5, 0.35, C.dark, x, 0, z);
  for (const z of [-5.5, -2.5]) { k.off(3.5, 0.35, 0.4, C.wood, 17, 4.9, z); k.deco(3, 0.25, 0.2, C.wood, 17, 2.7, z); }
  k.hang(17, 4.9, -2.9, 0.6);
  k.off(3.6, 0.3, 3.8, C.red, 17, 5.25, -4); k.off(2.2, 0.3, 2.6, C.red, 17, 5.55, -4);
  k.deco(1.2, 1.2, 0.24, IRON, 17, 3.6, -4); k.deco(0.5, 0.5, 0.3, C.yellow, 17, 3.95, -4); k.deco(0.08, 0.5, 0.08, C.ink, 17, 4.78, -4);
  // Ore room: pillars, seams of gold, a full cart.
  for (const s of [-1, 1]) { k.off(1.2, 2.65, 1.2, SEAM, -27, -3, s * 1.8); k.lamp(-25.2, -0.55, s * 3.4, 8); frame(k, 'x', -27, s * 3.4, 6); }
  k.cart(-28.9, 0, -3); k.lamp(-29, -0.55, 0, 6); k.crate(-29.3, 4.2, 1.1, -3); k.crate(-29.4, -4.3, 0.9, -3);
  ore(k, 'z', -30, -4.6, 4.6, -3); ore(k, 'x', -5, -29.6, -28.2, -3); ore(k, 'x', 5, -25.8, -24.4, -3); ore(k, 'z', -24, -4, 4, -3);
  // Cavern: props under the mesa's middle.
  for (const i of [-1, 1]) for (const j of [-1, 1]) { k.off(0.5, 3.65, 0.5, C.dark, i * 2.2, -4, j * 2.2); k.lamp(i * 3.8, -0.55, j * (i > 0 && j > 0 ? 1.4 : 3.8), 7); }
  for (const j of [-1, 1]) { k.deco(5.6, 0.35, 0.55, C.wood, 0, -0.71, j * 2.2); k.deco(0.5, 0.3, 4, C.wood, j * 2.2, -0.68, 0); }
  ore(k, 'x', -5, -4.6, 4.6, -4); ore(k, 'z', -5, 1.6, 4.6, -4); ore(k, 'x', 5, -4.6, 1, -4); ore(k, 'z', 5, -4.6, -1.6, -4);
  k.cart(0, 0, -4); k.crate(-4.2, 4.2, 1.2, -4); k.crate(-4.3, -4.3, 1, -4); k.crate(4.3, -4.2, 1.3, -4);
  heap(k, -3.4, -2.6, -4); heap(k, 2.9, 1.2, -4);
  // Lift room.
  k.crate(12.8, -1.7, 1.1, -3); k.crate(12.6, -6.4, 0.9, -3); ore(k, 'x', -7, 13.5, 17.5, -3); heap(k, 16.9, -1.6, -3);
  // Rails along the shaft.
  track(k, 'x', 0, -11.5, -5, -3); track(k, 'z', -14, -8, 8, -3); for (const s of [-1, 1]) { track(k, 'x', s * 8, -19.5, -14.6, -3); track(k, 'z', -20, s > 0 ? 8.6 : -14, s > 0 ? 14 : -8.6, -3); }
  for (const z of [-6.4, -2.6, 1.7, 5.6]) frame(k, 'x', -14, z, 4); for (const z of [-11.5, 11.5]) frame(k, 'x', -20, z, 4);
  k.cart(-14, 4.4, -3); heap(k, -15.4, -4, -3); heap(k, -18.6, 10.5, -3); k.crate(-12.6, -9.2, 0.9, -3); k.crate(-21.4, -9.4, 0.8, -3);
  for (const s of [-1, 1]) { ore(k, 'z', -12, s > 0 ? 1.5 : -7, s > 0 ? 7 : -1.5, -3); ore(k, 'z', -22, s > 0 ? 10.5 : -13.5, s > 0 ? 13.5 : -10.5, -3); }
}
/** A timber frame across a tunnel or room. */
function frame(k: Kit, ax: Axis, u: number, v: number, l: number) { for (const s of [-1, 1]) k.deco(0.3, 2.65, 0.3, C.dark, ax === 'x' ? u + s * (l / 2 - 0.15) : u, -3, ax === 'x' ? v : v + s * (l / 2 - 0.15)); ax === 'x' ? k.deco(l - 0.6, 0.28, 0.34, C.wood, u, -0.63, v) : k.deco(0.34, 0.28, l - 0.6, C.wood, u, -0.63, v); }
/** Lumps of gold and darker rock in a wall along an axis, at v across it. */
function ore(k: Kit, ax: Axis, v: number, a: number, b: number, floor: number) {
  for (let u = a + k.rnd(0.1, 0.6); u < b - 0.2; u += k.rnd(0.5, 1.3)) {
    const n = k.rnd(0.18, 0.42), h = k.rnd(0.16, 0.4), y = floor + k.rnd(0.3, 2), c = k.rnd() < 0.42 ? GOLD : k.rnd() < 0.5 ? SEAM : K1, t = k.rnd(0.08, 0.16);
    ax === 'x' ? k.deco(n, h, t, c, u, y, v) : k.deco(t, h, n, c, v, y, u);
  }
}
/** Loose rubble with some gold in it. */
function heap(k: Kit, x: number, z: number, y = 0) { k.off(1, 0.5, 0.9, SEAM, x, y, z); k.off(0.5, 0.3, 0.5, K2, x - 0.1, y + 0.5, z + 0.1); k.deco(0.4, 0.35, 0.4, K1, x + 0.5, y, z + 0.45); k.deco(0.22, 0.2, 0.22, GOLD, x + 0.28, y + 0.5, z - 0.2); k.deco(0.2, 0.22, 0.2, GOLD, x - 0.55, y, z + 0.1); }
function track(k: Kit, ax: Axis, v: number, a: number, b: number, y: number) {
  for (let u = a + 0.3; u <= b - 0.2; u += 1.2) ax === 'x' ? k.deco(0.35, 0.08, 1.7, C.dark, u, y, v) : k.deco(1.7, 0.08, 0.35, C.dark, v, y, u);
  for (const s of [-0.6, 0.6]) ax === 'x' ? k.deco(b - a, 0.12, 0.12, IRON, (a + b) / 2, y + 0.06, v + s) : k.deco(0.12, 0.12, b - a, IRON, v + s, y + 0.06, (a + b) / 2);
}

/** The big one in the middle: the hill on top, and a cross of tunnels below that bends round a pillar. */
function mesa(k: Kit) {
  for (const i of [-1, 1]) for (const j of [-1, 1]) for (const [x0, z0, x1, z1] of [[5.2, 1.8, 11.2, 8.8], [1.8, 5.2, 5.2, 8.8]]) for (let n = 0; n < 2; n++) {
    const out = n * 0.25, X = x1 > 6 ? x1 - out : x1, Z = z1 - out;
    k.span(Math.min(i * x0, i * X), n * 2, Math.min(j * z0, j * Z), Math.max(i * x0, i * X), n * 2 + 2, Math.max(j * z0, j * Z), n ? K2 : K1, { off: true });
  }
  k.off(3.6, 2, 3.6, K2, 0, 0, 0); k.off(3.3, 2, 3.3, K1, 0, 2, 0);
  k.box(22.6, 1.6, 17.8, K3, 0, 4, 0); k.box(12, 1.6, 8, K1, 0, 5.6, 0); k.zone(0, 7.2, 0, 8, 5);
  for (const i of [-1, 1]) {
    k.stairs(i * 6.5, 0, i * 16.4, 2.4, 13, i > 0 ? 'n' : 's', K2, 5.6 / 13, 0.6);
    k.stairs(i * -2.8, 5.6, i * 5.5, 2, 3, i > 0 ? 'n' : 's', K2, 1.6 / 3, 0.6);
    k.bracket(1.2 * i, 2.5, i * 9.2, i > 0 ? 's' : 'n'); k.bracket(i * 11.6, 2.5, 1.2 * i, i > 0 ? 'e' : 'w');
    k.post(i * 10.4, i * 7.4, i > 0 ? 'w' : 'e', 5.6); k.post(i * -10.4, i * 5, i > 0 ? 'e' : 'w', 5.6); k.post(i * 4.6, i * -3.2, i > 0 ? 'w' : 'e', 7.2);
    // Timbers at the four mouths and inside.
    for (const j of [-1, 1]) { k.deco(0.4, 2.9, 0.4, C.dark, j * 1.75, 0, i * 8.95); k.deco(0.4, 2.9, 0.4, C.dark, i * 11.35, 0, j * 1.75); k.deco(0.3, 3.75, 0.3, C.dark, j * 1.66, 0, i * 5.5); k.deco(0.3, 3.75, 0.3, C.dark, i * 5.5, 0, j * 1.66); k.lamp(i * 3.5, 3.78, j * 3.5, 8); }
    k.deco(4.4, 0.4, 0.5, C.wood, 0, 2.9, i * 8.98); k.deco(0.5, 0.4, 4.4, C.wood, i * 11.38, 2.9, 0); k.deco(3.6, 0.3, 0.36, C.wood, 0, 3.7, i * 5.5); k.deco(0.36, 0.3, 3.6, C.wood, i * 5.5, 3.7, 0);
    // Boulders on top to hide behind.
    k.off(1.6, 1.1, 1.2, K2, i * 9, 5.6, i * -3.5); k.off(0.9, 0.6, 0.8, K1, i * 9.1, 5.6, i * -2.4); k.off(1.2, 1.2, 1.6, K2, i * -8.6, 5.6, i * -1); k.off(1.8, 0.9, 1, K1, i * 1.5, 5.6, i * -7);
    heap(k, i * -4.4, i * 4.4); heap(k, i * 4.2, i * -4.4);
    ore(k, 'z', i * 5.2, 2.2, 5, 0); ore(k, 'x', i * -5.2, 2, 5, 0);
  }
  k.crate(-4.5, -4.5, 1, 0);
  ore(k, 'x', 1.8, -1.6, 1.6, 0); ore(k, 'x', -1.8, -1.6, 1.6, 0); ore(k, 'z', 1.8, -1.6, 1.6, 0); ore(k, 'z', -1.8, -1.6, 1.6, 0);
  track(k, 'x', 0, -31, -5, 0); track(k, 'x', 0, 5, 31, 0);
  for (const s of [-1, 1]) { k.off(0.4, 0.8, 1.7, C.dark, s * 31.3, 0, 0); k.deco(0.1, 0.25, 1.5, C.yellow, s * 31.08, 0.45, 0); }
}

/** Layered rock to stand on. Sides named in `flush` rise straight, for ladders and bridges. */
function butte(k: Kit, x0: number, z0: number, x1: number, z1: number, h: number, flush = '') {
  for (let i = 0, y = 0; y < h; i++, y += 2) {
    const n = i * 0.25, at = (s: Side) => flush.includes(s) ? 0 : n, t = Math.min(y + 2, h);
    k.span(x0 + at('w'), y, z0 + at('n'), x1 - at('e'), t, z1 - at('s'), [K1, K2, K3][i % 3], t < h ? { off: true } : {});
  }
}
function rocks(k: Kit) {
  // The tall one, with a bridge across to the mesa.
  butte(k, 17.5, -17, 28.5, -6.4, 5.6); k.stairs(23, 0, -1.65, 2.2, 11, 'n', K2, 5.6 / 11, 0.5);
  k.bridge('x', 14.65, 5.6, -7.9, 6.7, 2);
  k.off(1.6, 1.1, 1.4, K2, 25.5, 5.6, -13.5); k.off(1.2, 0.7, 1, K1, 24.2, 5.6, -13.8); k.off(1.3, 1.2, 1.3, K2, 20.5, 5.6, -11);
  // Two more to hop between.
  k.box(4, 2.8, 4, K2, 14, 0, 15); k.stairs(9.25, 0, 15, 2, 6, 'e', K1, 2.8 / 6, 0.5);
  butte(k, 17.5, 15, 26.5, 19, 2.8, 'w'); k.bridge('x', 16.75, 2.8, 16, 1.5, 1.6); k.off(1.4, 1.1, 1.2, K1, 23.5, 2.8, 18);
  const tops: [number, number, number, number, number, Side, number][] = [[24, 7.5, 28, 12.5, 4, 'w', 10], [-30.5, 2, -23.5, 12, 4, 'e', 7], [-12, 18.5, -6, 23.5, 3.4, 'e', 21], [5.5, -24.5, 12.5, -19.5, 3.6, 'w', -22], [-31, -22.5, -25, -15.5, 4.5, 'e', -19], [-31, 18.5, -25, 23.5, 3, 'e', 21]];
  for (const [x0, z0, x1, z1, h, s, z] of tops) { butte(k, x0, z0, x1, z1, h, s); k.ladder(s === 'e' ? x1 : x0, z, 0, h, s); }
  k.off(1.6, 1.1, 1.3, K2, -28, 4, 9); k.off(1.2, 0.8, 1.1, K1, -27, 4, 4.5); k.off(1.3, 1, 1.2, K1, -28.6, 4.5, -17.4); k.off(1.2, 1, 1.2, K1, -9.5, 3.4, 19.8);
}

function table(k: Kit, x: number, z: number, y = 0) { k.off(1.5, 0.14, 0.9, C.wood, x, y + 0.76, z); for (const i of [-1, 1]) for (const j of [-1, 1]) k.deco(0.14, 0.76, 0.14, C.dark, x + i * 0.6, y, z + j * 0.32); k.barrier(1.4, 0.74, 0.8, x, y, z); k.deco(0.5, 0.06, 0.4, C.cream, x - 0.3, y + 0.9, z); k.deco(0.2, 0.26, 0.2, C.red, x + 0.4, y + 0.9, z); }
/** A row of three, its doors facing east or west. */
function lockers(k: Kit, x: number, z: number, s: 1 | -1) { k.off(0.5, 1.9, 2, IRON, x, 0, z); for (const i of [-1, 0, 1]) { k.deco(0.06, 1.6, 0.54, i ? C.steel : C.blue, x + s * 0.24, 0.15, z + i * 0.64); k.deco(0.05, 0.12, 0.08, C.ink, x + s * 0.27, 0.9, z + i * 0.64 + 0.16); } }
function yard(k: Kit) {
  // Workmen's huts.
  k.house(-13.6, -17.5, 7, 7, { c: C.wood, rc: C.blue, e: [door()], w: [win()], inner: false }); table(k, -12.6, -19.6); lockers(k, -16.4, -19.4, 1); k.crate(-11, -15, 1, 0); k.deco(2.2, 0.04, 1.6, C.red, -13.4, 0.04, -17); k.lamp(-13.6, 2.76, -17.5, 5);
  k.house(15, 23.8, 7, 5.5, { c: C.wood, rc: C.blue, n: [door()], s: [win()], w: [door()], inner: false }); table(k, 16.6, 22.4); lockers(k, 17.7, 24.9, -1); k.crate(12.5, 25.6, 1, 0); k.deco(2.2, 0.04, 1.6, C.red, 14.8, 0.04, 23.8); k.lamp(15, 2.76, 23.8, 5);
  k.house(-13.5, 14, 7, 7, { c: C.wood, r: 'flat', e: [door()], w: [win()], stair: 'w', inner: false }); table(k, -12, 15.8); k.crate(-11, 12, 1, 0); k.lamp(-13, 2.5, 14, 5); k.rail('z', -15.22, 3, 14, 3); k.lantern(-10.2, 3.96, 17.3, 4); k.crate(-11.4, 16.2, 1.1, 3);
  for (const [x, z, w, d] of [[-13.6, -17.5, 7, 7], [15, 23.8, 7, 5.5]]) { k.deco(w - 0.8, 0.05, d - 0.8, C.cream, x, 2.96, z); k.off(0.5, 3, 0.5, IRON, x + 2, 3.2, z - 1.2); k.deco(0.8, 0.2, 0.8, C.ink, x + 2, 6.1, z - 1.2); }
  k.pipe(24, 4.2, 9, 'x', C.steel, 0); k.tower(29, -23, 4.5, C.blue, 'w');
  k.cart(15, 0, 0); k.cart(-15.4, 0, 0); k.cart(27, 0, 0);
  // The crane.
  k.off(1.6, 0.5, 1.6, C.ink, 17, 0, -24); k.off(0.8, 9, 0.8, C.yellow, 17, 0.5, -24); k.off(13, 0.6, 0.6, C.yellow, 12, 9.5, -24); k.deco(1.2, 1, 1.2, IRON, 17.6, 9.3, -24); k.deco(0.1, 3, 0.1, C.ink, 7, 6.5, -24); k.off(1.6, 1.2, 1.6, K2, 7, 5.7, -24); k.deco(1.7, 0.16, 1.7, C.ink, 7, 6.4, -24);
  for (const y of [2.5, 5, 7.5]) k.deco(0.86, 0.3, 0.86, C.ink, 17, y, -24);
  for (const [x, z, s] of [[16, 6, 1.4], [17.3, 6.3, 1.1], [-15.6, 6, 1.5], [-12.4, -10, 1.4], [14, -14, 1.3], [14.8, -15.4, 1.2], [-22.4, 14, 1.2], [30, 2.4, 1.3], [-2.6, 13.5, 1.4], [2.6, -13.5, 1.4], [-25, -10, 1.4], [-24, -10.8, 1], [20.5, -18.6, 1.2], [10.5, 18.8, 1.3]]) k.crate(x, z, s, 0);
  for (const [x, z, w, d, c] of [[13, 9, 0.8, 3, C.blue], [-14, -5, 0.8, 3, C.red], [-3.4, 16.4, 3, 0.8, C.red], [3.4, -16.8, 3, 0.8, C.blue], [30, 17, 1, 3, C.red], [-16, 23, 3, 0.8, C.blue], [-24, -13.5, 3, 0.8, C.blue], [20, 11, 3, 0.8, C.yellow], [-20.8, -2.8, 0.8, 3, C.yellow], [30.6, -9, 3, 0.8, C.red], [-1, 19.2, 0.8, 1.6, C.blue]] as [number, number, number, number, string][]) k.cover(x, z, w, d, c, 1.3, 0);
  for (const [x, z] of [[30.5, 22], [-30.8, 14], [19.5, -24], [-19, 26.8], [6.8, 25.4], [30.6, -4], [-31.6, -8], [12.3, -9.5]]) k.cactus(x, z, 0);
  for (const [x, z] of [[9.4, -12.2], [-9.8, 12.4], [26.8, 21], [-24.6, -24], [20, 8.4], [-30, -1.8]]) heap(k, x, z);
  for (const [x, z, o] of [[-19, -3.9, 's'], [20.5, 2.3, 'n'], [-27, -12.8, 'e'], [22, 13.6, 'n'], [-5.6, 16, 'e'], [5.6, -16.4, 'w'], [27, -20.6, 's'], [-20.4, 24.2, 'n'], [-21, 12.6, 'e'], [21.6, 25, 'n']] as [number, number, Side][]) k.post(x, z, o, 0);
  k.hang(7, 5.7, -24, 0.7);
  // Boulders and stacks of planks shorten the long views.
  const boulder = (x: number, z: number, n: number) => { k.off(2.4 * n, 1.5 * n, 2 * n, K1, x, 0, z); k.off(1.7 * n, 0.8 * n, 1.5 * n, K2, x - 0.1, 1.5 * n, z + 0.1); };
  boulder(30.8, 8.6, 1.1); boulder(-30.9, -5.4, 1); boulder(-23.6, 17.4, 0.8); boulder(-8.4, -13.6, 1); boulder(8.8, 11.6, 0.8);
  for (const [x, z] of [[-20, 4.4], [20.4, 22]]) for (let i = 0; i < 4; i++) k.off(3.2, 0.3, 1.4 - (i & 1) * 0.16, i & 1 ? C.wood : '#b87d42', x, i * 0.3, z);
}
