// The one place that decides whether a key is for the game.

const FIELDS = 'input,select,textarea,dialog,[contenteditable=""],[contenteditable=true]';
/** Whether keys pressed on this belong to it: somewhere to type, or a button that Space and Enter press. */
export function busy(target: EventTarget | null, buttons = false) {
  const e = target as Element | null;
  return typeof e?.closest === 'function' && !!e.closest(buttons ? FIELDS : FIELDS + ',button');
}
/** Whether the game may act on a key. Shortcuts are the browser's, and so is everything while a dialog is up. `buttons` also takes it while a button has focus. */
export function playable(e: KeyboardEvent, buttons = false) {
  return !e.ctrlKey && !e.metaKey && !e.altKey && !e.isComposing && !busy(e.target, buttons) && !document.querySelector('dialog:modal');
}

/** Runs when nothing held can be trusted any more: the page was left, or a field took the keys. */
export function onLeave(run: () => void, signal: AbortSignal) {
  addEventListener('blur', run, { signal });
  document.addEventListener('visibilitychange', () => { if (document.hidden) run(); }, { signal });
  document.addEventListener('focusin', e => { if (busy(e.target, true)) run(); }, { signal });
  // Macs never say when a key held along with Command is let go.
  addEventListener('keyup', e => { if (e.key === 'Meta') run(); }, { signal });
}

/** What a key does, by its code. Returning false leaves the key to the browser as well. */
export type KeyMap = Record<string, (e: KeyboardEvent) => void | boolean>;
/** Runs something when a key goes down. `buttons` runs it while a button has focus, `repeat` while it is held. */
export function onKey(signal: AbortSignal, map: KeyMap, o: { buttons?: boolean; repeat?: boolean } = {}) {
  addEventListener('keydown', e => {
    if (!Object.hasOwn(map, e.code) || e.repeat && !o.repeat || !playable(e, o.buttons)) return;
    if (map[e.code](e) !== false) e.preventDefault();
  }, { signal });
}
