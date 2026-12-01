// Draws the field with three.js: one mesh for the map, one for everything that moves, one for paint.
import { AdditiveBlending, BufferAttribute, BufferGeometry, BoxGeometry, BackSide, Box3, Color, CylinderGeometry, DataTexture, DirectionalLight, DoubleSide, DynamicDrawUsage, Fog, HemisphereLight, InstancedBufferAttribute, InstancedMesh, Mesh, MeshBasicMaterial, MeshLambertMaterial, PCFShadowMap, PerspectiveCamera, Plane, Points, PointsMaterial, Scene, Sphere, SphereGeometry, SpotLight, Sprite, SpriteMaterial, Vector3, WebGLRenderer, type Material } from 'three';
import { decoNear, rgb, lightAt, sunny, SUN, type Baked, type Scene as Shot } from './bake.ts';
import { countryOf, type Country } from './land.ts';
import { BEAM, BEAM_FAR, TEAM_COLORS } from './rules.ts';
import { squares } from './splat.ts';
import { still } from '../../kit/canvas/motion.ts';
import { Rig, type Frame } from './rig.ts';
import { cast, isLarge, type Box, type World } from './world.ts';

type Light = readonly [number, number, number, number] | Float32Array;
/** How the field is looked at: with bare eyes, through the sniper's scope at night, or through binoculars. */
export const EYES = 0, SCOPE = 1, THERMAL = 2;
export type Vision = typeof EYES | typeof SCOPE | typeof THERMAL;
/** In place of light, for what is warm. Only the binoculars know what to do with it. */
export const HOT = [9, 9, 9, 1] as const;
/** Shared by every material. `lamps` is how bright lamplight is. */
const seen = { vision: { value: EYES as number }, lamps: { value: 1 }, grain: { value: 0 } };
/** Adds lamplight and daylight, baked or per box, to three's own sun and sky. */
function lit(m: MeshLambertMaterial) {
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 light;\nvarying vec4 vLight;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLight = light;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vLight;\nuniform float vision, lamps, grain;')
      // What has no daylight at all is a lamp itself, which is bright whatever it lights.
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse = reflectedLight.indirectDiffuse * vLight.a + diffuseColor.rgb * vLight.rgb * 2.0 * mix(1.0, lamps, step(0.02, vLight.a));\nreflectedLight.directDiffuse *= 0.55 + 0.45 * min(1.0, vLight.a * 1.15);')
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
if (vision > 0.5) {
  float noise = fract(sin(dot(floor(gl_FragCoord.xy / 2.0) + grain, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  if (vision < 1.5) {
    float l = dot(gl_FragColor.rgb, vec3(0.35, 0.5, 0.15)) + noise * 0.05;
    gl_FragColor.rgb = vec3(0.10, 1.0, 0.28) * l + smoothstep(0.75, 1.1, l) * 0.5;
  } else {
    float far = length(vViewPosition), cold = 0.05 + 0.11 * dot(diffuseColor.rgb, vec3(0.33)) + 0.05 * normal.y;
    cold = mix(cold * (1.0 - 0.6 * smoothstep(8.0, 70.0, far)), 0.5, 1.0 - step(0.02, vLight.a));
    gl_FragColor.rgb = vec3(mix(cold, 0.72 + 0.28 * max(0.0, normal.z), step(4.0, vLight.r)) + noise * 0.05);
  }
}`);
    s.uniforms.vision = seen.vision; s.uniforms.lamps = seen.lamps; s.uniforms.grain = seen.grain;
  };
  return m;
}
/** What was baked, for the graphics card. */
function shape(b: Baked) {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(b.pos, 3)); g.setAttribute('normal', new BufferAttribute(b.nor, 4, true)); g.setAttribute('color', new BufferAttribute(b.col, 4, true)); g.setAttribute('light', new BufferAttribute(b.light, 4, true));
  g.setIndex(new BufferAttribute(b.idx, 1));
  return g;
}
/** A shape in squares 40 m wide, which share its corners. */
function patches(g: BufferGeometry, { pos, idx }: Baked) {
  const lists = new Map<number, number[]>();
  for (let i = 0; i < idx.length; i += 3) {
    const v = idx[i] * 3, k = Math.floor(pos[v] / 40) * 1000 + Math.floor(pos[v + 2] / 40);
    let l = lists.get(k);
    if (!l) lists.set(k, l = []);
    l.push(idx[i], idx[i + 1], idx[i + 2]);
  }
  return [...lists.values()].map(l => {
    const p = new BufferGeometry(), box = new Box3(), at = new Vector3();
    for (const [n, a] of Object.entries(g.attributes)) p.setAttribute(n, a);
    p.setIndex(new BufferAttribute(new Uint32Array(l), 1));
    for (const i of l) box.expandByPoint(at.fromArray(pos, i * 3));
    p.boundingBox = box; p.boundingSphere = box.getBoundingSphere(new Sphere());
    return p;
  });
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

/** Someone's light, from their eye. `mine` is the one at the camera, which needs no shadows: whatever it can't reach can't be seen. */
export type Beam = { x: number; y: number; z: number; yaw: number; pitch: number; mine: boolean };
/** Other people's lights that light things up. Any more are only seen shining. */
const CAST = 4, SHAFTS = 7, SHAFT = 6;
/** The lights that are on, and what can be seen of them. */
class Beams {
  private own = new SpotLight('#fff3d8', 0, BEAM_FAR, BEAM, 0.7, 0.5);
  private spots = Array.from({ length: CAST }, () => new SpotLight('#fff3d8', 0, BEAM_FAR, BEAM, 0.7, 0.5));
  private cone = new CylinderGeometry(0.05, SHAFT * Math.tan(0.31), SHAFT, 14, 1, true);
  private haze = new MeshBasicMaterial({ color: '#b9b095', vertexColors: true, transparent: true, opacity: 0.13, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false });
  private glow: DataTexture;
  private shafts: { cone: Mesh; flare: Sprite }[] = [];
  private gl: WebGLRenderer;
  constructor(gl: WebGLRenderer, scene: Scene) {
    this.gl = gl;
    const N = 32, px = new Uint8Array(N * N * 4);
    for (let i = 0; i < N * N; i++) { const d = Math.hypot(i % N - N / 2 + 0.5, Math.floor(i / N) - N / 2 + 0.5) / (N / 2), v = Math.max(0, 1 - d) ** 2 + (d < 0.16 ? 0.6 : 0); px.fill(Math.min(255, v * 255), i * 4, i * 4 + 4); }
    this.glow = new DataTexture(px, N, N); this.glow.needsUpdate = true;
    // Its tip at the middle, opening along -z, and fading as it goes.
    this.cone.translate(0, -SHAFT / 2, 0); this.cone.rotateX(Math.PI / 2);
    const p = this.cone.getAttribute('position'), c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) c.fill(Math.abs(p.getZ(i)) < 0.1 ? 1 : 0, i * 3, i * 3 + 3);
    this.cone.setAttribute('color', new BufferAttribute(c, 3));
    for (const s of this.spots) { s.castShadow = true; s.shadow.mapSize.set(1024, 1024); s.shadow.bias = -0.0008; s.shadow.normalBias = 0.02; s.shadow.camera.near = 0.1; s.shadow.autoUpdate = false; }
    for (const s of [this.own, ...this.spots]) scene.add(s, s.target);
    for (let i = 0; i < SHAFTS; i++) {
      const cone = new Mesh(this.cone, this.haze), flare = new Sprite(new SpriteMaterial({ map: this.glow, color: '#fff6df', blending: AdditiveBlending, transparent: true, depthWrite: false, fog: false }));
      cone.frustumCulled = false; cone.rotation.order = 'YXZ';
      this.shafts.push({ cone, flare }); scene.add(cone, flare);
    }
  }
  private aim(s: SpotLight, b: Beam) { const c = Math.cos(b.pitch); s.position.set(b.x, b.y, b.z); s.target.position.set(b.x - Math.sin(b.yaw) * c, b.y + Math.sin(b.pitch), b.z - Math.cos(b.yaw) * c); }
  show(w: World, all: readonly Beam[], cam: { x: number; y: number; z: number }, vision: Vision) {
    const mine = all.find(b => b.mine), rest = all.filter(b => !b.mine).map(b => ({ b, d: Math.hypot(b.x - cam.x, b.y - cam.y, b.z - cam.z) })).sort((p, q) => p.d - q.d);
    this.own.intensity = mine ? 7 : 0;
    if (mine) this.aim(this.own, mine);
    this.spots.forEach((s, i) => {
      const b = rest[i]?.b;
      s.intensity = b ? 7 : 0;
      if (!b) return;
      this.aim(s, b); s.shadow.needsUpdate = true; this.gl.shadowMap.needsUpdate = true;
    });
    this.haze.color.set(vision === SCOPE ? '#3cff6a' : '#b9b095');
    this.shafts.forEach(({ cone, flare }, i) => {
      const r = rest[i];
      cone.visible = flare.visible = !!r && vision !== THERMAL;
      if (!r || vision === THERMAL) return;
      const { b, d } = r, c = Math.cos(b.pitch), dx = -Math.sin(b.yaw) * c, dy = Math.sin(b.pitch), dz = -Math.cos(b.yaw) * c, h = cast(w, b.x, b.y, b.z, dx, dy, dz, SHAFT + 1), out = Math.min(0.9, Math.max(0, (h ? h.dist : 9) - 0.05)), x = b.x + dx * out, y = b.y - 0.3 + dy * out, z = b.z + dz * out;
      cone.position.set(x, y, z); cone.rotation.set(b.pitch, b.yaw, 0);
      const l = Math.max(0.02, Math.min(1, ((h ? h.dist : SHAFT + 1) - out) / SHAFT));
      cone.scale.set(l, l, l);
      // Blinding when it points at you, and only a lit lens from the side.
      const to = d ? (dx * (cam.x - x) + dy * (cam.y - y) + dz * (cam.z - z)) / Math.max(0.1, Math.hypot(cam.x - x, cam.y - y, cam.z - z)) : 0, size = to > -0.2 ? 0.3 + 2.4 * Math.max(0, to) ** 6 * Math.min(1, 0.4 + d / 14) : 0;
      flare.visible = size > 0;
      const near = Math.min(0.3, d / 4) / Math.max(0.1, d);
      flare.position.set(x + (cam.x - x) * near, y + (cam.y - y) * near, z + (cam.z - z) * near); flare.scale.set(size, size, 1);
      flare.material.color.set(vision === SCOPE ? '#a8ffbe' : '#fff6df');
    });
  }
  dispose(scene: Scene) {
    for (const s of [this.own, ...this.spots]) { scene.remove(s, s.target); s.dispose(); }
    for (const { cone, flare } of this.shafts) { scene.remove(cone, flare); flare.material.dispose(); }
    this.cone.dispose(); this.haze.dispose(); this.glow.dispose();
  }
}

const NIGHT = { sky: '#05070e', moon: '#9db4e8', high: '#8ea6dc', low: '#3a4560' };
/** Where the moon is, as the sun's light comes from there at night. */
const MOON = [SUN[0] * 260, 120, SUN[2] * 260] as const;
/** By how much the field is lit: the sky all round, and the sun or moon. */
const LIT = { day: [1.9, 2.6], night: [0.036, 0.07], scope: [1.1, 0.7], watching: [0.3, 0.35] } as const;

export class Field {
  readonly cam = new PerspectiveCamera(74, 16 / 9, 0.06, 1600);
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
  private land: Mesh[] = [];
  private extras: (Mesh | Points)[] = [];
  private beams: Beams | null = null;
  /** Nothing of these is warm. */
  private heavens: (Mesh | Points)[] = [];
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
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.sunlight(); });
    const s = this.sun;
    s.castShadow = true; s.shadow.autoUpdate = false; s.shadow.mapSize.set(4096, 4096); s.shadow.bias = -0.0002; s.shadow.normalBias = 0.03; s.shadow.radius = 1.5;
    const size = this.gl.capabilities.maxTextureSize;
    if (size < 4096) s.shadow.mapSize.set(size, size);
    s.position.set(SUN[0] * 80, SUN[1] * 80, SUN[2] * 80);
    this.scene.add(s, s.target, this.sky, this.paint.mesh);
    // Each fighter is up to 117 with a light, so 25 of them (with someone lying splatted) 2925, then 220 balls, 260 drops, 54 for 6 flags, 24 for two to carry, 66 for the helicopter, 16 for each grenade and 36 for each sentry, with room for two dozen of the one and a dozen and a half of the other.
    this.things = new Boxes(5000, lit(new MeshLambertMaterial())); this.things.mesh.receiveShadow = true;
    // Up to 56, midway through a reload.
    this.hands = new Boxes(120, lit(new MeshLambertMaterial()));
    this.shades = new Boxes(40, new MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.22, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    this.scene.add(this.things.mesh, this.shades.mesh);
    this.nearSun.position.set(...SUN);
    this.near.add(this.nearSun, this.nearSky, this.hands.mesh);
    this.cam.rotation.order = this.nearCam.rotation.order = 'YXZ';
  }
  /** `watching` lets someone who isn't playing see a little more of a night. */
  setWorld(w: World, b: Shot, night = false, watching = false) {
    this.clearWorld();
    this.world = w; this.deco = decoNear(w);
    const g = shape(b), stuff = lit(new MeshLambertMaterial({ vertexColors: true, shadowSide: DoubleSide }));
    // A large map is in patches, so that what is behind you needn't be drawn.
    this.land = (isLarge(w) ? patches(g, b) : [g]).map(p => new Mesh(p, stuff));
    for (const m of this.land) { m.castShadow = m.receiveShadow = true; m.frustumCulled = isLarge(w); this.scene.add(m); }
    const p = w.palette;
    this.scene.background = new Color(p.sky); this.scene.fog = night ? new Fog(NIGHT.sky, 25, 130) : w.backdrop.land ? new Fog(p.fog, 110, 1050) : new Fog(p.fog, 60, 190);
    if (night) this.scene.background.set(NIGHT.sky);
    this.sun.color.set(p.sun); this.sky.color.set(p.hemiSky); this.sky.groundColor.set(p.hemiGround);
    this.nearSun.color.set(p.sun); this.nearSky.color.set(p.hemiSky); this.nearSky.groundColor.set(p.hemiGround);
    this.night = night; this.watching = watching;
    if (night) { for (const s of [this.sun, this.nearSun]) s.color.set(NIGHT.moon); for (const s of [this.sky, this.nearSky]) { s.color.set(NIGHT.high); s.groundColor.set(NIGHT.low); } this.beams = new Beams(this.gl, this.scene); }
    seen.lamps.value = night ? 0.2 : 1;
    this.look(EYES);
    const r = isLarge(w) ? Math.hypot(w.w, w.d) / 2 + 4 : Math.max(w.w, w.d) / 2 + 12, c = this.sun.shadow.camera;
    this.sun.position.set(SUN[0] * (r + 35), SUN[1] * (r + 35), SUN[2] * (r + 35));
    c.left = c.bottom = -r; c.right = c.top = r; c.near = 1; c.far = 2 * r + 80; c.updateProjectionMatrix();
    for (const q of w.bases) {
      const m = new Mesh(new BoxGeometry(q.x1 - q.x0, q.y1 - q.y0 - 0.04, q.z1 - q.z0), new MeshBasicMaterial({ color: TEAM_COLORS[q.side], transparent: true, opacity: night ? 0.05 : 0.2, side: DoubleSide, depthWrite: false }));
      m.position.set((q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2, (q.z0 + q.z1) / 2); this.extras.push(m);
    }
    if (w.water.length) { const m = new Mesh(pool(w), this.ripples); m.receiveShadow = true; this.extras.push(m); }
    const white = new MeshBasicMaterial({ color: night ? '#0d1220' : '#fff', fog: false });
    if (!w.backdrop.land || night) for (const q of w.backdrop.clouds) for (const [cw, dx, dy] of [[13, 0, 0], [7, 1, 2.6]]) {
      const m = new Mesh(new BoxGeometry(cw * q.k, 2.6 * q.k, 4), white), a = Math.atan2(q.x, q.z);
      m.rotation.y = a; m.position.set(q.x + dx * q.k * Math.cos(a), q.y + dy * q.k, q.z - dx * q.k * Math.sin(a)); this.extras.push(m); this.heavens.push(m);
    }
    this.country = countryOf(w);
    this.vista(b.vista);
    if (w.backdrop.land && !night) this.heaven(p.sky, p.fog);
    if (night) this.heavens.push(...this.stars());
    for (const m of this.extras) { m.matrixAutoUpdate = false; m.updateMatrix(); this.scene.add(m); }
    this.sunlight();
    this.paint.clear();
  }
  /** What lies beyond the fence. It takes the map's shadows and casts none. */
  private vista(v: Shot['vista']) {
    for (const b of v.parts) {
      const m = new Mesh(shape(b), lit(new MeshLambertMaterial({ vertexColors: true })));
      m.receiveShadow = true; this.far.push(m);
    }
    if (v.water) {
      const n = v.water.pos.length / 3, g = new BufferGeometry(), nor = new Int8Array(n * 4), light = new Uint8Array(n * 4);
      for (let i = 0; i < n; i++) nor[i * 4 + 1] = 127, light[i * 4 + 3] = 255;
      g.setAttribute('position', new BufferAttribute(v.water.pos, 3)); g.setAttribute('normal', new BufferAttribute(nor, 4, true)); g.setAttribute('light', new BufferAttribute(light, 4, true)); g.setIndex(new BufferAttribute(v.water.idx, 1));
      this.far.push(new Mesh(g, this.ripples));
    }
    this.extras.push(...this.far);
  }
  /** A sky that pales to the haze at the horizon, with clouds in blocks far off. */
  private heaven(high: string, haze: string) {
    const g = new SphereGeometry(1500, 24, 24), p = g.getAttribute('position'), c = new Float32Array(p.count * 3), a = new Color(haze), b = new Color(high), q = new Color();
    for (let i = 0; i < p.count; i++) { q.copy(a).lerp(b, Math.min(1, Math.max(0, p.getY(i) / 1500 - 0.03) * 1.9) ** 0.7); q.toArray(c, i * 3); }
    g.setAttribute('color', new BufferAttribute(c, 3));
    const dome = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false, depthWrite: false }));
    dome.renderOrder = -1; dome.frustumCulled = false; this.dome = dome; this.far.push(dome);
    const rnd = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); }, pos: number[] = [], col: number[] = [], idx: number[] = [];
    const face = (pts: number[][], s: number, t: number) => { const n = pos.length / 3; for (const v of pts) { pos.push(...v); q.copy(a).lerp(new Color('#ffffff'), s).multiplyScalar(t).toArray(col, col.length); } idx.push(n, n + 1, n + 2, n, n + 2, n + 3); };
    for (let i = 0; i < 34; i++) {
      const turn = i * 2.39996, r = 420 + rnd(i) * 700, x = Math.cos(turn) * r, z = Math.sin(turn) * r, y = 150 + rnd(i + 50) * 150, k = 1 + rnd(i + 99) * 1.4, s = 0.9 - (r - 420) / 700 * 0.55;
      for (const [w, h, d, dx, dy, dz] of [[52, 9, 30, 0, 0, 0], [30, 9, 22, 8, 9, 2], [26, 7, 20, -22, 3, 8], [14, 6, 12, 4, 18, 0], [24, 6, 18, 28, 2, -6]]) {
        const x0 = x + (dx - w / 2) * k, x1 = x0 + w * k, y0 = y + dy * k, y1 = y0 + h * k, z0 = z + (dz - d / 2) * k, z1 = z0 + d * k;
        face([[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], s, 1); face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], s, 0.88);
        face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], s, 0.98); face([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], s, 0.92);
        face([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], s, 0.94); face([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], s, 1);
      }
    }
    const cg = new BufferGeometry();
    cg.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); cg.setAttribute('color', new BufferAttribute(new Float32Array(col), 3)); cg.setIndex(idx);
    const clouds = new Mesh(cg, new MeshBasicMaterial({ vertexColors: true, fog: false }));
    this.far.push(clouds); this.extras.push(dome, clouds);
  }
  private far: Mesh[] = [];
  /** Goes with the camera, so the sky is never any nearer. */
  private dome: Mesh | null = null;
  private country: Country | null = null;
  /** The sun's shadows are drawn once. */
  private sunlight() { this.sun.shadow.needsUpdate = true; this.gl.shadowMap.needsUpdate = true; }
  private night = false; private watching = false; private vision: Vision = EYES;
  /** A moon and stars, at the same places every night. */
  private stars() {
    const at: number[] = [];
    for (let i = 0; i < 260; i++) { const a = i * 2.39996, y = 0.06 + (Math.sin(i * 12.9898) * 43758.5453 % 1 + 1) % 1 * 0.92, r = Math.sqrt(1 - y * y); at.push(Math.cos(a) * r * 300, y * 300, Math.sin(a) * r * 300); }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
    const stars = new Points(g, new PointsMaterial({ color: '#8f9bb8', size: 2, sizeAttenuation: false, fog: false }));
    const moon = new Mesh(new BoxGeometry(16, 16, 1), new MeshBasicMaterial({ color: '#cfd8ea', fog: false }));
    moon.position.set(...MOON); moon.lookAt(0, 0, 0);
    this.extras.push(stars, moon);
    return [stars, moon];
  }
  /** Changes what it is looked at with. By day it is always bare eyes. */
  look(v: Vision) {
    this.vision = v = this.night ? v : EYES;
    seen.vision.value = v;
    const [sky, sun] = LIT[!this.night ? 'day' : v === SCOPE ? 'scope' : this.watching ? 'watching' : 'night'];
    this.sky.intensity = sky; this.sun.intensity = sun;
    if (this.night) (this.scene.background as Color).set(v === SCOPE ? '#03240c' : v === THERMAL ? '#07090b' : NIGHT.sky), (this.scene.fog as Fog).color.set(v === SCOPE ? '#1c2c22' : NIGHT.sky);
    for (const m of this.heavens) m.visible = v === EYES || v === SCOPE && m instanceof Points;
  }
  /** Every light that is on. */
  shine(all: readonly Beam[]) { if (this.world) this.beams?.show(this.world, all, this.cam.position, this.vision); this.torch = all.some(b => b.mine); }
  private torch = false;
  private clearWorld() {
    this.beams?.dispose(this.scene); this.beams = null; this.heavens = [];
    for (const m of [...this.land, ...this.extras]) { this.scene.remove(m); m.geometry.dispose(); if (m.material !== this.ripples) (m.material as Material).dispose(); }
    this.land = []; this.extras = []; this.far = []; this.dome = null; this.country = null;
  }
  clearPaint() { this.paint.clear(); }
  private tmp = new Float32Array(4);
  /** Leaves paint on whatever is there. */
  splat(seed: number, at: readonly number[], n: readonly number[], c: string) {
    const w = this.world;
    if (!w) return;
    // Not out where the land isn't the flat that balls land on.
    if (this.country && this.country.out(at[0], at[2]) > 0.2 && this.country.block(at[0], at[2], 1)) return;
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
  private sunshine = 1;
  render(dt: number, showHands: boolean, width: number, height: number) {
    if (this.lost || !this.world || !width || !height) return;
    this.pace(dt);
    if (!still()) this.time.value = (this.time.value + dt) % 6400;
    if (width !== this.w || height !== this.h) { this.w = width; this.h = height; this.gl.setPixelRatio(this.ratio); this.gl.setSize(width, height, false); this.cam.aspect = this.nearCam.aspect = width / height; this.nearCam.fov = width < height ? 74 : 62; this.nearCam.updateProjectionMatrix(); }
    this.cam.updateProjectionMatrix();
    seen.grain.value = still() ? 0 : Math.floor(performance.now() / 50) % 97;
    this.gl.info.reset(); this.gl.clear();
    this.things.end(); this.shades.end();
    if (this.dome) { this.dome.position.copy(this.cam.position); this.dome.updateMatrix(); }
    this.gl.render(this.scene, this.cam);
    this.paint.sent();
    if (!showHands) return;
    const p = this.cam.position;
    this.sunshine += ((sunny(this.world, p.x, p.y, p.z) ? 1 : 0) - this.sunshine) * Math.min(1, dt * 9);
    const [sky, sun] = LIT[this.night ? 'night' : 'day'];
    this.nearSun.intensity = sun * this.sunshine; this.nearSky.intensity = sky + (this.torch ? 0.25 : 0);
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
  /** For the level editor's 3D view, which adds marks and pushes the fog back. The game never uses it. */
  get stage() { return this.scene; }
  /** For the level editor's 3D view: draws nothing higher than `y`, so what is under a roof or the ground shows from above. Null draws it all again. The game never uses it. */
  cutAbove(y: number | null) { for (const m of this.far) m.visible = y === null; this.gl.clippingPlanes = y === null ? [] : [new Plane(new Vector3(0, -1, 0), y)]; this.sunlight(); }
  stats() { return { calls: this.gl.info.render.calls, triangles: this.gl.info.render.triangles, geometries: this.gl.info.memory.geometries, textures: this.gl.info.memory.textures, ratio: this.ratio }; }
  dispose() {
    this.clearWorld();
    this.things.dispose(); this.hands.dispose(); this.shades.dispose(); this.paint.dispose(); this.ripples.dispose();
    this.sun.dispose(); this.nearSun.dispose();
    this.gl.dispose(); this.gl.forceContextLoss();
  }
}
