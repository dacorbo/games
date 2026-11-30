// Paints the hill and everything on it, through either of two views: over a chicken's shoulder, or straight down.
import * as C from './course.ts';
import { RAKE, type Brush } from './edit.ts';
import { COLORS } from '../../shared/protocol.ts';
import { hash, shade } from '../../shared/client/draw.ts';

export const INK = '#33202a';
type Look = { sky: [string, string]; far: [string, string]; ground: [string, string]; run: [string, string]; hedge: [string, string]; rock: string; post: string; tree: 'round' | 'pine' | 'stump' };
export const LOOKS: Record<C.Theme, Look> = {
  meadow: { sky: ['#f9d9a0', '#fbeecb'], far: ['#9cc7a4', '#7fb48a'], ground: ['#7fae4e', '#76a548'], run: ['#c9d27a', '#bfca6f'], hedge: ['#2f6b3c', '#4c9151'], rock: '#a39a94', post: '#fff3dc', tree: 'round' },
  quarry: { sky: ['#e9b99a', '#f8dfc6'], far: ['#c99272', '#b07a5e'], ground: ['#b5835f', '#ab7957'], run: ['#e5c79f', '#dcbc92'], hedge: ['#5d6b35', '#83924a'], rock: '#8c7770', post: '#f5d24b', tree: 'stump' },
  orchard: { sky: ['#7d5a8f', '#f2a27c'], far: ['#6b4f7a', '#8a5a6e'], ground: ['#6c7f45', '#64773f'], run: ['#c7a867', '#bd9d5e'], hedge: ['#3b4f3c', '#587350'], rock: '#8d7f86', post: '#ffe2b8', tree: 'round' },
  frost: { sky: ['#8fb8d8', '#e4f0f5'], far: ['#b4cfe2', '#9fbfd6'], ground: ['#dbe8ee', '#d1e0e8'], run: ['#f6fafa', '#ecf3f5'], hedge: ['#2f5a5e', '#4f8483'], rock: '#7f90a0', post: '#d94f4f', tree: 'pine' },
};
/** Where a spot on the hill lands on screen, and how many pixels a metre is there. Null is out of view. */
export type Eye = (x: number, y: number, z: number) => { x: number; y: number; k: number } | null;
export type Scene = { g: CanvasRenderingContext2D; course: C.Course; eye: Eye; y0: number; y1: number; flat: boolean; now: number; still: boolean };

const TILT = 0.36, BACK = 8.5, UP = 6.4, cos = Math.cos(TILT), sin = Math.sin(TILT);
export function chaseEye(c: C.Course, w: number, h: number, x: number, y: number): Eye {
  const F = Math.min(h * 0.95, w * 0.9), cy = y - BACK, cz = c.height(Math.max(0, cy + 4)) + UP, mid = h - F * 0.52;
  return (px, py, pz) => {
    const dy = py - cy, dz = c.height(py) + pz - cz, depth = dy * cos - dz * sin;
    if (depth < 1.2) return null;
    const k = F / depth;
    return { x: w / 2 + (px - x) * k, y: mid - (dy * sin + dz * cos) * k, k };
  };
}
/** Downhill runs left to right; standing things lean up the screen. */
export const mapEye = (w: number, h: number, x: number, y: number, k: number): Eye => (px, py, pz) => ({ x: w / 2 + (py - y) * k, y: h / 2 + (px - x) * k - pz * k * 0.75, k });

function poly(s: Scene, pts: C.Pt[], z = 0) {
  let first = true;
  for (const [x, y] of pts) {
    const p = s.eye(x, Math.max(y, s.y0), z);
    if (!p) continue;
    if (first) s.g.moveTo(p.x, p.y); else s.g.lineTo(p.x, p.y);
    first = false;
  }
  s.g.closePath();
}
/** The area within `r` of a line, as one path. */
function ribbon(s: Scene, pts: readonly C.Pt[], r: number, wobble = 0) {
  s.g.beginPath();
  pts.forEach(([x, y], i) => {
    const rr = r * (1 - wobble * hash(i + Math.round(pts[0][1] * 7)));
    poly(s, Array.from({ length: 12 }, (_, k): C.Pt => [x + Math.cos(k * Math.PI / 6) * rr, y + Math.sin(k * Math.PI / 6) * rr]));
    if (!i) return;
    const [ax, ay] = pts[i - 1], d = Math.hypot(x - ax, y - ay) || 1, nx = -(y - ay) / d * r * (1 - wobble), ny = (x - ax) / d * r * (1 - wobble);
    // Wound the same way as the discs, so overlaps stay filled.
    poly(s, [[ax + nx, ay + ny], [ax - nx, ay - ny], [x - nx, y - ny], [x + nx, y + ny]]);
  });
}
const seen = (s: Scene, st: { pts: readonly C.Pt[] }) => st.pts.some(p => p[1] > s.y0 - 3 && p[1] < s.y1 + 3);

export function paintGround(s: Scene, w: number, h: number) {
  const { g, course: c, eye } = s, L = LOOKS[c.def.theme];
  if (s.flat) { g.fillStyle = L.ground[0]; g.fillRect(0, 0, w, h); }
  else {
    const top = eye(c.middle(s.y1), s.y1, 0)?.y ?? h * 0.2, sky = g.createLinearGradient(0, 0, 0, Math.max(1, top));
    sky.addColorStop(0, L.sky[0]); sky.addColorStop(1, L.sky[1]);
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    L.far.forEach((color, i) => {
      g.fillStyle = color; g.beginPath(); g.moveTo(0, h);
      for (let x = 0; x <= 24; x++) g.lineTo(w * x / 24, top - h * (0.07 - i * 0.035) * (1 + Math.sin(x * (0.9 + i * 0.5) + i * 2 + c.middle(s.y0) * 0.03) * 0.5));
      g.lineTo(w, h); g.fill();
    });
    g.fillStyle = L.ground[0]; g.fillRect(0, top, w, h);
  }
  const span = s.flat ? 2 : 1.5, wide = 120, over = s.flat ? 0.05 : 0.5;
  // All the grass goes down first, or its edges would show through the run as seams.
  for (const run of [false, true]) for (let y = Math.ceil(s.y1 / span) * span; y > s.y0; y -= span) {
    const a = Math.max(s.y0, y - span), n = eye(0, a, 0), f = eye(0, y, 0), band = Math.floor(a / 6) % 2;
    if (!n || !f) continue;
    const quad = (x1: number, x2: number, x3: number, x4: number, fill: string) => {
      g.beginPath(); poly(s, [[x1, a], [x2, a], [x3, y + over], [x4, y + over]]); g.fillStyle = fill; g.fill();
    };
    if (!run) quad(-wide, wide, wide, -wide, L.ground[band]);
    else quad(c.middle(a) - c.half(a), c.middle(a) + c.half(a), c.middle(y + over) + c.half(y + over), c.middle(y + over) - c.half(y + over), L.run[band]);
  }
  // Steep stretches are hatched, so they can be read from above as well as felt.
  g.lineCap = 'round';
  for (let y = Math.ceil(s.y0 / 3) * 3; y < s.y1; y += 3) {
    const steep = c.grade(y), m = c.middle(y), hw = c.half(y);
    if (steep < 0.6 || y > c.length) continue;
    for (let i = -2; i <= 2; i++) {
      const x = m + (i + (hash(y + i) - 0.5) * 0.6) * hw * 0.38, p = eye(x, y, 0), q = eye(x, y + 1.6, 0);
      if (p && q) { g.strokeStyle = '#5a3a3022'; g.lineWidth = Math.max(1, p.k * 0.12); g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke(); }
    }
  }
  gate(s, C.START + 1.2, 1); gate(s, c.length, 2);
}
/** Chequers across the hill at the start and the finish. */
function gate(s: Scene, y: number, rows: number) {
  const m = s.course.middle(y), hw = s.course.half(y), n = Math.round(hw * 2);
  if (y < s.y0 || y > s.y1 + 2) return;
  for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) {
    const x = m - hw + (i * hw * 2) / n, b = x + (hw * 2) / n;
    s.g.beginPath(); poly(s, [[x, y + r * 0.8], [b, y + r * 0.8], [b, y + r * 0.8 + 0.8], [x, y + r * 0.8 + 0.8]]);
    s.g.fillStyle = (i + r) % 2 ? '#fff6e0' : '#9c3848'; s.g.fill();
  }
}

/** Everything flat on the ground. `mine` picks out strokes this player runs straight through. */
export function paintStrokes(s: Scene, strokes: readonly C.Stroke[], mine: (st: C.Stroke) => boolean) {
  const { g, eye } = s;
  for (const st of strokes) {
    if (!seen(s, st) || st.kind === 'hedge' || st.kind === 'log') continue;
    const r = C.WIDTH[st.kind], [x0, y0] = st.pts[0];
    g.globalAlpha = mine(st) ? 0.4 : 1;
    if (st.kind === 'mud') {
      ribbon(s, st.pts, r + 0.25, 0.2); g.fillStyle = '#8a5d3f'; g.fill();
      ribbon(s, st.pts, r, 0.25); g.fillStyle = '#5f3c2b'; g.fill();
      st.pts.forEach(([x, y], i) => { if (i % 2) { ribbon(s, [[x + (hash(i) - 0.5) * r, y + 0.3]], 0.25 + hash(i + 9) * 0.25); g.fillStyle = '#7b523b'; g.fill(); } });
    } else if (st.kind === 'ice') {
      ribbon(s, st.pts, r + 0.15, 0.1); g.fillStyle = '#7fc4e8'; g.fill();
      ribbon(s, st.pts, r - 0.1, 0.1); g.fillStyle = '#c4ecfb'; g.fill();
      st.pts.forEach(([x, y], i) => {
        if (i % 2) return;
        const p = eye(x - r * 0.5, y, 0), q = eye(x + r * 0.2, y + 0.7, 0);
        if (p && q) { g.strokeStyle = '#ffffffdd'; g.lineWidth = Math.max(1, p.k * 0.1); g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke(); }
      });
    } else if (st.kind === 'gale') {
      ribbon(s, st.pts, r); g.fillStyle = '#ffffff4d'; g.fill();
      const total = st.pts.length - 1;
      for (let d = s.still ? 0 : (s.now * 5) % 2; d < total; d += 2) {
        const i = Math.floor(d), [ax, ay] = st.pts[i], [bx, by] = st.pts[Math.min(total, i + 1)], f = d - i, len = Math.hypot(bx - ax, by - ay) || 1;
        const ux = (bx - ax) / len, uy = (by - ay) / len, x = ax + (bx - ax) * f, y = ay + (by - ay) * f;
        const at = (a: number, b: number) => eye(x + ux * a - uy * b, y + uy * a + ux * b, 0.02), p = at(-0.5, -r * 0.6), q = at(0.6, 0), v = at(-0.5, r * 0.6);
        if (p && q && v) { g.strokeStyle = '#3f7f9f'; g.lineWidth = Math.max(1.5, q.k * 0.17); g.lineJoin = 'round'; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.lineTo(v.x, v.y); g.stroke(); }
      }
    } else if (st.kind === 'ramp') {
      // A wedge of planks rising downhill along the whole line.
      for (let i = st.pts.length - 1; i > 0; i--) {
        const [ax, ay] = st.pts[i - 1], [bx, by] = st.pts[i], lift = 0.7;
        const c = [eye(ax, ay - r, 0), eye(bx, by - r, 0), eye(bx, by + r, lift), eye(ax, ay + r, lift), eye(bx, by + r, 0), eye(ax, ay + r, 0)];
        if (c.some(p => !p)) continue;
        const face = (ids: number[], fill: string) => { g.beginPath(); ids.forEach((n, j) => (j ? g.lineTo(c[n]!.x, c[n]!.y) : g.moveTo(c[n]!.x, c[n]!.y))); g.closePath(); g.fillStyle = fill; g.fill(); g.strokeStyle = fill; g.lineWidth = 1; g.stroke(); };
        face([2, 3, 5, 4], '#8d4b2c'); face([0, 1, 2, 3], i % 2 ? '#f0a04b' : '#e08d3a');
      }
      const p = eye(x0, y0 - r, 0), [ex, ey] = st.pts.at(-1)!, q = eye(ex, ey - r, 0);
      if (p && q) { g.strokeStyle = '#fff3dc'; g.lineWidth = Math.max(1.5, p.k * 0.12); g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke(); }
    }
  }
  g.globalAlpha = 1;
}

/** Things that stand up, to be drawn far to near between the chickens. */
export function standing(s: Scene, strokes: readonly C.Stroke[], t: number, mine: (st: C.Stroke) => boolean): { y: number; draw: () => void }[] {
  const { g, course: c, eye } = s, L = LOOKS[c.def.theme], out: { y: number; draw: () => void }[] = [];
  const key = (x: number, y: number) => (s.flat ? -x : y); // down the screen is nearer from above
  const blob = (x: number, y: number, r: number, fill: string) => { g.fillStyle = fill; g.beginPath(); g.ellipse(x, y, r, r * 0.92, 0, 0, 7); g.fill(); };
  for (const st of strokes) {
    if (!seen(s, st)) continue;
    const faint = mine(st);
    if (st.kind === 'hedge') st.pts.forEach(([x, y], i) => {
      if (y < s.y0 || y > s.y1) return;
      out.push({ y: key(x, y), draw: () => {
        const p = eye(x, y, 0);
        if (!p) return;
        const k = p.k, v = hash(i * 3 + st.pts[0][0]) * 0.12;
        g.globalAlpha = faint ? 0.35 : 1;
        blob(p.x, p.y - k * 0.4, k * 0.68, INK + 'aa'); blob(p.x, p.y - k * 0.45, k * 0.62, L.hedge[0]);
        blob(p.x, p.y - k * (1.05 + v), k * 0.62, INK + 'aa'); blob(p.x, p.y - k * (1.05 + v), k * 0.56, L.hedge[0]);
        blob(p.x - k * 0.14, p.y - k * (1.22 + v), k * 0.38, L.hedge[1]);
        if (st.by) blob(p.x + k * 0.2, p.y - k * (0.8 + v), k * 0.1, '#ff9aa8'); // player-planted hedges flower
        g.globalAlpha = 1;
      } });
    });
    else if (st.kind === 'log') for (let i = 1; i < st.pts.length; i++) {
      const [ax, ay] = st.pts[i - 1], [bx, by] = st.pts[i], end = i === 1 || i === st.pts.length - 1;
      out.push({ y: key((ax + bx) / 2, (ay + by) / 2), draw: () => {
        const p = eye(ax, ay, 0.28), q = eye(bx, by, 0.28);
        if (!p || !q) return;
        g.globalAlpha = faint ? 0.35 : 1; g.lineCap = end ? 'round' : 'butt';
        for (const [w, color, up] of [[0.62, INK, 0], [0.5, '#9a5b3c', 0], [0.14, '#c98a5e', 0.12]] as const) {
          g.strokeStyle = color; g.lineWidth = p.k * w; g.beginPath(); g.moveTo(p.x, p.y - p.k * up); g.lineTo(q.x, q.y - q.k * up); g.stroke();
        }
        g.globalAlpha = 1;
      } });
    }
  }
  for (const r of c.rocks) if (r.y > s.y0 - 2 && r.y < s.y1) out.push({ y: key(r.x, r.y), draw: () => {
    const p = eye(r.x, r.y, 0);
    if (!p) return;
    const k = p.k * r.r;
    g.save(); g.translate(p.x, p.y); g.scale(k, k); g.lineJoin = 'round'; g.lineWidth = 0.09; g.strokeStyle = INK;
    g.fillStyle = L.rock; g.beginPath(); g.moveTo(-1, 0.25); g.lineTo(-0.92, -0.5); g.lineTo(-0.4, -1.15); g.lineTo(0.35, -1.25); g.lineTo(0.9, -0.6); g.lineTo(1, 0.22); g.quadraticCurveTo(0, 0.6, -1, 0.25); g.fill(); g.stroke();
    g.fillStyle = shade(L.rock, 0.25); g.beginPath(); g.moveTo(-0.85, -0.5); g.lineTo(-0.38, -1.08); g.lineTo(0.3, -1.17); g.lineTo(-0.1, -0.55); g.fill();
    if (c.def.theme === 'frost') { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(-0.6, -0.85); g.lineTo(-0.38, -1.1); g.lineTo(0.33, -1.2); g.lineTo(0.65, -0.88); g.quadraticCurveTo(0, -0.7, -0.6, -0.85); g.fill(); }
    g.restore();
  } });
  for (const b of c.bales) if (b.y > s.y0 - 2 && b.y < s.y1) {
    const x = C.baleX(b, t);
    out.push({ y: key(x, b.y), draw: () => {
      const p = eye(x, b.y, b.r), a = eye(b.x - b.swing - b.r, b.y, 0.02), e = eye(b.x + b.swing + b.r, b.y, 0.02);
      if (!p) return;
      if (a && e) { g.strokeStyle = '#33202a30'; g.lineWidth = p.k * 0.5; g.lineCap = 'round'; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(e.x, e.y); g.stroke(); }
      g.save(); g.translate(p.x, p.y); g.scale(p.k * b.r, p.k * b.r); g.rotate(s.flat ? 0 : (x - b.x) / b.r);
      blob(0, 0, 1.07, INK); blob(0, 0, 0.97, '#e8bd55'); g.strokeStyle = '#b5852f'; g.lineWidth = 0.1; g.beginPath();
      for (let n = 0; n < 22; n++) { const rr = 0.08 + n * 0.037, an = n * 0.75; if (n) g.lineTo(Math.cos(an) * rr, Math.sin(an) * rr); else g.moveTo(rr, 0); }
      g.stroke(); g.restore();
    } });
  }
  // The fences, and what grows behind them.
  for (let y = Math.ceil(Math.max(0, s.y0) / 3) * 3; y < Math.min(s.y1, c.length + C.RUNOUT); y += 3) for (const side of [-1, 1]) {
    const x = c.middle(y) + side * (c.half(y) + 0.2), yb = y + 3, xb = c.middle(yb) + side * (c.half(yb) + 0.2);
    out.push({ y: s.flat ? key(x, y) : yb, draw: () => {
      const p = eye(x, y, 0), q = eye(xb, yb, 0);
      if (!p) return;
      g.lineCap = 'round';
      if (q) for (const z of [0.35, 0.75]) for (const [w2, color] of [[0.17, INK + '88'], [0.1, L.post]] as const) {
        g.strokeStyle = color; g.lineWidth = Math.max(1, p.k * w2); g.beginPath(); g.moveTo(p.x, p.y - p.k * z); g.lineTo(q.x, q.y - q.k * z); g.stroke();
      }
      g.strokeStyle = INK; g.lineWidth = p.k * 0.26; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x, p.y - p.k * 0.95); g.stroke();
      g.strokeStyle = L.post; g.lineWidth = p.k * 0.16; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x, p.y - p.k * 0.95); g.stroke();
    } });
    const n = y * 2 + side;
    if (hash(n) < 0.45) { const tx = x + side * (2.5 + hash(n + 5) * 9), ty = y + hash(n + 2) * 2; out.push({ y: key(tx, ty), draw: () => tree(s, tx, ty, L.tree, n) }); }
  }
  return out.sort((a, b) => b.y - a.y);
}
function tree(s: Scene, x: number, y: number, kind: Look['tree'], n: number) {
  const { g } = s, p = s.eye(x, y, 0), theme = s.course.def.theme;
  if (!p) return;
  const k = p.k * (0.8 + hash(n + 1) * 0.5) * (s.flat ? 0.6 : 1);
  g.save(); g.translate(p.x, p.y); g.scale(k, k); g.lineWidth = 0.12; g.strokeStyle = INK; g.lineJoin = 'round';
  const shape = (fill: string, draw: () => void) => { g.beginPath(); draw(); g.fillStyle = fill; g.fill(); g.stroke(); };
  if (kind === 'stump') { shape('#7a5238', () => g.rect(-0.5, -0.9, 1, 0.9)); shape('#d6a878', () => g.ellipse(0, -0.9, 0.5, 0.2, 0, 0, 7)); }
  else {
    shape('#7a4a35', () => g.rect(-0.2, -1.4, 0.4, 1.4));
    if (kind === 'pine') for (const [w, t] of [[1.3, -0.9], [1, -1.9], [0.7, -2.8]]) shape('#4b8583', () => { g.moveTo(-w, t); g.lineTo(0, t - 1.5); g.lineTo(w, t); g.closePath(); });
    else {
      shape(theme === 'orchard' ? '#7d4f5c' : '#5d9a4a', () => g.ellipse(0, -2.3, 1.35, 1.3, 0, 0, 7));
      g.fillStyle = theme === 'orchard' ? '#f0a04b' : '#82b85e';
      for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(Math.cos(i * 1.4) * 0.75, -2.3 + Math.sin(i * 1.4) * 0.7, theme === 'orchard' ? 0.17 : 0.28, 0, 7); g.fill(); }
    }
  }
  g.restore();
}

/** What an editor is part way through drawing. `bad`: it would block the hill. */
export function paintDraft(s: Scene, brush: Brush, pts: readonly C.Pt[], bad: boolean) {
  if (!pts.length) return;
  const { g } = s, r = brush === 'rake' ? RAKE : C.WIDTH[brush];
  ribbon(s, pts, r + 0.15); g.fillStyle = bad ? '#d9304ccc' : '#fff6e0cc'; g.fill();
  g.globalAlpha = 0.75;
  if (brush !== 'rake') {
    const st: C.Stroke = { kind: brush, pts: C.dense(pts), by: 0, lap: 0 };
    paintStrokes(s, [st], () => false);
    if (brush === 'hedge' || brush === 'log') { ribbon(s, pts, r); g.fillStyle = brush === 'hedge' ? LOOKS[s.course.def.theme].hedge[0] : '#9a5b3c'; g.fill(); }
  } else { ribbon(s, pts, r); g.fillStyle = '#e08d3a88'; g.fill(); }
  g.globalAlpha = 1;
}

export type Pose = { color: number; run: number; lean: number; z: number; flap: boolean; stun: boolean; tuck: boolean; ghost: boolean; mine: boolean };
/** A chicken, from behind on the hill or side on from above. Each player's colour has its own headgear. */
export function chicken(s: Scene, x: number, y: number, z: number, p: Pose) {
  const { g } = s, at = s.eye(x, y, z), ground = s.eye(x, y, 0);
  if (!at || !ground) return;
  const c = COLORS[p.color], dark = shade(c, -0.35), k = at.k * (s.flat ? 1.25 : 1.12), step = Math.sin(p.run * 3.2);
  g.fillStyle = '#33202a44'; g.beginPath(); g.ellipse(ground.x, ground.y, ground.k * 0.5, ground.k * (s.flat ? 0.28 : 0.2), 0, 0, 7); g.fill();
  if (p.mine) for (const [c, w] of [[INK, 0.13], ['#fff', 0.06]] as const) { g.strokeStyle = c; g.lineWidth = Math.max(2, ground.k * w); g.beginPath(); g.ellipse(ground.x, ground.y, ground.k * 0.68, ground.k * (s.flat ? 0.4 : 0.28), 0, 0, 7); g.stroke(); }
  g.save(); g.globalAlpha = p.ghost ? 0.45 : 1; g.translate(at.x, at.y); g.scale(k, k);
  if (p.stun) g.rotate(Math.sin(s.now * 26) * 0.16); else g.rotate(p.lean * (s.flat ? 0.12 : 0.3));
  if (p.tuck && !p.stun) { g.translate(0, -0.02); g.scale(1.06, 0.88); }
  g.lineWidth = 0.065; g.strokeStyle = INK; g.lineJoin = g.lineCap = 'round';
  const shape = (fill: string, draw: () => void, edge = true) => { g.beginPath(); draw(); g.fillStyle = fill; g.fill(); if (edge) g.stroke(); };
  const bob = z > 0 ? 0 : Math.abs(step) * 0.06;
  // legs
  g.strokeStyle = '#e8912d'; g.lineWidth = 0.1;
  for (const l of [-1, 1]) {
    const up = z > 0 ? 0.14 : Math.max(0, step * l) * 0.2, fx = s.flat ? step * l * 0.24 : l * 0.17;
    g.beginPath(); g.moveTo(s.flat ? 0 : l * 0.15, -0.3); g.lineTo(fx, -0.04 - up); g.lineTo(fx + (s.flat ? 0.12 : l * 0.06), -0.02 - up); g.stroke();
  }
  g.strokeStyle = INK; g.lineWidth = 0.065; g.translate(0, -bob);
  const beat = p.flap ? Math.sin(s.now * 34) * 0.22 : 0;
  if (s.flat) {
    shape(dark, () => { g.moveTo(-0.3, -0.5); g.quadraticCurveTo(-0.75, -0.6, -0.72, -1); g.quadraticCurveTo(-0.5, -0.85, -0.2, -0.78); });
    shape(c, () => g.ellipse(0, -0.5, 0.46, 0.34, 0, 0, 7));
    shape(c, () => g.ellipse(0.36, -0.86, 0.23, 0.25, 0, 0, 7));
    shape('#f0a02d', () => { g.moveTo(0.56, -0.9); g.lineTo(0.8, -0.82); g.lineTo(0.56, -0.76); g.closePath(); });
    shape('#fff', () => g.arc(0.44, -0.9, 0.08, 0, 7)); shape(INK, () => g.arc(0.46, -0.9, 0.035, 0, 7), false);
    shape(dark, () => g.ellipse(-0.06, -0.52 - Math.abs(beat), 0.25, 0.16, 0.2 - beat * 3, 0, 7));
    g.translate(0.36, -1.02);
  } else {
    const spread = p.flap ? 0.3 : 0.06;
    shape(c, () => g.arc(0, -1.02, 0.25, 0, 7)); // the head, beyond the body
    g.save(); g.translate(0, -1.2); hat(g, p.color, shape); g.restore();
    shape(c, () => g.ellipse(0, -0.56, 0.46, 0.42, 0, 0, 7));
    for (const l of [-1, 1]) shape(dark, () => g.ellipse(l * (0.42 + spread * 0.6), -0.58 - beat, 0.16 + spread * 0.5, 0.26 - spread * 0.4, l * (0.35 + beat), 0, 7));
    for (const l of [-1, 1, 0]) shape(l ? dark : shade(c, 0.35), () => { g.moveTo(-0.09 + l * 0.12, -0.42); g.quadraticCurveTo(-0.2 + l * 0.36, -0.95, l * 0.4, -0.94); g.quadraticCurveTo(0.2 + l * 0.36, -0.8, 0.09 + l * 0.12, -0.42); });
    shape('#fff6e0', () => g.ellipse(0, -0.34, 0.17, 0.13, 0, 0, 7), false);
  }
  if (s.flat) hat(g, p.color, shape);
  g.restore();
  if (p.stun) for (let i = 0; i < 3; i++) {
    const a = s.now * 6 + i * 2.1;
    g.fillStyle = '#ffd34d'; g.strokeStyle = INK; g.lineWidth = Math.max(1, k * 0.03);
    g.beginPath(); g.arc(at.x + Math.cos(a) * k * 0.45, at.y - k * 1.35 + Math.sin(a) * k * 0.14, k * 0.1, 0, 7); g.fill(); g.stroke();
  }
}
/** Standing on top of the head at 0,0. */
function hat(g: CanvasRenderingContext2D, i: number, shape: (fill: string, draw: () => void, edge?: boolean) => void) {
  const red = '#d9304c';
  if (i === 0) { shape('#f5f1e6', () => g.ellipse(0, 0, 0.27, 0.1, 0, 0, 7)); shape('#f5f1e6', () => g.arc(0, -0.04, 0.19, Math.PI, 0)); } // sun hat
  else if (i === 1) { shape('#f2c230', () => g.arc(0, 0.02, 0.23, Math.PI, 0)); shape('#f5f1e6', () => g.arc(0, -0.24, 0.09, 0, 7)); } // bobble hat
  else if (i === 2) shape(red, () => { g.moveTo(-0.24, 0.04); g.lineTo(0.24, 0.04); g.lineTo(0.3, 0.2); g.lineTo(0.12, 0.08); g.lineTo(-0.24, 0.1); g.closePath(); }); // headscarf
  else if (i === 3) { shape('#3a2f4a', () => g.rect(-0.15, -0.34, 0.3, 0.34)); shape('#3a2f4a', () => g.ellipse(0, 0, 0.28, 0.06, 0, 0, 7)); } // top hat
  else if (i === 4) for (const l of [-1, 1]) shape(red, () => { g.moveTo(0, -0.04); g.quadraticCurveTo(l * 0.1, -0.24, l * 0.28, -0.2); g.quadraticCurveTo(l * 0.28, 0.06, 0, -0.04); }); // bow
  else if (i === 5) { for (let n = -1; n <= 1; n++) shape('#f2a0c0', () => g.ellipse(n * 0.1, -0.1 + Math.abs(n) * 0.03, 0.06, 0.15, n * 0.35, 0, 7)); } // flowers
  else if (i === 6) shape(red, () => { g.moveTo(-0.18, 0.04); for (let n = -1; n <= 1; n++) g.arc(n * 0.11, -0.04, 0.08, Math.PI, 0); g.lineTo(0.18, 0.04); g.closePath(); }); // a fine comb
  else { shape('#3f7f9f', () => g.arc(0, 0.04, 0.22, Math.PI, 0)); shape('#3f7f9f', () => g.rect(-0.03, -0.02, 0.32, 0.07)); } // flat cap
}
