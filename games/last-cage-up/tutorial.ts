import * as G from './rules.ts';
import * as M from './mine.ts';
import * as P from './physics.ts';
import { glint, oreSprite, paintCart, paintMiner, paintOperator } from './folk.ts';
import { Dark, World, paintCageBack, paintCageFront, paintPithead, paintSky, paintWater, type Eye, type Lamp } from './scene.ts';
import { COLORS, TICK, type Settings } from '../../shared/protocol.ts';
import { along, film, ramp, type Kit, type Picture, type Tutorial } from '../../shared/client/tutorial.ts';

// A little mountain of its own, with the real rules.
const W = 60, H = 50, CX = 30, STOP = 32;
type Cut = (set: (x0: number, y0: number, x1: number, y1: number, v: number) => void) => void;
const FAR = -60;
function land(cut: Cut, shaft = false) {
  const cells = new Uint8Array(W * H);
  for (let i = 0; i < cells.length; i++) cells[i] = i < W * M.SKY ? M.AIR : i % W < 1 || i % W >= W - 1 || i >= W * (H - 1) ? M.WALL : M.DIRT;
  const m = { W, H, cells, cx: shaft ? CX : FAR, stops: shaft ? [STOP] : [] as number[] };
  cut((x0, y0, x1, y1, v) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) cells[y * W + x] = v; });
  if (shaft) { for (let y = M.SKY; y < H; y++) for (let x = CX - M.SHAFT; x <= CX + M.SHAFT; x++) cells[y * W + x] = M.WALL; for (let y = STOP - M.TALL; y <= STOP; y++) for (let x = CX - M.ROOM; x <= CX + M.ROOM; x++) cells[y * W + x] = y === STOP ? M.WALL : M.AIR; }
  return m;
}
type Plan = (t: number, b: P.Body) => Partial<P.Control>;
type Shot = { bodies: P.Body[]; cells: Uint8Array; hits: P.Hit[][] };
const ENV: P.Env = { water: 1e9, cx: CX, floor: STOP, dump: false };
/** Plays a moment by the game's own physics. */
const act = (secs: number, make: () => ReturnType<typeof land>, who: { x: number; y: number; cart?: number[]; face?: number; plan: Plan }[], env: Partial<P.Env> = {}) => film<Shot>(secs, () => {
  const m = make(), bodies = who.map(w => Object.assign(P.newBody(w.x, w.y), { cart: [...w.cart ?? []], face: w.face ?? 1 }));
  return t => { const hits = bodies.map((b, i) => P.step(m, b, { ...P.IDLE, ...who[i].plan(t, b) }, { ...ENV, ...env })); return { bodies: bodies.map(P.copy), cells: m.cells.slice(), hits }; };
});
const dark = new Dark();
/** Draws a stretch of mountain, and what is in it, in the game's own light. */
function scene(make: () => ReturnType<typeof land>) {
  let world: World | null = null, cells: Uint8Array; // the world redraws what changes in the cells it was given
  return (k: Kit, t: number, o: { cells?: Uint8Array; lamps?: [number, number, number][]; deep?: number; sky?: number; water?: number; cage?: { floor: number; weight: number; limit: number; shut?: boolean; over?: boolean }; paint?: () => void; after?: () => void }) => {
    const { g } = k, s = g.getTransform().a, e: Eye = { x: k.x + k.w / 2, y: k.y + k.h / 2, k: s, w: k.w * s, h: k.h * s };
    if (!world) { world = new World(); const m = make(); cells = m.cells; world.set(m, new Uint8Array(W * H).fill(1)); }
    if (o.cells) { const diff: number[] = []; for (let i = 0; i < cells.length; i++) if (cells[i] !== o.cells[i]) { cells[i] = o.cells[i]; diff.push(i); } if (diff.length) world.touch(diff); }
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#140a12'; g.fillRect(0, 0, e.w, e.h);
    if (e.y - e.h / 2 / s < M.SKY) paintSky(g, e, o.sky ?? 0.3);
    if (o.sky !== undefined) { g.restore(); g.save(); paintPithead(g, CX, t); g.setTransform(1, 0, 0, 1, 0, 0); }
    world.draw(g, e, s);
    g.restore();
    const c = o.cage;
    if (c) { paintCageBack(g, CX, c.floor, +!!c.over, 0); g.save(); g.translate(CX - 1.9, c.floor - 0.8); paintOperator(g, false, t); g.restore(); }
    o.paint?.();
    if (c) paintCageFront(g, CX, c.floor, !!c.shut, c.weight, c.limit, +!!c.over, 0);
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
    if (o.water) paintWater(g, e, o.water, t, false);
    const lamps: Lamp[] = (o.lamps ?? []).map(([x, y, r]) => ({ x, y, r, a: 1, warm: 0.2, cast: true }));
    dark.paint(g, e, world.land, lamps, o.deep ?? 0.62);
    g.restore();
    o.after?.();
  };
}
type Man = { x: number; y: number; face?: number; cart?: number[]; color?: number; t: number; walk?: number; vx?: number; dig?: boolean; dx?: number; dy?: number; climb?: boolean; ram?: boolean; stun?: boolean; cartless?: boolean; hang?: boolean; floor?: number; name?: string };
function man(k: Kit, m: Man) {
  const { g } = k, f = m.face ?? 1, color = COLORS[m.color ?? 1];
  if (!m.cartless) { const cx = m.hang ? m.x : m.x - f * 1.1, cy = m.hang ? Math.min(m.y + 1.7, m.floor ?? 1e9) : m.y + 0.8; g.strokeStyle = '#c9a06a'; g.lineWidth = 0.06; g.beginPath(); g.moveTo(m.x, m.y + 0.2); g.lineTo(cx, cy - 0.6); g.stroke(); g.save(); g.translate(cx, cy); paintCart(g, m.cart ?? [], color, m.walk ?? 0); g.restore(); }
  g.save(); g.translate(m.x, m.y); paintMiner(g, { color, who: m.color ?? 1, face: f, walk: m.walk ?? 0, speed: Math.abs(m.vx ?? 0), vy: 0, dig: !!m.dig, dx: m.dx ?? f, dy: m.dy ?? 0, climb: !!m.climb, ram: !!m.ram, stun: !!m.stun, now: m.t, still: false }); g.restore();
  if (m.name) k.say(m.name, m.x, m.y - 1.5, { size: 3.4 });
}
const bodyMan = (k: Kit, b: P.Body, t: number, o: Partial<Man> = {}) => { const climb = b.grip && !b.ground; man(k, { x: b.x, y: b.y, face: b.face, cart: b.cart, t, walk: b.x + b.y, vx: b.vx, dig: b.dig.length > 0, climb, hang: climb, dy: b.vy > 1 ? 1 : b.vy < -1 ? -1 : 0, dx: Math.abs(b.vx) > 0.3 || b.dig.length ? b.face : 0, ram: b.ram > 0, stun: b.stun > 0, ...o }); };
const V = (x: number, y: number, w = 20): Picture['view'] => [x, y, w];

const ore = (kind: number, mat = M.DIRT) => kind * 8 + mat;
const digLand = () => land(set => { set(5, 15, 10, 16, M.AIR); set(17, 15, 17, 15, ore(1)); set(19, 16, 19, 16, ore(2)); set(21, 15, 21, 15, ore(3)); set(15, 19, 18, 20, M.ROCK); set(20, 19, 22, 21, M.HARD); set(21, 20, 21, 20, ore(4, M.HARD)); });
const digScene = scene(digLand), digRun = act(5, digLand, [{ x: 7.5, y: 16.2, plan: (t, b) => ({ dx: t > 0.4 && b.x < 20.6 ? 1 : 0 }) }]);
const dig: Picture = { view: V(5, 12.6, 18), loop: 5, still: 2.2, draw(k, t) { const f = digRun(t), b = f.bodies[0]; digScene(k, t, { cells: f.cells, lamps: [[b.x, b.y - 0.3, 9]], paint: () => bodyMan(k, b, t) }); k.key('D', 7, 21.3, t > 0.4 && b.x < 20.6); k.tag(`worth ${G.worth(b.cart)}`, 8.5, 13.8); } };
const oreRow: Picture = { view: V(0, 0), loop: 4, still: 1, draw(k, t) {
  k.box(0, 0, 20, 11.3, '#4a2a30'); k.g.globalAlpha = 0.3; for (let i = 0; i < 40; i++) k.disc((i * 7.3) % 20, (i * 3.7) % 11, 0.16, '#83466a'); k.g.globalAlpha = 1;
  [1, 2, 3, 4, 5].forEach((o, i) => { const x = 2.2 + i * 3.9, y = 4 + Math.sin(t * 1.57 + i) * 0.12; k.g.drawImage(oreSprite(o), x - 1.2, y - 1.2, 2.4, 2.4); k.say(G.ORE[o], x - (o === 5 ? 0.25 : 0), 6.3, { size: 3.5 }); k.say(`worth ${G.VALUE[o]}`, x, 8.2, { size: 3.5, color: '#ffcf3a' }); k.say(`weighs ${G.WEIGHT[o]}`, x, 9.7, { size: 3.3, color: '#ffb09a' }); if (Math.sin(t * 1.57 * 2 + i * 2) > 0.8) glint(k.g, x + 0.5, y - 0.6, 0.5); });
} };
const wellLand = () => land(set => { set(10, 13, 11, 25, M.AIR); set(22, 13, 23, 25, M.AIR); set(5, 24, 25, 25, M.AIR); set(6, 13, 26, 14, M.AIR); });
const wellScene = scene(wellLand), climbRun = act(3, wellLand, [{ x: 11, y: 25.2, plan: t => ({ dy: t > 0.3 ? -1 : 0 }) }, { x: 23, y: 25.2, cart: Array(P.CART).fill(1), plan: t => ({ dy: t > 0.3 ? -1 : 0 }) }]);
const climb: Picture = { view: V(7.5, 16, 18), loop: 3, still: 1.3, draw(k, t) { const f = climbRun(t), [a, b] = f.bodies; wellScene(k, t, { lamps: [[a.x, a.y, 8], [b.x, b.y, 8]], paint: () => { bodyMan(k, a, t, { floor: 26 }); bodyMan(k, b, t, { floor: 26, color: 2 }); } }); k.tag('empty', 14.6, 17.6); k.tag('full', 19.2, 17.6, { color: '#ffb09a' }); k.key('W', 16.9, 23, t > 0.3); } };
const hall = () => land(set => { set(4, 18, 28, 21, M.AIR); set(9, 23, 10, 23, ore(2)); });
const hallScene = scene(hall), ramRun = act(3, hall, [{ x: 8, y: 21.2, plan: t => ({ dx: t > 0.4 && t < 1.2 ? 1 : 0, ram: t > 0.78 && t < 0.9 }) }]);
const bump: Picture = { view: V(6, 14.6, 17), loop: 3.2, still: 1.25, draw(k, t) {
  const b = ramRun(Math.min(3, t)).bodies[0], on = t > 0.92, u = Math.max(0, t - 0.92), x = Math.min(19.4, 16 + u * 7);
  hallScene(k, t, { lamps: [[b.x, b.y, 9], [16, 20, 7]], paint: () => {
    bodyMan(k, { ...b, x: Math.min(b.x, 14.6) }, t); man(k, { x, y: 21.2 - Math.max(0, Math.sin(Math.min(1, u * 2) * Math.PI)) * 0.8, face: -1, color: 4, t, stun: on && u < 0.6, cart: on ? [1, 2, 3, 2] : [1, 2, 3, 2, 3, 2, 1] });
    if (on) [[3, 2.4], [2, 0.5], [1, -1.6]].forEach(([o, v]) => { const y = Math.min(21.6, 20 - u * 8 + u * u * 15); k.g.drawImage(oreSprite(o), 16 + v * Math.min(0.75, u) - 0.35, y - 0.35, 0.7, 0.7); });
  }, after: () => { if (on && u < 0.8) k.say(`−${G.VALUE[3] + G.VALUE[2] + G.VALUE[1]}`, 16.6, 17.8 - u, { size: 6, color: '#ff8a6a' }); } });
  k.key('Space', 9, 16.2, t > 0.74 && t < 1); } };
const stationLand = () => land(() => {}, true), stationScene = scene(stationLand);
const cageIn: Picture = { view: V(19, 24.6, 23), loop: 5, still: 3.4, draw(k, t) {
  const floor = STOP - 12 * (1 - ramp(t, 0, 1.2)), p = along(t, [1.2, 37, 31.2], [2.6, 31, 31.2]), q = along(t, [1.8, 23, 31.2], [2.8, 29, 31.2]);
  const n = +(t > 2.2) + +(t > 2.5), w = (t > 2.2 ? G.PERSON + 9 : 0) + (t > 2.5 ? G.PERSON + 6 : 0);
  stationScene(k, t, { deep: 0.45, lamps: [[p.x, p.y, 9], [q.x, q.y, 7], [30.5, floor - 3, 8]], cage: { floor, weight: w, limit: 30 }, paint: () => { man(k, { ...p, face: -1, t, walk: p.moving ? t * 9 : 0, vx: p.moving ? -5 : 0, cart: [1, 2, 2, 3] }); man(k, { ...q, face: 1, color: 4, t, walk: p.moving ? t * 9 : 0, vx: q.moving ? 5 : 0, cart: [2, 2, 1, 1] }); } });
  if (n === 2) k.say('Ding!', 38.6, 27.5, { size: 6, color: '#ffcf3a' }); } };
const over: Picture = { view: V(19, 24.6, 23), loop: 6, still: 2.4, draw(k, t) {
  const cutAt = 3, cut = t > cutAt, u = Math.max(0, t - cutAt), w = cut ? 15 : 29, rise = Math.max(0, t - 4.4), floor = STOP - rise * rise * 4, left = Math.max(0, G.OVERLOAD - (t / cutAt) * G.OVERLOAD);
  stationScene(k, t, { deep: 0.4, lamps: [[30.5, floor - 2.5, 11]], cage: { floor, weight: w, limit: 22, shut: true, over: !cut }, paint: () => { man(k, { x: 29.2, y: floor - 0.8, color: 4, t, cart: [1, 2, 2], face: 1 }); man(k, { x: 33, y: floor - 0.8, t, cart: [3, 3, 3, 2], face: 1, cartless: cut }); if (cut && u < 1.2) { k.g.save(); k.g.translate(31.8, STOP + u * u * 14); k.g.rotate(u * 4); paintCart(k.g, [3, 3, 3, 2], COLORS[1], 0); k.g.restore(); } },
    after: () => { if (!cut) { k.say('Too heavy!', 24.6, 29.4, { size: 6, color: '#ff7a5a' }); k.say(left.toFixed(1), 39, 28.5, { size: 7, color: '#ffcf3a' }); k.say('14', 33, floor - 2.4, { size: 5, color: '#ff7a5a' }); k.say('5', 29.2, floor - 2.4, { size: 4 }); } else if (u < 1.4) k.say('SNIP!', 36.6, 27, { size: 9, color: '#ffcf3a' }); } }); } };
const dumpPic: Picture = { view: V(19, 24.6, 23), loop: 4, still: 1.8, draw(k, t) {
  const n = Math.max(0, Math.min(2, Math.floor((t - 1) / 0.6))), cart = [1, 2, 2, 3, 3].slice(n), w = [28, 27, 25][n];
  stationScene(k, t, { deep: 0.4, lamps: [[30.5, 29, 11]], cage: { floor: STOP, weight: w, limit: 25, shut: true, over: w > 25 }, paint: () => { man(k, { x: 31.6, y: 31.2, t, cart, face: 1 }); man(k, { x: 28.4, y: 31.2, t, color: 2, cart: [1, 1, 2, 1], face: -1 }); for (let i = 0; i < n; i++) k.g.drawImage(oreSprite(1 + i), 32 + i * 0.8, 31.3, 0.7, 0.7); } });
  k.key('E', 38.4, 27.4, t > 1 && t < 2.6); k.tag(w > 25 ? 'too heavy' : 'it lifts', 24.4, 29.6, { color: w > 25 ? '#ffb09a' : '#c8e8a0' }); } };
const dark1 = () => land(set => { set(6, 18, 12, 19, M.AIR); set(11, 20, 12, 24, M.AIR); set(17, 20, 24, 21, M.AIR); set(14, 18, 14, 18, ore(3)); });
const darkScene = scene(dark1);
const hear: Picture = { view: V(4, 13), loop: 3, still: 1, draw(k, t) {
  darkScene(k, t, { deep: 0.94, lamps: [[9, 18.8, 8.5]], paint: () => man(k, { x: 9, y: 19.2, t, cart: [1] }) });
  for (let i = 0; i < 3; i++) { const u = (t * 1.1 - i * 0.16) % 1.5; if (u > 0 && u < 1) { k.g.globalAlpha = 1 - u; k.ring(24, 21, 0.6 + u * 2.6, '#ffcf8a', 0.3, Math.PI - 0.9, Math.PI + 0.9); k.g.globalAlpha = 1; } }
  k.tag('someone heavy, that way', 16.6, 14.6); } };
const blastLand = () => land(set => { set(5, 18, 22, 19, M.AIR); set(14, 20, 18, 23, M.ROCK); set(15, 22, 15, 22, ore(3, M.ROCK)); set(17, 21, 17, 21, ore(2, M.ROCK)); });
const blastScene = scene(blastLand), blown = (() => { const m = blastLand(); for (let y = 10; y < 40; y++) for (let x = 2; x < 50; x++) if (Math.hypot(x + 0.5 - 16, y + 0.5 - 19.4) <= G.BLAST) m.cells[y * W + x] = M.AIR; return m.cells; })(), whole = blastLand().cells;
const boom: Picture = { view: V(5, 13), loop: 4, still: 1.2, draw(k, t) {
  const at = G.FUSE, u = t - at, p = along(t, [0.2, 15.4, 19.2], [1.5, 7, 19.2]);
  blastScene(k, t, { cells: u >= 0 ? blown : whole, lamps: [[p.x, p.y, 8], [16, 19.4, u > 0 ? Math.max(0.1, 12 - u * 8) : 5]], paint: () => { man(k, { ...p, face: p.moving ? -1 : 1, t, walk: p.moving ? t * 9 : 0, vx: p.moving ? -6 : 0, cart: [1, 1] }); if (u < 0) { k.box(15.8, 19, 0.4, 0.9, '#d8402b'); glint(k.g, 16.1, 18.9, 0.3 + (t * 20 % 1) * 0.2); } else for (const [o, x, y] of [[3, 15.1, 22.2], [2, 17.1, 21.2]]) k.g.drawImage(oreSprite(o), x, Math.min(y, y - u * 4 + u * u * 16), 0.8, 0.8); }, after: () => { if (u < 0) k.say((-u).toFixed(1), 16, 17.2, { size: 4, color: '#ffcf3a' }); else if (u < 0.35) { k.g.globalAlpha = 1 - u / 0.35; k.disc(16, 19.4, 1.5 + u * 9, '#ffcf3a'); k.disc(16, 19.4, 1 + u * 6, '#fff6d8'); k.g.globalAlpha = 1; } } });
  k.key('Q', 22.6, 22.4, t < 0.35); } };
const flood: Picture = { view: V(19, 24.6, 23), loop: 5, still: 3, draw(k, t) { const y = 38 - ramp(t, 0, 4) * 4.6, p = along(t, [0.5, 38, 31.2], [2.2, 31, 31.2]); stationScene(k, t, { deep: 0.5, water: y, lamps: [[p.x, p.y, 9], [30.5, 29, 8]], cage: { floor: STOP, weight: t > 2 ? G.PERSON + 8 : 0, limit: 22 }, paint: () => man(k, { ...p, face: -1, t, walk: p.moving ? t * 9 : 0, vx: p.moving ? -5 : 0, cart: [5, 5, 3] }) }); k.tag('Last trip', 22.6, 26); } };
const top: Picture = { view: V(19, 0.4, 23), loop: 4, still: 2.4, draw(k, t) { const u = ramp(t, 0.2, 1.4), floor = M.SKY + 8 * (1 - u); stationScene(k, t, { deep: 0.3, sky: 0.3, cage: { floor, weight: G.PERSON + (u < 1 ? 10 : 0), limit: 30 }, paint: () => man(k, { x: 31.4, y: floor - 0.8, t, cart: u < 1 ? [3, 3, 2] : [], face: 1 }) }); if (t > 1.5) k.say('+19 banked', 31, 3.6 - Math.min(1, t - 1.5) * 0.6, { size: 6, color: '#ffcf3a' }); } };

export function tutorial(all: Settings): Tutorial {
  const s = all as G.Settings, small = G.limit(4, 1, s.trips, s.cage), last = G.limit(4, s.trips, s.trips, s.cage);
  return {
    goal: `Dig ore out of the mountain. Then ride the cage up before the bell rings. **You only keep ore that is in the cage when it leaves.** After ${s.trips} trips, the player who has banked the most wins.`,
    controls: [
      ['Walk, dig, climb', '[W] [A] [S] [D] or arrows. Walk into rock to dig it. Push up against a wall to climb it. Controller: left stick. Touch: drag on the left.'],
      ['Ram', '[Space]. Controller: [A]. Touch: RAM.'],
      ['Throw out ore', 'Hold [E]. Ore worth the least for its weight goes first. Controller: [B]. Touch: DUMP.'],
      ...(s.dynamite ? [['Dynamite', '[Q]. Controller: [Y]. Touch: TNT.'] as [string, string]] : []),
    ],
    chapters: [
      { title: 'Striking it rich', steps: [
        { title: 'Dig', text: 'Walk into the ground to dig. You can dig in any direction. Soil is fast. Rock is slower. Hard rock, the kind with lines on it, is slowest. Ore you dig goes into your cart.', picture: dig },
        { title: 'What it’s worth', text: `Each kind of ore has its own shape. Gold is worth the most and weighs the most. Your cart can carry a weight of ${P.CART}.`, picture: oreRow },
        { title: 'Heavy is slow', text: 'You can climb any wall. Falling never hurts you, but a long fall spills some of your ore. A full cart moves and climbs at half speed. Hold [E] to throw out your worst ore and make room for better ore.', picture: climb },
        { title: 'Ram', text: `Press [Space] to lunge the way you’re pushing. If you hit someone, about a quarter of their ore spills out. Anyone can grab it, but you have to wait a moment first. The player you hit can’t be rammed again for ${G.SAFE} seconds.`, picture: bump },
      ] },
      { title: 'The cage', steps: [
        { title: 'Be aboard at the bell', text: `On each trip, the cage stops and waits ${G.BOARD} seconds. Follow the arrow and get inside before the bell rings. If you miss it, you keep your ore for the next trip. That is not true on the last trip.`, picture: cageIn },
        { title: 'Too heavy', text: `Each miner weighs ${G.PERSON}. The ore in their cart adds to that. With four miners, the cage can lift ${small} on the first trip. On the last trip it can only lift ${last}. If the cage is too heavy at the bell, you get ${G.OVERLOAD} seconds to fix it. After that, **the heaviest cart is cut loose**. Then the next heaviest is cut, until the cage can lift. If two carts weigh the same, the one that got in last is cut.`, picture: over },
        { title: 'Or lighten it', text: 'Anyone in the cage can hold [E] to throw ore out. The worst ore goes first, about three pieces a second. Who gives up their ore? You have to work that out with the others.', picture: dumpPic },
        { title: 'Payday', text: `At the top, all the ore in the cage is banked. ${s.bonus ? `The heaviest cart that made it up gets ${G.BONUS * 100}% extra. ` : ''}If your cart was cut, you still ride up, but you bank nothing. Then go back down through any open tunnel.`, picture: top },
      ] },
      { title: 'The mountain', steps: [
        { title: 'You see what your lamp shows', text: 'Your lamp shines a short way into rock. You can see ore that is close by, but hidden tunnels mostly stay dark. Rings at the edge of the screen show sounds, like digging, carts and blasts. A full cart can be heard four times as far away.', picture: hear },
        ...(s.dynamite ? [{ title: 'Dynamite', text: `Press [Q] to drop a stick. It blows up after ${G.FUSE} seconds. You get ${s.dynamite === 1 ? 'one' : s.dynamite} each trip. It breaks any rock, knocks ore loose and stuns anyone close. It can also make loose ceilings fall nearby.`, picture: boom }] : []),
        { title: 'The last trip', text: 'The motherlode shows up deep down. There are five pieces of it. The mine also fills with water from the bottom. Anything not in the cage at the bell is lost. If carts are cut, half of what they were worth is shared by everyone else in the cage.', picture: flood },
      ] },
    ],
    tips: [
      'The best ore near the top sits between two players’ starting spots, so expect company.',
      'Getting in the cage keeps you safe from rams for two seconds. After that, a ram still spills your ore.',
      'The player in the lead can be heard from farther away.',
      'Gold and gems are more common deep down and far from the cage. It is also easier to miss the cage from there.',
      'In a shaft, hold up or down plus left or right to slip into the next open tunnel.',
      'Check the scale above the cage before you get in. Being the heaviest only matters if the cage is too heavy.',
      'Stuck in a hole? Hold up against a wall to climb out.',
    ],
  };
}
