import { landing } from './bot.ts';
import * as C from './course.ts';
import * as G from './rules.ts';
import * as P from './physics.ts';
import * as S from './scene.ts';
import { COLORS, type Settings } from '../../shared/protocol.ts';
import { film, type Kit, type Picture, type Tutorial } from '../../shared/client/tutorial.ts';

const VIEW: Picture['view'] = [0, 0, 1000], W = 1000, H = 562.5;
const road = (more: Partial<C.CourseDef> = {}) => C.build(C.defineCourse({ name: '', tip: '', theme: 'autumn', length: 400, ground: [[0, 0], [400, 0]], routes: [], ramps: [], features: [], ...more }));
type Plan = (t: number, q: P.Car) => Partial<P.Control>;
type Frame = { cars: P.Car[]; coffins: P.Coffin[]; words: { s: string; x: number; lane: number; t: number }[] };
const WORDS: Partial<Record<P.Bump, string>> = { drop: 'Lost it!', load: 'Got it!', clean: 'Clean!', ram: 'Wham!', shove: 'Shove!', crash: 'Crunch!', log: 'Bump!', grave: 'Wrong grave!' };
/** A short drive with the game's own physics. Each hearse has a place, a speed and someone driving. */
const ride = (c: C.Course, seconds: number, starts: [x: number, lane: number, v: number][], plans: Plan[], slide = 1, set?: (w: P.World) => void) => film<Frame>(seconds, () => {
  const w: P.World = { cars: starts.map(([x, lane, v], i) => ({ ...P.newCar(i + 1, c, x, lane), vx: v })), coffins: starts.map((_, i) => P.newCoffin(i + 1)) }, words: Frame['words'] = [];
  set?.(w);
  return t => {
    const now = new Map(w.cars.map((q, i) => [q.id, { ...P.IDLE, ...plans[i]?.(t, q) }]));
    for (const h of P.step(c, w, id => now.get(id)!, 1 / 60, { slide, ram: true, catchUp: false })) { const s = WORDS[h.e]; if (s) words.push({ s, x: h.x, lane: h.lane, t }); }
    return { cars: w.cars.map(q => ({ ...q })), coffins: w.coffins.map(f => ({ ...f })), words: words.filter(v => t - v.t < 1) };
  };
});
function show(k: Kit, c: C.Course, f: Frame, t: number, x: number, z: number, zoom = 1.85) {
  const s = S.stage(k.g, W, H, c, x, z, t, false, zoom);
  k.g.save(); k.g.beginPath(); k.g.rect(0, 0, W, H); k.g.clip();
  S.paint(s, [
    ...f.cars.map((q, i) => ({ lane: q.lane, x: q.x, draw: () => S.hearse(s, q.x, q.z, q.lane, { color: i ? 1 : 2, a: q.a, roll: q.x / 0.43, b: q.coffin ? q.b : null, slip: q.slip, cargo: q.coffin === 1 ? 2 : 1, boost: q.boost, air: q.air > 0, ghost: false, mine: !i, safe: q.safe > 0, load: q.load, bob: 0 }) })),
    ...f.cars.slice(0, 1).flatMap(q => { const l = q.air ? landing(c, q) : null; return l && l.t > 0.12 ? [{ lane: q.to, x: l.x, draw: () => S.landingMark(s, l, q) }] : []; }),
    ...f.coffins.filter(o => !o.by).map(o => ({ lane: o.lane, x: o.x, draw: () => S.loose(s, o.x, o.z, o.lane, o.a, o.id === 1 ? 2 : 1) })),
  ]);
  for (const v of f.words) k.say(v.s, S.sx(s, v.x), S.sy(s, C.height(c, v.x, v.lane) + 3 + (t - v.t), v.lane), { size: 5, color: '#fff3b0', edge: S.INK });
  k.g.restore();
  return s;
}
const film2 = (c: C.Course, seconds: number, starts: [number, number, number][], plans: Plan[], still: number, over?: (k: Kit, t: number, f: Frame) => void, o: { slide?: number; zoom?: number; set?: (w: P.World) => void; follow?: boolean } = {}): Picture => {
  const f = ride(c, seconds, starts, plans, o.slide, o.set);
  return { view: VIEW, loop: seconds, still, draw(k, t) { const now = f(t), q = now.cars[0], x = o.follow === false ? starts[0][0] + 8 : q.x; show(k, c, now, t, x, o.follow === false ? 0 : q.z * 0.8 + 0.5, o.zoom); over?.(k, t, now); } };
};
const meter = (k: Kit, q: P.Car, y = 60) => {
  const x = 320, w = 360, at = (b: number) => x + w * (Math.max(-1, Math.min(1, b)) + 1) / 2;
  k.pill(x - 14, y - 26, w + 28, 52, 14, '#33202ae6', S.CREAM, 4); k.pill(x, y - 12, w, 24, 12, '#8ed04b'); k.box(x + 8, y - 12, at(-0.55) - x - 8, 24, '#f2c230'); k.box(x + 4, y - 12, at(-P.DANGER) - x - 4, 24, '#e2402b');
  if (q.coffin) { k.g.save(); k.g.translate(at(q.b), y + 13); k.g.scale(44, -44); S.coffin(k.g, 2); k.g.restore(); }
};
const keys = (k: Kit, brake: boolean, gas: boolean, left = false, right = false) => { k.key('W', 120, 400, gas); k.key('A', 45, 490, left); k.key('S', 120, 490, brake); k.key('D', 195, 490, right); };
const hilly = road({ ground: [[0, 0], [58, 0], [78, 9], [90, 10.5], [110, 10.5], [130, 2], [400, 2]] });
const gasUp: Plan = () => ({ dx: 1 });

const go = film2(road(), 4, [[40, 1, 0]], [t => ({ dx: t < 2.6 ? 1 : -1 })], 1.5, (k, t, f) => { keys(k, t >= 2.6, t < 2.6); meter(k, f.cars[0]); });
const change = film2(road({ features: [['mud', 64, [2], 12], ['log', 90, [1], 1]] }), 4, [[40, 2, 14]], [t => ({ dx: 1, dy: t > 0.6 && t < 0.75 ? -1 : t > 1.9 && t < 2.05 ? -1 : 0 })], 1, (k, t) => keys(k, false, true, t > 0.6 && t < 0.75 || t > 1.9 && t < 2.05));
const hazards: Picture = { view: VIEW, loop: 4, still: 1, draw(k, t) { const c = road({ ramps: [[40, [0]]], features: [['petals', 56, [1], 5], ['mud', 44, [2], 9], ['log', 60, [2], 1], ['grave', 50, [3], 3]] }); show(k, c, { cars: [], coffins: [], words: [] }, t, 48, 0.4, 1.5); k.tag('Ramp', 420, 170); k.tag('Petals', 790, 290); k.tag('Mud', 190, 400); k.tag('Log', 830, 410); k.tag('Open grave', 660, 525); } };
const routes = film2(road({ ground: [[0, 0], [44, 5], [140, 5], [400, 5]], routes: [{ name: '', look: 'cut', lanes: [2, 3], line: [[50, 5], [66, -1], [90, 0], [110, 5]] }], features: [['petals', 78, [3], 5]] }), 5, [[40, 3, 14], [42, 1, 14]], [gasUp, gasUp], 1.8, undefined, { zoom: 1.4 });

const slips = film2(hilly, 4.4, [[48, 1, 17]], [gasUp], 2, (k, t, f) => { meter(k, f.cars[0]); keys(k, false, true); }, { slide: 1.5 });
const eased = film2(hilly, 4.4, [[48, 1, 17]], [(_, q) => ({ dx: q.b < -0.5 ? 0 : 1 })], 2, (k, t, f) => { const q = f.cars[0]; meter(k, q); keys(k, false, q.b >= -0.5); });
const fetch = film2(road(), 6, [[36, 1, 0]], [(t, q) => ({ dx: q.coffin ? t > 1 ? 1 : 0 : q.x > 50.5 ? (q.vx > 0.5 ? -1 : 0) : 1 })], 3.2, undefined, { set: w => { w.cars[0].coffin = 0; Object.assign(w.coffins[0], { by: 0, x: 54, lane: 1 }); } });
const steal = film2(road(), 5, [[36, 1, 0], [70, 0, 12]], [(t, q) => ({ dx: q.coffin ? 1 : q.x > 48 ? (q.vx > 0.5 ? -1 : 0) : 1 }), gasUp], 3, (k, t) => { if (t > 3) k.tag('The wrong body still pays, just less', 500, 500); }, { set: w => { w.cars[0].coffin = 0; w.cars[1].coffin = 0; Object.assign(w.coffins[1], { by: 0, x: 52, lane: 1, t: 9 }); w.coffins[0].by = 2; w.cars[1].coffin = 1; } });
const slide = film2(road({ ground: [[0, 12], [50, 12], [90, 0], [400, 0]] }), 5, [[46, 1, 0]], [t => ({ dx: t > 2.4 ? 1 : 0 })], 1.2, undefined, { zoom: 1.5, set: w => { w.cars[0].coffin = 0; Object.assign(w.coffins[0], { by: 0, x: 53, lane: 1, v: 4, z: 12 }); } });

const jump = road({ ramps: [[52, [1], 2.2]] });
const lean = film2(jump, 3.6, [[38, 1, 18]], [(_, q) => ({ dx: !q.air ? 1 : q.vz < 1 && q.a < -0.02 ? -1 : 0 })], 1.9, (k, t, f) => { const q = f.cars[0]; keys(k, q.air > 0 && q.vz < 1 && q.a < -0.02, !q.air); });
const nose = film2(jump, 3.6, [[38, 1, 18]], [gasUp], 1.9, (k, t) => { keys(k, false, true); if (t > 2) k.mark(false, 850, 100, 8); });
const burn = film2(road(), 3.4, [[40, 1, 20], [42, 2, 20]], [t => ({ dx: 1, f: t > 0.8 && t < 1 }), gasUp], 1.4, (k, t, f) => { k.key('Space', 120, 490, t > 0.8 && t < 1); meter(k, f.cars[0]); });
const draft = film2(road(), 4, [[34, 1, 16], [44, 1, 17]], [(t, q) => ({ dx: 1, dy: t > 2.4 && t < 2.6 ? 1 : 0 }), () => ({ dx: 1 })], 1.6, (k, _, f) => { if (f.cars[0].draft > 0.4) k.tag('Tucked in: faster', 500, 490); });
const ram = film2(road(), 3.6, [[36, 1, 21], [50, 1, 12]], [t => ({ dx: 1, f: t < 0.2 }), t => ({ dx: t < 1.4 ? 0 : 1 })], 1.3, undefined, { slide: 1.4, set: w => { w.cars[1].b = -0.4; w.cars[1].slip = 0.45; } });
const shove = film2(road(), 3.4, [[40, 1, 16], [41, 2, 16]], [t => ({ dx: 1, dy: t > 0.8 && t < 1 ? 1 : 0 }), () => ({ dx: 1 })], 1.2, (k, t) => keys(k, false, true, false, t > 0.8 && t < 1));

export function tutorial(all: Settings): Tutorial {
  const s = all as G.Settings;
  const table: Picture = { view: [0, 0, 160], loop: 4, still: 1, draw(k) {
    k.box(0, 0, 160, 90, '#33202a'); ['Right one', 'Wrong one', 'Nobody'].forEach((t, i) => k.say(t, 74 + i * 32, 13, { size: 3.6, color: ['#8ef06a', '#ffd34d', '#ff9c8a'][i] }));
    [0, 1, 3, 7].forEach((p, i) => { const y = 29 + i * 16; k.pill(8, y - 7, 144, 14, 3, '#fff3dc'); k.disc(18, y, 4.6, S.INK); k.disc(18, y, 3.6, COLORS[i + 1]); k.say(['1st', '2nd', '4th', '8th'][i], 28, y, { align: 'left', color: S.INK, edge: null, size: 4.4 }); (['own', 'wrong', 'none'] as const).forEach((c, j) => k.say(String(G.points(p + 1, c)), 74 + j * 32, y, { color: j ? '#7a3b2a' : '#2f6b2a', edge: null, size: 5.4 })); });
  } };
  return {
    goal: `Drive your hearse from the funeral home to the graveside, ${s.races === 1 ? 'once' : `${s.races} times on different roads`}. **Getting there first pays. Getting there with the right coffin pays a lot more.** Most points wins.`,
    controls: [['Gas', '[W] or up'], ['Brake, then reverse', '[S] or down'], ['Change lane', '[A] and [D], or left and right'], ['Lean in the air', '[S] back, [W] forward'], ['Burn a candle for speed', '[Space]'], ['Honk', '[H]'], ['Controller', 'RT gas, LT brake, left stick changes lane and leans, A candle, Y honk'], ['Touch', 'Gas is automatic. The stick changes lane, eases off (left) and leans in the air. Buttons brake and burn candles']],
    chapters: [
      { title: 'Driving', steps: [
        { title: 'Gas and brake', text: 'Hold [W] to go and [S] to slow down. Keep holding [S] once you’ve stopped to back up.', picture: go },
        { title: 'Change lanes', text: 'There are four lanes. Tap [A] for the one on your left or [D] for the one on your right. You need your wheels on the ground.', picture: change },
        { title: 'What’s on the road', text: '**Petals** throw you forward. **Mud** slows you to a wade. **Logs** jolt you and **open graves** all but stop you, unless you jump them. **Ramps** do the jumping.', picture: hazards },
        { title: 'High road, low road', text: 'Sometimes the lanes part ways. You can drop from the high one to the low one, but there’s no climbing back until they meet.', picture: routes },
      ] },
      { title: 'The coffin', steps: [
        { title: 'It slides', text: 'Accelerating and climbing slide your coffin toward the back doors. Braking and diving slide it toward you. In the red, the doors start to give.', picture: slips },
        { title: 'Ease off', text: 'Let go of the gas on steep climbs, and it rolls back where it belongs.', picture: eased },
        { title: 'If you lose it', text: 'Stop beside it, in its lane, and it’s loaded in half a second and strapped tight for a moment. Nobody else can touch it for the first 3 seconds, and an empty hearse is a little faster.', picture: fetch },
        { title: 'It may go without you', text: 'Dropped coffins slide on down the road, and toboggan down hills. If it’s behind you, back up.', picture: slide },
        { title: 'Any coffin will do', text: 'If yours is out of reach, stop and take somebody else’s. If you find your own later, stop beside it to swap.', picture: steal },
        { title: 'The sexton', text: `A coffin left lying for ${G.SEXTON} seconds is carried up the road, ahead of you if it’s yours. So losing one costs you time, but never the race.`, picture: { view: VIEW, loop: 4, still: 1, draw(k, t) { const c = road(); show(k, c, { cars: [{ ...P.newCar(1, c, 40, 1), coffin: 0, vx: 14 }], coffins: [{ ...P.newCoffin(1), by: 0, x: 54, lane: 1, z: Math.max(0, 5 - t * 4) }], words: [] }, t, 40, 0.4); k.tag('Delivered ahead', 660, 130); } } },
      ] },
      { title: 'Jumps', steps: [
        { title: 'Land level', text: 'In the air, [S] leans back and [W] leans forward. Match the dashed line where you’ll land: it turns green. A **clean landing** is soft on the coffin and earns a candle.', picture: lean },
        { title: 'Or don’t', text: 'Keep holding the gas and you’ll tip onto your nose. Bad landings cost speed and throw the coffin about. Turn right over and land clean for two candles.', picture: nose },
        { title: 'Burn a candle', text: `Press [Space] for a burst of speed. You hold up to ${P.CANDLES}. It also throws the coffin back, so it’s safest going downhill.`, picture: burn },
        { title: 'Tuck in behind', text: 'Drive right behind someone, in their lane, and you go 10% faster. Then pull out and pass.', picture: draft },
      ] },
      ...(s.ram ? [{ title: 'Road rage', steps: [
        { title: 'Ram', text: 'Run into someone from behind and their coffin flies toward the doors. Yours only bumps forward, which is safe.', picture: ram },
        { title: 'Shove', text: 'Change lanes into someone and you push them over into the next one, jolting their coffin. Into a grave, for instance.', picture: shove },
      ] }] : []),
      { title: 'Getting paid', steps: [{ title: 'Who’s in the back?', text: 'You’re paid for your place, plus 6 for the right coffin or 2 for the wrong one. With nobody aboard, you only get half.', picture: table }] },
    ],
    tips: [`Once the first hearse arrives, the rest have ${G.RUSH} seconds. Anyone later gets 1 point.`, 'You start strapped in, with one candle.', 'From the second funeral, whoever has the fewest points starts at the front.', ...(s.catchUp ? ['Tailwind for stragglers is on: the further behind the leader, the faster you go.'] : []), ...(s.fill ? ['Hired drivers fill empty places, and score like anyone else.'] : []), 'A gentle brake slides the coffin forward, away from the doors.', 'You can land on top of people. They don’t care for it.', 'Full hearses can’t take a second coffin, but they can shunt one down the road.'],
  };
}
