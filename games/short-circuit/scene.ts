// Paints a room from straight above: the floor, the road, what stands on it and over it, and then the light.
// Canvas y runs down and the room's runs up, so everything is drawn at (x, -y).
import * as T from './track.ts';
import { edges, reach, type Edge, type Pt } from './light.ts';
import { car, stuff, top, under } from './toys.ts';
import { COLORS } from '../../shared/protocol.ts';
import { hash, shade } from '../../shared/client/draw.ts';

export const INK = '#33202a';
type G = CanvasRenderingContext2D;
type Look = { floor: [string, string]; line: string; road: [string, string]; wall: string; kerb: string[]; night: string; deck: string };
const KERB = ['#b94a43', '#4579a8', '#c09a3f', '#619653'];
export const LOOKS: Record<T.Room, Look> = {
  bedroom: { floor: ['#a9805f', '#a0775a'], line: '#80583f', road: ['#d9bd8f', '#d2b587'], wall: '#6f5a8f', kerb: KERB, night: '#776fa0', deck: '#c9a36c' },
  kitchen: { floor: ['#d8d0bd', '#a9b8b4'], line: '#948f86', road: ['#c9b59a', '#c2ad91'], wall: '#4d7a78', kerb: ['#d9674d', '#f5f1e6'], night: '#7d87a6', deck: '#b9c3c7' },
  lounge: { floor: ['#8a6653', '#835f4e'], line: '#654537', road: ['#c99f7d', '#c29875'], wall: '#7a4650', kerb: ['#7a4f5f', '#c9a04b', '#5a7a85'], night: '#7d6f98', deck: '#b5674f' },
  attic: { floor: ['#85705c', '#7c6854'], line: '#55453a', road: ['#b9a283', '#b29b7b'], wall: '#4f4a55', kerb: ['#c9b08a', '#9c7a52'], night: '#6f7094', deck: '#a37b4f' },
};
const DARK = '#100e26';

export type Shown = { id: number; x: number; y: number; z: number; a: number; steer: number; color: number; charge: number; coil: number; boost: boolean; drift: boolean; brake: boolean; pad: boolean; ghost: boolean; mine: boolean; speed: number; label?: string };
export type Spark = { x: number; y: number; z?: number; r: number; c: string; a: number };
export type Arc = { x: number; y: number; x2: number; y2: number; a: number };
export type Moment = { now: number; t: number; cars: Shown[]; /** 0 lit to 1 dark. */ dark: number; /** Who has long headlights. */ beams: number; armed: boolean; sparks: Spark[]; arcs: Arc[]; still: boolean };
export type Crop = { x: number; top: number; w: number; h: number };
export const WHOLE: Crop = { x: 0, top: T.H, w: T.W, h: T.H };

export function ribbon(g: G, t: T.Track, s: number, len: number, d1: number, d2: number) {
  const n = Math.max(1, Math.ceil(len / 1.2));
  g.beginPath();
  for (let i = 0; i <= n; i++) { const p = t.spot(s + (len * i) / n, d1); g.lineTo(p.x, -p.y); }
  for (let i = n; i >= 0; i--) { const p = t.spot(s + (len * i) / n, d2); g.lineTo(p.x, -p.y); }
  g.closePath();
}
const path = (g: G, pts: readonly Pt[]) => { g.beginPath(); for (const p of pts) g.lineTo(p.x, -p.y); g.closePath(); };
const halos = new Map<string, HTMLCanvasElement>();
/** A round soft light. Each colour is painted once and then stamped. */
const glow = (g: G, x: number, y: number, r: number, c: string, a: number) => {
  let cv = halos.get(c);
  if (!cv) {
    cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const h = cv.getContext('2d')!, q = h.createRadialGradient(32, 32, 0, 32, 32, 32);
    q.addColorStop(0, c); q.addColorStop(1, c.slice(0, 7) + '00'); h.fillStyle = q; h.fillRect(0, 0, 64, 64);
    halos.set(c, cv);
  }
  g.globalAlpha = Math.max(0, Math.min(1, a)); g.drawImage(cv, x - r, -y - r, r * 2, r * 2); g.globalAlpha = 1;
};
/** The stretches of road that are up on a bridge, or that aren't. */
function runs(t: T.Track, high: boolean): [s: number, len: number][] {
  const is = (i: number) => t.pts[T.mod(i, t.n)].z >= T.DECK === high, out: [number, number][] = [];
  const first = Array.from({ length: t.n }, (_, i) => i).find(i => is(i) && !is(i - 1));
  if (first === undefined) return is(0) ? [[0, t.len]] : [];
  for (let i = first, start = -1; i <= first + t.n; i++) {
    if (is(i) && i < first + t.n && start < 0) start = i;
    else if (start >= 0 && (!is(i) || i === first + t.n)) { out.push([start * t.step, (i - start) * t.step]); start = -1; }
  }
  return out;
}

export class Stage {
  readonly track: T.Track; readonly k: number; readonly crop: Crop;
  private base: HTMLCanvasElement; private deck: HTMLCanvasElement; private over: HTMLCanvasElement; private lit: HTMLCanvasElement; private clean: HTMLCanvasElement; private map: HTMLCanvasElement;
  private look: Look; private walls: Edge[]; private faded = 0;
  private bridges: [number, number][];
  /** The only parts of the bridge and furniture layers with anything on them. */
  private decks: Crop[]; private tops: Crop[];

  constructor(track: T.Track, k: number, crop: Crop = WHOLE) {
    this.track = track; this.k = k; this.crop = crop; this.look = LOOKS[track.def.room];
    this.bridges = runs(track, true);
    this.walls = track.def.props.flatMap(edges);
    this.base = this.sheet(k, g => this.paintBase(g));
    this.deck = this.sheet(k, g => this.paintDeck(g));
    this.over = this.sheet(k, g => this.paintOver(g));
    this.clean = this.sheet(k, g => this.blit(g, this.base));
    this.decks = this.bridges.map(([s, len]) => { const p = Array.from({ length: Math.ceil(len / 2) + 1 }, (_, i) => track.spot(s + Math.min(len, i * 2), 0)), x = Math.min(...p.map(q => q.x)) - 11, top = Math.max(...p.map(q => q.y)) + 11; return { x, top, w: Math.max(...p.map(q => q.x)) + 11 - x, h: top - Math.min(...p.map(q => q.y)) + 11 }; });
    this.tops = track.def.overs.map(o => ({ x: o.x - o.w / 2 - 5, top: o.y + o.h / 2 + 5, w: o.w + 10, h: o.h + 10 }));
    this.lit = this.sheet(k / 3, g => this.paintLit(g));
    this.map = this.sheet(k / 3, () => {});
  }
  /** Sets a canvas up in room units. */
  private place(g: G, k: number, ox = 0, oy = 0) { g.setTransform(k, 0, 0, k, ox - this.crop.x * k, oy + this.crop.top * k); }
  private sheet(k: number, paint: (g: G) => void) {
    const cv = document.createElement('canvas'), g = cv.getContext('2d')!;
    cv.width = Math.max(1, Math.round(this.crop.w * k)); cv.height = Math.max(1, Math.round(this.crop.h * k));
    this.place(g, k); paint(g);
    return cv;
  }
  private blit(g: G, cv: HTMLCanvasElement) { g.drawImage(cv, this.crop.x, -this.crop.top, this.crop.w, this.crop.h); }

  /** Only the given parts of a layer. Elsewhere it is empty. */
  private some(g: G, cv: HTMLCanvasElement, parts: readonly Crop[]) {
    const c = this.crop, k = this.k;
    for (const p of parts) {
      const x = Math.floor(Math.max(0, p.x - c.x) * k), y = Math.floor(Math.max(0, c.top - p.top) * k), x2 = Math.min(cv.width, Math.ceil((p.x + p.w - c.x) * k)), y2 = Math.min(cv.height, Math.ceil((c.top - p.top + p.h) * k));
      if (x2 > x && y2 > y) g.drawImage(cv, x, y, x2 - x, y2 - y, c.x + x / k, -c.top + y / k, (x2 - x) / k, (y2 - y) / k);
    }
  }

  // ---- what never changes, painted once ----
  private paintBase(g: G) {
    const { track: t, look: L } = this, def = t.def;
    g.fillStyle = L.floor[0]; g.fillRect(0, -T.H, T.W, T.H);
    if (def.room === 'kitchen') { for (let x = 0; x < T.W / 8; x++) for (let y = 0; y < T.H / 8; y++) { g.fillStyle = L.floor[(x + y) % 2]; g.fillRect(x * 8, -y * 8 - 8, 8, 8); } }
    else {
      const wide = def.room === 'attic' ? 6 : 4;
      for (let i = 0; i * wide < T.H; i++) {
        for (let x = -hash(i) * 30; x < T.W; x += 34) { g.fillStyle = shade(L.floor[0], (hash(i * 7 + x) - 0.5) * 0.16); g.fillRect(x, -i * wide - wide, 34, wide); g.fillStyle = L.line; g.fillRect(x, -i * wide - wide, 0.14, wide); }
        g.fillStyle = L.line; g.fillRect(0, -i * wide - 0.07, T.W, 0.14);
      }
    }
    for (const p of def.props) if (p.kind === 'mat') stuff(g, p);
    // The road, and the slopes up to bridges.
    const low = runs(t, false), soft = (blur: number, c: string, draw: () => void) => { g.save(); g.shadowColor = c; g.shadowBlur = blur * this.k; draw(); g.restore(); };
    for (const [s, len] of low) { ribbon(g, t, s - 0.1, len + 0.2, -t.at(s).half - 1.1, t.at(s).half + 1.1); g.fillStyle = INK + '40'; g.fill(); }
    for (const [s, len] of low) this.road(g, s, len);
    // Under a bridge it is darker.
    for (const [s, len] of this.bridges) soft(2.5, '#1a1024', () => { ribbon(g, t, s + 1.5, len - 3, -6.2, 6.2); g.fillStyle = '#1a102488'; g.fill(); });
    for (const z of def.zones) this.zone(g, z);
    for (const r of def.ramps) this.ramp(g, r);
    this.line(g);
    for (const [s, len] of low) this.kerbs(g, s, len);
    for (const p of def.props) if (p.kind !== 'mat') { g.save(); g.shadowColor = '#1a1024a0'; g.shadowBlur = 1.6 * this.k; g.shadowOffsetX = 0.5 * this.k; g.shadowOffsetY = 0.7 * this.k; stuff(g, p); g.restore(); }
    // Skirting all the way round.
    g.strokeStyle = INK; g.lineWidth = 2.4; g.strokeRect(0, -T.H, T.W, T.H);
    g.strokeStyle = L.wall; g.lineWidth = 2; g.strokeRect(0, -T.H, T.W, T.H);
    g.strokeStyle = shade(L.wall, 0.35); g.lineWidth = 0.4; g.strokeRect(0.8, -T.H + 0.8, T.W - 1.6, T.H - 1.6);
  }
  private road(g: G, s: number, len: number) {
    const { track: t, look: L } = this;
    for (let i = 0; i * t.step < len; i++) {
      const at = s + i * t.step, p = t.at(at + t.step / 2), z = p.z;
      ribbon(g, t, at - 0.04, t.step + 0.08, -p.half, p.half);
      g.fillStyle = z > 0.1 ? shade(L.deck, Math.min(0.16, z * 0.04) - (Math.round(at / 3) % 2) * 0.05) : L.road[Math.floor(T.mod(at, t.len) / 6) % 2];
      g.fill();
    }
    g.setLineDash([1.6, 2.2]); g.lineWidth = 0.16; g.strokeStyle = '#fff6e066';
    g.beginPath(); for (let i = 0; i * t.step <= len; i++) { const p = t.at(s + i * t.step); g.lineTo(p.x, -p.y); } g.stroke(); g.setLineDash([]);
  }
  private kerbs(g: G, s: number, len: number) {
    const { track: t, look: L } = this, n = Math.round(len / 2.6), step = len / n;
    g.lineJoin = 'round';
    for (let i = 0; i < n; i++) for (const side of [-1, 1]) {
      const p = t.at(s + (i + 0.5) * step), h = p.half, q = t.spot(s + (i + 0.5) * step, side * (h + 0.45)), long = step * (1 + p.bend * side * -h) - 0.1;
      if (long < 0.3) continue;
      const c = L.kerb[(i + (side > 0 ? 2 : 0)) % L.kerb.length];
      g.save(); g.translate(q.x, -q.y); g.rotate(p.a);
      g.beginPath(); g.roundRect(-0.45, -long / 2, 0.9, long, 0.15); g.fillStyle = c; g.fill(); g.strokeStyle = INK; g.lineWidth = 0.14; g.stroke();
      g.fillStyle = shade(c, 0.3); g.fillRect(-0.28, -long / 2 + 0.2, 0.2, Math.max(0, long - 0.4));
      g.restore();
    }
  }
  private zone(g: G, z: T.Zone) {
    const { track: t } = this, patch = (grow: number) => ribbon(g, t, z.s - grow, z.len + grow * 2, z.d - z.w / 2 - grow, z.d + z.w / 2 + grow);
    /** Draws in the middle of the zone, facing along the road. */
    const each = (gap: number, draw: () => void) => { const n = Math.max(1, Math.round(z.len / gap)); for (let i = 0; i < n; i++) { const s = z.s + (z.len * (i + 0.5)) / n, p = t.spot(s, z.d); g.save(); g.translate(p.x, -p.y); g.rotate(t.at(s).a); draw(); g.restore(); } };
    if (z.kind === 'pad') {
      patch(0.15); g.fillStyle = INK; g.fill(); patch(-0.1); g.fillStyle = '#3c9f58'; g.fill(); patch(-0.45); g.strokeStyle = '#8ef0a0'; g.lineWidth = 0.14; g.stroke();
      each(4.6, () => bolt(g, 1.15, '#fff59a'));
    } else if (z.kind === 'zip') {
      patch(0.1); g.fillStyle = INK; g.fill(); patch(-0.05); g.fillStyle = '#f08a24'; g.fill();
      each(1.5, () => { g.strokeStyle = '#ffe08a'; g.lineWidth = 0.42; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(-1.1, 0.5); g.lineTo(0, -0.4); g.lineTo(1.1, 0.5); g.stroke(); });
    } else if (z.kind === 'rug') {
      patch(0.1); g.fillStyle = '#5a2f45'; g.fill(); patch(-0.15); g.fillStyle = '#8f4f68'; g.fill();
      patch(-0.55); g.strokeStyle = '#e0a98a'; g.lineWidth = 0.2; g.setLineDash([0.5, 0.35]); g.stroke(); g.setLineDash([]);
      each(2.2, () => { g.fillStyle = '#b5708a'; g.beginPath(); g.moveTo(0, -0.7); g.lineTo(0.8, 0); g.lineTo(0, 0.7); g.lineTo(-0.8, 0); g.fill(); });
    } else {
      for (const [grow, c] of [[0, '#4f8fb0'], [-0.35, '#79bcd8']] as const) {
        g.beginPath(); for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.283, w = 1 + (hash(i + z.s) - 0.5) * 0.14, p = t.spot(z.s + z.len / 2 + Math.cos(a) * (z.len / 2 + grow) * w, z.d + Math.sin(a) * (z.w / 2 + grow) * w); g.lineTo(p.x, -p.y); } g.closePath(); g.fillStyle = c; g.fill();
      }
      each(3.4, () => { g.strokeStyle = '#e4f6ff'; g.lineWidth = 0.26; g.lineCap = 'round'; g.beginPath(); g.arc(0.3, 0, 0.8, 3.5, 4.9); g.stroke(); });
    }
  }
  private ramp(g: G, r: T.Ramp) {
    const { track: t } = this;
    g.save(); g.shadowColor = '#1a1024'; g.shadowBlur = this.k * 1.2; ribbon(g, t, r.s + r.len - 0.6, 1.4, r.d - r.w / 2, r.d + r.w / 2); g.fillStyle = '#1a1024aa'; g.fill(); g.restore();
    ribbon(g, t, r.s - 0.1, r.len + 0.2, r.d - r.w / 2 - 0.15, r.d + r.w / 2 + 0.15); g.fillStyle = INK; g.fill();
    for (let i = 0; i < 6; i++) { ribbon(g, t, r.s + (r.len * i) / 6, r.len / 6 + 0.05, r.d - r.w / 2, r.d + r.w / 2); g.fillStyle = shade('#c98a4b', -0.18 + i * 0.1); g.fill(); }
    ribbon(g, t, r.s + r.len - 0.45, 0.45, r.d - r.w / 2, r.d + r.w / 2); g.fillStyle = '#fff3dc'; g.fill();
    const p = t.spot(r.s + r.len * 0.45, r.d);
    g.save(); g.translate(p.x, -p.y); g.rotate(t.at(r.s + r.len * 0.45).a); g.fillStyle = '#e2402b'; g.beginPath(); g.moveTo(0, -1.4); g.lineTo(1.1, 0.1); g.lineTo(0.4, 0.1); g.lineTo(0.4, 1.4); g.lineTo(-0.4, 1.4); g.lineTo(-0.4, 0.1); g.lineTo(-1.1, 0.1); g.closePath(); g.fill(); g.restore();
  }
  private line(g: G) {
    const { track: t } = this, h = t.at(0).half, n = 14;
    for (let r = 0; r < 2; r++) for (let i = 0; i < n; i++) { ribbon(g, t, r * 0.75, 0.78, -h + (i * h * 2) / n, -h + ((i + 1) * h * 2) / n); g.fillStyle = (i + r) % 2 ? '#fff6e0' : INK; g.fill(); }
  }
  private paintDeck(g: G) {
    const { track: t } = this;
    for (const [s, len] of this.bridges) {
      g.save(); g.shadowColor = '#1a1024c0'; g.shadowBlur = 1.8 * this.k; g.shadowOffsetX = 0.8 * this.k; g.shadowOffsetY = 1.1 * this.k;
      ribbon(g, t, s + 2.5, len - 5, -t.at(s).half - 0.9, t.at(s).half + 0.9); g.fillStyle = INK; g.fill(); g.restore();
      ribbon(g, t, s - 0.1, len + 0.2, -t.at(s).half - 0.9, t.at(s).half + 0.9); g.fillStyle = INK; g.fill();
      this.road(g, s - 0.1, len + 0.2);
    }
    // Wheels, sockets and stripes on a bridge.
    g.save(); for (const z of t.def.zones) if (t.at(z.s).z >= T.DECK) this.zone(g, z); g.restore();
    for (const [s, len] of this.bridges) this.kerbs(g, s, len);
  }
  private paintOver(g: G) {
    for (const o of this.track.def.overs) {
      g.save(); g.shadowColor = '#1a1024a0'; g.shadowBlur = 3 * this.k; g.fillStyle = '#1a102418'; g.fillRect(o.x - o.w / 2, -o.y - o.h / 2, o.w, o.h); g.restore();
      top(g, o);
    }
  }
  /** The room with its lamps on. Each lamp is many small ones, so shadows are soft. */
  private paintLit(g: G) {
    const { track: t, look: L } = this;
    g.fillStyle = L.night; g.fillRect(this.crop.x, -this.crop.top, this.crop.w, this.crop.h);
    g.save(); for (const o of t.def.overs) { g.shadowColor = '#241a38'; g.shadowBlur = this.k * 2; g.fillStyle = '#241a3855'; g.fillRect(o.x - o.w / 2, -o.y - o.h / 2, o.w, o.h); } g.restore();
    g.globalCompositeOperation = 'lighter';
    const solid = [...this.walls, ...t.def.blocks.filter(b => !b.swing).map(b => ({ ...t.spot(b.s, b.d), r: b.r }))], N = 9;
    for (const l of t.def.lamps) {
      const q = g.createRadialGradient(l.x, -l.y, 0, l.x, -l.y, l.r);
      q.addColorStop(0, l.color); q.addColorStop(0.35, l.color + '90'); q.addColorStop(0.7, l.color + '30'); q.addColorStop(1, l.color + '00');
      for (let i = 0; i < N; i++) {
        const a = (i / N) * 6.283, o = { x: l.x + Math.cos(a) * 1.5, y: l.y + Math.sin(a) * 1.5 };
        path(g, reach(o, 0, Math.PI, l.r, solid, 150, 1.6)); g.globalAlpha = 0.68 / N; g.fillStyle = q; g.fill();
      }
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }

  // ---- each frame ----
  /** Tyre marks. They wear away slowly. */
  mark(x: number, y: number, a: number) {
    const g = this.base.getContext('2d')!;
    g.fillStyle = '#2a182030';
    for (const l of [-0.75, 0.75]) { g.save(); g.translate(x - Math.sin(a) * 1.1 + Math.cos(a) * l, -(y - Math.cos(a) * 1.1 - Math.sin(a) * l)); g.rotate(a); g.fillRect(-0.18, -0.3, 0.36, 0.6); g.restore(); }
  }
  clearMarks(wear = 1) { const g = this.base.getContext('2d')!; g.globalAlpha = wear; this.blit(g, this.clean); g.globalAlpha = 1; }
  /** Whether something is overhead, so this car has to be shown through it. */
  hidden(c: Shown): boolean {
    if (this.track.def.overs.some(o => Math.abs(c.x - o.x) < o.w / 2 + 0.6 && Math.abs(c.y - o.y) < o.h / 2 + 0.6)) return true;
    return c.z < T.DECK - 1 && this.bridges.some(([s, len]) => { for (let k = 0; k <= len; k += 2) { const p = this.track.at(s + k); if (Math.hypot(p.x - c.x, p.y - c.y) < p.half + 0.9) return true; } return false; });
  }
  private at(c: Shown) { return 1 + Math.min(0.28, c.z * 0.026); }
  private shadow(g: G, c: Shown, lit: number) {
    const ground = c.z >= T.DECK ? Math.min(c.z, 6) : 0, air = Math.max(0, c.z - ground);
    let dx = 0.25, dy = -0.35;
    // It falls away from the nearest lamps.
    for (const l of this.track.def.lamps) { const x = c.x - l.x, y = c.y - l.y, d = Math.hypot(x, y) || 1; if (d < l.r) { const k = (1 - d / l.r) * 1.1 * lit; dx += (x / d) * k; dy += (y / d) * k; } }
    const n = Math.hypot(dx, dy), most = 1.3 + air * 1.1, f = n > most ? most / n : 1;
    g.save(); g.translate(c.x + dx * f * (1 + air * 0.5), -(c.y + dy * f * (1 + air * 0.5))); g.rotate(c.a);
    g.fillStyle = '#1a1024'; g.globalAlpha = 0.4 * (c.ghost ? 0.4 : 1); g.beginPath(); g.roundRect(-1.1, -1.75, 2.2, 3.5, 0.6); g.fill(); g.restore(); g.globalAlpha = 1;
  }
  private drawCar(g: G, c: Shown, m: Moment, shadow = true) {
    if (shadow) this.shadow(g, c, 1 - m.dark);
    g.save(); g.globalAlpha = c.ghost ? 0.5 : 1; g.translate(c.x, -c.y); g.rotate(c.a); const k = this.at(c); g.scale(k, k);
    car(g, c, m.now); g.restore(); g.globalAlpha = 1;
  }
  /** Draws a whole frame with the crop's top left at (ox, oy), in the canvas's pixels. */
  draw(g: G, m: Moment, ox = 0, oy = 0, k = this.k) {
    const { track: t, crop } = this, home = () => this.place(g, k, ox, oy);
    g.save(); home(); g.beginPath(); g.rect(crop.x, -crop.top, crop.w, crop.h); g.clip();
    this.blit(g, this.base);
    if (Math.abs(m.now - this.faded) > 1) { this.faded = m.now; this.clearMarks(0.08); }
    for (const w of t.def.switches) this.drawSwitch(g, w, m);
    for (const b of t.def.blocks) { const q = t.spot(b.s, T.blockD(b, m.t)); under(g, b, q.x, q.y, t.at(b.s).a, m.t); }
    const low = m.cars.filter(c => c.z < T.DECK - 0.2), high = m.cars.filter(c => c.z >= T.DECK - 0.2);
    for (const c of low) this.drawCar(g, c, m);
    this.some(g, this.deck, this.decks);
    for (const c of high) this.drawCar(g, c, m);
    this.some(g, this.over, this.tops);
    const covered = m.cars.filter(c => this.hidden(c));
    for (const c of covered) {
      g.save(); g.beginPath(); g.arc(c.x, -c.y, 3, 0, 7); g.clip(); g.globalAlpha = 0.8;
      const near = [{ x: c.x - 4, top: c.y + 4, w: 8, h: 8 }];
      this.some(g, this.base, near);
      if (c.z >= T.DECK - 0.2) this.some(g, this.deck, near);
      g.globalAlpha = 1;
      for (const o of m.cars) if (Math.hypot(o.x - c.x, o.y - c.y) < 6 && o.z >= T.DECK - 0.2 === (c.z >= T.DECK - 0.2)) this.drawCar(g, o, m);
      g.restore();
      g.strokeStyle = '#fff6e066'; g.lineWidth = 0.14; g.setLineDash([0.6, 0.5]); g.beginPath(); g.arc(c.x, -c.y, 3, 0, 7); g.stroke(); g.setLineDash([]);
    }
    this.light(g, m);
    this.glows(g, m);
    for (const c of [...m.cars].sort((a, b) => +a.mine - +b.mine)) this.tag(g, c, m);
    g.restore();
  }
  private light(g: G, m: Moment) {
    const { track: t, crop } = this, l = this.map.getContext('2d')!, lit = 1 - m.dark;
    l.globalCompositeOperation = 'source-over'; l.globalAlpha = 1; l.fillStyle = DARK; l.fillRect(crop.x, -crop.top, crop.w, crop.h);
    if (lit > 0.01) { l.globalAlpha = lit; this.blit(l, this.lit); l.globalAlpha = 1; }
    l.globalCompositeOperation = 'lighter';
    const blocks: Edge[] = t.def.blocks.map(b => ({ ...t.spot(b.s, T.blockD(b, m.t)), r: b.r })), floor = [...this.walls, ...blocks];
    for (const c of m.cars) {
      const far = (c.charge > 0 ? (m.beams === c.id ? 46 : 25) : 11), power = (c.charge > 0 ? 1 : 0.5) * (c.ghost ? 0.4 : 1) * (0.2 + m.dark * 0.8), up = c.z >= T.DECK;
      const o = { x: c.x + Math.sin(c.a) * 1.5, y: c.y + Math.cos(c.a) * 1.5 };
      const list = up ? [] : [...floor, ...m.cars.filter(q => q !== c && q.z < T.DECK && Math.hypot(q.x - c.x, q.y - c.y) < far).map(q => ({ x: q.x, y: q.y, r: 1 }))];
      for (const [spread, a] of [[0.5, 0.45], [0.3, 0.6]] as const) {
        const q = l.createRadialGradient(o.x, -o.y, 0, o.x, -o.y, far);
        q.addColorStop(0, '#fff0c8'); q.addColorStop(0.4, '#ffdc9690'); q.addColorStop(1, '#ffc86400');
        path(l, [o, ...reach(o, c.a, m.beams === c.id ? spread * 0.85 : spread, far, list, 30, 1.2)]); l.globalAlpha = a * power; l.fillStyle = q; l.fill();
      }
      l.globalAlpha = 1;
      glow(l, c.x - Math.sin(c.a) * 2, c.y - Math.cos(c.a) * 2, c.brake ? 4.5 : 3, '#ff4a3a', 0.55 * power);
      if (c.mine) glow(l, c.x, c.y, 6, '#b8b0d8', 0.8 * m.dark);
      if (c.boost) glow(l, c.x - Math.sin(c.a) * 2, c.y - Math.cos(c.a) * 2, 8, '#6ac8ff', 0.8);
    }
    for (const z of t.def.zones) if (z.kind === 'pad' || z.kind === 'zip') {
      const pad = z.kind === 'pad', beat = m.still ? 0.8 : 0.75 + Math.sin(m.now * 3 + z.s) * 0.2, n = Math.ceil(z.len / 4);
      for (let i = 0; i < n; i++) { const p = t.spot(z.s + (z.len * (i + 0.5)) / n, z.d); glow(l, p.x, p.y, pad ? 7 : 4, pad ? '#5aff8a' : '#ff9a3a', (pad ? 0.6 : 0.3) * beat * (0.35 + m.dark * 0.65)); }
    }
    for (const w of t.def.switches) { const p = t.spot(w.s, w.d); glow(l, p.x, p.y, m.armed ? 6 : 3, m.armed ? '#ffd27a' : '#7a6a9a', m.armed ? 0.8 : 0.35); }
    for (const s of m.sparks) glow(l, s.x, s.y, s.r * 11, s.c, s.a * 0.12);
    for (const a of m.arcs) glow(l, (a.x + a.x2) / 2, (a.y + a.y2) / 2, 11, '#fff59a', a.a);
    l.globalCompositeOperation = 'source-over';
    g.globalCompositeOperation = 'multiply'; g.imageSmoothingEnabled = true; this.blit(g, this.map); g.globalCompositeOperation = 'source-over';
  }
  /** Things that shine on their own, over the top of the light. */
  private glows(g: G, m: Moment) {
    const { track: t } = this;
    g.globalCompositeOperation = 'lighter';
    for (const z of t.def.zones) if (z.kind === 'pad') { ribbon(g, t, z.s + 0.35, z.len - 0.7, z.d - z.w / 2 + 0.35, z.d + z.w / 2 - 0.35); g.strokeStyle = '#5aff8a'; g.lineWidth = 0.2; g.globalAlpha = 0.25 + m.dark * 0.55; g.stroke(); g.globalAlpha = 1; }
    for (const c of m.cars) {
      const s = Math.sin(c.a), q = Math.cos(c.a), k = this.at(c), p = (f: number, r: number) => ({ x: c.x + (s * f + q * r) * k, y: c.y + (q * f - s * r) * k }), dim = (c.ghost ? 0.3 : 1) * (0.35 + m.dark * 0.65);
      for (const r of [-0.65, 0.65]) { const a = p(1.6, r), b = p(-1.6, r); glow(g, a.x, a.y, 0.7, '#fff3c4', dim * (c.charge > 0 ? 1 : 0.4)); glow(g, b.x, b.y, c.brake ? 1.2 : 0.65, '#ff5a4a', dim * (c.brake ? 1 : 0.8)); }
      if (c.boost) for (const r of [-0.45, 0.45]) { const a = p(-2.2 - (m.still ? 0 : Math.random() * 0.5), r); glow(g, a.x, a.y, 1.6, '#6ac8ff', 1); }
      if (c.pad) glow(g, c.x, c.y, 3, '#5aff8a', 0.4);
    }
    for (const s of m.sparks) { glow(g, s.x, s.y + (s.z ?? 0) * 0.3, s.r * 2.2, s.c, s.a * 0.75); }
    g.globalCompositeOperation = 'source-over';
    for (const a of m.arcs) for (const [c, w] of [['#fff59a', 0.5], ['#ffffff', 0.2]] as const) {
      g.globalAlpha = a.a; g.strokeStyle = c; g.lineWidth = w; g.lineJoin = 'round'; g.beginPath();
      for (let i = 0; i <= 5; i++) { const f = i / 5, j = i % 5 ? (m.still ? (i % 2 ? 0.6 : -0.6) : (Math.random() - 0.5) * 2) : 0, n = Math.hypot(a.x2 - a.x, a.y2 - a.y) || 1; g.lineTo(a.x + (a.x2 - a.x) * f - ((a.y2 - a.y) / n) * j, -(a.y + (a.y2 - a.y) * f + ((a.x2 - a.x) / n) * j)); }
      g.stroke();
    }
    g.globalAlpha = 1;
  }
  private drawSwitch(g: G, w: T.Switch, m: Moment) {
    const p = this.track.spot(w.s, w.d);
    g.save(); g.translate(p.x, -p.y); g.rotate(this.track.at(w.s).a);
    g.beginPath(); g.roundRect(-0.95, -1.5, 1.9, 3, 0.35); g.fillStyle = '#f5f1e6'; g.fill(); g.strokeStyle = INK; g.lineWidth = 0.2; g.stroke();
    g.beginPath(); g.roundRect(-0.5, -0.95, 1, 1.9, 0.2); g.fillStyle = m.armed ? '#ffd34d' : '#8d8496'; g.fill(); g.stroke();
    g.fillStyle = INK; g.fillRect(-0.5, m.armed ? -0.95 : 0.05, 1, 0.9); g.fillStyle = '#fff6e0'; g.fillRect(-0.32, m.armed ? -0.8 : 0.2, 0.64, 0.6);
    g.restore();
  }
  /** The battery over each car, and the ring that marks your own. Never dimmed. */
  private tag(g: G, c: Shown, m: Moment) {
    const u = Math.max(1, 5.5 / this.k), k = this.at(c); // never too small to read
    if (c.mine) {
      const r = (2.5 + (m.still ? 0 : Math.sin(m.now * 5) * 0.12)) * k;
      for (const [w, col] of [[0.5, INK], [0.24, '#fff']] as const) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(c.x, -c.y, r, 0, 7); g.stroke(); }
      if (c.coil > 0.01) { g.strokeStyle = '#6ac8ff'; g.lineWidth = 0.42; g.lineCap = 'round'; g.beginPath(); g.arc(c.x, -c.y, r, Math.PI * 0.5, Math.PI * (0.5 + 2 * c.coil)); g.stroke(); g.lineCap = 'butt'; }
      g.save(); g.translate(c.x, -c.y); g.rotate(c.a); g.translate(0, -r - 0.55); g.beginPath(); g.moveTo(0, -1.1); g.lineTo(0.85, 0.25); g.lineTo(-0.85, 0.25); g.closePath(); g.fillStyle = COLORS[c.color]; g.strokeStyle = '#fff'; g.lineWidth = 0.42; g.lineJoin = 'round'; g.stroke(); g.fill(); g.restore();
    }
    if (c.ghost) return;
    const w = 3 * u, h = 0.72 * u, x = c.x - w / 2, y = -c.y - (c.mine ? 4.5 : 2.7) * k - h;
    g.globalAlpha = c.mine ? 1 : 0.95 - m.dark * 0.35;
    g.beginPath(); g.roundRect(x, y, w, h, 0.22 * u); g.fillStyle = '#1d1219'; g.fill(); g.strokeStyle = c.mine ? '#fff' : INK; g.lineWidth = 0.14 * u; g.stroke();
    g.fillStyle = '#fff3dc'; g.fillRect(x + w, y + h * 0.28, 0.18 * u, h * 0.44);
    if (c.charge > 0) { g.fillStyle = c.charge > 0.5 ? '#8ed04b' : c.charge > 0.22 ? '#f2c230' : '#ff5a4a'; g.fillRect(x + 0.1 * u, y + 0.1 * u, (w - 0.2 * u) * c.charge, h - 0.2 * u); }
    else if (m.still || m.now % 0.5 < 0.3) { g.fillStyle = '#ff5a4a'; g.fillRect(x + w / 2 - 0.1 * u, y + 0.1 * u, 0.2 * u, h - 0.2 * u); }
    if (c.label) { g.font = `700 ${1.9 * u}px "Bricolage Grotesque"`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round'; g.lineWidth = 0.5 * u; g.strokeStyle = INK; g.fillStyle = '#fff'; g.strokeText(c.label, c.x, y - 0.5 * u); g.fillText(c.label, c.x, y - 0.5 * u); }
    g.globalAlpha = 1;
  }
}
export function bolt(g: G, r: number, c: string) {
  g.fillStyle = c; g.strokeStyle = INK; g.lineWidth = r * 0.14; g.lineJoin = 'round';
  g.beginPath(); for (const [x, y] of [[0.25, -1], [-0.65, 0.15], [-0.08, 0.15], [-0.3, 1], [0.65, -0.25], [0.08, -0.25]]) g.lineTo(x * r, y * r); g.closePath(); g.fill(); g.stroke();
}
