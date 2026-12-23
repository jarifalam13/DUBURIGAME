// The swimming pool: 50 x 25 m of mosaic tile, lane lines, lamps, ladders,
// drains, lane ropes and DUBURI boards, and the sun light.
// three.js world = (east, up, south); still water at Y = 0, floor at Y = -depth.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lit, SUN } from './water.js';

const PI = Math.PI;

// ---------------------------------------------------------------- mosaic tile (all procedural, sharp at any distance)

const tilePars = /* glsl */`
uniform float uDepth;
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + 1.), f.x), f.y); }
const float TS = .125; // tile size
struct Tile { vec3 col; float rough; vec2 slope; };
// share of a point w wide, d away from the middle of a band, that the band (half wide on each side) covers
float cover(float d, float half_, float w) { return clamp((min(d + w * .5, half_) - max(d - w * .5, -half_)) / max(w, 1e-5), 0., 1.); }
Tile tile(vec3 w, vec3 n) {
  int face = abs(n.y) > .5 ? 0 : abs(n.x) > .5 ? 1 : 2; // floor, long wall, end wall
  vec2 p = face == 0 ? w.xz : face == 1 ? w.zy : w.xy;
  vec2 q = p / TS, id = floor(q), f = fract(q) - .5, e = .5 - abs(f), aa = fwidth(q);
  float far = smoothstep(.25, .9, max(aa.x, aa.y)); vec2 pw = aa * TS;
  float k = max(max(aa.x, aa.y), .012);
  float grout = 1. - smoothstep(.016 - k * .5, .016 + k, min(e.x, e.y));
  grout = mix(grout, .075, far);
  float r = mix(h21(id + 17.3), .5, far), r2 = mix(h21(id * 1.7 + 5.1), .5, far);
  vec2 c = (id + .5) * TS; // centre of this tile, in metres
  // where the dark blue tiles go
  float navy = 0.;
  float lane = abs(mod((face == 1 ? 99. : c.x) + 12.5, 2.5) - 1.25);
  if (face == 0) navy = max(step(lane, .13) * step(abs(c.y), 23.), step(lane, .52) * step(22.75, abs(c.y)) * step(abs(c.y), 23.));
  if (face == 2) navy = max(step(lane, .13) * step(c.y, -.45), step(lane, .52) * step(abs(c.y + .69), .13));
  if (face != 0) navy = max(navy, step(-.25, c.y) * step(c.y, 0.));
  // far away a line is thinner than a point of the picture: how much of the point does it cover?
  if (far > 0.) {
    float s = abs(mod((face == 1 ? 99. : p.x) + 12.5, 2.5) - 1.25), band = 0.;
    if (face == 0) band = max(cover(s, .125, pw.x) * cover(abs(p.y), 23., pw.y), cover(s, .5, pw.x) * cover(abs(abs(p.y) - 22.875), .125, pw.y));
    if (face == 2) band = max(cover(s, .125, pw.x) * cover(p.y + 50.5, 50., pw.y), cover(s, .5, pw.x) * cover(abs(p.y + .6875), .125, pw.y));
    if (face != 0) band = max(band, cover(abs(p.y + .125), .125, pw.y));
    navy = mix(navy, band, far);
  }
  vec3 white = vec3(.200, .292, .312) * (.93 + .12 * r) * mix(vec3(1.), vec3(.93, 1.0, 1.03), r2);
  vec3 blue = mix(vec3(.004, .022, .105), vec3(.008, .055, .20), r * r);
  Tile t;
  t.col = mix(white, blue, navy);
  t.col = mix(t.col, vec3(.125, .165, .17), grout * mix(.9, .5, navy));
  // wear: large soft stains and darker corners
  t.col *= 1. - .16 * vnoise(p * .55) - .08 * vnoise(p * 2.7 + 9.);
  float corner = face == 0 ? min(12.5 - abs(w.x), 25. - abs(w.z)) : w.y + uDepth;
  t.col *= 1. - .38 * exp(-corner * 2.6);
  t.rough = mix(.13 + .10 * r2, .85, grout);
  // cushion edge of each tile, plus the way hand-laid tiles never sit quite flat
  vec2 edge = smoothstep(.085, .016, e) * sign(f);
  t.slope = (edge * .55 + (vec2(r, r2) - .5) * .05) * (1. - far) * (1. - grout);
  return t;
}`;

export function tileMaterial(depth) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.2, metalness: 0, ior: 1.3, envMapIntensity: 0.6 });
  return lit(m, {
    caustics: 2.3, lod: 0, uniforms: { uDepth: { value: depth } },
    glsl: {
      key: 'tile', pars: tilePars,
      color: 'vec3 tileN = normalize(cross(dFdx(vWP), dFdy(vWP))); Tile tl = tile(vWP, tileN); diffuseColor.rgb = tl.col;',
      rough: 'roughnessFactor = tl.rough;',
      normal: `{ vec3 gw = inverseTransformDirection(normal, viewMatrix);
        vec3 T = abs(gw.y) > .5 ? vec3(1,0,0) : abs(gw.x) > .5 ? vec3(0,0,1) : vec3(1,0,0), B = abs(gw.y) > .5 ? vec3(0,0,1) : vec3(0,1,0);
        normal = normalize((viewMatrix * vec4(normalize(gw + T * tl.slope.x + B * tl.slope.y), 0.)).xyz); }`,
    },
  });
}

// ---------------------------------------------------------------- small parts

const steel = () => lit(new THREE.MeshPhysicalMaterial({ color: 0xc9d0d4, metalness: 1, roughness: 0.2 }), { caustics: 1, lod: 0.6 });
const gloss = (color, o = {}) => lit(new THREE.MeshPhysicalMaterial({ color, roughness: 0.4, clearcoat: 0.4, clearcoatRoughness: 0.15, ...o }), { caustics: 1.1, lod: 0.3 });
const tube = (pts, r, seg = 80) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.08), seg, r, 14);
const at = (g, x, y, z) => g.translate(x, y, z);
const merge = (list) => { const g = mergeGeometries(list.map((x) => (x.index ? x.toNonIndexed() : x)), false); list.forEach((x) => x.dispose()); return g; };

export function createPool(scene, look, { arena, logoTexture }) {
  const W = arena.width, L = arena.length, D = arena.depth, FREE = 0.3;
  const root = new THREE.Group(); root.name = 'pool';
  scene.add(root);
  const add = (geo, mat, x = 0, y = 0, z = 0, cast = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; root.add(m); return m; };

  // shell
  const tile = tileMaterial(D);
  // drawn after everything that stands in front of them, so that no hidden tile is worked out
  const shell = (...a) => (add(...a, false).renderOrder = 1);
  shell(new THREE.PlaneGeometry(W, L).rotateX(-PI / 2), tile, 0, -D, 0);
  const wallH = D + FREE, wy = (FREE - D) / 2;
  shell(new THREE.PlaneGeometry(L, wallH).rotateY(PI / 2), tile, -W / 2, wy, 0);
  shell(new THREE.PlaneGeometry(L, wallH).rotateY(-PI / 2), tile, W / 2, wy, 0);
  shell(new THREE.PlaneGeometry(W, wallH), tile, 0, wy, -L / 2);
  shell(new THREE.PlaneGeometry(W, wallH).rotateY(PI), tile, 0, wy, L / 2);

  const st = steel(), white = gloss(0xdfe5e4), dark = gloss(0x0a0c0e, { clearcoat: 0.2 });

  // underwater lamps in the long walls: steel ring, screws, glowing lens
  const lamps = [], ring = [], lens = [];
  for (const sx of [-1, 1]) for (let i = 0; i < 6; i++) {
    const z = -L / 2 + (L / 6) * (i + 0.5), y = -Math.min(1.15, D * 0.36), x = sx * (W / 2);
    const rg = new THREE.LatheGeometry([[0.135, 0], [0.19, 0], [0.19, 0.018], [0.178, 0.03], [0.145, 0.034], [0.135, 0.02]].map((p) => new THREE.Vector2(...p)), 56).rotateZ((sx * PI) / 2);
    ring.push(at(rg, x, y, z));
    for (let k = 0; k < 6; k++) { const a = (k * PI) / 3; ring.push(at(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 6).rotateZ(PI / 2), x - sx * 0.036, y + Math.sin(a) * 0.162, z + Math.cos(a) * 0.162)); }
    lens.push(at(new THREE.SphereGeometry(0.136, 32, 12, 0, PI * 2, 0, PI / 2).scale(1, 0.22, 1).rotateZ((sx * PI) / 2), x, y, z));
    lamps.push(new THREE.Vector3(x - sx * 0.12, y, z));
  }
  add(merge(ring), st, 0, 0, 0, false);
  const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(...look.lampCol).multiplyScalar(0.35 + 9 * look.lamps) });
  add(merge(lens), lampMat, 0, 0, 0, false);

  // main drains and wall inlets
  const grate = [], pit = [];
  for (const z of [-9, 9]) {
    pit.push(at(new THREE.PlaneGeometry(0.88, 0.88).rotateX(-PI / 2), 0, -D + 0.004, z));
    for (let i = -10; i <= 10; i++) grate.push(at(new THREE.BoxGeometry(0.012, 0.022, 0.9), i * 0.043, -D + 0.014, z));
    for (const s of [-1, 1]) { grate.push(at(new THREE.BoxGeometry(0.94, 0.03, 0.03), 0, -D + 0.015, z + s * 0.455)); grate.push(at(new THREE.BoxGeometry(0.03, 0.03, 0.94), s * 0.455, -D + 0.015, z)); }
  }
  for (const sx of [-1, 1]) for (let i = 0; i < 9; i++) grate.push(at(new THREE.TorusGeometry(0.045, 0.012, 10, 28).rotateY(PI / 2), sx * (W / 2 - 0.006), -D + 0.45, -20 + i * 5));
  add(merge(pit), dark, 0, 0, 0, false); add(merge(grate), st);

  // stainless ladders near the corners
  const lad = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * (W / 2 - 0.13), z = sz * (L / 2 - 2.6);
    for (const s of [-1, 1]) lad.push(tube([[sx * 0.75, FREE + 0.02, 0], [sx * 0.72, FREE + 0.75, 0], [sx * 0.35, FREE + 0.92, 0], [0.02 * sx, FREE + 0.7, 0], [0, 0, 0], [0, -1.3, 0], [sx * 0.11, -1.42, 0]].map(([a, b, c]) => [x + a, b, z + c + s * 0.25]), 0.021));
    for (let i = 0; i < 3; i++) lad.push(at(new THREE.BoxGeometry(0.085, 0.026, 0.5), x, -0.3 - i * 0.32, z));
  }
  add(merge(lad), st);

  // lane ropes along both sides: discs on a steel cable
  const RX = W / 2 - 1.25, n = Math.floor(L / 0.11);
  const disc = new THREE.LatheGeometry([[0.012, -0.045], [0.056, -0.043], [0.075, -0.018], [0.075, 0.018], [0.056, 0.043], [0.012, 0.045]].map((p) => new THREE.Vector2(...p)), 14).rotateX(PI / 2);
  const ropeMat = gloss(0xffffff, { roughness: 0.35 });
  const ropes = new THREE.InstancedMesh(disc, ropeMat, n * 2), m4 = new THREE.Matrix4(), col = new THREE.Color();
  for (let r = 0; r < 2; r++) for (let i = 0; i < n; i++) {
    const z = -L / 2 + 0.1 + i * 0.11, k = r * n + i;
    ropes.setMatrixAt(k, m4.makeTranslation((r ? 1 : -1) * RX, -0.012 + Math.sin(i * 0.37) * 0.004, z));
    const end = Math.min(i, n - i) * 0.11 < 5;
    ropes.setColorAt(k, col.setHex(end ? 0xa81509 : Math.floor(i / 9) % 2 ? 0xdfe5e4 : 0x0f5f9c));
  }
  ropes.castShadow = ropes.receiveShadow = true; root.add(ropes);
  add(merge([-1, 1].map((s) => at(new THREE.CylinderGeometry(0.005, 0.005, L, 6).rotateX(PI / 2), s * RX, -0.012, 0))), st);

  // team boards on the walls: printed acrylic on steel stand-offs
  if (logoTexture) {
    const asp = 520 / 198, print = lit(new THREE.MeshPhysicalMaterial({ map: logoTexture, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.08 }), { caustics: 0.9 });
    const board = (w, x, y, z, ry) => {
      const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; root.add(g);
      const h = w / asp;
      const back = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, h + 0.12, 0.03), white), face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), print);
      back.position.z = 0.07; face.position.z = 0.0865; back.castShadow = back.receiveShadow = face.receiveShadow = true;
      g.add(back, face);
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.1, 20).rotateX(PI / 2), st); p.position.set(sx * (w / 2 + 0.02), sy * (h / 2 + 0.02), 0.05); g.add(p); }
    };
    const by = -Math.min(D * 0.48, 3.2), bw = Math.min(1, D / 4.5) * 1.15;
    board(3.4 * bw, 0, by, -L / 2, 0);
    board(3.0 * bw, 0, by, L / 2, PI);
    for (const z of [-8.33, 8.33]) { board(3.0 * bw, -W / 2, by, z, PI / 2); board(3.0 * bw, W / 2, by, z, -PI / 2); }
  }

  // sun
  const sun = new THREE.DirectionalLight(look.sun, look.sunI);
  sun.target.position.set(0, -D / 2, 0);
  sun.position.copy(sun.target.position).addScaledVector(SUN, 50);
  const lights = new THREE.Group(); lights.add(sun, sun.target, new THREE.HemisphereLight(...look.hemi)); scene.add(lights); // apart from the shell, so hiding one leaves the other lit

  // lamp light on tiles and vehicles
  if (look.lamps > 0.5) for (const p of lamps) {
    const s = new THREE.SpotLight(new THREE.Color(...look.lampCol), 26 * look.lamps, 14, 1.25, 0.9, 1.7);
    s.position.copy(p); s.target.position.set(p.x - Math.sign(p.x) * 4, p.y - 1.2, p.z);
    lights.add(s, s.target);
  }

  return { root, lights, sun, lamps, dispose() { scene.remove(root); scene.remove(lights); root.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); }); } };
}

// Sun shadow over the whole pool, one map per frame for every view. The map is turned along
// the pool and fits the places where a shadow can fall, so none of its points are wasted.
export function setupSunShadow(renderer, sun, size, arena) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  sun.castShadow = true;
  const c = sun.shadow.camera, W = arena.width / 2 + 0.3, L = arena.length / 2, D = arena.depth, q = new THREE.Vector3(), b = new THREE.Box3();
  sun.updateMatrixWorld(true); sun.target.updateMatrixWorld(true);
  c.up.set(0, 0, 1); c.position.setFromMatrixPosition(sun.matrixWorld); c.lookAt(q.setFromMatrixPosition(sun.target.matrixWorld)); c.updateMatrixWorld(true); c.matrixWorldInverse.copy(c.matrixWorld).invert();
  // the water, the start side with its people, the lower seats on the west and the walk on the east
  for (const [x0, x1, y0, y1, z0, z1] of [[-W, W, -D, 1.2, -L - 0.6, L + 0.6], [-12, 13, 0.3, 2.2, L, L + 4.6], [-18, -12.5, 0.3, 2.4, -5, L - 3], [12.5, 18, 0.3, 2.1, -10, L + 1]])
    for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) b.expandByPoint(q.set(x, y, z).applyMatrix4(c.matrixWorldInverse));
  c.left = b.min.x; c.right = b.max.x; c.bottom = b.min.y; c.top = b.max.y; c.near = Math.max(1, -b.max.z - 14); c.far = -b.min.z + 2; // whatever hangs between the lamp and the pool throws a shadow too
  c.updateProjectionMatrix();
  const long = Math.min(size, renderer.capabilities.maxTextureSize), w = c.right - c.left, h = c.top - c.bottom, m = Math.max(w, h), even = (x) => Math.round((long * x) / m / 8) * 8, sw = even(w), sh = even(h);
  if (!sun.shadow.map || sun.shadow.mapSize.x !== sw || sun.shadow.mapSize.y !== sh) { sun.shadow.map?.dispose(); sun.shadow.map = null; sun.shadow.mapSize.set(sw, sh); }
  sun.shadow.bias = -Math.max(0.025, (1.4 * m) / long) / (c.far - c.near); sun.shadow.normalBias = 0.012;
}
