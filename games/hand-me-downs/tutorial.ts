import * as G from './rules.ts';
import * as P from './physics.ts';
import * as T from './track.ts';
import { condColor } from './hud.ts';
import { drive } from './bot.ts';
import { drawRide, portrait } from './models.ts';
import { RIDES } from './rides.ts';
import { INK, grow, makeEye, paintSky, paintWorld, type Item, type Land } from './scene.ts';
import { label } from '../../kit/canvas/text.ts';
import { turn } from '../../kit/math.ts';
import { COLORS } from '../../shared/protocol.ts';
import { film, ramp, type Kit, type Picture, type Tutorial } from '../../shared/client/tutorial.ts';

const VIEW: Picture['view'] = [0, 0, 1000], W = 1000, H = 562.5;
const road = (features: T.Feature[] = [], bendy = false): T.TrackDef => ({ name: '', tip: '', theme: 'suburb', half: 6, verge: 4, features, hills: [[0, 420, 70, 8], [160, 160, 80, 14]],
  path: bendy ? [[0, 0], [0, 60], [20, 110], [70, 130], [110, 100], [110, 40], [100, -30], [50, -60], [10, -40]] : [[0, 0], [0, 100], [0, 200], [0, 300], [40, 350], [110, 350], [150, 300], [150, 200], [150, 100], [150, 0], [110, -50], [40, -50]] });
const id = (name: string) => RIDES.findIndex(r => r.name.endsWith(name));
const SEDAN = id('Sedan'), TUB = id('Bathtub'), CART = id('Shopping Cart'), TRUCK = id('Truck'), HEARSE = id('Hearse'), SOFA = id('Sofa');
type Frame = { cars: P.Car[]; k: P.Control; hits: (P.Hit & { t: number })[] };
type Start = { ride: number; s: number; x: number; v?: number; cond?: number };
type Plan = (t: number, c: P.Car, track: T.Track, cars: P.Car[]) => Partial<P.Control>;
const GO: P.Control = { x: 0, y: 1, d: false };
/** Runs the real physics down a road with someone steering, seen from behind the first. */
function chase(def: T.TrackDef, loop: number, starts: Start[], plans: Plan[], still: number, over?: (k: Kit, t: number, f: Frame) => void): Picture {
  let land: Land | null = null;
  const get = () => (land ??= grow(new T.Track(def)));
  const at = film<Frame>(loop, () => {
    const t = get().t, hits: Frame['hits'] = [];
    const cars = starts.map((s, i) => { const c = P.newCar(t, i + 1, s.ride, s.cond ?? 100, s.s, s.x), v = s.v ?? 24; c.vx = Math.sin(c.h) * v; c.vy = Math.cos(c.h) * v; return c; });
    return now => {
      const ks = cars.map((c, i): P.Control => ({ ...GO, ...plans[i]?.(now, c, t, cars) }));
      for (const h of P.step(t, cars, n => ks[n - 1], now, 1 / 60)) hits.push({ ...h, t: now });
      return { cars: cars.map(c => ({ ...c })), k: ks[0], hits: hits.filter(h => now - h.t < 1) };
    };
  });
  let yaw = 0, last = -1;
  return { view: VIEW, loop, still, draw(k, now) {
    const f = at(now), l = get(), c = f.cars[0], z = l.t.height(c.x, c.y), want = Math.atan2(c.vx, c.vy) * 0.5 + c.h * 0.5;
    const to = Math.abs(turn(Math.atan2(c.vx, c.vy) - c.h)) > 1.5 ? c.h : c.h + turn(want - c.h);
    yaw = now < last || last < 0 ? to : yaw + turn(to - yaw) * Math.min(1, (now - last) * 8); last = now;
    const g = k.g;
    g.save(); g.beginPath(); g.rect(0, 0, W, H); g.clip();
    const e = makeEye(g, W, H, c.x - Math.sin(yaw) * 9, c.y - Math.cos(yaw) * 9, z + 4.3, yaw, H * 1.15, H * 0.36), shot = { e, land: l, now, time: now, still: false };
    paintSky(shot);
    const items: Item[] = f.cars.map((q, i) => ({ x: q.x, y: q.y, h: q.h, w: RIDES[q.ride].w / 2, l: RIDES[q.ride].l / 2, draw: () => {
      if ((q.x - e.x) * e.sin + (q.y - e.y) * e.cos < 3) return;
      drawRide(e, l.t, { ride: q.ride, cond: q.cond, color: i, x: q.x, y: q.y, z: l.t.height(q.x, q.y) + q.z, h: q.h, pitch: q.z > 0.1 ? q.vz * 0.03 : 0, roll: 0, steer: q.steer, now, drift: q.drift, stun: q.stun, driver: true });
      const p = e.at(q.x - Math.sin(q.h) * 2, q.y - Math.cos(q.h) * 2, l.t.height(q.x, q.y) + 0.3);
      if (q.drift) for (let n = 0; n < 8; n++) { g.fillStyle = ['#cfc6cf', '#7fd0ff', '#ffd34d', '#ff6ad0'][P.tier(q.charge)]; g.beginPath(); g.arc(p.x + Math.sin(n * 9 + now * 31) * p.k, p.y - Math.abs(Math.cos(n * 5 + now * 23)) * p.k * 0.6, p.k * 0.09, 0, 7); g.fill(); }
      if (q.boost > 0) for (const s of [-0.5, 0.5]) { g.fillStyle = '#f08a24'; g.beginPath(); g.arc(p.x + s * p.k, p.y, p.k * 0.34, 0, 7); g.fill(); g.fillStyle = '#fff3b0'; g.beginPath(); g.arc(p.x + s * p.k, p.y, p.k * 0.18, 0, 7); g.fill(); }
    } }));
    paintWorld(shot, items);
    over?.(k, now, f);
    g.restore();
  } };
}
const keys = (k: Kit, c: P.Control) => { k.key('W', 120, 400, c.y > 0); k.key('A', 45, 490, c.x < -0.2); k.key('S', 120, 490, c.y < 0); k.key('D', 195, 490, c.x > 0.2); };
const toward = (x: number): Plan => (_, c, t) => { const at = t.locate(c.x, c.y, c.s), p = t.point(c.s + 14, x); return { x: Math.max(-1, Math.min(1, turn(Math.atan2(p.x - c.x, p.y - c.y) - c.h) * 3 - (at.x - x) * 0.01)) }; };
const bonk = (k: Kit, f: Frame, ...what: P.Bump[]) => { if (f.hits.some(h => what.includes(h.e))) label(k.g, 'CRUNCH!', 500, 150, 70, { color: '#ffb0a0' }); };
const bar = (k: Kit, x: number, y: number, w: number, cond: number) => { k.pill(x, y, w, 26, 13, '#150d12'); k.pill(x, y, Math.max(22, w * cond / 100), 26, 13, condColor(cond)); };

const steer = chase(road([], true), 6, [{ ride: SEDAN, s: 10, x: 0, v: 12 }], [(t, c, tr, cs) => ({ ...drive(tr, c, cs, t, 0.5), d: false })], 2.5, (k, _, f) => keys(k, f.k));
const drift = chase(road([], true), 5.5, [{ ride: SEDAN, s: 40, x: -3 }], [(t, c, tr, cs) => drive(tr, c, cs, t, 1)], 1.6, (k, _, f) => { k.key('Space', 130, 490, f.k.d); if (f.hits.some(h => h.e === 'boost')) label(k.g, 'BOOST!', 500, 120, 72, { color: '#ffd34d' }); else if (f.cars[0].drift) k.tag('Hold it…', 500, 515); });
const draft = chase(road(), 5, [{ ride: SEDAN, s: 10, x: 0.3 }, { ride: TRUCK, s: 22, x: 0 }], [toward(0.3), toward(0)], 2, (k, _, f) => { if (f.cars[0].draft > 0.4) for (let i = 0; i < 6; i++) { const a = i * 1.05 + f.cars[0].y; k.line(500 + Math.cos(a) * 200, 330 + Math.sin(a) * 120, 500 + Math.cos(a) * 300, 330 + Math.sin(a) * 190, '#fff9', 6); } k.tag(f.cars[0].draft > 0.4 ? 'Drafting' : 'Tuck in behind', 500, 515); });
const pads = chase(road([{ k: 'pad', at: 0.1, x: 2 }]), 3.6, [{ ride: TUB, s: 30, x: 0, v: 20 }], [toward(2)], 2.6, (k, _, f) => { if (f.cars[0].boost > 0) label(k.g, 'BOOST!', 500, 120, 72, { color: '#ffd34d' }); });
const jump = chase(road([{ k: 'ramp', at: 0.1, x: 0, w: 4.6 }, { k: 'block', at: 0.121, x: 0, r: 0.9 }]), 3.8, [{ ride: CART, s: 30, x: 0, v: 22 }], [toward(0)], 2.5);
const slick = chase(road([{ k: 'slick', at: 0.11, x: 0, r: 3.4 }, { k: 'block', at: 0.14, x: 4, r: 0.9 }]), 4, [{ ride: SEDAN, s: 30, x: 0 }], [t => ({ x: t > 1.9 && t < 2.5 ? 0.9 : t > 2.6 && t < 3 ? -0.7 : 0 })], 2.6, (k, _, f) => { bonk(k, f, 'block'); if (f.cars[0].slick > 0) k.tag('No grip!', 500, 515); });
const lawn = chase(road([{ k: 'mover', at: 0.12, reach: 5, period: 3.6, r: 0.9 }]), 4.2, [{ ride: HEARSE, s: 30, x: 0, v: 22 }], [toward(0)], 2.5, (k, _, f) => bonk(k, f, 'mover'));
const mend = chase(road([{ k: 'mend', at: 0.08, x: 3.8, len: 40 }]), 4.6, [{ ride: SEDAN, s: 30, x: 0, v: 20, cond: 25 }], [toward(3.8)], 3, (k, _, f) => { bar(k, 350, 30, 300, f.cars[0].cond); });
const ram = chase(road(), 3.4, [{ ride: SEDAN, s: 20, x: 0.8, v: 28 }, { ride: SOFA, s: 34, x: 0, v: 12 }], [() => ({ x: 0 }), () => ({ y: 0 })], 1.1, (k, _, f) => { bonk(k, f, 'bump'); bar(k, 350, 30, 300, f.cars[0].cond); });

const panel = (k: Kit) => k.box(0, 0, W, H, '#4a3350');
const card = (k: Kit, x: number, y: number, w: number, h: number, ride: number, cond: number, by: number, hot: boolean, t: number) => {
  k.pill(x, y, w, h, 18, by >= 0 ? '#cdbda6' : '#fff3dc', hot ? COLORS[by >= 0 ? by : 0] : INK, hot ? 12 : 5);
  portrait(k.g, x, y + 4, w, h - 56, ride, cond, by >= 0 ? by : 6, hot ? t * 1.4 : Math.PI + 0.62, makeEye, by >= 0, t);
  k.say(RIDES[ride].name.replace('The ', ''), x + w / 2, y + h - 40, { size: 3, color: INK, edge: null }); bar(k, x + 22, y + h - 26, w - 44, cond);
};
const RIDE4 = [SEDAN, HEARSE, TUB, CART];
const garage: Picture = { view: VIEW, loop: 8, still: 5, draw(k, t) {
  panel(k);
  const who = [3, 2, 1, 0], n = Math.min(4, Math.floor(t / 1.6));
  k.say(n < 4 ? `${['4th', '3rd', '2nd', '1st'][n]} place ${n === 3 ? 'gets what’s left' : 'picks'}` : 'Off they go', 500, 48, { size: 5, color: n < 4 ? '#fff' : '#ffd34d' });
  RIDE4.forEach((r, i) => card(k, 30 + i * 240, 110, 220, 400, r, [80, 95, 60, 100][i], i < n ? who[i] : -1, i < n, t));
} };
const swap: Picture = { view: VIEW, loop: 7, still: 5.4, draw(k, t) {
  panel(k);
  const hurt = ramp(t, 0.8, 2.6), cond = 100 - hurt * 70, next = t > 3.6;
  k.say(next ? 'Next lap, somebody else has it' : 'This lap, it’s yours', 500, 48, { size: 5, color: '#fff' });
  portrait(k.g, 200, 90, 600, 340, SEDAN, cond, next ? 1 : 0, Math.PI + 0.7 + (next || t > 2.6 ? 0 : Math.sin(t * 30) * 0.04), makeEye, true, t);
  bar(k, 300, 470, 400, next ? Math.min(100, cond + 15) : cond); k.say('Condition', 280, 483, { size: 3.6, align: 'right' }); if (hurt > 0.1 && hurt < 1) label(k.g, 'CRUNCH!', 500, 150, 64, { color: '#ffb0a0' });
} };
const last: Picture = { view: VIEW, loop: 6, still: 4, draw(k, t) {
  panel(k);
  k.say('Win in a wreck', 500, 48, { size: 5, color: '#ffd34d' });
  RIDE4.forEach((r, i) => card(k, 30 + i * 240, 110, 220, 400, r, i === 0 ? 22 : [0, 90, 80, 95][i], t > 1 + i * 0.6 && i ? i : t > 3.4 && !i ? 0 : -1, !i && t > 3.4, t));
  if (t > 3.6) k.tag('Nobody wanted it. It’s yours again', 500, 300, { size: 5, color: '#ffd34d' });
} };

export function tutorial(s: G.Settings): Tutorial {
  const table: Picture = { view: [0, 0, 160], loop: 4, still: 1, draw(k) {
    k.box(0, 0, 160, 90, '#4a3350'); k.say('Five drivers come in', 80, 9, { size: 5 });
    ['1st', '2nd', '3rd', '4th', '5th'].forEach((p, i) => { const y = 23 + i * 14; k.pill(12, y - 6, 136, 12, 3, '#fff3dc'); k.disc(21, y, 4.2, INK); k.disc(21, y, 3.2, COLORS[i]); k.say(p, 30, y, { align: 'left', color: INK, edge: null, size: 4.4 }); k.say(`picks ${['last', '4th', '3rd', '2nd', 'first'][i]}`, 80, y, { color: '#6b5a66', edge: null, size: 3.8 }); k.say(`+${G.points(i + 1, 5)}`, 141, y, { align: 'right', color: '#2f7a3f', edge: null, size: 5 }); });
  } };
  return {
    goal: `The race is ${s.laps} laps long. **Everyone swaps rides after each lap.** The driver in last place picks first. The winner gets the ride that nobody wanted. You score points for finishing well. The driver with the most points at the end wins.`,
    controls: [['Gas and brake', '[W] and [S], or the up and down arrows.'], ['Steer', '[A] [D], or the left and right arrows.'], ['Drift', 'Hold [Space] while you turn. Let go to get a boost.'], ['Honk', '[H].'], ['In the garage', 'Use the arrows and [Space], or click a ride.'], ['Controller', 'RT is the gas. LT is the brake. The stick steers. RB or X drifts. Y honks. A picks a ride.'], ['Touch', 'Drag on the left to steer. The gas is always on. Hold Drift in corners.']],
    chapters: [
      { title: 'A lap', steps: [
        { title: 'Drive', text: 'Hold [W] to go. Steer with [A] and [D]. Stay on the road. Most rides are much slower on grass.', picture: steer },
        { title: 'Drift for a boost', text: 'Turn and hold [Space] to drift. The sparks turn blue, then gold, then pink. Let go to get a boost. A longer drift gives you a longer boost.', picture: drift },
        { title: 'Draft', text: 'Drive close behind another driver and you go up to 9% faster. A bigger ride blocks more wind for you. The ice cream truck helps the most.', picture: draft },
      ] },
      { title: 'On the road', steps: [
        { title: 'Boost pads', text: 'Drive over the arrows to get a push.', picture: pads },
        { title: 'Ramps', text: 'A ramp throws you over the thing that is behind it.', picture: jump },
        { title: 'Puddles, oil, ice and spilt slush', text: 'Your ride slides until you are off them. They do not bother the bathtub.', picture: slick },
        { title: 'Things that move', text: 'Lawnmowers, forklifts, snowballs and bumper cars slide from side to side. Wait for a gap, or go around them.', picture: lawn },
        { title: 'The repair lane', text: 'Drive along the green lane to mend your ride as you go. The green lane is not the fastest way around, so it costs you a little time.', picture: mend },
      ] },
      { title: 'Hand-me-downs', steps: [
        { title: 'Last picks first', text: `After each lap, drivers pick rides in reverse order. Last place picks first. You have ${s.pick} seconds to pick. If you take too long, the best ride left is picked for you.`, picture: garage },
        { title: 'Damage stays with the ride', text: `Walls and crashes dent your ride. A badly damaged ride is up to 15% slower. ${s.mend ? `Between laps, every ride is mended by ${s.mend}%.` : 'Nothing is mended between laps.'} So you can pass a wrecked ride on to someone else.`, picture: swap },
        { title: 'Ramming', text: 'When two rides crash, both get hurt. The lighter ride gets hurt more. Some rides, like the sofa, hardly get hurt at all.', picture: ram },
        { title: 'But mind who gets it', text: 'A wrecked ride slows you down right now. Later, nobody will pick it. If you win the lap, you get the ride that nobody picked.', picture: last },
      ] },
      { title: 'Scoring', steps: [{ title: 'Points', text: 'You get one point for each driver you beat. You get one more point if you are not last. **Last place scores nothing.** If you come last on purpose to get a good ride, you lose more points than the ride wins back.', picture: table }] },
    ],
    tips: [`After the first driver finishes, everyone else has ${G.RUSH} seconds to finish.`, `If you do not get ${Math.round(G.TRIED * 100)}% of the way around the lap, you pick last and score nothing. So do not just park.`, 'The driver who came last in one lap starts the next lap at the front.', 'The shopping cart pulls to one side and then to the other. The mower is faster on grass than on the road.', 'If you get stuck, you are put back on the road after a few seconds.', 'A new player takes over a robot and keeps its score. They join the next time the garage opens.', ...(s.track === G.TOUR ? ['The track changes every lap.'] : [])],
  };
}
