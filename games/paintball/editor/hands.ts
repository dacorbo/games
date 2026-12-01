// What the keyboard starts in either view, as in Blender: G grabs the selection and it follows the pointer until a click, Shift+D does so with a copy, B draws a marquee.
import { carry, duplicate } from './doc.ts';
import { modeOf } from './pointing.ts';
import { snap, stepFor } from './snap.ts';
import { known, type Editor } from './store.ts';

export type Axis = 'x' | 'y' | 'z';
/** The view's half. Everything is in metres. */
export type Reach = {
  /** Where the pointer has gone since a grab began: east, south and up. Null if it points nowhere. */
  moved(): { x: number; z: number; up: number } | null;
  /** Notes where the pointer is as a grab begins. */
  begin(): void;
  /** Gives up a marquee being drawn. */
  drop(): boolean;
  /** The pieces A selects. */
  all(): number[];
  /** Shows what is selected. */
  frame(): void;
  /** Shows the whole level. */
  fit(): void;
  /** Looks from the front, right or top, or from the other side. */
  side?(k: 1 | 3 | 7, other: boolean): void;
  changed(): void;
};

export class Hands {
  axis: Axis | null = null;
  /** The next drag draws a marquee, whatever it starts on. */
  boxing = false;
  private starts: { i: number; x: number; z: number; y: number | undefined; on: number; digs: boolean }[] | null = null;
  private free = false;
  private ed: Editor; private reach: Reach; readonly heights: boolean;
  /** `heights`: whether the view can move things up and down. */
  constructor(ed: Editor, reach: Reach, heights: boolean) { this.ed = ed; this.reach = reach; this.heights = heights; ed.hands = this; }
  destroy() { this.end(false); if (this.ed.hands === this) this.ed.hands = null; }
  all() { return this.reach.all(); }
  get grabbing() { return !!this.starts; }

  frame() { if (this.ed.sel.length) this.reach.frame(); }
  box(on: boolean) { this.boxing = on; this.ed.set({ placing: null }); this.reach.changed(); }
  /** What a click or a marquee does to the selection. */
  mode(e: Parameters<typeof modeOf>[0]) { const m = modeOf(e); return m === 'set' && this.ed.adding ? 'add' : m; }

  grab(copy = false, axis: Axis | null = null) {
    const { ed } = this;
    if (!ed.sel.length || this.starts) return;
    ed.seal();
    // The copy and its move are one step, so cancelling leaves neither.
    if (copy) ed.do(d => duplicate(d, d.sel, 0, 0), 'grab');
    this.starts = ed.sel.map(i => { const p = ed.level.pieces[i]; return { i, x: p.x, z: p.z, y: p.y, on: ed.yOf(i), digs: !!known(p.piece)?.digs }; });
    this.axis = axis === 'z' && !this.heights ? null : axis; this.free = false; this.boxing = false;
    this.reach.begin();
    this.reach.changed();
  }
  /** The pointer moved. */
  follow(free = this.free) {
    const s = this.starts, m = s && this.reach.moved();
    this.free = free;
    if (!s || !m) return;
    const { ed, axis } = this, step = stepFor(ed, s.map(q => q.i), free), fine = free ? 0.01 : 0.1, a = s[0];
    const dx = axis === 'y' || axis === 'z' ? 0 : snap(a.x + m.x, step) - a.x, dz = axis === 'x' || axis === 'z' ? 0 : snap(a.z + m.z, step) - a.z, up = axis === 'z' ? snap(m.up, fine) : 0;
    ed.do(d => carry(d, s, dx, dz, up), 'grab');
  }
  end(keep: boolean) {
    if (!this.starts) return;
    this.starts = null; this.axis = null;
    if (keep) this.ed.seal(); else this.ed.cancel('grab');
    this.reach.changed();
  }
  /** Whether it took the key. While something is grabbed it takes them all. */
  key(e: KeyboardEvent): boolean {
    const { ed, reach } = this, k = e.key.toLowerCase();
    if (this.starts) {
      if (k === 'escape') this.end(false);
      else if (k === 'enter') this.end(true);
      else if (k === 'x' || k === 'y' || k === 'z' && this.heights) { this.axis = this.axis === k ? null : k as Axis; this.follow(); reach.changed(); }
      return true;
    }
    if (k === 'escape' && (reach.drop() || this.boxing)) { this.boxing = false; reach.changed(); return true; }
    // With Alt held a Mac types another letter, so this one goes by the key itself.
    if (e.code === 'KeyA' && !e.ctrlKey && !e.metaKey) { ed.select(e.altKey ? [] : reach.all()); return true; }
    if (k === 'home') { reach.fit(); return true; }
    if (reach.side && (e.code === 'Numpad1' || e.code === 'Numpad3' || e.code === 'Numpad7')) { reach.side(+e.code.slice(6) as 1 | 3 | 7, e.ctrlKey || e.metaKey); return true; }
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    if (k === 'd' && e.shiftKey) { this.grab(true); return true; }
    if (e.shiftKey) return false;
    if (k === 'g') { this.grab(); return true; }
    if (k === 'b') { this.box(true); return true; }
    return false;
  }
}
/** What a grab says along the foot of a view. */
export const grabHelp = (h: Hands, heights: boolean) => `Moving${h.axis ? ` along ${h.axis.toUpperCase()}` : ''} · Click or Enter to put down · Esc or right-click to cancel · X or Y${heights ? ' or Z (height)' : ''} for one axis · Alt moves freely`;
