// How to play, drawn with the island, planes and laundry of the game, and flown by its own physics.
import * as G from './rules.ts';
import * as L from './land.ts';
import * as P from './physics.ts';
import { GAP, LEAD, Trail, falling, nearest } from './line.ts';
import { Sketch, type Eye } from './sketch.ts';
import { plural } from '../../kit/format.ts';
import { film, type Kit, type Picture, type Tutorial } from '../../shared/client/tutorial.ts';

const VIEW: Picture['view'] = [0, 0, 160], SHARP = 4;
/** Up the fjord to the bridge, and across it to the village. */
const UP: Eye = { x: 12, y: 64, z: 452, yaw: 0, pitch: -0.1 };
const ACROSS: Eye = { x: L.fjord(300) - 52, y: 34, z: 312, yaw: -1.45, pitch: -0.2 };
/** Planes are shown from closer than the scenery behind them, and slowed down, as they would be gone in a blink. */
const NEAR: Eye = { ...UP, y: 61, z: 428 }, SLOW = 0.36;
const scenes = new Map<Eye, HTMLCanvasElement>();
/** Scenery is drawn once, as there is a lot of it. */
function behind(k: Kit, eye: Eye, near = eye) {
  let c = scenes.get(eye);
  if (!c) {
    c = document.createElement('canvas'); c.width = 160 * SHARP; c.height = 90 * SHARP;
    const g = c.getContext('2d')!; g.scale(SHARP, SHARP); new Sketch(g, eye).scenery(); scenes.set(eye, c);
  }
  k.g.drawImage(c, 0, 0, 160, 90);
  return new Sketch(k.g, near);
}
const close = (k: Kit) => behind(k, UP, NEAR);
type Actor = { b: P.Body; kinds: number[]; trail: Trail; hang: number[]; color: number; team?: number };
/** Someone already flying, so that their line is out behind them. */
function actor(x: number, y: number, z: number, yaw: number, color: number, n = 0): Actor {
  const a: Actor = { b: P.newBody(x, y, z, yaw), kinds: Array.from({ length: n }, (_, i) => i % L.KINDS), trail: new Trail(), hang: [], color };
  for (let d = 60; d >= 0; d--) a.trail.push(x + Math.sin(yaw) * d, y, z + Math.cos(yaw) * d, LEAD + GAP * 20);
  return a;
}
function fly(a: Actor, k: Partial<P.Control> = {}) { a.b.n = a.kinds.length; P.step(a.b, { ...P.IDLE, ...k }, SLOW / 60); a.trail.push(a.b.x, a.b.y, a.b.z, LEAD + GAP * 20); a.trail.hang(a.b.x, a.b.y, a.b.z, a.kinds.length, a.hang); }
const still = (a: Actor): Actor => ({ ...a, b: { ...a.b }, kinds: [...a.kinds], hang: [...a.hang] });
const draw = (s: Sketch, a: Actor, t: number) => { s.line(a.b, a.hang, a.kinds, a.color, t); s.plane(a.b, a.color, a.team === undefined ? undefined : G.TEAM_COLORS[a.team]); };
const foot = (k: Kit, s: string) => k.tag(s, 80, 84, { size: 3.8 });
/** What falls off a line from piece `i`. */
const spill = (a: Actor, i: number, t: number, id = 0): G.Loose[] => a.kinds.splice(i).map((kind, j) => ({ id: id + j + 1, kind, x: a.hang[3 + (i + j) * 3], y: a.hang[4 + (i + j) * 3], z: a.hang[5 + (i + j) * 3], vx: (j % 3 - 1) * 3, vz: (j % 2) * 3, t: t * SLOW }));
/** Where a wing first meets a line, as in a match. */
function meets(a: P.Body, o: Actor) {
  const l = P.lean(a), h = P.SPAN / 2, x = Math.cos(a.yaw) * Math.cos(l) * h, y = Math.sin(l) * h, z = -Math.sin(a.yaw) * Math.cos(l) * h;
  for (let i = 0; i < o.kinds.length; i++) { const j = i * 3, q = o.hang; if (nearest(a.x - x, a.y - y, a.z - z, a.x + x, a.y + y, a.z + z, q[j], q[j + 1], q[j + 2], q[j + 3], q[j + 4], q[j + 5]).d2 < G.CUT * G.CUT) return i; }
  return -1;
}
const drop = (s: Sketch, l: G.Loose, t: number) => { const p = falling(l, t * SLOW); s.wash(l.kind, p.x, p.y, p.z, l.id, 1.9, Math.sin(t * 4 + l.id) * 0.4); };

const LINE = L.strung()[10];
const filling = film(3.4, () => {
  const a = LINE.pegs[4], z = LINE.pegs[0], yaw = Math.atan2(a.x - z.x, a.z - z.z), me = actor(a.x + Math.sin(yaw) * 14, a.y + 1, a.z + Math.cos(yaw) * 14, yaw, 0, 2), took = new Set<number>();
  return () => { fly(me); LINE.pegs.forEach((p, i) => { if (!took.has(i) && Math.hypot(p.x - me.b.x, p.y - me.b.y, p.z - me.b.z) < 4) { took.add(i); me.kinds.push(p.kind); } }); return { me: still(me), took: new Set(took) }; };
});
const fill: Picture = { view: VIEW, loop: 3.4, still: 1.5, draw(k, t) {
  const s = behind(k, ACROSS), f = filling(t);
  s.strung(LINE, i => !f.took.has(i)); draw(s, f.me, t);
  foot(k, `${f.me.kinds.length} on your line`);
} };
const cutting = film(3.2, () => {
  const you = actor(0, 58.5, 401, -1.4, 1, 8), me = actor(10, 57.6, 419.5, 0.5, 0), loose: G.Loose[] = [];
  let at = -1;
  return t => { fly(you); fly(me, { y: at < 0 ? 0 : 0.5 }); const i = at < 0 ? meets(me.b, you) : -1; if (i >= 0) { at = t; loose.push(...spill(you, i, t)); } return { you: still(you), me: still(me), loose: [...loose], at }; };
});
const cut: Picture = { view: VIEW, loop: 3.2, still: 1.5, draw(k, t) {
  const s = close(k), f = cutting(t);
  draw(s, f.you, t); for (const l of f.loose) drop(s, l, t); draw(s, f.me, t);
  if (f.at >= 0 && t < f.at + 1.3) k.say(`Cut! ${f.loose.length} off`, 80, 13, { size: 7, color: '#ffe27a' });
} };
const shooting = film(2.8, () => {
  const you = actor(13, 60.5, 396, -1.0, 2, 5), me = actor(-13, 57.5, 413, -0.95, 0), loose: G.Loose[] = [];
  let at = -1, pin: { x: number; y: number; z: number; vx: number; vy: number; vz: number } | null = null;
  return t => {
    fly(you); fly(me);
    if (t > 0.4 && !pin && at < 0) { const i = 3 * 3, dx = you.hang[i] - me.b.x, dy = you.hang[i + 1] - me.b.y, dz = you.hang[i + 2] - me.b.z, tt = Math.hypot(dx, dy, dz) / G.PIN_SPEED, sx = -Math.sin(you.b.yaw) * you.b.v * tt, sz = -Math.cos(you.b.yaw) * you.b.v * tt, n = Math.hypot(dx + sx, dy, dz + sz); pin = { x: me.b.x, y: me.b.y, z: me.b.z, vx: (dx + sx) / n * G.PIN_SPEED, vy: dy / n * G.PIN_SPEED, vz: (dz + sz) / n * G.PIN_SPEED }; }
    if (pin) for (let n = 0; n < 2 && pin; n++) { const d = SLOW / 120 * 0.6; pin.x += pin.vx * d; pin.y += pin.vy * d; pin.z += pin.vz * d; for (let i = 0; i < you.kinds.length; i++) if (Math.hypot(you.hang[3 + i * 3] - pin.x, you.hang[4 + i * 3] - pin.y, you.hang[5 + i * 3] - pin.z) < 2.2) { loose.push(...spill(you, i, t, 20)); pin = null; at = t; break; } }
    return { you: still(you), me: still(me), loose: [...loose], pin: pin && { ...pin }, at };
  };
});
const shoot: Picture = { view: VIEW, loop: 2.8, still: 0.7, draw(k, t) {
  const s = close(k), f = shooting(t);
  draw(s, f.you, t); for (const l of f.loose) drop(s, l, t); draw(s, f.me, t);
  if (f.pin) s.pin(f.pin.x, f.pin.y, f.pin.z);
  k.key('Space', 24, 81, t > 0.35 && t < 0.7);
} };
const catching = film(3.2, () => {
  const me = actor(-10, 57, 402, -1.4, 0, 1), loose: G.Loose[] = Array.from({ length: 5 }, (_, i) => ({ id: i + 3, kind: i % 4, x: -1 + i * 7, y: 62.5 + (i % 2) * 2.5 - i * 0.2, z: 402 - i * 1.2, vx: 0, vz: 0, t: -0.5 }));
  return t => { fly(me); for (let i = loose.length - 1; i >= 0; i--) { const p = falling(loose[i], t * SLOW); if (Math.hypot(p.x - me.b.x, (p.y - me.b.y) * 0.5, p.z - me.b.z) < 4) { me.kinds.push(loose[i].kind); loose.splice(i, 1); } } return { me: still(me), loose: [...loose] }; };
});
const grab: Picture = { view: VIEW, loop: 3.2, still: 1.1, draw(k, t) { const s = close(k), f = catching(t); for (const l of f.loose) drop(s, l, t); draw(s, f.me, t); foot(k, `${f.me.kinds.length} on your line`); } };
const HOOP: L.Spot = { x: 15, y: 58, z: 386, yaw: 0.75 };
const delivering = film(3, () => {
  const me = actor(HOOP.x + Math.sin(HOOP.yaw) * 20, 57, HOOP.z + Math.cos(HOOP.yaw) * 20, HOOP.yaw, 0, 7);
  let at = -1;
  return t => { fly(me); if (at < 0 && t > 1.25) { at = t; me.kinds = []; } return { me: still(me), at }; };
});
const deliver: Picture = { view: VIEW, loop: 3, still: 0.7, draw(k, t) {
  const s = close(k), f = delivering(t);
  if (f.at >= 0) draw(s, f.me, t);
  s.hoop(HOOP);
  if (f.at < 0) draw(s, f.me, t);
  else if (t < f.at + 1.4) k.say('+7', 80, 30 - (t - f.at) * 8, { size: 10, color: '#ffe27a' });
} };
const moving: Picture = { view: VIEW, loop: 4, still: 1, draw(k, t) {
  const s = behind(k, UP), a: L.Spot = { x: -14, y: 58, z: 366, yaw: 0.3 }, b: L.Spot = { x: 46, y: 62, z: 348, yaw: -0.4 }, gone = t > 3, at = gone ? b : a, p = s.at(at.x, at.y + L.HOOP, at.z), n = s.at(b.x, b.y + L.HOOP, b.z);
  if (!gone) s.path(Array.from({ length: 40 }, (_, i) => s.at(b.x + Math.cos(i / 39 * 6.283) * Math.cos(b.yaw) * L.HOOP, b.y + Math.sin(i / 39 * 6.283) * L.HOOP, b.z)), '#fff0d2', 0.9);
  s.hoop(at);
  k.tag(gone ? 'Deliver' : `Moves in ${Math.ceil(3 - t)}`, p[0], p[1] - 4, { color: '#ffe27a', size: 3.6 });
  if (!gone) k.tag('Next', n[0], n[1] - 4, { size: 3.6 });
} };
const rolling = film(2.8, () => {
  const you = actor(4, 59, 403, -1.1, 1, 5);
  return t => { fly(you, { roll: t > 0.7 && t < 0.75, x: 0.4 }); return still(you); };
});
const roll: Picture = { view: VIEW, loop: 2.8, still: 1.15, draw(k, t) {
  const s = close(k), you = rolling(t);
  draw(s, you, t);
  if (t > 0.6 && t < 1.7) s.pin(you.b.x - 26 + (t - 0.6) * 44, you.b.y - 0.6, you.b.z + 3);
  k.key('E', 24, 81, t > 0.65 && t < 1);
} };
const heavyFilm = film(3.2, () => { const light = actor(-6, 64, 401, -1.45, 2), heavy = actor(-6, 55.5, 403, -1.45, 0, 12); return () => { fly(light); fly(heavy); return { light: still(light), heavy: still(heavy) }; }; });
const heavy: Picture = { view: VIEW, loop: 3.2, still: 1.3, draw(k, t) {
  const s = close(k), f = heavyFilm(t);
  for (const a of [f.heavy, f.light]) { draw(s, a, t); const p = s.at(a.b.x, a.b.y + 2.4, a.b.z); k.tag(a.kinds.length ? '12 pieces' : 'Empty', p[0], p[1] - 2, { size: 3.4 }); }
} };
const crashFilm = film(2.6, () => {
  const me = actor(-4, 60, 408, -0.9, 0, 5), loose: G.Loose[] = [];
  let at = -1;
  return t => { if (at < 0) { fly(me, { y: t < 0.8 ? -0.4 : 0.1 }); if (t > 1.1) { at = t; loose.push(...spill(me, 0, t, 30)); } } return { me: still(me), loose: [...loose], at }; };
});
const crash: Picture = { view: VIEW, loop: 2.6, still: 1.5, draw(k, t) {
  const s = close(k), f = crashFilm(t);
  for (const l of f.loose) drop(s, l, t);
  if (f.at < 0) draw(s, f.me, t);
  else { const p = s.at(f.me.b.x, f.me.b.y, f.me.b.z); for (let i = 0; i < 16; i++) { const a = i * 2.4, r = 3 + (t - f.at) * (12 + i % 5 * 6); k.box(p[0] + Math.cos(a) * r, p[1] + Math.sin(a) * r + (t - f.at) ** 2 * 14, 2.2, 1.2, i % 2 ? '#6b4a30' : '#fff0d2'); } if (t < f.at + 1.2) k.say('Crashed!', 80, 15, { size: 8, color: '#ff9a86' }); }
} };
const teamFilm = film(3.2, () => {
  const a = [actor(0, 64, 398, -0.5, 0, 4), actor(-2, 57, 405, -0.45, 4, 3), actor(26, 63, 398, 0.5, 1, 4), actor(27, 56.5, 405, 0.45, 5, 3)];
  a.forEach((q, i) => { q.team = i >> 1; });
  return () => { a.forEach(q => fly(q)); return a.map(still); };
});
const sides: Picture = { view: VIEW, loop: 3.2, still: 0.5, draw(k, t) {
  const s = close(k), f = teamFilm(t);
  for (const a of [...f].sort((p, q) => p.b.z - q.b.z)) draw(s, a, t);
  k.tag('Red 24', 30, 9, { color: G.TEAM_COLORS[0], ink: '#fff' }); k.tag('Blue 31', 130, 9, { color: G.TEAM_COLORS[1], ink: '#fff' });
} };
export const tutorial = (s: G.Settings): Tutorial => {
  const teams = s.mode === 1;
  return {
    goal: `You have ${plural(s.minutes, 'minute')}. Collect laundry on your clothesline and fly it through the hoop. ${teams ? 'The team' : 'The player'} who delivers the most wins.`,
    controls: [
      ['Steer', '[W] [A] [S] [D] or the arrow keys. [W] goes up and [S] goes down.'],
      ['Boost', 'Hold [Shift].'],
      ['Fire a clothespin', '[Space]'],
      ['Barrel roll', '[Q] or [E].'],
      ['Options', '[I] swaps up and down, and so does the ⚙︎ menu. [T] turns mouse steering on and off. With it on, click the game and it holds the mouse. Move the crosshair to steer, click to fire and right-click to boost. [Esc] lets the mouse go.'],
      ['Controller', 'The left stick steers. Push up to climb and pull down to dive. A or RT boosts. X fires. LB, RB or B rolls. The Menu button swaps up and down.'],
      ['Touch', 'Drag on the left to steer. Drag up to climb and down to dive. The buttons on the right are Boost, Pin and Roll.'],
    ],
    chapters: [
      { title: 'Laundry', steps: [
        { title: 'Fill your line', text: 'Fly along a washing line to take what hangs on it. It joins the clothesline behind your plane. The line fills up again after a while.', picture: fill },
        { title: 'Heavier and slower', text: `Each piece makes you a little slower, and your turns a little wider. You can carry up to ${G.FULL}.`, picture: heavy },
        { title: 'Deliver', text: 'Fly through the **hoop** to deliver everything on your line. Each piece counts as one.', picture: deliver },
        { title: 'The hoop moves', text: `It moves every ${G.STAY} seconds. For the last ${G.WARN} seconds, you can see where it will go next.`, picture: moving },
      ] },
      { title: 'Cutting lines', steps: [
        { title: 'Cut with your wing', text: `Fly your wing through ${teams ? 'a rival’s' : 'someone’s'} line. Everything **behind** the cut falls off. Cut close to their plane to get more.`, picture: cut },
        { title: 'Fire a clothespin', text: `Press [Space] with ${teams ? 'a rival’s' : 'someone’s'} line ahead of you. You have ${G.PINS} pins, and a new one comes every ${G.REPIN} seconds.`, picture: shoot },
        { title: 'Catch it', text: 'Anyone can catch falling laundry by flying into it. Be quick. Soon after it lands, it is gone.', picture: grab },
      ] },
      { title: 'Staying in the air', steps: [
        { title: 'Barrel roll', text: 'Clothespins miss you while you roll. You also slide a little to the side.', picture: roll },
        { title: 'Don’t crash', text: `If you hit a mountain, a house or the bridge, you drop your whole line. You come back after ${G.OUT} seconds, and nobody can cut your line for the next ${G.SHIELD}. You can skim the sea, and slide over gentle hills.`, picture: crash },
      ] },
      ...(teams ? [{ title: 'Teams', steps: [{ title: 'Red and Blue', text: 'Planes are painted in their team’s color. You can’t cut your own team’s lines. Everything your team delivers counts together. If the teams would be uneven, a robot joins the smaller one.', picture: sides }] }] : []),
    ],
    tips: [
      'Your line always hangs to your right. Turn left to keep it away from someone on that side.',
      'A short trip to the hoop with a few pieces is safer than a long one with many.',
      `After a cut, a line can’t be cut again for ${G.CUT_REST} seconds.`,
      'Diving makes you faster. Climbing makes you slower.',
      ...(s.robots ? ['Robots give up their planes to people who join.'] : []),
    ],
  };
};
