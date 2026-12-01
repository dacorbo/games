// The map from above: pan, zoom, pick, drag, put down. What it draws is the shared build; outlines come from each piece's shape, so they move at once.
// Blender's controls: drag to select with a marquee (Shift adds, Ctrl takes away), G to move; middle-drag, Space-drag or two fingers to pan, wheel or pinch to zoom.
// A finger pans, or moves what is selected if it starts on it; a tap selects; two fingers pan and zoom (touch.ts).
import { useEffect, useRef } from 'preact/hooks';
import type { Rect } from '../kit.ts';
import type { Placed } from '../level.ts';
import { spin } from '../kit.ts';
import { groundAt } from '../world.ts';
import { add, round, select } from './doc.ts';
import { CREAM, GOLD, INK, RED, BLUE, drawWorld, flagGlyph, spawnGlyph } from './draw.ts';
import { addView, onSeams, overlays, type Overlay, type Plan, type PlanPointer, type ViewProps } from './seams.ts';
import { Hands, grabHelp } from './hands.ts';
import { WheelKind, combine, rectOf, takes, type Pt } from './pointing.ts';
import { place, shapeOf } from './shape.ts';
import { snap } from './snap.ts';
import { Fingers, NEARBY, SLOP, byTouch } from './touch.ts';
import { Editor, STOREYS, known, storeyOf } from './store.ts';

/** Where the plan was looking, kept while another view is shown. */
let camera: { x: number; z: number; scale: number } | null = null;
export const PIECE_TYPE = 'application/x-paintball-piece';
/** The palette's drag carries this. */
export const dragPiece = (e: DragEvent, id: string) => { e.dataTransfer!.setData(PIECE_TYPE, id); e.dataTransfer!.setData('text/plain', id); e.dataTransfer!.effectAllowed = 'copy'; };

/** A new piece where it was dropped, standing on what the storey shown has there. */
export function newPiece(ed: Editor, id: string, x: number, z: number, turn = 0, free = false): Placed {
  const q = known(id), step = free ? 0.01 : q?.digs ? 1 : 0.1, p: Placed = { piece: id, x: snap(x, step), z: snap(z, step), turn };
  const w = ed.built.world, under = w ? groundAt(w, p.x, p.z) : 0;
  if (!q?.digs) {
    if (ed.storey === 'under') p.y = under < -0.5 ? round(under) : -3;
    else if (ed.storey === 'up') p.y = 3;
  }
  return p;
}

type Gesture =
  | { kind: 'pan'; sx: number; sy: number; x: number; z: number; moved: boolean }
  | { kind: 'zoom'; y: number; px: number; py: number }
  | { kind: 'box'; sx: number; sy: number; x: number; z: number; x1: number; z1: number; base: number[]; moved: boolean }
  | { kind: 'carry'; sx: number; sy: number; moved: boolean }
  | { kind: 'overlay'; o: Overlay };

export class PlanCanvas implements Plan {
  readonly canvas = document.createElement('canvas');
  scale = 6;
  private g = this.canvas.getContext('2d')!;
  private x = 0; private z = 0; private w = 1; private h = 1; private dpr = 1;
  private pending = 0;
  private gesture: Gesture | null = null;
  private hover = -1;
  private mouse: [number, number] | null = null;
  private dropping: string | null = null;
  private space = false;
  private fingers = new Fingers();
  /** What points is a finger, so nothing is under it until it lands. */
  private finger = false;
  private wheels = new WheelKind();
  private from: [number, number] = [0, 0];
  private hands: Hands;
  private off: (() => void)[] = [];
  private host: HTMLElement; private ed: Editor; private status: HTMLElement;
  constructor(host: HTMLElement, ed: Editor, status: HTMLElement) {
    this.host = host; this.ed = ed; this.status = status;
    host.prepend(this.canvas);
    this.canvas.tabIndex = 0;
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(host);
    const on = <K extends keyof HTMLElementEventMap>(t: EventTarget, type: K | string, f: (e: never) => void, o?: AddEventListenerOptions) => { t.addEventListener(type, f as EventListener, o); this.off.push(() => t.removeEventListener(type, f as EventListener, o)); };
    on(this.canvas, 'pointerdown', (e: PointerEvent) => this.down(e));
    on(this.canvas, 'pointermove', (e: PointerEvent) => this.moveTo(e));
    on(this.canvas, 'pointerup', (e: PointerEvent) => this.up(e));
    on(this.canvas, 'pointercancel', (e: PointerEvent) => this.up(e));
    on(this.canvas, 'pointerleave', () => { this.mouse = null; this.hover = -1; this.redraw(); this.say(); });
    on(this.canvas, 'wheel', (e: WheelEvent) => this.wheel(e), { passive: false });
    on(this.canvas, 'mousedown', (e: MouseEvent) => { if (e.button === 1) e.preventDefault(); }); // no autoscroll
    on(this.canvas, 'contextmenu', (e: Event) => e.preventDefault());
    on(this.canvas, 'dragover', (e: DragEvent) => this.dragOver(e));
    on(this.canvas, 'dragleave', () => { this.dropping = null; this.redraw(); });
    on(this.canvas, 'drop', (e: DragEvent) => this.drop(e));
    // Space held over the plan pans; elsewhere it still presses buttons.
    on(window, 'keydown', (e: KeyboardEvent) => { if (e.code === 'Space' && !typing(e) && (this.mouse || document.activeElement === this.canvas)) { if (!this.space) { this.space = true; this.cursor(); } e.preventDefault(); } });
    on(window, 'keyup', (e: KeyboardEvent) => { if (e.code === 'Space') { this.space = false; this.cursor(); } });
    this.off.push(ed.on(() => this.redraw()), onSeams(() => this.redraw()), () => ro.disconnect());
    ed.plan = this;
    this.hands = new Hands(ed, {
      begin: () => { this.from = this.mouse ?? [this.x, this.z]; },
      moved: () => this.mouse && { x: this.mouse[0] - this.from[0], z: this.mouse[1] - this.from[1], up: 0 },
      drop: () => this.dropBox(),
      all: () => ed.level.pieces.map((_, i) => i).filter(i => ed.shows(i)),
      frame: () => this.frame(),
      fit: () => this.fit(),
      changed: () => { this.cursor(); this.redraw(); ed.tell(); },
    }, false);
    this.resize();
    if (camera) { this.x = camera.x; this.z = camera.z; this.scale = camera.scale; } else this.fit();
  }
  destroy() { this.hands.destroy(); this.off.forEach(f => f()); cancelAnimationFrame(this.pending); if (this.ed.plan === this) this.ed.plan = null; this.canvas.remove(); }

  // ---- Plan, for everyone
  toScreen(x: number, z: number): [number, number] { return [(x - this.x) * this.scale + this.w / 2, (z - this.z) * this.scale + this.h / 2]; }
  toWorld(px: number, py: number): [number, number] { return [(px - this.w / 2) / this.scale + this.x, (py - this.h / 2) / this.scale + this.z]; }
  redraw() { if (!this.pending) this.pending = requestAnimationFrame(() => { this.pending = 0; this.draw(); }); }
  look(x: number, z: number, scale = this.scale) { this.x = x; this.z = z; this.scale = Math.max(0.5, Math.min(80, scale)); this.keep(); this.redraw(); }
  /** Leaves room for the bar above and the line below. */
  fit() { const { w, d } = this.ed.level, s = Math.min((this.w - 60) / w, (this.h - 110) / d); this.look(0, -8 / s, s); }
  private frame() {
    const { ed } = this, b = ed.sel.map(i => ed.bounds(i)), x0 = Math.min(...b.map(r => r[0])), z0 = Math.min(...b.map(r => r[1])), x1 = Math.max(...b.map(r => r[2])), z1 = Math.max(...b.map(r => r[3]));
    this.look((x0 + x1) / 2, (z0 + z1) / 2, Math.min(40, 0.6 * Math.min(this.w / (x1 - x0 + 2), this.h / (z1 - z0 + 2))));
  }
  zoom(by: number, px = this.w / 2, py = this.h / 2) {
    const [x, z] = this.toWorld(px, py);
    this.scale = Math.max(0.5, Math.min(80, this.scale * by));
    const [x2, z2] = this.toWorld(px, py);
    this.x += x - x2; this.z += z - z2; this.keep(); this.redraw();
  }
  private keep() { camera = { x: this.x, z: this.z, scale: this.scale }; }
  private resize() {
    const r = this.host.getBoundingClientRect();
    this.dpr = devicePixelRatio || 1; this.w = Math.max(1, r.width); this.h = Math.max(1, r.height);
    this.canvas.width = Math.round(this.w * this.dpr); this.canvas.height = Math.round(this.h * this.dpr);
    this.canvas.style.width = this.w + 'px'; this.canvas.style.height = this.h + 'px';
    this.draw();
  }

  // ---- drawing
  private draw() {
    const { g, ed, dpr, scale } = this, lv = ed.level, world = ed.built.world, { cut, floor } = storeyOf(ed.storey);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#0a4539'; g.fillRect(0, 0, this.w, this.h);
    g.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * (this.w / 2 - this.x * scale), dpr * (this.h / 2 - this.z * scale));
    const W = lv.w / 2, D = lv.d / 2;
    if (world && world.w === lv.w && world.d === lv.d) drawWorld(g, world, cut, floor, 1 / scale);
    else { g.fillStyle = world ? '#5d8f45' : '#3d6a3a'; g.fillRect(-W, -D, lv.w, lv.d); if (world) drawWorld(g, world, cut, floor, 1 / scale); }
    // The metre grid, and every tenth metre stronger.
    const [ax, az] = this.toWorld(0, 0), [bx, bz] = this.toWorld(this.w, this.h);
    const x0 = Math.max(-W, Math.floor(ax)), x1 = Math.min(W, Math.ceil(bx)), z0 = Math.max(-D, Math.floor(az)), z1 = Math.min(D, Math.ceil(bz));
    g.lineWidth = 1 / scale;
    for (const every of scale >= 5 ? [1, 10] : [10]) {
      g.strokeStyle = every === 1 ? '#12312b22' : '#12312b55';
      g.beginPath();
      for (let x = Math.ceil(x0 / every) * every; x <= x1; x += every) { g.moveTo(x, z0); g.lineTo(x, z1); }
      for (let z = Math.ceil(z0 / every) * every; z <= z1; z += every) { g.moveTo(x0, z); g.lineTo(x1, z); }
      g.stroke();
    }
    g.lineWidth = 2 / scale; g.strokeStyle = CREAM; g.strokeRect(-W, -D, lv.w, lv.d);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.axes();
    // What the game knows of where people come in, and its flags.
    if (world) {
      const here = (y: number) => y < cut && y >= floor;
      for (const s of world.spawns) if (here(s.y)) spawnGlyph(g, ...this.toScreen(s.x, s.z), s.yaw, s.side ? BLUE : RED, Math.max(3, Math.min(6, scale * 0.5)));
      for (const s of world.scattered) if (here(s.y)) spawnGlyph(g, ...this.toScreen(s.x, s.z), s.yaw, CREAM, Math.max(3, Math.min(6, scale * 0.5)));
      for (const s of world.stands) if (here(s.y)) flagGlyph(g, ...this.toScreen(s.x, s.z), s.side ? BLUE : RED);
      for (const s of world.pads) if (here(s.y)) flagGlyph(g, ...this.toScreen(s.x, s.z), CREAM);
      for (const f of world.flags) if (here(f.y)) flagGlyph(g, ...this.toScreen(f.x, f.z), f.hill ? GOLD : f.c);
    }
    const sel = new Set(ed.sel), stale = ed.built.level !== lv;
    lv.pieces.forEach((p, i) => {
      const q = known(p.piece);
      if (!q || (!stale && !Number.isFinite(ed.built.ys[i]))) return this.cross(p.x, p.z);
      if (q.layer === 'marker' && !sel.has(i) && ed.shows(i)) this.outline(ed.bounds(i), '#fff6e099', 1, [4, 3]);
    });
    if (this.hover >= 0 && !sel.has(this.hover) && this.hover < lv.pieces.length) this.outline(ed.bounds(this.hover), CREAM, 1.5);
    for (const i of sel) if (i < lv.pieces.length) {
      g.fillStyle = stale ? '#f7c53155' : '#f7c53133';
      for (const r of ed.rects(i)) this.fill(r);
      this.outline(ed.bounds(i), GOLD, 2);
      this.front(i);
    }
    const ghost = (id: string, turn: number) => {
      if (!this.mouse || this.finger && !this.dropping) return;
      const p = newPiece(ed, id, ...this.mouse, turn), s = shapeOf(id);
      g.fillStyle = '#fff6e066';
      for (const r of s.rects) this.fill(place(r, p));
      this.outline(place(s.box, p), CREAM, 1.5, [5, 3]);
    };
    if (ed.placing) ghost(ed.placing.id, ed.placing.turn);
    if (this.dropping) ghost(this.dropping, 0);
    const gs = this.gesture;
    if (gs?.kind === 'box' && gs.moved) this.outline([Math.min(gs.x, gs.x1), Math.min(gs.z, gs.z1), Math.max(gs.x, gs.x1), Math.max(gs.z, gs.z1)], GOLD, 1.5, [5, 4]);
    for (const o of overlays) { g.save(); try { o.draw?.(g, this, ed); } catch (e) { console.error(e); } g.restore(); }
  }
  private fill(r: Rect) { const [a, b] = this.toScreen(r[0], r[1]), [c, d] = this.toScreen(r[2], r[3]); this.g.fillRect(a, b, c - a, d - b); }
  private outline(r: Rect, c: string, w: number, dash: number[] = []) {
    const { g } = this, [a, b] = this.toScreen(r[0], r[1]), [c2, d] = this.toScreen(r[2], r[3]);
    g.setLineDash(dash); g.lineWidth = w; g.strokeStyle = INK; g.globalAlpha = 0.5; g.strokeRect(a - 1, b - 1, c2 - a + 2, d - b + 2);
    g.globalAlpha = 1; g.strokeStyle = c; g.strokeRect(a, b, c2 - a, d - b); g.setLineDash([]);
  }
  /** A notch on the side a piece's front is to. */
  private front(i: number) {
    const p = this.ed.level.pieces[i], [x0, z0, x1, z1] = this.ed.bounds(i), [fx, fz] = spin(0, 1, ((p.turn ?? 0) % 4 + 4) % 4);
    const [px, py] = this.toScreen(fx ? (fx > 0 ? x1 : x0) : (x0 + x1) / 2, fz ? (fz > 0 ? z1 : z0) : (z0 + z1) / 2), { g } = this;
    g.beginPath(); g.moveTo(px + fx * 7, py + fz * 7); g.lineTo(px - fz * 5, py + fx * 5); g.lineTo(px + fz * 5, py - fx * 5); g.closePath();
    g.fillStyle = GOLD; g.fill(); g.strokeStyle = INK; g.lineWidth = 1; g.stroke();
  }
  private cross(x: number, z: number) {
    const [px, py] = this.toScreen(x, z), { g } = this;
    g.strokeStyle = RED; g.lineWidth = 3; g.beginPath(); g.moveTo(px - 6, py - 6); g.lineTo(px + 6, py + 6); g.moveTo(px + 6, py - 6); g.lineTo(px - 6, py + 6); g.stroke();
  }
  /** North and the metres along the edges. */
  private axes() {
    const { g } = this;
    g.font = '600 11px "Bricolage Grotesque", sans-serif'; g.fillStyle = CREAM; g.textAlign = 'center'; g.textBaseline = 'middle';
    const every = this.scale > 12 ? 5 : this.scale > 3 ? 10 : 20, [ax] = this.toWorld(0, 0), [bx] = this.toWorld(this.w, 0), [, az] = this.toWorld(0, 0), [, bz] = this.toWorld(0, this.h);
    g.globalAlpha = 0.7;
    for (let x = Math.ceil(ax / every) * every; x <= bx; x += every) g.fillText(String(x), this.toScreen(x, 0)[0], this.h - 32);
    g.textAlign = 'left';
    for (let z = Math.ceil(az / every) * every; z <= bz; z += every) { const y = this.toScreen(0, z)[1]; if (y > 44 && y < this.h - 40) g.fillText(String(z), 4, y); }
    g.globalAlpha = 1; g.textAlign = 'right'; g.font = '700 12px "Bricolage Grotesque", sans-serif'; g.fillText('N ↑', this.w - 10, 50);
  }

  // ---- picking
  /** The piece under a point on the storey shown: the smallest there, so that what is inside a house can be had. */
  pick(x: number, z: number, near = 4): number {
    const { ed } = this, tol = near / this.scale;
    let best = -1, area = Infinity;
    for (let i = ed.level.pieces.length - 1; i >= 0; i--) {
      if (!ed.shows(i)) continue;
      const b = ed.bounds(i);
      if (x < b[0] - tol || x > b[2] + tol || z < b[1] - tol || z > b[3] + tol) continue;
      if (!ed.rects(i).some(r => x >= r[0] - tol && x <= r[2] + tol && z >= r[1] - tol && z <= r[3] + tol)) continue;
      const a = (b[2] - b[0]) * (b[3] - b[1]);
      if (a < area - 1e-6) { best = i; area = a; }
    }
    return best;
  }
  /** Those a marquee takes. */
  private within(r: Rect): number[] {
    const out: number[] = [];
    this.ed.level.pieces.forEach((_, i) => { if (this.ed.shows(i) && takes(this.ed.rects(i).map(([a, b, c, d]): Pt[] => [[a, b], [c, b], [c, d], [a, d]]), r)) out.push(i); });
    return out;
  }

  // ---- pointer
  private at(e: PointerEvent | WheelEvent | DragEvent): [number, number, number, number] { const r = this.canvas.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top; return [...this.toWorld(px, py), px, py]; }
  private ptr(type: PlanPointer['type'], e: PointerEvent): PlanPointer { const [x, z, px, py] = this.at(e); return { type, x, z, px, py, button: e.button, shift: e.shiftKey, alt: e.altKey, mod: e.ctrlKey || e.metaKey, event: e }; }
  private down(e: PointerEvent) {
    this.canvas.focus();
    const p = this.ptr('down', e), { ed } = this;
    this.finger = byTouch(e);
    if (this.finger) {
      this.mouse = [p.x, p.z];
      this.canvas.setPointerCapture(e.pointerId);
      this.fingers.down(e.pointerId, [p.px, p.py]);
      // A second finger calls off what the first began, unless that was with something drawn on the plan.
      if (this.fingers.count > 1) { if (this.gesture?.kind !== 'overlay') this.callOff(); return; }
      if (this.gesture) return;
    }
    if (this.hands.grabbing) { if (e.button !== 1) { this.hands.end(e.button === 0); return; } }
    else if (!this.hands.boxing)
    for (const o of [...overlays].reverse()) if (o.pointer?.(p, this, ed)) { this.gesture = { kind: 'overlay', o }; this.canvas.setPointerCapture(e.pointerId); return; }
    if (this.finger && !ed.placing && !this.hands.boxing && this.held(p.x, p.z)) { this.gesture = { kind: 'carry', sx: p.px, sy: p.py, moved: false }; return; }
    const pan = e.button === 1 || e.button === 2 || this.space || (this.finger && !this.hands.boxing);
    if (!pan && e.button === 0 && ed.placing) {
      this.put(p.x, p.z, e);
      return;
    }
    if (e.button !== 0 && !pan) return;
    this.canvas.setPointerCapture(e.pointerId);
    if (e.button === 1 && p.mod) this.gesture = { kind: 'zoom', y: p.py, px: p.px, py: p.py };
    else if (pan) this.gesture = { kind: 'pan', sx: p.px, sy: p.py, x: this.x, z: this.z, moved: false };
    else this.gesture = { kind: 'box', sx: p.px, sy: p.py, x: p.x, z: p.z, x1: p.x, z1: p.z, base: ed.sel, moved: false };
    this.cursor();
  }
  private put(x: number, z: number, e: PointerEvent) {
    const { ed } = this, { id, turn } = ed.placing!;
    ed.seal(); ed.do(d => add(d, newPiece(ed, id, x, z, turn, e.altKey))); ed.seal();
    if (!e.shiftKey && !ed.adding) ed.set({ placing: null });
  }
  /** Whether a finger here is on something selected. */
  private held(x: number, z: number) {
    const { ed } = this, tol = NEARBY / this.scale;
    return ed.sel.some(i => ed.shows(i) && ed.rects(i).some(r => x >= r[0] - tol && x <= r[2] + tol && z >= r[1] - tol && z <= r[3] + tol));
  }
  /** Ends a finger's gesture as if it never was. */
  private callOff() {
    const gs = this.gesture;
    this.gesture = null;
    if (gs?.kind === 'box') this.ed.select(gs.base);
    if (this.hands.grabbing) this.hands.end(false);
    this.redraw();
  }
  private moveTo(e: PointerEvent) {
    if (byTouch(e) && this.fingers.count) {
      const [, , px, py] = this.at(e), two = this.fingers.move(e.pointerId, [px, py]);
      if (two && !this.gesture) { this.x -= two.dx / this.scale; this.z -= two.dy / this.scale; this.zoom(two.by, ...two.at); }
      // Past a pinch, or beside a drag of something drawn on the plan.
      if (this.fingers.pinched && (this.gesture?.kind !== 'overlay' || !this.fingers.first(e.pointerId))) return;
    }
    this.finger = byTouch(e);
    const p = this.ptr('move', e), gs = this.gesture, { ed } = this;
    this.mouse = [p.x, p.z];
    const far = gs && 'sx' in gs && Math.hypot(p.px - gs.sx, p.py - gs.sy) > (this.finger ? SLOP : 3);
    if (this.hands.grabbing && !gs) { this.hands.follow(e.altKey); this.redraw(); }
    else if (!gs) {
      for (const o of overlays) o.pointer?.(p, this, ed);
      const h = ed.placing ? -1 : this.pick(p.x, p.z);
      if (h !== this.hover) this.hover = h;
      this.redraw();
    } else if (gs.kind === 'overlay') gs.o.pointer?.(p, this, ed);
    else if (gs.kind === 'pan') {
      if (far) gs.moved = true;
      if (gs.moved) { this.x = gs.x - (p.px - gs.sx) / this.scale; this.z = gs.z - (p.py - gs.sy) / this.scale; this.keep(); this.redraw(); }
    } else if (gs.kind === 'carry') {
      if (far && !gs.moved) {
        gs.moved = true;
        // From where the finger landed, so it keeps hold of the same spot.
        this.mouse = this.toWorld(gs.sx, gs.sy); this.hands.grab(false, ed.axis); this.mouse = [p.x, p.z];
      }
      if (gs.moved) this.hands.follow(e.altKey);
      this.redraw();
    } else if (gs.kind === 'zoom') { this.zoom(Math.exp((gs.y - p.py) * 0.01), gs.px, gs.py); gs.y = p.py;
    } else if (gs.kind === 'box') {
      if (far) gs.moved = true;
      gs.x1 = p.x; gs.z1 = p.z;
      if (gs.moved) ed.select(combine(gs.base, this.within(rectOf([gs.x, gs.z], [gs.x1, gs.z1])), this.hands.mode(e)));
      this.redraw();
    }
    this.say();
  }
  private up(e: PointerEvent) {
    const gs = this.gesture, { ed } = this, touch = byTouch(e);
    if (touch) {
      const first = this.fingers.first(e.pointerId);
      this.fingers.up(e.pointerId);
      if (gs && !first) { if (this.canvas.hasPointerCapture(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId); return; }
    }
    this.gesture = null;
    if (this.canvas.hasPointerCapture(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId);
    if (!gs) return;
    if (gs.kind === 'overlay') gs.o.pointer?.(this.ptr('up', e), this, ed);
    else if (gs.kind === 'carry' && gs.moved) this.hands.end(e.type === 'pointerup');
    else if (e.type !== 'pointerup') { if (gs.kind === 'box') ed.select(gs.base); }
    else if (touch && ed.placing) { if (!('moved' in gs) || !gs.moved) { const [x, z] = this.at(e); this.put(x, z, e); } }
    else if (gs.kind === 'box' || (touch && (gs.kind === 'pan' || gs.kind === 'carry'))) {
      if (gs.kind === 'box') this.hands.boxing = false;
      if (!gs.moved) {
        const [x, z] = this.at(e), exact = this.pick(x, z), i = exact < 0 && touch ? this.pick(x, z, NEARBY) : exact, mode = this.hands.mode(e);
        ed.select(i < 0 ? (mode === 'set' ? [] : ed.sel) : combine(ed.sel, [i], mode === 'add' && ed.sel.includes(i) ? 'take' : mode));
      }
    }
    ed.seal();
    this.cursor(); this.redraw();
  }
  private wheel(e: WheelEvent) {
    e.preventDefault();
    const [, , px, py] = this.at(e), mouseWheel = this.wheels.mouse(e);
    if (e.ctrlKey || e.metaKey || mouseWheel) this.zoom(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : mouseWheel ? 0.0015 : 0.01)), px, py);
    else { this.x += e.deltaX / this.scale; this.z += e.deltaY / this.scale; this.keep(); this.redraw(); }
  }
  /** Puts back what was selected before the marquee being drawn. */
  private dropBox() { const gs = this.gesture; if (gs?.kind !== 'box') return false; this.gesture = null; this.ed.select(gs.base); return true; }
  private dragOver(e: DragEvent) {
    if (!e.dataTransfer?.types.includes(PIECE_TYPE)) return;
    e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy';
    const [x, z] = this.at(e);
    this.mouse = [x, z];
    // The id can't be read until the drop, so the palette says which it is.
    this.dropping = dragging; this.redraw();
  }
  private drop(e: DragEvent) {
    const id = e.dataTransfer?.getData(PIECE_TYPE);
    this.dropping = null;
    if (!id) return;
    e.preventDefault(); e.stopPropagation();
    const [x, z] = this.at(e), { ed } = this;
    ed.seal(); ed.do(d => select(add(d, newPiece(ed, id, x, z, 0, e.altKey)), [d.level.pieces.length])); ed.seal();
    this.canvas.focus();
  }
  private cursor() {
    const gs = this.gesture;
    this.canvas.style.cursor = gs?.kind === 'pan' && gs.moved || this.space ? 'grabbing' : this.hands.grabbing ? 'move' : this.hands.boxing ? 'crosshair' : this.ed.placing ? 'copy' : 'default';
  }
  /** Where the pointer is, in metres, under the plan. */
  private say() {
    const m = this.mouse, h = this.hover >= 0 ? this.ed.level.pieces[this.hover] : null;
    this.status.textContent = (m ? `x ${m[0].toFixed(1)}  z ${m[1].toFixed(1)}` : '') + (h ? `   ·   ${known(h.piece)?.name ?? h.piece}` : '');
  }
  /** Where the pointer last was on the map, if it is there. */
  pointer() { return this.mouse; }
}
/** The palette sets this while one of its pieces is dragged, since a drag's data can't be read until it is dropped. */
export let dragging: string | null = null;
export const setDragging = (id: string | null) => { dragging = id; };
/** Whether a key is meant for a box being typed in. */
export const typing = (e: Event) => !!(e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable]');

function PlanView({ editor: ed }: ViewProps) {
  const host = useRef<HTMLDivElement>(null), status = useRef<HTMLSpanElement>(null);
  useEffect(() => { const p = new PlanCanvas(host.current!, ed, status.current!); return () => p.destroy(); }, [ed]);
  return <div class="pe-plan" ref={host}>
    <div class="pe-planbar">
      <div class="pe-seg" role="group" aria-label="Storey">{STOREYS.map(s => <button key={s.id} aria-pressed={ed.storey === s.id} title={`${s.name} (${s.key})`} onClick={() => ed.set({ storey: s.id })}>{s.name}</button>)}</div>
      <div class="pe-seg"><button title="Zoom out (-)" onClick={() => (ed.plan as PlanCanvas | null)?.zoom(1 / 1.4)}>−</button><button title="Zoom in (+)" onClick={() => (ed.plan as PlanCanvas | null)?.zoom(1.4)}>+</button><button title="Show the whole map (0)" onClick={() => ed.plan?.fit()}>Fit</button></div>
      {ed.placing && <span class="pe-placing pe-fhelp">Placing {known(ed.placing.id)?.name}: tap the map</span>}
      {ed.placing && <span class="pe-placing pe-help">Placing {known(ed.placing.id)?.name}: click to put down, Shift-click for more, R turns, Esc stops</span>}
    </div>
    <div class="pe-planfoot"><span ref={status} /><span class="pe-help">{ed.hands?.grabbing ? grabHelp(ed.hands, false) : 'Drag to select (Shift adds, Ctrl takes away) · G moves · R turns · X deletes · Shift+D copies · Middle-drag or two fingers to pan · Wheel or pinch to zoom'}</span><span class="pe-fhelp">Tap to select · Drag what is selected to move it · Drag elsewhere or with two fingers to pan · Pinch to zoom</span></div>
  </div>;
}
addView({ id: 'plan', title: 'Plan', render: PlanView });
