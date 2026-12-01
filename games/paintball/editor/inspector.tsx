// What is selected, to change: where it is, how it is turned, and each of its fields. With nothing selected, the level's own settings.
import { C, SUNNY } from '../kit.ts';
import type { Level } from '../level.ts';
import { duplicate, moveTo, remove, reorder, setField, setY, settle, turn, valueOf } from './doc.ts';
import { ColourBox, NumberBox } from './fields.tsx';
import { folded, keepFolded } from './panels.ts';
import { fieldEditors, type FieldContext } from './seams.ts';
import { PLACES, type Surroundings } from '../surroundings.ts';
import { PALETTE } from './text.ts';
import { known, type Editor } from './store.ts';

/** Front faces after 0 to 3 quarter turns. */
const FRONT = ['south', 'west', 'north', 'east'];

export function Inspector({ ed }: { ed: Editor }) {
  const sel = ed.sel.filter(i => i < ed.level.pieces.length);
  if (!sel.length) return <LevelSettings ed={ed} />;
  const ps = sel.map(i => ed.level.pieces[i]), first = ps[0], q = known(first.piece), alike = ps.every(p => p.piece === first.piece), one = sel.length === 1;
  const key = (k: string) => `${k}:${sel.join(',')}`;
  const ctx: FieldContext | null = q ? { editor: ed, at: sel, piece: q, placed: first, plan: ed.plan } : null;
  const digs = !!q?.digs && alike;
  return <section class="pe-inspector" aria-label="Selected">
    <header class="pe-head">
      <h2>{one ? q?.name ?? first.piece : alike ? `${sel.length} × ${q?.name ?? first.piece}` : `${sel.length} pieces`}</h2>
      <small>{one ? `${q?.group ?? 'Unknown piece'} · number ${sel[0] + 1} of ${ed.level.pieces.length}` : alike ? q?.group : [...new Set(ps.map(p => known(p.piece)?.name ?? p.piece))].slice(0, 4).join(', ') + (new Set(ps.map(p => p.piece)).size > 4 ? '…' : '')}</small>
    </header>
    <div class="pe-actions">
      <button title="Turn a quarter clockwise (R)" onClick={() => ed.do(d => turn(d, sel))}>Turn</button>
      <button title="Duplicate (Ctrl+D)" onClick={() => ed.do(d => duplicate(d, sel))}>Duplicate</button>
      <button title="Delete (Delete)" onClick={() => ed.do(d => remove(d, sel))}>Delete</button>
      {one && <button title="Earlier in the list: built before those after it in its group" disabled={sel[0] === 0} onClick={() => ed.do(d => reorder(d, sel[0], sel[0] - 1))}>↑</button>}
      {one && <button title="Later in the list" disabled={sel[0] === ed.level.pieces.length - 1} onClick={() => ed.do(d => reorder(d, sel[0], sel[0] + 1))}>↓</button>}
    </div>
    {one && <div class="pe-rows">
      <Row label="x" hint="metres east of the middle"><NumberBox label="x" value={first.x} step={digs ? 1 : 0.1} onChange={v => ed.do(d => moveTo(d, sel[0], v, first.z), key('x'))} onDone={() => ed.seal()} /></Row>
      <Row label="z" hint="metres south of the middle"><NumberBox label="z" value={first.z} step={digs ? 1 : 0.1} onChange={v => ed.do(d => moveTo(d, sel[0], first.x, v), key('z'))} onDone={() => ed.seal()} /></Row>
    </div>}
    <div class="pe-rows">
      {!digs && <Row label="y" hint="what it stands on; empty is whatever is under it" reset={ps.some(p => p.y !== undefined) ? () => ed.do(d => setY(d, sel, undefined)) : undefined}>
        <NumberBox label="y" value={first.y} step={0.1} placeholder={`auto ${Math.round(ed.yOf(sel[0]) * 100) / 100}`} onChange={v => ed.do(d => setY(d, sel, v), key('y'))} onDone={() => ed.seal()} />
      </Row>}
      <Row label="turn" hint="quarter turns clockwise; which way its front faces">
        <span class="pe-seg">{FRONT.map((f, t) => <button key={t} aria-pressed={ps.every(p => (p.turn ?? 0) === t)} title={`${t}: front to the ${f}`} onClick={() => ed.do(d => sel.reduce((e, i) => turn(e, [i], t - (e.level.pieces[i].turn ?? 0)), d))}>{'↓←↑→'[t]}</button>)}</span>
      </Row>
    </div>
    {q && alike && ctx && Object.keys(q.fields).length > 0 && <div class="pe-rows pe-fields">
      {Object.entries(q.fields).map(([k, f]) => {
        const E = fieldEditors.get(f.kind), v = valueOf(first, k), mixed = ps.some(p => JSON.stringify(valueOf(p, k)) !== JSON.stringify(v));
        return <Row key={k} label={k} hint={`${f.kind}${mixed ? ' · differs between them' : ''}`} reset={ps.some(p => p.set && k in p.set) ? () => ed.do(d => setField(d, sel, k, undefined)) : undefined} mixed={mixed}>
          {E ? <E field={f} name={k} value={v} context={ctx} onChange={nv => ed.do(d => setField(d, sel, k, nv), key('field:' + k))} /> : <code>{JSON.stringify(v)}</code>}
        </Row>;
      })}
    </div>}
    {!q && <p class="pe-bad">There is no piece called {first.piece}. Delete it, or open the file and fix its name.</p>}
  </section>;
}

function Row({ label, hint, reset, mixed, children }: { label: string; hint?: string; reset?: () => void; mixed?: boolean; children: preact.ComponentChildren }) {
  return <div class={`pe-row${mixed ? ' pe-mixed' : ''}`}>
    <label title={hint}>{label}</label>
    <div class="pe-val">{children}</div>
    <button class="pe-reset" title={reset ? `Put ${label} back as it was` : `${label} is as it was`} disabled={!reset} onClick={reset}>↺</button>
  </div>;
}

const DEFAULTS = { soil: '#9c7647', lining: '#9c7647', ground: [C.grass, C.grass2] as [string, string] };
function LevelSettings({ ed }: { ed: Editor }) {
  const l = ed.level, patch = (p: Partial<Level>, key?: string) => ed.do(d => settle(d, p), key), done = () => ed.seal();
  const own = { ...SUNNY, ...(l.surroundings && PLACES[l.surroundings]?.palette) };
  const even = (v: number) => Math.max(10, Math.round(v / 2) * 2);
  return <section class="pe-inspector" aria-label="Level settings">
    <header class="pe-head"><h2>Level</h2><small>Nothing is selected. Click a piece, or pick one from the library.</small></header>
    <Fold id="level" title="Size and ground">
      <Row label="name"><input type="text" aria-label="name" value={l.name} onInput={e => patch({ name: e.currentTarget.value }, 'name')} onBlur={done} /></Row>
      <Row label="surroundings" hint="the country beyond the fence: only to look at, in 3D">
        <select aria-label="surroundings" value={l.surroundings ?? ''} onChange={e => patch({ surroundings: (e.currentTarget.value || undefined) as Surroundings | undefined })}>
          <option value="">Flat meadow</option>
          {Object.entries(PLACES).map(([id, p]) => <option key={id} value={id}>{p.name}</option>)}
        </select>
      </Row>
      <Row label="w" hint="width, east to west, in metres: an even number"><NumberBox label="w" value={l.w} min={10} max={400} step={2} onChange={v => patch({ w: even(v) }, 'w')} onDone={done} /></Row>
      <Row label="d" hint="depth, north to south, in metres: an even number"><NumberBox label="d" value={l.d} min={10} max={400} step={2} onChange={v => patch({ d: even(v) }, 'd')} onDone={done} /></Row>
      {(['soil', 'lining'] as const).map(k => <Row key={k} label={k} hint={k === 'soil' ? 'the earth seen in cuts' : 'tunnel walls and roofs'} reset={l[k] !== undefined ? () => patch({ [k]: undefined }) : undefined}>
        <ColourBox label={k} value={l[k] ?? DEFAULTS[k]} onChange={v => patch({ [k]: v }, k)} onDone={done} />
      </Row>)}
      {[0, 1].map(i => <Row key={i} label={`ground ${i + 1}`} hint="the two colours of the checkered ground" reset={l.ground ? () => patch({ ground: undefined }) : undefined}>
        <ColourBox label={`ground ${i + 1}`} value={(l.ground ?? DEFAULTS.ground)[i]} onChange={v => { const g: [string, string] = [...(l.ground ?? DEFAULTS.ground)] as [string, string]; g[i] = v; patch({ ground: g }, 'ground'); }} onDone={done} />
      </Row>)}
    </Fold>
    <Fold id="colours" title="Palette">
      {PALETTE.map(k => <Row key={k} label={k} reset={l.palette?.[k] !== undefined ? () => { const p = { ...l.palette }; delete p[k]; patch({ palette: Object.keys(p).length ? p : undefined }); } : undefined}>
        <ColourBox label={k} value={l.palette?.[k] ?? own[k]} onChange={v => patch({ palette: { ...l.palette, [k]: v } }, 'palette:' + k)} onDone={done} />
      </Row>)}
    </Fold>
  </section>;
}
/** Rows that fold away, and stay so. */
function Fold({ id, title, children }: { id: string; title: string; children: preact.ComponentChildren }) {
  return <details class="pe-panel" open={!folded()[id]} onToggle={e => keepFolded(id, !e.currentTarget.open)}><summary>{title}</summary><div class="pe-rows">{children}</div></details>;
}
