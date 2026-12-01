// The 3D view's heavy half, fetched with three.js the first time that view is opened (preview.tsx), so nothing else may import it.
// It draws the shared build with the game's own Field, baked a slice at a time and only while shown. Look round it from anywhere, cut away
// what is above a height to see inside and under, or walk it with the game's own controls and physics.
import { BoxGeometry, Color, EdgesGeometry, Group, LineBasicMaterial, LineSegments, Vector3, type Fog } from 'three';
import { bake, type Scene } from '../bake.ts';
import { Climb } from '../climb.ts';
import { Input } from '../input.ts';
import { byDay } from '../night.ts';
import { fits, newBody, step, unstick, type Body } from '../physics.ts';
import { tidy } from '../protocol.ts';
import { EDGE, EYE, EYE_LOW } from '../rules.ts';
import { Field } from '../scene.ts';
import { cast, groundAt, type Hit, type World } from '../world.ts';
import { TICK } from '../../../shared/protocol.ts';
import { busy } from '../../../kit/input/guard.ts';
import { clamp } from '../../../kit/math.ts';
import { GOLD } from './draw.ts';
import { add, round } from './doc.ts';
import { PIECE_TYPE } from './plan.tsx';
import { snap } from './snap.ts';
import { Hands } from './hands.ts';
import { WheelKind, around, combine, hull, rectOf, touches, type Pt } from './pointing.ts';
import { Fingers, NEARBY, SLOP, byTouch } from './touch.ts';
import { device } from '../../../kit/input/device.ts';
import type { Rect } from '../kit.ts';
import { known, type Editor } from './store.ts';

/** What the view's bar shows. `baking` is how far along, 0 to 1, while a bake is on. `cut` is the height above which nothing is drawn, or null. `locked`: the mouse steers the walker. */
export type State = { baking: number | null; walking: boolean; night: boolean; cut: number | null; problem: string | null; locked: boolean };
/** Looking at (x, y, z) from `dist` away, turned `yaw` as the game turns (0 looks north), and `el` above level. */
type Orbit = { x: number; y: number; z: number; dist: number; yaw: number; el: number };

/** Kept while the view is closed, as the plan keeps where it looked. */
const kept: { eye: Orbit | null; night: boolean; cut: number | null; which: string } = { eye: null, night: false, cut: null, which: '' };
/** The bakes of the build last shown, by day and by night, so opening the view again or going back and forth costs nothing. */
let cache: { world: World; day?: Scene; night?: Scene } | null = null;
/** How long a slice of baking may hold the page, in ms. */
const SLICE = 8;
/** Seen through the ground when it is cut away. */
const EARTH = '#2a2119';
const FOV = 50;

export class Preview {
  readonly canvas = document.createElement('canvas');
  /** For tests and the console: how the last bake went. */
  stats = { bakeMs: 0, slices: 0, worstSlice: 0, showMs: 0, bakeFrom: 0, bakeTo: 0 };
  private field: Field;
  private ed: Editor;
  private say: (s: State) => void;
  private state: State;
  private eye: Orbit;
  private world: World | null = null;
  private want: World | null | undefined = undefined;
  private wantNight = false;
  private run = 0;
  private gone = false;
  private frame = 0; private last = 0; private w = 1; private h = 1;
  private off = new AbortController();
  private drag: { x: number; y: number; sx: number; sy: number; what: 'turn' | 'pan' | 'zoom' | 'box' | 'carry'; base: number[]; moved: boolean; id: number } | null = null;
  private fingers = new Fingers();
  private touched = false;
  private zones: HTMLElement[]; private duck: HTMLElement; private lamp: HTMLElement;
  private wheels = new WheelKind();
  private hands: Hands;
  private band = document.createElement('div');
  /** Where the pointer last was, and where a grab began. */
  private mouse: { clientX: number; clientY: number; altKey?: boolean } | null = null;
  private from = { x: 0, z: 0, y: 0, up: 0, clientY: 0 };
  private sky = new Color(); private fogAt: [number, number] = [60, 190];
  private marks = new Group();
  private edges = new EdgesGeometry(new BoxGeometry(1, 1, 1));
  private gold = new LineBasicMaterial({ color: GOLD, depthTest: false, transparent: true, opacity: 0.95 });
  private marked: unknown = null;
  // Walking.
  private input: Input;
  private body: Body | null = null;
  private prev = { x: 0, y: 0, z: 0 };
  private acc = 0; private eyeY = EYE;
  private climb = new Climb();

  /** Throws if there is no WebGL. `say` is told whenever what the bar shows changes. */
  constructor(host: HTMLElement, ed: Editor, say: (s: State) => void) {
    this.ed = ed; this.say = say;
    this.state = { baking: null, walking: false, night: kept.night, cut: kept.cut, problem: null, locked: false };
    this.canvas.tabIndex = -1; this.canvas.setAttribute('aria-label', 'The level in 3D');
    this.field = new Field(this.canvas);
    this.band.className = 'pe-band'; this.band.hidden = true;
    host.prepend(this.canvas, this.band);
    this.w = Math.max(1, host.clientWidth); this.h = Math.max(1, host.clientHeight);
    this.eye = kept.eye ?? this.overlook();
    this.marks.renderOrder = 1000;
    this.field.stage.add(this.marks);
    const signal = this.off.signal, on = <K extends keyof HTMLElementEventMap>(t: EventTarget, type: K | string, f: (e: never) => void, o: AddEventListenerOptions = {}) => t.addEventListener(type, f as EventListener, { ...o, signal });
    const zone = (cls = '', label = '') => { const d = document.createElement('div'); d.className = `pe-zone ${cls}`; if (cls) { d.setAttribute('aria-label', label); if (cls !== 'look' && cls !== 'move') d.textContent = label; } return d; };
    const look = zone('look', 'Look around'), walk = zone('move', 'Move'), jump = zone('jump', 'Jump');
    this.duck = zone('duck', 'Crouch'); this.lamp = zone('light', 'Light');
    this.zones = [look, walk, jump, this.duck, this.lamp];
    this.canvas.after(...this.zones);
    this.input = new Input(this.canvas, { move: walk, look, fire: zone(), jump, duck: this.duck, reload: zone(), zoom: zone(), swap: zone(), light: this.lamp, board: zone() }, () => this.state.walking, () => { this.tell({ locked: this.input.locked || this.input.loose || device() === 'touch' }); this.poke(); }, signal);
    const ro = new ResizeObserver(() => { this.w = Math.max(1, host.clientWidth); this.h = Math.max(1, host.clientHeight); this.poke(); });
    ro.observe(host); signal.addEventListener('abort', () => ro.disconnect());
    on(this.canvas, 'pointerdown', (e: PointerEvent) => this.down(e));
    on(this.canvas, 'pointermove', (e: PointerEvent) => this.move(e));
    on(this.canvas, 'pointerup', (e: PointerEvent) => this.up(e));
    on(this.canvas, 'pointercancel', (e: PointerEvent) => this.up(e));
    on(this.canvas, 'dblclick', (e: MouseEvent) => { if (!this.touched && !this.state.walking && !this.ed.placing && e.timeStamp - this.putAt > 600 && !e.altKey && !e.shiftKey && !e.ctrlKey && !e.metaKey) { const h = this.hit(e); if (h) this.walk(h); } });
    on(this.canvas, 'wheel', (e: WheelEvent) => this.wheel(e), { passive: false });
    on(this.canvas, 'mousedown', (e: MouseEvent) => { if (e.button === 1) e.preventDefault(); }); // no autoscroll
    on(this.canvas, 'pointerleave', () => { if (!this.hands.grabbing) this.mouse = null; });
    on(this.canvas, 'contextmenu', (e: Event) => e.preventDefault());
    // While walking every key is the walker's, so the editor's own (R turns, arrows nudge) leave the level alone. See the shell's keys().
    on(window, 'keydown', (e: KeyboardEvent) => {
      if (this.state.walking) { if (!e.ctrlKey && !e.metaKey && !e.altKey) e.preventDefault(); return; }
      if (busy(e.target) || this.hands.grabbing || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.pe-dialog[open]')) return;
      if (e.code === 'Digit0') { e.preventDefault(); this.overview(); } else if ((e.key.toLowerCase() === 'f' || e.code === 'NumpadDecimal') && this.ed.sel.length) { e.preventDefault(); this.frameSelection(); }
    }, { capture: true });
    this.hands = new Hands(ed, {
      begin: () => this.beginGrab(),
      moved: () => this.grabbed(),
      drop: () => this.dropBox(),
      all: () => ed.level.pieces.map((_, i) => i).filter(i => this.inSight(i)),
      frame: () => this.frameSelection(),
      fit: () => this.overview(),
      side: (k, other) => this.side(k, other),
      changed: () => { this.canvas.style.cursor = this.hands.grabbing ? 'move' : this.hands.boxing ? 'crosshair' : ''; ed.tell(); this.poke(); },
    }, true);
    on(this.canvas, 'dragover', (e: DragEvent) => { if (!this.state.walking && e.dataTransfer?.types.includes(PIECE_TYPE)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
    on(this.canvas, 'drop', (e: DragEvent) => { const id = e.dataTransfer?.getData(PIECE_TYPE); if (id && !this.state.walking) { e.preventDefault(); e.stopPropagation(); this.put(e, id, 0); this.canvas.focus(); } });
    const offEd = ed.on(() => this.changed());
    signal.addEventListener('abort', offEd);
    (globalThis as { preview3d?: Preview }).preview3d = this;
    this.changed();
  }

  destroy() {
    if (this.gone) return;
    this.hands.destroy();
    this.gone = true; this.run++;
    kept.eye = this.eye;
    cancelAnimationFrame(this.frame);
    this.off.abort();
    this.marks.clear(); this.edges.dispose(); this.gold.dispose();
    this.field.dispose();
    this.canvas.remove(); this.band.remove(); this.zones.forEach(z => z.remove());
    if ((globalThis as { preview3d?: Preview }).preview3d === this) delete (globalThis as { preview3d?: Preview }).preview3d;
  }

  // ---- what the bar asks for
  setNight(night: boolean) { kept.night = night; this.tell({ night }); this.changed(); }
  /** Draws nothing above `y`; null draws everything. */
  cut(y: number | null) { kept.cut = y; this.tell({ cut: y }); this.dress(); this.poke(); }
  /** The whole level, from the south and above. */
  overview() { this.eye = this.overlook(); this.poke(); }
  /** Drops in as a player where the middle of the view falls, facing the way it looks. Call from a click, which capturing the mouse needs. */
  walkHere() {
    const r = this.canvas.getBoundingClientRect();
    this.walk(this.hit({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
  }
  stop() {
    if (!this.state.walking) return;
    const b = this.body!;
    this.input.unlock();
    this.body = null;
    // Looking at where they stood, from behind.
    this.eye = { x: b.x, y: b.y, z: b.z, dist: Math.min(this.eye.dist, 30), yaw: this.input.yaw, el: 0.55 };
    this.tell({ walking: false });
    this.reshow();
  }

  // ---- the build, baked
  private changed() {
    const w = this.ed.built.world, night = this.state.night;
    if (w !== this.want || night !== this.wantNight) void this.show(w, night);
    if (this.marked !== this.ed.doc) this.mark();
  }
  private async show(w: World | null, night: boolean) {
    this.want = w; this.wantNight = night;
    const run = ++this.run;
    if (!w) { this.tell({ baking: null, problem: this.world ? 'This level can’t be built as it is; this is the last that could.' : 'This level can’t be built yet.' }); return; }
    const t = performance.now(), b = await this.bake(w, night, run);
    if (!b || run !== this.run || this.gone) return;
    const t2 = performance.now(), had = this.world;
    this.field.setWorld(night ? w : byDay(w), b, night, !this.state.walking);
    this.world = w;
    const fog = this.field.stage.fog as Fog | null;
    if (fog) this.fogAt = [fog.near, fog.far];
    this.sky.copy(this.field.stage.background as Color);
    this.dress();
    this.stats.showMs = performance.now() - t2;
    if (this.stats.slices) { this.stats.bakeMs = t2 - t; this.stats.bakeFrom = t; this.stats.bakeTo = t2; }
    // Another level altogether is looked at whole.
    const lv = this.ed.level, which = `${lv.name}|${lv.w}|${lv.d}`;
    if (!had && !kept.eye || kept.which !== which) this.eye = this.overlook();
    kept.which = which;
    // A walker stays where they are, unless that is now inside something.
    const body = this.body;
    if (body) { body.x = clamp(body.x, -w.w / 2 + EDGE, w.w / 2 - EDGE); body.z = clamp(body.z, -w.d / 2 + EDGE, w.d / 2 - EDGE); if (!fits(w, body.x, body.y, body.z, body.crouch ? 1.2 : 1.8)) unstick(w, body); }
    this.tell({ baking: null, problem: null });
    this.mark();
    this.poke();
  }
  /** Shows the same world again, as at night the walker sees less than someone looking round. */
  private reshow() {
    const c = cache, w = this.world, b = w && c?.world === w ? (this.state.night ? c.night : c.day) : null;
    if (w && b && this.state.night) { this.field.setWorld(w, b, true, !this.state.walking); this.sky.copy(this.field.stage.background as Color); }
    this.dress(); this.poke();
  }
  /** A slice at a time, with how far along shown. Null if a newer bake took its place. */
  private async bake(w: World, night: boolean, run: number): Promise<Scene | null> {
    const c = cache?.world === w ? cache : (cache = { world: w }), had = night ? c.night : c.day;
    if (had) { this.stats.slices = 0; return had; }
    const it = bake(night ? w : byDay(w));
    let slices = 0, worst = 0;
    for (let t = performance.now(); ;) {
      const r = it.next(), now = performance.now();
      if (r.done) {
        worst = Math.max(worst, now - t); slices++;
        this.stats.slices = slices; this.stats.worstSlice = worst;
        c[night ? 'night' : 'day'] = r.value;
        return r.value;
      }
      if (now - t > SLICE) {
        worst = Math.max(worst, now - t); slices++;
        this.tell({ baking: r.value });
        await new Promise(f => setTimeout(f));
        if (run !== this.run || this.gone) return null;
        t = performance.now();
      }
    }
  }
  /** Fog, the cut and the sky for looking round, or the game's own for walking. */
  private dress() {
    const f = this.field, w0 = this.world?.backdrop.land, walking = this.state.walking, cut = walking ? null : this.state.cut, fog = f.stage.fog as Fog | null;
    if (fog) [fog.near, fog.far] = walking ? this.fogAt : w0 ? [700, 2300] : [600, 1800];
    f.cam.far = walking ? 1600 : 2400;
    f.cutAbove(cut);
    if (f.stage.background instanceof Color) f.stage.background.copy(cut !== null && cut < 0 ? new Color(EARTH) : this.sky);
    this.marks.visible = !walking;
  }
  /** Outlines round what is selected. */
  private mark() {
    const ed = this.ed;
    this.marked = ed.doc;
    this.marks.clear();
    for (const i of ed.sel) {
      if (i >= ed.level.pieces.length) continue;
      const [x0, z0, x1, z1] = ed.bounds(i), sh = ed.shape(i), y = ed.yOf(i), y0 = y + sh.y0, y1 = y + Math.max(sh.y1, sh.y0 + 0.2);
      const m = new LineSegments(this.edges, this.gold);
      m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.scale.set(x1 - x0 + 0.06, y1 - y0 + 0.06, z1 - z0 + 0.06); m.renderOrder = 1000;
      this.marks.add(m);
    }
    this.poke();
  }

  // ---- looking round
  /** The whole level in sight, from the south. */
  private overlook(): Orbit {
    const { w, d } = this.ed.level, el = 0.85, aspect = this.w / this.h || 1.6, t = Math.tan(FOV * Math.PI / 360);
    const dist = 1.04 * Math.max(w / 2 / (t * aspect), (d / 2 * Math.sin(el) + 6 * Math.cos(el)) / t) + d / 4 * Math.cos(el);
    return { x: 0, y: 0, z: 0, dist, yaw: 0, el };
  }
  private frameSelection() {
    const ed = this.ed, b = ed.sel.map(i => ed.bounds(i)), x0 = Math.min(...b.map(r => r[0])), z0 = Math.min(...b.map(r => r[1])), x1 = Math.max(...b.map(r => r[2])), z1 = Math.max(...b.map(r => r[3]));
    this.eye = { ...this.eye, x: (x0 + x1) / 2, z: (z0 + z1) / 2, y: ed.yOf(ed.sel[0]), dist: Math.max(8, Math.hypot(x1 - x0, z1 - z0) * 1.3) };
    this.poke();
  }
  private aim() {
    const o = this.eye, c = Math.cos(o.el), cam = this.field.cam;
    cam.position.set(o.x + Math.sin(o.yaw) * c * o.dist, o.y + Math.sin(o.el) * o.dist, o.z + Math.cos(o.yaw) * c * o.dist);
    cam.rotation.set(-o.el, o.yaw, 0); cam.fov = FOV;
  }
  /** The way into the scene through a point on the canvas. */
  private ray(e: { clientX: number; clientY: number }) {
    const r = this.canvas.getBoundingClientRect(), cam = this.field.cam;
    cam.aspect = r.width / r.height || 1; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    return new Vector3((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2, 0.5).unproject(cam).sub(cam.position).normalize();
  }
  /** What a point on the canvas shows, under the cut if there is one. */
  private hit(e: { clientX: number; clientY: number }): Hit | null {
    const w = this.world;
    if (!w) return null;
    if (!this.state.walking) this.aim();
    const d = this.ray(e), o = this.field.cam.position.clone(), cut = this.state.walking ? null : this.state.cut;
    if (cut !== null && o.y > cut) { if (d.y >= 0) return null; o.addScaledVector(d, (cut - o.y) / d.y); }
    let h = cast(w, o.x, o.y, o.z, d.x, d.y, d.z, 3000);
    // Starting inside something cut open, it goes on until it comes out.
    for (let i = 0; h && h.dist < 1e-3 && i < 40; i++) { o.addScaledVector(d, 0.1); h = cast(w, o.x, o.y, o.z, d.x, d.y, d.z, 3000); }
    return h && h.dist >= 1e-3 ? h : null;
  }
  /** The piece something seen belongs to: the smallest whose footprint and height take in the point. */
  private pieceAt(x: number, y: number, z: number): number {
    const ed = this.ed;
    let best = -1, area = Infinity;
    for (let i = 0; i < ed.level.pieces.length; i++) {
      const sh = ed.shape(i), py = ed.yOf(i);
      if (y < py + sh.y0 - 0.3 || y > py + Math.max(sh.y1, sh.y0 + 0.2) + 0.3) continue;
      if (!ed.rects(i).some(r => x >= r[0] - 0.05 && x <= r[2] + 0.05 && z >= r[1] - 0.05 && z <= r[3] + 0.05)) continue;
      const b = ed.bounds(i), a = (b[2] - b[0]) * (b[3] - b[1]);
      if (a < area - 1e-6) { best = i; area = a; }
    }
    return best;
  }
  /** Whether a piece can be seen at all, as things are cut. What is underground can't be from above, until the ground is cut away. */
  private inSight(i: number) {
    const ed = this.ed, p = ed.level.pieces[i], cut = this.state.cut, y = ed.yOf(i) + ed.shape(i).y0;
    if (known(p.piece)?.layer === 'underground' && !(cut !== null && cut <= 0) && this.eye.el >= 0) return false;
    return cut === null || y < cut;
  }
  /** The outline on screen of a box in the scene, without what is behind the eye. */
  private outline(r: Rect, y0: number, y1: number): Pt[] {
    const cam = this.field.cam, near = 0.1, f = new Vector3(), right = new Vector3(), up = new Vector3(), k = this.h / 2 / Math.tan(FOV * Math.PI / 360);
    cam.matrixWorld.extractBasis(right, up, f);
    const at = [0, 1, 2, 3, 4, 5, 6, 7].map(n => { const v = new Vector3(n & 1 ? r[2] : r[0], n & 2 ? y1 : y0, n & 4 ? r[3] : r[1]).sub(cam.position); return new Vector3(v.dot(right), v.dot(up), -v.dot(f)); });
    const seen = at.filter(v => v.z >= near);
    for (let n = 0; n < 8; n++) for (const b of [1, 2, 4]) if (!(n & b)) {
      const p = at[n], q = at[n | b];
      if ((p.z < near) !== (q.z < near)) seen.push(p.clone().lerp(q, (near - p.z) / (q.z - p.z)));
    }
    return hull(seen.map((v): Pt => [this.w / 2 + v.x / v.z * k, this.h / 2 - v.y / v.z * k]));
  }
  /** Those a marquee takes, in pixels on the canvas. */
  private within(r: Rect): number[] {
    const ed = this.ed, cam = this.field.cam, out: number[] = [];
    this.aim(); cam.updateMatrixWorld();
    ed.level.pieces.forEach((_, i) => {
      if (!this.inSight(i)) return;
      const sh = ed.shape(i), y = ed.yOf(i), y0 = y + sh.y0, y1 = Math.min(this.state.cut ?? Infinity, y + Math.max(sh.y1, sh.y0 + 0.2));
      if (!touches(this.outline(ed.bounds(i), y0, y1), r)) return;
      const hulls = ed.rects(i).map(q => this.outline(q, y0, y1));
      if (hulls.some(h => touches(h, r)) && !hulls.some(h => around(h, r))) out.push(i);
    });
    return out;
  }
  private onCanvas(x: number, y: number): Pt { const r = this.canvas.getBoundingClientRect(); return [x - r.left, y - r.top]; }
  private down(e: PointerEvent) {
    if (this.state.walking) { if (!this.input.locked && !this.input.waiting) this.input.resume(); return; }
    this.canvas.focus();
    this.touched = byTouch(e);
    if (this.touched) {
      this.canvas.setPointerCapture(e.pointerId);
      this.fingers.down(e.pointerId, this.onCanvas(e.clientX, e.clientY));
      this.mouse = { clientX: e.clientX, clientY: e.clientY };
      // A second finger calls off what the first began.
      if (this.fingers.count > 1) { if (!this.dropBox()) this.drag = null; if (this.hands.grabbing) this.hands.end(false); return; }
    }
    if (this.hands.grabbing && e.button !== 1) { this.hands.end(e.button === 0); return; }
    if (this.drag) return;
    this.canvas.setPointerCapture(e.pointerId);
    // Blender's: the middle button turns, with Shift pans, with Ctrl zooms; Alt with the left button stands in for it. The right button pans as well.
    const mid = e.button === 1 || (e.button === 0 && e.altKey) || (this.touched && !this.hands.boxing);
    const what = this.touched && mid && !this.ed.placing && this.held(e) ? 'carry' : e.button === 2 ? 'pan' : !mid ? 'box' : e.shiftKey ? 'pan' : e.ctrlKey || e.metaKey ? 'zoom' : 'turn';
    this.drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, what, base: this.ed.sel, moved: false, id: e.pointerId };
  }
  private move(e: PointerEvent) {
    if (this.state.walking) return;
    if (byTouch(e) && this.fingers.count) {
      const two = this.fingers.move(e.pointerId, this.onCanvas(e.clientX, e.clientY));
      if (two) { this.pan(two.dx, two.dy); const r = this.canvas.getBoundingClientRect(); this.zoomAt(1 / two.by, { clientX: two.at[0] + r.left, clientY: two.at[1] + r.top }); }
      if (this.fingers.pinched) return;
    }
    this.mouse = { clientX: e.clientX, clientY: e.clientY };
    const g = this.drag;
    if (!g) { if (this.hands.grabbing) this.hands.follow(e.altKey); return; }
    if (e.pointerId !== g.id) return;
    if (Math.hypot(e.clientX - g.sx, e.clientY - g.sy) > (byTouch(e) ? SLOP : 4)) { if (g.what === 'carry' && !g.moved) { this.mouse = { clientX: g.sx, clientY: g.sy }; this.hands.grab(false, this.ed.axis); this.mouse = { clientX: e.clientX, clientY: e.clientY }; } g.moved = true; }
    if (!g.moved) return;
    if (g.what === 'carry') { this.hands.follow(e.altKey); return; }
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    g.x = e.clientX; g.y = e.clientY;
    if (g.what === 'box' && !this.ed.placing) {
      const r = rectOf(this.onCanvas(g.sx, g.sy), this.onCanvas(e.clientX, e.clientY)), s = this.band.style;
      this.band.hidden = false; s.left = r[0] + 'px'; s.top = r[1] + 'px'; s.width = r[2] - r[0] + 'px'; s.height = r[3] - r[1] + 'px';
      this.ed.select(combine(g.base, this.within(r), this.hands.mode(e)));
    } else if (g.what === 'pan') this.pan(dx, dy);
    else if (g.what === 'zoom') { this.eye.dist = clamp(this.eye.dist * Math.exp(dy * 0.01), 2, 900); this.poke(); }
    else this.orbit(dx, dy);
  }
  private orbit(dx: number, dy: number) { const o = this.eye; o.yaw -= dx * 0.006; o.el = clamp(o.el + dy * 0.005, -1.2, 1.55); this.poke(); }
  private pan(dx: number, dy: number) {
    const o = this.eye, k = o.dist * 2 * Math.tan(FOV * Math.PI / 360) / this.h, s = Math.sin(o.yaw), c = Math.cos(o.yaw), tall = Math.max(0.35, Math.sin(Math.abs(o.el)));
    o.x += -c * dx * k - s * dy * k / tall;
    o.z += s * dx * k - c * dy * k / tall;
    this.keepIn(); this.poke();
  }
  private side(k: 1 | 3 | 7, other: boolean) {
    const o = this.eye;
    if (k === 7) { o.yaw = 0; o.el = other ? -1.2 : 1.55; } else { o.yaw = (k === 1 ? 0 : Math.PI / 2) + (other ? Math.PI : 0); o.el = 0.02; }
    this.poke();
  }
  private up(e: PointerEvent) {
    if (byTouch(e)) this.fingers.up(e.pointerId);
    const g = this.drag;
    if (!g || e.pointerId !== g.id) return;
    this.drag = null; this.band.hidden = true;
    if (this.canvas.hasPointerCapture(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId);
    if (g.what === 'box') { this.hands.boxing = false; this.canvas.style.cursor = ''; }
    if (g.what === 'carry' && g.moved) { this.hands.end(e.type === 'pointerup'); return; }
    if (e.type !== 'pointerup') { if (g.what === 'box') this.ed.select(g.base); return; }
    if ((g.moved && !(this.ed.placing && g.what === 'box')) || e.button !== 0 || (g.what !== 'box' && !byTouch(e))) return;
    if (this.ed.placing) { const { id, turn } = this.ed.placing; this.put(e, id, turn); if (!e.shiftKey && !this.ed.adding) this.ed.set({ placing: null }); return; }
    // A click selects what it is on, as on the plan.
    const h = this.hit(e), exact = h ? this.pieceAt(h.x, h.y - (h.ny > 0 ? 0.01 : 0) + (h.ny < 0 ? 0.01 : 0), h.z) : -1, i = exact < 0 && byTouch(e) ? this.nearby(e) : exact, sel = this.ed.sel, mode = this.hands.mode(e);
    this.ed.select(i < 0 ? (mode === 'set' ? [] : sel) : combine(sel, [i], mode === 'add' && sel.includes(i) ? 'take' : mode));
  }
  /** Whether a finger here covers any of a piece as it looks on screen. */
  private covers(i: number, e: { clientX: number; clientY: number }) {
    const ed = this.ed, [x, y] = this.onCanvas(e.clientX, e.clientY), r: Rect = [x - NEARBY, y - NEARBY, x + NEARBY, y + NEARBY], sh = ed.shape(i), y0 = ed.yOf(i) + sh.y0, y1 = Math.min(this.state.cut ?? Infinity, ed.yOf(i) + Math.max(sh.y1, sh.y0 + 0.2));
    return this.inSight(i) && ed.rects(i).some(q => touches(this.outline(q, y0, y1), r));
  }
  /** Whether a finger here is on something selected. */
  private held(e: { clientX: number; clientY: number }) { this.aim(); this.field.cam.updateMatrixWorld(); return this.ed.sel.some(i => this.covers(i, e)); }
  /** The smallest piece a finger covers. */
  private nearby(e: { clientX: number; clientY: number }) {
    this.aim(); this.field.cam.updateMatrixWorld();
    let best = -1, area = Infinity;
    this.ed.level.pieces.forEach((_, i) => { const b = this.ed.bounds(i), a = (b[2] - b[0]) * (b[3] - b[1]); if (a < area && this.covers(i, e)) { best = i; area = a; } });
    return best;
  }
  private putAt = -Infinity;
  /** Puts down a piece where a point on the canvas falls. It finds its own height, unless something is cut away: then it stands on what is seen. */
  private put(e: PointerEvent | DragEvent, id: string, turn: number) {
    const ed = this.ed, h = this.hit(e), q = known(id), step = e.altKey ? 0.01 : 0.1;
    this.from.y = 0;
    const at = h ?? this.onLevel(e), { w, d } = ed.level;
    if (!at || Math.abs(at.x) > w / 2 || Math.abs(at.z) > d / 2) return ed.say('That is off the map.');
    const s = q?.digs ? 1 : step;
    this.putAt = e.timeStamp;
    ed.seal(); ed.do(doc => add(doc, { piece: id, x: snap(at.x, s), z: snap(at.z, s), turn, y: h && h.ny > 0 && this.state.cut !== null && !q?.digs ? round(h.y) : undefined })); ed.seal();
  }
  /** Puts back what was selected before the marquee being drawn. */
  private dropBox() {
    const g = this.drag;
    if (g?.what !== 'box') return false;
    this.drag = null; this.band.hidden = true; this.ed.select(g.base);
    return true;
  }
  /** Where the pointer is on the level a grab goes along, if it points at it. */
  private onLevel(e: { clientX: number; clientY: number }) {
    this.aim();
    const d = this.ray(e), p = this.field.cam.position, t = Math.abs(d.y) < 0.02 ? -1 : (this.from.y - p.y) / d.y;
    return t > 0 && t < 2000 ? { x: p.x + d.x * t, z: p.z + d.z * t } : null;
  }
  private beginGrab() {
    const r = this.canvas.getBoundingClientRect(), e = this.mouse ??= { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }, b = this.ed.sel.map(i => this.ed.bounds(i)), f = this.from;
    f.y = this.ed.yOf(this.ed.sel[0]); f.clientY = e.clientY;
    // Up and down goes by how far off the selection is.
    this.aim();
    const x = (b[0][0] + b[0][2]) / 2, z = (b[0][1] + b[0][3]) / 2;
    f.up = this.field.cam.position.distanceTo(new Vector3(x, f.y, z)) * 2 * Math.tan(FOV * Math.PI / 360) / this.h;
    const at = this.onLevel(e) ?? { x, z };
    f.x = at.x; f.z = at.z;
  }
  private grabbed() {
    const e = this.mouse, f = this.from;
    if (!e) return null;
    const up = (f.clientY - e.clientY) * f.up, at = this.onLevel(e);
    return at ? { x: at.x - f.x, z: at.z - f.z, up } : this.hands.axis === 'z' ? { x: 0, z: 0, up } : null;
  }
  private wheel(e: WheelEvent) {
    e.preventDefault();
    if (this.state.walking) return;
    const mouseWheel = this.wheels.mouse(e);
    if (!e.ctrlKey && !e.metaKey && !mouseWheel) {
      // Two fingers on a trackpad turn the level the way they go, as dragging does, and with Shift slide it.
      if (e.shiftKey) this.pan(-e.deltaX, -e.deltaY); else this.orbit(-e.deltaX, -e.deltaY);
      return;
    }
    this.zoomAt(Math.exp(e.deltaY * (e.deltaMode === 1 ? 0.05 : mouseWheel ? 0.0015 : 0.01)), e);
  }
  /** Towards what is under a point, on the level looked at. */
  private zoomAt(by: number, e: { clientX: number; clientY: number }) {
    const o = this.eye, dist = clamp(o.dist * by, 2, 900), f = 1 - dist / o.dist;
    this.aim();
    const d = this.ray(e), p = this.field.cam.position;
    if (d.y < -0.02) {
      const t = Math.min((o.y - p.y) / d.y, o.dist * 3);
      o.x += (p.x + d.x * t - o.x) * f; o.z += (p.z + d.z * t - o.z) * f;
      this.keepIn();
    }
    o.dist = dist;
    this.poke();
  }
  private keepIn() { const { w, d } = this.ed.level, o = this.eye; o.x = clamp(o.x, -w, w); o.z = clamp(o.z, -d, d); }

  // ---- walking
  private walk(h: Hit | null) {
    const w = this.world;
    if (!w || this.state.walking) return;
    this.hands.end(true);
    let x: number, y: number, z: number;
    if (h) { x = h.x + h.nx * 0.35; y = h.y + (h.ny < 0 ? -1.85 : 0.02); z = h.z + h.nz * 0.35; }
    else { const s = w.spawns[0] ?? { x: 0, y: groundAt(w, 0, 0), z: 0 }; ({ x, y, z } = s); }
    x = clamp(x, -w.w / 2 + EDGE, w.w / 2 - EDGE); z = clamp(z, -w.d / 2 + EDGE, w.d / 2 - EDGE);
    const b = newBody(x, Math.max(y, -20), z);
    unstick(w, b);
    this.body = b; this.prev = { x: b.x, y: b.y, z: b.z }; this.acc = 0; this.eyeY = EYE; this.climb.reset();
    this.input.yaw = this.eye.yaw; this.input.pitch = 0;
    this.input.night = this.state.night; this.input.light = false;
    this.tell({ walking: true });
    this.input.resume();
    this.canvas.focus();
    this.reshow();
  }
  /** One frame of walking: the game's own ticks, and the eye eased over steps as it does there. */
  private stride(dt: number) {
    const w = this.world!, b = this.body!, input = this.input;
    if (input.menu) { this.stop(); return; }
    this.acc = Math.min(this.acc + dt, TICK * 8);
    while (this.acc >= TICK) {
      this.acc -= TICK;
      this.climb.tick(0);
      const c = tidy(input.tick(TICK)), y = b.y, was = b.ground;
      this.prev = { x: b.x, y: b.y, z: b.z };
      step(w, b, c);
      const rise = b.y - y;
      if (b.ground && was && Math.abs(rise) > 0.12 && Math.abs(rise) < 0.7) this.climb.tick(rise);
    }
    this.duck.classList.toggle('on', input.ducking); this.lamp.classList.toggle('on', input.light); this.lamp.hidden = !input.night;
    const f = this.acc / TICK, cam = this.field.cam, p = this.prev;
    this.climb.fade(dt);
    this.eyeY += ((b.crouch ? EYE_LOW : EYE) - this.eyeY) * Math.min(1, dt * 16);
    cam.position.set(p.x + (b.x - p.x) * f, p.y + (b.y - p.y) * f + this.eyeY + this.climb.at(f), p.z + (b.z - p.z) * f);
    cam.rotation.set(input.pitch, input.yaw, 0); cam.fov = input.prefs.fov;
    this.field.shine(input.light ? [{ x: cam.position.x, y: cam.position.y, z: cam.position.z, yaw: input.yaw, pitch: input.pitch, mine: true }] : []);
  }

  // ---- drawing, only when something changed, or every frame while walking
  private poke() { if (!this.frame && !this.gone) this.frame = requestAnimationFrame(t => this.draw(t)); }
  private draw(now: number) {
    this.frame = 0;
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : TICK;
    this.last = now;
    if (this.state.walking && this.body) { this.stride(dt); if (this.state.walking) this.poke(); }
    if (!this.state.walking) { this.aim(); this.field.shine([]); }
    // Looking round draws only now and then, so the game's own pacing mustn't take that for a slow machine.
    this.field.render(this.state.walking ? dt : TICK, false, this.w, this.h);
  }
  private tell(s: Partial<State>) { Object.assign(this.state, s); if (!this.gone) this.say({ ...this.state }); }
}
