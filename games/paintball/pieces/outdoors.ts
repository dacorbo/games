import { C, type Side } from '../kit.ts';
import { GOLD, K1, K2, K3, SEAM, barrel, butte } from './parts.ts';
import { choice, colour, num, piece, points, yes } from './piece.ts';

/** Their top edge is at 0, 0, and they come down from it to the south. */
piece('Getting about', 'ground', 'Stairs', { h: num(3, 0.5, 10), w: num(2, 1, 6), run: num(0.6, 0.5, 0.8, 0.05), c: colour(C.wood) }, (k, v) => { const n = Math.ceil(v.h / 0.5 - 0.01); k.stairs(0, 0, (n - 0.5) * v.run, v.w, n, 'n', v.c, v.h / n, v.run); });
/** Stands at the edge of what it leads up to. */
piece('Getting about', 'ground', 'Ladder', { h: num(3, 1, 10), c: colour(C.cream) }, (k, v) => k.ladder(0, 0, 0, v.h, 's', v.c));
piece('Getting about', 'ground', 'Platform', { w: num(5, 1, 20), d: num(4, 1, 20), h: num(3, 0.5, 10), c: colour(C.wood), legs: yes() }, (k, v) => { k.box(v.w, 0.3, v.d, v.c, 0, v.h - 0.3, 0); if (v.legs) for (const i of [-1, 1]) for (const j of [-1, 1]) k.off(0.25, v.h - 0.3, 0.25, C.dark, i * (v.w / 2 - 0.2), 0, j * (v.d / 2 - 0.2)); });
piece('Getting about', 'ground', 'Bridge', { l: num(8, 2, 30), w: num(2.4, 1.2, 6) }, (k, v) => k.bridge('x', 0, 0, 0, v.l, v.w), 3);
piece('Getting about', 'ground', 'Rope bridge', { l: num(9, 3, 30), w: num(1.4, 1, 3), sag: num(0.6, 0, 2) }, (k, v) => k.rope('x', 0, -v.l / 2, v.l / 2, 0, v.sag, v.w), 4.3);
piece('Getting about', 'ground', 'Fallen log', { l: num(8, 3, 16) }, (k, v) => { k.box(v.l, 0.8, 1.2, C.trunk, 0, 0, 0); for (const i of [-0.35, 0, 0.3]) k.deco(0.3, 0.1, 1.3, C.dark, i * v.l, 0.75, 0); });
piece('Getting about', 'ground', 'Plank', { l: num(2.4, 1, 8), w: num(1.2, 0.5, 3) }, (k, v) => k.box(v.l, 0.1, v.w, C.wood, 0, 0, 0));
piece('Getting about', 'ground', 'Stepping block', { w: num(1.7, 0.6, 4), h: num(1, 0.2, 1.1), c: colour(C.stone) }, (k, v) => k.box(v.w, v.h, v.w, v.c, 0, 0, 0));
piece('Getting about', 'ground', 'Crawl space', { l: num(4, 2, 8) }, (k, v) => { k.box(v.l, 0.4, 2, C.steel, 0, 1.3, 0); for (const z of [-1.2, 1.2]) k.off(v.l, 1.3, 0.3, C.steel, 0, 0, z); });

piece('Cover and props', 'ground', 'Crate', { s: num(1.4, 0.6, 2.4) }, (k, v) => k.crate(0, 0, v.s));
piece('Cover and props', 'ground', 'Crate stack', {}, k => { k.crate(-0.75, 0, 1.4); k.crate(0.8, 0.1, 1.2); k.crate(-0.5, 0, 1, 1.4); });
piece('Cover and props', 'ground', 'Cover block', { w: num(3, 0.8, 8), d: num(0.8, 0.8, 8), h: num(1.3, 0.6, 2.4), c: colour(C.blue) }, (k, v) => k.cover(0, 0, v.w, v.d, v.c, v.h));
piece('Cover and props', 'ground', 'Barrel', {}, k => barrel(k, 0, 0, 0));
piece('Cover and props', 'ground', 'Pipe', { l: num(7, 3, 20), c: colour(C.steel) }, (k, v) => k.pipe(0, 0, v.l, 'x', v.c));
piece('Cover and props', 'ground', 'Log pile', {}, k => k.logs(0, 0));
piece('Cover and props', 'ground', 'Hay bale', {}, k => { k.off(1.5, 0.9, 1.1, '#e3b94a', 0, 0, 0); for (const i of [-1, 1]) k.deco(0.1, 0.92, 1.12, C.dark, i * 0.4, 0, 0); });
piece('Cover and props', 'ground', 'Mine cart', {}, k => k.cart(0, 0));
piece('Cover and props', 'ground', 'Low stone edge', { l: num(4.6, 1, 12) }, (k, v) => k.off(v.l, 0.3, 0.3, C.stone, 0, 0, 0));
piece('Cover and props', 'ground', 'Block', { w: num(2, 0.1, 30), h: num(2, 0.1, 15), d: num(2, 0.1, 30), c: colour(C.yellow), kind: choice<'solid' | 'decoration' | 'unseen'>('solid', 'solid', 'decoration', 'unseen'), standable: yes() }, (k, v) => v.kind === 'solid' ? k.box(v.w, v.h, v.d, v.c, 0, 0, 0, v.standable ? {} : { off: true }) : v.kind === 'decoration' ? k.deco(v.w, v.h, v.d, v.c, 0, 0, 0) : k.barrier(v.w, v.h, v.d, 0, 0, 0));

piece('Nature and rock', 'ground', 'Tree', { k: num(1.2, 0.6, 2.4) }, (k, v) => k.tree(0, 0, v.k));
piece('Nature and rock', 'ground', 'Bush', { k: num(1, 0.5, 2) }, (k, v) => k.bush(0, 0, v.k));
piece('Nature and rock', 'ground', 'Hedge', { w: num(5, 1, 16), d: num(1, 0.6, 4), h: num(2, 0.8, 3) }, (k, v) => { k.off(v.w, v.h, v.d, C.leaf, 0, 0, 0); k.deco(v.w + 0.2, 0.4, v.d + 0.2, C.leaf2, 0, v.h, 0); });
piece('Nature and rock', 'ground', 'Cactus', {}, k => k.cactus(0, 0));
piece('Nature and rock', 'ground', 'Boulder', { n: num(1, 0.5, 2) }, (k, { n }) => { k.off(2.4 * n, 1.5 * n, 2 * n, K1, 0, 0, 0); k.off(1.7 * n, 0.8 * n, 1.5 * n, K2, -0.1, 1.5 * n, 0.1); });
piece('Nature and rock', 'ground', 'Rubble heap', {}, k => { k.off(1, 0.5, 0.9, SEAM, 0, 0, 0); k.off(0.5, 0.3, 0.5, K2, -0.1, 0.5, 0.1); k.deco(0.4, 0.35, 0.4, K1, 0.5, 0, 0.45); k.deco(0.22, 0.2, 0.22, GOLD, 0.28, 0.5, -0.2); k.deco(0.2, 0.22, 0.2, GOLD, -0.55, 0, 0.1); });
piece('Nature and rock', 'ground', 'Butte', { w: num(9, 3, 24), d: num(7, 3, 24), h: num(5.6, 2, 10, 0.1), straight: choice<Side | 'none' | 'nesw'>('s', 'none', 'n', 'e', 's', 'w', 'nesw') }, (k, v) => butte(k, -v.w / 2, -v.d / 2, v.w / 2, v.d / 2, v.h, v.straight === 'none' ? '' : v.straight));
piece('Nature and rock', 'ground', 'Climbable butte', { w: num(7, 3, 24), d: num(6, 3, 24), h: num(4, 2, 8), at: num(0, -10, 10), way: choice<'ladder' | 'stairs'>('ladder', 'ladder', 'stairs') }, (k, v) => {
  butte(k, -v.w / 2, -v.d / 2, v.w / 2, v.d / 2, v.h, 's');
  const x = Math.max(1 - v.w / 2, Math.min(v.w / 2 - 1, v.at));
  if (v.way === 'ladder') k.ladder(x, v.d / 2, 0, v.h, 's'); else { const n = Math.ceil(v.h / 0.5); k.stairs(x, 0, v.d / 2 + (n - 0.5) * 0.5, 2, n, 'n', K2, v.h / n, 0.5); }
});
piece('Nature and rock', 'ground', 'Grassy knoll', { w: num(10, 6, 20), d: num(9, 6, 20) }, (k, v) => { ['#8fcf5f', '#78bd4e', '#83c957'].forEach((c, i) => k.box(v.w - i * 2, 1, v.d - i * 2, c, 0, i, 0)); for (let i = 0; i < 3; i++) k.box(2, 0.5, 0.6, '#78bd4e', 0, i, v.d / 2 - i + 0.3); });

piece('Landmarks', 'ground', 'Cave mesa', {}, k => {
  for (const i of [-1, 1]) for (const j of [-1, 1]) for (const [x0, z0, x1, z1] of [[5.2, 1.8, 11.2, 8.8], [1.8, 5.2, 5.2, 8.8]]) for (let n = 0; n < 2; n++) {
    const X = x1 > 6 ? x1 - n * 0.25 : x1, Z = z1 - n * 0.25;
    k.span(Math.min(i * x0, i * X), n * 2, Math.min(j * z0, j * Z), Math.max(i * x0, i * X), n * 2 + 2, Math.max(j * z0, j * Z), n ? K2 : K1, { off: true });
  }
  k.off(3.6, 2, 3.6, K2, 0, 0, 0); k.off(3.3, 2, 3.3, K1, 0, 2, 0); k.box(22.6, 1.6, 17.8, K3, 0, 4, 0); k.box(12, 1.6, 8, K1, 0, 5.6, 0);
  for (const i of [-1, 1]) {
    k.stairs(i * 6.5, 0, i * 16.4, 2.4, 13, i > 0 ? 'n' : 's', K2, 5.6 / 13, 0.6); k.stairs(i * -2.8, 5.6, i * 5.5, 2, 3, i > 0 ? 'n' : 's', K2, 1.6 / 3, 0.6);
    for (const j of [-1, 1]) { k.deco(0.4, 2.9, 0.4, C.dark, j * 1.75, 0, i * 8.95); k.deco(0.4, 2.9, 0.4, C.dark, i * 11.35, 0, j * 1.75); k.lamp(i * 3.5, 3.78, j * 3.5, 8); }
    k.deco(4.4, 0.4, 0.5, C.wood, 0, 2.9, i * 8.98); k.deco(0.5, 0.4, 4.4, C.wood, i * 11.38, 2.9, 0);
  }
});
piece('Landmarks', 'ground', 'Cave knoll', {}, k => {
  const G = ['#8fcf5f', '#78bd4e', '#83c957'];
  for (const s of [-1, 1]) k.span(-5, 0, s > 0 ? 1.3 : -4.5, 5, 3, s > 0 ? 4.5 : -1.3, G[0], { off: true });
  k.box(10, 1, 9, G[0], 0, 3, 0); k.box(8, 1, 7, G[1], 0, 4, 0); k.box(6, 1, 5, G[2], 0, 5, 0);
  for (const s of [-1, 1]) { for (const j of [-1, 1]) k.deco(0.3, 2.6, 0.3, C.dark, s * 5.02, 0, j * 1.15); k.deco(0.4, 0.35, 3.1, C.wood, s * 5.02, 2.6, 0); }
  k.stairs(-3, 0, 4.5 + 7.5 * 0.6, 2, 8, 'n', G[1]); k.box(2, 0.5, 0.5, G[1], -2, 4, 3.75); k.box(0.6, 0.5, 2, G[2], -3.3, 5, 0); k.lamp(0, 2.8, 0, 6);
});

const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** How far off a line of points something is. */
const offLine = (pts: [number, number][], x: number, z: number) => {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], dx = pts[i][0] - ax, dz = pts[i][1] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
};
// The lie of the land. Heights add up, then valleys are cut through them, and last of all ground is levelled. Half a metre a metre is as steep as it gets, so keep anything steeper short or wide.
/** Round, and `top` of it across is nearly level. */
piece('Landforms', 'ground', 'Hill', { w: num(40, 8, 160, 2), d: num(40, 8, 160, 2), h: num(6, 0.5, 16, 0.5), top: num(0.2, 0, 0.9, 0.05) }, (k, v) => k.form(0, (x, z, h) => h + v.h * (1 - smooth(v.top, 1, Math.hypot(x / v.w, z / v.d) * 2))));
piece('Landforms', 'ground', 'Ridge', { course: points([-20, 0], [0, 4], [20, 0]), w: num(30, 8, 100, 2), h: num(5, 0.5, 16, 0.5) }, (k, v) => k.form(0, (x, z, h) => h + v.h * (1 - smooth(0, 1, offLine(v.course, x, z) * 2 / v.w))));
/** Gentle ups and downs, the same turned half round. */
piece('Landforms', 'ground', 'Rolling ground', { w: num(100, 10, 400, 2), d: num(100, 10, 400, 2), h: num(2, 0.5, 6, 0.5), size: num(30, 10, 80, 1), seed: num(1, 0, 99, 1) }, (k, v) => k.form(0, (x, z, h) => {
  const a = Math.PI * 2 / v.size, wave = (x: number, z: number) => Math.sin(x * a + v.seed) * Math.cos(z * a * 0.83 + v.seed * 2) + 0.5 * Math.sin((x + z) * a * 1.7 + v.seed * 3), edge = Math.min(v.w / 2 - Math.abs(x), v.d / 2 - Math.abs(z));
  return h + v.h * Math.max(0, 0.4 + (wave(x, z) + wave(-x, -z)) * 0.3) * smooth(0, 12, edge);
}));
/** A level floor along a line of points, with sides that slope up from it through whatever is there. */
piece('Landforms', 'ground', 'Valley', { course: points([-20, 0], [0, 4], [20, 0]), w: num(20, 4, 80, 2), floor: num(0, 0, 12, 0.5), slope: num(0.4, 0.1, 0.5, 0.05) }, (k, v) => k.form(1, (x, z, h) => Math.min(h, v.floor + Math.max(0, offLine(v.course, x, z) - v.w / 2) * v.slope)));
/** Somewhere to build, which the land round it comes up or down to over `skirt` metres. */
piece('Landforms', 'ground', 'Level ground', { w: num(20, 4, 160, 2), d: num(20, 4, 160, 2), h: num(3, 0, 16, 0.5), skirt: num(10, 1, 50, 1) }, (k, v) => k.form(2, (x, z, h) => v.h + (h - v.h) * smooth(0, 1, Math.hypot(Math.max(0, Math.abs(x) - v.w / 2), Math.max(0, Math.abs(z) - v.d / 2)) / v.skirt)));

piece('Terrain and water', 'ground', 'Pit', { w: num(8, 2, 30, 2), d: num(6, 2, 30, 2), depth: num(1.5, 0.5, 6, 0.5), c: colour(C.dirt), stepped: yes() }, (k, v) => k.dig(-v.w / 2, -v.d / 2, v.w / 2, v.d / 2, (x, z) => -Math.min(v.depth, v.stepped ? (Math.min(x + v.w / 2, v.w / 2 - 1 - x, z + v.d / 2, v.d / 2 - 1 - z) + 1) * 0.5 : 99), v.c));
piece('Terrain and water', 'ground', 'Raised ground', { w: num(8, 2, 30, 2), d: num(6, 2, 30, 2), h: num(1.5, 0.5, 6, 0.5), stepped: yes(), c: colour(C.grass2) }, (k, v) => k.dig(-v.w / 2, -v.d / 2, v.w / 2, v.d / 2, (x, z) => Math.min(v.h, v.stepped ? (Math.min(x + v.w / 2, v.w / 2 - 1 - x, z + v.d / 2, v.d / 2 - 1 - z) + 1) * 0.5 : 99), v.c));
piece('Terrain and water', 'ground', 'Pond', { w: num(10, 4, 30, 2), d: num(8, 4, 30, 2), bank: colour('#dcc088') }, (k, v) => { k.dig(-v.w / 2, -v.d / 2, v.w / 2, v.d / 2, (x, z) => -Math.min(1.3, (Math.min(x + v.w / 2, v.w / 2 - 1 - x, z + v.d / 2, v.d / 2 - 1 - z) + 1) * 0.45), v.bank); k.water(-v.w / 2, -v.d / 2, v.w / 2, v.d / 2, -0.6); });
/** Runs east along a line of points, which go from west to east. Every step of its bed is low enough to climb out by. */
piece('Terrain and water', 'ground', 'Creek', { course: points([-10, 2], [-4, -2], [4, 2], [10, 0]), w: num(8, 6, 14, 2), bank: colour('#dcc088') }, (k, v) => {
  const c = v.course, mid = (x: number) => { const i = Math.max(1, c.findIndex(p => p[0] >= x)), [x0, z0] = c[i - 1], [x1, z1] = c[i]; return Math.round(z0 + (z1 - z0) * (x - x0) / (x1 - x0)); };
  for (let x = c[0][0]; x < c[c.length - 1][0]; x++) { const m = mid(x + 0.5); k.dig(x, m - v.w / 2, x + 1, m + v.w / 2, (_x, z) => -Math.min(1.3, 0.1 + (v.w / 2 + 0.5 - Math.abs(z + 0.5 - m)) * 0.4), v.bank); k.water(x, m - v.w / 2, x + 1, m + v.w / 2, -0.6); }
});
piece('Terrain and water', 'ground', 'Mill race', { l: num(10, 4, 40, 2) }, (k, v) => { k.dig(-1, -v.l / 2, 2, v.l / 2, (x, z) => Math.min(k.surface(x, z), x === 0 ? -0.9 : -0.5), '#dcc088'); k.water(-1, -v.l / 2, 2, v.l / 2, -0.35); });
piece('Terrain and water', 'ground', 'Road or plaza', { w: num(12, 1, 200, 1), d: num(4, 1, 200, 1), c: colour('#d9bf85'), tiled: yes(false) }, (k, v) => { for (let x = 0; x < v.w; x++) for (let z = 0; z < v.d; z++) { const a = x - Math.floor(v.w / 2), b = z - Math.floor(v.d / 2); k.tint(a, b, a + 1, b + 1, v.tiled && (a >> 1) + (b >> 1) & 1 ? '#d8c9a4' : v.c); } });

piece('Lights', 'ground', 'Ceiling lamp', { bright: num(6, 2, 12) }, (k, v) => k.lamp(0, 0, 0, v.bright), 2.6);
piece('Lights', 'ground', 'Lantern', {}, (k, v) => k.lantern(0, 0, 0), 1);
piece('Lights', 'ground', 'Wall lantern', {}, (k, v) => k.bracket(0, 0, 0, 's'), 2.2);
piece('Lights', 'ground', 'Hanging lantern', { drop: num(0.8, 0.3, 2) }, (k, v) => k.hang(0, 0, 0, v.drop), 3);
piece('Lights', 'ground', 'Lantern post', {}, k => k.post(0, 0, 's'));
piece('Lights', 'ground', 'Street lamp', {}, k => { k.off(0.22, 3.2, 0.22, C.ink, 0, 0, 0); k.deco(0.5, 0.4, 0.5, '#fff0b0', 0, 3.2, 0, { glow: true }); k.deco(0.62, 0.14, 0.62, C.ink, 0, 3.6, 0); k.lamps.push({ x: 0, y: 3.4, z: 0, i: 6, night: true }); });
