// Which of the page's panels are folded away, kept in this browser.
const KEY = 'paintball-editor-panels';
export type Panels = Record<string, boolean>;
/** On a tablet the objects start folded, and the settings too if it is held upright, to leave room for the view. */
const start = (): Panels => (matchMedia('(pointer: coarse)').matches ? { left: true, right: innerWidth <= 1000 } : {});
export function folded(): Panels { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return { ...start(), ...(v && typeof v === 'object' ? v : {}) }; } catch { return start(); } }
export function keepFolded(id: string, shut: boolean) { try { localStorage.setItem(KEY, JSON.stringify({ ...folded(), [id]: shut })); } catch { /* private window, or full */ } }
