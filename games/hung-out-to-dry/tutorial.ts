import * as G from './rules.ts';
import { backdrop, biplane, ring, trailing, wash } from './sketch.ts';
import { plural } from '../../kit/format.ts';
import type { Picture, Tutorial } from '../../shared/client/tutorial.ts';

const VIEW: Picture['view'] = [0, 0, 160];
const fill: Picture = { view: VIEW, loop: 4, still: 2, draw({ g }, t) {
  backdrop(g);
  g.beginPath(); g.moveTo(40, 33); g.lineTo(140, 33); g.lineWidth = 0.6; g.strokeStyle = '#fff3dc'; g.stroke();
  const x = 10 + t * 40;
  for (let i = 0; i < 4; i++) if (x < 52 + i * 24) wash(g, i, 52 + i * 24, 33, i, 1.2, 0);
  trailing(g, x - 12, 36, Math.max(0, Math.min(4, Math.floor((x - 28) / 24))), t); biplane(g, x, 36, 0);
} };
const cut: Picture = { view: VIEW, loop: 3, still: 1.8, draw(k, t) {
  backdrop(k.g);
  const x = 80 + t * 18, y = 5 + t * 32, done = t > 1.15;
  trailing(k.g, x - 12, 34, done ? 2 : 6, t); biplane(k.g, x, 34, 1);
  if (done) for (let i = 0; i < 4; i++) wash(k.g, i, 66 - i * 9 + Math.sin(t * 3 + i) * 3, 38 + (t - 1.15) * 16 + i, i + 2, 0.9, Math.sin(t * 4 + i) * 0.5);
  biplane(k.g, 54 + t * 22, y, 0, 0.9);
  if (done && t < 2) k.say('Snip!', 80, 22, { color: '#ffe27a', size: 6 });
} };
const deliver: Picture = { view: VIEW, loop: 3.4, still: 1, draw(k, t) {
  backdrop(k.g);
  const x = 20 + t * 44;
  trailing(k.g, x - 12, 42, x > 108 ? 0 : 5, t); ring(k.g, 110, 42); biplane(k.g, x, 42, 0);
  if (x > 108) k.say('+5', 110, 20, { color: '#ffe27a', size: 7 });
} };
const roll: Picture = { view: VIEW, loop: 2.4, still: 0.9, draw(k, t) {
  backdrop(k.g);
  const turn = Math.max(0, Math.min(1, (t - 0.7) / 0.6)), s = Math.cos(turn * Math.PI * 2);
  k.g.save(); k.g.translate(100, 40); k.g.scale(1, Math.abs(s) < 0.1 ? 0.1 : s); biplane(k.g, 0, 0, 1); k.g.restore();
  biplane(k.g, 24, 44, 0); k.g.fillStyle = '#d9a45c'; k.g.fillRect(38 + t * 70, 41, 6, 1.4);
  k.key('E', 100, 70, t > 0.6 && t < 1);
} };
export const tutorial = (s: G.Settings): Tutorial => ({
  goal: `Deliver the most laundry in ${plural(s.minutes, 'minute')}.`,
  controls: [
    ['Keyboard', '[W] [A] [S] [D] or arrows steer, [Shift] boosts, [Space] fires a clothespin, [Q] or [E] rolls. [I] inverts up and down, [T] steers with the mouse'],
    ['Controller', 'Left stick steers, [A] or [RT] boosts, [X] fires, [LB] or [RB] rolls, Menu inverts up and down'],
    ['Touch', 'Drag on the left to steer, with Boost, Pin and Roll on the right'],
  ],
  chapters: [{ title: 'How it works', steps: [
    { title: 'Fill your line', text: 'Fly along the washing lines to take what hangs on them. **More laundry makes you slower and wider.**', picture: fill },
    { title: 'Cut theirs', text: 'Fly your wing through someone’s line, or fire a clothespin at it. Everything behind the cut falls, and anyone can catch it.', picture: cut },
    { title: 'Deliver', text: `Fly through the **hoop** to score everything you trail. It moves every ${G.STAY} seconds, and says where to ${G.WARN} seconds before.`, picture: deliver },
    { title: 'Roll', text: 'Pins pass by while you roll. Crashing drops your whole line.', picture: roll },
  ] }],
  tips: ['Cut near the front of a line and more of it falls.', 'Turn the same way as whoever is behind you and your line swings wide of them.', 'What lands in the sea or on the ground is soon gone, so dive for it.'],
});
