// The country beyond the fence, for looks only: how high it stands anywhere, its colours, its trees and what is built on it.
// Each of the surroundings (surroundings.ts) is a lie of the land, from noise, with features on top: hills, rivers, forests, villages. No page here, and the server never builds it.
// It is all blocks, in rings whose blocks get bigger with distance: one metre along the fence, sixteen at the horizon.
import { rgb, SUN, type Baked } from './bake.ts';
import { spin } from './kit.ts';
import { PLACES, type Feature, type Surroundings, type Tree } from './surroundings.ts';
import type { World } from './world.ts';

const STRATA = ['#c8744a', '#d98c5a', '#b4623f', '#e6a36e', '#cf8050', '#a8583a'];

const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const hash = (x: number, z: number, s: number) => { let n = Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(s, 982451653) | 0; n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
function noise(x: number, z: number, s: number) {
  const i = Math.floor(x), k = Math.floor(z), u = x - i, v = z - k, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return lerp(lerp(hash(i, k, s), hash(i + 1, k, s), a), lerp(hash(i, k + 1, s), hash(i + 1, k + 1, s), a), b);
}
const fbm = (x: number, z: number, s: number, n = 4) => { let sum = 0, of = 0; for (let i = 0, a = 1, f = 1; i < n; i++, a *= 0.5, f *= 2.03) { sum += a * noise(x * f + i * 17.3, z * f - i * 9.1, s + i); of += a; } return sum / of; };
const ridged = (x: number, z: number, s: number, n = 4) => { let sum = 0, of = 0; for (let i = 0, a = 1, f = 1; i < n; i++, a *= 0.5, f *= 2.1) { const v = 1 - Math.abs(noise(x * f + i * 31.7, z * f + i * 5.3, s + i) * 2 - 1); sum += a * v * v; of += a; } return sum / of; };
const mixed = (a: readonly number[], b: readonly number[], t: number) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

// ---- Features

type Pt = [number, number];
/** A feature made ready: how far out it matters, and questions about its own frame. */
type Ready = Feature & { reach: number; cx: number; cz: number; pts: Pt[] };
const of = (f: Feature, k: string) => f.v[k] as number;
const ROUND = ['hill', 'mountain', 'lake'], LINES = ['river', 'road'];
/** What stands on a level pad, and how far round its middle that goes. */
const PADS: Record<string, number> = { village: 0, farm: 13, windmill: 5, lighthouse: 8, castle: 17, 'water-tower': 4, lodge: 13, headframe: 11, lookout: 4 };
function ready(f: Feature): Ready {
  let pts: Pt[] = [], reach = 10, cx = f.x, cz = f.z;
  if (LINES.includes(f.kind)) {
    pts = (f.v.course as Pt[]).map(p => { const [x, z] = spin(p[0], p[1], f.turn); return [x + f.x, z + f.z]; });
    cx = pts.reduce((s, p) => s + p[0], 0) / pts.length; cz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    reach = Math.max(...pts.map(p => Math.hypot(p[0] - cx, p[1] - cz))) + of(f, 'w') + 60;
  } else if (f.kind === 'ridge') reach = of(f, 'l') / 2 + of(f, 'w');
  else if (ROUND.includes(f.kind)) reach = f.kind === 'lake' ? Math.max(of(f, 'w'), of(f, 'd')) / 2 + 60 : of(f, 'r') * 1.2;
  else if (f.kind === 'village') reach = of(f, 'r') + 12;
  else if (f.kind === 'forest' || f.kind === 'crops' || f.kind === 'mesa') reach = Math.hypot(of(f, 'w'), of(f, 'd')) / 2 + 12;
  return { ...f, reach, cx, cz, pts };
}
const local = (f: Feature, x: number, z: number): Pt => spin(x - f.x, z - f.z, (4 - f.turn) % 4);
/** How far a point is from a line of points. */
function offLine(pts: Pt[], x: number, z: number) {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], dx = pts[i][0] - ax, dz = pts[i][1] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, (x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2);
  }
  return Math.sqrt(best);
}
// ---- What is built on it

export type Block = { w: number; h: number; d: number; c: string; x: number; y: number; z: number };
const WALLS = ['#f4ecd6', '#f2d9a8', '#e9c9b1', '#dfe4e0', '#e8d7c3'], ROOFS = ['#c4503c', '#a8573f', '#b96a3e', '#5f7f9c', '#8c5a35'];
type Put = (w: number, h: number, d: number, c: string, x: number, y: number, z: number) => void;
/** A house by the middle of its floor, with a stepped roof along its longer side. */
function house(b: Put, x: number, z: number, w: number, d: number, h: number, wall: string, roof: string, chimney = true) {
  b(w, h + 3, d, wall, x, -3, z); b(w + 0.2, 3.4, d + 0.2, '#8f8a80', x, -3, z);
  const along = w >= d, span = along ? d : w;
  for (let i = 0; i < 4; i++) { const k = span + 1 - i * span / 4; b(along ? w + 0.9 : k, 0.8, along ? k : d + 0.9, roof, x, h + i * 0.8, z); }
  if (chimney) b(0.9, 3.2, 0.9, '#8f8a80', x + w * 0.28, h + 1.2, z + (along ? d * 0.2 : 0));
  for (const s of [-1, 1]) for (let i = -1; i <= 1; i++) { b(1, 1.1, 0.16, '#41556b', x + i * w * 0.3, h * 0.45, z + s * (d / 2 + 0.06)); b(0.16, 1.1, 1, '#41556b', x + s * (w / 2 + 0.06), h * 0.45, z + i * d * 0.3); }
  b(1.2, 2, 0.2, '#6b4a2f', x, 0.3, z + d / 2 + 0.12);
}
function tree(b: Put, kind: Tree, k: number, x: number, y: number, z: number, tint: number, plain: boolean) {
  const pick = (...c: string[]) => c[Math.floor(tint * c.length)];
  if (kind === 'pine') {
    b(0.6 * k, 1.6 * k, 0.6 * k, '#6f4a30', x, y - 0.4, z);
    const c = pick('#2f6b46', '#387a4c', '#2a5f45', '#42855a');
    if (plain) { b(2.8 * k, 2.4 * k, 2.8 * k, c, x, y + k, z); b(1.4 * k, 2.6 * k, 1.4 * k, c, x, y + 3.4 * k, z); return; }
    for (let i = 0; i < 4; i++) b((3.2 - i * 0.78) * k, 1.3 * k, (3.2 - i * 0.78) * k, i % 2 ? '#43875a' : c, x, y + (1 + i * 1.15) * k, z);
  } else if (kind === 'palm') {
    b(0.5 * k, 4.6 * k, 0.5 * k, '#a5794c', x, y - 0.4, z);
    b(4.4 * k, 0.35 * k, 0.9 * k, '#4fa352', x, y + 4.1 * k, z); b(0.9 * k, 0.35 * k, 4.4 * k, '#459a4e', x, y + 4.05 * k, z);
    if (!plain) { b(1.5 * k, 0.6 * k, 1.5 * k, '#66bd5c', x, y + 4.4 * k, z); for (const s of [-1, 1]) { b(0.6 * k, 0.9 * k, 0.8 * k, '#3f9148', x + s * 2.1 * k, y + 3.4 * k, z); b(0.8 * k, 0.9 * k, 0.6 * k, '#3f9148', x, y + 3.4 * k, z + s * 2.1 * k); } }
  } else if (kind === 'cactus') {
    b(0.8 * k, 3.6 * k, 0.8 * k, '#4c8f52', x, y - 0.4, z);
    if (!plain) { b(1.9 * k, 0.55 * k, 0.55 * k, '#4c8f52', x + 0.4 * k, y + 1.2 * k, z); b(0.55 * k, 1.3 * k, 0.55 * k, '#5aa05c', x + 1.2 * k, y + 1.5 * k, z); }
  } else {
    const [a, c, e] = kind === 'autumn' ? [pick('#d98a35', '#c8663a', '#e0a53f'), '#e6a744', '#f0bf57'] : [pick('#3f9148', '#378544', '#4c9a48'), '#4faa52', '#66bd5c'];
    b(0.7 * k, 2.6 * k, 0.7 * k, '#8c5a35', x, y - 0.4, z);
    b(3 * k, 1.7 * k, 3 * k, a, x, y + 2 * k, z); b(2.1 * k, 1.3 * k, 2.1 * k, c, x, y + 3.7 * k, z);
    if (!plain) b(k, 0.8 * k, k, e, x, y + 5 * k, z);
  }
}
/** What a feature builds, round 0, 0 on ground at 0. `ground` is how high the land is at a place, for what spreads over it. */
export function boxesOf(f: Feature, ground: (x: number, z: number) => number = () => 0): Block[] {
  const out: Block[] = [], b: Put = (w, h, d, c, x, y, z) => { out.push({ w, h, d, c, x, y, z }); }, v = f.v;
  const at = (n: number) => hash(Math.round(f.x) + n * 7, Math.round(f.z) - n * 13, 5);
  switch (f.kind) {
    case 'village': {
      const r = v.r as number, n = v.houses as number, cold = v.style === 'alpine', west = v.style === 'frontier', done: Pt[] = [];
      if (v.church && !west) { b(8, 10, 13, '#f4ecd6', 0, -3, 0); for (let i = 0; i < 4; i++) b(9 - i * 2.2, 1, 14, '#5f7f9c', 0, 7 + i, 0); b(5, 19, 5, '#e9e1cc', 0, -3, 8.5); for (let i = 0; i < 5; i++) b(5.6 - i * 1.2, 1.7, 5.6 - i * 1.2, '#5f7f9c', 0, 16 + i * 1.7, 8.5); b(1.6, 1.6, 0.2, '#41556b', 0, 11.5, 11.05); b(0.3, 2, 0.3, '#ffcf3f', 0, 24.4, 8.5); done.push([0, 4]); }
      for (let i = 0, t = 0; i < n && t < n * 14; t++) {
        const a = at(t) * 6.283, q = (0.22 + 0.78 * Math.sqrt(at(t + 500))) * r, x = Math.round(Math.cos(a) * q), z = Math.round(Math.sin(a) * q);
        if (done.some(p => Math.hypot(p[0] - x, p[1] - z) < 13)) continue;
        done.push([x, z]); i++;
        const w = 6 + Math.floor(at(t + 900) * 5), d = 6 + Math.floor(at(t + 1300) * 4), y = ground(x, z);
        const here: Put = (W, H, D, c, X, Y, Z) => b(W, H, D, c, X, Y + y, Z);
        if (west) { const c = ['#b98a5a', '#a4764a', '#c79a68'][t % 3]; here(w, 8, d, c, x, -3, z); here(w + 0.6, 4, 0.4, '#8a5f3c', x, 3.5, z + d / 2 + 0.2); here(w + 1, 0.3, 2.4, '#7a5436', x, 3, z + d / 2 + 1.2); for (const s of [-1, 1]) here(0.25, 3, 0.25, '#7a5436', x + s * w / 2, 0, z + d / 2 + 2.2); here(1.4, 2.2, 0.2, '#5b3c26', x, 0, z + d / 2 + 0.12); }
        else if (cold) { house(here, x, z, w, d, 3.6, ['#8c5a35', '#a06a40', '#7a4e30'][t % 3], '#54443a'); here(w * 0.7, 0.5, d * 0.5, '#f5f9ff', x, 6.8, z); }
        else house(here, x, z, w, d, 3.4 + Math.floor(at(t + 70) * 2) * 2.4, WALLS[t % WALLS.length], ROOFS[Math.floor(at(t + 33) * ROOFS.length)]);
      }
      break;
    }
    case 'farm': {
      house(b, -7, 2, 9, 7, 5, '#f4ecd6', '#8c5a35');
      b(10, 9, 14, '#b5432f', 6, -3, 0); for (let i = 0; i < 4; i++) b(11 - i * 2.7, 1.2, 15, '#7d8490', 6, 6 + i * 1.2, 0);
      b(4, 4, 0.2, '#f4ecd6', 6, 0, 7.1); b(3.4, 3.6, 0.3, '#8c3425', 6, 0, 7.15);
      b(4, 16, 4, '#c9ccd2', 13.5, -3, -4); b(3.2, 1.2, 3.2, '#9aa0aa', 13.5, 13, -4); b(1.6, 1, 1.6, '#9aa0aa', 13.5, 14.2, -4);
      for (const [x, z] of [[-4, 9], [-1, 10], [1, 8.5]]) b(1.8, 1.4, 1.4, '#e3b94a', x, 0, z);
      break;
    }
    case 'windmill': {
      for (let i = 0; i < 6; i++) b(7 - i * 0.6, i ? 2.6 : 5.6, 7 - i * 0.6, i % 2 ? '#e9e1cc' : '#f4ecd6', 0, i ? i * 2.6 : -3, 0);
      b(5, 1.4, 5.4, '#a8573f', 0, 15.6, 0); b(3.4, 1.2, 4, '#a8573f', 0, 17, 0); b(1, 1, 2.4, '#6b4a2f', 0, 15.6, 3.6);
      // Sails, set at a slant in steps.
      for (const [i, j] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) for (let n = 1; n <= 7; n++) { const u = n * 0.95; b(1.05, 1.05, 0.24, '#6b4a2f', i * u, 15.6 + j * u, 4.6); if (n > 1) b(1.1, 1.1, 0.14, '#fff6e0', i * u + j * 0.95, 15.6 + j * u - i * 0.95, 4.5); }
      b(1.6, 2.4, 0.2, '#6b4a2f', 0, 0, 3.6);
      break;
    }
    case 'lighthouse': {
      b(9, 7, 9, '#b3a68f', 0, -5, 0);
      for (let i = 0; i < 7; i++) b(5.6 - i * 0.38, 3.4, 5.6 - i * 0.38, i % 2 ? '#d9463a' : '#fff6e0', 0, 2 + i * 3.4, 0);
      b(5.2, 0.5, 5.2, '#2d3142', 0, 25.8, 0); b(2.6, 2.6, 2.6, '#ffe79a', 0, 26.3, 0); for (const i of [-1, 1]) for (const j of [-1, 1]) b(0.25, 2.6, 0.25, '#2d3142', i * 1.5, 26.3, j * 1.5); b(3.6, 0.8, 3.6, '#d9463a', 0, 28.9, 0); b(1.8, 0.8, 1.8, '#d9463a', 0, 29.7, 0);
      house(b, -9, 0, 7, 6, 3.4, '#fff6e0', '#d9463a');
      break;
    }
    case 'castle': {
      const S = '#aaa59a', T = '#969187';
      const turret = (x: number, z: number, h: number) => { b(7, h + 5, 7, S, x, -5, z); b(8, 1.4, 8, T, x, h, z); for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) if (i || j) b(1.6, 1.4, 1.6, S, x + i * 3.1, h + 1.4, z + j * 3.1); for (const s of [-1, 1]) { b(0.8, 2.4, 0.2, '#3a3f4c', x, h * 0.6, z + s * 3.5); b(0.2, 2.4, 0.8, '#3a3f4c', x + s * 3.5, h * 0.6, z); } };
      turret(-13, -13, 15); turret(13, -13, 19); turret(13, 13, 14); turret(-13, 13, 7);
      for (const [w, d, x, z, h] of [[20, 3, 0, -13, 10], [3, 20, 13, 0, 10], [3, 11, -13, -5, 9], [3, 6, -13, 6, 4], [7, 3, -6.5, 13, 8], [7, 3, 6.5, 13, 9]]) { b(w, h + 5, d, T, x, -5, z); for (let i = -Math.max(w, d) / 2 + 1; i < Math.max(w, d) / 2; i += 2.4) if (h > 5) b(w > d ? 1.3 : d, 1.2, w > d ? d : 1.3, S, w > d ? x + i : x, h, w > d ? z : z + i); }
      b(6, 2, 3, T, 0, 7, 13); b(11, 22, 11, S, 2, -3, -3); b(12, 1.6, 12, T, 2, 19, -3); for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) if (i || j) b(2, 1.6, 2, S, 2 + i * 5, 20.6, -3 + j * 5);
      b(0.4, 7, 0.4, '#6b4a2f', 2, 20, -3); b(4, 2, 0.2, '#f0503c', 4.2, 24.6, -3);
      break;
    }
    case 'water-tower': {
      for (const i of [-1, 1]) for (const j of [-1, 1]) b(0.5, 13, 0.5, '#7a5436', i * 2.2, -3, j * 2.2);
      for (const y of [3, 7]) { b(5, 0.3, 0.3, '#7a5436', 0, y, 2.2); b(5, 0.3, 0.3, '#7a5436', 0, y, -2.2); b(0.3, 0.3, 5, '#7a5436', 2.2, y, 0); b(0.3, 0.3, 5, '#7a5436', -2.2, y, 0); }
      b(6.4, 0.4, 6.4, '#7a5436', 0, 10, 0); b(5.6, 5, 5.6, '#b0824f', 0, 10.4, 0); for (const y of [11, 14.2]) b(5.8, 0.4, 5.8, '#6d7280', 0, y, 0); for (let i = 0; i < 3; i++) b(6.2 - i * 2, 0.8, 6.2 - i * 2, '#8a5f3c', 0, 15.4 + i * 0.8, 0);
      break;
    }
    case 'headframe': {
      b(12, 8, 9, '#a4764a', -6, -3, 0); for (let i = 0; i < 3; i++) b(13, 0.9, 10 - i * 3, '#8d5b42', -6, 5 + i * 0.9, 0);
      for (const i of [-1, 1]) for (const j of [-1, 1]) for (let n = 0; n < 8; n++) b(0.8, 2.5, 0.8, '#6b4a2f', 7 + i * (3.4 - n * 0.28), -2 + n * 2.4, j * (3.4 - n * 0.28));
      for (const y of [3, 8, 13]) { const r = 6.4 - y * 0.2; b(r, 0.5, 0.4, '#7a5436', 7, y, r / 2); b(r, 0.5, 0.4, '#7a5436', 7, y, -r / 2); b(0.4, 0.5, r, '#7a5436', 7 - r / 2, y, 0); b(0.4, 0.5, r, '#7a5436', 7 + r / 2, y, 0); }
      b(5, 0.6, 5, '#7a5436', 7, 17.4, 0); b(0.5, 3.4, 3.4, '#3d4350', 7, 18.2, 0); b(0.52, 1.6, 4.4, '#3d4350', 7, 19.1, 0); b(0.52, 4.4, 1.6, '#3d4350', 7, 17.7, 0);
      for (const [x, z, k] of [[-2, 9, 1], [1, 10, 0.7], [12, 7, 1.2]]) { b(5 * k, 1.6 * k, 4 * k, '#b4623f', x, 0, z); b(3 * k, 1.2 * k, 2.4 * k, '#c8744a', x, 1.6 * k, z); }
      break;
    }
    case 'lodge': {
      b(22, 5, 11, '#8f8a80', 0, -3, 0); b(21, 4, 10, '#8c5a35', 0, 2, 0); b(21.6, 3.4, 10.6, '#a06a40', 0, 6, 0);
      for (let i = 0; i < 5; i++) { b(24, 1.1, 14 - i * 2.8, '#54443a', 0, 9.4 + i * 1.1, 0); } b(22, 0.5, 2.2, '#f5f9ff', 0, 14.9, 0);
      for (let i = -3; i <= 3; i++) { b(1.6, 1.8, 0.2, '#ffdf9a', i * 2.8, 6.8, 5.4); b(1.6, 1.6, 0.2, '#ffdf9a', i * 2.8, 3, 5.1); }
      b(23, 0.4, 3, '#7a5436', 0, 5.6, 6.5); b(23, 0.9, 0.2, '#7a5436', 0, 6, 7.9); for (let i = -4; i <= 4; i += 2) b(0.4, 6, 0.4, '#6b4a2f', i * 2.7, 0, 7.8); b(2, 9, 2, '#8f8a80', 7, 9, -2);
      break;
    }
    case 'lookout': {
      for (const i of [-1, 1]) for (const j of [-1, 1]) b(0.5, 15, 0.5, '#6b4a2f', i * 2, -3, j * 2);
      for (const y of [3, 7]) { b(4.4, 0.3, 0.3, '#7a5436', 0, y, 2); b(4.4, 0.3, 0.3, '#7a5436', 0, y, -2); b(0.3, 0.3, 4.4, '#7a5436', 2, y, 0); b(0.3, 0.3, 4.4, '#7a5436', -2, y, 0); }
      b(7, 0.4, 7, '#7a5436', 0, 12, 0); b(4.6, 3, 4.6, '#a06a40', 0, 12.4, 0); b(4.7, 1.1, 4.7, '#9fd0e8', 0, 13.5, 0); for (let i = 0; i < 3; i++) b(6.4 - i * 2, 0.7, 6.4 - i * 2, '#4c6b52', 0, 15.4 + i * 0.7, 0);
      for (const s of [-1, 1]) { b(7, 0.8, 0.15, '#7a5436', 0, 12.4, s * 3.4); b(0.15, 0.8, 7, '#7a5436', s * 3.4, 12.4, 0); }
      break;
    }
    case 'arch': {
      const k = v.k as number;
      for (const s of [-1, 1]) for (let i = 0; i < 6; i++) b((8 - i * 0.7) * k, (i ? 3.2 : 9.2) * k, (9 - i * 0.6) * k, STRATA[i % 6], s * (11 - i * 1) * k, (i ? i * 3.2 : -6) * k, 0);
      b(26 * k, 3.4 * k, 7 * k, STRATA[1], 0, 18.8 * k, 0); b(22 * k, 2.6 * k, 6.4 * k, STRATA[3], 0, 22.2 * k, 0); b(12 * k, 1.8 * k, 5.4 * k, STRATA[0], 2 * k, 24.8 * k, 0); for (const s of [-1, 1]) b(4 * k, 3 * k, 6 * k, STRATA[2], s * 5 * k, 16.6 * k, 0);
      break;
    }
    case 'rocks': {
      const n = v.n as number, k = v.k as number, c = v.c as string;
      for (let i = 0; i < n; i++) { const x = (at(i) - 0.5) * 9 * k * Math.sqrt(n), z = (at(i + 40) - 0.5) * 9 * k * Math.sqrt(n), s = (0.5 + at(i + 80)) * k, y = ground(x, z); b(5 * s, 8 * s, 4.4 * s, c, x, y - 4 * s, z); b(3.6 * s, 3 * s, 3.4 * s, c, x + 0.3 * s, y + 4 * s, z); if (at(i + 9) > 0.5) b(2 * s, 2.6 * s, 2 * s, c, x, y + 7 * s, z); }
      break;
    }
    case 'boat': {
      const k = v.k as number, c = v.c as string;
      b(3 * k, 1.3 * k, 8 * k, c, 0, -0.4 * k, 0); b(2 * k, 1.1 * k, 2 * k, c, 0, -0.2 * k, 4.6 * k); b(2.4 * k, 0.2 * k, 7.4 * k, '#c98d4d', 0, 0.9 * k, 0); b(0.35 * k, 11 * k, 0.35 * k, '#6b4a2f', 0, 0.8 * k, 0.6 * k);
      for (let i = 0; i < 8; i++) { b(0.18 * k, 1.1 * k, (4.2 - i * 0.5) * k, '#fff6e0', 0, (2 + i * 1.1) * k, (0.3 - (4.2 - i * 0.5) / 2) * k); if (i < 6) b(0.18 * k, 1.1 * k, (2.8 - i * 0.42) * k, '#ffcf3f', 0, (2 + i * 1.1) * k, (1 + (2.8 - i * 0.42) / 2) * k); }
      break;
    }
    case 'pier': {
      const l = v.l as number;
      b(3.4, 0.4, l, '#b08656', 0, 1.4, 0); for (let z = -l / 2 + 1; z < l / 2; z += 5) for (const s of [-1, 1]) b(0.5, 9, 0.5, '#7a5436', s * 1.5, -7, z); b(8, 0.4, 7, '#b08656', 0, 1.4, l / 2 + 3); b(4, 3, 4, '#d9463a', 0, 1.8, l / 2 + 3.6); b(4.8, 0.7, 4.8, '#f4ecd6', 0, 4.8, l / 2 + 3.6);
      break;
    }
    case 'viaduct': {
      const l = v.l as number, h = v.h as number;
      b(l, 1.2, 5, '#8f7a62', 0, h, 0); for (const s of [-1, 1]) b(l, 0.9, 0.4, '#6b4a2f', 0, h + 1.2, s * 2.2);
      for (let x = -l / 2 + 6; x < l / 2; x += 13) { b(2, h + 24, 3.6, '#a4764a', x, -24, 0); b(6, 1.6, 4, '#8a5f3c', x, h - 1.6, 0); b(10, 0.8, 0.5, '#8a5f3c', x + 1, h * 0.5, 0); }
      break;
    }
    case 'balloon': {
      const c = v.c as string, y = v.h as number, w = [4, 8, 11, 12, 12, 10.5, 7.5, 4];
      w.forEach((s, i) => b(s, 2.1, s, i % 2 ? '#fff6e0' : c, 0, y + 6 + i * 2, 0));
      b(2.6, 2, 2.6, '#a06a40', 0, y, 0); for (const i of [-1, 1]) for (const j of [-1, 1]) b(0.15, 4.2, 0.15, '#6b4a2f', i * 1.1, y + 2, j * 1.1);
      break;
    }
  }
  return out;
}
const CROPS: Record<string, [string, string]> = { wheat: ['#e3c25a', '#d4af48'], lavender: ['#9a7fc4', '#7fae58'], greens: ['#5fa347', '#8bbf58'], ploughed: ['#a77a4c', '#94693f'], sunflowers: ['#f1c232', '#6ea548'] };

// ---- The lie of the land

export class Country {
  readonly ground: typeof PLACES[Surroundings];
  private all: Ready[];
  private pads: { x: number; z: number; r: number; y: number }[] = [];
  private w: number; private d: number; private seed: number; private checker: readonly [string, string];
  readonly base: Surroundings;
  constructor(w: World) {
    const { land, ground } = w.backdrop, p = PLACES[land!];
    this.base = land!; this.w = w.w / 2; this.d = w.d / 2; this.seed = p.seed; this.checker = ground; this.ground = p;
    // What is off to a side keeps its distance from the fence, whatever size the map is.
    const out = (v: number, half: number, as: number) => (Math.abs(v) <= as ? v * half / as : v + Math.sign(v) * (half - as));
    const at = ([x, z]: Pt): Pt => [out(x, this.w, 63), out(z, this.d, 55)];
    this.all = [...p.features, ...this.creeks(w)].map(f => { const [x, z] = at([f.x, f.z]); return ready(f.kind === 'river' || f.kind === 'road' ? { ...f, v: f.v.own ? f.v : { ...f.v, course: (f.v.course as Pt[]).map(at) } } : { ...f, x, z }); });
    for (const f of this.all) if (f.kind in PADS) {
      const r = f.kind === 'village' ? of(f, 'r') * 0.9 : PADS[f.kind];
      this.pads.push({ x: f.x, z: f.z, r, y: Math.max(this.ground.water + 1.5, Math.round(this.smooth(f.x, f.z))) });
    }
  }
  /** A creek that leaves the map runs on to the horizon, where the land lies low enough. */
  private creeks(w: World): Feature[] {
    const out: Feature[] = [], { h } = w.terrain;
    if (this.ground.water < -1) return out;
    for (const s of [-1, 1]) for (const across of [false, true]) {
      const n = across ? w.w : w.d, half = n / 2, edge = (across ? w.d : w.w) / 2;
      for (let i = 0, from = -1; i <= n; i++) {
        const wet = i < n && (across ? h[(s < 0 ? 0 : w.d - 1) * w.w + i] : h[i * w.w + (s < 0 ? 0 : w.w - 1)]) < -0.05 && w.water.some(q => { const u = i - half + 0.5, v = s * (edge - 0.5), [x, z] = across ? [u, v] : [v, u]; return x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1; });
        if (wet && from < 0) from = i;
        if (wet || from < 0) continue;
        const mid = (from + i) / 2 - half, course = [[edge, 0], [edge + 12, 1], [edge + 40, 12], [edge + 85, -14], [edge + 140, 16], [edge + 220, -20], [edge + 330, 24], [edge + 520, -30], [edge + 900, 0]].map(([v, u]): Pt => (across ? [mid + u * s, s * v] : [s * v, mid + u * s]));
        out.push({ kind: 'river', x: 0, z: 0, turn: 0, v: { course, w: i - from, own: true } });
        out.push({ kind: 'river', x: 0, z: 0, turn: 0, v: { course: course.slice(3), w: 18, own: true } });
        from = -1;
      }
    }
    return out;
  }
  /** How far beyond the fence a point is. */
  out(x: number, z: number) { return Math.hypot(Math.max(0, Math.abs(x) - this.w), Math.max(0, Math.abs(z) - this.d)); }
  private lie(x: number, z: number, D: number): number {
    const s = this.seed, k = 1;
    switch (this.base) {
      case 'valley': return k * (smooth(8, 90, D) * 26 * Math.max(0, fbm(x / 95, z / 95, s) - 0.3) + smooth(240, 560, D) * (14 + 120 * ridged(x / 260, z / 260, s + 9) ** 1.4));
      case 'alpine': { const south = smooth(-0.1, 0.8, z / (Math.hypot(x, z) || 1)); return k * (smooth(8, 70, D) * 14 * Math.max(0, fbm(x / 60, z / 60, s) - 0.28) + smooth(60, 340, D) * (1 - 0.72 * south) * (22 + 190 * ridged(x / 230, z / 230, s + 5) ** 1.35)); }
      case 'canyon': { const n = fbm(x / 120, z / 120, s) - 0.06 + 0.2 * smooth(60, 340, D), e = smooth(40, 120, D); return k * e * (smooth(0.54, 0.56, n) * 10 + smooth(0.60, 0.62, n) * 15 + smooth(0.67, 0.69, n) * 18 + smooth(0.74, 0.76, n) * 20) + smooth(8, 40, D) * 2.6 * noise(x / 24, z / 24, s + 3); }
      case 'coast': {
        const north = smooth(0.15, 0.95, -z / (Math.hypot(x, z) || 1)), shore = D - (16 + 48 * noise(x / 75, z / 75, s + 2) + 22 * noise(x / 23, z / 23, s) + north * 330);
        if (shore > 0) return -smooth(0, 46, shore) * 16 - 0.4;
        return -0.4 + smooth(0, 14, -shore) * 0.4 + k * (0.12 + 0.88 * north) * smooth(8, 70, D) * smooth(6, 70, -shore) * (24 * fbm(x / 80, z / 80, s + 4) - 2 + north * smooth(140, 360, D) * 70 * ridged(x / 160, z / 160, s + 8));
      }
    }
  }
  /** How high the land is, before it is cut into blocks and levelled for what is built on it. */
  private smooth(x: number, z: number): number {
    const D = this.out(x, z);
    let h = this.lie(x, z, D);
    for (const f of this.all) {
      if (Math.abs(x - f.cx) > f.reach || Math.abs(z - f.cz) > f.reach) continue;
      if (f.kind === 'hill') { const r = of(f, 'r'), q = Math.hypot(x - f.x, z - f.z) / r * (0.86 + 0.28 * noise(x / 18, z / 18, this.seed + 6)); if (q < 1) h += of(f, 'h') * (1 - smooth(0, 1, q)); }
      else if (f.kind === 'ridge') { const [a, b] = local(f, x, z), l = of(f, 'l') / 2, w = of(f, 'w') / 2, q = Math.hypot(Math.max(0, Math.abs(a) - l + w) / w, (b + (noise(a / 30, 3, this.seed) - 0.5) * w * 0.7) / w); if (q < 1) h += of(f, 'h') * (0.75 + 0.25 * noise(x / 22, z / 22, this.seed)) * (1 - smooth(0, 1, q)); }
      else if (f.kind === 'mountain') { const q = Math.hypot(x - f.x, z - f.z) / of(f, 'r') + (noise(x / 40, z / 40, this.seed + 4) - 0.5) * 0.22; if (q < 1) h = Math.max(h, h * 0.4 + of(f, 'h') * Math.max(0, (1 - q) ** 1.25 * (0.72 + 0.5 * ridged(x / 70, z / 70, this.seed + 7)))); }
      else if (f.kind === 'mesa') {
        const [a, b] = local(f, x, z), q = Math.min(of(f, 'w') / 2 - Math.abs(a), of(f, 'd') / 2 - Math.abs(b)) + (noise(x / 13, z / 13, this.seed + 8) - 0.5) * 12, H = of(f, 'h');
        if (q > -6) h = Math.max(h, H * (0.34 * smooth(-6, 2, q) + 0.46 * smooth(3, 6, q) + 0.2 * smooth(12, 15, q)));
      }
    }
    if (h > 0) h *= smooth(3, 24, D); else h *= smooth(3, 14, D);
    const low = this.ground.water;
    for (const f of this.all) {
      if (Math.abs(x - f.cx) > f.reach || Math.abs(z - f.cz) > f.reach) continue;
      if (f.kind === 'river') {
        // As the creek pieces cut theirs, so one runs on into the other at the fence.
        const q = offLine(f.pts, x, z) + (D > 10 ? (noise(x / 11, z / 11, this.seed) - 0.5) * 5 * smooth(10, 40, D) : 0), w = of(f, 'w') / 2;
        if (low < -2) { if (q < w + 26) h = Math.min(h, q < w ? low - 1.6 : low - 1 + Math.max(0, q - w) * 0.35 + smooth(w + 3, w + 5, q) * 5 + smooth(w + 9, w + 11, q) * 5 + smooth(w + 17, w + 26, q) * 30); }
        else if (q < w + 0.5) h = Math.min(h, -Math.min(low === -0.6 ? 1.8 : 4, 0.1 + (w + 0.5 - q) * 0.4));
        else h = Math.min(h, Math.max(0, (q - w - 3) * 0.32) + 40 * smooth(w + 30, w + 60, q) + (q > w + 59 ? 999 : 0));
      } else if (f.kind === 'lake') {
        const [a, b] = local(f, x, z), q = (Math.hypot(a / of(f, 'w'), b / of(f, 'd')) * 2 - 1) * Math.min(of(f, 'w'), of(f, 'd')) / 2 + (noise(x / 14, z / 14, this.seed + 1) - 0.5) * 9;
        if (q < 0) h = Math.min(h, low - 0.4 - Math.min(4, -q * 0.3)); else if (q < 50) h = Math.min(h, low + 0.6 + Math.max(0, q - 3) * 0.3 + 30 * smooth(28, 50, q));
      }
    }
    return h;
  }
  /** How high the land is. */
  height(x: number, z: number): number {
    let h = this.smooth(x, z);
    for (const p of this.pads) { const q = Math.hypot(x - p.x, z - p.z); if (q < p.r + 12 && this.out(x, z) > 2) h = lerp(p.y, h, smooth(p.r, p.r + 12, q)); }
    return h;
  }
  /** Blocks of a size, in steps of their own. */
  block(x: number, z: number, s: number) { const step = s < 2 ? 0.5 : s < 8 ? 1 : s < 16 ? 2 : 4; return Math.round(this.height(x, z) / step - (s < 2 ? 0 : 0.05)) * step + 0; }
  /** What lies on the land there: the width of a road, crops, a wood. */
  on(x: number, z: number) {
    let road: string | null = null, crop: string | null = null, wood: { kind: Tree; thick: number } | null = null, keep = false;
    for (const f of this.all) {
      if (Math.abs(x - f.cx) > f.reach || Math.abs(z - f.cz) > f.reach) continue;
      if (f.kind === 'road') { if (offLine(f.pts, x, z) < of(f, 'w') / 2 + (this.out(x, z) > 20 ? 0.5 : 0)) { road = f.v.c as string; keep = true; } else if (offLine(f.pts, x, z) < of(f, 'w') / 2 + 3) keep = true; }
      else if (f.kind === 'river') { if (offLine(f.pts, x, z) < of(f, 'w') / 2 + 4) keep = true; }
      else if (f.kind === 'crops') { const [a, b] = local(f, x, z); if (Math.abs(a) < of(f, 'w') / 2 + 1.5 && Math.abs(b) < of(f, 'd') / 2 + 1.5) keep = true; if (Math.abs(a) < of(f, 'w') / 2 && Math.abs(b) < of(f, 'd') / 2) crop = CROPS[f.v.crop as string][Math.floor(b / 4) & 1]; }
      else if (f.kind === 'forest') { const [a, b] = local(f, x, z), q = Math.hypot(a / of(f, 'w'), b / of(f, 'd')) * 2 + (noise(x / 16, z / 16, this.seed + 2) - 0.5) * 0.5; if (q < 1) wood = { kind: f.v.kind as Tree, thick: of(f, 'thick') * (1.15 - q * q * 0.5) }; }
    }
    if (this.pads.some(p => Math.hypot(x - p.x, z - p.z) < p.r + 2)) keep = true;
    return { road, crop, wood, keep };
  }
  /** The colour of the top of a block, and of its side. */
  top(x: number, z: number, h: number, drop: number, slope: number): readonly number[] {
    const g = this.ground, b = this.base, D = this.out(x, z), n = fbm(x / 34, z / 34, this.seed + 20, 3), fine = hash(Math.floor(x / 4), Math.floor(z / 4), 7), { road, crop } = this.on(x, z);
    if (road && h > g.water) return rgb(road);
    if (crop && h > g.water + 0.5) return rgb(crop);
    let c: readonly number[] = mixed(rgb(g.grass[0]), rgb(n > 0.5 ? g.grass[2] : g.grass[1]), Math.min(1, Math.abs(n - 0.5) * 5));
    c = mixed(c, rgb(g.grass[3]), smooth(0.62, 0.8, fbm(x / 60, z / 60, this.seed + 30, 2)) * 0.8);
    if (h <= g.water + (b === 'coast' ? 2.3 : 0.4)) c = rgb(g.shore);
    else if (b === 'canyon') { if (h > 3) c = mixed(rgb(STRATA[Math.floor(h / 3) % 6]), rgb('#e0ab74'), 0.5); }
    else {
      const bare = b === 'alpine' ? 46 : 66, snow = b === 'alpine' ? 66 : 92, ragged = (n - 0.5) * 34;
      if (b !== 'coast' && h + ragged > snow && slope < 2.2 + (h - snow) / 40) c = mixed(rgb('#f2f7ff'), rgb('#dfe9f6'), fine);
      else if (h + ragged > bare || slope > 1.15 && drop > 3) c = mixed(rgb(g.rock), rgb(g.rock2), fine);
    }
    // The field's own checks run on a little way past the fence.
    const own = rgb(this.checker[(Math.floor(x / 4) + Math.floor(z / 4)) & 1]), near = h > g.water + 0.4 && h < 6 ? 1 - smooth(6, 34, D) : 0;
    c = mixed(c, own, near);
    const f = 0.96 + 0.08 * fine;
    return [c[0] * f, c[1] * f, c[2] * f];
  }
  side(y: number, top: readonly number[], drop: number, s: number, x: number, z: number): readonly number[] {
    const g = this.ground;
    if (this.base === 'canyon') return rgb(STRATA[((Math.floor((y + 60 + noise(x / 50, z / 50, 3) * 3) / 3)) % 6 + 6) % 6]);
    // Snow lies over the edges too.
    if (top[0] > 0.7 && top[2] > 0.85) return [top[0] * 0.86, top[1] * 0.9, top[2] * 0.95];
    if (drop > (s < 4 ? 2.1 : s < 8 ? 3.1 : s < 16 ? 7 : 13)) return mixed(rgb(g.rock), rgb(g.rock2), hash(Math.floor(x / s), Math.floor(y / 3), 3));
    return [top[0] * 0.84, top[1] * 0.84, top[2] * 0.84];
  }
  features() { return this.all; }
  get wild() { return { kind: this.ground.wild, thick: this.ground.thick }; }
}

// ---- As meshes

/** The country as meshes that can be left undrawn when out of sight, and its water. */
export type Vista = { parts: Baked[]; water: { pos: Float32Array; idx: Uint32Array } | null };
const kept: { key: string; vista: Vista }[] = [];
const countries = new WeakMap<World, Country>();
/** The lie of the land round a world that has any. */
export function countryOf(w: World): Country | null {
  if (!w.backdrop.land) return null;
  let c = countries.get(w);
  if (!c) countries.set(w, c = new Country(w));
  return c;
}
class Mesh {
  n = 0; cap = 1 << 12;
  pos = new Float32Array(this.cap * 3); nor = new Int8Array(this.cap * 4); col = new Uint16Array(this.cap * 4); light = new Uint8Array(this.cap * 4);
  idx: number[] = [];
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: readonly number[], a: number) {
    if (this.n === this.cap) { this.cap *= 2; const g = <T extends Float32Array | Int8Array | Uint16Array | Uint8Array>(o: T, n: T) => { n.set(o as never); return n; }; this.pos = g(this.pos, new Float32Array(this.cap * 3)); this.nor = g(this.nor, new Int8Array(this.cap * 4)); this.col = g(this.col, new Uint16Array(this.cap * 4)); this.light = g(this.light, new Uint8Array(this.cap * 4)); }
    const n = this.n++;
    this.pos[n * 3] = x; this.pos[n * 3 + 1] = y; this.pos[n * 3 + 2] = z;
    this.nor[n * 4] = nx * 127; this.nor[n * 4 + 1] = ny * 127; this.nor[n * 4 + 2] = nz * 127;
    for (let i = 0; i < 3; i++) this.col[n * 4 + i] = Math.min(1, c[i]) * 65535;
    this.col[n * 4 + 3] = 65535; this.light[n * 4 + 3] = a * 255;
  }
  quad(f: number, p: number[], c: readonly number[], l: number[]) {
    const a = this.n, nx = f === 0 ? 1 : f === 1 ? -1 : 0, ny = f === 2 ? 1 : 0, nz = f === 4 ? 1 : f === 5 ? -1 : 0;
    for (let i = 0; i < 4; i++) this.vert(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], nx, ny, nz, c, l[i]);
    if (l[0] + l[2] >= l[1] + l[3]) this.idx.push(a, a + 1, a + 2, a, a + 2, a + 3); else this.idx.push(a + 1, a + 2, a + 3, a + 1, a + 3, a);
  }
  /** A side of a block facing `f`, along the edge at `at` from u to u + s. */
  wall(f: number, at: number, u: number, s: number, y0: number, y1: number, c: readonly number[], lo: number, hi: number) {
    const v = u + s;
    if (f === 0) this.quad(f, [at, y0, v, at, y0, u, at, y1, u, at, y1, v], c, [lo, lo, hi, hi]);
    else if (f === 1) this.quad(f, [at, y0, u, at, y0, v, at, y1, v, at, y1, u], c, [lo, lo, hi, hi]);
    else if (f === 4) this.quad(f, [u, y0, at, v, y0, at, v, y1, at, u, y1, at], c, [lo, lo, hi, hi]);
    else this.quad(f, [v, y0, at, u, y0, at, u, y1, at, v, y1, at], c, [lo, lo, hi, hi]);
  }
  box(w: number, h: number, d: number, c: readonly number[], x: number, y: number, z: number, under: boolean) {
    const a = x - w / 2, b = x + w / 2, p = z - d / 2, q = z + d / 2, t = y + h, l = [1, 1, 1, 1];
    this.quad(2, [a, t, p, a, t, q, b, t, q, b, t, p], c, l);
    this.wall(0, b, p, d, y, t, c, 0.82, 1); this.wall(1, a, p, d, y, t, c, 0.82, 1); this.wall(4, q, a, w, y, t, c, 0.82, 1); this.wall(5, p, a, w, y, t, c, 0.82, 1);
    if (under) { const i = this.n; for (const [X, Z] of [[a, p], [b, p], [b, q], [a, q]]) this.vert(X, y, Z, 0, -1, 0, c, 0.6); this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3); }
  }
  done(): Baked { const n = this.n; return { pos: this.pos.slice(0, n * 3), nor: this.nor.slice(0, n * 4), col: this.col.slice(0, n * 4), light: this.light.slice(0, n * 4), idx: new Uint32Array(this.idx) }; }
}
/** How far round the field each size of block goes, beyond the one before. */
const RINGS: [size: number, more: number][] = [[2, 48], [4, 112], [8, 256], [16, 512]];
const EDGE = 2400;

/** Yields how far along it is, 0 to 1. The last few are kept, as the editor asks again after every change. */
export function* vistaOf(w: World): Generator<number, Vista> {
  const c = countryOf(w);
  if (!c) return { parts: [], water: null };
  const { land, ground } = w.backdrop, key = JSON.stringify([w.w, w.d, land, ground, c.features()]), had = kept.find(k => k.key === key);
  if (had) return had.vista;
  const hw = w.w / 2, hd = w.d / 2, low = c.ground.water, parts = Array.from({ length: 17 }, () => new Mesh()), wp: number[] = [], wi: number[] = [];
  // Near the field is one mesh, and beyond it a ring of slices, so that what is behind you needn't be drawn.
  const meshAt = (x: number, z: number) => { const D = c.out(x, z); return D < 14 ? parts[0] : parts[1 + (Math.floor((Math.atan2(z, x) / Math.PI + 1) * 4) % 8) + (D > 150 ? 8 : 0)]; };
  const pool = (x0: number, z0: number, x1: number, z1: number) => { const n = wp.length / 3; wp.push(x0, low, z0, x0, low, z1, x1, low, z1, x1, low, z0); wi.push(n, n + 1, n + 2, n, n + 2, n + 3); };
  const sun = Math.hypot(SUN[0], SUN[2]), sx = SUN[0] / sun, sz = SUN[2] / sun, up = SUN[1] / sun;
  // A coarse copy of the land, for shadows.
  let R = Math.ceil((hw + 4) / 16) * 16, Q = Math.ceil((hd + 4) / 16) * 16;
  const G = 8, span = RINGS.reduce((s, r) => s + r[1], 0), gx = R + span, gz = Q + span, gw = Math.ceil(gx * 2 / G) + 1, gd = Math.ceil(gz * 2 / G) + 1, coarse = new Float32Array(gw * gd);
  for (let k = 0; k < gd; k++) { for (let i = 0; i < gw; i++) coarse[k * gw + i] = c.height(i * G - gx, k * G - gz); if (k % 8 === 7) yield k / gd * 0.25; }
  const rough = (x: number, z: number) => { const i = Math.round((x + gx) / G), k = Math.round((z + gz) / G); return i < 0 || k < 0 || i >= gw || k >= gd ? -99 : coarse[k * gw + i]; };
  const shadow = (x: number, y: number, z: number) => { for (let t = 10; t < 130; t += t < 40 ? 8 : 18) if (rough(x + sx * t, z + sz * t) > y + up * t + 1) return 0.62; return 1; };
  /** One ring of blocks, outside one rectangle and inside another. */
  const ring = function* (s: number, ix: number, iz: number, ox: number, oz: number, from: number, to: number): Generator<number, void> {
    const nx = Math.round(ox * 2 / s), nz = Math.round(oz * 2 / s), W = nx + 2, h = new Float32Array(W * (nz + 2));
    const skip = (x: number, z: number) => Math.abs(x) < ix && Math.abs(z) < iz;
    for (let k = -1; k <= nz; k++) { for (let i = -1; i <= nx; i++) { const x = (i + 0.5) * s - ox, z = (k + 0.5) * s - oz; h[(k + 1) * W + i + 1] = Math.abs(x) < ix - s && Math.abs(z) < iz - s ? 0 : s === 1 && skip(x, z) ? w.terrain.h[Math.floor(z + hd) * w.w + Math.floor(x + hw)] ?? 0 : c.block(x, z, s); } if (k % 8 === 7) yield lerp(from, to, k / nz * 0.5); }
    for (let k = 0; k < nz; k++) {
      for (let i = 0; i < nx; i++) {
        const x0 = i * s - ox, z0 = k * s - oz, x = x0 + s / 2, z = z0 + s / 2;
        if (skip(x, z)) continue;
        const j = (k + 1) * W + i + 1, y = h[j], m = meshAt(x, z), near = (a: number) => (h[a] > y + 0.2 ? 1 : 0);
        const e = h[j + 1], v = h[j - 1], so = h[j + W], n = h[j - W], steep = y - Math.min(e, v, so, n), shade = shadow(x, y, z);
        let t = c.top(x, z, y, steep, steep / s);
        const deep = y < low ? Math.max(0.45, 1 - (low - y) * 0.06) : 1, dim = (q: readonly number[]) => [q[0] * shade * deep, q[1] * shade * deep, q[2] * shade * deep];
        const ao = (a: number, b: number, d: number) => 1 - 0.17 * Math.min(3, near(a) + near(b) + near(d));
        m.quad(2, [x0, y, z0, x0, y, z0 + s, x0 + s, y, z0 + s, x0 + s, y, z0], dim(t), [ao(j - 1, j - W, j - W - 1), ao(j - 1, j + W, j + W - 1), ao(j + 1, j + W, j + W + 1), ao(j + 1, j - W, j - W + 1)]);
        for (const [f, at, u, b, bx, bz] of [[0, x0 + s, z0, e, x + s, z], [1, x0, z0, v, x - s, z], [4, z0 + s, x0, so, x, z + s], [5, z0, x0, n, x, z - s]]) {
          const seam = skip(bx, bz) || Math.abs(bx) > ox || Math.abs(bz) > oz;
          // Where another size of block meets it, the side goes deeper, so that nothing shows between.
          const bottom = seam && !(s === 1 && skip(bx, bz)) ? Math.min(b, y) - s * 1.5 - 2 : b;
          if (bottom >= y - 1e-4) continue;
          const thick = land === 'canyon' ? (s > 8 ? 6 : 3) : 9999;
          for (let a = bottom; a < y - 1e-4;) { const q = Math.min(y, thick > 99 ? y : (Math.floor(a / thick + 1e-6) + 1) * thick); m.wall(f, at, u, s, a, q, dim(c.side((a + q) / 2, t, y - b, s, x, z)), a === bottom && !seam ? 0.72 : 0.95, 1); a = q; }
        }
        if (y < low) pool(x0, z0, x0 + s, z0 + s);
        // A road goes over water on planks.
        if (y < low && s < 16) { const { road } = c.on(x, z); if (road) m.box(s, 0.5, s, rgb('#a9793f'), x, Math.max(0.1, low + 0.5), z, false); }
      }
      if (k % 4 === 3) yield lerp(from, to, 0.5 + k / nz * 0.5);
    }
  };
  yield* ring(1, hw, hd, R, Q, 0.25, 0.4);
  let at = 0.4;
  for (const [s, more] of RINGS) { yield* ring(s, R, Q, R + more, Q + more, at, at + 0.12); at += 0.12; R += more; Q += more; }
  // On to the horizon, where it is all haze.
  const last = land === 'coast' ? low - 4 : land === 'canyon' ? 0 : 0, hazy = rgb(land === 'coast' ? c.ground.shore : c.ground.grass[3]);
  for (const [a, b, p, q] of [[-EDGE, -EDGE, EDGE, -Q], [-EDGE, Q, EDGE, EDGE], [-EDGE, -Q, -R, Q], [R, -Q, EDGE, Q]]) { if (last < low) pool(a, b, p, q); else parts[0].quad(2, [a, last, b, a, last, q, p, last, q, p, last, b], hazy, [1, 1, 1, 1]); }
  // Trees: some of their own accord, and thick where there is a wood.
  const wild = c.wild, T = 6, far = 430;
  for (let k = Math.floor(-(hd + far) / T); k <= (hd + far) / T; k++) {
    for (let i = Math.floor(-(hw + far) / T); i <= (hw + far) / T; i++) {
      const r = hash(i, k, 11), D0 = c.out(i * T, k * T);
      // Fewer the farther, as nobody can count them.
      if (D0 > 180 && r > 0.55) continue;
      const x = (i + hash(i, k, 12) * 0.8) * T, z = (k + hash(i, k, 13) * 0.8) * T, D = c.out(x, z);
      if (D < 7 || D > far) continue;
      const roll = hash(i, k, 14), q = noise(x / 70, z / 70, c.ground.seed + 40), grows = wild.thick * smooth(0.45, 0.75, q) * 0.6 + wild.thick * 0.04, o = c.on(x, z);
      if (o.keep || o.road || roll > (o.wood ? o.wood.thick : grows)) continue;
      const s = D < 14 ? 1 : D < 40 ? 2 : D < 150 ? 4 : 8, y = c.block(Math.floor(x / s) * s + s / 2, Math.floor(z / s) * s + s / 2, s);
      if (y < low + (land === 'coast' ? 1.4 : 0.5) || Math.abs(c.height(x + 3, z) - c.height(x - 3, z)) + Math.abs(c.height(x, z + 3) - c.height(x, z - 3)) > 9) continue;
      if (y > (land === 'alpine' ? 50 : 60) + (q - 0.5) * 20 && land !== 'canyon') continue;
      const kind = o.wood?.kind ?? (wild.kind === 'palm' && (y > 4 || roll > wild.thick * 0.3) ? 'leafy' : wild.kind), m = meshAt(x, z), shade = shadow(x, y + 2, z);
      tree((W, H, d, col, X, Y, Z) => m.box(W, H, d, shade < 1 ? mixed([0, 0, 0], rgb(col), 0.75) : rgb(col), X, Y, Z, D < 60), kind, 1.1 + hash(i, k, 15) * (D > 180 ? 1.6 : 1.1), x, y, z, hash(i, k, 16), D > 110);
    }
    if (k % 6 === 0) yield 0.9;
  }
  for (const f of c.features()) {
    const spot = (x: number, z: number) => { const D = c.out(x, z), s = D < 14 ? 1 : D < 60 ? 2 : D < 160 ? 4 : D < 420 ? 8 : 16; return c.block(Math.floor(x / s) * s + s / 2, Math.floor(z / s) * s + s / 2, s); };
    const afloat = f.kind === 'boat' || f.kind === 'pier', base = afloat ? low : f.kind === 'viaduct' ? 0 : Math.max(spot(f.x, f.z), low), m = meshAt(f.x, f.z);
    for (const b of boxesOf(f, (x, z) => { const [a, e] = spin(x, z, f.turn); return Math.max(spot(f.x + a, f.z + e), low) - base; })) {
      const [x, z] = spin(b.x, b.z, f.turn), [W, d] = f.turn % 2 ? [b.d, b.w] : [b.w, b.d];
      m.box(W, b.h, d, rgb(b.c), f.x + x, base + b.y, f.z + z, true);
    }
  }
  const vista: Vista = { parts: parts.filter(m => m.n).map(m => m.done()), water: wp.length ? { pos: new Float32Array(wp), idx: new Uint32Array(wi) } : null };
  kept.push({ key, vista }); if (kept.length > 3) kept.shift();
  return vista;
}
