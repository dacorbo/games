const asked = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
/** Whether whoever is playing has asked for less motion. Ask each time: they can change their mind mid-match. */
export const still = () => !!asked?.matches;
/** Runs when they do, for anything drawn only once. */
export function onMotion(run: (still: boolean) => void, signal: AbortSignal) {
  asked?.addEventListener('change', () => run(still()), { signal });
}
