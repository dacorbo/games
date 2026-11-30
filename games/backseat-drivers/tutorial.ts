import * as G from './rules.ts';
import * as P from './physics.ts';
import * as R from './robot.ts';
import * as S from './scene.ts';
import * as T from './track.ts';
import { ink, paintChart, paper } from './chart.ts';
import { COLORS } from '../../shared/protocol.ts';
import { film, ramp, type Kit, type Picture, type Tutorial } from '../../shared/client/tutorial.ts';
import type { Settings } from '../../shared/protocol.ts';

// A little loop of its own. The real tracks never reach a browser whole.
const demo = T.build(T.defineTrack({ name: '', tip: '', theme: 'farm', pts: [[0, 0], [0, 60], [0, 120], [20, 160], [65, 175], [105, 150], [115, 100], [90, 60], [105, 15], [100, -40], [60, -70], [15, -50]], shortcuts: [[[3, 128], [35, 112], [70, 106], [114, 104]]], pads: [[0.07, 0]], landmarks: [['barn', 50, 10], ['pond', 60, 140], ['windmill', -30, 110]] }));
const VIEW: Picture['view'] = [0, 0, 1000], W = 1000, H = 562.5;
type Frame = { cars: P.Car[]; hazards: P.Hazard[]; k: P.Control };
type Plan = (t: number, c: P.Car, s: number) => Partial<P.Control>;
type Set = { at: [s: number, side: number, v: number][]; plans?: Plan[]; hazards?: [P.HazardKind, number, number][]; now?: (t: number, cars: P.Car[], hazards: P.Hazard[]) => void; lane?: number };
const at = (s: number, side = 0) => { const p = T.spot(demo, s); return { x: p.x + p.ty * side, y: p.y - p.tx * side, m: Math.atan2(p.tx, p.ty) }; };
const auto = (c: P.Car, lane = 0) => R.drive(demo, c, { ...R.newMood(), lane }, 60, 2, 0);
/** Plays a moment on the demo loop with the game's own physics. Without a plan, a car follows the road. */
const play = (seconds: number, o: Set) => film<Frame>(seconds, () => {
  const cars = o.at.map(([s, side, v], i) => { const p = at(s, side); return Object.assign(P.newCar(i, p.x, p.y, p.m), { v, nitro: 0.2 }); });
  const hazards = (o.hazards ?? []).map(([kind, s, side], id): P.Hazard => ({ id, kind, ...at(s, side) }));
  return t => {
    o.now?.(t, cars, hazards);
    const controls = cars.map((c, i) => ({ ...auto(c, i ? 0 : o.lane), f: false, ...o.plans?.[i]?.(t, c, T.locate(demo, c.x, c.y)!.s) }));
    P.step(demo, cars, id => controls[id], hazards, 1 / 60);
    return { cars: cars.map(c => ({ ...c })), hazards: hazards.map(h => ({ ...h })), k: controls[0] };
  };
});
const YOU: S.Head = { color: COLORS[2], robot: false }, MATE: S.Head = { color: COLORS[4], robot: false }, HEADS: [S.Head, S.Head] = [{ color: COLORS[1], robot: false }, { color: COLORS[5], robot: false }];
type Extra = { sight?: number; mist?: number; splats?: number[]; wipe?: number; rain?: number; said?: string; age?: number; mood?: S.Cabin['mood']; lamps?: boolean[]; mate?: S.Head; swap?: string };
function cabin(k: Kit, f: Frame, t: number, e: Extra = {}) {
  const g = k.g, c = f.cars[0], yaw = c.m + c.drift * 0.2, sight = e.sight ?? 40, sway = (c.st * 0.7 + c.drift * 0.5) * Math.min(1, c.v / 15);
  const world: S.World = { road: demo, hazards: f.hazards, marks: demo.marks, now: t, still: true, cars: f.cars.slice(1).map(q => ({ car: q, x: q.x, y: q.y, z: q.z, paint: COLORS[q.id], heads: HEADS, brake: false })) };
  // The pictures draw through the same fog as the game, so they only need the road it would have been sent.
  world.road = { ...demo, strips: T.partial(demo.length, demo.strips[0].pts.length, T.glimpse(demo, c.x, c.y, c.m, sight), []).strips, pads: demo.pads };
  const eye = (cx: number, hor: number, F: number, way: number) => S.eyeAt(g, { cx, hor, F, yaw: way, x: c.x, y: c.y, z: c.z + 1.62, sight, theme: 'farm' });
  g.save(); g.beginPath(); g.rect(0, 0, W, H); g.clip();
  S.paintWorld(eye(W * 0.46, H * 0.42, H * 0.86, yaw), world, { x: 0, y: 0, w: W, h: H });
  S.paintGlass(g, W, H, { mist: e.mist ?? 0, rain: e.rain ?? 0, splats: e.splats ?? [], wipe: e.wipe ?? 0, now: t, fog: S.LOOKS.farm.fog, still: false });
  const cab: S.Cabin = { paint: COLORS[2], driver: YOU, partner: e.mate ?? MATE, partnerName: '', speed: c.v, steer: c.st, nitro: c.nitro, boost: c.boost > 0, place: '2nd', lap: 'Lap 1 of 4', swap: e.swap ?? 'swap in 410 m', drift: c.drift, charge: c.charge, mood: e.mood ?? (e.said ? 'yell' : 'calm'), said: e.said ?? '', saidAge: e.age ?? 1, lamps: e.lamps ?? [], sway, bounce: 0, now: t, still: false };
  S.paintCabin(g, W, H, cab);
  const m = S.mirrorBox(W, H);
  g.save(); g.beginPath(); g.roundRect(m.x, m.y, m.w, m.h, m.h * 0.2); g.clip(); g.translate(m.x + m.w / 2, 0); g.scale(-1, 1); g.translate(-(m.x + m.w / 2), 0);
  S.paintWorld(eye(m.x + m.w / 2, m.y + m.h * 0.36, m.h * 1.15, yaw + Math.PI), world, m); g.restore();
  S.paintMirror(g, W, H, cab);
  g.restore();
}
const drawn = (() => { let d: ReturnType<typeof ink> | null = null; return () => (d ??= ink(T.chart(demo))); })();
function sheet(k: Kit, f: Frame, t: number, o: { closed?: number[]; look?: number; sight?: number; turn?: number; x?: number; w?: number } = {}) {
  const g = k.g, c = f.cars[0], x = o.x ?? 0, w = o.w ?? W;
  k.box(x, 0, w, H, '#6b4230');
  const done = paper(g, x + 18, 18, w - 36, H - 36, 2);
  g.save(); g.translate(x + 18, 18);
  paintChart(g, drawn(), { w: w - 36, h: H - 36, dpr: 2.1, x: c.x, y: c.y, m: o.turn ?? c.m, now: t, still: false, sight: o.sight ?? 38, lookAhead: o.look ?? 120, hazards: f.hazards, closed: o.closed ?? [], cars: f.cars.map(q => ({ id: q.id, x: q.x, y: q.y, m: q.m, color: COLORS[q.id ? q.id : 2], name: ['', 'Blue', '', 'Violet'][q.id] ?? '', mine: !q.id, boost: q.boost > 0 })) });
  g.restore(); done();
}
const pic = (loop: number, still: number, draw: Picture['draw']): Picture => ({ view: VIEW, loop, still, draw });
const keys = (k: Kit, c: P.Control, w = c.dy < 0) => { k.key('W', 820, 70, w); k.key('A', 735, 150, c.dx < -0.2); k.key('S', 820, 150, c.dy > 0); k.key('D', 905, 150, c.dx > 0.2); };

const together = (() => { const f = play(5, { at: [[62, 0, 20]], hazards: [['cow', 132, 2.5]] }); return pic(5, 2, (k, t) => {
  const s = f(t), g = k.g; g.save(); g.beginPath(); g.rect(0, 0, 495, H); g.clip(); g.translate(-110, 0); cabin(k, s, t, { said: t > 1.2 && t < 3.2 ? 'COW! KEEP LEFT!' : '', age: t - 1.2 }); g.restore();
  g.save(); g.beginPath(); g.rect(505, 0, 495, H); g.clip(); sheet(k, s, t, { x: 500, w: 500 }); g.restore(); k.box(494, 0, 12, H, S.INK);
  k.tag('Driver', 250, 525, { color: '#ffd34d' }); k.tag('Navigator', 750, 525, { color: '#ff8ab5' });
}); })();
const steer = (() => { const f = play(6, { at: [[70, 0, 14]] }); return pic(6, 3, (k, t) => { const s = f(t); cabin(k, s, t); keys(k, s.k); }); })();
const drifting = (() => { const f = play(5, { at: [[95, 0, 22]], plans: [(_, c, s) => { const d = auto(c); return { f: s > 112 && s < 162, dx: s > 112 && s < 162 ? Math.max(0.35, d.dx) : d.dx, dy: -1 }; }] }); return pic(5, 2, (k, t) => { const s = f(t); cabin(k, s, t, { mood: s.cars[0].boost > 0 ? 'cheer' : 'calm' }); k.key('Space', 860, 80, s.k.f); if (s.cars[0].drift) k.say(s.cars[0].charge > P.TURBO[1] ? 'Big turbo!' : s.cars[0].charge > P.TURBO[0] ? 'Turbo!' : 'Drifting', 460, 250, { size: 5, color: '#ffd34d' }); else if (s.cars[0].boost > 0) k.say('Off you go!', 460, 250, { size: 5, color: '#9ff5ea' }); }); })();
const draft = (() => { const f = play(5, { at: [[4, 0, 22], [12, 0.2, 22]], plans: [() => ({ dy: -1 }), () => ({ dy: -1 })], now: (_, cars) => { cars[1].v = Math.min(cars[1].v, 23.5); } }); return pic(4, 1.5, (k, t) => { const s = f(t); cabin(k, s, t, { mood: 'cheer' }); if (s.cars[0].draft) k.say('Slipstream!', 460, 330, { size: 5, color: '#9ff5ea' }); }); })();
const reading = (() => { const f = play(7, { at: [[30, 0, 17], [72, 1.5, 15]], plans: [() => ({ dy: 0 })], hazards: [['oil', 118, -2], ['cow', 165, 2], ['mud', 205, 1]] }); return pic(6, 1.6, (k, t) => { sheet(k, f(t), t); k.tag('All they can see', 500, 520); }); })();
const lane = (shut: boolean) => { const f = play(6, { at: [[85, 0, 16]], hazards: shut ? [['bales', 140, 8]] : [], lane: shut ? 0 : 1 }); return pic(5.5, 1.5, (k, t) => { sheet(k, f(t), t, { closed: shut ? [1] : [] }); k.mark(!shut, 880, 90, 10); }); };
const hazard = (kind: P.HazardKind, text: string) => { const f = play(3.4, { at: [[24, 0.3, 21]], plans: [(_, c) => (c.slip > 0 || c.stun > 0 ? { dx: 0 } : {})], hazards: [[kind, 62, 0.4]] }); return pic(3.4, 1, (k, t) => { const s = f(t), c = s.cars[0], hit = c.slip > 0 || c.stun > 0 || c.safe > 0; cabin(k, s, t, { mood: hit ? 'ouch' : 'calm', splats: hit && kind === 'mud' ? [3, 44, 120] : [] }); k.tag(text, 460, 300); }); };
const horn = (() => { const f = play(4.5, { at: [[20, 0, 17], [36, 0.2, 13]], hazards: [['cow', 66, 1.4]], plans: [() => ({ dy: 0 }), (_, c) => ({ dy: c.v > 14 ? 0 : -1 })], now: (t, cars, hz) => { if (Math.abs(t - 1.2) < 0.005) cars[1].kx += 8; if (t > 1.2 && hz[0]) hz[0].x += 9 / 60; } }); return pic(3.4, 1.4, (k, t) => { const s = f(t); sheet(k, s, t, { look: 75 }); k.key('1', 90, 80, t > 1.1 && t < 1.5); if (t > 1.2 && t < 1.9) k.say('HONK!', 500, 470, { size: 7, color: '#ffd34d' }); }); })();
const wipers = (() => { const f = play(6, { at: [[2, 0, 18]] }); return pic(5, 1.6, (k, t) => { const on = t > 2.2; cabin(k, f(t), t, { mist: on ? 0 : 0.9, splats: on && t > 2.6 ? [] : [3, 44, 120, 77], wipe: on ? G.WIPE - (t - 2.2) : 0, sight: 24 + 36 * ramp(t, 2.2, 2.8), rain: 0.8, lamps: [false, on && t < 3.4] }); k.key('2', 90, 80, t > 2.1 && t < 2.5); }); })();
const nitro = (() => { const f = play(4, { at: [[2, 0, 21]], now: (t, cars) => { if (t < 1.2) cars[0].nitro = 0.4 + t * 0.5; else if (Math.abs(t - 1.2) < 0.005) { cars[0].nitro -= 1; cars[0].boost = G.NITRO; } } }); return pic(3.4, 1.5, (k, t) => { const s = f(t); cabin(k, s, t, { mood: s.cars[0].boost > 0 ? 'cheer' : 'calm', lamps: [false, false, t > 1.2] }); k.key('3', 90, 80, t > 1.1 && t < 1.5); }); })();
const anchor = (() => { const f = play(5, { at: [[92, 0, 25]], plans: [(_, c, s) => ({ dy: s > 118 && s < 170 ? -1 : c.v > 24 ? 0 : -1 })], now: (t, cars) => { if (Math.abs(t - 1.1) < 0.005) cars[0].anchor = G.ANCHOR; } }); return pic(4.2, 1.5, (k, t) => { const s = f(t); sheet(k, s, t, { look: 90 }); k.key('4', 90, 80, t > 1 && t < 1.4); if (s.cars[0].anchor > 0) k.say('CLANK!', 500, 480, { size: 6, color: '#ffd34d' }); }); })();
const robot = (() => { const f = play(6, { at: [[85, 0, 19]], hazards: [['oil', 150, 2]] }); return pic(5, 1.3, (k, t) => cabin(k, f(t), t, { mate: { color: '#8a98a5', robot: true }, said: t > 0.6 && t < 2 ? 'HARD RIGHT!' : t > 2.3 && t < 3.9 ? 'OIL! KEEP LEFT!' : '', age: t > 2.3 ? t - 2.3 : t - 0.6 })); })();
const shout = (() => { const f = play(5, { at: [[60, 0, 19]] }); return pic(4, 1.6, (k, t) => { cabin(k, f(t), t, { said: t > 1.2 && t < 3 ? G.CALLS.right : '', age: t - 1.2 }); k.key('D', 90, 80, t > 1.1 && t < 1.5); }); })();
const swap = (() => { const f = play(5, { at: [[2, 0, 20]] }); return pic(5, 3, (k, t) => { if (t < 2) { cabin(k, f(t), t, { swap: `swap in ${Math.round(40 - t * 20)} m` }); k.tag('You drive', 460, 300, { color: '#ffd34d' }); } else { sheet(k, f(t), t); k.tag('Now you have the map', 500, 300, { color: '#ff8ab5' }); } }); })();

export function tutorial(all: Settings): Tutorial {
  const s = all as G.Settings;
  const table: Picture = { view: [0, 0, 160], loop: 4, still: 1, draw(k) {
    k.box(0, 0, 160, 90, '#4a5a63'); k.say(`${s.cars} cars finish`, 80, 11, { size: 5 });
    const n = Math.min(4, s.cars);
    for (let i = 0; i < n; i++) { const y = 27 + i * 16; k.pill(24, y - 7, 112, 14, 2, '#f3e6c4'); for (const x of [34, 43]) { k.disc(x, y, 4.6, S.INK); k.disc(x, y, 3.6, COLORS[(i * 2 + (x > 40 ? 1 : 0)) % 8]); } k.say(['1st', '2nd', '3rd', '4th'][i], 54, y, { align: 'left', color: S.INK, edge: null, size: 4.6 }); k.say(`+${G.points(i + 1, s.cars)} each`, 128, y, { align: 'right', color: '#b5302a', edge: null, size: 5 }); }
  } };
  return {
    goal: `${s.laps} laps, two to a car. **The driver can hardly see. The navigator has the map.** Talk each other home, swap seats every lap, and beat the other cars.`,
    controls: [['Driver', '[A] [D] steer, [W] gas, [S] brake, hold [Space] in a bend to drift'], ['Navigator', '[1] horn, [2] wipers, [3] nitro, [4] anchor'], ['Shout', '[A] left, [D] right, [W] floor it, [S] slow, [Q] shortcut, [E] look out'], ['Controller', 'Driver: stick, RT gas, LT brake, X or RB drift. Navigator: A X B Y gadgets, stick shouts, LB shortcut, RB look out'], ['Touch', 'Driver: drag on the left to steer, buttons drift and brake, and the car goes by itself. Navigator: tap']],
    chapters: [
      { title: 'Two heads', steps: [
        { title: 'One car, two screens', text: 'You share a car, not a view. The driver looks out through the fog. The navigator looks down at the map. Neither can win alone, so get on a call and **talk**.', picture: together },
        { title: 'Seats swap every lap', text: `Cross the line and you change places. The car steers itself for ${G.SWAP} seconds while you do. The card on the dash counts down to it.`, picture: swap },
        { title: 'Robot partners', text: 'An odd player out gets a robot. A robot navigator **says out loud** what’s coming: bends, hazards and shortcuts. Keep sound effects on to hear it. A robot driver follows the road but can’t see hazards coming, and **does what you shout**.', picture: robot },
      ] },
      { title: 'Driving', steps: [
        { title: 'Keep it between the hedges', text: 'Steer with [A] and [D]. Grass is slow and hedges are slower. Glance up at the mirror to see who is behind.', picture: steer },
        { title: 'Drift for a turbo', text: 'Hold [Space] as you turn in. Let go after a moment for a turbo, or hold on for a bigger one. Every drift also fills the **nitro** for your navigator.', picture: drifting },
        { title: 'Follow the tail lights', text: 'Tuck in behind another car and its slipstream pulls you along and fills the nitro. But its wheels throw muck on your glass.', picture: draft },
        { title: 'Anything else out there', text: 'Oil spins you, cows and cones stop you, and mud slows you and covers the glass. Only your navigator sees them coming.', picture: hazard('cow', 'Cow.') },
      ] },
      { title: 'Navigating', steps: [
        { title: 'Read ahead', text: 'The map has every bend, hazard and rival on it, and turns with the car so left is always left. The shaded ring is **all your driver can see**.', picture: reading },
        { title: 'Shortcuts', text: 'Green lanes cut corners. They are narrow, and hard to spot from the driver’s seat, so call them early.', picture: lane(false) },
        { title: 'Unless they are blocked', text: 'Some have hay across them, and which ones keeps changing. A red lane is a dead end.', picture: lane(true) },
        { title: 'Shout on screen', text: 'No microphone, or no time? Press [A], [D], [W], [S], [Q] or [E] and it is shouted inside the car.', picture: shout },
      ] },
      { title: 'Gadgets', steps: [
        { title: 'Horn', text: `Shoves aside cars just ahead and clears cows off the road. Ready again after ${G.COOLDOWN.horn} seconds.`, picture: horn },
        { title: 'Wipers', text: `The glass mists up${s.rain ? ', faster in the rain,' : ''} and the driver sees less and less. Wipe it and for ${G.WIPE} seconds they see further than ever.`, picture: wipers },
        { title: 'Nitro', text: 'Takes a whole bottle, filled by drifts and slipstreams. Save it for a straight only you can see.', picture: nitro },
        { title: 'Anchor', text: 'Out it goes: the car slows hard, turns much tighter, and jumps forward at the end if it is still turning. Anyone close behind gets a fright.', picture: anchor },
      ] },
      ...(s.races > 1 ? [{ title: 'Scoring', steps: [{ title: 'Points are your own', text: s.pairs ? 'Both people in a car score for where it came. Most points after the last race wins.' : 'Both people in a car score for where it came. Partners are shuffled each race, so be kind to everyone.', picture: table }] }] : []),
    ],
    tips: [`Once the first car is home, the rest have ${G.RUSH} seconds.`, 'Hazards move whenever nobody is near, so last lap’s map is never enough.', 'Say how far as well as which way: “hard right after the barn”.', 'Horn first, then overtake.', `Stuck? Reverse, or wait ${G.RESCUE} seconds to be towed back.`, 'In the slipstream you see where the road goes by watching the car in front.', ...(s.catchUp ? ['Tailwind for stragglers is on: the further behind, the faster you go.'] : []), ...(s.mirror < 0 ? ['Some races are mirrored. The map knows. Your memory doesn’t.'] : [])],
  };
}
