// Xbox-style controllers, through the browser's Gamepad API.

/** Where each button sits in the standard layout. */
export const B = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, up: 12, down: 13, left: 14, right: 15, menu: 9 } as const;
type Button = keyof typeof B;
type Stick = { x: number; y: number };

const DEAD = 0.25; // how far a stick rests off center, at worst
const down = (g: Gamepad, b: Button) => { const v = g.buttons[B[b]]; return !!v && (v.pressed || v.value > 0.3); };
const stick = (g: Gamepad, i: number): Stick => {
  const x = g.axes[i] ?? 0, y = g.axes[i + 1] ?? 0, n = Math.hypot(x, y);
  return n < DEAD ? { x: 0, y: 0 } : { x: x / Math.max(1, n), y: y / Math.max(1, n) };
};
const busy = (g: Gamepad) => [0, 2].some(i => { const s = stick(g, i); return s.x || s.y; }) || (Object.keys(B) as Button[]).some(b => down(g, b));

let using = false, index = -1;
function use(on: boolean) { if (using !== on) { using = on; document.body.classList.toggle('pad', on); } }
/** Whether the controller, rather than the keyboard or mouse, was used last. */
export const usingPad = () => using;
for (const e of ['keydown', 'pointerdown']) addEventListener(e, () => use(false), true);
addEventListener('pointermove', e => { if (e.movementX || e.movementY) use(false); }, true);

/** The controller in use. Picking up another one switches to it. */
function current(): Gamepad | null {
  // Other windows see the controller too, and only the one being played in should listen.
  if (!document.hasFocus()) return null;
  let all: Gamepad[] = [];
  // Other layouts are skipped: their triggers can look like a stick held to one side.
  try { all = [...(navigator.getGamepads?.() ?? [])].filter(g => g?.connected && g.mapping === 'standard') as Gamepad[]; } catch { /* blocked by the page embedding us */ }
  const was = all.find(g => g.index === index);
  const g = was && busy(was) ? was : all.find(busy) ?? was ?? all[0];
  if (!g) return null;
  index = g.index;
  if (busy(g)) use(true);
  return g;
}

/** Reads the controller. Each reader keeps its own track of which presses are new. */
export function padReader() {
  let was: Set<Button> | null = null;
  return () => {
    const g = current();
    if (!g) return null;
    const now = new Set((Object.keys(B) as Button[]).filter(b => down(g, b))), before = was ?? now; // held since before we looked isn't a press
    was = now;
    return {
      left: stick(g, 0), right: stick(g, 2),
      held: (...b: Button[]) => b.some(x => now.has(x)),
      hit: (...b: Button[]) => b.some(x => now.has(x) && !before.has(x)),
    };
  };
}
export type Pad = NonNullable<ReturnType<ReturnType<typeof padReader>>>;

/** A stick as whole steps. Diagonals take a clear slant, so driving straight is easy. */
export function slant(s: Stick) {
  const n = Math.hypot(s.x, s.y) || 1, axis = (v: number) => (Math.abs(v / n) >= 0.5 ? Math.sign(v) : 0);
  return { dx: axis(s.x), dy: axis(s.y) };
}
/** D-pad or left stick as whole steps. */
export function steps(p: Pad) {
  const dx = +p.held('right') - +p.held('left'), dy = +p.held('down') - +p.held('up');
  return dx || dy ? { dx, dy } : slant(p.left);
}
