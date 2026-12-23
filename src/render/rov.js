// Duburi 4.5 and Dubomini 2.0: the same procedural models, sizes and materials
// as the 3D film on the BRACU Duburi website, at true scale (1 model unit =
// 10 cm: the Dubomini hull is 4.6 x 2.5 x 1.5 units and 46 x 25 x 15 cm for real).
//
// The builders work in the website's frame (front = +Z, up = +Y, origin on the
// hull lid). createRov() scales the result to metres, turns it to the game's
// model frame (front = -Z, right = +X, origin at the CG) and animates it.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lit, WATER } from './water.js';

const { Shape, Path, Vector2, Vector3, Mesh, Group } = THREE;
const PI = Math.PI;
export const UNIT = 0.1; // metres per model unit
const DOUBLE = THREE.DoubleSide;

// ---------------------------------------------------------------- shape helpers

// closed outline with rounded corners
const outline = (pts, r = 0) => {
  const s = new Shape(), n = pts.length;
  pts.forEach((p, i) => {
    const prev = pts[(i + n - 1) % n], next = pts[(i + 1) % n];
    const c = new Vector2(...p), a = new Vector2(...prev).sub(c), b = new Vector2(...next).sub(c);
    const k = Math.min(r, a.length() * 0.45, b.length() * 0.45);
    const p0 = c.clone().add(a.setLength(k)), p1 = c.clone().add(b.setLength(k));
    i ? s.lineTo(p0.x, p0.y) : s.moveTo(p0.x, p0.y);
    s.quadraticCurveTo(c.x, c.y, p1.x, p1.y);
  });
  s.closePath();
  return s;
};
const hole = (s, pts, r) => { const h = new Path(); h.setFromPoints(outline(pts, r).getPoints(6)); s.holes.push(h); return s; };
const drill = (s, x, y, r) => { const h = new Path(); h.absarc(x, y, r, 0, PI * 2, true); s.holes.push(h); return s; };
const plate = (s, t, b = 0.02, seg = 2) => new THREE.ExtrudeGeometry(s, { depth: t - 2 * b, bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: seg, curveSegments: 20 }).translate(0, 0, b);
const flat = (g) => g.rotateX(-PI / 2);
const turned = (pts, seg = 72) => new THREE.LatheGeometry(pts.map((p) => new Vector2(...p)), seg);
const block = (w, h, d, r = 0.02) => plate(outline([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], r * 1.5), d, Math.min(r, d * 0.3)).translate(0, 0, -d / 2);
const rod = (r, h, seg = 28, r2 = r) => new THREE.CylinderGeometry(r2, r, h, seg);
const put = (parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
  const m = new Mesh(geo, mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
};
const cache = {};
const geo = (key, make) => (cache[key] ??= make());

// brushed metal: noise plus fine scratches, used as roughness and bump map
let brushed = null;
function brushedTexture() {
  if (brushed) return brushed;
  const N = 1024, c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d'), im = g.createImageData(N, N);
  for (let i = 0; i < N * N; i++) { const v = 178 + (Math.random() - 0.5) * 46; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; }
  g.putImageData(im, 0, 0);
  g.globalAlpha = 0.1;
  for (let i = 0; i < 900; i++) {
    g.strokeStyle = Math.random() > 0.5 ? '#fff' : '#000';
    g.lineWidth = Math.random() * 1.4;
    g.beginPath();
    const y = Math.random() * N, l = Math.random() * N * 0.4, x = Math.random() * N;
    g.moveTo(x, y); g.lineTo(x + l, y + (Math.random() - 0.5) * 8); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(0.5, 0.5);
  t.anisotropy = 16;
  return (brushed = t);
}

// ---------------------------------------------------------------- materials (the website's values)

function materials(accent) {
  const s = brushedTexture(), P = (o) => new THREE.MeshPhysicalMaterial(o);
  const M = {
    alu: P({ color: 0x586166, metalness: 0.92, roughness: 0.42, roughnessMap: s, bumpMap: s, bumpScale: 0.12 }),
    lid: P({ color: 0x646d72, metalness: 0.92, roughness: 0.38, roughnessMap: s, bumpMap: s, bumpScale: 0.12 }),
    plate: P({ color: 0x5b6266, metalness: 0.9, roughness: 0.42, roughnessMap: s }),
    brass: P({ color: 14194234, metalness: 1, roughness: 0.2, roughnessMap: s }),
    black: P({ color: 395274, metalness: 0, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.22 }),
    satin: P({ color: 724496, metalness: 0.2, roughness: 0.55 }),
    blue: P({ color: accent, metalness: 0.25, roughness: 0.3, clearcoat: 0.5 }),
    red: P({ color: 10230544, metalness: 0.55, roughness: 0.32, clearcoat: 0.4 }),
    steel: P({ color: 13226196, metalness: 1, roughness: 0.2 }),
    print: P({ color: 8291718, metalness: 0, roughness: 0.72, bumpMap: s, bumpScale: 0.3 }),
    white: P({ color: 12173502, metalness: 0, roughness: 0.38, clearcoat: 0.3 }),
    pcb: P({ color: 870961, metalness: 0.1, roughness: 0.45, clearcoat: 0.5 }),
    pcbBlue: P({ color: 798566, metalness: 0.1, roughness: 0.45, clearcoat: 0.5 }),
    gold: P({ color: 14265682, metalness: 1, roughness: 0.3 }),
    wrap: P({ color: 11055282, metalness: 0, roughness: 0.5 }),
    acrylic: P({ color: 464411, metalness: 0, roughness: 0.03, transparent: true, opacity: 0.16, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 2.2, depthWrite: false, side: DOUBLE }),
    lens: P({ color: 658716, metalness: 0.4, roughness: 0.02, clearcoat: 1, clearcoatRoughness: 0, iridescence: 1, iridescenceIOR: 1.7, envMapIntensity: 2.6 }),
    void: new THREE.MeshStandardMaterial({ color: 197894, roughness: 0.9, side: DOUBLE }),
    led: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 2.6, 1.1) }),
    lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 0.27, 0.28) }),
  };
  M.blade = Object.assign(M.blue.clone(), { side: DOUBLE });
  for (const k in M) if (M[k].isMeshStandardMaterial) lit(M[k], { caustics: k === 'acrylic' || k === 'lens' ? 0 : 2.1, lod: 0.3, rim: true });
  return M;
}

// ---------------------------------------------------------------- parts

function thruster(M, props) {
  const e = new Group();
  put(e, geo('duct', () => turned([[0.4, -0.3], [0.47, -0.31], [0.525, -0.27], [0.53, -0.1], [0.51, 0], [0.53, 0.16], [0.535, 0.29], [0.5, 0.325], [0.46, 0.32], [0.425, 0.27], [0.405, 0.1], [0.39, -0.1], [0.385, -0.24], [0.4, -0.3]])), M.black);
  put(e, geo('noseT', () => turned([[0, 0.62], [0.03, 0.59], [0.08, 0.5], [0.135, 0.36], [0.165, 0.22], [0.17, 0.1], [0.17, 0.02], [0, 0.02]], 40)), M.black);
  put(e, geo('noseB', () => turned([[0, -0.72], [0.05, -0.7], [0.11, -0.6], [0.155, -0.45], [0.17, -0.3], [0.17, -0.2], [0, -0.2]].reverse(), 40)), M.black);
  const spoke = geo('spoke', () => block(0.36, 0.035, 0.1, 0.008));
  for (let i = 0; i < 4; i++) {
    const a = (i * PI) / 2 + 0.4;
    put(e, spoke, M.black, Math.cos(a) * 0.28, 0.235, -Math.sin(a) * 0.28, 0, a, 0).rotation.order = 'YXZ';
  }
  for (let i = 0; i < 4; i++) { const a = (i * PI) / 2 + 0.1; put(e, spoke, M.black, Math.cos(a) * 0.28, -0.24, -Math.sin(a) * 0.28, 0, a, 0); }
  const spin = new Group();
  e.add(spin);
  put(spin, geo('hub', () => rod(0.18, 0.24)), M.blue, 0, -0.08);
  const blade = geo('blade', () => {
    const g = new THREE.PlaneGeometry(0.215, 0.23, 8, 6), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + 0.1075, y = p.getY(i), k = x / 0.215, tw = 1.02 - k * 0.5, w = y * (1 + 0.25 * k);
      p.setXYZ(i, 0.165 + x, w * Math.cos(tw), w * Math.sin(tw) + 0.012 * Math.sin(k * 3));
    }
    g.computeVertexNormals();
    return g;
  });
  for (let i = 0; i < 3; i++) { const b = new Group(); b.rotation.y = (i * PI * 2) / 3; b.position.y = -0.06; put(b, blade, M.blade); spin.add(b); }
  put(e, geo('dot', () => rod(0.032, 0.02, 14)), M.white, 0, -0.2, 0.53, PI / 2);
  props.push(spin);
  return e;
}

function latch(M) {
  const t = new Group();
  put(t, geo('lb', () => block(0.24, 0.24, 0.2)), M.plate, 0, 0.1, -0.14);
  put(t, geo('lp', () => plate(outline([[-0.02, -0.12], [0.03, -0.12], [0.05, 0.36], [0, 0.4], [-0.03, 0.34]], 0.02), 0.03, 0.006).rotateY(PI / 2).translate(-0.015, 0, 0)), M.steel, 0.1, 0.08, 0);
  put(t, geo('lp2', () => block(0.03, 0.36, 0.07, 0.006)), M.steel, -0.1, 0.2, 0);
  put(t, geo('lh', () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-0.075, -0.06, 0.03], [-0.085, 0.2, 0.06], [-0.085, 0.42, 0.13], [-0.05, 0.56, 0.2], [0.05, 0.56, 0.2], [0.085, 0.42, 0.13], [0.085, 0.2, 0.06], [0.075, -0.06, 0.03]].map((n) => new Vector3(...n)), false, 'catmullrom', 0.12), 60, 0.021, 8)), M.red);
  const lr = geo('lr', () => block(0.03, 0.34, 0.06, 0.008));
  put(t, lr, M.red, 0.098, 0.1, 0.045); put(t, lr, M.red, -0.098, 0.1, 0.045);
  put(t, geo('lrod', () => rod(0.02, 0.5, 12)), M.steel, 0, -0.2, 0.05);
  put(t, geo('lpin', () => rod(0.028, 0.27, 14)), M.steel, 0, 0.02, 0.05, 0, 0, PI / 2);
  put(t, geo('lhook', () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, 0, 0], [-0.13, -0.14, 0], [-0.13, -0.2, 0], [0.13, -0.2, 0], [0.13, -0.14, 0], [0, 0, 0]].map((n) => new Vector3(...n)), true, 'catmullrom', 0.05), 48, 0.017, 8)), M.steel, 0, -0.44, 0.05);
  put(t, geo('lbase', () => plate(outline([[-0.17, -0.06], [0.17, -0.06], [0.17, 0.05], [-0.17, 0.05]], 0.05), 0.05, 0.01)), M.steel, 0, -0.66, 0);
  for (const n of [-1, 1]) put(t, geo('lscr', () => rod(0.035, 0.03, 6)), M.steel, n * 0.1, -0.665, 0.06, PI / 2);
  return t;
}

// one torpedo tube; the torpedo itself is a separate child so it can be fired
function torpedoTube(M, loaded) {
  const t = new Group();
  const frame = geo('tfp', () => {
    const s = outline([[-0.5, -0.25], [0.5, -0.25], [0.5, 0.25], [-0.5, 0.25]], 0.05);
    hole(s, [[-0.2, -0.18], [0.2, -0.18], [0.2, 0.18], [-0.2, 0.18]], 0.02);
    for (const i of [-0.36, 0.36]) for (const r of [-0.17, 0.17]) hole(s, [[i - 0.055, r - 0.022], [i + 0.055, r - 0.022], [i + 0.055, r + 0.022], [i - 0.055, r + 0.022]], 0.02);
    return plate(s, 0.1, 0.015);
  });
  put(t, frame, M.plate, 0, 0, 0.6); put(t, frame, M.plate, 0, 0, -0.75);
  for (const n of [-0.36, 0.36]) {
    for (const i of [-0.17, 0.17]) put(t, geo('trail', () => block(0.1, 0.05, 1.32, 0.01)), M.red, n, i, -0.04);
    put(t, geo('trod', () => rod(0.032, 1.4, 16)), M.steel, n, 0, -0.02, PI / 2);
    put(t, geo('tnut', () => rod(0.06, 0.06, 6)), M.steel, n, 0, 0.73, PI / 2);
    put(t, geo('tcol', () => rod(0.055, 0.18, 20)), M.white, n, 0, 0.3, PI / 2);
  }
  put(t, geo('troof', () => block(0.62, 0.03, 1.1, 0.008)), M.satin, 0, 0.2, -0.1);
  loaded.push(put(t, torpedoGeometry(), M.white, 0, 0, 0.42, PI / 2));
  return t;
}
const torpedoGeometry = () => geo('ttor', () => turned([[0, 0.42], [0.05, 0.41], [0.1, 0.36], [0.135, 0.26], [0.15, 0.1], [0.15, -0.6], [0.1, -0.85], [0, -0.86]].reverse(), 40));

function claw(M, fingers) {
  const t = new Group();
  put(t, geo('cb', () => block(0.62, 0.26, 0.4, 0.03)), M.satin, 0, 0.1, 0);
  put(t, geo('cw', () => plate(outline([[-0.4, 0.02], [0.4, 0.02], [0.34, -0.2], [0.12, -0.3], [0.2, -0.5], [0.06, -0.5], [0, -0.42], [-0.06, -0.5], [-0.2, -0.5], [-0.12, -0.3], [-0.34, -0.2]], 0.03), 0.1, 0.015)), M.print, 0, 0, 0.12);
  const fg = geo('cf', () => {
    const s = new Shape();
    s.moveTo(-0.1, 0.1); s.quadraticCurveTo(-0.24, -0.32, 0.06, -0.86); s.quadraticCurveTo(0.13, -0.4, 0.12, 0.1); s.closePath();
    for (let i = 0; i < 7; i++) {
      const y = -i * 0.095, l = -0.105 - 0.045 * Math.sin((i / 6) * 2.4) + i * 0.012, r = 0.085 - i * 0.004;
      hole(s, [[l, y], [r, y - 0.035], [r, y - 0.085], [l + 0.01, y - 0.055]], 0.006);
    }
    return plate(s, 0.5, 0.012);
  });
  // two fingers, each hinged at its own knuckle
  for (const side of [1, -1]) {
    const f = new Group();
    f.scale.x = side;
    const hinge = new Group();
    hinge.position.set(-0.42, -0.3, 0);
    put(hinge, fg, M.print, 0, 0, -0.2);
    f.add(hinge); t.add(f);
    fingers.push(hinge);
  }
  for (const r of [-1, 1]) put(t, geo('cl', () => block(0.36, 0.06, 0.08, 0.012)), M.print, r * 0.3, -0.2, 0.2, 0, 0, r * 0.5);
  return t;
}

function battery(M) {
  const t = new Group();
  put(t, block(0.42, 0.36, 1.35, 0.05), M.wrap);
  put(t, block(0.43, 0.37, 0.3, 0.05), M.blue, 0, 0, 0.2);
  return t;
}

// electronics tray: Jetson with its heat sink and fan, Pixhawk, power boards
function electronics(M, k = 1) {
  const e = new Group();
  put(e, block(2.1 * k, 0.04, 2.5 * k, 0.01), M.satin);
  const j = new Group();
  put(j, block(0.9, 0.05, 0.8, 0.008), M.pcb, 0, 0.05);
  put(j, block(0.62, 0.16, 0.6, 0.01), M.satin, 0, 0.16);
  for (let i = 0; i < 12; i++) put(j, geo('fin', () => block(0.022, 0.16, 0.56, 0.004)), M.satin, -0.27 + i * 0.049, 0.3, 0);
  put(j, geo('fan', () => new THREE.TorusGeometry(0.2, 0.02, 8, 36)), M.black, 0, 0.385, 0, PI / 2);
  put(j, geo('fanh', () => rod(0.08, 0.05)), M.black, 0, 0.37, 0);
  put(j, geo('led', () => block(0.04, 0.02, 0.04, 0.004)), M.led, 0.38, 0.09, 0.3);
  j.position.set(-0.35 * k, 0.02, -0.55 * k); e.add(j);
  const p = new Group();
  put(p, block(0.5, 0.16, 0.8, 0.04), M.satin, 0, 0.1);
  for (let i = 0; i < 8; i++) put(p, geo('pin', () => block(0.03, 0.04, 0.1, 0.004)), M.gold, -0.17 + i * 0.049, 0.195, 0.28);
  put(p, geo('led', null), M.led, 0, 0.19, -0.2);
  p.position.set(0.62 * k, 0.02, -0.5 * k); e.add(p);
  const board = (x, z, mat, w, d) => {
    const b = new Group();
    put(b, block(w, 0.045, d, 0.006), mat);
    let seed = x * 31 + z * 17 + 5;
    const rnd = () => { seed = (seed * 16807 + 11) % 2147483647; return (Math.abs(seed) % 1e3) / 1e3; };
    for (let i = 0; i < 15; i++) {
      const h = 0.03 + rnd() * 0.12, q = rnd();
      put(b, q > 0.7 ? rod(0.05, h, 16) : block(0.06 + rnd() * 0.14, h, 0.05 + rnd() * 0.12, 0.005), q > 0.85 ? M.gold : q > 0.5 ? M.satin : M.steel, (rnd() - 0.5) * w * 0.82, 0.02 + h / 2, (rnd() - 0.5) * d * 0.82);
    }
    b.position.set(x * k, 0.05, z * k); e.add(b);
  };
  board(-0.55, 0.5, M.pcb, 0.8, 1); board(0.55, 0.5, M.pcbBlue, 0.85, 0.9);
  return e;
}

// two marker droppers (solenoid released) in a printed holder
function dropper(M, loaded, teamMat) {
  const t = new Group();
  put(t, block(0.78, 0.08, 0.72, 0.02), M.print, 0, 0.2);
  for (const s of [-1, 0, 1]) put(t, block(0.05, 0.42, 0.62, 0.012), M.print, s * 0.36, 0, 0);
  put(t, rod(0.09, 0.5, 20), M.steel, 0, 0.32, 0, PI / 2);
  for (const s of [-1, 1]) loaded.push(put(t, geo('mk', () => block(0.26, 0.26, 0.76, 0.02).rotateX(PI / 2)), teamMat, s * 0.18, -0.12, 0));
  return t;
}

// small lumen lamps for night runs
function lamp(M) {
  const t = new Group();
  put(t, turned([[0, -0.2], [0.13, -0.2], [0.15, -0.16], [0.15, 0.14], [0.17, 0.16], [0.17, 0.2], [0.13, 0.2], [0.12, 0.15], [0, 0.15]], 32), M.steel, 0, 0, 0, PI / 2);
  put(t, new THREE.CircleGeometry(0.12, 28), M.lamp, 0, 0, 0.17);
  return t;
}

const OCT = [[0.84, 1.95], [1.62, 1.08], [1.62, -1.08], [0.84, -1.95], [-0.84, -1.95], [-1.62, -1.08], [-1.62, 1.08], [-0.84, 1.95]].map(([x, y]) => [x, -y]);

function duburi45(M, night) {
  const t = new Group(), props = [], torpedoes = [], markers = [], fingers = [];
  const inner = OCT.map(([x, y]) => [x * 0.93, y * 0.945]);
  // hull: welded 5083 aluminium octagon
  put(t, flat(plate(hole(outline(OCT, 0.16), inner, 0.14), 1.56, 0.045, 4)), M.alu, 0, -1.56);
  put(t, flat(plate(outline(OCT.map((p) => p.map((v) => v * 0.985)), 0.18), 0.12, 0.055, 5)), M.alu, 0, -1.62);
  put(t, turned([[0.86, 0], [0.8, 0.015], [0.735, 0.05], [0.69, 0.11], [0.665, 0.2], [0.6, 0.2], [0.6, 0]].reverse()), M.alu, 0, -0.8, 1.93, PI / 2);
  // front port: brass ring, acrylic, low-light camera
  put(t, turned([[0.535, 0], [0.645, 0], [0.645, 0.17], [0.625, 0.19], [0.555, 0.19], [0.535, 0.17], [0.535, 0]], 96), M.brass, 0, -0.8, 2.1, PI / 2);
  put(t, turned([[0, 0], [0.54, 0]], 64), M.acrylic, 0, -0.8, 2.25, PI / 2);
  put(t, new THREE.CylinderGeometry(0.535, 0.535, 0.5, 48, 1, true), M.void, 0, -0.8, 1.9, PI / 2);
  put(t, new THREE.CircleGeometry(0.535, 48), M.void, 0, -0.8, 1.68);
  const cam = new Group();
  put(cam, block(0.42, 0.36, 0.2, 0.03), M.satin);
  put(cam, rod(0.13, 0.16, 36), M.black, 0, 0, 0.15, PI / 2);
  put(cam, new THREE.SphereGeometry(0.115, 36, 18, 0, PI * 2, 0, PI / 2), M.lens, 0, 0, 0.2, PI / 2).scale.y = 0.5;
  put(cam, new THREE.TorusGeometry(0.12, 0.012, 10, 40), M.steel, 0, 0, 0.23);
  cam.position.set(0, -0.8, 1.8); t.add(cam);
  // lid with the big brass-ringed window
  put(t, flat(plate(drill(outline(OCT.map((p) => p.map((v) => v * 1.012)), 0.17), 0, 0, 0.86), 0.085, 0.03, 4)), M.lid, 0, 0.012);
  put(t, turned([[1.16, 0], [1.08, 0.012], [1.02, 0.045], [0.99, 0.09], [0.9, 0.09], [0.86, 0]].reverse()), M.lid, 0, 0.095);
  put(t, turned([[0.845, 0], [0.985, 0], [0.985, 0.13], [0.965, 0.15], [0.865, 0.15], [0.845, 0.13], [0.845, 0]], 120), M.brass, 0, 0.16);
  put(t, turned([[0, 0], [0.85, 0]], 72), M.acrylic, 0, 0.27);
  for (const [x, y] of OCT) { const z = -y, l = latch(M); l.position.set(x * 1.03, 0.02, z * 1.02); l.rotation.y = Math.atan2(x, z); t.add(l); }
  const tray = electronics(M); tray.position.y = -0.72; t.add(tray);
  for (const s of [-1, 1]) { const b = battery(M); b.position.set(s * 0.95, -0.42, 0.1); b.rotation.y = 0.02 * s; t.add(b); }
  // four arms, each with a lift and a drive thruster
  const arm = geo('arm', () => {
    const s = outline([[-0.95, -0.05], [-0.95, 0.1], [-0.36, 1.52], [0.36, 1.52], [0.95, 0.1], [0.95, -0.05]], 0.06);
    for (const x of [-0.24, 0.24]) drill(s, x, 1.38, 0.045);
    for (const [x, y] of [[-0.1, 0.72], [0.1, 0.72], [0, 0.62], [0, 0.82]]) drill(s, x, y, 0.028);
    return flat(plate(s, 0.085, 0.014));
  });
  const web = geo('web', () => block(0.075, 0.86, 0.5, 0.012)), web2 = geo('web2', () => block(0.07, 0.8, 0.4, 0.012));
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const a = new Group(), len = Math.hypot(2.76 - 1.22, 2.18 - 1.42);
    a.position.set(sx * 1.22, -0.2, sz * 1.42);
    a.rotation.y = Math.atan2(sx * (2.76 - 1.22), sz * (2.18 - 1.42)) + PI;
    put(a, arm, M.plate).scale.set(0.86, 1, (len - 0.5) / 1.52);
    put(a, web, M.plate, 0, -0.4, -(len - 0.56), 0, PI / 2);
    put(a, web2, M.plate, 0, -0.38, -0.16, 0, PI / 2);
    t.add(a);
    const lift = thruster(M, props); lift.position.set(sx * 2.76, -0.42, sz * 2.18); t.add(lift);
    const drive = thruster(M, props); drive.rotation.set(PI / 2, 0, 0);
    const mount = new Group(); mount.position.set(sx * 1.9, -0.86, sz * 1.76); mount.add(drive);
    mount.rotation.y = sx * sz * (-PI / 4.4) + (sz < 0 ? PI : 0); t.add(mount);
  }
  // HDPE side frames and cross bars
  const side = geo('side', () => {
    const s = outline([[-2, -2.78], [-2.2, -2.45], [-1.42, -1.42], [1.42, -1.42], [2.2, -2.45], [2, -2.78], [0.6, -2.62], [-0.6, -2.62]], 0.08);
    for (const m of [-1, 1]) {
      hole(s, [[m * 2.02, -2.46], [m * 1.46, -1.72], [m * 1.24, -2.42]], 0.05);
      hole(s, [[m * 1.32, -1.66], [m * 0.78, -1.66], [m * 0.78, -2.4], [m * 1.1, -2.42]], 0.05);
      hole(s, [[m * 0.18, -1.64], [m * 0.32, -1.64], [m * 0.32, -2.36], [m * 0.18, -2.36]], 0.05);
      for (let b = 0; b < 3; b++) hole(s, [[m * 0.44, -1.72 - b * 0.14], [m * 0.66, -1.8 - b * 0.14], [m * 0.66, -1.85 - b * 0.14], [m * 0.44, -1.77 - b * 0.14]], 0.015);
    }
    return plate(s, 0.1, 0.018).rotateY(PI / 2).translate(-0.05, 0, 0);
  });
  for (const s of [-1, 1]) {
    put(t, side, M.black, s * 1.37, 0, 0, 0, 0, s * 0.1);
    for (const z of [-0.8, 0.8]) put(t, geo('brk', () => block(0.09, 1.05, 0.34, 0.012)), M.satin, s * 1.56, -1.72, z);
  }
  const bar = geo('bar', () => {
    const s = outline([[-1.82, -0.16], [-1, -0.16], [-0.72, -0.3], [0.72, -0.3], [1, -0.16], [1.82, -0.16], [1.82, 0.16], [1.12, 0.16], [0.82, 0.04], [-0.82, 0.04], [-1.12, 0.16], [-1.82, 0.16]], 0.05);
    hole(s, [[-0.5, -0.18], [0.5, -0.18], [0.5, -0.07], [-0.5, -0.07]], 0.05);
    for (const m of [-1, 1]) for (let b = 0; b < 3; b++) hole(s, [[m * (1 + b * 0.13), -0.08], [m * (1.05 + b * 0.13), -0.08], [m * (1 + b * 0.13), 0.08], [m * (0.95 + b * 0.13), 0.08]], 0.01);
    return flat(plate(s, 0.1, 0.018));
  });
  put(t, bar, M.black, 0, -2.74, 1.86); put(t, bar, M.black, 0, -2.74, -1.86, 0, PI, 0);
  // slingshot torpedoes, claw, DVL, markers
  for (const s of [-1, 1]) { const tube = torpedoTube(M, torpedoes); tube.position.set(s * 0.54, -1.98, 1.02); t.add(tube); }
  put(t, block(1.9, 0.08, 1.2, 0.015), M.satin, 0, -1.7, 0.85);
  const c = claw(M, fingers); c.position.set(0, -2, -0.1); c.scale.setScalar(1.05); t.add(c);
  put(t, rod(0.45, 0.5, 56), M.satin, 0, -1.92, -1.1);
  put(t, turned([[0.36, 0], [0.46, 0], [0.46, 0.06], [0.36, 0.06], [0.36, 0]], 56), M.gold, 0, -2.2, -1.1);
  for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; put(t, geo('dvt', () => rod(0.12, 0.05)), M.black, Math.cos(a) * 0.2, -2.18, -1.1 + Math.sin(a) * 0.2, Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35); }
  const d = dropper(M, markers, M.blue); d.position.set(0.78, -1.98, -1.1); t.add(d);
  if (night) for (const s of [-1, 1]) { const l = lamp(M); l.position.set(s * 1.2, -1.75, 1.75); t.add(l); }
  return { root: t, props, torpedoes, markers, fingers, centre: -1.1 };
}

function dubomini2(M, night) {
  const t = new Group(), props = [], torpedoes = [], markers = [], fingers = [];
  const rect = (x, y, r) => outline([[-x, -y], [x, -y], [x, y], [-x, y]], r);
  const cut = (s, x, y, r) => hole(s, [[-x, -y], [x, -y], [x, y], [-x, y]], r);
  put(t, flat(plate(cut(rect(1.25, 2.3, 0.12), 1.13, 2.18, 0.1), 1.5, 0.03, 3)), M.black, 0, -1.5);
  put(t, flat(plate(rect(1.24, 2.29, 0.12), 0.08, 0.03)), M.black, 0, -1.52);
  put(t, flat(plate(cut(rect(1.4, 2.45, 0.2), 1.08, 2.12, 0.16), 0.1, 0.02, 3)), M.black);
  put(t, flat(plate(cut(rect(1.22, 2.27, 0.2), 1.04, 2.08, 0.16), 0.07, 0.016, 3)), M.steel, 0, 0.1);
  put(t, flat(plate(rect(1.1, 2.15, 0.16), 0.03, 0.006)), M.acrylic, 0, 0.1);
  for (let i = 0; i < 26; i++) {
    const o = (i / 26) * 2 * 7.34, w = 2.62, h = 4.72;
    const [x, z] = o < w ? [-1.31 + o, 2.36] : o < w + h ? [1.31, 2.36 - (o - w)] : o < 2 * w + h ? [1.31 - (o - w - h), -2.36] : [-1.31, -2.36 + (o - 2 * w - h)];
    put(t, geo('mb', () => rod(0.045, 0.05, 6)), M.steel, x, 0.12, z);
  }
  const tray = electronics(M, 0.92); tray.position.set(0, -0.95, 0); tray.scale.set(1, 1, 1.35); t.add(tray);
  for (const s of [-1, 1]) { const b = battery(M); b.position.set(s * 0.82, -0.5, 0.1); b.scale.set(0.9, 0.95, 1.7); t.add(b); }
  put(t, plate(cut(rect(0.78, 0.5, 0.06), 0.62, 0.36, 0.04), 0.08, 0.015), M.steel, 0, -0.72, 2.3);
  put(t, new THREE.PlaneGeometry(1.26, 0.74), M.acrylic, 0, -0.72, 2.36);
  put(t, new THREE.PlaneGeometry(1.26, 0.74), M.void, 0, -0.72, 2.32);
  put(t, rod(0.13, 0.08, 32), M.black, 0, -0.72, 2.35, PI / 2);
  put(t, new THREE.SphereGeometry(0.1, 30, 14, 0, PI * 2, 0, PI / 2), M.lens, 0, -0.72, 2.37, PI / 2).scale.y = 0.5;
  const arm = geo('mst', () => {
    const s = outline([[-0.24, 0], [0.24, 0], [0.3, 1.35], [-0.3, 1.35]], 0.06);
    hole(s, [[-0.13, 0.12], [0.13, 0.12], [0, 0.42]], 0.03); hole(s, [[-0.17, 0.55], [-0.04, 0.5], [-0.12, 0.92]], 0.02);
    hole(s, [[0.17, 0.55], [0.04, 0.5], [0.12, 0.92]], 0.02); hole(s, [[-0.17, 1.2], [0.17, 1.2], [0, 0.82]], 0.03);
    return flat(plate(s, 0.08, 0.014));
  });
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    put(t, arm, M.plate, sx * 1.15, 0.02, sz * 2.1, 0, Math.atan2(sx, sz) + PI, 0);
    const mount = new Group(), drive = thruster(M, props);
    drive.rotation.x = PI / 2; mount.add(drive); mount.position.set(sx * 1.88, -0.52, sz * 2.75); mount.rotation.y = (sx * sz * -PI) / 4; t.add(mount);
    const lift = thruster(M, props); lift.position.set(sx * 1.88, -0.35, sz * 0.85); t.add(lift);
    put(t, block(0.4, 0.3, 0.3, 0.03), M.plate, sx * 1.36, -0.3, sz * 0.85);
  }
  // mission attachments under the hull
  for (const s of [-1, 1]) { const tube = torpedoTube(M, torpedoes); tube.position.set(s * 0.54, -1.8, 1.25); t.add(tube); }
  put(t, block(1.7, 0.08, 1.2, 0.015), M.satin, 0, -1.56, 1.1);
  const c = claw(M, fingers); c.position.set(0, -1.75, -0.2); c.scale.setScalar(0.95); t.add(c);
  const d = dropper(M, markers, M.blue); d.position.set(0, -1.8, -1.35); t.add(d);
  if (night) for (const s of [-1, 1]) { const l = lamp(M); l.position.set(s * 1.02, -1.62, 2.1); t.add(l); }
  return { root: t, props, torpedoes, markers, fingers, centre: -0.8 };
}

// ---------------------------------------------------------------- game wrapper

// one mesh per material for everything that never moves relative to the hull
function mergeStatic(root, dynamic) {
  const dyn = new Set(dynamic), buckets = new Map(), victims = [];
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), m4 = new THREE.Matrix4();
  root.traverse((o) => {
    if (!o.isMesh) return;
    for (let p = o; p && p !== root; p = p.parent) if (dyn.has(p)) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    g.applyMatrix4(m4.multiplyMatrices(inv, o.matrixWorld));
    if (m4.determinant() < 0) { // mirrored part: flip the winding back
      for (const k of Object.keys(g.attributes)) { const a = g.attributes[k], n = a.itemSize; for (let i = 0; i < a.count; i += 3) for (let c = 0; c < n; c++) { const x = a.array[(i + 1) * n + c]; a.array[(i + 1) * n + c] = a.array[(i + 2) * n + c]; a.array[(i + 2) * n + c] = x; } }
    }
    if (!buckets.has(o.material)) buckets.set(o.material, []);
    buckets.get(o.material).push(g);
    victims.push(o);
  });
  for (const o of victims) o.parent.remove(o);
  for (const [mat, list] of buckets) {
    const m = new Mesh(mergeGeometries(list, false), mat);
    list.forEach((g) => g.dispose());
    m.castShadow = !mat.transparent; m.receiveShadow = true;
    root.add(m);
  }
}

export const STOCK_BLUE = '#35a7d8'; // player colour that means "as built": the team's own blue
const accentOf = (color) => (color === STOCK_BLUE ? new THREE.Color(1011100) : new THREE.Color(color).multiplyScalar(0.62));

/**
 * Build a vehicle. Returns { group, update(dt, veh, state), dispose() }.
 * state = { gripClosed, holding, markers: 0..2, torpedoes: 0..2 }
 */
export function createRov(design, color, { night = false } = {}) {
  const M = materials(accentOf(color));
  const b = (design.id === 'dubomini' ? dubomini2 : duburi45)(M, night);
  const group = new Group(), inner = new Group();
  group.name = `rov_${design.id}`;
  inner.add(b.root); group.add(inner);
  inner.scale.setScalar(UNIT); inner.rotation.y = PI; inner.position.y = -b.centre * UNIT;
  const dynamic = [...b.props, ...b.torpedoes, ...b.markers, ...b.fingers];
  mergeStatic(b.root, dynamic);
  let open = 1;
  return {
    group,
    lamp: M.lamp,
    update(dt, veh, state) {
      const th = veh?.th;
      if (th) b.props.forEach((p, i) => { if (th[i]) p.rotation.y += th[i].n * 55 * dt; });
      if (!state) return;
      const target = state.holding || state.gripClosed ? 0 : 1;
      open += (target - open) * Math.min(1, dt * 7);
      // closed around an item the tips stop a few centimetres apart
      for (const f of b.fingers) f.rotation.z = 0.2 - 0.52 * open;
      b.markers.forEach((m, i) => (m.visible = i < (state.markers ?? 2)));
      b.torpedoes.forEach((m, i) => (m.visible = i < (state.torpedoes ?? 2)));
    },
    dispose() {
      const shared = new Set(Object.values(cache));
      group.traverse((o) => { if (o.geometry && !shared.has(o.geometry)) o.geometry.dispose(); });
      for (const k in M) M[k].dispose();
    },
  };
}

// ---------------------------------------------------------------- items in the water

const itemMats = new Map();
const itemMat = (key, make) => { let m = itemMats.get(key); if (!m) { m = lit(make(), { caustics: 1.1, lod: 0.6, rim: true }); itemMats.set(key, m); } return m; };

export function createItem(kind, color) {
  const g = new Group(), P = (o) => new THREE.MeshPhysicalMaterial(o);
  if (kind === 'marker') {
    const m = put(g, geo('mk', () => block(0.26, 0.26, 0.76, 0.02).rotateX(PI / 2)), itemMat(`t${color}`, () => P({ color: accentOf(color), metalness: 0.25, roughness: 0.3, clearcoat: 0.5 })));
    m.scale.setScalar(UNIT);
  } else if (kind === 'torpedo') {
    const w = new Group(); w.scale.setScalar(UNIT); g.add(w);
    put(w, torpedoGeometry(), itemMat('tw', () => P({ color: 12173502, metalness: 0, roughness: 0.38, clearcoat: 0.3 })), 0, 0, 0, -PI / 2);
    const fin = geo('tfin', () => plate(outline([[0, 0], [0.24, 0], [0.18, 0.13], [0.06, 0.13]], 0.015), 0.02, 0.004));
    const fm = itemMat(`t${color}`, () => P({ color: accentOf(color), metalness: 0.25, roughness: 0.3, clearcoat: 0.5 }));
    for (let i = 0; i < 4; i++) { const f = new Group(); f.rotation.z = (i * PI) / 2; put(f, fin, fm, 0, 0.12, 0.8, 0, PI / 2); w.add(f); }
  } else if (kind === 'cup') {
    put(g, geo('cup', () => turned([[0, -0.045], [0.031, -0.045], [0.0325, -0.043], [0.0455, 0.044], [0.047, 0.0465], [0.0445, 0.0465], [0.0305, -0.0415], [0, -0.0415]], 64)), itemMat('cup', () => P({ color: 0xc01f1c, roughness: 0.28, clearcoat: 0.8, clearcoatRoughness: 0.15, side: DOUBLE })));
  } else if (kind === 'spoon') {
    const sm = itemMat('spoon', () => P({ color: 13226196, metalness: 1, roughness: 0.16, side: DOUBLE }));
    const bowl = put(g, geo('bowl', () => new THREE.SphereGeometry(1, 40, 12, 0, 2 * PI, PI / 2, PI / 2)), sm, 0, 0, -0.1); bowl.scale.set(0.034, 0.014, 0.05);
    put(g, geo('sph', () => plate(outline([[-0.005, -0.075], [0.005, -0.075], [0.009, 0.14], [0, 0.15], [-0.009, 0.14]], 0.004), 0.004, 0.0012).rotateX(PI / 2)), sm, 0, 0.004, 0.02);
  }
  return g;
}

export { WATER };
