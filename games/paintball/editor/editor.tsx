// The paintball level editor, opened by `?edit` on the site's address and loaded only then. It works on a level's JSON alone: nothing is sent anywhere.
// Files: doc.ts (the level and its undo), text.ts (its file), shape.ts (building it, and each piece's shape), store.ts (the editor as it is now),
// seams.ts (where it is added to), plan.tsx, palette.tsx, inspector.tsx, fields.tsx, files.tsx and shell.tsx (the page).
import './editor.css';
import { render } from 'preact';
import { MAPS } from '../maps/index.ts';
import './plan.tsx';
import './fields.tsx';
import './add-ons.ts';
import { Shell } from './shell.tsx';
import { Editor, saved } from './store.ts';
import { read } from './text.ts';
import { watchTouch } from './touch.ts';

/** Fills `box` with the editor, on the level left here last time or else the first shipped one. */
export function open(box: HTMLElement) {
  const back = saved(), r = back ? read(back) : null;
  const ed = new Editor(r?.level ?? structuredClone(MAPS[0].level));
  document.title = 'Paintball level editor';
  // For tests and the console.
  (globalThis as { levelEditor?: Editor }).levelEditor = ed;
  watchTouch(box, () => ed.set({ adding: false }));
  box.replaceChildren();
  render(<Shell ed={ed} />, box);
  return ed;
}
