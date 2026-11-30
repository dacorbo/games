import { C, Kit, RISE, RUN, cut, door, win, type Axis, type Opening, type Rect, type Side } from '../kit.ts';

const STONE = C.stone2, MORTAR = '#c7c0b0', CELLAR = '#8f8c88';
/** Walls, ramparts and roof of the fort, from its middle. */
const X = 18, Z = 15, WALK = 4.3, ROOF = 3.5, T = 2.3;

/** A castle to storm from either end. It is the same turned half round, but for its colours, so neither side is better off. */
export function fortPaintball() {
  const k = new Kit({
    name: 'Fort Paintball', w: 66, d: 58,
    paint: (x, z) => { const a = Math.abs(x + 0.5), b = Math.abs(z + 0.5); return a > X - T && a < X + T && b > Z - T && b < Z + T ? CELLAR : a < X && b < Z ? ((x >> 1) + (z >> 1) & 1 ? '#d6c8a6' : '#cebf9b') : (a < 2.2 && b >= Z) || (b < 2 && a >= X) ? '#d9bf85' : 0; },
  });
  dungeon(k);
  keep(k);
  for (const s of [1, -1] as const) {
    const side = (q: Side): Side => s > 0 ? q : ({ n: 's', s: 'n', e: 'w', w: 'e' } as const)[q];
    const span = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: string, f = {}) => k.span(Math.min(s * x0, s * x1), y0, Math.min(s * z0, s * z1), Math.max(s * x0, s * x1), y1, Math.max(s * z0, s * z1), c, f);
    const crate = (x: number, z: number, l = 1.4, y?: number) => k.crate(s * x, s * z, l, y);
    // Half of the walls, with their walks.
    const hole = (o: Opening[]): Opening[] => o.map(([a, w, y0, y1]) => [s * a, w, y0, y1]);
    k.wall('x', 0, s * Z, 2 * (X - T), 4, hole([[0, 4, 0, 3.2], [-11, 2, 0, 2.4], [7.2, 0.8, 1.1, 2.2], [11.5, 0.8, 1.1, 2.2]]), C.stone, 0, 1);
    k.wall('z', s * X, 0, 2 * (Z - T), 4, hole([[0, 3.4, 0, 3], [9, 0.8, 1.1, 2.2], [-6, 0.8, 1.1, 2.2]]), C.stone, 0, 1);
    span(-X + T, 4, Z - 1.9, X - T, WALK, Z + 0.5, STONE);
    span(X - 1.9, 4, -Z + T, X + 0.5, WALK, Z - T, STONE);
    k.merlons('x', 0, s * (Z + 0.3), 2 * (X - T) - 0.4, WALK);
    k.merlons('z', s * (X + 0.3), 0, 2 * (Z - T) - 0.4, WALK);
    for (const a of [-12, -7, 7, 12]) span(a - 0.2, 3.2, Z - 1.7, a + 0.2, 4, Z - 0.5, STONE, { off: true });
    for (const a of [-9, -3.5, 3.5, 9]) span(X - 1.7, 3.2, a - 0.2, X - 0.5, 4, a + 0.2, STONE, { off: true });
    k.stairs(s * -4, 0, s * (Z - 2.7), 1.6, 9, side('w'), STONE, WALK / 9, 0.5);
    span(-9.6, 0, Z - 3.5, -8.25, WALK, Z - 1.9, STONE);
    for (const j of [1, -1]) turret(k, s, j, s > 0 ? C.blue : C.red);
    // Banners by the gates.
    const own = s > 0 ? C.blue : C.red, other = s > 0 ? C.red : C.blue;
    for (const a of [-3.2, 3.2]) { span(X + 0.5, 1.7, a - 0.5, X + 0.56, 3.6, a + 0.5, own, { deco: true }); span(a - 0.5, 1.7, Z + 0.5, a + 0.5, 3.6, Z + 0.56, s > 0 ? C.yellow : other, { deco: true }); span(X + 0.55, 2.4, a - 0.2, X + 0.6, 2.9, a + 0.2, C.cream, { deco: true }); }

    for (const a of [-2.7, 2.7]) { k.bracket(s * (X + 0.5), 2.3, a, side('e')); k.bracket(s * (X - 0.5), 2.3, a, side('w')); k.bracket(a, 2.4, s * (Z + 0.5), side('s')); k.bracket(a, 2.4, s * (Z - 0.5), side('n')); }
    for (const a of [-10, 6.6]) k.bracket(s * a, 2.4, s * (Z - 0.5), side('n'));
    k.post(s * 23.5, s * 1.2, side('w'), 0); k.post(s * 3.2, s * 24.6, side('n'), 0); k.post(s * -22.9, s * 23.6, side('e'), 0); k.post(s * 12.6, s * 22.4, side('s'), 0); k.post(s * 24.5, s * -19, side('n'), 0); k.post(s * 10.6, s * -9.6, side('s'), 0); k.post(s * 29.6, s * 10.4, side('w'), 0);
    // The yard.
    const hut = { c: '#f2d9a8', rc: own, inner: false, [side('e')]: [door()], [side('n')]: [door(s * 1.4), win(s * -1.4)], [side('s')]: [win()], [side('w')]: [win(s * 0.8)] };
    k.house(s * 11.5, s * 10, 6, 5, hut);
    const hatch: Rect = s > 0 ? [9, 9, 10, 11] : [-10, -11, -9, -9];
    k.boxes.splice(k.boxes.findIndex(b => b.deco && b.c === C.floor && b.x0 < hatch[0] && b.x1 > hatch[2] && b.z0 < hatch[1] && b.z1 > hatch[3]), 1);
    for (const [x0, z0, x1, z1] of cut(s > 0 ? [8.9, 7.9, 14.1, 12.1] : [-14.1, -12.1, -8.9, -7.9], [hatch])) k.span(x0, 0, z0, x1, 0.04, z1, C.floor, { deco: true });
    for (const z of [8.95, 11.05]) span(9, 0, z - 0.05, 10, 0.8, z + 0.05, C.dark, { off: true });
    span(12.6, 0, 11.2, 14, 1, 12, C.wood, { off: true });
    crate(5.5, 9.6, 1.3); crate(4.2, 10.1, 1); crate(-13.6, 10.3, 1.1); crate(15.2, -9.4, 1.2); crate(9.4, 1.9, 1.4);
    k.cover(s * 9.5, s * -4.4, 0.8, 3, own); k.cover(s * -3.8, s * 9.4, 3, 0.8, s > 0 ? C.yellow : other);
    k.stall(s * -8, s * 9, s > 0 ? C.red : C.blue);
    // Outside: a tall house, a cottage, ruins and an orchard.
    const x = s * 26, z = s * 18;
    const top = k.house(x, z, 8, 8, { fl: 2, r: 'flat', c: s > 0 ? C.cream : '#f0b8a0', [side('w')]: [door(s * -1.5)], [side('n')]: [door(s * -1.2)], [side('e')]: [win()], [side('s')]: [win(s * 2.6)], up: { [side('w')]: [win(-1.8), win(1.8)], [side('n')]: [win(-1.8), win(1.8)] }, stair: side('s') });
    if (s < 0) {
      // The red one has its roof up on posts, to look like a house with an attic.
      for (const i of [-1, 1]) for (const j of [-1, 1]) k.off(0.4, 2.6, 0.4, C.dark, x + i * 3.6, top, z + j * 3.6);
      for (let i = 0; i < 5; i++) k.off(9.2 * (1 - i * 0.2), 0.5, 8.8, C.blue, x, top + 2.6 + i * 0.5, z);
    } else k.flag(x + 3.2, top, z + 3.2, C.blue);
    table(k, x + s * 1.8, z - s * 1.6);
    k.house(s * -13, s * 23.5, 7, 6, { c: s > 0 ? '#cfe3b4' : '#f2d9a8', rc: s > 0 ? C.dark : C.green, [side('e')]: [door()], [side('w')]: [win()], [side('n')]: [door(s * 1.6), win(s * -1.6)], [side('s')]: [win()], inner: false });
    table(k, s * -14.4, s * 24);
    crate(-10.6, 25.4, 1);
    const wall = (ax: Axis, x: number, z: number, l: number, h: number) => k.wall(ax, s * x, s * z, l, h, h > 2 ? [[0, 1.7, 0, h]] : [], STONE);
    wall('z', 29.6, -11, 5.6, 1.4);
    wall('x', 7, 19.6, 5, 1.5); wall('x', -5, 22, 6, 2); wall('x', -20.5, 20, 6, 2.6); wall('z', 21.5, 24.8, 8, 2.4);
    k.pipe(s * 8.5, s * 25.6, 9, 'x'); k.pipe(s * 30.6, s * -2.6, 8, 'z');
    k.tower(s * 28.5, s * -24, 4, own, side('s'));
    crate(2.8, 19.6); crate(-3.4, 18.6, 1.4); crate(23, 9, 1.3); crate(23.8, -15.6); crate(16, 21.6, 1.4); crate(17.2, 22.4, 1.1); crate(30, 12.6, 1.1);
    k.cover(s * 21.8, s * 7.6, 0.8, 3, own); k.cover(s * 13, s * 18.6, 3, 0.8, other); k.cover(s * 0.4, s * 26, 3, 0.8, own); k.cover(s * 23.4, s * -20.4, 3, 0.8, other);
    for (const [a, b] of [[30.4, 7.6], [20.6, -24], [-19.6, 26], [31, 26.4], [17.8, 26.6], [31.4, -16.6]]) k.tree(s * a, s * b, 1.2);
    for (const [a, b] of [[4, 22.6], [29.6, -19.4], [-8, 18.4], [23.6, -13.9], [22.3, 13.4]]) k.bush(s * a, s * b);
    k.base(s > 0 ? 1 : 0, s * 25, s * -7, side('w'));
  }
  k.scatter([[2, -21, 'w'], [-29, 26, 'e'], [30, 23, 'n'], [-30, -23, 'e'], [0, 12, 'n'], [30, -15, 'w'], [-27, -1, 'e'], [29, 4, 'w'], [-17, 14, 'n'], [18, -26, 's'], [16, -6, 'w'], [-17, -14, 'e'], [17, 15, 'n'], [-7, 26, 'e'], [-18, 26, 'n'], [-28, 15, 'n']]);
  return k.done();
}

const table = (k: Kit, x: number, z: number) => { k.off(1.5, 0.12, 0.9, C.wood, x, 0.75, z); for (const i of [-1, 1]) k.off(0.14, 0.75, 0.7, C.dark, x + i * 0.55, 0, z); };

/** Two tunnels under the walls, meeting in a dungeon under the keep. Each passes a guard room and a cellar with a ladder into a hut. */
function dungeon(k: Kit) {
  const o = { lining: STONE };
  for (const s of [1, -1]) {
    k.path([[s * 28, s * 4], [s * 13, s * 4], [s * 13, s * -8]], o);
    const r = (x0: number, z0: number, x1: number, z1: number): Rect => s > 0 ? [x0, z0, x1, z1] : [-x1, -z1, -x0, -z0];
    k.tunnel('x', s * 3, s > 0 ? 4 : -11, s > 0 ? 11 : -4, { ...o, w: 2, ends: [0, 0], c: CELLAR });
    k.room(...r(9, 6, 15, 12), o);
    k.unroof(...r(9, 9, 10, 11));
    k.ladder(s * 10, s * 10, -3, 0, s > 0 ? 'w' : 'e');
    k.room(...r(17, 6, 21, 9), o);
    k.room(...r(2, 4, 5, 8), { ...o, c: CELLAR });
    k.crate(s * 14.2, s * 11.2, 1.1, -3); k.crate(s * 14.3, s * 9.9, 0.8, -3); k.crate(s * 17.8, s * 8.2, 1.1, -3); k.crate(s * 20.4, s * 8.4, 0.8, -3);
    for (const i of [0, 1]) barrel(k, s * (12.2 - i * 1.1), s * 11.4, -3);
    // A cell, with bars to shoot between.
    for (let x = 2.2; x < 3.7; x += 0.3) k.deco(0.09, 2.65, 0.09, C.ink, s * x, -3, s * 4);
    k.deco(1.6, 0.12, 0.12, C.ink, s * 2.8, -1.9, s * 4);
    k.barrier(1.6, 2.65, 0.12, s * 2.8, -3, s * 4);
    k.off(0.8, 0.45, 1.9, C.wood, s * 2.5, -3, s * 6.9); k.deco(0.8, 0.14, 0.5, C.cream, s * 2.5, -2.55, s * 7.5);
  }
  k.room(-5, -4, 5, 4, { ...o, c: CELLAR, lamp: false });
  for (const s of [1, -1]) k.lamp(s * 3.6, -0.6, s * 1.6);
  // Up into the keep.
  k.unroof(-2, -1, 2, 1);
  k.stairs(-1.7 + RUN / 2 + 0.7, -3, 0, 2, 5, 'e', STONE, RISE, RUN);
  for (const i of [-1, 1]) for (const j of [-1, 1]) k.off(0.6, 2.65, 0.6, STONE, i * 2.7, -3, j * 2.6);
  barrel(k, -4.4, 3.4, -3); barrel(k, 4.4, -3.4, -3); barrel(k, 3.4, -3.4, -3); barrel(k, -3.4, 3.4, -3);
  // Stone facing.
  const face = (ax: Axis, at: number, a: number, b: number, d: number) => ax === 'x' ? k.span(a, -3, Math.min(at, at + d), b, -0.35, Math.max(at, at + d), STONE, { deco: true }) : k.span(Math.min(at, at + d), -3, a, Math.max(at, at + d), -0.35, b, STONE, { deco: true });
  for (const s of [1, -1]) {
    const x = (at: number, a: number, b: number, d: number) => face('x', s * at, Math.min(s * a, s * b), Math.max(s * a, s * b), s * d), z = (at: number, a: number, b: number, d: number) => face('z', s * at, Math.min(s * a, s * b), Math.max(s * a, s * b), s * d);
    x(4, -5, 2, -0.06); z(5, -4, 2, -0.06); z(2, 4, 8, 0.06); z(5, 4, 8, -0.06); x(8, 2, 5, -0.06);
    x(2, 5, 11, 0.06); x(4, 5, 11, -0.06);
  }
}
const barrel = (k: Kit, x: number, z: number, y = 0) => { k.off(0.8, 1.1, 0.8, C.dark, x, y, z); for (const a of [0.15, 0.8]) k.deco(0.86, 0.12, 0.86, C.steel, x, y + a, z); };

/** Two doors and two flights to the roof each way, so there is no keeping everyone off it. */
function keep(k: Kit) {
  const W = 12, D = 10;
  k.wall('x', 0, D / 2 - 0.2, W, 3, [door(1.6), win(-4.2, 1.2), win(4.4, 1.2)], MORTAR); k.wall('x', 0, -D / 2 + 0.2, W, 3, [door(-1.6), win(4.2, 1.2), win(-4.4, 1.2)], MORTAR);
  k.wall('z', W / 2 - 0.2, 0, D - 0.8, 3, [door(-2.4), win(1.4)], MORTAR); k.wall('z', -W / 2 + 0.2, 0, D - 0.8, 3, [door(2.4), win(-1.4)], MORTAR);
  for (const i of [-1, 1]) for (const j of [-1, 1]) k.deco(0.6, 3, 0.6, STONE, i * (W / 2 - 0.2), 0, j * (D / 2 - 0.2));
  const holes: Rect[] = [[-4.9, 3.2, -1.2, 4.6], [1.2, -4.6, 4.9, -3.2]], hx = W / 2 + 0.2, hz = D / 2 + 0.2;
  k.slab([-hx, -hz, hx, hz], ROOF, STONE, holes, 0.5);
  for (const r of [[-W / 2 + 0.4, -D / 2 + 0.4, -2, D / 2 - 0.4], [2, -D / 2 + 0.4, W / 2 - 0.4, D / 2 - 0.4], [-2, -D / 2 + 0.4, 2, -1], [-2, 1, 2, D / 2 - 0.4]]) k.span(r[0], 0, r[1], r[2], 0.04, r[3], CELLAR, { deco: true });
  k.railing([-2.1, -1.1, 2.1, 1.1], 0, [['e', 0, 2]], 0.8, C.dark, 0.1);
  k.zone(0, ROOF, 0, 7, 5);
  for (const s of [1, -1]) {
    // Inside, along the wall.
    k.stairs(s * -4.6, 0, s * 3.9, 1.4, 6, s > 0 ? 'e' : 'w', STONE, RISE, RUN);
    // Outside, up the flank.
    const side: Side = s > 0 ? 'n' : 's', run = 0.7;
    k.stairs(s * 7.2, 0, s * 8.3, 2, 7, side, STONE, RISE, run);
    const z0 = 8.3 - 6.5 * run;
    k.box(2, ROOF, 1.4, STONE, s * 7.2, 0, s * (z0 - 0.7));
    k.merlons('x', 0, s * (hz - 0.2), W, ROOF, C.stone, [], 0.4, 1, 1.84, 0.8);
    k.merlons('z', s * (hx - 0.2), 0, D - 0.4, ROOF, C.stone, [[s * (z0 - 0.2), 3.2]], 0.4, 1, 1.7, 0.8);
    barrel(k, s * 5.1, s * 4.1); barrel(k, s * 4.2, s * 4.1);
    table(k, s * -4.4, s * -0.6);
    k.bracket(s * 3.2, 2.1, s * D / 2, s > 0 ? 's' : 'n'); k.bracket(s * W / 2, 2.1, s * -0.6, s > 0 ? 'e' : 'w');
    k.lantern(s * 5.6, ROOF + 1, s * -4.6, 4);
  }
  k.lamp(3.9, 2.9, 0, 6); k.lamp(-3.9, 2.9, 0, 6);
}

/** A corner tower: a door from the yard, one to each wall walk, and ladders up to its roof. `i` and `j` say which corner. */
function turret(k: Kit, i: number, j: number, c: string) {
  // So that u and v point outwards.
  const s = (u0: number, y0: number, v0: number, u1: number, y1: number, v1: number, col: string, f = {}) => { const a = i * (X + u0), b = i * (X + u1), p = j * (Z + v0), q = j * (Z + v1); return k.span(Math.min(a, b), y0, Math.min(p, q), Math.max(a, b), y1, Math.max(p, q), col, f); };
  const inner = T - 0.2, TOP = 7.2, E = i > 0 ? 'e' : 'w', S = j > 0 ? 's' : 'n';
  // The yard door lies along whichever wall it must for the fort to stay the same turned half round.
  const ground = i * j > 0;
  k.wall('z', i * (X - inner), j * Z, 2 * T, 4, ground ? [[j * -1.3, 1.2, 0, 2.3]] : [], STONE, 0, 0.4, C.stone);
  k.wall('x', i * X, j * (Z - inner), 2 * T - 0.8, 4, ground ? [] : [[i * -1.3, 1.2, 0, 2.3]], STONE, 0, 0.4, C.stone);
  k.wall('z', i * (X + inner), j * Z, 2 * T, 4, [[0, 0.6, 1.2, 2.2]], STONE, 0, 0.4, C.stone);
  k.wall('x', i * X, j * (Z + inner), 2 * T - 0.8, 4, [[0, 0.6, 1.2, 2.2]], STONE, 0, 0.4, C.stone);
  k.wall('z', i * (X - inner), j * Z, 2 * T, 2.6, [[j * -0.7, 1.3, 0, 2.25]], STONE, WALK, 0.4, C.stone);
  k.wall('x', i * X, j * (Z - inner), 2 * T - 0.8, 2.6, [[i * -0.7, 1.3, 0, 2.25]], STONE, WALK, 0.4, C.stone);
  k.wall('z', i * (X + inner), j * Z, 2 * T, 2.6, [[0, 1, 0.9, 1.9]], STONE, WALK, 0.4, C.stone);
  k.wall('x', i * X, j * (Z + inner), 2 * T - 0.8, 2.6, [[0, 1, 0.9, 1.9]], STONE, WALK, 0.4, C.stone);
  const floor = (y: number, u0: number, v0: number, u1: number, v1: number) => { for (const [a, b, d, e] of [[-T, -T, T, v0], [-T, v1, T, T], [-T, v0, u0, v1], [u1, v0, T, v1]]) if (d - a > 0.01 && e - b > 0.01) s(a, y - 0.3, b, d, y, e, STONE); };
  floor(WALK, 0.8, -0.6, 1.9, 0.9);
  k.ladder(i * (X + 0.8), j * (Z + 0.15), 0, WALK, E);
  floor(TOP, -1.3, 0.8, 0.1, 1.9);
  k.ladder(i * (X - 0.6), j * (Z + 0.8), WALK, TOP, S);
  for (const a of [-1.7, 0, 1.7]) for (const t of [-1, 1]) { s(a - 0.45, TOP, t * (T - 0.2) - 0.2, a + 0.45, TOP + 0.9, t * (T - 0.2) + 0.2, C.stone, { off: true }); if (a === 0) s(t * (T - 0.2) - 0.2, TOP, -0.45, t * (T - 0.2) + 0.2, TOP + 0.9, 0.45, C.stone, { off: true }); else s(t * (T - 0.2) - 0.2, TOP, a < 0 ? -1.9 : 1.25, t * (T - 0.2) + 0.2, TOP + 0.9, a < 0 ? -1.25 : 1.9, C.stone, { off: true }); }
  k.deco(0.06, 1.8, 0.9, c, i * (X + T + 0.02), 4.2, j * Z - j * 1.4);
  // One for each floor.
  k.hang(i * (X - 1.4), WALK - 0.3, j * (Z + 1.2), 0.5); k.hang(i * (X + 1.2), TOP - 0.3, j * (Z - 1.2), 0.5);
  k.flag(i * (X + 1.3), TOP, j * (Z - 1.3), c);
}
