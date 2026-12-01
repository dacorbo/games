// The editor as it is now: the doc and its undo, the one shared build of it, what is on screen, and what is wrong. Everything on the page reads this and changes it through it.
import { faults, type Level, type Placed } from '../level.ts';
import { pieceOf, type Piece } from '../pieces/index.ts';
import { groundAt } from '../world.ts';
import { History, select, type Doc } from './doc.ts';
import { build, place, shapeOf, type Built, type Shape } from './shape.ts';
import type { Axis, Hands } from './hands.ts';
import type { Plan } from './seams.ts';
import { write } from './text.ts';

/** How the plan is cut: everything below `cut` is drawn, so walls show where it goes through them, under the next floor up (FLOOR in kit.ts). What is below `floor` is dimmed. Pieces are picked on the storeys their height reaches. */
export type Storey = 'under' | 'ground' | 'up' | 'top';
export const STOREYS: { id: Storey; name: string; key: string; cut: number; floor: number }[] = [
  { id: 'under', name: 'Underground', key: '1', cut: -0.4, floor: -Infinity },
  { id: 'ground', name: 'Ground', key: '2', cut: 2.5, floor: -Infinity },
  { id: 'up', name: 'Upstairs', key: '3', cut: 5.5, floor: 2.5 },
  { id: 'top', name: 'Roofs', key: '4', cut: Infinity, floor: -Infinity },
];
/** The storey shown. */
export const storeyOf = (s: Storey) => STOREYS.find(t => t.id === s)!;
const SAVE = 'paintball-editor';
export const known = (id: string): Piece | undefined => { try { return pieceOf(id); } catch { return undefined; } };

export class Editor {
  readonly history: History;
  /** The latest build. It may be of a level a moment older than `level`. */
  built: Built;
  storey: Storey = 'ground';
  /** The piece being put down from the palette, and how it is turned. */
  placing: { id: string; turn: number } | null = null;
  view = 'plan';
  /** As if Shift were held, for fingers: taps and marquees add to the selection, and pieces go on being put down. */
  adding = false;
  /** The one way a finger moves the selection, if it keeps to one. */
  axis: Axis | null = null;
  plan: Plan | null = null;
  /** What the keys do in the view shown. */
  hands: Hands | null = null;
  /** Pieces copied, as their lines. */
  clip: Placed[] = [];
  /** A word to show for a moment, such as what was pasted. */
  note = '';
  private noting = 0;
  private told = new Set<() => void>();
  private timer = 0;
  private first = 0;
  private saving = 0;
  private wrong: { level: Level; list: string[] } | null = null;

  constructor(level: Level) {
    this.history = new History({ level, sel: [] });
    this.built = build(level);
  }
  get doc() { return this.history.now; }
  get level() { return this.history.now.level; }
  get sel() { return this.history.now.sel; }
  /** Runs after anything changes. Gives back what stops it. */
  on(f: () => void) { this.told.add(f); return () => void this.told.delete(f); }
  /** Tells everyone something changed. */
  tell() { this.told.forEach(f => f()); }

  /** A step; see History.apply for `key`. */
  do(f: (d: Doc) => Doc, key?: string) {
    const was = this.level;
    this.history.apply(f, key);
    this.changed(was);
  }
  seal() { this.history.seal(); }
  undo() { const was = this.level; this.history.undo(); this.changed(was); }
  redo() { const was = this.level; this.history.redo(); this.changed(was); }
  cancel(key: string) { const was = this.level; this.history.drop(key); this.changed(was); }
  select(sel: number[]) { this.history.seal(); this.do(d => select(d, sel)); }
  /** Opens a whole level in place of this one. It can be undone. */
  load(level: Level) { this.history.seal(); this.do(() => ({ level, sel: [] })); this.history.seal(); this.plan?.fit(); }
  say(note: string) { this.note = note; clearTimeout(this.noting); this.noting = setTimeout(() => { this.note = ''; this.tell(); }, 4000) as unknown as number; this.tell(); }
  set(o: Partial<Pick<Editor, 'storey' | 'placing' | 'view' | 'adding' | 'axis'>>) { Object.assign(this, o); this.tell(); }

  private changed(was: Level) {
    if (this.level !== was) {
      // One build for everybody, soon after the changes stop, and at least every quarter second while they don't.
      const now = performance.now();
      if (!this.timer) this.first = now;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.rebuild(), now - this.first > 250 ? 0 : 60) as unknown as number;
      clearTimeout(this.saving);
      this.saving = setTimeout(() => save(this.level), 400) as unknown as number;
    }
    this.tell();
  }
  /** Builds now. */
  rebuild() {
    clearTimeout(this.timer); this.timer = 0;
    if (this.built.level !== this.level) { this.built = build(this.level); this.tell(); }
  }

  /** What is wrong with the level as written, and what wouldn't build. */
  get faults(): string[] {
    if (this.wrong?.level !== this.level) this.wrong = { level: this.level, list: faults(this.level) };
    return this.built.level === this.level ? [...this.wrong.list, ...this.built.errors] : this.wrong.list;
  }
  /** What a piece stands on: as built if it has been, or else a guess. */
  yOf(i: number): number {
    const p = this.level.pieces[i], q = known(p.piece);
    if (p.y !== undefined) return p.y;
    if (this.built.level.pieces[i] === p && Number.isFinite(this.built.ys[i])) return this.built.ys[i];
    const w = this.built.world;
    return q?.digs ? 0 : Math.max(0, w ? groundAt(w, p.x, p.z) : 0) + (q?.y ?? 0);
  }
  shape(i: number): Shape { const p = this.level.pieces[i]; return shapeOf(p.piece, p.set); }
  /** The rectangles a piece covers on the plan. */
  rects(i: number) { const p = this.level.pieces[i]; return this.shape(i).rects.map(r => place(r, p)); }
  bounds(i: number) { return place(this.shape(i).box, this.level.pieces[i]); }
  /** Whether a piece is on the storey shown, and so can be picked there. */
  shows(i: number, s = this.storey): boolean {
    const q = known(this.level.pieces[i].piece);
    if (!q) return true;
    if (q.layer === 'underground') return s === 'under';
    if (q.layer === 'both') return s !== 'up';
    if (q.phase === 0) return s === 'ground' || s === 'top';
    const y = this.yOf(i), sh = this.shape(i), lo = y + sh.y0, hi = y + Math.max(sh.y1, sh.y0 + 0.2);
    return s === 'under' ? lo < -0.5 : s === 'ground' ? lo < 2.5 && hi > -0.5 : s === 'up' ? hi > 3.2 && lo < 5.5 : hi > -0.5;
  }
}

/** The working level, kept in this browser so that it is there next time. The editor works without it. */
export function save(l: Level) { try { localStorage.setItem(SAVE, write(l)); } catch { /* private window, or full */ } }
export function saved(): string | null { try { return localStorage.getItem(SAVE); } catch { return null; } }
