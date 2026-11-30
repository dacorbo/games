import { usingTouch } from '../../shared/client/touch.ts';

export type Point = { x: number; y: number };
/** Where on an element, in its own pixels (a canvas has more than the page does). */
export function pointIn(cv: HTMLCanvasElement, e: { clientX: number; clientY: number }): Point {
  const r = cv.getBoundingClientRect();
  return { x: (e.clientX - r.left) * (cv.width / r.width || 1), y: (e.clientY - r.top) * (cv.height / r.height || 1) };
}
/** Where the mouse is, on the page. Nothing until it moves, or once a finger or controller takes over. `moved` runs when it really moves. */
export function cursor(signal: AbortSignal, moved?: () => void) {
  let at: Point | null = null;
  addEventListener('pointermove', e => {
    if (e.pointerType === 'touch' || !e.movementX && !e.movementY) return;
    at = { x: e.clientX, y: e.clientY };
    moved?.();
  }, { signal });
  return {
    page: () => at,
    /** In a canvas's own pixels. */
    on: (cv: HTMLCanvasElement) => at && pointIn(cv, { clientX: at.x, clientY: at.y }),
    clear() { at = null; },
  };
}
/**
 * Parts of an element that act as touch buttons, for screens with no room for real ones. `part` is told how far across and down
 * the finger landed, 0 to 1, and names what is there or says nothing. Use what `areas` gives back as a `touch` source.
 */
export function areas(zone: HTMLElement, signal: AbortSignal, part: (x: number, y: number) => string | null) {
  const fingers = new Map<number, string>(), taps = new Set<string>();
  // Keeps iOS from selecting text or showing its magnifier under a held finger.
  zone.addEventListener('touchstart', e => { if (e.cancelable) e.preventDefault(); }, { passive: false, signal });
  zone.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch') return;
    const r = zone.getBoundingClientRect(), name = part((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
    if (name) { fingers.set(e.pointerId, name); taps.add(name); }
  }, { signal });
  for (const t of ['pointerup', 'pointercancel'] as const) addEventListener(t, e => fingers.delete(e.pointerId), { signal });
  const clear = () => { fingers.clear(); taps.clear(); };
  addEventListener('blur', clear, { signal });
  document.addEventListener('visibilitychange', () => { if (document.hidden) clear(); }, { signal });
  /** Whether that part is under a finger, or was tapped since it was last asked about. */
  return (name: string) => () => { const tapped = taps.delete(name); return usingTouch() && (tapped || [...fingers.values()].includes(name)); };
}
