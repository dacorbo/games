// Catching up with what came while a game was loading.
let on = false;
/** Whether what is being shown is old news: it changes what is there, but makes no sound, words or sparks. */
export const replaying = () => on;
function quietly(run: () => void) { const was = on; on = true; try { run(); } finally { on = was; } }
/** For something put off until later: it will be as quiet then as it would have been now. */
export const asNow = (run: () => void) => (on ? () => quietly(run) : run);
const LOUD = 3; // views, a tenth of a second
/** Shows each in turn, and only the last few as news. */
export function replay<T>(all: readonly T[], show: (it: T) => void) {
  all.forEach((it, i) => { if (i < all.length - LOUD) quietly(() => show(it)); else show(it); });
}
