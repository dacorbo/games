// What a game can be told to do, with the keys, controller buttons and fingers that tell it, in one place.
import './style.css';
import { padReader, slant, usingPad, type Pad, type B } from '../../shared/client/pad.ts';
import { touchButton, touchStick, usingTouch } from '../../shared/client/touch.ts';
import type { GameContext } from '../../shared/client/game.ts';
import { device, type Device } from './device.ts';
import { onLeave, playable } from './guard.ts';
import { Keys } from './keys.ts';
import { firstOf, type Push } from './push.ts';
import { cursor, type Point } from './pointer.ts';

export type PadButton = keyof typeof B;
/** A thing on screen for a thumb. `in` puts everything with the same class in one box of that class. */
export type Zone = { label: string; text?: string; cls?: string; in?: string };
export type Press = {
  keys?: readonly string[];
  pad?: readonly PadButton[] | ((p: Pad) => boolean);
  touch?: Zone | (() => boolean);
  /** A mouse button on the `surface`: 0 is left, 2 right. */
  mouse?: 0 | 1 | 2;
};
export type Button = {
  /** Held, or tapped since the last read. */
  on: boolean;
  /** Went down since the last read. */
  hit: boolean;
};
export type Stick = {
  /** As far as it is pushed. Keys and the D-pad give whole numbers on each axis. */
  x: number; y: number;
  /** The same as whole steps. */
  dx: number; dy: number;
  /** What pushed it, if anything did. */
  from: Device | null;
  /** The whole steps aren't what they were at the last read, and aren't nothing. For moving about a menu. */
  hit: boolean;
};
export type Aim = {
  /** Where the mouse is on the page, unless a controller or finger took over. */
  cursor: Point | null;
  /** The last way a stick pointed, unless the mouse took over. */
  way: Point | null;
  /** A finger was lifted off the aim stick since the last read. Many games fire on it. */
  released: boolean;
};

/** Four lists of keys, or the usual ones. */
export type Arrows = 'both' | 'wasd' | 'arrows' | 'none' | { up: readonly string[]; down: readonly string[]; left: readonly string[]; right: readonly string[] };
type ButtonSpec = Press & { kind: 'button'; run?: () => void; watching?: boolean };
type StickSpec = { kind: 'stick'; across?: boolean; keys?: Arrows; pad?: 'left' | 'right' | 'none' | ((p: Pad) => Point); dpad?: boolean; touch?: Zone | (() => Point); release?: () => void };
type AxisSpec = { kind: 'axis'; less: Press; more: Press; pad?: (p: Pad) => number };
type AimSpec = { kind: 'aim'; pad?: 'left' | 'right' | 'none'; touch?: Zone };
type Spec = ButtonSpec | StickSpec | AxisSpec | AimSpec;
type Value<S> = S extends { kind: 'button' } ? Button : S extends { kind: 'stick' } ? Stick : S extends { kind: 'axis' } ? number : Aim;

/** Something held or pressed. `run` happens the moment it is, rather than at the next read. Spectators only run it if `watching`. */
export const button = (o: Omit<ButtonSpec, 'kind'>): ButtonSpec => ({ kind: 'button', ...o });
/**
 * Two ways at once: WASD and arrows, the left stick and D-pad, and a touch stick if it is given one.
 * `across` is for steering: only left and right count, except that `y` still says how far a stick is pushed.
 */
export const stick = (o: Omit<StickSpec, 'kind'> = {}): StickSpec => ({ kind: 'stick', ...o });
/** One way or the other, -1 to 1. On a controller or touch screen `less` wins when both are held, such as a brake over the gas. */
export const axis = (o: Omit<AxisSpec, 'kind'>): AxisSpec => ({ kind: 'axis', ...o });
/** Somewhere to point: the mouse, a stick, or a touch stick. */
export const aim = (o: Omit<AimSpec, 'kind'> = {}): AimSpec => ({ kind: 'aim', ...o });

const WASD = { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'] }, ARROWS = { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'] };
const WAYS = ['up', 'down', 'left', 'right'] as const;
function arrows(a: Arrows = 'both') {
  if (typeof a === 'object') return a;
  const [p, q] = a === 'wasd' ? [WASD, null] : a === 'arrows' ? [ARROWS, null] : a === 'both' ? [WASD, ARROWS] : [null, null];
  return Object.fromEntries(WAYS.map(w => [w, [...(p?.[w] ?? []), ...(q?.[w] ?? [])]])) as Record<typeof WAYS[number], string[]>;
}
const ZERO: Point = { x: 0, y: 0 };

/** The way from a spot to what is aimed at, as an angle, or null if nothing says. `world` turns a spot on the page into one in the world. */
export function aimAngle(a: Aim, from: Point, world: (page: Point) => Point): number | null {
  if (a.cursor) { const p = world(a.cursor); return Math.atan2(p.y - from.y, p.x - from.x); }
  return a.way ? Math.atan2(a.way.y, a.way.x) : null;
}

const NAMES: Record<string, string> = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc', up: 'D-pad up', down: 'D-pad down', left: 'D-pad left', right: 'D-pad right' };
/** A key or controller button as a player would say it. */
const keyName = (code: string) => NAMES[code] ?? code.replace(/^Key|^Digit|(?<=^Shift|^Control|^Alt)(Left|Right)$/, '');

export type Options = {
  /** Where mouse buttons count. */
  surface?: HTMLElement;
  /** Where touch controls go. The stage, unless told otherwise. */
  into?: HTMLElement;
};

/** Starts listening, and adds the touch controls to the stage at this point unless spectating. Call `read` once a tick. */
export function actions<M extends Record<string, Spec>>(ctx: Pick<GameContext, 'stage' | 'signal' | 'spectating'>, map: M, o: Options = {}) {
  const { signal, spectating } = ctx, keys = new Keys(), readPad = padReader(), now = () => performance.now() / 1000;
  const zones = new Map<string, HTMLElement>(), boxes = new Map<string, HTMLElement>(), into = o.into ?? ctx.stage;
  const runs = new Map<string, (() => void)[]>(), wanted = new Set<string>();
  let last = -9;

  function widget(name: string, z: Zone, kind: 'stick' | 'press') {
    const e = document.createElement('div');
    e.className = z.cls ? `kit-touch ${z.cls}` : `kit-touch kit-${kind}`;
    e.ariaLabel = z.label;
    // Nothing but a finger can work it, so it is kept out of the way of everything else.
    e.setAttribute('role', kind === 'press' ? 'button' : 'img');
    if (z.text) e.append(z.text);
    zones.set(name, e);
    const at = z.in ?? (kind === 'press' && !z.cls ? 'kit-presses' : '');
    if (!at) into.append(e);
    else {
      let box = boxes.get(at);
      if (!box) { box = document.createElement('div'); box.className = `kit-touch-box ${at}`; boxes.set(at, box); into.append(box); }
      box.append(e);
    }
    return e;
  }
  const want = (codes: readonly string[]) => { for (const c of codes) wanted.add(c); return codes; };

  /** One thing to press, wherever it is pressed from. */
  function press(name: string, p: Press, run?: () => void, watching = false) {
    const codes = [...want(p.keys ?? [])], spec = p.pad, go = run && (!spectating || watching) ? run : undefined;
    if (p.mouse !== undefined) codes.push(`mouse${p.mouse}`);
    if (go) for (const c of codes) runs.set(c, [...(runs.get(c) ?? []), go]);
    const readTouch = spectating || !p.touch ? () => false : typeof p.touch === 'function' ? p.touch : touchButton(widget(name, p.touch, 'press'), signal);
    const readSpec = (pad: Pad) => (typeof spec === 'function' ? spec(pad) : !!spec && pad.held(...spec));
    let padWas = false, touchWas = false;
    return (pad: Pad | null, fresh: boolean) => {
      const onPad = !!pad && readSpec(pad), onTouch = readTouch();
      // Held since before we looked isn't a press, such as the A that started the match.
      const hit = !fresh && onPad && !padWas || onTouch && !touchWas;
      padWas = onPad; touchWas = onTouch;
      if (hit) go?.();
      return { keys: keys.on(codes), pad: onPad, touch: onTouch, on: keys.on(codes) || onPad || onTouch, hit: hit || keys.hit(codes) };
    };
  }
  type Reader = (pad: Pad | null, fresh: boolean) => unknown;
  function reader(name: string, s: Spec): Reader {
    if (s.kind === 'button') {
      const read = press(name, s, s.run, s.watching);
      return (pad, fresh) => { const { on, hit } = read(pad, fresh); return { on, hit } satisfies Button; };
    }
    if (s.kind === 'axis') {
      const less = press(`${name}-`, s.less), more = press(`${name}+`, s.more), down = (b: Press) => (b.mouse === undefined ? b.keys ?? [] : [...(b.keys ?? []), `mouse${b.mouse}`]);
      const [a, b] = [down(s.less), down(s.more)];
      return (pad, fresh) => {
        const l = less(pad, fresh), m = more(pad, fresh);
        return keys.axis(a, b) || (pad && s.pad?.(pad)) || (l.pad ? -1 : m.pad ? 1 : 0) || (l.touch ? -1 : m.touch ? 1 : 0);
      };
    }
    if (s.kind === 'stick') {
      const k = s.across ? { ...arrows(s.keys), up: [], down: [] } : arrows(s.keys), src = s.pad ?? 'left', dpad = s.dpad ?? src === 'left';
      for (const w of WAYS) want(k[w]);
      const readTouch = spectating || !s.touch ? () => ZERO : typeof s.touch === 'function' ? s.touch : touchStick(widget(name, s.touch, 'stick'), signal, s.release);
      const get = (pad: Pad | null): Omit<Stick, 'hit'> => {
        const x = keys.axis(k.left, k.right), y = keys.axis(k.up, k.down), t = readTouch();
        const all: Push[] = [{ x, y, dx: x, dy: y, from: 'keys' }];
        if (pad) {
          const px = dpad ? +pad.held('right') - +pad.held('left') : 0, py = dpad && !s.across ? +pad.held('down') - +pad.held('up') : 0;
          const p = typeof src === 'function' ? src(pad) : src === 'none' ? ZERO : pad[src];
          all.push({ x: px, y: py, dx: px, dy: py, from: 'pad' }, { ...p, ...slant(p), from: 'pad' });
        }
        return firstOf(...all, { ...t, ...slant(t), from: 'touch' });
      };
      let was = 0;
      return (pad): Stick => { const v = get(pad), n = v.dx + v.dy * 3, hit = !!n && n !== was; was = n; return { ...v, hit }; };
    }
    let way: Point | null = null, released = false;
    const mouse = cursor(signal, () => { way = null; }), src = s.pad ?? 'right';
    const readTouch = spectating || !s.touch ? () => ZERO : touchStick(widget(name, s.touch, 'stick'), signal, () => { released = true; });
    onLeave(() => { released = false; }, signal);
    return (pad, fresh): Aim => {
      const p = pad && src !== 'none' ? pad[src] : ZERO, t = readTouch(), was = released && !fresh;
      released = false;
      if (usingPad() || usingTouch()) mouse.clear();
      if (p.x || p.y) { way = { ...p }; mouse.clear(); }
      if (t.x || t.y) { way = { ...t }; mouse.clear(); }
      return { cursor: mouse.page(), way, released: was };
    };
  }
  const readers = Object.entries(map).map(([name, s]) => [name, reader(name, s)] as const);

  addEventListener('keydown', e => {
    if (!wanted.has(e.code) || !playable(e)) return;
    e.preventDefault();
    // One held since before the match, or while a field had the keys, is only known by its repeats.
    if (e.repeat) keys.hold(e.code);
    else if (keys.press(e.code, now())) runs.get(e.code)?.forEach(run => run());
  }, { signal });
  addEventListener('keyup', e => keys.release(e.code), { signal });
  onLeave(() => keys.clear(), signal);
  if (o.surface) {
    const mice = Object.values(map).flatMap(s => (s.kind === 'button' ? [s.mouse] : s.kind === 'axis' ? [s.less.mouse, s.more.mouse] : []));
    // Browsers make up mouse presses for fingers, which have their own controls.
    o.surface.addEventListener('mousedown', e => { const code = `mouse${e.button}`; if (mice.includes(e.button as 0) && !usingTouch() && keys.press(code, now())) runs.get(code)?.forEach(run => run()); }, { signal });
    addEventListener('mouseup', e => keys.release(`mouse${e.button}`), { signal });
    if (mice.includes(2)) o.surface.addEventListener('contextmenu', e => e.preventDefault(), { signal });
  }

  return {
    /** Everything as it is now. Presses are counted once, so call it once a tick, even when nothing can be done with them. */
    read() {
      const at = now(), pad = readPad(), fresh = at - last > 0.5;
      last = at;
      keys.read(at);
      return Object.fromEntries(readers.map(([name, read]) => [name, read(pad, fresh)])) as { [K in keyof M]: Value<M[K]> };
    },
    /** The touch control for an action (an axis has two, ending in - and +), to hide it or write on it. Nothing when spectating. */
    zone: (name: string) => zones.get(name),
    /** What to call an action's button in a hint, on whatever is being played with. */
    name(of: keyof M, d: Device = device()) {
      const s = map[of];
      if (s.kind !== 'button') return '';
      const key = s.keys?.[0] ?? (s.mouse === undefined ? '' : ['Click', 'Middle click', 'Right click'][s.mouse]);
      if (d === 'touch' && typeof s.touch === 'object') return s.touch.text ?? s.touch.label;
      return keyName(d === 'pad' && Array.isArray(s.pad) ? s.pad[0] : key);
    },
    /** Hides the touch controls while there is nothing for them to do, such as under a card. */
    show(on: boolean) { for (const e of [...zones.values(), ...boxes.values()]) if (e.hidden === on) e.hidden = !on; },
    /** Lets go of everything. */
    clear() { keys.clear(); },
  };
}
