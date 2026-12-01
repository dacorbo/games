// Every piece there is, by group, to click and then put down, or to drag onto the plan.
import { useState } from 'preact/hooks';
import { GROUPS, PIECES } from '../pieces/index.ts';
import { dragPiece, setDragging } from './plan.tsx';
import type { Editor } from './store.ts';

const LAYER = { ground: '', underground: 'underground', both: 'joins underground to the ground', marker: 'marker: no body in the game' } as const;

export function Palette({ ed }: { ed: Editor }) {
  const [find, setFind] = useState(''), [shut, setShut] = useState<Set<string>>(new Set());
  const words = find.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const fits = (p: typeof PIECES[number]) => words.every(w => `${p.name} ${p.id} ${p.group}`.toLowerCase().includes(w));
  return <section class="pe-palette" aria-label="Pieces to place">
    <input class="pe-find" type="search" placeholder={`Find among ${PIECES.length} pieces`} value={find} onInput={e => setFind(e.currentTarget.value)}
      onKeyDown={e => { if (e.key === 'Escape') { setFind(''); e.currentTarget.blur(); } if (e.key === 'Enter') { const p = PIECES.find(fits); if (p) ed.set({ placing: { id: p.id, turn: 0 } }); e.currentTarget.blur(); } }} />
    <div class="pe-scroll">
      {GROUPS.map(g => {
        const list = PIECES.filter(p => p.group === g && fits(p)), open = words.length > 0 || !shut.has(g);
        if (!list.length) return null;
        return <div key={g} class="pe-group">
          <button class="pe-grouphead" aria-expanded={open} onClick={() => { const s = new Set(shut); s.has(g) ? s.delete(g) : s.add(g); setShut(s); }}>{g}<small>{list.length}</small></button>
          {open && <ul>{list.map(p => <li key={p.id}>
            <button class="pe-item" draggable aria-pressed={ed.placing?.id === p.id} title={[p.id, LAYER[p.layer], p.digs && 'digs: whole metres'].filter(Boolean).join(' · ')}
              onClick={() => ed.set({ placing: ed.placing?.id === p.id ? null : { id: p.id, turn: 0 } })}
              onDragStart={e => { dragPiece(e, p.id); setDragging(p.id); }} onDragEnd={() => setDragging(null)}>
              <i class={`pe-dot pe-${p.layer}`} />{p.name}
            </button></li>)}</ul>}
        </div>;
      })}
    </div>
  </section>;
}
