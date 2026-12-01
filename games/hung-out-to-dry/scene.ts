// The island and everything over it, drawn with three.js. Only flight.ts may import this, or everyone would download three.js.
import { BackSide, Box3, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DataTexture, DataUtils, DirectionalLight, DoubleSide, DynamicDrawUsage, Fog, Group, HalfFloatType, HemisphereLight, InstancedBufferAttribute, InstancedMesh, LinearFilter, Mesh, Object3D, OrthographicCamera, PCFShadowMap, PerspectiveCamera, PlaneGeometry, RedFormat, RepeatWrapping, Scene, ShaderMaterial, Sphere, SphereGeometry, TorusGeometry, Vector3, WebGLRenderTarget, WebGLRenderer, type Material } from 'three';
import * as C from './look.ts';
import * as L from './land.ts';
import { Painting, TONE, FAR, NEAR, grain, painted } from './paint.ts';
import { Parts, V, cloth, disc, pin, plane } from './craft.ts';
import { TEAM_COLORS } from './rules.ts';
import { Pace } from './pace.ts';
import { still } from '../../kit/canvas/motion.ts';

/** The land is drawn in squares of so many cells, coarser further off. */
const PER = 50, SQUARES = L.CELLS / PER, FINE = 430;
const CLOTHS = 620;
export type Built = { land: { geo: BufferGeometry; fine: BufferAttribute; rough: BufferAttribute; mid: Vector3 }[]; trees: Float32Array[]; heights: DataTexture; shade: DataTexture };
let built: Built | null = null;

const NOISE = `float h2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 6; i++) { s += a * vn(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= .5; } return s; }`;

/** Where the land keeps the sun off itself, softly, by walking from each place toward it. */
function* shadow(): Generator<number, DataTexture> {
  const M = L.CELLS, d = new Uint8Array(M * M), l = Math.hypot(...C.SUN), [sx, sy, sz] = C.SUN.map(n => n / l), rise = sy / Math.hypot(sx, sz), fx = sx / Math.hypot(sx, sz), fz = sz / Math.hypot(sx, sz);
  for (let j = 0; j < M; j++) {
    for (let i = 0; i < M; i++) {
      const x = ((i + 0.5) / M - 0.5) * L.SIZE, z = ((j + 0.5) / M - 0.5) * L.SIZE, y = Math.max(0, L.ground(x, z)) + 0.6;
      let light = 1;
      for (let t = 5; t < 620 && light > 0; t *= 1.11) { const up = y + t * rise; if (up > 345) break; light = Math.min(light, 0.5 + (up - L.ground(x + fx * t, z + fz * t)) / (t * 0.09 + 2.5)); }
      d[j * M + i] = Math.max(0, Math.min(1, light)) * 255;
    }
    if (j % 16 === 0) yield 0.75 + 0.15 * j / M;
  }
  const tex = new DataTexture(d, M, M, RedFormat);
  tex.minFilter = tex.magFilter = LinearFilter; tex.needsUpdate = true;
  return tex;
}
/** Works out the ground, its light and where the trees are, a little at a time. Says how far it has got. Kept for rematches. */
export function* build(): Generator<number, Built> {
  if (built) return built;
  const land: Built['land'] = [], n = PER + 1;
  for (let sj = 0; sj < SQUARES; sj++) for (let si = 0; si < SQUARES; si++) {
    const pos: number[] = [], nor = new Int8Array(n * n * 4);
    let top = -99, low = 999;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const a = si * PER + i, b = sj * PER + j, y = L.corner(a, b), e = (p: number) => Math.max(0, Math.min(L.CELLS, p));
      top = Math.max(top, y); low = Math.min(low, y);
      const nx = L.corner(e(a - 1), b) - L.corner(e(a + 1), b), nz = L.corner(a, e(b - 1)) - L.corner(a, e(b + 1)), l = Math.hypot(nx, 2 * L.STEP, nz);
      pos.push(a * L.STEP - L.HALF, y, b * L.STEP - L.HALF); nor.set([nx / l * 127, 2 * L.STEP / l * 127, nz / l * 127, 0], (j * n + i) * 4);
    }
    yield (sj * SQUARES + si) / SQUARES / SQUARES * 0.7;
    if (top < -1.5) continue;
    // A skirt round the edge hides where a fine square meets a coarse one.
    const rim: number[] = [];
    for (let i = 0; i < PER; i++) rim.push(i);
    for (let j = 0; j < PER; j++) rim.push(j * n + PER);
    for (let i = PER; i > 0; i--) rim.push(PER * n + i);
    for (let j = PER; j > 0; j--) rim.push(j * n);
    const N = n * n, all = new Float32Array((N + rim.length) * 3), facing = new Int8Array((N + rim.length) * 4);
    all.set(pos); facing.set(nor);
    rim.forEach((r, i) => { all.set([pos[r * 3], pos[r * 3 + 1] - 9, pos[r * 3 + 2]], (N + i) * 3); facing.set(nor.subarray(r * 4, r * 4 + 4), (N + i) * 4); });
    const faces = (s: number) => {
      const f: number[] = [], y = (k: number) => pos[k * 3 + 1];
      for (let j = 0; j < PER; j += s) for (let i = 0; i < PER; i += s) {
        // Folded along whichever way is flatter, so slopes across the squares have no teeth.
        const a = j * n + i, b = a + s, c = a + s * n, d = c + s;
        if (Math.abs(y(a) - y(d)) < Math.abs(y(b) - y(c))) f.push(a, c, d, a, d, b); else f.push(a, c, b, b, c, d);
      }
      for (let i = 0; i < rim.length; i += s) { const j = (i + s) % rim.length; f.push(rim[i], rim[j], N + i, rim[j], N + j, N + i); }
      return new BufferAttribute(new Uint16Array(f), 1);
    };
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(all, 3)); geo.setAttribute('normal', new BufferAttribute(facing, 4, true));
    geo.boundingBox = new Box3(V(pos[0], low - 9, pos[2]), V(pos[(N - 1) * 3], top, pos[(N - 1) * 3 + 2])); geo.boundingSphere = geo.boundingBox.getBoundingSphere(new Sphere());
    land.push({ geo, fine: faces(1), rough: faces(2), mid: geo.boundingSphere.center });
  }
  const shade = yield* shadow();
  const r = L.rng(31), trees: number[][] = Array.from({ length: 64 }, () => []), homes = L.houses();
  let count = 0;
  for (let i = 0; i < 70000 && count < 11000; i++) {
    const x = (r() - 0.5) * 1100, z = 450 - r() * 950, y = L.ground(x, z), a = r(), b = r(), c = r();
    if (i % 8000 === 0) yield 0.9 + 0.07 * i / 70000;
    if (y < 4 || y > 95 || Math.abs(L.ground(x + 2, z) - y) + Math.abs(L.ground(x, z + 2) - y) > 4.5 || L.lumps(x * 0.02, (z - 560) * 0.02) < 0.44 || homes.some(h => Math.abs(h.x - x) < 5 && Math.abs(h.z - z) < 5)) continue;
    trees[Math.floor((z + L.HALF) / L.SIZE * 8) * 8 + Math.floor((x + L.HALF) / L.SIZE * 8)].push(x, y, z, 0.6 + a * 0.8, b * 6, 0.75 + c * 0.4, count++ % 3);
  }
  const M = 400, d = new Uint16Array(M * M);
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) d[j * M + i] = DataUtils.toHalfFloat(L.ground(((i + 0.5) / M - 0.5) * L.SIZE, ((j + 0.5) / M - 0.5) * L.SIZE));
  const heights = new DataTexture(d, M, M, RedFormat, HalfFloatType);
  heights.minFilter = heights.magFilter = LinearFilter; heights.needsUpdate = true;
  yield 0.97;
  return (built = { land, trees: trees.map(t => new Float32Array(t)), heights, shade });
}
/** Sand by the water, then grass, rock where it is steep, and snow on high ledges. */
const GROUND = `float wide = texture2D(noise, vAt.xz * .0063).r - .48, q = wide * .75 + (texture2D(noise, vAt.zx * .021).r - .48) * .4, ny = normalize(vUp).y;
vec3 k = mix(land[1], land[2], smoothstep(-.2, .2, q)); vec3 rock = land[3] * (.78 + .46 * texture2D(noise, vec2((vAt.x + vAt.z * 1.3) * .011, vAt.y * .0035)).r); k = mix(k, rock, smoothstep(.8, .62, ny + q * .15)); k = mix(k, land[4], smoothstep(105., 135., vAt.y + q * 60.) * smoothstep(.42, .62, ny));
k = mix(land[0], k, smoothstep(1.2, 2., vAt.y - q * 3.)); diffuseColor.rgb = k * (1. + q * .35 + (texture2D(noise, vAt.xz * .075).r - .48) * .3);`;
/** A pine: cones without bottoms, drawn as one. */
function pine(sides: number, layers: number[][]) {
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  for (const [w, h, y] of layers) for (let i = 0; i < sides; i++) {
    const a = i / sides * Math.PI * 2, b = (i + 1) / sides * Math.PI * 2, n = pos.length / 3, l = Math.hypot(h, w), f = (t: number) => [Math.cos(t) * h / l, w / l, Math.sin(t) * h / l];
    pos.push(Math.cos(a) * w, y - h / 2, Math.sin(a) * w, 0, y + h / 2, 0, Math.cos(b) * w, y - h / 2, Math.sin(b) * w); nor.push(...f(a), ...f((a + b) / 2), ...f(b)); idx.push(n, n + 1, n + 2);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setIndex(idx);
  return g;
}
function village() {
  const p = new Parts(), f = p.frame;
  for (const h of L.houses()) {
    f.makeRotationY(h.yaw).setPosition(h.x, h.y, h.z);
    p.box(6, 6, 8, C.HOUSES[h.kind % 4], { y: 3 });
    p.add(new CylinderGeometry(4.8, 4.8, 8.6, 3), C.ROOF, { y: 6.6, rx: Math.PI / 2, ry: Math.PI, sz: 0.55 });
    for (const q of [-1.6, 1.6]) p.box(0.9, 1.3, 0.2, '#34404a', { x: q, y: 3.4, z: 4.02 });
  }
  f.identity();
  const B = L.BRIDGE, red = C.BRIDGE, at = (t: number) => t * t / (B.tower * B.tower) * 28 + 43;
  for (const b of L.beams) p.box(b.w, b.h, b.d, red, { x: b.x, y: b.y, z: b.z });
  for (const q of [-2.6, 2.6]) {
    const A: Vector3[] = [];
    for (let t = -B.tower; t <= B.tower; t += 8) A.push(V(B.x + t, at(t), B.z + q));
    p.tube(A, 0.35, red, 26, 5);
    for (const d of [-1, 1]) p.pole(V(B.x + d * B.tower, B.top, B.z + q), V(B.x + d * 112, B.deck + 1, B.z + q), 0.3, red);
  }
  for (let t = -48; t <= 48; t += 6) p.box(0.25, at(t) - 40, 0.25, red, { x: B.x + t, y: (at(t) + 40) / 2, z: B.z + 2.6 });
  // Poles for the washing. One hung between the bridge's towers has none of its own.
  for (const s of L.strung()) {
    const a = V(...s.a), b = V(...s.b), pts: Vector3[] = [];
    if (s.a[1] - s.foot[0] > 14.5 || s.foot[0] < s.a[1] - 20) for (const [e, y] of [[a, s.foot[0]], [b, s.foot[1]]] as const) {
      p.pole(V(e.x, y - 1, e.z), V(e.x, e.y + 1.2, e.z), 0.42, '#8a5a3c', 6); p.ball(0.6, '#e2533f', { x: e.x, y: e.y + 1.4, z: e.z }, 2);
      if (y <= 0) { p.ball(1, C.HOUSES[1], { x: e.x, y: 0.4, z: e.z, sx: 2.4, sy: 1, sz: 6 }, 2); p.box(2.4, 1.6, 2.6, C.HOUSES[0], { x: e.x, y: 1.7, z: e.z + 2 }); }
    }
    for (let k = -1; k <= 1.01; k += 0.2) pts.push(V((a.x + b.x) / 2 + (b.x - a.x) / 2 * k, a.y - 1.4 * (1 - k * k), (a.z + b.z) / 2 + (b.z - a.z) / 2 * k));
    p.tube(pts, 0.12, C.ROPE, 12, 4);
  }
  return p.build();
}
function boats() {
  const p = new Parts(), r = L.rng(5);
  for (let i = 0; i < 12; i++) {
    const z = 460 - i * 52, x = L.fjord(z) + (i % 3 - 1) * 24 + 5;
    p.frame.makeRotationY(r() * 1.5).setPosition(x, 0, z);
    p.ball(1, C.HOUSES[i % 4], { y: 0.6, sx: 1.5, sz: 5 }); p.box(1.6, 1.8, 2.2, '#eee8dc', { y: 2, z: 1 }); p.cyl(0.12, 0.12, 6, '#4a3a30', { y: 4, z: -1 }, 5);
  }
  return p.build();
}

export type Cloth = { kind: number; x: number; y: number; z: number; yaw: number; size: number; seed: number; blow: number; roll?: number };
type Craft = { root: Group; body: Mesh; prop: Mesh; color: number };

export class World {
  readonly cam = new PerspectiveCamera(58, 16 / 9, NEAR, FAR);
  readonly canvas: HTMLCanvasElement;
  private gl: WebGLRenderer; private scene = new Scene(); private art: Painting; private noise = grain();
  private time = { value: 0 };
  private sun = new DirectionalLight(C.LIGHT.sun, C.LIGHT.strength);
  private sky!: Mesh; private skyTex: WebGLRenderTarget; private skyPaint!: ShaderMaterial;
  private land: { mesh: Mesh; of: Built['land'][number] }[] = [];
  private woods: { near: InstancedMesh; far: InstancedMesh; x: number; z: number }[] = [];
  private cloths: InstancedMesh[] = []; private clothN = [0, 0, 0, 0]; private seeds: InstancedBufferAttribute[] = [];
  private ropes: { geo: BufferGeometry; pos: Float32Array; nor: Float32Array; mesh: Mesh; n: number };
  private crafts = new Map<number, Craft>(); private bodies = new Map<number, BufferGeometry>();
  private discGeo = disc(); private propMat: ShaderMaterial; private craftMat = painted({ craft: true, vertexColors: true, side: DoubleSide });
  private shield: Mesh; private shields: Mesh[] = [];
  private pins: InstancedMesh; private pinN = 0; private scraps: InstancedMesh; private scrapN = 0;
  private hoops: { group: Group; rim: Mesh; mat: Material }[] = [];
  private trash: { dispose(): void }[] = [];
  private pace: Pace; private w = 0; private h = 0;
  lost = false;

  /** Throws if there is no WebGL to draw with. */
  constructor(canvas: HTMLCanvasElement, lost: (on: boolean) => void) {
    this.canvas = canvas;
    const test = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true }), strong = !!test;
    test?.getExtension('WEBGL_lose_context')?.loseContext();
    this.gl = new WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    this.gl.autoClear = false; this.gl.info.autoReset = false;
    this.gl.shadowMap.enabled = true; this.gl.shadowMap.type = PCFShadowMap; this.gl.shadowMap.autoUpdate = false;
    this.pace = new Pace(strong ? Math.min(devicePixelRatio || 1, 1.5) : 0.6, strong);
    this.art = new Painting(this.gl, this.noise, strong ? 4 : 0);
    this.art.brushed = strong;
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; lost(true); });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.w = 0; this.paintSky(); this.sunlight(); lost(false); });
    const s = this.sun, dir = V(...C.SUN).normalize(), big = strong ? 4096 : 1024;
    s.position.copy(dir).multiplyScalar(900); s.castShadow = true; s.shadow.autoUpdate = false; s.shadow.mapSize.set(Math.min(big, this.gl.capabilities.maxTextureSize), Math.min(big, this.gl.capabilities.maxTextureSize));
    Object.assign(s.shadow.camera, { left: -640, right: 640, top: 480, bottom: -480, near: 50, far: 2000 }); s.shadow.bias = -0.0004; s.shadow.normalBias = 1; s.shadow.radius = 1.4;
    this.scene.add(s, s.target, new HemisphereLight(C.LIGHT.sky, C.LIGHT.ground, C.LIGHT.ambient));
    this.scene.fog = new Fog(C.LIGHT.haze, ...C.FOG);
    this.skyTex = new WebGLRenderTarget(strong ? 2048 : 1024, strong ? 768 : 384, { depthBuffer: false }); this.skyTex.texture.wrapS = RepeatWrapping;
    this.heavens();

    // ---- what moves ----
    const flap = { time: this.time };
    const cloth1 = painted({
      craft: true, vertexColors: true, side: DoubleSide, uniforms: flap,
      head: 'attribute vec2 seed; uniform float time;\n#define WAVE (u * 2.6 + position.x * 2. + seed.x - time * 7.)',
      normal: 'float u = -position.y; objectNormal = normalize(vec3(-cos(WAVE) * .2 * min(u, 1.2), cos(WAVE) * .24 * min(u, 1.2), 1.));',
      vertex: 'transformed.z += sin(WAVE) * .085 * u; transformed.x += u * u * seed.y * .16;',
    });
    for (let k = 0; k < L.KINDS; k++) {
      const g = cloth(k), seed = new InstancedBufferAttribute(new Float32Array(CLOTHS * 2), 2).setUsage(DynamicDrawUsage) as InstancedBufferAttribute, m = new InstancedMesh(g, cloth1, CLOTHS);
      g.setAttribute('seed', seed); this.seeds.push(seed);
      m.instanceMatrix.setUsage(DynamicDrawUsage); m.setColorAt(0, new Color()); m.instanceColor!.setUsage(DynamicDrawUsage); m.frustumCulled = false; m.count = 0;
      this.cloths.push(m); this.scene.add(m);
    }
    // Room for every line there can be: three sides to each length.
    const MAX = 9000, pos = new Float32Array(MAX * 3), nor = new Float32Array(MAX * 3), geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(pos, 3).setUsage(DynamicDrawUsage)); geo.setAttribute('normal', new BufferAttribute(nor, 3).setUsage(DynamicDrawUsage));
    this.ropes = { geo, pos, nor, n: 0, mesh: new Mesh(geo, painted({ craft: true, color: C.ROPE, side: DoubleSide })) }; this.ropes.mesh.frustumCulled = false; this.scene.add(this.ropes.mesh);
    this.propMat = new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, uniforms: flap, vertexShader: 'varying vec2 p; void main() { p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 p; uniform float time; void main() { float r = length(p); if (r > 1.) discard; float a = atan(p.y, p.x) + time * 23.; gl_FragColor = vec4(.93, .87, .8, .12 + .34 * smoothstep(.82, 1., abs(cos(a))) + .25 * smoothstep(.93, .98, r)); }' });
    this.shield = new Mesh(new SphereGeometry(4.9, 24, 14), new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, uniforms: flap, vertexShader: 'varying vec3 n, v; void main() { vec4 p = modelViewMatrix * vec4(position, 1.); n = normalMatrix * normal; v = -p.xyz; gl_Position = projectionMatrix * p; }', fragmentShader: 'varying vec3 n, v; uniform float time; void main() { float f = 1. - abs(dot(normalize(n), normalize(v))); gl_FragColor = vec4(1., .92, .72, (.02 + .5 * pow(f, 3.5)) * (.75 + .25 * sin(time * 9.))); }' }));
    this.pins = new InstancedMesh(pin(), this.craftMat, 40); this.scraps = new InstancedMesh(new PlaneGeometry(1.5, 0.8, 2, 1), painted({ color: '#ffffff', side: DoubleSide, craft: true }), 260);
    this.scraps.setColorAt(0, new Color());
    for (const m of [this.pins, this.scraps]) { m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(DynamicDrawUsage); this.scene.add(m); }
    this.scraps.instanceColor!.setUsage(DynamicDrawUsage);
    for (let i = 0; i < 2; i++) this.hoops.push(this.hoop(!i));
    this.trash.push(cloth1, this.craftMat, this.propMat, this.shield.geometry, this.shield.material as Material, this.discGeo, this.noise, this.skyTex, geo, this.ropes.mesh.material as Material, this.pins.geometry, this.scraps.geometry, this.scraps.material as Material, ...this.cloths.map(m => m.geometry), ...this.cloths, this.pins, this.scraps);
  }
  /** A wicker hoop, as the rim of a laundry basket, woven. The next one is only its outline. */
  private hoop(real: boolean) {
    const group = new Group(), R = L.HOOP - 1.5;
    const rim = new Mesh(new TorusGeometry(R, real ? 1.1 : 0.5, 8, 56), painted({ craft: true, color: real ? '#d9a04e' : '#fff0d2', transparent: !real, opacity: real ? 1 : 0.55 }));
    if (real) {
      // The weave.
      const p = new Parts();
      for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2; p.add(new TorusGeometry(1.25, 0.34, 4, 8), i % 5 ? '#b97a34' : '#e2533f', { x: Math.cos(a) * R, y: Math.sin(a) * R, rx: Math.PI / 2, ry: 0, rz: 0 }); }
      const weave = new Mesh(p.build(), this.craftMat); group.add(weave); this.trash.push(weave.geometry);
      // A beam of light, to be seen from anywhere.
      const beam = new Mesh(new CylinderGeometry(3.4, 3.4, 420, 20, 1, true), new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, vertexShader: 'varying float y; varying vec3 n, v; void main() { y = position.y / 420.; vec4 p = modelViewMatrix * vec4(position, 1.); n = normalMatrix * normal; v = -p.xyz; gl_Position = projectionMatrix * p; }', fragmentShader: 'varying float y; varying vec3 n, v; void main() { gl_FragColor = vec4(1., .9, .5, .5 * pow(abs(dot(normalize(n), normalize(v))), 1.5) * smoothstep(.5, .0, y) * smoothstep(60., 260., length(v))); }' }));
      beam.position.y = 210 + R + 2; group.add(beam); this.trash.push(beam.geometry, beam.material as Material);
    }
    group.add(rim); group.visible = false; this.scene.add(group);
    this.trash.push(rim.geometry, rim.material as Material);
    return { group, rim, mat: rim.material as Material };
  }
  private heavens() {
    const u = { sun: { value: V(...C.SUN).normalize() }, sc: { value: new Color(C.LIGHT.sun) }, haze: { value: new Color(C.LIGHT.haze) }, rose: { value: new Color(C.LIGHT.rose) }, top: { value: new Color(C.LIGHT.top) }, cl: { value: new Color(C.CLOUD.lit) }, cs: { value: new Color(C.CLOUD.shade) } };
    // Painted once onto a strip that goes all the way round, and blended where its ends meet.
    this.skyPaint = new ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: u, vertexShader: 'varying vec2 u; void main() { u = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `${NOISE}${TONE}varying vec2 u; uniform vec3 sun, sc, haze, rose, top, cl, cs;
void main() {
  float a = (u.x - .5) * 6.28318, y = u.y * 1.05 - .05, r = sqrt(max(0., 1. - y * y)); vec3 v = vec3(sin(a) * r, y, -cos(a) * r); y = max(y, 0.);
  vec3 c = mix(haze, rose, smoothstep(.02, .22, y)); c = mix(c, top, smoothstep(.12, .6, y)); float s = max(dot(v, sun), 0.); c += sc * (pow(s, 6.) * .34 + pow(s, 40.) * .3 + pow(s, 900.) * 4.);
  vec2 q = vec2(a * 3.2, y * 9.), q2 = q - vec2(20.106, 0.); float k = smoothstep(2.5, 3.14, a) * .5, k2 = smoothstep(-2.5, -3.14, a) * .5;
  q2 = a > 0. ? q - vec2(20.106, 0.) : q + vec2(20.106, 0.); k = max(k, k2);
  float n = mix(fbm(q * 1.3 + 3.), fbm(q2 * 1.3 + 3.), k), n2 = mix(fbm(q * 1.3 + vec2(3.12, 3.25)), fbm(q2 * 1.3 + vec2(3.12, 3.25)), k);
  float b = smoothstep(0., .06, y) * smoothstep(.62, .12, y), m = smoothstep(.655, .685, n + b * .12) * b;
  c = mix(c, mix(cs, cl, smoothstep(.35, .5, .55 + (n - n2) * 4.5)), m); gl_FragColor = vec4(toned(c), 1.);
}` });
    const mat = new ShaderMaterial({ side: BackSide, depthWrite: false, uniforms: { t: { value: this.skyTex.texture } }, vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec3 d; uniform sampler2D t; void main() { vec3 v = normalize(d); gl_FragColor = vec4(textureLod(t, vec2(atan(v.x, -v.z) / 6.28318 + .5, clamp((v.y + .05) / 1.05, 0., 1.)), 0.).rgb, 1.); }' });
    this.sky = new Mesh(new SphereGeometry(5000, 32, 24), mat); this.sky.frustumCulled = false; this.sky.renderOrder = -1; this.scene.add(this.sky);
    this.trash.push(this.skyPaint, mat, this.sky.geometry);
    this.paintSky();
  }
  private paintSky() {
    const g = new PlaneGeometry(2, 2), q = new Mesh(g, this.skyPaint), s = new Scene(); q.frustumCulled = false; s.add(q);
    this.gl.setRenderTarget(this.skyTex); this.gl.render(s, new OrthographicCamera()); this.gl.setRenderTarget(null); g.dispose();
  }
  private sunlight() { this.sun.shadow.needsUpdate = true; this.gl.shadowMap.needsUpdate = true; }
  setLand(b: Built) {
    const shade = { value: b.shade };
    const mat = painted({ shade, uniforms: { noise: { value: this.noise }, land: { value: C.LAND.map(c => new Color(c)) } }, head: 'varying vec3 vUp;', normal: 'vUp = normal;', pixel: 'varying vec3 vUp; uniform sampler2D noise; uniform vec3 land[5];', tint: GROUND });
    this.trash.push(mat);
    for (const of of b.land) {
      const g = new BufferGeometry();
      for (const k of ['position', 'normal'] as const) g.setAttribute(k, of.geo.attributes[k]);
      g.boundingSphere = of.geo.boundingSphere; g.setIndex(of.rough);
      const m = new Mesh(g, mat); m.receiveShadow = true; this.land.push({ mesh: m, of }); this.scene.add(m); this.trash.push(g);
    }
    const near = pine(8, [[1.5, 4, 2.2], [1.15, 3.4, 4], [0.75, 2.8, 5.8]]), far = pine(5, [[1.5, 4.6, 2.4], [1, 4.2, 5.2]]), leaf = painted({ shade }), d = new Object3D(), c = new Color();
    this.trash.push(near, far, leaf);
    for (const t of b.trees) if (t.length) {
      const n = t.length / 7, a = new InstancedMesh(near, leaf, n), f = new InstancedMesh(far, leaf, n);
      for (let i = 0; i < n; i++) {
        const [x, y, z, k, turn, light, tint] = t.subarray(i * 7, i * 7 + 7);
        d.position.set(x, y, z); d.rotation.y = turn; d.scale.setScalar(k); d.updateMatrix(); a.setMatrixAt(i, d.matrix); a.setColorAt(i, c.set(C.TREES[tint]).multiplyScalar(light));
      }
      f.instanceMatrix = a.instanceMatrix; f.instanceColor = a.instanceColor;
      a.computeBoundingSphere(); f.boundingSphere = a.boundingSphere;
      a.receiveShadow = f.receiveShadow = f.castShadow = true;
      this.scene.add(a, f); this.woods.push({ near: a, far: f, x: a.boundingSphere!.center.x, z: a.boundingSphere!.center.z }); this.trash.push(a, f);
    }
    for (const g of [village(), boats()]) { const m = new Mesh(g, painted({ vertexColors: true, shade })); m.castShadow = m.receiveShadow = true; this.scene.add(m); this.trash.push(g, m.material as Material); }
    const water = new Mesh(new PlaneGeometry(9000, 9000), new ShaderMaterial({
      uniforms: { hm: { value: b.heights }, noise: { value: this.noise }, time: this.time, sun: { value: V(...C.SUN).normalize() }, sc: { value: new Color(C.LIGHT.sun) }, deep: { value: new Color(C.WATER.deep) }, shal: { value: new Color(C.WATER.shallow) }, haze: { value: new Color(C.LIGHT.haze) }, top: { value: new Color(C.LIGHT.top) }, foam: { value: new Color(C.WATER.foam) } },
      vertexShader: 'varying vec3 w; void main() { w = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }',
      fragmentShader: `${TONE}varying vec3 w; uniform sampler2D hm, noise; uniform vec3 sun, sc, deep, shal, haze, top, foam; uniform float time;
float lumps(vec2 p) { return texture2D(noise, p).r * .6 + texture2D(noise, mat2(.8, .6, -.6, .8) * p * 1.73 + .31).r * .4; }
void main() {
  float d = distance(w, cameraPosition); vec2 u = w.xz / ${L.SIZE.toFixed(1)} + .5; vec2 e = abs(u - .5);
  float h = max(e.x, e.y) > .495 ? ${L.DEEP.toFixed(1)} : texture2D(hm, u).r, k = 1. / (1. + d * .004);
  vec2 q = w.xz * .02 + time * vec2(.004, .006); float s = .0125, a = lumps(q), bx = lumps(q + vec2(s, 0.)), bz = lumps(q + vec2(0., s));
  vec3 n = normalize(vec3((a - bx) * 2.4 * k, 1., (a - bz) * 2.4 * k)), v = normalize(cameraPosition - w); float fr = .03 + .8 * pow(1. - max(dot(n, v), 0.), 5.);
  vec3 c = mix(deep, shal, smoothstep(-20., -1., h) * .85); c = mix(c, mix(haze, top, .35), fr); c += sc * 1.2 * pow(max(dot(reflect(-v, n), sun), 0.), 130.);
  float f = smoothstep(-3.2, -.3, h + (lumps(w.xz * .015 + time * .006) - .5) * 5. + sin(time * .8) * .25); c = mix(c, foam, f * .75);
  c = mix(c, haze, smoothstep(500., 2875., d)); gl_FragColor = vec4(toned(c), 1.);
}` }));
    water.rotation.x = -Math.PI / 2; this.scene.add(water); this.trash.push(water.geometry, water.material as Material);
    this.sunlight();
  }

  // ---- filled again every frame ----
  private d = new Object3D(); private tint = new Color();
  begin() { this.clothN.fill(0); this.ropes.n = 0; this.pinN = this.scrapN = 0; for (const c of this.crafts.values()) c.root.visible = false; for (const s of this.shields) s.visible = false; }
  laundry(c: Cloth) {
    const k = c.kind % L.KINDS, n = this.clothN[k];
    if (n >= CLOTHS) return;
    this.clothN[k]++;
    const { d } = this;
    d.position.set(c.x, c.y, c.z); d.rotation.set(0, c.yaw, c.roll ?? 0); d.scale.setScalar(c.size); d.updateMatrix();
    this.cloths[k].setMatrixAt(n, d.matrix); this.cloths[k].setColorAt(n, this.tint.set(C.CLOTH[c.seed % C.CLOTH.length])); this.seeds[k].setXY(n, c.seed * 1.7, c.blow);
  }
  /** A length of rope. */
  rope(ax: number, ay: number, az: number, bx: number, by: number, bz: number, r = 0.05) {
    const { pos, nor } = this.ropes, l = Math.hypot(bx - ax, by - ay, bz - az);
    if (l < 1e-4 || this.ropes.n + 18 > pos.length / 3) return;
    const ux = (bx - ax) / l, uy = (by - ay) / l, uz = (bz - az) / l, f = Math.hypot(ux, uz) || 1, sx = -uz / f, sz = ux / f, tx = uy * sz, ty = uz * sx - ux * sz, tz = -uy * sx;
    let i = this.ropes.n * 3;
    for (let k = 0; k < 3; k++) {
      const a = k * 2.0944, b = a + 2.0944, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      const A = [sx * ca + tx * sa, ty * sa, sz * ca + tz * sa], B = [sx * cb + tx * sb, ty * sb, sz * cb + tz * sb];
      for (const [n, x, y, z] of [[A, ax, ay, az], [A, bx, by, bz], [B, bx, by, bz], [A, ax, ay, az], [B, bx, by, bz], [B, ax, ay, az]] as const) { pos[i] = x + n[0] * r; nor[i++] = n[0]; pos[i] = y + n[1] * r; nor[i++] = n[1]; pos[i] = z + n[2] * r; nor[i++] = n[2]; }
    }
    this.ropes.n += 18;
  }
  craft(id: number, color: number, team: number, x: number, y: number, z: number, yaw: number, pitch: number, lean: number, safe: boolean) {
    let c = this.crafts.get(id);
    const key = color + (team + 1) * 10;
    if (!c || c.color !== key) {
      if (c) this.scene.remove(c.root);
      let g = this.bodies.get(key);
      if (!g) { this.bodies.set(key, g = plane(color, team < 0 ? undefined : TEAM_COLORS[team])); this.trash.push(g); }
      c = { root: new Group(), body: new Mesh(g, this.craftMat), prop: new Mesh(this.discGeo, this.propMat), color: key };
      c.prop.scale.setScalar(1.25); c.prop.position.z = -2.5; c.root.rotation.order = 'YXZ'; c.root.add(c.body, c.prop); this.scene.add(c.root); this.crafts.set(id, c);
    }
    c.root.visible = true; c.root.position.set(x, y, z); c.root.rotation.set(pitch, yaw, lean);
    if (!safe) return;
    let s = this.shields.find(s => !s.visible);
    if (!s) { s = new Mesh(this.shield.geometry, this.shield.material); this.shields.push(s); this.scene.add(s); }
    s.visible = true; s.position.set(x, y, z);
  }
  clothespin(x: number, y: number, z: number, yaw: number, pitch: number, spin: number) { if (this.pinN >= 40) return; const { d } = this; d.position.set(x, y, z); d.rotation.set(pitch, yaw, spin); d.scale.setScalar(1.5); d.updateMatrix(); this.pins.setMatrixAt(this.pinN++, d.matrix); }
  /** A scrap of cloth or wood, turning over as it goes. */
  scrap(x: number, y: number, z: number, r: number, turn: number, color: string) { if (this.scrapN >= 260) return; const { d } = this; d.position.set(x, y, z); d.rotation.set(turn, turn * 1.7, turn * 0.6); d.scale.setScalar(r); d.updateMatrix(); this.scraps.setMatrixAt(this.scrapN, d.matrix); this.scraps.setColorAt(this.scrapN++, this.tint.set(color)); }
  ring(i: 0 | 1, at: L.Spot | null, now: number) { const { group } = this.hoops[i]; group.visible = !!at; if (at) { group.position.set(at.x, at.y + (still() ? 0 : Math.sin(now * 0.9) * 0.6), at.z); group.rotation.y = at.yaw; } }

  render(dt: number, width: number, height: number) {
    if (this.lost || !width || !height) return;
    if (this.pace.frame(dt)) { this.art.brushed = this.pace.brushed; this.w = 0; }
    this.time.value = (this.time.value + (still() ? dt * 0.25 : dt)) % 1000;
    if (width !== this.w || height !== this.h) {
      this.w = width; this.h = height; this.gl.setPixelRatio(this.pace.ratio); this.gl.setSize(width, height, false);
      this.art.size(this.canvas.width, this.canvas.height); this.cam.aspect = width / height;
    }
    this.cam.updateProjectionMatrix();
    this.cloths.forEach((m, k) => { m.count = this.clothN[k]; m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true; this.seeds[k].needsUpdate = true; });
    for (const [m, n] of [[this.pins, this.pinN], [this.scraps, this.scrapN]] as const) { m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    const { geo, n } = this.ropes;
    geo.setDrawRange(0, n);
    for (const k of ['position', 'normal'] as const) { const a = geo.attributes[k] as BufferAttribute; a.clearUpdateRanges(); a.addUpdateRange(0, n * 3); a.needsUpdate = true; }
    const p = this.cam.position;
    this.sky.position.copy(p);
    const shadows = this.gl.shadowMap.needsUpdate;
    for (const { mesh, of } of this.land) { const fine = Math.hypot(of.mid.x - p.x, of.mid.z - p.z) < FINE, want = fine && !shadows ? of.fine : of.rough; if (mesh.geometry.index !== want) mesh.geometry.setIndex(want); }
    // The first frame draws the shadows, which every tree is in.
    for (const w of this.woods) { const close = !shadows && Math.hypot(w.x - p.x, w.z - p.z) < 260; w.near.visible = close; w.far.visible = !close; }
    this.gl.info.reset();
    if (this.first) this.rehearse();
    this.art.render(() => this.gl.render(this.scene, this.cam));
  }
  private first = true;
  /** Draws one of everything behind the first real frame, as a browser only gets a material ready when it is first drawn, which can take long enough to see. */
  private rehearse() {
    this.first = false;
    const all: Object3D[] = [...this.hoops.map(h => h.group), ...this.woods.flatMap(w => [w.near, w.far])], was = all.map(o => [o.visible, o.frustumCulled] as const), counts = [...this.cloths, this.pins, this.scraps], n = counts.map(m => m.count);
    const s = new Mesh(this.shield.geometry, this.shield.material); s.frustumCulled = false; this.scene.add(s);
    for (const o of all) { o.visible = true; o.frustumCulled = false; }
    for (const m of counts) m.count = 1;
    const shadow = this.sun.shadow.needsUpdate, map = this.gl.shadowMap.needsUpdate;
    this.art.render(() => this.gl.render(this.scene, this.cam));
    this.sun.shadow.needsUpdate = shadow; this.gl.shadowMap.needsUpdate = map;
    this.scene.remove(s); all.forEach((o, i) => { [o.visible, o.frustumCulled] = was[i]; }); counts.forEach((m, i) => { m.count = n[i]; });
  }
  stats() { const { calls, triangles } = this.gl.info.render, { geometries, textures } = this.gl.info.memory; return { calls, triangles, geometries, textures, ratio: this.pace.ratio, brushed: this.art.brushed, width: this.canvas.width, height: this.canvas.height }; }
  dispose() {
    for (const t of this.trash) t.dispose();
    this.sun.dispose(); this.art.dispose(); this.gl.dispose(); this.gl.forceContextLoss();
  }
}
