// three.js meshes for the competition course elements (gate, path markers,
// slalom, bin, torpedo board, octagon with table / baskets, pingers, dock).
// World mapping: NED (x north, y east, z down) -> three (east, up, south).

import * as THREE from 'three';
import { animalTexture, PICTURES } from './art.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lit } from './water.js';

export const ned = (x, y, z) => new THREE.Vector3(y, -z, -x);
export const nedYaw = (h) => -h; // NED heading -> rotation.y of an object built facing -Z

const mats = {};
function mat(key, make) { return mats[key] || (mats[key] = make()); }
// painted PVC like the gate in the website film: satin colour under a clear coat
const std = (color, { roughness = 0.4, metalness = 0, ...extra } = {}) => lit(new THREE.MeshPhysicalMaterial({ color, roughness: Math.min(roughness, 0.62), metalness, clearcoat: 0.4, clearcoatRoughness: 0.18, ...extra }), { caustics: 1.1, lod: 0.3 });
const RED = 0xc21a0c, WHITE = 0xc6cfcf;

function box(w, h, d, m) { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); return o; }
function cyl(r, h, m, seg = 40) { return new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), m); }

// mooring cord from y0 to y1
function rope(x, z, y0, y1) {
  const o = cyl(0.0035, Math.abs(y0 - y1), mat('rope', () => std(0x9aa39f, { roughness: 0.62, clearcoat: 0 })), 8);
  o.position.set(x, (y0 + y1) / 2, z);
  return o;
}
// pipe between two points with rounded ends
function pipe(a, b, r, m, seg = 40) {
  const o = new THREE.Mesh(new THREE.CapsuleGeometry(r, a.distanceTo(b) - r * 0.5, 8, seg), m);
  o.position.copy(a).add(b).multiplyScalar(0.5);
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return o;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function imagePlane(animal, size) {
  const g = new THREE.Group();
  const m = lit(new THREE.MeshPhysicalMaterial({ map: animalTexture(animal), roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.1 }), { caustics: 1, lod: 0.3 });
  for (const s of [-1, 1]) { const f = new THREE.Mesh(new THREE.PlaneGeometry(size, size), m); f.position.z = s * 0.0042; f.rotation.y = s < 0 ? Math.PI : 0; g.add(f); }
  g.add(box(size + 0.012, size + 0.012, 0.008, mat('pvcWhite', () => std(WHITE))));
  return g;
}

// the board print (shark-top or sawfish-top version from the handbook) with
// the two 4 in openings cut out and their 0.5 in red borders drawn
function boardTexture(board) {
  const N = 2048, c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d');
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  const S = board.size;
  const toPx = (u, v) => [(u / S + 0.5) * N, (0.5 - v / S) * N];
  const shape = (o, grow) => {
    const [cx, cy] = toPx(o.u, o.v), r = ((o.r + grow) / S) * N;
    g.beginPath();
    if (o.shape === 'square') g.rect(cx - r, cy - r, 2 * r, 2 * r); else g.arc(cx, cy, r, 0, Math.PI * 2);
  };
  g.imageSmoothingQuality = 'high'; g.drawImage(board.sharkTop ? PICTURES.boardSharkTop : PICTURES.boardSawfishTop, 0, 0, N, N);
  g.fillStyle = '#e31b1b';
  for (const o of board.openings) { shape(o, 0.0127); g.fill(); }
  g.globalCompositeOperation = 'destination-out';
  for (const o of board.openings) { shape(o, 0); g.fill(); }
  g.globalCompositeOperation = 'source-over';
  g.lineWidth = 24; g.strokeStyle = '#1b2a3a'; g.strokeRect(12, 12, N - 24, N - 24);
  return t;
}

function textSprite(text, { color = '#fff', bg = 'rgba(0,0,0,0.55)', w = 256, h = 64, font = 'bold 34px Arial' } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.fillStyle = color; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, w / 2, h / 2 + 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// one mesh per material
function mergeByMaterial(root, skip) {
  root.updateMatrixWorld(true);
  const by = new Map(), gone = [];
  root.traverse((o) => {
    if (!o.isMesh || skip.has(o) || Array.isArray(o.material)) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    g.applyMatrix4(o.matrixWorld);
    if (!by.has(o.material)) by.set(o.material, []);
    by.get(o.material).push(g); gone.push(o);
  });
  gone.forEach((o) => o.parent.remove(o));
  for (const [m, list] of by) root.add(new THREE.Mesh(mergeGeometries(list, false), m));
}

// corrugated plastic sheet: fine flutes along one direction
let flutes = null;
function coro(color, extra = {}) {
  if (!flutes) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 8;
    const g = c.getContext('2d');
    for (let x = 0; x < 256; x++) { const v = 128 + 110 * Math.sin((x / 256) * Math.PI * 32); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, 0, 1, 8); }
    flutes = new THREE.CanvasTexture(c); flutes.wrapS = flutes.wrapT = THREE.RepeatWrapping; flutes.anisotropy = 16;
  }
  return std(color, { roughness: 0.42, clearcoat: 0.25, bumpMap: flutes, bumpScale: 0.5, ...extra });
}
// open plastic storage basket: a wall with rounded slots
let slots = null;
function basketWall() {
  if (!slots) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 128;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 128); g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 16; i++) for (let k = 0; k < 2; k++) { g.beginPath(); g.roundRect(9 + i * 31.6, 20 + k * 50, 19, 38, 9); g.fill(); }
    slots = new THREE.CanvasTexture(c); slots.colorSpace = THREE.SRGBColorSpace; slots.anisotropy = 16;
  }
  return mat('slots', () => std(0x1a6aa3, { map: slots, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.35 }));
}

export function createCourse(course) {
  const root = new THREE.Group();
  root.name = 'course';
  const floorY = -course.floor, pingerLights = [], boards = [];
  const pvc = mat('pvc', () => std(WHITE)), pvcRed = mat('pvcRed', () => std(RED, { emissive: 0x4a0602 })), foam = mat('foam', () => std(0x2b3134, { roughness: 0.62, clearcoat: 0 })), lead = mat('lead', () => std(0x3a4145, { roughness: 0.5, metalness: 0.4, clearcoat: 0 }));
  const HALF = 0.0135, ONE = 0.0185; // 1/2 in and 1 in PVC (a touch over nominal so they read at a distance)
  // coated dive weight that a mooring is tied to
  const weight = (g, x, z, y = floorY) => { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.062, 0.05, 40), lead); w.position.set(x, y + 0.025, z); const ring = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.004, 10, 24), mat('ring', () => lit(new THREE.MeshPhysicalMaterial({ color: 0xc9d0d4, metalness: 1, roughness: 0.22 }), { caustics: 1, lod: 0.3 }))); ring.position.set(x, y + 0.062, z); g.add(w, ring); };
  // slip fitting: a short fatter sleeve
  const fit = (g, x, y, z, r, len = 0.05, axis = 'y') => { const c = cyl(r + 0.005, len, pvc); if (axis === 'x') c.rotation.z = Math.PI / 2; if (axis === 'z') c.rotation.x = Math.PI / 2; c.position.set(x, y, z); g.add(c); };

  // ---------------- Task 1: gate. 3/4 in PVC with 3 in corrugated boxes on the legs, foam on the top pipe ----------------
  {
    const G = course.gate, g = new THREE.Group();
    g.position.copy(ned(G.pos[0], G.pos[1], 0)); g.rotation.y = nedYaw(G.heading);
    const red = mat('coroRed', () => coro(RED, { emissive: 0x4a0602 })), black = mat('coroBlack', () => coro(0x0b0d0f));
    const X = G.width / 2, r = 0.0165, yT = -G.topDepth, y1 = -G.legDepth[1], ym = (yT + y1) / 2, W = 0.0762;
    g.add(pipe(V(-X, yT, 0), V(X, yT, 0), r, pvc));
    for (const s of [-1, 1]) {
      g.add(pipe(V(s * X, yT, 0), V(s * X, y1 - 0.05, 0), r, pvc));
      fit(g, s * X, yT, 0, r, 0.06); fit(g, s * X, yT, 0, r, 0.06, 'x'); fit(g, s * X, y1 - 0.045, 0, r, 0.03);
      // red right above: the right leg is red over black, the left one black over red
      const up = box(W, ym - 0.004 - (yT - 0.05) < 0 ? (yT - 0.05) - ym - 0.004 : 0.1, W, s > 0 ? red : black); up.position.set(s * X, ((yT - 0.05) + ym + 0.004) / 2, 0); g.add(up);
      const lo = box(W, ym - 0.004 - y1, W, s > 0 ? black : red); lo.position.set(s * X, (ym - 0.004 + y1) / 2, 0); g.add(lo);
      g.add(rope(s * X, 0, y1 - 0.05, floorY + 0.07)); weight(g, s * X, 0);
      for (const f of [0.22, 0.5, 0.78]) { const c = cyl(0.036, 0.3, foam); c.rotation.z = Math.PI / 2; c.position.set(s * X * f, yT, 0); g.add(c); }
    }
    // 2 in red divider, 24 in long
    const dv = box(0.0508, 0.61, 0.006, red); dv.position.set(0, yT - 0.305 - 0.02, 0); g.add(dv); fit(g, 0, yT, 0, r, 0.07, 'x');
    const animal = (s) => (s === G.sharkSide ? 'shark' : 'sawfish');
    // each picture hangs in a group that turns about the top pipe (src/sim/flaps.js)
    for (const s of [-1, 1]) {
      const h = new THREE.Group(), im = imagePlane(animal(s), 0.305); im.position.y = -0.235; h.add(im);
      for (const k of [-1, 1]) { const c = cyl(0.002, 0.07, foam, 8); c.position.set(k * 0.12, -0.05, 0); h.add(c); const e = new THREE.Mesh(new THREE.TorusGeometry(r + 0.003, 0.0022, 8, 28).rotateY(Math.PI / 2), foam); e.position.set(k * 0.12, 0, 0); h.add(e); }
      mergeByMaterial(h, new Set()); h.position.set(s * 0.76, yT, 0); g.add(h); boards.push(h);
    }
    root.add(g);
  }

  // ---------------- path markers: 4 ft x 6 in orange planks lying on the floor ----------------
  for (const p of course.paths) {
    const m = box(0.152, 0.012, 1.22, mat('orange', () => coro(0xf0640a, { emissive: 0x401602 })));
    m.position.copy(ned(p.pos[0], p.pos[1], course.floor - 0.02)); m.rotation.y = nedYaw(p.heading); root.add(m);
    for (const s of [-1, 1]) { const g = new THREE.Group(); g.position.copy(m.position); g.rotation.y = m.rotation.y; const b = box(0.19, 0.014, 0.035, lead); b.position.set(0, 0.009, s * 0.5); g.add(b); root.add(g); }
  }

  // ---------------- Task 2: slalom. 1 in PVC, 3 ft tall, upright on moorings, three heights ----------------
  for (const set of course.slalom.sets) for (const pp of set.pipes) {
    const c = ned(pp.p[0], pp.p[1], 0), y0 = -set.band[0], y1 = -set.band[1], m = pp.color === 'red' ? pvcRed : pvc;
    root.add(pipe(V(c.x, y1, c.z), V(c.x, y0, c.z), ONE, m));
    for (const y of [y0 - 0.012, y1 + 0.012]) { const k = cyl(ONE + 0.0045, 0.04, m); k.position.set(c.x, y, c.z); root.add(k); }
    root.add(rope(c.x, c.z, y1, floorY + 0.07)); weight(root, c.x, c.z);
  }

  // ---------------- Task 3: bin, a 24 x 12 x 6 in opening in a white 3 x 2 ft top ----------------
  {
    const B = course.bin, g = new THREE.Group();
    g.position.copy(ned(B.pos[0], B.pos[1], course.floor)); g.rotation.y = nedYaw(B.heading);
    const L = B.size[0], W = B.size[1], H = B.height, PL = B.plate[0], PW = B.plate[1], t = 0.008;
    const plate = mat('coroWhite', () => coro(0xcfd6d7)), dark = mat('binDark', () => coro(0x0c0e10, { clearcoat: 0 }));
    const eL = (PL - L) / 2, sW = (PW - W) / 2;
    for (const s of [-1, 1]) {
      const e = box(PW, t, eL, plate); e.position.set(0, H, s * (L / 2 + eL / 2)); g.add(e);
      const d = box(sW, t, L, plate); d.position.set(s * (W / 2 + sW / 2), H, 0); g.add(d);
      const a = box(W, H, t, dark); a.position.set(0, H / 2, (s * L) / 2); g.add(a);
      const b = box(t, H, L, dark); b.position.set((s * W) / 2, H / 2, 0); g.add(b);
      // PVC base frame
      g.add(pipe(V(s * (PW / 2 - 0.03), 0.02, -PL / 2 + 0.03), V(s * (PW / 2 - 0.03), 0.02, PL / 2 - 0.03), HALF, pvc), pipe(V(-PW / 2 + 0.03, 0.02, s * (PL / 2 - 0.03)), V(PW / 2 - 0.03, 0.02, s * (PL / 2 - 0.03)), HALF, pvc));
      for (const z of [-1, 1]) { g.add(pipe(V(s * (PW / 2 - 0.03), 0.02, z * (PL / 2 - 0.03)), V(s * (PW / 2 - 0.03), H, z * (PL / 2 - 0.03)), HALF, pvc)); fit(g, s * (PW / 2 - 0.03), 0.03, z * (PL / 2 - 0.03), HALF); }
    }
    B.halves.forEach((animal, i) => { // halves[0] is the near half (toward the approach = +Z local)
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.01, L / 2 - 0.006), lit(new THREE.MeshPhysicalMaterial({ map: animalTexture(animal, 'bin'), roughness: 0.4, clearcoat: 0.4, clearcoatRoughness: 0.15 }), { caustics: 1, lod: 0.3 }));
      pl.rotation.x = -Math.PI / 2; pl.position.set(0, 0.006, i === 0 ? L / 4 : -L / 4); g.add(pl);
    });
    root.add(g);
  }

  // ---------------- Task 4: 2 x 2 ft vinyl board on corrugated backing, tied into a PVC stand ----------------
  {
    const Bd = course.board, g = new THREE.Group(), S = Bd.size, h = S / 2 + 0.035;
    g.position.copy(ned(Bd.pos[0], Bd.pos[1], Bd.depth)); g.rotation.y = nedYaw(Bd.heading);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(S, S), lit(new THREE.MeshPhysicalMaterial({ map: boardTexture(Bd), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.12 }), { caustics: 1, lod: 0.3 }));
    face.rotation.y = Math.PI; g.add(face); // faces along the board normal (local -Z)
    const foot = -(course.floor - Bd.depth) + 0.02;
    for (const s of [-1, 1]) {
      g.add(pipe(V(s * h, h, 0), V(s * h, foot, 0), HALF, pvc), pipe(V(-h, s * h, 0), V(h, s * h, 0), HALF, pvc), pipe(V(s * h, foot, -0.32), V(s * h, foot, 0.32), HALF, pvc));
      fit(g, s * h, h, 0, HALF); fit(g, s * h, h, 0, HALF, 0.05, 'x'); fit(g, s * h, -h, 0, HALF, 0.06); fit(g, s * h, -h, 0, HALF, 0.05, 'x'); fit(g, s * h, foot, 0, HALF, 0.07, 'z'); fit(g, s * h, foot + 0.02, 0, HALF, 0.05);
      for (const z of [-0.3, 0.3]) { const w = box(0.09, 0.03, 0.05, lead); w.position.set(s * h, foot + 0.015, z); g.add(w); }
      for (const k of [-0.7, 0, 0.7]) for (const q of [0, 1]) { const tie = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.0025, 8, 24), foam); if (q) { tie.position.set(k * S / 2, s * (h - 0.008), 0); tie.rotation.y = Math.PI / 2; } else { tie.position.set(s * (h - 0.008), k * S / 2, 0); tie.rotation.x = Math.PI / 2; } g.add(tie); }
    }
    g.add(pipe(V(-h, foot, 0), V(h, foot, 0), HALF, pvc));
    root.add(g);
    // the "far" line on the floor
    const bars = new THREE.Group();
    bars.position.copy(ned(Bd.pos[0] + Bd.dir[0] * Bd.farDistance, Bd.pos[1] + Bd.dir[1] * Bd.farDistance, course.floor - 0.016)); bars.rotation.y = nedYaw(Bd.heading);
    for (const z of [-0.07, 0.07]) { bars.add(pipe(V(-0.5, 0, z), V(0.5, 0, z), HALF, pvcRed)); for (const x of [-0.42, 0.42]) { const w = box(0.05, 0.026, 0.06, lead); w.position.set(x, 0, z); bars.add(w); } }
    root.add(bars);
  }

  // ---------------- Task 5: 9 ft octagon of 1/2 in PVC on the surface, table and baskets below ----------------
  {
    const O = course.octagon, g = new THREE.Group(), R = O.radius;
    g.position.copy(ned(O.pos[0], O.pos[1], 0));
    for (let i = 0; i < 8; i++) {
      const at = (k) => { const a = (k / 8) * Math.PI * 2 + Math.PI / 8; return V(Math.cos(a) * R, -0.012, Math.sin(a) * R); }, p0 = at(i), p1 = at(i + 1);
      g.add(pipe(p0, p1, HALF, pvc));
      const k = new THREE.Mesh(new THREE.SphereGeometry(HALF + 0.007, 28, 18), pvc); k.position.copy(p0); g.add(k);
      const f = cyl(0.033, p0.distanceTo(p1) * 0.62, mat('noodle', () => std(0xf0640a, { roughness: 0.6, clearcoat: 0.05, emissive: 0x401602 })), 36);
      f.position.copy(p0).add(p1).multiplyScalar(0.5); f.quaternion.setFromUnitVectors(V(0, 1, 0), p1.clone().sub(p0).normalize()); g.add(f);
    }
    for (const im of O.images) {
      const pl = imagePlane(im.animal, 0.305), dx = Math.cos(im.angle), dy = Math.sin(im.angle), x = dy * (R - 0.1), z = -dx * (R - 0.1);
      pl.position.set(x, -0.25, z); pl.rotation.y = Math.atan2(-x, -z); g.add(pl);
      for (const s of [-1, 1]) { const c = cyl(0.002, 0.09, foam, 8); c.position.set(x + Math.cos(pl.rotation.y) * s * 0.12, -0.05, z - Math.sin(pl.rotation.y) * s * 0.12); g.add(c); }
    }
    root.add(g);
    // table: PVC frame, white sheet on top
    const T = new THREE.Group(), H = course.floor - O.tableTop, q = O.tableHalf;
    T.position.copy(ned(O.pos[0], O.pos[1], O.tableTop));
    const top = box(q * 2, 0.01, q * 2, mat('sheet', () => std(0xc4cccd, { roughness: 0.45 }))); top.position.y = -0.005; T.add(top);
    for (const s of [-1, 1]) {
      for (const y of [-0.022, -H + 0.12]) T.add(pipe(V(-q, y, s * q), V(q, y, s * q), HALF, pvc), pipe(V(s * q, y, -q), V(s * q, y, q), HALF, pvc));
      for (const k of [-1, 1]) { T.add(pipe(V(s * q, -0.02, k * q), V(s * q, -H + 0.01, k * q), HALF, pvc)); fit(T, s * q, -0.03, k * q, HALF, 0.06); fit(T, s * q, -H + 0.12, k * q, HALF, 0.06); const w = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.042, 0.03, 32), lead); w.position.set(s * q, -H + 0.015, k * q); T.add(w); }
    }
    root.add(T);
    const wall = basketWall(), solid = mat('basket', () => std(0x1a6aa3, { roughness: 0.35 }));
    for (const bk of O.baskets) {
      const b = new THREE.Group(), hx = bk.h[1], hz = bk.h[0], bh = 0.1; // three X = east (NED y), Z = south (NED x)
      b.position.copy(ned(bk.c[0], bk.c[1], bk.depthTop + bh));
      const bt = box(hx * 2, 0.005, hz * 2, solid); b.add(bt);
      for (const s of [-1, 1]) {
        const a = new THREE.Mesh(new THREE.PlaneGeometry(hx * 2, bh), wall); a.position.set(0, bh / 2, s * hz); b.add(a);
        const c = new THREE.Mesh(new THREE.PlaneGeometry(hz * 2, bh), wall); c.position.set(s * hx, bh / 2, 0); c.rotation.y = Math.PI / 2; b.add(c);
        b.add(pipe(V(-hx, bh, s * hz), V(hx, bh, s * hz), 0.007, solid, 20), pipe(V(s * hx, bh, -hz), V(s * hx, bh, hz), 0.007, solid, 20));
        b.add(pipe(V(s * hx * 0.8, -0.012, -hz * 1.2), V(s * hx * 0.8, -0.012, hz), HALF, pvc)); // shelf pipes to the table
      }
      const card = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.15), lit(new THREE.MeshPhysicalMaterial({ map: textSprite(bk.item === 'cup' ? 'CUP' : 'SPOON', { bg: '#e8eded', color: '#11303c', w: 512, h: 256, font: '600 150px Archivo, Arial' }), roughness: 0.35, clearcoat: 0.5 }), { caustics: 1, lod: 0.3 }));
      card.rotation.x = -Math.PI / 2; card.position.y = 0.004; b.add(card); // laminated card in the bottom, as in the handbook
      root.add(b);
    }
  }

  // ---------------- pingers ----------------
  for (const pg of course.pingers) {
    const p = ned(pg.pos[0], pg.pos[1], course.floor), g = new THREE.Group(); g.position.copy(p);
    const st = mat('ring', () => null), body = cyl(0.032, 0.17, st, 36), cap = new THREE.Mesh(new THREE.SphereGeometry(0.03, 32, 20), mat('urethane', () => std(0x101416))); body.position.y = 0.13; cap.position.y = 0.225; g.add(body, cap);
    for (let i = 0; i < 3; i++) { const a = i * 2.094; g.add(pipe(V(0, 0.1, 0), V(Math.cos(a) * 0.13, 0.008, Math.sin(a) * 0.13), 0.005, st, 14)); }
    root.add(g);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.012, 20, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 7, 3) }));
    led.position.copy(p).add(V(0.034, 0.17, 0)); root.add(led);
    pingerLights.push({ led, period: pg.period });
  }

  // ---------------- launch platform: modular float at the start wall ----------------
  {
    const D = course.dock, g = new THREE.Group(), cube = mat('float', () => std(0x7d898e, { roughness: 0.55, clearcoat: 0.1 }));
    g.position.copy(ned(D.pos[0] - 3.45, D.pos[1] + 7.5, 0)); // beside the launch spot, which the crew needs free
    for (let i = 0; i < 9; i++) for (let k = 0; k < 2; k++) { const c = box(0.485, 0.3, 0.485, cube); c.position.set((i - 4) * 0.5, 0.02, (k - 0.5) * 0.5); g.add(c); }
    root.add(g);
  }

  const own = new Set(pingerLights.map((p) => p.led)); for (const h of boards) h.traverse((o) => own.add(o)); mergeByMaterial(root, own);
  return { group: root, /** The pictures in the gate, between two steps of the simulation. */ swing(flaps, k) { flaps.forEach((f, i) => { boards[i].rotation.x = f.prev + (f.a - f.prev) * k; }); }, update(time) { for (const p of pingerLights) p.led.visible = (time % p.period) / p.period < 0.08; } };
}
