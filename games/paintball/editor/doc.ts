// The level being edited and what is selected, every change to them as a pure step, and undo. Knows nothing of the page.
// A step never changes a level in place: it makes a new one sharing every piece it didn't touch, so undo is a list of them.
import { spin } from '../kit.ts';
import type { Level, Placed } from '../level.ts';
import { pieceOf, type Piece } from '../pieces/index.ts';
import { tidyKeys } from './text.ts';

/** `sel` are places in `level.pieces`, in order. */
export type Doc = { level: Level; sel: number[] };
export type Settings = Omit<Level, 'pieces'>;

const known = (id: string): Piece | undefined => { try { return pieceOf(id); } catch { return undefined; } };
/** Rounds away the dust that sums leave, so files say 25.7 and not 25.700000000000003. */
export const round = (n: number, to = 1000) => Math.round(n * to) / to + 0;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A piece as the files have it: `turn`, `y` and `set` only when they say something, and only fields that differ from the piece's own. */
export function tidy(p: Placed): Placed {
  const q = known(p.piece), set: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(p.set ?? {})) if (v !== undefined && !(q?.fields[k] && same(q.fields[k].is, v))) set[k] = v;
  const turn = (((p.turn ?? 0) % 4) + 4) % 4;
  return tidyKeys({ piece: p.piece, x: round(p.x), z: round(p.z), y: p.y === undefined ? undefined : round(p.y), turn: turn || undefined, set: Object.keys(set).length ? set : undefined });
}
/** What a field of a placed piece is, whether set or not. */
export function valueOf(p: Placed, key: string): unknown {
  return p.set && key in p.set ? p.set[key] : known(p.piece)?.fields[key]?.is;
}

const put = (d: Doc, pieces: Placed[], sel = d.sel): Doc => ({ level: { ...d.level, pieces }, sel });
/** Changes some pieces. One that comes out the same stays the same object, and if none changed, so does the doc, so History sees there is no step. */
function map(d: Doc, at: number[], f: (p: Placed, i: number) => Placed): Doc {
  const s = new Set(at);
  let changed = false;
  const pieces = d.level.pieces.map((p, i) => { if (!s.has(i)) return p; const q = tidy(f(p, i)); if (same(q, p)) return p; changed = true; return q; });
  return changed ? put(d, pieces) : d;
}

export const select = (d: Doc, sel: number[]): Doc => ({ ...d, sel: [...new Set(sel)].filter(i => i >= 0 && i < d.level.pieces.length).sort((a, b) => a - b) });
/** Adds pieces at the end and selects them. */
export const add = (d: Doc, ...ps: Placed[]): Doc => put(d, [...d.level.pieces, ...ps.map(tidy)], ps.map((_, i) => d.level.pieces.length + i));
export const move = (d: Doc, at: number[], dx: number, dz: number): Doc => map(d, at, p => ({ ...p, x: p.x + dx, z: p.z + dz }));
export const moveTo = (d: Doc, i: number, x: number, z: number): Doc => map(d, [i], p => ({ ...p, x, z }));
/** Quarter turns clockwise, as seen from above. More than one piece turn together about their middle, kept on whole metres if any of them digs. */
export function turn(d: Doc, at: number[], by = 1): Doc {
  if (at.length < 2) return map(d, at, p => ({ ...p, turn: (p.turn ?? 0) + by }));
  const ps = at.map(i => d.level.pieces[i]), whole = ps.some(p => known(p.piece)?.digs);
  const mid = (k: 'x' | 'z') => { const v = ps.map(p => p[k]), m = (Math.min(...v) + Math.max(...v)) / 2; return whole ? Math.round(m) : m; };
  const cx = mid('x'), cz = mid('z'), q = ((by % 4) + 4) % 4;
  return map(d, at, p => { const [x, z] = spin(p.x - cx, p.z - cz, q); return { ...p, x: cx + x, z: cz + z, turn: (p.turn ?? 0) + by }; });
}
/** Puts pieces where they started from, moved over and up. Only a move up gives one a height, and what digs keeps to the ground. */
export function carry(d: Doc, starts: { i: number; x: number; z: number; y: number | undefined; on: number; digs: boolean }[], dx: number, dz: number, up: number): Doc {
  const by = new Map(starts.map(s => [s.i, s]));
  return map(d, [...by.keys()], (p, i) => { const s = by.get(i)!; return { ...p, x: s.x + dx, z: s.z + dz, y: up && !s.digs ? s.on + up : s.y }; });
}
/** `undefined` puts it back on whatever is under it. */
export const setY = (d: Doc, at: number[], y: number | undefined): Doc => map(d, at, p => ({ ...p, y }));
/** `undefined` puts the field back as the piece has it. */
export const setField = (d: Doc, at: number[], key: string, v: unknown): Doc => map(d, at, p => ({ ...p, set: { ...p.set, [key]: v } }));
export const remove = (d: Doc, at: number[]): Doc => { const s = new Set(at); return put(d, d.level.pieces.filter((_, i) => !s.has(i)), []); };
/** Copies them, moved over a little, and selects the copies. */
export const duplicate = (d: Doc, at: number[], dx = 1, dz = 1): Doc => add(d, ...at.map(i => ({ ...d.level.pieces[i], x: d.level.pieces[i].x + dx, z: d.level.pieces[i].z + dz })));
/** Moves one piece to another place in the list. The selection follows it. */
export function reorder(d: Doc, from: number, to: number): Doc {
  const ps = [...d.level.pieces], n = ps.length;
  to = Math.max(0, Math.min(n - 1, to));
  if (from === to || from < 0 || from >= n) return d;
  const [p] = ps.splice(from, 1);
  ps.splice(to, 0, p);
  const where = (i: number) => (i === from ? to : from < to && i > from && i <= to ? i - 1 : from > to && i >= to && i < from ? i + 1 : i);
  return put(d, ps, d.sel.map(where).sort((a, b) => a - b));
}
/** Changes the level's own settings. A key given as `undefined` is left out of the file. */
export function settle(d: Doc, patch: Partial<Settings>): Doc {
  if (Object.entries(patch).every(([k, v]) => same(v, d.level[k as keyof Settings]))) return d;
  const level = { ...d.level, ...patch };
  for (const k of Object.keys(patch) as (keyof Settings)[]) if (patch[k] === undefined) delete level[k];
  if (level.palette && !Object.keys(level.palette).length) delete level.palette;
  return { ...d, level };
}
/** A level with nothing on it but its hill. */
export const blank = (name = 'New level', w = 80, d = 80): Level => ({ name, w, d, surroundings: 'valley', pieces: [{ piece: 'hill-zone', x: 0, z: 0 }] });

/** Undo and redo over whole docs. Steps that share a key one after another are one step, until `seal`, so a drag or a slider is undone at once. */
export class History {
  now: Doc;
  private past: Doc[] = [];
  private future: Doc[] = [];
  private key: string | null = null;
  private limit: number;
  constructor(now: Doc, limit = 300) { this.now = now; this.limit = limit; }
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
  /** Makes a change. Nothing is remembered if nothing changed. */
  apply(f: (d: Doc) => Doc, key?: string) {
    const next = f(this.now);
    if (next === this.now || (next.level === this.now.level && same(next.sel, this.now.sel))) return;
    if (next.level === this.now.level) { this.now = next; this.key = null; return; } // only the selection: not a step of its own
    if (!key || key !== this.key) { this.past.push(this.now); if (this.past.length > this.limit) this.past.shift(); }
    this.future = [];
    this.now = next; this.key = key ?? null;
  }
  /** The next change, even with the same key, is a step of its own. */
  seal() { this.key = null; }
  /** Takes back the step just made with this key, as if it never was. */
  drop(key: string) { if (this.key !== key) return; this.now = this.past.pop()!; this.key = null; }
  undo() { const d = this.past.pop(); if (!d) return; this.future.push(this.now); this.now = d; this.key = null; }
  redo() { const d = this.future.pop(); if (!d) return; this.past.push(this.now); this.now = d; this.key = null; }
  /** Starts again from this doc, forgetting what came before. */
  reset(d: Doc) { this.now = d; this.past = []; this.future = []; this.key = null; }
}
