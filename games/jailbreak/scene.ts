// The prison as it is seen: rooms built out of blocks, the farm and the mine, lit, and looked at through your own eyes.
import {
  CanvasTexture, Color, DirectionalLight, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshLambertMaterial, NearestFilter,
  PCFSoftShadowMap, PerspectiveCamera, PlaneGeometry, RepeatWrapping, SRGBColorSpace, Scene, Vector3, WebGLRenderer, type Object3D,
} from 'three';
import { block, crop, group, oreBlock, release } from './models.ts';
import { HIT_REACH } from './rules.ts';
import { BOXES, BUILDINGS, CAR, CROPS, DOORS, H, ORES, OUT, RED_LINE, TOP, TOWN, W, WALL, type Box } from './level.ts';

const tile = (a: string, b: string) => {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d')!;
  g.fillStyle = a; g.fillRect(0, 0, 32, 32); g.fillStyle = b; g.fillRect(0, 0, 16, 16); g.fillRect(16, 16, 16, 16);
  g.fillStyle = '#00000014'; g.fillRect(0, 0, 32, 1); g.fillRect(0, 0, 1, 32); g.fillRect(0, 16, 32, 1); g.fillRect(16, 0, 1, 32);
  const t = new CanvasTexture(c); t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = NearestFilter; t.colorSpace = SRGBColorSpace;
  return t;
};
/** A painted sign: white words on a colored board. */
function sign(text: string, back: string, w = 2.4) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = back; g.fillRect(0, 0, 512, 128); g.strokeStyle = '#fff'; g.lineWidth = 8; g.strokeRect(6, 6, 500, 116);
  g.fillStyle = '#fff'; g.font = '700 58px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 68, 480);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace;
  return new Mesh(new PlaneGeometry(w, w / 4), new MeshBasicMaterial({ map: t }));
}

/** Draws one thing in the prison. */
function furnish(root: Object3D, q: Box) {
  const w = q.x1 - q.x0, d = q.y1 - q.y0, cx = (q.x0 + q.x1) / 2, cz = (q.y0 + q.y1) / 2, h = q.h;
  switch (q.k) {
    case 'wall': case 'low':
      block(root, w, h, d, '#cfc8b8', cx, h / 2, cz);
      block(root, w + 0.02, 0.18, d + 0.02, '#9e9686', cx, 0.09, cz);
      block(root, w + 0.04, 0.08, d + 0.04, '#b4ad9d', cx, h, cz);
      break;
    case 'bed':
      block(root, w, 0.3, d, '#6d7b8a', cx, 0.15, cz); block(root, w - 0.08, 0.14, d - 0.1, '#e0dccf', cx, 0.37, cz);
      block(root, w - 0.3, 0.12, 0.35, '#fafafa', cx, 0.48, q.y0 + 0.3);
      break;
    case 'table':
      block(root, w, 0.1, d, '#9c7b55', cx, h - 0.05, cz);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) block(root, 0.1, h - 0.1, 0.1, '#6b5236', cx + sx * (w / 2 - 0.2), (h - 0.1) / 2, cz + sz * (d / 2 - 0.15));
      break;
    case 'couch':
      block(root, w, 0.4, d, '#6a4a8a', cx, 0.2, cz); block(root, w, 0.5, 0.25, '#5a3a7a', cx, 0.55, q.y1 - 0.12);
      for (const s of [-1, 1]) block(root, 0.25, 0.6, d, '#5a3a7a', cx + s * (w / 2 - 0.12), 0.3, cz);
      break;
    case 'crate':
      block(root, w, h, d, '#a07a46', cx, h / 2, cz);
      for (const y of [0.06, h - 0.06]) block(root, w + 0.04, 0.12, d + 0.04, '#6e5230', cx, y, cz);
      break;
    case 'pillar':
      block(root, w, h, d, '#d8d0c0', cx, h / 2, cz); block(root, w + 0.2, 0.2, d + 0.2, '#b8af9c', cx, 0.1, cz); block(root, w + 0.2, 0.2, d + 0.2, '#b8af9c', cx, h - 0.1, cz);
      break;
    case 'furnace':
      block(root, w, h, d, '#6f747a', cx, h / 2, cz);
      block(root, w * 0.55, h * 0.35, 0.04, '#1e1e1e', cx, h * 0.38, q.y1 + 0.01);
      block(root, w * 0.45, h * 0.15, 0.05, '#ff8a2a', cx, h * 0.3, q.y1 + 0.02);
      block(root, w + 0.06, 0.1, d + 0.06, '#55595e', cx, h, cz);
      break;
    case 'counter':
      block(root, w, h, d, '#a8b0b8', cx, h / 2, cz);
      break;
    case 'fence': {
      const long = w > d, len = long ? w : d, n = Math.max(1, Math.round(len / 2));
      for (let i = 0; i <= n; i++) { const t = -len / 2 + len * i / n; block(root, 0.16, h, 0.16, '#7a5c3c', long ? cx + t : cx, h / 2, long ? cz : cz + t); }
      for (const y of [0.5, h - 0.15]) block(root, long ? len : 0.08, 0.12, long ? 0.08 : len, '#8a6a48', cx, y, cz);
      break;
    }
    case 'house':
      block(root, w, h, d, '#e8dcc2', cx, h / 2, cz);
      block(root, w + 0.04, 0.25, d + 0.04, '#a8603a', cx, 0.12, cz);
      break;
  }
}
/** Floors: where each room is, and its two tiles. */
const FLOORS: [x0: number, y0: number, x1: number, y1: number, a: string, b: string][] = [
  [0, 34.3, 20.3, H, '#8e959c', '#868d94'], [20.3, 34.3, 40.3, H, '#7a6a4f', '#73634a'], [40.3, 34.3, W, H, '#6c6f73', '#65686c'],
  [0, 18.3, 20.3, 34.3, '#8a96a3', '#828e9b'], [20.3, 18.3, 40.3, 34.3, '#b9a6c9', '#b09dc0'], [40.3, 18.3, W, 34.3, '#9b8f84', '#93877c'],
  [0, 0, 14.3, 18.3, '#8a96a3', '#828e9b'], [14.3, 0, 32.3, 18.3, '#9c9c9c', '#949494'], [32.3, 0, W, 18.3, '#7a3434', '#713030'],
];
const NAMES: [string, string, number, number][] = [
  ['HALL', '#5a6068', 10, 34.62], ['FARM', '#5b8a3a', 30, 34.62], ['MINE', '#5a6068', 50, 34.62],
  ['CHILL ROOM', '#6a4a8a', 30, 18.62], ['SMELTER', '#a85a2a', 50, 18.62], ['NO GUARDS', '#3f6a8a', 12, 18.62],
];
/** How the two halves of the day look: there is no night here. */
const LIGHT = { sun: 2.4, sky: 1.9, back: '#9fd3f0' };

export class World {
  private gl: WebGLRenderer;
  readonly scene = new Scene();
  readonly cam = new PerspectiveCamera(70, 1, 0.05, 200);
  private sun = new DirectionalLight('#fff4dc', LIGHT.sun);
  private sky = new HemisphereLight('#ffffff', '#7c838c', LIGHT.sky);
  private doors: Group[] = [];
  private lamps: Mesh[] = [];
  private ores = ORES.map(o => oreBlock(o.iron));
  private roof = new Group();
  private crops = CROPS.map(() => crop());
  private v = new Vector3();
  private w = 0; private h = 0;
  lost = false;

  /** Throws if there is no WebGL to draw with. */
  constructor(canvas: HTMLCanvasElement) {
    this.gl = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.gl.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
    this.gl.shadowMap.enabled = true; this.gl.shadowMap.type = PCFSoftShadowMap;
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; });
    const s = this.sun, far = Math.max(W, H) * 0.75;
    s.castShadow = true; s.shadow.mapSize.set(4096, 4096); s.shadow.bias = -0.0005; s.shadow.normalBias = 0.02;
    s.position.set(W / 2 + 14, 40, H / 2 + 18); s.target.position.set(W / 2, 0, H / 2);
    Object.assign(s.shadow.camera, { left: -far, right: far, top: far, bottom: -far, near: 1, far: 110 });
    this.scene.background = new Color(LIGHT.back);
    this.scene.add(s, s.target, this.sky, this.cam);
    this.build();
  }
  private build() {
    const root = group(this.scene);
    for (const [x0, y0, x1, y1, a, b] of FLOORS) {
      const tex = tile(a, b); tex.repeat.set((x1 - x0) / 2, (y1 - y0) / 2);
      const floor = new Mesh(new PlaneGeometry(x1 - x0, y1 - y0), new MeshLambertMaterial({ map: tex }));
      floor.rotation.x = -Math.PI / 2; floor.position.set((x0 + x1) / 2, 0, (y0 + y1) / 2); floor.receiveShadow = true;
      root.add(floor);
    }
    // The red line across the No Escape Zone.
    const line = new Mesh(new PlaneGeometry(0.35, 17.4), new MeshBasicMaterial({ color: '#e0302a', polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    line.rotation.x = -Math.PI / 2; line.position.set(RED_LINE, 0.01, 9.3);
    root.add(line);
    const warn = sign('DO NOT CROSS', '#b23a3a', 3);
    warn.position.set(RED_LINE - 0.02, 2.4, 9.5); warn.rotation.y = -Math.PI / 2;
    for (const z of [3, 15]) { const s = warn.clone(); s.position.z = z; root.add(s); }
    for (const q of BOXES) furnish(root, q);
    // Room names over the doorways, seen from the hall side.
    for (const [text, color, x, z] of NAMES) { const s = sign(text, color); s.position.set(x, 2.6, z + 0.01); root.add(s); }
    // Keycard doors: bars in the card's color, a lamp that turns green for you once you have it, and what it needs written by it.
    const COLORS = ['', '#3fa7e0', '#8ed04b', '#e2402b', '#f2c230'];
    for (const d of DOORS) {
      const g = group(root), q = d.box, long = q.x1 - q.x0 > q.y1 - q.y0, len = long ? q.x1 - q.x0 : q.y1 - q.y0, n = 9;
      const cx = (q.x0 + q.x1) / 2, cz = (q.y0 + q.y1) / 2, c = COLORS[d.level];
      for (let i = 0; i <= n; i++) { const t = -len / 2 + len * i / n; block(g, 0.09, q.h, 0.09, c, long ? cx + t : cx, q.h / 2, long ? cz : cz + t); }
      for (const y of [0.15, q.h * 0.5, q.h - 0.08]) block(g, long ? len : 0.12, 0.1, long ? 0.12 : len, c, cx, y, cz);
      this.doors.push(g);
      const label = sign(d.level === 4 ? 'ESCAPE KEY' : `KEYCARD ${d.level}`, c === '#f2c230' ? '#a8801a' : c, 2.2);
      for (const side of [-1, 1]) {
        const s = label.clone();
        if (long) { s.position.set(cx, q.h + 0.45, cz + side * 0.32); if (side < 0) s.rotation.y = Math.PI; }
        else { s.position.set(cx + side * 0.32, q.h + 0.45, cz); s.rotation.y = side * Math.PI / 2; }
        root.add(s);
      }
      const lamp = new Mesh(new PlaneGeometry(0.4, 0.4), new MeshBasicMaterial({ color: '#e0302a' }));
      lamp.position.set(cx, q.h + 0.05, cz); lamp.rotation.x = -Math.PI / 2;
      root.add(lamp);
      this.lamps.push(lamp);
    }
    ORES.forEach((o, i) => { this.ores[i].root.position.set(o.x, 0, o.y); root.add(this.ores[i].root); });
    CROPS.forEach((c, i) => { this.crops[i].root.position.set(c.x, 0, c.y); root.add(this.crops[i].root); });
    // Out past the gate: grass, a short road between fences, and the town: streets, shops, houses and the getaway car.
    const flat = (w: number, d: number, color: string, x: number, z: number, y = -0.01) => {
      const m = new Mesh(new PlaneGeometry(w, d), new MeshLambertMaterial({ color }));
      m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; root.add(m);
      return m;
    };
    flat(W + 120, -TOP + 60, '#6f9a4c', W / 2, TOP / 2 - 10, -0.03);
    flat(4.6, -TOWN, '#55595e', OUT.x, TOWN / 2);
    flat(53.2, TOWN - TOP - 0.4, '#8a8d91', 31, (TOWN + TOP) / 2, -0.02);
    for (const [x0, z0, x1, z1] of [[4.4, -15, 57.6, -11], [22, TOP + 0.4, 26, -15], [33, TOP + 0.4, 37, -15], [4.4, -34, 57.6, -30], [4.4, TOP + 0.4, 57.6, -58]]) flat(x1 - x0, z1 - z0, '#55595e', (x0 + x1) / 2, (z0 + z1) / 2);
    for (let y = -2; y > TOWN; y -= 3) { const m = new Mesh(new PlaneGeometry(0.25, 1.5), new MeshBasicMaterial({ color: '#f2c230' })); m.rotation.x = -Math.PI / 2; m.position.set(OUT.x, 0, y); root.add(m); }
    const welcome = sign('WELCOME TO TOWN', '#2f7a4a', 3.4);
    welcome.position.set(OUT.x, 2.6, TOWN - 0.5); welcome.rotation.y = Math.PI; root.add(welcome);
    const back = welcome.clone(); back.rotation.y = 0; back.position.z = TOWN + 0.1; root.add(back);
    for (const q of BUILDINGS) {
      const cx = (q.x0 + q.x1) / 2, cz = (q.y0 + q.y1) / 2, w = q.x1 - q.x0, d = q.y1 - q.y0;
      for (let i = 0; i < 3; i++) block(root, w + 0.8 - i * (w / 3.2), 0.5, d + 0.8 - i * (d / 3.2), i % 2 ? '#5a3a2a' : '#7a4a32', cx, 3.45 + i * 0.5, cz);
      block(root, 1.4, 2.2, 0.06, '#5b3f26', cx, 1.1, q.y1 + 0.03);
      for (const x of [q.x0 + w * 0.22, q.x1 - w * 0.22]) block(root, 1.2, 1, 0.05, '#bfe3f5', x, 1.7, q.y1 + 0.03);
      if (q.name) { const t = sign(q.name, q.color, 3); t.position.set(cx, 2.75, q.y1 + 0.05); root.add(t); }
    }
    // The getaway car: red, by the highway sign.
    const c = CAR, cx = (c.x0 + c.x1) / 2, cz = (c.y0 + c.y1) / 2, cw = c.x1 - c.x0, cd = c.y1 - c.y0;
    block(root, cw, 0.7, cd, '#c8302a', cx, 0.6, cz); block(root, cw * 0.55, 0.6, cd * 0.92, '#a82a24', cx + 0.2, 1.25, cz);
    block(root, cw * 0.5, 0.45, cd * 0.94, '#bfe3f5', cx + 0.2, 1.25, cz);
    for (const x of [c.x0 + 0.9, c.x1 - 0.9]) for (const z of [c.y0 + 0.05, c.y1 - 0.05]) block(root, 0.8, 0.8, 0.3, '#1e1e1e', x, 0.4, z);
    for (const z of [c.y0 + 0.4, c.y1 - 0.4]) block(root, 0.08, 0.2, 0.4, '#fff8c0', c.x0 - 0.02, 0.75, z);
    const hwy = sign('HIGHWAY ←', '#2f7a4a', 2.6);
    hwy.position.set(7, 2.4, TOP + 6); hwy.rotation.y = Math.PI / 2; root.add(hwy);
    block(root, 0.15, 2.2, 0.15, '#666', 7, 1.1, TOP + 6);
    // Street lamps.
    for (const [x, z] of [[20, -12], [40, -12], [24, -32], [44, -32], [24, -56], [44, -56]]) { block(root, 0.15, 3.4, 0.15, '#3a3e44', x, 1.7, z); block(root, 0.6, 0.15, 0.3, '#fff8c0', x, 3.4, z); }
    // The roof: the prison is a closed box, lit by lamps in the ceiling. Outside is open sky.
    const ceiling = new Mesh(new PlaneGeometry(W, H), new MeshLambertMaterial({ color: '#c4c9d0', emissive: '#3a3e44' }));
    ceiling.rotation.x = Math.PI / 2; ceiling.position.set(W / 2, WALL, H / 2);
    const top = new Mesh(new PlaneGeometry(W, H), new MeshLambertMaterial({ color: '#5d6168' }));
    top.rotation.x = -Math.PI / 2; top.position.set(W / 2, WALL + 0.02, H / 2);
    this.roof.add(ceiling, top);
    for (let x = 5; x < W; x += 10) for (let z = 4; z < H; z += 8) { const lamp = new Mesh(new PlaneGeometry(1.6, 0.5), new MeshBasicMaterial({ color: '#fffbe8' })); lamp.rotation.x = Math.PI / 2; lamp.position.set(x, WALL - 0.01, z); this.roof.add(lamp); }
    root.add(this.roof);
  }
  /** Doors are open for someone with keycards up to `level`. */
  setLevel(level: number) {
    this.doors.forEach((d, i) => { d.visible = DOORS[i].level > level; });
    this.lamps.forEach((l, i) => { (l.material as MeshBasicMaterial).color.set(DOORS[i].level > level ? '#e0302a' : '#3fd06a'); });
  }
  /** How grown each crop is, 0 to 10, and which ore blocks have ore. */
  setFarm(crops: readonly number[], ores: readonly number[]) {
    crops.forEach((c, i) => this.crops[i]?.grow(c / 10));
    ores.forEach((o, i) => { if (this.ores[i]) this.ores[i].flecks.visible = !!o; });
  }
  /** Through your own eyes: `yaw` as `face`, `pitch` down from level. `y` is how high a jump has you. */
  eyes(x: number, y: number, z: number, yaw: number, pitch: number) {
    const s = Math.sin(yaw), c = Math.cos(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    this.roof.visible = true;
    this.cam.position.set(x, y + 1.62, z);
    this.cam.lookAt(x + s * cp, y + 1.62 - sp, z + c * cp);
  }
  /** Over your right shoulder, coming in closer rather than go into a wall. */
  behind(x: number, y: number, z: number, yaw: number, pitch: number, walls: readonly Box[]) {
    const s = Math.sin(yaw), c = Math.cos(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const dx = s * cp, dy = -sp, dz = c * cp, sx = x - c * 0.75, sy = y + 2, sz = z + s * 0.75, BACK = 3.4;
    const inside = (px: number, py: number, pz: number) => (py > WALL - 0.25 && px > 0 && px < W && pz > 0 && pz < H) || walls.some(q => px > q.x0 - 0.25 && px < q.x1 + 0.25 && pz > q.y0 - 0.25 && pz < q.y1 + 0.25 && py < q.h + 0.25);
    let back = BACK;
    for (let t = 0.3; t <= BACK; t += 0.1) if (inside(sx - dx * t, sy - dy * t, sz - dz * t) || sy - dy * t < 0.3) { back = Math.max(0.5, t - 0.2); break; }
    this.roof.visible = true;
    const cx = sx - dx * back, cz = sz - dz * back, roofed = cx > 0 && cx < W && cz > 0 && cz < H;
    this.cam.position.set(cx, roofed ? Math.min(sy - dy * back, WALL - 0.25) : sy - dy * back, cz);
    // Look at where your eyes' aim is at hitting range, so the crosshair is on what you'd hit.
    this.cam.lookAt(x + dx * HIT_REACH, y + 1.62 + dy * HIT_REACH, z + dz * HIT_REACH);
  }
  /** Looking down on everyone, for spectators: the roof comes off for them. */
  above(x: number, z: number) {
    this.roof.visible = false;
    this.cam.position.set(x, 26, z + 18);
    this.cam.lookAt(x, 0, z);
  }
  /** Your own hand, in front of the camera, holding something or nothing. */
  hand() {
    const g = group(this.cam), arm = group(g, 0.3, -0.32, -0.32), item = group(arm, 0, 0, -0.3);
    block(arm, 0.13, 0.13, 0.5, '#e57f1c', 0, 0, 0.05, false);
    block(arm, 0.14, 0.14, 0.13, '#e8b58f', 0, 0, -0.26, false);
    item.rotation.x = Math.PI + 0.3; // things in hand point on down the arm; turned to point ahead and a little up
    item.scale.setScalar(0.6);
    return { root: g, arm, item };
  }
  /** Where a point in the world is on the screen, in CSS pixels, or null behind the camera. */
  screen(x: number, y: number, z: number) {
    const v = this.v.set(x, y, z).project(this.cam);
    return v.z > 1 ? null : { x: (v.x + 1) / 2 * this.w, y: (1 - v.y) / 2 * this.h };
  }
  render(width: number, height: number) {
    if (this.lost || !width || !height) return;
    if (width !== this.w || height !== this.h) { this.w = width; this.h = height; this.gl.setSize(width, height, false); this.cam.aspect = width / height; this.cam.updateProjectionMatrix(); }
    this.gl.render(this.scene, this.cam);
  }
  dispose() {
    this.scene.traverse(o => {
      if (!(o instanceof Mesh)) return;
      o.geometry.dispose();
      for (const m of [o.material].flat()) { m.map?.dispose(); m.dispose(); }
    });
    release();
    this.sun.dispose();
    this.gl.dispose(); this.gl.forceContextLoss();
  }
}
