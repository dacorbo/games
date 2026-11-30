import { C, FLOOR, door, win, type Kit, type Opening, type Rect, type Side } from '../kit.ts';
import { IRON, barrel, hatch, outsideStairs } from './parts.ts';
import { choice, colour, gaps, num, openings, piece, upstairs, yes } from './piece.ts';

const SAND = '#f2d9a8', SKY = '#a9d2e8', PEACH = '#f0b8a0', MINT = '#cfe3b4';
type Of = { w?: number; d?: number; storeys?: number; roof?: 'gable' | 'flat' | 'none'; walls: string; top?: string; n?: Opening[]; e?: Opening[]; s?: Opening[]; west?: Opening[] };
/** Everything about a house. Those with other names are the same with other things to start from. */
const house = ({ w = 7, d = 6, storeys = 1, roof = 'gable', walls, top = C.red, n = [win()], e = [win()], s = [door()], west = [win()] }: Of) => ({
  w: num(w, 4, 16, 0.5), d: num(d, 4, 16, 0.5), storeys: num(storeys, 1, 4, 1), roof: choice<'gable' | 'flat' | 'none'>(roof, 'gable', 'flat', 'none'), walls: colour(walls), top: colour(top),
  n: openings(...n), e: openings(...e), s: openings(...s), west: openings(...west), upN: upstairs(), upE: upstairs(), upS: upstairs(), upWest: upstairs(),
  stair: choice<Side | 'any'>('any', 'any', 'n', 'e', 's', 'w'), hatch: yes(), gaps: gaps(), ceiling: yes(), lamp: yes(), crate: yes(false),
});
type House = { [K in keyof ReturnType<typeof house>]: ReturnType<typeof house>[K]['is'] };
function build(k: Kit, v: House) {
  const up: Partial<Record<Side, Opening[]>> = {};
  for (const [s, o] of [['n', v.upN], ['e', v.upE], ['s', v.upS], ['w', v.upWest]] as const) if (o) up[s] = o;
  const h = k.house(0, 0, v.w, v.d, { fl: v.storeys, r: v.roof, c: v.walls, rc: v.top, n: v.n, e: v.e, s: v.s, w: v.west, up, stair: v.stair === 'any' ? undefined : v.stair, noHatch: !v.hatch, gaps: v.gaps, inner: v.crate });
  if (v.ceiling && v.roof === 'gable') k.deco(v.w - 0.8, 0.05, v.d - 0.8, C.cream, 0, h - 0.04, 0);
  if (v.lamp && v.roof !== 'none') for (let f = 0; f < v.storeys; f++) k.lamp(0, f * FLOOR + (f === v.storeys - 1 ? 2.76 : 2.6) - (v.roof === 'flat' ? 0.26 : 0), 0, 5);
  return h;
}
piece('Buildings', 'ground', 'Cottage', house({ walls: MINT, top: C.dark, n: [], e: [door()] }), build);
piece('Buildings', 'ground', 'Tall house', house({ w: 9, d: 8, storeys: 2, walls: SAND, n: [win(-2), win(2)], e: [door()], s: [door(-2), win(2)], west: [] }), build);
piece('Buildings', 'ground', 'Flat roof house', house({ w: 9, d: 8, roof: 'flat', walls: PEACH, n: [win(-2), win(2)], s: [door(1), win(-2)], west: [] }), build);
piece('Buildings', 'ground', 'Roofless house', house({ w: 8, d: 7, roof: 'none', walls: SAND }), build);
piece('Buildings', 'ground', 'Open attic house', { walls: colour(PEACH), roof: colour(C.blue) }, (k, v) => {
  const top = k.house(0, 0, 8, 8, { fl: 2, r: 'flat', c: v.walls, n: [win()], s: [door(1.2)], e: [door(-1.5)], w: [], up: { e: [win(-1.8), win(1.8)] }, stair: 'w', inner: false });
  for (const i of [-1, 1]) for (const j of [-1, 1]) k.off(0.4, 2.6, 0.4, C.dark, i * 3.6, top, j * 3.6);
  for (let i = 0; i < 5; i++) k.off(9.2 * (1 - i * 0.2), 0.5, 8.8, v.roof, 0, top + 2.6 + i * 0.5, 0);
});
piece('Buildings', 'ground', 'Workmen hut', { roof: colour(C.blue) }, (k, v) => {
  k.house(0, 0, 7, 7, { c: C.wood, rc: v.roof, s: [door()], e: [door()], n: [], w: [win()], inner: false });
  k.off(0.5, 3, 0.5, IRON, 2, 3.2, -0.6); k.deco(0.8, 0.2, 0.8, C.ink, 2, 6.1, -0.6);
});
piece('Buildings', 'ground', 'Spawn base', { team: choice<'red' | 'blue'>('red', 'red', 'blue') }, (k, v) => k.base(v.team === 'red' ? 0 : 1, 0, 0, 's'));
piece('Buildings', 'ground', 'Lookout tower', { h: num(4, 2.5, 8, 0.5), roof: colour(C.red) }, (k, v) => k.tower(0, 0, v.h, v.roof));
piece('Buildings', 'ground', 'Treehouse', { gaps: gaps() }, (k, v) => k.treehouse(0, 0, 's', v.gaps));
piece('Buildings', 'ground', 'Market stall', { awning: colour(C.red), goods: yes() }, (k, v) => {
  k.stall(0, 0, v.awning);
  if (v.goods) for (let i = 0; i < 4; i++) k.deco(0.5, 0.2, 0.5, [C.red, C.yellow, C.leaf3, '#e8863c'][i], -1 + i * 0.66, 1.1, 0.1);
});

piece('Building parts', 'ground', 'Balcony', { w: num(4, 2, 8), h: num(3, 2.5, 9), c: colour(C.wood) }, (k, v) => {
  k.box(v.w, 0.2, 1.8, v.c, 0, v.h - 0.2, 0);
  k.rail('x', 0, v.h, 0.82, v.w);
  for (const i of [-1, 1]) { k.rail('z', i * (v.w / 2 - 0.08), v.h, -0.08, 1.64); k.off(0.2, v.h - 0.2, 0.2, C.dark, i * (v.w / 2 - 0.15), 0, 0.7); }
});
piece('Building parts', 'ground', 'Brick chimney', { h: num(3.6, 1, 6) }, (k, v) => { k.off(0.9, v.h, 0.9, '#a9644c', 0, 0, 0); k.deco(1.1, 0.25, 1.1, C.stone, 0, v.h - 0.1, 0); });
piece('Building parts', 'ground', 'Stovepipe', { h: num(3, 1, 6) }, (k, v) => { k.off(0.5, v.h, 0.5, IRON, 0, 0, 0); k.deco(0.8, 0.2, 0.8, C.ink, 0, v.h - 0.1, 0); });
piece('Building parts', 'ground', 'Roof vent', {}, (k, v) => { k.off(1.2, 1, 1.2, C.steel, 0, 0, 0); k.deco(1.3, 0.12, 1.3, C.ink, 0, 1, 0); });
piece('Building parts', 'ground', 'Awning', { w: num(2.4, 1, 6), c: colour(C.red) }, (k, v) => {
  k.deco(v.w, 0.14, 1, v.c, 0, 0, 0);
  for (const s of [-1, 1]) k.deco(v.w / 5, 0.16, 1.02, C.cream, s * v.w / 4, -0.01, 0);
}, 2.5);
piece('Building parts', 'ground', 'Flower box', {}, (k, v) => { k.deco(1.7, 0.3, 0.3, C.dark, 0, 0, 0); for (let i = 0; i < 4; i++) k.deco(0.28, 0.25, 0.26, [C.red, C.yellow, '#f08ab0', C.cream][i], -0.6 + i * 0.4, 0.3, 0); }, 0.6);
piece('Building parts', 'ground', 'Banner', { c: colour(C.blue), stripe: yes() }, (k, v) => { k.deco(1, 1.9, 0.06, v.c, 0, 0, 0); if (v.stripe) k.deco(0.4, 0.5, 0.07, C.cream, 0, 0.7, 0.01); }, 1.7);
piece('Building parts', 'ground', 'Outside stairs', { h: num(6, 1, 12, 0.5), w: num(1.8, 1.2, 3), c: colour(C.wood) }, (k, v) => outsideStairs(k, 0, 0, v.h, v.w, 'n', v.c));

piece('Furniture', 'ground', 'Table', { w: num(1.6, 1, 3), d: num(1, 0.6, 2), laid: yes() }, (k, v) => {
  k.off(v.w, 0.14, v.d, C.wood, 0, 0.76, 0);
  for (const i of [-1, 1]) for (const j of [-1, 1]) k.deco(0.14, 0.76, 0.14, C.dark, i * (v.w / 2 - 0.14), 0, j * (v.d / 2 - 0.12));
  // Filled underneath, so nobody wedges in.
  k.barrier(v.w - 0.1, 0.74, v.d - 0.1, 0, 0, 0);
  if (v.laid) { k.deco(0.5, 0.06, 0.4, C.cream, -0.3, 0.9, 0); k.deco(0.2, 0.26, 0.2, C.red, 0.4, 0.9, 0); }
});
piece('Furniture', 'ground', 'Bed', { c: colour(C.blue) }, (k, v) => { k.off(1.3, 0.5, 2.1, C.wood, 0, 0, 0); k.deco(1.2, 0.12, 1.45, v.c, 0, 0.5, 0.25); k.deco(0.9, 0.16, 0.45, C.cream, 0, 0.5, -0.75); });
piece('Furniture', 'ground', 'Bookshelf', {}, k => {
  k.off(1.8, 2, 0.5, C.dark, 0, 0, 0);
  for (const h of [0.35, 0.95, 1.55]) { k.deco(1.6, 0.42, 0.06, C.trunk, 0, h, 0.24); for (let j = 0; j < 5; j++) k.deco(0.2, 0.24 + (j * 7 % 3) * 0.05, 0.1, [C.red, C.blue, C.yellow, C.leaf2, C.cream][(j * 3 + Math.round(h * 5)) % 5], -0.6 + j * 0.3, h + 0.01, 0.26); }
});
piece('Furniture', 'ground', 'Lockers', { n: num(3, 1, 8, 1) }, (k, v) => {
  k.off(v.n * 0.64 + 0.08, 1.9, 0.5, IRON, 0, 0, 0);
  for (let i = 0; i < v.n; i++) { const x = (i - (v.n - 1) / 2) * 0.64; k.deco(0.54, 1.6, 0.06, i % 3 === 1 ? C.blue : C.steel, x, 0.15, 0.24); k.deco(0.08, 0.12, 0.05, C.ink, x + 0.16, 0.9, 0.27); }
});
piece('Furniture', 'ground', 'Rug', { w: num(2.6, 1, 8), d: num(2, 1, 8), c: colour(C.red) }, (k, v) => k.deco(v.w, 0.04, v.d, v.c, 0, 0.04, 0));
piece('Furniture', 'ground', 'Counter', { w: num(1.6, 1, 6) }, (k, v) => { k.off(v.w, 0.9, 1, C.wood, 0, 0, 0); k.deco(v.w + 0.1, 0.1, 1.1, C.cream, 0, 0.88, 0); });
piece('Furniture', 'ground', 'Bench', {}, k => { k.off(2, 0.5, 0.6, C.wood, 0, 0, 0); k.off(2, 0.6, 0.14, C.dark, 0, 0.5, -0.23); });
piece('Furniture', 'ground', 'Storage rack', {}, k => { k.off(3, 1.9, 0.5, C.dark, 0, 0, 0); for (const y of [0.5, 1.1, 1.7]) k.deco(2.8, 0.08, 0.56, C.wood, 0, y, 0); });
piece('Furniture', 'ground', 'Sack', {}, k => { k.off(0.8, 0.8, 0.7, '#e2d3ae', 0, 0, 0); k.deco(0.4, 0.14, 0.3, '#cbb98e', 0, 0.8, 0); });

piece('Connectors', 'both', 'House with cellar', { roof: colour(C.red), walls: colour(SKY), depth: num(3, 3, 4, 0.5), floor: colour(C.dirt) }, (k, v) => {
  k.house(0, 0, 8, 7, { c: v.walls, rc: v.roof, s: [door(1)], e: [win()], w: [win()], n: [], inner: false });
  k.deco(7.2, 0.05, 6.2, C.cream, 0, 2.96, 0); k.lamp(1, 2.76, 0, 5);
  const hole: Rect = [-3, -1, -2, 1];
  k.tint(-4, -3, 4, 3, C.floor);
  k.room(-3, -3, 3, 3, { depth: v.depth, c: v.floor }); k.unroof(...hole); k.ladder(-2, 0, -v.depth, 0, 'w'); hatch(k, hole);
  for (const z of [-1.05, 1.05]) k.off(1, 0.8, 0.1, C.dark, -2.5, 0, z);
  barrel(k, 2.3, -2.3, -v.depth); k.crate(2.2, 2.2, 1.1, -v.depth);
});

const STONE = C.stone2;
/** A corner tower, as it stands on a southeast corner: a door from the yard, one to each wall walk, and ladders up to its roof. */
piece('Walls and forts', 'ground', 'Castle turret', { c: colour(C.blue) }, (k, v) => {
  const T = 2.3, WALK = 4.3, TOP = 7.2, r = T - 0.2;
  for (const s of [-1, 1]) {
    k.wall('z', s * r, 0, 2 * T, 4, s < 0 ? [[-1.3, 1.2, 0, 2.3]] : [[0, 0.6, 1.2, 2.2]], STONE, 0, 0.4, C.stone);
    k.wall('x', 0, s * r, 2 * T - 0.8, 4, s < 0 ? [] : [[0, 0.6, 1.2, 2.2]], STONE, 0, 0.4, C.stone);
    k.wall('z', s * r, 0, 2 * T, 2.6, s < 0 ? [[-0.7, 1.3, 0, 2.25]] : [[0, 1, 0.9, 1.9]], STONE, WALK, 0.4, C.stone);
    k.wall('x', 0, s * r, 2 * T - 0.8, 2.6, s < 0 ? [[-0.7, 1.3, 0, 2.25]] : [[0, 1, 0.9, 1.9]], STONE, WALK, 0.4, C.stone);
    for (const a of [-1.7, 0, 1.7]) k.off(0.9, 0.9, 0.4, C.stone, a, TOP, s * r);
    for (const a of [-1.57, 0, 1.57]) k.off(0.4, 0.9, a ? 0.65 : 0.9, C.stone, s * r, TOP, a);
  }
  k.slab([-T, -T, T, T], WALK, STONE, [[0.8, -0.6, 1.9, 0.9]], 0.3); k.ladder(0.8, 0.15, 0, WALK, 'e');
  k.slab([-T, -T, T, T], TOP, STONE, [[-1.3, 0.8, 0.1, 1.9]], 0.3); k.ladder(-0.6, 0.8, WALK, TOP, 's');
  k.hang(-1.4, WALK - 0.3, 1.2, 0.5); k.hang(1.2, TOP - 0.3, -1.2, 0.5); k.flag(1.3, TOP, -1.3, v.c); k.deco(0.06, 1.8, 0.9, v.c, T + 0.02, 4.2, -1.4);
});
/** Its outside faces south, with the walk along the north. */
piece('Walls and forts', 'ground', 'Castle wall', { l: num(12, 4, 40, 0.1), holes: openings([-3, 0.8, 1.1, 2.2], [3, 0.8, 1.1, 2.2]), lanterns: yes() }, (k, v) => {
  k.wall('x', 0, 0, v.l, 4, v.holes, C.stone, 0, 1);
  k.span(-v.l / 2, 4, -1.9, v.l / 2, 4.3, 0.5, STONE); k.merlons('x', 0, 0.3, v.l - 0.4, 4.3);
  for (const a of [-1, 1]) { k.off(0.4, 0.8, 1.2, STONE, a * v.l / 3, 3.2, -1.1); if (v.lanterns) k.bracket(a * v.l * 0.4, 2.4, -0.5, 'n'); }
});
piece('Walls and forts', 'ground', 'Castle gate', { w: num(4, 2, 6), c: colour(C.blue) }, (k, v) => {
  const l = v.w + 6;
  k.wall('x', 0, 0, l, 4, [[0, v.w, 0, 3.2]], C.stone, 0, 1); k.span(-l / 2, 4, -1.9, l / 2, 4.3, 0.5, STONE); k.merlons('x', 0, 0.3, l - 0.4, 4.3);
  for (const s of [-1, 1]) { k.deco(1, 1.9, 0.06, v.c, s * (v.w / 2 + 1.5), 1.7, 0.53); k.bracket(s * (v.w / 2 + 0.6), 2.4, 0.5, 's'); k.bracket(s * (v.w / 2 + 0.6), 2.4, -0.5, 'n'); }
});
piece('Walls and forts', 'ground', 'Wall', { l: num(6, 1, 30), h: num(3, 0.5, 8), t: num(0.4, 0.2, 2), c: colour(C.cream), holes: openings(door(-1.4), win(1.4)) }, (k, v) => k.wall('x', 0, 0, v.l, v.h, v.holes, v.c, 0, v.t));
piece('Walls and forts', 'ground', 'Ruined wall', { l: num(6, 2, 16), h: num(2, 1, 3) }, (k, v) => { k.off(v.l, v.h * 0.4, 0.4, STONE, 0, 0, 0); k.off(v.l * 0.6, v.h * 0.35, 0.4, STONE, -v.l * 0.2, v.h * 0.4, 0); k.off(v.l * 0.3, v.h * 0.25, 0.4, C.stone, -v.l * 0.35, v.h * 0.75, 0); });
piece('Walls and forts', 'ground', 'Battlements', { l: num(6, 2, 30), c: colour(C.stone) }, (k, v) => k.merlons('x', 0, 0, v.l, 0, v.c));
piece('Walls and forts', 'ground', 'Railing', { l: num(5, 1, 30), c: colour(C.dark) }, (k, v) => k.rail('x', 0, 0, 0, v.l, [], 0.7, v.c));
piece('Walls and forts', 'ground', 'Railing round', { w: num(5, 2, 20), d: num(4, 2, 20), gaps: gaps(['s', 0, 1.6]), c: colour(C.dark) }, (k, v) => k.railing([-v.w / 2, -v.d / 2, v.w / 2, v.d / 2], 0, v.gaps, 0.7, v.c));
piece('Walls and forts', 'ground', 'Wall stairs', { h: num(4.3, 1, 8), w: num(1.6, 1, 4), c: colour(STONE) }, (k, v) => { const n = Math.ceil(v.h / 0.5), run = 0.5; k.stairs(-(n * run + 1.4) / 2 + run / 2, 0, 0, v.w, n, 'e', v.c, v.h / n, run); k.box(1.4, v.h, v.w, v.c, (n * run) / 2, 0, 0); });
piece('Walls and forts', 'ground', 'Pillar', { w: num(1, 0.3, 3), h: num(5, 1, 10), c: colour(C.stone) }, (k, v) => { k.off(v.w, v.h, v.w, v.c, 0, 0, 0); k.deco(v.w + 0.3, 0.4, v.w + 0.3, STONE, 0, 0, 0); k.deco(v.w + 0.3, 0.3, v.w + 0.3, STONE, 0, v.h - 0.3, 0); });

// Landmarks: whole places, to hold or fight over.
piece('Landmarks', 'ground', 'Castle keep', { walls: colour('#c7c0b0') }, (k, v) => {
  const W = 12, D = 10, ROOF = 3.5, hx = W / 2 + 0.2, hz = D / 2 + 0.2;
  for (const s of [1, -1]) { k.wall('x', 0, s * (D / 2 - 0.2), W, 3, [door(s * 1.6), win(s * -4.2, 1.2), win(s * 4.4, 1.2)], v.walls); k.wall('z', s * (W / 2 - 0.2), 0, D - 0.8, 3, [door(s * -2.4), win(s * 1.4)], v.walls); }
  for (const i of [-1, 1]) for (const j of [-1, 1]) k.deco(0.6, 3, 0.6, STONE, i * (W / 2 - 0.2), 0, j * (D / 2 - 0.2));
  k.slab([-hx, -hz, hx, hz], ROOF, STONE, [[-4.9, 3.2, -1.2, 4.6], [1.2, -4.6, 4.9, -3.2]], 0.5);
  for (const s of [1, -1]) {
    k.stairs(s * -4.6, 0, s * 3.9, 1.4, 6, s > 0 ? 'e' : 'w', STONE);
    const z0 = 8 - 6.5 * 0.65;
    k.stairs(s * 7.2, 0, s * 8, 2, 7, s > 0 ? 'n' : 's', STONE, 0.5, 0.65); k.box(2, ROOF, 1.4, STONE, s * 7.2, 0, s * (z0 - 0.7));
    k.merlons('x', 0, s * (hz - 0.2), W, ROOF, C.stone, [], 0.4, 1, 1.84, 0.8); k.merlons('z', s * (hx - 0.2), 0, D - 0.4, ROOF, C.stone, [[s * (z0 - 0.2), 3.2]], 0.4, 1, 1.7, 0.8);
    k.lantern(s * 5.6, ROOF + 1, s * -4.6, 4); k.lamp(s * 3.9, 2.9, 0, 6);
  }
});
piece('Landmarks', 'ground', 'Plaza tower', { c: colour(C.stone), banner: colour(C.red) }, (k, v) => {
  for (const i of [-1, 1]) for (const j of [-1, 1]) { k.off(1, 5, 1, v.c, i * 3, 0, j * 3); k.deco(1.3, 0.4, 1.3, STONE, i * 3, 0, j * 3); k.deco(1.3, 0.3, 1.3, STONE, i * 3, 4.7, j * 3); k.lantern(i * 3.8, 6.52, j * 3.8, 4); }
  k.box(8, 0.5, 8, v.c, 0, 5, 0); k.railing([-4, -4, 4, 4], 5.5, [['e', -2.4, 1.6], ['w', 2.4, 1.6]], 0.8, v.c, 0.3);
  for (const s of [-1, 1]) { k.stairs(s * 9.5, 0, s * -2.4, 1.6, 10, s > 0 ? 'w' : 'e', v.c, 5.5 / 11, 0.58); k.deco(0.06, 0.8, 1.6, v.banner, s * 4.02, 4.9, s * 1.2); k.hang(s * 2.4, 5, 0, 0.6); }
});
piece('Landmarks', 'ground', 'Mill', { walls: colour(C.cream) }, (k, v) => {
  k.house(0, 0, 10, 9, { fl: 2, r: 'flat', c: v.walls, w: [door(1.6), win(-2)], s: [door(-1), win(2.6)], e: [win(-2.4, 1.2)], n: [win(-3), win(3)], up: { w: [win(2.4)], s: [win(-2.6), win(2.6)], n: [win(-3)], e: [win(3, 1)] }, stair: 'e', inner: false, gaps: [['n', -3.9, 1.8], ['w', 0, 1.6]] }); k.lamp(0, 2.7, 0, 6); k.lamp(0, 5.6, 0, 5);
  k.wheel(5.8, 1.6, 1, 2.1, 10); k.deco(1.7, 0.4, 0.4, C.trunk, 5.5, 1.4, 1);
  for (const a of [-1, 1]) { k.deco(0.12, 3.2, 0.3, C.wood, 5.8 + a * 0.4, 0.1, 1, { rx: a * 0.6 }); k.deco(0.12, 0.3, 3.2, C.wood, 5.8 + a * 0.4, 1.5, 1, { rx: a * 0.2 }); }
  k.stairs(3.9, 0, -5.5, 1.8, 12, 'w', C.wood); k.box(1.8, 0.3, 1.8, C.wood, -3.9, 5.7, -5.5); k.rail('x', -3.9, 6, -6.3, 1.8); k.rail('z', -4.72, 6, -5.5, 1.5);
});
piece('Landmarks', 'ground', 'Crane', {}, k => {
  k.off(1.6, 0.5, 1.6, C.ink, 5, 0, 0); k.off(0.8, 9, 0.8, C.yellow, 5, 0.5, 0); k.off(13, 0.6, 0.6, C.yellow, 0, 9.5, 0); k.deco(1.2, 1, 1.2, IRON, 5.6, 9.3, 0);
  k.deco(0.1, 3, 0.1, C.ink, -5, 6.5, 0); k.off(1.6, 1.2, 1.6, '#c97a4b', -5, 5.7, 0); k.deco(1.7, 0.16, 1.7, C.ink, -5, 6.4, 0);
  for (const y of [2.5, 5, 7.5]) k.deco(0.86, 0.3, 0.86, C.ink, 5, y, 0);
});
piece('Landmarks', 'ground', 'Millstones', {}, k => { for (const y of [0, 0.45]) k.off(1.9, 0.4, 1.9, y ? C.stone : STONE, 0, y, 0); k.off(0.35, 2.1, 0.35, C.dark, 0, 0.85, 0); });
piece('Landmarks', 'ground', 'Water wheel', { r: num(2.1, 1, 4) }, (k, v) => { k.wheel(0, v.r + 0.4, 0, v.r, 10); k.deco(1.4, 0.4, 0.4, C.trunk, 0, v.r + 0.2, 0); for (const r of [0, Math.PI / 3, -Math.PI / 3]) k.deco(0.2, v.r * 2, 0.2, C.wood, 0, 0.4, 0, { rx: r }); });
