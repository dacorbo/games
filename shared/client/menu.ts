import { padReader, steps } from './pad.ts';

const read = padReader(), FIRST = 0.4, NEXT = 0.14; // seconds before a held direction repeats
let dir = '', again = 0;

/** Moves around the lobby and result screens with a controller. Call once a frame. */
export function menu(now: number) {
  const p = read(), { screen, phase } = document.body.dataset;
  if (!p || (screen !== 'lobby' && phase !== 'ended')) { dir = ''; return; }
  if (screen === 'lobby' && p.right.y) document.getElementById('lobby')!.scrollTop += p.right.y * 18;
  const { dx, dy } = steps(p), want = dx || dy ? `${dx},${dy}` : '';
  const step = !!want && (want !== dir || now >= again);
  if (step) again = now + (want === dir ? NEXT : FIRST);
  dir = want;
  const dialog = document.querySelector<HTMLDialogElement>('dialog[open]');
  const spots = [...document.querySelectorAll<HTMLButtonElement | HTMLSelectElement>(dialog ? 'dialog[open] button' : '#handover, #shelf button, #setup button, #setup select, #endbtns button')]
    .filter(e => !e.disabled && e.getClientRects().length);
  const at = spots.find(e => e === document.activeElement);
  if (dialog && p.hit('B')) { dialog.close(); return; }
  if (p.hit('B')) { const back = document.getElementById('change'); if (spots.some(e => e === back)) back!.click(); return; }
  if (!at) {
    if (step || p.hit('A')) (spots.find(e => e.classList.contains('go')) ?? spots.find(e => e.id !== 'handover'))?.focus();
    return;
  }
  if (step) {
    // Dead ahead beats off to the side.
    const mid = (e: Element) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
    const from = mid(at);
    let best: HTMLElement | null = null, bestD = Infinity;
    for (const e of spots) {
      const to = mid(e), x = to.x - from.x, y = to.y - from.y, [ahead, aside] = dy ? [y * dy, Math.abs(x)] : [x * dx, Math.abs(y)];
      if (e !== at && ahead > 4 && ahead + aside * 2 < bestD) { best = e; bestD = ahead + aside * 2; }
    }
    best?.focus();
  }
  if (at instanceof HTMLSelectElement) {
    const by = +p.hit('A', 'RB') - +p.hit('LB');
    if (by) { at.selectedIndex = (at.selectedIndex + by + at.length) % at.length; at.dispatchEvent(new Event('change')); }
  } else if (p.hit('A')) at.click();
}
