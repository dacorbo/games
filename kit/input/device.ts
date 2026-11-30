import { usingPad } from '../../shared/client/pad.ts';
import { usingTouch } from '../../shared/client/touch.ts';

export type Device = 'keys' | 'pad' | 'touch';
/** What is being played with right now. The mouse counts as keys. */
export const device = (): Device => (usingPad() ? 'pad' : usingTouch() ? 'touch' : 'keys');
/** Picks by device. A controller or a finger without words of its own gets the keyboard's. */
export const forDevice = <T>(o: { keys: T; pad?: T; touch?: T }, d: Device = device()): T => o[d] ?? o.keys;
/** Runs now, and whenever someone switches between keyboard, controller and touch. */
export function onDevice(run: (d: Device) => void, signal: AbortSignal) {
  let was = device();
  run(was);
  // Both of those mark the body when they change.
  const eye = new MutationObserver(() => { const d = device(); if (d !== was) { was = d; run(d); } });
  eye.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  signal.addEventListener('abort', () => eye.disconnect());
}
