import { C, Kit, door, win, type Opening, type Rect, type Side } from '../kit.ts';
import type { World } from '../world.ts';

const SEWER = '#8f8c88', WET = '#77756f', BRICK = '#a8a39a', PEACH = '#f0b8a0', SKY = '#a9d2e8', SAND = '#f2d9a8', MINT = '#cfe3b4';

/** Plaza tiles, then a ring of dirt road round it. */
function paint(x: number, z: number) {
  const a = Math.abs(x + 0.5), b = Math.abs(z + 0.5);
  return a < 10 && b < 9 ? ((x >> 1) + (z >> 1) & 1 ? '#d8c9a4' : '#d0bf98') : b > 9 && b < 13 && a < 27 || a > 10 && a < 14 && b < 24 ? '#d9bf85' : 0;
}

export function oldTown(): World {
  const k = new Kit({ name: 'Old Town', w: 64, d: 56, paint, soil: C.stone2, lining: C.stone2 });
  sewers(k);
  plaza(k);
  houses(k);
  yards(k);
  // Red's side is the west and blue's the east, and each is the other turned half round.
  k.base(0, -23, -24.6, 's'); k.base(1, 23, 24.6, 'n');
  k.scatter([[-29, -10, 'e'], [27, 19, 'n'], [15, -25, 's'], [-8, 20, 'n'], [-7, -18, 's'], [-29, 18, 'e'], [28, -6, 'w'], [8, 17, 'n'], [-15, 4, 'e'], [-18, -14, 'e'], [5, -16, 's'], [29, -20, 'w'], [25, 8, 'n'], [-19, 15, 'e'], [17, -14, 's'], [18, 15, 'w']]);
  return k.done();
}

/** Four ways down lead round bends to a cistern under the plaza. Two of them meet in each of two side rooms, and two manholes come up by the corner houses. */
function sewers(k: Kit) {
  const o = { c: SEWER, beams: false, ends: [1, 0] as [1, 0] }, both = (f: (s: 1 | -1) => void) => { f(1); f(-1); };
  const turn = (s: number, [a, b, c, d]: Rect): Rect => s > 0 ? [a, b, c, d] : [-c, -d, -a, -b];
  k.room(-6, -6, 6, 6, { c: SEWER, lamp: false });
  both(s => {
    k.path([[-26 * s, 0], [-12 * s, 0], [-12 * s, -4 * s], [-6 * s, -4 * s]], o);
    k.path([[0, -24 * s], [0, -12 * s], [4 * s, -12 * s], [4 * s, -6 * s]], o);
    k.room(...turn(s, [-16, -16, -8, -10]), { c: SEWER });
    k.tunnel('z', -12 * s, Math.min(-10 * s, -6 * s), Math.max(-10 * s, -6 * s), { ...o, ends: [0, 0], w: 2, lamps: false });
    k.tunnel('x', -13 * s, Math.min(-8 * s, -2 * s), Math.max(-8 * s, -2 * s), { ...o, ends: [0, 0], w: 2 });
    k.room(...turn(s, [14, -10, 20, -6]), { c: SEWER });
    k.tunnel('z', 17 * s, Math.min(-6 * s, -2 * s), Math.max(-6 * s, -2 * s), { ...o, ends: [0, 0], w: 2, lamps: false });
    const [mx0, mz0, mx1, mz1] = turn(s, [14, -9, 16, -7]);
    k.unroof(mx0, mz0, mx1, mz1);
    k.ladder(14 * s, -8 * s, -3, 0, s > 0 ? 'e' : 'w');
    for (const i of [-1, 1]) k.deco(2.4, 0.05, 0.2, C.stone, 15 * s, 0, -8 * s + i * 1.1);
    for (const i of [-1, 1]) k.deco(0.2, 0.05, 2, C.stone, 15 * s + i * 1.1, 0, -8 * s);
    // A stream runs down the middle, with a dry ledge each side.
    for (const r of [[-19, -1, -11, 1], [-13, -5, -11, -1], [-11, -5, -5, -3], [-1, -17, 1, -11], [1, -13, 5, -11], [3, -11, 5, -5]] as Rect[]) {
      const q = turn(s, r);
      k.dig(...q, -3.35, WET); k.water(...q, -3.15);
    }
    // Planks over it.
    for (const [x, z, w, d] of [[-16.5, 0, 1.2, 2.4], [-12, -4.2 + 1.7, 2.4, 1.2], [0, -14.5, 2.4, 1.2], [4, -8.5, 2.4, 1.2]]) k.box(w, 0.1, d, C.wood, x * s, -3.06, z * s);
    // Stone ribs.
    for (const [ax, u, v] of [['x', -19.5, 0], ['x', -15.5, 0], ['x', -8.5, -4], ['z', -17.5, 0], ['z', -15, 0], ['z', -8.2, 4]] as ['x' | 'z', number, number][]) rib(k, ax, u * s, v * s);
    // Stores and junk in the side rooms.
    const bar = (x: number, z: number) => barrel(k, x * s, z * s, -3);
    bar(-15.4, -15.4); bar(-14.6, -15.4); bar(-15.4, -14.6); k.crate(-9 * s, -15 * s, 1.2, -3); k.crate(-9.1 * s, -15 * s, 0.8, -1.8);
    k.off(0.5, 1.9, 3, C.dark, -15.7 * s, -3, -12.4 * s); for (const y of [-2.5, -1.9, -1.3]) k.deco(0.56, 0.08, 2.8, C.wood, -15.7 * s, y, -12.4 * s);
    bar(19.5, -9.5); bar(19.5, -8.7); k.crate(19.2 * s, -6.8 * s, 1, -3);
    // Pipes along the walls.
    for (const [ax, u, v, l] of [['x', -13.2, 1.82, 4.5], ['z', -14.5, -1.8, 7], ['x', -9, -5.8, 4]] as ['x' | 'z', number, number, number][]) ax === 'x' ? k.deco(l, 0.18, 0.18, '#7f9a6a', u * s, -1.1, v * s) : k.deco(0.18, 0.18, l, '#7f9a6a', v * s, -1.1, u * s);
  });
  // Odd bricks in the walls.
  const brick = (ax: 'x' | 'z', a: number, b: number, v: number) => { for (let u = a + k.rnd(0.3, 1.2); u < b - 0.5; u += k.rnd(0.9, 2.4)) { const y = -2.7 + Math.floor(k.rnd(0, 7)) * 0.28, c = k.rnd() < 0.5 ? '#8f8a80' : '#b6b0a4'; ax === 'x' ? k.deco(0.55, 0.24, 0.06, c, u, y, v) : k.deco(0.06, 0.24, 0.55, c, v, y, u); } };
  both(s => { for (const [ax, a, b, v] of [['x', -16, -10, 2], ['x', -20, -14, -2], ['z', -2, 2, -10], ['x', -10, -6, -2], ['x', -10, -6, -6], ['z', -18, -14, -2], ['z', -18, -14, 2], ['z', -10, -6, 6], ['z', -10, -6, 2], ['x', -16, -8, -16], ['z', -16, -10, -16], ['x', 14, 20, -10], ['z', -6, 2, 6], ['x', -6, 2, -6]] as ['x' | 'z', number, number, number][]) brick(ax, ...(s > 0 ? [a, b] : [-b, -a]) as [number, number], v * s); });
  // The cistern: a walk round a pool, open to the plaza in the middle.
  k.dig(-5, -5, 5, 5, -3.35, WET); k.water(-5, -5, 5, 5, -3.15);
  k.unroof(-2, -2, 2, 2);
  for (const i of [-1, 1]) for (const j of [-1, 1]) { k.off(1, 3, 1, BRICK, i * 3, -3.35, j * 3); k.deco(1.3, 0.25, 1.3, C.stone, i * 3, -0.6, j * 3); k.lamp(i * 4.6, -0.55, j * 4.6, 7); }
  k.ladder(-2, 0, -3.35, 0, 'e');
  k.box(3, 0.1, 1.2, C.wood, -3.6, -3.06, 0);
  for (const s of [-1, 1]) k.off(4.6, 0.3, 0.3, C.stone, 0, 0, s * 2.15);
  k.off(0.3, 0.3, 4, C.stone, 2.15, 0, 0);
}
function rib(k: Kit, ax: 'x' | 'z', u: number, v: number, w = 4) {
  for (const s of [-1, 1]) ax === 'x' ? k.deco(0.5, 2.65, 0.3, BRICK, u, -3, v + s * (w / 2 - 0.15)) : k.deco(0.3, 2.65, 0.5, BRICK, v + s * (w / 2 - 0.15), -3, u);
  ax === 'x' ? k.deco(0.5, 0.3, w - 0.6, BRICK, u, -0.65, v) : k.deco(w - 0.6, 0.3, 0.5, BRICK, v, -0.65, u);
}

/** A tower on legs stands over the cistern, with the hill on top and stairs from both sides. */
function plaza(k: Kit) {
  for (const i of [-1, 1]) for (const j of [-1, 1]) { k.off(1, 5, 1, C.stone, i * 3, 0, j * 3); k.deco(1.3, 0.4, 1.3, C.stone2, i * 3, 0, j * 3); k.deco(1.3, 0.3, 1.3, C.stone2, i * 3, 4.7, j * 3); }
  k.box(8, 0.5, 8, C.stone, 0, 5, 0);
  k.railing([-4, -4, 4, 4], 5.5, [['e', -2.4, 1.6], ['w', 2.4, 1.6]], 0.8, C.stone, 0.3);
  for (const s of [-1, 1]) { k.stairs(s * 9.5, 0, s * -2.4, 1.6, 10, s > 0 ? 'w' : 'e', C.stone, 0.5, 0.58); k.deco(0.06, 0.8, 1.6, C.red, s * 4.02, 4.9, s * 1.2, {}); k.deco(0.07, 0.3, 1.58, C.cream, s * 4.02, 5.15, s * 1.2); }
  k.zone(0, 5.5, 0, 5, 5);
  // Under the tower and on its corners.
  for (const i of [-1, 1]) { k.hang(i * 2.4, 5, 0, 0.6); for (const j of [-1, 1]) k.lantern(i * 3.8, 6.52, j * 3.8, 4); }
  for (const [x, z, c] of [[-7, 6, C.red], [7.5, 7, C.blue], [-7.5, -7, C.yellow], [7, -6.6, C.green]] as [number, number, string][]) {
    k.stall(x, z, c);
    for (let i = 0; i < 4; i++) k.deco(0.5, 0.2, 0.5, [C.red, C.yellow, C.leaf3, '#e8863c'][i], x - 1 + i * 0.66, 1.1, z + 0.1);
  }
}

type Place = [x: number, z: number, w: number, d: number];
function houses(k: Kit) {
  const s2: Opening[] = [win(-2), win(2)];
  // The four corners.
  k.house(-18.5, -16, 9, 8, { fl: 2, c: SAND, s: [door(-2), win(2)], e: [door()], up: { s: [door()], n: s2 }, inner: false });
  k.house(18.5, 16, 9, 8, { fl: 2, c: C.cream, rc: C.green, n: [door(2), win(-2)], w: [door()], s: [door()], stair: 'e', up: { n: [door()], s: s2 }, inner: false });
  k.house(18.5, -16, 9, 8, { fl: 2, c: SKY, r: 'flat', w: [], s: [door(2), win(-2)], up: { w: [], e: [win()] }, gaps: [['w', -3, 1.6]], stair: 'w' });
  k.house(-18.5, 16, 9, 8, { c: PEACH, r: 'flat', n: [door(2), win(-2)], e: [door()], s: [win()], w: [win()], stair: 'w', gaps: [['s', 2, 1.4]] });
  k.ladder(-16.5, 20, 0, 3, 's');
  // Outside stairs to the blue roof.
  k.stairs(13, 0, -11.2, 1.8, 12, 'n', C.wood, 0.5, 0.6);
  k.box(1.8, 0.3, 1.9, C.wood, 13, 5.7, -19.05); k.off(0.16, 0.7, 1.9, C.dark, 12.18, 6, -19.05); k.off(1.64, 0.7, 0.16, C.dark, 13.08, 6, -19.92);
  for (const z of [-18.4, -19.8]) k.off(0.25, 5.7, 0.25, C.dark, 12.25, 0, z);
  // Balconies on the gabled corners.
  for (const s of [-1, 1]) {
    const x = s * 18.5, z = s * 11.1;
    k.box(4, 0.2, 1.8, C.wood, x, 2.8, z);
    k.rail('x', x, 3, z - s * 0.82, 4); for (const i of [-1, 1]) { k.rail('z', x + i * 1.92, 3, z + s * 0.08, 1.64); k.off(0.2, 2.8, 0.2, C.dark, x + i * 1.85, 0, z - s * 0.7); }
  }
  // Furniture. Floors are at 0 and 3.
  for (const [s, rug] of [[-1, C.blue], [1, C.red]] as [number, string][]) {
    const x = s * 18.5, z = s * 16;
    k.deco(2.6, 0.04, 2, rug, x - s * 0.4, 0.04, z + s * 0.6); table(k, x - s * 0.4, z + s * 0.8);
    shelf(k, x - s * 3.8, z + s * 2.4, s < 0 ? 'e' : 'w'); barrel(k, x + s * 3.6, z - s * 3.1);
    bed(k, x - s * 2.9, z + s * 2.2, 3, rug); shelf(k, x - s * 3.8, z - s * 2, s < 0 ? 'e' : 'w', 3); k.deco(2, 0.04, 1.6, rug, x + s * 0.4, 3, z - s * 0.4); k.crate(x - s * 0.2, z + s * 3, 0.9, 3);
    k.lamp(x, 2.6, z, 5); k.lamp(x, 5.76, z, 5);
  }
  table(k, 18.8, -16); k.lamp(18.5, 2.6, -16, 5); k.lamp(18.5, 5.6, -16, 5); bed(k, 16.4, -18.2, 3, C.yellow); k.crate(17.2, -13.1, 1, 3); table(k, 19.6, -18.1, 3);
  k.crate(17.6, -15.4, 1.1, 6); k.off(1.2, 1, 1.2, C.steel, 20, 6, -18.6); k.deco(1.3, 0.12, 1.3, C.ink, 20, 7, -18.6);
  table(k, -17.4, 17); k.lamp(-18.2, 2.5, 16, 5); barrel(k, -15, 19.1); k.crate(-19.5, 13.8, 1.1, 3); k.off(1.2, 1, 1.2, C.steel, -15.4, 3, 17.4); k.deco(1.3, 0.12, 1.3, C.ink, -15.4, 4, 17.4);
  // Cottages.
  const small: [...Place, string, string, Partial<Record<Side, Opening[]>>][] = [
    [-6.5, -18, 6, 7, MINT, C.dark, {}], [6.8, -18, 6, 7, SAND, C.red, { e: [door()], n: [win()] }], [-6.8, 18.5, 6, 7, SKY, C.blue, { w: [door()], s: [win()] }], [7, 18.5, 6, 7, PEACH, C.red, {}],
    [-24.5, -6.5, 6, 6, MINT, C.green, { e: [door()], n: [win()] }], [24.5, 6.5, 6, 6, SAND, C.red, { w: [door()], s: [win()] }],
  ];
  for (const [x, z, w, d, c, rc, o] of small) {
    k.house(x, z, w, d, { c, rc, ...o, inner: false });
    const t = z < 0 ? 1 : -1;
    k.lamp(x, 2.76, z, 4); k.off(1, 0.9, 1.6, C.wood, x - 1.8 * t, 0, z - 1.5 * t); k.deco(1.1, 0.1, 1.7, C.cream, x - 1.8 * t, 0.88, z - 1.5 * t); barrel(k, x + 2.1 * t, z + (d / 2 - 0.9) * t);
    k.deco(2, 0.04, 1.4, rc, x, 0.04, z);
    chimney(k, x + 1.4 * t, z + t * 1.6, 3);
  }
  // Ceilings, and railings beside the stairs.
  for (const [x, z, w, d, , , ] of small) k.deco(w - 0.8, 0.05, d - 0.8, C.cream, x, 2.96, z);
  for (const s of [-1, 1]) { k.deco(8.2, 0.05, 7.2, C.cream, s * 18.5, 5.96, s * 16); k.rail('z', s * 21.22, 3, s * 16, 3); }
  for (const [x, y, z] of [[15.78, 3, -16], [21.22, 6, -16], [-21.22, 3, 16]]) k.rail('z', x, y, z, 3);
  chimney(k, -21, -18, 6); chimney(k, 21, 18, 6);
  // Awnings and flower boxes.
  for (const [x, y, z, w, d, c] of [[-20.5, 2.5, -11.5, 2.4, 1, C.red], [20.5, 2.5, -11.5, 2.4, 1, C.blue], [-16.5, 2.4, 11.5, 2.4, 1, C.red], [7, 2.4, 14.6, 2.4, 0.9, C.green], [-6.5, 2.4, -14.1, 2.4, 0.9, C.yellow]] as [number, number, number, number, number, string][]) { k.deco(w, 0.14, d, c, x, y, z); k.deco(w / 5, 0.16, d + 0.02, C.cream, x - w / 4, y - 0.01, z); k.deco(w / 5, 0.16, d + 0.02, C.cream, x + w / 4, y - 0.01, z); }
  for (const [x, z, y] of [[-16.5, -11.83, 0.6], [16.5, -11.83, 0.6], [16.5, -11.83, 3.6], [-20.5, 11.83, 0.6], [16.5, 11.83, 0.6]]) {
    k.deco(1.7, 0.3, 0.3, C.dark, x, y, z);
    for (let i = 0; i < 4; i++) k.deco(0.28, 0.25, 0.26, [C.red, C.yellow, '#f08ab0', C.cream][i], x - 0.6 + i * 0.4, y + 0.3, z);
  }
}
function chimney(k: Kit, x: number, z: number, y: number) { k.off(0.9, 3.2, 0.9, '#a9644c', x, y + 0.55, z); k.deco(1.1, 0.25, 1.1, C.stone, x, y + 3.6, z); }
function table(k: Kit, x: number, z: number, y = 0) {
  k.off(1.6, 0.14, 1, C.wood, x, y + 0.76, z); for (const i of [-1, 1]) for (const j of [-1, 1]) k.deco(0.14, 0.76, 0.14, C.dark, x + i * 0.66, y, z + j * 0.38);
  // Filled underneath, so nobody wedges in.
  k.barrier(1.5, 0.74, 0.9, x, y, z); k.deco(0.3, 0.2, 0.3, C.red, x + 0.3, y + 0.9, z);
}
function bed(k: Kit, x: number, z: number, y: number, c: string) { k.off(1.3, 0.5, 2.1, C.wood, x, y, z); k.deco(1.2, 0.12, 1.45, c, x, y + 0.5, z + 0.25); k.deco(0.9, 0.16, 0.45, C.cream, x, y + 0.5, z - 0.75); }
function shelf(k: Kit, x: number, z: number, s: Side, y = 0) {
  const i = s === 'e' ? 1 : -1;
  k.off(0.5, 2, 1.8, C.dark, x, y, z);
  for (const h of [0.35, 0.95, 1.55]) { k.deco(0.06, 0.42, 1.6, '#8c5a35', x + i * 0.24, y + h, z); for (let j = 0; j < 5; j++) k.deco(0.1, 0.24 + (j * 7 % 3) * 0.05, 0.2, [C.red, C.blue, C.yellow, C.leaf2, C.cream][(j * 3 + Math.round(h * 5)) % 5], x + i * 0.26, y + h + 0.01, z - 0.6 + j * 0.3); }
}
function barrel(k: Kit, x: number, z: number, y = 0) { k.off(0.8, 1.1, 0.8, '#b07a44', x, y, z); for (const h of [0.15, 0.8]) k.deco(0.86, 0.12, 0.86, C.ink, x, y + h, z); }

function yards(k: Kit) {
  k.tower(27, -23, 4, C.red, 's'); k.tower(-27, 23, 4, C.blue, 'n');
  for (const s of [-1, 1]) {
    const at = (x: number, z: number): [number, number] => [x * s, z * s];
    for (const [x, z, n] of [[-10.6, 8.2, 1.4], [-13, -9, 1.3], [-25, 11.5, 1.4], [-26.3, 11.8, 1.1], [-12.5, -24, 1.4], [-4, 11.2, 1.2], [-9, -10.2, 1.1]]) k.crate(...at(x, z), n, 0);
    k.cover(...at(-11.6, 4), 1, 3, s > 0 ? C.red : C.blue, 1.3, 0); k.cover(...at(-5, -10.6), 3, 0.8, s > 0 ? C.blue : C.red, 1.3, 0); k.cover(...at(-29.8, -22.6), 3, 0.8, s > 0 ? C.blue : C.red, 1.3, 0); k.cover(...at(-20, 9.2), 3, 0.7, C.yellow, 1.3, 0);
    k.tree(...at(-29.5, -13), 1.2, 0); k.tree(...at(-29, 16.6), 1.2, 0); k.tree(...at(-12.6, 25), 1.2, 0); k.tree(...at(-23.5, 25.5), 1, 0); k.tree(...at(-15, -25.5), 0.9, 0);
    k.bush(...at(-28, 4), 1, 0); k.bush(...at(-24, 22.5), 1, 0); k.bush(...at(-24, -11), 1, 0); k.bush(...at(-10.6, -24.6), 1, 0); k.bush(...at(-29.8, -19.5), 1, 0);
    // Garden walls break up the long views along the fence.
    hedge(k, ...at(-11, 25.4), 1, 4.4); hedge(k, ...at(-25, 4.4), 3, 0.9); k.off(0.5, 1.9, 4, C.stone, ...at3(s, -25.6, -17.6)); k.deco(0.7, 0.2, 4.2, C.cream, -25.6 * s, 1.9, -17.6 * s);
    // Street lamps and benches.
    for (const [x, z] of [[-10.4, 1.8], [10.4, 10.4], [-21.5, 10.4]]) { k.off(0.22, 3.2, 0.22, C.ink, x * s, 0, z * s); k.deco(0.5, 0.4, 0.5, '#fff0b0', x * s, 3.2, z * s, { glow: true }); k.deco(0.62, 0.14, 0.62, C.ink, x * s, 3.6, z * s); k.lamps.push({ x: x * s, y: 3.4, z: z * s, i: 6, night: true }); }
    for (const [x, z] of [[-9.2, 10.6], [2.6, 8.4]]) { k.off(2, 0.5, 0.6, C.wood, x * s, 0, z * s); k.off(2, 0.6, 0.14, C.dark, x * s, 0.5, (z + 0.23) * s); }
    k.post(-28.5 * s, 0.5 * s, s > 0 ? 'e' : 'w', 0); k.post(-16.5 * s, -23.5 * s, s > 0 ? 's' : 'n', 0); k.post(-2.6 * s, 13.6 * s, s > 0 ? 's' : 'n', 0);
    // A handcart of hay.
    k.off(2.4, 0.9, 1.4, '#e3c463', -26.4 * s, 0.35, -13.2 * s + 0); k.deco(2.6, 0.2, 1.6, C.dark, -26.4 * s, 0.3, -13.2 * s); for (const i of [-1, 1]) k.deco(0.7, 0.7, 0.12, C.dark, -26.4 * s, 0, -13.2 * s + i * 0.84);
  }
}
const at3 = (s: number, x: number, z: number): [number, number, number] => [x * s, 0, z * s];
function hedge(k: Kit, x: number, z: number, w: number, d: number) { k.off(w, 2, d, C.leaf, x, 0, z); k.deco(w + 0.2, 0.4, d + 0.2, C.leaf2, x, 2, z); }
