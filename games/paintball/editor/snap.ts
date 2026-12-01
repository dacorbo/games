// How finely pieces move.
import { round } from './doc.ts';
import { known, type Editor } from './store.ts';

/** How finely a set of pieces moves: whole metres if any of them digs, a tenth otherwise, and freely with Alt. */
export function stepFor(ed: Editor, at: number[], free = false) { return free ? 0.01 : at.some(i => known(ed.level.pieces[i]?.piece)?.digs) ? 1 : 0.1; }
export const snap = (v: number, step: number) => round(Math.round(v / step) * step);
