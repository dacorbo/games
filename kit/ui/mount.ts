import './style.css';
import { render, type ComponentChild } from 'preact';
import { el, same, show } from './dom.ts';

const KEY = '[data-focus]';
/**
 * A Preact part of the page. `draw` turns plain data into elements, and only runs when the data has changed. Keep functions out
 * of the data: they don't count as a change, so `draw` should reach for them itself. It is gone when the game leaves the screen.
 */
export function mount<D>(into: HTMLElement, signal: AbortSignal, draw: (data: D) => ComponentChild, o: { cls?: string; tag?: keyof HTMLElementTagNameMap } = {}) {
  const root = el(o.tag ?? 'div', o.cls);
  let key: string | null = null;
  into.append(root);
  function put(v: ComponentChild) {
    const at = document.activeElement as HTMLElement | null, had = !!at && at !== root && root.contains(at), name = at?.dataset?.focus;
    render(v, root);
    if (!had || document.activeElement === at) return;
    // Moving an element drops its focus. One that was replaced passes it to whichever has the same data-focus.
    const to = at.isConnected ? at : [...root.querySelectorAll<HTMLElement>(KEY)].find(e => e.dataset.focus === name);
    to?.focus({ preventScroll: true });
  }
  signal.addEventListener('abort', () => { render(null, root); root.remove(); }, { once: true });
  return {
    root: root as HTMLElement,
    /** Draws, if this differs from last time. Says whether it did. Nothing hides it. */
    show(data: D | null) {
      if (signal.aborted) return false;
      show(root, data !== null);
      if (data === null) return false;
      const k = same(data);
      if (k === key) return false;
      key = k;
      put(draw(data));
      return true;
    },
    /** Draws the same data again, when something `draw` reads that isn't in the data has changed. */
    stale() { key = null; },
  };
}
