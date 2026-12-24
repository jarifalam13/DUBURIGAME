// The picture, per split-screen view:
//   1. mirror pass (pool reflected in the underside of the surface)
//   2. the scene in linear HDR with smoothed edges and a depth picture
//   3. light shafts (ray-marched: caustics, sun shadow, lamps, headlights) and soft contact
//      shadows in a smaller picture, then a depth-aware blur
//   4. put together, bloom (the website's settings), ACES film curve
//   5. to the screen: a sharp enlargement or a fine reduction, then the website's lens grade
//
// Every target is made once for the window and the level. A picture may use only a part of it:
// so its size can change from one picture to the next without anything being made anew.

import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { WATER, GLSL_WATER, aimStudio } from './water.js';
import { QUALITY, drawing } from './looks.js';

const VS = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const MAX_LAMPS = 12, MAX_HEAD = 4;
// sS: used part of the source target; lS: centre of its last used point
const USED = 'uniform vec2 sS, lS;\n#define S(p) (min(p, lS) * sS)';

const FX = /* glsl */`
varying vec2 u;
uniform highp sampler2D tDepth, tShadow; uniform highp sampler2DArray uCau;
uniform mat4 iproj, cam, shadowM; uniform vec3 eye, beamCol, lampCol; uniform float aoR, uT, beams, scale, floorY;
uniform vec2 res; uniform int steps; uniform vec4 lamp[${MAX_LAMPS}]; uniform int nLamp;
uniform vec3 headP[${MAX_HEAD}], headD[${MAX_HEAD}]; uniform float headI; uniform int nHead;
#include <packing>
${GLSL_WATER}
${USED}
vec3 viewAt(vec2 p) { vec4 q = iproj * vec4(p * 2. - 1., textureLod(tDepth, S(p), 0.).r * 2. - 1., 1.); return q.xyz / q.w; }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
float shaft(vec3 w) { // wide, soft version of the caustics
  vec2 p = w.xz - SUN.xz / SUN.y * w.y; float f = mod(uT * 5., 48.), i = floor(f);
  float a = textureLod(uCau, vec3(p * .105, i), 2.6).r, b = textureLod(uCau, vec3(p * .105, mod(i + 1., 48.)), 2.6).r;
  float n = mix(a, b, f - i), m = textureLod(uCau, vec3(p.yx * .19 + .3, i), 2.4).r;
  return smoothstep(.20, .62, n) * (.45 + 1.4 * m * m * 2.);
}
void main(){
  vec3 P = viewAt(u), far = P; float L = length(P);
  vec3 W = (cam * vec4(P, 1.)).xyz, rd = (W - eye) / L;
  float j = ign(gl_FragCoord.xy);
  vec3 vol = vec3(0.);
  if (beams > 0. || nHead > 0) {
  float t0 = 0., t1 = min(L, 22.);
  if (eye.y > 0.) t0 = rd.y < 0. ? eye.y / -rd.y : 1e3;
  if (rd.y > 0. && eye.y < 0.) t1 = min(t1, -eye.y / rd.y);
  if (t1 > t0) {
    float dt = (t1 - t0) / float(steps), s = 0.; vec3 hs = vec3(0.);
    for (int i = 0; i < steps; i++) {
      float t = t0 + dt * (float(i) + j); vec3 w = eye + rd * t;
      vec4 q = shadowM * vec4(w, 1.); q.xyz /= q.w;
      float lit = 1.;
      if (all(greaterThan(q.xy, vec2(0.))) && all(lessThan(q.xy, vec2(1.)))) lit = step(q.z - .002, unpackRGBAToDepth(textureLod(tShadow, q.xy, 0.)));
      float att = exp(w.y * .10 - t * .055);
      s += shaft(w) * lit * att;
      for (int k = 0; k < ${MAX_HEAD}; k++) { if (k >= nHead) break;
        vec3 d = w - headP[k]; float dd = dot(d, d), c = dot(d, headD[k]) / sqrt(dd + 1e-5);
        hs += vec3(.62, .93, 1.) * smoothstep(.86, .985, c) * headI / (dd + .05) * exp(-sqrt(dd) * .32 - t * .05); }
    }
    float up = pow(max(dot(rd, SUN), 0.), 3.);
    vol += beamCol * s * dt * beams * (.55 + 2.2 * up);
    vol += hs * dt * .030;
  }
  }
  // glow around the wall lamps: exact integral of 1/d^2 along the ray
  for (int k = 0; k < ${MAX_LAMPS}; k++) { if (k >= nLamp) break;
    vec3 q = eye - lamp[k].xyz; float b = dot(rd, q), c = dot(q, q), h = sqrt(max(c - b * b, 1e-3));
    float I = (atan((min(L, 40.) + b) / h) - atan(b / h)) / h;
    vol += lampCol * lamp[k].w * I * .035 * exp(-max(-b, 0.) * .06); }
  vec2 px = 1. / res;
  vec3 dx1 = viewAt(u + vec2(px.x, 0.)) - P, dx0 = P - viewAt(u - vec2(px.x, 0.)), dy1 = viewAt(u + vec2(0., px.y)) - P, dy0 = P - viewAt(u - vec2(0., px.y));
  vec3 N = normalize(cross(abs(dx1.z) < abs(dx0.z) ? dx1 : dx0, abs(dy1.z) < abs(dy0.z) ? dy1 : dy0));
  float R = (.16 + .02 * L) * aoR, rp = clamp(R * scale / max(-P.z, .05), 3., 110.), occ = 0.;
  for (int a = 0; a < 6; a++) {
    float an = (float(a) + j) * 1.0471976; vec2 d = vec2(cos(an), sin(an)) * px * rp; float top = 0.;
    for (int k = 1; k <= 5; k++) { vec3 s = viewAt(u + d * (float(k) - .5 * fract(j * 7.3)) / 5.) - P; float l = length(s);
      top = max(top, (dot(N, s) / (l + 1e-4) - .10) * clamp(1. - l / R, 0., 1.) * 1.6); }
    occ += clamp(top, 0., 1.);
  }
  float ao = mix(1., 1. - occ / 6. * .92, exp(-L * .07 / aoR));
  gl_FragColor = vec4(min(vol, vec3(8.)), ao);
}`;

const BLUR = /* glsl */`varying vec2 u; uniform sampler2D t; uniform highp sampler2D tDepth; uniform vec2 dir, sF, lF; uniform mat4 iproj; ${USED}
float z(vec2 p) { vec4 q = iproj * vec4(p * 2. - 1., textureLod(tDepth, S(p), 0.).r * 2. - 1., 1.); return -q.z / q.w; }
vec4 at(vec2 p) { return textureLod(t, min(p, lF) * sF, 0.); }
void main(){ float c = z(u); vec4 s = at(u) * .2; float w = .2;
  for (int i = 1; i <= 4; i++) { float g = exp(-float(i * i) * .11) * .2;
    for (int k = -1; k <= 1; k += 2) { vec2 p = u + dir * float(i * k); float q = g * exp(-abs(z(p) - c) * 14. / (c * .35 + .4)); s += at(p) * q; w += q; } }
  gl_FragColor = s / w; }`;

const COMP = /* glsl */`varying vec2 u; uniform sampler2D tScene, tFx; uniform highp sampler2D tDepth; uniform mat4 iproj; uniform vec2 fxPx, sF, lF; ${USED}
float z(vec2 p) { vec4 q = iproj * vec4(p * 2. - 1., textureLod(tDepth, S(p), 0.).r * 2. - 1., 1.); return -q.z / q.w; }
void main(){
  vec3 c = textureLod(tScene, S(u), 0.).rgb;
  if (!(c.r < 1e4) || !(c.g < 1e4) || !(c.b < 1e4)) c = vec3(0.); // a bad pixel must not reach the bloom
  c = clamp(c, 0., 40.);
  // shafts and contact shadows, enlarged without leaking over edges
  float d = z(u); vec4 s = vec4(0.); float w = 0.;
  for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) { vec2 p = u + (vec2(x, y) - .5) * fxPx; float k = 1. / (.002 + abs(z(p) - d) / (d + .1)); s += textureLod(tFx, min(p, lF) * sF, 0.) * k; w += k; }
  s /= w; gl_FragColor = vec4(c * s.a + s.rgb, 1.);
}`;

// bloom: what is brighter than .82, spread over five sizes (strength .32, radius .75, as on the website)
const BRIGHT = /* glsl */`varying vec2 u; uniform sampler2D t; uniform vec2 px; ${USED}
vec3 b(vec2 p) { vec3 c = textureLod(t, S(p), 0.).rgb; return c * smoothstep(.82, .83, dot(c, vec3(.2126, .7152, .0722))); }
void main(){ gl_FragColor = vec4((b(u + px * vec2(-.25, -.25)) + b(u + px * vec2(.25, -.25)) + b(u + px * vec2(-.25, .25)) + b(u + px * vec2(.25, .25))) * .25, 1.); }`;
const SPREAD = /* glsl */`varying vec2 u; uniform sampler2D t; uniform vec2 dir; uniform float g[11]; uniform int n; ${USED}
void main(){ vec3 s = textureLod(t, S(u), 0.).rgb * g[0]; float w = g[0];
  for (int i = 1; i < n; i++) { vec2 o = dir * float(i); s += (textureLod(t, S(u + o), 0.).rgb + textureLod(t, S(max(u - o, 0.)), 0.).rgb) * g[i]; w += 2. * g[i]; }
  gl_FragColor = vec4(s / w, 1.); }`;
const KERNEL = [3, 5, 7, 9, 11], GAUSS = KERNEL.map((r) => Float32Array.from({ length: 11 }, (_, i) => (i < r ? Math.exp((-0.5 * i * i) / (r * r)) / r : 0)));
const GLOW = [1, 0.8, 0.6, 0.4, 0.2].map((f) => 0.32 * (f + (1.2 - f - f) * 0.75));

const TONE = /* glsl */`varying vec2 u; uniform sampler2D t, b0, b1, b2, b3, b4; uniform vec2 sB[5], lB[5]; uniform float exposure; ${USED}
#define B(t, k) textureLod(t, min(u, lB[k]) * sB[k], 0.).rgb
vec3 fit(vec3 v) { return (v * (v + .0245786) - .000090537) / (v * (.983729 * v + .4329510) + .238081); }
void main(){
  vec3 c = textureLod(t, S(u), 0.).rgb + ${GLOW.map((g, i) => `B(b${i}, ${i}) * ${g.toFixed(4)}`).join(' + ')};
  c = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777) * (c * exposure / .6); // ACES, the same as in three.js
  c = clamp(mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602) * fit(c), 0., 1.);
  c = mix(pow(c, vec3(.41666)) * 1.055 - .055, c * 12.92, vec3(lessThanEqual(c, vec3(.0031308))));
  gl_FragColor = vec4(c + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 255., 1.);
}`;

// steps along strong edges are smoothed (after FXAA): bright metal against dark needs it where
// the picture is not drawn larger than the screen
const EDGES = /* glsl */`varying vec2 u; uniform sampler2D t; uniform vec2 px; uniform float amt; ${USED}
vec3 at(vec2 p) { return textureLod(t, S(max(p, 0.)), 0.).rgb; }
float y(vec3 c) { return dot(c, vec3(.299, .587, .114)); }
void main(){
  vec3 m = at(u); float a = y(at(u + px * vec2(-1., 1.))), b = y(at(u + px)), c = y(at(u - px)), d = y(at(u + px * vec2(1., -1.))), e = y(m), lo = min(e, min(min(a, b), min(c, d))), hi = max(e, max(max(a, b), max(c, d)));
  if (hi - lo > max(.045, hi * .14)) {
    vec2 g = vec2(-((a + b) - (c + d)), (b + d) - (a + c)); float clear = smoothstep(.22, .75, max(abs(g.x), abs(g.y)) / (hi - lo)); // along the edge; thin lines and dots have no direction
    g = clamp(g / (min(abs(g.x), abs(g.y)) + max((a + b + c + d) * .03125, .0078)), -8., 8.) * px;
    vec3 n = .5 * (at(u - g * .1667) + at(u + g * .1667)), w = n * .5 + .25 * (at(u - g * .5) + at(u + g * .5)); float k = y(w);
    m = mix(m, k < lo || k > hi ? n : w, amt * clear);
  }
  gl_FragColor = vec4(m, 1.);
}`;

// size: points in use; ratio: points in use for each point of the screen
const FINAL = /* glsl */`varying vec2 u; uniform sampler2D t; uniform float time, amt, sharp, ratio; uniform vec2 size, screen; ${USED}
float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 at(vec2 p) { return textureLod(t, S(max(p, 0.)), 0.).rgb; }
// enlarge: Catmull-Rom in five reads. reduce: four reads inside the screen's point
vec3 cubic(vec2 p) {
  vec2 q = p * size - .5, f = fract(q), c = floor(q) + .5;
  vec2 w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f), w12 = w1 + w2;
  vec2 a = (c - 1.) / size, b = (c + w2 / w12) / size, d = (c + 2.) / size;
  vec4 k = vec4(w12.x * w0.y, w0.x * w12.y, w3.x * w12.y, w12.x * w3.y); float m = w12.x * w12.y;
  return (at(vec2(b.x, a.y)) * k.x + at(vec2(a.x, b.y)) * k.y + at(b) * m + at(vec2(d.x, b.y)) * k.z + at(vec2(b.x, d.y)) * k.w) / (k.x + k.y + k.z + k.w + m);
}
vec3 box(vec2 p) { vec2 e = .25 / screen; return (at(p + vec2(-e.x, -e.y)) + at(p + e) + at(p + vec2(-e.x, e.y)) + at(p + vec2(e.x, -e.y))) * .25; }
vec3 pic(vec2 p) { return ratio >= 1.5 ? box(p) : ratio <= 1.3 ? cubic(p) : mix(cubic(p), box(p), (ratio - 1.3) * 5.); }
void main(){
  vec2 d = u - .5; float r = dot(d, d); vec2 o = d * r * .006 * amt;
  vec3 c = vec3(pic(u + o).r, pic(u).g, pic(u - o).b);
  if (sharp > 0.) { // crisper where there is little contrast, untouched where there is a lot
    vec2 e = 1. / size; vec3 n = at(u + vec2(0., e.y)), s = at(u - vec2(0., e.y)), w = at(u - vec2(e.x, 0.)), x = at(u + vec2(e.x, 0.));
    vec3 lo = min(c, min(min(n, s), min(w, x))), hi = max(c, max(max(n, s), max(w, x))), k = -sqrt(clamp(min(lo, 1. - hi) / max(hi, 1e-4), 0., 1.)) * sharp;
    c = clamp((c + (n + s + w + x) * k) / (1. + 4. * k), lo * .92, hi * 1.06 + .004);
  }
  c *= 1. - r * .56 * amt;
  c += (h(fract((gl_FragCoord.xy + time * 61.) * vec2(.07549, .05698)) * 37.) - .5) * .028 * (1. - c.g * .6);
  gl_FragColor = vec4(c, 1.);
}`;

const full = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false });
const even = (x) => Math.max(8, Math.round(x / 2) * 2), ramp = THREE.MathUtils.smoothstep;

/** A target of which a part is used. */
class Pic {
  constructor(w, h, o = {}) { this.W = w; this.H = h; this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, ...o }); this.s = new THREE.Vector2(1, 1); this.l = new THREE.Vector2(1, 1); this.use(w, h); }
  use(w, h) { w = Math.min(w, this.W); h = Math.min(h, this.H); this.w = w; this.h = h; this.rt.viewport.set(0, 0, w, h); this.rt.scissor.set(0, 0, w, h); this.rt.scissorTest = false; this.s.set(w / this.W, h / this.H); this.l.set(1 - 0.5 / w, 1 - 0.5 / h); return this; }
  get texture() { return this.rt.texture; }
  dispose() { this.rt.depthTexture?.dispose(); this.rt.dispose(); }
}

export function createPipeline(renderer, quality) {
  const v = (x) => ({ value: x }), v2 = () => v(new THREE.Vector2()), used = () => ({ sS: v(null), lS: v(null) });
  const fxMat = full(FX, {
    ...used(), tDepth: v(null), tShadow: v(null), uCau: WATER.uCau, uT: WATER.uT, iproj: v(new THREE.Matrix4()), cam: v(new THREE.Matrix4()), shadowM: v(new THREE.Matrix4()), eye: v(new THREE.Vector3()),
    beamCol: v(new THREE.Color()), lampCol: v(new THREE.Color()), beams: v(1), scale: v(500), floorY: v(-7), res: v2(), steps: v(28),
    lamp: v(Array.from({ length: MAX_LAMPS }, () => new THREE.Vector4())), nLamp: v(0),
    headP: v(Array.from({ length: MAX_HEAD }, () => new THREE.Vector3())), headD: v(Array.from({ length: MAX_HEAD }, () => new THREE.Vector3())), headI: v(0), nHead: v(0), aoR: v(1),
  });
  const blurMat = full(BLUR, { ...used(), sF: v(null), lF: v(null), t: v(null), tDepth: v(null), dir: v2(), iproj: v(new THREE.Matrix4()) });
  const compMat = full(COMP, { ...used(), sF: v(null), lF: v(null), tScene: v(null), tFx: v(null), tDepth: v(null), iproj: v(new THREE.Matrix4()), fxPx: v2() });
  const brightMat = full(BRIGHT, { ...used(), t: v(null), px: v2() }), spreadMat = full(SPREAD, { ...used(), t: v(null), dir: v2(), g: v(GAUSS[0]), n: v(3) });
  const toneMat = full(TONE, { ...used(), t: v(null), b0: v(null), b1: v(null), b2: v(null), b3: v(null), b4: v(null), sB: v(Array.from({ length: 5 }, () => new THREE.Vector2())), lB: v(Array.from({ length: 5 }, () => new THREE.Vector2())), exposure: v(1) });
  const edgeMat = full(EDGES, { ...used(), t: v(null), px: v2(), amt: v(1) }), finalMat = full(FINAL, { ...used(), t: v(null), time: v(0), amt: v(1), sharp: v(0), ratio: v(1), size: v2(), screen: v2() });
  const mats = [fxMat, blurMat, compMat, brightMat, spreadMat, toneMat, edgeMat, finalMat], quad = new FullScreenQuad(fxMat);
  const draw = (m, to, from) => { if (from) { m.uniforms.sS.value = from.s; m.uniforms.lS.value = from.l; } quad.material = m; renderer.setRenderTarget(to ? to.rt : null); quad.render(renderer); };

  let Q = QUALITY[quality], T = null, key = '';
  const size = new THREE.Vector2(), tmp = new THREE.Color(), white = new THREE.Color(1, 1, 1);
  // everything for this window and level; only a new window size or level makes it again
  function targets() {
    renderer.getDrawingBufferSize(size); const k = `${quality}${size.x}x${size.y}`; if (k === key) return T;
    free(); key = k;
    const { over } = drawing(quality, size.x, size.y), W = even(size.x * over), H = even(size.y * over), depth = new THREE.DepthTexture(W, H, THREE.FloatType); depth.minFilter = depth.magFilter = THREE.NearestFilter;
    const f = Math.min(0.5, Q.fx / W), m = Math.max(Q.mirror, 0.6), M = [even(W * m), even(H * m)], bh = Math.max(16, Math.min(810, Math.round(size.y * 0.75))); // the glow is as wide as it always was
    T = { over, W, H, f, bh, scene: new Pic(W, H, { depthBuffer: true, samples: Q.msaa, depthTexture: depth }), comp: new Pic(W, H), tone: new Pic(W, H, { type: THREE.UnsignedByteType }), soft: new Pic(W, H, { type: THREE.UnsignedByteType }), fx: new Pic(even(W * f), even(H * f)), tmp: new Pic(even(W * f), even(H * f)),
      mirror: new Pic(...M, { depthBuffer: true, resolveDepthBuffer: false, samples: Q.mirrorMsaa }), below: new Pic(...M, { depthBuffer: true, resolveDepthBuffer: false, samples: Q.mirrorMsaa }), glow: [] };
    for (let i = 0, w = Math.round((bh * size.x) / size.y), h = bh; i < 5; i++, w = Math.max(4, Math.round(w / 2)), h = Math.max(4, Math.round(h / 2))) T.glow.push([new Pic(w, h), new Pic(w, h)]);
    return T;
  }
  function free() { if (T) { for (const p of Object.values(T)) if (p instanceof Pic) p.dispose(); T.glow.flat().forEach((p) => p.dispose()); } T = null; key = ''; }

  return {
    scale: 1, // share of the full drawing size in use: may change with every picture
    aside: 0, // above 0: pictures are only measured, the screen keeps the last one
    get q() { return Q; },
    setQuality(q) { if (q !== quality) { quality = q; Q = QUALITY[q]; free(); } },
    targets, materials: mats,
    /** Points drawn for the whole window at the size in use. */
    get used() { const t = targets(); return [even(t.W * this.scale), even(t.H * this.scale)]; },
    /** rect: CSS pixels, top-left origin. world: { scene, surface, sun, look, lamps, heads } */
    render(world, camera, rect, time, small = 0) {
      const { scene, surface, sun, look } = world, dpr = renderer.getPixelRatio(), t = targets();
      const k = small || t.over * Math.min(1, this.scale), w = even(rect.w * dpr * k), h = even(rect.h * dpr * k), auto = renderer.autoClear, sc = renderer.getScissorTest();
      camera.updateMatrixWorld();
      aimStudio(camera, camera.position.y >= 0 ? look.rim * 0.4 : look.rim, look.fill, world.rimOffset); // in daylight above the water the bright hall does that
      renderer.setScissorTest(false);
      renderer.autoClear = true;
      const up = camera.position.y >= 0, m = up ? 0.6 : Q.mirror, P = t.scene.use(w, h), fine = Math.min(1, Math.max(0.5, h / (rect.h * dpr * 1.5)));
      world.beforeView?.(camera, P.h);
      surface.uniforms.res.value.set(P.w, P.h);
      surface.mirror(renderer, scene, camera, t.mirror.use(even(w * m), even(h * m)), t.below.use(even(w * m), even(h * m)), fine * m);
      WATER.uFine.value = fine;
      renderer.setRenderTarget(P.rt);
      renderer.render(scene, camera);
      renderer.autoClear = false;

      const U = fxMat.uniforms, F = t.fx.use(even(w * t.f), even(h * t.f)), F2 = t.tmp.use(F.w, F.h), depth = P.rt.depthTexture;
      U.tDepth.value = depth; U.iproj.value.copy(camera.projectionMatrixInverse); U.cam.value.copy(camera.matrixWorld); U.eye.value.setFromMatrixPosition(camera.matrixWorld);
      U.tShadow.value = sun.shadow.map?.texture ?? null; U.shadowM.value.copy(sun.shadow.matrix); U.steps.value = Q.steps;
      U.beamCol.value.setRGB(0.34, 0.78, 0.9).multiply(tmp.copy(sun.color).lerp(white, 0.45)).multiplyScalar(0.034 * look.sunI); U.beams.value = look.beams * (up ? 0 : 1); U.aoR.value = up ? 1.6 : 1;
      U.scale.value = camera.projectionMatrix.elements[5] * 0.5 * F.h; U.res.value.set(F.w, F.h);
      const n = Math.min(world.lamps.length, MAX_LAMPS); U.nLamp.value = look.lamps > 0.02 && !up ? n : 0;
      for (let i = 0; i < n; i++) U.lamp.value[i].set(world.lamps[i].x, world.lamps[i].y, world.lamps[i].z, look.lamps);
      U.lampCol.value.setRGB(...look.lampCol);
      const heads = world.heads || []; U.nHead.value = look.headlight > 0 ? Math.min(heads.length, MAX_HEAD) : 0; U.headI.value = look.headlight;
      for (let i = 0; i < U.nHead.value; i++) { U.headP.value[i].copy(heads[i].p); U.headD.value[i].copy(heads[i].d); }
      draw(fxMat, F, P);
      const B = blurMat.uniforms; B.tDepth.value = depth; B.iproj.value.copy(camera.projectionMatrixInverse); B.sF.value = F.s; B.lF.value = F.l;
      B.t.value = F.texture; B.dir.value.set(1 / F.w, 0); draw(blurMat, F2, P);
      B.t.value = F2.texture; B.dir.value.set(0, 1 / F.h); draw(blurMat, F, P);
      const C = compMat.uniforms, O = t.comp.use(w, h);
      C.tScene.value = P.texture; C.tFx.value = F.texture; C.tDepth.value = depth; C.iproj.value.copy(camera.projectionMatrixInverse); C.fxPx.value.set(1 / F.w, 1 / F.h); C.sF.value = F.s; C.lF.value = F.l;
      draw(compMat, O, P);

      // bloom has its own fixed size, so the glow is equally wide at every drawing size
      const N = toneMat.uniforms; let gh = Math.max(8, Math.round((t.bh * rect.h * dpr) / size.y)), gw = Math.max(8, Math.round((gh * rect.w) / rect.h)), src = t.glow[0][0].use(gw, gh);
      brightMat.uniforms.t.value = O.texture; brightMat.uniforms.px.value.set(1 / gw, 1 / gh); draw(brightMat, src, O);
      for (let i = 0; i < 5; i++) {
        const [a, b] = t.glow[i], G = spreadMat.uniforms, first = i === 0 ? t.glow[0] : null; if (!first) a.use(gw, gh); b.use(gw, gh); G.g.value = GAUSS[i]; G.n.value = KERNEL[i];
        G.t.value = src.texture; G.dir.value.set(1 / gw, 0); draw(spreadMat, first ? b : a, src);
        G.t.value = (first ? b : a).texture; G.dir.value.set(0, 1 / gh); draw(spreadMat, first ? a : b, first ? b : a);
        src = first ? a : b; N[`b${i}`].value = src.texture; N.sB.value[i].copy(src.s); N.lB.value[i].copy(src.l); gw = Math.max(4, Math.round(gw / 2)); gh = Math.max(4, Math.round(gh / 2));
      }
      let D = t.tone.use(w, h); N.t.value = O.texture; N.exposure.value = look.exposure * (up ? look.airExposure ?? 1 : 1); draw(toneMat, D, O);

      const E = finalMat.uniforms, sw = rect.w * dpr, sh = rect.h * dpr, ratio = D.h / sh, edges = 1 - ramp(ratio, 1.2, 1.5);
      if (edges > 0) { const X = edgeMat.uniforms; X.t.value = D.texture; X.px.value.set(1 / D.w, 1 / D.h); X.amt.value = edges; draw(edgeMat, t.soft.use(w, h), D); D = t.soft; }
      E.t.value = D.texture; E.time.value = time % 10; E.size.value.set(D.w, D.h); E.screen.value.set(sw, sh); E.ratio.value = ratio; E.sharp.value = (0.045 + 0.115 * (1 - ramp(ratio, 0.55, 1))) * (1 - ramp(ratio, 1.05, 1.5)); E.sS.value = D.s; E.lS.value = D.l;
      if (this.aside > 0) { draw(finalMat, (D === t.soft ? t.tone : t.soft).use(Math.min(sw, t.W), Math.min(sh, t.H)), D); renderer.setScissorTest(sc); renderer.autoClear = auto; return; }
      renderer.setRenderTarget(null); renderer.getSize(tmp2);
      const y = tmp2.y - rect.y - rect.h;
      renderer.setViewport(rect.x, y, rect.w, rect.h); renderer.setScissor(rect.x, y, rect.w, rect.h); renderer.setScissorTest(true);
      quad.material = finalMat; quad.render(renderer);
      renderer.setScissorTest(sc);
      renderer.autoClear = auto;
    },
    dispose() { free(); mats.forEach((m) => m.dispose()); quad.dispose(); },
  };
}
const tmp2 = new THREE.Vector2();
