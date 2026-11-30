// Touch controls: sticks and buttons drawn on the page, read once a tick.

let using = matchMedia('(pointer: coarse)').matches;
const show = () => document.body.classList.toggle('touch', using);
const use = (on: boolean) => { if (using !== on) { using = on; show(); } };
show();
/** Whether a finger, rather than the keyboard or mouse, was used last. */
export const usingTouch = () => using;
addEventListener('pointerdown', e => use(e.pointerType === 'touch'), true);
addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) use(false); }, true);
// Typing a name on the on-screen keyboard isn't playing with a keyboard.
addEventListener('keydown', e => { if (!(e.target instanceof Element && e.target.closest('input,select'))) use(false); }, true);

const REACH = 48, DEAD = 12; // how far a stick's knob travels, and how far before it counts, in page pixels

/** Follows one finger at a time on an element. `end` is told whether the finger was lifted rather than taken away by the system. */
function follow(zone: HTMLElement, signal: AbortSignal, on: { start: (e: PointerEvent) => void; move?: (e: PointerEvent) => void; end: (lifted: boolean) => void }) {
  let finger: number | null = null;
  const end = (lifted: boolean) => { if (finger === null) return; finger = null; zone.classList.remove('held'); on.end(lifted); };
  // Keeps iOS from scrolling, zooming or selecting under the finger.
  zone.addEventListener('touchstart', e => e.preventDefault(), { passive: false, signal });
  zone.addEventListener('contextmenu', e => e.preventDefault(), { signal });
  zone.addEventListener('pointerdown', e => {
    if (finger !== null) return;
    finger = e.pointerId; zone.classList.add('held');
    try { zone.setPointerCapture(finger); } catch { /* already lifted */ }
    on.start(e);
  }, { signal });
  zone.addEventListener('pointermove', e => { if (e.pointerId === finger) on.move?.(e); }, { signal });
  zone.addEventListener('pointerup', e => { if (e.pointerId === finger) end(true); }, { signal });
  for (const t of ['pointercancel', 'lostpointercapture'] as const) zone.addEventListener(t, e => { if (e.pointerId === finger) end(false); }, { signal });
  addEventListener('blur', () => end(false), { signal });
  document.addEventListener('visibilitychange', () => { if (document.hidden) end(false); }, { signal });
}

/**
 * A stick that centers wherever the finger lands in the zone.
 * `release` runs when the finger lifts, unless it was dragged out and back to the center to call it off.
 */
export function touchStick(zone: HTMLElement, signal: AbortSignal, release?: () => void) {
  const base = document.createElement('i'), knob = document.createElement('b');
  base.className = 'stick'; base.append(knob); zone.append(base);
  let from = { x: 0, y: 0 }, at = { x: 0, y: 0 }, pushed = false;
  const place = () => {
    const n = Math.hypot(at.x, at.y), k = n > REACH ? REACH / n : 1;
    knob.style.translate = `${at.x * k}px ${at.y * k}px`;
  };
  const out = () => Math.hypot(at.x, at.y) >= DEAD;
  follow(zone, signal, {
    start: e => {
      const r = zone.getBoundingClientRect();
      from = { x: e.clientX, y: e.clientY }; at = { x: 0, y: 0 }; pushed = false;
      base.style.translate = `${e.clientX - r.left - r.width / 2}px ${e.clientY - r.top - r.height / 2}px`;
      place();
    },
    move: e => { at = { x: e.clientX - from.x, y: e.clientY - from.y }; pushed ||= out(); place(); },
    end: lifted => {
      const fire = lifted && (out() || !pushed);
      at = { x: 0, y: 0 }; base.style.translate = ''; place();
      if (fire) release?.();
    },
  });
  /** Where it is pushed, at most 1 long. Zero near the center. */
  return () => { const n = Math.hypot(at.x, at.y), k = 1 / Math.max(n, REACH); return out() ? { x: at.x * k, y: at.y * k } : { x: 0, y: 0 }; };
}

/** A held button. A tap shorter than one tick still counts. */
export function touchButton(zone: HTMLElement, signal: AbortSignal) {
  let held = false, tapped = false;
  follow(zone, signal, { start: () => { held = tapped = true; }, end: () => { held = false; } });
  return () => { const on = held || tapped; tapped = false; return on; };
}
