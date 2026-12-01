// Where the editor is added to without changing what is here. Each kind of thing is registered once, usually by a file that add-ons.ts imports.
//
// - Field editors, by kind: `fieldEditor(kind, Component)`. The inspector shows `Component` for every field of that kind, given
//   `{ field, name, value, onChange, context }`. Call `onChange(v)` as often as it changes (a drag is one undo step, since steps with the
//   same key merge) and `context.editor.seal()` when the gesture ends. `context.plan` is the plan view, to draw on and drag on through
//   `addOverlay` while mounted (useEffect: add on mount, call what it returns on unmount). `openings`, `gaps` and `points` have a JSON box until replaced.
// - Plan overlays: `addOverlay({ draw, pointer, order })` draws on the plan after everything else, and is offered its pointer events first.
//   Coordinates are metres (x east, z south); `plan.toScreen`/`plan.toWorld` convert. Returning true from a 'down' takes the whole gesture.
// - Side panels: `addPanel({ id, title, order, render })` adds a section to the right-hand column, under the inspector.
// - Main views: `addView({ id, title, render })` adds a tab beside the plan. It is given the level and the shared build.
// The built World is `editor.built.world`, rebuilt once for everybody shortly after the level changes; `editor.on` says when.
import type { ComponentChild, FunctionComponent } from 'preact';
import type { Field, Piece } from '../pieces/index.ts';
import type { Placed, Level } from '../level.ts';
import type { Built } from './shape.ts';
import type { Editor } from './store.ts';

/** The plan view, for overlays and field editors. Pixels are CSS pixels on its canvas. */
export type Plan = {
  canvas: HTMLCanvasElement;
  /** Pixels to a metre. */
  scale: number;
  toScreen(x: number, z: number): [px: number, py: number];
  toWorld(px: number, py: number): [x: number, z: number];
  /** Asks for the plan to be drawn again, once, before the next frame. */
  redraw(): void;
  /** Centres the plan on a point, at a scale if given. */
  look(x: number, z: number, scale?: number): void;
  /** Shows the whole map. */
  fit(): void;
};
export type PlanPointer = {
  type: 'down' | 'move' | 'up';
  /** Where, in metres and in pixels. */
  x: number; z: number; px: number; py: number;
  button: number; shift: boolean; alt: boolean; mod: boolean;
  event: PointerEvent;
};
export type Overlay = {
  /** Drawn in CSS pixels, after the level and its selection. Higher `order` is drawn later and asked first. */
  draw?(g: CanvasRenderingContext2D, plan: Plan, editor: Editor): void;
  /** Every 'down' until one returns true, which then gets that gesture's 'move's and 'up'. Unclaimed 'move's (hovering) go to all. */
  pointer?(p: PlanPointer, plan: Plan, editor: Editor): boolean | void;
  /** The cursor over this point, if it wants one. */
  cursor?(x: number, z: number, plan: Plan, editor: Editor): string | null;
  order?: number;
};
export type FieldContext = {
  editor: Editor;
  /** The pieces being edited, by their place in the level: one, or several of the same piece. */
  at: number[];
  piece: Piece;
  /** The first of them. */
  placed: Placed;
  /** Null until the plan is on screen. */
  plan: Plan | null;
};
export type FieldProps = { field: Field; name: string; value: unknown; onChange(v: unknown): void; context: FieldContext };
export type Panel = { id: string; title: string; order?: number; render(editor: Editor): ComponentChild };
export type ViewProps = { editor: Editor; level: Level; built: Built };
export type View = { id: string; title: string; render: FunctionComponent<ViewProps> };

export const fieldEditors = new Map<Field['kind'], FunctionComponent<FieldProps>>();
export const overlays: Overlay[] = [];
export const panels: Panel[] = [];
export const views: View[] = [];
const told = new Set<() => void>();
/** Runs whenever something is registered or taken away. */
export const onSeams = (f: () => void) => { told.add(f); return () => void told.delete(f); };
const tell = () => told.forEach(f => f());
const sorted = <T extends { order?: number }>(l: T[]) => l.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

/** Replaces whatever edits fields of this kind. */
export function fieldEditor(kind: Field['kind'], c: FunctionComponent<FieldProps>) { fieldEditors.set(kind, c); tell(); }
/** Gives back what takes it off again. */
export function addOverlay(o: Overlay): () => void {
  overlays.push(o); sorted(overlays); tell();
  return () => { const i = overlays.indexOf(o); if (i >= 0) overlays.splice(i, 1); tell(); };
}
export function addPanel(p: Panel) { panels.splice(0, panels.length, ...sorted([...panels.filter(q => q.id !== p.id), p])); tell(); }
export function addView(v: View) { views.splice(0, views.length, ...views.filter(q => q.id !== v.id), v); tell(); }
