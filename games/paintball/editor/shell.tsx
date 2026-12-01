// The editor's page: the bar along the top, the objects in the level on the left, the main view, the inspector and panels on the right, the library along the bottom, and the keys.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Placed } from '../level.ts';
import { add, duplicate, move, remove, turn } from './doc.ts';
import { Files, Shipped, open, type Dialog } from './files.tsx';
import { Inspector } from './inspector.tsx';
import { Palette } from './palette.tsx';
import { folded, keepFolded } from './panels.ts';
import { typing, type PlanCanvas } from './plan.tsx';
import { snap, stepFor } from './snap.ts';
import { onSeams, panels, views } from './seams.ts';
import { line } from './text.ts';
import { STOREYS, known, type Editor } from './store.ts';


export function Shell({ ed }: { ed: Editor }) {
  const [, tick] = useState(0), [dialog, show] = useState<Dialog>(null), [dropped, setDropped] = useState<{ text: string; wrong: string[] } | null>(null), [over, setOver] = useState(false), [shut, setShut] = useState(folded);
  const fold = (id: string) => setShut(s => { keepFolded(id, !s[id]); return { ...s, [id]: !s[id] }; });
  useEffect(() => {
    let f = 0;
    const redraw = () => { if (!f) f = requestAnimationFrame(() => { f = 0; tick(n => n + 1); }); };
    const offs = [ed.on(redraw), onSeams(redraw)];
    return () => { offs.forEach(o => o()); cancelAnimationFrame(f); };
  }, [ed]);
  useEffect(() => keys(ed, () => !!document.querySelector('.pe-dialog[open]'), show, fold), [ed]);
  useEffect(() => {
    // A file dropped anywhere on the page is opened.
    const files = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
    const enter = (e: DragEvent) => { if (files(e)) { e.preventDefault(); setOver(true); } };
    const leave = (e: DragEvent) => { if (!e.relatedTarget) setOver(false); };
    const drop = async (e: DragEvent) => {
      if (!files(e)) return;
      e.preventDefault(); setOver(false);
      const f = e.dataTransfer!.files[0];
      if (!f) return;
      const text = await f.text(), wrong = open(ed, text);
      if (wrong) { setDropped({ text, wrong }); show('import'); } else { show(null); ed.say(`Opened ${f.name}.`); }
    };
    addEventListener('dragover', enter); addEventListener('dragleave', leave); addEventListener('drop', drop);
    return () => { removeEventListener('dragover', enter); removeEventListener('dragleave', leave); removeEventListener('drop', drop); };
  }, [ed]);
  const faults = ed.faults, View = views.find(v => v.id === ed.view) ?? views[0], h = ed.history;
  return <>
    <header class="pe-top">
      <a class="pe-mark" href="./" title="Back to Game Night">Paintball levels</a>
      <span class="pe-name" title="The level’s name; change it with nothing selected">{ed.level.name}<small>{ed.level.w} × {ed.level.d} m · {ed.level.pieces.length} pieces</small></span>
      <nav class="pe-seg" aria-label="File">
        <button onClick={() => show('new')}>New</button>
        <Shipped ed={ed} />
        <button onClick={() => { setDropped(null); show('import'); }}>Import</button>
        <button title="Export (Ctrl+S)" onClick={() => show('export')}>Export{faults.length > 0 && <b class="pe-badge" title="This level has faults">!</b>}</button>
      </nav>
      <nav class="pe-seg" aria-label="History">
        <button title="Undo (Ctrl+Z)" disabled={!h.canUndo} onClick={() => ed.undo()}>Undo</button>
        <button title="Redo (Ctrl+Shift+Z)" disabled={!h.canRedo} onClick={() => ed.redo()}>Redo</button>
      </nav>
      {views.length > 1 && <nav class="pe-seg" aria-label="View">{views.map(v => <button key={v.id} aria-pressed={v === View} onClick={() => ed.set({ view: v.id })}>{v.title}</button>)}</nav>}
      <span class="pe-note" role="status">{ed.note}</span>
      <span class="pe-built" title="How long the last build of the whole level took">{ed.built.world ? `built in ${Math.max(1, Math.round(ed.built.ms))} ms` : 'not built'}</span>
    </header>
    <aside class={`pe-left${shut.left ? ' pe-shut' : ''}`}>
      <button class="pe-fold" aria-expanded={!shut.left} aria-label="Objects" title={shut.left ? 'Show the objects (T)' : 'Fold the objects away (T)'} onClick={() => fold('left')}>{shut.left ? '▸' : '◂'}<span>Objects</span></button>
      {!shut.left && <PieceList ed={ed} />}
    </aside>
    <main class="pe-main">{View && <View.render editor={ed} level={ed.level} built={ed.built} />}</main>
    <aside class={`pe-right${shut.right ? ' pe-shut' : ''}`}>
      <button class="pe-fold" aria-expanded={!shut.right} aria-label="Settings" title={shut.right ? 'Show the settings (N)' : 'Fold the settings away (N)'} onClick={() => fold('right')}><span>Settings</span>{shut.right ? '◂' : '▸'}{shut.right && faults.length > 0 && <b class="pe-badge" title={`${faults.length} faults`}>!</b>}</button>
      {!shut.right && <div class="pe-scroll">
        <Inspector ed={ed} />
        {panels.map(p => <details key={p.id} class="pe-panel" open><summary>{p.title}</summary><div class="pe-panelbody">{p.render(ed)}</div></details>)}
      </div>}
      {!shut.right && faults.length > 0 && <Faults ed={ed} faults={faults} />}
    </aside>
    <Palette ed={ed} shut={!!shut.library} fold={() => fold('library')} />
    <Files ed={ed} dialog={dialog} show={show} dropped={dropped} />
    {over && <div class="pe-drop">Drop a level’s .json file to open it</div>}
  </>;
}

/** Every piece in the level, in order, so that those hidden under others can be had. */
function PieceList({ ed }: { ed: Editor }) {
  const [find, setFind] = useState(''), [here, setHere] = useState(false), list = useRef<HTMLOListElement>(null);
  const sel = new Set(ed.sel), words = find.trim().toLowerCase().split(/\s+/).filter(Boolean);
  useEffect(() => { list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }); }, [ed.sel[0]]);
  const rows = ed.level.pieces.map((p, i) => ({ p, i, name: known(p.piece)?.name ?? p.piece })).filter(({ p, i, name }) => (!here || ed.shows(i)) && words.every(w => `${name} ${p.piece} ${i + 1}`.toLowerCase().includes(w)));
  return <section class="pe-list" aria-label="Pieces in the level">
    <div class="pe-listhead">
      <input class="pe-find" type="search" placeholder="Find in the level" value={find} onInput={e => setFind(e.currentTarget.value)} />
      <label title="Only what is on the storey shown"><input type="checkbox" checked={here} onChange={e => setHere(e.currentTarget.checked)} />This storey</label>
    </div>
    <ol ref={list} class="pe-scroll" role="listbox" aria-multiselectable>
      {rows.map(({ p, i, name }) => <li key={i} role="option" aria-selected={sel.has(i)} class={known(p.piece) ? '' : 'pe-bad'}
        onClick={e => ed.select(e.shiftKey || e.metaKey || e.ctrlKey ? (sel.has(i) ? ed.sel.filter(j => j !== i) : [...ed.sel, i]) : [i])}
        onDblClick={() => ed.plan?.look(p.x, p.z, Math.max(ed.plan.scale, 10))}>
        <span class="pe-n">{i + 1}</span><span class="pe-pn">{name}</span><span class="pe-xz">{p.x}, {p.z}{p.y !== undefined ? ` ↑${p.y}` : ''}</span>
      </li>)}
    </ol>
  </section>;
}

/** What is wrong, always in sight while anything is. A fault that names a piece selects it. */
function Faults({ ed, faults }: { ed: Editor; faults: string[] }) {
  const find = (f: string) => ed.level.pieces.findIndex(p => f.startsWith(`${p.piece} at ${p.x}, ${p.z}`) || f === `There is no piece called ${p.piece}`);
  return <section class="pe-faults" role="alert" aria-label="Faults">
    <h3>{faults.length} fault{faults.length > 1 ? 's' : ''}</h3>
    <ul>{faults.map((f, n) => { const i = find(f); return <li key={n}>{i >= 0 ? <button onClick={() => { ed.select([i]); const p = ed.level.pieces[i]; ed.plan?.look(p.x, p.z); }}>{f}</button> : f}</li>; })}</ul>
  </section>;
}

/** The keys, and copy and paste. Gives back what takes them off. */
function keys(ed: Editor, inDialog: () => boolean, show: (d: Dialog) => void, fold: (id: string) => void) {
  const plan = () => ed.plan as PlanCanvas | null;
  const down = (e: KeyboardEvent) => {
    // A key something took first, such as walking in the 3D view, is left alone.
    if (inDialog() || typing(e) || e.defaultPrevented) return;
    if (ed.hands?.key(e)) { e.preventDefault(); return; }
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), sel = ed.sel;
    const act = (f: () => void) => { e.preventDefault(); f(); };
    if (mod && k === 'z') return act(() => (e.shiftKey ? ed.redo() : ed.undo()));
    if (mod && k === 'y') return act(() => ed.redo());
    if (mod && k === 's') return act(() => show('export'));
    if (mod && k === 'd') return act(() => sel.length && ed.do(d => duplicate(d, sel)));
    if (mod && k === 'a') return act(() => ed.select(ed.hands?.all() ?? []));
    if (mod || e.altKey && !e.key.startsWith('Arrow')) return;
    if (k === 'escape') return act(() => (ed.placing ? ed.set({ placing: null }) : ed.select([])));
    if (k === 't') return act(() => fold('left'));
    if (k === 'n') return act(() => fold('right'));
    if (k === 'r') return act(() => (ed.placing ? ed.set({ placing: { ...ed.placing, turn: (ed.placing.turn + (e.shiftKey ? 3 : 1)) % 4 } }) : sel.length && ed.do(d => turn(d, sel, e.shiftKey ? -1 : 1))));
    if (k === 'x' || k === 'delete' || k === 'backspace') return act(() => sel.length && ed.do(d => remove(d, sel)));
    if (e.key.startsWith('Arrow') && sel.length) {
      const step = stepFor(ed, sel, e.altKey) * (e.shiftKey ? 10 : 1), [dx, dz] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key] ?? [0, 0];
      return act(() => ed.do(d => move(d, sel, dx * step, dz * step), 'nudge'));
    }
    const s = e.code.startsWith('Numpad') ? undefined : STOREYS.find(s => s.key === e.key);
    if (s) return act(() => ed.set({ storey: s.id }));
    if (e.key === '0') return act(() => ed.plan?.fit());
    if (e.key === '+' || e.key === '=') return act(() => plan()?.zoom(1.4));
    if (e.key === '-') return act(() => plan()?.zoom(1 / 1.4));
    if ((k === 'f' || e.code === 'NumpadDecimal') && sel.length) return act(() => { const b = sel.map(i => ed.bounds(i)), x0 = Math.min(...b.map(r => r[0])), z0 = Math.min(...b.map(r => r[1])), x1 = Math.max(...b.map(r => r[2])), z1 = Math.max(...b.map(r => r[3])); ed.plan?.look((x0 + x1) / 2, (z0 + z1) / 2, Math.min(40, 0.6 * Math.min(ed.plan.canvas.clientWidth / (x1 - x0 + 2), ed.plan.canvas.clientHeight / (z1 - z0 + 2)))); });
  };
  const up = (e: KeyboardEvent) => { if (e.key.startsWith('Arrow')) ed.seal(); };
  const copy = (e: ClipboardEvent, cut: boolean) => {
    if (inDialog() || typing(e) || ed.hands?.grabbing || !ed.sel.length) return;
    e.preventDefault();
    ed.clip = ed.sel.map(i => ed.level.pieces[i]);
    e.clipboardData?.setData('text/plain', ed.clip.map(line).join(',\n'));
    if (cut) ed.do(d => remove(d, d.sel));
    ed.say(`${cut ? 'Cut' : 'Copied'} ${ed.clip.length} piece${ed.clip.length > 1 ? 's' : ''}.`);
  };
  const paste = (e: ClipboardEvent) => {
    if (inDialog() || typing(e) || ed.hands?.grabbing) return;
    const text = e.clipboardData?.getData('text/plain') ?? '';
    e.preventDefault();
    if (/"pieces"\s*:/.test(text)) { const wrong = open(ed, text); ed.say(wrong ? wrong[0] : 'Opened the pasted level.'); return; }
    let ps: Placed[] = ed.clip;
    if (text.trim()) try {
      const v = JSON.parse(`[${text.trim().replace(/,\s*$/, '')}]`).flat();
      if (v.every((p: Placed) => typeof p?.piece === 'string' && Number.isFinite(p.x) && Number.isFinite(p.z))) ps = v;
    } catch { /* not pieces: what was copied here, if anything */ }
    if (!ps.length) return ed.say('There is nothing to paste.');
    // Onto the pointer if it is on the plan, or else beside where they were.
    const at = plan()?.pointer(), mx = (Math.min(...ps.map(p => p.x)) + Math.max(...ps.map(p => p.x))) / 2, mz = (Math.min(...ps.map(p => p.z)) + Math.max(...ps.map(p => p.z))) / 2;
    const step = ps.some(p => known(p.piece)?.digs) ? 1 : 0.1, dx = at ? snap(at[0] - mx, step) : 2, dz = at ? snap(at[1] - mz, step) : 2;
    ed.seal(); ed.do(d => add(d, ...ps.map(p => ({ ...p, x: p.x + dx, z: p.z + dz })))); ed.seal();
    ed.say(`Pasted ${ps.length} piece${ps.length > 1 ? 's' : ''}.`);
  };
  const c = (e: ClipboardEvent) => copy(e, false), x = (e: ClipboardEvent) => copy(e, true);
  addEventListener('keydown', down); addEventListener('keyup', up); document.addEventListener('copy', c); document.addEventListener('cut', x); document.addEventListener('paste', paste);
  return () => { removeEventListener('keydown', down); removeEventListener('keyup', up); document.removeEventListener('copy', c); document.removeEventListener('cut', x); document.removeEventListener('paste', paste); };
}
