import * as G from './rules.ts';
import * as P from './physics.ts';
import * as T from './track.ts';
import { tracks } from './tracks/index.ts';
import { steer } from './bot.ts';
import { Scene, type Crop, type Shown } from './scene.ts';
import { COLORS } from '../../shared/protocol.ts';
import { still as calm } from '../../kit/canvas/motion.ts';
import { clamp, turn } from '../../kit/math.ts';
import { film, type Kit, type Picture, type Tutorial } from '../../shared/client/tutorial.ts';

type Start = { s: number; d?: number; v?: number; charge?: number; coil?: number; color?: number };
type Frame = { cars: Shown[]; dark: boolean; steals: { x: number; y: number; by: P.Car; id: P.Car; t: number; n: number }[]; keys: P.Control };
type Plan = (t: number, c: P.Car, auto: P.Control) => Partial<P.Control>;
type Shot = {
  track: number; at: [x: number, y: number]; wide?: number; seconds: number; still: number; starts: Start[]; plans?: Plan[];
  /** When the lights are off. */ dark?: (t: number) => boolean; beams?: number; over?: (k: Kit, t: number, f: Frame) => void;
};

/** Part of a real room, with cars driven by the game's own rules and lit by its own lights. */
function shot({ track, at, wide = 44, seconds, still, starts, plans = [], dark, beams = 0, over }: Shot): Picture {
  const t = new T.Track(tracks[track]), h = (wide * 9) / 16, x = Math.max(0, Math.min(T.W - wide, at[0] - wide / 2)), top = Math.max(h, Math.min(T.H, at[1] + h / 2));
  const crop: Crop = { x, top, w: wide, h };
  const play = film<Frame>(seconds, () => {
    const cars = starts.map((q, i) => { const c = P.newCar(i + 1, t, q.s, q.d ?? 0); Object.assign(c, { charge: q.charge ?? 0.8, coil: q.coil ?? 0.2, vx: Math.sin(c.a) * (q.v ?? 14), vy: Math.cos(c.a) * (q.v ?? 14), prog: 0 }); return c; });
    const steals: Frame['steals'] = [];
    return time => {
      const keys = cars.map((c, i) => ({ ...steer(t, c, [c], time, 0.5, false, 0), slide: false, push: false, ...plans[i]?.(time, c, steer(t, c, [c], time, 0.5, false, 0)) })), off = !!dark?.(time);
      for (const e of P.step(t, cars, id => keys[id - 1], time, 1 / 60, { drain: 1, bump: true, catchUp: false, dark: off })) if (e.e === 'steal') steals.push({ x: e.x, y: e.y, by: cars[e.by! - 1], id: cars[e.id - 1], t: time, n: e.n! });
      return {
        cars: cars.map((c, i) => ({ id: c.id, x: c.x, y: c.y, z: c.z, a: c.a, steer: c.steer, color: starts[i].color ?? [2, 0, 1, 3][i], charge: c.charge, coil: c.coil, boost: c.boost, drift: !!c.drift, brake: keys[i].gas < 0, pad: c.pad, ghost: false, mine: !i, speed: Math.hypot(c.vx, c.vy) })),
        dark: off, steals: steals.filter(s => time - s.t < 1).map(s => ({ ...s, by: { ...s.by }, id: { ...s.id } })), keys: keys[0],
      };
    };
  });
  let stage: Scene | null = null, shade = 0, last = 0;
  return { view: [x, -top, wide], loop: seconds, still, draw(k, time) {
    const px = k.g.getTransform().a, f = play(time);
    if (!stage || Math.abs(stage.k - px) > 0.5) stage = new Scene(t, px, crop);
    if (time < last) { shade = 0; stage.clearMarks(); }
    for (const c of f.cars) if (c.drift && c.z < 0.2 && time !== last) stage.mark(c.x, c.y, c.a);
    shade = calm() ? +f.dark : shade + (+f.dark - shade) * 0.2; last = time;
    const arcs = f.steals.filter(s => time - s.t < 0.35).map(s => ({ x: s.id.x, y: s.id.y, x2: s.by.x, y2: s.by.y, a: 1 - (time - s.t) / 0.35 }));
    stage.draw(k.g, { now: time, t: time, cars: f.cars, dark: shade, beams: f.dark ? beams : 0, armed: !f.dark && !!dark, sparks: [], arcs, still: calm() }, 0, 0, px);
    for (const s of f.steals) { k.say(`+${Math.round(s.n * 100)}%`, s.by.x, -s.by.y - 4 - (time - s.t) * 2, { size: 4.4, color: '#9dffa5' }); k.say(`-${Math.round(s.n * 100)}%`, s.id.x, -s.id.y - 4 - (time - s.t) * 2, { size: 4.4, color: '#ff8a70' }); }
    over?.(k, time, f);
  } };
}
/** A key and whether it is down, near the bottom left of the picture. */
const keys = (k: Kit, ...list: [string, boolean][]) => { let x = k.x + k.u * 6; for (const [s, on] of list) { const w = k.u * Math.max(8, s.length * 2.4 + 6); k.key(s, x + w / 2 - k.u * 3, k.y + k.h - k.u * 6, on); x += w + k.u * 1.5; } };
const foot = (k: Kit, s: string) => k.tag(s, k.x + k.w / 2, k.y + k.h - k.u * 5);
const spot = (track: number, s: number, d = 0): [number, number] => { const p = new T.Track(tracks[track]).point(s, d); return [p.x, p.y]; };

const drive = shot({ track: 0, at: [100, 20], wide: 52, seconds: 5, still: 1.6, starts: [{ s: 24, v: 4 }], over: (k, _, f) => keys(k, ['W', f.keys.gas > 0], ['A', f.keys.st < -0.2], ['D', f.keys.st > 0.2]) });
const drift = shot({ track: 0, at: [104, 52], wide: 52, seconds: 4.6, still: 1.9, starts: [{ s: 92, v: 17, coil: 0.05 }], plans: [(t, c, a) => ({ st: t > 0.4 && t < 2.5 ? Math.min(-0.2, a.st) : a.st, gas: 1, slide: t > 0.4 && t < 2.5, push: t > 2.8 && c.coil > 0 })], over: (k, t, f) => keys(k, ['A', f.keys.st < -0.15], ['Space', f.keys.slide], ['Shift', f.keys.push]) });
const draft = shot({ track: 2, at: [58, 36], wide: 48, seconds: 3.4, still: 1.6, starts: [{ s: 2, d: 2, v: 17, coil: 0.1 }, { s: 7.5, d: 2, v: 17, color: 1 }], plans: [() => ({ st: 0, gas: 1 }), () => ({ st: 0, gas: 1 })], over: k => foot(k, 'Faster, and half the drain') });
const charge = shot({ track: 0, at: [106, 32], wide: 48, seconds: 4, still: 1.3, starts: [{ s: 72, d: 1, v: 15, charge: 0.12 }, { s: 68, d: -2.6, v: 15, color: 1 }], plans: [(_, c, a) => a, (_, c, a) => ({ ...a })], over: (k, _, f) => foot(k, f.cars[0].pad ? 'Charging, but slower' : 'Head for the green pad') });
const flat = shot({ track: 1, at: spot(1, 138), wide: 44, seconds: 4, still: 2, starts: [{ s: 128, d: -1, v: 14, charge: 0.012 }, { s: 120, d: 2.4, v: 16, color: 1 }], over: (k, _, f) => foot(k, f.cars[0].charge ? 'Nearly out…' : 'Flat: a crawl, but still moving') });
const thief = shot({ track: 2, at: [60, 36], wide: 44, seconds: 3.2, still: 1.25, starts: [{ s: 6, v: 24, charge: 0.25 }, { s: 16, v: 12, charge: 0.8, color: 1 }], plans: [(t) => ({ st: 0, gas: 1, push: t < 2 }), () => ({ st: 0, gas: 1 })] });
const DARKAT = 0.95;
const out = shot({ track: 0, at: [92, 54], wide: 56, seconds: 5.4, still: 2.2, beams: 1, dark: t => t > DARKAT && t < 4.8, starts: [{ s: 116, d: 2.6, v: 16 }, { s: 128, d: -2, v: 15, color: 1 }], plans: [(t, c, a) => (t < 1 ? { gas: 1, st: clamp((4.4 - c.d) * 0.6 + turn(new T.Track(tracks[0]).at(c.s + 5).a - c.a) * 3, -1, 1) } : a)], over: (k, t, f) => foot(k, f.dark ? 'Steals count double' : t < DARKAT ? 'Drive into the switch' : 'Back on') });
const beams = shot({ track: 0, at: [60, 14], wide: 56, seconds: 4, still: 1.2, beams: 1, dark: () => true, starts: [{ s: 1, d: 2.9, v: 0 }, { s: 1, d: -3, v: 0, color: 3 }], plans: [() => P.IDLE, () => P.IDLE], over: k => { k.tag('Hit the switch', 56, -1.8, { size: 3.2 }); k.tag('Didn’t', 49, -19.5, { size: 3.2 }); } });
const rampUp = shot({ track: 0, at: [64, 13], wide: 48, seconds: 2.5, still: 1.35, starts: [{ s: 4, d: 2.9, v: 17 }, { s: 1, d: -1, v: 17, color: 1 }], plans: [() => ({ st: 0, gas: 1 }), () => ({ st: 0, gas: 1 })] });
const bridge = shot({ track: 1, at: [67, 34], wide: 48, seconds: 2.7, still: 1.2, starts: [{ s: 32, v: 13 }, { s: 196, v: 14, color: 1 }, { s: 206, v: 14, d: 1.5, color: 3 }], over: k => foot(k, 'Nobody meets here') });
const below = shot({ track: 0, at: [22, 40], wide: 46, seconds: 3, still: 1.7, starts: [{ s: 232, v: 13 }, { s: 238, d: -2, v: 13, color: 1 }] });
const kinds = (track: number, at: [number, number], tags: [string, number, number][], seconds = 4): Picture => shot({ track, at, wide: 46, seconds, still: 0, starts: [], over: k => { for (const [s, a, d] of tags) { const [x, y] = spot(track, a, d); k.tag(s, x, -y, { size: 3.4 }); } } });
const zips = kinds(2, [56, 37], [['Zip strip', 36.5, -6.8], ['Sticky rug', 48.5, 6.8], ['Ramp', 39, 6.8]]);
const wet = kinds(1, [104, 54], [['Spill: no grip', 88, -6.6], ['Solid', 108, 3.4], ['Light switch', 110, -7.6]]);

export function tutorial(s: G.Settings): Tutorial {
  const tour = s.track === -2;
  const table: Picture = { view: [0, 0, 160], loop: 4, still: 1, draw(k) { k.box(0, 0, 160, 90, '#1d1933'); k.say('Points in each room', 80, 12, { size: 5, color: '#ffd34d' }); G.POINTS.forEach((n, i) => { const x = 26 + (i % 4) * 36, y = 36 + Math.floor(i / 4) * 30; k.pill(x - 15, y - 11, 30, 22, 4, '#33202a'); k.disc(x - 7, y, 4, COLORS[i]); k.say(String(n), x + 6, y, { size: 6 }); }); } };
  return {
    goal: `${s.laps} laps${tour ? ' of each of the four rooms' : ''}, first home ${tour ? 'scores most' : 'wins'}. **Your battery won’t last**, so get charge from the green pads${s.bump ? ' or out of somebody else’s back bumper' : ''}.`,
    controls: [['Drive', '[W] or up'], ['Steer', '[A] [D] or left and right, as if you were in the car'], ['Brake and reverse', '[S] or down'], ['Drift', 'Hold [Space] while steering'], ['Boost', 'Hold [Shift] or [E]'], ['Honk', '[H] or click'], ['Controller', 'Stick steers, RT or A drives, LT or B brakes, RB or X drifts, LB or Y boosts'], ['Touch', 'Slide your left thumb to steer, pull it back to brake. The car drives itself. Right thumb drifts and boosts']],
    chapters: [
      { title: 'Driving', steps: [
        { title: 'You’re the one with the ring', text: 'Everyone is on screen the whole time. The white ring and arrow are yours, and left is always **your car’s** left.', picture: drive },
        { title: 'Drift, then boost', text: 'Hold [Space] in a bend to swing the tail out. Sliding fills the **blue part of your ring**. Hold [Shift] to burn it. Boosting empties your battery much faster.', picture: drift },
        { title: 'Tuck in behind', text: 'Right behind another car you go faster, use half the battery and slowly fill your boost.', picture: draft },
      ] },
      { title: 'Batteries', steps: [
        { title: 'Charging pads', text: 'Drive over the green pads to charge. They drag, and they’re on the slow line, so take only what you need.', picture: charge },
        { title: 'Going flat', text: 'An empty battery isn’t the end. You crawl, and can’t boost, until you reach a pad' + (s.bump ? ' or bump somebody.' : '.'), picture: flat },
        ...(s.bump ? [{ title: 'Bump to steal', text: `Drive into someone and you take some of their charge, up to 16% for a hard hit. They’re then safe for ${P.SAFE} seconds.`, picture: thief }] : []),
      ] },
      ...(s.lights ? [{ title: 'Lights out', steps: [
        { title: 'Hit the switch', text: `Touch the glowing switch by the road and the room goes dark for ${G.DARK} seconds. The **race leader can’t** set it off. It then rests for ${G.REST[s.lights]} seconds before it works again.`, picture: out },
        { title: 'Good for hunters', text: `${s.bump ? 'In the dark, steals take double. ' : ''}Whoever hit the switch gets long headlights, and the rest can follow taillights. The leader has nothing to follow.`, picture: beams },
      ] }] : []),
      { title: 'Round the room', steps: [
        { title: 'Ramps', text: 'Take a ramp to sail over what’s behind it. You can jump over other cars too.', picture: rampUp },
        { title: 'Bridges', text: 'Roads cross at different heights. Cars below a bridge show through it.', picture: bridge },
        { title: 'Under the furniture', text: 'Pads are often tucked under beds and tables. Cars show through there too.', picture: below },
        { title: 'Strips and rugs', text: '**Zip strips** fling you forward for free. **Rugs** slow you down.', picture: zips },
        { title: 'Spills and solids', text: 'You can hardly steer on a **spill**. **Cubes, balls, mugs** and the **robot vacuum** don’t move for anyone.', picture: wet },
      ] },
      ...(tour ? [{ title: 'House tour', steps: [{ title: 'Four rooms, most points wins', text: 'Last place in the standings starts each room at the front.', picture: table }] }] : []),
    ],
    tips: [`Once the first car is home, everyone else has ${G.RUSH} seconds.`, 'Coasting uses hardly any battery.', 'Braking on a pad charges more, and costs more time.', ...(s.catchUp ? ['Help for stragglers is on: the further behind the leader, the faster you go.'] : []), 'Wedged against something? Keep driving and you’re set back on the road after 3 seconds.', ...(s.fill > 1 ? [`Bots fill the grid up to ${s.fill} cars. They need charging too.`] : ['With no bots and nobody else, it’s a time trial. Your best lap in each room is kept.'])],
  };
}
