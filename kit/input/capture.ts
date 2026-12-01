// The mouse held by the game, hidden and kept off the page, as a look around or a steering stick needs.
export type Capture = ReturnType<typeof capture>;
/** Holds the mouse on `canvas`. `moved` is told how far it went, and `changed` runs when it is taken, let go or refused. */
export function capture(canvas: HTMLElement, o: { moved: (x: number, y: number) => void; changed: () => void }, signal: AbortSignal) {
  let asking = false, loose = false, at = 0, last = 0, lastAt = 0, refused: (() => void) | null = null;
  const locked = () => document.pointerLockElement === canvas;
  const free = () => { if (locked()) document.exitPointerLock(); };
  document.addEventListener('pointerlockchange', () => { asking = false; at = performance.now(); last = 0; if (signal.aborted) free(); else o.changed(); }, { signal });
  document.addEventListener('pointerlockerror', () => refused?.(), { signal });
  document.addEventListener('mousemove', e => {
    if (!locked()) return;
    // Some browsers send a wild jump after capturing the mouse, and now and then later. Real flicks build up.
    const now = performance.now(), n = Math.hypot(e.movementX, e.movementY), most = Math.min(3000, 500 + 3 * (now - lastAt < 120 ? last : 0));
    if (now - at < 60 || !Number.isFinite(n)) return;
    last = Math.min(n, most); lastAt = now;
    if (n <= most) o.moved(e.movementX, e.movementY);
  }, { signal });
  signal.addEventListener('abort', free);
  // Without the system's acceleration where that can be had. Old browsers answer only with events, new ones with both.
  function ask(raw: boolean) {
    let done = false;
    const failed = (e?: unknown) => {
      if (done) return;
      done = true;
      if (signal.aborted) return;
      if (raw && asking && !locked()) { ask(false); return; }
      refused = null; asking = false;
      // Refused outright, rather than for asking too soon after Esc.
      const name = (e as DOMException | undefined)?.name;
      if (name === 'NotSupportedError' || name === 'SecurityError' && !document.hasFocus() || name === 'WrongDocumentError') loose = true;
      o.changed();
    };
    try {
      const p = (raw ? canvas.requestPointerLock({ unadjustedMovement: true } as never) : canvas.requestPointerLock()) as unknown as Promise<void> | undefined;
      refused = p?.then ? null : () => failed();
      p?.then?.(() => { done = true; refused = null; at = performance.now(); if (signal.aborted) free(); }, failed);
    } catch (e) { failed(e); }
  }
  return {
    get locked() { return locked(); },
    /** This browser won't hold the mouse, so it has to be played from where it is on the page. */
    get loose() { return loose; },
    /** Call from a click or a key. */
    take() {
      if (locked() || asking || loose) return;
      if (!canvas.requestPointerLock) { loose = true; o.changed(); return; }
      asking = true; at = performance.now();
      ask(true);
    },
    free,
  };
}
