// Which of the page's panels are folded away, kept in this browser.
const KEY = 'paintball-editor-panels';
export type Panels = Record<string, boolean>;
export function folded(): Panels { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } }
export function keepFolded(id: string, shut: boolean) { try { localStorage.setItem(KEY, JSON.stringify({ ...folded(), [id]: shut })); } catch { /* private window, or full */ } }
