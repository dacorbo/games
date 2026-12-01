import * as B from './board.ts';
import * as G from './rules.ts';
import { defineLevel, type Level } from './level.ts';
import type { LoadId } from './loads.ts';
import * as P from './physics.ts';
import { film, ramp, type Kit, type Picture, type Tutorial } from '../../shared/client/tutorial.ts';
import { cart, spinner } from './level.ts';

const ROOM = ['################', '#..............#', '#..............#', '#..............#', '#..............#', '#..............#', '#..............#', '#..............#', '################'];
const VIEW: Picture['view'] = [0, 0, 16];
const site = (map = ROOM, load: LoadId = 'piano', more: Partial<Level> = {}, at: [number, number] = [4, 4]) => P.compile(defineLevel({ name: '', tip: '', theme: 'house', load, time: 100, par: 32, map: map.map((r, y) => (y === at[1] ? r.slice(0, at[0]) + 'L' + r.slice(at[0] + 1) : y === 1 ? r[0] + 's' + r.slice(2) : r)), ...more }));
type Frame = { w: P.World; hp: number; hurt: number; parked: boolean };
type Plan = (t: number, m: P.Mover, w: P.World) => [dx: number, dy: number, hold?: boolean];
/** Plays movers through the game's own physics. Each has a spot to start from and someone steering. */
const haul = (c: P.Course, seconds: number, starts: [number, number][], plans: Plan[], packing = 100) => film<Frame>(seconds, () => {
  const w = P.newWorld(c);
  w.movers = starts.map(([x, y], i) => ({ ...P.newMover(c, i + 1, 0), x, y }));
  let hp = 100, hurt = -9;
  return t => {
    w.movers.forEach((m, i) => { const [dx, dy, hold = true] = plans[i](t, m, w); Object.assign(m, { dx, dy }); if (!!m.hold !== hold && !m.stun) P.grab(c, w, m); });
    for (const e of P.step(c, w, 1 / 60).events) if (e.e === 'bump') { const d = G.damageOf(c, { packing } as G.Settings, e.v); if (d >= 1) hurt = t; hp = Math.max(0, hp - d); }
    return { w: P.copy(w), hp, hurt, parked: P.parked(c, w.load) };
  };
});
function show(k: Kit, c: P.Course, f: Frame, t: number, names = true) {
  k.box(0, 0, 16, 9, '#1d4e89'); B.paintCourse(k.g, c); B.paintBelts(k.g, c, t);
  for (const m of f.w.movers) if (m.flat) B.paintMover(k.g, f.w.load, m, m.id - 1, 0, 0, t, false);
  B.paintLoad(k.g, c, f.w.load, f.hp, t);
  for (const p of c.parts) B.paintPart(k.g, p, f.w.t);
  for (const m of f.w.movers) B.paintRope(k.g, f.w.load, m);
  for (const m of f.w.movers) if (!m.flat) { const v = Math.hypot(m.vx, m.vy); B.paintMover(k.g, f.w.load, m, m.id - 1, v > 0.2 ? Math.atan2(m.vy, m.vx) : m.dx || m.dy ? Math.atan2(m.dy, m.dx) : 0, v > 0.3 ? t * 14 : 0, t, names && m.id === 1); }
  if (t - f.hurt < 1 && t >= f.hurt) k.say('Crunch!', f.w.load.x, f.w.load.y - 1.6, { size: 5.4, color: '#ffe14d' });
}
const film2 = (c: P.Course, seconds: number, starts: [number, number][], plans: Plan[], still: number, over?: (k: Kit, t: number, f: Frame) => void): Picture => { const f = haul(c, seconds, starts, plans); return { view: VIEW, loop: seconds, still, draw(k, t) { const now = f(t); show(k, c, now, t); over?.(k, t, now); } }; };

const grab = film2(site(), 4, [[8, 4.5]], [(t, m) => [t > 0.4 && m.x > 6.4 && !m.hold ? -1 : 0, 0, t > 1.5]], 2.2, (k, t) => k.key('Space', 8, 7.2, t > 1.5 && t < 2.1));
const pull = film2(site(), 4.5, [[6.4, 4.5]], [t => [t > 0.8 ? 1 : 0, 0]], 2.5, (k, t) => { k.tag(t < 1.2 ? 'Slack rope: nothing happens' : 'Taut rope: it moves', 8, 7.4); });
const together = film2(site(ROOM, 'piano', {}, [3, 4]), 4.5, [[5.4, 3.8], [5.4, 5.2], [3.6, 6.6]], [t => [t > 0.6 ? 1 : 0, 0], t => [t > 0.6 ? 1 : 0, 0], t => [t > 0.6 ? 1 : 0, t > 0.6 && t < 1 ? 1 : 0]], 2.2);
const turn = film2(site(ROOM, 'baguette', {}, [7, 4]), 4.5, [[9.8, 3.6], [5.3, 5.4]], [t => [0, t > 0.5 && t < 3 ? -1 : 0], t => [0, t > 0.5 && t < 3 ? 1 : 0]], 2, k => k.tag('Pull opposite ends to turn it', 8, 7.6));
const brake = film2(site(ROOM, 'cake', {}, [3, 4]), 4.5, [[5.4, 4.5], [1.9, 4.5]], [(t, m) => [t > 0.4 && t < 2.2 ? 1 : 0, 0, t < 2.4 || m.hold === null ? t < 2.4 : false], t => [t > 0.4 && t < 1.6 ? 1 : 0, 0]], 2.4, (k, t) => k.tag(t < 1.8 ? 'Blue follows on a slack rope…' : '…then stands still to brake', 8, 7.4));
const crash = film2(site(ROOM, 'cake', {}, [6, 4]), 4.5, [[8.4, 3.6], [8.4, 5.4]], [(t, m) => [t > 0.3 && m.x < 13 ? 1 : 0, m.x > 11 ? -1 : 0, m.x < 12 && t < 2.6], (t, m) => [t > 0.3 && m.x < 13 ? 1 : 0, m.x > 11 ? 1 : 0, m.x < 12 && t < 2.6]], 3.6, (k, _, f) => { k.pill(1.5, 7, 6, 0.6, 0.3, '#10233f'); k.pill(1.6, 7.1, 5.8 * (f.hp / 100), 0.4, 0.2, f.hp > 60 ? '#8ed04b' : '#f2c230'); k.say(`Condition ${Math.round(f.hp)}%`, 4.5, 6.5, { size: 3.8 }); });
const squash = film2(site(ROOM, 'cake', {}, [7, 4]), 4.5, [[14.6, 4.5], [9.4, 5.4], [9.4, 3.6]], [() => [0, 0, false], (t, m) => [t > 0.4 && m.x < 13 ? 1 : 0, m.x > 11.5 ? 1 : 0, m.x < 12.5 && t < 2.8], (t, m) => [t > 0.4 && m.x < 13 ? 1 : 0, m.x > 11.5 ? -1 : 0, m.x < 12.5 && t < 2.8]], 3.2, k => k.tag('Don’t stand there', 8, 7.6));
const drop = film2(site(ROOM.map((r, y) => (y > 1 && y < 7 ? r.slice(0, 8) + 'DDDDDD' + r.slice(14) : r)), 'piano', {}, [4, 4]), 5, [[6.3, 4.1], [6.3, 5.2]], [(t, m, w) => [t > 0.4 && w.load.x < 9.6 ? 1 : 0, 0], (t, m, w) => [t > 0.4 && w.load.x < 9.6 ? 1 : 0, 0]], 3.5, (k, _, f) => { if (f.parked) k.say('Delivered!', 8, 1.8, { size: 6.5 }); });
const half = (tile: string, from = 5) => ROOM.map((r, y) => (y > 0 && y < 8 ? r.slice(0, from) + tile.repeat(12 - from) + r.slice(12) : r));
const ice = film2(site(half('~', 7), 'cake', { theme: 'cold' }, [2, 4]), 5, [[4.2, 4.5]], [t => [t > 0.3 && t < 1.8 ? 1 : 0, 0]], 3, k => k.tag('It keeps sliding after you stop', 8, 7.4));
const mud = film2(site(half(','), 'bear', { theme: 'woods' }, [3, 4]), 5, [[5.2, 3.9], [5.2, 5.1]], [t => [t > 0.3 ? 1 : 0, 0], t => [t > 0.3 ? 1 : 0, 0]], 2.4, k => k.tag('Mud: heavy going', 8, 7.4));
const belts = film2(site(half('>'), 'aquarium', { theme: 'depot' }, [3, 4]), 5, [[6, 4.5]], [t => [t > 0.3 && t < 2 ? 1 : 0, 0]], 2.6, k => k.tag('Belts carry you and the load', 8, 7.4));
const movers = film2(site(ROOM, 'piano', { theme: 'depot', parts: [cart([9, 1.8], [9, 7.2], { period: 4, r: 0.6 }), spinner(12.6, 4.5, { period: 4 })] }, [3, 4]), 8, [[8.9, 4.4]], [() => [0, 0, false]], 1.6, k => { k.tag('Cart', 9, 8.2); k.tag('Spinner', 12.6, 7.2); });
const LOADS: [LoadId, string, string][] = [['piano', 'Grand piano', 'heavy'], ['aquarium', 'Aquarium', 'sloshes, fragile'], ['bear', 'Sleeping bear', 'heavy, bouncy'], ['cake', 'Wedding cake', 'slides, fragile'], ['sofa', 'Corner sofa', 'tough, awkward'], ['baguette', 'Baguette', 'very long']];
const parade: Picture = { view: VIEW, loop: 12, still: 1, draw(k, t) { k.box(0, 0, 16, 9, '#d9a066'); LOADS.forEach(([id, name, note], i) => { const x = 2.8 + (i % 3) * 5.2, y = 1.8 + Math.floor(i / 3) * 4.4, c = site(ROOM, id); k.g.save(); k.g.translate(x, y); k.g.scale(0.92, 0.92); B.paintLoad(k.g, c, { ...P.newWorld(c).load, x: 0, y: 0 }, 100, t); k.g.restore(); k.say(name, x, y + 1.7, { size: 3.4 }); k.say(note, x, y + 2.3, { size: 2.7, color: '#fff0c8' }); }); } };

export function tutorial(s: G.Settings): Tutorial {
  const n = G.jobsFor(s).length;
  const score: Picture = { view: VIEW, loop: 5, still: 4, draw(k, t) { k.box(0, 0, 16, 9, '#1d4e89'); k.pill(2, 0.9, 12, 7.2, 0.5, B.PAPER, B.INK, 0.12); const ink = { color: B.INK, edge: null }; ([['Time', '34 sec', '34'], ['Damage', '8%', '+ 8'], ['Score', '', '42']] as const).forEach(([a, b, v], i) => { const y = 2.2 + i * 1.5; k.say(a, 3, y, { ...ink, align: 'left', size: 4.6 }); k.say(b, 8, y, { ...ink, size: 4 }); k.say(v, 13, y, { ...ink, align: 'right', size: 5 }); }); k.line(3, 4.5, 13, 4.5, B.INK, 0.06); for (let i = 0; i < 3; i++) { const on = i < 2 && t > 1 + i * 0.5, x = 6 + i * 2; k.g.beginPath(); for (let j = 0; j < 10; j++) { const r = j % 2 ? 0.38 : 0.85, a = (j * Math.PI) / 5 - Math.PI / 2; k.g.lineTo(x + Math.cos(a) * r, 6.9 + Math.sin(a) * r); } k.g.closePath(); k.g.fillStyle = on ? '#f2c230' : '#d8cdb2'; k.g.fill(); k.g.strokeStyle = B.INK; k.g.lineWidth = 0.1; k.g.stroke(); } } };
  const lost: Picture = { view: VIEW, loop: 4, still: 2.4, draw(k, t) { const c = site(), w = P.newWorld(c); Object.assign(w.load, { x: 8, y: 4.5 }); show(k, c, { w, hp: 100 - ramp(t, 0, 1.2) * 100, hurt: -9, parked: false }, t); if (t > 1.2) { k.mark(false, 8, 4.5, 14); k.tag(s.retries >= G.FOREVER ? 'Try again' : s.retries ? `Second chances left: ${s.retries - 1}` : 'You’re all fired!', 8, 7.4, { size: 4.6 }); } } };
  return {
    goal: `You’re a crew of movers. You are all tied by ropes to the same big, silly object. **Get it to the drop-off before time runs out, and don’t smash it.** There are ${n} jobs. They are picked at random, and they get harder as you go. Your crew wins or loses together.`,
    controls: [['Walk and pull', '[W] [A] [S] [D] or arrows'], ['Tie on, let go', 'Press [Space] next to the load.'], ['Brake', 'Stand still while your rope is tight.'], ['Controller', 'The left stick or D-pad walks. [A] or [RT] ties on and lets go.'], ['Touch', 'Drag on the left to walk. Tap Rope to tie on and let go.']],
    chapters: [
      { title: 'Ropes', steps: [
        { title: 'Tie on', text: 'Walk up to the load and press [Space]. Your rope ties to the part of the load closest to you. So where you stand decides where you pull from. Press [Space] again to let go.', picture: grab },
        { title: 'Ropes only pull', text: 'Walk away from the load until the rope is tight. Keep walking to drag the load. A red rope is pulling as hard as it can. You can also push the load a little with your body, but pulling is much stronger.', picture: pull },
        { title: 'Pull together', text: 'The load moves fastest when everyone pulls the same way. Call out a direction to your crew.', picture: together },
        { title: 'Turn it', text: 'If you pull on a corner, the load swings around. Two people can spin it in place. They pull on opposite ends, in opposite directions.', picture: turn },
        { title: 'Brake', text: 'The load is heavy, and it keeps moving. One person should be tied on behind it. That person **stands still** to slow it down. Braking is stronger than pulling. Start braking before the corner, not at the corner.', picture: brake },
      ] },
      { title: 'Don’t break it', steps: [
        { title: 'Bumps cost condition', text: `A soft touch costs nothing. A hard hit against a wall, post or machine takes away some condition. Harder hits take away much more.${s.packing === 100 ? '' : s.packing < 100 ? ' Bubble wrap is on, so damage is cut in half.' : ' Eggshell is on, so damage is doubled.'} If condition reaches 0%, the job is lost.`, picture: crash },
        { title: 'Don’t get squashed', text: `If you get caught between the load and something solid, you’re flattened for ${P.STUN} seconds. You also lose your rope.`, picture: squash },
        { title: 'Every load is different', text: 'The water in the aquarium keeps pushing it around after you stop. The cake hardly slows down. The bear bounces off walls. The sofa and the baguette don’t fit around corners unless you turn them.', picture: parade },
      ] },
      { title: 'On the way', steps: [
        { title: 'Ice', text: 'On ice, you can hardly push or brake, and nothing slows down. Get to the right speed before you go onto the ice. Brake while you stand on solid ground.', picture: ice },
        { title: 'Mud', text: 'In mud, you walk slower. The load is twice as hard to drag.', picture: mud },
        { title: 'Conveyor belts', text: 'Belts carry both you and the load along. It is hard work to pull against a belt.', picture: belts },
        { title: 'Machines', text: 'Carts and spinners never stop for you. If a fast one hits you, you’re stunned and you let go of your rope. If one hits the load, that counts as a bump.', picture: movers },
      ] },
      { title: 'Finishing a job', steps: [
        { title: 'Park it', text: 'The **whole** load has to be inside the taped drop-off. It also has to stay almost still for half a second. Someone needs to brake.', picture: drop },
        { title: 'Your score', text: 'The score for a job is the number of seconds it took, plus one for every percent of damage. A lower score is better. A score of par or less earns 3 stars. A score up to one and a half times par earns 2 stars. Any other load you deliver earns 1 star.', picture: score },
        { title: 'Losing a job', text: `If the load is destroyed or you run out of time, ${s.retries >= G.FOREVER ? 'you start that job again. You can try as many times as you need.' : s.retries ? `you use up a second chance and start the job again. You have ${s.retries} second chances for the whole match.` : 'the match is over. There are no second chances.'}`, picture: lost },
      ] },
    ],
    tips: ['Pick one person to call out the turns.', 'Ropes can’t push. To pull a new way, let go, walk around the load, and tie on at the other side.', 'A bigger crew is stronger as a whole, but each person is weaker. So one person pulling the wrong way matters less.', `Up to ${G.CREW} people can be on the crew. Anyone else watches until a spot opens.`, 'Going slow is fine. A dent worth 10% costs the same as 10 seconds.'],
  };
}
