// Draws the field with three.js: one mesh for the map, one for everything that moves, one for paint.
import { BufferAttribute, BufferGeometry, BoxGeometry, Color, DirectionalLight, DoubleSide, DynamicDrawUsage, Fog, HemisphereLight, InstancedBufferAttribute, InstancedMesh, Mesh, MeshBasicMaterial, MeshLambertMaterial, PCFShadowMap, PerspectiveCamera, Scene, WebGLRenderer, type Material } from 'three';
import { decoNear, rgb, lightAt, sunny, SUN, type Baked } from './bake.ts';
import { TEAM_COLORS } from './rules.ts';
import { squares } from './splat.ts';
import { still } from '../../kit/canvas/motion.ts';
import { Rig, type Frame } from './rig.ts';
import type { Box, World } from './world.ts';

type Light = readonly [number, number, number, number] | Float32Array;
/** Adds lamplight and daylight, baked or per box, to three's own sun and sky. */
function lit(m: MeshLambertMaterial) {
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 light;\nvarying vec4 vLight;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLight = light;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vLight;')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse = reflectedLight.indirectDiffuse * vLight.a + diffuseColor.rgb * vLight.rgb * 2.0;\nreflectedLight.directDiffuse *= 0.55 + 0.45 * min(1.0, vLight.a * 1.15);');
  };
  return m;
}
/** Lit like everything else, with square glints that drift. They go by place in the world, so one stretch runs on into the next. */
function water(time: { value: number }) {
  const m = lit(new MeshLambertMaterial({ color: '#ffffff' })), before = m.onBeforeCompile;
  m.onBeforeCompile = (s, gl) => {
    before.call(m, s, gl);
    s.uniforms.time = time;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position.xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vAt;
uniform float time;
float rnd(vec2 p) { p = mod(p, 400.0); return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
// Squares that come and go, each a little smaller than its place.
float glints(vec2 p, float size, float few) {
  p /= size;
  vec2 c = floor(p), f = abs(p - c - 0.5);
  float h = rnd(c), w = fwidth(p.x) + fwidth(p.y), on = smoothstep(few, few + 0.02, h) * (0.5 + 0.5 * sin(time * 0.9 + h * 628.0));
  return on * smoothstep(0.4 + w * 0.5, 0.4 - w * 0.5, max(f.x, f.y)) * (1.0 - smoothstep(0.35, 1.2, w));
}`).replace('#include <color_fragment>', `#include <color_fragment>
vec2 drift = time * vec2(0.22, 0.07);
diffuseColor.rgb = mix(vec3(0.085, 0.40, 0.69), vec3(0.055, 0.30, 0.58), step(0.5, rnd(floor((vAt + 200.0 - drift * 0.5) / 1.0))) * 0.55);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.80, 0.95), glints(vAt + 200.0 - drift, 0.5, 0.72) * 0.6);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85, 0.97, 1.0), glints(vAt + 207.0 - drift * 1.7, 0.25, 0.94) * 0.75);`);
  };
  return m;
}
/** The surface of every stretch of water, in squares a metre wide lit at their corners. */
function pool(w: World) {
  const pos: number[] = [], idx: number[] = [], cells = new Map<string, number[]>(), at = new Map<string, number>();
  for (const q of w.water) for (let z = q.z0; z < q.z1; z++) for (let x = q.x0; x < q.x1; x++) {
    const k = `${x},${z},${q.y}`;
    if (cells.has(k)) continue;
    const l = [0, 0, 0, 0];
    lightAt(w, x + 0.5, q.y + 0.25, z + 0.5, l); cells.set(k, l);
    const v = [[x, z], [x, z + 1], [x + 1, z + 1], [x + 1, z]].map(([a, b]) => { const j = `${a},${b},${q.y}`; let n = at.get(j); if (n === undefined) { at.set(j, n = pos.length / 3); pos.push(a, q.y, b); } return n; });
    idx.push(v[0], v[1], v[2], v[0], v[2], v[3]);
  }
  const light = new Float32Array(pos.length * 4 / 3), nor = new Float32Array(pos.length);
  for (let i = 0; i < pos.length / 3; i++) {
    const [x, y, z] = pos.slice(i * 3, i * 3 + 3), by = [[0, 0], [-1, 0], [0, -1], [-1, -1]].flatMap(([a, b]) => cells.get(`${x + a},${z + b},${y}`) ?? []), n = by.length / 4;
    for (let k = 0; k < 4; k++) { for (let j = 0; j < n; j++) light[i * 4 + k] += by[j * 4 + k] / n; if (k < 3) light[i * 4 + k] *= 0.5; }
    nor[i * 3 + 1] = 1;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(nor, 3)); g.setAttribute('light', new BufferAttribute(light, 4)); g.setIndex(idx);
  return g;
}
/** Many boxes in one draw. Fill it again every frame. */
class Boxes {
  readonly mesh: InstancedMesh;
  readonly rig: Rig;
  light: Light = [0, 0, 0, 1];
  private n = 0;
  private max: number;
  private lights: InstancedBufferAttribute;
  private geo = new BoxGeometry(1, 1, 1);
  constructor(max: number, mat: Material) {
    this.max = max;
    this.mesh = new InstancedMesh(this.geo, mat, max);
    this.mesh.frustumCulled = false;
    this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.lights = new InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.geo.setAttribute('light', this.lights);
    for (const a of [this.mesh.instanceMatrix, this.mesh.instanceColor, this.lights]) a.setUsage(DynamicDrawUsage);
    this.rig = new Rig((m, w, h, d, c) => this.add(m, w, h, d, c));
  }
  add(m: Frame, w: number, h: number, d: number, c: string) {
    if (this.n >= this.max) return;
    const a = this.mesh.instanceMatrix.array as Float32Array, o = this.n * 16, k = this.mesh.instanceColor!.array as Float32Array, q = rgb(c), l = this.lights.array as Float32Array;
    for (let i = 0; i < 3; i++) { a[o + i] = m[i] * w; a[o + 4 + i] = m[3 + i] * h; a[o + 8 + i] = m[6 + i] * d; a[o + 12 + i] = m[9 + i]; k[this.n * 3 + i] = q[i]; }
    a[o + 15] = 1;
    for (let i = 0; i < 4; i++) l[this.n * 4 + i] = this.light[i];
    this.n++;
  }
  begin() { this.n = 0; }
  end() {
    this.mesh.count = this.n;
    for (const [a, k] of [[this.mesh.instanceMatrix, 16], [this.mesh.instanceColor!, 3], [this.lights, 4]] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(1, this.n) * k); a.needsUpdate = true; }
  }
  dispose() { this.geo.dispose(); (this.mesh.material as Material).dispose(); this.mesh.dispose(); }
}
/** Squares of paint. New ones take the place of the oldest. */
const SQUARES = 15000;
class Paintwork {
  readonly mesh: Mesh;
  private geo = new BufferGeometry();
  private at = 0; private from = -1; private layer = 0;
  private pos = new BufferAttribute(new Float32Array(SQUARES * 12), 3);
  private nor = new BufferAttribute(new Int8Array(SQUARES * 16), 4, true);
  private col = new BufferAttribute(new Uint16Array(SQUARES * 16), 4, true);
  private lights = new BufferAttribute(new Uint8Array(SQUARES * 16), 4, true);
  constructor() {
    const idx = new Uint32Array(SQUARES * 6);
    for (let i = 0; i < SQUARES; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    this.geo.setIndex(new BufferAttribute(idx, 1));
    this.geo.setAttribute('position', this.pos); this.geo.setAttribute('normal', this.nor); this.geo.setAttribute('color', this.col); this.geo.setAttribute('light', this.lights);
    this.mesh = new Mesh(this.geo, lit(new MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
    this.mesh.frustumCulled = false; this.mesh.receiveShadow = true;
    this.geo.setDrawRange(0, 0);
  }
  private used = 0;
  clear() { this.at = this.used = this.layer = 0; this.geo.setDrawRange(0, 0); }
  begin() { this.from = this.at; this.layer = (this.layer + 1) % 24; }
  square(x: number, y: number, z: number, s: number, n: readonly number[], c: readonly number[], l: ArrayLike<number>) {
    const ax = Math.abs(n[0]) > 0.5 ? 0 : Math.abs(n[1]) > 0.5 ? 1 : 2, pos = n[ax] > 0, h = s / 2 + 0.001, u = ax === 0 ? 1 : 0, v = ax === 2 ? 1 : 2, turn = pos !== (ax === 1), p = [x, y, z], P = this.pos.array as Float32Array, off = 0.006 + this.layer * 0.0007;
    p[ax] += pos ? off : -off;
    for (let i = 0; i < 4; i++) {
      const a = i === 1 || i === 2 ? h : -h, b = i > 1 ? h : -h, o = (this.at * 4 + i) * 3, q = (this.at * 4 + i) * 4;
      P[o + ax] = p[ax]; P[o + u] = p[u] + (turn ? a : b); P[o + v] = p[v] + (turn ? b : a);
      for (let k = 0; k < 3; k++) { (this.nor.array as Int8Array)[q + k] = k === ax ? (pos ? 127 : -127) : 0; (this.col.array as Uint16Array)[q + k] = c[k] * 65535; }
      (this.col.array as Uint16Array)[q + 3] = 65535;
      for (let k = 0; k < 4; k++) (this.lights.array as Uint8Array)[q + k] = Math.min(255, l[k] * (k < 3 ? 127 : 255));
    }
    this.at = (this.at + 1) % SQUARES; this.used = Math.max(this.used, this.at || SQUARES);
  }
  end() {
    const ranges: [number, number][] = this.at >= this.from ? [[this.from, this.at]] : [[this.from, SQUARES], [0, this.at]];
    for (const [a, b] of ranges) if (b > a) for (const [q, k] of [[this.pos, 12], [this.nor, 16], [this.col, 16], [this.lights, 16]] as const) { q.addUpdateRange(a * k, (b - a) * k); q.needsUpdate = true; }
    this.geo.setDrawRange(0, this.used * 6);
  }
  /** Once the card has them. */
  sent() { for (const q of [this.pos, this.nor, this.col, this.lights]) q.clearUpdateRanges(); }
  dispose() { this.geo.dispose(); (this.mesh.material as Material).dispose(); }
}

export class Field {
  readonly cam = new PerspectiveCamera(74, 16 / 9, 0.06, 420);
  /** Everything that moves. */
  readonly things: Boxes;
  /** Your own hands and marker, drawn over the rest. */
  readonly hands: Boxes;
  readonly shades: Boxes;
  private gl: WebGLRenderer;
  private scene = new Scene();
  private near = new Scene();
  private nearCam = new PerspectiveCamera(62, 16 / 9, 0.02, 10);
  private nearSun = new DirectionalLight('#fff0cf', 2.6);
  private nearSky = new HemisphereLight('#e4f6ff', '#8aa05a', 1.9);
  private sun = new DirectionalLight('#fff0cf', 2.6);
  private sky = new HemisphereLight('#e4f6ff', '#8aa05a', 1.9);
  private paint = new Paintwork();
  private time = { value: 0 };
  private ripples = water(this.time);
  private land: Mesh | null = null;
  private extras: Mesh[] = [];
  private world: World | null = null;
  private deco: (x: number, z: number) => Box[] = () => [];
  private ratio = Math.min(devicePixelRatio || 1, 1.75);
  private w = 0; private h = 0; private slow = 0;
  lost = false;

  /** Throws if there is no WebGL to draw with. */
  constructor(canvas: HTMLCanvasElement) {
    this.gl = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.gl.shadowMap.enabled = true; this.gl.shadowMap.type = PCFShadowMap; this.gl.shadowMap.autoUpdate = false;
    this.gl.autoClear = false; this.gl.info.autoReset = false;
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.gl.shadowMap.needsUpdate = true; });
    const s = this.sun;
    s.castShadow = true; s.shadow.mapSize.set(4096, 4096); s.shadow.bias = -0.0002; s.shadow.normalBias = 0.03; s.shadow.radius = 1.5;
    const size = this.gl.capabilities.maxTextureSize;
    if (size < 4096) s.shadow.mapSize.set(size, size);
    s.position.set(SUN[0] * 80, SUN[1] * 80, SUN[2] * 80);
    this.scene.add(s, s.target, this.sky, this.paint.mesh);
    this.things = new Boxes(1500, lit(new MeshLambertMaterial())); this.things.mesh.receiveShadow = true;
    this.hands = new Boxes(120, lit(new MeshLambertMaterial()));
    this.shades = new Boxes(40, new MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.22, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    this.scene.add(this.things.mesh, this.shades.mesh);
    this.nearSun.position.set(...SUN);
    this.near.add(this.nearSun, this.nearSky, this.hands.mesh);
    this.cam.rotation.order = this.nearCam.rotation.order = 'YXZ';
  }
  setWorld(w: World, b: Baked) {
    this.clearWorld();
    this.world = w; this.deco = decoNear(w);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(b.pos, 3)); g.setAttribute('normal', new BufferAttribute(b.nor, 4, true)); g.setAttribute('color', new BufferAttribute(b.col, 4, true)); g.setAttribute('light', new BufferAttribute(b.light, 4, true));
    g.setIndex(new BufferAttribute(b.idx, 1));
    this.land = new Mesh(g, lit(new MeshLambertMaterial({ vertexColors: true, shadowSide: DoubleSide })));
    this.land.castShadow = this.land.receiveShadow = true; this.land.frustumCulled = false;
    this.scene.add(this.land);
    const p = w.palette;
    this.scene.background = new Color(p.sky); this.scene.fog = new Fog(p.fog, 60, 190);
    this.sun.color.set(p.sun); this.sky.color.set(p.hemiSky); this.sky.groundColor.set(p.hemiGround);
    this.nearSun.color.set(p.sun); this.nearSky.color.set(p.hemiSky); this.nearSky.groundColor.set(p.hemiGround);
    const r = Math.max(w.w, w.d) / 2 + 12, c = this.sun.shadow.camera;
    c.left = c.bottom = -r; c.right = c.top = r; c.near = 1; c.far = 170; c.updateProjectionMatrix();
    for (const q of w.bases) {
      const m = new Mesh(new BoxGeometry(q.x1 - q.x0, q.y1 - q.y0 - 0.04, q.z1 - q.z0), new MeshBasicMaterial({ color: TEAM_COLORS[q.side], transparent: true, opacity: 0.2, side: DoubleSide, depthWrite: false }));
      m.position.set((q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2, (q.z0 + q.z1) / 2); this.extras.push(m);
    }
    if (w.water.length) { const m = new Mesh(pool(w), this.ripples); m.receiveShadow = true; this.extras.push(m); }
    const white = new MeshBasicMaterial({ color: '#fff', fog: false });
    for (const q of w.backdrop.clouds) for (const [cw, dx, dy] of [[13, 0, 0], [7, 1, 2.6]]) {
      const m = new Mesh(new BoxGeometry(cw * q.k, 2.6 * q.k, 4), white), a = Math.atan2(q.x, q.z);
      m.rotation.y = a; m.position.set(q.x + dx * q.k * Math.cos(a), q.y + dy * q.k, q.z - dx * q.k * Math.sin(a)); this.extras.push(m);
    }
    for (const m of this.extras) { m.matrixAutoUpdate = false; m.updateMatrix(); this.scene.add(m); }
    this.gl.shadowMap.needsUpdate = true;
    this.paint.clear();
  }
  private clearWorld() {
    for (const m of [this.land, ...this.extras]) if (m) { this.scene.remove(m); m.geometry.dispose(); if (m.material !== this.ripples) (m.material as Material).dispose(); }
    this.land = null; this.extras = [];
  }
  clearPaint() { this.paint.clear(); }
  private tmp = new Float32Array(4);
  /** Leaves paint on whatever is there. */
  splat(seed: number, at: readonly number[], n: readonly number[], c: string) {
    const w = this.world;
    if (!w) return;
    lightAt(w, at[0] + n[0] * 0.1, at[1] + n[1] * 0.1, at[2] + n[2] * 0.1, this.tmp);
    const base = rgb(c), list: number[] = [];
    // Darker round the edge and a touch lighter inside, so it shows even on its own colour.
    const edge = base.map(v => v * 0.8), col = base.map(v => v + (1 - v) * 0.06);
    const s = squares(w, this.deco, seed, at, n, (x, y, z, rim) => { list.push(x, y, z, +rim); });
    this.paint.begin();
    for (let i = 0; i < list.length; i += 4) this.paint.square(list[i], list[i + 1], list[i + 2], s, n, list[i + 3] ? edge : col, this.tmp);
    this.paint.end();
  }
  /** Light where something is, for drawing it. */
  light(x: number, y: number, z: number, out: Float32Array) { if (!this.world) return; lightAt(this.world, x, y, z, out); for (let i = 0; i < 3; i++) out[i] *= 0.5; }
  private shine = 1;
  render(dt: number, showHands: boolean, width: number, height: number) {
    if (this.lost || !this.world || !width || !height) return;
    this.pace(dt);
    if (!still()) this.time.value = (this.time.value + dt) % 6400;
    if (width !== this.w || height !== this.h) { this.w = width; this.h = height; this.gl.setPixelRatio(this.ratio); this.gl.setSize(width, height, false); this.cam.aspect = this.nearCam.aspect = width / height; this.nearCam.fov = width < height ? 74 : 62; this.nearCam.updateProjectionMatrix(); }
    this.cam.updateProjectionMatrix();
    this.gl.info.reset(); this.gl.clear();
    this.things.end(); this.shades.end();
    this.gl.render(this.scene, this.cam);
    this.paint.sent();
    if (!showHands) return;
    const p = this.cam.position;
    this.shine += ((sunny(this.world, p.x, p.y, p.z) ? 1 : 0) - this.shine) * Math.min(1, dt * 9);
    this.nearSun.intensity = 2.6 * this.shine;
    this.nearCam.rotation.copy(this.cam.rotation);
    this.hands.end();
    this.gl.clearDepth();
    this.gl.render(this.near, this.nearCam);
  }
  /** Fewer pixels if this machine can't keep up. */
  private pace(dt: number) {
    if (dt > 1 / 40) this.slow += dt; else this.slow = Math.max(0, this.slow - dt * 0.7);
    if (this.slow > 1.5 && this.ratio > 0.6) { this.slow = 0; this.ratio = Math.max(0.6, this.ratio * 0.8); this.w = 0; }
  }
  stats() { return { calls: this.gl.info.render.calls, triangles: this.gl.info.render.triangles, geometries: this.gl.info.memory.geometries, textures: this.gl.info.memory.textures, ratio: this.ratio }; }
  dispose() {
    this.clearWorld();
    this.things.dispose(); this.hands.dispose(); this.shades.dispose(); this.paint.dispose(); this.ripples.dispose();
    this.sun.dispose(); this.nearSun.dispose();
    this.gl.dispose(); this.gl.forceContextLoss();
  }
}
