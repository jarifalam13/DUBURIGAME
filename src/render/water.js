// What the water does to light, shared by every material in the pool:
//  - absorption (red goes first) and in-scatter along the wet part of each view ray
//  - caustics: the website's 48-frame light atlas, projected along the sun
//  - loss of red and brightness with depth
//  - the website's rim + fill lights, applied to the vehicles only
// Importing this file replaces three's fog shader chunks, so import it before
// any material is compiled.

import * as THREE from 'three';
import { image } from '../files.js';
import causticsUrl from '../../assets/caustics.webp';

export const SUN = new THREE.Vector3(0.3, 0.9, 0.26).normalize();
const v3 = (v) => `vec3(${v.x.toFixed(5)},${v.y.toFixed(5)},${v.z.toFixed(5)})`;

// uniforms every lit material shares
export const WATER = {
  uCau: { value: null },
  uT: { value: 0 },
  uK: { value: 1 }, // caustic strength
  uFine: { value: 1 }, // below 1: keep the caustic lines crisp although fewer points are drawn
  uDepthLoss: { value: new THREE.Vector3(0.062, 0.022, 0.015) }, // per metre of depth
  uRimDir: { value: new THREE.Vector3(0, 0.4, -1) }, uRimCol: { value: new THREE.Color() },
  uFillDir: { value: new THREE.Vector3(1, 0.1, 0) }, uFillCol: { value: new THREE.Color() },
};

// ---------------------------------------------------------------- GLSL

export const GLSL_WATER = /* glsl */`
#ifndef WATER_FN
#define WATER_FN
const vec3 SUN = ${v3(SUN)};
const vec3 W_ABS = vec3(.112, .030, .018);
// colour of the water itself, seen along direction d
vec3 waterGlow(vec3 d, vec3 base) {
  float s = max(dot(d, SUN), 0.);
  return base * (mix(.40, 1.10, smoothstep(-.6, .35, d.y)) + vec3(1.5, 1.05, .95) * (pow(s, 7.) * .55 + pow(s, 40.) * .8));
}
// share of the segment a -> b (heights) that is under water
float wetPart(float a, float b) {
  if (a <= 0. && b <= 0.) return 1.;
  if (a > 0. && b > 0.) return 0.;
  return a < 0. ? -a / (b - a) : -b / (a - b);
}
#endif`;

export const GLSL_CAUSTIC = /* glsl */`
uniform highp sampler2DArray uCau; uniform float uT, uK, uFine;
float cauFrame(vec2 p, float ph, vec2 gx, vec2 gy) {
  float f = mod(uT * 11. + ph, 48.), i = floor(f);
  float a = textureGrad(uCau, vec3(p, i), gx, gy).r, b = textureGrad(uCau, vec3(p, mod(i + 1., 48.)), gx, gy).r;
  a = mix(a, b, f - i);
  return a * a * 7.;
}
vec2 fat(vec2 g, float m) { return g * max(1., m / max(length(g), 1e-7)); } // footprint of at least m
vec2 cauPlane(vec3 w) { return w.xz - SUN.xz / SUN.y * w.y; }
// gx, gy: how the place changes from one point of the picture to the next (worked out outside of any branch)
float caustic(vec3 w, vec2 gx, vec2 gy, float blur) {
  vec2 p = cauPlane(w);
  float m = exp2(blur) / 256., f = mix(uFine, 1., smoothstep(1., 4., max(length(gx), length(gy)) * 133.)); gx *= f; gy *= f; // crisp nearby; far away that would only glitter
  mat2 R = mat2(.77, .64, -.64, .77);
  return cauFrame(p * .52, 0., fat(gx * .52, m), fat(gy * .52, m)) * .62
       + cauFrame(R * p * .345 + .37, 19., fat(R * gx * .345, m), fat(R * gy * .345, m)) * .5;
}`;

// ---- three's light loop, with the same result for less work: the sun's shadow is kept for
// the caustics; the lamps (none of them throws a shadow) are one real loop instead of a copy
// of the code for each, and a lamp that does not reach this point is left out.
{ const L = THREE.ShaderChunk.lights_fragment_begin, a = L.indexOf('#if ( NUM_SPOT_LIGHTS > 0 )'), b = L.indexOf('#if ( NUM_DIR_LIGHTS > 0 )'), sun = /directLight\.color \*= \( directLight\.visible && receiveShadow \) \? (getShadow\( directionalShadowMap[^;]*) : 1\.0;/;
  if (a < 0 || b < a || !sun.test(L)) throw new Error('three.js changed its light loop');
  THREE.ShaderChunk.lights_fragment_begin = `float sunShade = 1.;
${L.slice(0, a)}#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )
  for ( int i = 0; i < NUM_SPOT_LIGHTS; i ++ ) {
    vec3 toLamp = spotLights[ i ].position - geometryPosition; // out of reach or behind this face: nothing to work out
    if ( dot( toLamp, toLamp ) > spotLights[ i ].distance * spotLights[ i ].distance || dot( toLamp, geometryNormal ) <= 0. ) continue;
    getSpotLightInfo( spotLights[ i ], geometryPosition, directLight );
    if ( directLight.visible ) RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  }
#endif
${L.slice(b)}`.replace(sun, 'if ( receiveShadow ) sunShade = $1; directLight.color *= sunShade;'); }

// ---- three's fog, replaced by water. fogDensity < 0 marks the mirror pass:
// the whole path is under water then (the ray folds at the surface).
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vFogW;\n#endif';
THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vFogW = transpose(mat3(viewMatrix)) * (mvPosition.xyz - viewMatrix[3].xyz);\n#endif';
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
 uniform vec3 fogColor; varying vec3 vFogW; uniform float fogDensity;
 ${GLSL_WATER}
#endif`;
THREE.ShaderChunk.fog_fragment = /* glsl */`#ifdef USE_FOG
 { vec3 fd = vFogW - cameraPosition; float L = length(fd);
   float wet = fogDensity < 0. ? L : fogDensity == 0. ? 0. : L * wetPart(cameraPosition.y, vFogW.y);
   gl_FragColor.rgb = clamp(gl_FragColor.rgb, vec3(0.), vec3(24.)) * exp(-wet * W_ABS);
   #ifdef FOG_ADDITIVE
    gl_FragColor.rgb *= exp(-wet * abs(fogDensity));
   #else
    float haze = exp(-wet * abs(fogDensity));
    gl_FragColor.rgb = gl_FragColor.rgb * haze + waterGlow(fd / max(L, 1e-4), fogColor) * (1. - haze);
   #endif
 }
#endif`;

/**
 * Patch a MeshStandard / MeshPhysical material for the pool.
 * caustics: strength, lod: blur, rim: website rim lights, glsl: extra hooks
 * ({ pars, color, rough, normal, post }) used by the tile shader.
 */
export function lit(mat, { caustics = 1, lod = 0, rim = false, glsl = null, uniforms = null } = {}) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, WATER, uniforms || {});
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvWP = transpose(mat3(viewMatrix)) * (mvPosition.xyz - viewMatrix[3].xyz);');
    let f = s.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vWP;
uniform vec3 uDepthLoss, uRimDir, uRimCol, uFillDir, uFillCol;
${GLSL_WATER}
${GLSL_CAUSTIC}
${glsl?.pars || ''}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{
  vec3 nW = inverseTransformDirection(normal, viewMatrix);
  float under = step(vWP.y, 0.);
  vec2 gcx = dFdx(cauPlane(vWP)), gcy = dFdy(cauPlane(vWP));
  ${caustics > 0 ? `
  float cl = max(dot(nW, SUN), 0.);
  float c = cl <= 0. || under <= 0. ? 0. : caustic(vWP, gcx, gcy, ${lod.toFixed(1)}) * cl * uK * sunShade * under * ${caustics.toFixed(2)};
  reflectedLight.directDiffuse += material.diffuseColor * vec3(.80, 1., 1.) * c;
  reflectedLight.directSpecular += material.specularColor * vec3(.80, 1., 1.) * c * .22;` : ''}
  vec3 loss = exp(min(vWP.y, 0.) * uDepthLoss);
  reflectedLight.directDiffuse *= loss; reflectedLight.directSpecular *= loss;
  reflectedLight.indirectDiffuse *= loss; reflectedLight.indirectSpecular *= mix(vec3(1.), loss, .5);
  ${rim ? `
  directLight.visible = true;
  directLight.direction = normalize((viewMatrix * vec4(uRimDir, 0.)).xyz); directLight.color = uRimCol;
  RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  directLight.direction = normalize((viewMatrix * vec4(uFillDir, 0.)).xyz); directLight.color = uFillCol;
  RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);` : ''}
  if (vWP.y > 0.) { reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(.45)); reflectedLight.indirectSpecular = min(reflectedLight.indirectSpecular, vec3(.45)); } // in the air metal may glint, not glare
  ${glsl?.post || ''}
}`);
    if (glsl?.color) f = f.replace('#include <color_fragment>', `#include <color_fragment>\n${glsl.color}`);
    if (glsl?.rough) f = f.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${glsl.rough}`);
    if (glsl?.normal) f = f.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${glsl.normal}`);
    s.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => `lit${caustics}|${lod}|${rim}|${glsl?.key || ''}`;
  return mat;
}

// ---------------------------------------------------------------- caustic atlas

export async function loadCaustics() {
  if (WATER.uCau.value) return;
  const im = await image(causticsUrl), c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d', { willReadFrequently: true }), data = new Uint8Array(65536 * 48);
  for (let k = 0; k < 48; k++) {
    g.drawImage(im, -(k % 8) * 256, -(k >> 3) * 256);
    const px = g.getImageData(0, 0, 256, 256).data;
    for (let i = 0; i < 65536; i++) data[k * 65536 + i] = px[i * 4];
  }
  const t = new THREE.DataArrayTexture(data, 256, 256, 48);
  t.format = THREE.RedFormat; t.type = THREE.UnsignedByteType;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 16; t.needsUpdate = true;
  WATER.uCau.value = t;
}

// ---------------------------------------------------------------- studio reflections
// The website's environment: dark water below, soft light above, and light
// cards that draw the long highlights on the metal.

export function studioEnvironment(renderer, { floor = 0.35, tint = [1, 1, 1] } = {}) {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(30, 32, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: { fl: { value: floor }, tint: { value: new THREE.Color(...tint) } },
    vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 p; uniform float fl; uniform vec3 tint;
      void main(){ float y = p.y; vec3 c = mix(vec3(.004,.012,.018), vec3(.05,.17,.22), smoothstep(-.5,.5,y));
        c += vec3(.55,.92,1.) * pow(max(y,0.),3.) * 1.1;
        c += vec3(.10,.30,.34) * fl * smoothstep(-.1,-.9,y);   // light coming back up from the white floor
        c += vec3(.055,.21,.255) * fl * smoothstep(-.35,.2,y) * smoothstep(1.,.35,y); // and off the walls and the mirrored surface
        gl_FragColor = vec4(c * tint, 1.); }`,
  })));
  const card = (w, h, x, y, z, k, col = 13627391) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  card(9, 9, 5, 19, 3, 10); card(3, 16, -20, 5, 4, 3.2); card(2, 15, 20, 3, -6, 2.6); card(12, 1.2, 0, 7, 21, 2.2);
  // windows of the hall, low over the water: they slide along the metal when a vehicle turns
  for (let i = 0; i < 6; i++) { const a = i * 1.047 + 0.4; card(2.6, 5, Math.cos(a) * 21, 9 + (i % 2) * 2, Math.sin(a) * 21, 3.4); }
  const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromScene(s, 0.02);
  pm.dispose();
  s.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  return rt;
}

// the rim and fill lights sit behind and beside the vehicle as the camera sees it
const _d = new THREE.Vector3();
export function aimStudio(camera, rim, fill, off = 2.55) {
  camera.getWorldDirection(_d);
  if (Math.abs(_d.y) > 0.97) _d.set(0, 1, 0).applyQuaternion(camera.quaternion);
  const a = Math.atan2(-_d.x, -_d.z);
  WATER.uRimDir.value.set(Math.sin(a + off) * 15, 6.5, Math.cos(a + off) * 15).normalize();
  WATER.uFillDir.value.set(Math.sin(a - 0.95) * 12, 1.5, Math.cos(a - 0.95) * 12).normalize();
  WATER.uRimCol.value.setHex(9428213).multiplyScalar(rim);
  WATER.uFillCol.value.setHex(16769725).multiplyScalar(fill);
}
