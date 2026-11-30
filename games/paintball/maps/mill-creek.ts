import { CAP } from '../world.ts';
import { C, Kit, cut, door, win, type Rect, type Side } from '../kit.ts';

const EARTH = '#9c7647', SAND = '#dcc088', CLAY = '#b9a27a', HAY = '#e3b94a', GREEN = ['#8fcf5f', '#78bd4e', '#83c957'];
/** Middle of the creek. */
const rv = (x: number) => Math.round(Math.sin(x * 0.11) * 4);
/** How deep its bed is, given the corner of a column. Every step is low enough to climb out by. */
const bed = (x: number, z: number) => { const a = Math.abs(z + 0.5 - rv(x)); return a > 4 ? 0 : a > 3 ? -0.5 : a > 2 ? -0.9 : -1.3; };
const WATER = -0.6, DEEP = 4;

/** Woods either side of a creek, with a mill to hold. */
export function millCreek() {
  const k = new Kit({ name: 'Mill Creek', w: 68, d: 54, paint: (x, z) => bed(x, z) < 0 ? SAND : x >= -26 && x < -18 && z >= 14 && z < 21 ? C.floor : Math.abs(x - 10.5) < 2 ? '#d9bf85' : 0 });
  k.dig(-34, -9, 34, 9, bed);
  for (let a = -34, x = -33; x <= 34; x++) if (x === 34 || rv(x) !== rv(a)) { k.water(a, rv(a) - 4, x, rv(a) + 4, WATER); a = x; }
  mill(k);
  under(k);
  hillock(k);
  // Over the creek.
  k.bridge('z', 11, 0.3, rv(11), 10, 3.6);
  k.bridge('z', -24, 0.3, rv(-24), 10, 2.6);
  k.box(1.2, 0.8, 10.4, C.trunk, 27, -0.4, rv(27));
  for (const z of [-3, 1, 4.2]) k.deco(1.3, 0.1, 0.3, C.dark, 27, 0.35, rv(27) + z);

  // Houses.
  k.house(-21, -17, 11, 9, { fl: 2, c: C.red, rc: C.cream, s: [door(0, 3.2, 2.5)], n: [door(2, 2.4, 2.5), win(-3)], e: [win(1.5)], w: [door(1.6)], up: { s: [win(-3), win(0, 2), win(3)], n: [win(-3), win(3)] }, stair: 'e', inner: false });
  for (const [x, z, y] of [[-25, -19.6, 0], [-25, -18.2, 0], [-25, -18.9, 0.9], [-17.6, -13.7, 0], [-24.8, -14.4, 3], [-23.2, -14.4, 3]]) hay(k, x, z, y);
  k.house(20, 17, 9, 8, { fl: 2, c: '#a9d2e8', rc: C.red, n: [door(-1.5), win(2)], w: [door(1.5)], s: [win(-2), win(2)], e: [door(-2.4)], stair: 's' });
  table(k, 18.4, 14.6, 3); bedstead(k, 22, 14.6, 3); table(k, 21.2, 16.6);
  k.house(-22, 18, 8, 7, { c: '#f2d9a8', r: 'flat', n: [door(1)], e: [door(-1.2)], w: [win()], s: [win()], stair: 's', inner: false });
  k.house(3, -20, 7, 6, { c: '#cfe3b4', rc: C.blue, e: [door()], w: [door(1)], n: [win()], s: [win(1.2)], inner: false });
  table(k, 2.2, -21); bedstead(k, 4.8, -22);
  k.house(3.4, 18.5, 7, 6, { c: '#f0b8a0', rc: C.dark, e: [door(1)], w: [door(-1)], n: [win()], s: [win()], inner: false });
  table(k, 3, 19.6); k.crate(1.4, 20.6, 1);
  hatch(k, [-25.6, 14.9, -18.4, 21.1], [-25, 16, -24, 18]);
  for (const z of [15.95, 18.05]) k.off(1, 0.8, 0.1, C.dark, -24.5, 0, z);

  // Treehouses.
  k.treehouse(-15, 10, 's', [['e', 0, 1.6]]); k.treehouse(-3, 10, 's', [['w', 0, 1.6], ['e', 1.2, 1.6]]); k.treehouse(7, 11.4, 's', [['w', -0.2, 1.6]]);
  k.rope('x', 10, -12.5, -5.5, 4.3); k.rope('x', 11.2, -0.5, 4.5, 4.3, 0.4);
  k.crate(-16.6, 11.6, 0.8, 4.3); k.crate(8.7, 13, 0.8, 4.3);

  // Things to hide behind.
  k.pipe(28.6, -18.6, 9, 'z'); k.pipe(-30, 12.4, 8, 'z'); k.pipe(11.6, 24, 8, 'x');
  k.tower(30.6, 14, 4, C.blue, 'n'); k.tower(-30.6, -22, 4, C.red, 's');
  for (const [x, z] of [[5.6, -5], [29, -7], [15, 11.2], [-17.6, -9.6], [-12.4, 20]]) k.logs(x, z);
  for (const [x, z, s] of [[12.6, 15.4, 1.4], [-0.6, 14.4, 1.2], [7.6, -14.4, 1.4], [8.3, -13.1, 1], [-13.6, -13.6, 1.4], [-15.2, 16.6, 1.3], [25, 9.8, 1.4], [-29, 20.4, 1.4], [8.8, -22.4, 1.4], [30.6, -11.8, 1.4], [14.2, 19.6, 1.3], [31, 8.6, 1.2], [-11, 14.8, 1.4], [-19.8, 8.6, 1.2], [20.6, -22, 1.3]]) k.crate(x, z, s);
  for (const [x, z, w, d, c] of [[6, 8.8, 3, 0.8, C.red], [-22, -8.4, 3, 0.8, C.blue], [15.4, -4.4, 0.8, 2.4, C.red], [-8, 24, 3, 0.8, C.red], [-16.4, 22.6, 0.8, 3, C.red], [14, -22.6, 3, 0.8, C.blue], [-26, 7, 3, 0.8, C.blue], [20, 10.4, 3, 0.8, C.yellow], [25.6, -13, 0.8, 3, C.red], [-13.4, -19, 0.8, 3, C.yellow], [-7.4, -18.6, 0.8, 3, C.red]] as const) k.cover(x, z, w, d, c);
  for (const [x, z] of [[-32, 6.4], [-13.6, 25], [-14.4, -24.6], [-5.4, -25], [20.4, -25.2], [32, -24.6], [-19.6, 25], [8, 25.6], [32.4, 3.4], [-32.2, -6.6], [-32, 25], [24, -19.4]]) k.tree(x, z, 1.25);
  for (const [x, z] of [[-27.4, 10.4], [17.4, 9], [7, -9.4], [-13.4, -9.2], [30, 6.2], [-2, 22], [16, 24.6], [-10.6, 12], [24.4, -6.4], [-20.6, -11], [28.4, -24.6]]) k.bush(x, z);
  for (const [x, z, w, d] of [[-30, -7.4, 5, 1.2], [26, 8.2, 5, 1.2], [18.6, 11.6, 1.2, 4]] as const) hedge(k, x, z, w, d);
  for (const [x, z, o] of [[8.4, -5.4, 'e'], [13.6, 9.4, 'w'], [-26.2, -5.8, 'e'], [-21.8, 6, 'w'], [25.4, -5.6, 'e'], [-8, 15.4, 's'], [-10.8, -22.6, 'w'], [26.6, 20, 'w'], [-28, -8.8, 'n'], [-2, -20.6, 'n'], [9.6, 16.4, 'e'], [23.6, -22.4, 'w'], [-30.8, 18.2, 'e'], [2.2, 6.6, 'n']] as [number, number, Side][]) k.post(x, z, o, 0);
  k.base(0, -30.6, -13.4, 'e'); k.base(1, 29.2, 23.6, 'n');
  k.scatter([[6, -24, 'w'], [-31, 20, 'n'], [31, 18, 'w'], [-31, -21, 'e'], [2, 17, 'w'], [31, -17, 's'], [-6, -12, 'w'], [17, 15, 'e'], [-17, 10, 'n'], [-17, -20, 's'], [19, -24, 's'], [11, 24, 'w'], [-20, 19, 'n'], [-30, 10, 'n'], [-1, -19, 's'], [0, 5, 'n']]);
  return k.done();
}
/** A hedge, to hide behind and so that nobody sees right across. */
const hedge = (k: Kit, x: number, z: number, w: number, d: number) => { k.off(w, 1.6, d, C.leaf, x, 0, z); k.off(w - 0.4, 0.5, d - 0.4, C.leaf2, x, 1.6, z); };
const table = (k: Kit, x: number, z: number, y = 0) => { k.off(1.5, 0.12, 0.9, C.wood, x, y + 0.75, z); for (const i of [-1, 1]) k.off(0.14, 0.75, 0.7, C.dark, x + i * 0.55, y, z); };
const bedstead = (k: Kit, x: number, z: number, y = 0) => { k.off(1.9, 0.45, 1, C.wood, x, y, z); k.off(1.4, 0.12, 0.9, C.blue, x - 0.2, y + 0.45, z); k.off(0.4, 0.16, 0.8, C.cream, x + 0.7, y + 0.45, z); };
const hay = (k: Kit, x: number, z: number, y = 0) => { k.off(1.5, 0.9, 1.1, HAY, x, y, z); for (const i of [-1, 1]) k.deco(0.1, 0.92, 1.12, C.dark, x + i * 0.4, y, z); };
const barrel = (k: Kit, x: number, z: number, y = 0) => { k.off(0.8, 1.1, 0.8, C.dark, x, y, z); for (const a of [0.15, 0.8]) k.deco(0.86, 0.12, 0.86, C.steel, x, y + a, z); };
/** Cuts a hole in the floor a house has just been given. */
function hatch(k: Kit, [x0, z0, x1, z1]: Rect, hole: Rect) {
  k.boxes.splice(k.boxes.findIndex(b => b.deco && b.c === C.floor && b.x0 < hole[0] && b.x1 > hole[2] && b.z0 < hole[1] && b.z1 > hole[3]), 1);
  for (const r of cut([x0, z0, x1, z1], [hole])) k.span(r[0], 0, r[1], r[2], 0.04, r[3], C.floor, { deco: true });
}

/** Two floors of millstones and sacks under a roof with three ways up: inside, the steps behind, and the rope bridge. */
function mill(k: Kit) {
  const x = 16.5, z = -12;
  k.house(x, z, 10, 9, { fl: 2, r: 'flat', w: [door(1.6), win(-2)], s: [door(-1), win(2.6)], e: [win(-2.4, 1.2)], n: [win(-3), win(3)], up: { w: [win(2.4)], s: [win(-2.6), win(2.6)], n: [win(-3)], e: [win(3, 1)] }, stair: 'e', inner: false, gaps: [['n', -2.9, 2.2], ['w', 0.8, 1.6]] });
  k.zone(x, 6, z, 5, 5);
  // The race and its wheel.
  k.dig(22, -16, 25, 0, (x0, z0) => Math.min(bed(x0, z0), z0 === -16 || x0 !== 23 ? -0.5 : -0.9), SAND);
  k.water(22, -16, 25, rv(23) - 4, WATER);
  k.wheel(22.3, 1.6, -11, 2.1, 10);
  k.deco(1.7, 0.4, 0.4, C.trunk, 22, 1.4, -11);
  for (const a of [-1, 1]) k.deco(0.12, 3.2, 0.3, C.wood, 22.3 + a * 0.4, 0.1, -11).rx = a * 0.6;
  for (const a of [-1, 1]) k.deco(0.12, 0.3, 3.2, C.wood, 22.3 + a * 0.4, 1.5, -11).rx = a * 0.2;
  // Steps behind.
  k.stairs(20.4, 0, -17.5, 1.8, 12, 'w', C.wood);
  k.box(1.8, 0.3, 1.8, C.wood, 12.6, 5.7, -17.5);
  k.off(0.25, 5.7, 0.25, C.dark, 11.9, 0, -18.2);
  k.rail('x', 12.6, 6, -18.3, 1.8);
  k.rail('z', 11.78, 6, -17.5, 1.5);
  // Stones, sacks and a shaft.
  for (const y of [0, 0.45]) k.off(1.9, 0.4, 1.9, y ? C.stone : C.stone2, 14.6, y, -13.6);
  k.off(0.35, 2.1, 0.35, C.dark, 14.6, 0.85, -13.6);
  for (const [a, b] of [[12.7, -15.3], [13.6, -15.4], [12.7, -8.6], [17, -15.6]]) { k.off(0.8, 0.8, 0.7, '#e2d3ae', a, 0, b); k.deco(0.4, 0.14, 0.3, '#cbb98e', a, 0.8, b); }
  for (const [a, b] of [[12.6, -14.9], [12.6, -13.8], [13.6, -15.4], [18.4, -8.6]]) barrel(k, a, b, 3);
  table(k, 15.4, -9, 3);
  k.lamp(16, 2.7, -11, 6);
  for (const [x, z] of [[12, -16.1], [21, -7.9], [12, -7.9]]) k.lantern(x, 7, z, 4);
  k.hang(17, 5.7, -12, 0.5); k.bracket(12.6, 2.2, -18.4, 'n');
}

/** A tunnel under the creek that jogs east, with a branch to a smugglers' den and on to a cellar. */
function under(k: Kit) {
  const o = { depth: DEEP, c: CLAY, beams: false, lamps: false };
  k.path([[-10, -22], [-10, 5], [-4, 5], [-4, 23]], o);
  k.tunnel('x', 5, -18, -12, { ...o, w: 2, ends: [0, 0] });
  k.room(-24, 2, -18, 9, { depth: DEEP, c: CLAY, lamp: false });
  k.tunnel('z', -22, 9, 15, { ...o, w: 2, ends: [0, 0] });
  k.room(-25, 14, -20, 18, { depth: DEEP, c: CLAY, lamp: false });
  k.unroof(-25, 16, -24, 18);
  k.ladder(-24, 17, -DEEP, 0, 'w');
  // The creek runs over it, on a thick lid.
  const lid = (x0: number, z0: number, x1: number, z1: number, y: number) => { for (let x = x0; x < x1; x++) for (let z = z0; z < z1; z++) { const t = bed(x, z); k.roof(x, z, x + 1, z + 1, t); } for (let x = x0; x < x1; x++) for (let z = z0, a = z0; z < z1; z++) if (z === z1 - 1 || bed(x, z + 1) !== bed(x, a)) { k.span(x, y, a, x + 1, bed(x, a) - CAP, z + 1, EARTH); a = z + 1; } };
  lid(-12, -14, -8, 7, -1.65); lid(-8, 3, -6, 7, -1.65); lid(-6, 3, -2, 15, -1.65); lid(-18, 4, -12, 6, -1.65); lid(-24, 2, -18, 9, -1.65); lid(-23, 9, -21, 14, -1.65); lid(-25, 14, -20, 16, -1.65); lid(-24, 16, -20, 18, -1.65);
  for (const [z, l] of [[-12.6, 1], [-8, 0], [-3.8, 1], [0.4, 0]]) timber(k, 'z', -10, z, 4, l);
  for (const [z, l] of [[8.4, 1], [13.6, 0]]) timber(k, 'z', -4, z, 4, l);
  for (const x of [-12.6, -17.2]) timber(k, 'x', x, 5, 2, 0);
  timber(k, 'z', -22, 11.4, 2, 1);
  for (const [x, z] of [[-10, -6], [-10, 4.6], [-4.4, 5], [-15, 5], [-21, 5.5], [-22.5, 16], [-4, 12.4]]) k.lamp(x, -1.85, z);
  for (const [x, z] of [[-23.4, 2.6], [-22.4, 2.6], [-23.4, 3.6], [-18.6, 8.4], [-20.6, 14.6]]) barrel(k, x, z, -DEEP);
  k.crate(-23.2, 7.6, 1.2, -DEEP); k.crate(-19, 2.8, 1.2, -DEEP); table(k, -20.8, 6.8, -DEEP); k.crate(-20.8, 17.2, 1, -DEEP);
  k.crate(-2.8, 4, 1.2, -DEEP); k.crate(-11.3, 6.2, 1.1, -DEEP);
}
function timber(k: Kit, ax: 'x' | 'z', x: number, z: number, w: number, lamp: number) {
  const top = -1.65;
  for (const s of [-1, 1]) k.deco(0.3, top + DEEP - 0.25, 0.3, C.dark, ax === 'x' ? x : x + s * (w / 2 - 0.16), -DEEP, ax === 'x' ? z + s * (w / 2 - 0.16) : z);
  if (ax === 'x') k.deco(0.35, 0.25, w - 0.02, C.wood, x, top - 0.25, z); else k.deco(w - 0.02, 0.25, 0.35, C.wood, x, top - 0.25, z);
  if (lamp) k.lamp(x, top - 0.45, z);
}

/** A green knoll with a cave that turns twice, steps up its back and a rope bridge to the mill. */
function hillock(k: Kit) {
  const out: Rect = [-7, -16, 3, -7], core: Rect = [-6.5, -15.5, 2.5, -7.5], cave: Rect[] = [[-7, -13.2, -3, -10.8], [-3.4, -13.2, 0.4, -8.4], [0, -11, 3, -8.4]];
  for (const r of cut(out, [core, ...cave])) k.span(r[0], 0, r[1], r[2], 3, r[3], GREEN[0], { off: true });
  for (const r of cut(core, cave)) k.span(r[0], 0, r[1], r[2], 3, r[3], EARTH, { off: true });
  for (const r of cave.slice(0, 1).concat(cut(cave[1], [cave[0]]), cut(cave[2], [cave[1]]))) k.span(r[0], 0, r[1], r[2], 0.03, r[3], C.dirt, { deco: true });
  k.span(...[-6.5, 2.9, -15.5, 2.5, 3, -7.5] as const, EARTH, { deco: true });
  k.span(-7, 3, -16, 3, 4, -7, GREEN[0]);
  k.span(-6, 4, -14.8, 3, 5, -8, GREEN[1]);
  k.span(-4, 5, -13.8, 3, 6, -9, GREEN[2]);
  k.stairs(-4.5, 0, -21, 2, 8, 's', GREEN[1]);
  k.box(2, 0.5, 0.5, GREEN[1], -2.5, 4, -15.05); k.box(0.6, 0.5, 2, GREEN[2], -4.3, 5, -11.4);
  for (const [x, z] of [[-7.02, -12], [3.02, -9.7]]) { for (const s of [-1, 1]) k.deco(0.3, 2.6, 0.3, C.dark, x, 0, z + s * 1.15); k.deco(0.4, 0.35, 3.1, C.wood, x, 2.6, z); }
  k.lamp(-1.5, 2.8, -10.8); k.lamp(-5, 2.8, -12, 5);
  barrel(k, -2.8, -9); barrel(k, -2.8, -9.95); k.crate(-0.3, -12.5, 1);
  k.rope('x', -11.2, 3, 11.5, 6, 0.6);
  for (const s of [-1, 1]) k.off(0.25, 1, 0.25, C.dark, 2.85, 6, -11.2 + s * 0.8);
  k.lantern(2.85, 7.2, -10.4, 4); k.bracket(-7.22, 2.2, -10.4, 'w'); k.bracket(3.22, 2.2, -8.2, 'e');
  k.bush(-5.6, -7.8, 0.6, 4); k.bush(1.4, -13, 0.6, 6);
}
