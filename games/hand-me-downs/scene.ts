// Paints the road, the land around it and everything on it, from a low camera that turns with whoever it follows.
import * as T from './track.ts';
import { hash, shade } from '../../shared/client/draw.ts';

export const INK = '#33202a';
export type V3 = readonly [x: number, y: number, z: number];
export type Spot = { x: number; y: number; k: number; d: number };
/** A pinhole camera. `k` is how many pixels a metre is, `d` how far ahead. */
export type Eye = { g: CanvasRenderingContext2D; w: number; h: number; x: number; y: number; z: number; sin: number; cos: number; F: number; mid: number; ox: number; at(x: number, y: number, z: number): Spot };
const NEAR = 0.7;
export function makeEye(g: CanvasRenderingContext2D, w: number, h: number, x: number, y: number, z: number, yaw: number, F: number, mid: number, ox = w / 2): Eye {
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  return { g, w, h, x, y, z, sin, cos, F, mid, ox, at(px, py, pz) { const dx = px - x, dy = py - y, d = dx * sin + dy * cos, k = F / Math.max(d, NEAR); return { x: ox + (dx * cos - dy * sin) * k, y: mid + (z - pz) * k, k, d }; } };
}
/** Fills a shape in the world, cut off where it passes behind the camera. */
export function fill(e: Eye, pts: readonly V3[], color: string, edge = 0) {
  const g = e.g, cam = pts.map(([x, y, z]) => { const dx = x - e.x, dy = y - e.y; return [dx * e.cos - dy * e.sin, dx * e.sin + dy * e.cos, e.z - z]; });
  if (cam.every(p => p[1] < NEAR)) return;
  g.beginPath();
  let first = true, k = 0;
  const put = (p: number[]) => { const f = e.F / p[1]; k = Math.max(k, f); if (first) g.moveTo(e.ox + p[0] * f, e.mid + p[2] * f); else g.lineTo(e.ox + p[0] * f, e.mid + p[2] * f); first = false; };
  cam.forEach((b, i) => {
    const a = cam[(i + cam.length - 1) % cam.length], ai = a[1] >= NEAR, bi = b[1] >= NEAR;
    if (ai !== bi) { const u = (NEAR - a[1]) / (b[1] - a[1]); put([a[0] + (b[0] - a[0]) * u, NEAR, a[2] + (b[2] - a[2]) * u]); }
    if (bi) put(b);
  });
  g.closePath(); g.fillStyle = color; g.fill();
  if (edge) { g.strokeStyle = INK; g.lineWidth = Math.min(6, Math.max(0.8, k * edge)); g.lineJoin = 'round'; g.stroke(); }
}

type Look = { sky: [string, string]; far: [string, string]; land: [string, string]; road: [string, string]; kerb: [string, string]; dash: string; post: string; rail: string; glow?: string; night?: boolean };
export const LOOKS: Record<T.Theme, Look> = {
  suburb: { sky: ['#67bde6', '#e6f5e6'], far: ['#8fcb9e', '#68ac74'], land: ['#82bd55', '#7ab44f'], road: ['#77717f', '#716b79'], kerb: ['#e9e0d0', '#d4cab8'], dash: '#fff3dc', post: '#fff6e6', rail: '#fff6e6' },
  harbor: { sky: ['#f09a6a', '#ffe3b0'], far: ['#7e9fae', '#5f8798'], land: ['#c3b08d', '#b9a683'], road: ['#6d6a77', '#676471'], kerb: ['#f5f1e6', '#3f7fa0'], dash: '#ffd34d', post: '#51606e', rail: '#f2c230', glow: '#fff0b8' },
  pass: { sky: ['#8fb8d8', '#f1f3ea'], far: ['#b4c4d6', '#8fa9b4'], land: ['#e6eef0', '#dae5e9'], road: ['#7a7580', '#746f7a'], kerb: ['#d9604d', '#f5f1e6'], dash: '#fff3dc', post: '#6b4a3c', rail: '#8a6248' },
  fair: { sky: ['#1d1a42', '#8a4a86'], far: ['#3a2c5e', '#2d2450'], land: ['#4a6a52', '#44634c'], road: ['#57506b', '#514a64'], kerb: ['#f2c230', '#c9406e'], dash: '#f5d9ff', post: '#2d2450', rail: '#ff8ab5', glow: '#ffd98a', night: true },
};
/** Something standing beside the road. */
type Prop = { x: number; y: number; z: number; h: number; kind: string; n: number };
export type Land = { t: T.Track; props: Prop[]; Z: Float64Array };
export function grow(t: T.Track): Land {
  const props: Prop[] = [], theme = t.def.theme, Z = Float64Array.from({ length: t.n }, (_, i) => T.height(t, t.X[i], t.Y[i]));
  const clear = (x: number, y: number, r: number) => { for (let i = 0; i < t.n; i += 2) if ((t.X[i] - x) ** 2 + (t.Y[i] - y) ** 2 < (t.wall[i] + r) ** 2) return false; return true; };
  const add = (s: number, side: number, out: number, kind: string, r: number, n: number) => {
    const i = Math.floor(T.mod(s, t.length) / t.step) % t.n, p = T.point(t, s, side * (t.wall[i] + r + out));
    if (!clear(p.x, p.y, r * 0.85)) return;
    if (props.some(q => (q.x - p.x) ** 2 + (q.y - p.y) ** 2 < (r + 1) ** 2)) return;
    props.push({ x: p.x, y: p.y, z: T.height(t, p.x, p.y), h: side > 0 ? p.h : p.h + Math.PI, kind, n });
  };
  const kinds: Record<T.Theme, [big: string[], r: number, gap: number, small: string[]]> = {
    suburb: [['house'], 6.5, 15, ['tree', 'tree', 'tree', 'box']],
    harbor: [['stack', 'stack', 'shed', 'stack', 'crane'], 5.5, 17, ['drum', 'lamp', 'drum']],
    pass: [['pine', 'pine', 'cabin', 'pine', 'pine'], 4.5, 13, ['pine', 'pine', 'rock', 'stump']],
    fair: [['tent', 'booth', 'tent', 'tent', 'booth', 'wheel', 'tent', 'booth'], 5.5, 17, ['bulbs', 'tree', 'bulbs']],
  };
  const [big, r, gap, small] = kinds[theme];
  for (let s = 8, n = 1; s < t.length - 6; s += gap, n++) for (const side of [-1, 1]) if (hash(n * 2 + side) < 0.86) add(s, side, 2.5 + hash(n + side * 7) * 2, big[Math.floor(hash(n * 3 + side) * big.length)], r, n * 2 + (side > 0 ? 1 : 0));
  for (let s = 5, n = 1; s < t.length; s += 9, n++) for (const side of [-1, 1]) if (hash(n * 5 + side * 2) < 0.75) add(s + hash(n) * 4, side, hash(n * 7 + side) * (n % 3 ? 2 : 22), small[Math.floor(hash(n * 11 + side) * small.length)], 1.1, n * 2 + side);
  // Further off, so the land isn't bare.
  for (let s = 0, n = 1; s < t.length; s += 12, n++) for (const side of [-1, 1]) add(s, side, 24 + hash(n * 13 + side) * 34, theme === 'pass' ? 'pine' : theme === 'harbor' ? 'stack' : theme === 'fair' ? 'tent' : hash(n + side) < 0.4 ? 'house' : 'tree', theme === 'pass' ? 2 : 5, n + 400);
  return { t, props, Z };
}

const faded = new Map<string, string>();
/** A color as it looks through some air. */
function mist(c: string, to: string, d: number) {
  const n = Math.min(10, Math.floor(d / 22));
  if (!n) return c;
  const key = c + to + n, had = faded.get(key);
  if (had) return had;
  const a = parseInt(c.slice(1), 16), b = parseInt(to.slice(1), 16), u = n * 0.055, mix = (s: number) => Math.round(((a >> s) & 255) * (1 - u) + ((b >> s) & 255) * u);
  const v = `rgb(${mix(16)},${mix(8)},${mix(0)})`;
  faded.set(key, v);
  return v;
}
export type Item = { d: number; at?: readonly [x: number, y: number, ...rest: number[]]; draw: () => void };
const FAR = 200;
const tones = new Map<string, string>();
/** `shade`, remembered: the same few colors come up thousands of times a second. */
export function tone(c: string, f: number) { const k = c + f; let v = tones.get(k); if (!v) { if (tones.size > 4000) tones.clear(); tones.set(k, v = shade(c, f)); } return v; }
export type Shot = { e: Eye; land: Land; now: number; time: number; still: boolean };

export function paintSky(shot: Shot) {
  const { e, land } = shot, { g, w, h } = e, L = LOOKS[land.t.def.theme], hor = e.mid, yaw = Math.atan2(e.sin, e.cos);
  const q = g.createLinearGradient(0, 0, 0, Math.max(10, hor)); q.addColorStop(0, L.sky[0]); q.addColorStop(1, L.sky[1]);
  g.fillStyle = q; g.fillRect(0, 0, w, h);
  /** Where a compass bearing is across the screen. */
  const across = (a: number) => { const r = T.turn(a - yaw); return Math.abs(r) > 1.4 ? null : e.ox + Math.tan(r) * e.F; };
  if (L.night) for (let i = 0; i < 90; i++) { const x = across(hash(i) * 6.283), y = hor - (0.08 + hash(i + 9) * 0.6) * h; if (x !== null && y < hor) { g.fillStyle = '#fff3dcaa'; g.fillRect(x, y, 2 + hash(i + 3) * 1.5, 2); } }
  if (L.glow) { const x = across(0.5), r = h * 0.3; if (x !== null) { const y = hor - h * 0.1, s = g.createRadialGradient(x, y, 0, x, y, r); s.addColorStop(0, L.glow + 'cc'); s.addColorStop(1, L.glow + '00'); g.fillStyle = s; g.fillRect(x - r, y - r, r * 2, r * 2); g.fillStyle = L.glow; g.beginPath(); g.arc(x, y - (L.night ? h * 0.12 : 0), h * (L.night ? 0.04 : 0.08), 0, 7); g.fill(); } }
  if (!L.night) { g.fillStyle = L.glow ? '#fff3dc66' : '#ffffffbb'; for (let i = 0; i < 14; i++) { const x = across((i + hash(i) * 0.7) / 14 * 6.283), y = hor - h * (0.12 + hash(i + 40) * 0.2); if (x !== null) for (let j = 0; j < 4; j++) { g.beginPath(); g.ellipse(x + (j - 1.5) * h * 0.04, y - (j % 2 ? h * 0.018 : 0), h * 0.045, h * 0.027, 0, 0, 7); g.fill(); } } }
  L.far.forEach((c, i) => {
    g.fillStyle = c; g.beginPath(); g.moveTo(0, h);
    for (let x = 0; x <= 40; x++) { const a = yaw + Math.atan((w * x / 40 - e.ox) / e.F), k = [5, 9][i]; g.lineTo(w * x / 40, hor - h * (0.06 - i * 0.028) * (1.2 + Math.sin(a * k + i) * 0.55 + Math.sin(a * k * 2 + 2) * 0.28)); }
    g.lineTo(w, h); g.fill();
  });
}

/** Land, road and roadside, far to near. `more` is whatever else is standing on the road. */
export function paintWorld(shot: Shot, more: Item[]) {
  const { e, land } = shot, { g } = e, { t, Z } = land, L = LOOKS[t.def.theme], haze = L.sky[1], items: Item[] = [], tall: Item[] = [...more]; // what lies on the ground, then what stands on it
  const depth = (x: number, y: number) => (x - e.x) * e.sin + (y - e.y) * e.cos, across = (x: number, y: number) => (x - e.x) * e.cos - (y - e.y) * e.sin, wide = (e.w / 2 + Math.abs(e.ox - e.w / 2)) / e.F;
  // The land itself, in strips across the view. Anything on the ground is drawn after the strip its near edge is on.
  for (let d = 1.4; d < FAR * 1.5; d *= 1.15) {
    const n = d, f = d * 1.15 + 0.3, cols = 10;
    items.push({ d: f, draw: () => {
      g.beginPath();
      for (const [dd, dir] of [[n, 1], [f, -1]] as const) for (let i = 0; i <= cols; i++) {
        const r = ((dir > 0 ? i : cols - i) / cols * 2 - 1) * wide * dd * 1.03, x = e.x + e.sin * dd + e.cos * r, y = e.y + e.cos * dd - e.sin * r, p = e.at(x, y, T.height(t, x, y));
        if (dir > 0 && !i) g.moveTo(p.x, p.y); else g.lineTo(p.x, p.y);
      }
      if (n < 3) { g.lineTo(e.w, e.h * 1.5); g.lineTo(0, e.h * 1.5); }
      g.closePath(); g.fillStyle = mist(L.land[0], haze, n); g.fill();
    } });
  }
  const seen = (x: number, y: number, pad: number) => { const d = depth(x, y); return d > -pad && d < FAR && Math.abs(across(x, y)) < Math.max(0, d) * wide + pad ? d : null; };
  for (let i = 0; i < t.n;) {
    const d0 = depth(t.X[i], t.Y[i]), n = Math.min(t.n - i, d0 > 90 ? 5 : d0 > 45 ? 3 : d0 > 22 ? 2 : 1);
    if (seen(t.X[i], t.Y[i], 16) !== null) roadPiece(i, n);
    i += n;
  }
  function roadPiece(i: number, n: number) {
    const j = (i + n) % t.n, ext = 0.35, band = Math.floor(i / 2) % 2, si = Math.sin(t.H[i]), ci = Math.cos(t.H[i]), sj = Math.sin(t.H[j]), cj = Math.cos(t.H[j]);
    const a = (x: number): V3 => [t.X[i] + ci * x - si * ext, t.Y[i] - si * x - ci * ext, 0], b = (x: number): V3 => [t.X[j] + cj * x + sj * ext, t.Y[j] - sj * x + cj * ext, 0];
    const up = (p: V3, u: number): V3 => [p[0], p[1], T.height(t, p[0], p[1]) + u], w0 = t.wall[i], w1 = t.wall[j], h0 = t.half[i], h1 = t.half[j];
    const edges = [a(-w0), a(w0), b(-w1), b(w1)], near = Math.min(...edges.map(p => depth(p[0], p[1]))), d = Math.max(0, near), c = (s: string) => mist(s, haze, d);
    const strip = (l0: number, r0: number, l1: number, r1: number, color: string) => fill(e, [up(a(l0), 0.01), up(a(r0), 0.01), up(b(r1), 0.01), up(b(l1), 0.01)], c(color));
    items.push({ d: near + 0.01, draw: () => {
      // Side by side rather than stacked, or the edges underneath would show through as seams.
      for (const s of [-1, 1]) { strip(s * w0, s * (h0 + 0.5), s * w1, s * (h1 + 0.5), L.land[band]); strip(s * (h0 + 0.6), s * (h0 - 0.1), s * (h1 + 0.6), s * (h1 - 0.1), L.kerb[Math.floor(i / (n > 1 ? n : 1)) % 2]); }
      strip(-h0, h0, -h1, h1, L.road[band]);
      if (Math.floor(i / 2) % 3 === 0) strip(-0.13, 0.13, -0.13, 0.13, L.dash);
    } });
    if (near > -4 && near < 120) for (const side of [-1, 1]) {
      const p = a(side * w0), q = b(side * w1), pd = depth(p[0], p[1]);
      if (pd < 1.2 || (i % 4 === 0 ? false : near > 60)) { if (i % 4) continue; }
      tall.push({ d: Math.max(0.1, (pd + depth(q[0], q[1])) / 2 - 0.2), at: p, draw: () => {
        const P = up(p, 0), Q = up(q, 0), H = 0.85;
        fill(e, [[P[0], P[1], P[2] + H * 0.5], [Q[0], Q[1], Q[2] + H * 0.5], [Q[0], Q[1], Q[2] + H * 0.72], [P[0], P[1], P[2] + H * 0.72]], c(L.rail));
        const s = e.at(...P);
        if (s.d > 1 && i % 2 === 0) { g.fillStyle = c(L.post); g.strokeStyle = INK; g.lineWidth = Math.max(0.6, s.k * 0.03); g.beginPath(); g.rect(s.x - s.k * 0.12, s.y - s.k * H, s.k * 0.24, s.k * H); g.fill(); if (s.d < 60) g.stroke(); }
      } });
    }
  }
  function chequers() {
    const h = t.half[0], n = 12;
    for (let r = 0; r < 2; r++) for (let k = 0; k < n; k++) {
      const c = [[k, r], [k + 1, r], [k + 1, r + 1], [k, r + 1]].map(([u, v]): V3 => { const p = T.point(t, v * 0.9, -h + (u / n) * h * 2); return [p.x, p.y, T.height(t, p.x, p.y) + 0.03]; });
      fill(e, c, (k + r) % 2 ? '#fff6e6' : INK);
    }
  }
  { const near = depth(t.X[0], t.Y[0]); if (near > -12 && near < FAR) items.push({ d: near - t.wall[0] - 2.4, draw: chequers }); }
  gantry();
  function gantry() {
    const h = t.wall[0] - 0.4, l = T.point(t, 0, -h), r = T.point(t, 0, h), z = Z[0], d = Math.max(depth(l.x, l.y), depth(r.x, r.y));
    if (d < 1 || d > FAR) return;
    tall.push({ d: Math.max(0.2, Math.min(depth(l.x, l.y), depth(r.x, r.y))) - 0.3, at: [t.X[0], t.Y[0]], draw: () => {
      for (const p of [l, r]) { const zz = T.height(t, p.x, p.y); if (depth(p.x, p.y) > 1) box(e, p.x, p.y, zz, p.h, [0, 0, 0, 0.4, 0.4, z - zz + 5.2], '#6b4a3c'); }
      if (Math.min(depth(l.x, l.y), depth(r.x, r.y)) < 1.2) return;
      const up = (p: { x: number; y: number }, u: number): V3 => [p.x, p.y, z + u];
      fill(e, [up(l, 4.4), up(r, 4.4), up(r, 6.1), up(l, 6.1)], '#c9406e', 0.06);
      const m = e.at(t.X[0], t.Y[0], z + 5.2); words(g, 'HAND-ME-DOWNS', m.x, m.y, m.k * 1.0, '#fff6e6', INK);
    } });
  }
  for (const p of land.props) { const d = seen(p.x, p.y, 9); if (d !== null && d > 2.5 && (d < 110 || !/^(box|drum|bulbs|stump|rock)$/.test(p.kind))) tall.push({ d, at: [p.x, p.y], draw: () => prop(shot, p) }); }
  for (const p of t.placed) { const d = seen(p.wx, p.wy, 30); if (d !== null) feature(shot, p, items, tall); }
  for (const list of [items, tall]) list.sort((a, b) => b.d - a.d);
  for (const i of items) i.draw();
  for (const i of tall) {
    const y = i.at && i.d > 14 ? crest(i.at[0], i.at[1]) : e.h;
    if (y >= e.h) { i.draw(); continue; }
    if (y < 0) continue;
    g.save(); g.beginPath(); g.rect(0, 0, e.w, y); g.clip(); i.draw(); g.restore();
  }
  /** How far down the screen you can see something standing there, if a hill is in the way. */
  function crest(x: number, y: number) {
    const foot = e.at(x, y, T.height(t, x, y)).y;
    let top = foot;
    for (let k = 1; k < 10; k++) { const u = k / 10, px = e.x + (x - e.x) * u, py = e.y + (y - e.y) * u, p = e.at(px, py, T.height(t, px, py)); if (p.d > 3) top = Math.min(top, p.y); }
    return foot - top > 1.5 ? top : e.h;
  }
}
export function words(g: CanvasRenderingContext2D, s: string, x: number, y: number, px: number, c: string, edge: string | null, align: CanvasTextAlign = 'center', font = 'Bagel Fat One') {
  if (px < 4) return;
  g.font = `${font === 'Bagel Fat One' ? 400 : 700} ${px}px "${font}"`; g.textAlign = align; g.textBaseline = 'middle'; g.lineJoin = 'round';
  if (edge) { g.lineWidth = px * 0.22; g.strokeStyle = edge; g.strokeText(s, x, y); }
  g.fillStyle = c; g.fillText(s, x, y);
}

// ---- solid shapes ----
/** Right, forward and up of the middle of its base; then how wide, long and tall; then how far each end of the top leans in. */
export type Box = readonly [a: number, b: number, u: number, w: number, l: number, t: number, lean?: number, leanL?: number];
const FACES: [number[], number][] = [[[0, 1, 5, 4], -0.14], [[2, 3, 7, 6], -0.14], [[1, 2, 6, 5], -0.28], [[3, 0, 4, 7], -0.28], [[4, 5, 6, 7], 0.2]];
/** A box in a thing's own frame, with only the sides that face the camera. */
export function box(e: Eye, x: number, y: number, z: number, yaw: number, [a, b, u, w, l, t, lean = 0, leanL = lean]: Box, color: string, edge = 0.03) {
  const c = Math.cos(yaw), s = Math.sin(yaw), v: V3[] = [];
  for (const top of [0, 1]) for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const r = a + (i * w) / 2 * (top ? 1 - lean : 1), f = b + (j * l) / 2 * (top ? 1 - leanL : 1);
    v.push([x + r * c + f * s, y - r * s + f * c, z + u + (top ? t : 0)]);
  }
  for (const [ids, f] of FACES) {
    const [p, q, r] = [v[ids[0]], v[ids[1]], v[ids[2]]], ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], wx = r[0] - p[0], wy = r[1] - p[1], wz = r[2] - p[2];
    if ((uy * wz - uz * wy) * (e.x - p[0]) + (uz * wx - ux * wz) * (e.y - p[1]) + (ux * wy - uy * wx) * (e.z - p[2]) > 0) fill(e, ids.map(i => v[i]), tone(color, f), edge);
  }
}
const ball = (e: Eye, x: number, y: number, z: number, r: number, c: string, edge = 0.03, flat = 1) => {
  const p = e.at(x, y, z);
  if (p.d < NEAR) return;
  e.g.beginPath(); e.g.ellipse(p.x, p.y, p.k * r, p.k * r * flat, 0, 0, 7); e.g.fillStyle = c; e.g.fill();
  if (edge) { e.g.strokeStyle = INK; e.g.lineWidth = Math.max(0.8, p.k * edge); e.g.stroke(); }
};
function prop(shot: Shot, p: Prop) {
  const { e, land } = shot, { g } = e, L = LOOKS[land.t.def.theme], haze = L.sky[1], s = e.at(p.x, p.y, p.z), n = p.n, v = hash(n), c = (x: string) => mist(x, haze, s.d), edge = s.d > 70 ? 0 : 0.035;
  const b = (...q: Box) => (color: string) => box(e, p.x, p.y, p.z, p.h, q, /^#/.test(c(color)) ? color : hex(c(color)), edge);
  const of = <A>(a: A[]) => a[Math.floor(hash(n * 3.7 + 1) * a.length)];
  if (p.kind === 'house') {
    const wall = of(['#f3c9a0', '#a9d3d9', '#f2e2a2', '#e3a6a0', '#c9b5de']), tall = v < 0.4 ? 5.6 : 3.8;
    b(0, 0, -2, 7, 9, tall + 2)(wall);
    // The road is always to the left.
    for (const q of [-2.6, 2.6]) for (let z = 1.3; z < tall - 1; z += 2.4) panel(e, p, -3.52, q, z, 1.6, 1.2, hash(n + q + z) < 0.3 ? '#ffe39a' : '#dff4f7');
    panel(e, p, -3.52, 0, 0, 1.2, 2.2, of(['#6b4a3c', '#3f7f9f', '#9c3848']));
    for (const z of [1.4]) for (const q of [-1.6, 1.6]) gable(e, p, q, z, '#dff4f7');
    b(0, 0, tall, 8.2, 10, 2.4, 0.98, 0.1)(of(['#a4523f', '#8d4b54', '#6d5f7a', '#b5653c']));
  } else if (p.kind === 'tree') tree(e, p, of(['#3e8a4b', '#4f9a4a', '#357a52']), 3.6 + v * 2.2, L.night ? '#2d2038' : '#70492f');
  else if (p.kind === 'box') { b(0, 0, 0, 0.18, 0.18, 1.1)('#6b4a3c'); b(0, 0, 1.1, 0.5, 0.8, 0.45)(of(['#c9406e', '#3f7f9f', '#e0a53a'])); }
  else if (p.kind === 'pine') {
    const h = 4.5 + v * 3.5; b(0, 0, 0, 0.5, 0.5, h * 0.25)('#6b4a3c');
    for (let i = 0; i < 3; i++) { const z = p.z + h * (0.16 + i * 0.24), w = h * (0.27 - i * 0.06), a = e.at(p.x, p.y, z); if (a.d < 1) break; g.beginPath(); g.moveTo(a.x - a.k * w, a.y); g.lineTo(a.x, a.y - a.k * h * 0.42); g.lineTo(a.x + a.k * w, a.y); g.closePath(); g.fillStyle = c(i === 2 ? '#e6eef0' : of(['#3f7a6b', '#356c62', '#4b8573'])); g.fill(); g.strokeStyle = INK; g.lineWidth = Math.max(0.6, a.k * 0.04); if (s.d < 120) g.stroke(); if (i < 2) { g.beginPath(); g.moveTo(a.x - a.k * w * 0.5, a.y - a.k * h * 0.21); g.lineTo(a.x, a.y - a.k * h * 0.42); g.lineTo(a.x + a.k * w * 0.1, a.y - a.k * h * 0.2); g.fillStyle = c('#e6eef0'); g.fill(); } }
  } else if (p.kind === 'rock') { b(0, 0, -0.3, 2, 1.7, 1.5 + v, 0.35)('#8f98a3'); b(0, 0, 1.1 + v, 1.4, 1.2, 0.25, 0.3)('#f2f6f6'); }
  else if (p.kind === 'stump') b(0, 0, 0, 0.9, 0.9, 0.7, 0.1)('#8a6248');
  else if (p.kind === 'cabin') { b(0, 0, -2, 6, 7, 5)('#8a5a40'); panel(e, p, -3.02, 0, 0, 1.2, 2, '#4a3038'); for (const q of [-2.2, 2.2]) panel(e, p, -3.02, q, 1.1, 1.2, 1, '#ffe39a'); b(0, 0, 3, 7.2, 8, 2.8, 0.95, 0.1)('#f2f6f6'); }
  else if (p.kind === 'stack') { const k = 1 + Math.floor(v * 3); for (let i = 0; i < k; i++) { const col = of(['#c9604a', '#3f7fa0', '#e0a53a', '#5f9466', '#8a6a9a'].map((_, j, a) => a[(j + i) % a.length])); b((hash(n + i) - 0.5) * 0.6, 0, i * 2.4 - (i ? 0 : 0.8), 3.4, 8, i ? 2.4 : 3.2)(col); for (let q = -3; q <= 3; q++) panel(e, p, -1.72 + (hash(n + i) - 0.5) * 0.6, q * 1.1, i * 2.4 + 0.25, 0.14, 1.9, shade(col, -0.35)); } }
  else if (p.kind === 'shed') { b(0, 0, -2, 7, 9, 5.4)('#b5a58a'); panel(e, p, -3.52, 0, 0, 4, 2.8, '#6a5f5a'); b(0, 0, 3.4, 7.8, 9.6, 1, 0.2)('#7f8f98'); }
  else if (p.kind === 'crane') { for (const q of [-3, 3]) b(0, q, -2, 0.7, 0.7, 13)('#d9604d'); b(0, 0, 10.5, 1, 8, 1)('#d9604d'); b(-4, 0, 11.3, 14, 0.8, 0.8)('#e8745f'); b(-8, 0, 7.5, 0.12, 0.12, 4)('#33202a'); b(-8, 0, 6, 2.2, 2.2, 1.6)('#3f7fa0'); }
  else if (p.kind === 'drum') { for (const [q, r] of [[-0.6, 0], [0.5, 0.3]]) b(q, r, 0, 0.8, 0.8, 1.1)(of(['#c9604a', '#3f7fa0', '#e0a53a'])); }
  else if (p.kind === 'lamp') { b(0, 0, 0, 0.2, 0.2, 5)('#4c4653'); b(-0.6, 0, 4.9, 1.6, 0.35, 0.2)('#4c4653'); ball(e, p.x - Math.cos(p.h) * 1.1, p.y + Math.sin(p.h) * 1.1, p.z + 4.8, 0.28, '#fff0b8'); }
  else if (p.kind === 'tent') { const col = of(['#e2402b', '#3fa7e0', '#b06be0', '#f08a24']); for (let i = -2; i <= 2; i++) b(0, i * 1.4, -1, 6, 1.4, 4)(i % 2 ? '#fff3dc' : col); b(0, 0, 3, 7.6, 8, 3.2, 0.96)(col); ball(e, p.x, p.y, p.z + 6.6, 0.3, '#ffd34d'); }
  else if (p.kind === 'booth') { const col = of(['#c9406e', '#3f9a8f', '#e0a53a']); b(0, 0, -1, 3, 5, 2.1)(col); b(0, 0, 1.1, 2.6, 4.8, 1.3)('#2d2038'); for (let i = -2; i <= 2; i++) b(-0.3, i, 2.4, 4, 1, 0.7, 0.4, 0)(i % 2 ? '#fff3dc' : col); for (let i = -2; i <= 2; i++) ball(e, p.x - Math.cos(p.h) * 1.4 + Math.sin(p.h) * i, p.y + Math.sin(p.h) * 1.4 + Math.cos(p.h) * i, p.z + 1.9, 0.22, ['#ffd34d', '#ff8ab5', '#8ed04b'][(i + 2) % 3]); }
  else if (p.kind === 'bulbs') { b(0, 0, 0, 0.16, 0.16, 3.4)('#2d2038'); for (let i = 0; i < 3; i++) ball(e, p.x, p.y, p.z + 3.5 - i * 0.6, 0.24, Math.floor(shot.now * 3 + i + n) % 3 || shot.still ? ['#ffd34d', '#ff8ab5', '#7fe0ff'][i] : '#fff', 0.02); }
  else if (p.kind === 'wheel') {
    const z = p.z + 8, spin = shot.still ? 0 : shot.now * 0.25, R = 6.5;
    for (const q of [-2.5, 2.5]) b(0, q * 0.4, 0, 0.5, 0.5, 8)('#4a3a66');
    const at = (a: number, r: number): V3 => [p.x + Math.sin(p.h) * Math.cos(a) * r, p.y + Math.cos(p.h) * Math.cos(a) * r, z + Math.sin(a) * r];
    const line = (A: V3, B: V3, w: number, col: string) => { const i = e.at(...A), j = e.at(...B); if (i.d < 1 || j.d < 1) return; g.strokeStyle = col; g.lineWidth = Math.max(1, i.k * w); g.beginPath(); g.moveTo(i.x, i.y); g.lineTo(j.x, j.y); g.stroke(); };
    for (let i = 0; i < 10; i++) { const a = spin + i * 0.6283; line(at(a, 0), at(a, R), 0.12, '#c9b5de'); line(at(a, R), at(a + 0.6283, R), 0.28, '#ff8ab5'); }
    for (let i = 0; i < 10; i++) { const q = at(spin + i * 0.6283, R); ball(e, q[0], q[1], q[2] - 0.7, 0.75, ['#e2402b', '#3fa7e0', '#f2c230', '#8ed04b', '#b06be0'][i % 5]); }
  }
}
const hex = (rgb: string) => '#' + rgb.match(/\d+/g)!.slice(0, 3).map(v => (+v).toString(16).padStart(2, '0')).join('');
/** A flat rectangle on the side of something. `b` is along it, and it faces left. */
function panel(e: Eye, p: Prop, a: number, b: number, u: number, w: number, h: number, c: string) {
  const C = Math.cos(p.h), S = Math.sin(p.h);
  if ((e.x - (p.x + a * C)) * -C + (e.y - (p.y - a * S)) * S <= 0 || e.at(p.x, p.y, 0).d > 75) return;
  fill(e, [[b - w / 2, u], [b + w / 2, u], [b + w / 2, u + h], [b - w / 2, u + h]].map(([q, z]): V3 => [p.x + a * C + q * S, p.y - a * S + q * C, p.z + z]), c, 0.03);
}
function gable(e: Eye, p: Prop, a: number, u: number, c: string) {
  const C = Math.cos(p.h), S = Math.sin(p.h);
  for (const f of [-4.52, 4.52]) {
    const x = p.x + f * S, y = p.y + f * C, k = Math.sign(f);
    if (((e.x - x) * S + (e.y - y) * C) * k <= 0 || e.at(p.x, p.y, 0).d > 75) continue;
    fill(e, [[-0.7, 0], [0.7, 0], [0.7, 1.3], [-0.7, 1.3]].map(([q, z]): V3 => [x + (a + q) * C, y - (a + q) * S, p.z + u + z]), c, 0.03);
  }
}
function tree(e: Eye, p: Prop, leaf: string, h: number, trunk: string) {
  const s = e.at(p.x, p.y, p.z), { g } = e, k = s.k;
  if (s.d < 1.5) return;
  g.fillStyle = trunk; g.strokeStyle = INK; g.lineWidth = Math.max(0.7, k * 0.04);
  g.beginPath(); g.rect(s.x - k * h * 0.05, s.y - k * h * 0.5, k * h * 0.1, k * h * 0.5); g.fill(); g.stroke();
  const y = s.y - k * h * 0.66;
  g.fillStyle = leaf; g.beginPath(); g.ellipse(s.x, y, k * h * 0.34, k * h * 0.38, 0, 0, 7); g.fill(); g.stroke();
  g.fillStyle = shade(leaf, 0.18); g.beginPath(); g.ellipse(s.x - k * h * 0.09, y - k * h * 0.12, k * h * 0.17, k * h * 0.14, 0, 0, 7); g.fill();
}
/** Everything on the road that does something. */
function feature(shot: Shot, p: T.Placed, items: Item[], tall: Item[]) {
  const { e, land, now, time, still } = shot, { t } = land, f = p.f;
  const at = (ds: number, x: number, u = 0.04): V3 => { const q = T.point(t, p.s + ds, p.x + x); return [q.x, q.y, T.height(t, q.x, q.y) + u]; };
  const depth = (v: V3) => (v[0] - e.x) * e.sin + (v[1] - e.y) * e.cos, quad = (s0: number, s1: number, x0: number, x1: number, c: string, edge = 0) => fill(e, [at(s0, x0), at(s0, x1), at(s1, x1), at(s1, x0)], c, edge);
  const flat = (s0: number, s1: number, draw: (a: number, b: number) => void) => { for (let s = s0; s < s1 - 0.01; s += 2) { const b = Math.min(s1, s + 2), near = Math.min(depth(at(s, 0)), depth(at(b, 0))); if (near > -4) items.push({ d: near - t.wall[0] - 2.5, draw: () => draw(s, b) }); } };
  // Painted on the road, so it has to come after every bit of road it touches, but before what stands on it.
  const spot = (reach: number, draw: () => void) => { const near = depth([p.wx, p.wy, 0]) - reach; if (near > -reach * 2) items.push({ d: near - t.wall[0] - 2.5, draw }); };
  if (f.k === 'pad') spot(T.PAD.l, () => {
    quad(-T.PAD.l, T.PAD.l, -T.PAD.w, T.PAD.w, '#f08a24', 0.04); quad(-T.PAD.l + 0.25, T.PAD.l - 0.25, -T.PAD.w + 0.2, T.PAD.w - 0.2, '#ffd34d');
    const go = still ? 0 : (now * 4) % 1.8;
    for (let s = -T.PAD.l + 0.3 + go; s < T.PAD.l - 1.3; s += 1.8) fill(e, [at(s, -1.2, 0.05), at(s + 0.9, 0, 0.05), at(s, 1.2, 0.05), at(s + 0.55, 1.2, 0.05), at(s + 1.4, 0, 0.05), at(s + 0.55, -1.2, 0.05)], '#e2402b');
  });
  else if (f.k === 'slick') spot(f.r, () => {
    const ring = (r: number, ox = 0) => Array.from({ length: 18 }, (_, i) => { const a = i / 18 * 6.283, k = r * (1 + 0.1 * Math.sin(a * 3 + p.s)); return at(Math.sin(a) * k, Math.cos(a) * k + ox); });
    const theme = t.def.theme, c = theme === 'pass' ? ['#8ccbe8', '#c4ecfb', '#ffffff'] : theme === 'fair' ? ['#b23a72', '#e26aa0', '#ffb0d2'] : theme === 'harbor' ? ['#2a2733', '#3c3848', '#8a7fb0'] : ['#4f8fc0', '#7fbce0', '#d8f0fa'];
    fill(e, ring(f.r), c[0], 0.03); fill(e, ring(f.r * 0.8), c[1]); fill(e, ring(f.r * 0.22, -f.r * 0.3), c[2]);
  });
  else if (f.k === 'mend') flat(0, f.len, (a, b) => {
    quad(a, b + 0.1, -T.MEND, T.MEND, '#2f8a5a'); quad(a, b + 0.1, -T.MEND, -T.MEND + 0.25, '#fff6e6'); quad(a, b + 0.1, T.MEND - 0.25, T.MEND, '#fff6e6');
    if (Math.floor(a / 2) % 3 === 1) { quad(a + 0.2, b - 0.2, -0.22, 0.22, '#c9ffdb'); quad(a + 0.75, b - 0.75, -0.75, 0.75, '#c9ffdb'); }
  });
  if (f.k === 'mend') for (const s of [0, f.len]) { const v = at(s, T.MEND + 0.6, 0), d = depth(v); if (d > 9) tall.push({ d: d - 0.2, at: v, draw: () => { const h = T.point(t, p.s + s).h; box(e, v[0], v[1], v[2], h, [0, 0, 0, 0.15, 0.15, 2.4], '#6b4a3c'); const m = e.at(v[0], v[1], v[2] + 2.7); e.g.fillStyle = '#2f8a5a'; e.g.strokeStyle = '#fff6e6'; e.g.lineWidth = Math.max(1, m.k * 0.07); e.g.beginPath(); e.g.roundRect(m.x - m.k * 0.85, m.y - m.k * 0.4, m.k * 1.7, m.k * 0.8, m.k * 0.15); e.g.fill(); e.g.stroke(); words(e.g, 'REPAIRS', m.x, m.y, m.k * 0.4, '#fff6e6', null); } }); }
  else if (f.k === 'ramp') { const draw = () => {
    const L = T.RAMP / 2, w = f.w / 2, top = 0.85;
    const n = 6;
    for (const s of [-1, 1]) fill(e, [at(-L, s * w, 0), at(L, s * w, 0), at(L, s * w, top)], '#8d4b2c', 0.03);
    for (let i = n - 1; i >= 0; i--) { const s0 = -L + i / n * L * 2, s1 = -L + (i + 1) / n * L * 2; fill(e, [at(s0, -w, i / n * top), at(s0, w, i / n * top), at(s1, w, (i + 1) / n * top), at(s1, -w, (i + 1) / n * top)], i % 2 ? '#f0a04b' : '#e8913a', 0.02); }
    for (const s of [-0.6, 0.6]) fill(e, [at(-L + 1, s - 0.5, top * 0.25), at(-L + 2.6, s, top * 0.6), at(-L + 1, s + 0.5, top * 0.25), at(-L + 1.5, s, top * 0.36)], '#fff3dc');
  }, d = depth(at(0, 0)); if (d > -3) tall.push({ d: Math.max(0.5, d + 1.5), at: [p.wx, p.wy], draw }); }
  else if (f.k === 'block') { const d = depth([p.wx, p.wy, 0]); if (d > 1) tall.push({ d, at: [p.wx, p.wy], draw: () => solid(shot, p, p.wx, p.wy, T.height(t, p.wx, p.wy), p.h, f.r) }); }
  else if (f.k === 'mover') {
    const q = T.point(t, p.s, T.moverX(p, time)), d = depth([q.x, q.y, 0]);
    spot(1, () => fill(e, [at(-0.5, -f.reach - f.r), at(-0.5, f.reach + f.r), at(0.5, f.reach + f.r), at(0.5, -f.reach - f.r)], '#33202a33'));
    if (d > 1) tall.push({ d, at: [q.x, q.y], draw: () => solid(shot, p, q.x, q.y, T.height(t, q.x, q.y), p.h + (Math.cos(time / f.period * Math.PI * 2) > 0 ? 1 : -1) * Math.PI / 2, f.r) });
  }
}
function solid(shot: Shot, p: T.Placed, x: number, y: number, z: number, h: number, r: number) {
  const { e, land, now } = shot, theme = land.t.def.theme, b = (...q: Box) => (c: string) => box(e, x, y, z, h, q, c), moving = p.f.k === 'mover';
  shadow(e, land.t, x, y, h, r * 2, r * 2);
  if (theme === 'suburb') {
    if (moving) { b(0, 0, 0.15, 1.5, 1.9, 0.5, 0.1)('#c9406e'); b(0, 0.2, 0.65, 0.8, 0.8, 0.5)('#33202a'); for (const i of [-1, 1]) b(i * 0.5, -1.3, 0.5, 0.1, 1, 0.5)('#8a98a5'); ball(e, x, y, z + 1.4 + Math.sin(now * 30) * 0.03, 0.14, '#8a98a5'); }
    else { b(0, 0, 0.1, r * 1.5, r * 1.5, 1.5, -0.1)(p.s % 2 < 1 ? '#4f8a5f' : '#3f6f9f'); b(0, 0, 1.6, r * 1.8, r * 1.8, 0.2, 0.15)('#33202a'); }
  } else if (theme === 'harbor') {
    if (moving) { b(0, -0.2, 0.2, 1.5, 1.8, 0.9)('#f2c230'); b(0, -0.2, 1.1, 1.2, 1.2, 1, 0.1)('#33202a'); b(0, 0.8, 0.2, 1.3, 0.15, 2.2)('#51606e'); b(0, 1.5, 0.35, 1.4, 1.1, 0.9)('#b9743f'); }
    else { for (const [a, c] of [[-0.55, '#c9604a'], [0.55, '#e0a53a']] as const) b(a, 0, 0, 1, 1, 1.3)(c); b(0, 0, 1.3, 1, 1, 1.3)('#3f7fa0'); }
  } else if (theme === 'pass') {
    if (moving) { ball(e, x, y, z + r, r * 1.1, '#f5fafa', 0.04); const s = e.at(x, y, z + r); e.g.strokeStyle = '#b9ccd6'; e.g.lineWidth = s.k * 0.08; e.g.beginPath(); e.g.arc(s.x, s.y, s.k * r * 0.65, now * 4, now * 4 + 2); e.g.stroke(); }
    else { b(0, 0, -0.2, r * 2, r * 1.8, 1.6, 0.35)('#8f98a3'); b(0, 0, 1.2, r * 1.5, r * 1.3, 0.3, 0.25)('#f2f6f6'); }
  } else if (moving) { // a runaway dodgem
    b(0, 0, 0.1, 2, 2, 0.5, 0.05)('#33202a'); b(0, 0, 0.4, 1.7, 1.8, 0.6, 0.2)('#b06be0'); b(0, -0.2, 0.9, 0.9, 0.3, 0.6)('#ffd34d'); b(0, -0.8, 0.5, 0.06, 0.06, 2.6)('#c9b5de'); ball(e, x, y, z + 3.1, 0.12, '#fff59a');
  } else { for (let i = 0; i < 3; i++) b(0, 0, i * 0.55, r * 1.8, r * 1.8, 0.55)(i % 2 ? '#fff3dc' : '#c9406e'); }
}
/** Lies on whatever slope is under it. */
export function shadow(e: Eye, t: T.Track | null, x: number, y: number, h: number, w: number, l: number, z = 0) {
  const s = Math.sin(h), c = Math.cos(h), n = 12, pts = Array.from({ length: n }, (_, i): V3 => { const a = i / n * 6.283 + 0.26, k = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) * 0.5, q = Math.cos(a) * w * Math.min(0.56, k), r = Math.sin(a) * l * Math.min(0.56, k), px = x + q * c + r * s, py = y - q * s + r * c; return [px, py, (t ? T.height(t, px, py) : z) + 0.05]; });
  fill(e, pts, '#1b101a55');
}
