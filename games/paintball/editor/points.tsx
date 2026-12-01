// The editor for a line of points, such as the creek's course: a list of x and z, and while it is shown, the line on the plan with a handle at each point.
// Drag a handle to move it, drag a + between two to put one in there, right-click a handle (or pick it and press Delete) to take it out. One drag is one step to undo.
import './field-kinds.css';
import { useEffect, useRef, useState } from 'preact/hooks';
import { valueOf } from './doc.ts';
import { CREAM, GOLD, INK } from './draw.ts';
import { insertPoint, isPoints, movePoint, pointRule, removePoint, toLocal, toMap, type Pt } from './field-kinds.ts';
import { NumberBox } from './fields.tsx';
import { addOverlay, fieldEditor, type FieldProps, type Plan, type PlanPointer } from './seams.ts';
import { typing } from './plan.tsx';
import { byTouch } from './touch.ts';

const HANDLE = 6, PLUS = 4.5, NEAR = 9;
type Hit = { kind: 'point' | 'plus'; i: number } | null;

function PointsField({ name, value, onChange, context }: FieldProps) {
  const { editor: ed, at, piece } = context, rule = pointRule(piece.id, piece.digs);
  const [picked, pick] = useState(-1);
  // What the overlay reads, always the latest.
  const now = useRef({ value, onChange, picked, pick, at });
  now.current = { value, onChange, picked, pick, at };
  useEffect(() => ed.plan?.redraw(), [picked, value]);

  useEffect(() => {
    let drag: { i: number } | null = null, hover: Hit = null, cursorSet = false;
    const placed = () => ed.level.pieces[now.current.at[0]];
    // The level as it is this moment, not as last drawn: a drag changes it faster than the page is drawn again.
    const pts = () => { const p = placed(), v = p && valueOf(p, name); return isPoints(v) ? v : null; };
    const onMap = (plan: Plan) => { const p = placed(), l = pts(); return p && l ? l.map(q => plan.toScreen(...toMap(p, q))) : []; };
    const hit = ({ px, py, event }: PlanPointer, plan: Plan): Hit => {
      const near = byTouch(event) ? 20 : NEAR;
      const s = onMap(plan);
      for (let i = s.length - 1; i >= 0; i--) if (Math.hypot(s[i][0] - px, s[i][1] - py) <= near) return { kind: 'point', i };
      for (let i = 0; i < s.length - 1; i++) if (Math.hypot((s[i][0] + s[i + 1][0]) / 2 - px, (s[i][1] + s[i + 1][1]) / 2 - py) <= near) return { kind: 'plus', i };
      return null;
    };
    /** Where the pointer is, in the piece's frame, kept on the map. */
    const local = (p: PlanPointer): Pt => { const l = ed.level, w = l.w / 2, d = l.d / 2; return toLocal(placed(), Math.max(-w, Math.min(w, p.x)), Math.max(-d, Math.min(d, p.z))); };
    const set = (l: Pt[]) => { if (l !== pts()) now.current.onChange(l); };
    const off = addOverlay({
      order: 50,
      draw(g, plan) {
        const s = onMap(plan), sel = now.current.picked;
        if (s.length < 2) return;
        g.lineJoin = 'round'; g.lineCap = 'round';
        g.beginPath(); s.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.strokeStyle = INK; g.lineWidth = 5; g.stroke(); g.strokeStyle = GOLD; g.lineWidth = 2.5; g.stroke();
        for (let i = 0; i < s.length - 1; i++) {
          const x = (s[i][0] + s[i + 1][0]) / 2, y = (s[i][1] + s[i + 1][1]) / 2, on = hover?.kind === 'plus' && hover.i === i;
          g.beginPath(); g.arc(x, y, PLUS + (on ? 1.5 : 0), 0, Math.PI * 2); g.fillStyle = on ? GOLD : CREAM; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.5; g.stroke();
          g.beginPath(); g.moveTo(x - 2.5, y); g.lineTo(x + 2.5, y); g.moveTo(x, y - 2.5); g.lineTo(x, y + 2.5); g.stroke();
        }
        g.font = '600 10px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        s.forEach(([x, y], i) => {
          const on = i === sel || (hover?.kind === 'point' && hover.i === i) || drag?.i === i;
          g.beginPath(); g.arc(x, y, HANDLE + (on ? 1.5 : 0), 0, Math.PI * 2); g.fillStyle = i === sel ? GOLD : CREAM; g.fill(); g.strokeStyle = INK; g.lineWidth = on ? 2.5 : 1.5; g.stroke();
          g.fillStyle = INK; g.fillText(String(i + 1), x, y + 0.5);
        });
      },
      pointer(p, plan) {
        const l = pts();
        if (!l || !placed()) return;
        if (p.type === 'move' && !drag) {
          const h = hit(p, plan);
          if (JSON.stringify(h) !== JSON.stringify(hover)) { hover = h; plan.redraw(); }
          if (h) { plan.canvas.style.cursor = h.kind === 'point' ? 'grab' : 'copy'; cursorSet = true; } else if (cursorSet) { plan.canvas.style.cursor = 'default'; cursorSet = false; }
          return;
        }
        if (p.type === 'down') {
          const h = hit(p, plan);
          if (!h) { if (now.current.picked >= 0) now.current.pick(-1); return; }
          ed.seal();
          if (h.kind === 'point' && p.button === 2) {
            const n = removePoint(l, h.i, rule);
            if (n === l) ed.say(`${piece.name} needs ${rule.min} points or more.`);
            else { set(n); ed.seal(); now.current.pick(-1); }
            return true;
          }
          if (p.button !== 0) return;
          if (h.kind === 'plus') { set(insertPoint(l, h.i, rule, local(p))); drag = { i: h.i + 1 }; } else drag = { i: h.i };
          now.current.pick(drag.i);
          plan.canvas.style.cursor = 'grabbing'; cursorSet = true;
          return true;
        }
        if (drag && p.type === 'move') { set(movePoint(l, drag.i, local(p), rule)); return; }
        if (drag && p.type === 'up') { drag = null; ed.seal(); plan.redraw(); }
      },
    });
    // Delete takes out the picked point rather than the piece, and Escape lets it go.
    const key = (e: KeyboardEvent) => {
      const i = now.current.picked, v = pts();
      if (i < 0 || ed.hands?.grabbing || typing(e) || e.ctrlKey || e.metaKey || !v) return;
      const k = e.key.toLowerCase();
      if (k === 'escape') { e.preventDefault(); e.stopImmediatePropagation(); now.current.pick(-1); }
      else if (k === 'delete' || k === 'backspace') {
        e.preventDefault(); e.stopImmediatePropagation();
        const n = removePoint(v, i, rule);
        if (n === v) { ed.say(`${piece.name} needs ${rule.min} points or more.`); return; }
        ed.seal(); set(n); ed.seal(); now.current.pick(Math.min(i, n.length - 1));
      }
    };
    addEventListener('keydown', key, true);
    ed.plan?.redraw();
    return () => { off(); removeEventListener('keydown', key, true); if (cursorSet && ed.plan) ed.plan.canvas.style.cursor = 'default'; ed.plan?.redraw(); };
  }, [ed, ed.plan, at.join(','), piece.id, name]);

  if (!isPoints(value)) return <BadValue v={value} what="Points are [[x, z], [x, z], …], two or more. Put it back with ↺." />;
  const l = value, step = rule.step, done = () => ed.seal();
  const change = (n: Pt[]) => { if (n !== l) onChange(n); };
  const once = (n: Pt[]) => { ed.seal(); change(n); ed.seal(); };
  return <div class="pe-wide pe-pts" aria-label={`${name} points`}>
    <div class="pe-li pe-listhead2"><span>#</span><span>x</span><span>z</span><span /></div>
    {l.map(([x, z], i) => <div key={i} class="pe-li" aria-selected={i === picked} onFocusIn={() => pick(i)} onClick={() => pick(i)}>
      <span class="pe-n">{i + 1}</span>
      <NumberBox label={`${name} ${i + 1} x`} value={x} step={step} min={rule.eastward && i > 0 ? l[i - 1][0] : undefined} max={rule.eastward && i < l.length - 1 ? l[i + 1][0] : undefined} onChange={v => change(movePoint(l, i, [v, z], rule))} onDone={done} />
      <NumberBox label={`${name} ${i + 1} z`} value={z} step={step} onChange={v => change(movePoint(l, i, [x, v], rule))} onDone={done} />
      <span class="pe-tools">
        <button title={i < l.length - 1 ? `A point between ${i + 1} and ${i + 2}` : 'A point past the end'} aria-label={`Add a point after ${i + 1}`} onClick={e => { e.stopPropagation(); once(insertPoint(l, i, rule)); pick(i + 1); }}>+</button>
        <button title={l.length <= rule.min ? `It needs ${rule.min} points or more` : `Take out point ${i + 1}`} aria-label={`Remove point ${i + 1}`} disabled={l.length <= rule.min} onClick={e => { e.stopPropagation(); once(removePoint(l, i, rule)); pick(-1); }}>×</button>
      </span>
    </div>)}
    <small class="pe-hint">{rule.eastward ? 'West to east, in its own frame. ' : ''}On the plan: drag a point, drag a + to add one, right-click one (or press its × here) to take it out.</small>
  </div>;
}

/** A value these editors can't show, as it is, until it is put back. */
export function BadValue({ v, what }: { v: unknown; what: string }) {
  return <span class="pe-wide pe-json"><code>{JSON.stringify(v)}</code><small class="pe-bad">{what}</small></span>;
}

fieldEditor('points', PointsField);
