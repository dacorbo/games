import * as C from './course.ts';
import * as E from './edit.ts';
import * as G from './rules.ts';
import * as P from './physics.ts';
import * as S from './scene.ts';
import { COLORS } from '../../shared/protocol.ts';
import { film, ramp, type Kit, type Picture, type Tutorial } from '../../shared/client/tutorial.ts';

const VIEW: Picture['view'] = [0, 0, 1000], W = 1000, H = 562.5;
type Def = Partial<Pick<C.CourseDef, 'strokes' | 'rocks' | 'bales'>>;
const hill = (more: Def = {}) => C.build(C.defineCourse({ name: '', tip: '', theme: 'meadow', length: 400, edge: [[0, 0, 7], [400, 0, 7]], grade: [[0, 0.45], [400, 0.45]], ...more }));
type Plan = (t: number, b: P.Bird) => Partial<P.Control>;
type Frame = { birds: (P.Bird & { tuck: boolean; dx: number })[]; words: { s: string; x: number; y: number; z: number; t: number }[] };
const WORDS: Partial<Record<P.Bump, string>> = { trip: 'Trip!', bale: 'Bonk!', peck: 'Peck!', squash: 'Squash!' };
/** Runs chickens down a hill with the game's own physics. Each has a spot to start from and someone steering. */
const race = (c: C.Course, seconds: number, starts: [x: number, y: number, z?: number][], plans: Plan[], pass = -1) => film<Frame>(seconds, () => {
  const birds = starts.map(([x, y, z = 0], i) => ({ ...P.newBird(i + 1, x, y), vy: 10, z })), words: Frame['words'] = [];
  return t => {
    const now = new Map(birds.map((b, i) => [b.id, { ...P.IDLE, ...plans[i]?.(t, b) }]));
    for (const h of P.step(c, birds, id => now.get(id)!, t, 1 / 60, { lap: pass, pass: pass >= 0, bump: true, catchUp: false })) { const s = WORDS[h.e]; if (s) words.push({ s, x: h.x, y: h.y, z: 1.6, t }); }
    return { birds: birds.map(b => ({ ...b, tuck: now.get(b.id)!.dy < 0, dx: now.get(b.id)!.dx })), words: words.filter(w => t - w.t < 1) };
  };
});
function show(k: Kit, c: C.Course, eye: S.Eye, flat: boolean, y0: number, y1: number, t: number, f: Frame, mine: (s: C.Stroke) => boolean = () => false) {
  const s: S.Scene = { g: k.g, course: c, eye, y0: Math.max(0, y0), y1, flat, now: t, still: false };
  k.g.save(); k.g.beginPath(); k.g.rect(0, 0, W, H); k.g.clip();
  S.paintGround(s, W, H); S.paintStrokes(s, c.strokes, mine);
  const things = S.standing(s, c.strokes, t, mine);
  f.birds.forEach((b, i) => things.push({ y: flat ? -b.x : b.y, draw: () => S.chicken(s, b.x, b.y, b.z, { color: i, run: b.y * 0.9, lean: flat ? 0 : b.dx * 0.5, z: b.z, flap: b.z > 0 && b.vz > -2.5, stun: b.stun > 0, tuck: b.tuck, ghost: false, mine: !i }) }));
  for (const x of things.sort((a, b) => b.y - a.y)) x.draw();
  for (const w of f.words) { const p = eye(w.x, w.y, w.z + (t - w.t)); if (p) k.say(w.s, p.x, p.y, { size: 5, color: '#fff3b0', edge: S.INK }); }
  k.g.restore();
}
const chase = (c: C.Course, seconds: number, starts: [number, number, number?][], plans: Plan[], still: number, over?: (k: Kit, t: number, f: Frame) => void): Picture => {
  const f = race(c, seconds, starts, plans);
  return { view: VIEW, loop: seconds, still, draw(k, t) { const now = f(t), b = now.birds[0]; show(k, c, S.chaseEye(c, W, H, b.x * 0.7, b.y), false, b.y - 8, b.y + 50, t, now); over?.(k, t, now); } };
};
const above = (c: C.Course, seconds: number, y: number, starts: [number, number, number?][], plans: Plan[], still: number, over?: (k: Kit, t: number, f: Frame) => void, pass = -1, zoom = 40): Picture => {
  const f = race(c, seconds, starts, plans, pass);
  return { view: VIEW, loop: seconds, still, draw(k, t) { const now = f(t), cy = zoom > 40 ? now.birds[0].y + 1.5 : y; show(k, c, S.mapEye(W, H, 0, cy, zoom), true, cy - 20, cy + 20, t, now, s => pass >= 0 && s.by === 1); over?.(k, t, now); } };
};
const keys = (k: Kit, l: boolean, r: boolean, w: boolean, s: boolean) => { k.key('W', 120, 400, w); k.key('A', 45, 490, l); k.key('S', 120, 490, s); k.key('D', 195, 490, r); };

const steer = chase(hill({ rocks: [[0, 40, 1.4], [-3, 56, 1.3]] }), 5, [[0, 20]], [t => ({ dx: t > 0.5 && t < 1 ? 1 : t > 2 && t < 2.5 ? -1 : 0, dy: t > 3.2 ? -1 : 0 })], 1.2, (k, t) => keys(k, t > 2 && t < 2.5, t > 0.5 && t < 1, t > 3.2, false));
const tuck = above(hill(), 3.4, 37, [[-2, 22], [2, 22]], [() => ({ dy: -1 }), () => ({})], 1.6, k => { k.say('Tucked', 130, 130, { size: 4 }); k.say('Not tucked', 160, 520, { size: 4 }); }, -1, 60);
const log = chase(hill({ strokes: [['log', [-6, 42], [6, 42]]] }), 3.6, [[-1.6, 22], [2, 22.5]], [t => ({ f: t > 1.2 && t < 1.9 }), () => ({})], 2, (k, t) => k.key('Space', 130, 490, t > 1.2 && t < 1.9));
const rampUp = chase(hill({ strokes: [['ramp', [-3, 40], [0, 40]], ['hedge', [-6.5, 48], [6.5, 48]]] }), 4, [[-1.5, 20]], [t => ({ f: t > 1.6 })], 2.1);
const stuff = above(hill({ strokes: [['hedge', [-4, 22], [0, 22]], ['log', [-4, 28], [1, 28]], ['mud', [-3, 33], [-1, 36]], ['ice', [-3, 41], [-1, 45]], ['gale', [-2.5, 49], [-2.5, 55]]], rocks: [[4, 25, 1]], bales: [{ x: 3.5, y: 35, swing: 1.5, period: 3, r: 1 }] }), 6, 36.8, [], [], 1, k => {
  ([['Hedge', 22], ['Log', 28], ['Mud', 34.5], ['Ice', 43], ['Gale', 52]] as const).forEach(([s, y]) => k.tag(s, 500 + (y - 36.8) * 28, 320)); k.tag('Rock', 150, 475); k.tag('Bale', 430, 475);
}, -1, 28);
const peck = above(hill(), 3, 36, [[-0.15, 24], [0, 26]], [() => ({ dy: -1 }), () => ({ dy: 0 })], 1.4, undefined, -1, 80);
const squash = above(hill(), 2.4, 33, [[0, 25, 2.2], [0, 26]], [() => ({}), () => ({})], 0.6, undefined, -1, 80);
const slip = above(hill(), 4, 42, [[0, 22], [0, 26]], [() => ({}), () => ({})], 1.6, (k, _, f) => { const [a, b] = f.birds; for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const x = 500 + (b.y - 1.2 - i - a.y - 1.5) * 70, y = 281 + s * 36; k.line(x, y, x - 30, y, '#fff9', 5); } k.tag('Faster behind someone', 500, 490); }, -1, 70);
const rescue = above(hill({ strokes: [['hedge', [-3, 36], [0, 39], [3, 36]]] }), 6, 33, [[0, 25]], [() => ({})], 4.2, (k, t) => k.tag(t < 2 ? 'Stuck…' : 'Wait, or brake and walk around', 500, 500));

const LINE: C.Pt[] = Array.from({ length: 8 }, (_, i) => [-3.5 + i, 36 + Math.sin(i / 2)] as const);
const draw: Picture = { view: VIEW, loop: 6, still: 2.6, draw(k, t) {
  const bare = hill(), eye = S.mapEye(W, H, 0, 33, 40), u = ramp(t, 0.8, 3), done = t > 3.2, c = done ? C.build(bare.def, E.apply([], { brush: 'hedge', pts: LINE }, 1, 2)) : bare, pts = LINE.slice(0, 1 + Math.floor(u * 7));
  show(k, c, eye, true, 17, 49, t, { birds: [], words: [] });
  if (!done && u) S.paintDraft({ g: k.g, course: c, eye, y0: 17, y1: 49, flat: true, now: t, still: false }, 'hedge', pts, false);
  const p = LINE[0][0] + (LINE[7][0] - LINE[0][0]) * u, at = eye(p, 36 + Math.sin(u * 3.5), 0)!; k.mouse(at.x, at.y, t > 0.8 && !done);
  E.BRUSHES.forEach((b, i) => k.tag(G.BRUSH[b][0], 80 + i * 140, 525, { size: 2.9, color: i ? '#fff6e0' : '#f7c531' }));
} };
const refuse: Picture = { view: VIEW, loop: 5, still: 3, draw(k, t) { const c = hill(), eye = S.mapEye(W, H, 0, 33, 40), u = ramp(t, 0.6, 2.4); show(k, c, eye, true, 17, 49, t, { birds: [], words: [] }); const pts = Array.from({ length: 2 + Math.floor(u * 12) }, (_, i): C.Pt => [-7 + i * 1.08, 34]); S.paintDraft({ g: k.g, course: c, eye, y0: 17, y1: 49, flat: true, now: t, still: false }, 'hedge', pts, u === 1); if (u === 1) { k.mark(false, 540, 280, 9); k.tag('That would block the hill', 500, 500); } } };
const rake: Picture = { view: VIEW, loop: 4.5, still: 2.2, draw(k, t) { const bare = hill({ strokes: [['mud', [-3, 30], [3, 34]], ['log', [-3, 38], [3, 38]]] }), u = ramp(t, 0.8, 2.6), pts: C.Pt[] = Array.from({ length: 8 }, (_, i) => [-1 + i * 0.3, 28 + i * 1.8 * Math.max(0.1, u)] as const), c = t > 2.8 ? C.build(bare.def, E.apply(C.baseStrokes(bare.def), { brush: 'rake', pts }, 1, 1)) : bare, eye = S.mapEye(W, H, 0, 34, 40); show(k, c, eye, true, 18, 50, t, { birds: [], words: [] }); if (t < 2.8) S.paintDraft({ g: k.g, course: c, eye, y0: 18, y1: 50, flat: true, now: t, still: false }, 'rake', pts, false); } };
const own = (() => { const b = hill(); return C.build(b.def, E.apply([], { brush: 'hedge', pts: Array.from({ length: 8 }, (_, i) => [-3.8 + i, 38] as const) }, 1, 2)); })();
const pass = above(own, 3, 35, [[-1.5, 23], [1.5, 23]], [() => ({}), () => ({})], 1.6, k => { k.say('Yours: straight through', 30, 110, { size: 3.8, align: 'left' }); k.say('Everyone else: solid', 30, 505, { size: 3.8, align: 'left' }); }, 2);

export function tutorial(s: G.Settings): Tutorial {
  const table = (last: boolean): Picture => ({ view: [0, 0, 160], loop: 4, still: 1, draw(k) {
    k.box(0, 0, 160, 90, '#7a2438'); k.say(last ? 'Last lap: double points' : 'Four chickens finish', 80, 11, { size: 5 });
    ['1st', '2nd', '3rd', '4th'].forEach((p, i) => { const y = 27 + i * 16; k.pill(24, y - 7, 112, 14, 3, '#fff6e0'); k.disc(34, y, 4.6, S.INK); k.disc(34, y, 3.6, COLORS[i]); k.say(p, 44, y, { align: 'left', color: S.INK, edge: null, size: 4.6 }); k.say(`+${G.points(i + 1, 4, last)}`, 128, y, { align: 'right', color: '#9c3848', edge: null, size: 5.4 }); });
  } });
  const loop: Picture = { view: [0, 0, 160], loop: 6, still: 1, draw(k, t) { k.box(0, 0, 160, 90, '#7a2438'); const on = Math.floor(t / 2); ['Race down the hill', 'Points for your place', 'Bottom player redraws the hill'].forEach((x, i) => { k.tag(x, 80, 18 + i * 27, { size: 4.6, color: i === on ? '#f7c531' : '#fff6e0' }); if (i < 2) k.arrow(80, 25 + i * 27, 80, 37 + i * 27); }); k.g.lineWidth = 2; k.g.strokeStyle = '#fff6e0'; k.g.beginPath(); k.g.moveTo(140, 72); k.g.bezierCurveTo(158, 60, 158, 30, 126, 19); k.g.stroke(); k.arrow(127, 19.2, 119, 18.4); } };
  return {
    goal: `You race ${s.laps} laps down the same hill. After each lap, **the player at the bottom of the standings redraws the course**. The player with the most points after the last lap wins.`,
    controls: [['Steer', 'Press [A] and [D], or left and right.'], ['Tuck for speed', 'Hold [W] or up.'], ['Brake', 'Hold [S] or down.'], ['Flap', 'Press [Space]. Keep holding it to glide.'], ['Drawing', 'Drag with the mouse. Press [1] to [7] to change your brush. Scroll or use the arrows to move along the hill.'], ['Controller', 'The left stick steers. [RT] tucks, [LT] brakes and [A] flaps. When you draw, the left stick moves the brush. Hold [A] to draw. [LB] and [RB] change your brush. The right stick looks along the hill. Press [B] to undo. Press [Y] when you are done.'], ['Touch', 'Hold the sides of the screen to steer. Tap the middle to flap. There are also Tuck and Brake buttons. When you draw, drag on the hill. Slide along the strip below to move along the hill.']],
    chapters: [
      { title: 'Running', steps: [
        { title: 'You run by yourself', text: 'Your chicken always runs downhill by itself. It runs faster where the hill is steep. Steer with [A] and [D]. Hold [S] to brake.', picture: steer },
        { title: 'Tuck', text: 'Hold [W] to tuck. You run 13% faster, but you can’t steer nearly as much.', picture: tuck },
        { title: 'Flap and glide', text: 'Tap [Space] to hop over logs. Keep holding [Space] on the way down to glide for a moment. If you run into a log on the ground, you trip.', picture: log },
        { title: 'Ramps clear hedges', text: 'A flap is not high enough to get over a hedge, a rock or a rolling bale. A ramp is high enough. Run onto a ramp fast and it throws you right over.', picture: rampUp },
        { title: 'Run close behind someone', text: 'You go a little faster when you are right behind another chicken. Use this to catch up. Then move to the side and pass.', picture: slip },
        { title: 'Getting stuck', text: `If you run into a dead end, hold [S] to back up the hill a little. Then go around. If you don’t get any further down the hill for ${P.RESCUE} seconds, the game moves you to an open spot just ahead.`, picture: rescue },
      ] },
      { title: 'What’s on the hill', steps: [{ title: 'Know your obstacles', text: '**Hedges** and **rocks** are solid, so you can’t run through them. **Logs** trip you unless you hop over them. **Mud** makes you very slow. **Ice** is fast, but you can hardly steer on it. You can hop over mud and ice. **Gales** are strong winds. They push you the way their arrows point, even when you are in the air. **Bales** roll from side to side and knock you over.', picture: stuff }] },
      ...(s.bump ? [{ title: 'Fighting dirty', steps: [
        { title: 'Peck', text: 'If you run into someone from behind, you peck them. They stumble out of your way, and you get a little faster.', picture: peck },
        { title: 'Squash', text: 'If you land on top of someone, you bounce off them. They are flattened for a moment. Ramps are good for this.', picture: squash },
      ] }] : []),
      { title: 'Redrawing the hill', steps: [
        { title: 'How a match goes', text: 'First you race. Then you score points. Then one player redraws the hill. Then it all starts again. The player who draws is the one at the bottom of the **whole standings**, not the one who lost that lap. The changes stay for the rest of the match.', picture: loop },
        { title: 'Drawing', text: `You get ${s.strokes === 1 ? '1 stroke' : `${s.strokes} strokes`} and ${s.time} seconds. Pick a brush and drag it across the hill. A gale blows the way you draw it. You can undo a stroke. If you draw nothing, the farmer draws something instead.`, picture: draw },
        { title: 'Or clear things away', text: 'The rake removes anything it passes over. So the player in last place can also make the hill easier for themselves.', picture: rake },
        { title: 'There must be a way down', text: 'You can’t block the whole hill. If a hedge leaves no way to reach the finish, the game refuses it. Then you can try again.', picture: refuse },
        ...(s.pass ? [{ title: 'Builder’s pass', text: 'On the next lap, your own new hedges, logs, mud and ice don’t affect you at all. They look faded to you. After that lap, they work on everyone, including you.', picture: pass }] : []),
      ] },
      { title: 'Scoring', steps: [
        { title: 'Points for each place', text: 'You score one point for every chicken you beat. If three or more chickens race, first place gets one bonus point. Last place gets nothing. Anyone who doesn’t finish gets nothing too.', picture: table(false) },
        { title: 'The last lap counts double', text: 'Points on the last lap are worth double. So almost everyone still has a chance to win.', picture: table(true) },
      ] },
    ],
    tips: [`After the first chicken finishes, everyone else has ${G.RUSH} seconds to finish.`, 'If you are last in the standings, you start a little ahead on the starting line.', ...(s.catchUp ? ['Tailwind for stragglers is on. The further you are behind the leader, the faster you run.'] : []), 'Draw in places where everyone has to go. Narrow parts are good. So are the spots where chickens land after ramps.', 'Nothing can be drawn right next to the start or the finish.', 'When you aren’t running, Space makes your chicken cluck. The cluck does nothing. It is still important.'],
  };
}
