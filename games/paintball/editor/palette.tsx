// The library along the bottom: a picture of every piece, by group, to click and then put down, or to drag into a view.
import { useEffect, useState } from 'preact/hooks';
import { GROUPS, PIECES } from '../pieces/index.ts';
import { part } from '../../../shared/client/load.ts';
import { dragPiece, setDragging } from './plan.tsx';
import type { Editor } from './store.ts';

const LAYER = { ground: '', underground: 'underground', both: 'joins underground to the ground', marker: 'marker: no body in the game' } as const;
const heavy = part('games/paintball/editor/thumbs.ts', () => import('./thumbs.ts'));
/** Kept while the library is folded, so they are only drawn once. */
const pictures = new Map<string, string>();

export function Palette({ ed, shut, fold }: { ed: Editor; shut: boolean; fold(): void }) {
  const [find, setFind] = useState(''), [group, setGroup] = useState(''), [, tick] = useState(0);
  useEffect(() => {
    if (shut || pictures.size === PIECES.length) return;
    let on = true, frame = 0;
    // Without WebGL the names alone will do.
    heavy().then(m => on ? m.drawThumbs(PIECES.filter(p => !pictures.has(p.id)), (id, url) => { pictures.set(id, url); if (!frame) frame = requestAnimationFrame(() => { frame = 0; if (on) tick(n => n + 1); }); }, () => on) : undefined).catch(e => console.warn(e));
    return () => { on = false; cancelAnimationFrame(frame); };
  }, [shut]);
  const words = find.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const fits = (p: typeof PIECES[number]) => words.length ? words.every(w => `${p.name} ${p.id} ${p.group}`.toLowerCase().includes(w)) : !group || p.group === group;
  const list = PIECES.filter(fits);
  return <section class="pe-library" aria-label="Library">
    <header>
      <button class="pe-fold" aria-expanded={!shut} title={shut ? 'Show the library' : 'Fold the library away'} onClick={fold}>{shut ? '▴' : '▾'} Library</button>
      {!shut && <>
        <input class="pe-find" type="search" aria-label="Find a piece" placeholder={`Find among ${PIECES.length} pieces`} value={find} onInput={e => setFind(e.currentTarget.value)}
          onKeyDown={e => { if (e.key === 'Escape') { setFind(''); e.currentTarget.blur(); } if (e.key === 'Enter') { const p = list[0]; if (p) ed.set({ placing: { id: p.id, turn: 0 } }); e.currentTarget.blur(); } }} />
        <select aria-label="Group" value={group} onChange={e => { setGroup(e.currentTarget.value); setFind(''); }}>
          <option value="">Everything</option>
          {GROUPS.map(g => <option key={g} value={g}>{g} ({PIECES.filter(p => p.group === g).length})</option>)}
        </select>
      </>}
    </header>
    {!shut && <div class="pe-scroll pe-cards">
      {GROUPS.map(g => {
        const of = list.filter(p => p.group === g);
        return of.length > 0 && <section key={g} aria-label={g}>
          <h3>{g}</h3>
          <ul>{of.map(p => <li key={p.id}>
            <button class="pe-card" draggable aria-pressed={ed.placing?.id === p.id} title={[p.name, LAYER[p.layer], p.digs && 'digs: whole metres'].filter(Boolean).join(' · ')}
              onClick={() => ed.set({ placing: ed.placing?.id === p.id ? null : { id: p.id, turn: 0 } })}
              onDragStart={e => { dragPiece(e, p.id); setDragging(p.id); }} onDragEnd={() => setDragging(null)}>
              {pictures.has(p.id) ? <img src={pictures.get(p.id)} alt="" draggable={false} /> : <i />}
              <span>{p.name}</span>
            </button></li>)}</ul>
        </section>;
      })}
      {!list.length && <p>No piece is called that.</p>}
    </div>}
  </section>;
}
