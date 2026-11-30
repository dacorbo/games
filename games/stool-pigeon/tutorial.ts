import * as G from './rules.ts';
import { FEATHER, INK, LAMP, glyph, icon, paintCat, paintLetter, paintPigeon, paintRoom, paintVote } from './board.ts';
import { COLORS } from '../../shared/protocol.ts';
import { along, ramp, type Kit, type Picture, type Tutorial } from '../../shared/client/tutorial.ts';

const ROOM: Picture['view'] = [0, 0, 17.95], NEAR: Picture['view'] = [1.4, 0.4, 8], STEPS = [0, 2, 3];
type Bird = { face?: number; carry?: number; job?: number; wipe?: boolean; name?: string; look?: [number, number]; moving?: boolean; mine?: boolean };
function steps(k: Kit, done: number, x: number, y: number) {
  k.pill(x - 0.72, y - 0.23, 1.44, 0.46, 0.2, '#1a1626dd');
  STEPS.forEach((s, i) => { const cx = x + (i - 1) * 0.45; if (i === done) k.disc(cx, y, 0.24, '#fff5'); icon(k.g, s, cx, y, 0.34, i < done); if (i < done) k.mark(true, cx, y, 25 / k.w); });
}
function bird(k: Kit, c: number, x: number, y: number, t: number, o: Bird = {}) {
  const face = o.face ?? 1, { g } = k;
  if (o.mine) { g.strokeStyle = '#fff'; g.lineWidth = 0.06; g.beginPath(); g.ellipse(x, y + 0.42, 0.52, 0.19, 0, 0, 7); g.stroke(); }
  paintPigeon(g, COLORS[c], { x, y, face, step: o.moving ? t * 12 : 0, peck: o.job !== undefined && !o.wipe ? Math.abs(Math.sin(t * 9)) : 0, wipe: !!o.wipe, look: o.look ?? null, now: t });
  if (o.carry !== undefined) { paintLetter(g, x + face * 0.66, y - 0.28, o.carry); steps(k, o.carry, x, y - 1.15); }
  if (o.job !== undefined) { k.box(x - 0.55, y - 1.02, 1.1, 0.17, INK); k.box(x - 0.5, y - 0.98, o.job, 0.09, o.wipe ? '#8fd7ff' : LAMP); }
  if (o.name) k.say(o.name, x, y + 0.82, { size: 3.4 });
}
const feather = (k: Kit, station: number, c: number | null) => { const [x, y] = G.SPOTS[station]; if (c !== null) glyph(k.g, FEATHER, x + 0.68, y + 0.16, 0.42, COLORS[c]); };
const room = (k: Kit, strikes = 0.2) => { paintRoom(k.g); paintCat(k.g, strikes, 1); };
const [IX, IY] = G.SPOTS[0];

const trip: Picture = { view: ROOM, loop: 11, still: 4, draw(k, t) {
  room(k);
  const stops = [[1.8, 5.2], [4.8, 3.4], [4.8, 6.6], [13.2, 6.6], [15.6, 5]], p = along(t, [0, 1.8, 5.2], [0.8, 1.8, 5.2], [2, 4.8, 3.3], [3.4, 4.8, 3.3], [4.6, 4.8, 6.6], [6, 4.8, 6.6], [7.6, 13.2, 6.6], [9, 13.2, 6.6], [10, 15.6, 5], [11, 15.6, 5]);
  const job = [[2.1, 3.3], [4.7, 5.9], [7.7, 8.9]].map(([a, b]) => (t > a && t < b ? (t - a) / (b - a) : -1)).find(v => v >= 0), done = t < 3.3 ? 0 : t < 5.9 ? 1 : t < 8.9 ? 2 : 3;
  stops.slice(1).forEach((s, i) => k.line(stops[i][0], stops[i][1], s[0], s[1], '#fff3', 0.12));
  k.say('In', 0.75, 3.7, { size: 3.2 }); k.say('Out', 17.2, 3.1, { size: 3.2 }); for (let i = 0; i < 3; i++) paintLetter(k.g, 0.72, 5.4 - i * 0.22, 0);
  const at = job === undefined ? -1 : t < 4 ? 0 : t < 7 ? 2 : 3;
  if (at >= 0) paintLetter(k.g, G.SPOTS[at][0] + 0.26, G.SPOTS[at][1] - 0.12, done);
  bird(k, 1, p.x, p.y, t, { face: p.dx < 0 ? -1 : 1, carry: t > 0.6 && t < 10.5 && job === undefined ? done : undefined, job, moving: p.moving, mine: true });
  if (job !== undefined) steps(k, done, p.x, p.y - 1.4);
  if (t > 10.5) k.say('Sent!', 15.6, 3.6, { size: 4.4, color: '#a9f0c8' });
} };
const tray: Picture = { view: [0, 2, 10], loop: 4, still: 1.6, draw(k, t) { room(k); for (let i = 0; i < 4; i++) paintLetter(k.g, 0.72, 5.5 - i * 0.22, 0); const p = along(t, [0, 5, 5.2], [1.2, 1.9, 5.2], [1.8, 1.9, 5.2], [3.4, 5, 5.2]); bird(k, 1, p.x, p.y, t, { face: t < 1.6 ? -1 : 1, carry: t > 1.4 ? 0 : undefined, moving: p.moving, mine: true }); k.key('Space', 1.9, 6.8, t > 1.2 && t < 1.8); if (t > 1.8) k.tag('Ink, then twine, then scale', 6.6, 7 - 4.2); } };
const work: Picture = { view: NEAR, loop: 4, still: 2, draw(k, t) { room(k); feather(k, 0, t > 2.8 ? 1 : 2); paintLetter(k.g, IX + 0.26, IY - 0.12, t > 2.8 ? 1 : 0); steps(k, t > 2.8 ? 1 : 0, IX + 0.1, IY - 0.78); bird(k, 1, IX + 0.2, 3.5, t, { job: t > 0.6 && t < 2.8 ? (t - 0.6) / 2.2 : undefined, mine: true }); k.key('Space', 2.8, 4.2, t > 0.5 && t < 2.8); if (t > 2.8) k.tag('Your feather', 7.4, 2.3); } };
const swap: Picture = { view: NEAR, loop: 5, still: 3.4, draw(k, t) { room(k); feather(k, 2, 1); bird(k, 1, 3.6, 3.2, t, { name: 'You' }); bird(k, 2, 6.8, 3.2, t, { face: -1, name: 'Ana' }); const n = t < 2.4; if (n) { paintLetter(k.g, IX + 0.26, IY - 0.12, 1); steps(k, 1, IX + 0.1, IY - 0.78); } k.mark(!n, n ? 3.6 : 6.8, 2.1, 6); k.tag(n ? 'You did the last job' : 'Ana can do this one', 5.4, 4.58); if (!n) { paintLetter(k.g, IX + 0.26, IY - 0.12, 2); steps(k, 1, IX + 0.1, IY - 0.78); } } };
const foul: Picture = { view: NEAR, loop: 6, still: 3.8, draw(k, t) { room(k); const done = t > 3; feather(k, 0, done ? 0 : 2); paintLetter(k.g, IX + 0.26, IY - 0.12, done ? 1 : 0); bird(k, 0, IX + 0.2, 3.5, t, { job: t > 1 && t < 3 ? (t - 1) / 2 : undefined, mine: true }); if (t < 1) k.key('F', 2.8, 4.2, t > 0.4); else k.key('Space', 2.8, 4.2, t < 3); if (done) { k.ring(IX - 0.48, IY - 0.08, 0.5, '#b7ff4a', 0.09); k.tag('Only you see this', 7.2, 3.4, { color: '#b7ff4a' }); } else if (t > 1) k.tag('Looks like any job', 7.2, 3.4); } };
const caught: Picture = { view: ROOM, loop: 6, still: 4.6, draw(k, t) { const hit = t > 4.2; room(k, hit ? 0.8 : 0.3); bird(k, 2, 4.9, 3.5, t, { job: t < 1.4 ? t / 1.4 : undefined, name: 'Ana' }); k.ring(IX - 0.48, IY - 0.08, 0.5, '#b7ff4a', 0.1); paintLetter(k.g, along(t, [1.4, 5, 2], [3.4, 17.4, 5], [4.2, 18.5, 2]).x, along(t, [1.4, 5, 2], [3.4, 17.4, 5]).y, 3); k.tag(t < 1.4 ? 'Ana works on a fouled tool' : hit ? 'The cat got it! One strike' : 'The letter looks fine…', 9, 8.8, hit ? { color: '#d9382b', ink: '#fff', size: 4.4 } : { size: 4.4 }); } };
const wipe: Picture = { view: NEAR, loop: 5, still: 3.4, draw(k, t) { room(k); const done = t > 2.4; feather(k, 0, done ? null : 0); bird(k, 1, IX + 0.2, 3.5, t, { wipe: t > 0.6 && !done, job: t > 0.6 && !done ? (t - 0.6) / 1.8 : undefined, mine: true }); k.key('E', 2.8, 4.2, t > 0.5 && !done); if (done) { k.say('It was fouled!', IX, IY - 0.9, { size: 5, color: '#ff8f7a' }); k.tag('Feather gone too', 7.2, 3.4); } } };
const files: Picture = { view: [0, 0, 16], loop: 4, still: 1, draw(k) { k.box(0, 0, 16, 9, '#2c2042'); k.say('Caught by the cat', 8, 1.3, { size: 5.2 }); [[[0, 0], [2, 5], [3, 1]], [[1, 2], [0, 0], [3, 5]]].forEach((row, r) => { const y = 3.4 + r * 2.2; k.pill(1.4, y - 0.95, 13.2, 1.9, 0.3, '#1a1626'); k.say(`${r + 1}`, 2.3, y, { size: 5 }); row.forEach(([st, c], i) => { const x = 4.4 + i * 3.6; icon(k.g, st, x, y, 1.1); glyph(k.g, FEATHER, x + 1.3, y, 1, COLORS[c]); if (c === 0) k.ring(x + 0.65, y, 1.15, LAMP, 0.1); }); }); k.tag('Red’s feather was on the ink both times', 8, 8, { size: 4 }); } };
const stare: Picture = { view: [4, 2, 10], loop: 5, still: 3, draw(k, t) { room(k); const who = [[6, 3.8, 1], [6.4, 6.4, 2], [12, 6, 5]]; const n = Math.min(3, Math.floor(t / 0.9)); who.forEach(([x, y, c], i) => { const d = Math.hypot(9.4 - x, 4.4 - y), on = i < n; if (on) { k.g.setLineDash([0.12, 0.16]); k.line(x, y - 0.3, 9.4, 4.2, COLORS[c], 0.08); k.g.setLineDash([]); } bird(k, c, x, y, t, { face: x < 9 ? 1 : -1, look: on ? [(9.4 - x) / d, (4.4 - y) / d] : undefined }); }); bird(k, 0, 9.4, 4.5, t, { name: 'Suspect' }); if (n > 1) k.ring(9.4, 4.4, 0.9, '#ff5a48', 0.14, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ramp(t, 1.8, 4.8)); k.tag(`${n} of 3 staring`, 9, 7.1); } };
const grill: Picture = { view: ROOM, loop: 6, still: 4, draw(k, t) { room(k); paintVote(k.g); k.say('Cage them', 3.5, 4, { size: 5.4, color: '#ff9d8c' }); k.say('Let them go', 14.4, 4, { size: 5.4, color: '#9ff0c4' }); bird(k, 0, G.STOOL[0], G.STOOL[1], t); k.ring(9, 4.5, 0.9, LAMP, 0.08); k.bubble('I was at the wax!', 9, 3.6, 3.6); for (const [c, x, y] of [[1, 3, 6], [2, 4.6, 7.6], [5, 14, 6.6]]) { const p = along(t, [0, 9 + (x - 9) * 0.12, 7.6], [1, 9 + (x - 9) * 0.12, 7.6], [2.6, x, y]); bird(k, c, p.x, p.y, t, { face: x < 9 ? -1 : 1, moving: p.moving }); } if (t > 3) k.tag('2 to 1: caged', 9, 8.8, { size: 4.4 }); } };
const verdict = (right: boolean): Picture => ({ view: [4, 0, 10], loop: 4, still: 1, draw(k, t) { room(k); bird(k, right ? 0 : 1, 9, 1.6, t, { look: [0, 1] }); for (let i = -3; i <= 3; i++) k.line(9 + i * 0.3, 0.4 + Math.abs(i) * 0.1, 9 + i * 0.3, 2.1, '#d8c9a8', 0.07); bird(k, 2, 7, 3.8, t, { name: '' }); bird(k, 5, 11, 3.8, t, { face: -1 }); k.tag(right ? 'It was them. The crew wins!' : 'Wrong bird: +1 strike', 9, 5, { size: 5, color: right ? '#a9f0c8' : '#ff8f7a' }); } });
const ends: Picture = { view: [0, 0, 16], loop: 4, still: 1, draw(k) { k.box(0, 0, 16, 9, '#2c2042'); k.say('The crew wins', 4, 1.2, { size: 4.8, color: '#a9f0c8' }); k.say('The cat wins', 12, 1.2, { size: 4.8, color: '#ff8f7a' }); k.line(8, 0.6, 8, 8.4, '#fff3', 0.06); bird(k, 1, 4, 3.4, 1); bird(k, 0, 12, 3.4, 1); [['Every letter', 'delivered'], ['Stool pigeon', 'caged']].forEach((r, i) => r.forEach((s, j) => k.say(s, 4, 5 + i * 1.8 + j * 0.75, { size: 3.6 }))); [['Too many', 'strikes'], ['The shift', 'runs out']].forEach((r, i) => r.forEach((s, j) => k.say(s, 12, 5 + i * 1.8 + j * 0.75, { size: 3.6 }))); } };

export function tutorial(s: G.Settings): Tutorial {
  const p = !!s.prints;
  return {
    goal: `You’re pigeons in a post office. One of you, chosen in secret, is the **stool pigeon**, sabotaging letters for the cat. Everyone else: **get ${s.quota} letters per pigeon delivered in ${s.time / 60} minutes, or cage the right bird.**`,
    controls: [['Walk', '[W] [A] [S] [D], arrows, or click'], ['Pick up, put down', 'Tap [Space]'], ['Work on a letter', 'Hold [Space]'], ['Wipe a tool', 'Hold [E]'], ['Stare at someone', '[1] to [8]'], ['Talk', '[Enter] to type, or [Z] [X] [C] [V] for quick calls'], ['Hide your role', '[Q]'], ['Stool pigeon only', '[F], then do a job or wipe'],
      ['Controller', 'Left stick walks, [A] picks up and works, [X] wipes, [LB] and [RB] pick a suspect, [RT] stares, the D-pad makes calls, [LT] hides your role, [Y] fouls'],
      ['Touch', 'Tap the room to walk, or use your left thumb. Buttons on the right do the work. Tap names to stare and your role to hide it']],
    chapters: [
      { title: 'The job', steps: [
        { title: 'A letter’s trip', text: `Take a letter from the tray on the left, get **three jobs** done on it, and send it out of the window on the right. Word comes back ${G.FLIGHT[0]} to ${G.FLIGHT[1]} seconds later about whether it arrived.`, picture: trip },
        { title: 'Pick one up', text: 'Stand by the tray and tap [Space]. The three icons over the letter say which tools it needs, in order. The lit one is next.', picture: tray },
        { title: 'Do the job', text: `Put the letter on the right table with [Space], then **hold** [Space] for about ${G.WORK} seconds. Let go or walk off and you start again.${p ? ' You leave a feather in your color on the tool.' : ''}`, picture: work },
        { title: 'Nobody does two in a row', text: 'Whoever did a letter’s last job can’t do its next one, so leave it on the table or carry it there and let someone else take over. You have to work together, which is what makes it easy to sabotage.', picture: swap },
      ] },
      { title: 'The sabotage', steps: [
        { title: 'Fouling a tool', text: `If you’re the stool pigeon, press [F], then finish a job or a wipe. It looks completely normal, but that tool is now fouled, and only you can see it. You can do it every ${s.cool} seconds.`, picture: foul },
        { title: 'The next letter is ruined', text: 'The next pigeon to use that tool ruins their letter without knowing. It carries on as normal, then the cat gets it: one strike. **The person who spoiled it is usually innocent.**', picture: caught },
        { title: 'Wiping', text: `Hold [E] at a table to wipe the tool. If it was fouled, it’s clean now, and **only you** find out. You can tell people, and they can choose whether to believe you. Wiping leaves no feather${p ? ', and removes the one that was there' : ''}.`, picture: wipe },
        ...(p ? [{ title: 'Read the feathers', text: 'Every letter the cat gets is filed along with whose feather was on each tool **just before** it was used. One of those tools was fouled, and whoever fouled it by working left that feather. A color that keeps turning up is suspicious. No feather means someone wiped, or nobody had used it yet.', picture: files }] : []),
      ] },
      { title: 'Catching them', steps: [
        { title: 'Stare', text: `Press someone’s number to stare at them. When more than half of the others stare at the same bird for ${G.HEAT} seconds, they go on the stool.`, picture: stare },
        { title: 'Vote with your feet', text: `Work stops for ${s.grill} seconds while you argue. Stand on the **left** to cage them, on the **right** to let them go. It takes at least 2 votes to cage, and more than those to let go. Whoever is on the stool can press a number to accuse someone else.`, picture: grill },
        { title: 'Right bird', text: 'Cage the stool pigeon and the crew wins immediately.', picture: verdict(true) },
        { title: 'Wrong bird', text: `Cage someone honest and it costs a strike. They sit out ${G.CAGED} seconds, but after that everyone knows they’re cleared.`, picture: verdict(false) },
        { title: 'How it ends', text: `The crew wins by delivering every letter or caging the stool pigeon. The stool pigeon wins at ${s.strikes} strikes, or if the shift ends with letters still to deliver.`, picture: ends },
      ] },
    ],
    tips: ['Say where you were and what you saw. Memory of who was at which table is your best evidence.', 'A pigeon who wipes a lot is either careful or fouling without leaving feathers.', `Let someone go and they can’t be put back on the stool for ${G.SPRUNG} seconds.`, 'As the stool pigeon, do plenty of honest work and let other people ruin the letters.', 'Letters already in the air when the shift ends still count.', 'Best with 5 or more.'],
  };
}
