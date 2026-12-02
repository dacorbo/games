import * as G from './rules.ts';
import * as I from './items.ts';
import { along, type Kit, type Picture, type Tutorial } from '../../shared/client/tutorial.ts';

// Seen from above, on the farm and in the mine.
const VIEW: Picture['view'] = [0, 0, 16];
function ground(k: Kit, a: string, b: string) { for (let x = 0; x < 16; x++) for (let y = 0; y < 9; y++) { k.g.fillStyle = (x + y) % 2 ? a : b; k.g.fillRect(x, y, 1, 1); } }
function inmate(k: Kit, x: number, y: number) {
  const { g } = k;
  g.fillStyle = '#00000033'; g.fillRect(x - 0.42, y - 0.3, 0.9, 0.7);
  g.fillStyle = '#f08a24'; g.fillRect(x - 0.4, y - 0.25, 0.8, 0.5);
  g.fillStyle = '#e8b58f'; g.fillRect(x - 0.25, y - 0.25, 0.5, 0.5);
  g.fillStyle = '#6b4a2f'; g.fillRect(x - 0.27, y - 0.27, 0.54, 0.2);
}
const farm: Picture = { view: VIEW, loop: 4, still: 2.5, draw(k, t) {
  ground(k, '#7a6a4f', '#73634a');
  const { g } = k, cut = Math.floor(Math.max(0, t - 0.8) / 0.6);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) {
    const x = 4 + i * 1.6, y = 2.5 + j * 1.6, gone = j === 1 && i < cut;
    g.fillStyle = '#5b3f26'; g.fillRect(x - 0.65, y - 0.65, 1.3, 1.3);
    g.fillStyle = gone ? '#7fb24d' : '#d9b44a'; for (let s = 0; s < 4; s++) g.fillRect(x - 0.5 + s * 0.3, y - (gone ? 0.15 : 0.5), 0.12, gone ? 0.3 : 1);
  }
  const at = along(Math.min(t / 4, 1), [0, 2, 4.1], [1, 13, 4.1]);
  inmate(k, at.x, at.y + 1.2);
  if (cut > 0) k.say(`+${I.HARVEST.wheat} wheat`, at.x, at.y - 0.4, { color: '#8ef06a', size: 5 });
  k.key('Click', 3, 8.2, (t * 2) % 1 < 0.3);
} };
const mine: Picture = { view: VIEW, loop: 3, still: 2, draw(k, t) {
  ground(k, '#6c6f73', '#65686c');
  const { g } = k;
  for (let i = 0; i < 6; i++) { const x = 3 + i * 2, iron = i % 3 === 2, gone = i === 2 && t > 2; g.fillStyle = '#7d8288'; g.fillRect(x - 0.8, 1, 1.6, 1.6); if (!gone) { g.fillStyle = iron ? '#d8a06a' : '#1e1e1e'; g.fillRect(x - 0.5, 1.3, 0.4, 0.3); g.fillRect(x + 0.1, 1.9, 0.4, 0.3); } }
  inmate(k, 7, 4);
  g.fillStyle = '#1c1e22cc'; g.fillRect(5, 5.2, 4, 0.5); g.fillStyle = '#f0b429'; g.fillRect(5, 5.2, 4 * Math.min(1, t / 2), 0.5);
  k.say(t > 2 ? '+1 coal' : 'Hold to mine', 7, 6.6, { size: 4.5, color: t > 2 ? '#8ef06a' : '#fff' });
} };
const line: Picture = { view: VIEW, loop: 3, still: 1.5, draw(k, t) {
  ground(k, '#9c9c9c', '#949494');
  const { g } = k;
  g.fillStyle = '#e0302a'; g.fillRect(6, 0, 0.3, 9);
  const at = along(Math.min(t / 1.5, 1), [0, 3, 4.5], [1, 8, 4.5]);
  inmate(k, at.x, at.y);
  for (const y of [2.5, 6.5]) { g.fillStyle = '#56626d'; g.fillRect(11.6, y - 0.25, 0.8, 0.5); g.fillStyle = '#2f4a6b'; g.fillRect(11.75, y - 0.27, 0.5, 0.3); }
  if (t > 1.2) k.say('!', 12, 1.4, { color: '#ff3b2f', size: 9 });
  k.say('Keep out!', 4, 8, { size: 4 });
} };

export const tutorial = (s: G.Settings): Tutorial => ({
  goal: 'Make money, buy your way through the keycard doors, fight past the guards, beat the Warden for the escape key, then get through town to the getaway car.',
  controls: [
    ['Keyboard and mouse', '[W] [A] [S] [D] to move, the mouse to look, click to use what you hold, [1]–[9] or the wheel to pick, [E] for your inventory, [Space] to jump, [V] to change the view'],
    ['Controller', 'Left stick to move, right stick to look, [RT] to use, [LT] to wear or eat, [LB] [RB] to pick, [Y] for your inventory, [A] to jump. In a menu the stick moves, [A] chooses and [B] closes'],
    ['Touch', 'Drag on the left to move and on the right to look. Tap a slot to hold it, then Use, Wear, Jump or Bag'],
  ],
  chapters: [{ title: 'Making money', steps: [
    { title: 'Farm', text: `You start with a **hoe**. Click ripe (gold) wheat in the Farm to harvest it. The **Trader** in the hall pays $1 for 16 wheat and $1 for 32 seeds${s.pay > 1 ? ` (×${s.pay} in this match)` : ''}.`, picture: farm },
    { title: 'Mine and smelt', text: 'Buy a **wooden pickaxe** ($100) for coal ($2), then a **stone pickaxe** ($200) for iron ore ($4). Click a **furnace** in the Smelter room holding iron ore: each one becomes an iron ingot ($8).', picture: mine },
  ] }, { title: 'Getting out', steps: [
    { title: 'Keycards and the red line', text: '**Keycard 1** ($50, Chill room) opens the No Guards room, which sells **Keycard 2** ($300). Next door is **Keycard 3** ($500), for the No Escape Zone. Past its **red line**, the guards attack.', picture: line },
    { title: 'The Warden', text: 'The **Angry Man** in the Chill room trades iron ingots for the **aggressive sword** (10) and armor (5 a piece). The sword knocks out a guard in 4 hits. Beat the Warden, who fights without his guards, for the **escape key**, and go out his door into town.', picture: farm },
    { title: 'Town', text: 'In town the **police** chase anyone in a jumpsuit back to the Hall. Buy a **disguise** ($75) and right click to put it on. **Mechanic Mo** sells car keys ($150) and gas ($50): click the **getaway car** with both to drive away and win.', picture: line },
  ] }],
  tips: [
    'Open your inventory ([E], Y or Bag). Choose an item, then a slot, to move it onto your hotbar.',
    'A wooden pickaxe can’t mine iron, and it is slow. Save up for the stone one.',
    'Your inventory can fill up: sell something, and whatever is smelting waits for room.',
    'Smelting takes a while. Put your iron ore in, then go farm or mine while it cooks.',
    'If you get knocked out, you wake up in the hall and keep everything you had.',
  ],
});
