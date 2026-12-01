import * as G from './rules.ts';
import * as P from './physics.ts';
import * as S from './scene.ts';
import * as T from './track.ts';
import { tracks } from './tracks/index.ts';
import { COLORS, TICK } from '../../shared/protocol.ts';
import { film, ramp, type Kit, type Picture, type Tutorial } from '../../shared/client/tutorial.ts';
import { angle } from '../../kit/math.ts';

const VIEW: Picture['view'] = [0, 0, 1000], W = 1000, H = 562.5;
const road = new T.Track(tracks[0]), docks = new T.Track(tracks[2]), bare = new T.Track({ ...tracks[0], posts: [], magnets: [], oil: [], mud: [], strips: [], ramps: [] });
const WORDS: Partial<Record<P.Bump, string>> = { hook: 'Hooked!', steal: 'Stolen!', snap: 'Snap!', wham: 'WHAM!', loose: 'Loose!', magnet: 'Clang!' };
type Plan = (t: number, b: P.Truck, w: P.World) => Partial<P.Control>;
type Frame = { w: P.World; held: P.Control[]; words: { s: string; x: number; y: number; z: number; t: number }[]; skids: S.Skid[] };
/** Keeps a truck in its lane. */
const lane = (c: T.Track, off = 0, more: Plan = () => ({})): Plan => (t, b, w) => { const g = c.spot(b.s + 9, off), want = angle(Math.atan2(g.y - b.y, g.x - b.x) - b.a); return { dx: Math.max(-1, Math.min(1, -want * 3)), dy: -1, ...more(t, b, w) }; };
/** Runs the game's own physics. Each truck has a spot to start from, and the wreck may start on the back of one. */
const race = (c: T.Track, seconds: number, starts: [s: number, off: number, speed?: number][], plans: Plan[], wreck: [s: number, off: number, by?: number], tweak?: (w: P.World) => void, rules = G.rulesFor(G.defaults())) => film<Frame>(seconds, () => {
  const w: P.World = { t: 0, trucks: starts.map(([s, off, v = 18], i) => { const b = P.newTruck(i + 1); P.putTruck(c, b, s, off); b.vx = Math.cos(b.a) * v; b.vy = Math.sin(b.a) * v; return b; }), wreck: P.newWreck() }, words: Frame['words'] = [], skids: S.Skid[] = [];
  P.put(c, w.wreck, wreck[0], wreck[1]);
  if (wreck[2]) { const b = w.trucks[wreck[2] - 1]; Object.assign(w.wreck, { by: wreck[2], vx: b.vx, vy: b.vy }); }
  tweak?.(w);
  return t => {
    const held = w.trucks.map((b, i) => ({ ...P.IDLE, ...plans[i](t, b, w) })), was = w.trucks.map(b => ({ ...b }));
    for (const h of P.step(c, w, id => held[id - 1], TICK, rules)) { const s = WORDS[h.e]; if (s) words.push({ s, x: h.x, y: h.y, z: w.wreck.z + 3, t }); }
    w.trucks.forEach((b, i) => { if (b.drift && was[i].drift) for (const k of [-1, 1]) { const p = (q: P.Truck) => [q.x - Math.cos(q.a) * 1.4 + k * 0.85 * Math.sin(q.a), q.y - Math.sin(q.a) * 1.4 - k * 0.85 * Math.cos(q.a)], [x, y] = p(was[i]), [x2, y2] = p(b); skids.push({ x, y, z: b.z, x2, y2, z2: b.z, at: t }); } });
    return { w: structuredClone(w), held, words: words.filter(q => t - q.t < 1), skids: skids.slice() };
  };
});
function show(k: Kit, c: T.Track, t: number, f: Frame, at: { x: number; y: number }, zoom: number, aim: boolean) {
  const { g } = k, z = c.height(f.w.trucks[0]?.s ?? f.w.wreck.s), eye = S.look(W, H, at.x, at.y, z, zoom), s: S.Scene = { g, track: c, eye, now: t, t: f.w.t }, o = f.w.wreck, hauler = f.w.trucks.find(b => b.id === o.by);
  const lay = (b: P.Truck | P.Wreck) => { const d = c.way(b.s); return { x: b.x, y: b.y, z: b.z, a: b.a, tilt: c.slope(b.s) * (Math.cos(b.a) * d.tx + Math.sin(b.a) * d.ty) }; };
  g.save(); g.beginPath(); g.rect(0, 0, W, H); g.clip();
  S.paintGround(s); S.paintSkids(s, f.skids, 7);
  if (aim && o.by !== 1) { const can = P.reach(f.w.trucks[0], o); S.paintReach(s, f.w.trucks[0], can === 'yes' ? '#8ef06a' : can === 'grip' ? '#c4ecfb' : '#fff3dc', can === 'yes'); }
  const things = S.standing(s), w = lay(o);
  for (const b of f.w.trucks) { S.shadow(s, b, c.floor(b) + 0.02, 1.15, 2.3); things.push({ depth: eye.depth(b.x, b.y), draw: () => S.truck(s, { ...lay(b), color: b.id - 1, spin: b.stun * 7, turn: f.held[b.id - 1].dx, brake: f.held[b.id - 1].dy > 0, burn: b.burn > 0, ghost: false }) }); }
  S.shadow(s, o, c.floor(o) + 0.02, 1.2, 2.5); things.push({ depth: eye.depth(o.x, o.y), draw: () => S.wreck(s, { ...w, hauled: !!o.by }, c.def.wreck.color) });
  if (hauler) things.push({ depth: Math.min(eye.depth(o.x, o.y), eye.depth(hauler.x, hauler.y)) - 0.1, draw: () => S.tether(s, hauler, w, Math.hypot(o.x - hauler.x, o.y - hauler.y) > P.ROPE + P.HITCH - 1) });
  for (const x of things.sort((a, b) => b.depth - a.depth)) x.draw();
  for (const b of f.w.trucks) { if (b.tug) S.thrown(s, b, w, 1, COLORS[b.id - 1], true); else if (b.hook) S.thrown(s, b, w, 1 - b.hook / P.FLIGHT, COLORS[b.id - 1], false); }
  for (const q of f.words) { const p = eye.at(q.x, q.y, q.z + (t - q.t) * 1.5); k.say(q.s, p.x, p.y, { size: 5, color: '#ffd34d', edge: S.INK }); }
  g.restore();
}
/** Follows the first truck, or stays put if given a spot. */
const shot = (c: T.Track, seconds: number, still: number, f: (t: number) => Frame, o: { zoom?: number; at?: number; aim?: boolean; over?: (k: Kit, t: number, f: Frame) => void } = {}): Picture => ({ view: VIEW, loop: seconds, still, draw(k, t) {
  const now = f(t), b = now.w.trucks[0], at = o.at !== undefined ? c.spot(o.at, 0) : { x: b.x + b.vx * 0.22, y: b.y + b.vy * 0.22 };
  show(k, c, t, now, at, o.zoom ?? 1.75, !!o.aim); o.over?.(k, t, now);
} });
const keys = (k: Kit, h: Partial<P.Control>) => { k.key('W', 120, 400, (h.dy ?? 0) < 0); k.key('A', 45, 490, (h.dx ?? 0) < -0.3); k.key('S', 120, 490, (h.dy ?? 0) > 0); k.key('D', 195, 490, (h.dx ?? 0) > 0.3); };
const meter = (k: Kit, f: number, x: number, y: number, w: number, color = COLORS[0]) => { const h = w * 0.07; k.pill(x, y, w, h, h / 2, '#1d1219', '#fff3dc', w * 0.012); if (f > 0.02) k.pill(x, y, Math.max(h, w * f), h, h / 2, color); for (let i = 1; i < 4; i++) k.box(x + (w * i) / 4 - 2, y, 4, h, '#fff9'); };

const hook = shot(bare, 4, 1.4, race(bare, 4, [[18, -1, 16]], [lane(bare, 0, t => ({ f: t > 1.25 && t < 1.5 }))], [56, 0.5]), { aim: true, over: (k, t) => k.key('Space', 120, 500, t > 1.25 && t < 1.6) });
const drive = shot(bare, 5, 1.6, race(bare, 5, [[85, 0, 16]], [lane(bare)], [10, 0]), { over: (k, _, f) => keys(k, f.held[0]) });
const steal = shot(bare, 4.4, 1.6, race(bare, 4.4, [[18, -2, 21], [32, 0, 19]], [lane(bare, 0.5, (t, b, w) => ({ f: P.reach(b, w.wreck) === 'yes' && t > 0.3 && Math.floor(t * 8) % 2 === 0, dy: w.wreck.by === 1 && t < 2 ? 0 : -1 })), lane(bare, 0)], [26, 0, 2]), { aim: true, over: (k, _, f) => { if (f.w.trucks[0].tug) { k.tag('Keep it in line…', 500, 500, { color: '#ffd34d' }); } } });
const shake = shot(bare, 4, 1.5, race(bare, 4, [[38, 0, 18], [23, -1, 20]], [lane(bare, 0), lane(bare, 0.5, (t, b, w) => ({ f: t > 0.2 && t < 0.5, dy: b.tug || w.t > 1 ? 0 : -1 }))], [32, 0, 1], w => { w.trucks[0].burn = 1.4; w.trucks[0].gas = 0; }), { over: (k, t) => { if (t > 0.5 && t < 1.2) k.tag('They’ve got a line on you!', 500, 70, { color: '#ffb45a' }); } });
const wham = shot(bare, 3, 0.75, race(bare, 3, [[40, 1, 17], [33.5, -3.6, 17]], [lane(bare, 1), lane(bare, -3.6)], [34, 1.6, 1], w => { const { tx, ty } = bare.way(34); w.wreck.vx -= ty * 13; w.wreck.vy += tx * 13; }), { zoom: 2, over: k => k.tag('The wreck swings wide', 500, 505) });
const drift = shot(bare, 5, 1.7, race(bare, 5, [[232, 1, 20]], [(t, b) => { const go = t > 0.6 && t < 2.15, l = lane(bare, go ? 2 : 0)(t, b, undefined as never); return { ...l, dx: go && !b.drift ? Math.sign(l.dx || 1) : l.dx, j: go }; }], [10, 0]), { over: (k, _, f) => { const b = f.w.trucks[0]; k.key('Shift', 105, 500, f.held[0].j); k.say(b.burn ? 'Burning!' : 'Gas', 840, 462, { size: 3.4, color: b.burn ? '#ffb45a' : '#fff' }); k.pill(720, 490, 240, 30, 12, '#33202a', '#fff3dc', 5); const v = b.burn ? b.burn / P.BURN : b.gas; if (v > 0.06) k.pill(726, 496, 228 * Math.min(1, v), 18, 8, b.burn ? '#ff9a3d' : '#ffd34d'); } });
const draft = shot(bare, 4, 1.6, race(bare, 4, [[8, 0.2, 21], [20, 0, 21]], [lane(bare, 0), lane(bare, 0)], [300, 0]), { over: (k, t, f) => { const b = f.w.trucks[0]; if (P.drafting(b, f.w)) k.tag('In the draft: faster', 500, 500); } });
const stuff: Picture = { view: VIEW, loop: 4, still: 1, draw(k, t) { const s = 48, at = road.spot(s, 0), f: Frame = { w: { t, trucks: [], wreck: { ...P.newWreck() } }, held: [], words: [], skids: [] }; P.put(road, f.w.wreck, 400, 0); show(k, road, t, f, at, 1.5, false); k.tag('Ramp', 260, 470); k.tag('Oil', 855, 505); } };
const magnet = shot(docks, 5, 1.6, race(docks, 5, [[docks.magnets[0].s - 24, 0, 13]], [lane(docks, 0, t => ({ dy: t > 1.6 ? 1 : -1 }))], [docks.magnets[0].s - 31, 0, 1], w => { w.t = docks.magnets[0].period * 0.5 - docks.magnets[0].s / (Math.PI * 2) * docks.magnets[0].period - 1.15 + docks.magnets[0].period * 40; }), { at: docks.magnets[0].s - 4, zoom: 1.4, over: k => k.tag('A magnet or a post takes the wreck off you', 500, 510) });

export function tutorial(s: G.Settings): Tutorial {
  const keep = G.rulesFor(s).keep, laps = `${s.laps} ${s.laps === 1 ? 'lap' : 'laps'}`;
  const quarters: Picture = { view: VIEW, loop: 6, still: 4.2, draw(k, t) {
    const up = ramp(t, 0.3, 3) * 0.68, lost = t > 3.6, f = lost ? (keep === 'all' ? 0.68 : keep === 'none' ? 0 : 0.5) : up;
    k.box(0, 0, W, H, '#5a3550'); k.say(lost ? 'Robbed!' : 'Hauling', 500, 120, { size: 7, color: lost ? '#ff8a70' : '#fff' }); meter(k, f, 150, 230, 700);
    k.say(`${Math.round(f * 100)}% of a lap`, 500, 350, { size: 5 }); if (lost) k.tag(keep === 'all' ? 'You keep all of it' : keep === 'none' ? 'You start again' : 'Full quarters are yours to keep', 500, 450, { size: 4.4, color: '#ffd34d' });
  } };
  const lockShot: Picture = { view: VIEW, loop: 5, still: 1, draw(k, t) { k.box(0, 0, W, H, '#5a3550'); const n = Math.max(0, s.grip - Math.floor(t)); k.disc(330, 260, 120, S.INK); k.disc(330, 260, 112, COLORS[0]); k.say('Thief', 330, 225, { size: 4.4 }); k.say(n ? `safe ${n}` : 'fair game', 330, 290, { size: 5, color: '#c4ecfb' }); k.disc(690, 260, 120, S.INK); k.disc(690, 260, 112, COLORS[1]); const r = Math.max(0, P.ROBBED - Math.floor(t)); k.say('Victim', 690, 225, { size: 4.4 }); k.say(r ? `hook in ${r}` : 'ready', 690, 290, { size: 5, color: '#ffd34d' }); k.tag('Everyone else can line up for the next go', 500, 470); } };
  return {
    goal: `There is one wreck, and everyone wants it. **A lap only counts if you finish it while towing the wreck.** The first player to haul ${laps} wins. If time runs out, the player who has hauled the most wins.`,
    controls: [['Drive', '[W] is gas. [S] is brake and reverse. [A] and [D] steer. The arrow keys work too.'], ['Fire the hook', 'Press [Space] when the wreck is just ahead of you. While you are towing, [Space] honks.'], ['Drift', 'Hold [Shift] (or [K] or [X]) in a corner. Let go to burn the gas.'], ['Change steering', 'Press [T] to switch between turning the truck and pointing where to go.'], ['Controller', 'The left stick steers. [RT] is gas and [LT] is brake. [X] or [LB] fires the hook. [RB] or [Y] drifts.'], ['Touch', 'Your left thumb steers. The gas is always on. Pull down to brake. Tap Hook to fire the hook. Hold Drift to drift.']],
    chapters: [
      { title: 'Getting the wreck', steps: [
        { title: 'Steering is the truck’s', text: 'The view never turns. [A] and [D] turn the truck to **its** left and right, no matter which way it faces. If you don’t like that, press [T]. Then the keys point where you want to go.', picture: drive },
        { title: 'Hook it', text: `Get the wreck inside the fan shape in front of your truck. When the fan turns green, press [Space]. If nobody has the wreck, it is yours right away.`, picture: hook },
        { title: 'Take it off someone', text: `If someone is towing the wreck, fire your hook at it. Your line has to hold for ${P.TUG} seconds. Stay close and keep the wreck in front of you until the ring fills. Anyone can do this, so you always have a chance.`, picture: steal },
      ] },
      { title: 'Keeping it', steps: [
        { title: 'Haul a lap', text: `A lap starts wherever you hook the wreck. The bar shows how much of the lap you have hauled. ${keep === 'quarters' ? 'If you lose the wreck, you keep every **full quarter** of the lap for next time.' : keep === 'all' ? 'If you lose the wreck, you keep all of it for next time.' : 'If you lose the wreck, you lose what you hauled on that lap.'}`, picture: quarters },
        { title: 'Break their line', text: 'Is someone’s line on your wreck? Burn gas to get too far away from them. Or swing the wreck out of their aim before the ring fills.', picture: shake },
        { title: 'Use it as a wrecking ball', text: 'The wreck swings wide in corners and slides on oil. Any truck it hits goes spinning.', picture: wham },
        { title: 'Nobody gets it straight back', text: `After you steal the wreck, nobody can steal it from you for ${s.grip} seconds. That time is longer with more than 3 trucks. The player who lost it can’t fire their hook for ${P.ROBBED} seconds. Towing slows you down, so the trucks chasing you always catch up.`, picture: lockShot },
      ] },
      { title: 'Driving', steps: [
        { title: 'Drift for gas', text: 'Hold [Shift] while you turn at speed, and your truck slides. A longer drift builds up more gas. When you let go, all the gas burns and you speed up. If you are towing the wreck, a drift also swings it.', picture: drift },
        { title: 'Drafting', text: 'Drive close behind another truck, or behind the wreck, and you go a little faster.', picture: draft },
        { title: 'On the road', text: '**Orange strips** give you a burst of speed. **Ramps** carry you over things in your way. **Oil** and **ice** are slippery. **Mud** is slow. The ground past the kerb is rough and slow too.', picture: stuff },
        { title: 'Magnets and posts', text: 'A swinging magnet pulls the wreck off the truck that is towing it. The wreck also comes off if it slams into a concrete post.', picture: magnet },
      ] },
    ],
    tips: ['When the wreck is off the screen, the big arrow points to it. Small arrows point to trucks that are nearby.', 'If you end up ahead of the wreck, slow down and let it come past you.', 'If nobody reaches the wreck, it is lifted by air to a fair spot further along the road.', 'When time runs out, the player with the wreck may finish their lap. This only works if they hold on to the wreck.', ...(s.catchUp ? ['Help for stragglers is on. The further you are behind the wreck, the faster you drive. Players in the lead tow a little slower.'] : []), `Robots ${s.bots ? 'fill the empty seats. A robot gives up its seat when a person joins' : 'are off. If you are alone, you race against the clock'}.`],
  };
}
