import { C, RUN } from '../kit.ts';
import { BRICK, IRON, bar, barrel, ore } from './parts.ts';
import { choice, colour, num, piece, yes } from './piece.ts';

const STONE = C.stone2, MUD = '#b98a58', SEWER = '#8f8c88', WET = '#77756f';
const look = { depth: num(3, 3, 6, 0.5), floor: colour(C.dirt), lining: colour('#9c7647') };
/** Tunnels and rooms run together wherever they overlap, and the deepest floor wins. */
piece('Underground', 'underground', 'Tunnel', { l: num(14, 2, 60, 2), w: num(4, 2, 8, 2), ...look, beams: yes(), lamps: yes() }, (k, v) => k.tunnel('x', 0, -v.l / 2, v.l / 2, { w: v.w, ends: [0, 0], depth: v.depth, c: v.floor, lining: v.lining, beams: v.beams, lamps: v.lamps }));
piece('Underground', 'underground', 'Crawlway', { l: num(10, 2, 60, 2), ...look }, (k, v) => k.tunnel('x', 0, -v.l / 2, v.l / 2, { w: 2, ends: [0, 0], depth: v.depth, c: v.floor, lining: v.lining }));
piece('Underground', 'underground', 'Room', { w: num(10, 2, 30, 2), d: num(8, 2, 30, 2), ...look, lamp: yes() }, (k, v) => k.room(-v.w / 2, -v.d / 2, v.w / 2, v.d / 2, { depth: v.depth, c: v.floor, lining: v.lining, lamp: v.lamp }));
piece('Underground', 'underground', 'Pillared hall', { w: num(12, 8, 30, 2), d: num(10, 8, 30, 2), depth: num(4, 3, 6, 0.5), floor: colour(SEWER), pillars: colour(BRICK) }, (k, v) => { k.room(-v.w / 2, -v.d / 2, v.w / 2, v.d / 2, { depth: v.depth, c: v.floor, lamp: false }); for (const i of [-1, 1]) for (const j of [-1, 1]) { const x = i * v.w / 4, z = j * v.d / 4; k.off(1, v.depth - 0.35, 1, v.pillars, x, -v.depth, z); k.deco(1.3, 0.25, 1.3, C.stone, x, -0.6, z); k.lamp(x * 1.6, -0.55, z * 1.6, 7); } });
piece('Underground', 'underground', 'Cistern', { r: num(6, 4, 10, 1) }, (k, { r }) => { k.room(-r, -r, r, r, { c: SEWER, lamp: false }); k.sink(1 - r, 1 - r, r - 1, r - 1, -3.35, WET); k.water(1 - r, 1 - r, r - 1, r - 1, -3.15); for (const i of [-1, 1]) for (const j of [-1, 1]) { k.off(1, 3, 1, BRICK, i * r / 2, -3.35, j * r / 2); k.deco(1.3, 0.25, 1.3, C.stone, i * r / 2, -0.6, j * r / 2); k.lamp(i * (r - 1.4), -0.55, j * (r - 1.4), 7); } });
/** Down the middle of something already dug. */
piece('Underground', 'underground', 'Sewer stream', { l: num(12, 2, 40, 2) }, (k, v) => { k.sink(-v.l / 2, -1, v.l / 2, 1, -3.35, WET); k.water(-v.l / 2, -1, v.l / 2, 1, -3.15); });
/** Its bars are to the south, with a way in beside them. */
piece('Underground', 'underground', 'Jail cell', {}, k => { k.room(-2, -2, 2, 2, { c: SEWER, lining: STONE }); for (let x = -1.8; x < 0.2; x += 0.3) k.deco(0.09, 2.65, 0.09, C.ink, x, -3, 2); k.deco(2.1, 0.12, 0.12, C.ink, -0.85, -1.9, 2); k.barrier(2.1, 2.65, 0.12, -0.85, -3, 2); k.off(0.8, 0.45, 1.9, C.wood, -1.5, -3, -0.8); k.deco(0.8, 0.14, 0.5, C.cream, -1.5, -2.55, -1.4); });

// Everything from here on joins what is dug already to the ground above it.
piece('Connectors', 'both', 'Roof opening', { w: num(4, 2, 12, 2), d: num(4, 2, 12, 2) }, (k, v) => k.unroof(-v.w / 2, -v.d / 2, v.w / 2, v.d / 2));
/** Its bottom is at 0, 0, and it comes up to the south, two metres for each one of depth. */
piece('Connectors', 'both', 'Ramp', { w: num(4, 2, 8, 2), ...look }, (k, v) => k.tunnel('z', 0, 0, v.depth * 2, { w: v.w, depth: v.depth, ends: [0, 1], c: v.floor, lining: v.lining, beams: false, lamps: false }));
piece('Connectors', 'both', 'Stairwell', { c: colour(STONE) }, (k, v) => {
  k.unroof(-2, -1, 2, 1);
  k.stairs(-1.7 + RUN / 2 + 0.7, -3, 0, 2, 5, 'e', v.c); k.railing([-2.1, -1.1, 2.1, 1.1], 0, [['e', 0, 2]], 0.8, C.dark, 0.1);
});
/** Its ladder is on the west. */
piece('Connectors', 'both', 'Manhole', { depth: num(3, 3, 6, 0.5) }, (k, v) => {
  k.unroof(-1, -1, 1, 1); k.ladder(-1, 0, -v.depth, 0, 'e');
  for (const i of [-1, 1]) { k.deco(2.4, 0.05, 0.2, C.stone, 0, 0, i * 1.1); k.deco(0.2, 0.05, 2, C.stone, i * 1.1, 0, 0); }
});
piece('Connectors', 'both', 'Ladder shaft', { depth: num(3, 3, 6, 0.1) }, (k, v) => { k.unroof(-1, -1, 1, 1); k.ladder(-1, 0, -v.depth, 0, 'e'); });
piece('Connectors', 'both', 'Mine lift shaft', { depth: num(3, 3, 6, 0.5) }, (k, v) => {
  k.unroof(-1, -1, 1, 1); k.ladder(1, 0, -v.depth, 0, 'w');
  for (const x of [-1.4, 1.4]) for (const z of [-1.5, 1.5]) k.off(0.35, 5, 0.35, C.dark, x, 0, z);
  for (const z of [-1.5, 1.5]) { k.off(3.5, 0.35, 0.4, C.wood, 0, 4.9, z); k.deco(3, 0.25, 0.2, C.wood, 0, 2.7, z); }
  k.off(3.6, 0.3, 3.8, C.red, 0, 5.25, 0); k.off(2.2, 0.3, 2.6, C.red, 0, 5.55, 0); k.deco(1.2, 1.2, 0.24, IRON, 0, 3.6, 0); k.deco(0.5, 0.5, 0.3, C.yellow, 0, 3.95, 0); k.deco(0.08, 0.5, 0.08, C.ink, 0, 4.78, 0); k.hang(0, 4.9, 1.1, 0.6);
});
/** A ladder down into water under the open sky, with a stone edge on the other three sides. */
piece('Connectors', 'both', 'Well', { w: num(4, 2, 6, 2), depth: num(3.3, 3, 6, 0.1) }, (k, v) => { const h = v.w / 2; k.unroof(-h, -h, h, h); k.ladder(-h, 0, -v.depth, 0, 'e'); for (const s of [-1, 1]) k.off(v.w + 0.6, 0.3, 0.3, C.stone, 0, 0, s * (h + 0.15)); k.off(0.3, 0.3, v.w, C.stone, h + 0.15, 0, 0); });

// These stand on a floor at 0, and are put down on whatever is dug.
piece('Mine and sewer dressing', 'underground', 'Mine frame', { w: num(4, 2, 12), h: num(2.65, 2, 5) }, (k, v) => { for (const s of [-1, 1]) k.deco(0.3, v.h, 0.3, C.dark, s * (v.w / 2 - 0.15), 0, 0); k.deco(v.w - 0.6, 0.28, 0.34, C.wood, 0, v.h - 0.28, 0); });
piece('Mine and sewer dressing', 'underground', 'Stone rib', { w: num(4, 2, 12) }, (k, v) => { for (const s of [-1, 1]) k.deco(0.3, 2.65, 0.5, BRICK, s * (v.w / 2 - 0.15), 0, 0); k.deco(v.w - 0.6, 0.3, 0.5, BRICK, 0, 2.35, 0); });
piece('Mine and sewer dressing', 'underground', 'Ore seam', { l: num(6, 1, 20) }, (k, v) => { k.deco(v.l, 2.65, 0.1, MUD, 0, 0, -0.05); ore(k, 'x', 0, -v.l / 2, v.l / 2, 0); });
piece('Mine and sewer dressing', 'underground', 'Rails', { l: num(8, 2, 40) }, (k, v) => { for (let u = -v.l / 2 + 0.3; u <= v.l / 2 - 0.2; u += 1.2) bar(k, 'x', 0.35, 0.08, 1.7, C.dark, u, 0, 0); for (const s of [-0.6, 0.6]) bar(k, 'x', v.l, 0.12, 0.12, IRON, 0, 0.06, s); });
piece('Mine and sewer dressing', 'underground', 'Buffer stop', {}, k => { k.off(0.4, 0.8, 1.7, C.dark, 0, 0, 0); k.deco(0.1, 0.25, 1.5, C.yellow, 0.22, 0.45, 0); });
piece('Mine and sewer dressing', 'underground', 'Wall pipe', { l: num(5, 1, 20) }, (k, v) => k.deco(v.l, 0.18, 0.18, '#7f9a6a', 0, 0, 0), 1.9);
piece('Mine and sewer dressing', 'underground', 'Brick patch', { l: num(6, 1, 20) }, (k, v) => { k.deco(v.l, 2.65, 0.1, STONE, 0, 0, -0.05); for (let u = -v.l / 2 + 0.5; u < v.l / 2 - 0.4; u += k.rnd(0.9, 2)) k.deco(0.55, 0.24, 0.06, k.rnd() < 0.5 ? '#8f8a80' : '#b6b0a4', u, 0.3 + Math.floor(k.rnd(0, 7)) * 0.28, 0.02); });
piece('Mine and sewer dressing', 'underground', 'Stone facing', { l: num(6, 1, 20) }, (k, v) => k.deco(v.l, 2.65, 0.06, STONE, 0, 0, 0));
piece('Mine and sewer dressing', 'underground', 'Cell bars', { l: num(2.4, 1, 8) }, (k, v) => { for (let x = -v.l / 2; x <= v.l / 2 + 0.01; x += 0.3) k.deco(0.09, 2.65, 0.09, C.ink, x, 0, 0); k.deco(v.l, 0.12, 0.12, C.ink, 0, 1.1, 0); k.barrier(v.l, 2.65, 0.12, 0, 0, 0); });
piece('Mine and sewer dressing', 'underground', 'Timber prop', { h: num(2.65, 1, 5) }, (k, v) => { k.off(0.5, v.h, 0.5, C.dark, 0, 0, 0); k.deco(1.6, 0.3, 0.55, C.wood, 0, v.h - 0.3, 0); });
piece('Mine and sewer dressing', 'underground', 'Barrel store', {}, k => { barrel(k, -0.5, 0, 0); barrel(k, 0.5, 0.1, 0); barrel(k, 0, -0.9, 0); barrel(k, 0, -0.1, 1.1); });

piece('Gameplay markers', 'marker', 'Hill zone', { w: num(5, 3, 12), d: num(5, 3, 12) }, (k, v) => k.zone(0, 0, 0, v.w, v.d));
piece('Gameplay markers', 'marker', 'Flag stand', { team: choice<'red' | 'blue'>('red', 'red', 'blue') }, (k, v) => k.stand(v.team === 'red' ? 0 : 1, 0, 0));
piece('Gameplay markers', 'marker', 'Helipad', {}, k => k.pad(0, 0));
piece('Gameplay markers', 'marker', 'Team spawn', { team: choice<'red' | 'blue'>('red', 'red', 'blue'), facing: num(0, -180, 180, 5) }, (k, v) => k.spawn(v.team === 'red' ? 0 : 1, 0, 0, v.facing * Math.PI / 180));
piece('Gameplay markers', 'marker', 'Free for all spawn', {}, k => k.scatter([[0, 0, 's']]));
piece('Gameplay markers', 'marker', 'Flag', { c: colour(C.blue) }, (k, v) => k.flag(0, 0, 0, v.c));
piece('Gameplay markers', 'marker', 'Invisible barrier', { w: num(3, 0.2, 20), h: num(2, 0.5, 8), d: num(0.2, 0.2, 20) }, (k, v) => k.barrier(v.w, v.h, v.d, 0, 0, 0));
