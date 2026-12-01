// The editors for openings in a wall and gaps in a railing: a row for each, with number boxes, and a drawing to scale where the piece's other fields say how big it is.
// The wall is drawn as seen from outside; drag an opening along it to move it. Values are kept to what builds (field-kinds.ts) before they are applied.
import './field-kinds.css';
import { useRef, useState } from 'preact/hooks';
import type { Opening, Side } from '../kit.ts';
import { valueOf } from './doc.ts';
import { THIN, fitGap, fitOpening, freeSpot, isGaps, isOpenings, kindOf, openingTrouble, railOf, reshape, sideLength, wallOf, type Gap, type Rail, type Wall } from './field-kinds.ts';
import { NumberBox } from './fields.tsx';
import { BadValue } from './points.tsx';
import { fieldEditor, type FieldContext, type FieldProps } from './seams.ts';

/** The first piece's fields, all of them, as it has them. */
const valuesOf = ({ piece, placed }: FieldContext) => Object.fromEntries(Object.keys(piece.fields).map(k => [k, valueOf(placed, k)]));
const colourOf = (v: Record<string, unknown>) => [v.walls, v.c].find(c => typeof c === 'string' && /^#[0-9a-f]{3,6}$/i.test(c)) as string | undefined;
const NAMES: Record<Side, string> = { n: 'north', e: 'east', s: 'south', w: 'west' };

function OpeningsField({ field, name, value, onChange, context }: FieldProps) {
  const ed = context.editor, v = valuesOf(context), wall = wallOf(context.piece.id, name, v), nullable = field.is === null;
  const [act, setAct] = useState(-1);
  const done = () => ed.seal(), once = (n: Opening[] | null) => { ed.seal(); onChange(n); ed.seal(); };
  if (value === null) {
    const shown = wall?.derived;
    return <div class="pe-wide">
      {wall && <Elevation wall={wall} ops={shown ?? []} faint colour={colourOf(v)} />}
      <small class="pe-hint">Up to the piece{shown ? `: ${shown.length ? 'windows over whatever is below' : 'none, as there is nothing below'}` : ''}.{wall?.note ? ' ' + wall.note : ''}</small>
      <div class="pe-adds"><button onClick={() => once((shown ?? []).map(o => fitOpening(o, wall)))}>Choose them</button></div>
    </div>;
  }
  if (!isOpenings(value)) return <BadValue v={value} what="Openings are [[middle along, width, bottom, top], …]. Put it back with ↺." />;
  const l = value, half = wall?.half, h = wall?.h;
  const change = (i: number, o: Opening) => onChange(l.map((q, j) => (j === i ? fitOpening(o, wall) : q)));
  const add = (k: 'door' | 'window') => {
    const o = reshape([0, 0, 0, 0], k, wall), at = freeSpot(l, o[1], wall);
    if (at === null) return ed.say(`There is no room for another ${k} in this wall. Make room, or type one in.`);
    setAct(l.length); once([...l, fitOpening([at, o[1], o[2], o[3]], wall)]);
  };
  const trouble = openingTrouble(l, wall);
  return <div class="pe-wide" onMouseLeave={() => setAct(-1)}>
    {wall && <Elevation wall={wall} ops={l} act={act} colour={colourOf(v)} onPick={setAct} onMove={(i, at) => change(i, [at, l[i][1], l[i][2], l[i][3]])} onDone={done} />}
    {l.length > 0 && <div class="pe-li pe-ops pe-listhead2"><span /><span title="middle, along the wall from its middle">along</span><span>width</span><span title="0 is a door">bottom</span><span>top</span><span /></div>}
    {l.map((o, i) => {
      const k = kindOf(o);
      return <div key={i} class="pe-li pe-ops" aria-selected={i === act} onMouseEnter={() => setAct(i)} onFocusIn={() => setAct(i)}>
        <span class="pe-seg pe-kind" role="group" aria-label={`Opening ${i + 1} is a`}>
          {(['door', 'window'] as const).map(q => <button key={q} aria-pressed={k === q} title={q === 'door' ? 'A door, 1.7 wide and 2.3 high' : 'A window, 1.5 wide, from 1.1 to 2.2'} onClick={() => k !== q && once(l.map((p, j) => (j === i ? reshape(p, q, wall) : p)))}><Glyph k={q} /></button>)}
        </span>
        <NumberBox label={`${name} ${i + 1} along`} value={o[0]} step={0.1} min={half === undefined ? undefined : -half + o[1] / 2} max={half === undefined ? undefined : half - o[1] / 2} onChange={a => change(i, [a, o[1], o[2], o[3]])} onDone={done} />
        <NumberBox label={`${name} ${i + 1} width`} value={o[1]} step={0.1} min={THIN} max={half === undefined ? undefined : half * 2} onChange={w => change(i, [o[0], w, o[2], o[3]])} onDone={done} />
        <NumberBox label={`${name} ${i + 1} bottom`} value={o[2]} step={0.1} min={0} max={h === undefined ? undefined : h - THIN} onChange={y => change(i, [o[0], o[1], y, o[3]])} onDone={done} />
        <NumberBox label={`${name} ${i + 1} top`} value={o[3]} step={0.1} min={o[2] + THIN} max={h} onChange={y => change(i, [o[0], o[1], o[2], y])} onDone={done} />
        <button class="pe-x" title={`Take out opening ${i + 1}`} aria-label={`Remove opening ${i + 1}`} onClick={() => { setAct(-1); once(l.filter((_, j) => j !== i)); }}>×</button>
      </div>;
    })}
    {trouble.length > 0 && <small class="pe-bad">{trouble.join(' ')}</small>}
    {wall?.note && <small class="pe-hint">{wall.note}</small>}
    <div class="pe-adds">
      <button onClick={() => add('door')}>+ Door</button><button onClick={() => add('window')}>+ Window</button>
      {nullable && <button title="Windows over whatever is below, as the piece has it" onClick={() => { setAct(-1); once(null); }}>Up to the piece</button>}
    </div>
  </div>;
}

/** A tiny door or window, for the quick choice. */
const Glyph = ({ k }: { k: 'door' | 'window' }) => <svg viewBox="0 0 12 12" width="12" height="12" aria-label={k}>
  <path d="M1 11.5h10" stroke="currentColor" stroke-width="1" fill="none" opacity=".6" />
  {k === 'door' ? <rect x="3.5" y="2" width="5" height="9.5" rx=".5" fill="currentColor" /> : <rect x="2.5" y="3" width="7" height="4.5" rx=".5" fill="currentColor" />}
</svg>;

/** The wall to scale, as seen from outside, with its openings cut in. */
function Elevation({ wall, ops, act = -1, faint, colour, onPick, onMove, onDone }: { wall: Wall; ops: Opening[]; act?: number; faint?: boolean; colour?: string; onPick?(i: number): void; onMove?(i: number, at: number): void; onDone?(): void }) {
  const svg = useRef<SVGSVGElement>(null), drag = useRef<{ i: number; u: number; at: number } | null>(null);
  // Seen from outside, the north and east walls run from their + end on the left.
  const flip = wall.outside === 'n' || wall.outside === 'e' ? -1 : 1, { l, h } = wall, m = 0.25;
  const along = (e: PointerEvent) => { const s = svg.current!, p = s.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; return flip * p.matrixTransform(s.getScreenCTM()!.inverse()).x; };
  const up = () => { if (drag.current) { drag.current = null; onDone?.(); } };
  return <><svg ref={svg} class={`pe-elev${faint ? ' pe-faint' : ''}`} viewBox={`${-l / 2 - m} ${-m} ${l + m * 2} ${h + m + 0.55}`} role="img" aria-label={`The ${NAMES[wall.outside]} wall, ${l} long and ${h} high, seen from outside`}
    onPointerMove={e => { const d = drag.current; if (d && onMove) onMove(d.i, Math.round((d.at + along(e) - d.u) * 10) / 10); }} onPointerUp={up} onPointerCancel={up}>
    <rect x={-l / 2} y={0} width={l} height={h} fill={colour ?? '#e8dcc0'} stroke="#12312b" stroke-width={0.04} />
    {ops.map((o, i) => <rect key={i} class={i === act ? 'pe-on' : undefined} x={flip * o[0] - o[1] / 2} y={h - o[3]} width={o[1]} height={o[3] - o[2]} fill="#0a4539" stroke={i === act ? '#f7c531' : '#12312b'} stroke-width={i === act ? 0.1 : 0.04}
      style={onMove ? 'cursor:ew-resize' : undefined} onPointerEnter={() => onPick?.(i)}
      onPointerDown={e => { if (!onMove || e.button) return; (e.currentTarget.ownerSVGElement ?? svg.current)!.setPointerCapture(e.pointerId); onDone?.(); drag.current = { i, u: along(e), at: o[0] }; onPick?.(i); e.preventDefault(); }}><title>{`${i + 1}: ${kindOf(o)} at ${o[0]}, ${o[1]} wide, ${o[2]} to ${o[3]}`}</title></rect>)}
    <path d={`M${-l / 2 - m} ${h}H${l / 2 + m}`} stroke="#fff6e0a6" stroke-width={0.04} />
    <text x={-l / 2} y={h + 0.45} font-size={0.42} fill="#fff6e0a6">{flip > 0 ? -wall.half : wall.half}</text>
    <text x={l / 2} y={h + 0.45} font-size={0.42} fill="#fff6e0a6" text-anchor="end">{flip > 0 ? wall.half : -wall.half}</text>
  </svg><small class="pe-hint pe-cap">The {NAMES[wall.outside]} wall from outside, {l} long and {h} high</small></>;
}

function GapsField({ name, value, onChange, context }: FieldProps) {
  const ed = context.editor, rail = railOf(context.piece.id, valuesOf(context));
  const [act, setAct] = useState(-1);
  if (!isGaps(value)) return <BadValue v={value} what="Gaps are [[side, middle along, width], …], with a side of n, e, s or w. Put it back with ↺." />;
  const l = value, done = () => ed.seal(), once = (n: Gap[]) => { ed.seal(); onChange(n); ed.seal(); };
  const change = (i: number, g: Gap) => onChange(l.map((q, j) => (j === i ? fitGap(g, rail) : q)));
  const half = (s: Side) => (rail ? sideLength(rail, s) / 2 : undefined);
  const side = (['n', 'e', 'w', 's'] as const).find(s => !l.some(g => g[0] === s)) ?? 'n';
  return <div class="pe-wide" onMouseLeave={() => setAct(-1)}>
    {rail && <TopView rail={rail} gaps={l} act={act} />}
    {l.length > 0 && <div class="pe-li pe-gaps pe-listhead2"><span>side</span><span title="middle, along that side from its middle">along</span><span>width</span><span /></div>}
    {l.map(([s, at, w], i) => <div key={i} class="pe-li pe-gaps" aria-selected={i === act} onMouseEnter={() => setAct(i)} onFocusIn={() => setAct(i)}>
      <select aria-label={`${name} ${i + 1} side`} value={s} onChange={e => once(l.map((q, j) => (j === i ? fitGap([e.currentTarget.value as Side, at, w], rail) : q)))}>
        {(['n', 'e', 's', 'w'] as const).map(q => <option key={q} value={q}>{NAMES[q]}</option>)}
      </select>
      <NumberBox label={`${name} ${i + 1} along`} value={at} step={0.1} min={half(s) === undefined ? undefined : -half(s)! + w / 2} max={half(s) === undefined ? undefined : half(s)! - w / 2} onChange={a => change(i, [s, a, w])} onDone={done} />
      <NumberBox label={`${name} ${i + 1} width`} value={w} step={0.1} min={0.2} max={half(s) === undefined ? undefined : half(s)! * 2} onChange={n => change(i, [s, at, n])} onDone={done} />
      <button class="pe-x" title={`Take out gap ${i + 1}`} aria-label={`Remove gap ${i + 1}`} onClick={() => { setAct(-1); once(l.filter((_, j) => j !== i)); }}>×</button>
    </div>)}
    {rail?.note && <small class="pe-hint">{rail.note}</small>}
    <div class="pe-adds"><button onClick={() => { setAct(l.length); once([...l, fitGap([side, 0, 1.6], rail)]); }}>+ Gap</button></div>
  </div>;
}

/** The railing from above, north up, front (south) marked, with its gaps. */
function TopView({ rail, gaps, act }: { rail: Rail; gaps: Gap[]; act: number }) {
  const { w, d, t } = rail, m = 0.6, all = [...(rail.fixed ?? []).map(g => ({ g, i: -2 })), ...gaps.map((g, i) => ({ g, i }))];
  // Each side as kit.ts railing() runs it: from where, which way, and how long.
  const line = (s: Side): [number, number, number, number, number] => s === 'n' ? [-w / 2, -d / 2 + t / 2, 1, 0, w] : s === 's' ? [-w / 2, d / 2 - t / 2, 1, 0, w] : s === 'w' ? [-w / 2 + t / 2, -d / 2 + t, 0, 1, d - t * 2] : [w / 2 - t / 2, -d / 2 + t, 0, 1, d - t * 2];
  const seg = (s: Side, a: number, b: number) => { const [x, z, i, j, len] = line(s), o = len / 2; return `M${x + i * (a + o)} ${z + j * (a + o)}L${x + i * (b + o)} ${z + j * (b + o)}`; };
  return <svg class="pe-railing" viewBox={`${-w / 2 - m} ${-d / 2 - m} ${w + m * 2} ${d + m * 2}`} role="img" aria-label={`The railing from above, ${w} by ${d}, north up`}>
    <rect x={-w / 2} y={-d / 2} width={w} height={d} fill="#fff6e00d" />
    {(['n', 'e', 's', 'w'] as const).map(s => <path key={s} d={seg(s, -line(s)[4] / 2, line(s)[4] / 2)} stroke="#e8dcc0" stroke-width={Math.max(t, 0.18)} />)}
    {all.map(({ g: [s, at, gw], i }) => { const len = line(s)[4]; return <path key={`${i}${s}${at}`} d={seg(s, Math.max(-len / 2, at - gw / 2), Math.min(len / 2, at + gw / 2))} stroke={i === act ? '#f7c531' : i < 0 ? '#fff6e04d' : '#0a4539'} stroke-width={Math.max(t, 0.18) + 0.08} />; })}
    <text x={0} y={d / 2 + m * 0.95} font-size={0.65} fill="#fff6e0a6" text-anchor="middle">front</text>
    <text x={0} y={-d / 2 - m * 0.2} font-size={0.65} fill="#fff6e0a6" text-anchor="middle">n</text>
  </svg>;
}

fieldEditor('openings', OpeningsField);
fieldEditor('gaps', GapsField);
