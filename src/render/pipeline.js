// The picture, per split-screen view:
//   1. mirror pass (pool reflected in the underside of the surface)
//   2. the scene in linear HDR with MSAA and a depth texture, supersampled
//   3. half-resolution effects: ray-marched light shafts (caustics + sun
//      shadow + lamps + headlights) and ambient occlusion, then a depth-aware blur
//   4. composite, bloom (the website's settings), ACES, the website's lens grade

import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { WATER, GLSL_WATER, aimStudio } from './water.js';
import { QUALITY } from './looks.js';

const VS = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const MAX_LAMPS = 12, MAX_HEAD = 4;

const FX = /* glsl */`
varying vec2 u;
uniform highp sampler2D tDepth, tShadow; uniform highp sampler2DArray uCau;
uniform mat4 iproj, cam, shadowM; uniform vec3 eye, beamCol, lampCol; uniform float aoR, uT, beams, scale, floorY;
uniform vec2 res; uniform vec4 lamp[${MAX_LAMPS}]; uniform int nLamp;
uniform vec3 headP[${MAX_HEAD}], headD[${MAX_HEAD}]; uniform float headI; uniform int nHead;
#include <packing>
${GLSL_WATER}
vec3 viewAt(vec2 p) { vec4 q = iproj * vec4(p * 2. - 1., textureLod(tDepth, p, 0.).r * 2. - 1., 1.); return q.xyz / q.w; }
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
#if STEPS > 0
  float t0 = 0., t1 = min(L, 22.);
  if (eye.y > 0.) t0 = rd.y < 0. ? eye.y / -rd.y : 1e3;
  if (rd.y > 0. && eye.y < 0.) t1 = min(t1, -eye.y / rd.y);
  if (t1 > t0) {
    float dt = (t1 - t0) / float(STEPS), s = 0.; vec3 hs = vec3(0.);
    for (int i = 0; i < STEPS; i++) {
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
#endif
  // glow around the wall lamps: exact integral of 1/d^2 along the ray
  for (int k = 0; k < ${MAX_LAMPS}; k++) { if (k >= nLamp) break;
    vec3 q = eye - lamp[k].xyz; float b = dot(rd, q), c = dot(q, q), h = sqrt(max(c - b * b, 1e-3));
    float I = (atan((min(L, 40.) + b) / h) - atan(b / h)) / h;
    vol += lampCol * lamp[k].w * I * .035 * exp(-max(-b, 0.) * .06); }
  float ao = 1.;
#ifdef AO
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
  ao = mix(1., 1. - occ / 6. * .92, exp(-L * .07 / aoR));
#endif
  gl_FragColor = vec4(min(vol, vec3(8.)), ao);
}`;

const BLUR = /* glsl */`varying vec2 u; uniform sampler2D t; uniform highp sampler2D tDepth; uniform vec2 dir; uniform mat4 iproj;
float z(vec2 p) { vec4 q = iproj * vec4(p * 2. - 1., textureLod(tDepth, p, 0.).r * 2. - 1., 1.); return -q.z / q.w; }
void main(){ float c = z(u); vec4 s = texture2D(t, u) * .2; float w = .2;
  for (int i = 1; i <= 4; i++) { float g = exp(-float(i * i) * .11) * .2;
    for (int k = -1; k <= 1; k += 2) { vec2 p = u + dir * float(i * k); float q = g * exp(-abs(z(p) - c) * 14. / (c * .35 + .4)); s += texture2D(t, p) * q; w += q; } }
  gl_FragColor = s / w; }`;

const COMP = /* glsl */`varying vec2 u; uniform sampler2D tScene, tFx; uniform highp sampler2D tDepth; uniform mat4 iproj; uniform vec2 fxPx; uniform float fx, time, wobble;
float z(vec2 p) { vec4 q = iproj * vec4(p * 2. - 1., textureLod(tDepth, p, 0.).r * 2. - 1., 1.); return -q.z / q.w; }
void main(){
  vec3 c = texture2D(tScene, u).rgb;
  if (!(c.r < 1e4) || !(c.g < 1e4) || !(c.b < 1e4)) c = vec3(0.); // a bad pixel must not reach the bloom
  c = clamp(c, 0., 40.);
  if (fx > .5) {
    // joint bilateral upsample of the half-resolution effects
    float d = z(u); vec4 s = vec4(0.); float w = 0.;
    for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) { vec2 p = u + (vec2(x, y) - .5) * fxPx; float k = 1. / (.002 + abs(z(p) - d) / (d + .1)); s += texture2D(tFx, p) * k; w += k; }
    s /= w; c = c * s.a + s.rgb;
  }
  gl_FragColor = vec4(c, 1.);
}`;

const FINAL = /* glsl */`varying vec2 u; uniform sampler2D t; uniform float time, amt;
float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main(){
  vec2 d = u - .5; float r = dot(d, d);
  gl_FragColor = vec4(texture2D(t, u + d * r * .006 * amt).r, texture2D(t, u).g, texture2D(t, u - d * r * .006 * amt).b, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  vec3 c = gl_FragColor.rgb;
  c *= 1. - r * .56 * amt;
  c += (h(fract((gl_FragCoord.xy + time * 61.) * vec2(.07549, .05698)) * 37.) - .5) * .028 * (1. - c.g * .6);
  gl_FragColor = vec4(c, 1.);
}`;

const full = (fragmentShader, uniforms, defines = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false });

export function createPipeline(renderer, quality) {
  const Q = QUALITY[quality];
  const v = (x) => ({ value: x });
  const fxMat = full(FX, {
    tDepth: v(null), tShadow: v(null), uCau: WATER.uCau, uT: WATER.uT, iproj: v(new THREE.Matrix4()), cam: v(new THREE.Matrix4()), shadowM: v(new THREE.Matrix4()), eye: v(new THREE.Vector3()),
    beamCol: v(new THREE.Color()), lampCol: v(new THREE.Color()), beams: v(1), scale: v(500), floorY: v(-7), res: v(new THREE.Vector2()),
    lamp: v(Array.from({ length: MAX_LAMPS }, () => new THREE.Vector4())), nLamp: v(0),
    headP: v(Array.from({ length: MAX_HEAD }, () => new THREE.Vector3())), headD: v(Array.from({ length: MAX_HEAD }, () => new THREE.Vector3())), headI: v(0), nHead: v(0), aoR: v(1),
  }, { STEPS: Q.steps, ...(Q.ao ? { AO: 1 } : {}) });
  const blurMat = full(BLUR, { t: v(null), tDepth: v(null), dir: v(new THREE.Vector2()), iproj: v(new THREE.Matrix4()) });
  const compMat = full(COMP, { tScene: v(null), tFx: v(null), tDepth: v(null), iproj: v(new THREE.Matrix4()), fxPx: v(new THREE.Vector2()), fx: v(0), time: WATER.uT, wobble: v(0) });
  const finalMat = full(FINAL, { t: v(null), time: v(0), amt: v(1) });
  finalMat.toneMapped = true;
  const quad = new FullScreenQuad(fxMat);
  const draw = (m, rt) => { quad.material = m; renderer.setRenderTarget(rt); quad.render(renderer); };

  const sets = new Map();
  let scale = 1; // dynamic resolution
  const half = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  function targets(w, h) {
    const key = w * 1e5 + h;
    let s = sets.get(key);
    if (s) return s;
    if (sets.size >= 3) { sets.forEach(freeSet); sets.clear(); }
    const depth = new THREE.DepthTexture(w, h, THREE.FloatType);
    depth.minFilter = depth.magFilter = THREE.NearestFilter;
    const hw = Math.max(8, w >> 1), hh = Math.max(8, h >> 1);
    s = { w, h, hw, hh, scene: new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: Q.msaa, depthTexture: depth }), fx: new THREE.WebGLRenderTarget(hw, hh, half), tmp: new THREE.WebGLRenderTarget(hw, hh, half), comp: new THREE.WebGLRenderTarget(w, h, half), bloom: new UnrealBloomPass(new THREE.Vector2(w, h), 0.32, 0.75, 0.82) };
    s.bloom.setSize(w, h);
    sets.set(key, s);
    return s;
  }
  function freeSet(s) { s.scene.depthTexture.dispose(); s.scene.dispose(); s.fx.dispose(); s.tmp.dispose(); s.comp.dispose(); s.bloom.dispose(); }

  const size = new THREE.Vector2(), tmp = new THREE.Color(), white = new THREE.Color(1, 1, 1);
  return {
    q: Q,
    get scale() { return scale; },
    setScale(k) { if (Math.abs(k - scale) > 0.01) { scale = k; sets.forEach(freeSet); sets.clear(); } },
    /** rect: CSS pixels, top-left origin. world: { scene, surface, sun, look, lamps, heads } */
    render(world, camera, rect, time) {
      const { scene, surface, sun, look } = world, dpr = renderer.getPixelRatio();
      renderer.getSize(size);
      const k = Math.min(Q.ss * scale, Q.maxW / (size.x * dpr)) * dpr;
      const w = Math.max(16, Math.round(rect.w * k)), h = Math.max(16, Math.round(rect.h * k));
      const T = targets(w, h), auto = renderer.autoClear, sc = renderer.getScissorTest();
      camera.updateMatrixWorld();
      aimStudio(camera, look.rim, look.fill, world.rimOffset);
      renderer.setScissorTest(false);
      renderer.autoClear = true;
      world.beforeView?.(camera, h);
      const up = camera.position.y >= 0; surface.uniforms.res.value.set(w, h);
      if (Q.mirror > 0) surface.mirror(renderer, scene, camera, Math.round(w * (up ? Math.max(Q.mirror, 0.6) : Q.mirror)), Math.round(h * (up ? Math.max(Q.mirror, 0.6) : Q.mirror)), Q.mirrorMsaa);
      else surface.uniforms.hasMirror.value = 0;
      renderer.setRenderTarget(T.scene);
      renderer.render(scene, camera);
      renderer.autoClear = false;

      const fxOn = Q.steps > 0 || Q.ao;
      if (fxOn) {
        const U = fxMat.uniforms;
        U.tDepth.value = T.scene.depthTexture; U.iproj.value.copy(camera.projectionMatrixInverse); U.cam.value.copy(camera.matrixWorld); U.eye.value.setFromMatrixPosition(camera.matrixWorld);
        U.tShadow.value = sun.shadow.map?.texture ?? null; U.shadowM.value.copy(sun.shadow.matrix);
        U.beamCol.value.setRGB(0.34, 0.78, 0.9).multiply(tmp.copy(sun.color).lerp(white, 0.45)).multiplyScalar(0.034 * look.sunI); U.beams.value = look.beams * (up ? 0 : 1); U.aoR.value = up ? 2.2 : 1;
        U.scale.value = camera.projectionMatrix.elements[5] * 0.5 * T.hh; U.res.value.set(T.hw, T.hh);
        const n = Math.min(world.lamps.length, MAX_LAMPS); U.nLamp.value = look.lamps > 0.02 && !up ? n : 0;
        for (let i = 0; i < n; i++) U.lamp.value[i].set(world.lamps[i].x, world.lamps[i].y, world.lamps[i].z, look.lamps);
        U.lampCol.value.setRGB(...look.lampCol);
        const heads = world.heads || []; U.nHead.value = look.headlight > 0 ? Math.min(heads.length, MAX_HEAD) : 0; U.headI.value = look.headlight;
        for (let i = 0; i < U.nHead.value; i++) { U.headP.value[i].copy(heads[i].p); U.headD.value[i].copy(heads[i].d); }
        draw(fxMat, T.fx);
        const B = blurMat.uniforms;
        B.tDepth.value = T.scene.depthTexture; B.iproj.value.copy(camera.projectionMatrixInverse);
        B.t.value = T.fx.texture; B.dir.value.set(1 / T.hw, 0); draw(blurMat, T.tmp);
        B.t.value = T.tmp.texture; B.dir.value.set(0, 1 / T.hh); draw(blurMat, T.fx);
      }
      const C = compMat.uniforms;
      C.tScene.value = T.scene.texture; C.tFx.value = T.fx.texture; C.tDepth.value = T.scene.depthTexture; C.iproj.value.copy(camera.projectionMatrixInverse); C.fxPx.value.set(1 / T.hw, 1 / T.hh); C.fx.value = fxOn ? 1 : 0;
      draw(compMat, T.comp);
      T.bloom.render(renderer, null, T.comp, 0, false);

      renderer.toneMappingExposure = look.exposure * (up ? look.airExposure ?? 1 : 1);
      finalMat.uniforms.t.value = T.comp.texture; finalMat.uniforms.time.value = time % 10;
      renderer.setRenderTarget(null);
      const y = size.y - rect.y - rect.h;
      renderer.setViewport(rect.x, y, rect.w, rect.h); renderer.setScissor(rect.x, y, rect.w, rect.h); renderer.setScissorTest(true);
      quad.material = finalMat; quad.render(renderer);
      renderer.setScissorTest(sc);
      renderer.autoClear = auto;
    },
    dispose() { sets.forEach(freeSet); sets.clear(); fxMat.dispose(); blurMat.dispose(); compMat.dispose(); finalMat.dispose(); quad.dispose(); },
  };
}
