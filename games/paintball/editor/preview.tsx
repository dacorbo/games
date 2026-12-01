// The 3D view: the level as the game draws it, to look round from anywhere, see inside and under, or walk as a player.
// This is only its bar. Its three.js half (previewer.ts) is fetched the first time the view is opened, and lets go of everything when it closes.
import './preview.css';
import { useEffect, useRef, useState } from 'preact/hooks';
import { part } from '../../../shared/client/load.ts';
import { addView, type ViewProps } from './seams.ts';
import { grabHelp } from './hands.ts';
import { STOREYS, known } from './store.ts';
import type { Preview, State } from './previewer.ts';

const heavy = part('games/paintball/editor/previewer.ts', () => import('./previewer.ts'));
/** Where each storey is cut, as the plan cuts it, and the highest the slider goes, which cuts nothing. */
const CUTS = STOREYS.map(s => ({ ...s, at: Number.isFinite(s.cut) ? s.cut : null })), TOP = 16, BOTTOM = -8;

function PreviewView({ editor: ed }: ViewProps) {
  const host = useRef<HTMLDivElement>(null), pv = useRef<Preview | null>(null);
  const [s, setS] = useState<State | null>(null), [trouble, setTrouble] = useState<string | null>(null);
  useEffect(() => {
    let gone = false;
    heavy().then(m => {
      if (gone) return;
      try { pv.current = new m.Preview(host.current!, ed, setS); } catch (e) { console.error(e); setTrouble('The 3D view needs WebGL, which this browser has turned off or doesn’t have.'); }
    }, e => { console.error(e); if (!gone) setTrouble('The 3D view didn’t load. Check your connection, or reload the page.'); });
    return () => { gone = true; pv.current?.destroy(); pv.current = null; };
  }, [ed]);
  const p = pv.current, walking = !!s?.walking;
  return <div class={`pe-3d${walking ? ' pe-walking' : ''}`} ref={host}>
    {s && <div class="pe-planbar">
      <div class="pe-seg" role="group" aria-label="How to look">
        <button aria-pressed={!walking} title="Look round: middle-drag or two fingers to turn, with Shift to pan; wheel or pinch to zoom" onClick={() => p?.stop()}>Look round</button>
        <button aria-pressed={walking} title="Walk as a player from the middle of the view (or double-click a spot). Esc stops." onClick={() => p?.walkHere()}>Walk</button>
      </div>
      <div class="pe-seg" role="group" aria-label="Time of day">
        <button aria-pressed={!s.night} onClick={() => p?.setNight(false)}>Day</button>
        <button aria-pressed={s.night} onClick={() => p?.setNight(true)}>Night</button>
      </div>
      {!walking && <>
        <div class="pe-seg" role="group" aria-label="Cut away above">
          {CUTS.map(c => <button key={c.id} aria-pressed={s.cut === c.at} title={c.at === null ? 'Everything' : `Cut away everything above ${c.at} m`} onClick={() => p?.cut(c.at)}>{c.at === null ? 'Whole' : c.name}</button>)}
        </div>
        <label class="pe-cut" title="Cut away everything above this height">
          <input type="range" min={BOTTOM} max={TOP} step={0.1} value={s.cut ?? TOP} aria-label="Cut away above" onInput={e => { const v = +e.currentTarget.value; p?.cut(v >= TOP ? null : v); }} />
          <span>{s.cut === null ? 'all' : `${s.cut.toFixed(1)} m`}</span>
        </label>
        <div class="pe-seg"><button title="See the whole level (0)" onClick={() => p?.overview()}>Overview</button></div>
      </>}
      {ed.placing && <span class="pe-placing pe-fhelp">Placing {known(ed.placing.id)?.name}: tap where it goes</span>}
      {ed.placing && <span class="pe-placing pe-help">Placing {known(ed.placing.id)?.name}: click to put down, Shift-click for more, R turns, Esc stops</span>}
    </div>}
    {(trouble || !s) && <p class="pe-3dsay" role="status">{trouble ?? 'Loading the 3D view…'}</p>}
    {s?.baking != null && <div class="pe-baking" role="status" aria-label="Baking the light"><span style={{ width: `${Math.round(s.baking * 100)}%` }} />Baking {Math.round(s.baking * 100)}%</div>}
    {walking && !s?.locked && <p class="pe-3dsay pe-3dclick">Click to walk</p>}
    {s && <div class="pe-planfoot">
      <span class={s.problem ? 'pe-bad' : ''}>{s.problem ?? ''}</span>
      <span class="pe-help">{walking ? 'WASD to walk · Space jumps · C or Shift crouches · walk into a ladder to climb' + (s.night ? ' · T for a light' : '') + ' · Esc stops'
        : ed.hands?.grabbing ? grabHelp(ed.hands, true)
        : 'Drag to select (Shift adds, Ctrl takes away) · G moves · R turns · X deletes · Shift+D copies · Middle-drag, Alt-drag or two fingers to turn, with Shift to pan · Wheel or pinch to zoom · F frames · Double-click to walk'}</span>
      <span class="pe-fhelp">{walking ? 'Drag on the left to walk, on the right to look · Look round stops' : 'Tap to select · Drag what is selected to move it · Drag elsewhere to turn · Two fingers to pan · Pinch to zoom'}</span>
    </div>}
  </div>;
}
addView({ id: '3d', title: '3D', render: PreviewView });
