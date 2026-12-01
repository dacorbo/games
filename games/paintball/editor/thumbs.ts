// Pictures of the pieces for the library, fetched with three.js when the library first shows (palette.tsx). Each piece is built alone and drawn from the southeast and above.
// What is dug is drawn cut away: its floor, and the earth behind it. One renderer draws them all, a few to a frame, and is then let go.
import { BoxGeometry, Color, DirectionalLight, Group, HemisphereLight, InstancedMesh, Matrix4, MeshBasicMaterial, MeshLambertMaterial, Euler, OrthographicCamera, Quaternion, Scene, Vector3, WebGLRenderer } from 'three';
import { C, Kit } from '../kit.ts';
import type { Piece } from '../pieces/index.ts';
import { shapeOf } from './shape.ts';

const W = 208, H = 144;
type Inside = { h: Float64Array; skin: (string | undefined)[]; dug: (string | undefined)[]; roofed: unknown[]; hill: { x: number; y: number; z: number; w: number; d: number } | null };
type Part = { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; c: string; rx?: number; ry?: number; rz?: number; glow?: boolean; faint?: boolean };

/** A piece as boxes, with what the game draws by other means (ground, water, lamps, flags) stood in for. */
export function partsOf(q: Piece): Part[] {
  const s = shapeOf(q.id), far = Math.max(...s.box.map(Math.abs)), size = 2 * Math.ceil(far + 24), k = new Kit({ name: 'picture', w: size, d: size }), parts: Part[] = [];
  try { k.placed(0, 0, 0, 0, () => q.build(k)); } catch { /* what it made is drawn */ }
  for (const b of k.boxes) if (!b.hide) parts.push(b); else if (q.layer === 'marker') parts.push({ ...b, c: '#fff6e0', faint: true });
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, c: string, o: Partial<Part> = {}) => parts.push({ x0: x - w / 2, x1: x + w / 2, y0: y, y1: y + h, z0: z - d / 2, z1: z + d / 2, c, ...o });
  const g = k as unknown as Inside, half = size / 2, on = (c: number) => g.h[c] !== 0 || g.skin[c] !== undefined || g.dug[c] !== undefined || g.roofed[c] !== undefined;
  const cells = [...g.h.keys()].filter(on), low = Math.min(0, ...cells.map(c => g.h[c])) - 0.3, set = new Set(cells), earth = new Set<number>();
  for (const c of cells) {
    const x = c % size - half, z = Math.floor(c / size) - half;
    parts.push({ x0: x, x1: x + 1, z0: z, z1: z + 1, y0: low, y1: g.h[c], c: g.dug[c] ?? g.skin[c] ?? C.grass });
    if (g.h[c] < 0) for (const n of [c - 1, c - size, c - size - 1]) if (!set.has(n)) earth.add(n);
  }
  for (const c of earth) { const x = c % size - half, z = Math.floor(c / size) - half; parts.push({ x0: x, x1: x + 1, z0: z, z1: z + 1, y0: low, y1: -0.3, c: '#9c7647' }, { x0: x, x1: x + 1, z0: z, z1: z + 1, y0: -0.3, y1: 0, c: C.grass }); }
  for (const w of k.waters) parts.push({ ...w, y0: w.y - 0.06, y1: w.y, c: '#4aa3d8' });
  for (const l of k.ladders) {
    const x = (l.x0 + l.x1) / 2 - l.nx * 0.15, z = (l.z0 + l.z1) / 2 - l.nz * 0.15, wide = Math.abs(l.nz) > 0.5, h = l.y1 - l.y0;
    for (const s of [-0.35, 0.35]) box(x + (wide ? s : 0), l.y0, z + (wide ? 0 : s), 0.1, h, 0.1, '#8a5a2c');
    for (let y = l.y0 + 0.25; y < l.y1; y += 0.4) box(x, y, z, wide ? 0.7 : 0.08, 0.08, wide ? 0.08 : 0.7, '#8a5a2c');
  }
  // Only where the piece has no lamp of its own to see.
  if (!k.boxes.some(b => !b.hide)) for (const l of k.lamps) box(l.x, l.y - 0.15, l.z, 0.3, 0.3, 0.3, '#ffe08a', { glow: true });
  for (const f of k.flags) { box(f.x, f.y, f.z, 0.12, 3, 0.12, '#f4ecd6'); box(f.x + 0.6, f.y + 2.1, f.z, 1.1, 0.8, 0.06, f.c); }
  const come = (p: { x: number; y: number; z: number; yaw: number }, c: string) => { box(p.x, p.y, p.z, 0.8, 0.08, 0.8, c); box(p.x, p.y + 0.08, p.z, 0.45, 1.5, 0.3, c); box(p.x - Math.sin(p.yaw) * 0.6, p.y, p.z - Math.cos(p.yaw) * 0.6, 0.25, 0.1, 0.25, '#fff6e0'); };
  for (const p of k.spawns) come(p, p.side ? '#2f7de0' : '#f0503c');
  for (const f of k.stands) { box(f.x, f.y, f.z, 0.1, 2.5, 0.1, '#f4ecd6'); box(f.x + 0.6, f.y + 1.6, f.z, 1.1, 0.8, 0.06, f.side ? '#2f7de0' : '#f0503c'); }
  for (const p of k.pads) { box(p.x, p.y, p.z, 4.4, 0.06, 4.4, '#ffcf3f'); box(p.x, p.y + 0.06, p.z, 4, 0.05, 4, '#8d97a8'); for (const s of [-1, 1]) box(p.x + s * 0.75, p.y + 0.11, p.z, 0.4, 0.05, 2, '#f4ecd6'); box(p.x, p.y + 0.11, p.z, 1.2, 0.05, 0.4, '#f4ecd6'); }
  for (const p of k.scattered) come(p, '#f7c531');
  if (g.hill) box(g.hill.x, g.hill.y, g.hill.z, g.hill.w, 0.12, g.hill.d, '#f7c531');
  // One that only opens things is shown as the hole it makes.
  if (!parts.length) for (const r of s.rects) parts.push({ x0: r[0] - 0.8, z0: r[1] - 0.8, x1: r[2] + 0.8, z1: r[3] + 0.8, y0: -0.2, y1: 0, c: C.grass }, { x0: r[0], z0: r[1], x1: r[2], z1: r[3], y0: 0, y1: 0.02, c: '#3a2c1c' });
  return parts;
}

/** Draws each piece, handing over its picture's address as it is done. Throws if there is no WebGL. */
export async function drawThumbs(pieces: readonly Piece[], put: (id: string, url: string) => void, still: () => boolean) {
  const gl = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  gl.setPixelRatio(1); gl.setSize(W, H, false); gl.setClearColor(new Color(0), 0);
  const geo = new BoxGeometry(1, 1, 1), lit = new MeshLambertMaterial(), glow = new MeshBasicMaterial(), faint = new MeshLambertMaterial({ transparent: true, opacity: 0.45 });
  const scene = new Scene(), sun = new DirectionalLight('#fff0cf', 2.1), cam = new OrthographicCamera(), dir = new Vector3(0.62, 0.68, 1).normalize();
  sun.position.set(0.35, 1, 0.75); scene.add(sun, new HemisphereLight('#e4f6ff', '#8aa05a', 1.5));
  const m = new Matrix4(), q = new Quaternion(), col = new Color();
  try {
    for (const p of pieces) {
      if (!still()) return;
      const parts = partsOf(p), group = new Group();
      for (const [mat, of] of [[lit, parts.filter(b => !b.glow && !b.faint)], [glow, parts.filter(b => b.glow)], [faint, parts.filter(b => b.faint)]] as const) {
        if (!of.length) continue;
        const mesh = new InstancedMesh(geo, mat, of.length);
        of.forEach((b, i) => {
          q.setFromEuler(new Euler(b.rx ?? 0, b.ry ?? 0, b.rz ?? 0));
          m.compose(new Vector3((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2), q, new Vector3(b.x1 - b.x0, Math.max(0.01, b.y1 - b.y0), b.z1 - b.z0));
          mesh.setMatrixAt(i, m); mesh.setColorAt(i, col.set(b.c));
        });
        mesh.frustumCulled = false; group.add(mesh);
      }
      scene.add(group);
      // Just big enough for it: how far its corners are to either side of its middle, as the camera sees them.
      cam.position.copy(dir).multiplyScalar(200); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
      let l = Infinity, r = -Infinity, b = Infinity, t = -Infinity;
      for (const n of parts) for (let i = 0; i < 8; i++) { const v = new Vector3(i & 1 ? n.x1 : n.x0, i & 2 ? n.y1 : n.y0, i & 4 ? n.z1 : n.z0).applyMatrix4(cam.matrixWorldInverse); l = Math.min(l, v.x); r = Math.max(r, v.x); b = Math.min(b, v.y); t = Math.max(t, v.y); }
      const half = 0.54 * Math.max((r - l) / W, (t - b) / H), x = (l + r) / 2, y = (b + t) / 2;
      cam.left = x - half * W; cam.right = x + half * W; cam.bottom = y - half * H; cam.top = y + half * H; cam.near = 0.1; cam.far = 500; cam.updateProjectionMatrix();
      gl.render(scene, cam);
      put(p.id, gl.domElement.toDataURL('image/png'));
      scene.remove(group);
      group.children.forEach(c => (c as InstancedMesh).dispose());
      await new Promise(f => setTimeout(f));
    }
  } finally { geo.dispose(); lit.dispose(); glow.dispose(); faint.dispose(); gl.dispose(); gl.forceContextLoss(); }
}
