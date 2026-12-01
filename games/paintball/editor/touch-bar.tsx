// The buttons over a view while fingers are used: what the keyboard does otherwise.
import './touch-bar.css';
import { duplicate, move, remove, turn } from './doc.ts';
import type { Axis } from './hands.ts';
import { stepFor } from './snap.ts';
import type { Editor } from './store.ts';

const AXES: [Axis | null, string, string][] = [[null, 'Any way', 'Drag the selection any way'], ['x', '↔', 'Drag it east and west only'], ['y', '↕', 'Drag it north and south only'], ['z', 'Height', 'Drag it up and down']];
const NUDGES: [string, string, number, number][] = [['←', 'west', -1, 0], ['↑', 'north', 0, -1], ['↓', 'south', 0, 1], ['→', 'east', 1, 0]];

export function TouchBar({ ed }: { ed: Editor }) {
  const { sel, placing, hands } = ed, more = (label: string) => <button aria-pressed={ed.adding} onClick={() => ed.set({ adding: !ed.adding })}>{label}</button>;
  if (placing) return <div class="pe-tbar" role="toolbar" aria-label="Placing">
    <button onClick={() => ed.set({ placing: { ...placing, turn: (placing.turn + 1) % 4 } })}>Turn {'↓←↑→'[placing.turn]}</button>
    {more('Place several')}
    <button onClick={() => ed.set({ placing: null, adding: false })}>Done</button>
  </div>;
  // Stays what it was while something is being dragged, so nothing moves under the finger.
  return <div class="pe-tbar" role="toolbar" aria-label="Touch">
    <div class="pe-seg">
      {more('Select more')}
      <button aria-pressed={!!hands?.boxing} onClick={() => hands?.box(!hands.boxing)}>Box</button>
      <button onClick={() => ed.select(hands?.all() ?? [])}>All</button>
    </div>
    {sel.length > 0 && <>
      <div class="pe-seg" role="group" aria-label="Which way to drag">{AXES.filter(a => a[0] !== 'z' || hands?.heights).map(([a, t, say]) => <button key={t} aria-label={say} aria-pressed={ed.axis === a || a === null && ed.axis === 'z' && !hands?.heights} onClick={() => ed.set({ axis: a })}>{t}</button>)}</div>
      <div class="pe-seg" role="group" aria-label="Nudge">{NUDGES.map(([t, way, x, z]) => <button key={t} aria-label={`Nudge ${way}`} onClick={() => { const s = stepFor(ed, sel); ed.do(d => move(d, sel, x * s, z * s), 'nudge'); }}>{t}</button>)}</div>
      <div class="pe-seg">
        <button aria-label="Turn a quarter" onClick={() => ed.do(d => turn(d, sel))}>Turn</button>
        <button aria-label="Copy the selection" onClick={() => ed.do(d => duplicate(d, sel))}>Copy</button>
        <button aria-label="Delete the selection" onClick={() => ed.do(d => remove(d, sel))}>Delete</button>
        <button aria-label="Show the selection" onClick={() => hands?.frame()}>Find</button>
        <button aria-label="Select nothing" onClick={() => { ed.select([]); ed.set({ adding: false }); }}>Clear</button>
      </div>
    </>}
  </div>;
}
