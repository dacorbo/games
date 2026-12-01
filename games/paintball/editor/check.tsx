// The Check panel: whether the level plays properly, by the same judge the tests use, run off the page a little after it stops changing.
// Its problems are listed by check and pinned on the plan; a row or a pin goes to its storey and place, and selects the piece there if there is one.
// What is wrong as written is left to the faults list below the panels, which says it live.
import './check.css';
import { byTouch } from './touch.ts';
import { useEffect, useReducer, useRef } from 'preact/hooks';
import type { Problem, Spot } from '../judge.ts';
import { DOING, HEADINGS, blocked, checkers, grouped, onStorey, passed, pieceAt, pins, storeyAt, Checker, type Done, type Port, type Reply } from './check.ts';
import { CREAM, GOLD, INK, RED } from './draw.ts';
import { addOverlay, addPanel, type Plan } from './seams.ts';
import { storeyOf, type Editor } from './store.ts';

const AUTO = 'paintball-editor-check-auto';

/** A worker that judges levels; Vite bundles it on its own, in dev and in the build. */
const worker = (hear: (r: Reply) => void, broke: (why: string) => void): Port => {
  const w = new Worker(new URL('./check-worker.ts', import.meta.url), { type: 'module', name: 'level-check' });
  w.onmessage = e => hear(e.data);
  w.onerror = e => { e.preventDefault(); broke(e.message || 'the checker wouldn’t start'); };
  return { post: a => w.postMessage(a), stop: () => w.terminate() };
};
/** The editor's checker, made and set going the first time it is asked for. */
export function checkerOf(ed: Editor): Checker {
  let c = checkers.get(ed);
  if (c) return c;
  c = new Checker(worker, () => ed.level);
  checkers.set(ed, c);
  try { c.auto = localStorage.getItem(AUTO) !== 'off'; } catch { /* no storage: on */ }
  let was = ed.level, state = '';
  ed.on(() => { if (ed.level !== was) { was = ed.level; c.changed(); } });
  // The page is told when a check starts, ends or goes stale, for Export and the plan; progress only goes to the panel.
  c.on(() => { const s = c.state().is; if (s !== state) { state = s; ed.tell(); } else ed.plan?.redraw(); });
  if (c.auto) c.run();
  return c;
}

/** Goes to a problem: its storey, centred on the plan, and the piece there selected if there is one. */
export function goTo(ed: Editor, p: Problem) {
  const at = p.at;
  if (!at) return;
  const look = () => ed.plan?.look(at.x, at.z, Math.max(ed.plan.scale, 8));
  ed.set({ storey: storeyAt(at.y), ...(ed.plan ? {} : { view: 'plan' }) });
  if (ed.plan) look(); else requestAnimationFrame(() => requestAnimationFrame(look));
  const i = pieceAt(ed.level, at);
  if (i >= 0) ed.select([i]);
}

function CheckPanel({ ed }: { ed: Editor }) {
  const c = checkerOf(ed), [, tick] = useReducer((n: number, _: void) => n + 1, 0), box = useRef<HTMLDivElement>(null);
  useEffect(() => c.on(() => tick()), [c]);
  const s = c.state(), faults = ed.faults.length;
  const auto = (on: boolean) => { c.setAuto(on); try { localStorage.setItem(AUTO, on ? 'on' : 'off'); } catch { /* fine */ } };
  return <div class="pc" ref={box}>
    <div class="pc-bar">
      <button onClick={() => c.run(s.is === 'done' || s.is === 'failed')} disabled={s.is === 'running'} title="Checks the level as it is now">{s.is === 'done' ? 'Check again' : 'Check now'}</button>
      <label title="Checks a moment after you stop changing it"><input type="checkbox" checked={c.auto} onChange={e => auto(e.currentTarget.checked)} />As I edit</label>
    </div>
    {s.is === 'running' && <Running doing={DOING[s.progress.doing]} done={s.progress.done} />}
    {s.is === 'none' && <p class="pc-say">Not checked yet.</p>}
    {s.is === 'failed' && <p class="pc-say pe-bad">The check couldn’t run: {s.why}</p>}
    {s.is === 'stale' && <p class="pc-say pc-stale">{s.queued ? 'Changed since the last check. It will be checked again in a moment.' : 'Changed since the last check. Check it again to see how it plays now.'}</p>}
    {s.is === 'done' ? <Result ed={ed} c={c} d={s.done} faults={faults} />
      : 'old' in s && s.old && !passed(s.old) && !blocked(s.old) && <div class="pc-old" aria-label="From before the latest change"><Result ed={ed} c={c} d={s.old} faults={faults} /></div>}
  </div>;
}
function Running({ doing, done }: { doing: string; done: number }) {
  return <div class="pc-run" role="status"><div class="pc-meter"><i style={{ width: `${Math.round(done * 100)}%` }} /></div><span>{doing}…</span></div>;
}
function Result({ ed, c, d, faults }: { ed: Editor; c: Checker; d: Done; faults: number }) {
  if (passed(d)) return <p class="pc-ok" role="status"><b>✓</b><span>Plays properly.<small>Checked in {Math.max(1, Math.round(d.ms))} ms.</small></span></p>;
  if (blocked(d)) return <p class="pc-say">{faults ? `It can’t be checked until the fault${faults > 1 ? 's' : ''} below ${faults > 1 ? 'are' : 'is'} fixed.` : `It can’t be checked: ${d.problems[0].text}`}</p>;
  const n = d.problems.length;
  return <>
    <p class="pc-count">{n} problem{n > 1 ? 's' : ''} with how it plays</p>
    {grouped(d.problems).map(g => <section key={g.check} class="pc-group">
      <h4>{HEADINGS[g.check]}<small>{g.list.length}</small></h4>
      <ul>{g.list.map((p, k) => <li key={k} aria-current={c.hover === p} data-check={p.check}>
        {p.at ? <button onClick={() => goTo(ed, p)} onMouseEnter={() => c.point(p)} onMouseLeave={() => c.point(null)} onFocus={() => c.point(p)} onBlur={() => c.point(null)}>
          {p.text}{storeyAt(p.at.y) !== 'ground' && <small class="pc-where">{storeyOf(storeyAt(p.at.y)).name}</small>}
        </button> : <span>{p.text}</span>}
      </li>)}</ul>
    </section>)}
  </>;
}
addPanel({ id: 'check', title: 'Check', order: 10, render: ed => <CheckPanel ed={ed} /> });

// ---- pins on the plan
/** Where a pin's head is drawn, above the spot it points at. */
const head = (plan: Plan, at: Spot): [number, number] => { const [x, y] = plan.toScreen(at.x, at.z); return [x, y - 15]; };
const shown = (ed: Editor) => { const c = checkers.get(ed), s = c?.state(); return c && s?.is === 'done' ? { c, list: pins(s.done.problems) } : null; };
/** The pin whose head is under a point, the nearest, on the storey shown first. */
function hit(ed: Editor, plan: Plan, px: number, py: number, finger = false) {
  const s = shown(ed);
  if (!s || ed.placing) return null;
  let best = null, d = finger ? 20 : 11;
  for (const pin of s.list) {
    const [x, y] = head(plan, pin.at), e = Math.hypot(x - px, y - py) + (onStorey(pin.at, ed.storey) ? 0 : 4);
    if (e < d) { d = e; best = pin; }
  }
  return best && { ...s, pin: best };
}
addOverlay({
  order: 50,
  draw(g, plan, ed) {
    const s = shown(ed);
    if (!s) return;
    const lit = s.list.find(p => s.c.hover && p.list.includes(s.c.hover));
    // Those on other storeys first and faint, so those on this one stand out on top.
    const order = [...s.list].sort((a, b) => +onStorey(a.at, ed.storey) - +onStorey(b.at, ed.storey) || +(a === lit) - +(b === lit));
    g.font = '700 10px "Bricolage Grotesque", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const pin of order) {
      const here = onStorey(pin.at, ed.storey), big = pin === lit, [x, y] = plan.toScreen(pin.at.x, pin.at.z), [hx, hy] = head(plan, pin.at), r = big ? 9 : 7;
      g.globalAlpha = here || big ? 1 : 0.35;
      g.beginPath(); g.moveTo(x, y); g.lineTo(hx - r * 0.6, hy + r * 0.7); g.arc(hx, hy, r, Math.PI * 0.75, Math.PI * 0.25); g.closePath();
      g.fillStyle = big ? GOLD : RED; g.fill(); g.lineWidth = 1.5; g.strokeStyle = INK; g.stroke();
      g.fillStyle = big ? INK : CREAM; g.fillText(pin.list.length > 1 ? String(Math.min(99, pin.list.length)) : '!', hx, hy + 0.5);
      if (big) { g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.fillStyle = GOLD; g.fill(); g.stroke(); }
    }
    g.globalAlpha = 1;
  },
  pointer(p, plan, ed) {
    const h = hit(ed, plan, p.px, p.py, byTouch(p.event));
    if (p.type === 'move') {
      const c = checkers.get(ed), st = plan.canvas.style;
      if (h) st.cursor = 'pointer'; else if (st.cursor === 'pointer') st.cursor = 'default';
      if (c && (h || c.hover)) c.point(h ? (h.pin.list.includes(c.hover!) ? c.hover : h.pin.list[0]) : null);
      return;
    }
    if (p.type !== 'down' || !h || p.button !== 0 || p.shift) return;
    goTo(ed, h.pin.list[0]);
    requestAnimationFrame(() => document.querySelector('.pc li[aria-current=true]')?.scrollIntoView({ block: 'nearest' }));
    return true;
  },
});
