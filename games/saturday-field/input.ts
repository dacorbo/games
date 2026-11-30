// Mouse, keys, controller and touch, as one held state and a place to look.
import { CROUCH, FIRE, JUMP, MAX_PITCH, RELOAD, type Control } from './protocol.ts';
import type { Tools } from './client.ts';

export type Prefs = { sens: number; invert: boolean; fov: number };
const KEY = 'saturday-field:prefs', BASE = 0.0022;
export const SENS: [min: number, max: number] = [0.1, 4], FOV: [min: number, max: number] = [60, 100];
const lim = (n: number, [a, b]: [number, number]) => Math.max(a, Math.min(b, n));
export function loadPrefs(): Prefs {
  let p: Partial<Prefs> = {};
  try { p = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { /* private mode */ }
  const num = (v: unknown, d: number, r: [number, number]) => (typeof v === 'number' && Number.isFinite(v) ? lim(v, r) : d);
  return { sens: num(p.sens, 1, SENS), invert: p.invert === true, fov: num(p.fov, 74, FOV) };
}
export function savePrefs(p: Prefs) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* private mode */ } }

const MOVE: Record<string, string> = { KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', Space: 'jump', ShiftLeft: 'crouch', ShiftRight: 'crouch', KeyC: 'crouch', KeyR: 'reload', Tab: 'scores' };
/** What the keys held down amount to. Two keys may do the same thing. */
export const heldOf = (codes: Iterable<string>) => new Set([...codes].map(c => MOVE[c]));
const typing = (t: EventTarget | null) => t instanceof Element && !!t.closest('input,select,textarea,button,dialog');

export class Input {
  yaw = 0; pitch = 0;
  prefs = loadPrefs();
  /** Holding Tab, or Y on a controller. */
  scores = false;
  /** The menu is open, so nothing is played. */
  menu = false;
  /** The mouse steers the view without being captured, where browsers won't capture it. */
  loose = false;
  /** How far the view turned since last asked, for the marker to lag behind. */
  turned = { x: 0, y: 0 };
  /** Slows a controller's aim when someone is under it. */
  drag = 1;
  private keys = new Set<string>();
  private tapped = new Set<string>();
  private mouse = false; private clicked = false; private asking = false; private asleep = false; private moved = 0; private movedAt = 0; private ducked = false; private at = 0;
  private read: ReturnType<Tools['padReader']>;
  private stick: () => { x: number; y: number };
  private buttons: Record<'fire' | 'jump' | 'duck' | 'reload', () => boolean>;
  private t: Tools;
  private canvas: HTMLElement;
  private changed: () => void;
  /** Whether a match is on, so there is something to play. */
  on: () => boolean;

  constructor(t: Tools, canvas: HTMLElement, zones: Record<'move' | 'look' | 'fire' | 'jump' | 'duck' | 'reload', HTMLElement>, on: () => boolean, changed: () => void, signal: AbortSignal) {
    this.t = t; this.canvas = canvas; this.on = on; this.changed = changed;
    this.read = t.padReader();
    this.stick = t.touchStick(zones.move, signal);
    this.buttons = { fire: t.touchButton(zones.fire, signal), jump: t.touchButton(zones.jump, signal), duck: t.touchButton(zones.duck, signal), reload: t.touchButton(zones.reload, signal) };
    // The right side of the screen and the fire button both turn the view.
    for (const z of [zones.look, zones.fire]) {
      let finger: number | null = null, x = 0, y = 0;
      z.addEventListener('touchstart', e => e.preventDefault(), { passive: false, signal });
      z.addEventListener('pointerdown', e => { if (finger !== null || e.pointerType === 'mouse') return; finger = e.pointerId; x = e.clientX; y = e.clientY; try { z.setPointerCapture(finger); } catch { /* already lifted */ } }, { signal });
      z.addEventListener('pointermove', e => { if (e.pointerId !== finger) return; this.turn((e.clientX - x) * 2.4, (e.clientY - y) * 2.4); x = e.clientX; y = e.clientY; }, { signal });
      for (const k of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) z.addEventListener(k, e => { if (e.pointerId === finger) finger = null; }, { signal });
    }
    document.addEventListener('pointerlockchange', () => { this.asking = false; this.at = performance.now(); this.moved = 0; if (!this.locked) { this.release(); if (on() && !t.usingPad() && !t.usingTouch()) this.menu = true; } else this.menu = false; changed(); }, { signal });
    document.addEventListener('pointerlockerror', () => this.refused?.(), { signal });
    document.addEventListener('mousemove', e => {
      if (!this.locked && !this.mousing) return;
      // Some browsers send a wild jump after capturing the mouse, and now and then later. Real flicks build up.
      const now = performance.now(), n = Math.hypot(e.movementX, e.movementY), most = Math.min(3000, 500 + 3 * (now - this.movedAt < 120 ? this.moved : 0));
      if (now - this.at < 60 || !Number.isFinite(n)) return;
      this.moved = Math.min(n, most); this.movedAt = now;
      if (n <= most) this.turn(e.movementX, e.movementY);
    }, { signal });
    document.addEventListener('mousedown', e => { if (e.button === 0 && (this.locked || this.mousing && e.target === canvas)) { this.mouse = this.clicked = true; if (this.locked) e.preventDefault(); } }, { signal });
    document.addEventListener('mouseup', e => { if (e.button === 0) this.mouse = false; }, { signal });
    canvas.addEventListener('contextmenu', e => e.preventDefault(), { signal });
    addEventListener('keydown', e => {
      const k = MOVE[e.code];
      if (!on() || typing(e.target) && !this.locked || e.metaKey || e.altKey || e.ctrlKey) return;
      if (e.code === 'BracketLeft' || e.code === 'BracketRight') { this.set({ sens: lim(Math.round((this.prefs.sens + (e.code === 'BracketLeft' ? -0.1 : 0.1)) * 10) / 10, SENS) }); return; }
      if (e.code === 'Escape' && this.mousing) { this.menu = true; this.release(); changed(); return; }
      // Tab is for getting about the page unless the mouse is playing.
      if (!k || !this.active || k === 'scores' && !this.locked && !this.mousing) return;
      e.preventDefault();
      if (!e.repeat) this.tapped.add(k);
      this.keys.add(e.code);
    }, { signal });
    addEventListener('keyup', e => this.keys.delete(e.code), { signal });
    const leave = () => { this.asleep = true; if (this.locked || this.mousing) this.menu = true; this.unlock(); changed(); }, wake = () => { if (document.hidden || !this.asleep) return; this.asleep = false; changed(); };
    addEventListener('blur', leave, { signal });
    document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); else if (document.hasFocus()) wake(); }, { signal });
    addEventListener('focus', wake, { signal }); addEventListener('pointerdown', wake, { signal, capture: true }); addEventListener('keydown', wake, { signal, capture: true });
    signal.addEventListener('abort', () => this.unlock());
  }
  get locked() { return document.pointerLockElement === this.canvas; }
  /** The mouse plays without being captured. */
  private get mousing() { return this.loose && !this.menu && this.on() && !this.t.usingTouch(); }
  /** Whether what you do reaches the game. */
  get active() { return !this.menu && !this.asleep && this.on() && (this.locked || this.loose || this.t.usingPad() || this.t.usingTouch()); }
  set(p: Partial<Prefs>) { Object.assign(this.prefs, p); savePrefs(this.prefs); this.changed(); }
  release() { this.keys.clear(); this.scores = this.ducked = false; this.tapped.clear(); this.mouse = this.clicked = false; }
  unlock() { this.release(); if (this.locked) document.exitPointerLock(); }
  openMenu() { this.menu = true; this.unlock(); this.changed(); }
  /** Call from a click. */
  resume() {
    this.menu = false; this.release();
    if (this.t.usingTouch() || this.t.usingPad() || this.locked) { this.changed(); return; }
    if (!this.canvas.requestPointerLock) { this.loose = true; this.changed(); return; }
    this.asking = true; this.at = performance.now();
    // Without the system's acceleration where that can be had. Old browsers answer only with events, new ones with both.
    const ask = (raw: boolean) => {
      let done = false;
      const failed = (e?: unknown) => {
        if (done) return;
        done = true;
        if (raw && this.asking && !this.locked) { ask(false); return; }
        this.refused = null; this.asking = false;
        // Refused outright, rather than for asking too soon after Esc.
        const name = (e as DOMException | undefined)?.name;
        if (name === 'NotSupportedError' || name === 'SecurityError' && !document.hasFocus() || name === 'WrongDocumentError') this.loose = true;
        this.changed();
      };
      const got = () => { done = true; this.refused = null; this.at = performance.now(); };
      try {
        const p = (raw ? this.canvas.requestPointerLock({ unadjustedMovement: true } as never) : this.canvas.requestPointerLock()) as unknown as Promise<void> | undefined;
        // With a promise the event says the same thing a second time, and without one it says all there is.
        this.refused = p?.then ? null : () => failed();
        p?.then?.(got, failed);
      } catch (e) { failed(e); }
    };
    ask(true);
    this.changed();
  }
  private refused: (() => void) | null = null;
  get waiting() { return this.asking; }
  private turn(x: number, y: number) {
    if (!this.active) return;
    const k = BASE * this.prefs.sens;
    this.yaw -= x * k; this.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, this.pitch - y * k * (this.prefs.invert ? -1 : 1)));
    this.turned.x += x * k; this.turned.y += y * k;
  }
  /** What is held this tick. */
  tick(dt: number): Control & { dx: number; go: boolean } {
    const down = heldOf(this.keys), has = (x: string) => down.has(x) || this.tapped.has(x), pad = this.read(), touch = this.t.usingTouch() && !this.t.usingPad();
    let side = +has('r') - +has('l'), fwd = +has('u') - +has('d'), b = (has('jump') ? JUMP : 0) | (has('crouch') ? CROUCH : 0) | (has('reload') ? RELOAD : 0) | (this.mouse || this.clicked ? FIRE : 0);
    let go = this.tapped.has('jump') || this.clicked, dx = +this.tapped.has('r') - +this.tapped.has('l');
    this.scores = down.has('scores');
    this.tapped.clear(); this.clicked = false;
    if (pad) {
      if (pad.left.x || pad.left.y) { side = pad.left.x; fwd = -pad.left.y; }
      if (this.active) {
        // Gentle near the middle of the stick, for fine aim.
        const n = Math.hypot(pad.right.x, pad.right.y), s = n * 3.4 * this.prefs.sens * this.drag * dt;
        if (n > 0) { this.yaw -= pad.right.x * s; this.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, this.pitch - pad.right.y * s * 0.72 * (this.prefs.invert ? -1 : 1))); this.turned.x += pad.right.x * s; }
      }
      b |= (pad.held('A') ? JUMP : 0) | (pad.held('B', 'LT') ? CROUCH : 0) | (pad.held('RT', 'RB') ? FIRE : 0) | (pad.held('X') ? RELOAD : 0);
      if (pad.held('Y', 'LB')) this.scores = true;
      go ||= pad.hit('A'); dx ||= +pad.hit('right', 'RB') - +pad.hit('left', 'LB');
    }
    const ts = this.stick(), t = { fire: this.buttons.fire(), jump: this.buttons.jump(), duck: this.buttons.duck(), reload: this.buttons.reload() };
    if (touch) {
      if (ts.x || ts.y) { side = ts.x; fwd = -ts.y; }
      if (t.duck && !this.touchedDuck) this.ducked = !this.ducked;
      this.touchedDuck = t.duck;
      b |= (t.fire ? FIRE : 0) | (t.jump ? JUMP : 0) | (t.reload ? RELOAD : 0) | (this.ducked ? CROUCH : 0);
      if (t.jump && this.ducked) this.ducked = false;
    }
    if (!this.active) { side = fwd = b = 0; }
    return { b, side, fwd, yaw: this.yaw, pitch: this.pitch, dx, go };
  }
  private touchedDuck = false;
  get ducking() { return this.ducked; }
  stand() { this.ducked = false; }
}
