// Fingers: whether the editor is laid out for them, and what two of them on a view do. A pen counts as a finger, as an iPad's Pencil does.
import type { Pt } from './pointing.ts';

export const byTouch = (e: { pointerType: string }) => e.pointerType === 'touch' || e.pointerType === 'pen';
/** How far a finger may stray and still be tapping, and how near a thing it must land, in pixels. */
export const SLOP = 10, NEARBY = 14;

/** Puts `pe-touch` on the page while fingers are used. A key doesn't end it, as an iPad may have a keyboard; a mouse's button does. `off` is told then. */
export function watchTouch(box: HTMLElement, off: () => void) {
  const set = (on: boolean) => { if (box.classList.contains('pe-touch') !== on) { box.classList.toggle('pe-touch', on); if (!on) off(); } };
  set(matchMedia('(pointer: coarse)').matches);
  addEventListener('pointerdown', e => set(byTouch(e)), true);
  // Safari zooms the page unless told not to.
  for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, e => e.preventDefault(), { passive: false });
  // It also scrolls the page to keep a box above its keyboard, and leaves it there.
  box.addEventListener('focusout', () => setTimeout(() => { if (!document.activeElement?.matches('input, textarea, select')) scrollTo(0, 0); }, 50));
}

/** The fingers on a view. */
export class Fingers {
  private at = new Map<number, Pt>();
  /** Two have been down, so until all are lifted the first alone does nothing. */
  pinched = false;
  private lead = -1;
  get count() { return this.at.size; }
  down(id: number, p: Pt) { if (!this.at.size) { this.pinched = false; this.lead = id; } this.at.set(id, p); if (this.at.size > 1) this.pinched = true; }
  /** Whether this finger began it. */
  first(id: number) { return this.lead === id; }
  up(id: number) { this.at.delete(id); }
  /** How far the middle of the first two went, how many times further apart they are, and where their middle is now. Null unless two are down. */
  move(id: number, p: Pt): { dx: number; dy: number; by: number; at: Pt } | null {
    if (!this.at.has(id)) return null;
    const two = () => { const [a, b] = [...this.at.values()]; return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, far: Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])) }; };
    if (this.at.size < 2) { this.at.set(id, p); return null; }
    const was = two();
    this.at.set(id, p);
    const now = two();
    return { dx: now.x - was.x, dy: now.y - was.y, by: now.far / was.far, at: [now.x, now.y] };
  }
}
