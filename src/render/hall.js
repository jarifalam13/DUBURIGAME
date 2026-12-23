// The indoor aquatics hall around the pool: wet deck tiles, glazed roof on
// white trusses, window wall, seating, team area. It is seen directly in the
// opening scene and whenever a camera is above the water, and through the
// moving surface (as a live reflection map) from below.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SUN } from './water.js';
import { crate, chair, bottle, coil, place } from './props.js';

const PI = Math.PI, DECK = 0.3;
export const HALL = { x: 20, y: 11, z: 33, cy: 1.4 }; // inside half width, eaves height, half length; cy = height of the reflection map
const v3 = (v) => `vec3(${v.x.toFixed(5)},${v.y.toFixed(5)},${v.z.toFixed(5)})`;

export const DRY = { uAmb: { value: new THREE.Vector3(1, 1, 1) }, uSunK: { value: new THREE.Vector3(1, 1, 1) }, uWin: { value: new THREE.Vector3(1, 1, 1) }, uStrip: { value: new THREE.Vector3(1, 1, 1) }, uPool: { value: new THREE.Vector3(1, 1, 1) } };

// sunlight falls through the roof glazing: a band down the middle, cut by the trusses
const SKY_MASK = `
const vec3 SUND = ${v3(SUN)};
float skylight(vec3 w) {
  vec2 p = w.xz + SUND.xz / SUND.y * (${HALL.y.toFixed(1)} - w.y); float s = .05 + .012 * (${HALL.y.toFixed(1)} - w.y);
  float band = smoothstep(-13.2 - s, -13.2 + s, p.x) * smoothstep(13.2 + s, 13.2 - s, p.x);
  float tr = abs(mod(p.y + 2.75, 5.5) - 2.75), pu = abs(mod(p.x + 1.1, 2.2) - 1.1);
  return band * smoothstep(.16, .16 + 2. * s, tr) * mix(.72, 1., smoothstep(.05, .05 + 2. * s, pu));
}`;

// Large soft lights: the window wall on the east side and the lamp rows overhead.
// skin lets a little red light through where it turns away from them.
const SOFT = (skin) => `vec3 nW = inverseTransformDirection(normal, viewMatrix), vW = inverseTransformDirection(geometryViewDir, viewMatrix);
  float far = exp(-(20. - vDW.x) * .028); vec3 L1 = normalize(vec3(1., .22, .05)), L2 = vec3(0., 1., 0.);
  float d1 = dot(nW, L1), d2 = nW.y;
  ${skin ? 'vec3 k1 = max(vec3(0.), (vec3(d1) + vec3(.52, .28, .20)) / vec3(1.52, 1.28, 1.20)), k2 = max(vec3(0.), (vec3(d2) + vec3(.75, .55, .48)) / vec3(1.75, 1.55, 1.48));' : 'vec3 k1 = vec3(max(0., d1 * .84 + .16)), k2 = vec3(max(0., d2 * .7 + .3));'}
  reflectedLight.directDiffuse += BRDF_Lambert(material.diffuseColor) * (uWin * far * k1 + uStrip * k2 + uPool * (.55 - .45 * nW.y) * exp(-max(max(abs(vDW.x) - 12.5, abs(vDW.z) - 25.), 0.) * .55 - max(vDW.y, 0.) * .30));
  ${skin ? '// a film crew would hold a white board in front of a face: soft light from where one looks, less of it on fair skin\n  float lightSkin = smoothstep(.10, .38, dot(material.diffuseColor, vec3(.3, .6, .1)));\n  reflectedLight.directDiffuse = reflectedLight.directDiffuse * mix(1.25, .92, lightSkin) + BRDF_Lambert(material.diffuseColor) * (uAmb * 4.2 + uStrip * .5) * mix(1.05, .22, lightSkin) * vec3(1.06, 1., .95) * (.45 + .55 * max(dot(nW, vW), 0.));' : ''}
  vec3 h = normalize(L1 + vW); float fr = pow(1. - clamp(dot(nW, vW), 0., 1.), 4.), g = max(material.roughness, .12);
  reflectedLight.directSpecular += uWin * far * (material.specularColor + (1. - material.specularColor) * fr * .35) * pow(max(dot(nW, h), 0.), 2. / (g * g * g + .004)) * (.22 / (g + .08)) * step(0., d1 + .3);${skin ? '\n  reflectedLight.directDiffuse /= 1. + reflectedLight.directDiffuse * .75; reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(.30)); // no glints in the small folds of a face, which are too fine for the shadow' : ''}`;

/** Patch a standard material for the dry side: hall ambience and skylight sun. */
export function dry(mat, glsl = {}) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, DRY, glsl.uniforms || {});
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDW;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvDW = transpose(mat3(viewMatrix)) * (mvPosition.xyz - viewMatrix[3].xyz);');
    if (glsl.vert) s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${glsl.vert.pars}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${glsl.vert.main}`);
    let f = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vDW; uniform vec3 uAmb, uWin, uStrip, uPool; uniform vec3 uSunK;\n${SKY_MASK}\n${glsl.pars || ''}`)
      .replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\nirradiance = uAmb * (.74 + .26 * inverseTransformDirection(geometryNormal, viewMatrix).y);')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n{ vec3 k = skylight(vDW) * uSunK; reflectedLight.directDiffuse *= k; reflectedLight.directSpecular *= k; ${glsl.soft === false ? '' : SOFT(glsl.skin)}\n${glsl.post || ''} }`);
    if (glsl.color) f = f.replace('#include <color_fragment>', `#include <color_fragment>\n${glsl.color}`);
    if (glsl.rough) f = f.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${glsl.rough}`);
    if (glsl.normal) f = f.replace('#include <normal_fragment_maps>', glsl.normal);
    s.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => `dry${glsl.key || ''}${glsl.skin ? 's' : ''}`;
  return mat;
}

const NOISE = `float dh(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float dn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(dh(i), dh(i + vec2(1,0)), f.x), mix(dh(i + vec2(0,1)), dh(i + 1.), f.x), f.y); }`;

// deck: small anti-slip tiles, puddles near the edge
const deckMat = () => dry(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }), {
  key: 'deck', pars: `${NOISE} float wetness;`,
  color: `{ vec2 q = vDW.xz / .15, f = abs(fract(q) - .5), a = fwidth(q); float m = max(a.x, a.y), far = smoothstep(.3, 1., m);
    float gr = mix(1. - smoothstep(.02, .02 + max(m, .02), min(.5 - f.x, .5 - f.y)), .1, far), r = mix(dh(floor(q)), .5, far);
    float edge = max(abs(vDW.x) - 12.5, abs(vDW.z) - 25.); float n = dn(vDW.xz * .9) * .6 + dn(vDW.xz * 2.7 + 5.) * .3 + dn(vDW.xz * 9.) * .1;
    wetness = smoothstep(.40, .60, n + .36 * exp(-max(edge, 0.) * .55) - .03);
    vec3 c = vec3(.31, .303, .285) * (.93 + .14 * r) * (.92 + .16 * dn(vDW.xz * .35)); c = mix(c, vec3(.27, .265, .25), gr * .8);
    if (edge < .34) { vec2 t = floor(vDW.xz / .15); c = mix(vec3(.62, .67, .68), vec3(.012, .06, .2), step(edge, .16) * step(.03, edge)) * (.95 + .1 * r) * (1. - gr * .5); }
    diffuseColor.rgb = c * mix(1., .58, wetness); }`,
  rough: 'roughnessFactor = mix(.62, .07, wetness);',
});
const wallMat = () => dry(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 }), {
  key: 'wall', pars: NOISE,
  color: `{ vec2 u = abs(vNormal.x) > 2. ? vDW.zy : vec2(vDW.x + vDW.z, vDW.y); vec2 q = u / vec2(.3, .15), f = abs(fract(q) - .5), a = fwidth(q); float m = max(a.x, a.y);
    float gr = mix(1. - smoothstep(.012, .012 + max(m, .02), min(.5 - f.x, .5 - f.y)), .06, smoothstep(.3, 1., m)); float low = step(vDW.y, 3.3);
    vec3 tile = mix(vec3(.60, .66, .67), vec3(.02, .13, .30), step(2.55, vDW.y) * step(vDW.y, 2.85)); tile = mix(tile, tile * .74, gr);
    diffuseColor.rgb = mix(vec3(.62, .635, .625) * (.95 + .07 * dn(u * .7)), tile, low); roughnessFactorHint = low; }`.replace('roughnessFactorHint = low; ', ''),
  rough: 'roughnessFactor = vDW.y < 3.3 ? .22 : .8;',
});

export function createHall(look, logoTexture, score = {}) {
  const H = look.hall, root = new THREE.Group(); root.name = 'hall';
  DRY.uAmb.value.set(...H.amb); DRY.uSunK.value.set(...H.sun); DRY.uWin.value.set(...H.win); DRY.uStrip.value.set(...H.lamp); DRY.uPool.value.set(...H.pool); // light thrown up by the bright water
  const std = (color, o = {}) => dry(new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...o }));
  const M = {
    deck: deckMat(), wall: wallMat(), white: std(0xe4e9e9, { roughness: 0.42 }), steel: std(0xc6cdd0, { metalness: 1, roughness: 0.24 }), dark: std(0x1b2226, { roughness: 0.55 }), black: std(0x0b0e10, { roughness: 0.4 }),
    blue: std(0x0d4d80, { roughness: 0.38 }), roof: std(0xb9c2c4, { roughness: 0.8 }), conc: std(0x8d928f, { roughness: 0.85 }), wood: std(0x9a7650, { roughness: 0.5 }), yellow: std(0xd9a11a, { roughness: 0.45 }), red: std(0xa81509, { roughness: 0.4 }),
    clear: dry(new THREE.MeshStandardMaterial({ color: 0xbfe4ee, roughness: 0.06, transparent: true, opacity: 0.38 })),
    glow: new THREE.MeshBasicMaterial({ color: new THREE.Color(...H.strip), fog: false }), glass: new THREE.MeshBasicMaterial({ color: new THREE.Color(...H.sky), fog: false }),
  };
  const geos = new Map();
  const add = (m, g) => { if (!geos.has(m)) geos.set(m, []); const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k); geos.get(m).push(n); };
  const box = (m, w, h, d, x, y, z, ry = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (ry) g.rotateY(ry); g.translate(x, y, z); add(m, g); };
  const q4 = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const tube = (m, a, b, r, seg = 10) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length(), g = new THREE.CylinderGeometry(r, r, L, seg); g.applyQuaternion(q4.setFromUnitVectors(up, d.normalize())); const c = A.add(B).multiplyScalar(0.5); g.translate(c.x, c.y, c.z); add(m, g); };
  const plane = (m, w, h, x, y, z, rx = 0, ry = 0) => { const g = new THREE.PlaneGeometry(w, h); g.rotateX(rx); g.rotateY(ry); g.translate(x, y, z); add(m, g); };
  const put = (parts, x, y, z, ry) => { for (const [k, g] of place(parts, x, y, z, ry)) add(M[k], g); };
  const X = HALL.x, Y = HALL.y, Z = HALL.z;

  // deck with the pool cut out, and the lip of the coping
  for (const s of [-1, 1]) { plane(M.deck, X - 12.5, Z * 2, (s * (X + 12.5)) / 2, DECK, 0, -PI / 2); plane(M.deck, 25, Z - 25, 0, DECK, (s * (Z + 25)) / 2, -PI / 2); }
  // walls
  plane(M.wall, X * 2, Y, 0, Y / 2, -Z); plane(M.wall, X * 2, Y, 0, Y / 2, Z, 0, PI); plane(M.wall, Z * 2, Y, -X, Y / 2, 0, 0, PI / 2);
  plane(M.wall, Z * 2, 1.1, X, 0.75, 0, 0, -PI / 2);
  // window wall on the east side: sky, tree line, mullions
  { const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const g = c.getContext('2d'), k = g.createLinearGradient(0, 0, 0, 256); H.view.forEach((v, i) => k.addColorStop(i / (H.view.length - 1), v)); g.fillStyle = k; g.fillRect(0, 0, 1024, 256);
    let s = 3; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; g.filter = 'blur(5px)'; for (let i = 0; i < 150; i++) { g.fillStyle = H.trees[Math.floor(r() * H.trees.length)]; g.beginPath(); g.ellipse(r() * 1024, 218 + r() * 40, 20 + r() * 34, 18 + r() * 42, 0, 0, 7); g.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.Mesh(new THREE.PlaneGeometry(Z * 2, Y - 1.2).rotateY(-PI / 2), new THREE.MeshBasicMaterial({ map: t, fog: false, color: new THREE.Color(1, 1, 1).multiplyScalar(H.window) })); m.position.set(X + 0.1, (Y + 1.3) / 2, 0); root.add(m); }
  for (let i = -12; i <= 12; i++) box(M.white, 0.12, Y - 1.2, 0.09, X - 0.05, (Y + 1.3) / 2, i * 2.75); for (const y of [1.3, 3.9, 6.6, 9.3]) box(M.white, 0.12, 0.09, Z * 2, X - 0.05, y, 0);
  // roof: closed panels at the sides, glass down the middle
  for (const s of [-1, 1]) plane(M.roof, X - 13.2, Z * 2, (s * (X + 13.2)) / 2, Y, 0, PI / 2);
  plane(M.glass, 26.4, Z * 2, 0, Y + 0.5, 0, PI / 2);
  for (let x = -13.2; x <= 13.3; x += 2.2) box(M.white, 0.08, 0.18, Z * 2, x, Y + 0.3, 0);
  for (let i = -6; i <= 6; i++) { // trusses
    const z = i * 5.5, yb = Y - 1.45, yt = Y - 0.05;
    tube(M.white, [-X, yt, z], [X, yt, z], 0.075); tube(M.white, [-X, yb, z], [X, yb, z], 0.065);
    for (let k = 0; k < 16; k++) { const x0 = -X + k * 2.5; tube(M.white, [x0, yb, z], [x0 + 1.25, yt, z], 0.036, 8); tube(M.white, [x0 + 1.25, yt, z], [x0 + 2.5, yb, z], 0.036, 8); }
    for (const s of [-1, 1]) box(M.white, 0.3, Y, 0.3, s * (X - 0.2), Y / 2, z);
    if (i < 6) for (const x of [-15.5, -8.4, 8.4, 15.5]) { box(M.glow, 0.16, 0.05, 3.6, x, Y - 1.75, z + 2.75); box(M.dark, 0.24, 0.07, 3.7, x, Y - 1.69, z + 2.75); }
  }
  for (const x of [-16.9, 16.9]) { // air ducts with outlets
    const g = new THREE.CylinderGeometry(0.46, 0.46, Z * 2 - 1, 40).rotateX(PI / 2).translate(x, Y - 2.35, 0); add(M.white, g);
    for (let i = -10; i <= 10; i++) { add(M.steel, new THREE.TorusGeometry(0.463, 0.012, 8, 44).translate(x, Y - 2.35, i * 3.1)); if (i % 2) { const s = -Math.sign(x), o = new THREE.CylinderGeometry(0.13, 0.17, 0.2, 24).rotateZ(s * 2.2).translate(x + s * 0.42, Y - 2.66, i * 3.1 + 1.5); add(M.white, o); } }
  }
  for (const x of [-7.8, 6.2]) { box(M.black, 0.36, 0.62, 0.32, x, 6.9, Z - 0.3); box(M.dark, 0.3, 0.54, 0.02, x, 6.9, Z - 0.47); box(M.steel, 0.05, 0.05, 0.2, x, 6.9, Z - 0.1); }
  // starting blocks at both ends, flags, lifeguard chair
  for (const s of [-1, 1]) for (let i = 0; i < 10; i++) { const x = -11.25 + i * 2.5, z = s * 25.55; if (s > 0 && x > -7 && x < 1) continue; tube(M.steel, [x, DECK, z], [x, 0.86, z], 0.06, 18); const g = new THREE.BoxGeometry(0.52, 0.05, 0.72); g.rotateX(s * 0.16); g.translate(x, 0.92, z - s * 0.04); add(M.blue, g); tube(M.steel, [x - 0.2, 0.62, z - s * 0.32], [x + 0.2, 0.62, z - s * 0.32], 0.014); }
  const pen = [M.blue, M.white, M.red, M.white];
  for (const s of [-1, 1]) { const z = s * 20; tube(M.dark, [-13.4, 2.05, z], [13.4, 2.05, z], 0.006, 5); for (const e of [-1, 1]) tube(M.steel, [e * 13.4, DECK, z], [e * 13.4, 2.1, z], 0.03, 14); for (let i = 0; i < 64; i++) { const x = -13.1 + i * 0.41, t = new THREE.BufferGeometry(), w = 0.14, y = 2.04 - 0.05 * Math.sin((i / 63) * PI); t.setAttribute('position', new THREE.Float32BufferAttribute([x - w, y, z, x, y - 0.42, z, x + w, y, z, x + w, y, z, x, y - 0.42, z, x - w, y, z], 3)); t.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(12), 2)); t.computeVertexNormals(); add(pen[i % 4], t); } }
  { const x = 14.2, z = 4; for (const a of [-0.45, 0.45]) for (const b of [-0.4, 0.4]) tube(M.white, [x + a, DECK, z + b], [x + a * 0.8, 1.9, z + b * 0.8], 0.028, 12); box(M.white, 0.8, 0.05, 0.75, x, 1.9, z); box(M.white, 0.06, 0.8, 0.75, x + 0.4, 2.3, z); for (let i = 1; i < 5; i++) tube(M.white, [x - 0.44, DECK + i * 0.34, z - 0.38], [x - 0.44, DECK + i * 0.34, z + 0.38], 0.018); }
  // seating on the west side
  for (let r = 0; r < 5; r++) { const x = -15.1 - r * 0.92, y = DECK + 0.42 * (r + 1); box(M.conc, 0.92, 0.42 * (r + 1), 46, x, DECK + 0.21 * (r + 1), 0); for (let i = 0; i < 74; i++) { const z = -21.9 + i * 0.6; if (i % 19 === 18) continue; const g = new THREE.BoxGeometry(0.42, 0.05, 0.5); g.translate(x - 0.12, y + 0.4, z); add(M.blue, g); const b = new THREE.BoxGeometry(0.05, 0.42, 0.5); b.rotateZ(0.16); b.translate(x - 0.36, y + 0.64, z); add(M.blue, b); box(M.dark, 0.05, 0.38, 0.05, x - 0.15, y + 0.19, z); } }
  for (const y of [0.75, 1.25]) tube(M.steel, [-14.5, y, -23], [-14.5, y, 23], 0.02); for (let i = 0; i <= 23; i++) tube(M.steel, [-14.5, DECK, -23 + i * 2], [-14.5, 1.25, -23 + i * 2], 0.02);
  // team area behind the start: tables, cases, laptops, stools, power
  const screen = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.22, 0.55, 0.75), fog: false });
  for (let i = 0; i < 5; i++) {
    const x = -13 + i * 6, z = 31.2; box(M.white, 2.4, 0.04, 0.8, x, 1.04, z); for (const a of [-1.1, 1.1]) for (const b of [-0.34, 0.34]) tube(M.steel, [x + a, DECK, z + b], [x + a, 1.02, z + b], 0.018);
    for (const k of [-0.6, 0.35]) { box(M.black, 0.36, 0.018, 0.25, x + k, 1.07, z); const g = new THREE.BoxGeometry(0.36, 0.24, 0.012); g.rotateX(-0.25); g.translate(x + k, 1.19, z + 0.15); add(M.black, g); const p = new THREE.PlaneGeometry(0.33, 0.21); p.rotateY(PI); p.rotateX(-0.25); p.translate(x + k, 1.19, z + 0.141); add(screen, p); }
    put(crate(['yellow', 'black', 'dark', 'yellow', 'black'][i]), x + 1.85, DECK, z - 0.1, 0.16 * i - 0.2); put(crate('black', 0.66, 0.30, 0.44), x - 1.78, DECK, z + 0.18, 0.12); put(crate('red', 0.46, 0.22, 0.28), x - 1.74, DECK + 0.31, z + 0.18, 0.3);
    put(bottle(), x - 0.15, 1.06, z - 0.18); put(bottle(i % 2 ? 'red' : 'blue'), x + 0.92, 1.06, z - 0.12); if (i % 2) put(coil(i === 1 ? 'yellow' : 'black', 0.13), x + 0.9, 1.06, z + 0.02, 2.4);
    for (const k of [-0.62, 0.38]) if ((i * 2 + (k > 0)) % 3) put(chair(), x + k, DECK, z + 0.72, 0.12 * i - 0.2 + k * 0.2);
  }
  // stand the vehicle travels on
  { const x = -1.2, z = 27.6; for (const a of [-0.35, 0.35]) { box(M.black, 0.06, 0.06, 0.8, x + a, 0.86, z); for (const b of [-0.35, 0.35]) tube(M.steel, [x + a, DECK + 0.1, z + b], [x + a, 0.84, z + b], 0.02); } for (const b of [-0.35, 0.35]) box(M.black, 0.76, 0.06, 0.06, x, 0.86, z + b); for (const a of [-0.35, 0.35]) for (const b of [-0.35, 0.35]) { const g = new THREE.CylinderGeometry(0.05, 0.05, 0.03, 18); g.rotateZ(PI / 2); g.translate(x + a, DECK + 0.05, z + b); add(M.black, g); } }

  // scoreboard, bench row and doors on the start wall
  box(M.black, 5.2, 1.9, 0.16, 9.6, 5.3, Z - 0.1); box(M.steel, 5.32, 0.06, 0.2, 9.6, 6.28, Z - 0.1); box(M.steel, 5.32, 0.06, 0.2, 9.6, 4.32, Z - 0.1);
  for (const x of [-16.6, 16.4]) { box(M.steel, 2.1, 2.5, 0.08, x, DECK + 1.25, Z - 0.03); for (const a of [-0.5, 0.5]) box(M.blue, 0.96, 2.36, 0.06, x + a, DECK + 1.2, Z - 0.08); for (const a of [-0.08, 0.08]) tube(M.steel, [x + a, 1.1, Z - 0.16], [x + a, 1.7, Z - 0.16], 0.014); }
  for (let i = 0; i < 4; i++) { const x = -10.5 + i * 6.4; for (let k = 0; k < 4; k++) box(M.wood, 2.6, 0.035, 0.085, x, DECK + 0.45, Z - 0.62 + k * 0.1); for (const a of [-1.1, 1.1]) { box(M.steel, 0.05, 0.43, 0.38, x + a, DECK + 0.215, Z - 0.47); } }

  for (const [m, list] of geos) { const o = new THREE.Mesh(mergeGeometries(list, false), m); list.forEach((g) => g.dispose()); o.receiveShadow = !m.isMeshBasicMaterial; o.castShadow = m === M.steel || m === M.blue || m === M.black || m === M.yellow || m === M.red; if (m === M.deck || m === M.wall || m === M.roof || m === M.glass) o.renderOrder = 1; root.add(o); } // the large ones last
  { const c = document.createElement('canvas'); c.width = 1024; c.height = 352; const g = c.getContext('2d'); g.fillStyle = '#05080a'; g.fillRect(0, 0, 1024, 352); g.textAlign = 'center'; g.font = '700 84px Archivo, Arial'; g.fillStyle = '#39c0ff'; g.fillText('LIFE AS DUBURI', 512, 104);
    // the match clock, and what the leaderboard says: last run and best run
    const n = (r) => Math.round(r.points).toLocaleString('en-US'), T = `${String(score.minutes || 15).padStart(2, '0')}:00`;
    if (score.last) {
      g.font = '700 118px Archivo, Arial'; g.fillStyle = '#ffd34d'; g.fillText(T, 236, 268);
      g.textAlign = 'left'; g.font = '700 58px Archivo, Arial'; g.fillStyle = '#ffffff'; g.fillText('LAST', 486, 206); g.fillText('BEST', 486, 294); g.textAlign = 'right'; g.fillStyle = '#6dff8f'; g.font = '700 74px Archivo, Arial'; g.fillText(n(score.last), 966, 211); g.fillStyle = '#ff9a4d'; g.fillText(n(score.best), 966, 299);
    } else { g.font = '700 150px Archivo, Arial'; g.fillStyle = '#ffd34d'; g.fillText(T, 330, 280); g.fillStyle = '#ffffff'; g.font = '700 72px Archivo, Arial'; g.fillText('RUN 1', 760, 252); }
    g.globalCompositeOperation = 'multiply'; g.fillStyle = '#000'; for (let x = 0; x < 1024; x += 6) g.fillRect(x, 0, 2, 352); for (let y = 0; y < 352; y += 6) g.fillRect(0, y, 1024, 2);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const o = new THREE.Mesh(new THREE.PlaneGeometry(5, 1.72), new THREE.MeshBasicMaterial({ map: t, fog: false, color: new THREE.Color(2.2, 2.2, 2.2) })); o.position.set(9.6, 5.3, Z - 0.19); o.rotation.y = PI; root.add(o); }
  // boards
  if (logoTexture) {
    const print = dry(new THREE.MeshStandardMaterial({ map: logoTexture, roughness: 0.45 }));
    const b = (w, x, y, z, ry) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, w * (198 / 520)), print); o.position.set(x, y, z); o.rotation.y = ry; root.add(o); };
    b(8.4, -3, 4.9, Z - 0.06, PI); b(6.4, 0, 6.6, -Z + 0.06, 0); b(5, -X + 0.06, 6.6, -10, PI / 2); b(5, -X + 0.06, 6.6, 10, PI / 2);
  }
  return {
    root, kit: M, mats: Object.values(M).filter((m) => m.isMeshStandardMaterial),
    setEnv(tex, k) { root.traverse((o) => { if (o.material?.isMeshStandardMaterial) { o.material.envMap = tex; o.material.envMapIntensity = k; o.material.needsUpdate = true; } }); },
    dispose() { root.traverse((o) => { o.geometry?.dispose(); if (o.material?.map?.isCanvasTexture) o.material.map.dispose(); o.material?.dispose?.(); }); }, // the drawn pictures belong to this hall alone
  };
}
