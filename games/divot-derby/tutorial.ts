import * as G from './rules.ts';
import * as B from './board.ts';
import * as L from './level.ts';
import * as P from './physics.ts';
import { COLORS } from '../../shared/protocol.ts';
import { shade } from '../../shared/client/draw.ts';
import { film, ramp, type Kit, type Picture, type Tutorial } from '../../shared/client/tutorial.ts';

const VIEW: Picture['view'] = [-0.6, -0.4, 17.2];
const hole = (more: Partial<L.Level> = {}) => P.compile(L.defineLevel({ name: '', tip: '', par: 2, theme: 'meadow', green: [L.rect(0, 0.4, 16, 8)], tee: [2, 4.4], cup: [14, 4.4], ...more }));
type Putt = { at: number; ball: number; angle: number; power: number; magnet?: boolean; big?: boolean };
type Frame = { balls: { x: number; y: number; r: number; moving: boolean }[]; in: number[]; wet: number[]; taken: boolean };
/** Plays shots through the game's own physics. */
const play = (c: P.Course, seconds: number, starts: L.Point[], putts: Putt[], knocks = true) => film<Frame>(seconds, () => {
  const balls = starts.map((p, i) => ({ ...P.newBall(i, p), ghost: false })), done = new Set<number>(), wet = new Set<number>();
  let taken = false;
  return t => {
    for (const s of putts) if (Math.abs(t - s.at) < 1 / 120) { const b = balls[s.ball]; Object.assign(b, { magnet: !!s.magnet, r: s.big ? P.BALL * P.BIG : P.BALL, mass: s.big ? 5 : 1 }); P.shoot(b, s.angle, s.power); }
    for (const h of P.step(c, balls.filter(b => !done.has(b.id)), t, 1 / 60, taken ? new Set(c.parts.keys()) : new Set(), knocks)) {
      if (h.e === 'sink') done.add(h.id); else if (h.e === 'splash') { done.add(h.id); wet.add(h.id); } else if (h.e === 'goody') taken = true;
    }
    return { balls: balls.map(b => ({ x: b.x, y: b.y, r: b.r, moving: b.moving })), in: [...done].filter(i => !wet.has(i)), wet: [...wet], taken };
  };
});
function ball(k: Kit, x: number, y: number, color: number, r = P.BALL) {
  r *= 1.25; k.disc(x + 0.05, y + 0.13, r, '#0004'); k.disc(x, y, r + 0.06, '#2b2118'); k.disc(x, y, r, COLORS[color]); k.disc(x - r * 0.3, y - r * 0.3, r * 0.28, shade(COLORS[color], 0.6));
}
function course(k: Kit, c: P.Course, t: number, f?: Frame) {
  k.box(-2, -2, 22, 14, '#1b4a3c'); B.paintCourse(k.g, c); B.paintGround(k.g, c, t);
  if (f) f.balls.forEach((b, i) => { if (!f.in.includes(i) && !f.wet.includes(i)) ball(k, b.x, b.y, i, b.r); });
  B.paintRails(k.g, c);
  for (const p of c.parts) B.paintPart(k.g, p, t, t, -9, !!f?.taken, false);
  const near = f ? Math.min(9, ...f.balls.map((b, i) => (f.in.includes(i) ? 9 : Math.hypot(b.x - c.level.cup[0], b.y - c.level.cup[1])))) : 9;
  B.paintFlag(k.g, c.level.cup, t, near, false);
}

const plain = hole(), straight = play(plain, 4, [[2, 4.4]], [{ at: 1.5, ball: 0, angle: 0, power: 0.83 }]);
const putt: Picture = { view: VIEW, loop: 4, still: 1.3, draw(k, t) {
  const f = straight(t), pull = ramp(t, 0.3, 1.2);
  course(k, plain, t, f);
  if (t < 1.5) {
    const end = 4.6 - pull * 3.6;
    for (let i = 1; i < 9; i++) if (i / 9 < pull) k.disc(2 + i * 0.75, 4.4, 0.1, '#fff');
    k.line(4.6, 6.6, end, 6.6, '#fff9', 0.1); k.mouse(end, 6.6, t > 0.25);
    k.tag('Drag back…', 8, 7.6);
  } else if (!f.in.length) k.tag('…and let go', 8, 7.6); else k.say('In!', 14, 2, { size: 7 });
} };
const crowd = hole(), bump = play(crowd, 5, [[2, 4.4], [8, 4.4], [5, 7], [4, 1.8]], [{ at: 0.6, ball: 0, angle: 0, power: 0.85 }, { at: 0.8, ball: 2, angle: -0.4, power: 0.5 }, { at: 1, ball: 3, angle: 0.25, power: 0.6 }]);
const together: Picture = { view: VIEW, loop: 5, still: 1.2, draw(k, t) { course(k, crowd, t, bump(t)); k.tag('No turns: putt whenever you’ve stopped', 8, 8); } };
const fastHole = hole(), fast = play(fastHole, 3.4, [[2, 2.6], [2, 6.2]], [{ at: 0.6, ball: 0, angle: Math.atan2(1.8, 12), power: 1 }, { at: 0.6, ball: 1, angle: Math.atan2(-1.8, 12), power: 0.86 }], false);
const cup: Picture = { view: VIEW, loop: 3.4, still: 1.4, draw(k, t) {
  const f = fast(t); course(k, fastHole, t, f); k.say('Too hard', 3.2, 1.6); k.say('Just right', 3.4, 7.2);
  if (t > 2.6) { k.mark(false, 14.8, 1.8); k.mark(f.in.includes(1), 14.8, 7); }
} };
const pond = hole({ zones: [L.water(L.rect(7, 0.4, 3, 8))] }), wet = play(pond, 4, [[2, 4.4]], [{ at: 0.7, ball: 0, angle: 0, power: 0.75 }]);
const splash: Picture = { view: VIEW, loop: 4, still: 2.4, draw(k, t) {
  const f = wet(t); course(k, pond, t, f);
  if (f.wet.length) { ball(k, 2, 4.4, 0); const b = f.balls[0]; k.ring(b.x, b.y, 0.3 + ramp(t, 1.1, 2) * 0.7, '#fff9', 0.1); k.tag('+1 stroke', b.x, b.y - 1.4, { color: '#e2402b', ink: '#fff' }); k.arrow(b.x - 0.8, b.y, 3, 4.4); }
} };
const lie = (z: L.Zone[], power: number, name: string): Picture => {
  const c = hole({ green: [L.rect(0, 1.4, 16, 6)], zones: z, cup: [14, 4.4] }), f = play(c, 4, [[2, 4.4]], [{ at: 0.5, ball: 0, angle: 0, power }]);
  return { view: VIEW, loop: 4, still: 1.4, draw(k, t) { course(k, c, t, f(t)); k.tag(name, 8, 7.9); } };
};
const ground: Picture = (() => {
  const c = hole({ zones: [L.sand(L.rect(4.5, 0.4, 2.6, 3.8)), L.ice(L.rect(4.5, 4.7, 2.6, 3.7)), L.slope(L.rect(8, 0.4, 2.6, 3.8), L.DOWN), L.boost(L.rect(8, 4.9, 2.6, 2.4), L.RIGHT)], blocks: [], cup: [14.2, 4.4] });
  return { view: VIEW, loop: 4, still: 1, draw(k, t) { course(k, c, t); for (const [s, x, y] of [['Sand', 5.8, 2.3], ['Ice', 5.8, 6.5], ['Slope', 9.3, 2.3], ['Boost', 9.3, 8]] as const) k.tag(s, x, y); } };
})();
const partsHole = hole({ parts: [L.bumper(4, 2.6, 0.6), L.spinner(8, 4.4, { len: 1.7 }), L.gopher(11.3, 2.6), L.mover([11.3, 5.6], [11.3, 7], { half: [0.8, 0], period: 3 }), L.burrow([4, 6.8], [13.4, 7.4])] });
const parts: Picture = { view: VIEW, loop: 12, still: 2, draw(k, t) {
  course(k, partsHole, t);
  for (const [s, x, y] of [['Bumper', 4, 3.9], ['Burrow', 4, 5.6], ['Spinner', 8, 7.4], ['Gopher', 11.3, 1.3], ['Slider', 11.3, 4.9]] as const) k.tag(s, x, y, { size: 3.4 });
} };
const gift = hole({ parts: [L.goody(7, 4.4)] }), grab = play(gift, 4, [[2, 4.4]], [{ at: 0.6, ball: 0, angle: 0, power: 0.6 }]);
const goody: Picture = { view: VIEW, loop: 4, still: 0.9, draw(k, t) { const f = grab(t); course(k, gift, t, f); if (f.taken) k.tag('A surprise for your next putt', 8, 2); } };
const perk = (name: string, s: Putt, starts: L.Point[]): Picture => { const c = hole(), f = play(c, 3.6, starts, [s]); return { view: VIEW, loop: 3.6, still: 1.3, draw(k, t) { const now = f(t); course(k, c, t, now); if (s.magnet) { k.g.setLineDash([0.3, 0.25]); k.ring(14, 4.4, 2.4, '#fff8', 0.1); k.g.setLineDash([]); } k.tag(name, 8, 7.8); } }; };
const heavy = perk('Heavy ball', { at: 0.5, ball: 0, angle: 0, power: 0.75, big: true }, [[2, 4.4], [8, 4.5], [10, 4.2]]);
const magnet = perk('Magnet cup', { at: 0.5, ball: 0, angle: -0.13, power: 0.8, magnet: true }, [[2, 4.4]]);
const dizzy: Picture = { view: VIEW, loop: 3.7, still: 0.5, draw(k, t) { course(k, plain, t); const a = Math.sin(t * 3.4) * 0.45; for (let i = 1; i < 8; i++) k.disc(5 + Math.cos(a) * i * 0.8, 4.4 + Math.sin(a) * i * 0.8, 0.12, '#fff'); ball(k, 5, 4.4, 1); k.tag('Dizzy: your aim sways', 8, 7.8); } };

export function tutorial(s: G.Settings): Tutorial {
  const holes = G.holesFor(s).length;
  const score: Picture = { view: [0, 0, 16], loop: 4, still: 1, draw(k) {
    k.box(0, 0, 16, 9, '#1b4a3c'); k.pill(1.6, 0.9, 12.8, 7.2, 0.5, '#f4ead2', '#2b2118', 0.12);
    const ink = { color: '#2b2118', edge: null }, rows: [number, string, number[]][] = s.scoring ? [[0, 'You', [1, 2, 1]], [1, 'Ana', [2, 1, 3]], [2, 'Ben', [3, 3, 2]]] : [[0, 'You', [2, 4, 3]], [1, 'Ana', [3, 3, 5]], [2, 'Ben', [4, s.limit + 1, 3]]];
    ['1', '2', '3', 'Total'].forEach((h, i) => k.say(h, 6.6 + i * 2, 2, { ...ink, size: 4 }));
    rows.forEach(([c, name, n], r) => { const y = 3.6 + r * 1.6; ball(k, 2.7, y, c, 0.3); k.say(name, 3.5, y, { ...ink, align: 'left', size: 4.6 }); n.forEach((v, i) => k.say(String(v), 6.6 + i * 2, y, { ...ink, size: 4.6, color: v > 9 ? '#c22f1c' : '#2b2118' })); const sum = n.reduce((a, b) => a + b); if (!r) k.ring(12.6, y, 0.72, '#4ea651', 0.16); k.say(String(sum), 12.6, y, { ...ink, size: 5 }); });
  } };
  const taunt: Picture = { view: VIEW, loop: 4, still: 1, draw(k, t) { course(k, plain, t); ball(k, 4, 5.4, 0); ball(k, 8, 4.4, 1); ball(k, 11, 5.8, 2); const n = Math.floor(t); k.bubble(G.TAUNTS[n], [4, 8, 11, 4][n], [4.9, 3.9, 5.3, 4.9][n], 4.4); G.TAUNTS.forEach((_, i) => k.key(String(i + 1), 6.2 + i * 1.5, 7.6, i === n)); } };
  return {
    goal: `You play ${holes === 1 ? 'one hole' : `${holes} holes`} of mini golf. Everyone putts at the same time. ${s.scoring ? 'Your score on each hole is the place you finish in.' : 'Your score is the number of strokes you take.'} **The lowest total score wins.**`,
    controls: [
      ['Putt', 'Drag back anywhere with the mouse. Then let go.'],
      ['With keys', 'Left and right aim. Up and down set the power. [Space] putts.'],
      ['Call it off', 'Press [Esc] or right click to cancel your putt.'],
      ['Heckle', 'Press [1] to [4].'],
      ['Controller', 'The left stick aims. The right stick or D-pad makes small changes to your aim and sets the power. [A] or [RT] putts. [B] cancels. [X] [Y] [LB] [RB] heckle.'],
      ['Touch', 'Drag back anywhere. Then let go. Touch with a second finger to cancel your putt. Tap a remark to heckle.'],
    ],
    chapters: [
      { title: 'Putting', steps: [
        { title: 'Pull back and let go', text: 'It works like a slingshot. Pull away from where you want the ball to go. The farther you pull, the harder you hit. You can start the drag anywhere on the screen.', picture: putt },
        { title: 'Nobody waits', text: `Everyone putts at the same time. You can putt again as soon as your ball stops. ${s.knocks ? 'Balls bump into each other. You can aim at another ball and knock it off its path. Nobody can hit your ball before your first putt.' : 'Ball bumping is turned off, so balls pass through each other.'}`, picture: together },
        { title: 'Don’t smack it', text: 'A ball that rolls too fast goes right over the cup. If a slow ball just misses the cup, the cup pulls it in.', picture: cup },
      ] },
      { title: 'The ground', steps: [
        { title: 'Water costs a stroke', text: 'If your ball lands in water, you get one extra stroke. Then your ball goes back to where you hit it from.', picture: splash },
        { title: 'Know your surfaces', text: '**Sand** slows your ball a lot. **Ice** hardly slows your ball at all. A **slope** pulls your ball the way its arrows point. A **boost** shoots your ball forward.', picture: ground },
        { title: 'Easy on the ice', text: 'On ice, a soft putt goes a very long way. Use less power than you think you need.', picture: lie([L.ice(L.rect(4, 1.4, 8, 6))], 0.4, 'A soft putt on ice') },
        { title: 'Things in the way', text: '**Bumpers** push your ball away. **Spinners** and **sliders** hit your ball as they move. **Gophers** pop up and block the path. You can see their eyes just before they pop up. **Burrows** are tunnels that only go one way. A ball that goes in comes out at the other patch of earth.', picture: parts },
      ] },
      ...(s.goodies ? [{ title: 'Goodies', steps: [
        { title: 'Roll over a present', text: `You get one of three surprises. The present comes back ${G.GOODY_BACK} seconds later.`, picture: goody },
        { title: 'Heavy ball', text: `Your next putt uses a bigger and much heavier ball.${s.knocks ? ' It pushes every other ball out of the way.' : ''}`, picture: heavy },
        { title: 'Magnet', text: 'On your next putt, the cup pulls your ball in from farther away.', picture: magnet },
        { title: 'Dizzy', text: 'This one goes to every other player who is still playing. On their next putt, their aim swings from side to side. They have to let go at the right moment.', picture: dizzy },
      ] }] : []),
      { title: 'Scoring', steps: [
        s.scoring ? { title: 'Finish first', text: 'Your score on each hole is the place you finished in. First place scores 1 and second place scores 2. If you do not finish, you score the same as last place. The lowest total wins.', picture: score }
          : { title: 'Fewest strokes', text: `Your score is the number of strokes you took. If you reach ${s.limit} strokes without getting the ball in the cup, you score ${s.limit + 1}. You also score ${s.limit + 1} if you run out of time. The lowest total wins.`, picture: score },
        { title: 'Heckle', text: 'Press [1] to [4] to shout a remark while the other players are aiming.', picture: taunt },
      ] },
    ],
    tips: [
      `You have ${s.time} seconds for each hole. When someone has finished and only one player is still playing, that player gets at most ${G.RUSH} seconds.`,
      ...(s.scoring ? [`Strokes do not count toward your score here. But if you take ${s.limit} strokes, you are still out of the hole.`] : []),
      'A moving thing can push your ball even when your ball has stopped.', 'If you are pushed off the map, your ball goes back to where you hit it from. This does not cost a stroke.', 'If you join late, each hole you missed gives you the worst score that anyone got on it.',
    ],
  };
}
