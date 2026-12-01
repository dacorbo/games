import { nextSpot, reachable, stepping } from '../../kit/input/focus.ts';
import { padReader, steps } from './pad.ts';

const read = padReader(), stepped = stepping();

/** Moves around the lobby and result screens with a controller. Call once a frame. */
export function menu(now: number) {
  const p = read(), { screen, phase } = document.body.dataset;
  // Every other button plays the game, where there is one.
  if (p?.hit('menu')) document.getElementById('reload')?.click();
  // A game that didn't load has nothing to play, only a button to try again.
  const stuck = screen === 'game' && phase === 'match' && !!document.querySelector('#stage :is(.loading, .pb-load) button');
  if (!p || (screen !== 'lobby' && phase !== 'ended' && !stuck)) { stepped(0, 0, now); return; }
  if (screen === 'lobby' && p.right.y) document.getElementById('lobby')!.scrollTop += p.right.y * 18;
  const { dx, dy } = steps(p), step = stepped(dx, dy, now);
  const dialog = document.querySelector<HTMLDialogElement>('dialog[open]');
  const spots = reachable(document.querySelectorAll<HTMLButtonElement | HTMLSelectElement | HTMLInputElement>(dialog ? 'dialog[open] :is(button, input)' : stuck ? '#stage :is(.loading, .pb-load) button' : '#update button, #handover, #call, #mic, #hangup, #sound, #shelf button, #setup button, #setup select, #endbtns button'));
  const at = spots.find(e => e === document.activeElement);
  if (dialog && p.hit('B')) { dialog.close(); return; }
  if (p.hit('B')) { const back = document.getElementById('change'); if (spots.some(e => e === back)) back!.click(); return; }
  if (!at) {
    if (step || p.hit('A')) (spots.find(e => e.classList.contains('go')) ?? spots.find(e => !['handover', 'reload', 'sound', 'call', 'mic', 'hangup'].includes(e.id)))?.focus();
    return;
  }
  if (at instanceof HTMLInputElement) {
    const by = +p.hit('RB') - +p.hit('LB') || (step ? dx : 0);
    if (by) { at.valueAsNumber += by * 5; for (const type of ['input', 'change']) at.dispatchEvent(new Event(type, { bubbles: true })); }
    if (by || dx) return;
  }
  if (step) nextSpot(spots, at, dx, dy)?.focus();
  if (at instanceof HTMLSelectElement) {
    const by = +p.hit('A', 'RB') - +p.hit('LB');
    if (by) { at.selectedIndex = (at.selectedIndex + by + at.length) % at.length; at.dispatchEvent(new Event('change')); }
  } else if (p.hit('A')) at.click();
}
