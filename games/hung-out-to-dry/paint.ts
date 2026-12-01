// Makes every material paint in the same light, and turns what they draw into a painting: brush strokes, soft bands of light, and ink.
import { Color, DataTexture, DepthTexture, DoubleSide, GLSL3, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshLambertMaterial, NoBlending, OrthographicCamera, PlaneGeometry, RawShaderMaterial, RedFormat, RepeatWrapping, Scene, UnsignedByteType, UnsignedIntType, WebGLRenderTarget, type MeshLambertMaterialParameters, type Texture, type WebGLRenderer } from 'three';
import { LIGHT, WATER } from './look.ts';
import { SIZE, rng } from './land.ts';

export const srgb = (s: string) => new Color(s);
/** From light to what is seen. Everything does it as it is drawn, so what the brush works on is eight bits a color. */
export const TONE = `vec3 toned(vec3 x) { x *= ${LIGHT.exposure.toFixed(2)}; x = (x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14); return pow(clamp(x, 0., 1.), vec3(1. / 2.2)); }`;
/** The far plane, which the ink needs too. */
export const NEAR = 0.5, FAR = 6000;
type Opts = MeshLambertMaterialParameters & {
  /** Drawn sharp, with a little warm light of its own so cream stays cream in the shade. */
  craft?: boolean;
  /** Put after the vertex is placed and its normal known. They can use anything in `uniforms`. */
  head?: string; normal?: string; vertex?: string; uniforms?: Record<string, { value: unknown }>;
  /** Where the land's own shadow falls, by place. */
  shade?: { value: unknown };
  /** Put before and after a pixel's color is known, which can use `vAt`, where it is. */
  pixel?: string; tint?: string;
};
export function painted({ craft, head = '', normal = '', vertex = '', uniforms = {}, shade, pixel = '', tint = '', ...o }: Opts = {}) {
  const m = new MeshLambertMaterial(o);
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms);
    if (shade) s.uniforms.shade = shade;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${head}`).replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${normal}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertex}`);
    if (shade) s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <project_vertex>', '#include <project_vertex>\nvec4 at4 = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\nat4 = instanceMatrix * at4;\n#endif\nvAt = (modelMatrix * at4).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${TONE}${shade ? 'varying vec3 vAt; uniform sampler2D shade;' : ''}${pixel}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${tint}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${shade ? `reflectedLight.directDiffuse *= smoothstep(.12, .88, texture2D(shade, vAt.xz / ${SIZE.toFixed(1)} + .5).r);` : ''}`)
      .replace('#include <opaque_fragment>', `${craft ? 'outgoingLight += diffuseColor.rgb * vec3(.30, .20, .07);' : ''}\n#include <opaque_fragment>`)
      .replace('#include <dithering_fragment>', `gl_FragColor.rgb = toned(gl_FragColor.rgb);${o.transparent ? '' : craft ? 'gl_FragColor.a = 0.;' : 'gl_FragColor.a = 1.;'}`);
  };
  m.customProgramCacheKey = () => [!!craft, !!o.transparent, head, normal, vertex, !!shade, pixel, tint].join('|');
  return m;
}

/** Soft lumps that repeat, for water and brush strokes. */
export function grain(size = 256): DataTexture {
  const r = rng(77), d = new Uint8Array(size * size), cells = 8, octaves = 5;
  const grids = Array.from({ length: octaves }, (_, o) => Float32Array.from({ length: (cells << o) ** 2 }, r));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let a = 0.5, t = 0;
    for (let o = 0; o < octaves; o++) {
      const n = cells << o, u = x / size * n, v = y / size * n, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, F = f * f * (3 - 2 * f), G = g * g * (3 - 2 * g), w = grids[o], at = (p: number, q: number) => w[(q % n) * n + p % n];
      t += a * ((at(i, j) * (1 - F) + at(i + 1, j) * F) * (1 - G) + (at(i, j + 1) * (1 - F) + at(i + 1, j + 1) * F) * G);
      a *= 0.5;
    }
    d[y * size + x] = Math.min(255, t * 255);
  }
  const tex = new DataTexture(d, size, size, RedFormat, UnsignedByteType);
  tex.wrapS = tex.wrapT = RepeatWrapping; tex.magFilter = LinearFilter; tex.minFilter = LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 4; tex.needsUpdate = true;
  return tex;
}

const quad = 'precision highp float; in vec3 position; out vec2 u; void main() { u = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';
const BRUSH = `precision highp float; in vec2 u; out vec4 o; uniform sampler2D t, noise, depth; uniform vec2 px; uniform float rad;
// Each of six ways from here, how even the paint is. The evenest wins, which leaves flat strokes with clean edges.
void main() {
  // Near things are painted with a finer brush, or their edges fray.
  float far = texture(depth, u).r * 2. - 1.; far = smoothstep(25., 260., 2. * ${NEAR.toFixed(1)} * ${FAR.toFixed(1)} / (${(FAR + NEAR).toFixed(1)} - far * ${(FAR - NEAR).toFixed(1)}));
  float wide = rad * mix(.42, 1., far);
  vec2 p = u + far * (vec2(texture(noise, u * vec2(10., 5.6)).r, texture(noise, u * vec2(10., 5.6) + .37).r) - .5) * vec2(.0018, .0032);
  vec4 here = texture(t, p);
  vec3 best = here.rgb; float bv = 1e9, turn = texture(noise, u * vec2(20., 11.)).r * .75;
  for (int k = 0; k < 6; k++) {
    float a = turn + float(k) * 1.047; vec3 m = here.rgb * 2., q = here.rgb * here.rgb * 2.; float n = 2.;
    for (int i = 1; i < 4; i++) for (int j = -1; j < 2; j++) {
      float b = a + float(j) * .35; vec3 c = texture(t, p + vec2(cos(b), sin(b)) * px * wide * float(i) / 3.).rgb;
      m += c; q += c * c; n += 1.;
    }
    m /= n; q = q / n - m * m;
    float v = q.r + q.g + q.b;
    if (v < bv) { bv = v; best = m; }
  }
  o = vec4(best, 1.);
}`;
const INK = `precision highp float; in vec2 u; out vec4 o; uniform sampler2D t, brush, depth, noise; uniform vec2 px, look; uniform float brushed;
float D(vec2 p) { float d = texture(depth, p).r * 2. - 1.; return 2. * ${NEAR.toFixed(1)} * ${FAR.toFixed(1)} / (${(FAR + NEAR).toFixed(1)} - d * ${(FAR - NEAR).toFixed(1)}); }
float lum(vec3 c) { return dot(c, vec3(.3, .59, .11)); }
void main() {
  vec4 sharp = texture(t, u); float d = D(u);
  float craft = 1. - step(.5, sharp.a);
  vec3 c = mix(sharp.rgb, texture(brush, u).rgb, brushed * (1. - craft));
  vec2 s = u * look; float g = texture(noise, s * vec2(.0022, .0062) + texture(noise, s * .00125).r * .5).r * 1.03;
  float l = lum(c) + (g - .5) * .05;
  float q = .14 + .17 * smoothstep(.17, .2, l) + .18 * smoothstep(.34, .38, l) + .2 * smoothstep(.53, .58, l) + .2 * smoothstep(.74, .79, l);
  c *= mix(1., q / max(l, .03), d > 3500. ? 0. : .6);
  c *= .95 + g * .1; c = mix(vec3(lum(c)), c, 1.15);
  vec2 e = 1.2 * px;
  float k = abs(D(u + vec2(e.x, 0.)) + D(u - vec2(e.x, 0.)) - 2. * d) + abs(D(u + vec2(0., e.y)) + D(u - vec2(0., e.y)) - 2. * d);
  c = mix(c, vec3(.17, .09, .2), smoothstep(.02, .07, k / d) * smoothstep(2500., 1200., d) * .8);
  o = vec4(min(c, 1.), 1.);
}`;
/** What the world is drawn into on its way to the screen. */
export class Painting {
  private view: WebGLRenderTarget; private strokes: WebGLRenderTarget;
  private cam = new OrthographicCamera(); private scene = new Scene(); private quad: Mesh;
  private brush: RawShaderMaterial; private ink: RawShaderMaterial;
  brushed = true;
  readonly noise: Texture;
  private gl: WebGLRenderer;
  constructor(gl: WebGLRenderer, noise: Texture, samples: number) {
    this.gl = gl; this.noise = noise;
    this.view = new WebGLRenderTarget(4, 4, { samples, depthTexture: new DepthTexture(4, 4, UnsignedIntType) });
    this.strokes = new WebGLRenderTarget(4, 4, { depthBuffer: false });
    const make = (fragmentShader: string, uniforms: Record<string, { value: unknown }>) => new RawShaderMaterial({ glslVersion: GLSL3, vertexShader: quad, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: NoBlending });
    this.brush = make(BRUSH, { t: { value: this.view.texture }, noise: { value: noise }, depth: { value: this.view.depthTexture }, px: { value: [1, 1] }, rad: { value: 7 } });
    this.ink = make(INK, { t: { value: this.view.texture }, brush: { value: this.strokes.texture }, depth: { value: this.view.depthTexture }, noise: { value: noise }, px: { value: [1, 1] }, look: { value: [1600, 900] }, brushed: { value: 1 } });
    this.quad = new Mesh(new PlaneGeometry(2, 2), this.brush); this.quad.frustumCulled = false; this.scene.add(this.quad);
  }
  size(w: number, h: number) {
    this.view.setSize(w, h); this.strokes.setSize(Math.max(1, Math.round(w * 0.75)), Math.max(1, Math.round(h * 0.75)));
    // Strokes and ink are as wide on any screen as on one 900 tall.
    const k = h / 900;
    this.brush.uniforms.px.value = [1 / w, 1 / h]; this.brush.uniforms.rad.value = 7 * Math.max(0.45, k);
    this.ink.uniforms.px.value = [Math.max(0.8, Math.min(1.4, k)) / w, Math.max(0.8, Math.min(1.4, k)) / h]; this.ink.uniforms.look.value = [w / k, 900];
  }
  render(draw: () => void) {
    const { gl } = this;
    gl.setRenderTarget(this.view); gl.clear(); draw();
    if (this.brushed) { this.quad.material = this.brush; gl.setRenderTarget(this.strokes); gl.render(this.scene, this.cam); }
    this.ink.uniforms.brushed.value = +this.brushed;
    this.quad.material = this.ink; gl.setRenderTarget(null); gl.render(this.scene, this.cam);
  }
  dispose() { this.view.depthTexture?.dispose(); this.view.dispose(); this.strokes.dispose(); this.brush.dispose(); this.ink.dispose(); this.quad.geometry.dispose(); }
}
export { DoubleSide, HalfFloatType, WATER };
